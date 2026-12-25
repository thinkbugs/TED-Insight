"""WebVTT 解析与生成（毫秒整数时间轴）。"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

_TS = re.compile(r"(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})")
_TAG = re.compile(r"<[^>]+>")
_MULTI_WS = re.compile(r"\s+")


@dataclass
class Cue:
    start_ms: int
    end_ms: int
    text: str

    def to_dict(self) -> dict:
        return {"startMs": self.start_ms, "endMs": self.end_ms, "text": self.text}


def _ts_to_ms(h: str | None, m: str, s: str, ms: str) -> int:
    frac = (ms + "000")[:3]
    return ((int(h or 0) * 3600) + int(m) * 60 + int(s)) * 1000 + int(frac)


def clean_text(text: str) -> str:
    text = _TAG.sub(" ", text)
    text = text.replace("&nbsp;", " ").replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
    text = text.replace("&quot;", '"').replace("&#39;", "'")
    return _MULTI_WS.sub(" ", text).strip()


def parse_vtt(text: str) -> list[Cue]:
    """解析 VTT，按 (start_ms, text) 去重并排序（TED 分段字幕会重复投递同一句）。"""
    cues: list[Cue] = []
    seen: set[tuple[int, str]] = set()
    cur_start: int | None = None
    cur_end = 0
    buf: list[str] = []

    def flush() -> None:
        nonlocal cur_start, cur_end, buf
        if cur_start is not None and buf:
            body = clean_text(" ".join(buf))
            if body and (cur_start, body) not in seen:
                seen.add((cur_start, body))
                cues.append(Cue(cur_start, max(cur_end, cur_start + 1), body))
        cur_start, cur_end, buf = None, 0, []

    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            flush()
            continue
        if line.startswith("WEBVTT") or line.startswith("NOTE") or line.startswith("STYLE"):
            continue
        if line.startswith("X-TIMESTAMP-MAP"):
            continue
        if "-->" in line:
            flush()
            a, _, b = line.partition("-->")
            ma, mb = _TS.search(a), _TS.search(b)
            if ma:
                cur_start = _ts_to_ms(*ma.groups())
                cur_end = _ts_to_ms(*mb.groups()) if mb else cur_start + 2000
            continue
        if cur_start is not None:
            buf.append(line)
    flush()
    cues.sort(key=lambda c: (c.start_ms, c.end_ms))
    # 去掉被完全包含的重复句（不同起始但文本相同、时间重叠）
    out: list[Cue] = []
    for c in cues:
        if out and out[-1].text == c.text and c.start_ms < out[-1].end_ms:
            out[-1].end_ms = max(out[-1].end_ms, c.end_ms)
            continue
        out.append(c)
    return out


def cues_to_vtt(cues: list[Cue]) -> str:
    def fmt(ms: int) -> str:
        h, ms = divmod(int(ms), 3600000)
        m, ms = divmod(ms, 60000)
        s, ms = divmod(ms, 1000)
        return f"{h:02d}:{m:02d}:{s:02d}.{ms:03d}"

    lines = ["WEBVTT", ""]
    for i, c in enumerate(cues, 1):
        lines.append(str(i))
        lines.append(f"{fmt(c.start_ms)} --> {fmt(c.end_ms)}")
        lines.append(c.text)
        lines.append("")
    return "\n".join(lines)


def has_cjk(text: str) -> bool:
    return any("\u4e00" <= ch <= "\u9fff" for ch in text)


def count_cjk(text: str) -> int:
    return sum(1 for ch in text if "\u4e00" <= ch <= "\u9fff")
