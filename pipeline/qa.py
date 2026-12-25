"""字幕成品质检：覆盖率、空句、无中文、中英长度比、单元时间重叠。"""
from __future__ import annotations

import re

from .vtt import count_cjk, has_cjk

LEN_RATIO_MIN = 0.6
LEN_RATIO_MAX = 3.2


def check_talk(talk: dict) -> dict:
    sents = talk.get("sentences") or []
    issues: list[dict] = []
    empty = no_cjk = 0
    ratios: list[float] = []
    overlaps = 0
    for s in sents:
        zh = (s.get("zh") or "").strip()
        en = (s.get("en") or "").strip()
        if not zh:
            empty += 1
            issues.append({"level": "error", "code": "empty", "id": s.get("id")})
            continue
        if not has_cjk(zh):
            no_cjk += 1
            issues.append({"level": "error", "code": "no_cjk", "id": s.get("id")})
            continue
        en_words = max(1, len(re.findall(r"[A-Za-z0-9']+", en)))
        ratio = count_cjk(zh) / en_words
        ratios.append(ratio)
        if ratio < LEN_RATIO_MIN or ratio > LEN_RATIO_MAX:
            issues.append({"level": "warn", "code": "length_ratio", "id": s.get("id"),
                           "ratio": round(ratio, 2)})
        units = s.get("units") or []
        prev_end = None
        for u in units:
            if u["endMs"] - u["startMs"] < 100:
                issues.append({"level": "error", "code": "unit_time", "id": s.get("id")})
            if prev_end is not None and u["startMs"] < prev_end - 1:
                overlaps += 1
                issues.append({"level": "warn", "code": "overlap", "id": s.get("id")})
            prev_end = u["endMs"]
    total = len(sents)
    coverage = (total - empty) / total if total else 0.0
    return {
        "sentences": total,
        "coverage": round(coverage, 4),
        "empty": empty,
        "noCjk": no_cjk,
        "avgZhPerEnWord": round(sum(ratios) / len(ratios), 3) if ratios else 0.0,
        "overlaps": overlaps,
        "issues": issues[:200],
        "issueCount": len(issues),
    }


def summarize(qa: dict) -> str:
    if not qa:
        return "无质检数据"
    return (f"句数 {qa['sentences']} · 覆盖 {qa['coverage'] * 100:.1f}% · "
            f"空句 {qa['empty']} · 无中文 {qa['noCjk']} · 问题 {qa['issueCount']}")
