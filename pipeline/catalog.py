"""TED 全站目录（catalog）解析与建构。

数据来源：用户在浏览器里打开 ted.com 得到的两类「可访问性快照文本」
（沙箱直连 ted.com 会被 403），由 tools/ 下的采集脚本落盘后在这里解析：

- 列表页快照  `https://www.ted.com/talks?sort=newest`（含 “Show 24 more” 分页）
- 主题索引页  `https://www.ted.com/topics`
- 主题筛选页  `https://www.ted.com/talks?topics[0]=<slug>`

产物（data/catalog/）：
- talks.json      全量 talk 元数据（id 为 slug 键）
- topics.json     全量主题目录（slug / name）
- topic-talks.json 主题 → talk slug 列表（按主分类聚合）
- catalog.json    打包给前端的合并文件（talks + topics + 索引）
"""
from __future__ import annotations

import json
import re
import time
from pathlib import Path
from typing import Iterable

# 标题里可能自带引号（Why should you read "Waiting for Godot"?），因此标题用贪婪匹配，
# 锚在行尾的 url 上。
TALK_URL_RE = re.compile(
    r' link "(.*)" url="https://www\.ted\.com/talks/([a-z0-9_]+)"'
)
HEADING3_RE = re.compile(r' heading "(.+)" level=3')
STATICTEXT_RE = re.compile(r' StaticText "(.*?)"\s*$')
DUR_RE = re.compile(r'^\d{1,3}:\d{2}(:\d{2})?$')
TOPIC_LINK_RE = re.compile(
    r' link "(.+?) topic" url="https://www\.ted\.com/topics/([^"]+)"'
)
RESULT_RE = re.compile(r'heading "([\d,]+) results? about')


def _lines(text: str) -> list[str]:
    return text.split("\n")


def parse_talk_listing(text: str) -> list[dict]:
    """从 /talks 列表页（或带 topics 筛选的列表页）快照里抽出 talk 条目。"""
    order: dict[str, dict] = {}
    cur: dict | None = None
    for ln in _lines(text):
        m = TALK_URL_RE.search(ln)
        if m:
            slug = m.group(2)
            if slug not in order:
                order[slug] = {
                    "slug": slug,
                    "title": m.group(1).strip(),
                    "speaker": "",
                    "duration": "",
                }
            cur = order[slug]
            continue
        if cur is None:
            continue
        m = HEADING3_RE.search(ln)
        if m:
            cur["title"] = m.group(1).strip()
            continue
        m = STATICTEXT_RE.search(ln)
        if m:
            t = m.group(1).strip()
            if DUR_RE.match(t):
                if not cur["duration"]:
                    cur["duration"] = t
            elif cur["duration"] and not cur["speaker"] and t != cur["title"]:
                cur["speaker"] = t
    return list(order.values())


def parse_result_count(text: str) -> int | None:
    m = RESULT_RE.search(text)
    if not m:
        return None
    return int(m.group(1).replace(",", ""))


def parse_topic_directory(text: str) -> list[dict]:
    """从 /topics 索引页快照抽出全部主题（name + slug）。"""
    seen: dict[str, dict] = {}
    for ln in _lines(text):
        m = TOPIC_LINK_RE.search(ln)
        if not m:
            continue
        name = m.group(1).strip()
        slug = m.group(2).strip()
        if slug.startswith("#") or slug in ("", "topic"):
            continue
        if slug.lower().startswith("skip"):
            continue
        if slug not in seen:
            seen[slug] = {"slug": slug, "name": name}
    return sorted(seen.values(), key=lambda t: t["name"].lower())


def duration_to_ms(text: str) -> int:
    parts = [int(p) for p in text.split(":")] if text else [0]
    while len(parts) < 2:
        parts.insert(0, 0)
    if len(parts) == 2:
        return (parts[0] * 60 + parts[1]) * 1000
    return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000


def merge_talks(store: dict, items: Iterable[dict]) -> int:
    """把一批 talk 合并进 store（键为 slug），返回新增数量。"""
    added = 0
    for it in items:
        slug = it["slug"]
        rec = store.get(slug)
        if rec is None:
            rec = {"slug": slug}
            store[slug] = rec
            added += 1
        for k in ("title", "speaker", "duration"):
            if it.get(k) and not rec.get(k):
                rec[k] = it[k]
    return added


def finalize_talks(store: dict, topic_map: dict | None = None) -> list[dict]:
    """补全派生字段，返回稳定排序的 list。"""
    out = []
    for slug, rec in store.items():
        dur = rec.get("duration", "")
        out.append(
            {
                "slug": slug,
                "title": rec.get("title", ""),
                "speaker": rec.get("speaker", ""),
                "duration": dur,
                "durationMs": duration_to_ms(dur) if dur else 0,
                "topics": (topic_map or {}).get(slug, []),
                "url": f"https://www.ted.com/talks/{slug}",
            }
        )
    return out


def write_catalog(data_dir: Path, talks: list[dict], topics: list[dict],
                  topic_talks: dict[str, list[str]]) -> dict:
    """写出 catalog 文件，并返回给前端用的 config 片段。"""
    cat = Path(data_dir) / "catalog"
    cat.mkdir(parents=True, exist_ok=True)
    payload = {
        "generatedAt": int(time.time()),
        "source": "https://www.ted.com/talks",
        "talkCount": len(talks),
        "topicCount": len(topics),
        "talks": talks,
        "topics": topics,
    }
    (cat / "talks.json").write_text(
        json.dumps({"count": len(talks), "talks": talks}, ensure_ascii=False),
        encoding="utf-8",
    )
    (cat / "topics.json").write_text(
        json.dumps({"count": len(topics), "topics": topics}, ensure_ascii=False),
        encoding="utf-8",
    )
    (cat / "topic-talks.json").write_text(
        json.dumps(topic_talks, ensure_ascii=False), encoding="utf-8"
    )
    (cat / "catalog.json").write_text(
        json.dumps(payload, ensure_ascii=False), encoding="utf-8"
    )
    return payload
