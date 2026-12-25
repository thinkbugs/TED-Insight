// 统一封装 tauri build：自动从 ~/.config/ted-insight/updater.key 读取签名私钥（或使用环境变量）
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const env = { ...process.env };
if (!env.TAURI_SIGNING_PRIVATE_KEY) {
  const keyPath = env.TED_UPDATER_KEY_PATH || path.join(os.homedir(), '.config', 'ted-insight', 'updater.key');
  const pwPath = path.join(path.dirname(keyPath), 'updater.key.password');
  if (fs.existsSync(keyPath)) {
    env.TAURI_SIGNING_PRIVATE_KEY = fs.readFileSync(keyPath, 'utf8').trim();
    if (!env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD && fs.existsSync(pwPath)) {
      env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD = fs.readFileSync(pwPath, 'utf8');
    }
  }
}
if (!env.TAURI_SIGNING_PRIVATE_KEY) {
  console.error('未找到更新签名私钥：请设置 TAURI_SIGNING_PRIVATE_KEY / TAURI_SIGNING_PRIVATE_KEY_PASSWORD，或将私钥放到 ~/.config/ted-insight/updater.key');
  process.exit(1);
}
const cli = path.join(desktop, 'node_modules', '.bin', process.platform === 'win32' ? 'tauri.cmd' : 'tauri');
const r = spawnSync(cli, ['build', ...args], { stdio: 'inherit', env, cwd: desktop, shell: process.platform === 'win32' });
process.exit(r.status ?? 1);
