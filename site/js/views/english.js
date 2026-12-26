import {
  state, esc, titleText, altTitleText, topicZh, fmtTime, fmtDuration, user, applyLanguage, toast, hasAIKey, timeAgo,
} from '../store.js';
import { icon, emptyState } from '../ui.js';
import {
  thumbUrl, fetchTalkJson, fetchInsight, fetchEnglishPack, generateEnglishPack, generateEnglishCreation, backendAvailable,
} from '../api.js';
import { openSettingsDialog } from '../dialog.js';
import { analyzeEnglish, localWordInfo, localEnglishCreation } from '../english-engine.js';

const TABS = [
  ['read', '精读工作台', 'book'],
  ['lexicon', '词汇图谱', 'layers'],
  ['bridge', '思维表达桥', 'route'],
  ['ai', 'AI 教练', 'sparkles'],
  ['create', '英文创作', 'wand'],
];

const CAT_FILTERS = [
  ['all', '全部'], ['core', '核心词'], ['academic', '学术'], ['speech', '演讲表达'],
  ['value', '价值/情感'], ['action', '行动'], ['narrative', '叙事'],
];

const VALUE_COLORS = {
  self: '#5ac8fa', relationship: '#bf5af2', survival: '#ff9f0a',
  organization: '#30d158', society: '#ff6b6b', environment: '#64d2ff',
};

function resolveTalkRef(raw) {
  const q = String(raw || '').trim();
  if (!q) return null;
  return state.byId.get(q) || state.talks.find((t) => String(t.id) === q || t.slug === q) || null;
}

function highlightEnglish(en) {
  return String(en || '').split(/([A-Za-z][A-Za-z'-]+)/g).map((part) => {
    if (/^[A-Za-z]/.test(part)) return `<span class="ew" data-eng-word="${esc(part)}">${esc(part)}</span>`;
    return esc(part);
  }).join('');
}

function fmtTimeRange(ms) {
  const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

function renderMd(md) {
  const blocks = String(md || '').trim().split(/\n{2,}/);
  return blocks.map((block) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return '';
    if (lines.every((l) => /^[-*•]\s+/.test(l))) {
      return `<ul class="eng-md-list">${lines.map((l) => `<li>${esc(l.replace(/^[-*•]\s+/, ''))}</li>`).join('')}</ul>`;
    }
    if (lines.every((l) => /^\d+[.)]\s+/.test(l))) {
      return `<ol class="eng-md-list">${lines.map((l) => `<li>${esc(l.replace(/^\d+[.)]\s+/, ''))}</li>`).join('')}</ol>`;
    }
    return lines.map((line) => {
      const h = line.match(/^(#{1,4})\s+(.*)$/);
      if (h) {
        const lvl = Math.min(4, h[1].length + 2);
        return `<h${lvl} class="eng-md-h">${esc(h[2])}</h${lvl}>`;
      }
      if (/^>\s?/.test(line)) return `<blockquote class="eng-md-quote">${esc(line.replace(/^>\s?/, ''))}</blockquote>`;
      if (/^\*(.*)\*$/.test(line)) return `<p class="eng-md-note">${esc(line.replace(/^\*|\*$/g, ''))}</p>`;
      return `<p>${esc(line)}</p>`;
    }).join('');
  }).join('');
}

export async function renderEnglish(root, params = {}) {
  const preferred = params.talk || params.ref || (state.history && state.history[0] && state.history[0].id) || (state.home && state.home.hero && state.home.hero[0] && state.home.hero[0].id) || '66';
  let info = resolveTalkRef(preferred) || state.byId.get('66') || state.talks[0] || null;
  let id = String(info ? info.id : preferred);

  root.innerHTML = `<div class="loading-view">
    <div class="skeleton" style="height:26px;width:180px;margin-bottom:16px"></div>
    <div class="skeleton" style="height:150px;margin-bottom:20px"></div>
    <div class="skeleton" style="height:420px"></div>
  </div>`;
  window.scrollTo(0, 0);

  let talkRaw, insight;
  try {
    talkRaw = await fetchTalkJson(id);
    if (backendAvailable()) insight = await fetchInsight(id).catch(() => null);
    if (!insight) insight = talkRaw.insight || null;
    if (!insight) insight = await fetchInsight(id).catch(() => null);
  } catch (err) {
    root.innerHTML = `<div class="container"><div class="empty-state"><h3>无法加载这场演讲</h3><p class="muted">${esc(err.message)}</p><div style="margin-top:16px"><a class="btn" href="#/english">返回英语工坊</a></div></div></div>`;
    return () => {};
  }
  if (!info) {
    info = state.byId.get(String(talkRaw.id)) || {
      id: String(talkRaw.id), slug: talkRaw.slug || '', title: talkRaw.title || '', titleZh: talkRaw.titleZh || '',
      speaker: talkRaw.speaker || '', durationMs: talkRaw.durationMs || 0, topics: talkRaw.topics || [],
    };
  }
  id = String(talkRaw.id || id);
  const talk = {
    ...info,
    id,
    slug: info.slug || talkRaw.slug || '',
    title: info.title || talkRaw.title || '',
    titleZh: info.titleZh || talkRaw.titleZh || '',
    speaker: info.speaker || talkRaw.speaker || '',
    durationMs: talkRaw.durationMs || info.durationMs || 0,
    topics: talkRaw.topics && talkRaw.topics.length ? talkRaw.topics : (info.topics || []),
    streamUrl: talkRaw.streamUrl || info.streamUrl || '',
    youtubeId: talkRaw.youtubeId || info.youtubeId || '',
    media: talkRaw.media || '',
    description: info.description || talkRaw.description || '',
    descriptionZh: talkRaw.descriptionZh || '',
  };
  const sentences = talkRaw.sentences || [];
  const analysis = analyzeEnglish(talkRaw, insight || {});
  const keySentences = analysis ? analysis.keySentences : [];
  const keySet = new Set(keySentences.map((k) => k.idx));

  let activeTab = TABS.some(([k]) => k === params.tab) ? params.tab : 'read';
  let selectedIdx = analysis ? (keySentences[0]?.idx ?? 0) : 0;
  let selectedWord = '';
  let wordCache = new Map();
  let dictState = { loading: false, data: null, error: '', candidates: [] };
  let wordReq = 0;
  let showZh = true;
  let onlyKey = false;
  let lineSearch = '';
  let lexFilter = 'all';
  let lexQuery = '';
  let lexLimit = 36;
  let aiPack = null;
  let aiWarn = '';
  let aiBusy = false;
  let quizAnswers = {};
  let creation = { mode: 'speech', topic: talk.title || '', audience: 'English learners & TED fans', tone: 'Inspiring', durationMin: 3, busy: false, result: null, warn: '' };
  let cleaned = false;
  let mediaMode = 'none';
  let hls = null;
  let engVideo = null;
  let videoIdx = -1;
  let playSeq = 0;

  const staticMode = !backendAvailable();

  // ---------- 媒体播放器 ----------
  function initMedia() {
    engVideo = root.querySelector('#engVideo');
    if (!engVideo) return;
    const emptyEl = root.querySelector('#engVideoEmpty');
    if (talk.media) {
      engVideo.src = '/' + talk.media;
      mediaMode = /\.mp4(\?|$)/.test(talk.media) ? 'local' : 'local-audio';
    } else if (talk.streamUrl) {
      const src = talk.streamUrl;
      const isAppleWebKit = /Apple/.test(navigator.vendor || '') && !/Chrome|Chromium|Edg|OPR/.test(navigator.userAgent || '');
      const prefersNativeHls = isAppleWebKit && !!engVideo.canPlayType('application/vnd.apple.mpegurl');
      if (prefersNativeHls) {
        engVideo.src = src;
        mediaMode = 'native';
      } else if (window.Hls && window.Hls.isSupported()) {
        hls = new window.Hls({ capLevelToPlayerSize: true, maxBufferLength: 24 });
        hls.loadSource(src);
        hls.attachMedia(engVideo);
        hls.on(window.Hls.Events.ERROR, (_e, data) => {
          if (!data || !data.fatal || !hls) return;
          if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) { hls.startLoad(); return; }
          if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) { hls.recoverMediaError(); return; }
          if (emptyEl) { emptyEl.hidden = false; emptyEl.innerHTML = '<span>原声加载失败，可在详情页播放</span>'; }
        });
        mediaMode = 'hls';
      } else if (engVideo.canPlayType('application/vnd.apple.mpegurl')) {
        engVideo.src = src;
        mediaMode = 'native';
      }
    }
    if (mediaMode === 'none') {
      engVideo.hidden = true;
      if (emptyEl) {
        emptyEl.hidden = false;
        emptyEl.innerHTML = talk.youtubeId
          ? `<span>本场为 YouTube 外链，原声请在详情页观看</span><a class="btn sm ghost" href="#/talk/${encodeURIComponent(id)}?tab=transcript">去详情页播放</a>`
          : `<span>本场暂无可用音频源，仍可进行文本精读</span><a class="btn sm ghost" href="#/talk/${encodeURIComponent(id)}?tab=transcript">去详情页</a>`;
      }
    }
    if (talk.slug) engVideo.poster = thumbUrl(talk.slug, 720, 405);
    engVideo.addEventListener('timeupdate', () => {
      const ms = Math.round((engVideo.currentTime || 0) * 1000);
      const tEl = root.querySelector('#engPlayerTime');
      if (tEl) tEl.textContent = fmtTime(ms / 1000);
      if (analysis && activeTab === 'read') {
        const idx = findSentenceAt(ms);
        if (idx >= 0 && idx !== videoIdx) setActiveSentence(idx, false);
      }
    });
    engVideo.addEventListener('play', () => { const b = root.querySelector('#engPlay'); if (b) b.innerHTML = icon('pause'); });
    engVideo.addEventListener('pause', () => { const b = root.querySelector('#engPlay'); if (b) b.innerHTML = icon('play'); });
    if (mediaMode !== 'none') {
      const hint = root.querySelector('#engPlayerMode');
      if (hint) hint.textContent = mediaMode === 'hls' ? '在线原声 · HLS' : mediaMode === 'native' ? '在线原声 · 原生' : '本场原声';
    }
  }

  function findSentenceAt(ms) {
    if (!analysis) return -1;
    const arr = analysis.sentences;
    let lo = 0, hi = arr.length - 1, ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid].startMs <= ms) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
  }

  function safePlay() {
    if (!engVideo || mediaMode === 'none') return;
    const seq = ++playSeq;
    try {
      const p = engVideo.play();
      if (p && typeof p.catch === 'function') {
        p.catch((err) => {
          // 快速暂停/切句/切换标签页会打断尚未完成的 play()，属正常中断，不提示报错
          if (!err || err.name === 'AbortError') return;
          if (seq !== playSeq) return;
          if (err.name === 'NotAllowedError') { toast('请点击播放按钮开始播放', 1800); return; }
          toast(`播放失败：${err.message}`, 2400);
        });
      }
    } catch (err) {
      if (!err || err.name === 'AbortError') return;
      toast(`播放失败：${err.message}`, 2400);
    }
  }

  function safePause() {
    playSeq++;
    if (!engVideo) return;
    try { engVideo.pause(); } catch { /* ignore */ }
  }

  function seekTo(ms, play = false) {
    if (!engVideo || mediaMode === 'none') {
      if (mediaMode === 'none' && play) toast('本场无内嵌原声，请点击「详情页播放器」收听', 2200);
      return;
    }
    try { engVideo.currentTime = Math.max(0, (Number(ms) || 0) / 1000); } catch { /* ignore */ }
    // 仅在暂停状态时调用 play()，避免对正在播放的媒体重复 play 造成音频重叠/中断
    if (play && engVideo.paused) safePlay();
  }

  function toggleEngPlay() {
    if (!engVideo || mediaMode === 'none') {
      toast(talk.youtubeId ? '本场为 YouTube 外链，请在详情页播放' : '本场暂无内嵌原声', 2200);
      return;
    }
    if (engVideo.paused) safePlay();
    else safePause();
  }

  function setActiveSentence(idx, seek = false, play = false) {
    if (!analysis) return;
    idx = Math.max(0, Math.min(analysis.sentences.length - 1, Number(idx) || 0));
    const changed = idx !== selectedIdx;
    selectedIdx = idx;
    videoIdx = idx;
    const rows = root.querySelectorAll('.eng-line');
    rows.forEach((r) => r.classList.toggle('active', Number(r.dataset.engLine) === idx));
    const s = analysis.sentences[idx];
    if (s) {
      const sc = root.querySelector('#engSentenceCard');
      if (sc) sc.innerHTML = sentenceDetailHtml(s);
      const titleEl = root.querySelector('#engNowTitle');
      if (titleEl) titleEl.textContent = s.en.slice(0, 96);
    }
    if (seek) seekTo(s ? s.startMs : 0, play);
    if (changed && seek) {
      const row = root.querySelector(`.eng-line[data-eng-line="${idx}"]`);
      if (row) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  // ---------- 词义查询 ----------
  async function lookupDictionary(word) {
    const w = String(word || '').toLowerCase();
    if (wordCache.has(w)) return wordCache.get(w);
    const infoLocal = localWordInfo(analysis, w);
    const candidates = [w];
    const stem = infoLocal?.stem;
    if (stem && stem !== w) candidates.push(stem);
    if (w.endsWith('ies')) candidates.push(w.slice(0, -3) + 'y');
    else if (w.endsWith('es')) candidates.push(w.slice(0, -2));
    else if (w.endsWith('s')) candidates.push(w.slice(0, -1));
    else if (w.endsWith('ing')) candidates.push(w.slice(0, -3));
    else if (w.endsWith('ed')) candidates.push(w.slice(0, -2));
    let data = null;
    let lastErr = '';
    for (const cand of [...new Set(candidates)]) {
      try {
        const r = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(cand)}`);
        if (!r.ok) { lastErr = r.status === 404 ? 'NOT_FOUND' : String(r.status); continue; }
        const arr = await r.json();
        const e = (arr || [])[0];
        if (!e) continue;
        const ph = e.phonetic || (e.phonetics || []).map((p) => p.text).find(Boolean) || '';
        const audio = (e.phonetics || []).map((p) => p.audio).find(Boolean) || '';
        const defs = [];
        for (const m of (e.meanings || []).slice(0, 4)) {
          for (const d of (m.definitions || []).slice(0, 2)) {
            if (d.definition) defs.push({ pos: m.partOfSpeech || '', def: d.definition, example: d.example || '' });
          }
        }
        data = { word: e.word || cand, phonetic: ph, audio, defs: defs.slice(0, 6), candidate: cand };
        break;
      } catch (err) {
        lastErr = err.message || String(err);
      }
    }
    const out = data ? { ok: true, data } : { ok: false, error: lastErr || 'NETWORK' };
    wordCache.set(w, out);
    return out;
  }

  async function openWordInspector(rawWord) {
    const infoLocal = localWordInfo(analysis, rawWord);
    if (!infoLocal) return;
    selectedWord = infoLocal.word;
    // 同步定位到本词所在句子
    const ctxIdx = infoLocal.entry ? infoLocal.entry.sentenceIdx : selectedIdx;
    if (Number.isFinite(ctxIdx)) setActiveSentence(ctxIdx, false);
    dictState = { loading: true, data: null, error: '', candidates: [] };
    paintInspector();
    const req = ++wordReq;
    const res = await lookupDictionary(infoLocal.word);
    if (cleaned || req !== wordReq || selectedWord !== infoLocal.word) return;
    if (res.ok) dictState = { loading: false, data: res.data, error: '', candidates: [] };
    else dictState = { loading: false, data: null, error: res.error, candidates: [] };
    paintInspector();
  }

  function paintInspector() {
    const el = root.querySelector('#engInspector');
    if (el) el.innerHTML = inspectorHtml();
  }

  function inspectorHtml() {
    if (!selectedWord) {
      const top = analysis ? analysis.lexicon.slice(0, 8) : [];
      return `<div class="eng-inspector-empty">
        <div class="eng-inspector-kicker">${icon('search')} Word Inspector · 点词查义</div>
        <h3>点击任意英文词</h3>
        <p class="muted small">查看音标、释义、词缀拆解、同族词、本场搭配与所在原句；可一键加入生词本。查词结果不会打断播放。</p>
        ${top.length ? `<div class="eng-quick-words"><span class="muted small">本场高价值词：</span>${top.map((w) => `<button class="chip small" type="button" data-eng-word-link="${esc(w.word)}">${esc(w.word)}</button>`).join('')}</div>` : ''}
      </div>`;
    }
    const li = localWordInfo(analysis, selectedWord);
    const entry = li?.entry || null;
    const s = analysis?.sentences?.[entry?.sentenceIdx ?? selectedIdx] || null;
    const d = dictState;
    let dictHtml = '';
    if (d.loading) dictHtml = `<div class="eng-dict-loading">${icon('search')} 正在查询词典…</div>`;
    else if (d.data) {
      dictHtml = `<div class="eng-dict-entry">
        <div class="eng-dict-head"><b>${esc(d.data.word || selectedWord)}</b><span class="eng-phonetic">${esc(d.data.phonetic || '')}</span>
          ${d.data.audio ? `<button class="eng-mini" type="button" data-eng-say="${esc(d.data.audio)}" title="朗读">${icon('volume')}</button>` : ''}
          ${d.data.candidate && d.data.candidate !== selectedWord ? `<span class="muted small">（匹配原形 ${esc(d.data.candidate)}）</span>` : ''}
        </div>
        <div class="eng-dict-defs">${d.data.defs.map((x) => `<div class="eng-dict-def"><span class="eng-pos">${esc(x.pos)}</span><span>${esc(x.def)}</span>${x.example ? `<em>${esc(x.example)}</em>` : ''}</div>`).join('') || '<span class="muted small">词典无释义</span>'}</div>
      </div>`;
    } else if (d.error) {
      dictHtml = `<div class="eng-dict-fallback"><b>本地语境解析</b><p class="muted small">${d.error === 'NOT_FOUND' ? '在线词典暂未收录该词（可能是人名、专有名词或变形）。' : '在线词典暂不可用，已为你展示本地词形与本场语境。'}</p></div>`;
    }
    const catBadge = entry ? `<span class="badge">${esc(entry.categoryLabel)}</span>` : '';
    const lvBadge = entry ? `<span class="badge">${esc(entry.level.label)}</span>` : '';
    const morph = li?.morph;
    const fam = entry?.family?.length ? entry.family : [];
    return `<div class="eng-inspector-head">
        <div class="eng-inspector-kicker">${icon('book')} Word Inspector · 点词查义</div>
        <button class="eng-mini" type="button" data-eng-word-close title="关闭">${icon('x')}</button>
      </div>
      <div class="eng-word-title"><h2>${esc(selectedWord)}</h2>
        ${entry && entry.count > 1 ? `<span class="badge accent">本场 ×${entry.count}</span>` : ''}
        ${catBadge}${lvBadge}
      </div>
      ${s ? `<div class="eng-word-ctx"><div class="eng-word-ctx-label">本场语境</div><div class="eng-word-ctx-en">${highlightEnglish(s.en).replace(new RegExp(`(data-eng-word="${esc(selectedWord)}"|data-eng-word="${esc(selectedWord.replace(/-/g, '\\-'))}")`, 'gi'), '$1 data-ctx-hit="1"')}</div>${s.zh ? `<div class="eng-word-ctx-zh">${esc(s.zh)}</div>` : ''}
        <div class="eng-word-ctx-actions"><button class="btn sm ghost" type="button" data-eng-seek="${s.startMs}" data-eng-play="1">${icon('play')} 听本句</button><button class="btn sm ghost" type="button" data-eng-fav="${s.idx}">${icon('star')} 收藏本句</button></div></div>` : ''}
      ${dictHtml}
      <div class="eng-word-sections">
        ${morph ? `<div class="eng-word-sec"><h4>词形 / 词缀拆解</h4><p>${esc(morph.note)}</p></div>` : ''}
        ${entry?.collocations?.length ? `<div class="eng-word-sec"><h4>本场搭配</h4><div class="chip-row">${entry.collocations.map((c) => `<button class="chip small" type="button" data-eng-chunk="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>` : ''}
        ${li?.suggestions?.length ? `<div class="eng-word-sec"><h4>相关词形</h4><div class="chip-row">${li.suggestions.map((x) => `<button class="chip small" type="button" data-eng-word-link="${esc(x.word)}">${esc(x.word)}</button>`).join('')}</div></div>` : ''}
      </div>
      <div class="eng-word-actions">
        <button class="btn sm accent" type="button" data-eng-add-vocab="${esc(selectedWord)}">${icon('plus')} 加入生词本</button>
        ${entry ? `<button class="btn sm ghost" type="button" data-eng-jump="${entry.sentenceIdx}">${icon('clock')} 跳到原句</button>` : ''}
      </div>`;
  }

  function sentenceDetailHtml(s) {
    if (!s) return '';
    const pats = (analysis?.patterns || []).filter((p) => p.examples.some((e) => e.idx === s.idx));
    const simChunks = (analysis?.chunks || []).filter((c) => c.idx === s.idx).slice(0, 4);
    const stage = (analysis?.bridge?.stages || []).find((st) => st.sentenceIdx === s.idx);
    const val = (analysis?.bridge?.values || []).find((v) => v.evidence && v.evidence.idx === s.idx);
    const keyWords = s.words.map((w) => w.toLowerCase()).filter((w) => !/^(the|and|a|an|of|to|in|is|it|that|this|you|we|i|they|he|she|but|for|on|with|as|at|be|are|was|were|or|if|so|not|do|does|did|have|has|had|my|your|our|their|its|his|her|them|us|me|from|by|will|can|would|could|should|about|what|which|when|where|why|how|there|here|just|like|get|got|know|think)$/.test(w)).slice(0, 6);
    const fav = user.isFavSentence(id, s.startMs);
    return `<div class="eng-sentence-head">
        <div class="eng-inspector-kicker">${icon('quote')} Sentence Lab · 本句精读</div>
        <span class="eng-line-time">${s.time}</span>
      </div>
      <div class="eng-sentence-en">${highlightEnglish(s.en)}</div>
      ${s.zh ? `<div class="eng-sentence-zh">${esc(s.zh)}</div>` : ''}
      <div class="eng-sentence-meta"><span class="pill">${s.wordCount} 词</span>${stage ? `<span class="pill accent-pill">${esc(stage.functionLabel)}</span>` : ''}${val ? `<span class="pill">${esc(val.name)}</span>` : ''}${fav ? '<span class="pill">已收藏</span>' : ''}</div>
      ${pats.length ? `<div class="eng-sentence-sec"><h4>句式 / 表达功能</h4>${pats.map((p) => `<div class="eng-pattern-inline"><b>${esc(p.label)}</b><span>${esc(p.cn)}</span><code>${esc(p.template)}</code></div>`).join('')}</div>` : ''}
      ${simChunks.length ? `<div class="eng-sentence-sec"><h4>可积累词块</h4><div class="chip-row">${simChunks.map((c) => `<button class="chip small" type="button" data-eng-chunk="${esc(c.text)}">${esc(c.text)}</button>`).join('')}</div></div>` : ''}
      ${keyWords.length ? `<div class="eng-sentence-sec"><h4>关键词</h4><div class="chip-row">${keyWords.map((w) => `<button class="chip small" type="button" data-eng-word-link="${esc(w)}">${esc(w)}</button>`).join('')}</div></div>` : ''}
      <div class="eng-sentence-actions">
        <button class="btn sm accent" type="button" data-eng-seek="${s.startMs}" data-eng-play="1">${icon('play')} 听本句</button>
        <button class="btn sm ghost" type="button" data-eng-fav="${s.idx}">${icon('star')} ${fav ? '已收藏' : '收藏本句'}</button>
        <button class="btn sm ghost" type="button" data-eng-copy="${esc(s.en)}">${icon('copy')} 复制</button>
      </div>`;
  }

  // ---------- 顶部 / 外壳 ----------
  const talkLabel = titleText(talk) || talk.title || id;
  const altLabel = altTitleText(talk) || '';
  const topicsHtml = (talk.topics || []).slice(0, 4).map((t) => `<span class="eng-topic">${esc(topicZh(t))}</span>`).join('');
  const historyChips = (state.history || []).filter((h) => String(h.id) !== id).slice(0, 3);

  root.innerHTML = `<div class="view eng-page">
    <div class="container">
      <div class="eng-hero">
        <div class="eng-hero-main">
          <div class="eyebrow">English Lab · 英语工坊</div>
          <h1>以 TED 讲稿为枢纽<br>构建英语认知与表达体系</h1>
          <p class="eng-hero-sub">从一个词、一句话，到一条思维链路与价值模型：把「听懂」升级为「看得懂结构、说得出逻辑、写得出自己的英文作品」。</p>
          <div class="eng-hero-actions">
            <button class="btn primary" type="button" data-eng-tab="read">${icon('book')} 精读本场</button>
            <button class="btn ghost" type="button" data-eng-tab="create">${icon('wand')} 英文创作</button>
            <a class="btn ghost" href="#/talk/${encodeURIComponent(id)}?tab=transcript">${icon('play')} 打开详情页</a>
          </div>
          <div class="eng-hero-features">
            <span>${icon('layers')} 词汇图谱</span><span>${icon('route')} 句式与搭配</span><span>${icon('heart')} 思维 / 价值表达桥</span><span>${icon('sparkles')} AI 精读教练</span>
          </div>
        </div>
        <div class="eng-picker">
          <div class="eng-picker-label">当前精读演讲</div>
          <div class="eng-current-talk">
            ${talk.slug ? `<img src="${thumbUrl(talk.slug, 320, 180)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
            <div class="eng-current-text">
              <b>${esc(talkLabel)}</b>
              ${altLabel ? `<span class="eng-current-alt">${esc(altLabel)}</span>` : ''}
              <span class="muted small">${esc(talk.speaker || 'TED')} · ${fmtDuration(talk.durationMs)}${topicsHtml ? ' · ' : ''}${topicsHtml}</span>
            </div>
          </div>
          <div class="eng-picker-search">
            ${icon('search')}
            <input id="engTalkSearch" type="search" placeholder="搜索并切换任意 TED 演讲…" autocomplete="off" aria-label="切换演讲">
          </div>
          <div class="eng-picker-sug" id="engTalkSug" hidden></div>
          ${historyChips.length ? `<div class="eng-picker-recent"><span class="muted small">最近学习：</span>${historyChips.map((h) => `<button class="chip small" type="button" data-eng-pick="${esc(h.id)}">${esc(h.titleZh || h.title || h.id).slice(0, 16)}</button>`).join('')}</div>` : ''}
        </div>
      </div>

      ${analysis ? `<div class="eng-stats">
        <div class="eng-stat"><b>${analysis.stats.words.toLocaleString()}</b><span>英文词数</span></div>
        <div class="eng-stat"><b>${analysis.stats.uniqueWords.toLocaleString()}</b><span>独特词</span></div>
        <div class="eng-stat"><b>${analysis.stats.sentences}</b><span>逐句语料</span></div>
        <div class="eng-stat"><b>${esc(analysis.stats.level.code)}</b><span>${esc(analysis.stats.level.label)}</span></div>
        <div class="eng-stat"><b>${analysis.stats.avgSentenceLen}</b><span>平均句长（词）</span></div>
        <div class="eng-stat"><b>${analysis.stats.patternCount + analysis.stats.chunkCount}</b><span>句式 + 短语线索</span></div>
      </div>` : ''}

      <div class="eng-player-dock" id="engPlayerDock" hidden>
        <div class="eng-video-wrap">
          <video id="engVideo" playsinline preload="metadata"></video>
          <div class="eng-video-empty" id="engVideoEmpty" hidden></div>
        </div>
        <div class="eng-player-info">
          <div class="eng-player-kicker"><span id="engPlayerMode">原声精读</span><span id="engPlayerTime">0:00</span></div>
          <div class="eng-now-title" id="engNowTitle" data-en="${esc(talk.title || '')}" data-zh="${esc(talk.titleZh || '')}">${esc(talkLabel)}</div>
          <div class="eng-player-controls">
            <button class="ctrl-btn" type="button" data-eng-step="-1" title="上一句">${icon('prev')}</button>
            <button class="ctrl-btn play" type="button" id="engPlay" title="播放 / 暂停">${icon('play')}</button>
            <button class="ctrl-btn" type="button" data-eng-step="1" title="下一句">${icon('next')}</button>
            <span class="eng-player-hint">点击英文词查义 · 点击句子跳转原声 · 可边听边精读</span>
          </div>
          <div class="eng-player-sub">${esc(talk.speaker || 'TED')} · ${fmtDuration(talk.durationMs)} · ${sentences.length} 句双语字幕</div>
        </div>
      </div>

      <div class="eng-tabs-bar">
        <div class="eng-tabs" id="engTabs">
          ${TABS.map(([k, l, ic]) => `<button type="button" data-eng-tab="${k}" class="${k === activeTab ? 'active' : ''}">${icon(ic)} ${l}${k === 'ai' && aiPack ? ' <i class="eng-dot"></i>' : ''}</button>`).join('')}
        </div>
      </div>
      <div id="engPanel" class="eng-panel"></div>
    </div>
  </div>`;

  const panel = root.querySelector('#engPanel');
  const dock = root.querySelector('#engPlayerDock');
  const tabsEl = root.querySelector('#engTabs');
  if (analysis) initMedia();

  // ---------- 各 Tab 渲染 ----------
  function filterSentences() {
    if (!analysis) return [];
    return analysis.sentences.filter((s) => {
      if (onlyKey && !keySet.has(s.idx)) return false;
      if (!lineSearch) return true;
      const q = lineSearch.toLowerCase();
      return s.en.toLowerCase().includes(q) || (s.zh || '').toLowerCase().includes(q);
    });
  }

  function readHtml() {
    if (!analysis) {
      return `<div class="eng-panel-card">${emptyState('这场演讲暂无逐句字幕', '英语工坊的本地精读以逐句讲稿为核心；你可以切换到有字幕的演讲。', `<button class="btn primary" type="button" data-eng-focus-search>切换演讲</button>`)}</div>`;
    }
    const list = filterSentences();
    return `<div class="eng-read-grid">
      <div class="eng-panel-card eng-transcript-card">
        <div class="eng-tools">
          <label class="eng-search">${icon('search')}<input id="engLineSearch" type="search" value="${esc(lineSearch)}" placeholder="搜索本场英文 / 中文句子…" autocomplete="off"></label>
          <button class="chip small ${showZh ? 'on' : ''}" type="button" data-eng-toggle-zh>中文</button>
          <button class="chip small ${onlyKey ? 'on' : ''}" type="button" data-eng-toggle-key>只看核心句</button>
          <span class="spacer"></span>
          <span class="muted small" id="engLineCount">${lineSearch || onlyKey ? `匹配 ${list.length} / ${analysis.sentences.length} 句` : `${analysis.sentences.length} 句`}</span>
        </div>
        <div class="eng-lines" id="engLines">
          ${list.length ? list.map((s) => lineHtml(s)).join('') : `<div class="empty-box">没有匹配的句子，试试其他关键词。</div>`}
        </div>
      </div>
      <aside class="eng-side">
        <div class="eng-panel-card eng-inspector" id="engInspector">${inspectorHtml()}</div>
        <div class="eng-panel-card eng-sentence-card" id="engSentenceCard">${sentenceDetailHtml(analysis.sentences[selectedIdx])}</div>
        <div class="eng-panel-card eng-tip-card">
          <h4>${icon('sparkles')} 怎么用这一页</h4>
          <div class="eng-tip-row"><b>01 点词</b><span>任意英文词 → 音标 / 释义 / 词缀 / 本场搭配</span></div>
          <div class="eng-tip-row"><b>02 点句</b><span>任意句子 → 跳转原声并查看句式与功能</span></div>
          <div class="eng-tip-row"><b>03 输出</b><span>收藏生词与句子 → 去「英文创作」写成自己的表达</span></div>
        </div>
      </aside>
    </div>`;
  }

  function lineHtml(s) {
    const isFav = user.isFavSentence(id, s.startMs);
    const isKey = keySet.has(s.idx);
    return `<div class="eng-line${s.idx === selectedIdx ? ' active' : ''}${isKey ? ' key' : ''}" data-eng-line="${s.idx}" data-ms="${s.startMs}">
      <button class="eng-line-time" type="button" data-eng-seek="${s.startMs}" data-eng-play="1" title="播放本句">${icon('play')} ${s.time}</button>
      <div class="eng-line-body">
        <div class="eng-line-en">${highlightEnglish(s.en)}</div>
        ${showZh && s.zh ? `<div class="eng-line-zh">${esc(s.zh)}</div>` : ''}
      </div>
      <div class="eng-line-side">
        ${isKey ? '<span class="eng-key-tag">核心句</span>' : ''}
        <button class="eng-mini${isFav ? ' on' : ''}" type="button" data-eng-fav="${s.idx}" title="${isFav ? '取消收藏' : '收藏本句'}">${isFav ? '★' : '☆'}</button>
      </div>
    </div>`;
  }

  function filteredLexicon() {
    if (!analysis) return [];
    const q = lexQuery.trim().toLowerCase();
    return analysis.lexicon.filter((e) => {
      if (lexFilter !== 'all' && e.category !== lexFilter) return false;
      if (q && !e.word.toLowerCase().includes(q) && !(e.sentence || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function lexListHtml() {
    const list = filteredLexicon();
    if (!list.length) return `<div class="empty-box">没有匹配的词汇，试试其他筛选。</div>`;
    const shown = list.slice(0, lexLimit);
    return `${shown.map((e) => `<div class="eng-word-card" data-eng-word-card="${esc(e.word)}">
      <div class="eng-word-top"><div class="eng-word-name"><b>${esc(e.word)}</b><span class="badge ${e.level.code === 'C1' || e.level.code === 'C2' ? 'ai' : ''}">${esc(e.level.code)}</span>${e.count > 1 ? `<span class="muted small">×${e.count}</span>` : ''}</div>
        <button class="eng-mini" type="button" data-eng-add-vocab="${esc(e.word)}" title="加入生词本">${icon('plus')}</button></div>
      <div class="eng-word-meta"><span>${esc(e.categoryLabel)}</span>${e.collocations?.length ? `<span>· ${esc(e.collocations[0])}</span>` : ''}</div>
      <button class="eng-word-ctx-btn" type="button" data-eng-jump="${e.sentenceIdx}">
        <span class="eng-word-ctx-time">${fmtTimeRange(e.firstMs)}</span>
        <span class="eng-word-ctx-text">${esc(e.sentence || '').slice(0, 112)}${(e.sentence || '').length > 112 ? '…' : ''}</span>
      </button>
      <div class="eng-word-card-actions">
        <button class="link-btn" type="button" data-eng-word-link="${esc(e.word)}">查词 / 拆解</button>
        <button class="link-btn" type="button" data-eng-jump="${e.sentenceIdx}">跳到原句</button>
      </div>
    </div>`).join('')}${list.length > lexLimit ? `<div class="eng-more-row"><button class="btn sm ghost" type="button" data-eng-lex-more>显示更多（还有 ${list.length - lexLimit} 个）</button></div>` : ''}`;
  }

  function lexiconHtml() {
    if (!analysis) return `<div class="eng-panel-card">${emptyState('这场演讲暂无逐句字幕', '切换一场带字幕的演讲即可生成词汇图谱。')}</div>`;
    const st = analysis.stats;
    return `<div class="eng-section-head">
        <div><h2>词汇图谱 · 词、搭配与词族</h2><div class="sub">从本场讲稿抽取高频/高价值词、固定搭配、词族与词缀拆解；点击词卡查词或跳到原句</div></div>
        <div class="eng-section-actions">${['core', 'academic', 'value'].map((k) => `<span class="eng-mini-stat"><b>${analysis.lexicon.filter((e) => e.category === k).length}</b>${CAT_FILTERS.find((x) => x[0] === k)[1]}</span>`).join('')}</div>
      </div>
      <div class="eng-panel-card eng-lex-card">
        <div class="eng-tools eng-lex-tools">
          <label class="eng-search">${icon('search')}<input id="engLexSearch" type="search" value="${esc(lexQuery)}" placeholder="筛选单词或语境…" autocomplete="off"></label>
          <div class="eng-filter-chips">${CAT_FILTERS.map(([k, l]) => `<button class="chip small ${lexFilter === k ? 'on' : ''}" type="button" data-eng-lex-cat="${k}">${l}</button>`).join('')}</div>
        </div>
        <div class="eng-word-grid" id="engLexList">${lexListHtml()}</div>
      </div>
      <div class="eng-two-col">
        <div class="eng-panel-card">
          <div class="eng-card-head"><h3>高频搭配与词块</h3><span class="muted small">Chunks · 直接可复用的表达积木</span></div>
          <div class="eng-chunk-list">${analysis.chunks.map((c) => `<div class="eng-chunk-item">
            <div class="eng-chunk-top"><button class="eng-chunk-text" type="button" data-eng-chunk="${esc(c.text)}">${esc(c.text)}</button><span class="eng-chunk-type">${esc(c.typeLabel)}${c.count > 1 ? ` · ×${c.count}` : ''}</span><button class="eng-mini" type="button" data-eng-jump="${c.idx}" title="跳到原句">${icon('play')}</button></div>
            ${c.meaning ? `<div class="eng-chunk-meaning">${esc(c.meaning)}</div>` : ''}
            <div class="eng-chunk-ex">${esc(c.example || '').slice(0, 150)}${(c.example || '').length > 150 ? '…' : ''}</div>
          </div>`).join('') || '<div class="empty-box">暂无高频复现搭配，可查看下方句式。</div>'}</div>
        </div>
        <div class="eng-panel-card">
          <div class="eng-card-head"><h3>句式框架</h3><span class="muted small">Patterns · 可用于口语与写作</span></div>
          <div class="eng-pattern-list">${analysis.patterns.map((p) => `<div class="eng-pattern-item">
            <div class="eng-pattern-top"><b>${esc(p.label)}</b><span class="pill">${esc(p.cn)}</span></div>
            <div class="eng-pattern-template"><code>${esc(p.template)}</code><button class="eng-mini" type="button" data-eng-copy="${esc(p.template)}" title="复制句式">${icon('copy')}</button></div>
            ${p.examples.slice(0, 2).map((ex) => `<button class="eng-pattern-ex" type="button" data-eng-jump="${ex.idx}"><span class="eng-word-ctx-time">${fmtTimeRange(ex.timeMs)}</span><span>“${esc(ex.text).slice(0, 150)}”</span></button>`).join('')}
          </div>`).join('') || '<div class="empty-box">暂未识别出固定句式。</div>'}</div>
        </div>
      </div>
      <div class="eng-two-col">
        <div class="eng-panel-card">
          <div class="eng-card-head"><h3>同族词 / 词形变化</h3><span class="muted small">Word Families · 启发式聚合</span></div>
          <div class="eng-family-list">${analysis.families.map((f) => `<div class="eng-family-item"><span class="eng-family-key">${esc(f.key)}…</span><div class="chip-row">${f.words.map((w) => `<button class="chip small" type="button" data-eng-word-link="${esc(w.word)}">${esc(w.word)} <i>×${w.count}</i></button>`).join('')}</div></div>`).join('') || '<div class="empty-box">本场同族词较少。</div>'}</div>
        </div>
        <div class="eng-panel-card">
          <div class="eng-card-head"><h3>词缀拆解</h3><span class="muted small">Morphology · 前缀 + 词根 + 后缀</span></div>
          <div class="eng-morph-list">${analysis.morphology.map((m) => `<div class="eng-morph-item"><button class="eng-chunk-text" type="button" data-eng-word-link="${esc(m.word)}">${esc(m.word)}</button><span>${esc(m.note)}</span></div>`).join('') || '<div class="empty-box">本场长词较少。</div>'}</div>
        </div>
      </div>
      ${analysis.quiz.length ? `<div class="eng-panel-card" id="engQuizCard">
        <div class="eng-card-head"><h3>随堂自测 · Cloze</h3><span class="muted small">选择最合适的词补全本场原句</span></div>
        <div class="eng-quiz-list">${analysis.quiz.map((q, i) => quizCardHtml('local', i, q)).join('')}</div>
      </div>` : ''}`;
  }

  function quizCardHtml(scope, i, q) {
    const ans = quizAnswers[`${scope}:${i}`];
    const answered = ans != null;
    const correct = answered && ans === q.answer;
    return `<div class="eng-quiz" data-quiz-scope="${scope}" data-quiz-i="${i}">
      <div class="eng-quiz-q">${i + 1}. ${esc(q.question)}</div>
      <div class="eng-quiz-opts">${q.options.map((opt, oi) => {
        let cls = '';
        if (answered) {
          if (oi === q.answer) cls = 'ok';
          else if (oi === ans) cls = 'bad';
        }
        return `<button class="eng-quiz-opt ${cls}" type="button" data-quiz-opt="${oi}" ${answered ? 'disabled' : ''}>${String.fromCharCode(65 + oi)}. ${esc(opt)}</button>`;
      }).join('')}</div>
      ${answered ? `<div class="eng-quiz-ex ${correct ? 'ok' : 'bad'}">${correct ? '回答正确。' : `正确答案：${String.fromCharCode(65 + q.answer)}. ${esc(q.options[q.answer])}。`}${q.explanation ? esc(q.explanation) : ''}</div>` : ''}
      ${q.timeMs != null ? `<button class="link-btn" type="button" data-eng-jump="${q.idx ?? 0}">${icon('play')} 跳到原句</button>` : ''}
    </div>`;
  }

  function bridgeHtml() {
    if (!analysis) return `<div class="eng-panel-card">${emptyState('这场演讲暂无逐句字幕', '切换一场带字幕的演讲即可查看英语表达桥。')}</div>`;
    const stages = analysis.bridge.stages || [];
    const values = analysis.bridge.values || [];
    const parts = analysis.bridge.structure?.parts || [];
    const speech = analysis.bridge.speech || {};
    return `<div class="eng-section-head">
        <div><h2>思维表达桥 · 认知结构 × 英语表达</h2><div class="sub">把「思维链路 / 价值模型 / 内容结构」翻译成可复用的英文表达动作与句式</div></div>
      </div>
      <div class="eng-panel-card">
        <div class="eng-card-head"><h3>${icon('route')} 思维链路 → 英语表达动作</h3><span class="muted small">每一阶段该用什么英文动作推进</span></div>
        <div class="eng-stage-grid">${stages.map((st, i) => `<div class="eng-stage-card">
          <div class="eng-stage-top"><span class="eng-stage-num">0${i + 1}</span><span class="pill accent-pill">${esc(st.functionLabel)}</span><button class="eng-line-time" type="button" data-eng-jump="${st.sentenceIdx}">${esc(st.time)}</button></div>
          <div class="eng-stage-name">${esc(st.stage)}${st.purpose ? ` <span>· ${esc(st.purpose)}</span>` : ''}</div>
          <div class="eng-stage-quote">“${esc(st.en)}”</div>
          ${st.zh ? `<div class="eng-stage-zh">${esc(st.zh)}</div>` : ''}
          <div class="eng-stage-foot"><span class="eng-eng-chip">${esc(st.keyPhrase || st.patternLabel)}</span><span class="eng-stage-tip">${esc(st.speakingTip)}</span></div>
        </div>`).join('')}</div>
      </div>
      <div class="eng-panel-card">
        <div class="eng-card-head"><h3>${icon('heart')} 价值模型 → 英语价值表达</h3><span class="muted small">从自我到环境：每层价值如何用英语说清楚</span></div>
        ${values.length ? `<div class="eng-value-grid">${values.map((v) => {
          const col = VALUE_COLORS[v.key] || '#5ac8fa';
          return `<div class="eng-value-card" style="--vc:${col}">
            <div class="eng-value-top"><span class="eng-value-dot"></span><b>${esc(v.name)}</b><span class="eng-value-en">${esc(v.short)}</span></div>
            ${v.essence ? `<div class="eng-value-essence">${esc(v.essence)}</div>` : ''}
            ${v.evidence ? `<button class="eng-value-ev" type="button" data-eng-jump="${v.evidence.idx}">
              <span class="eng-word-ctx-time">${esc(v.evidence.time)}</span>
              <span class="eng-value-en-quote">“${esc(v.evidence.en).slice(0, 190)}${v.evidence.en.length > 190 ? '…' : ''}”</span>
              ${v.evidence.zh ? `<span class="eng-value-zh">${esc(v.evidence.zh).slice(0, 110)}</span>` : ''}
            </button>` : ''}
            ${v.keywords?.length ? `<div class="chip-row">${v.keywords.map((k) => `<button class="chip small" type="button" data-eng-word-link="${esc(k)}">${esc(k)}</button>`).join('')}</div>` : ''}
            <div class="eng-value-frame"><span>${esc(v.frameLabel)}</span><code>${esc(v.frame)}</code><button class="eng-mini" type="button" data-eng-copy="${esc(v.frame)}" title="复制表达框架">${icon('copy')}</button></div>
          </div>`;
        }).join('')}</div>` : '<div class="empty-box">本场暂无价值模型数据，可在详情页生成价值模型后再回来查看。</div>'}
      </div>
      <div class="eng-two-col">
        <div class="eng-panel-card">
          <div class="eng-card-head"><h3>${icon('chart')} 语篇结构 · 时间分配</h3><span class="muted small">一场演讲如何分配时间与句子</span></div>
          <div class="eng-structure">${parts.map((p) => `<button class="eng-structure-row" type="button" data-eng-jump="${p.idx}">
            <div class="eng-structure-label"><b>${esc(p.stage)}</b><span>${esc(p.functionLabel)} · ${p.sentenceCount} 句</span></div>
            <div class="eng-structure-bar"><i style="width:${Math.max(6, p.pct)}%"></i></div>
            <span class="eng-structure-pct">${p.pct}%</span>
          </button>`).join('')}</div>
        </div>
        <div class="eng-panel-card">
          <div class="eng-card-head"><h3>${icon('mic')} 演讲模型 · 可迁移的英语修辞</h3><span class="muted small">${esc(speech.title || 'TED 演讲结构')}</span></div>
          ${speech.hook ? `<div class="eng-speech-hook"><span>Hook</span><p>${esc(speech.hook).slice(0, 260)}</p></div>` : ''}
          <div class="eng-rhet-list">${(speech.rhetoric || []).map((r) => `<div class="eng-rhet-item"><b>${esc(r.name)}</b>${r.example ? `<em>“${esc(r.example).slice(0, 140)}”</em>` : ''}${r.effect ? `<span>${esc(r.effect).slice(0, 160)}</span>` : ''}</div>`).join('') || '<div class="empty-box">本场暂无修辞模型数据。</div>'}</div>
          <div class="eng-speech-actions"><a class="btn sm ghost" href="#/talk/${encodeURIComponent(id)}?tab=model">${icon('mic')} 查看完整演讲模型</a><button class="btn sm ghost" type="button" data-eng-tab="create">${icon('wand')} 用结构写英文作品</button></div>
        </div>
      </div>`;
  }

  function aiHtml() {
    const localPlan = analysis?.studyPlan || [];
    const planHtml = localPlan.length ? `<div class="eng-panel-card">
        <div class="eng-card-head"><h3>${icon('compass')} 本地学习路径</h3><span class="muted small">不依赖 AI，立即可执行的四步</span></div>
        <div class="eng-study-plan">${localPlan.map((p) => `<div class="eng-plan-item">
          <span class="eng-plan-num">${esc(p.step)}</span>
          <div><b>${esc(p.title)}</b><p>${esc(p.desc)}</p></div>
          <button class="btn sm ghost" type="button" data-eng-plan="${esc(p.action || '')}" data-eng-jump="${p.idx ?? 0}">${esc(p.action || '查看')}</button>
        </div>`).join('')}</div>
      </div>` : '';
    if (staticMode) {
      return `<div class="eng-panel-card">
        <div class="eng-ai-empty">
          <div class="eyebrow">AI English Coach</div>
          <h3>AI 精读包与深度讲解需本地完整服务</h3>
          <p class="muted">当前为静态浏览版：本地词汇图谱、句式、思维表达桥、自测与英文创作模板已全部可用；把站点跑在本地服务（或桌面端）并登录配置 AI Key 后，可一键生成贴合本场的 AI 精读包（词汇深讲 / 逻辑表达桥 / 练习 / 计划）。</p>
          <div class="eng-ai-actions"><button class="btn ghost" type="button" data-eng-tab="lexicon">${icon('layers')} 先看词汇图谱</button><button class="btn ghost" type="button" data-eng-tab="create">${icon('wand')} 本地英文创作</button></div>
        </div>
      </div>${planHtml}`;
    }
    const isAI = aiPack && aiPack.engine === 'ai';
    let packHtml = '';
    if (aiWarn) packHtml += `<div class="warn-box" style="margin-bottom:12px">${esc(aiWarn)}</div>`;
    if (!aiPack) {
      packHtml += `<div class="eng-panel-card"><div class="eng-ai-empty">
        <div class="eyebrow">AI English Coach</div>
        <h3>让 AI 为这场演讲生成专属英语精读包</h3>
        <p class="muted">结合本场讲稿、思维链路与价值模型，生成：8–10 个词的深度讲解（音标 / 语境义 / 搭配 / 词族）、高价值词块、句式框架、逻辑表达桥、口语提示、写作框架、5 道练习与学习计划。结果按你的账号保存，刷新后仍在。</p>
        <div class="eng-ai-actions">
          <button class="btn accent" type="button" data-eng-ai-pack ${aiBusy ? 'disabled' : ''}>${icon('sparkles')} ${aiBusy ? 'AI 生成中…' : 'AI 生成英语精读包'}</button>
          ${!hasAIKey() ? `<button class="btn ghost" type="button" data-open-settings>${icon('user')} 配置 AI</button>` : ''}
        </div>
      </div></div>`;
    } else {
      const v = aiPack.vocab || [];
      const q = aiPack.quiz || [];
      packHtml += `<div class="eng-panel-card eng-ai-hero">
        <div class="eng-ai-head">
          <div><span class="badge ai">${icon('sparkles')} ${esc(aiPack.engineLabel || 'AI 英语精读包')}${aiPack.model ? ` · ${esc(aiPack.model)}` : ''}</span>
            ${aiPack.level ? `<span class="badge">${esc(aiPack.level)}</span>` : ''}
            <h2>${esc(aiPack.overview || 'AI 英语精读包')}</h2>
          </div>
          <div class="eng-ai-actions">
            <button class="btn sm ${isAI ? 'ghost' : 'accent'}" type="button" data-eng-ai-pack ${aiBusy ? 'disabled' : ''}>${icon('sparkles')} ${aiBusy ? '生成中…' : '重新生成 AI 精读包'}</button>
          </div>
        </div>
        ${aiPack.learningGoals?.length ? `<div class="eng-goals">${aiPack.learningGoals.map((g) => `<span class="eng-goal">${icon('check')} ${esc(g)}</span>`).join('')}</div>` : ''}
      </div>
      ${v.length ? `<div class="eng-panel-card">
        <div class="eng-card-head"><h3>${icon('layers')} 词汇深讲</h3><span class="muted small">音标 · 语境义 · 搭配 · 词族 · 例句</span></div>
        <div class="eng-ai-vocab-grid">${v.map((x) => `<div class="eng-ai-word">
          <div class="eng-ai-word-head"><b>${esc(x.word)}</b><span class="eng-phonetic">${esc(x.ipa || '')}</span>${x.pos ? `<span class="pill">${esc(x.pos)}</span>` : ''}<button class="eng-mini" type="button" data-eng-add-vocab="${esc(x.word)}" title="加入生词本">${icon('plus')}</button></div>
          ${x.meaningZh ? `<div class="eng-ai-meaning">${esc(x.meaningZh)}</div>` : ''}
          ${x.inContext ? `<div class="eng-ai-inc"><span>语境义</span>${esc(x.inContext)}</div>` : ''}
          ${x.collocations?.length ? `<div class="chip-row">${x.collocations.map((c) => `<button class="chip small" type="button" data-eng-copy="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
          ${x.wordFamily ? `<div class="eng-ai-family"><span>词族</span>${esc(x.wordFamily)}</div>` : ''}
          ${x.example ? `<div class="eng-ai-ex">“${esc(x.example)}”</div>` : ''}
        </div>`).join('')}</div>
      </div>` : ''}
      ${(aiPack.chunks?.length || aiPack.patterns?.length) ? `<div class="eng-two-col">
        ${aiPack.chunks?.length ? `<div class="eng-panel-card"><div class="eng-card-head"><h3>高价值词块</h3></div><div class="eng-chunk-list">${aiPack.chunks.map((c) => `<div class="eng-chunk-item"><div class="eng-chunk-top"><button class="eng-chunk-text" type="button" data-eng-copy="${esc(c.phrase)}">${esc(c.phrase)}</button></div>${c.meaningZh ? `<div class="eng-chunk-meaning">${esc(c.meaningZh)}</div>` : ''}${c.usage ? `<div class="eng-chunk-ex">${esc(c.usage)}</div>` : ''}${c.example ? `<div class="eng-chunk-ex">“${esc(c.example)}”</div>` : ''}</div>`).join('')}</div></div>` : ''}
        ${aiPack.patterns?.length ? `<div class="eng-panel-card"><div class="eng-card-head"><h3>句式框架</h3></div><div class="eng-pattern-list">${aiPack.patterns.map((p) => `<div class="eng-pattern-item"><div class="eng-pattern-top"><b>${esc(p.pattern)}</b>${p.function ? `<span class="pill">${esc(p.function)}</span>` : ''}</div>${p.meaningZh ? `<div class="eng-chunk-meaning">${esc(p.meaningZh)}</div>` : ''}${p.example ? `<div class="eng-chunk-ex">“${esc(p.example)}”</div>` : ''}</div>`).join('')}</div></div>` : ''}
      </div>` : ''}
      ${aiPack.logicBridge?.length ? `<div class="eng-panel-card">
        <div class="eng-card-head"><h3>${icon('route')} 逻辑与价值表达桥</h3><span class="muted small">AI 如何把认知结构转成英文表达动作</span></div>
        <div class="eng-ai-bridge-grid">${aiPack.logicBridge.map((b) => `<div class="eng-ai-bridge"><div class="eng-ai-bridge-top"><b>${esc(b.stage)}</b>${b.englishMove ? `<span>${esc(b.englishMove)}</span>` : ''}</div>${b.explanation ? `<p>${esc(b.explanation)}</p>` : ''}${b.usefulPhrases?.length ? `<div class="chip-row">${b.usefulPhrases.map((p) => `<button class="chip small" type="button" data-eng-copy="${esc(p)}">${esc(p)}</button>`).join('')}</div>` : ''}</div>`).join('')}</div>
      </div>` : ''}
      <div class="eng-two-col">
        ${aiPack.speakingTips?.length ? `<div class="eng-panel-card"><div class="eng-card-head"><h3>${icon('mic')} 口语 / 演讲提示</h3></div><ul class="eng-tip-list">${aiPack.speakingTips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
        ${aiPack.writingFrames?.length ? `<div class="eng-panel-card"><div class="eng-card-head"><h3>${icon('wand')} 写作框架</h3></div><div class="eng-ai-frames">${aiPack.writingFrames.map((f) => `<div class="eng-ai-frame"><div><b>${esc(f.name)}</b>${f.usage ? `<span>${esc(f.usage)}</span>` : ''}</div><code>${esc(f.frame)}</code><button class="eng-mini" type="button" data-eng-copy="${esc(f.frame)}" title="复制">${icon('copy')}</button></div>`).join('')}</div></div>` : ''}
      </div>
      ${q.length ? `<div class="eng-panel-card"><div class="eng-card-head"><h3>${icon('check')} AI 练习</h3><span class="muted small">5 道语境题，检验理解</span></div><div class="eng-quiz-list">${q.map((x, i) => quizCardHtml('ai', i, x)).join('')}</div></div>` : ''}
      ${aiPack.studyPlan?.length ? `<div class="eng-panel-card"><div class="eng-card-head"><h3>${icon('compass')} AI 学习计划</h3></div><ol class="eng-tip-list">${aiPack.studyPlan.map((t) => `<li>${esc(t)}</li>`).join('')}</ol></div>` : ''}`;
    }
    return `${packHtml}${planHtml}`;
  }

  function creationOptionsHtml() {
    const r = creation.result;
    if (!r) {
      return `<div class="eng-create-empty">
        <div class="eyebrow">English Creation</div>
        <h3>把本场结构变成你的英文作品</h3>
        <p class="muted">先用「生成本地范文」得到可编辑的英文结构稿，或用 AI 生成更完整的英文演讲稿 / 观点短文 / 摘要笔记 / 社交帖。生成结果可复制、下载并保存到「我的演讲稿」。</p>
        <div class="eng-material-box">
          <span class="muted small">本场可调用素材</span>
          <div class="chip-row">${(analysis?.chunks || []).slice(0, 6).map((c) => `<button class="chip small" type="button" data-eng-copy="${esc(c.text)}">${esc(c.text)}</button>`).join('')}${(analysis?.patterns || []).slice(0, 3).map((p) => `<button class="chip small" type="button" data-eng-copy="${esc(p.template)}">${esc(p.label)}</button>`).join('')}</div>
        </div>
      </div>`;
    }
    const isAI = r.engine === 'ai';
    return `${creation.warn ? `<div class="warn-box" style="margin-bottom:10px">${esc(creation.warn)}</div>` : ''}
      <div class="eng-create-doc">
        <div class="eng-create-doc-head">
          <div><span class="badge ${isAI ? 'ai' : 'local'}">${icon(isAI ? 'sparkles' : 'wand')} ${esc(r.engineLabel || (isAI ? 'AI 英文创作' : '本地英文结构模板'))}${r.model ? ` · ${esc(r.model)}` : ''}</span>
            <span class="badge">${esc(r.mode || creation.mode)}</span><span class="badge">${r.wordCount || 0} words</span>
            <h2>${esc(r.title || 'English Draft')}</h2>
            ${r.subtitle ? `<div class="muted small">${esc(r.subtitle)}</div>` : ''}
          </div>
          <div class="eng-create-actions">
            <button class="btn sm primary" type="button" data-eng-save-draft>${icon('book')} 保存草稿</button>
            <button class="btn sm ghost" type="button" data-eng-copy-doc>${icon('copy')} 复制 Markdown</button>
            <button class="btn sm ghost" type="button" data-eng-dl-doc>${icon('download')} 下载 .md</button>
          </div>
        </div>
        <div class="eng-md">${renderMd(String(r.markdown || '').replace(/^#\s+[^\n]+\n+/, ''))}</div>
        ${r.keyPhrases?.length ? `<div class="eng-sentence-sec"><h4>作品中的高价值表达</h4><div class="chip-row">${r.keyPhrases.map((p) => `<button class="chip small" type="button" data-eng-copy="${esc(p)}">${esc(p)}</button>`).join('')}</div></div>` : ''}
        ${r.vocabUsed?.length ? `<div class="eng-sentence-sec"><h4>运用的词汇</h4><div class="chip-row">${r.vocabUsed.map((v) => `<span class="chip small"><b>${esc(v.word)}</b>${v.meaningZh ? ` · ${esc(v.meaningZh)}` : ''}</span>`).join('')}</div></div>` : ''}
        ${r.followUp ? `<div class="eng-followup">${icon('compass')} <span>${esc(r.followUp)}</span></div>` : ''}
      </div>`;
  }

  function createHtml() {
    const modes = [['speech', '英文演讲稿'], ['essay', '英文观点短文'], ['summary', '英文摘要 / 笔记'], ['post', '英文社交帖']];
    const tones = ['Inspiring', 'Rational', 'Storytelling', 'Professional', 'Warm'];
    return `<div class="eng-section-head">
        <div><h2>英文创作室 · Write in English</h2><div class="sub">以本场讲稿的词汇、句式、思维链路与价值模型为素材，写出可发表、可演讲、可分享的英文作品</div></div>
      </div>
      <div class="eng-create-grid">
        <div class="eng-panel-card eng-create-form">
          <div class="eng-field"><label>作品类型</label><div class="eng-mode-grid">${modes.map(([k, l]) => `<button class="eng-mode-btn ${creation.mode === k ? 'on' : ''}" type="button" data-eng-create-mode="${k}">${l}</button>`).join('')}</div></div>
          <div class="eng-field"><label>主题 Topic</label><input id="engCreateTopic" type="text" value="${esc(creation.topic)}" placeholder="英文主题，例如 Why stories shape who we become"></div>
          <div class="eng-field"><label>受众 Audience</label><input id="engCreateAudience" type="text" value="${esc(creation.audience)}" placeholder="写给谁？"></div>
          <div class="eng-two-fields">
            <div class="eng-field"><label>语调 Tone</label><select id="engCreateTone">${tones.map((t) => `<option value="${t}"${creation.tone === t ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
            <div class="eng-field"><label>目标时长 / 篇幅</label><select id="engCreateDur">${[2, 3, 5, 8, 12].map((d) => `<option value="${d}"${Number(creation.durationMin) === d ? ' selected' : ''}>${d} 分钟（约 ${d * 135} 词）</option>`).join('')}</select></div>
          </div>
          <div class="eng-field"><label>参考演讲</label><div class="eng-ref-line">${icon('book')} <span>${esc(talkLabel)}</span><a href="#/talk/${encodeURIComponent(id)}?tab=model" class="link-btn">查看结构</a></div></div>
          <div class="eng-create-btns">
            <button class="btn ${'primary'}" type="button" data-eng-create-local ${creation.busy ? 'disabled' : ''}>${icon('wand')} ${creation.busy ? '创作中…' : '生成本地范文'}</button>
            ${staticMode ? '' : `<button class="btn accent" type="button" data-eng-create-ai ${creation.busy ? 'disabled' : ''}>${icon('sparkles')} ${hasAIKey() ? 'AI 生成英文作品' : 'AI 生成（先配置 AI）'}</button>`}
          </div>
          <div class="muted small">${staticMode ? '静态浏览版可用本地英文结构模板；AI 创作请在本地服务 / 桌面端登录并配置 AI。' : '本地模板立即可用；AI 生成将结合本场认知结构、关键词块与句式，产出更完整的英文作品（按账号保存）。'}</div>
        </div>
        <div class="eng-panel-card eng-create-out" id="engCreateOut">${creationOptionsHtml()}</div>
      </div>`;
  }

  function paintTab() {
    if (!panel) return;
    tabsEl.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b.dataset.engTab === activeTab);
      if (b.dataset.engTab === 'ai') {
        const label = b.textContent.replace(/\s*●\s*$/, '').trim();
        b.innerHTML = `${icon('sparkles')} AI 教练${aiPack ? ' <i class="eng-dot"></i>' : ''}`;
      }
    });
    if (dock) dock.hidden = activeTab !== 'read' || !analysis;
    if (activeTab === 'read') panel.innerHTML = readHtml();
    else if (activeTab === 'lexicon') panel.innerHTML = lexiconHtml();
    else if (activeTab === 'bridge') panel.innerHTML = bridgeHtml();
    else if (activeTab === 'ai') panel.innerHTML = aiHtml();
    else panel.innerHTML = createHtml();
    panel.style.animation = 'none';
    void panel.offsetWidth;
    panel.style.animation = '';
    applyLanguage(panel);
    try {
      history.replaceState(null, '', `#/english?talk=${encodeURIComponent(id)}${activeTab === 'read' ? '' : `&tab=${activeTab}`}`);
    } catch { /* ignore */ }
  }

  function setTab(tab) {
    if (!TABS.some(([k]) => k === tab)) return;
    if (tab !== 'read') safePause();
    activeTab = tab;
    paintTab();
  }

  function jumpToSentence(idx) {
    if (!analysis) return;
    idx = Math.max(0, Math.min(analysis.sentences.length - 1, Number(idx) || 0));
    activeTab = 'read';
    selectedWord = '';
    paintTab();
    setActiveSentence(idx, true, true);
    const row = root.querySelector(`.eng-line[data-eng-line="${idx}"]`);
    if (row) row.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  async function runAiPack() {
    if (aiBusy) return;
    if (!backendAvailable()) { toast('静态浏览版不支持 AI 英语精读包，请使用本地服务或桌面端', 2800); return; }
    if (!hasAIKey()) { openSettingsDialog(); toast('请先在「我的空间 → 偏好与 AI」配置 API Key', 3000); return; }
    aiBusy = true;
    aiWarn = '';
    paintTab();
    try {
      const res = await generateEnglishPack(id, true);
      if (res && res.ok && res.pack) {
        aiPack = res.pack;
        aiWarn = '';
        toast('AI 英语精读包已生成并保存', 2200);
      } else {
        aiWarn = `AI 生成失败：${(res && res.error) || '未知错误'}`;
        toast(aiWarn, 3600);
      }
    } catch (err) {
      aiWarn = `AI 生成失败：${err.message}`;
      toast(aiWarn, 3600);
    } finally {
      aiBusy = false;
      paintTab();
    }
  }

  function collectCreationForm() {
    const topicEl = root.querySelector('#engCreateTopic');
    if (topicEl) creation.topic = topicEl.value.trim();
    const audEl = root.querySelector('#engCreateAudience');
    if (audEl) creation.audience = audEl.value.trim();
    const toneEl = root.querySelector('#engCreateTone');
    if (toneEl) creation.tone = toneEl.value;
    const durEl = root.querySelector('#engCreateDur');
    if (durEl) creation.durationMin = Number(durEl.value) || 3;
  }

  function runLocalCreate() {
    collectCreationForm();
    if (!analysis) { toast('本场无逐句字幕，无法生成基于讲稿的范文', 2400); return; }
    creation.warn = '';
    creation.result = localEnglishCreation(analysis, insight || {}, {
      mode: creation.mode, topic: creation.topic || talk.title || 'A new idea worth spreading',
      audience: creation.audience, tone: creation.tone, durationMin: creation.durationMin,
      referenceId: id, referenceTitle: talk.title || '',
    });
    paintTab();
    toast('已生成本地英文范文', 1800);
    root.querySelector('#engCreateOut')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  async function runAiCreate() {
    collectCreationForm();
    if (!backendAvailable()) { toast('静态浏览版不支持 AI 英文创作', 2400); return; }
    if (!hasAIKey()) { openSettingsDialog(); toast('请先在「我的空间 → 偏好与 AI」配置 API Key', 3000); return; }
    if (creation.busy) return;
    creation.busy = true;
    creation.warn = '';
    paintTab();
    try {
      const res = await generateEnglishCreation({
        mode: creation.mode, topic: creation.topic || talk.title || 'A new idea worth spreading',
        audience: creation.audience, tone: creation.tone, durationMin: creation.durationMin,
        referenceId: id, referenceTitle: talk.title || '',
        chunks: (analysis?.chunks || []).slice(0, 8).map((c) => c.text),
        keyWords: (analysis?.lexicon || []).slice(0, 12).map((w) => w.word),
      });
      if (res && res.ok && res.doc) {
        creation.result = res.doc;
        creation.warn = '';
        toast('AI 英文作品已生成', 2000);
      } else {
        creation.warn = `AI 创作失败：${(res && res.error) || '未知错误'}`;
        if (!creation.result && analysis) {
          creation.result = localEnglishCreation(analysis, insight || {}, {
            mode: creation.mode, topic: creation.topic || talk.title, audience: creation.audience,
            tone: creation.tone, durationMin: creation.durationMin, referenceId: id, referenceTitle: talk.title || '',
          });
        }
        toast(creation.warn, 3600);
      }
    } catch (err) {
      creation.warn = `AI 创作失败：${err.message}`;
      if (!creation.result && analysis) {
        creation.result = localEnglishCreation(analysis, insight || {}, {
          mode: creation.mode, topic: creation.topic || talk.title, audience: creation.audience,
          tone: creation.tone, durationMin: creation.durationMin, referenceId: id, referenceTitle: talk.title || '',
        });
      }
      toast(creation.warn, 3600);
    } finally {
      creation.busy = false;
      paintTab();
      root.querySelector('#engCreateOut')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  }

  function toggleFav(idx) {
    const s = analysis?.sentences?.[idx];
    if (!s) return;
    const on = user.toggleFavSentence(id, s, titleText(talk));
    toast(on ? '已收藏本句' : '已取消收藏', 1500);
    const btn = root.querySelector(`.eng-line[data-eng-line="${idx}"] [data-eng-fav="${idx}"]`);
    if (btn) { btn.classList.toggle('on', on); btn.textContent = on ? '★' : '☆'; }
    const sc = root.querySelector('#engSentenceCard');
    if (sc && idx === selectedIdx) sc.innerHTML = sentenceDetailHtml(s);
  }

  function addVocab(word, meaningText = '') {
    const li = localWordInfo(analysis, word);
    const entry = li?.entry;
    let meaning = meaningText;
    if (!meaning) {
      meaning = entry ? `${entry.categoryLabel} · ${entry.level.label}${entry.collocations?.length ? `\n搭配：${entry.collocations.join(' / ')}` : ''}` : (li?.morph?.note || '');
    }
    user.addVocab(String(word || '').toLowerCase(), meaning, id, entry?.sentenceZh || '');
    toast(`已加入生词本：${String(word || '').toLowerCase()}`, 1800);
  }

  function updateTalkSuggestions(q) {
    const box = root.querySelector('#engTalkSug');
    if (!box) return;
    const query = String(q || '').trim().toLowerCase();
    if (!query) { box.hidden = true; box.innerHTML = ''; return; }
    const items = state.talks.filter((t) => {
      if (String(t.id) === id) return false;
      const hay = `${t.title || ''} ${t.titleZh || ''} ${t.speaker || ''} ${(t.topics || []).map(topicZh).join(' ')} ${t.id}`.toLowerCase();
      return hay.includes(query);
    }).slice(0, 8);
    if (!items.length) {
      box.hidden = false;
      box.innerHTML = '<div class="eng-sug-empty">没有找到匹配的演讲</div>';
      return;
    }
    box.hidden = false;
    box.innerHTML = items.map((t) => `<button class="eng-sug-item" type="button" data-eng-pick="${esc(t.id)}">
      ${t.slug ? `<img src="${thumbUrl(t.slug, 160, 90)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
      <span class="eng-sug-text"><b>${esc(t.titleZh || t.title || '')}</b><em>${esc(t.title || '')}</em><small>${esc(t.speaker || 'TED')} · ${fmtDuration(t.durationMs)}</small></span>
    </button>`).join('');
  }

  // ---------- 事件委托（AbortController：路由切换时移除监听，避免重复绑定导致 play/pause 互相打断） ----------
  const rootAbort = new AbortController();
  window.addEventListener('pagehide', () => safePause(), { signal: rootAbort.signal });
  root.addEventListener('click', async (e) => {
    const tabBtn = e.target.closest('[data-eng-tab]');
    if (tabBtn) { e.preventDefault(); setTab(tabBtn.dataset.engTab); if (tabBtn.dataset.engTab === 'read' || tabBtn.dataset.engTab === 'ai' || tabBtn.dataset.engTab === 'create') window.scrollTo({ top: root.querySelector('.eng-tabs-bar')?.getBoundingClientRect().top + window.scrollY - 78 || 0, behavior: 'smooth' }); return; }
    const pick = e.target.closest('[data-eng-pick]');
    if (pick) {
      location.hash = `#/english?talk=${encodeURIComponent(pick.dataset.engPick)}${activeTab !== 'read' ? `&tab=${activeTab}` : ''}`;
      return;
    }
    if (e.target.closest('[data-eng-focus-search]')) { root.querySelector('#engTalkSearch')?.focus(); return; }
    if (e.target.closest('[data-open-settings]')) { openSettingsDialog(); return; }

    // 播放相关
    const stepBtn = e.target.closest('[data-eng-step]');
    if (stepBtn) { e.preventDefault(); setActiveSentence(selectedIdx + Number(stepBtn.dataset.engStep), true, true); return; }
    if (e.target.closest('#engPlay')) { e.preventDefault(); toggleEngPlay(); return; }
    const seekBtn = e.target.closest('[data-eng-seek]');
    if (seekBtn) {
      e.preventDefault(); e.stopPropagation();
      const ms = Number(seekBtn.dataset.engSeek) || 0;
      if (seekBtn.dataset.engPlay) seekTo(ms, true); else seekTo(ms, false);
      return;
    }
    const jumpBtn = e.target.closest('[data-eng-jump]');
    if (jumpBtn) { e.preventDefault(); jumpToSentence(Number(jumpBtn.dataset.engJump)); return; }

    // 句子与单词
    const favBtn = e.target.closest('[data-eng-fav]');
    if (favBtn) { e.preventDefault(); e.stopPropagation(); toggleFav(Number(favBtn.dataset.engFav)); return; }
    const wordLink = e.target.closest('[data-eng-word-link]');
    if (wordLink) { e.preventDefault(); openWordInspector(wordLink.dataset.engWordLink); return; }
    const ew = e.target.closest('[data-eng-word]');
    if (ew) { e.preventDefault(); e.stopPropagation(); openWordInspector(ew.dataset.engWord); return; }
    if (e.target.closest('[data-eng-word-close]')) { selectedWord = ''; wordReq++; dictState = { loading: false, data: null, error: '', candidates: [] }; paintInspector(); return; }
    const line = e.target.closest('.eng-line');
    if (line) {
      const idx = Number(line.dataset.engLine);
      setActiveSentence(idx, true, false);
      return;
    }
    if (e.target.closest('[data-eng-toggle-zh]')) { showZh = !showZh; paintTab(); return; }
    if (e.target.closest('[data-eng-toggle-key]')) { onlyKey = !onlyKey; paintTab(); return; }

    // 查词/生词/复制
    const addV = e.target.closest('[data-eng-add-vocab]');
    if (addV) {
      e.preventDefault();
      const w = addV.dataset.engAddVocab;
      const dictWord = dictState.data && String(dictState.data.word || '').toLowerCase() === w.toLowerCase() ? dictState.data : null;
      const meaning = dictWord?.defs?.length ? dictWord.defs.slice(0, 2).map((x) => `[${x.pos}] ${x.def}`).join('\n') : '';
      addVocab(w, meaning);
      return;
    }
    const copyBtn = e.target.closest('[data-eng-copy]');
    if (copyBtn) {
      e.preventDefault();
      const txt = copyBtn.dataset.engCopy || '';
      navigator.clipboard?.writeText(txt).then(() => toast('已复制', 1500), () => toast('复制失败', 1500));
      return;
    }
    const chunkBtn = e.target.closest('[data-eng-chunk]');
    if (chunkBtn) {
      e.preventDefault();
      const txt = chunkBtn.dataset.engChunk || '';
      const hit = (analysis?.chunks || []).find((c) => c.text === txt) || (analysis?.lexicon || []).find((w) => w.collocations?.includes(txt));
      if (hit) jumpToSentence(hit.idx ?? hit.sentenceIdx);
      else { navigator.clipboard?.writeText(txt).then(() => toast(`已复制短语：${txt}`, 1600), () => {}); }
      return;
    }
    const sayBtn = e.target.closest('[data-eng-say]');
    if (sayBtn) { new Audio(sayBtn.dataset.engSay).play().catch(() => {}); return; }

    // 词汇图谱筛选/更多
    const lexCat = e.target.closest('[data-eng-lex-cat]');
    if (lexCat) { lexFilter = lexCat.dataset.engLexCat; lexLimit = 36; paintTab(); return; }
    if (e.target.closest('[data-eng-lex-more]')) {
      lexLimit += 36;
      const listEl = root.querySelector('#engLexList');
      if (listEl) listEl.innerHTML = lexListHtml();
      return;
    }
    // 自测
    const quizOpt = e.target.closest('[data-quiz-opt]');
    if (quizOpt) {
      const box = quizOpt.closest('.eng-quiz');
      if (!box) return;
      const scope = box.dataset.quizScope;
      const qi = Number(box.dataset.quizI);
      const oi = Number(quizOpt.dataset.quizOpt);
      quizAnswers[`${scope}:${qi}`] = oi;
      const q = scope === 'ai' ? aiPack?.quiz?.[qi] : analysis?.quiz?.[qi];
      if (q) box.outerHTML = quizCardHtml(scope, qi, q);
      return;
    }
    // AI 精读包
    if (e.target.closest('[data-eng-ai-pack]')) { e.preventDefault(); await runAiPack(); return; }

    // 创作
    const modeBtn = e.target.closest('[data-eng-create-mode]');
    if (modeBtn) { collectCreationForm(); creation.mode = modeBtn.dataset.engCreateMode; paintTab(); return; }
    if (e.target.closest('[data-eng-create-local]')) { e.preventDefault(); runLocalCreate(); return; }
    if (e.target.closest('[data-eng-create-ai]')) { e.preventDefault(); await runAiCreate(); return; }
    if (e.target.closest('[data-eng-copy-doc]')) {
      e.preventDefault();
      navigator.clipboard?.writeText(creation.result?.markdown || '').then(() => toast('已复制 Markdown 文稿', 1600), () => toast('复制失败', 1600));
      return;
    }
    if (e.target.closest('[data-eng-dl-doc]')) {
      e.preventDefault();
      const doc = creation.result;
      if (!doc) return;
      const blob = new Blob([doc.markdown || ''], { type: 'text/markdown;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${(doc.title || 'english-draft').replace(/[\\/:*?"<>|]/g, '_')}.md`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1800);
      toast('已下载 Markdown 文件', 1600);
      return;
    }
    if (e.target.closest('[data-eng-save-draft]')) {
      e.preventDefault();
      const doc = creation.result;
      if (!doc) return;
      user.saveDraft({
        title: doc.title, topic: doc.topic || doc.title, goal: doc.mode || 'english',
        audience: doc.audience || creation.audience, durationMin: doc.durationMin || creation.durationMin,
        tone: doc.tone || creation.tone, language: 'en', referenceId: id,
        engine: doc.engine, engineLabel: doc.engineLabel,
        speech: { markdown: doc.markdown, title: doc.title, engine: doc.engine, engineLabel: doc.engineLabel, mode: doc.mode },
      });
      toast('已保存到「我的演讲稿」', 1800);
      return;
    }
  }, { signal: rootAbort.signal });

  root.addEventListener('input', (e) => {
    if (e.target.id === 'engTalkSearch') { updateTalkSuggestions(e.target.value); return; }
    if (e.target.id === 'engLineSearch') {
      lineSearch = e.target.value.trim();
      const list = filterSentences();
      const linesEl = root.querySelector('#engLines');
      if (linesEl) linesEl.innerHTML = list.length ? list.map((s) => lineHtml(s)).join('') : `<div class="empty-box">没有匹配的句子，试试其他关键词。</div>`;
      const cnt = root.querySelector('#engLineCount');
      if (cnt) cnt.textContent = lineSearch || onlyKey ? `匹配 ${list.length} / ${analysis.sentences.length} 句` : `${analysis.sentences.length} 句`;
      return;
    }
    if (e.target.id === 'engLexSearch') {
      lexQuery = e.target.value.trim();
      lexLimit = 36;
      const listEl = root.querySelector('#engLexList');
      if (listEl) listEl.innerHTML = lexListHtml();
      return;
    }
    if (e.target.id === 'engCreateTopic') { creation.topic = e.target.value; return; }
    if (e.target.id === 'engCreateAudience') { creation.audience = e.target.value; return; }
  }, { signal: rootAbort.signal });
  root.addEventListener('change', (e) => {
    if (e.target.id === 'engCreateTone') creation.tone = e.target.value;
    if (e.target.id === 'engCreateDur') creation.durationMin = Number(e.target.value) || 3;
  }, { signal: rootAbort.signal });
  root.addEventListener('focusin', (e) => {
    if (e.target.id === 'engTalkSearch') updateTalkSuggestions(e.target.value);
  }, { signal: rootAbort.signal });
  root.addEventListener('focusout', (e) => {
    if (e.target.id === 'engTalkSearch') setTimeout(() => { const box = root.querySelector('#engTalkSug'); if (box) box.hidden = true; }, 180);
  }, { signal: rootAbort.signal });

  // 初始渲染 & 尝试恢复已保存 AI 精读包
  if (analysis) setActiveSentence(selectedIdx, false);
  paintTab();
  applyLanguage(root);
  if (backendAvailable() && analysis) {
    fetchEnglishPack(id).then((res) => {
      if (cleaned || !res || !res.pack) return;
      aiPack = res.pack;
      if (activeTab === 'ai') paintTab();
      else {
        const btn = root.querySelector('#engTabs button[data-eng-tab="ai"]');
        if (btn) btn.innerHTML = `${icon('sparkles')} AI 教练 <i class="eng-dot"></i>`;
      }
    }).catch(() => {});
  }

  return function cleanup() {
    cleaned = true;
    try { rootAbort.abort(); } catch { /* ignore */ }
    safePause();
    try { if (hls) hls.destroy(); } catch { /* ignore */ }
    hls = null;
    try {
      if (engVideo) {
        engVideo.removeAttribute('src');
        engVideo.load();
      }
    } catch { /* ignore */ }
    engVideo = null;
  };
}
