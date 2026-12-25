"""把英文字幕 cue 合并成「句子」，并给每个词估一个起止时间。"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from .vtt import Cue

_TRAILING_PAUSE = 750     # 句末停顿阈值（ms）
_HARD_PAUSE = 1600
_SOFT_PAUSE = 450
_MAX_WORDS = 30
_MAX_MS = 14000
_MIN_MS = 900

_WORD_RE = re.compile(r"[A-Za-z0-9'’\-]+")
_SENT_END = re.compile(r"[.!?…][\"'”’)\]]*$")


@dataclass
class Word:
    text: str
    start_ms: int
    end_ms: int

    def to_dict(self) -> dict:
        return {"w": self.text, "s": self.start_ms, "e": self.end_ms}


@dataclass
class Unit:
    start_ms: int
    end_ms: int
    zh: str
    en: str = ""

    def to_dict(self) -> dict:
        return {"startMs": self.start_ms, "endMs": self.end_ms, "zh": self.zh, "en": self.en}


@dataclass
class Sentence:
    index: int
    start_ms: int
    end_ms: int
    text: str
    cues: list[Cue] = field(default_factory=list)
    zh: str = ""
    zh_source: str = ""
    units: list[Unit] = field(default_factory=list)
    words: list[Word] = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "id": self.index,
            "startMs": self.start_ms,
            "endMs": self.end_ms,
            "en": self.text,
            "zh": self.zh,
            "zhSource": self.zh_source,
            "words": [w.to_dict() for w in self.words],
            "units": [u.to_dict() for u in self.units],
        }


def _gap(a: Cue, b: Cue) -> int:
    return max(0, b.start_ms - a.end_ms)


def _should_break(acc: list[Cue], nxt: Cue) -> bool:
    last = acc[-1]
    text = " ".join(c.text for c in acc)
    words = len(text.split())
    span = nxt.end_ms - acc[0].start_ms
    if _SENT_END.search(last.text.rstrip()) and _gap(last, nxt) >= _TRAILING_PAUSE:
        return True
    if _SENT_END.search(last.text.rstrip()) and _gap(last, nxt) >= _SOFT_PAUSE and words >= 6:
        return True
    if _gap(last, nxt) >= _HARD_PAUSE:
        return True
    if words >= _MAX_WORDS:
        return True
    if span >= _MAX_MS:
        return True
    if _SENT_END.search(last.text.rstrip()) and words >= 10:
        return True
    return False


def group_cues(cues: list[Cue]) -> list[list[Cue]]:
    groups: list[list[Cue]] = []
    acc: list[Cue] = []
    for c in cues:
        if not c.text.strip():
            continue
        if acc and _should_break(acc, c):
            groups.append(acc)
            acc = []
        acc.append(c)
    if acc:
        groups.append(acc)
    # 合并过短的碎句
    merged: list[list[Cue]] = []
    for g in groups:
        if merged and (g[-1].end_ms - g[0].start_ms) < _MIN_MS and len(merged[-1]) + len(g) <= 6:
            merged[-1].extend(g)
        else:
            merged.append(g)
    return merged


def estimate_word_timings(text: str, start_ms: int, end_ms: int) -> list[Word]:
    tokens = _WORD_RE.findall(text)
    if not tokens:
        return []
    total = max(1, sum(len(t) + 1 for t in tokens))
    span = max(1, end_ms - start_ms)
    out, acc = [], 0
    for t in tokens:
        w = len(t) + 1
        s = start_ms + int(span * acc / total)
        acc += w
        e = start_ms + int(span * acc / total)
        out.append(Word(t, s, max(s + 1, e)))
    return out


def build_sentences(cues: list[Cue]) -> list[Sentence]:
    sents: list[Sentence] = []
    for i, g in enumerate(group_cues(cues)):
        start, end = g[0].start_ms, g[-1].end_ms
        text = " ".join(c.text.strip() for c in g).strip()
        text = re.sub(r"\s+", " ", text)
        s = Sentence(index=i, start_ms=start, end_ms=end, text=text, cues=list(g))
        s.words = estimate_word_timings(text, start, end)
        sents.append(s)
    return sents
