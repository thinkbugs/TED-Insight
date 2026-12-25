import { state, user, toast } from './store.js';
import { auth, openAuthDialog } from './auth.js';
import { backendAvailable } from './api.js';

let promptCfg = null;

export function bindDialogs() {
  const promptDlg = document.getElementById('dlgPrompt');
  const promptSave = document.getElementById('promptSave');
  if (promptSave) {
    promptSave.addEventListener('click', () => {
      const val = document.getElementById('promptInput').value;
      if (promptCfg && typeof promptCfg.onSave === 'function') promptCfg.onSave(val.trim());
      if (promptDlg) promptDlg.close();
      promptCfg = null;
    });
  }
}

/** AI 与所有设置统一收口到用户中心（我的空间 → 偏好与 AI）；未登录先登录 */
export function openSettingsDialog() {
  if (!backendAvailable()) {
    toast('当前为静态浏览版：AI 配置与所有设置请在本地完整服务使用', 3000);
    return;
  }
  const target = '#/me?tab=settings';
  if (!auth.user) {
    if (location.hash !== target) location.hash = target;
    openAuthDialog('login');
    toast('请先登录，登录后进入「偏好与 AI」配置', 2400);
    return;
  }
  if (location.hash === target) {
    window.dispatchEvent(new Event('ted:settings-focus'));
  } else {
    location.hash = target;
  }
  setTimeout(() => window.dispatchEvent(new Event('ted:settings-focus')), 80);
  toast('设置已迁移至「我的空间 → 偏好与 AI」', 1800);
}

export function openPrompt({ title = '编辑', label = '内容', value = '', placeholder = '', onSave }) {
  const dlg = document.getElementById('dlgPrompt');
  if (!dlg) return;
  document.getElementById('promptTitle').textContent = title;
  document.getElementById('promptLabel').textContent = label;
  const input = document.getElementById('promptInput');
  input.value = value || '';
  input.placeholder = placeholder || '';
  promptCfg = { onSave };
  dlg.showModal();
  setTimeout(() => input.focus(), 30);
}
