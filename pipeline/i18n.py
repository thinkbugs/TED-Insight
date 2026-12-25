"""拉取 TED 官方中文本地化标题/简介（talk 页面 ?language=zh-cn / zh-tw）。

og:title / og:description 位于 HTML 头部前 3KB，用 Range 前缀读取（32KB）即可，
比整页 250KB 快一个数量级。结果落盘 data/catalog/_i18n.json。
"""
from __future__ import annotations

import html as H
import json
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from . import ted_source as ts

ROOT = Path(__file__).resolve().parents[1]
CACHE_PATH = ROOT / "data" / "catalog" / "_i18n.json"

_OG_TITLE = re.compile(r'<meta[^>]+property="og:title"[^>]+content="([^"]*)"', re.I)
_OG_DESC = re.compile(r'<meta[^>]+property="og:description"[^>]+content="([^"]*)"', re.I)
_CJK = re.compile(r"[\u4e00-\u9fff]")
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
        CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding="utf-8")


def cache_meta(slug: str, rec: dict) -> None:
    with _LOCK:
        c = load_cache()
        c[slug] = rec
        save_cache(c)


def fetch_i18n(slug: str, prefer: str = "zh-cn") -> dict:
    order = [prefer] + [x for x in ("zh-cn", "zh-tw") if x != prefer]
    for lang in order:
        try:
            _, body = ts.http_get_with_url(
                f"https://www.ted.com/talks/{slug}?language={lang}",
                timeout=20, retries=3, max_bytes=32768)
        except Exception:  # noqa: BLE001
            continue
        h = body.decode("utf-8", "replace")
        tm = _OG_TITLE.search(h)
        dm = _OG_DESC.search(h)
        title = H.unescape(tm.group(1)).strip() if tm else ""
        desc = H.unescape(dm.group(1)).strip() if dm else ""
        if _CJK.search(title) or _CJK.search(desc):
            return {
                "slug": slug,
                "titleZh": title if _CJK.search(title) else "",
                "descriptionZh": desc if _CJK.search(desc) else "",
                "locale": lang,
            }
    return {"slug": slug, "titleZh": "", "descriptionZh": "", "locale": ""}


def enrich(slugs: list[tuple[str, str]], jobs: int = 16, limit: int = 0,
           force: bool = False, progress=None) -> dict:
    """slugs: [(slug, prefer_locale)]。已有缓存（titleZh 非空或 locale 为空）默认跳过。"""
    cache = dict(load_cache(refresh=True))
    need = []
    for slug, prefer in slugs:
        rec = cache.get(slug)
        if not force and rec is not None:
            continue
        need.append((slug, prefer or "zh-cn"))
    if limit and limit > 0:
        need = need[:limit]
    ok = fail = done = 0
    t0 = time.time()
    if progress:
        progress(f"待拉取中文本地化 {len(need)} 场（已有缓存 {len(cache)}）")

    def work(item):
        slug, prefer = item
        return fetch_i18n(slug, prefer)

    with ThreadPoolExecutor(max_workers=max(1, jobs)) as ex:
        futs = {ex.submit(work, it): it for it in need}
        for fut in as_completed(futs):
            done += 1
            try:
                rec = fut.result()
            except Exception:  # noqa: BLE001
                rec = None
            if rec:
                cache[rec["slug"]] = rec
                if rec.get("titleZh") or rec.get("descriptionZh"):
                    ok += 1
                else:
                    fail += 1
            if done % 100 == 0 or done == len(need):
                save_cache(cache)
                if progress:
                    progress(f"进度 {done}/{len(need)} · 有中文 {ok} · 无中文 {fail} · {time.time() - t0:.0f}s")
    save_cache(cache)
    if progress:
        progress(f"本地化完成：有中文 {ok} / 无中文 {fail} / 缓存共 {len(cache)} 场")
    return {"ok": ok, "empty": fail, "total": len(cache)}
