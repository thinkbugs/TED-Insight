import {
  state, initStore, user, applyLanguage, hasAIKey, toast, esc,
} from './store.js';
import { bindDialogs, openSettingsDialog } from './dialog.js';
import { auth, initAuth, openAuthDialog } from './auth.js';
import { detectBackend, backendAvailable, desktopInfo, desktopUpdateCheck } from './api.js';
import { renderHome } from './views/home.js';
import { renderDiscover } from './views/discover.js';
import { renderTalk } from './views/talk.js';
import { renderTrends } from './views/trends.js';
import { renderStudio } from './views/studio.js';
import { renderEnglish } from './views/english.js';
import { renderMe } from './views/me.js';

const app = document.getElementById('app');
let cleanup = null;
let currentRoute = 'home';

function parseHash() {
  const raw = (location.hash || '').replace(/^#/, '');
  const [pathPart, queryPart] = raw.split('?');
  const parts = pathPart.split('/').filter(Boolean);
  const params = Object.fromEntries(new URLSearchParams(queryPart || ''));
  let name = parts[0] || 'home';
  if (name === '' || name === 'index.html') name = 'home';
  const arg = parts[1] ? decodeURIComponent(parts[1]) : '';
  return { name, arg, params };
}

function updateChrome() {
  const p = state.profile || {};
  const staticMode = !backendAvailable();
  const logged = !!auth.user && !staticMode;
  const name = staticMode ? '静态浏览版' : (logged ? (p.name || auth.user.name || '学习者') : '登录 / 注册');
  const chip = document.getElementById('profileChip');
  const avatar = document.getElementById('avatarChip');
  const nameEl = document.getElementById('profileChipName');
  if (chip) chip.classList.toggle('guest', !logged);
  if (avatar) {
    avatar.textContent = staticMode ? '◎' : (logged ? (p.avatarEmoji || name.slice(0, 1).toUpperCase()) : '→');
    avatar.style.background = logged ? (p.avatarColor || '#e62b1e') : '';
  }
  if (nameEl) nameEl.textContent = name;
  const dot = document.getElementById('aiDot');
  const dotText = document.getElementById('aiDotText');
  const on = hasAIKey();
  if (dot) dot.classList.toggle('on', on && !staticMode);
  if (dotText) dotText.textContent = staticMode ? '在线内容 · 内置解析' : (logged ? (on ? 'AI 已连接' : '本地解析') : '访客 · 本地模式');
  document.querySelectorAll('#langToggle button').forEach((b) => {
    b.classList.toggle('active', b.dataset.lang === (state.settings.titleLang || 'zh'));
  });
}

function setActiveNav(name) {
  const map = { home: 'home', discover: 'discover', talk: 'discover', trends: 'trends', studio: 'studio', english: 'english', me: 'me' };
  const active = map[name] || 'home';
  document.querySelectorAll('#mainNav a, #mobileNav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === active));
}

async function renderRoute() {
  const { name, arg, params } = parseHash();
  currentRoute = name;
  if (typeof cleanup === 'function') {
    try { cleanup(); } catch { /* ignore */ }
    cleanup = null;
  }
  setActiveNav(name);
  updateChrome();
  const root = app;
  try {
    if (name === 'discover') {
      await renderDiscover(root, params);
    } else if (name === 'talk') {
      cleanup = await renderTalk(root, arg, params);
    } else if (name === 'trends') {
      await renderTrends(root);
    } else if (name === 'studio') {
      await renderStudio(root, params);
    } else if (name === 'english') {
      cleanup = await renderEnglish(root, params);
    } else if (name === 'me') {
      await renderMe(root, params);
    } else {
      await renderHome(root);
    }
    applyLanguage(root);
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="container"><div class="empty-state">
      <h3>页面加载出错</h3><p class="muted">${esc(e.message || String(e))}</p>
      <div style="margin-top:16px"><a class="btn" href="#/home">返回首页</a></div>
    </div></div>`;
  }
}

function bindChrome() {
  const chip = document.getElementById('profileChip');
  if (chip) chip.addEventListener('click', (e) => {
    if (!backendAvailable()) {
      e.preventDefault();
      toast('当前为 GitHub Pages 静态浏览版：账号登录、AI 配置与演讲稿生成请在本地完整服务使用', 3600);
      return;
    }
    if (!auth.user) {
      e.preventDefault();
      openAuthDialog('login');
    }
  });

  // 顶栏搜索
  const form = document.getElementById('navSearchForm');
  const input = document.getElementById('navSearch');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value.trim();
    const target = q ? `#/discover?q=${encodeURIComponent(q)}` : '#/discover';
    if (location.hash === target) renderRoute();
    else location.hash = target;
  });

  // 标题语言切换
  document.getElementById('langToggle').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-lang]');
    if (!b) return;
    const lang = b.dataset.lang;
    if ((state.settings.titleLang || 'zh') === lang) return;
    user.saveSettings({ titleLang: lang });
    applyLanguage(document);
    updateChrome();
    toast(lang === 'zh' ? '标题：中文优先（无官方中译时显示英文）' : '标题：English first', 1700);
  });

  // 全局委托：滚动箭头 / 设置 / 复制
  document.addEventListener('click', (e) => {
    const arrow = e.target.closest('.rail-arrow');
    if (arrow) {
      const shell = arrow.closest('.rail-shell');
      const rail = shell?.querySelector('.rail');
      if (rail) rail.scrollBy({ left: Number(arrow.dataset.railDir || 1) * Math.max(240, rail.clientWidth * 0.78), behavior: 'smooth' });
      return;
    }
    if (e.target.closest('[data-open-settings]')) {
      e.preventDefault();
      openSettingsDialog();
      return;
    }
    const copyEl = e.target.closest('[data-copy-text]');
    if (copyEl) {
      const txt = copyEl.dataset.copyText || '';
      if (txt) navigator.clipboard?.writeText(txt).then(() => toast('已复制', 1500), () => toast('复制失败', 1500));
    }
  });

  window.addEventListener('ted:user-changed', () => updateChrome());
  window.addEventListener('ted:auth-changed', () => {
    updateChrome();
    applyLanguage(document);
    if (currentRoute === 'me') renderRoute();
  });
}

/** Windows 无边框窗口：自定义标题栏窗口按钮 + 顶栏拖拽（仅 URL 带 ?chrome=frameless 时启用） */
function setupFramelessChrome() {
  if (document.getElementById('winControls')) return;
  document.body.classList.add('win-frameless');
  const bar = document.createElement('div');
  bar.id = 'winControls';
  bar.className = 'win-controls';
  bar.innerHTML = [
    '<button type="button" data-win="minimize" aria-label="最小化" title="最小化">–</button>',
    '<button type="button" data-win="toggle-maximize" aria-label="最大化 / 还原" title="最大化 / 还原">▢</button>',
    '<button type="button" data-win="close" aria-label="关闭" title="关闭">✕</button>',
  ].join('');
  document.body.appendChild(bar);
  const send = (action) => fetch(`/api/desktop/window/${action}`, { method: 'POST' }).catch(() => {});
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-win]');
    if (b) send(b.dataset.win);
  });
  const topbar = document.getElementById('topbar');
  const interactive = (t) => !!(t && t.closest && t.closest(
    'a,button,input,select,textarea,label,[role="button"],.lang-toggle,.nav-search,.profile-chip,.win-controls'
  ));
  topbar?.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || interactive(e.target)) return;
    if (document.querySelector('dialog[open]')) return;
    send('drag');
  });
  topbar?.addEventListener('dblclick', (e) => {
    if (interactive(e.target)) return;
    send('toggle-maximize');
  });
}

async function boot() {
  updateChrome();
  try {
    await initStore();
    await detectBackend();
    await initAuth();
  } catch (e) {
    app.innerHTML = `<div class="container"><div class="empty-state"><h3>初始化失败</h3><p class="muted">${esc(e.message)}</p></div></div>`;
    return;
  }
  bindChrome();
  bindDialogs();
  if (new URLSearchParams(location.search).get('chrome') === 'frameless') setupFramelessChrome();
  window.addEventListener('hashchange', renderRoute);
  if (!location.hash) location.hash = '#/home';
  await renderRoute();
  // 桌面端：启动后静默检查内容数据增量更新，有更新时提示前往用户中心一键应用
  if (desktopInfo()) {
    setTimeout(async () => {
      try {
        const r = await desktopUpdateCheck(false);
        if (r && r.ok && r.updateAvailable) {
          toast(`发现内容数据更新：${r.changes} 个文件（约 ${(r.bytes / 1048576).toFixed(1)} MB）· 可前往「我的 → 偏好与 AI」一键更新`, 6500);
        }
      } catch { /* 离线时忽略 */ }
    }, 2400);
  }
  window.__ted = { state, auth, user, renderRoute, openSettingsDialog, openAuthDialog, backendAvailable, desktopInfo };
}

boot();
