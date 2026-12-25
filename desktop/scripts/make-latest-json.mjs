// 由 CI 下载的构建产物生成 Tauri updater 的 latest.json
// 用法：node desktop/scripts/make-latest-json.mjs <artifacts-dir> [tag]
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2] || 'artifacts';
const tag = (process.argv[3] || process.env.GITHUB_REF_NAME || 'v1.0.0').trim();
const version = tag.replace(/^v/, '');
const repo = process.env.GITHUB_REPOSITORY || 'thinkbugs/TED-Insight';
const base = `https://github.com/${repo}/releases/download/${tag}/`;

const files = fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile());
const find = (re) => files.find((f) => re.test(f));
const readSig = (f) => {
  const p = path.join(dir, `${f}.sig`);
  if (!fs.existsSync(p)) {
    console.warn(`[latest.json] 缺少签名文件：${p}`);
    return '';
  }
  return fs.readFileSync(p, 'utf8').trim();
};

const platforms = {};
const mac = find(/TED-Insight-macOS.*\.app\.tar\.gz$/);
const win = find(/TED-Insight-Windows.*-setup\.exe$/);
if (mac) platforms['darwin-aarch64'] = { signature: readSig(mac), url: base + encodeURIComponent(mac) };
if (win) platforms['windows-x86_64'] = { signature: readSig(win), url: base + encodeURIComponent(win) };

if (!Object.keys(platforms).length) {
  console.error('[latest.json] 未在目录中找到可用的更新产物：', dir, files);
  process.exit(1);
}
for (const [k, v] of Object.entries(platforms)) {
  if (!v.signature) {
    console.error(`[latest.json] ${k} 缺少有效的签名内容`);
    process.exit(1);
  }
}

const manifest = {
  version,
  notes:
    process.env.RELEASE_NOTES ||
    `TED Insight ${version} · 桌面完整版（本地后端 / 账号同步 / AI 深度解析与演讲稿工坊 / 内容数据增量更新 / 自动更新）`,
  pub_date: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
  platforms,
};
const out = path.join(dir, 'latest.json');
fs.writeFileSync(out, JSON.stringify(manifest, null, 2) + '\n');
console.log(`[latest.json] ${out}`);
console.log(JSON.stringify(manifest, null, 2));
