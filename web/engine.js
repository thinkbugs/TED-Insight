// 纯函数字幕引擎：不碰 DOM，方便 node --test 直接测。
// 数据形状：talk.sentences[] = { id, startMs, endMs, en, zh, units:[{startMs,endMs,zh,en}], words:[{w,s,e}] }

export function findSentenceIndex(sentences, ms) {
  if (!sentences || !sentences.length) return -1;
  let lo = 0, hi = sentences.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (sentences[mid].startMs <= ms) { ans = mid; lo = mid + 1; } else { hi = mid - 1; }
  }
  if (ans < 0) return 0;
  const s = sentences[ans];
  if (ms > s.endMs + 400) {
    // 落在两句之间的空档：若下一句还没开始，仍显示当前句（容忍 400ms 以外就返回当前句的 idx）
    return ans;
  }
  return ans;
}

export function findUnitIndex(sentence, ms) {
  if (!sentence || !sentence.units || !sentence.units.length) return -1;
  const us = sentence.units;
  for (let i = 0; i < us.length; i++) {
    if (ms >= us[i].startMs && ms < us[i].endMs) return i;
  }
  if (ms < us[0].startMs) return 0;
  return us.length - 1;
}

export function unitAt(sentence, ms) {
  const i = findUnitIndex(sentence, ms);
  return i < 0 ? null : sentence.units[i];
}

export function wordAt(sentence, ms) {
  if (!sentence || !sentence.words) return -1;
  const ws = sentence.words;
  for (let i = 0; i < ws.length; i++) {
    if (ms >= ws[i].s && ms < ws[i].e) return i;
  }
  return -1;
}

// 距 ms 最近的一个词（用于点词查义）
export function nearestWordIndex(sentence, ms) {
  if (!sentence || !sentence.words || !sentence.words.length) return -1;
  let best = 0, bestD = Infinity;
  sentence.words.forEach((w, i) => {
    const d = ms < w.s ? w.s - ms : (ms > w.e ? ms - w.e : 0);
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

export function formatTime(ms, withMs) {
  ms = Math.max(0, Math.round(ms || 0));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  let out = h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  if (withMs) out += '.' + pad(r, 3);
  return out;
}

export function parseTime(text) {
  const parts = String(text || '').split(':').map(Number);
  if (parts.some(Number.isNaN)) return 0;
  return parts.reduce((acc, p) => acc * 60 + p, 0) * 1000;
}

// 语速（字/秒）：字幕阅读负担的核心指标
export function cps(text, ms) {
  const chars = [...String(text || '').replace(/\s+/g, '')].length;
  if (!ms || ms <= 0) return 0;
  return chars / (ms / 1000);
}

export function cpsLevel(c) {
  if (c > 9) return 2;
  if (c > 7) return 1;
  return 0;
}

export function sentenceText(sentence, lang = 'zh') {
  if (!sentence) return '';
  return lang === 'zh' ? (sentence.zh || '') : (sentence.en || '');
}

export function tokenize(sentence) {
  return (sentence && sentence.words ? sentence.words.map(w => w.w) : []);
}

export function headword(token) {
  return String(token || '').replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, '').toLowerCase();
}

export function searchSentences(sentences, query, { lang = 'both', limit = 200 } = {}) {
  const q = String(query || '').trim().toLowerCase();
  if (!q || !sentences) return [];
  const out = [];
  for (const s of sentences) {
    const zh = (s.zh || '').toLowerCase();
    const en = (s.en || '').toLowerCase();
    const hit = lang === 'zh' ? zh.includes(q)
      : lang === 'en' ? en.includes(q)
        : (zh.includes(q) || en.includes(q));
    if (hit) {
      out.push(s);
      if (out.length >= limit) break;
    }
  }
  return out;
}

export function stepSentence(sentences, idx, dir) {
  if (!sentences || !sentences.length) return 0;
  const next = Math.min(sentences.length - 1, Math.max(0, idx + dir));
  return next;
}

export function talkDuration(talk) {
  if (!talk) return 0;
  if (talk.durationMs) return talk.durationMs;
  const ss = talk.sentences || [];
  return ss.length ? ss[ss.length - 1].endMs : 0;
}

// ---- 目录 / 分类 / 关联 ----

export function normalize(s) {
  return String(s || '').toLowerCase().replace(/&/g, 'and').replace(/\s+/g, '+').trim();
}

// 某个主分类下的全部 talk（并集），按热度/时长无关的稳定序（保持目录原序）
export function talksInCategory(category, topicTalks, talks) {
  const slugs = new Set();
  for (const sub of (category.subs || [])) {
    for (const s of (topicTalks[sub.slug] || [])) slugs.add(s);
  }
  if (!slugs.size) return [];
  return (talks || []).filter(t => slugs.has(t.slug));
}

export function talksInTopic(topicSlug, topicTalks, talks) {
  const slugs = new Set(topicTalks[topicSlug] || []);
  if (!slugs.size) return [];
  return (talks || []).filter(t => slugs.has(t.slug));
}

// 相关 talk：共享 topic 数加权（Jaccard 的分子）+ 同讲者加成
export function relatedTalks(talk, talks, { limit = 12 } = {}) {
  if (!talk) return [];
  const mine = new Set(talk.topics || []);
  const scored = [];
  for (const t of talks || []) {
    if (t.slug === talk.slug || t.slug === talk.slug) continue;
    if (mine.size === 0) break;
    let shared = 0;
    for (const tp of (t.topics || [])) if (mine.has(tp)) shared++;
    if (!shared) continue;
    const union = mine.size + (t.topics || []).length - shared;
    const score = shared * 2 + (union ? shared / union : 0)
      + (talk.speaker && t.speaker === talk.speaker ? 1.5 : 0);
    scored.push({ talk: t, shared, score });
  }
  scored.sort((a, b) => b.score - a.score || b.shared - a.shared);
  return scored.slice(0, limit).map(x => x.talk);
}

// 没有 topic 时的兜底：同讲者 → 顺序邻近
export function fallbackRelated(talk, talks, { limit = 8 } = {}) {
  if (!talk || !talks || !talks.length) return [];
  const out = [];
  const seen = new Set([talk.slug]);
  for (const t of talks) {
    if (seen.has(t.slug)) continue;
    if (talk.speaker && t.speaker === talk.speaker) { out.push(t); seen.add(t.slug); }
    if (out.length >= limit) break;
  }
  const idx = talks.findIndex(t => t.slug === talk.slug);
  for (let d = 1; out.length < limit && idx >= 0 && d < talks.length; d++) {
    for (const j of [idx + d, idx - d]) {
      if (j >= 0 && j < talks.length && !seen.has(talks[j].slug)) {
        out.push(talks[j]); seen.add(talks[j].slug);
      }
      if (out.length >= limit) break;
    }
  }
  return out.slice(0, limit);
}

export function filterTalks(talks, { query = '', topic = '', speaker = '' } = {}) {
  const q = query.trim().toLowerCase();
  return (talks || []).filter(t => {
    if (topic && !(t.topics || []).includes(topic)) return false;
    if (speaker && t.speaker !== speaker) return false;
    if (!q) return true;
    return (t.title || '').toLowerCase().includes(q)
      || (t.speaker || '').toLowerCase().includes(q)
      || (t.slug || '').toLowerCase().includes(q);
  });
}
