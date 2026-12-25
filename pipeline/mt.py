"""机器翻译：用 Google Translate 免费端点（clients5 dict-chrome-ex）批量英译中。

特点：单请求多个 q 参数 → 按数组顺序返回，保留换行；批量 20 句/请求；连接池复用。
用于：无官方中文字幕的 talk 生成中文字幕、补齐部分缺失中文、缺失中文标题/简介。
"""
from __future__ import annotations

import json
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

from . import ted_source as ts

BASE = "https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=zh-CN"


def _batch_url(batch: list[str]) -> str:
    qs = "&".join("q=" + urllib.parse.quote(t[:2400]) for t in batch)
    return f"{BASE}&{qs}"


def _req(url: str, timeout: int = 30, retries: int = 4):
    _, body = ts.http_get_with_url(url, timeout=timeout, retries=retries)
    return json.loads(body.decode("utf-8", "replace"))


def _translate_one_batch(batch: list[str]) -> list[str | None]:
    try:
        data = _req(_batch_url(batch))
    except Exception:  # noqa: BLE001
        data = None
    if isinstance(data, str) and len(batch) == 1:
        return [data]
    if isinstance(data, list) and len(data) == len(batch):
        return [(_as_text(x) if x is not None else None) for x in data]
    # 批量返回异常：逐个兜底
    out: list[str | None] = []
    for t in batch:
        try:
            one = _req(_batch_url([t]), retries=3)
            if isinstance(one, list):
                one = one[0] if one else None
            out.append(_as_text(one) if one is not None else None)
        except Exception:  # noqa: BLE001
            out.append(None)
    return out


def _as_text(x) -> str:
    if isinstance(x, str):
        return x.strip()
    if isinstance(x, list):
        # sl=auto 时单条返回 [translation, detected_lang]
        if len(x) == 2 and isinstance(x[0], str) and isinstance(x[1], str) and len(x[1]) <= 8:
            return x[0].strip()
        parts = []
        for it in x:
            if isinstance(it, str):
                parts.append(it)
            elif isinstance(it, list) and it:
                parts.append(_as_text(it))
        return "".join(parts).strip()
    return str(x).strip()


def _chunks(texts: list[str], max_items: int = 20, max_url: int = 7200):
    batch, size = [], 0
    for i, t in enumerate(texts):
        seg = len(urllib.parse.quote(t[:2400])) + 4
        if batch and (len(batch) >= max_items or size + seg > max_url):
            yield batch
            batch, size = [], 0
        batch.append(t)
        size += seg
    if batch:
        yield batch


def translate_texts(texts: list[str], workers: int = 1, max_items: int = 20,
                    max_url: int = 7200, progress=None) -> list[str | None]:
    """批量英译中；返回与输入等长的列表，缺失项为 None。空字符串原样返回 ''。"""
    out: list[str | None] = ["" if not (t or "").strip() else None for t in texts]
    todo_idx = [i for i, t in enumerate(texts) if (t or "").strip()]
    if not todo_idx:
        return out
    batches = []
    for chunk in _chunks([texts[i] for i in todo_idx], max_items=max_items, max_url=max_url):
        batches.append(chunk)
    done = 0
    if workers <= 1:
        for b in batches:
            vals = _translate_one_batch(b)
            base = done
            for j, v in enumerate(vals):
                out[todo_idx[base + j]] = v
            done += len(b)
            if progress:
                progress(min(done, len(todo_idx)), len(todo_idx))
    else:
        with ThreadPoolExecutor(max_workers=workers) as ex:
            results = list(ex.map(_translate_one_batch, batches))
        pos = 0
        for b, vals in zip(batches, results):
            for j, v in enumerate(vals):
                out[todo_idx[pos + j]] = v
            pos += len(b)
        if progress:
            progress(len(todo_idx), len(todo_idx))
    return out


def fill_sentence_objects(sents, workers: int = 1, progress=None) -> tuple[int, list[int]]:
    """sents: segment.Sentence 列表；为 zh 为空的句子生成中文（zh_source='mt'）。"""
    idxs = [i for i, s in enumerate(sents) if not (s.zh or "").strip() and (s.text or "").strip()]
    if not idxs:
        return 0, []
    vals = translate_texts([sents[i].text for i in idxs], workers=workers, progress=progress)
    n, fails = 0, []
    for i, v in zip(idxs, vals):
        if v:
            sents[i].zh = v
            sents[i].zh_source = "mt"
            n += 1
        else:
            fails.append(i)
    return n, fails
