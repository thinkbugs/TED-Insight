#!/usr/bin/env python3
"""用 Google Translate 免费批量接口补齐缺失的中文标题/简介 → data/catalog/_title_mt.json。

官方中译（_i18n.json）优先；本缓存仅作兜底（已有 manual 条目保留）。
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pipeline import mt  # noqa: E402

CAT = ROOT / "data" / "catalog"
CACHE = CAT / "_title_mt.json"


def load(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return default


def main() -> int:
    workers = 6
    args = sys.argv[1:]
    if "--jobs" in args:
        workers = int(args[args.index("--jobs") + 1])
    idx = load(ROOT / "data" / "index.json", {"talks": []})["talks"]
    i18n = load(CAT / "_i18n.json", {})
    cat = {t["slug"]: t for t in load(CAT / "talks.json", {"talks": []})["talks"]}
    cache = load(CACHE, {})

    jobs = []  # (slug, field, text)
    seen = set()
    for t in idx:
        slug = t["slug"]
        zh = i18n.get(slug) or {}
        rec = cache.get(slug) or {}
        title = (t.get("title") or "").strip()
        if title and not zh.get("titleZh") and not rec.get("titleZh"):
            jobs.append((slug, "titleZh", title))
        desc = (cat.get(slug, {}).get("description") or "").strip()
        if desc and not zh.get("descriptionZh") and not rec.get("descriptionZh"):
            jobs.append((slug, "descriptionZh", desc[:900]))
    print(f"待翻译元数据 {len(jobs)} 条（title {sum(1 for j in jobs if j[1]=='titleZh')} / desc {sum(1 for j in jobs if j[1]=='descriptionZh')}）", flush=True)
    if not jobs:
        return 0
    t0 = time.time()
    vals = mt.translate_texts([j[2] for j in jobs], workers=workers, max_items=14, max_url=6800,
                              progress=lambda a, b: print(f"  进度 {a}/{b} · {time.time()-t0:.0f}s", flush=True) if a == b else None)
    ok = fail = 0
    for (slug, field, _txt), val in zip(jobs, vals):
        if val:
            rec = cache.setdefault(slug, {})
            rec[field] = val.strip()
            rec.setdefault("source", "google")
            rec["at"] = int(time.time())
            ok += 1
        else:
            fail += 1
    CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"完成：成功 {ok} / 失败 {fail} / 缓存 {len(cache)} 条 · {time.time()-t0:.0f}s", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
