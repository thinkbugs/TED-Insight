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

import http.client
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


# ---------------------------------------------------------------- 价值模型（本地规则 / AI 共用结构）

VALUE_CHAINS = [
    {
        "key": "self", "name": "自我链路", "short": "自我",
        "tagline": "从「我」出发 · 内在需要与能力",
        "problem": "个体如何认识自己、安顿内心，并把潜能转化为持续行动",
        "value": "让个人获得清晰的自我认知、内在动力与成长能力",
        "stakeholders": ["自己", "学习者", "成长中的个体"],
        "topics": ["self", "identity", "psychology", "happiness", "motivation", "emotions", "mindfulness",
                   "meditation", "creativity", "personal+growth", "memory", "brain", "cognitive+science",
                   "language", "success", "goals", "decision+making", "learning", "confidence"],
        "keywords": ["identity", "myself", "emotion", "motivation", "creativity", "curious", "memory", "habit",
                     "confidence", "purpose", "meaning", "self", "brain", "mind", "内在", "自我", "成长", "思考"],
        "nodes": [
            {"name": "自我觉察", "kind": "认知", "desc": "看见自己的情绪、动机与思维盲区",
             "keys": ["self", "identity", "psychology", "emotions", "mindfulness", "emotion", "feel", "aware"]},
            {"name": "内在动机", "kind": "驱动", "desc": "找到愿意长期投入的热情与理由",
             "keys": ["motivation", "happiness", "goals", "personal+growth", "passion", "purpose", "drive"]},
            {"name": "创造力", "kind": "能力", "desc": "把想法转化为新的表达与解决方案",
             "keys": ["creativity", "innovation", "design", "art", "creative", "idea"]},
            {"name": "情绪韧性", "kind": "心理", "desc": "在压力与不确定中保持稳定与恢复力",
             "keys": ["mental+health", "fear", "vulnerability", "stress", "anxiety", "resilience", "emotion"]},
            {"name": "认知升级", "kind": "思维", "desc": "更新看待问题的方式与心智模型",
             "keys": ["brain", "cognitive+science", "memory", "language", "learning", "think", "mind"]},
            {"name": "意义感", "kind": "价值", "desc": "把日常选择与更大的目标连接起来",
             "keys": ["meaning", "purpose", "philosophy", "life", "spirit"]},
        ],
    },
    {
        "key": "relationship", "name": "关系链路", "short": "关系",
        "tagline": "从「我」到「你」 · 信任、共情与连接",
        "problem": "人与人如何建立真实、可持续的连接与信任",
        "value": "把个体经验转化为可共享的关系资本与情感支持",
        "stakeholders": ["家人", "伴侣", "朋友", "同事", "社群成员"],
        "topics": ["relationships", "love", "communication", "vulnerability", "trust", "empathy", "compassion",
                   "family", "parenting", "friendship", "interview", "storytelling", "community"],
        "keywords": ["relationship", "love", "trust", "listen", "empathy", "connect", "family", "parent",
                     "friend", "communicat", "vulnerab", "compassion", "together", "each other", "关系", "信任", "沟通", "共情"],
        "nodes": [
            {"name": "信任", "kind": "关系", "desc": "在不确定中相信彼此并愿意托付",
             "keys": ["trust", "relationship", "team", "friend", "faith", "reliab"]},
            {"name": "共情", "kind": "能力", "desc": "理解他人的处境与情绪并作出回应",
             "keys": ["empathy", "compassion", "vulnerability", "feel", "listen", "care"]},
            {"name": "深度沟通", "kind": "能力", "desc": "把真实想法说清楚，也听懂言外之意",
             "keys": ["communication", "conversation", "listen", "story", "language", "speak", "talk"]},
            {"name": "脆弱与真实", "kind": "状态", "desc": "放下完美面具，展示真实自我以建立连接",
             "keys": ["vulnerability", "authentic", "shame", "truth", "honest", "courage"]},
            {"name": "亲密关系", "kind": "情感", "desc": "在伴侣、家庭与亲密友谊中共同成长",
             "keys": ["love", "marriage", "family", "parenting", "couple", "intimacy", "relationship"]},
            {"name": "冲突修复", "kind": "协作", "desc": "面对分歧时修复关系而非切断连接",
             "keys": ["conflict", "forgive", "repair", "trust", "disagree", "peace"]},
            {"name": "归属感", "kind": "社会情感", "desc": "在群体中找到被接纳与被需要的位置",
             "keys": ["community", "belong", "tribe", "lonely", "together", "group", "friendship"]},
        ],
    },
    {
        "key": "survival", "name": "生存链路", "short": "生存",
        "tagline": "安身立命 · 健康、职业与安全感",
        "problem": "如何在不确定环境里保障基本安全、健康与职业生存",
        "value": "为个体提供稳定生存的底线能力与风险应对空间",
        "stakeholders": ["个人", "家庭", "劳动者", "雇主"],
        "topics": ["health", "mental+health", "public+health", "work", "career", "business", "economics",
                   "food", "sleep", "productivity", "success", "goals", "entrepreneur", "medicine", "human+body", "fitness"],
        "keywords": ["health", "job", "work", "money", "career", "safe", "survive", "food", "sleep", "stress",
                     "patient", "doctor", "disease", "business", "wealth", "econom", "cost", "risk", "income", "健康", "工作", "收入", "风险"],
        "nodes": [
            {"name": "身心健康", "kind": "资源", "desc": "维持身体与心理的基本运转与恢复",
             "keys": ["health", "mental+health", "medicine", "sleep", "food", "stress", "disease", "fitness", "body"]},
            {"name": "安全与保障", "kind": "底线", "desc": "在变化中拥有可预期的安全垫",
             "keys": ["safety", "security", "risk", "safe", "insurance", "protect"]},
            {"name": "职业技能", "kind": "能力", "desc": "持续学习并保持可交换的专业能力",
             "keys": ["work", "career", "skill", "job", "productivity", "learn", "professional"]},
            {"name": "财务韧性", "kind": "资源", "desc": "管理收入、支出与长期抗风险空间",
             "keys": ["money", "econom", "finance", "income", "cost", "invest", "wealth", "business"]},
            {"name": "时间与效率", "kind": "方法", "desc": "把有限时间投入到真正重要的事情",
             "keys": ["productivity", "time", "habit", "focus", "efficiency", "goals"]},
            {"name": "适应力", "kind": "能力", "desc": "面对变化迅速调整策略与行动",
             "keys": ["change", "future", "adapt", "resilien", "survive", "crisis", "uncertain"]},
        ],
    },
    {
        "key": "organization", "name": "组织链路", "short": "组织",
        "tagline": "协作与制度 · 团队、教育与组织",
        "problem": "组织如何协同个体、配置资源并持续创造价值",
        "value": "把个人能力放大为团队效能与可复制的制度能力",
        "stakeholders": ["团队", "学校", "企业", "员工", "学生"],
        "topics": ["leadership", "business", "education", "work", "innovation", "entrepreneur", "management",
                   "teaching", "design", "startup", "collaboration", "hiring"],
        "keywords": ["leader", "team", "manage", "company", "organization", "school", "teacher", "student",
                     "educat", "workplace", "startup", "business", "collaborat", "institution", "office", "团队", "组织", "教育", "领导"],
        "nodes": [
            {"name": "领导力", "kind": "能力", "desc": "让团队看见方向并愿意共同前进",
             "keys": ["leadership", "leader", "manage", "boss", "decision"]},
            {"name": "团队协作", "kind": "机制", "desc": "把不同能力的人组织成高效协作网络",
             "keys": ["team", "collaborat", "partner", "group", "cooperat", "together"]},
            {"name": "教育培养", "kind": "制度", "desc": "通过学习与训练让人和组织持续成长",
             "keys": ["education", "school", "teacher", "student", "learn", "teach", "training"]},
            {"name": "制度设计", "kind": "机制", "desc": "用规则、流程与激励让好行为可持续",
             "keys": ["organization", "institution", "policy", "system", "rule", "governance"]},
            {"name": "创新机制", "kind": "能力", "desc": "把新想法转化为可执行的试验与产品",
             "keys": ["innovation", "startup", "product", "design", "creative", "idea", "entrepreneur"]},
            {"name": "资源配置", "kind": "资源", "desc": "把时间、人才与资金投向最重要的事",
             "keys": ["resource", "budget", "money", "investment", "efficiency", "cost", "planning"]},
        ],
    },
    {
        "key": "society", "name": "社会链路", "short": "社会",
        "tagline": "从群体到文明 · 公平、文化与公共生活",
        "problem": "如何让群体生活更公平、更有信任与公共理性",
        "value": "把个体与组织的价值外溢为公共福祉与文明秩序",
        "stakeholders": ["公民", "社区", "政府", "公共机构", "弱势群体"],
        "topics": ["society", "politics", "democracy", "government", "justice+system", "equality", "diversity",
                   "culture", "history", "philosophy", "ethics", "media", "global+issues", "poverty", "women",
                   "youth", "social+change", "cities", "current+events", "religion", "law", "human+rights"],
        "keywords": ["society", "social", "politic", "democra", "government", "justice", "equal", "divers",
                     "culture", "history", "media", "poverty", "women", "youth", "public", "citizen", "freedom",
                     "rights", "community", "world", "power", "社会", "公共", "文化", "公平", "制度"],
        "nodes": [
            {"name": "公共信任", "kind": "社会资本", "desc": "让陌生人之间也能合作与共处",
             "keys": ["trust", "society", "community", "democracy", "public", "citizen"]},
            {"name": "社会公平", "kind": "价值", "desc": "让机会与资源不被身份与出身锁死",
             "keys": ["equal", "diversity", "justice", "poverty", "rights", "discriminat", "women", "gender"]},
            {"name": "文化认同", "kind": "意义", "desc": "在多元文化中理解差异并形成共同叙事",
             "keys": ["culture", "identity", "story", "history", "religion", "tradition", "language"]},
            {"name": "公民参与", "kind": "行动", "desc": "通过公共讨论与行动影响共同体决策",
             "keys": ["politic", "democracy", "vote", "citizen", "protest", "government", "activism"]},
            {"name": "制度监督", "kind": "治理", "desc": "用透明与问责约束公共权力",
             "keys": ["government", "law", "justice", "policy", "corruption", "media", "institution"]},
            {"name": "信息与媒体素养", "kind": "能力", "desc": "在信息洪流中辨别事实、偏见与叙事",
             "keys": ["media", "news", "information", "internet", "data", "privacy", "propaganda", "story", "journalism"]},
        ],
    },
    {
        "key": "environment", "name": "环境链路", "short": "环境",
        "tagline": "面向未来 · 自然、技术与可持续环境",
        "problem": "人类如何在技术加速与生态约束下持续繁荣",
        "value": "为当代与后代保留安全、可持续的生存与发展环境",
        "stakeholders": ["人类", "后代", "地球生态", "未来社会"],
        "topics": ["climate+change", "sustainability", "renewable+energy", "energy", "ocean", "nature", "animals",
                   "space", "science", "technology", "ai", "artificial+intelligence", "future", "biology",
                   "physics", "solar+energy", "fossil+fuels", "wind+energy", "nuclear+energy", "engineering", "environment"],
        "keywords": ["climate", "environment", "planet", "nature", "ocean", "energy", "solar", "carbon",
                     "sustainab", "species", "animal", "space", "future", "technology", "artificial intelligence",
                     "robot", "ecosystem", "earth", "water", "气候", "环境", "能源", "未来", "自然", "技术"],
        "nodes": [
            {"name": "生态可持续", "kind": "环境", "desc": "让自然系统保持恢复力与生物多样性",
             "keys": ["climate", "environment", "nature", "ocean", "animal", "species", "ecosystem", "planet", "earth"]},
            {"name": "气候行动", "kind": "行动", "desc": "减少排放并适应已经发生的气候变化",
             "keys": ["climate+change", "climate", "carbon", "global+warming", "emission"]},
            {"name": "能源转型", "kind": "资源", "desc": "用清洁、可负担的能源支撑现代生活",
             "keys": ["energy", "renewable+energy", "solar+energy", "wind+energy", "nuclear+energy", "fossil+fuels", "electric"]},
            {"name": "科技与 AI", "kind": "技术", "desc": "让新技术服务于人的长期福祉而非失控",
             "keys": ["ai", "artificial+intelligence", "technology", "robot", "data", "internet", "science", "space", "engineering"]},
            {"name": "资源循环", "kind": "机制", "desc": "在有限资源下重新设计生产与消费",
             "keys": ["sustainab", "resource", "waste", "food", "water", "recycl", "material"]},
            {"name": "未来风险", "kind": "治理", "desc": "为后代保留选择空间并预防不可逆风险",
             "keys": ["future", "risk", "existential", "crisis", "survival", "pandemic", "global"]},
        ],
    },
]

_CHAIN_BY_KEY = {c["key"]: c for c in VALUE_CHAINS}

_VALUE_CORE_VALUE = {
    "self": "自我成长", "relationship": "连接与信任", "survival": "安全与生存",
    "organization": "协作与放大", "society": "公共与公平", "environment": "可持续未来",
}

_VALUE_ESSENCE = {
    "self": "从「{n1}」出发，先安顿内在的{n2}，为后续所有价值扩展提供稳定起点。",
    "relationship": "把「{n1}」转化为与他人的连接质量，让个体价值在时间与情感投入中被看见。",
    "survival": "以「{n1}」守住生存底线，把外部变化转化为可执行的{n2}。",
    "organization": "通过「{n1}」让个体与团队协同，形成可复制的{n2}。",
    "society": "把个体与组织的行动放到公共尺度，回应「{n1}」与{n2}。",
    "environment": "把视野放到更长的时间与更大的系统，处理「{n1}」与{n2}。",
}

_VALUE_LINKS = {
    "relationship": ("连接", "个体的「{fn}」通过共情与沟通，转化为关系网络中的「{tn}」；关系质量反过来滋养自我。"),
    "survival": ("支撑", "「{fl}」积累的「{fn}」，为生存与发展中的「{tn}」提供资源、信任与安全垫。"),
    "organization": ("放大", "个体的「{fn}」进入组织后被协作与制度放大，沉淀为「{tn}」。"),
    "society": ("外溢", "「{fl}」中的「{fn}」外溢为公共议题与制度安排，推动社会层面的「{tn}」。"),
    "environment": ("共生", "「{fl}」的选择共同塑造长期生存环境；环境层的「{tn}」反过来约束前序链路的价值边界。"),
}

_VALUE_TENSIONS = {
    ("self", "relationship"): ("独立与连接", "保持自我边界的同时建立深度关系：如何在“做自己”和“为他人”之间不迷失？"),
    ("relationship", "survival"): ("情感与效率", "深度关系需要时间与脆弱，如何与生存压力、职业效率取得平衡？"),
    ("survival", "organization"): ("个体与组织", "组织追求效率与规模时，如何不牺牲个体的安全、健康与成长？"),
    ("organization", "society"): ("效率与公共责任", "组织效率目标与公共福祉、社会公平之间如何划界？"),
    ("society", "environment"): ("当下与未来", "当代发展需求与后代生存环境之间，成本与责任应如何分配？"),
    ("self", "society"): ("个人自由与集体规范", "个体表达与公共秩序发生冲突时，哪一种价值优先？"),
    ("self", "survival"): ("理想与现实", "内在热情与生存安全发生冲突时，如何避免长期透支？"),
    ("self", "environment"): ("个体便利与系统代价", "个人选择看似微小，累计起来如何改变共同环境？"),
    ("relationship", "society"): ("圈层信任与公共信任", "亲密圈层的信任如何扩展为对陌生人的公共信任？"),
    ("survival", "society"): ("生存竞争与公平", "竞争带来的活力与社会公平的底线如何兼顾？"),
    ("relationship", "organization"): ("人情与规则", "组织规则如何既保持公正，又容纳关系中的温度与例外？"),
    ("organization", "environment"): ("增长与可持续", "组织增长目标与生态可持续之间如何取舍？"),
    ("self", "organization"): ("个人能动与组织规则", "个体的自主与创造如何进入组织规则，而不被流程磨平？"),
    ("relationship", "environment"): ("小圈层与共同环境", "亲密关系的日常选择，如何与更大的生态责任相协调？"),
    ("survival", "environment"): ("当下生计与长期环境", "眼前的生存与发展压力，如何不转嫁给未来的环境？"),
}


def _value_haystack(talk: dict, meta: dict, topics: list[str], topics_zh: list[str]) -> str:
    parts = [
        talk.get("title") or "", meta.get("titleZh") or "",
        talk.get("description") or "", meta.get("description") or "",
        meta.get("descriptionZh") or "", " ".join(topics or []), " ".join(topics_zh or []),
    ]
    for s in (talk.get("sentences") or [])[:26]:
        parts.append(s.get("en") or "")
        parts.append(s.get("zh") or "")
    return " ".join(parts).lower()


def _value_node_scores(cfg: dict, hay: str, topic_set: set[str]) -> list[tuple[int, int, dict]]:
    ranked = []
    for idx, n in enumerate(cfg["nodes"]):
        sc = 0
        for k in n.get("keys", []):
            if k in topic_set:
                sc += 3
            if k in hay:
                sc += 1
        if n["name"].lower() in hay:
            sc += 2
        ranked.append((sc, idx, n))
    ranked.sort(key=lambda x: (-x[0], x[1]))
    return ranked


def _pick_value_layers(topics: list[str], hay: str, ranked_by_key: dict) -> list[str]:
    topic_set = {str(t).lower() for t in (topics or [])}
    order = {c["key"]: i for i, c in enumerate(VALUE_CHAINS)}
    scores = {c["key"]: 0 for c in VALUE_CHAINS}
    eligible = set()
    for c in VALUE_CHAINS:
        th = sum(1 for t in c["topics"] if t in topic_set)
        kh = sum(1 for kw in c["keywords"] if kw in hay)
        ranked = ranked_by_key.get(c["key"]) or []
        matched = sum(1 for sc, _i, _n in ranked if sc > 0)
        strong = sum(1 for sc, _i, _n in ranked if sc >= 2)
        sc = th * 3 + min(kh, 4) + (2 if strong >= 2 else (1 if strong >= 1 else 0))
        scores[c["key"]] = sc
        if (th >= 1 and matched >= 1) or strong >= 2 or (strong >= 1 and kh >= 3):
            eligible.add(c["key"])
    scores["self"] = max(scores["self"], 3)
    eligible.add("self")
    others = sorted([k for k in scores if k != "self" and k in eligible], key=lambda k: (-scores[k], order[k]))
    chosen = ["self"] + others[:4]
    for k in ("relationship", "survival", "society", "environment", "organization"):
        if len(chosen) >= 3:
            break
        if k not in chosen:
            chosen.append(k)
    chosen.sort(key=lambda k: order[k])
    return chosen


def _pick_value_nodes(cfg: dict, hay: str, topic_set: set[str]) -> list[dict]:
    ranked = _value_node_scores(cfg, hay, topic_set)
    strong = [x for x in ranked if x[0] >= 2][:4]
    weak = [x for x in ranked if 0 < x[0] < 2]
    picked = strong + weak[:max(0, 4 - len(strong))]
    if len(picked) < 3:
        used = {x[2]["name"] for x in picked}
        for x in sorted(ranked, key=lambda x: x[1]):
            if len(picked) >= 3:
                break
            if x[2]["name"] not in used:
                picked.append(x)
                used.add(x[2]["name"])
    return [
        {"name": n["name"], "kind": n.get("kind", "价值"), "desc": n.get("desc", ""),
         "_score": sc, "_keys": list(n.get("keys", []))}
        for sc, _idx, n in picked
    ]


def _attach_node_evidence(nodes: list[dict], sentences: list[dict], lower_sents: list[str]) -> None:
    """为一层中匹配度最高的节点找一条原句证据（可跳转播放）。"""
    for n in nodes:
        if n.get("_score", 0) <= 0:
            continue
        terms = [t.lower() for t in ([n["name"]] + n.get("_keys", [])[:3]) if t]
        for i, low in enumerate(lower_sents):
            if any(t in low for t in terms):
                s = sentences[i]
                q = (s.get("zh") or s.get("en") or "").strip()
                if q:
                    n["timeMs"] = int(s.get("startMs") or 0)
                    n["quote"] = _truncate(q, 60)
                break
        break


def build_local_value_model(talk: dict, meta: dict, core: dict, applications: list[str] | None = None) -> dict:
    """按「自我 → 关系 → 生存 → 组织 → 社会 → 环境」由内向外生成确定性的价值模型。"""
    topics = _topics_of(talk, meta)
    topics_zh = [_topic_zh(t) for t in topics]
    title = (meta.get("titleZh") or talk.get("title") or "").strip().strip("“”\"'")
    cn_topics = [x for x in topics_zh if re.search(r"[\u4e00-\u9fff]", x or "")]
    if title and len(title) <= 20:
        topic_main = title
    elif cn_topics:
        topic_main = cn_topics[0]
    else:
        topic_main = _truncate(title, 16) or "这一主题"
    hay = _value_haystack(talk, meta, topics, topics_zh)
    topic_set = {str(t).lower() for t in topics}
    ranked_by_key = {c["key"]: _value_node_scores(c, hay, topic_set) for c in VALUE_CHAINS}
    chosen = _pick_value_layers(topics, hay, ranked_by_key)
    sentences = talk.get("sentences") or []
    lower_sents = [((s.get("en") or "") + " " + (s.get("zh") or "")).lower() for s in sentences]

    layers: list[dict] = []
    for i, key in enumerate(chosen):
        cfg = _CHAIN_BY_KEY[key]
        nodes = _pick_value_nodes(cfg, hay, topic_set)
        _attach_node_evidence(nodes, sentences, lower_sents)
        clean_nodes = [{k: v for k, v in n.items() if not k.startswith("_")} for n in nodes]
        n1 = clean_nodes[0]["name"] if clean_nodes else cfg["short"]
        n2 = clean_nodes[1]["name"] if len(clean_nodes) > 1 else n1
        essence = _VALUE_ESSENCE[key].format(n1=n1, n2=n2)
        layers.append({
            "key": key,
            "level": i + 1,
            "name": cfg["name"],
            "short": cfg["short"],
            "tagline": cfg["tagline"],
            "essence": essence,
            "problem": f"{cfg['problem']}（本场聚焦：{topic_main}）",
            "value": cfg["value"],
            "stakeholders": list(cfg["stakeholders"]),
            "nodes": clean_nodes,
        })

    origin_value = (layers[0]["nodes"][0]["name"] if layers and layers[0]["nodes"] else _VALUE_CORE_VALUE["self"])
    statement = _truncate(core.get("oneLiner") or core.get("thesis") or title, 100)
    question = f"从「{origin_value}」出发，如何回应「{topic_main}」背后的真实需要？"
    origin = {
        "label": "自我 · 个体",
        "coreValue": origin_value,
        "statement": statement,
        "question": question,
    }

    links: list[dict] = []
    for i in range(len(layers) - 1):
        a, b = layers[i], layers[i + 1]
        fn = a["nodes"][0]["name"] if a["nodes"] else a["short"]
        tn = b["nodes"][0]["name"] if b["nodes"] else b["short"]
        relation, desc_tpl = _VALUE_LINKS.get(b["key"], ("扩展", "从「{fl}」的「{fn}」扩展到「{to}」的「{tn}」，价值在更大系统中被重新定义。"))
        links.append({
            "from": a["name"], "to": b["name"], "relation": relation,
            "desc": desc_tpl.format(fl=a["name"], fn=fn, to=b["name"], tn=tn),
        })

    tensions: list[dict] = []
    for i in range(len(layers) - 1):
        pair = (layers[i]["key"], layers[i + 1]["key"])
        if pair in _VALUE_TENSIONS:
            t, d = _VALUE_TENSIONS[pair]
        else:
            t = f"{layers[i]['short']}与{layers[i + 1]['short']}的张力"
            d = f"「{layers[i]['name']}」的诉求与「{layers[i + 1]['name']}」的要求可能冲突，需要明确优先级与边界。"
        tensions.append({"title": t, "detail": d})
        if len(tensions) >= 3:
            break

    chain_path = " → ".join(l["name"] for l in layers)
    outer = layers[-1]
    summary = (
        f"以「{origin_value}」为原点，围绕「{topic_main}」沿着 {chain_path} 由内向外层层展开："
        f"先回应个体内在需要，再逐层连接到更大的关系、组织与公共世界，最终指向「{outer['value']}」。"
    )

    self_nodes = layers[0]["nodes"] if layers[0]["nodes"] else []
    self_second = self_nodes[1]["name"] if len(self_nodes) > 1 else (self_nodes[0]["name"] if self_nodes else origin_value)
    second_layer = layers[1] if len(layers) > 1 else layers[0]
    second_node = second_layer["nodes"][0]["name"] if second_layer["nodes"] else second_layer["short"]
    outer_node = outer["nodes"][0]["name"] if outer["nodes"] else outer["short"]
    value_apps = [
        f"个人成长：从「{origin_value}」出发，先用「{self_second}」回应「{topic_main}」带来的内在问题。",
        f"关系与协作：在「{second_layer['name']}」中借助「{second_node}」，把个人价值转化为可共享的连接与协作。",
        f"公共与未来：把视野延伸到「{outer['name']}」，用「{outer_node}」追问这场演讲让谁受益、又由谁承担成本。",
    ]

    return {
        "title": f"「{_truncate(topic_main, 16)}」的价值链路模型",
        "origin": origin,
        "summary": summary,
        "layers": layers,
        "links": links,
        "problems": [{"layer": l["name"], "problem": l["problem"], "value": l["value"]} for l in layers],
        "tensions": tensions,
        "applications": value_apps,
    }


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
        "valueModel": build_local_value_model(talk, meta, core, applications),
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
        req_body = dict(body)
        if json_mode:
            req_body["response_format"] = {"type": "json_object"}
        last_err = None
        for attempt in range(3):
            try:
                try:
                    return _http_json(url, req_body, headers, timeout=150)
                except urllib.error.HTTPError as e:
                    detail = ""
                    try:
                        detail = e.read().decode("utf-8", "replace")[:300]
                    except Exception:  # noqa: BLE001
                        pass
                    # 部分服务不支持 response_format：去掉后再试一次
                    if json_mode and e.code == 400:
                        return _http_json(url, body, headers, timeout=150)
                    raise RuntimeError(f"AI 接口错误 HTTP {e.code}: {detail}") from e
            except RuntimeError:
                raise
            except urllib.error.URLError as e:
                last_err = f"AI 接口网络错误: {e.reason}"
            except (OSError, http.client.HTTPException) as e:
                last_err = f"AI 接口网络错误: {type(e).__name__}: {e}"
            if attempt < 2:
                time.sleep(1.2 * (attempt + 1))
        raise RuntimeError(last_err or "AI 接口网络错误")

    d = post(max_tokens)
    finish, content, reasoning = _extract_chat_message(d)
    for bump in (min(16000, max(8192, max_tokens * 2)), 24000):
        if not (finish == "length" or not content.strip()):
            break
        if bump <= max_tokens:
            continue
        try:
            d2 = post(bump)
            finish2, content2, reasoning2 = _extract_chat_message(d2)
            finish, content, reasoning = finish2, content2, reasoning2 or reasoning
            max_tokens = bump
        except Exception:  # noqa: BLE001 - 保留上一次结果用于错误说明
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
 "valueModel": {"title":"价值模型标题","origin":{"label":"自我 · 个体","coreValue":"价值原点（如 自我觉察）","statement":"一句话价值起点","question":"起点要回答的核心问题"},"summary":"整体价值结构概述（2-3句）","layers":[{"key":"self|relationship|survival|organization|society|environment","level":1,"name":"自我链路","short":"自我","tagline":"该层定位","essence":"该层价值本质（1句）","problem":"这一层要解决的核心问题","value":"这一层创造的核心价值","stakeholders":["相关的人/群体"],"nodes":[{"name":"价值链节点","kind":"能力/资源/机制/价值等","desc":"节点如何运作或体现","timeMs":0,"quote":"对应字幕原句（可选）"}]}],"links":[{"from":"自我链路","to":"关系链路","relation":"连接/支撑/放大/外溢/共生","desc":"价值如何传导"}],"problems":[{"layer":"自我链路","problem":"...","value":"..."}],"tensions":[{"title":"核心张力","detail":"冲突与如何取舍"}],"applications":["价值应用建议 ×3"]},
 "thoughtChain": [{"stage":"开场 · ...","purpose":"该阶段作用","time":"mm:ss","startMs":0,"summary":"内容概要","quote":"英文原句","quoteZh":"中文"}],
 "speechModel": {"title":"模型名","hook":"开场钩子分析","structure":[{"step":"...","desc":"...","time":"mm:ss"}],"rhetoric":[{"name":"修辞/技巧","example":"原句","effect":"效果"}],"rhythm":{"metric":"字/秒或词/分钟","value":0,"note":"节奏点评"},"persuasion":[{"mode":"Logos · 逻辑","label":"","detail":"","example":""},{"mode":"Pathos · 情感","label":"","detail":"","example":""},{"mode":"Ethos · 可信","label":"","detail":"","example":""}],"template":"可复用演讲模板（多行文本）"},
 "quotes": [{"en":"英文原句","zh":"中文","startMs":0}],
 "vocab": [{"word":"英文词","context":"所在原句","contextZh":"中文语境","meaning":"中文释义"}],
 "deepAnalysis": {"summary":"总体评价","strengths":["..."],"blindSpots":["..."],"counterarguments":["..."],"applications":["..."],"followUps":["..."]}
}
要求：全部使用简体中文阐述（英文原句/例句保留）；内容必须基于给定演讲标题、简介与字幕，不要编造未出现的事实；thoughtChain 的 startMs/time 必须来自字幕时间戳。
valueModel 必须严格从「自我链路」出发，按关系链路、生存链路、组织链路、社会链路、环境链路由内向外逐层展开（结合本场内容选 4-5 层，至少包含自我 + 3 个外层）；每层给出要解决的问题、创造的价值、利益相关者与 2-4 个具体价值链节点（节点必须贴着本场内容，不要空泛套话）；有字幕依据的节点给出 timeMs；links 说明前一层价值如何传导到后一层；tensions 写出 1-3 组真实的价值冲突与取舍。"""


def _normalize_value_model(ai_vm: dict, local_vm: dict) -> dict:
    out = json.loads(json.dumps(local_vm or {}, ensure_ascii=False))
    if not isinstance(ai_vm, dict):
        return out
    for k in ("title", "summary"):
        v = ai_vm.get(k)
        if isinstance(v, str) and v.strip():
            out[k] = v.strip()
    if isinstance(ai_vm.get("origin"), dict):
        origin = dict(out.get("origin") or {})
        for k in ("label", "coreValue", "statement", "question"):
            v = ai_vm["origin"].get(k)
            if isinstance(v, str) and v.strip():
                origin[k] = v.strip()
        out["origin"] = origin

    def _norm_nodes(raw) -> list[dict]:
        nodes = []
        for n in (raw or []):
            if isinstance(n, str) and n.strip():
                nodes.append({"name": n.strip(), "kind": "价值", "desc": ""})
            elif isinstance(n, dict):
                nn = str(n.get("name") or "").strip()
                if not nn:
                    continue
                item = {"name": nn, "kind": str(n.get("kind") or "价值").strip() or "价值",
                        "desc": str(n.get("desc") or "").strip()}
                if n.get("timeMs") not in (None, ""):
                    try:
                        item["timeMs"] = int(n["timeMs"])
                    except Exception:  # noqa: BLE001
                        pass
                if isinstance(n.get("quote"), str) and n["quote"].strip():
                    item["quote"] = n["quote"].strip()
                nodes.append(item)
        return nodes

    layers_in = ai_vm.get("layers")
    if isinstance(layers_in, list):
        layers = []
        for i, l in enumerate(layers_in):
            if not isinstance(l, dict):
                continue
            name = str(l.get("name") or "").strip()
            if not name:
                continue
            key = str(l.get("key") or "").strip()
            if not key:
                for c in VALUE_CHAINS:
                    if c["name"] == name or c["short"] in name:
                        key = c["key"]
                        break
            cfg = _CHAIN_BY_KEY.get(key) or {}
            stakeholders = l.get("stakeholders") or cfg.get("stakeholders") or []
            if not isinstance(stakeholders, list):
                stakeholders = [stakeholders]
            nodes = _norm_nodes(l.get("nodes"))
            if not nodes:
                nodes = _norm_nodes(cfg.get("nodes") or [])[:3]
            layers.append({
                "key": key or f"layer{i + 1}",
                "level": i + 1,
                "name": name,
                "short": str(l.get("short") or cfg.get("short") or name.replace("链路", "")[:4]),
                "tagline": str(l.get("tagline") or cfg.get("tagline") or "").strip(),
                "essence": str(l.get("essence") or "").strip(),
                "problem": str(l.get("problem") or cfg.get("problem") or "").strip(),
                "value": str(l.get("value") or cfg.get("value") or "").strip(),
                "stakeholders": [str(x).strip() for x in stakeholders if str(x).strip()],
                "nodes": nodes,
            })
        if len(layers) >= 3:
            out["layers"] = layers
    arr = ai_vm.get("links")
    if isinstance(arr, list):
        links = []
        for x in arr:
            if isinstance(x, dict):
                item = {f: str(x.get(f) or "").strip() for f in ("from", "to", "relation", "desc")}
                if item["from"] or item["to"]:
                    links.append(item)
        if links:
            out["links"] = links
    arr = ai_vm.get("problems")
    if isinstance(arr, list):
        probs = []
        for x in arr:
            if isinstance(x, dict):
                item = {f: str(x.get(f) or "").strip() for f in ("layer", "problem", "value")}
                if item["layer"] or item["problem"]:
                    probs.append(item)
        if probs:
            out["problems"] = probs
    arr = ai_vm.get("tensions")
    if isinstance(arr, list):
        tens = []
        for x in arr:
            if isinstance(x, dict):
                item = {f: str(x.get(f) or "").strip() for f in ("title", "detail")}
                if item["title"] or item["detail"]:
                    tens.append(item)
        if tens:
            out["tensions"] = tens
    arr = ai_vm.get("applications")
    if isinstance(arr, list):
        apps = [str(x).strip() for x in arr if str(x).strip()]
        if apps:
            out["applications"] = apps
    return out


def ensure_value_model(ins: dict, talk: dict | None = None, meta: dict | None = None) -> dict:
    """为旧缓存（AI/本地）补齐 valueModel，避免升级后详情页缺块。"""
    vm = ins.get("valueModel") if isinstance(ins, dict) else None
    if isinstance(vm, dict) and vm.get("layers"):
        return ins
    try:
        if talk is None:
            tid = str((ins or {}).get("talkId") or "")
            if not tid:
                return ins
            talk = load_talk(tid)
        if meta is None:
            meta = talk_meta(talk)
        core = (ins or {}).get("core") or {}
        ins["valueModel"] = build_local_value_model(talk, meta, core)
    except Exception:  # noqa: BLE001
        pass
    return ins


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
    if isinstance(ai.get("valueModel"), dict):
        out["valueModel"] = _normalize_value_model(ai["valueModel"], local.get("valueModel") or {})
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
        {"role": "system", "content": "你是一位顶尖的 TED 演讲分析师、认知教练、英语精读老师与价值研究者，擅长把演讲拆成清晰的认知架构、价值链路、思维链路与可复用演讲模型。你理解人的价值从自我出发、层层扩展到关系/生存/组织/社会/环境的结构。严谨、具体、不空泛。"},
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


def delete_cached_insight(talk_id: str) -> None:
    try:
        insight_cache_path(talk_id).unlink()
    except FileNotFoundError:
        pass
    except Exception:  # noqa: BLE001
        pass


def get_or_build_local_insight(talk_id: str, save: bool = True, allow_ai: bool = True) -> dict:
    """读取解析缓存；allow_ai=False 时忽略共享 AI 缓存（用于隔离其他用户/访客的 AI 结果）。"""
    cached = load_cached_insight(talk_id)
    if cached and (allow_ai or cached.get("engine") != "ai"):
        vm = cached.get("valueModel")
        if not (isinstance(vm, dict) and vm.get("layers")):
            try:
                talk = load_talk(talk_id)
                ensure_value_model(cached, talk, talk_meta(talk))
                if save:
                    save_insight(talk_id, cached)
            except Exception:  # noqa: BLE001
                pass
        return cached
    talk = load_talk(talk_id)
    meta = talk_meta(talk)
    ins = build_local_insight(talk, meta)
    if save and cached is None:
        save_insight(talk_id, ins)
    return ins
