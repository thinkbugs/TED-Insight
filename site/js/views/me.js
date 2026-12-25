import {
  state, esc, titleText, fmtTime, fmtDuration, timeAgo, user, applyLanguage, toast,
  hasAIKey, topicZh, gradientFor, DEFAULT_SETTINGS,
} from '../store.js';
import { icon, talkCard, emptyState, staticNotice } from '../ui.js';
import {
  thumbUrl, testAI, backendAvailable, desktopInfo,
  desktopUpdateCheck, desktopUpdateStatus, desktopUpdateApply,
  desktopAppStatus, desktopAppCheck, desktopAppInstall,
} from '../api.js';
import { openSettingsDialog } from '../dialog.js';
import {
  auth, openAuthDialog, updateProfileLocal, logout, changePassword,
} from '../auth.js';

const TABS_ALL = [
  ['profile', '个人资料', 'user'],
  ['history', '学习记录', 'clock'],
  ['favorites', '收藏', 'star'],
  ['vocab', '生词本', 'book'],
  ['drafts', '我的演讲稿', 'mic'],
  ['settings', '偏好与 AI', 'sparkles'],
  ['account', '账号与安全', 'shield'],
  ['data', '数据', 'layers'],
];
const GUEST_TABS = ['history', 'favorites', 'vocab', 'drafts', 'settings', 'data'];
const LEVELS = [['beginner', '入门'], ['intermediate', '进阶'], ['advanced', '高阶']];
const INTEREST_POOL = [
  'ai', 'psychology', 'education', 'leadership', 'communication', 'future', 'health',
  'climate+change', 'business', 'creativity', 'technology', 'science', 'philosophy',
  'design', 'culture', 'society', 'personal+growth', 'relationships', 'storytelling', 'public+speaking',
  'productivity', 'mindfulness', 'neuroscience', 'economics',
];
const AVATAR_EMOJIS = ['🎓', '📚', '🧠', '🎤', '✨', '🚀', '🌱', '🎯', '🦉', '🔥', '🪐', '🧭'];
const AVATAR_COLORS = ['#e62b1e', '#ff6a4d', '#bf5af2', '#5ac8fa', '#30d158', '#ff9f0a', '#ff375f', '#64d2ff'];
const DAILY_TARGETS = [10, 15, 20, 30, 45, 60];

function levelLabel(v) { return (LEVELS.find(([k]) => k === v) || [0, '进阶'])[1]; }
function fmtDate(ms) {
  if (!ms) return '—';
  try { return new Date(ms).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }); }
  catch { return '—'; }
}
function syncText() {
  if (!auth.user) return '';
  if (auth.syncState === 'saving') return '同步中…';
  if (auth.syncState === 'error') return `同步失败：${auth.error || '请检查网络'}`;
  if (auth.syncState === 'saved') return `已同步${auth.lastSync ? ' · ' + timeAgo(auth.lastSync) : ''}`;
  return '自动同步已开启';
}

function statsFor() {
  const hist = state.history || [];
  const watchedIds = new Set([...hist.map((h) => String(h.id)), ...Object.keys(state.progress || {}).filter((k) => state.progress[k] > 5)]);
  let seconds = 0;
  for (const v of Object.values(state.progress || {})) seconds += Number(v) || 0;
  return {
    watched: watchedIds.size,
    minutes: Math.round(seconds / 60),
    favTalks: (state.favTalks || []).length,
    favSents: (state.favorites || []).length,
    vocab: (state.vocab || []).length,
    drafts: (state.drafts || []).length,
  };
}

function completeness() {
  const p = state.profile || {};
  const checks = [
    !!p.name, !!(p.email && auth.user), !!p.goal, !!p.bio, !!p.level,
    Array.isArray(p.interests) && p.interests.length >= 3,
    !!(p.avatarEmoji || (p.avatarColor && p.avatarColor !== '#e62b1e')),
    !!(p.dailyTarget && p.dailyTarget !== 15) || (p.dailyTarget > 0),
  ];
  return Math.round(checks.filter(Boolean).length / checks.length * 100);
}

function renderAuthWall(root) {
  root.innerHTML = `<div class="view">
    <div class="container">
      <div class="auth-wall">
        <div class="auth-wall-left">
          <div class="eyebrow">My Space · 用户中心</div>
          <h1>登录后，进入你的<br><span class="grad-text">TED 学习空间</span></h1>
          <p class="auth-wall-lead">我的空间需要登录后访问。个人资料、学习记录、收藏、生词本、演讲稿与 AI 引擎配置统一保存在账号中，并在设备间同步。</p>
          <ul class="auth-benefits">
            <li><span class="ab-ic">${icon('user')}</span><div><b>完整用户资料体系</b><p>头像、兴趣主题、英语水平、学习目标、每日计划与资料完整度。</p></div></li>
            <li><span class="ab-ic">${icon('layers')}</span><div><b>学习数据自动同步</b><p>进度、历史、收藏演讲与金句、生词本、演讲稿实时同步到账号。</p></div></li>
            <li><span class="ab-ic">${icon('sparkles')}</span><div><b>AI 与偏好集中管理</b><p>AI Base / Key / 模型、双语标题偏好、默认播放速度统一在「偏好与 AI」配置。</p></div></li>
            <li><span class="ab-ic">${icon('shield')}</span><div><b>账号与安全</b><p>PBKDF2 加盐密码、修改密码、退出即清空本机数据。</p></div></li>
          </ul>
          <div class="auth-wall-actions">
            <button class="btn primary lg" type="button" data-auth-action="login">${icon('user')} 登录我的空间</button>
            <button class="btn accent lg" type="button" data-auth-action="register">创建新账号</button>
          </div>
          <div class="tiny muted" style="margin-top:12px">访客仍可自由浏览全站 7772 场演讲、观看视频与使用本地规则解析；注册后会自动迁移当前本机的学习数据。</div>
        </div>
        <div class="auth-wall-visual" aria-hidden="true">
          <div class="lock-card">
            <div class="lock-head"><span class="avatar">🔒</span><div><b>我的空间</b><span>需要登录后解锁</span></div></div>
            <div class="lock-rows">
              ${['个人资料与学习画像', '学习记录 / 收藏 / 生词本', '我的演讲稿', '偏好与 AI 引擎配置', '账号与安全'].map((x, i) => `<div class="lock-row"><span class="lock-ic">${icon(['user', 'clock', 'mic', 'sparkles', 'shield'][i])}</span><span>${x}</span><i class="lock-dot"></i></div>`).join('')}
            </div>
            <div class="lock-foot">${icon('shield')} 本机账号体系 · 数据仅保存在此设备</div>
          </div>
        </div>
      </div>
    </div>
  </div>`;
  root.querySelectorAll('[data-auth-action]').forEach((b) => b.addEventListener('click', () => {
    openAuthDialog(b.dataset.authAction === 'register' ? 'register' : 'login');
  }));
  window.scrollTo(0, 0);
}

export async function renderMe(root, params = {}) {
  if (!backendAvailable()) {
    root.innerHTML = staticNotice('我的空间',
      '账号登录、个人资料与云端同步依赖本地账号服务，在 GitHub Pages 静态浏览版中不可用。',
      ['静态浏览版无需登录即可浏览全站 7772 场演讲、查看核心观点与本地规则解析，并可在本机浏览器保存收藏与进度。',
       '如需登录、个人资料体系、AI 配置与跨设备同步，请在本地运行 python3 -m pipeline.cli serve 使用完整服务。',
       '数据访问方式见 data/manifest.json 与 data/README.md（纯静态 JSON，可直接 fetch 或接入自己的应用）。']);
    window.scrollTo(0, 0);
    return;
  }
  // 用户中心需要登录：未登录只展示登录 / 注册引导页，不渲染任何资料、设置或数据 Tab
  if (!auth.user) {
    renderAuthWall(root);
    return;
  }
  const logged = true;
  const allowedTabs = TABS_ALL;
  let activeTab = allowedTabs.some(([k]) => k === params.tab) ? params.tab : 'profile';

  function profileHeroHtml() {
    const p = state.profile || {};
    const st = statsFor();
    const minuteTxt = st.minutes >= 60 ? `${Math.floor(st.minutes / 60)}h ${st.minutes % 60}m` : `${st.minutes}m`;
    const initials = p.avatarEmoji || (p.name || '学').slice(0, 1).toUpperCase();
    const pct = completeness();
    return `<div class="profile-hero">
      <div class="profile-avatar" style="background:${esc(p.avatarColor || '#e62b1e')}">${esc(initials)}</div>
      <div class="profile-main">
        <div class="chips-row" style="margin-bottom:8px">
          <span class="eyebrow">My Space · 用户中心</span>
          <span class="badge ${hasAIKey() ? 'ai' : 'local'}">${icon('sparkles')} ${hasAIKey() ? 'AI 已连接' : '本地解析模式'}</span>
          <span class="badge zh" id="syncBadge">${icon('check')} ${esc(syncText())}</span>
        </div>
        <h1>${esc(p.name || auth.user.name || '学习者')} <span class="profile-email">${esc(p.email || auth.user.email || '')}</span></h1>
        <div class="goal">${esc(p.goal || '用 TED 提升英语、表达与思考')}${p.bio ? `<br><span class="tiny">${esc(p.bio)}</span>` : ''}</div>
        <div class="profile-tags">
          <span class="chip small">${esc(levelLabel(p.level))}水平</span>
          <span class="chip small">每日目标 ${p.dailyTarget || 15} 分钟</span>
          ${(p.interests || []).slice(0, 8).map((t) => `<a class="chip small" href="#/discover?topic=${encodeURIComponent(t)}">${esc(topicZh(t))}</a>`).join('')}
          <button class="chip small" type="button" data-goto-tab="profile">编辑资料</button>
        </div>
      </div>
      <div class="profile-side">
        <div class="completeness">
          <div class="cmp-head"><span>资料完整度</span><b>${pct}%</b></div>
          <div class="cmp-bar"><i style="width:${pct}%"></i></div>
          <div class="tiny muted">注册于 ${fmtDate(p.createdAt || p.joinedAt)}</div>
        </div>
        <div class="profile-stats">
          <div class="ps-tile"><b>${st.watched}</b><span>学习场次</span></div>
          <div class="ps-tile"><b>${minuteTxt}</b><span>学习时长</span></div>
          <div class="ps-tile"><b>${st.favTalks}</b><span>收藏演讲</span></div>
          <div class="ps-tile"><b>${st.favSents}</b><span>收藏金句</span></div>
          <div class="ps-tile"><b>${st.vocab}</b><span>生词</span></div>
          <div class="ps-tile"><b>${st.drafts}</b><span>演讲稿</span></div>
        </div>
      </div>
    </div>`;
  }

  function profileTabHtml() {
    const p = state.profile || {};
    const pct = completeness();
    return `<div class="settings-card">
      <div class="section-head" style="margin-bottom:6px"><div><h3>个人资料</h3><div class="desc" style="margin-bottom:0">完善资料有助于个性化推荐与学习目标追踪；资料会同步到你的账号。</div></div>
        <span class="badge ${pct >= 80 ? 'zh' : 'local'}">完整度 ${pct}%</span></div>
      <div class="profile-edit-grid">
        <div class="avatar-editor">
          <div class="profile-avatar big" id="pfAvatarPreview" style="background:${esc(p.avatarColor || '#e62b1e')}">${esc(p.avatarEmoji || (p.name || '学').slice(0, 1).toUpperCase())}</div>
          <div class="field">头像图标
            <div class="emoji-grid" id="pfEmojiGrid">
              <button type="button" class="emoji-opt${!p.avatarEmoji ? ' on' : ''}" data-emoji="">首字母</button>
              ${AVATAR_EMOJIS.map((e) => `<button type="button" class="emoji-opt${p.avatarEmoji === e ? ' on' : ''}" data-emoji="${e}">${e}</button>`).join('')}
            </div>
          </div>
          <div class="field">头像颜色
            <div class="color-grid" id="pfColorGrid">
              ${AVATAR_COLORS.map((c) => `<button type="button" class="color-opt${(p.avatarColor || '#e62b1e') === c ? ' on' : ''}" data-color="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}
            </div>
          </div>
          <input type="hidden" id="pfEmoji" value="${esc(p.avatarEmoji || '')}">
          <input type="hidden" id="pfColor" value="${esc(p.avatarColor || '#e62b1e')}">
        </div>
        <div class="form-grid">
          <label class="field">昵称 * <input id="pfName" type="text" maxlength="40" value="${esc(p.name || '')}"></label>
          <label class="field">邮箱（登录账号） <input id="pfEmail" type="email" value="${esc(p.email || auth.user.email || '')}" disabled></label>
          <label class="field span-2">学习目标 <input id="pfGoal" type="text" maxlength="200" value="${esc(p.goal || '')}" placeholder="例如：每天精读一场 TED，提升英语表达与演讲思维"></label>
          <label class="field span-2">个人简介 <textarea id="pfBio" rows="3" maxlength="300" placeholder="介绍一下你的学习背景、兴趣或想达成的目标">${esc(p.bio || '')}</textarea></label>
          <label class="field">英语水平
            <select id="pfLevel">${LEVELS.map(([v, l]) => `<option value="${v}"${p.level === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
          </label>
          <div class="field">每日学习目标
            <div class="chip-group" id="pfDaily">
              ${[10, 15, 20, 30, 45, 60].map((n) => `<button class="chip sm${Number(p.dailyTarget || 15) === n ? ' on' : ''}" type="button" data-daily="${n}">${n} 分钟</button>`).join('')}
            </div>
            <input type="hidden" id="pfDailyVal" value="${Number(p.dailyTarget || 15)}">
          </div>
        </div>
      </div>
      <div class="field" style="margin-top:16px">感兴趣的主题（用于首页推荐与趋势追踪）
        <div class="interest-grid" style="margin-top:4px">
          ${INTEREST_POOL.map((t) => `<label class="interest-check"><input type="checkbox" value="${esc(t)}"${(p.interests || []).includes(t) ? ' checked' : ''}> <span>${esc(topicZh(t))}</span></label>`).join('')}
        </div>
      </div>
      <div style="margin-top:16px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <button class="btn primary" type="button" id="btnSaveProfile">${icon('check')} 保存个人资料</button>
        <span class="muted small">保存在账号并自动同步；邮箱为登录账号不可修改</span>
      </div>
    </div>`;
  }

  function historyHtml() {
    const hist = state.history || [];
    if (!hist.length) {
      return `<div class="panel-card">${emptyState('还没有学习记录', '打开任意一场演讲，播放进度会自动记在这里。', '<a class="btn primary" href="#/discover">去发现演讲</a>')}</div>`;
    }
    return `<div class="panel-card">
      <div class="section-head" style="margin-bottom:12px">
        <div><h2 style="font-size:17px">继续学习</h2><div class="sub">最近观看 ${hist.length} 场</div></div>
        <button class="btn sm ghost" type="button" data-clear-history>${icon('trash')} 清空记录</button>
      </div>
      <div class="kv-list">
        ${hist.map((h) => {
          const t = state.byId.get(String(h.id));
          const dur = h.durationMs || t?.durationMs || 0;
          const pct = dur ? Math.min(100, Math.round((h.seconds || 0) * 1000 / dur * 100)) : 0;
          const title = t ? titleText(t) : (h.titleZh || h.title || h.id);
          const titleEn = t?.title || h.title || '';
          const titleZh = t?.titleZh || h.titleZh || '';
          return `<div class="history-item">
            <a class="history-thumb" href="#/talk/${encodeURIComponent(h.id)}" style="${gradientFor(h.slug || h.id)}">
              <img loading="lazy" src="${thumbUrl(h.slug || '', 360, 203)}" alt="" onerror="this.remove()">
            </a>
            <div class="history-main">
              <h4 class="clamp-2" data-en="${esc(titleEn)}" data-zh="${esc(titleZh)}">${esc(title)}</h4>
              <div class="h-meta">${esc(h.speaker || t?.speaker || '')} · ${fmtDuration(dur)} · 进度 ${fmtTime(h.seconds || 0)} (${pct}%) · ${esc(timeAgo(h.at))}</div>
              <div class="card-progress" style="margin-top:8px"><i style="width:${pct}%"></i></div>
            </div>
            <div class="history-actions">
              <a class="btn sm primary" href="#/talk/${encodeURIComponent(h.id)}">${icon('play')} 继续</a>
              <button class="btn sm ghost" type="button" data-del-history="${esc(h.id)}" title="移除记录">${icon('trash')}</button>
            </div>
          </div>`;
        }).join('')}
      </div>
    </div>`;
  }

  function favoritesHtml() {
    const favs = (state.favTalks || []).map((f) => state.byId.get(String(f.id)) || f).filter(Boolean);
    const sents = state.favorites || [];
    return `<div class="panel-card">
      <div class="section-head" style="margin-bottom:12px"><div><h2 style="font-size:17px">收藏的演讲</h2><div class="sub">${favs.length} 场</div></div></div>
      ${favs.length ? `<div class="grid-cards" style="padding-top:0">${favs.map((t) => talkCard(t, { extra: `<div style="margin-top:8px"><button class="btn sm ghost" type="button" data-unfav-talk="${esc(t.id)}">${icon('x')} 取消收藏</button></div>` })).join('')}</div>`
        : '<div class="empty-box">还没有收藏演讲。在详情页点击「收藏演讲」即可加入。</div>'}
    </div>
    <div class="panel-card" style="margin-top:14px">
      <div class="section-head" style="margin-bottom:12px"><div><h2 style="font-size:17px">收藏的金句 / 句子</h2><div class="sub">${sents.length} 句 · 来自逐句精读</div></div></div>
      ${sents.length ? `<div class="kv-list">${sents.map((f, i) => `<div class="draft-item" style="align-items:flex-start">
          <div class="d-main">
            ${f.zh ? `<b style="white-space:normal;font-weight:600">${esc(f.zh)}</b>` : ''}
            <div class="muted small" style="margin-top:2px">${esc(f.en || '')}</div>
            <div class="tiny muted" style="margin-top:4px">${esc(f.title || '')} · ${fmtTime((f.startMs || 0) / 1000)}${f.at ? ` · ${timeAgo(f.at)}` : ''}</div>
          </div>
          <a class="btn sm ghost" href="#/talk/${encodeURIComponent(f.talkId)}">去听</a>
          <button class="btn sm ghost" type="button" data-del-fav-sent="${i}">${icon('trash')}</button>
        </div>`).join('')}</div>`
        : '<div class="empty-box">还没有收藏句子。在详情页逐句精读中点句子右侧的 ☆ 即可收藏。</div>'}
    </div>`;
  }

  function vocabHtml() {
    const vocab = state.vocab || [];
    if (!vocab.length) {
      return `<div class="panel-card">${emptyState('生词本还是空的', '在详情页点击英文字幕中的单词即可查词并一键加入生词本，重点词汇也会出现在「深度分析」里。', '<a class="btn primary" href="#/discover?zh=1">去精读一场演讲</a>')}</div>`;
    }
    return `<div class="panel-card">
      <div class="section-head" style="margin-bottom:12px"><div><h2 style="font-size:17px">生词本</h2><div class="sub">共 ${vocab.length} 个词 · 本地保存${logged ? ' · 已同步到账号' : ''}</div></div></div>
      <div class="vocab-grid">
        ${vocab.map((v) => `<div class="vocab-item">
          <div style="flex:1;min-width:0">
            <div class="v-word">${esc(v.word)}</div>
            <div class="v-mean">${esc(v.meaning || '')}</div>
            <div class="v-meta">${v.talkId ? `<a href="#/talk/${encodeURIComponent(v.talkId)}" style="color:var(--accent-2)">来自演讲 ${esc(v.talkId)}</a>` : ''}${v.zh ? ` · ${esc(v.zh)}` : ''}${v.at ? ` · ${timeAgo(v.at)}` : ''}</div>
          </div>
          <button class="btn sm ghost" type="button" data-del-vocab="${esc(v.word)}" title="删除">${icon('trash')}</button>
        </div>`).join('')}
      </div>
    </div>`;
  }

  function draftsHtml() {
    const drafts = state.drafts || [];
    if (!drafts.length) {
      return `<div class="panel-card">${emptyState('还没有演讲稿', '在「演讲工坊」生成并保存一篇，它会出现在这里。', '<a class="btn primary" href="#/studio">去演讲工坊</a>')}</div>`;
    }
    return `<div class="panel-card">
      <div class="section-head" style="margin-bottom:12px"><div><h2 style="font-size:17px">我的演讲稿</h2><div class="sub">${drafts.length} 篇 · 本地保存${logged ? ' · 已同步到账号' : ''}</div></div><a class="btn sm accent" href="#/studio">${icon('plus')} 新建</a></div>
      <div class="kv-list">
        ${drafts.map((d) => `<details class="layer-card">
          <summary class="layer-summary" style="padding:14px 16px">
            <div class="layer-level" style="width:42px;height:42px;font-size:14px;background:linear-gradient(135deg,#5ac8fa,#1763c9)">${icon('mic')}</div>
            <div class="l-text"><h3 style="font-size:15px">${esc(d.title || d.topic || '未命名演讲稿')}</h3><p>${esc(d.topic || '')} · ${esc(String(d.durationMin || ''))} 分钟 · ${esc(d.language === 'en' ? 'English' : '中文')} · ${esc(timeAgo(d.updatedAt || d.createdAt))}</p></div>
            <span class="layer-caret">⌄</span>
          </summary>
          <div class="layer-body" style="padding:0 16px 16px 16px">
            <div class="template-box" style="max-height:320px;overflow:auto">${esc(d.speech?.markdown || '')}</div>
            <div style="display:flex;gap:8px;margin-top:10px">
              <a class="btn sm" href="#/studio">在工坊中新建/参考</a>
              <button class="btn sm ghost" type="button" data-copy-text="${esc(d.speech?.markdown || '')}">${icon('copy')} 复制全文</button>
              <button class="btn sm ghost" type="button" data-del-draft="${esc(d.id)}">${icon('trash')} 删除</button>
            </div>
          </div>
        </details>`).join('')}
      </div>
    </div>`;
  }

  function fmtBytes(n) {
    const v = Number(n) || 0;
    if (v >= 1048576) return `${(v / 1048576).toFixed(1)} MB`;
    if (v >= 1024) return `${(v / 1024).toFixed(0)} KB`;
    return `${v} B`;
  }

  function desktopCardHtml() {
    const dt = desktopInfo();
    if (!dt) return '';
    return `<div class="settings-card" id="desktopCard">
      <div class="section-head" style="margin-bottom:6px"><div><h3>桌面端：应用与数据更新</h3><div class="desc" style="margin-bottom:0">当前为桌面完整版（内置本地服务：账号同步、AI 深度解析、演讲稿工坊与数据增量更新）。应用更新来自 GitHub Releases（thinkbugs/TED-Insight）；数据更新只下载变更文件。</div></div>
        <span class="badge ai">${icon('sparkles')} 桌面版 v${esc(dt.appVersion || '1.0.0')}</span></div>
      <div class="kv-list" style="margin:12px 0 4px">
        <div class="row" style="display:flex;justify-content:space-between"><span class="muted">应用版本</span><span id="dtAppVer">v${esc(dt.appVersion || '')}</span></div>
        <div class="row" style="display:flex;justify-content:space-between"><span class="muted">内容数据</span><span id="dtDataVer">v${esc(dt.dataVersion || '—')}${dt.dataGeneratedAt ? ' · ' + fmtDate(dt.dataGeneratedAt * 1000) : ''}</span></div>
        <div class="row" style="display:flex;justify-content:space-between"><span class="muted">增量覆盖层</span><span id="dtOverlay">—</span></div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
        <button class="btn primary" type="button" id="btnDataCheck">${icon('clock')} 检查数据更新</button>
        <button class="btn ghost" type="button" id="btnDataApply" hidden>${icon('download')} 下载并应用更新</button>
        <button class="btn ghost" type="button" id="btnAppCheck">${icon('sparkles')} 检查应用更新</button>
        <button class="btn ghost" type="button" id="btnAppInstall" hidden>${icon('download')} 下载并安装新版本</button>
      </div>
      <div class="muted small" id="dtMsg" style="margin-top:8px">数据更新仅下载与内置内容包不同的文件；应用更新会校验签名并自动重启。</div>
    </div>`;
  }

  function bindDesktopCard(dtCard) {
    const msg = dtCard.querySelector('#dtMsg');
    const setMsg = (t, kind = 'muted') => {
      if (!msg) return;
      msg.textContent = t;
      msg.style.color = kind === 'error' ? 'var(--danger)' : kind === 'ok' ? 'var(--ok)' : 'var(--muted)';
    };
    const btnDataCheck = dtCard.querySelector('#btnDataCheck');
    const btnDataApply = dtCard.querySelector('#btnDataApply');
    const btnAppCheck = dtCard.querySelector('#btnAppCheck');
    const btnAppInstall = dtCard.querySelector('#btnAppInstall');
    const dataVer = dtCard.querySelector('#dtDataVer');
    const overlayEl = dtCard.querySelector('#dtOverlay');
    const appVer = dtCard.querySelector('#dtAppVer');
    const alive = () => dtCard.isConnected;

    async function refreshLocal() {
      try {
        const st = await desktopUpdateStatus();
        const loc = st.local || {};
        if (dataVer) {
          dataVer.textContent = `v${loc.version || '—'}${loc.generatedAt ? ' · ' + fmtDate(loc.generatedAt * 1000) : ''}${loc.overlayVersion ? ` → 覆盖 ${loc.overlayVersion}` : ''}`;
        }
        if (overlayEl) overlayEl.textContent = loc.overlayFiles ? `${loc.overlayFiles} 个文件（增量）` : '无（使用内置内容）';
      } catch { /* 忽略 */ }
    }

    async function checkData(force = true) {
      setMsg('正在检查远端数据版本…');
      try {
        const r = await desktopUpdateCheck(force);
        if (!r.ok) { setMsg(r.error || '检查失败', 'error'); btnDataApply.hidden = true; return; }
        if (r.updateAvailable) {
          setMsg(`发现更新：${r.changes} 个文件变更${r.prunes ? `、${r.prunes} 个回退` : ''} · 约 ${fmtBytes(r.bytes)}（远端 v${r.remote.version}）`, 'ok');
          btnDataApply.hidden = false;
          btnDataApply.disabled = false;
        } else {
          setMsg(`内容数据已是最新（v${r.remote.version}，共 ${r.remote.files} 个数据文件）`, 'ok');
          btnDataApply.hidden = true;
        }
      } catch (e) { setMsg(`检查失败：${e.message}`, 'error'); }
    }

    async function pollDataStatus() {
      try {
        const st = await desktopUpdateStatus();
        if (!alive()) return;
        if (['checking', 'downloading', 'applying'].includes(st.state)) {
          setMsg(st.message || '正在更新…');
          setTimeout(pollDataStatus, 400);
          return;
        }
        if (st.state === 'done') {
          setMsg(`${st.message || '数据已更新'}（覆盖 ${st.updated || 0} 个文件）· 正在刷新页面…`, 'ok');
          toast('内容数据已更新', 2200);
          setTimeout(() => location.reload(), 700);
          return;
        }
        if (st.state === 'error') {
          setMsg(`更新失败：${st.error || st.message}`, 'error');
          btnDataApply.hidden = false;
          btnDataApply.disabled = false;
        }
      } catch { /* 忽略 */ }
    }

    btnDataCheck?.addEventListener('click', () => {
      btnDataCheck.disabled = true;
      btnDataApply.hidden = true;
      checkData(true).finally(() => { btnDataCheck.disabled = false; });
    });
    btnDataApply?.addEventListener('click', async () => {
      btnDataApply.disabled = true;
      setMsg('正在启动增量更新…');
      try {
        const r = await desktopUpdateApply();
        if (!r.ok) { setMsg(r.error || '启动失败', 'error'); btnDataApply.disabled = false; return; }
        if (overlayEl) overlayEl.textContent = '更新中…';
        pollDataStatus();
      } catch (e) { setMsg(`启动失败：${e.message}`, 'error'); btnDataApply.disabled = false; }
    });

    async function pollAppStatus(once = false) {
      try {
        const st = await desktopAppStatus();
        if (!alive()) return;
        const up = st.update || {};
        if (appVer && st.version) appVer.textContent = `v${st.version}`;
        if (up.state === 'checking') {
          setMsg('正在检查应用更新（GitHub Releases）…');
          if (!once) setTimeout(() => pollAppStatus(), 600);
          return;
        }
        if (up.state === 'available') {
          setMsg(`发现新版本 v${up.version}${up.notes ? ' · ' + String(up.notes).slice(0, 80) : ''}`, 'ok');
          btnAppInstall.hidden = false;
          btnAppInstall.disabled = false;
          return;
        }
        if (up.state === 'downloading' || up.state === 'installing') {
          setMsg(up.message || '正在下载并安装新版本…');
          setTimeout(() => pollAppStatus(), 700);
          return;
        }
        if (up.state === 'error') {
          setMsg(`应用更新失败：${up.error || '未知错误'}`, 'error');
          return;
        }
        if (up.state === 'uptodate') {
          setMsg(`应用已是最新版本 v${st.version || ''}`, 'ok');
          btnAppInstall.hidden = true;
        }
      } catch { /* 忽略 */ }
    }

    btnAppCheck?.addEventListener('click', async () => {
      btnAppCheck.disabled = true;
      btnAppInstall.hidden = true;
      setMsg('正在检查应用更新（GitHub Releases）…');
      try {
        const r = await desktopAppCheck();
        if (!r.ok) { setMsg(r.error || '检查失败', 'error'); return; }
        setTimeout(() => pollAppStatus(), 450);
      } catch (e) { setMsg(`检查失败：${e.message}`, 'error'); } finally { btnAppCheck.disabled = false; }
    });
    btnAppInstall?.addEventListener('click', async () => {
      btnAppInstall.disabled = true;
      setMsg('正在下载并安装新版本，完成后应用会自动重启…');
      try {
        const r = await desktopAppInstall();
        if (!r.ok) { setMsg(r.error || '安装请求失败', 'error'); btnAppInstall.disabled = false; return; }
        setTimeout(() => pollAppStatus(), 700);
      } catch (e) { setMsg(`安装失败：${e.message}`, 'error'); btnAppInstall.disabled = false; }
    });

    refreshLocal();
    pollAppStatus(true);
  }

  function settingsHtml() {
    const s = state.settings || {};
    const p = state.profile || {};
    return `${desktopCardHtml()}<div class="settings-card">
      <div class="section-head" style="margin-bottom:6px"><div><h3>AI 引擎配置</h3><div class="desc" style="margin-bottom:0">支持任意 OpenAI 兼容接口（OpenAI / DeepSeek / Moonshot / Ollama 等）。用于 AI 深度解析、AI 演讲稿与 AI 趋势研判；Key 仅保存在本机浏览器/你的账号，不会上传第三方。</div></div>
        <span class="badge ${hasAIKey() ? 'ai' : 'local'}">${icon('sparkles')} ${hasAIKey() ? 'AI 已配置' : '未配置 Key'}</span></div>
      <div class="form-grid" style="margin-top:14px">
        <label class="field">AI Base URL <input id="meAiBase" type="text" value="${esc(s.aiBase || 'https://api.openai.com/v1')}" placeholder="https://api.openai.com/v1" autocomplete="off"></label>
        <label class="field">模型 <input id="meAiModel" type="text" value="${esc(s.aiModel || 'gpt-4o-mini')}" placeholder="gpt-4o-mini" autocomplete="off"></label>
        <label class="field span-2">API Key <input id="meAiKey" type="password" value="${esc(s.aiKey || '')}" placeholder="sk-..." autocomplete="off"></label>
      </div>
      <div style="display:flex;gap:8px;align-items:center;margin-top:12px;flex-wrap:wrap">
        <button class="btn primary" type="button" id="btnSaveAI">${icon('check')} 保存 AI 设置</button>
        <button class="btn ghost" type="button" id="btnTestAI2">测试连接</button>
        <span class="muted small" id="meAiTest"></span>
      </div>
    </div>

    <div class="settings-card">
      <h3>双语标题与语言</h3>
      <div class="desc">全站演讲标题支持中英文两种展示，可随时在顶栏切换；此处设置默认偏好。</div>
      <div class="radio-row">
        <label class="radio-pill"><input type="radio" name="titleLang" value="zh"${s.titleLang !== 'en' ? ' checked' : ''}> 中文标题优先</label>
        <label class="radio-pill"><input type="radio" name="titleLang" value="en"${s.titleLang === 'en' ? ' checked' : ''}> English first</label>
      </div>
    </div>

    <div class="settings-card">
      <h3>学习与播放偏好</h3>
      <div class="desc">默认播放速度会应用到所有演讲详情页。</div>
      <div class="form-grid">
        <label class="field">默认播放速度
          <select id="meSpeed">${[0.8, 1, 1.15, 1.3].map((v) => `<option value="${v}"${Number(s.speed || 1) === v ? ' selected' : ''}>${v}×</option>`).join('')}</select>
        </label>
        <div class="field">当前学习目标
          <div class="chip-group">
            <span class="chip small">${esc(levelLabel(p.level))}水平</span>
            <span class="chip small">每日 ${p.dailyTarget || 15} 分钟</span>
            <button class="chip small" type="button" data-goto-tab="${logged ? 'profile' : 'settings'}">调整资料</button>
          </div>
        </div>
      </div>
      <div style="margin-top:12px"><button class="btn primary" type="button" id="btnSavePrefs">${icon('check')} 保存学习偏好</button></div>
    </div>`;
  }

  function accountHtml() {
    const u = auth.user || {};
    const p = state.profile || {};
    return `<div class="settings-card">
      <h3>账号信息</h3>
      <div class="account-grid">
        <div class="account-item"><span>登录邮箱</span><b>${esc(u.email || '')}</b></div>
        <div class="account-item"><span>用户 ID</span><b>#${esc(String(u.id || ''))}</b></div>
        <div class="account-item"><span>注册时间</span><b>${fmtDate((u.createdAt || 0) * 1000)}</b></div>
        <div class="account-item"><span>最近登录</span><b>${fmtDate((u.lastLogin || 0) * 1000)}</b></div>
        <div class="account-item"><span>数据同步</span><b id="accountSyncText" style="color:${auth.syncState === 'error' ? 'var(--danger)' : 'var(--ok)'}">${esc(syncText())}</b></div>
        <div class="account-item"><span>登录昵称</span><b>${esc(p.name || u.name || '')}</b></div>
      </div>
      <div class="muted small" style="margin-top:10px">学习记录、收藏、生词、演讲稿、AI 设置与个人资料会在本机修改后自动同步到你的账号。</div>
    </div>

    <div class="settings-card">
      <h3>修改密码</h3>
      <div class="desc">修改后下次登录请使用新密码；当前会话保持登录状态。</div>
      <div class="form-grid">
        <label class="field span-2">当前密码 <input id="pwOld" type="password" autocomplete="current-password" placeholder="输入当前密码"></label>
        <label class="field">新密码 <input id="pwNew" type="password" autocomplete="new-password" placeholder="至少 8 位"></label>
        <label class="field">确认新密码 <input id="pwNew2" type="password" autocomplete="new-password" placeholder="再次输入新密码"></label>
      </div>
      <div style="display:flex;gap:10px;align-items:center;margin-top:12px;flex-wrap:wrap">
        <button class="btn primary" type="button" id="btnChangePw">${icon('shield')} 更新密码</button>
        <span class="small" id="pwMsg"></span>
      </div>
    </div>

    <div class="settings-card danger-card">
      <h3>退出登录</h3>
      <div class="desc">退出后本机登录态与本地学习数据将被清空（数据仍保留在账号中，下次登录自动恢复）。</div>
      <button class="btn ghost" type="button" id="btnLogout">${icon('export')} 退出登录</button>
    </div>`;
  }

  function dataHtml() {
    const bytes = new Blob([JSON.stringify(user.exportAll())]).size;
    return `<div class="settings-card">
      <h3>数据备份与隐私</h3>
      <div class="desc">${auth.user
        ? '学习数据会同步到你的账号（保存在本机服务端 SQLite），同时缓存在浏览器 localStorage。可随时导出 JSON 备份。'
        : '当前为访客模式：所有数据仅保存在当前浏览器 localStorage，不会上传服务器。登录后可跨设备同步并导出备份。'}</div>
      <div class="kv-list" style="margin-bottom:14px">
        <div class="row" style="display:flex;justify-content:space-between"><span class="muted">本地数据体积</span><span>${(bytes / 1024).toFixed(1)} KB</span></div>
        <div class="row" style="display:flex;justify-content:space-between"><span class="muted">学习记录</span><span>${(state.history || []).length} 条</span></div>
        <div class="row" style="display:flex;justify-content:space-between"><span class="muted">收藏 / 生词 / 演讲稿</span><span>${(state.favTalks || []).length} / ${(state.vocab || []).length} / ${(state.drafts || []).length}</span></div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn primary" type="button" id="btnExportAll">${icon('download')} 导出全部数据（JSON）</button>
        <label class="btn ghost" style="cursor:pointer">${icon('upload')} 导入数据<input id="fileImport" type="file" accept="application/json,.json" hidden></label>
        <button class="btn ghost" type="button" id="btnClearHistory2">${icon('trash')} 清空学习记录</button>
      </div>
    </div>`;
  }

  function tabHtml() {
    if (activeTab === 'profile') return profileTabHtml();
    if (activeTab === 'history') return historyHtml();
    if (activeTab === 'favorites') return favoritesHtml();
    if (activeTab === 'vocab') return vocabHtml();
    if (activeTab === 'drafts') return draftsHtml();
    if (activeTab === 'settings') return settingsHtml();
    if (activeTab === 'account') return accountHtml();
    return dataHtml();
  }

  function paint() {
    root.innerHTML = `<div class="view">
      <div class="container">
        <div style="padding-top:26px">${profileHeroHtml()}</div>
        <div class="me-tabs" id="meTabs">
          ${allowedTabs.map(([k, l, ic]) => `<button type="button" data-tab="${k}" class="${activeTab === k ? 'active' : ''}">${icon(ic)} ${l}</button>`).join('')}
        </div>
        <div id="meContent">${tabHtml()}</div>
      </div>
    </div>`;
    bind();
    applyLanguage(root);
    if (activeTab === 'settings' && params.tab === 'settings') {
      setTimeout(() => root.querySelector('#meAiBase')?.focus(), 120);
    }
  }

  function bind() {
    root.querySelector('#meTabs').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-tab]');
      if (!b) return;
      activeTab = b.dataset.tab;
      root.querySelectorAll('#meTabs button').forEach((x) => x.classList.toggle('active', x.dataset.tab === activeTab));
      root.querySelector('#meContent').innerHTML = tabHtml();
      bindContent();
      try {
        const def = logged ? 'profile' : 'history';
        history.replaceState(null, '', `#/me${activeTab === def ? '' : `?tab=${activeTab}`}`);
      } catch { /* ignore */ }
      applyLanguage(root);
    });
    bindContent();
    // 从其他页面跳转「配置 AI」时自动聚焦
    const focusHandler = () => {
      if (!root.isConnected) return;
      root.querySelector('#meAiBase')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => root.querySelector('#meAiKey')?.focus(), 250);
    };
    window.addEventListener('ted:settings-focus', focusHandler);
    window.addEventListener('ted:sync', syncHandler);
  }

  function syncHandler() {
    if (!root.isConnected) {
      window.removeEventListener('ted:sync', syncHandler);
      return;
    }
    const badge = root.querySelector('#syncBadge');
    if (badge) badge.innerHTML = `${icon('check')} ${esc(syncText())}`;
    const at = root.querySelector('#accountSyncText');
    if (at) { at.textContent = syncText(); at.style.color = auth.syncState === 'error' ? 'var(--danger)' : 'var(--ok)'; }
  }

  function bindContent() {
    const box = root.querySelector('#meContent');
    // 通用：跳转 tab
    root.querySelectorAll('[data-goto-tab]').forEach((b) => b.addEventListener('click', () => {
      const tab = b.dataset.gotoTab;
      const btn = root.querySelector(`#meTabs button[data-tab="${tab}"]`);
      if (btn) btn.click();
    }));
    // 登录/注册按钮
    root.querySelectorAll('[data-auth-action]').forEach((b) => b.addEventListener('click', () => {
      openAuthDialog(b.dataset.authAction === 'register' ? 'register' : 'login');
    }));

    // ---- 个人资料 ----
    if (activeTab === 'profile') {
      const emojiGrid = box.querySelector('#pfEmojiGrid');
      const colorGrid = box.querySelector('#pfColorGrid');
      const preview = box.querySelector('#pfAvatarPreview');
      const updatePreview = () => {
        const emoji = box.querySelector('#pfEmoji')?.value || '';
        const color = box.querySelector('#pfColor')?.value || '#e62b1e';
        const nm = box.querySelector('#pfName')?.value.trim() || '学';
        if (preview) {
          preview.textContent = emoji || nm.slice(0, 1).toUpperCase();
          preview.style.background = color;
        }
      };
      emojiGrid?.addEventListener('click', (e) => {
        const b = e.target.closest('[data-emoji]');
        if (!b) return;
        box.querySelector('#pfEmoji').value = b.dataset.emoji;
        emojiGrid.querySelectorAll('.emoji-opt').forEach((x) => x.classList.toggle('on', x === b));
        updatePreview();
      });
      colorGrid?.addEventListener('click', (e) => {
        const b = e.target.closest('[data-color]');
        if (!b) return;
        box.querySelector('#pfColor').value = b.dataset.color;
        colorGrid.querySelectorAll('.color-opt').forEach((x) => x.classList.toggle('on', x === b));
        updatePreview();
      });
      box.querySelector('#pfName')?.addEventListener('input', updatePreview);
      box.querySelector('#pfDaily')?.addEventListener('click', (e) => {
        const b = e.target.closest('[data-daily]');
        if (!b) return;
        box.querySelector('#pfDailyVal').value = b.dataset.daily;
        box.querySelectorAll('#pfDaily .chip').forEach((x) => x.classList.toggle('on', x === b));
      });
      const saveBtn = box.querySelector('#btnSaveProfile');
      saveBtn?.addEventListener('click', () => {
        const name = box.querySelector('#pfName').value.trim();
        if (!name) { toast('昵称不能为空', 1800); return; }
        const interests = [...box.querySelectorAll('.interest-grid input:checked')].map((x) => x.value);
        updateProfileLocal({
          name,
          goal: box.querySelector('#pfGoal').value.trim(),
          bio: box.querySelector('#pfBio').value.trim(),
          level: box.querySelector('#pfLevel').value,
          dailyTarget: Number(box.querySelector('#pfDailyVal').value) || 15,
          interests,
          avatarEmoji: box.querySelector('#pfEmoji').value,
          avatarColor: box.querySelector('#pfColor').value,
        });
      });
    }

    // ---- 历史 ----
    box.querySelectorAll('[data-del-history]').forEach((b) => b.addEventListener('click', () => {
      user.removeHistory(b.dataset.delHistory); paint(); toast('已移除记录', 1400);
    }));
    const clearBtn = box.querySelector('[data-clear-history]');
    if (clearBtn) clearBtn.addEventListener('click', () => {
      if (!window.confirm('清空全部学习记录？（不影响收藏、生词与演讲稿）')) return;
      user.clearHistory(); paint(); toast('学习记录已清空', 1500);
    });
    // 收藏
    box.querySelectorAll('[data-unfav-talk]').forEach((b) => b.addEventListener('click', () => {
      const t = state.byId.get(String(b.dataset.unfavTalk));
      if (t) user.toggleFavTalk(t);
      paint(); toast('已取消收藏', 1400);
    }));
    box.querySelectorAll('[data-del-fav-sent]').forEach((b) => b.addEventListener('click', () => {
      const i = Number(b.dataset.delFavSent);
      const f = state.favorites[i];
      if (f) user.removeFavSentence(f.talkId, f.startMs);
      paint(); toast('已移除句子', 1400);
    }));
    // 生词
    box.querySelectorAll('[data-del-vocab]').forEach((b) => b.addEventListener('click', () => {
      user.removeVocab(b.dataset.delVocab); paint(); toast('已删除生词', 1400);
    }));
    // 演讲稿
    box.querySelectorAll('[data-del-draft]').forEach((b) => b.addEventListener('click', () => {
      if (!window.confirm('删除这篇演讲稿？')) return;
      user.deleteDraft(b.dataset.delDraft); paint(); toast('已删除', 1400);
    }));

    // ---- 偏好与 AI ----
    const dtCard = box.querySelector('#desktopCard');
    if (dtCard) bindDesktopCard(dtCard);
    box.querySelectorAll('input[name="titleLang"]').forEach((r) => r.addEventListener('change', () => {
      if (!r.checked) return;
      user.saveSettings({ titleLang: r.value });
      applyLanguage(document);
      window.dispatchEvent(new Event('ted:user-changed'));
      toast(r.value === 'zh' ? '默认标题：中文优先' : '默认标题：English first', 1600);
    }));
    const saveAI = box.querySelector('#btnSaveAI');
    if (saveAI) saveAI.addEventListener('click', async () => {
      user.saveSettings({
        aiBase: box.querySelector('#meAiBase').value.trim() || 'https://api.openai.com/v1',
        aiModel: box.querySelector('#meAiModel').value.trim() || 'gpt-4o-mini',
        aiKey: box.querySelector('#meAiKey').value.trim(),
      });
      window.dispatchEvent(new Event('ted:user-changed'));
      // 防止输入框被重绘清空：局部更新徽标与提示
      const badge = box.querySelector('.settings-card .badge');
      if (badge) {
        badge.className = `badge ${hasAIKey() ? 'ai' : 'local'}`;
        badge.innerHTML = `${icon('sparkles')} ${hasAIKey() ? 'AI 已配置' : '未配置 Key'}`;
      }
      toast(hasAIKey() ? 'AI 配置已保存' : '已保存（未填写 Key，保持本地解析模式）', 1800);
    });
    const testBtn = box.querySelector('#btnTestAI2');
    if (testBtn) testBtn.addEventListener('click', async () => {
      const resEl = box.querySelector('#meAiTest');
      resEl.textContent = '测试中…';
      resEl.style.color = 'var(--muted)';
      try {
        const res = await testAI({
          baseUrl: box.querySelector('#meAiBase').value.trim() || 'https://api.openai.com/v1',
          apiKey: box.querySelector('#meAiKey').value.trim(),
          model: box.querySelector('#meAiModel').value.trim() || 'gpt-4o-mini',
        });
        resEl.textContent = res.ok ? `连接成功 · ${res.model}` : `失败：${res.error}`;
        resEl.style.color = res.ok ? 'var(--ok)' : 'var(--danger)';
      } catch (e) {
        resEl.textContent = `失败：${e.message}`;
        resEl.style.color = 'var(--danger)';
      }
    });
    const savePrefs = box.querySelector('#btnSavePrefs');
    if (savePrefs) savePrefs.addEventListener('click', () => {
      user.saveSettings({ speed: Number(box.querySelector('#meSpeed').value) || 1 });
      window.dispatchEvent(new Event('ted:user-changed'));
      toast('学习偏好已保存', 1600);
    });

    // ---- 账号与安全 ----
    const pwBtn = box.querySelector('#btnChangePw');
    if (pwBtn) pwBtn.addEventListener('click', async () => {
      const oldPw = box.querySelector('#pwOld').value;
      const n1 = box.querySelector('#pwNew').value;
      const n2 = box.querySelector('#pwNew2').value;
      const msg = box.querySelector('#pwMsg');
      const setMsg = (t, ok) => { msg.textContent = t; msg.style.color = ok ? 'var(--ok)' : 'var(--danger)'; };
      if (!oldPw || !n1) return setMsg('请填写当前密码与新密码', false);
      if (n1.length < 8) return setMsg('新密码至少需要 8 位', false);
      if (n1 !== n2) return setMsg('两次输入的新密码不一致', false);
      pwBtn.disabled = true;
      try {
        await changePassword(oldPw, n1);
        setMsg('密码已更新，下次登录请使用新密码', true);
        box.querySelector('#pwOld').value = '';
        box.querySelector('#pwNew').value = '';
        box.querySelector('#pwNew2').value = '';
        toast('密码已更新', 1800);
      } catch (e) {
        setMsg(e.message || '修改失败', false);
      } finally { pwBtn.disabled = false; }
    });
    const logoutBtn = box.querySelector('#btnLogout');
    if (logoutBtn) logoutBtn.addEventListener('click', async () => {
      if (!window.confirm('退出登录？本机数据将清空，账号内数据保留。')) return;
      await logout();
    });

    // ---- 数据 ----
    const exp = box.querySelector('#btnExportAll');
    if (exp) exp.addEventListener('click', () => {
      const data = user.exportAll();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `ted-insight-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast('已导出备份文件', 1600);
    });
    const imp = box.querySelector('#fileImport');
    if (imp) imp.addEventListener('change', async () => {
      const f = imp.files?.[0];
      if (!f) return;
      try {
        const obj = JSON.parse(await f.text());
        user.importAll(obj);
        window.dispatchEvent(new Event('ted:user-changed'));
        applyLanguage(document);
        paint();
        toast('数据导入成功', 2000);
      } catch (e) {
        toast(`导入失败：${e.message}`, 3000);
      }
    });
    const clr2 = box.querySelector('#btnClearHistory2');
    if (clr2) clr2.addEventListener('click', () => {
      if (!window.confirm('清空全部学习记录？')) return;
      user.clearHistory(); paint(); toast('学习记录已清空', 1500);
    });
  }

  paint();
  window.scrollTo(0, 0);
}
