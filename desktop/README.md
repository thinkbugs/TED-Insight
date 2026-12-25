# TED Insight · Desktop（Tauri 2 · macOS / Windows / Linux）

Tauri 2（Rust 后端 + 系统 WebView）桌面客户端：与 Web 静态版共用同一套前端与同一份离线数据包（7772 场演讲、双语字幕、内嵌本地认知解析），一套代码跨平台打包，macOS（Apple Silicon）先行，Windows / Linux 同源构建。

---

## 1. 跨平台架构（为什么不是 Electron）

```
┌──────────────────────────────────────────────────────────────────────┐
│                       共用 Web 核心（只写一份）                        │
│  site/（SPA）+ web/engine.js + dist/desktop-web/（离线数据 332MB）     │
│  首页 / 发现 / 详情（HLS·YouTube·字幕·六标签）/ 趋势 / 经典精读        │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ 由 tools/export_static.py 导出（与 GitHub Pages、Android 同源）
┌───────────────────────────────▼──────────────────────────────────────┐
│                     Tauri 2 桌面壳（Rust，跨平台一份代码）             │
│  desktop/src-tauri/                                                   │
│   ├─ lib.rs     窗口、原生菜单（编辑快捷键/全屏/重载）、资源定位         │
│   ├─ server.rs  仅监听 127.0.0.1 的静态内容服务（固定端口 17865 起）     │
│   └─ tauri.conf.json 打包（.app/.dmg/.msi/.exe/AppImage）+ 资源拷贝     │
└───────────────────────────────┬──────────────────────────────────────┘
            ┌───────────────────┼────────────────────┐
            ▼                   ▼                    ▼
      macOS WKWebView     Windows WebView2       Linux WebKitGTK
      （原生 HLS 优先）     （hls.js / MSE）       （hls.js / MSE）
```

**选型结论：Tauri 2 而不是 Electron**
- 包体小、内存低：不打包 Chromium/Node，直接用系统 WebView（macOS WKWebView / Windows WebView2 / Linux WebKitGTK）。
- 一套 Rust 壳 + 一份 Web 资源即可覆盖 macOS / Windows / Linux；后续 Windows 只需在 Windows 或 CI 上切打包目标（NSIS / MSI），不需要重写业务代码。
- 权限与安全边界清晰：默认不开放任何 Tauri IPC / 文件系统插件；页面只加载本机 127.0.0.1 内容服务，Rust 端无对外网络监听。

**为什么数据放在 app 资源里，而不是编进二进制**
- 数据包 332MB / 7801 文件（全站 7772 场），直接作为 `frontendDist` 编进二进制会让 release 编译做全量压缩嵌入，构建慢且可执行文件巨大。
- 方案：`bundle.resources` 把 `dist/desktop-web` 原样复制到应用资源目录 `Resources/web-static`；Rust 启动时用 `tiny_http` 起一个**只绑定 127.0.0.1** 的静态文件服务（默认端口 `17865`，被占用自动顺延），窗口加载 `http://127.0.0.1:<port>/`。
- 好处：WKWebView 下 ES Module / `fetch` / localStorage / YouTube iframe / 原生 HLS 全部按标准 HTTP 源工作；**固定端口保证 localStorage origin 稳定**（偏好/进度/收藏可跨启动保留）；Rust 二进制仅 ~5MB，整包主要是内容数据。
- 资源定位：`TED_WEB_STATIC` 环境变量（调试/测试） → `resource_dir()/web-static`（打包后） → 仓库 `dist/desktop-web`（开发时）。

**跨平台代码差异与约定**

| 关注点 | macOS | Windows（规划，同代码） | Linux（规划） |
|---|---|---|---|
| WebView | 系统 WKWebView，优先原生 HLS | WebView2（Win11 自带 / Win10 需装 Runtime），VIDEO 不支持 HLS → 自动走 hls.js + MSE | WebKitGTK，原生或 hls.js |
| 打包目标 | `.app` + `.dmg`（arm64；后续可加 universal / x64） | NSIS 安装包 + MSI（x64 / arm64） | AppImage / deb |
| 打包命令 | `npm run build:mac` | `npm run build:win`（需 Windows + Rust MSVC） | `npm run build:linux` |
| 菜单 | 含 macOS 应用菜单（关于/服务/隐藏/退出） | 文件（退出）/编辑/显示/窗口 | 同 Windows |
| 签名 | 本地 ad-hoc（`signingIdentity: "-"`）；外发需 Developer ID + notarize | 正式外发需 Authenticode 证书 | 可选 GPG/AppImage 签名 |
| 自动更新 | `tauri-plugin-updater` + GitHub Releases（规划） | 同左 | 同左 |
| 数据路径 | `Contents/Resources/web-static` | exe 同级 `web-static`（Tauri 资源规则） | 资源目录 `web-static` |

**CI 构建**：`.github/workflows/desktop-build.yml` 已提供 `macos-14` / `windows-latest` / `ubuntu-22.04` 三矩阵，指定 tag `desktop-v*` 或手动触发即可产出三平台安装包。

---

## 2. 目录结构

```
desktop/
├── package.json               # @tauri-apps/cli + 构建脚本
├── package-lock.json
├── assets/app-icon.png        # 1024×1024 源图标（由 scripts/make-icon.swift 生成）
├── scripts/make-icon.swift    # 图标生成脚本（AppKit/CoreGraphics，无额外依赖）
├── scripts/make-dmg.sh        # 稳定 DMG 打包（hdiutil create -srcfolder）
├── scripts/smoke-macos.sh     # 真实 .app WKWebView 自动冒烟脚本
├── web-fallback/index.html    # 占位 frontendDist（真实界面由本地服务提供）
└── src-tauri/
    ├── Cargo.toml / Cargo.lock / build.rs
    ├── tauri.conf.json        # 产品名、标识、资源拷贝、macOS ad-hoc 签名、DMG 布局
    ├── src/main.rs            # 入口
    ├── src/lib.rs             # 窗口 + 跨平台菜单 + 资源解析 + TED_SERVE_ONLY / TED_SMOKE_LOG 测试模式
    ├── src/server.rs          # 127.0.0.1 静态服务（MIME、Range、路径穿越防护 + 单测）
    ├── src/smoke.js           # WKWebView 探针脚本（仅 TED_SMOKE_LOG 启用时注入）
    └── icons/                 # tauri icon 生成的 icns / ico / png
```

共享内容与脚本：
- 静态内容导出：`python3 tools/export_static.py --out dist/desktop-web`（7772 场，约 332MB，67 秒）
- 图标重生成：`swift desktop/scripts/make-icon.swift desktop/assets/app-icon.png && cd desktop && npm run icon`
- 根目录快捷脚本：`npm run desktop:export` / `desktop:dev` / `desktop:build:mac` / `desktop:build:win` / `desktop:build:linux`

---

## 3. 构建（macOS Apple Silicon）

前置：macOS 12+、Xcode Command Line Tools（`xcode-select --install`）、Node 18+、Python 3、Rust（`curl https://sh.rustup.rs -sSf | sh`）。

```bash
# 1) 生成桌面内容包（或复用已有 dist/desktop-web）
python3 tools/export_static.py --out dist/desktop-web

# 2) 安装 Tauri CLI
cd desktop && npm install

# 3) 构建 .app + .dmg（当前主机 Apple Silicon = aarch64-apple-darwin）
export PATH="$HOME/.cargo/bin:$PATH"
npm run build:mac
# 等价于：tauri build --bundles app && bash scripts/make-dmg.sh
# 产物：
#   src-tauri/target/release/bundle/macos/TED Insight.app（约 323MB，二进制仅 3MB）
#   dist/TED-Insight-macOS-arm64-1.0.0.dmg（221MB，内含 .app 与 Applications 快捷方式）
```

> DMG 说明：Tauri 自带 `bundle_dmg.sh` 依赖 Finder AppleScript 布局，在 macOS 27 上偶发 `hdiutil couldn't unmount`；因此 `build:mac` 固定为 `tauri build --bundles app`（含 ad-hoc 签名）+ `scripts/make-dmg.sh`（`hdiutil create -srcfolder -format UDZO`，稳定可重复）。

开发调试：`npm run dev`（Tauri debug 构建，同样读取 `dist/desktop-web`）。
仅启动内容服务做自动化检查：`TED_SERVE_ONLY=1 ./src-tauri/target/release/ted-insight-desktop`，会输出 `TED_STATIC_URL=http://127.0.0.1:<port>/`。
真实 `.app` 自动冒烟（首页→详情→原生 HLS 起播→字幕→localStorage）：`bash scripts/smoke-macos.sh`（内部使用 `TED_SMOKE_LOG`，正常使用不启用）。

### Windows 版构建（同一代码库）

在 Windows 10/11 上安装 Rust（MSVC 工具链，`rustup default stable-msvc`）、Node、Python 与 **WebView2 Runtime**（Win11 自带），然后：

```powershell
python tools\export_static.py --out dist\desktop-web
cd desktop
npm install
npm run build:win   # 等价：tauri build --bundles nsis,msi
# 产物：src-tauri\target\release\bundle\nsis\*.exe、...\bundle\msi\*.msi
```

或直接使用 GitHub Actions：Actions → **Desktop Build** → Run workflow（或推送 `desktop-v*` tag），三平台产物自动上传。
> 跨平台注意：Windows 的 WebView2 不含原生 HLS，前端 `talk.js` 会优先检测 `canPlayType('application/vnd.apple.mpegurl')`，Windows 返回空串 → 自动改用内置 hls.js（MSE）；macOS WKWebView 支持原生 HLS → 走原生。YouTube 场次两端均为 iframe。

---

## 4. 功能与验证（macOS 实机）

**当前产物（macOS arm64）**
- `dist/TED-Insight-macOS-arm64-1.0.0.dmg` · 221MB · SHA-256 `487d82dcd731050447e266a6fb322892be4676422fb071f512ac9466bd552b9d`
- `desktop/src-tauri/target/release/bundle/macos/TED Insight.app` · 322.85 MiB（磁盘占用约 337MB；可执行文件 3.0MB）
- DMG 内容：`TED Insight.app` + `Applications` 快捷方式（拖拽安装）；`codesign --verify --deep --strict` 与 `hdiutil verify` 均通过。

**已验证（本机 macOS 27.3.1 · Apple Silicon）**
- `cargo test` 3/3 通过（路径解码、Range 解析、MIME 映射）。
- 本地内容服务（`TED_SERVE_ONLY=1`，直接运行 `.app` 内 release 二进制并自动定位 `Contents/Resources/web-static`）：
  - `GET /` → 200 `text/html; charset=utf-8`；`GET /site/js/app.js` → 200 `text/javascript`；`GET /web/vendor/hls.min.js` → 200；
  - `GET /data/index.json` → 200，`talks=7772`；`GET /data/talks/194922.json` → 200（59KB）；
  - 路径穿越 `../Cargo.toml` 与 `%2e%2e/Cargo.toml` → 403；Range `bytes=0-99` → 206 / 100B；不存在路径 → 404。
- Chromium（Chrome headless 1440×920）访问同一本地服务：首页 Hero、统计 7,772、封面图与卡片完整渲染。
- **真实 `.app` WKWebView 自动探针**（`scripts/smoke-macos.sh`，通过 `TED_SMOKE_LOG` 输出报告）：
  - `home_ready=true`、首页 126 个讲次链接、`index_talks=7772`；
  - `canPlayHls=maybe`，自动走原生 HLS（`video_source=https://hls.ted.com/talks/66.m3u8`），`play_call=ok`、`video_readyState=4`、6 秒后 `video_currentTime=6.08`、`video_error=none`；
  - 详情标题「学校扼杀创造力」，中文字幕渲染「早上好，还好吗? 很好吧，对不对?我已经飘飘然了!」，媒体标签显示「在线 HLS · 原生」；
  - **跨启动持久化**：第一次 `persist_set=1798222971281`，退出重开后 `persist_prev=1798222971281`；且第二次自动从上次播放进度续播（6 秒后 `video_currentTime=49.03`）。
- 窗口截图确认：原生标题栏「TED Insight」+ 1440×920 窗口；详情页 HLS 画面出画、双语字幕、侧栏「本场数据 / 解析引擎 / 学习路径建议」、顶部「静态浏览版」标识正常。
- 打包产物校验：`codesign --verify --deep --strict` 通过（`Signature=adhoc`，`flags=0x10002(runtime)`）；Info.plist：`com.tedinsight.desktop` / `TED Insight` / `1.0.0` / `LSMinimumSystemVersion=12.0`；`.app` 322.85 MiB，`ted-insight-desktop` 可执行文件 3.0MB；DMG `hdiutil verify` 校验通过。

> 说明：开发机同时存在从 `/Applications/TED Insight.app` 启动的实例占用 17865 端口时，探针实例自动顺延到 17866（仍保持该实例多次启动的 origin 一致，所以持久化/续播验证有效）。正常单实例使用固定 17865；极少数端口被其他程序占用时会顺延，此时 localStorage origin 随之变化（见「已知限制」）。

**与 Web/Android 相同的静态版边界（重要）**
- 桌面版当前内置的是**静态内容包**：浏览、搜索、筛选、趋势、核心观点、认知架构、思维链路、演讲模型、逐句精读、经典精读、收藏/历史/进度（localStorage 持久化）全部可用。
- **账号登录、AI 深度解析/演讲稿工坊/趋势 AI、在线补字幕、云端同步**依赖本地 Python 服务（`python3 -m pipeline.cli serve`），静态桌面版对这些入口显示清晰提示。后续接入方案见 §6。
- 视频不落盘：HLS 走 TED 在线 CDN，YouTube 走在线 iframe，需要联网；无字幕的 1065 场仍仅视频可播。字幕为句级时间戳。
- 数据为构建时快照（7772 场），更新需重新导出并重新打包；应用内无自动更新。
- 本地服务端口优先 17865；若被占用会顺延（17866…），不同端口对应不同 localStorage origin，偏好/进度不会自动合并；正常单实例场景不会触发。Windows / Linux 版本建议后续加 `tauri-plugin-single-instance` 保证单实例。
- Windows / Linux 的 Rust 代码与打包配置已就绪并随 CI 工作流提供，但本次未在 Windows/Linux 实机执行构建与运行（需在对应系统或 CI 上验证 WebView2 / WebKitGTK）。

---

## 5. 签名与分发规划

| 阶段 | macOS | Windows |
|---|---|---|
| 当前（内部测试） | ad-hoc 签名；本机可直接打开；传到其他 Mac 会被 Gatekeeper 拦截，需右键「打开」或 `xattr -dr com.apple.quarantine "TED Insight.app"` | 未签名；SmartScreen 会提示「未知发布者」 |
| 正式外发（后续） | Apple Developer ID Application 证书 + `notarytool` 公证 + stapling；在 `tauri.conf.json` 配置 `signingIdentity` 并接入 `APPLE_CERTIFICATE` 等 CI Secrets | OV/EV Authenticode 证书（`tauri.conf.json` → `bundle.windows.certificateThumbprint` 或 CI 签名） |

自动更新建议：接入 `tauri-plugin-updater`，以 GitHub Releases 为更新源；`createUpdaterArtifacts` 在 `tauri.conf.json` 开启后随包生成签名清单。发布版本命名：`TED-Insight-macOS-arm64-<ver>.dmg`、`TED-Insight-Windows-x64-<ver>.exe`。

---

## 6. 后续路线（Desktop）

1. **Windows 打包验证**：在 Windows/CI 上跑通 `build:win`，验证 WebView2 下 hls.js 播放、菜单、资源路径与安装器。
2. **完整能力接入**：
   - 方案 A（推荐）：Tauri Rust 端按需拉起 Python 本地服务（sidecar / 随包分发），或探测 `http://127.0.0.1:8765`；前端在桌面模式切换到 `__TED_STATIC__ = false`，恢复登录/AI/工坊/同步；数据可用本地 `data/users.db`。
   - 方案 B：云 API + 账号同步（Web 端接口已存在），桌面端只做客户端，不依赖本机 Python。
3. **数据增量更新**：应用内检查 GitHub Pages 上的 `manifest.json` 版本，按需拉取更新单场/索引包（或直接走在线数据源 + 本地缓存），避免每次整包重打。
4. **体验打磨**：窗口状态记忆、Dock/任务栏进度、全局快捷键、中英菜单、应用内切换数据源（离线包 / 在线数据）、自动更新。
5. **Linux**：`npm run build:linux` 产出 AppImage / deb，复用同一 Rust 壳与 Web 核心。
