"""中文字幕翻译层。

两条路径：
  reference —— 直接取 TED 现成的 zh-cn / zh-tw 字幕，按时间重叠对齐到英文句子（零成本、零风险）
  llm       —— 调 OpenAI 兼容的 chat/completions，把英文句子译成中文（补齐 TED 没有中文的 talk）

LLM 一侧做了：滑动窗口上下文、按编号数组解析、失败重试、并发控制。
"""
from __future__ import annotations

import json
import os
import re
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from typing import Callable

from .segment import Sentence
from .vtt import Cue, has_cjk

SYSTEM_PROMPT = (
    "你是 TED 演讲的资深中文字幕译者。把用户给的英文字幕逐条译成自然、口语化的简体中文，"
    "要求：1) 严格按输入编号输出 JSON 数组，形如 [{\"i\":0,\"zh\":\"...\"}]，不增不减；"
    "2) 每条译文简洁，长度尽量不超过原文英文的 2.2 倍字数，便于字幕排版；"
    "3) 保留人名/术语的通行译法，生僻术语可加简短括注；"
    "4) 不添加原文没有的解释、评论；5) 只输出 JSON，不要 markdown 代码块。"
)

DEFAULT_MODEL = "gpt-4o-mini"
PROMPT_VERSION = "zh-v1"


class TranslateError(RuntimeError):
    pass


def align_reference(sentences: list[Sentence], zh_cues: list[Cue], tol_ms: int = 150) -> int:
    """把 TED 官方中文字幕按时间重叠贴到英文句子上，返回命中的句子数。"""
    hit = 0
    for s in sentences:
        picked: list[str] = []
        for c in zh_cues:
            if not has_cjk(c.text):
                continue
            if c.end_ms > s.start_ms - tol_ms and c.start_ms < s.end_ms + tol_ms:
                picked.append(c.text.strip())
        if picked:
            s.zh = "".join(picked).strip()
            s.zh_source = "reference"
            hit += 1
    return hit


def build_context(sentences: list[Sentence], idx: int, window: int = 3) -> str:
    lo, hi = max(0, idx - window), min(len(sentences), idx + window + 1)
    lines = []
    for j in range(lo, hi):
        mark = ">>>" if j == idx else "   "
        lines.append(f"{mark} [{j}] {sentences[j].text}")
    return "\n".join(lines)


def _chat(messages: list[dict], cfg: dict) -> str:
    base = (cfg.get("base_url") or "https://api.openai.com/v1").rstrip("/")
    url = base + "/chat/completions"
    key = cfg.get("api_key") or os.environ.get("OPENAI_API_KEY", "")
    if not key:
        raise TranslateError("缺少 API Key（设置环境变量 OPENAI_API_KEY 或 --api-key-env）")
    body = json.dumps({
        "model": cfg.get("model") or DEFAULT_MODEL,
        "messages": messages,
        "temperature": 0.2,
    }).encode()
    last: Exception | None = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, data=body, headers={
                "content-type": "application/json", "authorization": f"Bearer {key}"})
            with urllib.request.urlopen(req, timeout=120) as r:
                data = json.loads(r.read())
            return data["choices"][0]["message"]["content"]
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(1.5 * (attempt + 1))
    raise TranslateError(f"LLM 调用失败: {last}")


def _parse_array(raw: str, expected: int) -> dict[int, str]:
    raw = raw.strip()
    raw = re.sub(r"^```(?:json)?|```$", "", raw, flags=re.M).strip()
    m = re.search(r"\[.*\]", raw, flags=re.S)
    if not m:
        raise TranslateError(f"返回不是 JSON 数组: {raw[:120]}")
    arr = json.loads(m.group(0))
    out: dict[int, str] = {}
    for k, item in enumerate(arr):
        if isinstance(item, dict):
            i = int(item.get("i", k))
            zh = str(item.get("zh", "")).strip()
        else:
            i, zh = k, str(item).strip()
        if 0 <= i < expected and zh:
            out[i] = zh
    return out


def translate_sentences(sentences: list[Sentence], cfg: dict, batch: int = 12,
                        progress: Callable[[int, int], None] | None = None) -> int:
    """给 sentences 里 zh 为空的句子补中文（mode=llm）。返回写入的句数。"""
    todo = [s for s in sentences if not s.zh]
    if not todo:
        return 0
    pos = {id(s): i for i, s in enumerate(sentences)}
    written = 0
    batches = [todo[i:i + batch] for i in range(0, len(todo), batch)]

    def run(chunk: list[Sentence]) -> int:
        n = 0
        for s in chunk:
            if s.zh:
                continue
            ctx = build_context(sentences, pos[id(s)])
            msgs = [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": f"## 上下文（>>> 是待译句）\n{ctx}\n\n只译 >>> 那一句。"},
            ]
            try:
                raw = _chat(msgs, cfg)
                got = _parse_array(raw if raw.strip().startswith("[") else f"[{raw.strip()}]", 1)
                zh = got.get(0)
                if not zh:
                    # 模型回的是对象而不是数组
                    mm = re.search(r'"(?:zh|translation)"\s*:\s*"([^"]+)"', raw)
                    zh = mm.group(1) if mm else ""
                if zh and has_cjk(zh):
                    s.zh = zh
                    s.zh_source = "llm"
                    n += 1
            except Exception:  # noqa: BLE001
                continue
        return n

    with ThreadPoolExecutor(max_workers=4) as ex:
        for done, n in enumerate(ex.map(run, batches), 1):
            written += n
            if progress:
                progress(min(done * batch, len(todo)), len(todo))
    return written


def load_glossary(path: str | None) -> dict[str, str]:
    if not path:
        return {}
    try:
        data = json.loads(open(path, encoding="utf-8").read())
        return {str(k): str(v) for k, v in data.items()}
    except Exception:  # noqa: BLE001
        return {}
