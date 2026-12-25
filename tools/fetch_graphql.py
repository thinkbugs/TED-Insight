#!/usr/bin/env python3
"""用 ted.com 自己的 GraphQL 端点抓全量 video 元数据（沙箱可直连，无需浏览器）。

Query.videos(first: 50, after: <offset>) -> 每页最多 50 条；node 字段：
  id(数字 talk id，即 hls.ted.com/talks/{id}.m3u8 所需) / slug / title / duration(秒)
  presenterDisplayName / topics{nodes{slug,name}} / description / publishedAt / recordedOn / language
"""
from __future__ import annotations

import json
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "catalog" / "_graphql_videos.json"
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126 Safari/537.36")

Q = """query($after: String!) {
  videos(first: 50, after: $after) {
    totalCount
    pageInfo { hasNextPage endCursor }
    edges { node {
      id slug title duration presenterDisplayName description publishedAt recordedOn language
      topics { nodes { slug name } }
    } }
  }
}"""


def gq(after: str) -> dict:
    body = json.dumps({"query": Q, "variables": {"after": after}}).encode()
    req = urllib.request.Request(
        "https://www.ted.com/graphql", data=body,
        headers={"content-type": "application/json", "user-agent": UA,
                 "origin": "https://www.ted.com", "referer": "https://www.ted.com/talks"})
    with urllib.request.urlopen(req, timeout=45) as r:
        return json.loads(r.read())


def main() -> int:
    store: dict[str, dict] = {}
    if OUT.exists():
        try:
            old = json.loads(OUT.read_text(encoding="utf-8"))
            store = {k: v for k, v in old.items() if v.get("id")}
        except Exception:  # noqa: BLE001
            store = {}
    after = str(len(store))
    page = 0
    total = 0
    while True:
        for attempt in range(4):
            try:
                r = gq(after)
                break
            except Exception as e:  # noqa: BLE001
                print("retry", attempt, e, flush=True)
                time.sleep(3)
        else:
            print("give up at", after, flush=True)
            break
        d = r.get("data")
        if not d:
            print("graphql error:", json.dumps(r)[:300], flush=True)
            break
        v = d["videos"]
        edges = v["edges"]
        total = v["totalCount"]
        for e in edges:
            n = e["node"]
            store[n["slug"]] = {
                "slug": n["slug"], "id": str(n.get("id") or ""),
                "title": n.get("title") or "",
                "durationSec": n.get("duration") or 0,
                "speaker": n.get("presenterDisplayName") or "",
                "description": (n.get("description") or "")[:1200],
                "publishedAt": n.get("publishedAt") or "",
                "recordedOn": n.get("recordedOn") or "",
                "language": n.get("language") or "",
                "topics": [t["slug"] for t in (n.get("topics") or {}).get("nodes", [])],
                "topicNames": [t["name"] for t in (n.get("topics") or {}).get("nodes", [])],
            }
        page += 1
        pi = v["pageInfo"]
        after = pi["endCursor"]
        if page % 5 == 0:
            OUT.write_text(json.dumps(store, ensure_ascii=False), encoding="utf-8")
            print(f"page {page} total {total} got {len(store)}", flush=True)
        if not pi["hasNextPage"] or not edges:
            break
        time.sleep(0.3)
    OUT.write_text(json.dumps(store, ensure_ascii=False), encoding="utf-8")
    print("DONE", len(store), "totalCount", total, flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
