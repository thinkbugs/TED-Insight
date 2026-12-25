/* 全局状态、数据装载与本地用户数据（与旧精读播放器的 localStorage key 兼容） */

export const LS = {
  settings: 'ted.settings',
  vocab: 'ted.vocab',
  favorites: 'ted.favorites',
  notes: 'ted.notes',
  progress: 'ted.progress',
  profile: 'ted.profile',
  history: 'ted.history',
  favTalks: 'ted.favTalks',
  drafts: 'ted.drafts',
};

export const DEFAULT_SETTINGS = {
  zhSize: 28, enSize: 18, pos: 'bottom', maxChars: 32,
  karaoke: true, dim: true, autoPause: false, mode: 'both', speed: 1,
  aiBase: 'https://api.openai.com/v1', aiKey: '', aiModel: 'gpt-4o-mini',
  titleLang: 'zh',
};

export const DEFAULT_PROFILE = {
  name: '学习者',
  email: '',
  bio: '',
  goal: '用 TED 提升英语、表达与思考',
  level: 'intermediate',
  interests: ['ai', 'psychology', 'education', 'leadership'],
  avatarEmoji: '',
  avatarColor: '#e62b1e',
  dailyTarget: 15,
  joinedAt: 0,
  createdAt: 0,
};

let syncHandler = null;
export function setSyncHandler(fn) { syncHandler = fn || null; }
function fireSync(key) {
  if (syncHandler) { try { syncHandler(key); } catch { /* ignore */ } }
}

export const state = {
  settings: { ...DEFAULT_SETTINGS },
  profile: { ...DEFAULT_PROFILE },
  ready: false,
  talks: [],
  bySlug: new Map(),
  byId: new Map(),
  catalogBySlug: new Map(),
  indexBySlug: new Map(),
  topicTalks: {},
  categories: [],
  taxonomy: {},        // slug -> {en, zh}
  home: null,
  trends: null,
  i18n: {},
  progress: {},
  history: [],
  favTalks: [],
  favorites: [],
  vocab: [],
  drafts: [],
  notes: {},
  currentTalk: null,
  currentInsight: null,
  thumbs: {},
};

/* ------------------------------------------------------------ utils */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

export function loadLS(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch { return fallback; }
}
export function saveLS(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 隐私模式忽略 */ }
}

let toastTimer = null;
export function toast(msg, ms = 2600) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

export function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    return `${h}:${String(m % 60).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }
  return `${m}:${String(r).padStart(2, '0')}`;
}
export function fmtDuration(ms) {
  return fmtTime(Math.round((ms || 0) / 1000));
}
export function fmtCount(n) {
  const v = Number(n) || 0;
  if (v >= 10000) return `${(v / 10000).toFixed(1)}万`;
  return v.toLocaleString('en-US');
}
export function timeAgo(ts) {
  if (!ts) return '';
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} 小时前`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} 天前`;
  return new Date(ts).toLocaleDateString('zh-CN');
}

export function gradientFor(seed) {
  let h = 0;
  const s = String(seed || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return `--g1:hsl(${hue} 46% 26%);--g2:hsl(${(hue + 42) % 360} 52% 12%)`;
}

/* ------------------------------------------------------------ AI settings */
export function aiSettings() {
  const s = state.settings;
  return {
    baseUrl: (s.aiBase || 'https://api.openai.com/v1').trim().replace(/\/+$/, ''),
    apiKey: (s.aiKey || '').trim(),
    model: (s.aiModel || 'gpt-4o-mini').trim(),
  };
}
export function hasAIKey() {
  return !!(state.settings.aiKey && String(state.settings.aiKey).trim());
}

/* ------------------------------------------------------------ 双语标题 */
export function titleText(talk) {
  if (!talk) return '';
  const lang = state.settings.titleLang || 'zh';
  const zh = talk.titleZh || '';
  const en = talk.title || '';
  return lang === 'zh' ? (zh || en) : (en || zh);
}
export function altTitleText(talk) {
  if (!talk) return '';
  const lang = state.settings.titleLang || 'zh';
  const zh = talk.titleZh || '';
  const en = talk.title || '';
  const first = titleText(talk);
  const alt = lang === 'zh' ? en : zh;
  return alt && alt !== first ? alt : '';
}
export function descText(talk) {
  if (!talk) return '';
  const lang = state.settings.titleLang || 'zh';
  return lang === 'zh'
    ? (talk.descriptionZh || talk.description || '')
    : (talk.description || talk.descriptionZh || '');
}
export function snippetText(talk) {
  const d = descText(talk) || talk.descriptionSnippet || '';
  return d.length > 132 ? `${d.slice(0, 131)}…` : d;
}
export function applyLanguage(root = document) {
  const lang = state.settings.titleLang || 'zh';
  document.body.classList.toggle('lang-zh', lang === 'zh');
  document.body.classList.toggle('lang-en', lang === 'en');
  root.querySelectorAll('[data-en][data-zh]').forEach((el) => {
    const en = el.getAttribute('data-en') || '';
    const zh = el.getAttribute('data-zh') || '';
    el.textContent = lang === 'zh' ? (zh || en) : (en || zh);
  });
  root.querySelectorAll('[data-desc-en][data-desc-zh]').forEach((el) => {
    const en = el.getAttribute('data-desc-en') || '';
    const zh = el.getAttribute('data-desc-zh') || '';
    el.textContent = lang === 'zh' ? (zh || en) : (en || zh);
  });
  root.querySelectorAll('[data-alt-en][data-alt-zh]').forEach((el) => {
    const en = el.getAttribute('data-alt-en') || '';
    const zh = el.getAttribute('data-alt-zh') || '';
    el.textContent = lang === 'zh' ? (en || '') : (zh || '');
  });
  document.querySelectorAll('#langToggle button').forEach((b) => {
    b.classList.toggle('active', b.dataset.lang === lang);
  });
}

/* ------------------------------------------------------------ 主题标签 */
export function topicZh(slug) {
  return state.taxonomy[slug]?.zh || (slug || '').replace(/\+/g, ' ');
}
export function topicEn(slug) {
  return state.taxonomy[slug]?.en || (slug || '').replace(/\+/g, ' ');
}

/* ------------------------------------------------------------ 数据装载 */
async function getJSON(url, fallback) {
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } catch (e) {
    console.warn('load failed', url, e);
    return fallback;
  }
}

export async function initStore() {
  state.settings = { ...DEFAULT_SETTINGS, ...loadLS(LS.settings, {}) };
  if (!['zh', 'en'].includes(state.settings.titleLang)) state.settings.titleLang = 'zh';
  state.profile = { ...DEFAULT_PROFILE, ...loadLS(LS.profile, {}) };
  state.progress = loadLS(LS.progress, {}) || {};
  state.history = loadLS(LS.history, []) || [];
  state.favTalks = loadLS(LS.favTalks, []) || [];
  state.favorites = loadLS(LS.favorites, []) || [];
  state.vocab = loadLS(LS.vocab, []) || [];
  state.drafts = loadLS(LS.drafts, []) || [];
  state.notes = loadLS(LS.notes, {}) || {};

  const [catalog, index, catTree, topicTalks, topicsDoc, i18n, titleMt, thumbsMap, home, trends] = await Promise.all([
    getJSON('data/catalog/catalog.json', { talks: [], topics: [] }),
    getJSON('data/index.json', { talks: [] }),
    getJSON('data/catalog/category-tree.json', { categories: [] }),
    getJSON('data/catalog/topic-talks.json', {}),
    getJSON('data/catalog/topics.json', { topics: [] }),
    getJSON('data/catalog/_i18n.json', {}),
    getJSON('data/catalog/_title_mt.json', {}),
    getJSON('data/catalog/_thumbs.json', {}),
    getJSON('data/site/home.json', null),
    getJSON('data/site/trends.json', null),
  ]);

  state.home = home;
  state.trends = trends;
  state.i18n = i18n || {};
  state.thumbs = thumbsMap || {};
  state.topicTalks = topicTalks || {};
  {
    const homeCats = new Map(((home && home.categories) || []).map((c) => [c.slug, c]));
    const rawCats = (catTree && catTree.categories) || (home && home.categories) || [];
    state.categories = rawCats.map((c) => {
      const hc = homeCats.get(c.slug) || {};
      const hsubs = new Map((hc.subs || []).map((x) => [x.slug, x]));
      return {
        ...c,
        count: hc.count != null ? hc.count : (c.count || 0),
        nameZh: c.nameZh || hc.nameZh || c.name,
        subs: (c.subs || []).map((sub) => ({
          ...sub,
          ...(hsubs.get(sub.slug) || {}),
          nameZh: sub.nameZh || (hsubs.get(sub.slug) || {}).nameZh || sub.name,
        })),
      };
    });
  }

  // 主题中英标签
  const tax = {};
  for (const t of (topicsDoc && topicsDoc.topics) || []) {
    tax[t.slug] = { en: t.name, zh: t.name };
  }
  if (home?.taxonomy) Object.assign(tax, home.taxonomy);
  if (trends?.taxonomy) Object.assign(tax, trends.taxonomy);
  state.taxonomy = tax;

  // 合并 talk：index(全量 id/统计) + catalog(简介/发布时间) + i18n(中文标题/简介)
  const catBySlug = new Map();
  for (const t of catalog?.talks || []) catBySlug.set(t.slug, t);
  const idxBySlug = new Map();
  for (const t of index?.talks || []) idxBySlug.set(t.slug, t);
  state.catalogBySlug = catBySlug;
  state.indexBySlug = idxBySlug;

  const slugs = new Set([...catBySlug.keys(), ...idxBySlug.keys()]);
  const talks = [];
  for (const slug of slugs) {
    const c = catBySlug.get(slug) || {};
    const e = idxBySlug.get(slug) || {};
    const zh = (i18n || {})[slug] || {};
    const id = e.id || c.id;
    if (!id) continue;
    const topics = (e.topics && e.topics.length ? e.topics : (c.topics || []));
    const mtMeta = (titleMt || {})[slug] || {};
    const descZh = zh.descriptionZh || mtMeta.descriptionZh || '';
    const desc = c.description || '';
    const titleZh = zh.titleZh || mtMeta.titleZh || e.titleZh || '';
    const durMs = e.durationMs || c.durationMs || 0;
    const isYt = !!(e.youtubeId || (id && String(id).startsWith('yt')));
    const isLocal = (e.media || '').endsWith('.mp4');
    const talk = {
      id: String(id),
      slug,
      title: e.title || c.title || '',
      titleZh,
      speaker: e.speaker || c.speaker || '',
      durationMs: durMs,
      duration: fmtDuration(durMs),
      topics: topics || [],
      description: desc,
      descriptionZh: descZh,
      snippet: descZh || desc || '',
      hasChinese: !!e.hasChinese,
      coverage: e.coverage || 0,
      sentenceCount: e.sentenceCount || 0,
      zhTag: e.zhTag || '',
      media: e.media || '',
      streamUrl: e.streamUrl || '',
      youtubeId: e.youtubeId || (String(id).startsWith('yt') ? String(id).slice(2) : ''),
      kind: isYt ? 'youtube' : (isLocal ? 'local' : (e.streamUrl || String(id).startsWith('ed') || String(id).startsWith('yt') ? 'hls' : 'hls')),
      publishedAt: c.publishedAt || '',
      year: Number(String(c.publishedAt || c.recordedOn || '').slice(0, 4)) || 0,
      thumb: '',
    };
    talks.push(talk);
  }
  state.talks = talks;
  state.bySlug = new Map(talks.map((t) => [t.slug, t]));
  state.byId = new Map(talks.map((t) => [t.id, t]));
  state.ready = true;
  return state;
}

export function talkById(id) {
  if (!id) return null;
  const key = String(id);
  return state.byId.get(key) || state.talks.find((t) => t.slug === key) || null;
}

/* ------------------------------------------------------------ 用户数据操作 */
export const user = {
  saveSettings(patch) {
    state.settings = { ...state.settings, ...patch };
    saveLS(LS.settings, state.settings);
    fireSync('settings');
  },
  saveProfile(patch) {
    state.profile = { ...state.profile, ...patch };
    if (!state.profile.joinedAt) state.profile.joinedAt = Date.now();
    saveLS(LS.profile, state.profile);
    fireSync('profile');
  },
  getProgress() { return state.progress; },
  setProgress(id, sec) {
    state.progress[id] = Math.max(0, sec || 0);
    saveLS(LS.progress, state.progress);
    fireSync('progress');
  },
  touchHistory(talk, seconds = 0) {
    if (!talk) return;
    const now = Date.now();
    const rec = {
      id: talk.id, slug: talk.slug, title: talk.title || '', titleZh: talk.titleZh || '',
      speaker: talk.speaker || '', durationMs: talk.durationMs || 0,
      seconds: Math.round(seconds || state.progress[talk.id] || 0), at: now,
    };
    state.history = [rec, ...state.history.filter((x) => x.id !== talk.id)].slice(0, 80);
    saveLS(LS.history, state.history);
    fireSync('history');
  },
  removeHistory(id) {
    state.history = state.history.filter((x) => x.id !== id);
    saveLS(LS.history, state.history);
    fireSync('history');
  },
  clearHistory() {
    state.history = [];
    saveLS(LS.history, state.history);
    fireSync('history');
  },
  isFavTalk(id) { return state.favTalks.some((x) => x.id === id); },
  toggleFavTalk(talk) {
    const on = !this.isFavTalk(talk.id);
    if (on) {
      state.favTalks.unshift({
        id: talk.id, slug: talk.slug, title: talk.title || '', titleZh: talk.titleZh || '',
        speaker: talk.speaker || '', durationMs: talk.durationMs || 0, at: Date.now(),
      });
    } else {
      state.favTalks = state.favTalks.filter((x) => x.id !== talk.id);
    }
    saveLS(LS.favTalks, state.favTalks);
    fireSync('favTalks');
    return on;
  },
  isFavSentence(talkId, startMs) {
    return state.favorites.some((f) => String(f.talkId) === String(talkId) && f.startMs === startMs);
  },
  toggleFavSentence(talkId, s, talkTitle = '') {
    const at = state.favorites.findIndex((f) => String(f.talkId) === String(talkId) && f.startMs === s.startMs);
    let on = true;
    if (at >= 0) { state.favorites.splice(at, 1); on = false; }
    else {
      state.favorites.unshift({
        talkId: String(talkId), startMs: s.startMs, zh: s.zh || '', en: s.en || '',
        title: talkTitle || '', at: Date.now(),
      });
    }
    saveLS(LS.favorites, state.favorites);
    fireSync('favorites');
    return on;
  },
  removeFavSentence(talkId, startMs) {
    state.favorites = state.favorites.filter((f) => !(String(f.talkId) === String(talkId) && f.startMs === startMs));
    saveLS(LS.favorites, state.favorites);
    fireSync('favorites');
  },
  addVocab(word, meaning, talkId = '', zh = '') {
    const at = state.vocab.findIndex((v) => v.word === word);
    const rec = { word, meaning, at: Date.now(), talkId: String(talkId || ''), zh: zh || '' };
    if (at >= 0) state.vocab[at] = rec; else state.vocab.unshift(rec);
    state.vocab = state.vocab.slice(0, 500);
    saveLS(LS.vocab, state.vocab);
    fireSync('vocab');
  },
  removeVocab(word) {
    state.vocab = state.vocab.filter((v) => v.word !== word);
    saveLS(LS.vocab, state.vocab);
    fireSync('vocab');
  },
  saveDraft(draft) {
    const now = Date.now();
    const rec = { id: draft.id || `d_${now}_${Math.random().toString(36).slice(2, 7)}`, createdAt: draft.createdAt || now, updatedAt: now, ...draft };
    delete rec._editing;
    if (state.drafts.some((d) => d.id === rec.id)) {
      state.drafts = state.drafts.map((d) => (d.id === rec.id ? rec : d));
    } else {
      state.drafts.unshift(rec);
    }
    state.drafts = state.drafts.slice(0, 100);
    saveLS(LS.drafts, state.drafts);
    fireSync('drafts');
    return rec;
  },
  deleteDraft(id) {
    state.drafts = state.drafts.filter((d) => d.id !== id);
    saveLS(LS.drafts, state.drafts);
    fireSync('drafts');
  },
  exportAll() {
    return {
      exportedAt: new Date().toISOString(), app: 'ted-insight',
      settings: state.settings, profile: state.profile, progress: state.progress,
      history: state.history, favTalks: state.favTalks, favorites: state.favorites,
      vocab: state.vocab, drafts: state.drafts,
    };
  },
  importAll(obj) {
    if (!obj || typeof obj !== 'object') throw new Error('无效的数据文件');
    if (obj.settings) { state.settings = { ...DEFAULT_SETTINGS, ...obj.settings }; saveLS(LS.settings, state.settings); }
    if (obj.profile) { state.profile = { ...DEFAULT_PROFILE, ...obj.profile }; saveLS(LS.profile, state.profile); }
    if (obj.progress && typeof obj.progress === 'object') { state.progress = obj.progress; saveLS(LS.progress, state.progress); }
    if (Array.isArray(obj.history)) { state.history = obj.history; saveLS(LS.history, state.history); }
    if (Array.isArray(obj.favTalks)) { state.favTalks = obj.favTalks; saveLS(LS.favTalks, state.favTalks); }
    if (Array.isArray(obj.favorites)) { state.favorites = obj.favorites; saveLS(LS.favorites, state.favorites); }
    if (Array.isArray(obj.vocab)) { state.vocab = obj.vocab; saveLS(LS.vocab, state.vocab); }
    if (Array.isArray(obj.drafts)) { state.drafts = obj.drafts; saveLS(LS.drafts, state.drafts); }
    ['settings', 'profile', 'progress', 'history', 'favTalks', 'favorites', 'vocab', 'drafts']
      .forEach((k) => fireSync(k));
  },
  resetLocalData() {
    state.settings = { ...DEFAULT_SETTINGS };
    state.profile = { ...DEFAULT_PROFILE };
    state.progress = {};
    state.history = [];
    state.favTalks = [];
    state.favorites = [];
    state.vocab = [];
    state.drafts = [];
    state.notes = {};
    saveLS(LS.settings, state.settings);
    saveLS(LS.profile, state.profile);
    saveLS(LS.progress, state.progress);
    saveLS(LS.history, state.history);
    saveLS(LS.favTalks, state.favTalks);
    saveLS(LS.favorites, state.favorites);
    saveLS(LS.vocab, state.vocab);
    saveLS(LS.drafts, state.drafts);
    saveLS(LS.notes, state.notes);
  },
  snapshotForSync(key) {
    const map = {
      settings: state.settings, profile: state.profile, progress: state.progress,
      history: state.history, favTalks: state.favTalks, favorites: state.favorites,
      vocab: state.vocab, drafts: state.drafts, notes: state.notes,
    };
    return map[key];
  },
};
