"""演讲认知解析引擎：本地规则解析（无需 Key）+ OpenAI 兼容 AI 深度解析 + 演讲稿生成。

产物结构（前端详情页 / 趋势 / 工坊消费）：
  core          核心观点（一句话 / 论点 / 阐述 / 要点 / 问题 / 意义 / 关键词）
  cognitive     认知架构（L1~L5 层层穿透）
  thoughtChain  思维链路（钩子→问题→概念→论证→转折→收束，带时间点）
  speechModel   演讲模型（钩子 / 结构 / 修辞 / 节奏 / 说服 / 可复用模板）
  quotes/vocab  金句与语境生词
  deepAnalysis  深度分析（优势 / 盲点 / 反方 / 应用 / 追问）
"""
from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.environ.get("TED_DATA_DIR") or (ROOT / "data"))
STATE_DIR = Path(os.environ.get("TED_STATE_DIR") or DATA)
INSIGHTS_DIR = STATE_DIR / "insights"
OVERLAY_DIR = Path(os.environ["TED_OVERLAY_DIR"]) if os.environ.get("TED_OVERLAY_DIR") else None


def data_path(*parts) -> Path:
    """数据文件定位：可写覆盖层（增量更新）优先，其次内置内容包。"""
    if OVERLAY_DIR is not None:
        p = OVERLAY_DIR.joinpath(*parts)
        if p.exists():
            return p
    return DATA.joinpath(*parts)

TOPIC_ZH = {
    "ai": "人工智能", "artificial+intelligence": "人工智能", "technology": "科技",
    "society": "社会", "psychology": "心理学", "education": "教育", "science": "科学",
    "creativity": "创造力", "communication": "沟通", "leadership": "领导力",
    "business": "商业", "health": "健康", "climate+change": "气候变化", "future": "未来",
    "humanity": "人性", "culture": "文化", "design": "设计", "economics": "经济",
    "politics": "政治", "neuroscience": "神经科学", "language": "语言",
    "personal+growth": "个人成长", "relationships": "人际关系", "happiness": "幸福",
    "motivation": "动机", "storytelling": "叙事", "public+speaking": "公众演讲",
    "memory": "记忆", "brain": "大脑", "cognitive+science": "认知科学",
    "self": "自我", "identity": "身份认同", "love": "爱", "work": "工作",
    "productivity": "效率", "innovation": "创新", "entrepreneur": "创业",
    "social+change": "社会变革", "equality": "平等", "diversity": "多样性",
    "emotions": "情绪", "mindfulness": "正念", "meditation": "冥想", "sleep": "睡眠",
    "animals": "动物", "nature": "自然", "space": "太空", "universe": "宇宙",
    "physics": "物理", "biology": "生物", "medicine": "医学", "mental+health": "心理健康",
    "art": "艺术", "music": "音乐", "film": "电影", "writing": "写作", "books": "书籍",
    "media": "媒体", "internet": "互联网", "data": "数据", "privacy": "隐私",
    "online+privacy": "网络隐私", "surveillance": "监控", "democracy": "民主",
    "government": "政府", "history": "历史", "philosophy": "哲学", "religion": "宗教",
    "global+issues": "全球议题", "poverty": "贫困", "women": "女性", "youth": "青年",
    "parenting": "育儿", "family": "家庭", "trust": "信任", "vulnerability": "脆弱",
    "fear": "恐惧", "empathy": "共情", "compassion": "同理心", "curiosity": "好奇心",
    "interview": "访谈", "blockchain": "区块链", "cryptocurrency": "加密货币",
    "social+media": "社交媒体", "sustainability": "可持续", "energy": "能源",
    "renewable+energy": "可再生能源", "ocean": "海洋", "food": "食物",
    "cities": "城市", "transportation": "交通", "career": "职业", "success": "成功",
    "goals": "目标", "decision+making": "决策", "ethics": "伦理", "justice+system": "司法",
    "life": "生活", "current+events": "时事", "solar+energy": "太阳能", "fossil+fuels": "化石燃料",
    "wind+energy": "风能", "nuclear+energy": "核能", "public+health": "公共卫生",
    "work+life+balance": "工作生活平衡", "artificial+intelligence": "人工智能",
    "ted+ed": "TED-Ed", "tedx": "TEDx", "ideas": "创意", "best+of+the+web": "网络精选",
    "demo": "演示", "spot": "短片", "human+body": "人体", "climate+change": "气候变化",
    "countdown": "气候行动 Countdown", "ted-countdown": "气候行动",
}

STOPWORDS = set("""a an the and or but if then than that this these those it its is are was were be been
being am do does did doing have has had having i you he she we they me him her us them my your his our
their mine yours ours theirs of to in on at by for with about into from up down out over under again
further once here there when where why how what which who whom whose all any both each few more most
other some such no nor not only own same so too very can will just should now would could might must
shall of as if because while during before after above below between through against without within
along across behind beyond plus except""".split())


# ---------------------------------------------------------------- 数据加载

_CATALOG: dict | None = None
_CAT_BY_ID: dict | None = None
_I18N: dict | None = None
_THUMBS: dict | None = None
_TITLE_MT: dict | None = None


def _load_json(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return default


def catalog_map() -> tuple[dict, dict]:
    global _CATALOG, _CAT_BY_ID
    if _CATALOG is None:
        cat = _load_json(data_path("catalog", "catalog.json"), {"talks": []})
        _CATALOG = {t["slug"]: t for t in cat.get("talks", [])}
        _CAT_BY_ID = {str(t["id"]): t for t in cat.get("talks", []) if t.get("id")}
    return _CATALOG, _CAT_BY_ID


def i18n_map() -> dict:
    global _I18N
    if _I18N is None:
        _I18N = _load_json(data_path("catalog", "_i18n.json"), {})
    return _I18N


def title_mt_map() -> dict:
    global _TITLE_MT
    if _TITLE_MT is None:
        _TITLE_MT = _load_json(data_path("catalog", "_title_mt.json"), {})
    return _TITLE_MT


def thumb_map() -> dict:
    global _THUMBS
    if _THUMBS is None:
        _THUMBS = _load_json(data_path("catalog", "_thumbs.json"), {})
    return _THUMBS


def load_talk(talk_id: str) -> dict:
    p = data_path("talks", f"{talk_id}.json")
    if not p.exists():
        raise FileNotFoundError(f"talk {talk_id} not found")
    return json.loads(p.read_text(encoding="utf-8"))


def talk_meta(talk: dict) -> dict:
    """合并 catalog / 页面解析 / i18n / 封面，得到站点展示元数据。"""
    cat, by_id = catalog_map()
    slug = talk.get("slug") or ""
    rec = dict(cat.get(slug) or by_id.get(str(talk.get("id"))) or {})
    rec.setdefault("slug", slug)
    rec.setdefault("title", talk.get("title", ""))
    rec.setdefault("speaker", talk.get("speaker", ""))
    rec.setdefault("durationMs", talk.get("durationMs", 0))
    if not rec.get("topics"):
        rec["topics"] = talk.get("topics") or []
    if not rec.get("description"):
        rec["description"] = talk.get("description") or ""
    i18n = i18n_map().get(slug) or {}
    rec["titleZh"] = (i18n.get("titleZh") or (title_mt_map().get(slug) or {}).get("titleZh")
                      or talk.get("titleZh") or "")
    rec["descriptionZh"] = i18n.get("descriptionZh") or (title_mt_map().get(slug) or {}).get("descriptionZh") or ""
    rec["zhLocale"] = i18n.get("locale") or ""
    thumb = (thumb_map().get(slug) or {}).get("thumb") or ""
    rec["thumb"] = thumb
    rec["streamUrl"] = talk.get("streamUrl") or ""
    rec["youtubeId"] = talk.get("youtubeId") or ""
    rec["media"] = talk.get("media") or ""
    rec["hasChinese"] = any(s.get("zh") for s in (talk.get("sentences") or []))
    return rec


# ---------------------------------------------------------------- 小工具

def _cjk(s: str) -> bool:
    return bool(re.search(r"[\u4e00-\u9fff]", s or ""))


def _clean(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "")).strip()


def _fmt_ms(ms: int) -> str:
    try:
        ms = int(ms)
    except Exception:  # noqa: BLE001
        return "00:00"
    s = max(0, ms // 1000)
    h, m, sec = s // 3600, (s % 3600) // 60, s % 60
    return f"{h}:{m:02d}:{sec:02d}" if h else f"{m:02d}:{sec:02d}"


def _split_sentences(text: str) -> list[str]:
    text = _clean(text)
    if not text:
        return []
    if _cjk(text):
        parts = re.split(r"(?<=[。！？；])", text)
    else:
        parts = re.split(r"(?<=[.!?])\s+", text)
    return [p.strip() for p in parts if len(p.strip()) >= 8]


def _truncate(s: str, n: int) -> str:
    s = _clean(s)
    return s if len(s) <= n else s[: n - 1].rstrip() + "…"


def _topic_zh(slug: str) -> str:
    return TOPIC_ZH.get(slug, slug.replace("+", " ").title())


def _topics_of(talk: dict, meta: dict) -> list[str]:
    seen, out = set(), []
    for t in (talk.get("topics") or meta.get("topics") or []):
        if t not in seen:
            seen.add(t)
            out.append(t)
    return out[:8]


def _tokenize(text: str) -> list[str]:
    return [w.lower() for w in re.findall(r"[A-Za-z][A-Za-z'-]{2,}", text or "")]


def _pick_quotes(sentences: list[dict], max_n: int = 4) -> list[dict]:
    if not sentences:
        return []
    n = len(sentences)
    picks, used = [], set()
    want = [0.08, 0.3, 0.56, 0.82]
    for frac in want:
        if len(picks) >= max_n:
            break
        center = int(frac * (n - 1))
        best, best_i = None, None
        for i in range(max(0, center - 3), min(n, center + 4)):
            if i in used:
                continue
            s = sentences[i]
            txt = s.get("zh") or s.get("en") or ""
            if 12 <= len(txt) <= 130:
                score = abs(len(txt) - 60) + (0 if (s.get("zh") or "").strip() else 40)
                if best is None or score < best:
                    best, best_i = score, i
        if best_i is not None:
            used.add(best_i)
            s = sentences[best_i]
            picks.append({"en": _clean(s.get("en", "")), "zh": _clean(s.get("zh", "")),
                          "startMs": s.get("startMs", 0)})
    if not picks:
        for s in sentences[:max_n]:
            picks.append({"en": _clean(s.get("en", "")), "zh": _clean(s.get("zh", "")),
                          "startMs": s.get("startMs", 0)})
    picks.sort(key=lambda x: x["startMs"])
    return picks


def _build_thought_chain(talk: dict, meta: dict) -> list[dict]:
    sentences = [s for s in (talk.get("sentences") or []) if s.get("en") or s.get("zh")]
    stages = [
        ("开场 · 建立连接", "用故事、问题或反常识事实抓住注意力"),
        ("定义 · 划出问题边界", "说明要解决什么问题，以及为何值得关注"),
        ("展开 · 核心概念", "抛出核心概念与主张，建立共同语言"),
        ("论证 · 证据与案例", "用数据、故事或个人经历支撑观点"),
        ("转折 · 深化矛盾", "引入反面、限制条件或认知转折"),
        ("收束 · 洞见与行动", "升华观点，给出可带走的问题或行动"),
    ]
    out: list[dict] = []
    if len(sentences) >= 6:
        n = len(sentences)
        # 6 段按时间均分（按句子索引切）
        cuts = [round(i * n / len(stages)) for i in range(len(stages) + 1)]
        for idx, (name, purpose) in enumerate(stages):
            a, b = cuts[idx], max(cuts[idx] + 1, cuts[idx + 1])
            seg = sentences[a:b]
            if not seg:
                continue
            mid = seg[len(seg) // 2]
            rep = mid
            for s in seg:
                txt = s.get("zh") or s.get("en") or ""
                if 25 <= len(txt) <= 150:
                    rep = s
                    break
            out.append({
                "stage": name, "purpose": purpose,
                "time": _fmt_ms(rep.get("startMs", 0)),
                "startMs": rep.get("startMs", 0),
                "summary": _truncate(rep.get("zh") or rep.get("en") or "", 120),
                "quote": _clean(rep.get("en") or ""),
                "quoteZh": _clean(rep.get("zh") or ""),
            })
        return out

    # 无字幕 / 短演讲：用核心观点合成结构
    desc = meta.get("descriptionZh") or meta.get("description") or ""
    parts = _split_sentences(desc)
    for i, (name, purpose) in enumerate(stages[:4]):
        txt = parts[i] if i < len(parts) else ""
        out.append({
            "stage": name, "purpose": purpose, "time": "",
            "startMs": None,
            "summary": _truncate(txt or (meta.get("titleZh") or meta.get("title") or ""), 110),
            "quote": "", "quoteZh": "",
        })
    return out


def _extract_vocab(sentences: list[dict], limit: int = 8) -> list[dict]:
    freq: dict[str, int] = {}
    ctx: dict[str, dict] = {}
    for s in sentences:
        en = s.get("en") or ""
        seen_here = set()
        for w in _tokenize(en):
            if len(w) < 6 or w in STOPWORDS:
                continue
            if w not in seen_here:
                freq[w] = freq.get(w, 0) + 1
                seen_here.add(w)
            if w not in ctx:
                ctx[w] = {"word": w, "context": _truncate(en, 120),
                          "contextZh": _truncate(s.get("zh") or "", 80),
                          "startMs": s.get("startMs", 0)}
    # 偏好更长、更学术的词
    cands = sorted(freq.items(), key=lambda kv: (-(len(kv[0]) * 1.0 + min(kv[1], 4) * 0.6), kv[0]))
    out, seen = [], set()
    for w, _c in cands:
        if w in seen:
            continue
        seen.add(w)
        out.append(ctx[w])
        if len(out) >= limit:
            break
    return out


def _detect_rhetoric(sentences: list[dict], chain: list[dict]) -> list[dict]:
    text = " ".join((s.get("en") or "") for s in sentences)
    low = " " + text.lower() + " "
    out: list[dict] = []
    qs = [s for s in sentences if "?" in (s.get("en") or "")]
    if len(qs) >= 1:
        q = qs[0]
        out.append({"name": "设问 / 反问", "example": _truncate(q.get("en", ""), 110),
                    "effect": "用问题牵引听众思考，制造代入感与期待"})
    if re.search(r"\b\d+(\.\d+)?\s*(%|percent|million|billion|thousand|years?|times?)\b", low):
        m = re.search(r"[^.!?]*\b\d+(\.\d+)?\s*(%|percent|million|billion|thousand|years?|times?)\b[^.!?]*[.!?]", text, re.I)
        ex = _truncate(m.group(0), 110) if m else ""
        out.append({"name": "数据锚定", "example": ex, "effect": "用具体数字建立可信度，让抽象观点可量化"})
    if re.search(r"\b(but|however|yet|instead|not because|rather than)\b", low) and len(low) > 80:
        m = re.search(r"[^.!?]*\b(but|however|yet|instead|rather than)\b[^.!?]*[.!?]", text, re.I)
        out.append({"name": "转折对比", "example": _truncate(m.group(0), 110) if m else "",
                    "effect": "先立后破，形成认知反差，把听众带到新视角"})
    you = len(re.findall(r"\byou\b", low))
    we = len(re.findall(r"\bwe\b", low))
    if you + we >= 4:
        out.append({"name": "直接呼告（you / we）", "example": "",
                    "effect": "拉近距离，把演讲变成对话，并建立共同身份"})
    if re.search(r"\b(imagine|picture this|like a|as if)\b", low):
        out.append({"name": "具象类比 / 画面感", "example": "", "effect": "把抽象概念转成可感知的画面，降低理解成本"})
    if re.search(r"\b(i|my|me)\b", low) and text.count("I ") >= 2:
        out.append({"name": "个人叙事", "example": "", "effect": "用亲身经历建立真实感与情感连接"})
    if not out:
        q = chain[0]["quote"] if chain else ""
        out.append({"name": "结构化递进", "example": _truncate(q, 110), "effect": "按「问题—证据—结论」推进，逻辑清晰易跟随"})
    return out[:4]


def _avg_rhythm(sentences: list[dict], duration_ms: int) -> dict:
    zh = "".join((s.get("zh") or "") for s in sentences)
    en = " ".join((s.get("en") or "") for s in sentences)
    if _cjk(zh):
        cps = len(re.findall(r"[\u4e00-\u9fff]", zh)) / max(1.0, duration_ms / 1000)
        note = ("语速偏快（>5.5 字/秒），适合短句、清晰停顿与关键词重读" if cps > 5.5
                else "语速适中，适合模仿跟读与要点停顿" if cps >= 3.2
                else "语速从容，适合练习重音、停顿与情感表达")
        return {"metric": "字/秒", "value": round(cps, 1), "note": note}
    wpm = len(re.findall(r"[A-Za-z']+", en)) / max(1.0, duration_ms / 60000)
    note = ("语速较快（>165 wpm），注意连读弱读" if wpm > 165
            else "语速适中（120–165 wpm），适合影子跟读" if wpm >= 120
            else "语速偏慢，适合逐句精听与模仿")
    return {"metric": "词/分钟", "value": round(wpm), "note": note}


# ---------------------------------------------------------------- 本地规则解析

def build_local_insight(talk: dict, meta: dict | None = None) -> dict:
    meta = meta or talk_meta(talk)
    sentences = talk.get("sentences") or []
    title = talk.get("title") or meta.get("title") or ""
    title_zh = meta.get("titleZh") or ""
    desc_zh = _clean(meta.get("descriptionZh") or "")
    desc_en = _clean(meta.get("description") or talk.get("description") or "")
    topics = _topics_of(talk, meta)
    topics_zh = [_topic_zh(t) for t in topics]
    topic_main = topics_zh[0] if topics_zh else "这一主题"
    dur_ms = int(talk.get("durationMs") or meta.get("durationMs") or 0)

    # ---- 核心观点
    if desc_zh:
        abstract = _truncate(desc_zh, 420)
        desc_parts = _split_sentences(desc_zh)
        one_liner = _truncate(desc_parts[0] if desc_parts else desc_zh, 90)
    elif desc_en:
        abstract = _truncate(desc_en, 420)
        desc_parts_en = _split_sentences(desc_en)
        one_liner = _truncate(desc_parts_en[0] if desc_parts_en else desc_en, 100)
    else:
        first = next((s for s in sentences if (s.get("zh") or s.get("en"))), None)
        one_liner = _truncate((first.get("zh") or first.get("en")) if first else (title_zh or title), 90)
        abstract = _truncate(one_liner + " " + (desc_en or ""), 420)

    takeaways: list[dict] = []
    base_parts = _split_sentences(desc_zh) if desc_zh else []
    for i, p in enumerate(base_parts[:3]):
        takeaways.append({"title": f"核心要点 {i + 1}", "detail": _truncate(p, 150)})
    if len(takeaways) < 3 and sentences:
        zh_sents = [s for s in sentences if (s.get("zh") or "").strip()]
        picks = []
        if zh_sents:
            for frac in (0.18, 0.48, 0.78):
                idx = min(len(zh_sents) - 1, int(frac * len(zh_sents)))
                picks.append(zh_sents[idx])
        else:
            for frac in (0.18, 0.48, 0.78):
                idx = min(len(sentences) - 1, int(frac * len(sentences)))
                picks.append(sentences[idx])
        for s in picks:
            if len(takeaways) >= 4:
                break
            txt = _clean(s.get("zh") or s.get("en") or "")
            if txt and len(txt) >= 12:
                takeaways.append({"title": f"演讲摘录 · {_fmt_ms(s.get('startMs', 0))}",
                                  "detail": _truncate(txt, 150)})
    if not takeaways:
        # 无简介无字幕：按主题生成要点
        takeaways = [
            {"title": f"主题聚焦：{topic_main}", "detail": f"围绕「{topic_main}」展开核心论述。"},
            {"title": "表达结构", "detail": "按「问题—观点—证据—结论」组织内容，适合作为口语与写作范本。"},
            {"title": "迁移应用", "detail": "把演讲中的核心问题带回自己的工作与学习场景重新审视。"},
        ]
    if len(takeaways) < 3:
        takeaways.append({"title": "观看建议", "detail": "先看核心观点建立框架，再进入逐句精读核对论证细节。"})

    keywords = [{"en": t.replace("+", " "), "zh": _topic_zh(t)} for t in topics[:6]]
    for v in _extract_vocab(sentences, limit=4):
        if len(keywords) >= 8:
            break
        keywords.append({"en": v["word"], "zh": ""})

    questions = [
        f"「{title_zh or title}」想回答的核心问题是什么？",
        f"演讲者围绕「{topic_main}」给出了哪些关键论据与案例？",
        "这场演讲的结构、修辞与说服方式，有哪些可以迁移到自己的表达中？",
    ]
    why = (f"这是一场关于「{('、'.join(topics_zh[:3]) or '综合主题')}」的 TED 演讲"
           f"（约 {max(1, round(dur_ms / 60000))} 分钟）。"
           "它既提供理解议题的认知框架，也是一份英语精读与公众表达的结构化范本。")

    core = {
        "oneLiner": one_liner,
        "thesis": one_liner,
        "abstract": abstract,
        "takeaways": takeaways[:4],
        "questions": questions,
        "whyItMatters": why,
        "keywords": keywords,
    }

    # ---- 思维链路 / 认知架构 / 演讲模型 / 深度分析
    chain = _build_thought_chain(talk, meta)
    quotes = _pick_quotes(sentences, 4)
    vocab = _extract_vocab(sentences, 8)
    rhetoric = _detect_rhetoric(sentences, chain)
    rhythm = _avg_rhythm(sentences, dur_ms or 1)
    low_text = " ".join((s.get("en") or "") for s in sentences).lower()

    hook = ""
    if sentences:
        hook = _clean(sentences[0].get("en") or sentences[0].get("zh") or "")
        if sentences[0].get("zh") and sentences[0].get("en"):
            hook = _clean(sentences[0]["en"])
    hook = hook or one_liner

    structure = [{"step": c["stage"], "desc": c["purpose"], "time": c["time"]} for c in chain]

    persuasion = [
        {"mode": "Logos · 逻辑", "label": "理性论证",
         "detail": ("使用数据/事实类表述支撑观点" if re.search(r"\b\d+(\.\d+)?\s*(%|percent|million|billion)\b", low_text)
                    else "以问题推演与结构化论述为主"),
         "example": next((q["en"] for q in quotes if re.search(r"\d", q["en"])), "")},
        {"mode": "Pathos · 情感", "label": "情感共鸣",
         "detail": ("通过个人叙事与画面感引发共鸣" if re.search(r"\b(i|my|we|feel|love|fear|hope)\b", low_text)
                    else "借助主题本身的意义感与代入式提问建立连接"),
         "example": next((q["en"] for q in quotes if re.search(r"\b(i|my|we)\b", q["en"], re.I)), "")},
        {"mode": "Ethos · 可信", "label": "人格与可信度",
         "detail": "以讲者身份、亲身经验或研究背景建立信任",
         "example": next((q["en"] for q in quotes if re.search(r"\b(research|study|experience|years)\b", q["en"], re.I)), "")},
    ]

    applications = [
        f"英语学习：用这场演讲做精读/影子跟读，积累「{topic_main}」主题表达。",
        "公众演讲：复用「钩子→问题→概念→证据→转折→收束」六段结构写自己的稿子。",
        "思考分析：追问演讲者的关键假设与证据边界，形成自己的判断。",
    ]
    template = (
        f"【开场钩子】{_truncate(hook, 70)}\n"
        f"【问题界定】为什么「{topic_main}」值得关注？\n"
        f"【核心主张】{_truncate(one_liner, 80)}\n"
        f"【展开一】{_truncate(takeaways[0]['detail'], 70)}\n"
        f"【展开二】{_truncate(takeaways[1]['detail'], 70) if len(takeaways) > 1 else '补充案例与对比'}\n"
        "【转折深化】如果上述条件不成立，会发生什么？\n"
        f"【收束行动】{_truncate(takeaways[2]['detail'], 70) if len(takeaways) > 2 else '回扣开场，给出行动'} "
    )
    speech_model = {
        "title": "问题—证据—转折—行动 模型" if len(sentences) >= 6 else "观点—展开—总结 模型",
        "hook": _truncate(hook, 140),
        "structure": structure,
        "rhetoric": rhetoric,
        "rhythm": rhythm,
        "persuasion": persuasion,
        "template": template,
    }

    cognitive_layers = [
        {"level": "L1", "name": "现象层 · 问题从哪来",
         "summary": "识别演讲真正要回应的现实问题与语境。",
         "points": [questions[0], _truncate(one_liner, 120)]},
        {"level": "L2", "name": "概念层 · 关键词与定义",
         "summary": "掌握理解内容所需的概念工具与领域词汇。",
         "points": [f"{k['en']} · {k['zh']}" if k.get("zh") else k["en"] for k in keywords[:6]] or topics_zh},
        {"level": "L3", "name": "论证层 · 证据与推理链",
         "summary": "看清观点如何被一步步支撑、转折与收束。",
         "points": [f"{c['stage']}：{_truncate(c['summary'], 70)}" for c in chain[:5]] or [questions[1]]},
        {"level": "L4", "name": "模型层 · 可迁移框架",
         "summary": "把内容与表达提炼成可复用的思考/演讲模型。",
         "points": [speech_model["title"]] + [f"{s['step']}：{s['desc']}" for s in structure[:4]]},
        {"level": "L5", "name": "应用层 · 迁移与行动",
         "summary": "从「知道」走向「用到」：学习、表达与决策。",
         "points": applications},
    ]

    deep = {
        "summary": f"基于本地结构分析的快速解读（未调用 AI）。核心主题：{('、'.join(topics_zh[:4]) or topic_main)}。配置 AI Key 后可生成带论证评估与反方视角的深度报告。",
        "strengths": [
            f"结构完整：{chain[0]['stage'] if chain else '开场'} → {chain[-1]['stage'] if chain else '收束'}，形成闭环。",
            f"修辞特征：{'、'.join(r['name'] for r in rhetoric[:3])}。",
            f"节奏：{rhythm['metric']}约 {rhythm['value']}，{rhythm['note']}。",
        ],
        "blindSpots": [
            "演讲以核心主张和典型案例为主，可进一步追问证据样本、前提假设与适用边界。",
            "若缺少中文字幕或结构数据，要点由标题/简介与时间切分推断，需要结合原文核对。",
        ],
        "counterarguments": [
            f"反方可能会问：如果「{topic_main}」的关键条件发生变化，演讲的结论还成立吗？",
            "是否存在被忽略的利益相关方或长期副作用？",
        ],
        "applications": applications,
        "followUps": [
            "用 3 个问题拆解这场演讲的论证逻辑",
            "列出支持与反对其核心观点的各一条最强理由",
            f"把这场的结构迁移成一篇 {max(3, min(8, round(dur_ms / 60000)))} 分钟的新演讲稿",
        ],
    }

    return {
        "talkId": str(talk.get("id", "")),
        "engine": "local",
        "engineLabel": "本地规则解析",
        "model": "",
        "generatedAt": int(time.time()),
        "core": core,
        "cognitive": {"layers": cognitive_layers},
        "thoughtChain": chain,
        "speechModel": speech_model,
        "quotes": quotes,
        "vocab": vocab,
        "deepAnalysis": deep,
    }


# ---------------------------------------------------------------- AI 调用

def _cfg(cfg: dict | None) -> dict:
    cfg = cfg or {}
    base = (cfg.get("base_url") or cfg.get("baseUrl") or
            __import__("os").environ.get("TED_BASE_URL") or "https://api.openai.com/v1").strip().rstrip("/")
    key = (cfg.get("api_key") or cfg.get("apiKey") or
           __import__("os").environ.get("OPENAI_API_KEY") or "").strip()
    model = (cfg.get("model") or __import__("os").environ.get("TED_MODEL") or "gpt-4o-mini").strip()
    return {"base_url": base, "api_key": key, "model": model}


def _http_json(url: str, body: dict | None, headers: dict, timeout: int = 90) -> dict:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers,
                                 method="POST" if body is not None else "GET")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8", "replace"))


def _extract_chat_message(d: dict) -> tuple[str, str, str]:
    """返回 (finish_reason, content, reasoning_content)；兼容 content 为字符串或分段数组。"""
    ch = (d.get("choices") or [{}])[0] or {}
    msg = ch.get("message") or {}
    content = msg.get("content")
    if isinstance(content, list):
        parts = []
        for p in content:
            if isinstance(p, dict):
                parts.append(str(p.get("text") or p.get("content") or ""))
            elif p is not None:
                parts.append(str(p))
        content = "".join(parts)
    if content is None:
        content = ""
    return str(ch.get("finish_reason") or ""), str(content), str(msg.get("reasoning_content") or "")


def call_chat(cfg: dict | None, messages: list[dict], temperature: float = 0.4,
              max_tokens: int = 3000, json_mode: bool = True) -> str:
    """调用 OpenAI 兼容 chat/completions。

    推理模型（如 deepseek-reasoner / deepseek-flash）会先消耗 reasoning tokens 再输出 content；
    max_tokens 偏小时会出现 content 为空或 JSON 被截断（finish_reason=length）。
    这里检测该情况并自动提高预算重试一次。
    """
    c = _cfg(cfg)
    if not c["api_key"]:
        raise RuntimeError("未配置 AI API Key")
    url = c["base_url"] + "/chat/completions"
    headers = {"Content-Type": "application/json", "Authorization": f"Bearer {c['api_key']}",
               "User-Agent": "ted-insight-site/1.0"}

    def post(tokens: int):
        body = {"model": c["model"], "messages": messages,
                "temperature": temperature, "max_tokens": tokens}
        try:
            req_body = dict(body)
            if json_mode:
                req_body["response_format"] = {"type": "json_object"}
            return _http_json(url, req_body, headers)
        except urllib.error.HTTPError as e:
            detail = ""
            try:
                detail = e.read().decode("utf-8", "replace")[:300]
            except Exception:  # noqa: BLE001
                pass
            # 部分服务不支持 response_format：去掉后再试一次
            if json_mode and e.code == 400:
                return _http_json(url, body, headers)
            raise RuntimeError(f"AI 接口错误 HTTP {e.code}: {detail}") from e
        except urllib.error.URLError as e:
            raise RuntimeError(f"AI 接口网络错误: {e.reason}") from e

    d = post(max_tokens)
    finish, content, reasoning = _extract_chat_message(d)
    if (finish == "length" or not content.strip()) and max_tokens < 16000:
        bump = min(16000, max(8192, max_tokens * 2))
        if bump > max_tokens:
            try:
                d2 = post(bump)
                finish2, content2, reasoning2 = _extract_chat_message(d2)
                if content2.strip() or finish2 != "length":
                    finish, content, reasoning = finish2, content2, reasoning2 or reasoning
            except Exception:  # noqa: BLE001 - 保留首次结果用于错误说明
                pass
    if not content.strip():
        extra = f"，reasoning 长度 {len(reasoning)}" if reasoning else ""
        raise RuntimeError(
            f"AI 返回空内容（finish_reason={finish or 'unknown'}{extra}；推理模型可能耗尽了 max_tokens，"
            "请增大输出上限或更换模型）"
        )
    if finish == "length":
        raise RuntimeError(
            "AI 输出被截断（finish_reason=length）：推理模型消耗了过多输出预算，请增大 max_tokens 或更换模型"
        )
    return content


def parse_json_response(text: str) -> dict:
    """稳健解析模型返回的 JSON：兼容推理模型/<think>、Markdown 围栏、前后说明文字与多段 content。"""
    if isinstance(text, list):
        parts = []
        for p in text:
            if isinstance(p, dict):
                parts.append(str(p.get("text") or p.get("content") or ""))
            else:
                parts.append(str(p))
        text = "".join(parts)
    text = (text or "").strip()
    if not text:
        raise ValueError("AI 返回不是合法 JSON（内容为空）")
    text = re.sub(r"<think>[\s\S]*?</think>", "", text, flags=re.IGNORECASE).strip()
    text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
    text = re.sub(r"\s*```$", "", text)
    try:
        obj = json.loads(text)
        if isinstance(obj, dict):
            return obj
    except Exception:
        pass
    # 从每个 '{' 起尝试 raw_decode：容忍前后说明文字、多个花括号片段、字符串内的括号
    dec = json.JSONDecoder()
    for i, ch in enumerate(text):
        if ch != "{":
            continue
        try:
            obj, _end = dec.raw_decode(text, i)
            if isinstance(obj, dict):
                return obj
        except Exception:
            continue
    a, b = text.find("{"), text.rfind("}")
    if a >= 0 and b > a:
        try:
            obj = json.loads(text[a:b + 1])
            if isinstance(obj, dict):
                return obj
        except Exception:
            pass
    raise ValueError("AI 返回不是合法 JSON（内容不完整或格式异常）")


def test_connection(cfg: dict) -> dict:
    c = _cfg(cfg)
    if not c["api_key"]:
        return {"ok": False, "error": "未填写 API Key"}
    try:
        txt = call_chat(c, [{"role": "user", "content": "回复 JSON：{\"ok\":true}"}],
                        temperature=0, max_tokens=256, json_mode=False)
        return {"ok": True, "model": c["model"], "reply": (txt or "")[:80]}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": str(e)[:300]}


def _transcript_excerpt(talk: dict, max_chars: int = 6500) -> str:
    sents = talk.get("sentences") or []
    if not sents:
        return "（无字幕轨）"
    # 均匀抽样，避免只看到开头
    budget = max_chars
    step = max(1, len(sents) // 120)
    chosen = sents[::step]
    lines = []
    for s in chosen:
        line = f"[{s.get('id')}] {_fmt_ms(s.get('startMs', 0))} EN: {s.get('en', '')}"
        if s.get("zh"):
            line += f" | ZH: {s.get('zh', '')}"
        if sum(len(x) for x in lines) + len(line) > budget:
            break
        lines.append(line)
    return "\n".join(lines)


_INSIGHT_SCHEMA_HINT = """只输出一个 JSON 对象，键固定为：
{
 "core": {"oneLiner":"一句话核心（≤40字）","thesis":"核心论点","abstract":"核心观点阐述（2-4句）","takeaways":[{"title":"要点标题","detail":"要点阐述"}],"questions":["演讲试图回答的问题 ×3"],"whyItMatters":"为什么值得看","keywords":[{"en":"英文词","zh":"中文"}]},
 "cognitive": {"layers":[{"level":"L1","name":"现象层 · ...","summary":"该层作用","points":["...","..."]},{"level":"L2","name":"概念层 · ...","summary":"","points":[]},{"level":"L3","name":"论证层 · ...","summary":"","points":[]},{"level":"L4","name":"模型层 · ...","summary":"","points":[]},{"level":"L5","name":"应用层 · ...","summary":"","points":[]}]},
 "thoughtChain": [{"stage":"开场 · ...","purpose":"该阶段作用","time":"mm:ss","startMs":0,"summary":"内容概要","quote":"英文原句","quoteZh":"中文"}],
 "speechModel": {"title":"模型名","hook":"开场钩子分析","structure":[{"step":"...","desc":"...","time":"mm:ss"}],"rhetoric":[{"name":"修辞/技巧","example":"原句","effect":"效果"}],"rhythm":{"metric":"字/秒或词/分钟","value":0,"note":"节奏点评"},"persuasion":[{"mode":"Logos · 逻辑","label":"","detail":"","example":""},{"mode":"Pathos · 情感","label":"","detail":"","example":""},{"mode":"Ethos · 可信","label":"","detail":"","example":""}],"template":"可复用演讲模板（多行文本）"},
 "quotes": [{"en":"英文原句","zh":"中文","startMs":0}],
 "vocab": [{"word":"英文词","context":"所在原句","contextZh":"中文语境","meaning":"中文释义"}],
 "deepAnalysis": {"summary":"总体评价","strengths":["..."],"blindSpots":["..."],"counterarguments":["..."],"applications":["..."],"followUps":["..."]}
}
要求：全部使用简体中文阐述（英文原句/例句保留）；内容必须基于给定演讲标题、简介与字幕，不要编造未出现的事实；thoughtChain 的 startMs/time 必须来自字幕时间戳。"""


def _merge_insight(local: dict, ai: dict, model: str) -> dict:
    """AI 结果为主，缺失字段用本地结果补齐。"""
    out = json.loads(json.dumps(local, ensure_ascii=False))
    out["engine"] = "ai"
    out["engineLabel"] = "AI 深度解析"
    out["model"] = model
    out["generatedAt"] = int(time.time())
    for k in ("core", "cognitive", "speechModel", "deepAnalysis"):
        if isinstance(ai.get(k), dict):
            base = out.get(k, {})
            for kk, vv in ai[k].items():
                if vv not in (None, "", [], {}):
                    base[kk] = vv
            out[k] = base
    for k in ("thoughtChain", "quotes", "vocab"):
        if isinstance(ai.get(k), list) and ai[k]:
            out[k] = ai[k]
    # 归一化：思考链缺失时间则回填本地时间
    local_chain = local.get("thoughtChain") or []
    for i, c in enumerate(out.get("thoughtChain") or []):
        if c.get("startMs") in (None, "") and i < len(local_chain):
            c["startMs"] = local_chain[i].get("startMs")
            c["time"] = c.get("time") or local_chain[i].get("time", "")
    return out


def generate_ai_insight(talk: dict, meta: dict, cfg: dict, local: dict | None = None) -> dict:
    c = _cfg(cfg)
    local = local or build_local_insight(talk, meta)
    if not c["api_key"]:
        raise RuntimeError("未配置 AI API Key")
    title = meta.get("titleZh") or talk.get("title") or meta.get("title") or ""
    desc = meta.get("descriptionZh") or meta.get("description") or talk.get("description") or ""
    user = f"""演讲标题：{talk.get('title') or meta.get('title') or ''}
中文标题：{meta.get('titleZh') or '（暂无官方中文标题）'}
讲者：{talk.get('speaker') or meta.get('speaker') or ''}
主题：{', '.join(_topics_of(talk, meta))}
简介：{desc[:1200]}
时长：{round(int(talk.get('durationMs') or 0) / 60000, 1)} 分钟
字幕节选（时间/英文/中文）：
{_transcript_excerpt(talk)}

请完成「TED 演讲认知解析」，帮助中文学习者层层穿透理解演讲，并提炼可迁移的演讲模型。
{_INSIGHT_SCHEMA_HINT}"""
    txt = call_chat(c, [
        {"role": "system", "content": "你是一位顶尖的 TED 演讲分析师、认知教练与英语精读老师，擅长把演讲拆成清晰的认知架构、思维链路与可复用演讲模型。严谨、具体、不空泛。"},
        {"role": "user", "content": user},
    ], temperature=0.35, max_tokens=8192, json_mode=True)
    ai = parse_json_response(txt)
    return _merge_insight(local, ai, c["model"])


# ---------------------------------------------------------------- 演讲稿生成

def _local_speech(req: dict, ref_talk: dict | None, ref_insight: dict | None) -> dict:
    topic = _clean(req.get("topic") or "一个值得讲给世界的新想法")
    audience = _clean(req.get("audience") or "对主题好奇的普通听众")
    duration = max(1, int(req.get("durationMin") or 5))
    tone = _clean(req.get("tone") or "激励")
    goal = _clean(req.get("goal") or "让听众理解一个核心观点，并愿意采取一个小行动")
    lang = (req.get("language") or "zh").lower()
    model_name = ""
    structure = []
    if ref_insight:
        sm = ref_insight.get("speechModel") or {}
        model_name = sm.get("title") or ""
        structure = [s.get("step", "") for s in (sm.get("structure") or [])]
    if not structure:
        structure = ["开场 · 建立连接", "定义 · 划出问题边界", "展开 · 核心概念", "论证 · 证据与案例",
                     "转折 · 深化矛盾", "收束 · 洞见与行动"]
    ref_title = ""
    if ref_talk:
        ref_title = ref_talk.get("title") or ""

    minutes_note = f"目标时长 {duration} 分钟（中文约 {duration * 240} 字 / 英文约 {duration * 135} 词）"

    if lang == "en":
        title = f"\"{topic}\": From Insight to Action"
        opening = (f"[0:00–0:{max(1, min(1, duration // 5))}] Open with a vivid hook about \"{topic}\". "
                   "Start with a surprising fact, a short personal story, or a direct question to your audience. "
                   "Connect it to why this matters to them right now.")
        body = [
            {"heading": "1. Redefine the Problem", "content": f"[Problem] Why does \"{topic}\" matter for {audience}? Name the common assumption and challenge it. Make the tension concrete with one example.", "tips": "Use 'Most of us think… but actually…' to create contrast."},
            {"heading": "2. Your Core Idea", "content": f"[Big Idea ×1] State your one-sentence thesis about \"{topic}\": 'The real issue is not X — it is Y.' Explain it with a simple analogy.", "tips": "One idea only. Repeat it in three different ways."},
            {"heading": "3. Evidence in Three Moves", "content": f"[Evidence] Support your thesis with three moves: a number or research finding, a story or case, and a concrete before/after contrast. Tie each back to {audience}.", "tips": "Numbers make it credible; stories make it memorable."},
            {"heading": "4. The Turn & Call to Action", "content": f"[Turn + Action] Acknowledge the strongest objection, then reframe it. End with one small, specific action {audience} can take today.", "tips": "End where you began — echo your opening image."},
        ] if duration >= 4 else [
            {"heading": "1. Problem & Big Idea", "content": f"[Opening + Thesis] Hook the audience with a question about \"{topic}\", then state your one-sentence thesis.", "tips": "Keep it under 35 words."},
            {"heading": "2. Evidence & Action", "content": f"[Proof + Close] Give one vivid example and one number. Close with a concrete action for {audience}.", "tips": "Finish with a memorable one-liner."},
        ]
        closing = f"[Closing] Return to your opening image and deliver the takeaway: {goal}. Invite {audience} to take one step."
        tips = ["Open with a hook, not a greeting.", "Pause after every key sentence.", "Use rule of three for key points.",
                "Close with a single clear call to action."]
        devices = [{"name": "Rule of Three", "usage": "Use three parallel points in your Evidence section."},
                   {"name": "Contrast", "usage": "Frame: 'Not X — but Y.'"},
                   {"name": "Rhetorical Question", "usage": "Ask one question in the opening and answer it later."}]
    else:
        title = f"《{topic}》：从洞察到行动"
        hmin = max(1, round(duration / 5))
        opening = (f"【开场 · 0:00–0:{hmin:02d}】用一个画面、反常识事实或提问开场："
                   f"“你有没有想过，「{topic}」正在悄悄改变我们所熟悉的一切？” "
                   f"紧接着给出一个与「{audience}」切身相关的真实细节，建立连接。"
                   "（可替换为你的亲身经历：__）")
        body = [
            {"heading": "一、问题重构：我们一直忽略的是什么",
             "content": f"指出关于「{topic}」的常见误解，然后反转：“我们以为问题在于 __，但真正的问题是 __。” "
                        f"说明它为什么此刻对「{audience}」尤其重要。",
             "tips": "用 1 个对比句建立张力，避免一上来就讲道理。"},
            {"heading": "二、核心主张：一句话说清楚你的观点",
             "content": f"明确抛出主张：“关于「{topic}」，我的核心观点是 __。” "
                        "用类比或公式解释它，让听众能用一句话复述。（如果只有一个想法，这场演讲就成功了。）",
             "tips": "只讲一个核心观点；用三种方式重复它。"},
            {"heading": "三、证据链：数据 × 故事 × 对比",
             "content": f"用三步支撑主张：① 一个数字/研究（可信度）；② 一个具体故事或案例（记忆点）；"
                        f"③ 一个前后对比或反例（说服力）。每一步都回扣「{audience}」的处境。",
             "tips": "数据让观点可信，故事让人记住，对比让人行动。"},
            {"heading": "四、转折与边界：直面最强反驳",
             "content": f"主动承认一个反方观点：“当然，有人会说 __。” 然后给出你的回应与适用边界。"
                        "这一步能建立可信度，避免说得太满。",
             "tips": "先认可对方合理处，再给出你的限定条件。"},
        ] if duration >= 4 else [
            {"heading": "一、问题与主张", "content": f"用问题开场引出「{topic}」，快速给出核心主张（一句话）与一个具体例子。", "tips": "控制在 60 秒内。"},
            {"heading": "二、证据与行动", "content": f"给出一个数据或故事支撑，结尾落到「{audience}」今天就能做的一小步。", "tips": "结尾回扣开场画面。"},
        ]
        closing = (f"【收束 · 回扣 + 行动】回到开场的问题或画面，用一句金句总结：{goal}。"
                   f"最后给出明确行动：“从今天起，请「{audience}」试着做一件小事：__。”")
        tips = ["开场 30 秒内抛出问题或反常识事实，不要先客套。", "每讲完一个重要观点停顿 1–2 秒，让听众消化。",
                "关键概念至少重复 3 次，并配一个具体例子。", "结尾回扣开场，只给一个清晰的行动号召。"]
        devices = [{"name": "三连排比", "usage": "在核心主张或结尾使用三个平行短句增强节奏。"},
                   {"name": "对比反差", "usage": "“不是……而是……”句式，先立后破。"},
                   {"name": "设问开场", "usage": "开场抛出一个问题，在结尾回答形成闭环。"},
                   {"name": "具象类比", "usage": "用听众熟悉的事物解释陌生概念。"}]

    body_text = " ".join(x["content"] for x in body)
    char_count = len(re.sub(r"\s+", "", title + opening + body_text + closing))
    outline = [{"stage": s, "length": f"约 {max(1, round(duration / len(structure)))} 分钟"} for s in structure]
    md_parts = [f"# {title}", "", f"> 受众：{audience} · 时长：{duration} 分钟 · 语调：{tone} · 模型：{model_name or '经典 TED 结构'}", "",
                "## 开场", opening, ""]
    for b in body:
        md_parts += [f"## {b['heading']}", b["content"], f"*表达提示：{b['tips']}*", ""]
    md_parts += ["## 收束", closing, "", "## 演讲提示"] + [f"- {t}" for t in tips]
    if ref_title:
        md_parts += ["", f"> 结构参考自 TED 演讲：{ref_title}"]
    return {
        "engine": "local",
        "engineLabel": "本地结构模板",
        "model": "",
        "title": title,
        "topic": topic,
        "audience": audience,
        "durationMin": duration,
        "tone": tone,
        "language": lang,
        "estimatedMinutes": duration,
        "charCount": char_count,
        "minutesNote": minutes_note,
        "referenceTalk": ref_title,
        "speechModelName": model_name or "经典 TED 结构",
        "outline": outline,
        "opening": opening,
        "body": body,
        "closing": closing,
        "deliveryTips": tips,
        "rhetoricalDevices": devices,
        "markdown": "\n".join(md_parts),
    }


def build_local_speech(req: dict, ref_talk: dict | None = None,
                       ref_insight: dict | None = None) -> dict:
    req = req or {}
    return _local_speech(req, ref_talk, ref_insight)


def generate_ai_speech(req: dict, cfg: dict, ref_talk: dict | None = None,
                       ref_insight: dict | None = None) -> dict:
    c = _cfg(cfg)
    if not c["api_key"]:
        raise RuntimeError("未配置 AI API Key")
    local = _local_speech(req, ref_talk, ref_insight)
    ref_bits = ""
    if ref_insight:
        sm = ref_insight.get("speechModel") or {}
        steps = "; ".join(str(s.get("step", "")) + ":" + str(s.get("desc", ""))
                          for s in (sm.get("structure") or [])[:6])
        rhet = "; ".join(str(r.get("name", "")) for r in (sm.get("rhetoric") or [])[:4])
        ref_bits = f"\n参考演讲模型：{sm.get('title', '')}\n结构：{steps}\n修辞手法：{rhet}"
    topic = _clean(req.get("topic") or "")
    lang = "英文" if (req.get("language") or "zh").lower() == "en" else "简体中文"
    user = f"""请为以下需求撰写一篇 TED 风格演讲稿，使用{lang}：
主题：{topic}
受众：{req.get('audience') or '普通听众'}
目标时长：{req.get('durationMin') or 5} 分钟
语调：{req.get('tone') or '激励'}
目标：{req.get('goal') or '让听众理解核心观点并愿意行动'}{ref_bits}

只输出 JSON：
{{"title":"标题","opening":"开场逐字稿（含时间提示）","body":[{{"heading":"小节标题","content":"该节逐字稿/内容要点（可直接讲，也可留少量填空）","tips":"表达提示"}}],"closing":"收尾逐字稿","deliveryTips":["演讲提示×3-4"],"rhetoricalDevices":[{{"name":"修辞/技巧","usage":"使用建议"}}],"outline":[{{"stage":"阶段","length":"时长"}}]}}
要求：结构完整、有钩子/转折/行动号召；观点必须具体；体现参考演讲模型的结构与修辞；篇幅符合目标时长；不要输出 JSON 以外的内容。"""
    txt = call_chat(c, [
        {"role": "system", "content": "你是世界级 TED 演讲教练与撰稿人，擅长把抽象想法写成有画面、有节奏、有行动号召的演讲稿。"},
        {"role": "user", "content": user},
    ], temperature=0.7, max_tokens=8192, json_mode=True)
    ai = parse_json_response(txt)
    out = json.loads(json.dumps(local, ensure_ascii=False))
    out["engine"] = "ai"
    out["engineLabel"] = "AI 演讲稿"
    out["model"] = c["model"]
    for k in ("title", "opening", "closing"):
        if isinstance(ai.get(k), str) and ai[k].strip():
            out[k] = ai[k].strip()
    for k in ("body", "deliveryTips", "rhetoricalDevices", "outline"):
        if isinstance(ai.get(k), list) and ai[k]:
            out[k] = ai[k]
    body_text = out["opening"] + " ".join(
        (x.get("content", "") if isinstance(x, dict) else str(x)) for x in out.get("body", [])) + out["closing"]
    out["charCount"] = len(re.sub(r"\s+", "", body_text))
    md = [f"# {out['title']}", "", f"> 受众：{out.get('audience')} · 时长：{out.get('durationMin')} 分钟 · 语调：{out.get('tone')} · 模型：{out.get('speechModelName')}", "",
          "## 开场", out["opening"], ""]
    for b in out.get("body", []):
        md += [f"## {b.get('heading', '')}", b.get("content", ""),
               f"*表达提示：{b.get('tips', '')}*" if b.get("tips") else "", ""]
    md += ["## 收束", out["closing"], "", "## 演讲提示"] + [f"- {t}" for t in out.get("deliveryTips", [])]
    out["markdown"] = "\n".join(md)
    return out


def insight_cache_path(talk_id: str) -> Path:
    return INSIGHTS_DIR / f"{talk_id}.json"


def load_cached_insight(talk_id: str) -> dict | None:
    p = insight_cache_path(talk_id)
    if p.exists():
        try:
            return json.loads(p.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            return None
    return None


def save_insight(talk_id: str, data: dict) -> None:
    INSIGHTS_DIR.mkdir(parents=True, exist_ok=True)
    p = insight_cache_path(talk_id)
    tmp = p.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    tmp.replace(p)


def get_or_build_local_insight(talk_id: str, save: bool = True) -> dict:
    cached = load_cached_insight(talk_id)
    if cached:
        return cached
    talk = load_talk(talk_id)
    meta = talk_meta(talk)
    ins = build_local_insight(talk, meta)
    if save:
        save_insight(talk_id, ins)
    return ins
