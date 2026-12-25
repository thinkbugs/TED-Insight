"""把一场 talk 从抓取到落盘串起来：英文轨 → 句子 → 中文 → 单元 → 质检 → JSON。"""
from __future__ import annotations

import json
import os
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from . import ted_source as ts
from .align import layout
from .qa import check_talk
from .segment import build_sentences
from .translate import align_reference, translate_sentences
from .vtt import cues_to_vtt, has_cjk


def _p(msg: str) -> None:
    print(msg, flush=True)


def _write_json_atomic(path: Path, obj) -> None:
    tmp = path.with_name(f"{path.name}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, path)


def save_en_vtt(data_dir: Path, talk_id: str, cues) -> Path:
    p = Path(data_dir) / "raw" / f"{talk_id}.en.vtt"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(cues_to_vtt(cues), encoding="utf-8")
    return p


def _attach_media(talk: dict, data_dir: Path, master, *, download_audio: bool,
                  download_video: bool, video_height: int, progress) -> None:
    """下载媒体并写回 talk['media']：视频优先（mp4 含音轨），失败回退 m4a。"""
    talk_id = talk["id"]
    if download_video:
        progress(f"[5/5] 下载并混流视频（≤{video_height}p）")
        try:
            mp4 = data_dir / "media" / f"{talk_id}.mp4"
            ts.fetch_video(talk_id, mp4, master=master, max_height=video_height,
                           progress=progress)
            talk["media"] = f"data/media/{talk_id}.mp4"
            talk["mediaType"] = "video"
            talk["mediaNotes"] = f"video ≤{video_height}p + audio, {mp4.stat().st_size / 1e6:.1f}MB via hls"
            return
        except Exception as e:  # noqa: BLE001
            talk["mediaNotes"] = f"视频下载失败: {e}"
            progress(f"    视频失败: {e} → 回退音频")
    if download_audio or download_video:
        existing = talk.get("media") or ""
        mp = data_dir / "media" / f"{talk_id}.m4a"
        if existing.endswith(".m4a") and mp.exists():
            progress(f"    保留已有音频 {mp.stat().st_size / 1e6:.1f}MB")
            if not talk.get("mediaType"):
                talk["mediaType"] = "audio"
            return
        progress("[5/5] 下载并混流音频")
        try:
            ts.fetch_audio(talk_id, mp, master=master)
            talk["media"] = f"data/media/{talk_id}.m4a"
            talk["mediaType"] = "audio"
            talk["mediaNotes"] = f"audio {mp.stat().st_size / 1e6:.1f}MB via hls audio track"
        except Exception as e:  # noqa: BLE001
            talk["mediaNotes"] = f"音频下载失败: {e}"
            progress(f"    音频失败: {e}")


def build_talk(talk_id: str, meta: dict, data_dir, zh_mode: str = "reference",
               zh_lang: str = "zh-cn", llm_cfg: dict | None = None,
               glossary_path: str | None = None, download_audio: bool = True,
               download_video: bool = False, video_height: int = 720,
               stream_url: str | None = None, youtube_id: str | None = None,
               force: bool = False, progress=_p) -> dict:
    data_dir = Path(data_dir)
    out = data_dir / "talks" / f"{talk_id}.json"
    if out.exists() and not force:
        try:
            old = json.loads(out.read_text(encoding="utf-8"))
            if isinstance(old.get("sentences"), list) and old.get("qa") is not None:
                media = old.get("media", "")
                upgrade_video = download_video and not media.endswith(".mp4")
                upgrade_audio = download_audio and not media
                if not (upgrade_video or upgrade_audio):
                    progress(f"[skip] {talk_id} 已有成品（--force 可重建）")
                    return old
                kind = "视频" if upgrade_video else "音频"
                progress(f"[media] {talk_id} 已有成品，只补{kind}")
                master = ts.load_master(stream_url or talk_id)
                _attach_media(old, data_dir, master, download_audio=download_audio,
                              download_video=upgrade_video, video_height=video_height,
                              progress=progress)
                old.setdefault("streamUrl", stream_url or f"https://hls.ted.com/talks/{talk_id}.m3u8")
                old["qa"] = check_talk(old)
                _write_json_atomic(out, old)
                return old
        except Exception:  # noqa: BLE001
            pass

    zh_meta = {"mode": zh_mode, "lang": zh_lang, "generatedAt": int(time.time())}
    sentences = []
    master = None
    if youtube_id and not stream_url:
        progress(f"[1/5] YouTube 外链 {youtube_id}（无 TED 字幕）")
        zh_meta["note"] = "YouTube 外链 · 无 TED 字幕"
        zh_meta["tag"] = ""
    else:
        progress(f"[1/5] 取 master playlist {talk_id}")
        master = ts.load_master(stream_url or talk_id)
        subs = {s["lang"]: s for s in master.subtitles()}

        progress("[2/5] 下载英文字幕")
        en_lang = "en" if "en" in subs else next(iter(subs), None)
        if not en_lang:
            progress("    TED 无字幕轨 → 仅入库视频流（无逐句字幕）")
            zh_meta["note"] = "TED 无字幕轨"
            zh_meta["tag"] = ""
            sentences = []
        else:
            zh_cand = ([l for l in (zh_lang, "zh-cn", "zh-tw", "zh") if l in subs]
                       if zh_mode in ("reference", "auto") else [])
            zh_cues = None
            if zh_cand:
                with ThreadPoolExecutor(max_workers=2) as ex:
                    f_en = ex.submit(ts.fetch_subtitles, en_lang, talk_id, master)
                    f_zh = ex.submit(ts.fetch_subtitles, zh_cand[0], talk_id, master)
                    en_cues, zh_cues = f_en.result(), f_zh.result()
            else:
                en_cues = ts.fetch_subtitles(en_lang, talk_id, master=master)
            save_en_vtt(data_dir, talk_id, en_cues)
            sentences = build_sentences(en_cues)

            progress(f"[3/5] 中文字幕（mode={zh_mode}）")
            if zh_mode not in ("reference", "llm", "mt", "auto"):
                raise ValueError(f"未知 zh_mode {zh_mode}")
            if zh_mode in ("reference", "auto"):
                if zh_cand and zh_cues is not None:
                    hit = align_reference(sentences, zh_cues)
                    zh_meta["lang"] = zh_cand[0]
                    zh_meta["tag"] = zh_cand[0]
                    zh_meta["note"] = f"TED 官方字幕 · 命中 {hit}/{len(sentences)}"
                    progress(f"    官方中文字幕命中 {hit}/{len(sentences)}")
                    if hit / max(1, len(sentences)) < 0.9:
                        zh_meta["note"] += "（未命中句子为空，可再跑 --zh llm / mt 补齐）"
                else:
                    zh_meta["note"] = "TED 无中文轨"
                    progress("    TED 无中文轨" + (" → 使用 MT 生成中文字幕" if zh_mode == "auto" else " → 全部留空，可再跑 --zh llm / mt"))
            elif zh_mode == "llm":
                from .translate import load_glossary

                glossary = load_glossary(glossary_path)
                cfg = dict(llm_cfg or {})
                if glossary:
                    cfg["glossary"] = glossary
                n = translate_sentences(sentences, cfg, progress=lambda a, b: progress(f"    LLM {a}/{b}"))
                zh_meta["note"] = f"LLM 翻译 · 补 {n} 句"
                zh_meta["tag"] = "llm"
                zh_meta["model"] = cfg.get("model") or "gpt-4o-mini"
            if zh_mode in ("mt", "auto"):
                from .mt import fill_sentence_objects

                progress("    MT 翻译缺失句子…")
                n_mt, _fails = fill_sentence_objects(sentences,
                                                      progress=lambda a, b: progress(f"    MT {a}/{b}"))
                if n_mt:
                    zh_meta["mt"] = int(zh_meta.get("mt") or 0) + n_mt
                    if not zh_meta.get("tag"):
                        zh_meta["tag"] = "mt"
                    old_note = zh_meta.get("note") or ""
                    if "无中文" in old_note or "无字幕" in old_note:
                        old_note = ""
                    zh_meta["note"] = ((old_note + " · ") if old_note else "") + f"MT 翻译补齐 {n_mt} 句"
                    progress(f"    MT 翻译补齐 {n_mt} 句")

            progress("[4/5] 排版中文单元")
            for s in sentences:
                if s.zh:
                    layout(s, s.zh, max_chars=32)

    dur = int(meta.get("durationSec") or 0) * 1000
    if not dur and sentences:
        dur = sentences[-1].end_ms

    talk = {
        "id": str(talk_id),
        "slug": meta.get("slug", ""),
        "title": meta.get("title", ""),
        "titleZh": meta.get("titleZh", ""),
        "speaker": meta.get("speaker", ""),
        "speakerZh": meta.get("speakerZh", ""),
        "event": meta.get("event", ""),
        "year": meta.get("year", ""),
        "topics": meta.get("topics", []),
        "description": meta.get("description", ""),
        "durationMs": dur,
        "sourceUrl": meta.get("sourceUrl") or f"https://www.ted.com/talks/{meta.get('slug', '')}",
        "streamUrl": stream_url or ("" if youtube_id else f"https://hls.ted.com/talks/{talk_id}.m3u8"),
        "youtubeId": youtube_id or "",
        "media": "",
        "mediaType": "youtube" if (youtube_id and not stream_url) else "",
        "zhMeta": zh_meta,
        "mediaNotes": "",
        "sentences": [s.to_dict() for s in sentences],
    }

    if (download_audio or download_video) and master is not None:
        _attach_media(talk, data_dir, master, download_audio=download_audio,
                      download_video=download_video, video_height=video_height,
                      progress=progress)

    talk["qa"] = check_talk(talk)
    out.parent.mkdir(parents=True, exist_ok=True)
    _write_json_atomic(out, talk)
    return talk


def rebuild_index(data_dir) -> dict:
    data_dir = Path(data_dir)
    talks = []
    for f in sorted((data_dir / "talks").glob("*.json")):
        try:
            t = json.loads(f.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            continue
        qa = t.get("qa") or {}
        sents = t.get("sentences") or []
        has_zh = any(has_cjk(s.get("zh", "")) for s in sents)
        talks.append({
            "id": t["id"], "slug": t.get("slug", ""), "title": t.get("title", ""),
            "titleZh": t.get("titleZh", ""), "speaker": t.get("speaker", ""),
            "event": t.get("event", ""), "year": t.get("year", ""),
            "topics": t.get("topics", []), "durationMs": t.get("durationMs", 0),
            "media": t.get("media", ""), "mediaType": t.get("mediaType", ""),
            "streamUrl": t.get("streamUrl", ""), "youtubeId": t.get("youtubeId", ""),
            "sentenceCount": len(sents),
            "zhTag": (t.get("zhMeta") or {}).get("tag", ""),
            "coverage": qa.get("coverage", 0), "hasChinese": has_zh,
        })
    talks.sort(key=lambda x: x["title"].lower())
    idx = {"updatedAt": int(time.time()), "talks": talks}
    (data_dir / "index.json").write_text(json.dumps(idx, ensure_ascii=False), encoding="utf-8")
    return idx
