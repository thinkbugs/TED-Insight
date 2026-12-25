import {
  state, user, setSyncHandler, saveLS, LS, DEFAULT_SETTINGS, DEFAULT_PROFILE, toast,
} from './store.js';
import { backendAvailable } from './api.js';

export const auth = {
  user: null,
  ready: false,
  syncState: 'idle',   // idle | saving | saved | error
  lastSync: 0,
  error: '',
};

async function api(url, { method = 'GET', body } = {}) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers['content-type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const r = await fetch(url, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.ok === false) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}

function profilePayload() {
  const p = state.profile || {};
  return {
    name: p.name || '学习者',
    bio: p.bio || '',
    goal: p.goal || '',
    level: p.level || 'intermediate',
    interests: p.interests || [],
    avatarEmoji: p.avatarEmoji || '',
    avatarColor: p.avatarColor || '#e62b1e',
    dailyTarget: p.dailyTarget || 15,
  };
}

function applyServerUser(u) {
  if (!u) return;
  const created = u.createdAt ? u.createdAt * 1000 : (state.profile.createdAt || Date.now());
  state.profile = {
    ...state.profile,
    name: u.name || '学习者',
    email: u.email || '',
    bio: u.bio || '',
    goal: u.goal || '',
    level: u.level || 'intermediate',
    interests: Array.isArray(u.interests) ? u.interests : [],
    avatarEmoji: u.avatarEmoji || '',
    avatarColor: u.avatarColor || '#e62b1e',
    dailyTarget: u.dailyTarget || 15,
    createdAt: created,
    joinedAt: state.profile.joinedAt || created,
  };
  saveLS(LS.profile, state.profile);
}

function applyServerData(data) {
  if (!data) return;
  if (data.settings && typeof data.settings === 'object') {
    state.settings = { ...DEFAULT_SETTINGS, ...data.settings };
    saveLS(LS.settings, state.settings);
  }
  if (data.progress && typeof data.progress === 'object') {
    state.progress = data.progress;
    saveLS(LS.progress, state.progress);
  }
  if (Array.isArray(data.history)) { state.history = data.history; saveLS(LS.history, state.history); }
  if (Array.isArray(data.favTalks)) { state.favTalks = data.favTalks; saveLS(LS.favTalks, state.favTalks); }
  if (Array.isArray(data.favorites)) { state.favorites = data.favorites; saveLS(LS.favorites, state.favorites); }
  if (Array.isArray(data.vocab)) { state.vocab = data.vocab; saveLS(LS.vocab, state.vocab); }
  if (Array.isArray(data.drafts)) { state.drafts = data.drafts; saveLS(LS.drafts, state.drafts); }
  if (data.notes && typeof data.notes === 'object') { state.notes = data.notes; saveLS(LS.notes, state.notes); }
}

async function uploadAll() {
  const items = {
    settings: state.settings,
    progress: state.progress,
    history: state.history,
    favTalks: state.favTalks,
    favorites: state.favorites,
    vocab: state.vocab,
    drafts: state.drafts,
    notes: state.notes,
  };
  await api('api/user/data', { method: 'POST', body: { items } });
}

async function afterAuth(isNew) {
  let data = {};
  try {
    const d = await api('api/user/data');
    data = d.data || {};
  } catch { data = {}; }
  if (isNew) {
    try {
      const localPayload = profilePayload();
      const pd = await api('api/auth/profile', {
        method: 'POST',
        body: { ...localPayload, name: auth.user.name || localPayload.name },
      });
      if (pd.user) auth.user = pd.user;
    } catch { /* ignore */ }
    await uploadAll();
    applyServerUser(auth.user);
  } else if (Object.keys(data).length === 0) {
    await uploadAll();
    applyServerUser(auth.user);
  } else {
    applyServerUser(auth.user);
    applyServerData(data);
  }
  auth.syncState = 'saved';
  auth.lastSync = Date.now();
  auth.error = '';
  window.dispatchEvent(new Event('ted:auth-changed'));
}

export async function login(email, password) {
  const d = await api('api/auth/login', { method: 'POST', body: { email, password } });
  auth.user = d.user;
  await afterAuth(false);
  return d.user;
}

export async function register(email, password, name) {
  const d = await api('api/auth/register', { method: 'POST', body: { email, password, name } });
  auth.user = d.user;
  await afterAuth(true);
  return d.user;
}

export async function logout() {
  try { await api('api/auth/logout', { method: 'POST', body: {} }); } catch { /* ignore */ }
  auth.user = null;
  auth.syncState = 'idle';
  auth.lastSync = 0;
  user.resetLocalData();
  window.dispatchEvent(new Event('ted:auth-changed'));
  toast('已退出登录，本地学习数据已清空', 2200);
}

export function updateProfileLocal(patch) {
  user.saveProfile(patch);
  if (auth.user) auth.user = { ...auth.user, ...patch };
  window.dispatchEvent(new Event('ted:auth-changed'));
  toast('个人资料已保存', 1600);
}

export async function changePassword(oldPassword, newPassword) {
  return api('api/auth/password', { method: 'POST', body: { oldPassword, newPassword } });
}

export async function refreshAuth() {
  if (!backendAvailable()) { auth.user = null; auth.ready = true; return null; }
  try {
    const d = await api('api/auth/me');
    auth.user = d.user || null;
  } catch { auth.user = null; }
  auth.ready = true;
  if (auth.user) {
    try {
      const d = await api('api/user/data');
      const data = d.data || {};
      applyServerUser(auth.user);
      if (Object.keys(data).length) applyServerData(data);
      auth.syncState = 'saved';
      auth.lastSync = Date.now();
    } catch { /* ignore */ }
  }
  return auth.user;
}

/* ------------------------------------------------------------ 同步回调 */
const syncTimers = new Map();
function bindSync() {
  setSyncHandler((key) => {
    if (!auth.user) return;
    clearTimeout(syncTimers.get(key));
    syncTimers.set(key, setTimeout(async () => {
      if (!auth.user) return;
      try {
        auth.syncState = 'saving';
        window.dispatchEvent(new Event('ted:sync'));
        if (key === 'profile') {
          const d = await api('api/auth/profile', { method: 'POST', body: profilePayload() });
          if (d.user) auth.user = d.user;
        } else {
          await api('api/user/data', { method: 'POST', body: { key, value: user.snapshotForSync(key) } });
        }
        auth.syncState = 'saved';
        auth.lastSync = Date.now();
        auth.error = '';
      } catch (e) {
        auth.syncState = 'error';
        auth.error = e.message || '同步失败';
      }
      window.dispatchEvent(new Event('ted:sync'));
    }, key === 'progress' ? 1500 : 450));
  });
}

/* ------------------------------------------------------------ 登录 / 注册弹窗 */
let authMode = 'login';
let authBound = false;

function setAuthMode(mode) {
  authMode = mode === 'register' ? 'register' : 'login';
  const dlg = document.getElementById('dlgAuth');
  if (!dlg) return;
  dlg.querySelectorAll('[data-auth-tab]').forEach((b) => b.classList.toggle('active', b.dataset.authTab === authMode));
  dlg.querySelector('#authTitle').textContent = authMode === 'register' ? '创建 TED Insight 账号' : '登录 TED Insight';
  dlg.querySelector('#authSubmit').textContent = authMode === 'register' ? '注册并登录' : '登录';
  dlg.querySelector('#authNameField').hidden = authMode !== 'register';
  dlg.querySelector('#authSub').textContent = authMode === 'register'
    ? '注册后，你当前本机的学习画像与学习数据会自动同步到新账号。'
    : '登录后，学习记录、收藏、生词本、演讲稿与 AI 配置将同步到你的账号。';
  dlg.querySelector('#authPassword').setAttribute('placeholder', authMode === 'register' ? '至少 8 位密码' : '输入密码');
  const err = dlg.querySelector('#authError');
  err.hidden = true;
  err.textContent = '';
}

export function openAuthDialog(mode = 'login') {
  if (!backendAvailable()) {
    toast('当前为 GitHub Pages 静态浏览版：账号登录、资料同步与 AI 配置请在本地完整服务使用', 3600);
    return;
  }
  const dlg = document.getElementById('dlgAuth');
  if (!dlg) return;
  setAuthMode(mode);
  if (!dlg.open) {
    dlg.querySelector('#authEmail').value = '';
    dlg.querySelector('#authPassword').value = '';
    dlg.querySelector('#authName').value = '';
    dlg.showModal();
  }
  setTimeout(() => dlg.querySelector('#authEmail')?.focus(), 40);
}

function bindAuthDialog() {
  if (authBound) return;
  authBound = true;
  const dlg = document.getElementById('dlgAuth');
  if (!dlg) return;
  dlg.querySelectorAll('[data-auth-tab]').forEach((b) => b.addEventListener('click', () => setAuthMode(b.dataset.authTab)));
  dlg.querySelectorAll('[data-auth-close]').forEach((b) => b.addEventListener('click', () => dlg.close()));
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.querySelector('#authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = dlg.querySelector('#authError');
    const btn = dlg.querySelector('#authSubmit');
    const email = dlg.querySelector('#authEmail').value.trim();
    const password = dlg.querySelector('#authPassword').value;
    const name = dlg.querySelector('#authName').value.trim();
    errEl.hidden = true;
    if (authMode === 'register' && password.length < 8) {
      errEl.textContent = '密码至少需要 8 位';
      errEl.hidden = false;
      return;
    }
    btn.disabled = true;
    const oldTxt = btn.textContent;
    btn.textContent = authMode === 'register' ? '注册中…' : '登录中…';
    try {
      let u;
      if (authMode === 'register') u = await register(email, password, name);
      else u = await login(email, password);
      dlg.close();
      dlg.querySelector('#authPassword').value = '';
      dlg.querySelector('#authEmail').value = '';
      dlg.querySelector('#authName').value = '';
      toast(`欢迎，${u.name || '学习者'}`, 2000);
    } catch (err) {
      errEl.textContent = err.message || '操作失败，请重试';
      errEl.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = oldTxt === '注册并登录' || authMode === 'register' ? '注册并登录' : '登录';
      if (authMode === 'login') btn.textContent = '登录';
    }
  });
}

export async function initAuth() {
  if (!backendAvailable()) {
    auth.user = null;
    auth.ready = true;
    return null;
  }
  bindSync();
  bindAuthDialog();
  return refreshAuth();
}
