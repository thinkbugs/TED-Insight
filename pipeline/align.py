"""把一整段中文译文切成「单元」，按语速上限铺到句子的时间轴上。

策略：先按中文标点/长度切块 → 按字符占比分时间 → 用 _repair_speed 修掉
读得过快(<MIN_CPS)或过慢(>MAX_CPS)的块。产物是 UI 卡拉 OK 字幕的最小单位。
"""
from __future__ import annotations

import re

from .segment import Sentence, Unit

MAX_CHARS_PER_LINE = 16
MIN_CPS = 3.0
MAX_CPS = 14.0
MIN_UNIT_MS = 700
MAX_UNIT_MS = 7000

_SPLIT_ZH = re.compile(r"(?<=[。！？；，、：!?;,:])")
_PUNCT_ONLY = re.compile(r"^[\s，。！？、；：,.!?;:…—\"'“”‘’（）()]*$")


def split_zh(text: str, max_chars: int = 32) -> list[str]:
    """按标点切，再把过长的块硬切到 max_chars 以内。"""
    text = (text or "").strip()
    if not text:
        return []
    parts = [p.strip() for p in _SPLIT_ZH.split(text) if p.strip()]
    out: list[str] = []
    for p in parts:
        if len(p) <= max_chars:
            out.append(p)
            continue
        buf = ""
        for ch in p:
            if len(buf) >= max_chars:
                out.append(buf)
                buf = ""
            buf += ch
        if buf:
            out.append(buf)
    # 把只含标点的块并到前一块
    merged: list[str] = []
    for p in out:
        if merged and (_PUNCT_ONLY.match(p) or len(p) <= 1):
            merged[-1] += p
        else:
            merged.append(p)
    return merged


def _proportional_bounds(total_ms: int, weights: list[int], start_ms: int) -> list[tuple[int, int]]:
    total_w = max(1, sum(weights))
    out, acc = [], 0
    for w in weights:
        s = start_ms + int(total_ms * acc / total_w)
        acc += w
        e = start_ms + int(total_ms * acc / total_w)
        out.append((s, max(e, s + 1)))
    return out


def _repair_speed(units: list[Unit], start_ms: int, end_ms: int) -> list[Unit]:
    """保证每个单元的字速在 [MIN_CPS, MAX_CPS] 区间里，且不越过句子边界。"""
    if not units:
        return units
    # 过快的单元：从后面的邻居借时间
    for i, u in enumerate(units):
        text = re.sub(r"\s+", "", u.zh)
        need = int(len(text) / MAX_CPS * 1000)
        if u.end_ms - u.start_ms < need:
            u.end_ms = min(start_ms + (end_ms - start_ms), u.start_ms + max(need, MIN_UNIT_MS))
    # 过慢的单元：压缩到更合理的长度（只缩尾部）
    for i, u in enumerate(units):
        text = re.sub(r"\s+", "", u.zh)
        cap = int(len(text) / MIN_CPS * 1000)
        if u.end_ms - u.start_ms > max(cap, MIN_UNIT_MS):
            u.end_ms = u.start_ms + max(cap, MIN_UNIT_MS)
        # 不越过下一个单元的起点
        if i + 1 < len(units) and u.end_ms > units[i + 1].start_ms:
            u.end_ms = max(u.start_ms + 200, units[i + 1].start_ms)
    # 单调递增
    prev = start_ms
    for u in units:
        u.start_ms = max(u.start_ms, prev)
        if u.end_ms <= u.start_ms:
            u.end_ms = u.start_ms + 300
        prev = u.end_ms
    return units


def _assign_en(units: list[Unit], sentence: Sentence) -> None:
    """把英文按时间重叠摊到各中文单元上（给「中英对照」用）。"""
    if not sentence.words:
        for u in units:
            u.en = sentence.text
        return
    for u in units:
        picked = [w.text for w in sentence.words
                  if w.end_ms > u.start_ms and w.start_ms < u.end_ms]
        u.en = " ".join(picked) if picked else ""


def layout(sentence: Sentence, zh_text: str, max_chars: int = 32) -> list[Unit]:
    """把一句中文译文铺到该句的时间轴上，返回 Unit 列表。"""
    zh_text = (zh_text or "").strip()
    if not zh_text:
        return []
    chunks = split_zh(zh_text, max_chars)
    if not chunks:
        return []
    weights = [max(1, len(re.sub(r"\s+", "", c))) for c in chunks]
    bounds = _proportional_bounds(sentence.end_ms - sentence.start_ms, weights, sentence.start_ms)
    units = [Unit(start_ms=s, end_ms=e, zh=c) for c, (s, e) in zip(chunks, bounds)]
    units = _repair_speed(units, sentence.start_ms, sentence.end_ms)
    _assign_en(units, sentence)
    sentence.units = units
    return units
