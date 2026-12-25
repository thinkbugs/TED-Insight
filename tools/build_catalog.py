#!/usr/bin/env python3
"""把抓到的原始快照/片段合成最终目录数据。

输入
  data/catalog/_talks_raw.json      全量 talk（全部类目、全部视频）
  data/catalog/topics.json          387 个官方 topic
  tools/category_tree_src.json      20 个主分类 → 子主题名
  data/catalog/_topic_raw/*.json    主题筛选页抓到的 {topicSlug: [talkSlug,...]}

输出  data/catalog/{talks,topics,topic-talks,category-tree,catalog}.json
"""
from __future__ import annotations

import json
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from pipeline.catalog import finalize_talks, write_catalog  # noqa: E402

CAT = ROOT / "data" / "catalog"


def slugify(name: str) -> str:
    return re.sub(r"\s+", "+", name.strip().lower().replace("&", "and"))


def main() -> int:
    raw = json.loads((CAT / "_talks_raw.json").read_text(encoding="utf-8"))
    store = raw if isinstance(raw, dict) else {t["slug"]: t for t in raw}
    topics = json.loads((CAT / "topics.json").read_text(encoding="utf-8"))["topics"]
    by_name = {t["name"].strip().lower(): t for t in topics}
    by_slug = {t["slug"]: t for t in topics}

    # 0) 合并 GraphQL 权威数据（id / topics / 秒级时长 / 讲者 / 简介 / 发布日期）
    gq_path = CAT / "_graphql_videos.json"
    gq = json.loads(gq_path.read_text(encoding="utf-8")) if gq_path.exists() else {}
    matched = 0
    for slug, rec in gq.items():
        tgt = store.setdefault(slug, {"slug": slug})
        tgt["id"] = rec.get("id", "")
        tgt["title"] = tgt.get("title") or rec.get("title", "")
        tgt["speaker"] = tgt.get("speaker") or rec.get("speaker", "")
        if rec.get("durationSec"):
            tgt["duration"] = tgt.get("duration") or ""
        if rec.get("description"):
            tgt["description"] = rec["description"]
        tgt["publishedAt"] = rec.get("publishedAt", "")
        tgt["recordedOn"] = rec.get("recordedOn", "")
        matched += 1

    # 1) 分类树
    src = json.loads((ROOT / "tools" / "category_tree_src.json").read_text(encoding="utf-8"))
    tree = []
    for c in src["categories"]:
        subs = []
        for s in c["subs"]:
            t = by_slug.get(slugify(s)) or by_name.get(s.strip().lower())
            if not t:
                print(f"  ! 未匹配子主题 {c['name']} / {s}")
                continue
            subs.append({"slug": t["slug"], "name": t["name"]})
        url = "https://www.ted.com/talks?sort=newest&" + "&".join(
            f"topics[{i}]={t['slug']}" for i, t in enumerate(subs)
        )
        tree.append({"name": c["name"], "nameZh": c.get("name_zh", ""), "slug": slugify(c["name"]),
                     "subs": subs, "tedUrl": url})
    (CAT / "category-tree.json").write_text(
        json.dumps({"count": len(tree), "categories": tree}, ensure_ascii=False), encoding="utf-8"
    )

    # 2) talk → topics（GraphQL 权威）+ 主题 → talks
    topic_talks: dict[str, list[str]] = {}
    talk_topics: dict[str, list[str]] = {}
    for slug, rec in gq.items():
        ts_ = [t for t in rec.get("topics", []) if t in by_slug]
        talk_topics[slug] = ts_
        for t in ts_:
            topic_talks.setdefault(t, []).append(slug)

    talks = finalize_talks(store, talk_topics)
    # finalize_talks 只输出固定字段，这里补上 GraphQL 带来的富字段
    for t in talks:
        rec = gq.get(t["slug"])
        if rec:
            t["id"] = rec.get("id", "")
            t["durationMs"] = (rec.get("durationSec") or 0) * 1000
            t["description"] = rec.get("description", "")
            t["publishedAt"] = rec.get("publishedAt", "")
            t["recordedOn"] = rec.get("recordedOn", "")

    payload = write_catalog(ROOT / "data", talks, topics, topic_talks)

    # 3) 覆盖度报告
    total = len(talks)
    with_topics = sum(1 for t in talks if t["topics"])
    with_id = sum(1 for t in talks if t.get("id"))
    report = {
        "generatedAt": int(time.time()),
        "talks": total, "topics": len(topics), "categories": len(tree),
        "graphqlMatched": matched,
        "talksWithId": with_id,
        "talksWithTopics": with_topics,
        "topicsWithTalks": len(topic_talks),
        "subtopicsTotal": sum(len(c["subs"]) for c in tree),
        "subtopicsWithTalks": sum(1 for c in tree for s in c["subs"] if topic_talks.get(s["slug"])),
    }
    (CAT / "coverage.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    print("catalog.json bytes:", (CAT / "catalog.json").stat().st_size)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
