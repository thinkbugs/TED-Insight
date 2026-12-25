import {
  state, esc, titleText, topicZh, fmtCount, applyLanguage, toast,
} from '../store.js';
import { talkCard, icon, emptyState } from '../ui.js';

const SORTS = [
  ['latest', '最新发布'], ['duration', '时长从短到长'], ['coverage', '中文覆盖优先'],
  ['title', '标题 A → Z'], ['classic', '经典精选'],
];

function normFilter(params) {
  return {
    q: params.q || '',
    category: params.category || '',
    topic: params.topic || '',
    speaker: params.speaker || '',
    zh: params.zh === '1',
    short: params.short === '1',
    sort: params.sort || 'latest',
    collection: params.collection || '',
  };
}

function toHash(f) {
  const sp = new URLSearchParams();
  if (f.q) sp.set('q', f.q);
  if (f.category) sp.set('category', f.category);
  if (f.topic) sp.set('topic', f.topic);
  if (f.speaker) sp.set('speaker', f.speaker);
  if (f.zh) sp.set('zh', '1');
  if (f.short) sp.set('short', '1');
  if (f.sort && f.sort !== 'latest') sp.set('sort', f.sort);
  if (f.collection) sp.set('collection', f.collection);
  const qs = sp.toString();
  return `#/discover${qs ? '?' + qs : ''}`;
}

export async function renderDiscover(root, rawParams = {}) {
  const f = normFilter(rawParams);
  const activeCat = f.category ? state.categories.find((c) => c.slug === f.category) : null;
  if (activeCat && !f.topic) { /* subtopic chips shown */ }
  let limit = 36;
  let filtered = [];
  let filteredIds = null;

  if (f.collection) {
    const col = (state.home?.collections || []).find((c) => c.key === f.collection);
    if (col) filteredIds = new Set(col.items.map((x) => String(x.id)));
  }

  const catMap = new Map(state.categories.map((c) => [c.slug, c]));
  let allowedByCat = null;
  if (activeCat) {
    const set = new Set();
    for (const sub of activeCat.subs || []) {
      for (const s of state.topicTalks[sub.slug] || []) set.add(s);
    }
    allowedByCat = set;
  }

  function compute() {
    const q = f.q.trim().toLowerCase();
    const qWords = q ? q.split(/\s+/).filter(Boolean) : [];
    let list = state.talks;
    if (filteredIds) list = list.filter((t) => filteredIds.has(String(t.id)));
    if (allowedByCat) list = list.filter((t) => allowedByCat.has(t.slug));
    if (f.topic) {
      const set = new Set(state.topicTalks[f.topic] || []);
      list = list.filter((t) => (t.topics || []).includes(f.topic) || set.has(t.slug));
    }
    if (f.speaker) list = list.filter((t) => t.speaker === f.speaker);
    if (f.zh) list = list.filter((t) => t.hasChinese && t.sentenceCount > 0);
    if (f.short) list = list.filter((t) => t.durationMs > 0 && t.durationMs <= 360000);
    if (qWords.length) {
      const escRe = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const matchers = qWords.map((w) => {
        if (/^[a-z0-9+#.]+$/i.test(w)) {
          const re = new RegExp(`(^|[^a-z0-9])${escRe(w)}($|[^a-z0-9])`, 'i');
          return (hay) => re.test(hay);
        }
        return (hay) => hay.includes(w);
      });
      list = list.filter((t) => {
        const hay = [
          t.title, t.titleZh, t.speaker, t.description, t.descriptionZh,
          (t.topics || []).map((s) => `${s} ${topicZh(s)}`).join(' '),
        ].join(' ').toLowerCase();
        return matchers.every((fn) => fn(hay));
      });
    }
    const arr = list.slice();
    switch (f.sort) {
      case 'duration': arr.sort((a, b) => (a.durationMs || 1e12) - (b.durationMs || 1e12)); break;
      case 'coverage': arr.sort((a, b) => (b.coverage || 0) - (a.coverage || 0) || (b.sentenceCount || 0) - (a.sentenceCount || 0)); break;
      case 'title': arr.sort((a, b) => titleText(a).localeCompare(titleText(b), 'zh-CN')); break;
      case 'classic': {
        const order = new Map((state.home?.collections?.find((c) => c.key === 'classics')?.items || []).map((x, i) => [String(x.id), i]));
        arr.sort((a, b) => (order.get(a.id) ?? 1e6) - (order.get(b.id) ?? 1e6));
        break;
      }
      default: arr.sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
    }
    return arr;
  }

  const catChips = [`<button class="chip${!f.category ? ' on' : ''}" data-cat="">全部</button>`]
    .concat(state.categories.map((c) => `<button class="chip${f.category === c.slug ? ' on' : ''}" data-cat="${esc(c.slug)}">${esc(c.nameZh || c.name)}<span class="cnt">${fmtCount(c.count)}</span></button>`))
    .join('');

  const subChips = activeCat ? `<div class="chips-scroll subchips">
      <button class="chip small${!f.topic ? ' on' : ''}" data-topic="">全部子主题</button>
      ${(activeCat.subs || []).slice(0, 30).map((s) => `<button class="chip small${f.topic === s.slug ? ' on' : ''}" data-topic="${esc(s.slug)}">${esc(s.nameZh || s.name)}<span class="cnt">${s.count}</span></button>`).join('')}
      ${f.topic && !(activeCat.subs || []).some((s) => s.slug === f.topic) ? `<button class="chip small on" data-topic="${esc(f.topic)}">${esc(topicZh(f.topic))}</button>` : ''}
    </div>` : '';

  const activeTags = [];
  if (f.q) activeTags.push(`<span class="active-filter">搜索「${esc(f.q)}」<button data-clear="q">×</button></span>`);
  if (activeCat) activeTags.push(`<span class="active-filter">分类：${esc(activeCat.nameZh)}<button data-clear="category">×</button></span>`);
  if (f.topic) activeTags.push(`<span class="active-filter">主题：${esc(topicZh(f.topic))}<button data-clear="topic">×</button></span>`);
  if (f.speaker) activeTags.push(`<span class="active-filter">讲者：${esc(f.speaker)}<button data-clear="speaker">×</button></span>`);
  if (f.zh) activeTags.push('<span class="active-filter">仅中文字幕<button data-clear="zh">×</button></span>');
  if (f.short) activeTags.push('<span class="active-filter">短视频 ≤ 6 分钟<button data-clear="short">×</button></span>');
  if (f.collection) {
    const col = (state.home?.collections || []).find((c) => c.key === f.collection);
    activeTags.push(`<span class="active-filter">合集：${esc(col?.title || f.collection)}<button data-clear="collection">×</button></span>`);
  }

  root.innerHTML = `<div class="view">
    <div class="container">
      <div class="page-head">
        <div class="eyebrow">Discover · 全站 ${fmtCount(state.talks.length)} 场</div>
        <h1>探索值得反复思考的演讲</h1>
        <p>按主题、分类与语言筛选；每场都提供核心观点、认知架构、思维链路与演讲模型。</p>
      </div>
      <div class="discover-tools">
        <div class="discover-search-row">
          <label class="search-big">${icon('search')}
            <input id="discSearch" type="search" placeholder="搜索标题 / 讲者 / 主题 / 简介…" value="${esc(f.q)}" autocomplete="off">
          </label>
          <select class="select-dark" id="discSort" aria-label="排序">
            ${SORTS.map(([v, l]) => `<option value="${v}"${f.sort === v ? ' selected' : ''}>${l}</option>`).join('')}
          </select>
        </div>
        <div class="chips-scroll" id="catChips">${catChips}</div>
        ${subChips}
        <div class="filter-row">
          <button class="chip sm${f.zh ? ' on' : ''}" data-quick="zh">仅中文字幕</button>
          <button class="chip sm${f.short ? ' on' : ''}" data-quick="short">短视频 ≤ 6 分钟</button>
          <button class="chip sm${f.sort === 'classic' ? ' on' : ''}" data-quick="classic">经典必看</button>
          ${activeTags.join('')}
          <span class="filter-count" id="discCount"></span>
        </div>
      </div>
      <div class="grid-cards" id="discGrid"></div>
      <div class="load-more-row" id="discMore"></div>
    </div>
  </div>`;

  const grid = root.querySelector('#discGrid');
  const more = root.querySelector('#discMore');
  const countEl = root.querySelector('#discCount');

  function draw(reset = true) {
    filtered = compute();
    if (reset) limit = 36;
    const slice = filtered.slice(0, limit);
    grid.innerHTML = slice.length ? slice.map((t) => talkCard(t)).join('')
      : emptyState('没有匹配的演讲', '试试更换关键词或清除筛选条件。', '<button class="btn" id="btnClearAll">清除全部筛选</button>');
    countEl.textContent = `命中 ${fmtCount(filtered.length)} / 全站 ${fmtCount(state.talks.length)}`;
    more.innerHTML = filtered.length > limit
      ? `<button class="btn lg" id="btnLoadMore">加载更多（还有 ${fmtCount(filtered.length - limit)} 场）</button>`
      : (filtered.length ? '<span class="muted small">已显示全部结果</span>' : '');
    const lm = more.querySelector('#btnLoadMore');
    if (lm) lm.addEventListener('click', () => { limit += 36; draw(false); });
    const ca = root.querySelector('#btnClearAll');
    if (ca) ca.addEventListener('click', () => { location.hash = '#/discover'; });
    applyLanguage(root);
  }

  function pushHash() {
    const h = toHash(f);
    if (history.replaceState) history.replaceState(null, '', h);
  }

  function go(patch) {
    Object.assign(f, patch);
    if ('category' in patch) f.topic = patch.topic || '';
    location.hash = toHash(f);
  }

  // 搜索（不重绘工具栏）
  const search = root.querySelector('#discSearch');
  let timer = null;
  search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { f.q = search.value; pushHash(); draw(); }, 140);
  });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); f.q = search.value; pushHash(); draw(); }
  });
  root.querySelector('#discSort').addEventListener('change', (e) => go({ sort: e.target.value }));
  root.querySelector('#catChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    go({ category: b.dataset.cat, topic: '' });
  });
  const subs = root.querySelector('.subchips');
  if (subs) subs.addEventListener('click', (e) => {
    const b = e.target.closest('[data-topic]');
    if (!b) return;
    go({ topic: b.dataset.topic });
  });
  root.querySelector('.filter-row').addEventListener('click', (e) => {
    const quick = e.target.closest('[data-quick]');
    if (quick) {
      const k = quick.dataset.quick;
      if (k === 'zh') go({ zh: !f.zh });
      if (k === 'short') go({ short: !f.short });
      if (k === 'classic') go({ sort: f.sort === 'classic' ? 'latest' : 'classic' });
      return;
    }
    const cl = e.target.closest('[data-clear]');
    if (cl) {
      const k = cl.dataset.clear;
      if (k === 'category') go({ category: '', topic: '' });
      else if (k === 'topic') go({ topic: '' });
      else if (k === 'q') { search.value = ''; go({ q: '' }); }
      else if (k === 'zh') go({ zh: false });
      else if (k === 'short') go({ short: false });
      else if (k === 'collection') go({ collection: '' });
      else go({ [k]: '' });
    }
  });

  draw(true);
  window.scrollTo(0, 0);
}
