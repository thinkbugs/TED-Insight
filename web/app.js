import {
  findSentenceIndex, findUnitIndex, wordAt, nearestWordIndex, formatTime,
  cps, cpsLevel, searchSentences, tokenize, headword, talkDuration,
  talksInCategory, talksInTopic, relatedTalks, fallbackRelated, filterTalks,
} from './engine.js';

const LS = {
  settings: 'ted.settings', vocab: 'ted.vocab', notes: 'ted.notes',
  progress: 'ted.progress', favorites: 'ted.favorites',
};

const DEFAULT_SETTINGS = {
  zhSize: 28, enSize: 18, pos: 'bottom', maxChars: 32,
  karaoke: true, dim: true, autoPause: false, mode: 'both', speed: 1,
  aiBase: 'https://api.openai.com/v1', aiKey: '', aiModel: 'gpt-4o-mini',
};

const state = {
  settings: { ...DEFAULT_SETTINGS },
  index: { talks: [] },           // 已入库
  catalog: { talks: [], topics: [] }, // 全站 7767
  categories: [],
  topicTalks: {},
  bySlug: new Map(),              // slug → 已入库的 id
  catTalks: new Map(),            // slug → 目录 talk
  talk: null,                     // 当前播放的 talk（完整 JSON）
  sentences: [],
  cur: -1, curUnit: -1, curWord: -1,
  libMode: 'ingested',
  catFilter: { category: '', topic: '' },
  catRenderCount: 40,
  loopSentence: false, ab: null, abStage: 0,
  autoplayRelated: false,
  vocab: [], favorites: [], notes: {}, progress: {},
  lastRelated: [],
  mediaMode: 'none',              // none | local-video | local-audio | hls | native-hls
  previewTalk: null,
};

const $ = (id) => document.getElementById(id);
const el = {};
let audio = null;
let hls = null;

/* ------------------------------------------------------------ 工具 */
function toast(msg, ms = 2600) {
  const t = $('toast'); if (!t) return;
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, ms);
}
function loadJSON(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
  catch { return fallback; }
}
function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 隐私模式忽略 */ }
}
async function getJSON(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}
function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/* ------------------------------------------------------------ 启动 */
export async function init() {
  state.settings = { ...DEFAULT_SETTINGS, ...loadJSON(LS.settings, {}) };
  state.vocab = loadJSON(LS.vocab, []);
  state.favorites = loadJSON(LS.favorites, []);
  state.notes = loadJSON(LS.notes, {});
  state.progress = loadJSON(LS.progress, {});

  audio = $('video');
  applySettingsToDom();
  bindEvents();

  // 数据并行加载；目录文件很大（2.4MB）但不阻塞播放
  const jobs = [
    getJSON('../data/index.json').then(d => { state.index = d; }).catch(() => {}),
    getJSON('../data/catalog/catalog.json').then(d => { state.catalog = d; }).catch(() => {}),
    getJSON('../data/catalog/category-tree.json').then(d => { state.categories = d.categories || []; }).catch(() => {}),
    getJSON('../data/catalog/topic-talks.json').then(d => { state.topicTalks = d || {}; }).catch(() => {}),
  ];
  await Promise.all(jobs);

  for (const t of (state.index.talks || [])) {
    if (t.slug) state.bySlug.set(t.slug, t.id);
  }
  for (const t of (state.catalog.talks || [])) state.catTalks.set(t.slug, t);

  renderIngested();
  renderCategorySelect();
  renderCatalogList();
  updateCatalogCounts();
  routeFromHash();
  window.__ted = { state, openTalk, openCatalogTalk, renderRelated, applySettingsToDom };
}

/* ------------------------------------------------------------ 已入库列表 */
function renderIngested() {
  const ul = $('libList'); if (!ul) return;
  const talks = state.index.talks || [];
  $('ingestedInfo').textContent = talks.length
    ? `已入库 ${talks.length} 场（可播放）`
    : '还没有入库的演讲。用命令行 `python -m pipeline.cli build <slug>` 入库（视频在线播放）。';
  const mediaPill = t => {
    if (t.youtubeId) return '<span class="pill ok">YouTube</span>';
    if (/\.mp4(\?|$)/.test(t.media || '')) return '<span class="pill ok">视频</span>';
    if (t.media) return '<span class="pill">音频</span>';
    return (t.streamUrl || /^\d+$/.test(String(t.id || ''))) ? '<span class="pill ok">在线视频</span>' : '';
  };
  ul.innerHTML = talks.map(t => `
    <li class="talk-item${state.talk && state.talk.id === t.id ? ' playing' : ''}" data-id="${esc(t.id)}">
      <div class="t">${esc(t.titleZh || t.title)}</div>
      <div class="m">
        <span>${esc(t.speaker || '')}</span>
        <span>${formatTime(t.durationMs)}</span>
        <span class="pill ok">中文 ${Math.round((t.coverage || 0) * 100)}%</span>
        ${mediaPill(t)}
      </div>
    </li>`).join('');
  ul.querySelectorAll('.talk-item').forEach(li => {
    li.addEventListener('click', () => openTalk(li.dataset.id));
  });
}

/* ------------------------------------------------------------ 分类浏览 */
function renderCategorySelect() {
  const sel = $('catSelect'); if (!sel) return;
  const total = (state.catalog.talks || []).length || 0;
  const opts = [`<option value="">全部（${total} 场）</option>`]
    .concat(state.categories.map((c, i) =>
      `<option value="${i}">${esc(c.nameZh || c.name)} · ${esc(c.name)}</option>`));
  sel.innerHTML = opts.join('');
  sel.value = state.catFilter.category || '';
}

function currentCatalogTalks() {
  const all = state.catalog.talks || [];
  const f = state.catFilter;
  if (f.topic) return talksInTopic(f.topic, state.topicTalks, all);
  if (f.category !== '' && f.category !== undefined && state.categories[+f.category]) {
    const cat = state.categories[+f.category];
    const list = talksInCategory(cat, state.topicTalks, all);
    if (list.length) return list;
    // 该分类还没抓到归属 → 用目录顺序兜底，并给出提示
    return all;
  }
  return all;
}

function renderCatalogList() {
  const ul = $('catalogList'); if (!ul) return;
  const all = state.catalog.talks || [];
  if (!all.length) { ul.innerHTML = '<li class="muted small">目录文件未加载（data/catalog/catalog.json）</li>'; return; }
  const q = ($('search').value || '').trim();
  let list = currentCatalogTalks();
  if (q) list = filterTalks(list, { query: q });
  $('catCount').textContent = `命中 ${list.length} / 全站 ${all.length}`;

  const n = Math.min(state.catRenderCount, list.length);
  ul.innerHTML = list.slice(0, n).map(t => {
    const id = state.bySlug.get(t.slug);
    return `<li class="talk-item" data-slug="${esc(t.slug)}">
      <div class="t">${esc(t.title)}</div>
      <div class="m">
        <span>${esc(t.speaker || '')}</span>
        <span>${esc(t.duration || '')}</span>
        ${id ? '<span class="pill ok">已入库</span>' : '<span class="pill no">未入库</span>'}
      </div>
    </li>`;
  }).join('') || '<li class="muted small">没有匹配的演讲</li>';
  ul.querySelectorAll('.talk-item').forEach(li => {
    li.addEventListener('click', () => openCatalogTalk(li.dataset.slug));
  });
  $('btnMoreCatalog').hidden = n >= list.length;
  if (n < list.length) $('btnMoreCatalog').textContent = `加载更多（还有 ${list.length - n} 场）`;
}

function renderCategoryChips() {
  const box = $('catSubs'); if (!box) return;
  const f = state.catFilter;
  const cat = f.category === '' ? null : state.categories[+f.category];
  if (!cat) { box.innerHTML = ''; $('catInfo').textContent = ''; return; }
  const subs = cat.subs || [];
  box.innerHTML = [`<span class="chip${f.topic ? '' : ' on'}" data-topic="">全部子主题</span>`]
    .concat(subs.map(s => {
      const cnt = (state.topicTalks[s.slug] || []).length;
      return `<span class="chip${f.topic === s.slug ? ' on' : ''}" data-topic="${esc(s.slug)}">${esc(s.name)}${cnt ? ` · ${cnt}` : ''}</span>`;
    })).join('');
  box.querySelectorAll('.chip').forEach(c => c.addEventListener('click', () => {
    state.catFilter.topic = c.dataset.topic;
    state.catRenderCount = 40;
    renderCategoryChips(); renderCatalogList();
  }));
  void subs;
}

function updateCatalogCounts() {
  const f = state.catFilter;
  if (f.category === '' || f.category === undefined) { $('catInfo').textContent = ''; return; }
  const cat = state.categories[+f.category];
  const n = talksInCategory(cat, state.topicTalks, state.catalog.talks || []).length;
  $('catInfo').textContent = n
    ? `${cat.nameZh || cat.name}：已归属 ${n} 场（子主题 ${cat.subs.length} 个）`
    : `${cat.nameZh || cat.name}：子主题 ${cat.subs.length} 个，归属数据未抓到（显示全站顺序，可按子主题在线筛选）`;
}

/* ------------------------------------------------------------ 媒体源（本地优先，否则在线 HLS） */
function streamUrlOf(talk) {
  if (!talk) return '';
  if (talk.streamUrl) return talk.streamUrl;
  const id = String(talk.id || '');
  return /^\d+$/.test(id) ? `https://hls.ted.com/talks/${id}.m3u8` : '';
}
function destroyHls() {
  if (hls) { try { hls.destroy(); } catch { /* 忽略 */ } hls = null; }
}
function attachMedia(talk) {
  destroyHls();
  audio.pause();
  const ytFrame = $('ytFrame');
  if (ytFrame) { ytFrame.hidden = true; ytFrame.removeAttribute('src'); }
  audio.hidden = false;
  const local = talk.media ? `../${talk.media}` : '';
  if (local) {
    audio.src = local;
    audio.load();
    state.mediaMode = /\.mp4(\?|$)/.test(talk.media) ? 'local-video' : 'local-audio';
    $('player').classList.toggle('has-video', state.mediaMode === 'local-video');
    return state.mediaMode;
  }
  if (talk.youtubeId) {
    audio.removeAttribute('src');
    audio.load();
    audio.hidden = true;
    if (ytFrame) {
      ytFrame.src = `https://www.youtube.com/embed/${encodeURIComponent(talk.youtubeId)}?rel=0&modestbranding=1`;
      ytFrame.hidden = false;
    }
    $('player').classList.add('has-video');
    state.mediaMode = 'youtube';
    return state.mediaMode;
  }
  const remote = streamUrlOf(talk);
  if (remote) {
    audio.removeAttribute('src');
    audio.load();
    $('player').classList.add('has-video');
    if (window.Hls && window.Hls.isSupported()) {
      hls = new window.Hls({ capLevelToPlayerSize: true, maxBufferLength: 30 });
      hls.loadSource(remote);
      hls.attachMedia(audio);
      hls.on(window.Hls.Events.ERROR, (_evt, data) => {
        if (!data || !data.fatal || !hls) return;
        if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) { hls.startLoad(); return; }
        if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) { hls.recoverMediaError(); return; }
        toast(`在线视频加载失败：${data.details || ''}`, 3600);
      });
      state.mediaMode = 'hls';
      return state.mediaMode;
    }
    if (audio.canPlayType('application/vnd.apple.mpegurl')) {
      audio.src = remote;
      audio.load();
      state.mediaMode = 'native-hls';
      return state.mediaMode;
    }
  }
  audio.removeAttribute('src');
  audio.load();
  $('player').classList.remove('has-video');
  state.mediaMode = 'none';
  return state.mediaMode;
}

/* ------------------------------------------------------------ 打开演讲 */
function setActiveRow(idx) {
  const rows = $('transcript').children;
  if (state.cur >= 0 && rows[state.cur]) rows[state.cur].classList.remove('active');
  if (idx >= 0 && rows[idx]) {
    rows[idx].classList.add('active');
    if ($('followToggle').checked) {
      rows[idx].scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }
}

async function openTalk(id, startSeconds) {
  try {
    const talk = await getJSON(`../data/talks/${id}.json`);
    state.talk = talk;
    state.sentences = talk.sentences || [];
    state.cur = -1; state.curUnit = -1; state.curWord = -1;
    state.ab = null; state.abStage = 0;

    $('btnOnlinePlay').hidden = true;
    state.previewTalk = null;
    $('stageHint').hidden = true;
    $('talkTitle').textContent = talk.titleZh ? `${talk.titleZh}` : talk.title;
    const parts = [talk.titleZh ? talk.title : '', talk.speaker, talk.event, talk.year,
      talk.zhMeta && talk.zhMeta.note ? talk.zhMeta.note : ''].filter(Boolean);
    $('talkMeta').textContent = parts.join(' · ');
    renderTopicChips(talk);
    renderTranscript();
    renderRelated(talk);

    const mode = attachMedia(talk);
    audio.playbackRate = Number(state.settings.speed) || 1;
    $('btnPlay').textContent = '▶';
    if (mode === 'none') {
      $('stageHint').hidden = false;
      $('stageHint').querySelector('.hint-title').textContent = '这场没有可播放的媒体';
      $('stageHint').querySelector('.hint-sub').textContent =
        `在线地址不可用；终端可补本地媒体： python -m pipeline.cli build ${talk.slug || talk.id} --video`;
    }

    const resume = state.progress[id];
    const startAt = startSeconds != null ? startSeconds : resume || 0;
    if (startAt > 1) {
      audio.addEventListener('loadedmetadata', function once() {
        audio.currentTime = startAt; audio.removeEventListener('loadedmetadata', once);
      });
    }
    location.hash = `#/t/${id}` + (startSeconds ? `?t=${Math.round(startSeconds)}` : '');
    renderIngested();
    toast(`已打开：${talk.title}`, 1600);
  } catch (e) {
    toast(`打开失败：${e.message}`);
  }
}

async function openCatalogTalk(slug) {
  const id = state.bySlug.get(slug);
  if (id) return openTalk(id);
  const meta = state.catTalks.get(slug);
  if (!meta) return;
  // 未入库：给出元数据 + 一键入库命令 + 关联；有数字 id 可直接在线播放（无字幕）
  $('stageHint').hidden = false;
  $('talkTitle').textContent = meta.title;
  $('talkMeta').textContent = `${meta.speaker || ''} · ${meta.duration || ''} · 尚未入库（无字幕）`;
  renderTopicChips(meta);
  $('stageHint').querySelector('.hint-title').textContent = '这场还没入库';
  $('stageHint').querySelector('.hint-sub').textContent =
    `终端里跑一句入库字幕（视频走在线 HLS，不占本地空间）： python -m pipeline.cli build ${slug}`;
  const canStream = /^\d+$/.test(String(meta.id || ''));
  $('btnOnlinePlay').hidden = !canStream;
  state.previewTalk = canStream ? meta : null;
  renderRelated(meta);
  toast(canStream ? '未入库：可直接在线播放视频（无字幕），build 后解锁逐句字幕'
    : '未入库：命令行 build 该 slug 后即可播放', 3600);
}

function playCatalogStream(meta) {
  if (!meta || !/^\d+$/.test(String(meta.id || ''))) return;
  destroyHls();
  const talk = {
    id: String(meta.id), slug: meta.slug, title: meta.title, titleZh: '',
    speaker: meta.speaker || '', event: '', year: '',
    topics: meta.topics || [], durationMs: meta.durationMs || 0,
    streamUrl: `https://hls.ted.com/talks/${meta.id}.m3u8`,
    media: '', mediaType: '', sentences: [],
  };
  state.talk = talk;
  state.sentences = [];
  state.cur = -1; state.curUnit = -1; state.curWord = -1;
  state.ab = null; state.abStage = 0;
  $('stageHint').hidden = true;
  $('talkTitle').textContent = talk.title;
  $('talkMeta').textContent = [talk.speaker, meta.duration, '在线预览（未入库，暂无逐句字幕）'].filter(Boolean).join(' · ');
  renderTopicChips(talk);
  renderTranscript();
  renderRelated(talk);
  const mode = attachMedia(talk);
  audio.playbackRate = Number(state.settings.speed) || 1;
  $('btnPlay').textContent = '▶';
  if (mode === 'none') { toast('当前浏览器不支持在线 HLS 播放', 3200); return; }
  renderIngested();
  audio.play().catch(() => {});
  toast('在线播放（未入库，暂无字幕）', 1800);
}

function renderTopicChips(obj) {
  const box = $('talkTopics'); if (!box) return;
  const topics = obj.topics || [];
  if (!topics.length) { box.innerHTML = ''; return; }
  box.innerHTML = topics.slice(0, 10).map(t => `<span class="chip small">${esc(t.replace(/\+/g, ' '))}</span>`).join('');
}

/* ------------------------------------------------------------ 右侧关联 */
function renderRelated(talk) {
  const catTalks = state.catalog.talks || [];
  let rel = relatedTalks(talk, catTalks, { limit: 12 });
  let byTopic = true;
  if (!rel.length) { rel = fallbackRelated(talk, catTalks, { limit: 10 }); byTopic = false; }
  state.lastRelated = rel;
  fillRelated($('relatedList'), rel);
  const hintEl = $('relatedHint');
  if (hintEl) {
    hintEl.textContent = byTopic
      ? '按「共同主题」排序的关联演讲，点一下直接接着听。'
      : '该演讲没有主题标签 → 用「同讲者 + 邻近顺序」兜底。';
  }
  const same = catTalks.filter(t => t.speaker && t.speaker === talk.speaker && t.slug !== talk.slug).slice(0, 12);
  fillRelated($('sameSpeakerList'), same);
  if ($('autoplayRelated') && talk.autoplay) $('autoplayRelated').checked = true;
}
function fillRelated(ul, list) {
  if (!ul) return;
  ul.innerHTML = list.map(t => {
    const id = state.bySlug.get(t.slug);
    return `<li class="talk-item" data-slug="${esc(t.slug)}">
      <div class="t">${esc(t.title)}</div>
      <div class="m"><span>${esc(t.speaker || '')}</span><span>${esc(t.duration || '')}</span>
      ${id ? '<span class="pill ok">可播</span>' : '<span class="pill no">未入库</span>'}</div>
    </li>`;
  }).join('') || '<li class="muted small">暂无</li>';
  ul.querySelectorAll('.talk-item').forEach(li => li.addEventListener('click', () => openCatalogTalk(li.dataset.slug)));
}

/* ------------------------------------------------------------ 字幕渲染 */
function renderTranscript() {
  const box = $('transcript'); if (!box) return;
  if (!state.sentences.length) {
    const msg = state.talk && state.talk.youtubeId
      ? '这场是 YouTube 外链视频，暂无 TED 逐句字幕。'
      : '这场没有逐句字幕，仅在线播放视频。';
    box.innerHTML = `<div class="muted small">${msg}</div>`;
    return;
  }
  box.innerHTML = state.sentences.map((s, i) => `
    <div class="t-row${isMarked(s) ? ' marked' : ''}" data-idx="${i}">
      <div class="t-time">${formatTime(s.startMs)}</div>
      <div>
        <div class="t-zh">${esc(s.zh || '')}</div>
        <div class="t-en">${esc(s.en || '')}</div>
      </div>
    </div>`).join('');
  box.querySelectorAll('.t-row').forEach(r => r.addEventListener('click', () => {
    seekTo(state.sentences[+r.dataset.idx].startMs);
  }));
}

function isMarked(s) {
  return state.favorites.some(f => f.talkId === (state.talk && state.talk.id) && f.startMs === s.startMs);
}

function renderSubtitle(idx, ms) {
  const s = state.sentences[idx]; if (!s) return;
  const zh = $('subZh'), en = $('subEn');
  // 中文按 unit 逐块高亮
  if (s.units && s.units.length) {
    const ui = findUnitIndex(s, ms);
    state.curUnit = ui;
    zh.innerHTML = s.units.map((u, i) =>
      `<span class="u${i === ui ? ' on' : (i < ui ? ' done' : '')}">${esc(u.zh)}</span>`).join('');
  } else {
    zh.textContent = s.zh || '';
  }
  // 英文按 word 逐词高亮
  const ws = s.words || [];
  const wi = wordAt(s, ms);
  state.curWord = wi;
  en.innerHTML = ws.length
    ? ws.map((w, i) => `<span class="w${i === wi ? ' on' : ''}">${esc(w.w)}</span>`).join(' ')
    : esc(s.en || '');

  const badge = $('cpsBadge'); if (badge) {
    const c = cps(s.zh || s.en, s.endMs - s.startMs);
    const lv = cpsLevel(c);
    badge.textContent = `${c.toFixed(1)} 字/秒`;
    badge.className = 'badge' + (lv ? ` lv${lv}` : '');
  }
}

/* ------------------------------------------------------------ 时钟 */
function tick() {
  if (!state.talk) return;
  if (state.mediaMode === 'youtube') {
    const dur = talkDuration(state.talk);
    $('timeLabel').textContent = `0:00 / ${formatTime(dur)}`;
    $('seek').value = '0';
    return;
  }
  const ms = Math.round(audio.currentTime * 1000);
  const dur = talkDuration(state.talk);
  $('timeLabel').textContent = `${formatTime(ms)} / ${formatTime(dur)}`;
  if (dur) $('seek').value = String(Math.min(1000, Math.round(ms / dur * 1000)));

  const idx = findSentenceIndex(state.sentences, ms);
  if (idx !== state.cur) {
    setActiveRow(idx);
    state.cur = idx;
  }
  renderSubtitle(idx, ms);
  state.progress[state.talk.id] = audio.currentTime;

  // 单句循环
  const s = state.sentences[idx];
  if (s && state.loopSentence && ms > s.endMs) { audio.currentTime = s.startMs / 1000; return; }
  // A-B 循环
  if (state.ab && state.ab.b != null && ms > state.ab.b) { audio.currentTime = state.ab.a / 1000; return; }
  // 自动暂停
  if (s && state.settings.autoPause && !audio.paused && ms > s.endMs) { audio.pause(); }
}

function seekTo(ms) { audio.currentTime = Math.max(0, ms) / 1000; }

function stepSentence(dir) {
  const idx = Math.max(0, Math.min(state.sentences.length - 1, state.cur + dir));
  const s = state.sentences[idx]; if (!s) return;
  seekTo(s.startMs);
  state.cur = idx;
}

/* ------------------------------------------------------------ 事件绑定 */
function bindEvents() {
  // 播放控制
  $('btnPlay').addEventListener('click', () => {
    if (state.mediaMode === 'youtube') { toast('YouTube 外链视频请用画面内 YouTube 控件播放', 2600); return; }
    if (audio.paused) audio.play().catch(e => toast(`播放失败：${e.message}`)); else audio.pause();
  });
  audio.addEventListener('play', () => { $('btnPlay').textContent = '⏸'; });
  audio.addEventListener('pause', () => { $('btnPlay').textContent = '▶'; });
  audio.addEventListener('timeupdate', tick);
  audio.addEventListener('loadedmetadata', tick);
  audio.addEventListener('ended', onEnded);
  audio.addEventListener('error', () => {
    if (state.mediaMode === 'none' || state.mediaMode === 'hls') return;
    if (!audio.getAttribute('src')) return;
    toast('媒体加载失败：可重新 build 该场（--video 或 --audio）', 3600);
  });
  $('btnPrev').addEventListener('click', () => stepSentence(-1));
  $('btnNext').addEventListener('click', () => stepSentence(1));
  $('btnLoopS').addEventListener('click', () => {
    state.loopSentence = !state.loopSentence;
    $('btnLoopS').classList.toggle('active', state.loopSentence);
    toast(state.loopSentence ? '单句循环：开' : '单句循环：关', 1400);
  });
  $('seek').addEventListener('input', () => {
    const dur = talkDuration(state.talk);
    audio.currentTime = Number($('seek').value) / 1000 * dur / 1000;
  });
  $('speed').addEventListener('change', () => {
    state.settings.speed = Number($('speed').value);
    audio.playbackRate = state.settings.speed;
    saveJSON(LS.settings, state.settings);
  });
  $('mode').addEventListener('change', () => {
    state.settings.mode = $('mode').value;
    applySettingsToDom(); saveJSON(LS.settings, state.settings);
  });

  // 工具栏
  $('btnMark').addEventListener('click', markCurrent);
  $('btnAB').addEventListener('click', abLoop);
  $('btnCopy').addEventListener('click', copyCurrent);
  $('followToggle').addEventListener('change', () => {});

  // 库切换
  $('tabIngested').addEventListener('click', () => switchLib('ingested'));
  $('tabCatalog').addEventListener('click', () => switchLib('catalog'));
  $('catSelect').addEventListener('change', () => {
    state.catFilter = { category: $('catSelect').value, topic: '' };
    state.catRenderCount = 40;
    renderCategoryChips(); renderCatalogList(); updateCatalogCounts();
  });
  $('btnMoreCatalog').addEventListener('click', () => {
    state.catRenderCount += 60; renderCatalogList();
  });
  $('search').addEventListener('input', () => {
    if (state.libMode !== 'catalog') switchLib('catalog');
    state.catRenderCount = 40;
    renderCatalogList();
    const q = $('search').value.trim();
    $('searchInfo').textContent = q ? `搜索「${q}」` : '';
  });
  $('autoplayRelated').addEventListener('change', () => {
    state.autoplayRelated = $('autoplayRelated').checked;
  });
  $('btnOnlinePlay').addEventListener('click', () => {
    if (state.previewTalk) playCatalogStream(state.previewTalk);
  });

  // 右侧 tabs
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach(x => x.classList.remove('active'));
    document.querySelectorAll('.tab-body').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    $(`tab-${b.dataset.tab}`).classList.add('active');
    if (b.dataset.tab === 'vocab') renderVocab();
  }));

  // 查词
  $('btnLookup').addEventListener('click', () => lookupWord($('lookupInput').value));
  $('lookupInput').addEventListener('keydown', e => { if (e.key === 'Enter') lookupWord($('lookupInput').value); });
  $('subEn').addEventListener('click', e => {
    // 字幕层是 pointer-events:none，这里留作扩展（键盘 D 查词）
  });

  // AI
  $('btnAsk').addEventListener('click', askAI);
  document.querySelectorAll('.prompts .chip').forEach(c => c.addEventListener('click', () => {
    const map = {
      explain: '请逐句讲解这句话的意思，并指出最难理解的表达。',
      grammar: '请做语法结构拆解（主干、从句、修饰关系）。',
      culture: '请讲讲这句话背后的文化背景或典故。',
      rhetoric: '这句话用了什么修辞或演讲技巧？为什么有效？',
      translate: '请给出你的译文，并对比这里已有的中文译本，指出差异。',
    };
    $('aiQuestion').value = map[c.dataset.prompt] || '';
    askAI();
  }));

  // 设置 / 帮助
  $('btnSettings').addEventListener('click', openSettings);
  $('btnHelp').addEventListener('click', () => $('dlgHelp').showModal());
  $('btnSaveSettings').addEventListener('click', e => {
    e.preventDefault();
    readSettingsFromDialog();
    $('dlgSettings').close();
  });

  // 键盘
  document.addEventListener('keydown', onKey);
  window.addEventListener('beforeunload', () => saveJSON(LS.progress, state.progress));
}

function switchLib(mode) {
  state.libMode = mode;
  $('tabIngested').classList.toggle('active', mode === 'ingested');
  $('tabCatalog').classList.toggle('active', mode === 'catalog');
  $('paneIngested').hidden = mode !== 'ingested';
  $('paneCatalog').hidden = mode !== 'catalog';
  if (mode === 'catalog') { renderCategoryChips(); renderCatalogList(); updateCatalogCounts(); }
}

function onKey(e) {
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  switch (e.key) {
    case ' ': e.preventDefault(); $('btnPlay').click(); break;
    case 'ArrowLeft': e.preventDefault(); stepSentence(-1); break;
    case 'ArrowRight': e.preventDefault(); stepSentence(1); break;
    case 'ArrowUp': setSpeed(+1); break;
    case 'ArrowDown': setSpeed(-1); break;
    case 'r': case 'R': $('btnLoopS').click(); break;
    case 'a': case 'A': abLoop(); break;
    case 'b': case 'B': abLoop(); break;
    case 'm': case 'M': markCurrent(); break;
    case 'd': case 'D': lookupCurrentWord(); break;
    case 's': case 'S': cycleMode(); break;
    case 'z': case 'Z': togglePos(); break;
    case '?': $('dlgHelp').showModal(); break;
    default: break;
  }
}

function setSpeed(dir) {
  const steps = [0.6, 0.8, 1, 1.15, 1.3, 1.5];
  let i = steps.indexOf(Number(state.settings.speed));
  if (i < 0) i = 2;
  i = Math.max(0, Math.min(steps.length - 1, i + dir));
  state.settings.speed = steps[i];
  audio.playbackRate = steps[i];
  $('speed').value = String(steps[i]);
  saveJSON(LS.settings, state.settings);
  toast(`倍速 ${steps[i]}×`, 1200);
}
function cycleMode() {
  const modes = ['both', 'both-en-top', 'zh', 'en'];
  const i = (modes.indexOf(state.settings.mode) + 1) % modes.length;
  state.settings.mode = modes[i];
  $('mode').value = modes[i];
  applySettingsToDom(); saveJSON(LS.settings, state.settings);
  toast(`字幕模式：${modes[i]}`, 1200);
}
function togglePos() {
  state.settings.pos = state.settings.pos === 'bottom' ? 'top' : 'bottom';
  applySettingsToDom(); saveJSON(LS.settings, state.settings);
}

/* ------------------------------------------------------------ 工具动作 */
function markCurrent() {
  const s = state.sentences[state.cur]; if (!s || !state.talk) return;
  const key = { talkId: state.talk.id, startMs: s.startMs };
  const at = state.favorites.findIndex(f => f.talkId === key.talkId && f.startMs === key.startMs);
  if (at >= 0) { state.favorites.splice(at, 1); toast('已取消收藏'); }
  else {
    state.favorites.push({ ...key, zh: s.zh, en: s.en, title: state.talk.title });
    toast('已收藏本句 ★');
  }
  saveJSON(LS.favorites, state.favorites);
  renderTranscript();
}
function abLoop() {
  const ms = Math.round(audio.currentTime * 1000);
  if (!state.ab || state.ab.b != null) { state.ab = { a: ms, b: null }; toast('A 点已打：' + formatTime(ms)); }
  else if (ms <= state.ab.a) { state.ab = { a: ms, b: null }; toast('B 点在前，重设 A：' + formatTime(ms)); }
  else { state.ab.b = ms; toast(`A-B 循环：${formatTime(state.ab.a)} → ${formatTime(ms)}`); }
  $('btnAB').classList.toggle('active', !!state.ab);
}
function copyCurrent() {
  const s = state.sentences[state.cur]; if (!s) return;
  const text = `${s.zh || ''}\n${s.en || ''}\n[${formatTime(s.startMs)}] ${state.talk.title}`;
  navigator.clipboard?.writeText(text).then(() => toast('已复制本句'), () => toast('复制失败'));
}
function onEnded() {
  if (state.autoplayRelated && state.lastRelated.length) {
    const next = state.lastRelated.find(t => state.bySlug.get(t.slug));
    if (next) { openTalk(state.bySlug.get(next.slug)); audio.play().catch(() => {}); return; }
  }
  $('btnPlay').textContent = '▶';
}

/* ------------------------------------------------------------ 查词 / 生词本 */
async function lookupWord(rawWord) {
  const w = headword(rawWord);
  if (!w) return;
  const box = $('lookupResult');
  box.textContent = `查询 ${w} …`;
  try {
    const r = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(w)}`);
    if (!r.ok) throw new Error(r.status);
    const data = await r.json();
    const entries = data.slice(0, 2).map(e => {
      const ph = e.phonetic || (e.phonetics || []).map(p => p.text).find(Boolean) || '';
      const defs = (e.meanings || []).slice(0, 3).map(m =>
        `· [${m.partOfSpeech}] ${(m.definitions || [])[0]?.definition || ''}`).join('\n');
      return `${e.word} ${ph}\n${defs}`;
    }).join('\n\n');
    box.textContent = entries || '没查到';
    addVocab(w, entries);
  } catch (e) {
    box.textContent = `查询失败（${e.message}）——可能是离网环境。`;
  }
}
function lookupCurrentWord() {
  const s = state.sentences[state.cur]; if (!s) return;
  const ms = Math.round(audio.currentTime * 1000);
  const wi = state.curWord >= 0 ? state.curWord : nearestWordIndex(s, ms);
  const w = tokenize(s)[wi];
  if (!w) return;
  document.querySelector('.tabs button[data-tab="lookup"]').click();
  $('lookupInput').value = w;
  lookupWord(w);
}
function addVocab(word, meaning) {
  const at = state.vocab.findIndex(v => v.word === word);
  const rec = { word, meaning, at: Date.now(), talkId: state.talk?.id || '', zh: state.sentences[state.cur]?.zh || '' };
  if (at >= 0) state.vocab[at] = rec; else state.vocab.unshift(rec);
  state.vocab = state.vocab.slice(0, 300);
  saveJSON(LS.vocab, state.vocab);
  renderVocab();
}
function renderVocab() {
  const ul = $('vocabList'); if (!ul) return;
  $('vocabInfo').textContent = state.vocab.length ? `共 ${state.vocab.length} 个词` : '还没有生词，点字幕里的单词或按 D 查词即可加入。';
  ul.innerHTML = state.vocab.map(v => `<li class="vocab-item">
    <div class="w">${esc(v.word)}</div>
    <div class="muted small">${esc((v.meaning || '').split('\n').slice(0, 3).join(' / '))}</div>
  </li>`).join('');
}

/* ------------------------------------------------------------ 问 AI */
async function askAI() {
  const s = state.sentences[state.cur];
  if (!s) { toast('先播放到某一句'); return; }
  const q = $('aiQuestion').value.trim() || '请讲解这句话。';
  const st = state.settings;
  if (!st.aiKey) { toast('请先在设置里填 API Key', 3200); return; }
  const box = $('aiAnswer');
  box.textContent = '思考中…';
  const sys = '你是英语精读老师，用简体中文回答，条理清晰、简洁不啰嗦。';
  const user = `演讲：${state.talk?.title || ''}\n句子（${formatTime(s.startMs)}）\nEN: ${s.en}\nZH: ${s.zh || '（无）'}\n\n问题：${q}`;
  try {
    const r = await fetch(`${st.aiBase.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${st.aiKey}` },
      body: JSON.stringify({
        model: st.aiModel || 'gpt-4o-mini',
        messages: [{ role: 'system', content: sys }, { role: 'user', content: user }],
        temperature: 0.3,
      }),
    });
    if (!r.ok) throw new Error(r.status);
    const data = await r.json();
    box.textContent = data.choices?.[0]?.message?.content || '(空)';
  } catch (e) {
    box.textContent = `请求失败：${e.message}`;
  }
}

/* ------------------------------------------------------------ 设置 */
function applySettingsToDom() {
  const st = state.settings;
  const zh = $('subZh'), en = $('subEn'), ov = $('subOverlay');
  if (zh) zh.style.fontSize = st.zhSize + 'px';
  if (en) en.style.fontSize = st.enSize + 'px';
  if (ov) {
    ov.classList.remove('pos-top', 'pos-bottom', 'mode-both', 'mode-zh', 'mode-en', 'mode-both-en-top');
    ov.classList.add('pos-' + st.pos, 'mode-' + st.mode);
    ov.classList.toggle('dim', !!st.dim);
  }
  const speed = $('speed'); if (speed) speed.value = String(st.speed);
  const mode = $('mode'); if (mode) mode.value = st.mode;
  if (audio) audio.playbackRate = Number(st.speed) || 1;
}
function openSettings() {
  const st = state.settings;
  $('sZhSize').value = st.zhSize; $('sEnSize').value = st.enSize; $('sPos').value = st.pos;
  $('sMaxChars').value = st.maxChars; $('sKaraoke').checked = !!st.karaoke;
  $('sDim').checked = !!st.dim; $('sAutoPause').checked = !!st.autoPause;
  $('sAiBase').value = st.aiBase; $('sAiKey').value = st.aiKey;
  $('dlgSettings').showModal();
}
function readSettingsFromDialog() {
  const st = state.settings;
  st.zhSize = +$('sZhSize').value || 28; st.enSize = +$('sEnSize').value || 18;
  st.pos = $('sPos').value; st.maxChars = +$('sMaxChars').value || 32;
  st.karaoke = $('sKaraoke').checked; st.dim = $('sDim').checked;
  st.autoPause = $('sAutoPause').checked;
  st.aiBase = $('sAiBase').value.trim() || DEFAULT_SETTINGS.aiBase;
  st.aiKey = $('sAiKey').value;
  saveJSON(LS.settings, st);
  applySettingsToDom();
  toast('设置已保存', 1400);
}

/* ------------------------------------------------------------ 路由 */
function routeFromHash() {
  const m = /#\/t\/([^?]+)(?:\?t=(\d+))?/.exec(location.hash || '');
  if (m) openTalk(m[1], m[2] ? Number(m[2]) : undefined);
}

if (typeof document !== 'undefined') {
  window.addEventListener('DOMContentLoaded', init);
  window.addEventListener('hashchange', routeFromHash);
}

export { state, openTalk, openCatalogTalk, renderRelated };
