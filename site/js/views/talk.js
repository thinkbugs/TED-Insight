import {
  state, esc, titleText, altTitleText, descText, topicZh, fmtTime, fmtDuration,
  user, applyLanguage, toast, hasAIKey, topicEn,
} from '../store.js';
import { icon, talkCard, emptyState } from '../ui.js';
import { thumbUrl, fetchTalkJson, fetchInsight, generateInsight, backendAvailable } from '../api.js';
import { openSettingsDialog } from '../dialog.js';
import { findSentenceIndex } from '../../../web/engine.js';

const SUB_MODES = [['both', '双语'], ['zh', '仅中'], ['en', '仅英'], ['off', '字幕关']];
const SPEEDS = [0.6, 0.8, 1, 1.15, 1.3, 1.5];
// 穿透顺序：思维链路 → 深度分析 → 认知架构 → 价值模型 → 演讲模型 → 逐句精读 → 关联延伸
const TABS = [
  ['chain', '思维链路', 'route'],
  ['analysis', '深度分析', 'sparkles'],
  ['cognitive', '认知架构', 'layers'],
  ['value', '价值模型', 'heart'],
  ['model', '演讲模型', 'mic'],
  ['transcript', '逐句精读', 'book'],
  ['related', '关联延伸', 'grid'],
];

const VALUE_COLORS = {
  self: ['#5ac8fa', '#1763c9'],
  relationship: ['#bf5af2', '#6b2cbf'],
  survival: ['#ff9f0a', '#c46b00'],
  organization: ['#30d158', '#148b35'],
  society: ['#ff6b6b', '#c93636'],
  environment: ['#64d2ff', '#0a84ff'],
};
const VALUE_FALLBACK_COLORS = Object.values(VALUE_COLORS);

function safe(s) { return String(s ?? ''); }

function highlightWords(en) {
  return esc(en || '').replace(/([A-Za-z][A-Za-z'-]+)/g, '<span class="w" data-word="$1">$1</span>');
}

function bytesTime(s) { return String(s || ''); }

function computeRelated(talk) {
  const topics = new Set(talk.topics || []);
  const scored = [];
  for (const t of state.talks) {
    if (String(t.id) === String(talk.id)) continue;
    let score = 0;
    for (const tp of t.topics || []) if (topics.has(tp)) score += 2;
    if (t.speaker && t.speaker === talk.speaker) score += 4;
    if (score > 0) scored.push([score + (t.hasChinese ? 0.2 : 0), t]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  const same = state.talks.filter((t) => t.speaker && t.speaker === talk.speaker && String(t.id) !== String(talk.id)).slice(0, 12);
  return { related: scored.slice(0, 12).map((x) => x[1]), same };
}

export async function renderTalk(root, rawId, params = {}) {
  // 允许传 slug 或数字/自定义 id
  let info = state.byId.get(String(rawId)) || state.talks.find((t) => t.slug === rawId) || null;
  let id = info ? String(info.id) : String(rawId);

  root.innerHTML = `<div class="loading-view">
    <div class="skeleton" style="height:26px;width:160px;margin-bottom:16px"></div>
    <div class="skeleton" style="height:46px;width:min(760px,90%);margin-bottom:12px"></div>
    <div class="skeleton skel-hero" style="height:min(56vh,540px)"></div>
    <div class="skeleton" style="height:150px;margin-top:22px"></div>
  </div>`;
  window.scrollTo(0, 0);

  let talkRaw, insight;
  try {
    talkRaw = await fetchTalkJson(id);
    // 本地完整版/桌面端：服务端解析（当前用户的 AI 解析 / 本地解析）优先于数据包内嵌的本地解析，保证刷新后仍能看到 AI 结果
    if (backendAvailable()) insight = await fetchInsight(id).catch(() => null);
    if (!insight) insight = talkRaw.insight || null;
    if (!insight) insight = await fetchInsight(id).catch(() => null);
  } catch (e) {
    root.innerHTML = `<div class="container"><div class="empty-state"><h3>无法加载这场演讲</h3><p class="muted">${esc(e.message)}</p><div style="margin-top:16px"><a class="btn" href="#/discover">返回发现</a></div></div></div>`;
    return;
  }
  if (!info) {
    info = state.byId.get(String(talkRaw.id)) || state.talks.find((t) => t.slug === talkRaw.slug) || {
      id: String(talkRaw.id), slug: talkRaw.slug || '', title: talkRaw.title || '', titleZh: talkRaw.titleZh || '',
      speaker: talkRaw.speaker || '', durationMs: talkRaw.durationMs || 0, topics: talkRaw.topics || [],
    };
  }
  const viewTalk = {
    ...info,
    id: String(talkRaw.id || id),
    slug: info.slug || talkRaw.slug || '',
    title: info.title || talkRaw.title || '',
    titleZh: info.titleZh || talkRaw.titleZh || '',
    speaker: info.speaker || talkRaw.speaker || '',
    durationMs: talkRaw.durationMs || info.durationMs || 0,
    topics: (talkRaw.topics && talkRaw.topics.length ? talkRaw.topics : (info.topics || [])),
    description: info.description || talkRaw.description || '',
    descriptionZh: info.descriptionZh || '',
    media: talkRaw.media || '',
    streamUrl: talkRaw.streamUrl || info.streamUrl || '',
    youtubeId: talkRaw.youtubeId || info.youtubeId || '',
    kind: info.kind || (talkRaw.youtubeId ? 'youtube' : 'hls'),
    hasChinese: !!(talkRaw.sentences || []).some((s) => s.zh),
    coverage: info.coverage || (talkRaw.sentences || []).filter((s) => s.zh).length / Math.max(1, (talkRaw.sentences || []).length),
    sentenceCount: (talkRaw.sentences || []).length,
    year: info.year || Number(String(info.publishedAt || '').slice(0, 4)) || 0,
  };
  const sentences = talkRaw.sentences || [];
  state.currentTalk = viewTalk;
  state.currentInsight = insight;

  if (!insight) {
    // 极端兜底：服务端未返回 insight
    insight = {
      engine: 'local', engineLabel: '本地规则解析', model: '', generatedAt: 0,
      core: { oneLiner: titleText(viewTalk), thesis: titleText(viewTalk), abstract: descText(viewTalk) || titleText(viewTalk), takeaways: [], questions: [], whyItMatters: '', keywords: [] },
      cognitive: { layers: [] }, valueModel: { title: '', origin: {}, summary: '', layers: [], links: [], problems: [], tensions: [], applications: [] }, thoughtChain: [], speechModel: { title: '', hook: '', structure: [], rhetoric: [], rhythm: { metric: '', value: 0, note: '' }, persuasion: [], template: '' },
      quotes: [], vocab: [], deepAnalysis: { summary: '', strengths: [], blindSpots: [], counterarguments: [], applications: [], followUps: [] },
    };
  }
  let aiWarn = '';
  const related = computeRelated(viewTalk);
  const savedSeconds = Number(state.progress[viewTalk.id] || 0);
  user.touchHistory(viewTalk, savedSeconds);

  // ---- 页面壳 ----
  root.innerHTML = `<div class="view talk-page">
    <div class="container">
      <div class="talk-crumb">
        <a class="back-link" href="#/discover">${icon('arrowLeft')} 返回发现</a>
        <div class="talk-actions">
          <button class="btn sm ghost" type="button" data-fav-talk>${icon('star')} <span>收藏演讲</span></button>
          <button class="btn sm ghost" type="button" data-copy-url>${icon('share')} 分享</button>
          <a class="btn sm ghost" href="#/english?talk=${encodeURIComponent(viewTalk.id)}">${icon('layers')} 英语工坊</a>
          <button class="btn sm ghost" type="button" id="btnClassicRead">${icon('book')} 经典精读模式</button>
        </div>
      </div>

      <div class="talk-head">
        <div class="chips-row" style="margin-bottom:10px">
          ${(viewTalk.topics || []).slice(0, 6).map((s) => `<a class="chip small" href="#/discover?topic=${encodeURIComponent(s)}">${esc(topicZh(s))}</a>`).join('')}
          ${viewTalk.hasChinese ? `<span class="badge zh">中英双语 ${Math.round((viewTalk.coverage || 0) * 100)}%</span>` : '<span class="badge">英文原声</span>'}
          ${viewTalk.youtubeId ? '<span class="badge">YouTube 外链</span>' : (viewTalk.media || '').endsWith('.mp4') ? '<span class="badge accent">本地视频</span>' : '<span class="badge">在线 HLS</span>'}
        </div>
        <h1 class="talk-title-main" data-en="${esc(viewTalk.title || '')}" data-zh="${esc(viewTalk.titleZh || '')}">${esc(titleText(viewTalk))}</h1>
        <div class="talk-alt-title" data-alt-en="${esc(viewTalk.title || '')}" data-alt-zh="${esc(viewTalk.titleZh || '')}"></div>
        <div class="talk-meta-line">
          <span>${esc(viewTalk.speaker || 'TED')}</span><i class="dot-sep"></i>
          <span>${fmtDuration(viewTalk.durationMs)}</span>
          ${viewTalk.year ? `<i class="dot-sep"></i><span>${viewTalk.year}</span>` : ''}
          ${viewTalk.zhTag ? `<i class="dot-sep"></i><span>字幕 ${esc(viewTalk.zhTag)}</span>` : ''}
        </div>
      </div>

      <div class="talk-stage-grid">
        <div class="stage-wrap">
          <div class="stage" id="stage">
            <video id="video" playsinline preload="metadata"></video>
            <iframe id="ytFrame" hidden allow="autoplay; encrypted-media; picture-in-picture; fullscreen" title="YouTube"></iframe>
            <div class="sub-overlay mode-both${sentences.length ? '' : ' hide'}" id="subOverlay">
              <div class="sub-zh" id="subZh"></div>
              <div class="sub-en" id="subEn"></div>
            </div>
            <button class="stage-big-play" id="bigPlay" type="button" aria-label="播放">${icon('play')}</button>
            <div class="player-notice" id="playerNotice" hidden></div>
            <div class="dict-box" id="dictBox" hidden></div>
            <div class="player-controls" id="controls">
              <div class="seek-row">
                <input id="seek" type="range" min="0" max="1000" value="0" step="1" aria-label="播放进度">
                <span class="time-label" id="timeLabel">0:00 / ${fmtTime((viewTalk.durationMs || 0) / 1000)}</span>
              </div>
              <div class="ctrl-row">
                <button class="ctrl-btn" type="button" id="btnPrev" title="上一句 (←)">${icon('prev')}</button>
                <button class="ctrl-btn play" type="button" id="btnPlay" title="播放 / 暂停 (空格)">${icon('play')}</button>
                <button class="ctrl-btn" type="button" id="btnNext" title="下一句 (→)">${icon('next')}</button>
                <button class="ctrl-btn" type="button" id="btnLoop" title="单句循环 (R)">${icon('loop')}</button>
                <span class="spacer"></span>
                <button class="ctrl-btn" type="button" id="btnMute" title="静音">${icon('volume')}</button>
                <select class="ctrl-select" id="speedSel" title="倍速">
                  ${SPEEDS.map((v) => `<option value="${v}"${Number(state.settings.speed) === v ? ' selected' : ''}>${v}×</option>`).join('')}
                </select>
                <select class="ctrl-select" id="subModeSel" title="字幕模式">
                  ${SUB_MODES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}
                </select>
                <button class="ctrl-btn" type="button" id="btnFull" title="全屏">${icon('expand')}</button>
              </div>
            </div>
          </div>
          <div class="stage-info-row">
            <span class="pill">${sentences.length ? `${sentences.length} 句` : '无 TED 字幕'}</span>
            <span class="pill">${viewTalk.hasChinese ? `中文 ${Math.round((viewTalk.coverage || 0) * 100)}%` : '英文原声'}</span>
            <span class="pill">${fmtDuration(viewTalk.durationMs)}</span>
            <span class="pill" id="mediaPill">${viewTalk.youtubeId ? 'YouTube 外链' : (viewTalk.media || '').endsWith('.mp4') ? '本地 mp4' : '在线 HLS'}</span>
            <span class="spacer"></span>
            ${sentences.length ? `<span class="muted small">点击任意英文词可查词 · 点击句子可跳转 · <a class="link-btn" href="#/english?talk=${encodeURIComponent(viewTalk.id)}">进入英语工坊</a></span>` : ''}
          </div>
        </div>

        <aside class="talk-side">
          <div class="side-card">
            <h4>本场数据</h4>
            <div class="quick-facts">
              <div class="quick-fact"><b>${sentences.length}</b><span>逐句字幕</span></div>
              <div class="quick-fact"><b>${viewTalk.hasChinese ? `${Math.round((viewTalk.coverage || 0) * 100)}%` : '—'}</b><span>中文覆盖</span></div>
              <div class="quick-fact"><b>${(insight.thoughtChain || []).length}</b><span>思维链路节点</span></div>
              <div class="quick-fact"><b>${((insight.speechModel || {}).rhetoric || []).length}</b><span>修辞/技巧</span></div>
            </div>
          </div>
          <div class="side-card" id="sideEngine"></div>
          <div class="side-card">
            <h4>学习路径建议</h4>
            <div class="side-meta-list">
              <div class="row"><span>① 先看</span><span>核心观点 · 建立框架</span></div>
              <div class="row"><span>② 再听</span><span>逐句精读 · 跟读模仿</span></div>
              <div class="row"><span>③ 拆解</span><span>认知架构 + 价值模型</span></div>
              <div class="row"><span>④ 输出</span><span>用演讲模型写新稿</span></div>
            </div>
            <a class="btn sm ghost" href="#/studio?ref=${encodeURIComponent(viewTalk.id)}">${icon('wand')} 进入演讲工坊</a>
          </div>
        </aside>
      </div>

      <section class="core-section">
        <div id="coreCard" class="core-card"></div>
      </section>

      <div class="talk-tabs-bar">
        <div class="talk-tabs" id="talkTabs">
          ${TABS.map(([k, l, ic]) => `<button type="button" data-tab="${k}">${icon(ic)} ${l}</button>`).join('')}
        </div>
      </div>
      <div class="tab-panel" id="tabPanel"></div>
    </div>
  </div>`;

  // ============================================================ 播放器
  const stage = root.querySelector('#stage');
  const video = root.querySelector('#video');
  const ytFrame = root.querySelector('#ytFrame');
  const subOverlay = root.querySelector('#subOverlay');
  const subZh = root.querySelector('#subZh');
  const subEn = root.querySelector('#subEn');
  const noticeEl = root.querySelector('#playerNotice');
  const seek = root.querySelector('#seek');
  const timeLabel = root.querySelector('#timeLabel');
  const btnPlay = root.querySelector('#btnPlay');
  const bigPlay = root.querySelector('#bigPlay');
  const btnMute = root.querySelector('#btnMute');
  const speedSel = root.querySelector('#speedSel');
  const subModeSel = root.querySelector('#subModeSel');
  const dictBox = root.querySelector('#dictBox');

  let hls = null;
  let mediaMode = 'none';
  let curIdx = -1;
  let loopSentence = false;
  let subMode = 'both';
  let tickCount = 0;
  let lastSave = Date.now();
  let resumeApplied = false;
  let durationSec = (viewTalk.durationMs || 0) / 1000;
  let cleaned = false;

  function showNotice(title, sub = '') {
    noticeEl.hidden = false;
    noticeEl.innerHTML = `<b>${esc(title)}</b>${sub ? esc(sub) : ''}`;
  }
  function hideNotice() { noticeEl.hidden = true; }

  function setTimeLabel() {
    const cur = mediaMode === 'youtube' ? 0 : (video.currentTime || 0);
    timeLabel.textContent = `${fmtTime(cur)} / ${fmtTime(durationSec)}`;
  }

  function updateSubtitle(ms) {
    if (!sentences.length) { subOverlay.classList.add('hide'); return; }
    if (subMode === 'off') { subOverlay.classList.add('hide'); return; }
    subOverlay.classList.remove('hide');
    const idx = findSentenceIndex(sentences, ms);
    const s = idx >= 0 ? sentences[idx] : null;
    if (!s) { subZh.textContent = ''; subEn.textContent = ''; return; }
    const zh = s.zh || '';
    const en = s.en || '';
    if (zh) {
      subZh.textContent = zh;
      subEn.textContent = en;
      subZh.style.display = '';
      subEn.style.display = subMode === 'zh' ? 'none' : '';
    } else {
      subZh.textContent = en;
      subEn.textContent = '';
      subZh.style.display = '';
      subEn.style.display = 'none';
    }
  }

  function setActiveRow(idx) {
    const rows = root.querySelectorAll('.transcript-list .t-row');
    if (curIdx >= 0 && rows[curIdx]) rows[curIdx].classList.remove('active');
    curIdx = idx;
    if (idx >= 0 && rows[idx]) {
      rows[idx].classList.add('active');
      if (root.querySelector('#followChk')?.checked && !video.paused) {
        rows[idx].scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }
  }

  function tick() {
    if (cleaned) return;
    const ms = Math.round((video.currentTime || 0) * 1000);
    if (Number.isFinite(video.duration) && video.duration > 0) durationSec = video.duration;
    timeLabel.textContent = `${fmtTime(ms / 1000)} / ${fmtTime(durationSec)}`;
    if (durationSec) seek.value = String(Math.min(1000, Math.round(ms / (durationSec * 1000) * 1000)));
    const idx = findSentenceIndex(sentences, ms);
    if (idx !== curIdx) setActiveRow(idx);
    updateSubtitle(ms);
    // 单句循环
    const s = sentences[idx];
    if (s && loopSentence && ms > s.endMs) {
      video.currentTime = s.startMs / 1000;
      return;
    }
    // 进度 & 历史
    tickCount++;
    const now = Date.now();
    if (now - lastSave > 4000) {
      lastSave = now;
      const sec = Math.round(video.currentTime || 0);
      if (sec > 0) {
        user.setProgress(viewTalk.id, sec);
        if (tickCount % 5 === 0) user.touchHistory(viewTalk, sec);
      }
    }
  }

  function seekMs(ms) {
    if (!Number.isFinite(ms)) return;
    if (mediaMode === 'youtube') { toast('YouTube 外链视频请使用画面内控件', 2200); return; }
    if (mediaMode === 'none') return;
    const t = Math.max(0, ms / 1000);
    try { video.currentTime = Math.min(t, Math.max(0, durationSec - 0.1)); } catch { /* ignore */ }
    stage.classList.add('show-controls');
    setTimeout(() => stage.classList.remove('show-controls'), 2200);
    updateSubtitle(ms);
  }

  function stepSentence(dir) {
    if (!sentences.length) return;
    const base = curIdx >= 0 ? curIdx : findSentenceIndex(sentences, Math.round((video.currentTime || 0) * 1000));
    const idx = Math.max(0, Math.min(sentences.length - 1, base + dir));
    const s = sentences[idx];
    if (s) { seekMs(s.startMs); curIdx = idx; setActiveRow(idx); }
  }

  function togglePlay() {
    if (mediaMode === 'youtube' || mediaMode === 'none') {
      if (mediaMode === 'youtube') toast('YouTube 外链视频请使用画面内控件播放', 2200);
      return;
    }
    if (video.paused) video.play().catch((e) => toast(`播放失败：${e.message}`, 2600));
    else video.pause();
  }

  function setPlayIcon() {
    btnPlay.innerHTML = video.paused ? icon('play') : icon('pause');
  }
  function saveNow() {
    if (mediaMode === 'youtube' || mediaMode === 'none') return;
    const sec = Math.round(video.currentTime || 0);
    if (sec > 0) { user.setProgress(viewTalk.id, sec); user.touchHistory(viewTalk, sec); }
  }

  if (viewTalk.slug && !viewTalk.youtubeId) {
    video.poster = thumbUrl(viewTalk.slug, 1280, 720);
  }
  if (bigPlay) bigPlay.addEventListener('click', togglePlay);

  // 媒体源
  if (viewTalk.media) {
    video.src = '/' + viewTalk.media;
    mediaMode = /\.mp4(\?|$)/.test(viewTalk.media) ? 'local' : 'local-audio';
  } else if (viewTalk.streamUrl) {
    const src = viewTalk.streamUrl;
    // 仅 Apple WebKit（Safari / macOS WKWebView）优先原生 HLS；Chrome / Edge / Windows WebView2 继续使用 hls.js
    const isAppleWebKit = /Apple/.test(navigator.vendor || '') && !/Chrome|Chromium|Edg|OPR/.test(navigator.userAgent || '');
    const prefersNativeHls = isAppleWebKit && !!video.canPlayType('application/vnd.apple.mpegurl');
    if (prefersNativeHls) {
      video.src = src;
      mediaMode = 'native';
    } else if (window.Hls && window.Hls.isSupported()) {
      hls = new window.Hls({ capLevelToPlayerSize: true, maxBufferLength: 30 });
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(window.Hls.Events.ERROR, (_evt, data) => {
        if (!data || !data.fatal || !hls) return;
        if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) { hls.startLoad(); return; }
        if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) { hls.recoverMediaError(); return; }
        showNotice('在线视频加载失败', `可重试或打开原始页面。${data.details || ''}`);
      });
      mediaMode = 'hls';
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
      mediaMode = 'native';
    } else {
      showNotice('当前浏览器不支持在线 HLS 播放', '请使用 Chrome / Safari / Edge 最新版本');
      bigPlay?.classList.add('hide');
    }
  } else if (viewTalk.youtubeId) {
    video.hidden = true;
    subOverlay.classList.add('hide');
    stage.classList.add('yt');
    ytFrame.src = `https://www.youtube.com/embed/${encodeURIComponent(viewTalk.youtubeId)}?rel=0&modestbranding=1`;
    ytFrame.hidden = false;
    mediaMode = 'youtube';
    bigPlay?.classList.add('hide');
    showNotice('YouTube 外链视频', '使用画面内 YouTube 控件播放；本场无 TED 逐句字幕。');
  } else {
    showNotice('本场暂无可用媒体源', '可回到目录浏览其他演讲。');
    bigPlay?.classList.add('hide');
  }

  const mediaPill = root.querySelector('#mediaPill');
  if (mediaPill) {
    mediaPill.textContent = mediaMode === 'hls' ? '在线 HLS · hls.js'
      : mediaMode === 'native' ? '在线 HLS · 原生'
      : mediaMode === 'local' ? '本地 mp4'
      : mediaMode === 'youtube' ? 'YouTube 外链'
      : mediaPill.textContent;
  }

  // 事件绑定
  video.addEventListener('play', () => { hideNotice(); setPlayIcon(); bigPlay?.classList.add('hide'); });
  video.addEventListener('pause', () => { setPlayIcon(); saveNow(); if (mediaMode !== 'youtube' && mediaMode !== 'none') bigPlay?.classList.remove('hide'); });
  video.addEventListener('timeupdate', tick);
  video.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(video.duration) && video.duration > 0) durationSec = video.duration;
    setTimeLabel();
    if (!resumeApplied && savedSeconds > 5 && savedSeconds < durationSec - 10) {
      resumeApplied = true;
      try { video.currentTime = savedSeconds; } catch { /* ignore */ }
      toast(`已从上次位置 ${fmtTime(savedSeconds)} 继续`, 2200);
    }
    tick();
  });
  video.addEventListener('ended', () => { setPlayIcon(); saveNow(); });
  video.addEventListener('error', () => {
    if (mediaMode === 'hls') return;
    showNotice('媒体加载失败', '可尝试刷新或切换其他演讲。');
  });

  btnPlay.addEventListener('click', togglePlay);
  root.querySelector('#btnPrev').addEventListener('click', () => stepSentence(-1));
  root.querySelector('#btnNext').addEventListener('click', () => stepSentence(1));
  root.querySelector('#btnLoop').addEventListener('click', (e) => {
    loopSentence = !loopSentence;
    e.currentTarget.classList.toggle('active', loopSentence);
    toast(loopSentence ? '单句循环：开' : '单句循环：关', 1400);
  });
  btnMute.addEventListener('click', () => {
    video.muted = !video.muted;
    btnMute.innerHTML = video.muted ? icon('mute') : icon('volume');
  });
  seek.addEventListener('input', () => {
    if (mediaMode === 'youtube' || mediaMode === 'none') return;
    video.currentTime = Number(seek.value) / 1000 * durationSec;
  });
  speedSel.addEventListener('change', () => {
    const v = Number(speedSel.value);
    video.playbackRate = v;
    user.saveSettings({ speed: v });
  });
  subModeSel.addEventListener('change', () => {
    subMode = subModeSel.value;
    subOverlay.classList.toggle('hide', subMode === 'off' || !sentences.length);
    if (subMode !== 'off') updateSubtitle(Math.round((video.currentTime || 0) * 1000));
  });
  root.querySelector('#btnFull').addEventListener('click', () => {
    if (stage.requestFullscreen) stage.requestFullscreen().catch(() => {});
  });

  function onKey(e) {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (document.querySelector('dialog[open]')) return;
    if (e.key === ' ') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepSentence(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); stepSentence(1); }
    else if (e.key === 'r' || e.key === 'R') { root.querySelector('#btnLoop')?.click(); }
  }
  document.addEventListener('keydown', onKey);

  // ============================================================ 词义查询
  async function openWord(word, event) {
    const w = String(word || '').replace(/^[^A-Za-z]+|[^A-Za-z'-]+$/g, '');
    if (!w) return;
    if (event) { event.stopPropagation(); }
    dictBox.hidden = false;
    dictBox.innerHTML = `<div class="dict-head"><b>${esc(w)}</b><button class="dict-close" type="button" data-dict-close>×</button></div><div class="dict-body">查询中…</div>`;
    dictBox.querySelector('[data-dict-close]')?.addEventListener('click', (e) => { e.stopPropagation(); dictBox.hidden = true; });
    try {
      const r = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(w.toLowerCase())}`);
      if (r.status === 404) throw new Error('NOT_FOUND');
      if (!r.ok) throw new Error(String(r.status));
      const data = await r.json();
      const e = (data || [])[0] || {};
      const ph = e.phonetic || (e.phonetics || []).map((p) => p.text).find(Boolean) || '';
      const defs = (e.meanings || []).slice(0, 3).map((m) =>
        `<div class="dict-def"><span>${esc(m.partOfSpeech || '')}</span> ${esc((m.definitions || [])[0]?.definition || '')}</div>`).join('');
      dictBox.innerHTML = `<div class="dict-head"><b>${esc(e.word || w)}</b> <span class="muted small">${esc(ph)}</span><button class="dict-close" type="button" data-dict-close>×</button></div>
        <div class="dict-body">${defs || '<span class="muted">未查到释义</span>'}</div>
        <div class="dict-actions"><button class="btn sm accent" type="button" data-vocab-add="${esc(w)}">${icon('plus')} 加入生词本</button></div>`;
      dictBox.querySelector('[data-dict-close]')?.addEventListener('click', (ev) => { ev.stopPropagation(); dictBox.hidden = true; });
      dictBox.querySelector('[data-vocab-add]')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const meaning = [ph, ...(e.meanings || []).slice(0, 2).map((m) => `[${m.partOfSpeech}] ${(m.definitions || [])[0]?.definition || ''}`)].join('\n');
        user.addVocab(w, meaning, viewTalk.id, '');
        toast(`已加入生词本：${w}`, 1800);
        dictBox.hidden = true;
      });
    } catch (err) {
      const msg = err.message === 'NOT_FOUND'
        ? '词典暂未收录该词（可能是人名、专有名词或变形）。'
        : `查询失败（${err.message}），可能是网络受限。`;
      dictBox.innerHTML = `<div class="dict-head"><b>${esc(w)}</b><button class="dict-close" type="button" data-dict-close>×</button></div>
        <div class="dict-body muted">${esc(msg)}</div>`;
      dictBox.querySelector('[data-dict-close]')?.addEventListener('click', (ev) => { ev.stopPropagation(); dictBox.hidden = true; });
    }
  }

  // ============================================================ 核心观点 / 侧栏引擎 / 标签页
  function coreHtml() {
    const c = insight.core || {};
    const isAI = insight.engine === 'ai';
    const takeawayHtml = (c.takeaways || []).map((tk, i) => `<div class="takeaway">
        <span class="tk-num">0${i + 1} / KEY POINT</span>
        <h4>${esc(tk.title || '')}</h4>
        <p>${esc(tk.detail || '')}</p>
      </div>`).join('');
    const qHtml = (c.questions || []).map((q) => `<li>${esc(q)}</li>`).join('');
    const kw = (c.keywords || []).map((k) => `<span class="kw"><b>${esc(k.en || '')}</b>${k.zh ? `<span>${esc(k.zh)}</span>` : ''}</span>`).join('');
    const engineBadge = isAI
      ? `<span class="badge ai">${icon('sparkles')} AI 深度解析${insight.model ? ` · ${esc(insight.model)}` : ''}</span>`
      : `<span class="badge local">${icon('layers')} 本地规则解析</span>`;
    const staticMode = !backendAvailable();
    const notice = staticMode
      ? '当前为 GitHub Pages 静态浏览版：本页已内置本地规则解析（核心观点 · 认知架构 · 价值模型 · 思维链路 · 演讲模型 · 深度分析）；AI 深度解析与账号配置请在本地完整服务使用。'
      : (isAI
        ? `本页由 ${esc(insight.model || 'AI')} 基于演讲简介与字幕生成，可重新生成刷新增益。`
        : (hasAIKey()
          ? '已检测到 AI Key：点击右侧「生成 AI 深度解析」，获得论证评估、反例与跨语境迁移的完整报告。'
          : '当前为本地规则解析（离线可用）。配置 AI Key 后可生成更深入的论证评估、反例分析与迁移建议。'));
    return `
      <div class="core-head">
        <span class="eyebrow">Core Idea · 核心观点阐述</span>
        ${engineBadge}
        <span class="muted small">${insight.engine === 'local' ? '快速理解这场演讲在讲什么' : '层层穿透 · 可执行洞察'}</span>
      </div>
      <div class="core-one">${esc(c.oneLiner || titleText(viewTalk))}</div>
      <div class="core-abstract">${esc(c.abstract || descText(viewTalk))}</div>
      ${takeawayHtml ? `<div class="core-grid">${takeawayHtml}</div>` : ''}
      <div class="core-bottom">
        <div class="core-block">
          <h4>演讲试图回答的问题</h4>
          <ul class="core-questions">${qHtml}</ul>
        </div>
        <div class="core-block">
          <h4>为什么值得看</h4>
          <p class="core-why">${esc(c.whyItMatters || '')}</p>
          ${kw ? `<div class="core-keywords">${kw}</div>` : ''}
        </div>
      </div>
      <div class="core-ai-row">
        <span class="notice">${notice}</span>
        <span class="spacer"></span>
        ${staticMode ? '' : `<button class="btn sm ghost" type="button" data-open-settings>${icon('user')} 配置 AI（用户中心）</button>
        <button class="btn sm ${isAI ? 'ghost' : 'accent'}" type="button" data-ai-regen>${icon('sparkles')} ${isAI ? '重新生成 AI 解析' : '生成 AI 深度解析'}</button>`}
      </div>
      ${aiWarn ? `<div class="warn-box">${esc(aiWarn)}</div>` : ''}`;
  }

  function engineCardHtml() {
    if (!backendAvailable()) {
      return `<h4>解析引擎</h4>
        <div><span class="badge local">${icon('layers')} 内置本地规则解析</span></div>
        <p class="muted small">当前为 GitHub Pages 静态浏览版：本场核心观点、认知架构、价值模型、思维链路、演讲模型与深度分析已内嵌在数据中；AI 深度生成与演讲工坊请在本地完整服务使用。</p>`;
    }
    const isAI = insight.engine === 'ai';
    return `<h4>AI 解析引擎</h4>
      <div><span class="badge ${isAI ? 'ai' : 'local'}">${icon('sparkles')} ${esc(insight.engineLabel || (isAI ? 'AI 深度解析' : '本地规则解析'))}</span>
      ${insight.model ? `<span class="muted small" style="margin-left:6px">${esc(insight.model)}</span>` : ''}</div>
      <p class="muted small">${isAI ? '已结合字幕与简介进行深度生成，涵盖核心观点、认知架构、价值模型、思维链路与演讲模型。' : '基于标题、简介与字幕结构自动解析；配置 AI Key 可升级为深度报告。'}</p>
      <button class="btn sm ${isAI ? 'ghost' : 'accent'}" type="button" data-ai-regen>${icon('sparkles')} ${isAI ? '重新生成' : '生成 AI 深度解析'}</button>
      <a class="btn sm ghost" href="#/studio?ref=${encodeURIComponent(viewTalk.id)}">${icon('wand')} 用此模型写演讲稿</a>`;
  }

  function paintCore() {
    const el = root.querySelector('#coreCard');
    if (el) el.innerHTML = coreHtml();
    const se = root.querySelector('#sideEngine');
    if (se) se.innerHTML = engineCardHtml();
    applyLanguage(root);
  }

  function updateFavButtons() {
    const on = user.isFavTalk(viewTalk.id);
    root.querySelectorAll('[data-fav-talk]').forEach((b) => {
      b.innerHTML = `${icon(on ? 'star' : 'star')} <span>${on ? '已收藏' : '收藏演讲'}</span>`;
      b.classList.toggle('active', on);
    });
  }

  // ---- tabs html ----
  function transcriptHtml() {
    if (!sentences.length) {
      return `<div class="panel-card">${emptyState('这场没有 TED 逐句字幕', viewTalk.youtubeId ? 'YouTube 外链演讲未提供 TED 字幕；你仍可观看视频或使用演讲工坊。' : '字幕轨缺失，当前可观看视频与查看核心观点。', `<a class="btn" href="#/discover?zh=1">去看带中文字幕的演讲</a>`)}</div>`;
    }
    const noZh = !sentences.some((s) => (s.zh || '').trim());
    const staticMode = !backendAvailable();
    return `${noZh ? `<div class="warn-box" style="margin-bottom:12px;display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        本场暂无中文字幕（有英文字幕）。${staticMode ? '静态浏览版暂不支持在线生成字幕。' : `${hasAIKey() ? '可用 AI 或机器翻译生成对应中文字幕。' : '可一键用机器翻译生成高质量中文字幕。'}
        <button class="btn sm accent" type="button" data-gen-zh>${icon('sparkles')} 生成中文字幕</button>`}
      </div>` : ''}<div class="transcript-tools">
        <label class="transcript-search">${icon('search')}<input id="trSearch" type="search" placeholder="在本场字幕中搜索…" autocomplete="off"></label>
        <label class="muted small" style="display:inline-flex;align-items:center;gap:6px"><input id="followChk" type="checkbox" checked> 跟随滚动</label>
        <span class="muted small" id="trCount">${sentences.length} 句</span>
        <span class="spacer"></span>
        <span class="muted small">${viewTalk.hasChinese ? '点击句子跳转 · 点击英文单词查词 · ☆ 收藏句子' : '英文字幕 · 点击英文单词查词'}</span>
      </div>
      <div class="panel-card" style="padding:10px 12px">
        <div class="transcript-list" id="transcriptList">${sentences.map((s, i) => rowHtml(s, i)).join('')}</div>
      </div>`;
  }
  function rowHtml(s, i) {
    const fav = user.isFavSentence(viewTalk.id, s.startMs);
    return `<div class="t-row" data-idx="${i}" data-ms="${s.startMs}">
      <div class="t-time">${fmtTime(s.startMs / 1000)}</div>
      <div class="t-text">
        ${s.zh ? `<div class="t-zh">${esc(s.zh)}</div>` : ''}
        <div class="t-en">${highlightWords(s.en || '')}</div>
      </div>
      <div class="t-act">
        <button class="t-mini-btn${fav ? ' on' : ''}" type="button" data-fav-sent="${i}" title="${fav ? '取消收藏' : '收藏本句'}">${fav ? '★' : '☆'}</button>
      </div>
    </div>`;
  }

  function cognitiveHtml() {
    const layers = insight.cognitive?.layers || [];
    if (!layers.length) return `<div class="panel-card">${emptyState('暂无认知架构数据', '配置 AI Key 后可生成更完整的 L1–L5 认知层级。')}</div>`;
    return `<div class="section-head" style="margin-bottom:14px">
        <div><h2>认知架构 · 层层穿透</h2><div class="sub">从现象 → 概念 → 论证 → 模型 → 应用，点击层级展开/收起</div></div>
        <button class="btn sm accent" type="button" data-ai-regen>${icon('sparkles')} ${insight.engine === 'ai' ? '重新生成' : 'AI 深化'}</button>
      </div>
      <div class="ladder">
        ${layers.map((l, i) => `<details class="layer-card"${i < 2 ? ' open' : ''}>
          <summary class="layer-summary">
            <div class="layer-level">${esc(l.level || `L${i + 1}`)}</div>
            <div class="l-text"><h3>${esc(l.name || '')}</h3><p>${esc(l.summary || '')}</p></div>
            <span class="layer-caret">⌄</span>
          </summary>
          <div class="layer-body">
            <ul class="layer-points">${(l.points || []).map((p) => `<li>${esc(typeof p === 'string' ? p : JSON.stringify(p))}</li>`).join('')}</ul>
          </div>
        </details>${i < layers.length - 1 ? '<div class="layer-connect"></div>' : ''}`).join('')}
      </div>`;
  }

  function valueHtml() {
    const vm = insight.valueModel || {};
    const layersRaw = Array.isArray(vm.layers) ? vm.layers : [];
    const layers = layersRaw.map((l, i) => {
      const obj = (l && typeof l === 'object') ? l : {};
      const nodes = (Array.isArray(obj.nodes) ? obj.nodes : [])
        .map((n) => (typeof n === 'string' ? { name: n } : (n || {})))
        .filter((n) => n && n.name);
      const key = obj.key || `layer${i + 1}`;
      const palette = VALUE_COLORS[key] || VALUE_FALLBACK_COLORS[i % VALUE_FALLBACK_COLORS.length];
      const name = obj.name || obj.short || `第 ${i + 1} 层价值链路`;
      const short = obj.short || name.replace(/链路$/, '').slice(0, 4);
      const stakeholders = (Array.isArray(obj.stakeholders) ? obj.stakeholders : (obj.stakeholders ? [obj.stakeholders] : []))
        .map((x) => String(x || '').trim()).filter(Boolean);
      return { ...obj, key, name, short, nodes, stakeholders, level: obj.level || i + 1, color: palette[0], color2: palette[1] };
    });
    if (!layers.length) {
      return `<div class="panel-card">${emptyState('暂无价值模型', '可点击右上角按钮用 AI 生成这场演讲的价值链路；本地规则会随内容更新自动生成。')}</div>`;
    }
    const origin = vm.origin || {};
    const core = insight.core || {};
    const isAI = insight.engine === 'ai';
    const staticMode = !backendAvailable();
    const originValue = origin.coreValue || (layers[0].nodes[0] && layers[0].nodes[0].name) || '自我觉察';
    const summary = vm.summary || '';
    let links = (Array.isArray(vm.links) ? vm.links : []).filter((x) => x && (x.from || x.to));
    if (!links.length && layers.length > 1) {
      links = layers.slice(1).map((l, i) => ({ from: layers[i].name, to: l.name, relation: '扩展', desc: '' }));
    }
    const tensions = (Array.isArray(vm.tensions) ? vm.tensions : []).filter((x) => x && (x.title || x.detail));
    const apps = (Array.isArray(vm.applications) ? vm.applications : []).map((x) => String(x || '').trim()).filter(Boolean);
    const totalNodes = layers.reduce((sum, l) => sum + l.nodes.length, 0);

    // 同心圆：从中心「我」向外逐层展开
    const CX = 160, CY = 160, R_MIN = 48, R_MAX = 138;
    const ringR = (i) => (layers.length <= 1 ? 94 : R_MIN + (R_MAX - R_MIN) * (i / (layers.length - 1)));
    const ringsSvg = layers.map((l, i) => {
      const r = ringR(i);
      const m = Math.max(l.nodes.length, 1);
      const dots = l.nodes.map((n, j) => {
        const ang = (-Math.PI / 2) + (Math.PI * 2 * j / m) + (i * 0.5);
        const x = CX + r * Math.cos(ang), y = CY + r * Math.sin(ang);
        return `<circle class="v-orbit-dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.4" fill="${l.color}" stroke="rgba(8,8,12,.78)" stroke-width="1.6"><title>${esc(l.name)} · ${esc(n.name)}</title></circle>`;
      }).join('');
      return `<g class="v-orbit-ring"><circle cx="${CX}" cy="${CY}" r="${r.toFixed(1)}" fill="none" stroke="${l.color}" stroke-opacity="${i === 0 ? 0.78 : 0.52}" stroke-width="${i === 0 ? 2 : 1.5}"${i > 0 ? ' stroke-dasharray="3 5"' : ''}/>${dots}</g>`;
    }).join('');

    const pathChips = layers.map((l, i) => `${i ? '<i class="v-path-arrow">→</i>' : ''}<span class="v-path-chip" style="--vc:${l.color}">${i === 0 ? icon('heart') : ''}${esc(l.short)}</span>`).join('');
    const legend = layers.map((l, i) => `<div class="v-legend-item" style="--vc:${l.color}">
        <span class="v-legend-dot"></span>
        <div class="v-legend-text"><b>0${i + 1} · ${esc(l.name)}</b><span>${esc(l.nodes.slice(0, 4).map((n) => n.name).join(' · ') || l.tagline || '')}</span></div>
      </div>`).join('');

    const layerCards = layers.map((l, i) => {
      const nodesHtml = l.nodes.map((n) => {
        const ms = (n.timeMs != null && n.timeMs !== '' && Number.isFinite(Number(n.timeMs))) ? Number(n.timeMs) : null;
        return `<div class="vnode-card">
          <div class="vnode-head"><b>${esc(n.name || '')}</b>${n.kind ? `<span class="vnode-kind">${esc(n.kind)}</span>` : ''}</div>
          ${n.desc ? `<p class="vnode-desc">${esc(n.desc)}</p>` : ''}
          ${n.quote ? `<div class="vnode-quote">“${esc(n.quote)}”</div>` : ''}
          ${ms != null ? `<button class="time-chip vnode-time" type="button" data-seek="${ms}">${icon('clock')} ${fmtTime(ms / 1000)} · 听原句</button>` : ''}
        </div>`;
      }).join('');
      const stakeHtml = l.stakeholders.length
        ? `<div class="v-stakeholders"><span class="v-label">${icon('user')} 相关的人 / 群体</span><div class="v-stake-chips">${l.stakeholders.map((x) => `<span class="v-stake-chip">${esc(x)}</span>`).join('')}</div></div>`
        : '';
      return `<details class="v-layer" open style="--vc:${l.color};--vc2:${l.color2}">
          <summary class="v-layer-sum">
            <div class="v-layer-num">0${i + 1}</div>
            <div class="v-layer-title">
              <div class="v-layer-kicker">${esc(l.tagline || '')}</div>
              <h3>${esc(l.name)} <span>· ${esc(l.short)}</span></h3>
              <p class="v-layer-essence">${esc(l.essence || l.tagline || '')}</p>
            </div>
            <span class="v-layer-count">${l.nodes.length} 个节点</span>
            <span class="layer-caret">⌄</span>
          </summary>
          <div class="v-layer-body">
            <div class="v-layer-grid">
              <div class="v-problem"><span class="v-label">解决什么问题</span><p>${esc(l.problem || '')}</p></div>
              <div class="v-value"><span class="v-label">创造什么价值</span><p>${esc(l.value || '')}</p></div>
            </div>
            ${nodesHtml ? `<div class="v-nodes">${nodesHtml}</div>` : ''}
            ${stakeHtml}
          </div>
        </details>`;
    }).join('');

    const linksHtml = links.length ? `<div class="v-subhead">${icon('route')} 价值传导 · 一层如何走向下一层</div>
      <div class="v-links">${links.map((lk) => `<div class="v-link-card">
          <div class="v-link-top">
            <span class="v-link-from">${esc(lk.from || '')}</span>
            <span class="v-link-rel">${icon('route')} ${esc(lk.relation || '扩展')}</span>
            <span class="v-link-to">${esc(lk.to || '')}</span>
          </div>
          ${lk.desc ? `<p>${esc(lk.desc)}</p>` : ''}
        </div>`).join('')}</div>` : '';

    const bottomHtml = (tensions.length || apps.length) ? `<div class="v-bottom-grid${(!tensions.length || !apps.length) ? ' single' : ''}">
        ${tensions.length ? `<div class="v-panel">
          <h4>${icon('layers')} 价值张力与取舍</h4>
          <div class="v-tensions">${tensions.map((t) => `<div class="v-tension">
            <b>${esc(t.title || '')}</b>${t.detail ? `<p>${esc(t.detail)}</p>` : ''}
          </div>`).join('')}</div>
        </div>` : ''}
        ${apps.length ? `<div class="v-panel">
          <h4>${icon('sparkles')} 价值落地 · 可以怎么用</h4>
          <div class="v-apps">${apps.map((a, i) => `<div class="v-app"><span>0${i + 1}</span><p>${esc(a)}</p></div>`).join('')}</div>
        </div>` : ''}
      </div>` : '';

    const engineLine = staticMode
      ? '当前为静态浏览版：展示内置本地价值模型；AI 价值生成请在本地网页版或桌面端使用。'
      : (isAI
        ? `本页价值模型由 ${esc(insight.model || 'AI')} 结合演讲内容生成；可随时重新生成。`
        : (hasAIKey()
          ? '已检测到 AI Key：点击「AI 生成价值模型」，生成贴合本场演讲的专属价值链路、节点与张力。'
          : '当前为本地规则价值模型；配置 AI Key 后可生成更具体、更贴合演讲细节的价值结构。'));

    return `<div class="value-wrap">
      <div class="section-head" style="margin-bottom:12px">
        <div>
          <h2>价值模型 · 从自我出发的层层展开</h2>
          <div class="sub">人的一切价值从「我」出发，沿关系 → 生存 → 组织 → 社会 → 环境逐层扩展；看清这场演讲围绕哪些节点、解决什么问题、与谁相关</div>
        </div>
        ${staticMode ? '' : `<button class="btn sm ${isAI ? 'ghost' : 'accent'}" type="button" data-ai-regen>${icon('sparkles')} ${isAI ? '重新生成 AI 价值模型' : 'AI 生成价值模型'}</button>`}
      </div>
      <div class="v-toolbar">
        <span class="badge ${isAI ? 'ai' : 'local'}">${icon(isAI ? 'sparkles' : 'heart')} ${isAI ? 'AI 价值模型' : '本地规则价值模型'}</span>
        <span class="v-count-pill">${layers.length} 层链路</span>
        <span class="v-count-pill">${totalNodes} 个节点</span>
        ${tensions.length ? `<span class="v-count-pill">${tensions.length} 组张力</span>` : ''}
        <span class="v-engine-line">${engineLine}</span>
        ${staticMode ? '' : `<button class="btn sm ghost" type="button" data-open-settings>${icon('user')} 配置 AI</button>`}
      </div>
      ${aiWarn ? `<div class="warn-box" style="margin-bottom:12px">${esc(aiWarn)}</div>` : ''}

      <div class="v-hero">
        <div class="v-origin-card">
          <div class="v-origin-kicker">${icon('heart')} 价值原点 · Origin</div>
          <div class="v-origin-tag">${esc(origin.label || '自我 · 个体')}</div>
          <h3 class="v-origin-core">${esc(originValue)}</h3>
          <p class="v-origin-statement">${esc(origin.statement || core.oneLiner || '')}</p>
          ${origin.question ? `<div class="v-origin-q"><b>起点之问</b><span>${esc(origin.question)}</span></div>` : ''}
          <div class="v-origin-guide">
            <div class="v-guide-item"><span>01</span><p><b>站稳原点</b>「${esc(originValue)}」是这场演讲全部价值的出发点。</p></div>
            <div class="v-guide-item"><span>02</span><p><b>沿链路向外</b>${esc(layers.map((l) => l.short).join(' → '))}，价值在更大系统中被放大与检验。</p></div>
            <div class="v-guide-item"><span>03</span><p><b>看见张力</b>${esc((tensions[0] && tensions[0].title) || '不同链路之间的优先级与取舍')}，最终落到可选择的行动。</p></div>
          </div>
          <div class="v-path">${pathChips}</div>
        </div>
        <div class="v-orbit-card">
          <div class="v-orbit-head"><span>价值同心圆</span><span>从内向外逐层扩展</span></div>
          <svg class="v-orbit-svg" viewBox="0 0 320 320" role="img" aria-label="价值链路同心圆">
            <defs>
              <radialGradient id="vCoreGrad" cx="35%" cy="30%" r="80%">
                <stop offset="0" stop-color="#ff9a7a"/><stop offset="1" stop-color="#e62b1e"/>
              </radialGradient>
            </defs>
            ${ringsSvg}
            <circle cx="${CX}" cy="${CY}" r="27" fill="url(#vCoreGrad)" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>
            <text x="${CX}" y="${CY + 2}" text-anchor="middle" class="v-orbit-core-t">我</text>
            <text x="${CX}" y="${CY + 16}" text-anchor="middle" class="v-orbit-core-s">SELF</text>
          </svg>
          <div class="v-legend">${legend}</div>
        </div>
      </div>

      ${summary ? `<div class="v-summary-card">${icon('quote')}<div class="v-summary-body">${vm.title ? `<div class="v-summary-kicker">${esc(vm.title)}</div>` : ''}<p>${esc(summary)}</p></div></div>` : ''}

      ${linksHtml}

      <div class="v-subhead" style="margin-top:22px">${icon('layers')} 层层展开 · 价值链路节点</div>
      <div class="v-layers">${layerCards}</div>

      ${bottomHtml}
    </div>`;
  }

  function chainHtml() {
    const chain = insight.thoughtChain || [];
    if (!chain.length) return `<div class="panel-card">${emptyState('暂无思维链路', '配置 AI Key 后可生成逐阶段拆解。')}</div>`;
    return `<div class="section-head" style="margin-bottom:14px">
        <div><h2>思维链路 · 演讲如何一步步推进</h2><div class="sub">点击时间点跳转到对应片段，观察演讲者如何完成起承转合</div></div>
      </div>
      <div class="chain-list">
        ${chain.map((c, i) => `<div class="chain-item">
          <div class="chain-dot">${String(i + 1).padStart(2, '0')}</div>
          <div class="chain-card">
            <div class="chain-top">
              <h3>${esc(c.stage || '')}</h3>
              ${c.startMs != null ? `<button class="time-chip" type="button" data-seek="${c.startMs}">${icon('clock')} ${esc(c.time || fmtTime(c.startMs / 1000))}</button>` : (c.time ? `<span class="pill">${esc(c.time)}</span>` : '')}
            </div>
            ${c.purpose ? `<div class="chain-purpose">🎯 ${esc(c.purpose)}</div>` : ''}
            ${c.summary ? `<div class="chain-summary">${esc(c.summary)}</div>` : ''}
            ${(c.quote || c.quoteZh) ? `<div class="chain-quote">${c.quote ? `<em>“${esc(c.quote)}”</em>` : ''}${c.quoteZh ? `<div>${esc(c.quoteZh)}</div>` : ''}</div>` : ''}
          </div>
        </div>`).join('')}
      </div>`;
  }

  function modelHtml() {
    const sm = insight.speechModel || {};
    const structure = sm.structure || [];
    const rhetoric = sm.rhetoric || [];
    const persuasion = sm.persuasion || [];
    const rhythm = sm.rhythm || {};
    return `<div class="panel-card">
      <div class="model-top">
        <div>
          <div class="eyebrow">Speech Model · 可迁移的演讲模型</div>
          <div class="model-title-badge" style="margin-top:8px;display:inline-flex">${icon('mic')} ${esc(sm.title || '演讲结构模型')}</div>
        </div>
        <div class="row" style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn accent" type="button" data-ai-regen>${icon('sparkles')} ${insight.engine === 'ai' ? '重新提炼模型' : 'AI 提炼模型'}</button>
          <a class="btn primary" href="#/studio?ref=${encodeURIComponent(viewTalk.id)}">${icon('wand')} 用此模型写新演讲稿</a>
        </div>
      </div>
      <div class="model-grid">
        <div class="model-card span-2">
          <h4>开场钩子 · Hook</h4>
          <div class="model-hook">${esc(sm.hook || (sentences[0] ? (sentences[0].en || sentences[0].zh || '') : ''))}</div>
        </div>
        <div class="model-card">
          <h4>结构骨架 · Structure</h4>
          <div class="model-steps">
            ${structure.map((s) => `<span class="model-step"><b>${esc(s.step || '')}</b>${s.desc ? `：${esc(s.desc)}` : ''}</span>`).join('') || '<span class="muted small">暂无</span>'}
          </div>
        </div>
        <div class="model-card">
          <h4>节奏 · Rhythm</h4>
          <div class="rhythm-box">
            <div class="rhythm-ring"><div><b>${esc(String(rhythm.value ?? '—'))}</b><span>${esc(rhythm.metric || '')}</span></div></div>
            <div class="rhythm-note">${esc(rhythm.note || '')}</div>
          </div>
        </div>
        <div class="model-card">
          <h4>修辞与技巧 · Rhetoric</h4>
          <div class="rhet-list">
            ${rhetoric.map((r) => `<div class="rhet-item">
              <div class="rhet-name">${esc(r.name || '')}</div>
              ${r.example ? `<div class="rhet-ex">“${esc(r.example)}”</div>` : ''}
              ${r.effect ? `<div class="rhet-fx">${esc(r.effect)}</div>` : ''}
            </div>`).join('') || '<span class="muted small">暂无</span>'}
          </div>
        </div>
        <div class="model-card">
          <h4>说服三支柱 · Persuasion</h4>
          <div class="persuasion-grid" style="grid-template-columns:1fr">
            ${persuasion.map((p) => `<div class="persuasion-card">
              <span class="p-mode">${esc(p.mode || '')}</span>
              <span class="p-label">${esc(p.label || '')}</span>
              <div class="p-detail">${esc(p.detail || '')}</div>
              ${p.example ? `<div class="p-ex">“${esc(p.example)}”</div>` : ''}
            </div>`).join('') || '<span class="muted small">暂无</span>'}
          </div>
        </div>
        <div class="model-card span-2">
          <h4>可复用模板 · Template</h4>
          <div class="template-box">${esc(sm.template || '')}<button class="btn sm ghost copy-btn" type="button" data-copy-text="${esc(sm.template || '')}">${icon('copy')} 复制模板</button></div>
        </div>
      </div>
    </div>`;
  }

  function analysisHtml() {
    const da = insight.deepAnalysis || {};
    const quotes = insight.quotes || [];
    const vocab = insight.vocab || [];
    const isAI = insight.engine === 'ai';
    const list = (arr, empty = '暂无') => (arr && arr.length)
      ? `<ul>${arr.map((x) => `<li>${esc(typeof x === 'string' ? x : JSON.stringify(x))}</li>`).join('')}</ul>`
      : `<p class="muted small">${empty}</p>`;
    return `<div class="section-head" style="margin-bottom:14px">
        <div><h2>AI 深度分析 · 把演讲变成自己的认知</h2><div class="sub">优势 / 盲点 / 反方视角 / 迁移应用 · ${isAI ? 'AI 生成' : '本地规则 + 可一键升级 AI'}</div></div>
        <button class="btn ${isAI ? 'ghost' : 'accent'}" type="button" data-ai-regen>${icon('sparkles')} ${isAI ? '重新生成 AI 分析' : '升级为 AI 深度分析'}</button>
      </div>
      ${aiWarn ? `<div class="warn-box" style="margin-bottom:12px">${esc(aiWarn)}</div>` : ''}
      <div class="analysis-grid">
        <div class="analysis-card span-2">
          <h4>${icon('sparkles')} 总体评价</h4>
          <p class="analysis-summary">${esc(da.summary || '')}</p>
        </div>
        <div class="analysis-card"><h4>✓ 论证优势</h4>${list(da.strengths)}</div>
        <div class="analysis-card"><h4>◐ 盲点与前提</h4>${list(da.blindSpots)}</div>
        <div class="analysis-card"><h4>⇄ 反方视角</h4>${list(da.counterarguments)}</div>
        <div class="analysis-card"><h4>↗ 迁移应用</h4>${list(da.applications)}</div>
        <div class="analysis-card span-2"><h4>✦ 继续追问（AI 深度问题）</h4>
          <div class="followups">${(da.followUps || []).map((q) => `<span data-goto-studio="1" title="复制问题到演讲工坊">${esc(q)}</span>`).join('') || '<span class="muted small">配置 AI Key 可获得追问建议</span>'}</div>
        </div>
        ${quotes.length ? `<div class="analysis-card span-2"><h4>❝ 金句摘录</h4>
          <div class="quotes-grid">${quotes.map((q) => `<div class="quote-card">
            ${q.en ? `<div class="q-en">“${esc(q.en)}”</div>` : ''}
            ${q.zh ? `<div class="q-zh">${esc(q.zh)}</div>` : ''}
            ${q.startMs != null ? `<span class="q-time" data-seek="${q.startMs}">${icon('play')} 跳转到 ${fmtTime(q.startMs / 1000)}</span>` : ''}
          </div>`).join('')}</div></div>` : ''}
        ${vocab.length ? `<div class="analysis-card span-2"><h4>▤ 语境生词（点击查词）</h4>
          <div class="chips-row">${vocab.map((v) => `<button class="chip small" type="button" data-word="${esc(v.word || '')}"><b>${esc(v.word || '')}</b>${v.meaning ? ` · ${esc(String(v.meaning).slice(0, 22))}` : (v.contextZh ? ` · ${esc(String(v.contextZh).slice(0, 18))}` : '')}</button>`).join('')}</div>
        </div>` : ''}
      </div>`;
  }

  function relatedHtml() {
    const grid = (list) => list.length ? list.map((t) => talkCard(t)).join('') : '';
    return `<div class="section-head" style="margin-bottom:14px">
        <div><h2>关联延伸 · 顺着思想继续走</h2><div class="sub">按共同主题与同讲者排序，点开即可继续学习</div></div>
      </div>
      ${related.related.length ? `<div class="grid-cards" style="padding-top:0">${grid(related.related)}</div>` : emptyState('暂无关联', '去全站发现更多演讲。')}
      ${related.same.length ? `<div class="section-head" style="margin-top:26px"><div><h2>同讲者 · ${esc(viewTalk.speaker)}</h2></div></div>
        <div class="rail-shell"><div class="rail">${related.same.map((t) => talkCard(t)).join('')}</div></div>` : ''}
      ${related.related.length ? `<div style="margin-top:22px"><a class="btn" href="#/discover?topic=${encodeURIComponent((viewTalk.topics || [])[0] || '')}">探索同主题 ${icon('arrowRight')}</a></div>` : ''}`;
  }

  let activeTab = TABS.some(([k]) => k === params.tab) ? params.tab : 'chain';
  const panel = root.querySelector('#tabPanel');

  function paintTabsBar() {
    root.querySelectorAll('#talkTabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === activeTab));
    const bar = root.querySelector('#talkTabs');
    const activeBtn = bar && bar.querySelector('button.active');
    if (bar && activeBtn) {
      const br = bar.getBoundingClientRect(), ar = activeBtn.getBoundingClientRect();
      if (ar.left < br.left || ar.right > br.right) {
        bar.scrollLeft += (ar.left + ar.width / 2) - (br.left + br.width / 2);
      }
    }
  }
  function paintTab() {
    paintTabsBar();
    const html = activeTab === 'transcript' ? transcriptHtml()
      : activeTab === 'cognitive' ? cognitiveHtml()
      : activeTab === 'value' ? valueHtml()
      : activeTab === 'chain' ? chainHtml()
      : activeTab === 'model' ? modelHtml()
      : activeTab === 'analysis' ? analysisHtml()
      : relatedHtml();
    panel.innerHTML = html;
    panel.style.animation = 'none';
    void panel.offsetWidth;
    panel.style.animation = '';
    applyLanguage(panel);
    if (activeTab === 'transcript') {
      // 恢复当前活跃行
      const rows = panel.querySelectorAll('.t-row');
      if (curIdx >= 0 && rows[curIdx]) rows[curIdx].classList.add('active');
    }
  }

  // tab 切换
  const setTab = (tab, scroll = false) => {
    if (!TABS.some(([k]) => k === tab)) return;
    activeTab = tab;
    paintTab();
    try {
      history.replaceState(null, '', `#/talk/${encodeURIComponent(viewTalk.id)}${activeTab === 'chain' ? '' : `?tab=${activeTab}`}`);
    } catch { /* ignore */ }
    if (scroll) {
      const bar = root.querySelector('.talk-tabs-bar');
      if (bar) window.scrollTo({ top: bar.getBoundingClientRect().top + window.scrollY - 78, behavior: 'smooth' });
    }
  };
  root.querySelector('#talkTabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    setTab(b.dataset.tab);
  });
  const classicBtn = root.querySelector('#btnClassicRead');
  if (classicBtn) classicBtn.addEventListener('click', () => {
    setTab('transcript', true);
    toast('已切换到逐句精读模式', 1500);
  });

  // 标签页内交互（委托）
  panel.addEventListener('click', async (e) => {
    const genZh = e.target.closest('[data-gen-zh]');
    if (genZh) {
      e.preventDefault();
      if (!backendAvailable()) { toast('静态浏览版不支持在线生成字幕', 2400); return; }
      genZh.disabled = true;
      genZh.innerHTML = `${icon('sparkles')} 生成中文字幕中…`;
      try {
        const r = await fetch(`/api/translate/${encodeURIComponent(viewTalk.id)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
        const d = await r.json();
        if (!r.ok || d.ok === false) throw new Error(d.error || `HTTP ${r.status}`);
        toast(`已生成 ${d.translated || 0} 句中文字幕，正在刷新…`, 1800);
        setTimeout(() => location.reload(), 600);
      } catch (err) {
        toast(`生成失败：${err.message}`, 3200);
        genZh.disabled = false;
        genZh.innerHTML = `${icon('sparkles')} 生成中文字幕`;
      }
      return;
    }
    const wordEl = e.target.closest('.w');
    if (wordEl) { openWord(wordEl.dataset.word, e); return; }
    const chipWord = e.target.closest('[data-word]');
    if (chipWord) { openWord(chipWord.dataset.word, e); return; }
    const fav = e.target.closest('[data-fav-sent]');
    if (fav) {
      e.stopPropagation();
      const i = Number(fav.dataset.favSent);
      const s = sentences[i];
      if (!s) return;
      const on = user.toggleFavSentence(viewTalk.id, s, titleText(viewTalk));
      fav.classList.toggle('on', on);
      fav.textContent = on ? '★' : '☆';
      toast(on ? '已收藏本句' : '已取消收藏', 1400);
      return;
    }
    const seekEl = e.target.closest('[data-seek]');
    if (seekEl) { seekMs(Number(seekEl.dataset.seek)); return; }
    const followBtn = e.target.closest('[data-goto-studio]');
    if (followBtn) {
      navigator.clipboard?.writeText(followBtn.textContent).then(() => toast('已复制问题，可粘贴到演讲工坊或 AI 提问', 2200), () => {});
      return;
    }
    const row = e.target.closest('.t-row');
    if (row) {
      seekMs(Number(row.dataset.ms));
      setActiveRow(Number(row.dataset.idx));
      return;
    }
    if (e.target.closest('.copy-btn')) {
      const txt = e.target.closest('.copy-btn')?.dataset.copyText || '';
      navigator.clipboard?.writeText(txt).then(() => toast('已复制演讲模板', 1800), () => toast('复制失败', 1800));
    }
  });
  // 搜索字幕（委托 input）
  panel.addEventListener('input', (e) => {
    if (e.target.id !== 'trSearch') return;
    const q = e.target.value.trim().toLowerCase();
    const listEl = panel.querySelector('#transcriptList');
    if (!listEl) return;
    let shown = 0;
    listEl.querySelectorAll('.t-row').forEach((row) => {
      const s = sentences[Number(row.dataset.idx)];
      const hit = !q || `${s.en || ''} ${s.zh || ''}`.toLowerCase().includes(q);
      row.style.display = hit ? '' : 'none';
      if (hit) shown++;
    });
    const cnt = panel.querySelector('#trCount');
    if (cnt) cnt.textContent = q ? `匹配 ${shown} / ${sentences.length} 句` : `${sentences.length} 句`;
  });

  // 根节点点击：AI 按钮 / 收藏 / 分享（AbortController：离开详情页时移除监听，避免重复绑定）
  const rootAbort = new AbortController();
  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-ai-regen]')) { e.preventDefault(); await upgradeInsight(); return; }
    if (e.target.closest('[data-fav-talk]')) {
      const on = user.toggleFavTalk(viewTalk);
      updateFavButtons();
      toast(on ? '已收藏到「我的空间」' : '已取消收藏', 1500);
      return;
    }
    if (e.target.closest('[data-copy-url]')) {
      const url = location.href;
      navigator.clipboard?.writeText(url).then(() => toast('已复制本页链接', 1800), () => toast('复制失败', 1800));
    }
  }, { signal: rootAbort.signal });

  let aiBusy = false;
  async function upgradeInsight() {
    if (aiBusy) return;
    if (!backendAvailable()) {
      toast('当前为 GitHub Pages 静态浏览版：已内置本地解析；AI 深度解析请在本地完整服务使用', 3400);
      return;
    }
    if (!hasAIKey()) {
      openSettingsDialog();
      toast('请先在「我的空间 → 偏好与 AI」填写 API Key（仅保存在本机浏览器）', 3200);
      return;
    }
    aiBusy = true;
    const busyLabel = activeTab === 'value' ? 'AI 生成价值模型中…' : 'AI 深度解析中…';
    root.querySelectorAll('[data-ai-regen]').forEach((b) => { b.disabled = true; b.innerHTML = `${icon('sparkles')} ${busyLabel}`; });
    try {
      const res = await generateInsight(viewTalk.id, true);
      if (res.insight) {
        insight = res.insight;
        state.currentInsight = insight;
        aiWarn = res.warning || '';
        paintCore();
        paintTab();
        if (res.warning) toast(res.warning, 4200);
        else toast(insight.engine === 'ai' ? (activeTab === 'value' ? 'AI 价值模型已生成并保存' : 'AI 深度解析已生成并保存') : '解析已更新', 2000);
      }
    } catch (err) {
      aiWarn = `AI 生成失败：${err.message}`;
      paintCore();
      paintTab();
      toast(aiWarn, 4000);
    } finally {
      aiBusy = false;
      root.querySelectorAll('[data-ai-regen]').forEach((b) => { b.disabled = false; });
    }
  }

  // 初始渲染
  paintCore();
  updateFavButtons();
  paintTab();
  applyLanguage(root);

  // 清理
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    try { rootAbort.abort(); } catch { /* ignore */ }
    saveNow();
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('pagehide', saveNow);
    try { video.pause(); } catch { /* ignore */ }
    if (hls) { try { hls.destroy(); } catch { /* ignore */ } hls = null; }
    try { video.removeAttribute('src'); video.load(); } catch { /* ignore */ }
    try { ytFrame.removeAttribute('src'); } catch { /* ignore */ }
    state.currentTalk = null;
    state.currentInsight = null;
  };
  window.addEventListener('pagehide', saveNow);
  return cleanup;
}
