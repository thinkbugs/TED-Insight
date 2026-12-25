import {
  state, esc, titleText, descText, topicZh, gradientFor, fmtCount, user,
  applyLanguage, toast,
} from '../store.js';
import { icon, talkCard, railSection, sectionHead } from '../ui.js';
import { thumbUrl } from '../api.js';

function heroSlide(t, i, total) {
  return `<div class="hero-slide${i === 0 ? ' active' : ''}" data-slide="${i}">
    <div class="hero-gradient-fallback" style="${gradientFor(t.slug)}"></div>
    <img class="hero-bg" src="${thumbUrl(t.slug, 1600, 900)}" alt="" loading="${i === 0 ? 'eager' : 'lazy'}" onerror="this.style.display='none'">
    <div class="hero-shade"></div>
    <div class="hero-content">
      <div class="hero-kicker">
        <span class="eyebrow">本周精选 · ${String(i + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
        ${t.hasChinese ? `<span class="badge zh">中英双语 ${Math.round((t.coverage || 0) * 100)}%</span>` : ''}
        ${t.kind === 'youtube' ? '<span class="badge">YouTube</span>' : '<span class="badge">在线视频</span>'}
      </div>
      <h1 class="hero-title" data-en="${esc(t.title || '')}" data-zh="${esc(t.titleZh || '')}">${esc(titleText(t))}</h1>
      <div class="hero-alt-title" data-alt-en="${esc(t.title || '')}" data-alt-zh="${esc(t.titleZh || '')}"></div>
      <p class="hero-desc clamp-3" data-desc-en="${esc(t.description || '')}" data-desc-zh="${esc(t.descriptionZh || '')}">${esc(descText(t))}</p>
      <div class="hero-meta">
        <span>${esc(t.speaker || 'TED')}</span><i class="dot-sep"></i>
        <span>${esc(t.duration)}</span><i class="dot-sep"></i>
        <span>${esc((t.topics || []).slice(0, 3).map(topicZh).join(' · '))}</span>
      </div>
      <div class="hero-actions">
        <a class="btn primary lg" href="#/talk/${encodeURIComponent(t.id)}">${icon('play')} 开始学习</a>
        <a class="btn lg" href="#/talk/${encodeURIComponent(t.id)}">查看核心观点 ${icon('arrowRight')}</a>
        <a class="btn ghost lg" href="#/studio?ref=${encodeURIComponent(t.id)}">${icon('wand')} 用此结构写稿</a>
      </div>
    </div>
  </div>`;
}

function statStrip(s) {
  return `<div class="stats-strip">
    <div class="stat-tile"><b>${fmtCount(s.talks)}</b><span>全站演讲入库 · 可在线播放</span></div>
    <div class="stat-tile"><b>${fmtCount(s.hours)}<small style="font-size:12px;font-weight:500;color:var(--muted)"> 小时</small></b><span>累计思想时长</span></div>
    <div class="stat-tile"><b>${fmtCount(s.withChinese)}</b><span>场带中文字幕</span></div>
    <div class="stat-tile"><b>${fmtCount(s.topics)}</b><span>个主题 · ${s.categories} 大分类</span></div>
    <div class="stat-tile"><b>${(s.sentences / 10000).toFixed(1)}<small style="font-size:12px;font-weight:500;color:var(--muted)"> 万</small></b><span>句双语精读语料</span></div>
  </div>`;
}

function dailyAndEditorial(home) {
  const d = home.daily;
  const ed = home.editors || [];
  const dailyHtml = d ? `<a class="daily-card" href="#/talk/${encodeURIComponent(d.id)}">
      <div class="daily-media" style="${gradientFor(d.slug)}">
        <img loading="lazy" src="${thumbUrl(d.slug, 720, 480)}" alt="" onerror="this.remove()">
      </div>
      <div class="daily-body">
        <span class="eyebrow">今日一场 · Daily Pick</span>
        <h3 class="clamp-2" data-en="${esc(d.title)}" data-zh="${esc(d.titleZh || '')}">${esc(titleText(d))}</h3>
        <p class="muted small clamp-2" data-desc-en="${esc(d.description || '')}" data-desc-zh="${esc(d.descriptionZh || '')}">${esc(descText(d))}</p>
        <div class="card-meta"><span>${esc(d.speaker)}</span><i class="sep"></i><span>${esc(d.duration)}</span>${d.hasChinese ? '<i class="sep"></i><span style="color:var(--ok)">中字</span>' : ''}</div>
      </div>
    </a>` : '<div class="empty-box">今日推荐准备中</div>';
  const edHtml = `<div class="editorial-card">
    <span class="eyebrow">Editor's Note · 编辑视角</span>
    ${ed.map((x) => `<div class="ed-item"><i></i><span>${esc(x)}</span></div>`).join('')}
    <a class="section-link" href="#/trends" style="margin-top:4px">进入趋势洞察 ${icon('arrowRight')}</a>
  </div>`;
  return `<div class="daily-row">${dailyHtml}${edHtml}</div>`;
}

export async function renderHome(root) {
  const home = state.home;
  if (!home) {
    root.innerHTML = '<div class="container"><div class="empty-state"><h3>站点数据未生成</h3><p>请先运行 <code>python3 -m pipeline.cli site-build</code></p></div></div>';
    return;
  }
  const hero = home.hero || [];
  const stats = home.stats || {};
  const historyTalks = state.history
    .map((h) => ({ talk: state.byId.get(String(h.id)), seconds: h.seconds, at: h.at }))
    .filter((x) => x.talk)
    .slice(0, 12);

  const continueHtml = historyTalks.length ? `<section class="section">
      ${sectionHead('继续学习', '从上次停下的地方接着听', '#/me?tab=history')}
      <div class="rail-shell">
        <button class="rail-arrow prev" type="button" data-rail-dir="-1">‹</button>
        <div class="rail">${historyTalks.map(({ talk, seconds }) => {
          const pct = talk.durationMs ? Math.min(100, Math.round(seconds * 1000 / talk.durationMs * 100)) : 0;
          return talkCard(talk, { progress: pct });
        }).join('')}</div>
        <button class="rail-arrow next" type="button" data-rail-dir="1">›</button>
      </div>
    </section>` : '';

  const collectionsHtml = (home.collections || []).map((col) => railSection({
    title: col.title,
    subtitle: col.subtitle,
    items: col.items,
    link: col.key === 'classics' ? '#/discover?sort=classic' : (col.key === 'english' ? '#/discover?zh=1' : `#/discover?collection=${encodeURIComponent(col.key)}`),
  })).join('');

  const cats = (home.categories || []).slice(0, 10);
  const catsHtml = `<section class="section">
    ${sectionHead('按主题探索', '20 个主分类 · 387 个主题，构建你的知识地图', '#/discover')}
    <div class="cat-grid">
      ${cats.map((c, i) => `<a class="cat-tile" href="#/discover?category=${encodeURIComponent(c.slug)}">
        <span class="cat-en">${esc(c.name || '')}</span>
        <span class="cat-name">${esc(c.nameZh || c.name || '')}</span>
        <span class="cat-count">${fmtCount(c.count)} 场 · ${(c.subs || []).length} 个子主题</span>
        <span class="cat-glyph">${String(i + 1).padStart(2, '0')}</span>
      </a>`).join('')}
    </div>
  </section>`;

  const rising = (home.rising || []).slice(0, 8);
  const maxMom = Math.max(1, ...rising.map((r) => r.momentum || 1));
  const risingHtml = rising.length ? `<section class="section">
    ${sectionHead('正在升温的主题', '按近两年新演讲占比相对历史平均计算', '#/trends', '完整趋势报告')}
    <div class="rising-grid">
      ${rising.map((r) => `<a class="rising-item" href="#/discover?topic=${encodeURIComponent(r.slug)}">
        <div class="r-top"><b>${esc(r.nameZh)}</b><span class="momentum">×${r.momentum}</span></div>
        <div class="r-meta">${esc(r.name)} · 近两年 ${r.recentShare}% · 共 ${r.total} 场</div>
        <div class="r-bar"><i style="width:${Math.min(100, Math.round((r.momentum / maxMom) * 100))}%"></i></div>
      </a>`).join('')}
    </div>
  </section>` : '';

  const speakers = (home.speakers || []).slice(0, 10);
  const speakersHtml = speakers.length ? `<section class="section">
    ${sectionHead('值得追踪的讲者', '同讲者连播 · 建立你的思想谱系')}
    <div class="speaker-row">
      ${speakers.map((s) => `<a class="speaker-chip" href="#/discover?speaker=${encodeURIComponent(s.name)}">
        <span class="avatar">${esc((s.name || 'T').slice(0, 1))}</span>
        <span><b>${esc(s.name)}</b> <span>· ${s.count} 场</span></span>
      </a>`).join('')}
    </div>
  </section>` : '';

  root.innerHTML = `<div class="view">
    <div class="hero-wrap">
      <div class="hero" id="hero">
        ${hero.map((t, i) => heroSlide(t, i, hero.length)).join('')}
        <div class="hero-dots" id="heroDots">${hero.map((_, i) => `<button type="button" data-dot="${i}" class="${i === 0 ? 'active' : ''}" aria-label="第 ${i + 1} 张"></button>`).join('')}</div>
      </div>
      <div class="container" style="padding:0">${statStrip(stats)}</div>
    </div>
    <div class="container">
      ${dailyAndEditorial(home)}
      ${continueHtml}
      ${collectionsHtml}
      ${catsHtml}
      ${risingHtml}
      ${speakersHtml}
    </div>
  </div>`;

  // hero 轮播
  const heroEl = root.querySelector('#hero');
  const slides = [...root.querySelectorAll('.hero-slide')];
  const dots = [...root.querySelectorAll('#heroDots button')];
  let cur = 0;
  let timer = null;
  const show = (i) => {
    cur = (i + slides.length) % slides.length;
    slides.forEach((s, idx) => s.classList.toggle('active', idx === cur));
    dots.forEach((d, idx) => d.classList.toggle('active', idx === cur));
  };
  const start = () => { stop(); if (slides.length > 1) timer = setInterval(() => show(cur + 1), 7000); };
  const stop = () => { if (timer) clearInterval(timer); timer = null; };
  dots.forEach((d) => d.addEventListener('click', () => { show(Number(d.dataset.dot)); start(); }));
  if (heroEl) {
    heroEl.addEventListener('mouseenter', stop);
    heroEl.addEventListener('mouseleave', start);
  }
  start();

  applyLanguage(root);
  return () => stop();
}
