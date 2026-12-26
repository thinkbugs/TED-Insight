"""英语工坊（English Lab）：AI 英语精读包 + 英文内容创作。

本地基线分析（词汇/短语/句式/思维-价值表达桥/自测）由前端 `site/js/english-engine.js`
基于讲稿与 insight 即时计算（离线、静态 Pages 也可用）；本模块负责完整服务下的 AI 增强：
- 英语精读包：词汇深讲、搭配、句式、思维/价值链路英文表达桥、练习与学习计划
- 英文创作：演讲稿 / 观点短文 / 摘要笔记 / 社交帖（AI 生成，失败时前端回退本地模板）
"""
from __future__ import annotations

import json
import re
import time
from pathlib import Path

from pipeline import insight as INS

_CREATION_MODES = {
    "speech": "英文演讲稿（TED 风格，有钩子/问题重构/核心观点/证据/转折/行动号召）",
    "essay": "英文观点短文 / Essay（标题 + 引言 + 2-3 段论证 + 结论，350-550 词）",
    "summary": "英文精读总结与学习笔记（Overview / Key Ideas / Language Takeaways / Reflection，适合英语学习者）",
    "post": "英文社交帖 / Newsletter 短文（强钩子 + 3 个要点 + 行动号召 + 3-5 个 hashtag，150-220 词）",
}

_PACK_SCHEMA = """只输出一个 JSON 对象，键固定为：
{
 "overview": "本场演讲的英语学习总览（2-3 句，中文）",
 "level": "CEFR 级别（A2/B1/B2/C1/C2 之一）",
 "learningGoals": ["本场英语学习目标 ×3（中文）"],
 "vocab": [
   {"word": "英文原词", "ipa": "/音标/", "pos": "词性", "meaningZh": "中文释义",
    "inContext": "在本场演讲语境中的含义（中文）", "collocations": ["英文搭配 ×2-3"],
    "wordFamily": "word family / 派生词", "example": "基于本主题的英文例句"}
 ],
 "chunks": [{"phrase": "英文短语/搭配", "meaningZh": "中文", "usage": "使用场景（中文）", "example": "英文例句"}],
 "patterns": [{"pattern": "英文句式框架（含 … 占位）", "meaningZh": "中文说明", "function": "表达功能（如 对比/强调/设问/因果）", "example": "英文例句"}],
 "logicBridge": [{"stage": "对应思维链路阶段或价值模型层（如 开场钩子 / 自我链路）", "englishMove": "English rhetorical move / 表达动作", "explanation": "中文解释如何用英语完成这一步", "usefulPhrases": ["English phrase ×2-4"]}],
 "speakingTips": ["英语口语/演讲表达提示 ×4（中文，可含英文示例）"],
 "writingFrames": [{"name": "框架名（中文）", "frame": "English sentence frame with …", "usage": "适用场景（中文）"}],
 "quiz": [{"question": "English cloze question with ____", "options": ["A", "B", "C", "D"], "answer": 0, "explanation": "中文解析"}],
 "studyPlan": ["7 天/分步学习计划 ×4-5（中文，具体可执行）"]
}

要求：
- vocab 8-10 个：优先本场讲稿中反复出现、学术/演讲高价值、或理解主旨必需的词；必须来自本场演讲，不要编造未出现的词。
- chunks 6-8 个、patterns 5-6 个、logicBridge 4-6 个（必须显式对应本场思维链路阶段与价值模型层级）、quiz 5 题（每题 4 选项，answer 为 0-3 的正确选项下标），studyPlan 4-5 条。
- 英文例句自然地道；中文解释简洁准确；全部内容必须贴合本场演讲，不要空泛套话；不要输出 JSON 以外的任何内容。"""

_CREATE_SCHEMA = """只输出一个 JSON 对象，键固定为：
{
 "title": "英文标题",
 "subtitle": "英文副标题（可选）",
 "markdown": "完整英文作品（Markdown 格式，含 # 标题、小标题、段落；可直接使用）",
 "sections": [{"heading": "小标题", "body": "该节正文"}],
 "keyPhrases": ["作品中使用的高价值英文表达 ×4-6"],
 "vocabUsed": [{"word": "英文词", "meaningZh": "中文释义"}],
 "wordCount": 0,
 "followUp": "给学习者的一句下一步练习建议（中文，可含英文示例）"
}
要求：英文地道、有画面感与节奏；结构完整；贴合给定主题、受众、语调、篇幅与参考演讲的思维/价值结构；不要输出 JSON 以外的任何内容。"""


def _clean_str(v, limit: int = 1200) -> str:
    s = str(v or "").strip()
    return s[:limit]


def _clean_list(v, limit: int = 12) -> list:
    if isinstance(v, list):
        return v[:limit]
    if isinstance(v, str) and v.strip():
        return [v.strip()]
    return []


def _str_list(v, limit: int = 12) -> list[str]:
    out = []
    for x in _clean_list(v, limit):
        if isinstance(x, str) and x.strip():
            out.append(x.strip()[:400])
        elif isinstance(x, dict):
            t = _clean_str(x.get("text") or x.get("phrase") or x.get("word") or "")
            if t:
                out.append(t[:400])
    return out


def _en_transcript_excerpt(talk: dict, budget: int = 11000) -> str:
    """给英语精读/创作用的字幕节选：尽量覆盖全片（均匀抽样），带时间戳。"""
    sents = [s for s in (talk.get("sentences") or []) if (s.get("en") or "").strip()]
    if not sents:
        return "（本场无字幕）"
    n = len(sents)
    if n <= 70:
        picked = list(enumerate(sents))
    else:
        step = max(1, n // 70)
        picked = [(i, sents[i]) for i in range(0, n, step)][:75]
        if picked and picked[-1][0] != n - 1:
            picked.append((n - 1, sents[-1]))
    lines, used = [], 0
    for idx, s in picked:
        ms = int(s.get("startMs") or 0)
        mm, ss = divmod(max(0, ms) // 1000, 60)
        line = f"[{mm:02d}:{ss:02d}] {idx} | EN: {(s.get('en') or '').strip()}"
        zh = (s.get("zh") or "").strip()
        if zh:
            line += f" | ZH: {zh}"
        if used + len(line) > budget:
            break
        lines.append(line)
        used += len(line) + 1
    return "\n".join(lines)


def _insight_brief(insight: dict) -> str:
    insight = insight or {}
    core = insight.get("core") or {}
    bits = []
    if core.get("oneLiner"):
        bits.append(f"核心观点：{core['oneLiner']}")
    if core.get("thesis"):
        bits.append(f"核心论点：{core['thesis']}")
    chain = insight.get("thoughtChain") or []
    if chain:
        parts = []
        for c in chain[:8]:
            if isinstance(c, dict):
                parts.append(f"{c.get('stage', '')}（{c.get('purpose', '') or '推进'}）")
        if parts:
            bits.append("思维链路：" + " → ".join(parts))
    vm = insight.get("valueModel") or {}
    layers = vm.get("layers") or []
    if layers:
        parts = []
        for l in layers[:6]:
            if isinstance(l, dict):
                parts.append(f"{l.get('name', '')}（{l.get('essence', '') or l.get('tagline', '')}）")
        if parts:
            bits.append("价值模型：" + " → ".join(parts))
    sm = insight.get("speechModel") or {}
    if sm.get("title"):
        bits.append(f"演讲模型：{sm['title']}")
    rhet = [_clean_str(r.get("name") if isinstance(r, dict) else r, 40) for r in (sm.get("rhetoric") or [])[:4]]
    if any(rhet):
        bits.append("修辞：" + "、".join(x for x in rhet if x))
    return "\n".join(bits)


def normalize_english_pack(ai: dict, model: str = "") -> dict:
    ai = ai if isinstance(ai, dict) else {}
    vocab = []
    for v in _clean_list(ai.get("vocab"), 14):
        if not isinstance(v, dict):
            continue
        word = _clean_str(v.get("word"), 60)
        if not word:
            continue
        vocab.append({
            "word": word,
            "ipa": _clean_str(v.get("ipa") or v.get("phonetic"), 60),
            "pos": _clean_str(v.get("pos"), 30),
            "meaningZh": _clean_str(v.get("meaningZh") or v.get("meaning"), 260),
            "inContext": _clean_str(v.get("inContext"), 360),
            "collocations": _str_list(v.get("collocations"), 5),
            "wordFamily": _clean_str(v.get("wordFamily"), 160),
            "example": _clean_str(v.get("example"), 360),
        })
    chunks = []
    for c in _clean_list(ai.get("chunks"), 14):
        if isinstance(c, str) and c.strip():
            chunks.append({"phrase": c.strip(), "meaningZh": "", "usage": "", "example": ""})
        elif isinstance(c, dict):
            phrase = _clean_str(c.get("phrase") or c.get("text"), 120)
            if phrase:
                chunks.append({
                    "phrase": phrase,
                    "meaningZh": _clean_str(c.get("meaningZh") or c.get("meaning"), 220),
                    "usage": _clean_str(c.get("usage"), 240),
                    "example": _clean_str(c.get("example"), 360),
                })
    patterns = []
    for p in _clean_list(ai.get("patterns"), 12):
        if not isinstance(p, dict):
            continue
        pat = _clean_str(p.get("pattern") or p.get("text"), 160)
        if not pat:
            continue
        patterns.append({
            "pattern": pat,
            "meaningZh": _clean_str(p.get("meaningZh"), 220),
            "function": _clean_str(p.get("function"), 80),
            "example": _clean_str(p.get("example"), 360),
        })
    bridges = []
    for b in _clean_list(ai.get("logicBridge"), 10):
        if not isinstance(b, dict):
            continue
        stage = _clean_str(b.get("stage"), 100)
        move = _clean_str(b.get("englishMove") or b.get("move"), 200)
        if not stage and not move:
            continue
        bridges.append({
            "stage": stage,
            "englishMove": move,
            "explanation": _clean_str(b.get("explanation"), 400),
            "usefulPhrases": _str_list(b.get("usefulPhrases") or b.get("phrases"), 5),
        })
    frames = []
    for f in _clean_list(ai.get("writingFrames"), 10):
        if not isinstance(f, dict):
            continue
        frame = _clean_str(f.get("frame"), 260)
        if not frame:
            continue
        frames.append({
            "name": _clean_str(f.get("name"), 80),
            "frame": frame,
            "usage": _clean_str(f.get("usage"), 240),
        })
    quiz = []
    for q in _clean_list(ai.get("quiz"), 10):
        if not isinstance(q, dict):
            continue
        question = _clean_str(q.get("question"), 400)
        options = [str(x).strip()[:160] for x in _clean_list(q.get("options"), 6) if str(x).strip()]
        if not question or len(options) < 2:
            continue
        try:
            ans = int(q.get("answer", 0))
        except Exception:  # noqa: BLE001
            ans = 0
        ans = max(0, min(len(options) - 1, ans))
        quiz.append({
            "question": question,
            "options": options[:4],
            "answer": ans,
            "explanation": _clean_str(q.get("explanation"), 320),
        })
    pack = {
        "engine": "ai",
        "engineLabel": "AI 英语精读包",
        "model": model,
        "generatedAt": int(time.time()),
        "overview": _clean_str(ai.get("overview"), 600),
        "level": _clean_str(ai.get("level"), 12),
        "learningGoals": _str_list(ai.get("learningGoals"), 6),
        "vocab": vocab,
        "chunks": chunks,
        "patterns": patterns,
        "logicBridge": bridges,
        "speakingTips": _str_list(ai.get("speakingTips") or ai.get("tips"), 8),
        "writingFrames": frames,
        "quiz": quiz,
        "studyPlan": _str_list(ai.get("studyPlan"), 8),
    }
    if not (pack["overview"] or vocab or chunks or patterns or bridges):
        raise ValueError("AI 返回的英语精读包内容为空")
    return pack


def generate_ai_english_pack(talk: dict, meta: dict, insight: dict, cfg: dict) -> dict:
    c = INS._cfg(cfg)
    if not c["api_key"]:
        raise RuntimeError("未配置 AI API Key")
    title = talk.get("title") or meta.get("title") or ""
    title_zh = meta.get("titleZh") or meta.get("title") or ""
    desc = meta.get("descriptionZh") or meta.get("description") or talk.get("description") or ""
    user = f"""演讲标题：{title}
中文标题：{title_zh}
讲者：{talk.get('speaker') or meta.get('speaker') or ''}
时长：{round(int(talk.get('durationMs') or 0) / 60000, 1)} 分钟
主题：{', '.join(INS._topics_of(talk, meta))}
简介：{desc[:900]}

{_insight_brief(insight)}

字幕节选（时间/序号/英文/中文）：
{_en_transcript_excerpt(talk)}

请基于这场演讲，为中文英语学习者设计一份「顶级英语精读包」：从词汇、搭配、句式、思维链路与价值模型的英文表达、口语提示到练习与学习计划，做成可直接用于精读、跟读、写作迁移的学习资产。
{_PACK_SCHEMA}"""
    txt = INS.call_chat(c, [
        {"role": "system", "content": "你是世界顶级的英语精读教练、TED 演讲稿分析师与英语写作教师，擅长把真实演讲讲稿转化为可迁移的词汇、句式、思维与表达训练。回答具体、地道、不空泛。"},
        {"role": "user", "content": user},
    ], temperature=0.4, max_tokens=8192, json_mode=True)
    ai = INS.parse_json_response(txt)
    return normalize_english_pack(ai, c["model"])


def normalize_english_creation(ai: dict, req: dict, model: str = "") -> dict:
    ai = ai if isinstance(ai, dict) else {}
    mode = str(req.get("mode") or "speech")
    sections = []
    for s in _clean_list(ai.get("sections"), 16):
        if isinstance(s, dict):
            heading = _clean_str(s.get("heading"), 160)
            body = _clean_str(s.get("body") or s.get("content"), 6000)
            if heading or body:
                sections.append({"heading": heading, "body": body})
    title = _clean_str(ai.get("title"), 160) or _clean_str(req.get("topic") or "English Draft", 160)
    markdown = _clean_str(ai.get("markdown"), 20000)
    if not markdown and sections:
        parts = [f"# {title}"]
        for s in sections:
            if s["heading"]:
                parts.append(f"\n## {s['heading']}")
            if s["body"]:
                parts.append(f"\n{s['body']}")
        markdown = "\n".join(parts).strip()
    if not markdown:
        raise ValueError("AI 返回的英文内容为空")
    body_words = len(re.findall(r"[A-Za-z][A-Za-z'-]*", markdown))
    try:
        wc = int(ai.get("wordCount") or body_words)
    except Exception:  # noqa: BLE001
        wc = body_words
    vocab_used = []
    for v in _clean_list(ai.get("vocabUsed"), 12):
        if isinstance(v, dict):
            w = _clean_str(v.get("word"), 60)
            if w:
                vocab_used.append({"word": w, "meaningZh": _clean_str(v.get("meaningZh"), 160)})
    return {
        "engine": "ai",
        "engineLabel": "AI 英文创作",
        "model": model,
        "mode": mode,
        "title": title,
        "subtitle": _clean_str(ai.get("subtitle"), 200),
        "markdown": markdown,
        "sections": sections,
        "keyPhrases": _str_list(ai.get("keyPhrases"), 10),
        "vocabUsed": vocab_used,
        "wordCount": max(0, wc),
        "followUp": _clean_str(ai.get("followUp"), 400),
        "topic": _clean_str(req.get("topic"), 200),
        "audience": _clean_str(req.get("audience"), 160),
        "tone": _clean_str(req.get("tone"), 80),
        "durationMin": int(req.get("durationMin") or 3),
        "referenceId": str(req.get("referenceId") or req.get("talkId") or ""),
        "referenceTalk": _clean_str(req.get("referenceTitle"), 180),
        "generatedAt": int(time.time()),
    }


def generate_english_creation(req: dict, cfg: dict, talk: dict | None = None,
                              meta: dict | None = None, insight: dict | None = None) -> dict:
    c = INS._cfg(cfg)
    if not c["api_key"]:
        raise RuntimeError("未配置 AI API Key")
    req = req or {}
    mode = str(req.get("mode") or "speech").strip().lower()
    if mode not in _CREATION_MODES:
        mode = "speech"
    topic = _clean_str(req.get("topic") or (talk or {}).get("title") or "A new idea worth spreading", 240)
    audience = _clean_str(req.get("audience") or "curious English-speaking listeners", 200)
    tone = _clean_str(req.get("tone") or "inspiring", 80)
    duration = max(1, int(req.get("durationMin") or 3))
    chars = req.get("chunks") if isinstance(req.get("chunks"), list) else []
    words = req.get("keyWords") if isinstance(req.get("keyWords"), list) else []
    ref_bits = ""
    if talk:
        ref_bits += f"\n参考演讲：{talk.get('title') or ''}（{meta.get('titleZh') if meta else ''}）"
        if insight:
            brief = _insight_brief(insight)
            if brief:
                ref_bits += "\n参考演讲的认知结构：\n" + brief
    if chars:
        ref_bits += "\n可优先融入的英文短语/搭配：" + "；".join(str(x)[:80] for x in chars[:16])
    if words:
        ref_bits += "\n可优先运用的英文词汇：" + "、".join(str(x)[:40] for x in words[:20])
    target_words = max(80, duration * 135) if mode == "speech" else (160 if mode == "post" else (420 if mode == "essay" else 260))
    user = f"""请创作一份英文作品：
模式：{_CREATION_MODES[mode]}
主题：{topic}
受众：{audience}
语调：{tone}
目标篇幅：约 {target_words} 个英文词（mode={mode}）{ref_bits}

要求：内容原创、有观点与具体细节、语言地道有节奏；尽量自然融入参考演讲的价值链条、思维推进方式、英文短语/句式与关键词；不要照抄原演讲句子。{_CREATE_SCHEMA}"""
    txt = INS.call_chat(c, [
        {"role": "system", "content": "你是世界顶级的英文演讲撰稿人、Essay 作者与英语写作教练，擅长把 TED 的认知结构转化为地道、有画面感、有说服力的英文作品。"},
        {"role": "user", "content": user},
    ], temperature=0.75, max_tokens=8192, json_mode=True)
    ai = INS.parse_json_response(txt)
    return normalize_english_creation(ai, {**req, "mode": mode, "topic": topic, "audience": audience,
                                           "tone": tone, "durationMin": duration}, c["model"])


# ---------------------------------------------------------------- 访客缓存

def _guest_cache_path(state_dir, talk_id: str) -> Path:
    safe = re.sub(r"[^0-9A-Za-z_.-]", "_", str(talk_id))[:80] or "talk"
    return Path(state_dir) / "english" / f"{safe}.json"


def load_guest_pack(state_dir, talk_id: str) -> dict | None:
    p = _guest_cache_path(state_dir, talk_id)
    try:
        if not p.exists():
            return None
        data = json.loads(p.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except Exception:  # noqa: BLE001
        return None


def save_guest_pack(state_dir, talk_id: str, pack: dict) -> None:
    p = _guest_cache_path(state_dir, talk_id)
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(pack, ensure_ascii=False), encoding="utf-8")
    tmp.replace(p)
