"""命令行入口：python -m pipeline.cli <cmd> ..."""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, as_completed, wait
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"

from . import build as B  # noqa: E402
from . import i18n as I18N  # noqa: E402
from . import sitebuild as SB  # noqa: E402
from . import thumbs as TH  # noqa: E402
from . import catalog as C  # noqa: E402
from . import qa as Q  # noqa: E402
from . import ted_source as ts  # noqa: E402
from .vtt import has_cjk  # noqa: E402


_CATALOG_TALKS: dict | None = None


def _catalog_talk(slug: str) -> dict:
    global _CATALOG_TALKS
    if _CATALOG_TALKS is None:
        p = DATA / "catalog" / "talks.json"
        _CATALOG_TALKS = (
            {t["slug"]: t for t in json.loads(p.read_text(encoding="utf-8"))["talks"]}
            if p.exists() else {}
        )
    return _CATALOG_TALKS.get(slug) or {}


def _merge_catalog(rec: dict) -> dict:
    t = _catalog_talk(rec.get("slug", ""))
    if t:
        rec.setdefault("title", t.get("title", ""))
        rec.setdefault("speaker", t.get("speaker", ""))
        rec["durationSec"] = rec.get("durationSec") or int((t.get("durationMs") or 0) / 1000)
        rec["topics"] = rec.get("topics") or t.get("topics", [])
        rec.setdefault("canonicalUrl", t.get("url", ""))
    return rec


def _resolve_meta(ref: str) -> dict:
    """GraphQL / 页面缓存 → slug 未收录时现场解析 TED-Ed 页面并写缓存。"""
    meta = ts.fetch_talk_meta(ref)
    if meta:
        return meta
    if str(ref).isdigit():
        for rec in ts.load_graphql_cache().values():
            if str(rec.get("id")) == str(ref):
                return dict(rec)
    if not re.fullmatch(r"[a-z0-9_]+", str(ref)):
        return {}
    rec = ts.fetch_page_meta(ref)
    if rec:
        _merge_catalog(rec)
        ts.cache_page_meta(ref, rec)
    return rec or {}


def _run_build(ref_arg: str, a, progress=None) -> dict:
    ref = ts.resolve_talk_ref(ref_arg)
    raw_meta = _resolve_meta(ref) or {}
    stream_url = raw_meta.get("streamUrl") or None
    youtube_id = raw_meta.get("youtubeId") or None
    meta = raw_meta
    talk_id = meta.get("id") or ref
    if not str(talk_id).isdigit() and not str(talk_id).startswith(("ed", "yt")):
        raise ValueError(f"无法把 {ref_arg} 解析成数字 talk id；请先跑 `catalog-fetch` 刷新 GraphQL 缓存")
    meta = {
        "slug": meta.get("slug", ref if not str(ref).isdigit() else ""),
        "title": getattr(a, "title", None) or meta.get("title", ""),
        "titleZh": getattr(a, "title_zh", "") or "",
        "speaker": getattr(a, "speaker", None) or meta.get("speaker", ""),
        "speakerZh": getattr(a, "speaker_zh", "") or "",
        "event": getattr(a, "event", "") or "",
        "year": getattr(a, "year", "") or "",
        "topics": (a.topics.split(",") if getattr(a, "topics", None) else meta.get("topics", [])),
        "description": getattr(a, "description", None) or meta.get("description", ""),
        "durationSec": meta.get("durationSec") or 0,
        "sourceUrl": getattr(a, "source_url", None) or meta.get("canonicalUrl", ""),
    }
    llm_cfg = {
        "model": getattr(a, "model", None) or os.environ.get("TED_MODEL") or "gpt-4o-mini",
        "base_url": getattr(a, "base_url", None) or os.environ.get("TED_BASE_URL") or "https://api.openai.com/v1",
        "api_key": os.environ.get(getattr(a, "api_key_env", "OPENAI_API_KEY"), ""),
    }
    kwargs = {"progress": progress} if progress is not None else {}
    return B.build_talk(talk_id, meta, DATA,
                        zh_mode=getattr(a, "zh", "reference") or "reference",
                        zh_lang=getattr(a, "zh_lang", "zh-cn") or "zh-cn",
                        llm_cfg=llm_cfg, glossary_path=getattr(a, "glossary", None),
                        download_audio=getattr(a, "audio", False),
                        download_video=getattr(a, "video", False),
                        video_height=getattr(a, "video_height", 720),
                        stream_url=stream_url, youtube_id=youtube_id,
                        force=getattr(a, "force", False), **kwargs)


def cmd_build(a) -> int:
    try:
        talk = _run_build(a.ref, a)
    except (ValueError, ts.FetchError) as e:
        print(f"! {e}", file=sys.stderr)
        return 2
    idx = B.rebuild_index(DATA)
    print(Q.summarize(talk.get("qa")))
    print(f"→ data/talks/{talk['id']}.json（索引 {len(idx['talks'])} 场）")
    return 0


def select_batch_slugs(data_dir, topic: str = "", category: str = "",
                       offset: int = 0, limit: int = 0) -> dict:
    """按主题/分类/全站选可入库的 talk slug（缺数字 id 的场次单独统计）。"""
    cat_dir = Path(data_dir) / "catalog"
    talks = json.loads((cat_dir / "talks.json").read_text(encoding="utf-8"))["talks"]
    by_slug = {t["slug"]: t for t in talks}
    gql_path = cat_dir / "_graphql_videos.json"
    graphql = json.loads(gql_path.read_text(encoding="utf-8")) if gql_path.exists() else {}
    page_path = cat_dir / "_page_videos.json"
    pages = json.loads(page_path.read_text(encoding="utf-8")) if page_path.exists() else {}
    tt = json.loads((cat_dir / "topic-talks.json").read_text(encoding="utf-8"))
    label = "全站"
    if topic:
        key = topic
        if key not in tt:
            low = topic.lower()
            key = next((k for k in tt if k.lower() == low
                        or k.replace("+", " ").lower() == low), "")
            if not key:
                raise ValueError(f"未知主题 {topic}（可用 python -m pipeline.cli topics 查看）")
        ordered = list(tt.get(key, []))
        label = f"主题 {key}"
    elif category:
        tree = json.loads((cat_dir / "category-tree.json").read_text(encoding="utf-8"))["categories"]
        low = category.lower()
        cat = next((c for c in tree if c.get("slug", "").lower() == low
                    or c.get("name", "").lower() == low or c.get("nameZh", "") == category), None)
        if not cat:
            raise ValueError(f"未知分类 {category}（可用 python -m pipeline.cli topics 查看）")
        seen, ordered = set(), []
        for sub in cat["subs"]:
            for s in tt.get(sub["slug"], []):
                if s not in seen:
                    seen.add(s)
                    ordered.append(s)
        label = f"分类 {cat.get('nameZh') or cat.get('name')}"
    else:
        ordered = [t["slug"] for t in talks]

    ordered = [s for s in ordered if s in by_slug]
    resolvable, no_id = [], []
    for s in ordered:
        rec = pages.get(s) or graphql.get(s) or {}
        if str(by_slug[s].get("id", "")).isdigit() or bool(rec.get("id")):
            resolvable.append(s)
        else:
            no_id.append(s)
    page = resolvable[offset:] if offset else resolvable
    if limit and limit > 0:
        page = page[:limit]
    return {"slugs": page, "noId": no_id, "total": len(resolvable),
            "matched": len(ordered), "label": label}


def cmd_resolve(a) -> int:
    """解析 GraphQL 未收录 talk（TED-Ed 等）页面里的 HLS manifest，写入页面缓存。"""
    cat_dir = DATA / "catalog"
    talks = json.loads((cat_dir / "talks.json").read_text(encoding="utf-8"))["talks"]
    gql_path = cat_dir / "_graphql_videos.json"
    graphql = json.loads(gql_path.read_text(encoding="utf-8")) if gql_path.exists() else {}
    cache = dict(ts.load_page_cache(refresh=True))
    if a.force:
        need = [t["slug"] for t in talks if t["slug"] not in graphql]
    else:
        need = [t["slug"] for t in talks if t["slug"] not in graphql and t["slug"] not in cache]
    if a.limit:
        need = need[: a.limit]
    print(f"待解析 {len(need)} 场（GraphQL {len(graphql)} + 已缓存 {len(cache)}）", flush=True)
    if a.dry_run:
        for s in need[:20]:
            print("  -", s)
        return 0
    if not need:
        return 0
    jobs = max(1, int(a.jobs or 1))
    ok = fail = done = 0
    t0 = time.time()

    def work(slug):
        rec = ts.fetch_page_meta(slug)
        if rec:
            _merge_catalog(rec)
        return slug, rec

    try:
        with ThreadPoolExecutor(max_workers=jobs) as ex:
            futs = {ex.submit(work, sl): sl for sl in need}
            for fut in as_completed(futs):
                done += 1
                try:
                    slug, rec = fut.result()
                except Exception:  # noqa: BLE001
                    rec = None
                if rec:
                    cache[slug] = rec
                    ok += 1
                else:
                    fail += 1
                if done % 100 == 0 or done == len(need):
                    ts.save_page_cache(cache)
                    print(f"进度 {done}/{len(need)} · 成功 {ok} · 失败 {fail} · 用时 {time.time()-t0:.0f}s", flush=True)
    finally:
        ts.save_page_cache(cache)
    print(f"解析完成：成功 {ok} / 失败 {fail} / 缓存共 {len(cache)} 场", flush=True)
    return 0


def cmd_batch(a) -> int:
    try:
        sel = select_batch_slugs(DATA, topic=a.topic, category=a.category,
                                 offset=a.offset, limit=a.limit)
    except ValueError as e:
        print(f"! {e}", file=sys.stderr)
        return 2
    slugs = sel["slugs"]
    print(f"{sel['label']}：命中 {sel['matched']} 场，可入库 {sel['total']} 场，"
          f"不可入库 {len(sel['noId'])} 场；本次处理 {len(slugs)} 场", flush=True)
    if a.dry_run:
        for i, s in enumerate(slugs, 1):
            print(f"  {i:>4}. {s}")
        return 0
    if not slugs:
        print("没有可入库的场次")
        return 0
    jobs = max(1, int(getattr(a, "jobs", 1) or 1))
    total = len(slugs)
    built, failed, done, t0 = 0, [], 0, time.time()

    def work(slug):
        prog = (lambda msg: print(f"[{slug[:40]}] {msg}", flush=True)) if jobs > 1 else None
        try:
            _run_build(slug, a, progress=prog)
            return slug, None
        except Exception as e:  # noqa: BLE001
            return slug, str(e)

    def record(slug, err):
        nonlocal built, done
        done += 1
        if err:
            failed.append((slug, err))
            print(f"    ! [{slug}] 失败: {err}", file=sys.stderr, flush=True)
        else:
            built += 1
        if done % 100 == 0 or done == total:
            print(f"进度 {done}/{total} · 成功(含跳过) {built} · 失败 {len(failed)} · "
                  f"用时 {time.time() - t0:.0f}s", flush=True)
        if done % 500 == 0 and done < total:
            try:
                idx = B.rebuild_index(DATA)
                print(f"    （阶段索引：{len(idx['talks'])} 场）", flush=True)
            except Exception as e:  # noqa: BLE001
                print(f"    ! 阶段索引失败: {e}", file=sys.stderr, flush=True)

    try:
        if jobs == 1:
            for i, slug in enumerate(slugs, 1):
                print(f"[{i}/{total}] {slug}", flush=True)
                s_done, err = work(slug)
                record(s_done, err)
        else:
            with ThreadPoolExecutor(max_workers=jobs) as ex:
                it = iter(enumerate(slugs, 1))
                pending: dict = {}

                def submit_next() -> bool:
                    try:
                        i, slug = next(it)
                    except StopIteration:
                        return False
                    fut = ex.submit(work, slug)
                    pending[fut] = (i, slug)
                    print(f"[{i}/{total}] {slug}", flush=True)
                    return True

                for _ in range(jobs):
                    if not submit_next():
                        break
                while pending:
                    done_set, _ = wait(pending, return_when=FIRST_COMPLETED)
                    for fut in done_set:
                        _i, slug = pending.pop(fut)
                        s_done, err = fut.result()
                        record(s_done, err)
                        submit_next()
    finally:
        idx = B.rebuild_index(DATA)
        print(f"索引已更新：{len(idx['talks'])} 场", flush=True)
    fail_path = DATA / "batch_failures.json"
    if failed:
        fail_path.write_text(json.dumps(
            {"at": int(time.time()), "failed": [{"slug": s, "error": e} for s, e in failed]},
            ensure_ascii=False, indent=1), encoding="utf-8")
    elif fail_path.exists():
        fail_path.unlink()
    print(f"批量完成：成功(含跳过) {built} / 失败 {len(failed)} / 共 {total} 场，"
          f"用时 {time.time() - t0:.1f}s", flush=True)
    if failed:
        print(f"失败列表已写入 {fail_path.relative_to(DATA.parent)}：")
        for slug, err in failed[:50]:
            print(f"  - {slug}: {err}")
        if len(failed) > 50:
            print(f"  … 还有 {len(failed) - 50} 条")
        return 1
    return 0


def cmd_i18n(a) -> int:
    """拉取 TED 官方中文标题/简介（Range 前缀读取 og:meta）。"""
    idx = json.loads((DATA / "index.json").read_text(encoding="utf-8"))["talks"]
    items = []
    for t in idx:
        if not a.all and not t.get("hasChinese"):
            continue
        prefer = t.get("zhTag") if t.get("zhTag") in ("zh-cn", "zh-tw") else "zh-cn"
        items.append((t["slug"], prefer))
    res = I18N.enrich(items, jobs=a.jobs, limit=a.limit, force=a.force,
                      progress=lambda m: print(m, flush=True))
    return 0 if res["ok"] >= 0 else 1


def cmd_thumbs(a) -> int:
    """获取封面图（TED oEmbed → pi.tedcdn.com）。"""
    if a.from_home:
        home_p = DATA / "site" / "home.json"
        if not home_p.exists():
            print("! 先跑 site-build 生成 data/site/home.json", file=sys.stderr)
            return 2
        home = json.loads(home_p.read_text(encoding="utf-8"))
        slugs = []
        def add(cards):
            for c in cards or []:
                if c.get("slug") and c["slug"] not in slugs:
                    slugs.append(c["slug"])
        add(home.get("hero"))
        if home.get("daily"):
            add([home["daily"]])
        for col in home.get("collections") or []:
            add(col.get("items"))
        print(f"从 home.json 收集 {len(slugs)} 场封面", flush=True)
    else:
        cat = json.loads((DATA / "catalog" / "talks.json").read_text(encoding="utf-8"))["talks"]
        slugs = [t["slug"] for t in cat]
        if a.limit and a.limit > 0 and not a.force:
            slugs = slugs[: a.limit]
    TH.enrich(slugs, jobs=a.jobs, limit=(0 if a.from_home else a.limit),
              force=a.force, progress=lambda m: print(m, flush=True))
    return 0


def cmd_site_build(a) -> int:
    res = SB.build_site(DATA, prefetch_thumbs=not a.no_thumbs)
    print(f"首页：{res['home']}（hero {res['hero']} 场；合集 {res['collections']}）")
    print(f"趋势：{res['trends']}（rising {res['rising']} 个主题）")
    return 0


def _translate_one_file(f: Path, a, llm_cfg: dict) -> tuple[int, int]:
    """返回 (本次更新句数, MT 新增句数)。MT 模式不覆盖已有中文。"""
    t = json.loads(f.read_text(encoding="utf-8"))
    sents_raw = t.get("sentences") or []
    if not sents_raw:
        return 0, 0
    if a.only_missing and all((s.get("zh") or "").strip() for s in sents_raw):
        return 0, 0
    from .segment import Sentence, estimate_word_timings

    sents = [Sentence(index=s["id"], start_ms=s["startMs"], end_ms=s["endMs"],
                      text=s.get("en", ""), zh=s.get("zh", ""),
                      zh_source=s.get("zhSource", "")) for s in sents_raw]
    for s in sents:
        s.words = estimate_word_timings(s.text, s.start_ms, s.end_ms)

    mt_count = 0
    if a.zh in ("reference", "auto"):
        try:
            master = ts.load_master(t.get("streamUrl") or t["id"])
            subs = {x["lang"]: x for x in master.subtitles()}
            cand = [l for l in (a.zh_lang, "zh-cn", "zh-tw", "zh") if l in subs]
            if cand:
                cues = ts.fetch_subtitles(cand[0], t["id"], master=master)
                from .translate import align_reference
                align_reference(sents, cues)
                zm0 = t.setdefault("zhMeta", {})
                if not zm0.get("tag"):
                    zm0["tag"] = cand[0]
                zm0["lang"] = cand[0]
        except Exception:
            if a.zh == "reference":
                raise
    if a.zh in ("mt", "auto"):
        from .mt import fill_sentence_objects
        mt_count, _fails = fill_sentence_objects(sents)
    elif a.zh == "llm":
        from .translate import translate_sentences
        translate_sentences(sents, llm_cfg)

    from .align import layout

    updated = 0
    for s, raw in zip(sents, sents_raw):
        if not s.zh:
            continue
        if s.zh_source == "mt" or raw.get("zh") != s.zh:
            layout(s, s.zh, 32)
            raw["zh"] = s.zh
            raw["zhSource"] = s.zh_source or raw.get("zhSource") or "reference"
            raw["units"] = [u.to_dict() for u in s.units]
            updated += 1
        elif not raw.get("units"):
            layout(s, s.zh, 32)
            raw["units"] = [u.to_dict() for u in s.units]
            raw["zhSource"] = raw.get("zhSource") or s.zh_source or "reference"
            updated += 1
    if mt_count:
        zm = t.setdefault("zhMeta", {})
        if not zm.get("tag"):
            zm["tag"] = "mt"
        old_note = zm.get("note") or ""
        if "无中文" in old_note or "无字幕" in old_note:
            old_note = ""
        zm["note"] = ((old_note + " · ") if old_note else "") + f"MT 翻译补齐 {mt_count} 句"
        zm["mt"] = int(zm.get("mt") or 0) + mt_count
        if zm.get("mode") not in ("reference", "auto"):
            zm["mode"] = "mt"
    if updated or mt_count or a.zh in ("reference", "auto", "llm"):
        t["qa"] = Q.check_talk(t)
        B._write_json_atomic(f, t)
    return updated, mt_count


def cmd_translate(a) -> int:
    """给已有成品补中文：reference 官方 / mt 机器翻译补缺失 / auto 官方+MT / llm AI 翻译。"""
    llm_cfg = {"model": a.model or "gpt-4o-mini",
               "base_url": a.base_url or "https://api.openai.com/v1",
               "api_key": os.environ.get(a.api_key_env, "")}
    files = sorted((DATA / "talks").glob("*.json"))
    jobs = max(1, int(getattr(a, "jobs", 1) or 1))
    total_updated = total_mt = processed = 0
    failed: list[tuple[str, str]] = []

    def work(f):
        try:
            return f, _translate_one_file(f, a, llm_cfg), None
        except Exception as e:  # noqa: BLE001
            return f, (0, 0), str(e)

    t0 = time.time()
    if jobs == 1:
        for f in files:
            _f, (u, m), err = work(f)
            if err:
                failed.append((f.stem, err))
                print(f"! {f.stem}: {err}", file=sys.stderr, flush=True)
                continue
            if u or m:
                processed += 1
            total_updated += u
            total_mt += m
    else:
        with ThreadPoolExecutor(max_workers=jobs) as ex:
            futs = {ex.submit(work, f): f for f in files}
            done = 0
            for fut in as_completed(futs):
                done += 1
                _f, (u, m), err = fut.result()
                if err:
                    failed.append((_f.stem, err))
                    print(f"! {_f.stem}: {err}", file=sys.stderr, flush=True)
                else:
                    if u or m:
                        processed += 1
                    total_updated += u
                    total_mt += m
                if done % 25 == 0 or done == len(files):
                    print(f"进度 {done}/{len(files)} · 处理 {processed} 场 · MT 补齐 {total_mt} 句 · 失败 {len(failed)} · {time.time()-t0:.0f}s", flush=True)
    B.rebuild_index(DATA)
    print(f"更新 {total_updated} 句（其中 MT 补齐 {total_mt} 句 / 处理 {processed} 场 / 失败 {len(failed)} 场）", flush=True)
    if failed:
        for slug, err in failed[:20]:
            print(f"  - {slug}: {err}")
        return 1
    return 0


def cmd_qa(a) -> int:
    bad = 0
    for f in sorted((DATA / "talks").glob("*.json")):
        t = json.loads(f.read_text(encoding="utf-8"))
        qa = Q.check_talk(t)
        flag = "" if qa["coverage"] > 0.98 and qa["noCjk"] == 0 else "  <-- 需处理"
        print(f"{t['id']:>8}  {Q.summarize(qa)}{flag}")
        bad += 1 if flag else 0
    print(f"有问题的场次: {bad}")
    return 0


def cmd_index(a) -> int:
    idx = B.rebuild_index(DATA)
    print(f"index.json: {len(idx['talks'])} 场")
    return 0


def cmd_langs(a) -> int:
    m = ts.load_master(a.ref)
    for s in m.subtitles():
        print(s["lang"], s["name"], s["uri"])
    return 0


def cmd_serve(a) -> int:
    sys.path.insert(0, str(ROOT))
    from server import run_server

    run_server(port=a.port, root=ROOT)
    return 0


def cmd_catalog(a) -> int:
    cat = DATA / "catalog"
    talks = json.loads((cat / "talks.json").read_text(encoding="utf-8"))["talks"]
    if a.query:
        q = a.query.lower()
        talks = [t for t in talks if q in t["title"].lower() or q in t["speaker"].lower()
                 or q in t["slug"].lower()]
    talks = talks[: a.limit]
    for t in talks:
        print(f"{t['slug']}\t{t['title']}\t{t['speaker']}\t{t['duration']}\t{','.join(t['topics'][:4])}")
    print(f"共 {len(talks)} 条")
    return 0


def cmd_topics(a) -> int:
    cat = DATA / "catalog"
    tree = json.loads((cat / "category-tree.json").read_text(encoding="utf-8"))["categories"]
    tt = json.loads((cat / "topic-talks.json").read_text(encoding="utf-8"))
    for c in tree:
        n = len({s for sub in c["subs"] for s in tt.get(sub["slug"], [])})
        print(f"{c['name']:<24} {c['nameZh']:<8} 子主题 {len(c['subs']):>2}  已归属 talk {n}")
    return 0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="ted")
    sub = p.add_subparsers(dest="cmd", required=True)

    b = sub.add_parser("build", help="抓取并生成一场 talk")
    b.add_argument("ref", help="talk 数字 id / slug / URL")
    b.add_argument("--title"); b.add_argument("--title-zh"); b.add_argument("--speaker")
    b.add_argument("--speaker-zh"); b.add_argument("--event"); b.add_argument("--year")
    b.add_argument("--topics"); b.add_argument("--description"); b.add_argument("--source-url")
    b.add_argument("--zh", choices=["reference", "auto", "mt", "llm"], default="auto")
    b.add_argument("--zh-lang", default="zh-cn")
    b.add_argument("--audio", action="store_true", help="下载音频轨（默认不开）")
    b.add_argument("--video", action="store_true", help="下载视频轨并混流成 mp4（含音轨，失败回退音频）")
    b.add_argument("--video-height", type=int, default=720, choices=[480, 720, 1080],
                   help="视频最高分辨率（默认 720）")
    b.add_argument("--glossary"); b.add_argument("--model"); b.add_argument("--base-url")
    b.add_argument("--api-key-env", default="OPENAI_API_KEY")
    b.add_argument("--force", action="store_true")
    b.set_defaults(func=cmd_build)

    ba = sub.add_parser("batch", help="批量入库（按主题/分类/全站，可断点续跑）")
    ba.add_argument("--all", action="store_true", help="全站（不指定 topic/category 时默认即全站）")
    ba.add_argument("--topic", default="", help="主题 slug（如 ai）")
    ba.add_argument("--category", default="", help="主分类 slug / 英文名 / 中文名（如 technology）")
    ba.add_argument("--offset", type=int, default=0, help="跳过前 N 场（配合 --limit 分段）")
    ba.add_argument("--limit", type=int, default=20, help="本次最多入库多少场（0=不限）")
    ba.add_argument("--jobs", type=int, default=1, help="谈间并发数（默认 1；只拉字幕时可开 8~16）")
    ba.add_argument("--audio", action="store_true", help="下载音频轨")
    ba.add_argument("--video", action="store_true", help="下载视频轨（mp4，含音轨）")
    ba.add_argument("--video-height", type=int, default=720, choices=[480, 720, 1080])
    ba.add_argument("--zh", choices=["reference", "auto", "mt", "llm"], default="auto")
    ba.add_argument("--zh-lang", default="zh-cn")
    ba.add_argument("--glossary"); ba.add_argument("--model"); ba.add_argument("--base-url")
    ba.add_argument("--api-key-env", default="OPENAI_API_KEY")
    ba.add_argument("--force", action="store_true")
    ba.add_argument("--dry-run", action="store_true", help="只列出本次会处理的 talk，不实际拉取")
    ba.set_defaults(func=cmd_batch)

    t = sub.add_parser("translate", help="给已有成品重跑中文")
    t.add_argument("--zh", choices=["reference", "auto", "mt", "llm"], default="mt")
    t.add_argument("--zh-lang", default="zh-cn"); t.add_argument("--model")
    t.add_argument("--base-url"); t.add_argument("--api-key-env", default="OPENAI_API_KEY")
    t.add_argument("--only-missing", action="store_true")
    t.add_argument("--jobs", type=int, default=1, help="谈间并发（MT 批量翻译建议 6）")
    t.set_defaults(func=cmd_translate)

    rs = sub.add_parser("resolve", help="解析 GraphQL 未收录 talk（TED-Ed）的 HLS 地址")
    rs.add_argument("--jobs", type=int, default=16)
    rs.add_argument("--limit", type=int, default=0)
    rs.add_argument("--force", action="store_true")
    rs.add_argument("--dry-run", action="store_true")
    rs.set_defaults(func=cmd_resolve)

    sub.add_parser("qa", help="质检全部成品").set_defaults(func=cmd_qa)
    sub.add_parser("index", help="重建 index.json").set_defaults(func=cmd_index)

    l = sub.add_parser("langs", help="列出某场的字幕语言")
    l.add_argument("ref"); l.set_defaults(func=cmd_langs)

    s = sub.add_parser("serve", help="启动本地播放器")
    s.add_argument("--port", type=int, default=8765); s.set_defaults(func=cmd_serve)

    c = sub.add_parser("catalog", help="查全站目录")
    c.add_argument("--query", "-q", default=""); c.add_argument("--limit", type=int, default=20)
    c.set_defaults(func=cmd_catalog)

    sub.add_parser("topics", help="打印分类树与归属统计").set_defaults(func=cmd_topics)

    i18 = sub.add_parser("i18n", help="拉取 TED 官方中文标题/简介 → _i18n.json")
    i18.add_argument("--jobs", type=int, default=16)
    i18.add_argument("--limit", type=int, default=0)
    i18.add_argument("--force", action="store_true")
    i18.add_argument("--all", action="store_true", help="包括无中文字幕场次（默认只拉有中文的）")
    i18.set_defaults(func=cmd_i18n)

    th = sub.add_parser("thumbs", help="拉取封面（oEmbed）→ _thumbs.json")
    th.add_argument("--jobs", type=int, default=16)
    th.add_argument("--limit", type=int, default=200)
    th.add_argument("--force", action="store_true")
    th.add_argument("--from-home", action="store_true", help="只预热 data/site/home.json 用到的封面")
    th.set_defaults(func=cmd_thumbs)

    sb = sub.add_parser("site-build", help="生成站点数据 data/site/home.json + trends.json")
    sb.add_argument("--no-thumbs", action="store_true", help="不预热封面")
    sb.set_defaults(func=cmd_site_build)

    a = p.parse_args(argv)
    return a.func(a)


if __name__ == "__main__":
    raise SystemExit(main())
