"""生成新站点数据：data/site/home.json + data/site/trends.json。

输入：catalog / index / topic-talks / category-tree / topics / _i18n / _thumbs / _page_videos
输出：首页 Hero + 精选合集 + 分类 + 趋势预览；趋势页排行 / 年度分布 / 本地洞察。
"""
from __future__ import annotations

import json
import re
import time
from collections import Counter
from pathlib import Path

from .insight import TOPIC_ZH

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
SITE_DIR = DATA / "site"

CLASSICS = [
    "sir_ken_robinson_do_schools_kill_creativity",
    "brene_brown_the_power_of_vulnerability",
    "simon_sinek_how_great_leaders_inspire_action",
    "amy_cuddy_your_body_language_may_shape_who_you_are",
    "julian_treasure_how_to_speak_so_that_people_want_to_listen",
    "chimamanda_ngozi_adichie_the_danger_of_a_single_story",
    "tim_urban_inside_the_mind_of_a_master_procrastinator",
    "russell_foster_why_do_we_sleep",
    "angela_lee_duckworth_grit_the_power_of_passion_and_perseverance",
    "kelly_mcgonigal_how_to_make_stress_your_friend",
    "carol_dweck_the_power_of_believing_that_you_can_improve",
    "celeste_headlee_10_ways_to_have_a_better_conversation",
    "robert_waldinger_the_secret_to_a_happy_life_lessons_from_8_decades_of_research",
    "derek_sivers_how_to_start_a_movement",
    "susan_cain_the_power_of_introverts",
    "dan_gilbert_the_psychology_of_your_future_self",
]

HERO = [
    "sir_ken_robinson_do_schools_kill_creativity",
    "brene_brown_the_power_of_vulnerability",
    "vitalik_buterin_ethereum_s_cofounder_on_the_future_of_crypto_and_ai",
    "jennifer_hu_can_ai_show_us_how_language_works_nov_2026",
    "julian_treasure_how_to_speak_so_that_people_want_to_listen",
    "chimamanda_ngozi_adichie_the_danger_of_a_single_story",
]


def _load(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return default


def _fmt_dur(ms) -> str:
    s = max(0, int((ms or 0) // 1000))
    h, m, sec = s // 3600, (s % 3600) // 60, s % 60
    return f"{h}:{m:02d}:{sec:02d}" if h else f"{m}:{sec:02d}"


def _clean(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "")).strip()


def _trunc(s: str, n: int) -> str:
    s = _clean(s)
    return s if len(s) <= n else s[: n - 1].rstrip() + "…"


def _year_of(t: dict) -> int:
    p = t.get("publishedAt") or ""
    m = re.match(r"(\d{4})", str(p))
    if m:
        return int(m.group(1))
    p = t.get("recordedOn") or ""
    m = re.match(r"(\d{4})", str(p))
    return int(m.group(1)) if m else 0


class Builder:
    def __init__(self, prefetch_thumbs: bool = False):
        self.cat_doc = _load(DATA / "catalog" / "catalog.json", {"talks": [], "topics": []})
        self.cat_talks = self.cat_doc.get("talks", [])
        self.cat_by_slug = {t["slug"]: t for t in self.cat_talks}
        idx = _load(DATA / "index.json", {"talks": []})
        self.index = idx.get("talks", [])
        self.idx_by_slug = {t["slug"]: t for t in self.index}
        self.topic_talks = _load(DATA / "catalog" / "topic-talks.json", {})
        tree = _load(DATA / "catalog" / "category-tree.json", {"categories": []})
        self.categories = tree.get("categories", [])
        topics_doc = _load(DATA / "catalog" / "topics.json", {"topics": []})
        self.topics = topics_doc.get("topics", [])
        self.topic_name = {t["slug"]: t["name"] for t in self.topics}
        self.page_cache = _load(DATA / "catalog" / "_page_videos.json", {})
        self.i18n = _load(DATA / "catalog" / "_i18n.json", {})
        self.title_mt = _load(DATA / "catalog" / "_title_mt.json", {})
        self.thumbs = _load(DATA / "catalog" / "_thumbs.json", {})
        if prefetch_thumbs:
            self._prefetch_thumbs()

    # ---------- 卡片 ----------
    def card(self, slug: str) -> dict | None:
        e = self.idx_by_slug.get(slug)
        c = self.cat_by_slug.get(slug)
        if not e and not c:
            return None
        e = e or {}
        c = c or {}
        pc = self.page_cache.get(slug) or {}
        tid = e.get("id") or c.get("id") or pc.get("id")
        if not tid:
            return None
        i18n = self.i18n.get(slug) or {}
        thumb = (self.thumbs.get(slug) or {}).get("thumb") or ""
        topics = e.get("topics") or c.get("topics") or []
        desc = _clean(c.get("description") or "")
        desc_zh = _clean(i18n.get("descriptionZh") or (self.title_mt.get(slug) or {}).get("descriptionZh") or "")
        title_zh = (i18n.get("titleZh") or (self.title_mt.get(slug) or {}).get("titleZh")
                    or e.get("titleZh") or "")
        dur_ms = e.get("durationMs") or c.get("durationMs") or 0
        has_zh = bool(e.get("hasChinese"))
        snippet_src = desc_zh or desc
        kind = ("youtube" if (e.get("youtubeId") or pc.get("youtubeId")) else
                "local" if (e.get("media") or "").endswith(".mp4") else "hls")
        return {
            "id": str(tid),
            "slug": slug,
            "title": e.get("title") or c.get("title") or "",
            "titleZh": title_zh,
            "speaker": e.get("speaker") or c.get("speaker") or "",
            "durationMs": dur_ms,
            "duration": _fmt_dur(dur_ms),
            "topics": topics[:6],
            "topicLabels": [TOPIC_ZH.get(t, self.topic_name.get(t, t.replace("+", " ").title())) for t in topics[:3]],
            "descriptionSnippet": _trunc(snippet_src, 132),
            "description": _trunc(desc, 600),
            "descriptionZh": _trunc(desc_zh, 600),
            "thumb": thumb,
            "hasChinese": has_zh,
            "coverage": e.get("coverage", 0),
            "sentenceCount": e.get("sentenceCount", 0),
            "publishedAt": c.get("publishedAt") or "",
            "year": _year_of(c),
            "kind": kind,
            "zhTag": e.get("zhTag") or "",
        }

    def cards(self, slugs, limit=18) -> list[dict]:
        out, seen = [], set()
        for s in slugs:
            if s in seen:
                continue
            seen.add(s)
            card = self.card(s)
            if card:
                out.append(card)
            if len(out) >= limit:
                break
        return out

    def series(self, slugs) -> list[dict]:
        return [c for c in (self.card(s) for s in slugs) if c]

    def _prefetch_thumbs(self):
        """预热首页/精选合集所需封面。"""
        from . import thumbs as T

        want = []
        for s in HERO + CLASSICS:
            want.append(s)
        # 各类合集的候选 seeds
        want += self.seed_slugs()
        uniq = []
        for s in want:
            if s in self.cat_by_slug and s not in uniq:
                uniq.append(s)
        missing = [s for s in uniq if s not in self.thumbs]
        if missing:
            T.enrich(missing, jobs=16, progress=lambda m: print("  " + m, flush=True))
            self.thumbs = _load(DATA / "catalog" / "_thumbs.json", {})

    def seed_slugs(self) -> list[str]:
        idx = self.index
        out = []
        # 英语精读
        zh = [t for t in idx if t.get("hasChinese") and t.get("coverage", 0) > 0.98
              and t.get("sentenceCount", 0) >= 30 and 240000 <= t.get("durationMs", 0) <= 1200000]
        zh.sort(key=lambda t: (self.cat_by_slug.get(t["slug"], {}).get("publishedAt") or ""), reverse=True)
        out += [t["slug"] for t in zh[:24]]
        # AI & 未来
        def by_topic(topic_set, limit_min=240000, limit_max=1500000):
            arr = [t for t in idx if t.get("sentenceCount", 0) >= 20
                   and limit_min <= t.get("durationMs", 0) <= limit_max
                   and set(t.get("topics") or []) & topic_set]
            arr.sort(key=lambda t: (self.cat_by_slug.get(t["slug"], {}).get("publishedAt") or ""), reverse=True)
            return [t["slug"] for t in arr[:20]]

        out += by_topic({"ai", "artificial+intelligence", "future", "technology"})
        out += by_topic({"psychology", "brain", "neuroscience", "cognitive+science", "philosophy",
                         "decision+making", "memory"})
        out += by_topic({"climate+change", "sustainability", "nature", "ocean", "energy",
                         "renewable+energy", "environment"})
        out += by_topic({"leadership", "communication", "public+speaking", "storytelling",
                         "business", "creativity"})
        # TED-Ed
        ed = [t for t in idx if str(t.get("id", "")).startswith("ed") and t.get("sentenceCount", 0) >= 15
              and 180000 <= t.get("durationMs", 0) <= 480000]
        ed.sort(key=lambda t: (-t.get("coverage", 0), t["slug"]))
        out += [t["slug"] for t in ed[:20]]
        return out

    def taxonomy(self) -> dict:
        labels = {}
        for t in self.topics:
            labels[t["slug"]] = {"en": t["name"], "zh": TOPIC_ZH.get(t["slug"], t["name"])}
        for slug, zh in TOPIC_ZH.items():
            labels.setdefault(slug, {"en": slug.replace("+", " ").title(), "zh": zh})
        cats = []
        for c in self.categories:
            slugs = set()
            for sub in c.get("subs", []):
                slugs.update(self.topic_talks.get(sub["slug"], []))
            subs = []
            for sub in c.get("subs", []):
                cnt = len(self.topic_talks.get(sub["slug"], []))
                if cnt:
                    subs.append({"slug": sub["slug"], "name": sub.get("name", sub["slug"]),
                                 "nameZh": TOPIC_ZH.get(sub["slug"], sub.get("name", sub["slug"])),
                                 "count": cnt})
            subs.sort(key=lambda x: -x["count"])
            cats.append({"slug": c["slug"], "name": c.get("name", c["slug"]),
                         "nameZh": c.get("nameZh", c.get("name", c["slug"])),
                         "count": len(slugs), "subs": subs})
        return {"topics": labels, "categories": cats}

    def rising_topics(self, top_n: int = 12) -> list[dict]:
        dated = [(t["slug"], _year_of(t)) for t in self.cat_talks if _year_of(t)]
        max_year = max(y for _, y in dated) if dated else 2026
        recent_years = {max_year, max_year - 1}
        total_dated = len(dated)
        recent_dated = sum(1 for _, y in dated if y in recent_years)
        year_by_slug = dict(dated)
        rows = []
        generic = {"life", "interview", "current+events", "tedx", "ted+ed", "ted+membership",
                   "ted+fellows", "ted+books", "ideas", "best+of+the+web", "demo", "spot",
                   "education", "culture", "society", "science"}
        for topic, sl in self.topic_talks.items():
            total = len(sl)
            if topic in generic or total < 25:
                continue
            recent = sum(1 for s in sl if year_by_slug.get(s, 0) in recent_years)
            if recent < 5:
                continue
            overall_share = total / max(1, total_dated)
            recent_share = recent / max(1, recent_dated)
            momentum = recent_share / max(overall_share, 1e-9)
            # 取该主题下最近一场带简介的 talk 作为代表
            candidates = [s for s in sl if self.cat_by_slug.get(s, {}).get("description")]
            candidates.sort(key=lambda s: self.cat_by_slug[s].get("publishedAt") or "", reverse=True)
            rep = self.card(candidates[0]) if candidates else None
            rows.append({
                "slug": topic,
                "name": self.topic_name.get(topic, topic.replace("+", " ").title()),
                "nameZh": TOPIC_ZH.get(topic, self.topic_name.get(topic, topic.replace("+", " ").title())),
                "total": total,
                "recent": recent,
                "recentShare": round(recent_share * 100, 1),
                "overallShare": round(overall_share * 100, 1),
                "momentum": round(momentum, 2),
                "rep": rep,
            })
        rows.sort(key=lambda r: (-r["momentum"], -r["recent"]))
        return rows[:top_n]

    def stats(self) -> dict:
        total_ms = sum((t.get("durationMs") or 0) for t in self.cat_talks)
        idx = self.index
        return {
            "talks": len(self.cat_talks),
            "topics": len(self.topics),
            "categories": len(self.categories),
            "hours": round(total_ms / 3600000),
            "withChinese": sum(1 for t in idx if t.get("hasChinese")),
            "hls": sum(1 for t in idx if t.get("streamUrl")),
            "youtube": sum(1 for t in idx if t.get("youtubeId")),
            "sentences": sum(t.get("sentenceCount", 0) for t in idx),
            "speakers": len({t.get("speaker") for t in self.cat_talks if t.get("speaker")}),
        }

    # ---------- home ----------
    def build_home(self) -> dict:
        stats = self.stats()
        tax = self.taxonomy()
        rising = self.rising_topics(8)
        seed = self.seed_slugs()
        collections = []

        def collect(key, title, subtitle, slugs, limit=16):
            items = self.cards(slugs, limit)
            if items:
                collections.append({"key": key, "title": title, "subtitle": subtitle, "items": items})

        collect("classics", "演讲范本 · 值得反复拆解", "经典结构、修辞与说服力的教科书", CLASSICS, 16)
        collect("english", "英语精读 · 中英双语", "带完整中文字幕，适合跟读与精读", seed[:24], 16)

        def topic_slugs(topic_set, limit=18):
            arr = [t for t in self.index if t.get("sentenceCount", 0) >= 20
                   and 180000 <= t.get("durationMs", 0) <= 1500000
                   and set(t.get("topics") or []) & topic_set]
            arr.sort(key=lambda t: (self.cat_by_slug.get(t["slug"], {}).get("publishedAt") or ""), reverse=True)
            return [t["slug"] for t in arr[:limit]]

        collect("ai", "AI 与未来", "看懂人工智能正在如何重塑世界", ["vitalik_buterin_ethereum_s_cofounder_on_the_future_of_crypto_and_ai",
                                                              "jennifer_hu_can_ai_show_us_how_language_works_nov_2026"] + topic_slugs({"ai", "artificial+intelligence", "future"}))
        collect("mind", "思维与认知", "理解大脑、情绪与决策的底层机制", topic_slugs(
            {"psychology", "brain", "neuroscience", "cognitive+science", "philosophy", "decision+making", "memory"}))
        collect("planet", "气候与地球", "关于我们共同家园的证据与行动", topic_slugs(
            {"climate+change", "sustainability", "nature", "ocean", "energy", "renewable+energy", "environment"}))
        collect("voice", "领导力与表达", "如何说服、讲故事并影响他人", topic_slugs(
            {"leadership", "communication", "public+speaking", "storytelling", "business", "creativity"}))
        ed = [t for t in self.index if str(t.get("id", "")).startswith("ed")
              and t.get("sentenceCount", 0) >= 15 and 150000 <= t.get("durationMs", 0) <= 480000]
        ed.sort(key=lambda t: (-t.get("coverage", 0), -(t.get("sentenceCount") or 0)))
        collect("teded", "TED-Ed · 5 分钟通识", "动画短片，把复杂知识讲清楚", [t["slug"] for t in ed[:24]], 16)

        top_speakers = Counter(t.get("speaker") for t in self.index if t.get("speaker"))
        speakers = [{"name": n, "count": c} for n, c in top_speakers.most_common(10)]

        # 今日一场：按日期从精读候选里选
        zh_pool = [t for t in self.index if t.get("hasChinese") and t.get("coverage", 0) > 0.98
                   and t.get("sentenceCount", 0) >= 40 and self.cat_by_slug.get(t["slug"], {}).get("description")]
        day_idx = int(time.strftime("%Y%m%d")) % max(1, len(zh_pool))
        daily = self.card(zh_pool[day_idx]["slug"]) if zh_pool else None

        top_topic = rising[0] if rising else None
        editors = [
            f"全站 {stats['talks']} 场演讲，累计约 {stats['hours']} 小时；其中 {stats['withChinese']} 场带中文，{stats['hls']} 场可在线 HLS 播放。",
            (f"近两年增长最快的主题是「{top_topic['nameZh']}」（热度 ×{top_topic['momentum']}），"
             f"近两年新演讲中占比 {top_topic['recentShare']}%。" if top_topic else "趋势数据按主题与发布时间实时计算。"),
            "每场演讲都提供「核心观点 → 认知架构 → 思维链路 → 演讲模型」的可穿透解析，并可一键进入演讲稿工坊。",
        ]

        return {
            "generatedAt": int(time.time()),
            "stats": stats,
            "hero": self.cards(HERO, 6),
            "daily": daily,
            "collections": collections,
            "categories": tax["categories"],
            "taxonomy": tax["topics"],
            "rising": rising,
            "speakers": speakers,
            "editors": editors,
        }

    # ---------- trends ----------
    def build_trends(self) -> dict:
        stats = self.stats()
        tax = self.taxonomy()
        rising = self.rising_topics(12)
        yearly: Counter = Counter()
        for t in self.cat_talks:
            y = _year_of(t)
            if y:
                yearly[y] += 1
        years = [{"year": y, "count": yearly[y]} for y in sorted(yearly)]

        # 主题排行
        top_topics = []
        for topic, sl in sorted(self.topic_talks.items(), key=lambda kv: -len(kv[1]))[:28]:
            top_topics.append({
                "slug": topic,
                "name": self.topic_name.get(topic, topic.replace("+", " ").title()),
                "nameZh": TOPIC_ZH.get(topic, self.topic_name.get(topic, topic.replace("+", " ").title())),
                "count": len(sl),
            })
        cats = sorted(tax["categories"], key=lambda c: -c["count"])
        top_speakers = [{"name": n, "count": c} for n, c in
                        Counter(t.get("speaker") for t in self.index if t.get("speaker")).most_common(14)]
        # 代表新演讲：最近发布、有简介、带中文
        recent = [t for t in self.index if t.get("hasChinese") and t.get("sentenceCount", 0) >= 30]
        recent.sort(key=lambda t: self.cat_by_slug.get(t["slug"], {}).get("publishedAt") or "", reverse=True)
        recent_cards = self.cards([t["slug"] for t in recent[:28]], 12)

        # 本地洞察
        insights = []
        if rising:
            r0 = rising[0]
            insights.append({
                "title": f"「{r0['nameZh']}」正在升温",
                "text": f"近两年新演讲中占比 {r0['recentShare']}%，约为全站平均水平的 {r0['momentum']} 倍（共 {r0['total']} 场相关演讲）。",
                "topic": r0["slug"],
            })
        if len(rising) > 1:
            names = "、".join(f"「{r['nameZh']}」" for r in rising[1:4])
            insights.append({
                "title": "新兴议题簇",
                "text": f"{names} 的近期占比均高于历史平均，反映听众关注正在从「技术本身」转向「人与社会的影响」。",
                "topic": rising[1]["slug"],
            })
        if cats:
            c0 = cats[0]
            insights.append({
                "title": f"最大内容版块：{c0['nameZh']}",
                "text": f"覆盖 {c0['count']} 场演讲、{len(c0['subs'])} 个子主题；其中「{c0['subs'][0]['nameZh']}」（{c0['subs'][0]['count']} 场）最集中。",
                "topic": c0["subs"][0]["slug"] if c0["subs"] else "",
            })
        insights.append({
            "title": "语言与学习资源",
            "text": f"全站 {stats['talks']} 场中 {stats['withChinese']} 场带中文（{round(stats['withChinese'] * 100 / max(1, stats['talks']), 1)}%），"
                    f"累计 {stats['sentences']:,} 句双语字幕，可直接用于精读与跟读。",
            "topic": "",
        })
        insights.append({
            "title": "视频可达性",
            "text": f"{stats['hls']} 场可在线 HLS 播放、{stats['youtube']} 场通过 YouTube 内嵌播放，全部无需下载即可观看。",
            "topic": "",
        })

        return {
            "generatedAt": int(time.time()),
            "stats": stats,
            "rising": rising,
            "topics": top_topics,
            "categories": cats,
            "yearly": years,
            "speakers": top_speakers,
            "recent": recent_cards,
            "insights": insights,
            "taxonomy": tax["topics"],
        }


def build_site(data_dir=DATA, prefetch_thumbs: bool = False) -> dict:
    global DATA, SITE_DIR
    DATA = Path(data_dir)
    SITE_DIR = DATA / "site"
    SITE_DIR.mkdir(parents=True, exist_ok=True)
    b = Builder(prefetch_thumbs=prefetch_thumbs)
    home = b.build_home()
    trends = b.build_trends()
    (SITE_DIR / "home.json").write_text(json.dumps(home, ensure_ascii=False), encoding="utf-8")
    (SITE_DIR / "trends.json").write_text(json.dumps(trends, ensure_ascii=False), encoding="utf-8")
    return {
        "home": str(SITE_DIR / "home.json"),
        "trends": str(SITE_DIR / "trends.json"),
        "hero": len(home["hero"]),
        "collections": [(c["key"], len(c["items"])) for c in home["collections"]],
        "rising": len(trends["rising"]),
    }
