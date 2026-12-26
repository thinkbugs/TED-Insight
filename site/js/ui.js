import {
  esc, titleText, snippetText, topicZh, gradientFor, fmtDuration, fmtCount,
} from './store.js';
import { thumbUrl } from './api.js';

const ICONS = {
  play: '<path d="M7 4.5v15l12-7.5-12-7.5z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>',
  prev: '<path d="M19 5v14L9 12l10-7z" fill="currentColor" stroke="none"/><rect x="5" y="5" width="2" height="14" rx="1" fill="currentColor" stroke="none"/>',
  next: '<path d="M5 5v14l10-7L5 5z" fill="currentColor" stroke="none"/><rect x="17" y="5" width="2" height="14" rx="1" fill="currentColor" stroke="none"/>',
  loop: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 014-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 01-4 4H3"/>',
  expand: '<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>',
  star: '<path d="M12 3l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.8 6.2 20.9l1.1-6.5L2.6 9.8l6.5-.9L12 3z"/>',
  sparkles: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0014 0M12 17v4M8 21h8"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.6l-1-1a5.5 5.5 0 00-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 000-7.8z"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  upload: '<path d="M12 21V9M7 14l5-5 5 5M4 3h16"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 012-2h10"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  layers: '<path d="M12 2l10 6-10 6L2 8l10-6z"/><path d="M2 16l10 6 10-6"/>',
  route: '<circle cx="5" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="M7 6h6a4 4 0 010 8H9a4 4 0 000 8h8"/>',
  wand: '<path d="M15 4V2M15 10V8M11 6H9M21 6h-2M18.5 3.5l-1 1M18.5 8.5l-1-1M11.5 3.5l1 1"/><path d="M3 21l11-11 2 2L5 23l-2-2z"/>',
  external: '<path d="M14 3h7v7M21 3l-9 9"/><path d="M10 5H5a2 2 0 00-2 2v12a2 2 0 002 2h12a2 2 0 002-2v-5"/>',
  flame: '<path d="M12 22c4 0 7-3 7-7 0-3-2-6-4-8 0 2-1 3-2 4 0-3-1-6-4-8 0 4-4 6-4 12 0 4 3 7 7 7z"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  volume: '<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 010 7M18 6a8 8 0 010 12"/>',
  mute: '<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/>',
  shield: '<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-4z"/>',
  quote: '<path d="M7 7h4v4c0 3-2 5-4 6M15 7h4v4c0 3-2 5-4 6"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5 5-2z"/>',
};

export function icon(name, cls = 'ico') {
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

export function skeletonHome() {
  return `<div class="loading-view">
    <div class="skeleton skel-hero"></div>
    <div class="section"><div class="skeleton skel-line" style="width:220px;height:22px"></div>
    <div class="rail" style="margin-top:14px">
      ${'<div class="skeleton skel-card" style="flex:0 0 300px"></div>'.repeat(4)}
    </div></div>
  </div>`;
}

export function skeletonTalk() {
  return `<div class="loading-view">
    <div class="skeleton" style="height:26px;width:160px;margin-bottom:16px"></div>
    <div class="skeleton" style="height:46px;width:min(760px,90%);margin-bottom:12px"></div>
    <div class="skeleton" style="height:18px;width:320px;margin-bottom:20px"></div>
    <div class="skeleton skel-hero" style="height:min(58vh,560px)"></div>
    <div class="skeleton" style="height:160px;margin-top:24px"></div>
  </div>`;
}

export function kindLabel(t) {
  if (t.youtubeId || t.kind === 'youtube') return 'YouTube';
  if ((t.media || '').endsWith('.mp4')) return '本地视频';
  if (t.streamUrl || t.kind === 'hls') return '在线视频';
  return '';
}

export function badgesFor(t) {
  const parts = [];
  parts.push(`<span class="badge">${esc(t.duration || fmtDuration(t.durationMs))}</span>`);
  if (t.hasChinese) {
    const pct = Math.round((t.coverage || 0) * 100);
    parts.push(`<span class="badge zh">中字 ${pct}%</span>`);
  }
  if (t.youtubeId || t.kind === 'youtube') parts.push('<span class="badge">YouTube</span>');
  else if ((t.media || '').endsWith('.mp4')) parts.push('<span class="badge accent">本地</span>');
  return parts.join('');
}

export function talkCard(t, opts = {}) {
  if (!t) return '';
  const hoverDesc = snippetText(t);
  const topics = (t.topics || []).slice(0, 3).map((s) => `<span>${esc(topicZh(s))}</span>`).join('');
  const progress = opts.progress != null ? `<div class="card-progress"><i style="width:${Math.min(100, Math.max(0, opts.progress))}%"></i></div>` : '';
  return `<article class="card">
    <a class="card-link" href="#/talk/${encodeURIComponent(t.id)}" aria-label="${esc(titleText(t))}">
      <div class="card-media">
        <div class="card-poster" style="${gradientFor(t.slug)}">
          <span class="poster-mark">${esc((t.speaker || t.title || 'T').slice(0, 1).toUpperCase())}</span>
          <img loading="lazy" src="${thumbUrl(t.slug, 640, 360)}" alt="" onerror="this.remove()">
        </div>
        <div class="card-shade"></div>
        <div class="card-badges">${badgesFor(t)}</div>
        <div class="card-play">${icon('play')}</div>
        <div class="card-overlay">
          <p class="clamp-2" data-desc-en="${esc(t.description || '')}" data-desc-zh="${esc(t.descriptionZh || '')}">${esc(hoverDesc)}</p>
          <div class="mini-topics">${topics}</div>
        </div>
        ${progress}
      </div>
      <div class="card-body">
        <h3 class="card-title clamp-2" data-en="${esc(t.title || '')}" data-zh="${esc(t.titleZh || '')}">${esc(titleText(t))}</h3>
        <div class="card-meta">
          <span>${esc(t.speaker || 'TED')}</span>
          <i class="sep"></i>
          <span>${esc((t.topics || []).slice(0, 2).map(topicZh).join(' · ') || '精选')}</span>
        </div>
        ${opts.extra || ''}
      </div>
    </a>
  </article>`;
}

export function sectionHead(title, subtitle = '', link = '', linkText = '查看全部') {
  return `<div class="section-head">
    <div><h2>${esc(title)}</h2>${subtitle ? `<div class="sub">${esc(subtitle)}</div>` : ''}</div>
    ${link ? `<a class="section-link" href="${link}">${esc(linkText)} ${icon('arrowRight', 'ico')}</a>` : ''}
  </div>`;
}

export function railSection({ title, subtitle = '', items = [], link = '', limit = 16 }) {
  if (!items.length) return '';
  const cards = items.slice(0, limit).map((t) => talkCard(t)).join('');
  return `<section class="section">
    ${sectionHead(title, subtitle, link)}
    <div class="rail-shell">
      <button class="rail-arrow prev" type="button" data-rail-dir="-1" aria-label="向左滚动">‹</button>
      <div class="rail">${cards}</div>
      <button class="rail-arrow next" type="button" data-rail-dir="1" aria-label="向右滚动">›</button>
    </div>
  </section>`;
}

export function emptyState(title, text = '', action = '') {
  return `<div class="empty-state">
    <div class="empty-icon">◎</div>
    <h3>${esc(title)}</h3>
    ${text ? `<p class="muted">${esc(text)}</p>` : ''}
    ${action ? `<div style="margin-top:16px">${action}</div>` : ''}
  </div>`;
}

export function fmtNum(n) { return fmtCount(n); }


export function staticNotice(title, desc, items = []) {
  return `<div class="view"><div class="container">
    <div class="page-head">
      <div class="eyebrow">Static Edition · GitHub Pages 静态浏览版</div>
      <h1>${esc(title)}</h1>
      <p>${esc(desc)}</p>
    </div>
    <div class="panel-card">
      <ul class="layer-points">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <div style="margin-top:20px;display:flex;gap:8px;flex-wrap:wrap">
        <a class="btn primary" href="#/home">返回首页</a>
        <a class="btn" href="#/discover">去发现演讲</a>
      </div>
    </div>
  </div></div>`;
}
