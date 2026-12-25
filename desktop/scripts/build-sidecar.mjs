import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, 'build-sidecar.py');
const candidates = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'];
for (const py of candidates) {
  const r = spawnSync(py, [script], { stdio: 'inherit', env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' } });
  if (!r.error) process.exit(r.status ?? 1);
}
console.error('未找到 Python 3，请安装后重试（需要 python3 或 python）');
process.exit(1);
