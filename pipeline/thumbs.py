"""封面图解析：用 TED oEmbed 取 thumbnail_url（pi.tedcdn.com，CORS *）。

结果落盘 data/catalog/_thumbs.json；服务端 /api/thumb/{slug} 可懒加载并回填缓存，
CLI 可批量预热首页/精选/趋势所需封面。
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from . import ted_source as ts

ROOT = Path(__file__).resolve().parents[1]
_DATA = Path(os.environ.get("TED_DATA_DIR") or (ROOT / "data"))
CACHE_PATH = _DATA / "catalog" / "_thumbs.json"
_LOCK = threading.RLock()
_CACHE: dict | None = None


def load_cache(refresh: bool = False) -> dict:
    global _CACHE
    if refresh or _CACHE is None:
        try:
            _CACHE = json.loads(CACHE_PATH.read_text(encoding="utf-8")) if CACHE_PATH.exists() else {}
        except Exception:  # noqa: BLE001
            _CACHE = {}
    return _CACHE


def save_cache(cache: dict) -> None:
    global _CACHE
    with _LOCK:
        _CACHE = cache
        try:
            CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
            CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding="utf-8")
        except Exception:  # noqa: BLE001 - 只读内容资源目录时跳过回写
            pass


def cache_thumb(slug: str, rec: dict) -> None:
    with _LOCK:
        c = load_cache()
        c[slug] = rec
        save_cache(c)


def hd_url(url: str, w: int = 1280, h: int = 720) -> str:
    """把 oEmbed 缩略图 URL 的尺寸参数放大（同一张 2880x1620 原图裁剪）。"""
    if not url:
        return ""
    out = re.sub(r"([?&]w=)\d+", rf"\g<1>{w}", url)
    out = re.sub(r"([?&]h=)\d+", rf"\g<1>{h}", out)
    out = re.sub(r"c=\d+%2C\d+", f"c={w}%2C{h}", out)
    out = re.sub(r"c=\d+,\d+", f"c={w},{h}", out)
    return out


def fetch_thumb(slug: str) -> str | None:
    u = f"https://www.ted.com/services/v1/oembed.json?url=https://www.ted.com/talks/{slug}"
    _, body = ts.http_get_with_url(u, timeout=15, retries=3)
    d = json.loads(body)
    t = (d.get("thumbnail_url") or "").strip()
    return t or None


def get_thumb(slug: str, fetch: bool = True) -> str | None:
    cache = load_cache()
    rec = cache.get(slug)
    if rec is not None:
        return rec.get("thumb") or None
    if not fetch:
        return None
    try:
        thumb = fetch_thumb(slug)
    except Exception:  # noqa: BLE001
        return None
    cache_thumb(slug, {"thumb": thumb or "", "at": int(time.time())})
    return thumb


def enrich(slugs: list[str], jobs: int = 16, limit: int = 0, force: bool = False,
           progress=None) -> dict:
    cache = dict(load_cache(refresh=True))
    need = [s for s in slugs if force or s not in cache]
    if limit and limit > 0:
        need = need[:limit]
    ok = fail = done = 0
    t0 = time.time()
    if progress:
        progress(f"待拉取封面 {len(need)} 场（已有缓存 {len(cache)}）")

    def work(slug):
        return slug, fetch_thumb(slug)

    with ThreadPoolExecutor(max_workers=max(1, jobs)) as ex:
        futs = {ex.submit(work, s): s for s in need}
        for fut in as_completed(futs):
            slug = futs[fut]
            done += 1
            try:
                _, thumb = fut.result()
            except Exception:  # noqa: BLE001
                thumb = None
            if slug not in cache or thumb:
                cache[slug] = {"thumb": thumb or (cache.get(slug) or {}).get("thumb", ""),
                               "at": int(time.time())}
            if thumb:
                ok += 1
            else:
                fail += 1
            if done % 100 == 0 or done == len(need):
                save_cache(cache)
                if progress:
                    progress(f"进度 {done}/{len(need)} · 成功 {ok} · 失败 {fail} · {time.time() - t0:.0f}s")
    save_cache(cache)
    if progress:
        progress(f"封面完成：成功 {ok} / 失败 {fail} / 缓存共 {len(cache)} 场")
    return {"ok": ok, "fail": fail, "cached": len(cache)}
