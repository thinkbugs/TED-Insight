#!/usr/bin/env python3
"""导出 TED Insight 静态站点包（适配 GitHub Pages 子路径，例如 /TED-Insight/）。

产物结构：
  <out>/
    index.html               # 站点入口（相对路径资源）
    site/…                   # CSS + JS 模块
    web/engine.js, web/vendor/hls.min.js
    data/talks/{id}.json     # 精简演讲数据 + 内嵌本地认知解析 insight
    data/index.json          # 全站索引（去除了本地 media 路径）
    data/catalog/…           # 目录 / 分类 / 主题 / i18n / 标题 / 封面映射
    data/site/home.json, trends.json
    data/manifest.json       # 数据集清单与接入说明
    data/README.md, README.md

为什么不直接上传 data/talks（953MB）+ data/raw（122MB）：
  - Pages/仓库体积限制（1GB），raw VTT 与 words/units/qa 对前端无用；
  - 精简后内嵌本地解析，单场详情只需一次请求（约 10–40KB）。
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from pipeline import insight as INS  # noqa: E402

EXPORT_VERSION = "2.1.0"
BASE_URL = "https://callmind.yunti.uno/TED-Insight/"

CATALOG_FILES = [
    "catalog.json", "topics.json", "category-tree.json", "topic-talks.json",
    "_i18n.json", "_title_mt.json", "_thumbs.json",
]
SITE_FILES = ["home.json", "trends.json"]


def _dump(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def _compact_talk(full: dict, meta: dict, insight: dict) -> dict:
    sentences = [
        {"id": s.get("id"), "startMs": s.get("startMs"), "endMs": s.get("endMs"),
         "en": s.get("en", ""), "zh": s.get("zh", "")}
        for s in (full.get("sentences") or [])
    ]
    return {
        "id": str(full.get("id", "")),
        "slug": full.get("slug") or meta.get("slug") or "",
        "title": full.get("title") or meta.get("title") or "",
        "titleZh": meta.get("titleZh") or full.get("titleZh") or "",
        "speaker": full.get("speaker") or meta.get("speaker") or "",
        "durationMs": int(full.get("durationMs") or meta.get("durationMs") or 0),
        "topics": full.get("topics") or meta.get("topics") or [],
        "description": meta.get("description") or full.get("description") or "",
        "descriptionZh": meta.get("descriptionZh") or "",
        "streamUrl": full.get("streamUrl") or meta.get("streamUrl") or "",
        "youtubeId": full.get("youtubeId") or meta.get("youtubeId") or "",
        "media": "",
        "sentences": sentences,
        "insight": insight,
    }


def _manifest(counts: dict, generated_at: int) -> dict:
    return {
        "name": "TED Insight Dataset",
        "version": EXPORT_VERSION,
        "generatedAt": generated_at,
        "baseUrl": BASE_URL,
        "format": "static-json",
        "formatNotes": (
            "采用纯静态 JSON（无 XML、无需自建 API）：GitHub Pages 无服务端，静态 JSON 可直接 CDN 缓存、"
            "按需拉取单场文件；相比 XML 体积更小、浏览器原生 JSON.parse 更快；相比 API 无需运维且可离线镜像。"
        ),
        "counts": counts,
        "files": {
            "manifest": "data/manifest.json",
            "index": "data/index.json",
            "catalog": "data/catalog/catalog.json",
            "categories": "data/catalog/category-tree.json",
            "topicTalks": "data/catalog/topic-talks.json",
            "topics": "data/catalog/topics.json",
            "i18n": "data/catalog/_i18n.json",
            "titleMt": "data/catalog/_title_mt.json",
            "thumbs": "data/catalog/_thumbs.json",
            "home": "data/site/home.json",
            "trends": "data/site/trends.json",
            "talk": "data/talks/{id}.json",
        },
        "access": {
            "base": BASE_URL,
            "talkUrl": BASE_URL + "data/talks/{id}.json",
            "indexUrl": BASE_URL + "data/index.json",
            "fetchExample": "const r = await fetch('data/talks/194922.json'); const talk = await r.json();",
            "curlExample": f"curl -s {BASE_URL}data/talks/194922.json | python3 -m json.tool | head",
        },
        "talkSchema": {
            "id": "string · 唯一 id（GraphQL 数字 / ed{internal} / yt{code}）",
            "slug": "string · TED slug",
            "title": "string · 英文标题",
            "titleZh": "string · 中文标题（全站 100% 覆盖）",
            "speaker": "string",
            "durationMs": "number · 时长（毫秒）",
            "topics": "string[] · 主题 slug 列表",
            "description": "string · 英文简介",
            "descriptionZh": "string · 中文简介",
            "streamUrl": "string · 在线 HLS master 地址（可直接交给 hls.js / Safari）",
            "youtubeId": "string · 仅 YouTube 外链场次有值（iframe 播放）",
            "media": "string · 静态版固定为空（不托管视频/音频文件）",
            "sentences": "[{id, startMs, endMs, en, zh}] · 逐句双语字幕（含人工/官方/MT 中文）",
            "insight": "object · 预计算本地规则认知解析（core / cognitive / valueModel / thoughtChain / speechModel / quotes / vocab / deepAnalysis）",
        },
        "indexEntrySchema": {
            "id": "string", "slug": "string", "title": "string", "speaker": "string",
            "durationMs": "number", "topics": "string[]", "sentenceCount": "number",
            "coverage": "number", "hasChinese": "boolean", "zhTag": "string",
            "streamUrl": "string", "youtubeId": "string",
        },
        "notes": [
            "视频不落库：HLS 直接播放 hls.ted.com / project_masters 流；YouTube 场次用 iframe。",
            "封面图直接引用 pi.tedcdn.com（data/catalog/_thumbs.json 为 slug→URL 映射，CORS *）。",
            "raw VTT、words/units/qa、本地 mp4/m4a 不随静态包发布（raw 可由 sentences.en 还原，视频走在线流）。",
            "完整功能（账号登录、AI 深度解析、演讲稿工坊、趋势 AI 研判、在线生成字幕）需本地 Python 服务。",
        ],
    }


def _data_readme(counts: dict, generated_at: int) -> str:
    return f"""# TED-Insight 数据集（静态 JSON）

版本 `{EXPORT_VERSION}` · 生成时间 `{time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(generated_at))}` · 访问根地址：`{BASE_URL}`

> 接入方式结论：**静态 JSON + 按需单场文件** 是最适合 GitHub Pages 的方案。
> XML 冗余且解析慢；自建 API 需要服务器/运维且 Pages 不支持；静态 JSON 浏览器原生 `fetch` 即可、可被 CDN 缓存、可按需只加载打开的那一场。

## 数据规模

- 演讲：**{counts['talks']}** 场（全部内嵌 `insight` 本地认知解析）
- 有字幕并带中文：**{counts['withSubtitles']}** 场（占全部演讲 {counts['withChinesePct']}%；有字幕场次中文覆盖 {counts['zhCoveragePct']}%）
- 主题：{counts['topics']} 个 · 主分类：{counts['categories']} 个
- 封面：{counts['thumbs']} 场（远程 TED CDN，不占仓库）
- 视频：不落库，{counts['hls']} 场在线 HLS + {counts['youtube']} 场 YouTube 外链

## 文件结构

```
data/
├── manifest.json              # 数据集清单、字段 schema、接入示例
├── index.json                 # 全站索引（7772 条，列表/搜索/统计用，约几 MB）
├── talks/{{id}}.json           # 单场完整数据（含逐句中英字幕 + insight），按需 fetch
├── catalog/
│   ├── catalog.json           # 全站目录（标题/讲者/时长/主题/简介/发布时间）
│   ├── category-tree.json     # 20 主分类 → 273 子主题
│   ├── topic-talks.json       # 主题 → talk slug 列表
│   ├── topics.json            # 387 个官方主题
│   ├── _i18n.json             # TED 官方中文标题/简介
│   ├── _title_mt.json         # 补充中文标题/简介（机翻+人工）
│   └── _thumbs.json           # slug → TED CDN 封面 URL
├── site/
│   ├── home.json              # 首页 Hero/合集/分类/升温主题
│   └── trends.json            # 趋势洞察数据
└── README.md
```

## 快速接入

### 1. 浏览器 / 你的前端

```js
// 相对当前站点路径，或使用绝对地址
const BASE = 'https://callmind.yunti.uno/TED-Insight/';

const index = await fetch(BASE + 'data/index.json').then(r => r.json());       // 全站索引
const catalog = await fetch(BASE + 'data/catalog/catalog.json').then(r => r.json());
const talk = await fetch(BASE + 'data/talks/194922.json').then(r => r.json()); // 单场（含字幕+解析）

// 播放视频：HLS 用 hls.js；YouTube 场次用 iframe
// talk.streamUrl → new Hls().loadSource(talk.streamUrl)
// talk.youtubeId → https://www.youtube.com/embed/{{youtubeId}}
```

### 2. curl / Python

```bash
curl -s {BASE_URL}data/manifest.json | python3 -m json.tool | head -40
curl -s {BASE_URL}data/talks/194922.json | python3 -m json.tool | head -60
```

```python
import urllib.request, json
base = "{BASE_URL}"
talk = json.load(urllib.request.urlopen(base + "data/talks/194922.json"))
print(talk["title"], len(talk["sentences"]), talk["insight"]["core"]["oneLiner"])
```

### 3. 单场 JSON 字段（节选）

```json
{{
  "id": "194922",
  "slug": "vitalik_buterin_ethereum_s_cofounder_on_the_future_of_crypto_and_ai",
  "title": "Ethereum's cofounder on the future of crypto and AI",
  "titleZh": "以太坊的共同创办人谈 AI 的未来",
  "speaker": "Vitalik Buterin",
  "durationMs": 884000,
  "topics": ["technology", "ai", "…"],
  "streamUrl": "https://hls.ted.com/talks/194922.m3u8",
  "youtubeId": "",
  "sentences": [{{"id": 0, "startMs": 364, "endMs": 4200, "en": "…", "zh": "…"}}],
  "insight": {{
    "engine": "local",
    "core": {{"oneLiner": "…", "abstract": "…", "takeaways": ["…"]}},
    "cognitive": {{"layers": ["L1…L5"]}},
    "valueModel": {{"origin": {{"coreValue": "…"}}, "layers": ["自我 → 关系 → 生存 → 组织 → 社会 → 环境"], "links": ["…"], "tensions": ["…"]}},
    "thoughtChain": ["…"],
    "speechModel": {{"title": "…", "template": "…"}},
    "deepAnalysis": {{"strengths": ["…"], "counterarguments": ["…"]}}
  }}
}}
```

## 为什么不上传原始 `raw/*.vtt` 与完整 `talks/*.json`

1. 原始 7772 场完整 JSON 约 1.0 GB + raw VTT 122 MB，逼近/超过 GitHub Pages 1 GB 限制；
2. 前端只需要 `id/startMs/endMs/en/zh` 与 `streamUrl/youtubeId`，`words/units/qa` 与 raw VTT 冗余；
3. 精简后单场约 10–40 KB（全站约 200 MB），且把本地规则解析 `insight` 一并内嵌，详情页一次请求即可展示；
4. 视频与封面仍走 TED 在线 CDN，零本地媒体文件。
"""


def export(out_dir: Path, clean: bool = False, desktop: bool = False) -> dict:
    out = Path(out_dir)
    if clean and out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()

    # 1) 前端资源（静态版标记 __TED_STATIC__ = true，跳过 /api 探测）
    index_html = (ROOT / "site" / "index.html").read_text(encoding="utf-8")
    # 桌面版保留 __TED_STATIC__ = false：启动时探测本地 Python 后端，后端不可用则自动降级静态模式
    if not desktop:
        index_html = index_html.replace("window.__TED_STATIC__ = false", "window.__TED_STATIC__ = true")
    (out / "index.html").write_text(index_html, encoding="utf-8")
    for sub in ["styles.css", "js"]:
        src = ROOT / "site" / sub
        dst = out / "site" / sub
        if src.is_dir():
            if dst.exists():
                shutil.rmtree(dst)
            shutil.copytree(src, dst, ignore=shutil.ignore_patterns("__pycache__", "*.map"))
        else:
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
    (out / "web" / "vendor").mkdir(parents=True, exist_ok=True)
    shutil.copy2(ROOT / "web" / "engine.js", out / "web" / "engine.js")
    shutil.copy2(ROOT / "web" / "vendor" / "hls.min.js", out / "web" / "vendor" / "hls.min.js")

    # 2) 目录 / 站点 JSON（minify）
    data_out = out / "data"
    for name in CATALOG_FILES:
        src = ROOT / "data" / "catalog" / name
        if src.exists():
            _dump(data_out / "catalog" / name, json.loads(src.read_text(encoding="utf-8")))
    for name in SITE_FILES:
        src = ROOT / "data" / "site" / name
        if src.exists():
            _dump(data_out / "site" / name, json.loads(src.read_text(encoding="utf-8")))

    # 3) 索引（去除本地 media 路径，统一走在线 HLS）
    idx_doc = json.loads((ROOT / "data" / "index.json").read_text(encoding="utf-8"))
    for e in idx_doc.get("talks", []):
        e["media"] = ""
        e.pop("mediaType", None)
    idx_doc["updatedAt"] = int(time.time())
    _dump(data_out / "index.json", idx_doc)

    # 4) 单场精简 JSON + 内嵌 insight
    talks_out = data_out / "talks"
    talks_out.mkdir(parents=True, exist_ok=True)
    entries = idx_doc.get("talks", [])
    done = 0
    total_sent = 0
    with_zh = 0
    bytes_total = 0
    t1 = time.time()
    for e in entries:
        tid = str(e["id"])
        full_p = ROOT / "data" / "talks" / f"{tid}.json"
        if not full_p.exists():
            continue
        full = json.loads(full_p.read_text(encoding="utf-8"))
        meta = INS.talk_meta(full)
        insight = INS.build_local_insight(full, meta)
        # 稳定化：避免每次导出时间戳变化导致全站 talk 哈希漂移，保证增量更新只下载真正变更的文件
        insight["generatedAt"] = 0
        compact = _compact_talk(full, meta, insight)
        out_p = talks_out / f"{tid}.json"
        out_p.write_text(json.dumps(compact, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        bytes_total += out_p.stat().st_size
        total_sent += len(compact["sentences"])
        if any((s.get("zh") or "").strip() for s in compact["sentences"]):
            with_zh += 1
        done += 1
        if done % 500 == 0:
            print(f"  talks {done}/{len(entries)} · {time.time()-t1:.0f}s · {bytes_total/1e6:.1f}MB", flush=True)

    subtitled = sum(1 for e in entries if (e.get("sentenceCount") or 0) > 0)
    counts = {
        "talks": done,
        "withSubtitles": subtitled,
        "withChinese": sum(1 for e in entries if e.get("hasChinese")),
        "withChinesePct": round(with_zh * 100 / max(1, done), 1),
        "zhCoveragePct": round(with_zh * 100 / max(1, subtitled), 1),
        "sentences": total_sent,
        "topics": len(json.loads((ROOT / "data" / "catalog" / "topics.json").read_text(encoding="utf-8")).get("topics", [])),
        "categories": len(json.loads((ROOT / "data" / "catalog" / "category-tree.json").read_text(encoding="utf-8")).get("categories", [])),
        "thumbs": len(json.loads((ROOT / "data" / "catalog" / "_thumbs.json").read_text(encoding="utf-8"))),
        "hls": sum(1 for e in entries if e.get("streamUrl")),
        "youtube": sum(1 for e in entries if e.get("youtubeId")),
        "talksBytes": bytes_total,
    }
    generated_at = int(time.time())
    _dump(data_out / "manifest.json", _manifest(counts, generated_at))
    # 增量更新清单：所有数据文件的 size + sha256 前缀，桌面端据此只下载变更文件
    upd_files = {}
    for f in sorted(data_out.rglob("*.json")):
        rel = f.relative_to(out).as_posix()
        if rel == "data/update-manifest.json":
            continue
        b = f.read_bytes()
        upd_files[rel] = {"s": len(b), "h": hashlib.sha256(b).hexdigest()[:16]}
    _dump(data_out / "update-manifest.json", {
        "schema": 1,
        "version": EXPORT_VERSION,
        "generatedAt": generated_at,
        "baseUrl": BASE_URL,
        "counts": {
            "files": len(upd_files),
            "bytes": sum(v["s"] for v in upd_files.values()),
            "talks": done,
        },
        "files": upd_files,
    })
    (data_out / "README.md").write_text(_data_readme(counts, generated_at), encoding="utf-8")

    # 5) 仓库 /TED-Insight/README.md
    readme = f"""# TED-Insight · 全站 TED 精读、认知架构与趋势洞察

线上地址：{BASE_URL}

这是 TED Insight 的 **GitHub Pages 静态浏览版**：首页、发现（7772 场搜索/分类/主题/合集）、趋势洞察、详情页（视频播放、中英双语字幕、核心观点、认知架构、思维链路、演讲模型、深度分析、关联推荐）全部纯静态运行。

## 数据接入（静态 JSON）

- 全站演讲数据位于 [`data/`](data/README.md)，入口清单：[`data/manifest.json`](data/manifest.json)
- 单场数据：`data/talks/{{id}}.json`（精简字段 + 逐句中英字幕 + 预计算 `insight` 本地认知解析）
- 索引：`data/index.json`；目录：`data/catalog/catalog.json`；首页：`data/site/home.json`；趋势：`data/site/trends.json`
- 视频不落库：HLS / YouTube 在线播放；封面引用 TED CDN（`data/catalog/_thumbs.json`）

### 选择 JSON 而不是 XML / API 的原因

| 方案 | 结论 | 说明 |
|---|---|---|
| **静态 JSON（采用）** | ✅ 最适合 GitHub Pages | 浏览器原生 `fetch`、CDN 可缓存、按需单场约 10–40KB、无需服务器 |
| XML | ❌ | 体积更大、解析慢、无原生数组/数字类型 |
| API | ❌（当前） | Pages 无服务端；需要额外服务器/数据库/运维，只读内容没必要 |

如需账号登录、AI 深度解析、AI 演讲稿、AI 趋势研判、在线生成字幕：请在本地完整服务（`python3 -m pipeline.cli serve`）使用；本静态版对相关入口提供了清晰提示。

## 本地预览

```bash
python3 -m http.server 8899
# 打开 http://127.0.0.1:8899/TED-Insight/
```

## 数据统计

- 演讲 {counts['talks']} 场 · 有字幕并含中文 {with_zh} 场 · 句数 {total_sent:,}
- 主题 {counts['topics']} · 主分类 {counts['categories']} · 封面 {counts['thumbs']}
- HLS {counts['hls']} · YouTube {counts['youtube']}
"""
    (out / "README.md").write_text(readme, encoding="utf-8")

    total_files = sum(1 for _ in out.rglob("*") if _.is_file())
    total_size = sum(f.stat().st_size for f in out.rglob("*") if f.is_file())
    print(f"导出完成：{out}", flush=True)
    print(f"  演讲 {done} 场 · 句数 {total_sent} · 含中文 {with_zh} 场", flush=True)
    print(f"  talks 总大小 {bytes_total/1e6:.1f} MB · 整包 {total_size/1e6:.1f} MB · 文件数 {total_files} · 用时 {time.time()-t0:.0f}s", flush=True)
    return {"out": str(out), "counts": counts, "totalBytes": total_size, "files": total_files}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="/tmp/ted-static/TED-Insight", help="输出目录")
    ap.add_argument("--clean", action="store_true", default=True)
    ap.add_argument("--desktop", action="store_true", help="桌面版：保留可探测本地后端的静态标记（__TED_STATIC__ = false）")
    a = ap.parse_args()
    export(Path(a.out), clean=True, desktop=a.desktop)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
