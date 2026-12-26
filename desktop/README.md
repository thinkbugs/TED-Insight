# TED Insight · Desktop（Tauri 2 · 完整能力版）

Tauri 2（Rust 外壳 + 系统 WebView）桌面客户端：**完整能力接入（方案 A）**——Rust 负责窗口/菜单/自动更新/看门狗，随包内置 Python sidecar 本地服务（账号体系、AI 深度解析、演讲稿工坊、**英语工坊 AI 英语精读包与英文创作**、趋势 AI、数据增量更新），内容数据为 7772 场 TED 演讲静态包（382MB，内嵌本地认知解析与价值模型）。

- **macOS（Apple Silicon / arm64）**：本地与 CI 均构建 `.app` + `.dmg` + 自动更新产物
- **Windows（x64）**：同一套 Rust + Web + Python 源码，由 GitHub Actions `windows-latest` 构建 NSIS 安装包（本次已产出 Release 资产）
- **Linux**：按需求暂不交付（保留 `build:linux` 脚本，未纳入 CI）

自动更新源：**GitHub Releases** → `https://github.com/thinkbugs/TED-Insight/releases/latest/download/latest.json`
源码仓库：`https://github.com/thinkbugs/TED-Insight`
正式发布页：`https://github.com/thinkbugs/TED-Insight/releases`

**本地构建产物与最新 Release（v1.2.1）**
- macOS `dist/TED-Insight-macOS-arm64-1.2.1.dmg` · 245MB · sha256 `92bbf8b611a7f3f997b88b9feffde72a5b59e2b80b46fb9044383d626d7d6f71`（GitHub Release 同版 DMG 219.57MB）
- macOS 更新包 `dist/TED-Insight-macOS-arm64-1.2.1.app.tar.gz` · 127MB · sha256 `d854c263aeea13cffad77741b9d8d4feef6f0f7c654321a5125b4f4cb7f4df75`（+ `.sig`）
- Windows 安装包 `dist/TED-Insight-Windows-x64-1.2.1-setup.exe` · 67MB · sha256 `5ad6bc9247c5aca6e1519e77fcb82923d97a47603e249f05361262a82a4f00fd`（+ `.sig`，由 CI `windows-latest` 构建）
- `dist/latest.json`（`darwin-aarch64` / `windows-x86_64`，latest 指向 v1.2.1）
- GitHub Release v1.2.1（CI 全流程 `success`：macOS build + Windows build + release）已发布全部资产（macOS `.app.tar.gz` + `.sig`、DMG、Windows 安装包 + `.sig`、`latest.json`）；本地网页版、GitHub Pages、macOS v1.2.1 与 Windows v1.2.1 已同步
- 实测截图：`dist/macos-v1.1.0-home.png`；Windows 真机 X-Books 归档：`D:\codeX\ted-player\ted-win-v110-home.png`、`ted-win-v110-value.png`、`ted-win-v110-value-max.png`（历史 v1.0.2 截图保留 `dist/windows-v1.0.2-*.png`）
- v1.0.2 修复：**Windows 黑屏 404 根因**——Tauri `resource_dir()` 返回 `\\?\C:\...` 扩展路径，与 Python `http.server` 的 `/` 拼接后目录判断失败；现 Rust 侧 `strip_verbatim()` + Python 侧 `_win_clean_path()` 双重剥离，`GET /` 恢复 200。**Windows 无边框无系统菜单**：`decorations(false)` + 顶栏可拖拽（`/api/desktop/window/drag` → Rust `start_dragging`）+ 双击最大化 + 右上角自定义最小化/最大化/关闭按钮（`/api/desktop/window/*` 文件桥）；macOS 保留原生标题栏与菜单。
- v1.0.3 修复：**推理模型（如 DeepSeek `deepseek-flash` / reasoner）AI 生成失败**：推理内容会先消耗 max_tokens，导致正式 JSON 被截断（`finish_reason=length`）或 `content` 为空。修复：输出预算提升（深度解析/演讲稿 8192、趋势 4096、连接测试 256）；检测 `finish_reason=length`/空内容自动提升至 16000 重试一次；稳健 JSON 解析（`<think>`、Markdown 围栏、前后说明文字、`raw_decode`、分段 content）；更清晰的截断/空内容错误提示。
- v1.2.1 修复：**英语工坊播放器**——`AbortController` 清理 route 监听避免重复 play/pause 竞态（修复 `The play() request was interrupted by a call to pause()`）；`safePlay/safePause` 忽略 `AbortError`、正在播放时不重复 `play()`；切换 Tab 自动暂停；离页 `hls.destroy + removeAttribute(src)+load()` 杜绝客户端双重音/残留音频；talk 页根监听同步清理。已安装 macOS v1.2.1 验证 `/api/health=1.2.1` 与 bundle 修复标记。
- v1.2.0 新增：**英语工坊 English Lab**（头部「演讲工坊」右侧一级入口 `#/english`）——以任意 TED 讲稿为枢纽的五大模块：精读工作台（点词查义 / 点句跳转原声 / 紧凑原声播放器）、词汇图谱（高频/学术/价值词 + 搭配词块 + 句式框架 + 词族/词缀 + Cloze 自测）、思维表达桥（思维链路 → 英语表达动作 / 价值模型 → 英语价值表达 / 语篇结构 / 演讲模型修辞）、AI 教练（AI 英语精读包，按账号持久化 + 本地学习路径）、英文创作室（英文演讲稿 / 观点短文 / 摘要笔记 / 社交帖，本地模板 + AI 生成，可复制/下载/保存草稿）；本地分析引擎纯前端即时计算，静态版同样可用。
- v1.1.2 样式：**首页统计卡片上下间距优化**——统计卡片条与下方「今日一场 / 编辑视角」之间增加 30px 纵向留白（≤760px 为 20px），统计卡片上方间距 22px（移动端 16px），解决卡片紧贴下一内容区的问题；已同步本地网页版、GitHub Pages、macOS / Windows 构建。
- v1.1.1 修复：**AI 深度解析刷新后丢失 + 按用户隔离持久化**——详情页加载优先读取服务端缓存（当前用户的 AI 解析 / 本地解析）而非数据包内嵌本地解析，刷新/再次访问/重启后 AI 结果仍在；登录用户的 AI 解析写入状态目录 `users.db` 的 `user_insights` 表（`user_id + talk_id` 独立保存），不同账号互不可见；v1.1.0 及更早的共享 AI 缓存首次访问自动迁移到当前登录账号；未登录访客 AI 结果标记 `cacheScope=guest` 仅访客可见。
- v1.1.0 新增：**价值模型（Value Model）**——详情页「认知架构」后新增「价值模型」Tab（`?tab=value`）。以「自我链路 → 关系链路 → 生存链路 → 组织链路 → 社会链路 → 环境链路」由内向外呈现一场演讲的层层价值结构：价值原点卡 + 同心圆 SVG + 每层解决什么问题 / 创造什么价值 / 价值链节点（原句证据可点击跳转播放）/ 相关的人与群体 + 价值传导 + 张力与取舍 + 落地建议；本地规则确定性生成 3–5 层，或一键 AI 生成 4–5 层（`valueModel` 纳入 insight schema 与旧缓存自动补齐）；同时增强 AI 输出预算 16000/24000 两档重试与网络瞬断重试，静态数据全量重导出并同步 Pages / macOS / Windows。

---

## 1. 运行架构

```
┌──────────────────────────────────────────────────────────────────────────┐
│                       Tauri 2 Rust 壳（跨平台一份）                        │
│  desktop/src-tauri/                                                       │
│   ├─ lib.rs      主窗口（记忆尺寸/位置/深色底）· 跨平台中文菜单 · 看门狗        │
│   ├─ backend.rs  解析资源/状态目录 · 选端口 · 拉起 sidecar · 健康检查 · 种子账号 │
│   ├─ updater.rs  tauri-plugin-updater（GitHub Releases）· 原生更新对话框 ·   │
│   │              请求文件桥（设置页触发）· 更新进度状态文件                   │
│   ├─ server.rs   静态降级服务（127.0.0.1，同端口接管；支持覆盖层优先）         │
│   └─ smoke.js    自动化 WKWebView 探针（仅 TED_SMOKE_LOG 环境变量启用）       │
└───────────────┬────────────────────────────────────┬─────────────────────┘
                │ 拉起（std::process::Command）        │ 窗口加载 http://127.0.0.1:17865/
┌───────────────▼──────────────────────────┐   ┌─────▼─────────────────────────────┐
│ Python sidecar（PyInstaller 单文件 ~10MB）│   │ 系统 WebView                       │
│  - server.py：静态包 + /api/*            │   │  macOS: WKWebView（原生 HLS 优先）   │
│  - pipeline/auth：SQLite users.db        │◄──┤  Windows: WebView2（hls.js 回退）   │
│  - pipeline/insight：本地解析 + AI 调用   │   │  同一套 site/ 前端（__TED_STATIC__  │
│  - pipeline/desktop_sync：数据增量更新    │   │  = false，自动探测本地后端）        │
└──────────────────────────────────────────┘   └───────────────────────────────────┘
```

### 关键设计

1. **单一本地端口 17865**（被占用顺延 17866…）：无论完整后端还是静态降级，都由同一端口提供 `前端 + 数据 + API`，保证 localStorage 的 origin 稳定，偏好/进度/收藏跨启动保留。
2. **完整能力（方案 A）**：启动时优先拉起内置 Python sidecar（`Resources/backend/ted-server`；Windows 为 `ted-server.exe`）；健康检查 `/api/health` 通过后进入完整模式。前端 `detectBackend()` 探测成功即恢复登录/同步/AI/工坊；失败则自动降级为静态模式（功能入口显示提示，内容仍可浏览播放）。
3. **数据目录分离**（状态目录可写，内容包只读）：
   - 内置内容：`Resources/web-static/`（382MB，7772 场 + 目录 + 站点数据 + `update-manifest.json`）
   - 状态目录：`app_data_dir`（macOS `~/Library/Application Support/com.tedinsight.desktop`；Windows `%APPDATA%\com.tedinsight.desktop`）
     - `users.db`：首次启动从 `Resources/backend/seed-users.db` 复制（自带 5 个测试账号，无覆盖风险）；含 `user_data`（学习数据同步）与 `user_insights`（按用户隔离的 AI 解析缓存）
     - `overlay/data/...`：增量更新覆盖层（优先于内置内容）
     - `insights/`、`site/trends_ai.json`：AI/解析缓存
     - `sync-state.json`、`app-status.json`、`app-request.json`、`window-state.json`、`logs/backend.log`
   - Python 端通过 `TED_DATA_DIR` / `TED_STATE_DIR` / `TED_OVERLAY_DIR` 环境变量定位（`pipeline/insight.py`、`auth.py`、`thumbs.py`、`desktop_sync.py`、`server.py` 全部支持覆盖层优先读取）。
4. **健壮性**：
   - 看门狗：Python 后端异常退出时，Rust 在同端口接管为静态服务并刷新窗口，前端自动降级；
   - 父进程看门狗：sidecar 监测 `TED_PARENT_PID`，应用被强杀后 2 秒内自动退出，不占端口；
   - 单实例（`tauri-plugin-single-instance`）：再次打开聚焦已有窗口；
   - 窗口尺寸/位置记忆；`background_color` 深色避免白闪。
5. **播放兼容**：macOS WKWebView 原生 HLS（`canPlayType` 命中且 `navigator.vendor` 为 Apple WebKit 时走原生）；Chrome / Edge / Windows WebView2 走内置 hls.js；YouTube 场次 iframe。

---

## 2. 完整能力清单（桌面完整模式）

| 能力 | 实现 | 说明 |
|---|---|---|
| 账号注册 / 登录 / 退出 / 会话 | `/api/auth/*` + SQLite `users.db` | PBKDF2-HMAC-SHA256 加盐；HttpOnly Cookie 30 天 |
| 个人资料 / 改密 / 学习数据同步 | `/api/auth/profile` `/api/auth/password` `/api/user/data` | 设置/进度/历史/收藏/生词/演讲稿/笔记 |
| AI 深度解析 | `POST /api/insight/{id}` | 任意 OpenAI 兼容接口；含 AI 价值模型（从自我出发 4–5 层链路 + 节点/问题/价值/利益相关方/传导/张力），失败回退本地规则解析；结果按用户持久化到 `user_insights`，刷新/重启自动恢复 |
| AI 演讲稿工坊 | `POST /api/speech` | 结合参考演讲模型生成结构、修辞、逐段稿 |
| 英语工坊 · AI 精读包 | `GET/POST /api/english/ai/{id}` | 词汇深讲 / 词块 / 句式 / 思维与价值表达桥 / 口语提示 / 写作框架 / 练习 / 学习计划；登录用户保存到 `user_insights` 的 `english:{id}`，刷新恢复、账号隔离；访客缓存独立 |
| 英语工坊 · 英文创作 | `POST /api/english/create` | 英文演讲稿 / 观点短文 / 摘要笔记 / 社交帖（AI 生成，失败时前端回退本地模板；可保存到「我的演讲稿」） |
| AI 趋势研判 | `POST /api/trends/ai` | 结果缓存到状态目录 |
| AI 连接测试 | `POST /api/ai/test` | 设置页可配 Base URL / Key / 模型 |
| 本地规则认知解析 | `/api/insight/{id}` GET | 核心观点 / L1-L5 认知架构 / 价值模型（3–5 层链路 + 节点/问题/价值/利益相关方 + 传导/张力/落地）/ 思维链路 / 演讲模型 |
| 内容数据增量更新 | `/api/desktop/update/*` + `pipeline/desktop_sync.py` | 见 §3 |
| 应用自动更新 | `tauri-plugin-updater` + GitHub Releases | 见 §4 |
| 静态降级模式 | 内置 Rust 静态服务 | 后端不可用时仍可浏览/播放/本地解析 |

**种子测试账号**（首次启动复制到状态目录 `users.db`）：
`lin.zhiyuan@ted-insight.test / Lin@2026Test`（林知远）· `su.wanqing@ted-insight.test / Su@2026Test`（苏婉清）· `chen.mu@ted-insight.test / Chen@2026Test`（陈牧）· `zhao.xinghe@ted-insight.test / Zhao@2026Test`（赵星河）· `he.zhixia@ted-insight.test / He@2026Test`（何知夏）

---

## 3. 内容数据增量更新

- **远端源**：`https://callmind.yunti.uno/TED-Insight/data/update-manifest.json`（GitHub Pages 静态站，与 Web/Android 同源数据）。
- **清单格式**（`tools/export_static.py` 自动生成，约 451KB）：
  ```json
  { "schema": 1, "version": "2.1.0", "generatedAt": 1798..., "baseUrl": "https://callmind.yunti.uno/TED-Insight/",
    "counts": { "files": 7783, "bytes": 331491694, "talks": 7772 },
    "files": { "data/talks/66.json": { "s": 71860, "h": "87890f3d58ee69cf" }, ... } }
  ```
- **算法**（`pipeline/desktop_sync.py`）：
  1. 拉取远端清单，与内置 `data/update-manifest.json` 及本地 `sync-state.json` 比对；
  2. 远端与内置一致的文件直接使用内置内容（并清理过期覆盖文件）；
  3. 远端不同且未应用的文件才下载到 `overlay/data/...`（8 并发、大小 + sha256 前 16 位校验、原子替换、失败重试 3 次）；
  4. 应用后写入 `sync-state.json`、清理 `pipeline.insight` / `thumbs` 内存缓存，前端自动刷新页面；
  5. 远端回退到与内置一致时自动裁剪覆盖层文件（回退内置版本）。
- **为什么不膨胀**：导出时把 `insight.generatedAt` 固定为 0，未变更的演讲 JSON 字节级稳定；一次小改动只产生变更文件（例如 2 个文件 3.4MB / 7783 个）。
- **前端入口**：我的空间 → 偏好与 AI →「桌面端：应用与数据更新」卡片（仅桌面完整模式显示）：显示当前数据版本、覆盖层文件数、检查数据更新、下载并应用更新（进度 + 完成后自动刷新）。启动后 2.4 秒静默检查，有更新时 Toast 提示。
- **发布新数据**：本地重新导出（`python3 tools/export_static.py --out dist/desktop-web --desktop`）→ 同步到 `thinkbugs.github.io` 的 `TED-Insight/`（桌面版 index 标记翻转为 `__TED_STATIC__ = true`）→ 桌面端下次检查即可增量同步，无需重新发版。
- **注意**：增量更新只覆盖 `data/**`（内容与解析缓存）；前端代码/壳变更随应用版本更新（§4）。

---

## 4. 应用自动更新（GitHub Releases）

- **配置**（`src-tauri/tauri.conf.json`）：
  - `bundle.createUpdaterArtifacts: true`
  - `plugins.updater.endpoints: ["https://github.com/thinkbugs/TED-Insight/releases/latest/download/latest.json"]`
  - `plugins.updater.pubkey`: minisign 公钥（私钥不入库：本机 `~/.config/ted-insight/updater.key`，CI 使用仓库 Secrets `TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`）
  - `plugins.updater.windows.installMode: "passive"`
- **latest.json**（CI 的 `desktop/scripts/make-latest-json.mjs` 生成并随 Release 上传）：
  ```json
  { "version": "1.0.0", "notes": "...", "pub_date": "2026-12-26T...Z",
    "platforms": {
      "darwin-aarch64": { "signature": "...", "url": "https://github.com/thinkbugs/TED-Insight/releases/download/v1.0.0/TED-Insight-macOS-arm64-1.0.0.app.tar.gz" },
      "windows-x86_64": { "signature": "...", "url": "https://github.com/thinkbugs/TED-Insight/releases/download/v1.0.0/TED-Insight-Windows-x64-1.0.0-setup.exe" } } }
  ```
- **触发方式**：
  - 启动 5 秒后自动检查（有新版弹原生对话框「立即更新 / 稍后」）；
  - 菜单「TED Insight → 检查应用更新…」（Windows/Linux 在「文件」菜单）；
  - 设置页「桌面端：应用与数据更新」→「检查应用更新」/「下载并安装新版本」（经文件桥 `app-request.json` 通知 Rust）。
- **安装流程**：下载 → minisign 校验 → 安装（macOS 替换 `.app` 并重启；Windows 启动 NSIS 更新安装器）→ 重启前停止 sidecar 避免端口占用。
- **发布新版本**：改 `desktop/package.json`、`desktop/src-tauri/Cargo.toml`、`desktop/src-tauri/tauri.conf.json` 的版本号一致 → 提交并推送 `vX.Y.Z` tag → GitHub Actions `Desktop Release` 自动构建 macOS arm64 + Windows x64、生成 `latest.json` 并发布 Release。

---

## 5. 构建与发布

### 前置
- macOS：macOS 12+、Xcode Command Line Tools、Node 18+、Python 3、Rust（`curl https://sh.rustup.rs -sSf | sh`）
- Windows：Windows 10/11、WebView2 Runtime（Win11 自带）、Rust MSVC、Node、Python 3

### 本地开发 / 构建（macOS）
```bash
# 1) 内容包（需项目 data/ 原始数据；或直接从 GitHub Pages 获取，见 CI 做法）
python3 tools/export_static.py --out dist/desktop-web --desktop

# 2) 桌面工程依赖 & sidecar（首次会自动创建 desktop/.build-venv 并安装 PyInstaller）
cd desktop && npm install
npm run build:sidecar

# 3) 单个命令构建 .app + DMG + 更新产物（自动读取 ~/.config/ted-insight/updater.key 或环境变量签名）
npm run build:mac
# 产物：
#   dist/TED-Insight-macOS-arm64-<ver>.dmg
#   dist/TED-Insight-macOS-arm64-<ver>.app.tar.gz (+ .sig)
#   desktop/src-tauri/target/release/bundle/macos/TED Insight.app
```
开发调试：`npm run dev`（Tauri debug，读取 `dist/desktop-web`；无 sidecar 时会回退用系统 `python3 server.py`）。
仅启动内容服务：`TED_SERVE_ONLY=1 ./src-tauri/target/release/ted-insight-desktop`（输出 `TED_STATIC_URL=...`）。
自动化 WKWebView 探针：`TED_SMOKE_LOG=/tmp/smoke.log .../ted-insight-desktop`，报告写入日志（`phase=1` 完整能力 + 播放；重启后 `phase=2` 登录持久化 + 设置页更新卡片）。

### Windows（CI 自动构建，也可本地）
```powershell
python tools\export_static.py --out dist\desktop-web --desktop
cd desktop
npm install
npm run build:win   # = build:sidecar + tauri build --bundles nsis
# 产物：desktop\src-tauri\target\release\bundle\nsis\*-setup.exe (+ .sig)
```
CI（`.github/workflows/desktop-build.yml`）：
1. `build` 矩阵：`macos-15`（arm64）与 `windows-latest`（x64）；从 `thinkbugs/thinkbugs.github.io` 稀疏检出 `TED-Insight/` 作为内容包（不把 332MB 数据放进应用仓库），构建 sidecar + Tauri 安装包，收集发布资产。
2. `release` 任务（仅 `v*` tag）：合并两平台产物 → 生成 `latest.json` → `softprops/action-gh-release` 发布 GitHub Release。

### Linux
按当前需求暂不交付；`npm run build:linux` 与 Rust 代码保持跨平台兼容，后续接入仅需在 CI matrix 增加 Ubuntu 任务并安装 `libwebkit2gtk-4.1-dev` 等依赖。

---

## 6. 验证记录（macOS 27.3.1 arm64 实机）

**单元与接口**
- `cargo test` 4/4（含覆盖层优先级）；Python `tests/test_pipeline.py` 33/33；Web 引擎 `tests/engine.test.mjs` 15/15。
- 紧凑桌面数据集后端：`/api/health` 返回 `desktop=true`、`talks=7772`、`users=5`（种子库）；`/api/insight/66` 本地解析；种子账号登录 + `/api/auth/me` + `/api/user/data` 读写通过。

**AI 全链路（Mock OpenAI 兼容服务 `127.0.0.1:19080`）**
- `/api/ai/test`：`ok=true, model=mock-model`；
- `/api/insight/66`（force）：`engine=ai`、`model=mock-model`、核心观点来自 AI；
- `/api/speech`：`engine=ai`、标题「Mock 演讲稿：让想法被听见」、`charCount=60`；
- `/api/trends/ai`：`engine=ai`、headline「AI 趋势研判（Mock）」。

**数据增量更新（Mock 远端与 UI 端到端）**
- 7783 个数据文件中修改 2 个（`data/talks/66.json`、`data/index.json`，3.45MB）：`check` 返回 `changes=2, bytes=3448638`；`apply` 后仅下载这 2 个文件写入 `overlay/`，静态服务与 API 立即读取覆盖层内容；二次 `check` 为 0 变更。
- 远端回退为内置版本：`check` 返回 `changes=0, prunes=2`；`apply` 后覆盖层清空、恢复内置内容。
- 真实 `.app` 设置页（`phase=2`）：显示「发现更新：2 个文件变更 · 约 3.3 MB（远端 v2.2.0-ui-test）」，点击「下载并应用更新」后覆盖层写入 2 文件并自动刷新页面。

**AI 推理模型兼容（v1.0.3 · 真实 DeepSeek `deepseek-flash`）**
- 复现原报错：`max_tokens=3600` 时首次响应 `finish_reason=length`，`reasoning_content` 消耗 3213 tokens，`content` 仅输出 839 字符即被截断（JSON 不完整）→ 解析失败回退本地解析。
- 修复后：首轮 8192 仍 length 时自动以 16000 重试，`finish_reason=stop`，完整 JSON 解析成功（5 层认知架构 / 6 条思维链 / 6 条金句 / 12 个词条）；`/api/ai/test` 返回 `{"ok":true}`。
- 在已安装的 macOS v1.0.3 客户端实测 `/api/insight/652`（《单一故事的危险性》）：`ok=true, engine=ai, model=deepseek-flash`，无 warning，结果缓存到 `insights/652.json`（耗时约 163s，含推理模型重试）。

**价值模型（v1.1.0 · 本地规则 + AI + 三端同步）**
- 数据与包体：全量静态导出 382.0MB / 7802 文件；7772 场均含 `valueModel`（3 层 4363 / 4 层 1872 / 5 层 1537，共 95,713 个节点）；桌面内置 `web-static` 更新为 382MB，`data/update-manifest.json` 462KB；macOS `.app` 381.84 MiB、`.app.tar.gz` 127MB、DMG 258MB。
- 本地规则与 AI 合并：`build_local_value_model` 确定性生成 3–5 层；`_normalize_value_model` 归一化 AI 4–5 层结构（缺字段回退标准链；不足 3 层回退本地）；`ensure_value_model` 自动补齐旧 AI/本地缓存并回写；`pytest 33 passed`（含价值模型结构、AI 合并回退、缓存补全、确定性）。
- 真实 DeepSeek `deepseek-flash`（已安装 macOS v1.1.0 客户端后端 `POST /api/insight/66`）：`151.8s` 返回 `engine=ai, warning=None`；AI 价值模型 5 层（自我/关系/生存/组织/社会），每层含具体问题、价值、利益相关方与 3–4 个节点；4 条传导、3 组张力（“创造力 vs 识字”等）、3 条落地建议；AI 输出预算 16000/24000 两档 + 网络瞬断 3 次重试。
- 真实 DeepSeek 另测《单一故事的危险性》（652）：`134.6s` 生成 5 层（自我/关系/生存/组织/社会），节点带 `timeMs + quote`，张力与落地建议质量饱满。
- 前端实测（Chrome CDP 1440×1000 与 390×844；本地后端 + GitHub Pages 静态版）：7 标签顺序正确并自动居中当前标签；价值模型页 4 层 13 节点 3 传导 2 面板；点击「听原句」视频精准跳到 `24.00s`；层级折叠/展开正常；移动端无横向溢出；静态版隐藏 AI 按钮并显示说明；Mock AI 点击「重新生成 AI 价值模型」→ toast「AI 价值模型已生成」。
- GitHub Pages 线上验证：`https://callmind.yunti.uno/TED-Insight/#/talk/66?tab=value` 静态版正常渲染（4 层 13 节点，同心圆，点击原句可跳转）；`data/talks/66.json` 含 `valueModel`，`site/js/views/talk.js` 含 `valueHtml`。
- 已安装 macOS v1.1.0：`/Applications/TED Insight.app` 替换后 `codesign --verify --deep --strict` 通过，`/api/health` 返回 `appVersion=1.1.0, dataVersion=2.1.0`；内置 sidecar 直接验证 `/api/insight/66` 返回本地 `valueModel`；旧缓存 652 自动补全 `valueModel`；首页截图 `dist/macos-v1.1.0-home.png`；发布后应用检查更新状态为 `uptodate / 1.1.0`。
- CI 全流程 `success`（macOS build 6min → Windows build → release）：release v1.1.0 已含 macOS `.app.tar.gz` + `.sig`、DMG、Windows 安装包 + `.sig`、`latest.json`；Release 说明已补充价值模型亮点。
- **v1.1.1 按用户持久化验证**：本地网页版临时双账号 API/CDP 实测（A 生成后刷新仍为 AI、B/C 只见本地解析、访客缓存隔离、旧共享 AI 缓存自动迁移至当前账号）；macOS v1.1.1 已安装 `/Applications/TED Insight.app`，`/api/health=1.1.1`，登录林知远后 `GET /api/insight/66` 返回 `scope=user, engine=ai, model=deepseek-flash`（旧 5 层 AI 价值模型成功迁移到 `user_insights` 并清理旧共享文件），再次 GET 返回 `cached=True`。
- **v1.2.0 英语工坊真实 AI 验证**：已安装 macOS v1.2.0 后端调用真实 DeepSeek `deepseek-flash`（`POST /api/english/ai/66`，登录林知远）→ 24.8s 成功生成 AI 英语精读包（`scope=user, engine=ai`）：10 词深讲、6 词块、5 句式、5 逻辑表达桥、4 口语提示、5 写作框架、5 道练习、5 步计划；再次 GET 返回 `cached=True, scope=user`；本地网页版 Chrome CDP 与 Pages 静态版均已验证英语工坊五大模块与移动端布局；pytest 34 passed。
- **Windows 真机 X-Books（Windows 11 x64）v1.1.1**：v1.1.0 → v1.1.1 自动更新成功（GitHub 下载较慢约 14.5min，最终 `/api/health=1.1.1`，`app-status=uptodate/1.1.1`；未执行备用安装）；`GET /` 200；sidecar 路径无 `\\?\`；`66.json` 价值模型 4 层；`talk.js` 含 `valueHtml`/`价值模型`/`优先于数据包内嵌`；未登录 `GET /api/insight/66` 含 `scope=local`；`users.db` 含 `user_insights(user_id,talk_id,data,updated_at)`；Mock OpenAI（127.0.0.1:19080）+ 临时账号 A/B 实测：A `POST` → `scope=user, engine=ai, layers=4`，A `GET` → `scope=user, engine=ai`（刷新持久化），B `GET` → `scope=local`（隔离），DB 仅 A 一行；临时账号与 Mock 已清理（users=5/sessions=0/user_insights=0/user_data=43 恢复基线）；价值模型页界面正常（4 层 13 节点卡）；应用以正常方式运行中（无调试端口）。
- **Windows 真机 X-Books（Windows 11 x64）v1.1.0**：真实自动更新 v1.0.2 → v1.1.0 成功（约 90s，`app-status = uptodate/1.1.0`）；`GET /` 200 含 `TED Insight`；`/api/health` = `appVersion 1.1.0 / desktop true / talks 7772 / dataVersion 2.1.0`；sidecar 命令行无 `\\?\`；`web-static` 383MB，全量扫描 **7772/7772 均含 `valueModel`**；`66.json` 含 4 层（自我/关系/组织/社会）+ origin/links/problems/tensions/applications；`site/js/views/talk.js` 含 `valueHtml` 与 `价值模型`。WebView2 CDP 实测价值模型页完整渲染：H2 标题、价值原点卡（创造力）、同心圆 4 环、4 层链路、13 个节点卡、18 个利益相关者 chip、3 条传导、3 组张力、2 个建议面板；点击「听原句」视频 `currentTime` 0 → **23.997s**（readyState=4）；最大化 `IsZoomed` true↔false 正常；窗口无系统标题栏/菜单栏且自定义按钮可见。截图：`D:\codeX\ted-player\ted-win-v110-home.png`（PrintWindow，锁屏会话）与 `ted-win-v110-value.png`、`ted-win-v110-value-max.png`（临时 WebView2 调试端口经 CDP 截取，随后已关闭调试实例并正常重启）。

**真实 `.app` WKWebView 探针（`TED_SMOKE_LOG`，两阶段）**
- 第一阶段：`desktop=true`、`app_version=1.0.0`、`data_version=2.1.0`、`overlay=true`；首页 7772 场 / 128 个讲次链接；种子账号 `lin.zhiyuan@ted-insight.test` 登录成功（林知远）、`/api/auth/me`、用户数据保存/读取成功；AI 四接口全部 `engine=ai`；数据检查与 Pages 一致（`updateAvailable=false`）；原生 HLS：`canPlayHls=maybe`、`video_source=hls.ted.com/talks/66.m3u8`、`play_call=ok`、`readyState=4`、`currentTime=163.01`、`error=none`、字幕随播放推进、媒体标签「在线 HLS · 原生」。
- 第二阶段（重启后）：Cookie 登录态持久化（`chip_name=林知远`）；`#desktopCard` 正常渲染，显示 `v1.0.0`、数据 `v2.1.0 · 2026年12月26日`、覆盖层状态；启动静默数据检查与设置页检查按钮生效。
- 窗口截图确认：原生标题栏「TED Insight」+ 1440×920 窗口；完整模式详情页右侧显示「AI 解析引擎 / 生成 AI 深度解析 / 用此模型写演讲稿」、播放 HLS 画面与双语字幕。

**健壮性与发布**
- 父进程看门狗：强制结束 `.app` 后 2 秒内 sidecar 自动退出，端口 17865 释放。
- 本地构建：`.app` 349MB（含 332MB 内容包 + 10MB sidecar）；`TED-Insight-macOS-arm64-1.0.1.dmg`（233MB，sha256 `4af2fc9552c821273c6ba8170fd599ce97e27976e363147583532e4939154e0f`）、`.app.tar.gz`（109MB，sha256 `1442b125d2dd5631c76166999dea7c50d04de0f28fc59b043a4230b20d1348b8`）+ `.sig`；`codesign --verify --deep --strict` 通过。
- GitHub Pages：更新后的 `TED-Insight/data/update-manifest.json`（451KB）与桌面内置清单一致（`data/talks/66.json` 大小 71860 / sha256 前缀 `87890f3d58ee69cf` 一致）。
- GitHub Actions `Desktop Release`：`v1.0.0`、`v1.0.1` 均由 macOS arm64 + Windows x64 构建成功并发布 Release（见 https://github.com/thinkbugs/TED-Insight/releases ）；Windows 任务产出 65MB NSIS 安装包 + `.sig`。
- **Windows 真机验证（X-Books · Windows 11 x64）**：v1.0.1 安装版触发 `POST /api/desktop/app/install` → 从 GitHub Releases 自动下载 v1.0.2 并完成 NSIS 安装/重启（未经手动下载安装包）；重启后 `/api/health` = `1.0.2`、`GET /` = **200**（含 `TED Insight`）、sidecar 命令行路径已无 `\\?\` 前缀；窗口无系统标题栏/菜单栏，顶栏右侧自定义最小化/最大化/关闭按钮正常；`/api/desktop/window/toggle-maximize` 实测 `IsZoomed` true↔false 可最大/还原；首页与详情页渲染、HLS 播放正常（截图见 `dist/windows-v1.0.2-*.png`）。
- **自动更新真实端到端**（非 Mock）：运行本地 v1.0.0 应用 → 自动检查 `https://github.com/thinkbugs/TED-Insight/releases/latest/download/latest.json` 发现 v1.0.1 → 触发安装 → 下载进度 23%→73%→85%→100% → 安装 → 自动重启；重启后 `.app/Contents/Info.plist` 版本变为 `1.0.1`、`/api/health` 返回 `appVersion=1.0.1`、新版本自动检查写入 `state=uptodate`（v1.0.1）。
- v1.0.1 隐藏按钮修复在真机设置页截图确认：无更新/无新版时仅显示「检查数据更新 / 检查应用更新」两个按钮。

## 7. 已知限制

1. **签名**：macOS 使用 ad-hoc 签名（本地/内部分发可直接打开；外发需 Developer ID + notarization）；Windows 安装包未做 Authenticode 签名（SmartScreen 会提示未知发布者，正式分发前需配置证书）。
2. **Windows 验证范围**：已在 Windows 11 真机（X-Books）验证启动、首页/详情渲染、价值模型页、按用户 AI 持久化隔离、无边框与自定义窗口按钮、最大化/还原、内容服务 `/` 与 API，以及 v1.0.1 → v1.0.2、v1.0.2 → v1.1.0、v1.1.0 → v1.1.1 自动更新安装；尚未覆盖多版本 Windows / 多 DPI 缩放 / Windows 10 WebView2 缺失时的引导安装等场景。Windows 上视频 HLS 走 hls.js（真机详情页已实测出画）。
   - macOS 更新器会拒绝包含符号链接的启动路径（例如直接从 `/tmp` 运行会报 symlink 错误）；请从 `/Applications` 或普通目录运行。
3. **数据更新范围**：增量更新仅覆盖 `data/**`；站点 JS/壳版本随应用更新；若端口 17865 被占用会顺延，origin 变化导致该次会话本地缓存不共享（单实例正常不触发）。
4. **AI 质量**：取决于用户配置的 OpenAI 兼容服务；未配置 Key 时回退本地规则解析/模板。
5. **内容限制**：视频走在线 HLS / YouTube，需联网；1065 场无字幕 talk 仍仅视频可播；本地规则解析为启发式，不等同于 LLM 深度分析。
6. **Linux**：按需求暂不交付。
