"""从 hls.ted.com 静态 CDN 取字幕与音频轨。

链路：
    https://hls.ted.com/talks/{id}.m3u8
      -> 302 -> https://hls.ted.com/project_masters/{internal}/manifest.m3u8
      -> #EXT-X-MEDIA:TYPE=SUBTITLES,...URI="/project_masters/{internal}/subtitles/{lang}.m3u8"
      -> 字幕索引里列 {lang}.vtt?segment=N&duration=30（分段取回后合并去重）
      -> 音频 #EXT-X-MEDIA:TYPE=AUDIO,...URI="index-f5-a1.m3u8" -> *.ts 分片

ted.com 页面本身对本沙箱 403，所以 talk 元数据走 GraphQL（见 tools/fetch_graphql.py）。
"""
from __future__ import annotations

import http.client
import json
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urljoin, urlsplit
from dataclasses import dataclass, field
from pathlib import Path

from .vtt import Cue, parse_vtt

UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126 Safari/537.36")
HLS_BASE = "https://hls.ted.com/talks/{tid}.m3u8"
GRAPHQL = "https://www.ted.com/graphql"


class FetchError(RuntimeError):
    pass


_IDLE: dict[str, list] = {}
_IDLE_LOCK = threading.Lock()
_MAX_IDLE_PER_HOST = 64


def _take_conn(host: str):
    with _IDLE_LOCK:
        lst = _IDLE.get(host)
        if lst:
            return lst.pop()
    return None


def _give_conn(host: str, conn) -> bool:
    with _IDLE_LOCK:
        lst = _IDLE.setdefault(host, [])
        if len(lst) < _MAX_IDLE_PER_HOST:
            lst.append(conn)
            return True
    return False


def _http_once(url: str, timeout: int, max_bytes: int | None = None):
    parts = urlsplit(url)
    scheme, host = parts.scheme, parts.hostname
    if scheme not in ("http", "https") or not host:
        raise ValueError(f"bad url {url}")
    port = parts.port or (443 if scheme == "https" else 80)
    path = (parts.path or "/") + (("?" + parts.query) if parts.query else "")
    conn = _take_conn(host)
    if conn is None:
        if scheme == "https":
            conn = http.client.HTTPSConnection(host, port, timeout=timeout)
        else:
            conn = http.client.HTTPConnection(host, port, timeout=timeout)
    headers = {"User-Agent": UA, "Accept-Encoding": "identity"}
    if max_bytes:
        headers["Range"] = f"bytes=0-{int(max_bytes) - 1}"
    try:
        conn.request("GET", path, headers=headers)
        resp = conn.getresponse()
        status, loc, body = resp.status, resp.getheader("Location"), resp.read()
    except Exception:
        try:
            conn.close()
        except Exception:  # noqa: BLE001
            pass
        raise
    if resp.will_close:
        try:
            conn.close()
        except Exception:  # noqa: BLE001
            pass
    elif not _give_conn(host, conn):
        try:
            conn.close()
        except Exception:  # noqa: BLE001
            pass
    return status, loc, body


def http_get_with_url(url: str, timeout: int = 30, retries: int = 3,
                      max_bytes: int | None = None) -> tuple[str, bytes]:
    """GET 并返回 (最终 URL, body)；复用 keep-alive 连接，5xx/网络错误自动重试。"""
    last: Exception | None = None
    for attempt in range(retries):
        try:
            cur = url
            for _hop in range(6):
                status, loc, body = _http_once(cur, timeout, max_bytes)
                if status in (301, 302, 303, 307, 308) and loc:
                    cur = urljoin(cur, loc)
                    continue
                if status in (404, 410):
                    raise FetchError(f"{status} {url}")
                if status >= 400:
                    raise RuntimeError(f"HTTP {status} {cur}")
                return cur, body
            raise RuntimeError(f"too many redirects: {url}")
        except FetchError:
            raise
        except Exception as e:  # noqa: BLE001
            last = e
        if attempt + 1 < retries:
            time.sleep(0.4 * (attempt + 1))
    raise FetchError(f"failed {url}: {last}")


def http_get(url: str, timeout: int = 30, retries: int = 3,
             max_bytes: int | None = None) -> bytes:
    return http_get_with_url(url, timeout, retries, max_bytes)[1]


_ATTR = re.compile(r'([A-Z0-9-]+)=("([^"]*)"|[^,]*)')


def _attrs(line: str) -> dict[str, str]:
    out = {}
    for m in _ATTR.finditer(line):
        out[m.group(1)] = (m.group(3) if m.group(3) is not None else m.group(2)).strip()
    return out


@dataclass
class MasterPlaylist:
    text: str
    base_url: str  # 解析相对 URI 用（manifest 的目录）

    def absolute(self, uri: str) -> str:
        if uri.startswith("http"):
            return uri
        if uri.startswith("/"):
            return "https://hls.ted.com" + uri
        return self.base_url.rstrip("/") + "/" + uri

    def _media(self, kind: str) -> list[dict]:
        rows = []
        for line in self.text.splitlines():
            if line.startswith("#EXT-X-MEDIA:") and f"TYPE={kind}" in line:
                a = _attrs(line)
                rows.append(a)
        return rows

    def subtitles(self) -> list[dict]:
        rows = []
        for a in self._media("SUBTITLES"):
            rows.append({"lang": a.get("LANGUAGE", a.get("NAME", "")).lower(),
                         "name": a.get("NAME", ""),
                         "uri": self.absolute(a.get("URI", ""))})
        return rows

    def audio_tracks(self) -> list[dict]:
        rows = []
        for a in self._media("AUDIO"):
            rows.append({"group": a.get("GROUP-ID", ""), "name": a.get("NAME", ""),
                         "uri": self.absolute(a.get("URI", ""))})
        return rows

    def variants(self) -> list[dict]:
        out, lines = [], self.text.splitlines()
        for i, line in enumerate(lines):
            if line.startswith("#EXT-X-STREAM-INF:"):
                a = _attrs(line)
                uri = lines[i + 1].strip() if i + 1 < len(lines) else ""
                out.append({"bandwidth": int(a.get("BANDWIDTH", 0) or 0),
                            "resolution": a.get("RESOLUTION", ""),
                            "uri": self.absolute(uri)})
        return sorted(out, key=lambda v: v["bandwidth"])


def load_master(talk_id: str, retries: int = 5) -> MasterPlaylist:
    ref = str(talk_id)
    url = ref if ref.startswith("http") else HLS_BASE.format(tid=ref)
    try:
        final, raw = http_get_with_url(url, timeout=30, retries=retries)
    except FetchError as e:
        msg = str(e)
        if msg.startswith("404 ") or msg.startswith("410 "):
            raise FetchError(f"master {talk_id}: HTTP {msg.split(' ', 1)[0]}") from e
        raise FetchError(f"master {talk_id}: {msg}") from e
    base = final.rsplit("/", 1)[0]
    return MasterPlaylist(text=raw.decode("utf-8", "replace"), base_url=base)


# ---------------------------------------------------------------- 字幕

_SEG_RE = re.compile(r"\?segment=(\d+)")


def _playlist_segments(index_text: str, base_uri: str) -> list[str]:
    urls = []
    for line in index_text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("http"):
            urls.append(line)
        else:
            urls.append(base_uri.rsplit("/", 1)[0] + "/" + line.lstrip("/"))
    return urls


_subtitle_segments = _playlist_segments


def fetch_subtitles(lang: str, talk_id: str, master: MasterPlaylist | None = None,
                    index_uri: str | None = None) -> list[Cue]:
    """取某一语言的整条字幕。index_uri 可直接给（形状 .../subtitles/zh-cn.m3u8）。"""
    if index_uri is None:
        master = master or load_master(talk_id)
        subs = {s["lang"]: s for s in master.subtitles()}
        if lang not in subs:
            raise FetchError(f"no subtitle track {lang} for {talk_id} (have {sorted(subs)})")
        index_uri = subs[lang]["uri"]

    text = http_get(index_uri).decode("utf-8", "replace")
    segs = _subtitle_segments(text, index_uri)

    cues: list[Cue] = []
    if segs:  # 分段索引
        with ThreadPoolExecutor(max_workers=6) as ex:
            for body in ex.map(lambda u: http_get(u, retries=4), segs):
                cues.extend(parse_vtt(body.decode("utf-8", "replace")))
    else:  # 直接就是 vtt
        cues = parse_vtt(text)

    uniq: dict[tuple[int, str], Cue] = {}
    for c in cues:
        uniq.setdefault((c.start_ms, c.text), c)
    out = sorted(uniq.values(), key=lambda c: (c.start_ms, c.end_ms))
    if not out:
        raise FetchError(f"empty subtitles {lang} {talk_id}")
    return out


# ---------------------------------------------------------------- 音频

def fetch_audio(talk_id: str, out_path: str | Path, master: MasterPlaylist | None = None,
                ffmpeg: str | None = None, bitrate: str = "64k") -> Path:
    """把音频轨的 TS 分片拼成一个 m4a。需要 ffmpeg。"""
    master = master or load_master(talk_id)
    tracks = master.audio_tracks()
    if not tracks:
        raise FetchError(f"no audio track for {talk_id}")
    audio_uri = tracks[0]["uri"]
    index_text = http_get(audio_uri).decode("utf-8", "replace")
    segs = _subtitle_segments(index_text, audio_uri)
    if not segs:
        raise FetchError(f"no audio segments for {talk_id}")

    ffmpeg = ffmpeg or find_ffmpeg()
    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        con = Path(td) / "segs.txt"
        lines = ["ffconcat version 1.0"]
        with ThreadPoolExecutor(max_workers=6) as ex:
            paths = list(ex.map(lambda u: _download_seg(u, td), segs))
        for p in paths:
            lines.append(f"file '{p}'")
        con.write_text("\n".join(lines), encoding="utf-8")
        cmd = [ffmpeg, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0",
               "-i", str(con), "-vn", "-c:a", "aac", "-b:a", bitrate, str(out_path)]
        subprocess.run(cmd, check=True, capture_output=True)
    if not out_path.exists() or out_path.stat().st_size < 1000:
        raise FetchError(f"audio mux failed for {talk_id}")
    return out_path


def _download_seg(url: str, td: str) -> str:
    p = Path(td) / (re.sub(r"[^A-Za-z0-9]+", "_", url)[-60:] + ".ts")
    p.write_bytes(http_get(url))
    return str(p)


# ---------------------------------------------------------------- 视频

def _video_height(resolution: str) -> int:
    m = re.search(r"x(\d+)$", resolution or "")
    return int(m.group(1)) if m else 0


def pick_video_variant(master: MasterPlaylist, max_height: int = 720) -> dict:
    """挑不超过 max_height 的最高档（同高度取最高码率）；都超限则取最小档。"""
    variants = master.variants()
    if not variants:
        raise FetchError("no video variants in master playlist")
    within = [v for v in variants if 0 < _video_height(v.get("resolution", "")) <= max_height]
    if within:
        return max(within, key=lambda v: (_video_height(v["resolution"]), v["bandwidth"]))
    return min(variants, key=lambda v: (_video_height(v.get("resolution", "")) or 10**9,
                                        v["bandwidth"]))


def fetch_video(talk_id: str, out_path: str | Path, master: MasterPlaylist | None = None,
                max_height: int = 720, ffmpeg: str | None = None,
                workers: int = 6, progress=None) -> Path:
    """下载视频分片 + 音频分片，-c copy 混流成可 Range 拖动的 mp4（不重编码）。"""
    master = master or load_master(talk_id)
    variant = pick_video_variant(master, max_height)
    tracks = master.audio_tracks()
    if not tracks:
        raise FetchError(f"no audio track for {talk_id}")
    audio_uri = next((t["uri"] for t in tracks if t.get("name", "").lower() == "high"),
                     tracks[-1]["uri"])

    v_text = http_get(variant["uri"]).decode("utf-8", "replace")
    v_segs = _playlist_segments(v_text, variant["uri"])
    if not v_segs:
        raise FetchError(f"no video segments for {talk_id}")
    a_text = http_get(audio_uri).decode("utf-8", "replace")
    a_segs = _playlist_segments(a_text, audio_uri)
    if not a_segs:
        raise FetchError(f"no audio segments for {talk_id}")
    if progress:
        progress(f"    {variant['resolution']} · 视频 {len(v_segs)} 片 / 音频 {len(a_segs)} 片")

    ffmpeg = ffmpeg or find_ffmpeg()
    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        def dl(job):
            tag, i, url = job
            p = Path(td) / f"{tag}{i:05d}.ts"
            p.write_bytes(http_get(url, retries=6))
            return str(p)

        jobs = ([("v", i, u) for i, u in enumerate(v_segs)]
                + [("a", i, u) for i, u in enumerate(a_segs)])
        with ThreadPoolExecutor(max_workers=workers) as ex:
            paths = list(ex.map(dl, jobs))
        v_paths, a_paths = paths[:len(v_segs)], paths[len(v_segs):]
        v_con, a_con = Path(td) / "v.txt", Path(td) / "a.txt"
        v_con.write_text("\n".join(["ffconcat version 1.0"]
                                    + [f"file '{p}'" for p in v_paths]), encoding="utf-8")
        a_con.write_text("\n".join(["ffconcat version 1.0"]
                                    + [f"file '{p}'" for p in a_paths]), encoding="utf-8")
        cmd = [ffmpeg, "-y", "-loglevel", "error",
               "-f", "concat", "-safe", "0", "-i", str(v_con),
               "-f", "concat", "-safe", "0", "-i", str(a_con),
               "-map", "0:v:0", "-map", "1:a:0", "-c", "copy",
               "-bsf:a", "aac_adtstoasc", "-movflags", "+faststart", str(out_path)]
        try:
            subprocess.run(cmd, check=True, capture_output=True)
        except subprocess.CalledProcessError as e:
            err = e.stderr.decode("utf-8", "replace") if isinstance(e.stderr, bytes) else (e.stderr or "")
            raise FetchError(f"ffmpeg mux failed for {talk_id}: {err.strip()[-300:]}") from e
    if not out_path.exists() or out_path.stat().st_size < 100_000:
        raise FetchError(f"video mux failed for {talk_id}")
    return out_path


def find_ffmpeg() -> str:
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    try:
        import imageio_ffmpeg  # type: ignore

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception as e:  # noqa: BLE001
        raise FetchError("找不到 ffmpeg（pip install imageio-ffmpeg 或系统安装）") from e


def resolve_talk_ref(ref: str) -> str:
    """把 slug 或完整 URL 归一化。数字 id 原样返回。"""
    ref = ref.strip()
    m = re.search(r"/talks/([a-z0-9_]+)", ref)
    if m:
        return m.group(1)
    return ref


# ---------------------------------------------------------------- 元数据（GraphQL / 页面解析）

_GRAPHQL_CACHE: dict | None = None
_PAGE_CACHE: dict | None = None
_PAGE_STREAM_RE = re.compile(
    r'"stream":"(https://hls\.ted\.com/project_masters/(\d+)/manifest\.m3u8[^"]*)"')


def _data_catalog() -> Path:
    return Path(__file__).resolve().parents[1] / "data" / "catalog"


def load_graphql_cache() -> dict:
    global _GRAPHQL_CACHE
    if _GRAPHQL_CACHE is None:
        p = _data_catalog() / "_graphql_videos.json"
        try:
            _GRAPHQL_CACHE = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
        except Exception:  # noqa: BLE001
            _GRAPHQL_CACHE = {}
    return _GRAPHQL_CACHE


def page_cache_path() -> Path:
    return _data_catalog() / "_page_videos.json"


def load_page_cache(refresh: bool = False) -> dict:
    global _PAGE_CACHE
    if refresh or _PAGE_CACHE is None:
        p = page_cache_path()
        try:
            _PAGE_CACHE = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
        except Exception:  # noqa: BLE001
            _PAGE_CACHE = {}
    return _PAGE_CACHE


_PAGE_LOCK = threading.RLock()


def save_page_cache(cache: dict) -> None:
    global _PAGE_CACHE
    with _PAGE_LOCK:
        _PAGE_CACHE = cache
        p = page_cache_path()
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding="utf-8")


def cache_page_meta(slug: str, rec: dict) -> None:
    with _PAGE_LOCK:
        cache = load_page_cache()
        cache[slug] = rec
        save_page_cache(cache)


def fetch_page_meta(slug: str) -> dict | None:
    """从 talk 页面 HTML 提取 HLS manifest（TED-Ed 等未收录 GraphQL 的场次）。"""
    if not re.fullmatch(r"[a-z0-9_]+", slug or ""):
        return None
    try:
        html = http_get(f"https://www.ted.com/talks/{slug}", retries=3).decode("utf-8", "replace")
    except FetchError:
        return None
    m = _PAGE_STREAM_RE.search(html)
    if not m:
        ym = re.search(
            r'"external":\{"__typename":"VideoPlayerExternal","service":"YouTube","code":"([A-Za-z0-9_-]{11})"',
            html)
        if not ym:
            return None
        code = ym.group(1)
        return {"slug": slug, "id": f"yt{code}", "youtubeId": code,
                "streamUrl": "", "source": "youtube"}
    stream_url, internal = m.group(1), m.group(2)
    return {
        "slug": slug,
        "id": f"ed{internal}",
        "streamUrl": stream_url,
        "source": "page",
    }


def fetch_talk_meta(slug: str) -> dict | None:
    """取一条 talk 的元数据：页面解析缓存优先（可覆盖失效 GraphQL id），其次 GraphQL。"""
    rec = load_page_cache().get(slug)
    if rec:
        return dict(rec)
    rec = load_graphql_cache().get(slug)
    if rec:
        return dict(rec)
    return None
