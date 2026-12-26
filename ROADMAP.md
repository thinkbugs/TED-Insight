# ROADMAP

## v2.0 · TED Insight 专业站点 + 全站数据底座（已完成）

### 数据层
- [x] 全站目录 7772 场（GraphQL 5339 + 页面解析 2433）全部入库、可在线播放
- [x] 视频源三态：TED HLS 7399 场 / YouTube 外链 373 场 / 本地 mp4 1 场（`194922`）
- [x] 字幕语料：608,161 句；6389 场带中文（6364 场 100% 覆盖）；1065 场无字幕仅视频
- [x] 封面：oEmbed 预取 **7772/7772**（`_thumbs.json`）
- [x] 官方中文本地化：Range 前缀抓取 og:title/description → 6368 个中文标题 + 6375 条中文简介（`_i18n.json`）
- [x] 中文标题兜底：MyMemory 393 + 人工 29 → 共 6757/7772（86.9%）；繁体标题/简介 OpenCC 转简体 + 去讲者前缀
- [x] 站点数据：`data/site/home.json`（Hero 6 + 7 个合集 + 分类/升温/讲者）、`trends.json`（升温榜 12 + 年度分布 21 年 + 洞察）

### 认知解析与 AI（`pipeline/insight.py` + `server.py`）
- [x] 本地规则解析引擎：核心观点 / 认知架构 L1–L5 / 价值模型（自我→关系→生存→组织→社会→环境，3–5 层 + 节点证据 + 传导/张力/落地）/ 思维链路（时间点）/ 演讲模型（钩子·结构·修辞·节奏·说服·模板）/ 金句 / 语境生词 / 深度分析
- [x] OpenAI 兼容 AI 深度解析（JSON 结构化输出、失败回退本地、按 talk 缓存 `data/insights/{id}.json`）
- [x] AI 演讲稿生成：参考演讲模型 → 目标/受众/时长/语调/语言 → 开场/小节/收束/表达提示/修辞/大纲/Markdown
- [x] AI 趋势研判：全站统计摘要 → 标题/总评/信号/展望，缓存 `data/site/trends_ai.json`
- [x] `/api/ai/test` 连接测试；AI 链路用 Mock OpenAI 服务端到端验证通过

### 新站点前端（`site/`，Apple TV 风格）
- [x] 设计系统：深色影院底色、玻璃拟态顶栏、电影感 Hero、横滑合集、16:9 封面卡片、骨架屏、响应式
- [x] 首页：Hero 轮播 / 统计条 / 今日一场 + 编辑视角 / 继续学习 / 7 合集 / 分类探索 / 升温主题 / 讲者
- [x] 发现：全站搜索（英文词边界精确）、20 分类 + 273 子主题、仅中文字幕/短视频/经典、5 排序、加载更多
- [x] 详情：封面 poster + 大播放按钮、三种播放源、自定义控制、核心观点阐述、七个穿透标签（含价值模型）、点词查义、收藏
- [x] 趋势洞察：指标 / 关键信号 / AI 简报 / 升温榜 / 分类版图 / 年度分布 / 主题地图 / 讲者 / 新演讲
- [x] 演讲工坊：参考模型选择 + 简报表单 + 演讲稿预览 + 保存草稿 + 复制/下载 Markdown
- [x] 用户中心：学习画像 / 统计 / 历史 / 收藏（演讲+金句）/ 生词本 / 演讲稿 / AI 偏好 / 导入导出
- [x] 双语标题全局切换（EN / 中文）
- [x] 旧精读播放器保留 `/web/index.html`，本地数据 key 兼容

### 测试
- [x] pytest 29 passed · engine 15 passed · 旧 UI 冒烟 23/23 · 新站点 UI 冒烟 34/34
- [x] Chrome 实播：本地 mp4 / HLS / YouTube / 无字幕视频 / 词义查询 / 封面图

## v2.1 · 用户账号体系 + 无中文字幕自动补齐 + 详情体验升级（已完成）

### 设置与用户中心
- [x] **AI 配置与全部设置集中到用户中心**（我的空间 → 偏好与 AI）；移除设置弹窗；详情/趋势/工坊的「配置 AI」入口统一跳转 `#/me?tab=settings` 并聚焦 AI 配置
- [x] **用户中心登录守卫**：未登录访问 `#/me` 仅渲染登录/注册引导页（无资料/设置/数据 Tab）；「配置 AI」先弹登录框，登录后落到偏好与 AI；访客仍可浏览/播放在线视频/本地解析，注册自动迁移本地数据
- [x] 用户中心 8 个 Tab：个人资料 / 学习记录 / 收藏 / 生词本 / 我的演讲稿 / 偏好与 AI / 账号与安全 / 数据

### 登录与用户资料体系
- [x] 本地账号库 `data/users.db`（SQLite：users / sessions / user_data）
- [x] 注册 / 登录 / 退出 / 会话 Cookie（HttpOnly SameSite=Lax 30 天）/ 密码 PBKDF2-HMAC-SHA256 加盐 / 修改密码
- [x] 完整个人资料：头像 emoji + 颜色、昵称、邮箱、学习目标、简介、英语水平、每日目标、兴趣主题、资料完整度、注册时间
- [x] 学习数据自动防抖同步：设置 / 进度 / 历史 / 收藏演讲 / 收藏金句 / 生词 / 演讲稿 / 笔记；登录恢复、退出清空本机
- [x] 访客本地模式 → 注册时自动迁移访客数据到新账号
- [x] 账号与安全：账号信息、改密、退出登录、同步状态
- [x] 修复 POST 未消费请求体导致的 keep-alive 下一条请求 501（统一在 `do_POST` 预读 body）

### 无中文字幕自动翻译
- [x] 新增 `pipeline/mt.py`：Google Translate 批量接口（`sl=auto` 自动识别源语言，批量 20 句/请求、保留顺序）
- [x] `build / batch / translate` 支持 `--zh auto | mt`；默认 `auto`（官方字幕优先 + MT 补齐）
- [x] 全量补齐 **318 场无中文 + 90 场部分缺失 = 408 场 / 50,212 句**（0 失败）；6707 场有字幕 talk 中文覆盖 100%（6684 场 ≥99.9%，23 场含空源句）
- [x] 补齐中文标题 7772/7772（100%）与简介 6782 条（Google MT 补 1418 条元数据）
- [x] 详情页兜底：若未来出现无中文 talk，可一键「生成中文字幕」（`POST /api/translate/{id}`）

### 详情页标签与精读切换
- [x] 标签新顺序：**思维链路 → 深度分析 → 认知架构 → 价值模型 → 演讲模型 → 逐句精读 → 关联延伸**（默认激活思维链路）
- [x] 「经典精读模式」由外链改为按钮，直接切换到逐句精读 Tab 并滚动定位（不再跳旧网页）
- [x] 移动端修复：首屏不再自动滚到文稿区；新增底部 5 项导航
- [x] 短视频标题/简介中文全覆盖；详情/发现页双语切换保持

### 测试
- [x] pytest **32 passed**（新增账号全流程、MT 批量与填充、翻译数据覆盖测试）
- [x] engine 15 passed · 新站点 Chrome 冒烟 **50/50 passed** · 旧播放器冒烟 23/23 passed

## v2.2 · GitHub Pages 静态发布与数据接入（已完成）

- [x] **接入方式选型**：静态 JSON + manifest + 按需单场文件（XML 冗余 / API 需后端且 Pages 不支持）
- [x] **数据瘦身**：去掉 raw VTT、words/units/qa、本地媒体；7772 场单场精简 JSON（含逐句中英字幕 + 内嵌本地 `insight`）；整包 332MB / 7801 文件
- [x] **静态导出脚本** `tools/export_static.py`：拷贝相对路径站点、生成 `data/talks/{id}.json`、静态 `index.json`、`data/manifest.json`、`data/README.md`、仓库 `README.md`
- [x] **前端静态模式**：`__TED_STATIC__` 标记 + 相对路径；静态版完整支持首页/发现/趋势/详情/播放/解析；账号/AI/工坊/在线字幕生成降级提示；封面走 `_thumbs.json` 直连 CDN
- [x] **发布上线**：推送到 `thinkbugs/thinkbugs.github.io` 的 `TED-Insight/`（提交 `8558b41`、`146cd65`），线上 **https://callmind.yunti.uno/TED-Insight/** 已验证 200
- [x] **线上验收**：数据接口全 200；Chrome 实测 0 `/api` 请求、0 JS 报错，HLS 播放、中文标题/字幕、内嵌解析、静态降级提示全通过

## 下一步（按性价比排序）

### P1 · 体验与内容深度
- [ ] 全文检索 60.8 万句字幕（FTS 索引 / 按需扫描）
- [ ] 补齐剩余 ~1015 个中文标题（换翻译源或 LLM 批量）
- [ ] 用户中心接入导出 Anki / 学习周报；跨设备同步
- [ ] 详情页 AI 追问对话（基于当前演讲字幕的上下文问答）
- [ ] 首页推荐个性化：根据兴趣标签 + 历史进度重排合集
- [ ] 演讲工坊：AI 逐段润色、口语化评分、计时彩排

### P2 · 内容与模型质量
- [ ] 词级时间戳（ASR 强制对齐）替换字符长度估算，支持卡拉OK逐词高亮
- [ ] 逐句字幕繁转简选项（标题/简介已转，字幕保留原版）
- [ ] 趋势洞察：按主题共现网络 / 讲者-主题图谱
- [ ] 视频画质手动档位与播放记忆

### P3 · 工程
- [ ] 静态站点资源构建与缓存（图片/数据切片懒加载）
- [ ] CI：pytest + engine + site_smoke + ui_smoke
- [ ] 打包启动脚本 `./start.command`

## v3.0 · Android 原生版（手机 / 平板 / TV，已完成）

- [x] 原生 Kotlin + Jetpack Compose 工程 `android/`（AGP 8.5.2 / Kotlin 1.9.24 / Gradle 8.9 / JDK 17，minSdk 24 / targetSdk 34）
- [x] 数据接入 `TedRepository`：GitHub Pages 静态数据源 + OkHttp 磁盘缓存 + `filesDir` JSON 缓存与离线回退；单场详情按需加载
- [x] 本地状态 `LocalStore`：资料 / 偏好 / 历史进度 / 收藏演讲 / 收藏金句 / 生词本（SharedPreferences + kotlinx.serialization）
- [x] 三形态自适应：手机底部导航 / 平板侧边栏 + 双栏详情 / Android TV 10-foot 顶栏 + 焦点环 + D-pad
- [x] 首页（Hero 轮播 / 继续学习 / 每日卡片 / 合集 / 分类 / 升温主题 / 讲者）
- [x] 发现（实时搜索 / 分类与子主题 / 仅中文 / 短视频 / 4 种排序 / 分页网格 2·4·5 列）
- [x] 详情（Media3 HLS 播放 / YouTube WebView / 双语字幕叠加 / 倍速 / 4 种字幕模式 / 进度记忆 / 核心观点 / 6 标签页 / 时间点跳转 / 关联延伸）
- [x] 趋势（关键信号 / 升温榜 / 分类版图 / 年份分布 / 主题热度地图 / 高频讲者 / 近期新演讲）
- [x] 我的（本机资料编辑 / 学习统计 / 历史 / 收藏演讲与金句 / 生词本 / 偏好设置）
- [x] TV 合规：`LEANBACK_LAUNCHER`、320×180 banner、touchscreen/leanback 非必需
- [x] 验证：JVM 单测 5/5；Release APK v2 签名校验；手机 / 平板 / TV 模拟器端到端实测（HLS 出画、字幕、进度、焦点导航、返回）
- [x] 交付：`dist/TED-Insight-Android-v1.0.0.apk` + `android/README.md`


## v3.1 · 播放器全屏 + 字幕独立区（已完成）

- [x] 详情页新增「⛶ 全屏」按钮；全屏进入横屏、隐藏系统栏/顶栏/侧边栏/底部导航，独占画面
- [x] 全屏控制层：点击画面显隐、播放中 3.8 秒自动隐藏；进度条 / 播放暂停 / 倍速 / 双语·仅中·仅英·关字幕；「⤡ 退出全屏」与系统返回键退出
- [x] 退出全屏自动恢复竖屏（手机）并继续当前播放进度（同一 ExoPlayer 实例跨内嵌/全屏复用）
- [x] 字幕独立区：内嵌播放时字幕移至画面下方专属字幕卡（手机中文 3 行 + 英文 2 行 15sp/11.5sp，平板紧凑 2 行，固定高度不跳动），视频保持完整 16:9 无遮挡
- [x] 全屏字幕槽：位于画面下方 72dp 独立区域（2 行中文 + 1 行英文），不再覆盖视频；TV 大屏保留画面内半透明字幕
- [x] 形态判定改用 `smallestScreenWidthDp`，避免手机横屏全屏时误判为平板布局
- [x] 验证：真机 HONOR ALI-AN00（Android 15）与手机/平板/TV 模拟器；验证全屏进出、竖屏恢复、播放继续、字幕区排版；JVM 单测 5/5；Release v1.1.0 构建成功
- [x] 交付：`dist/TED-Insight-Android-v1.1.0.apk`（versionCode 2）

## v4.0 · Desktop 版（Tauri 2 · macOS Apple Silicon，已完成；Windows/Linux 同源规划）

- [x] **选型**：放弃 Electron，改用 Tauri 2（Rust + 系统 WebView）；共用静态 Web 核心与离线数据包（7772 场 / 332MB），不打包 Chromium/Node
- [x] **Rust 壳** `desktop/src-tauri`：`server.rs` 127.0.0.1 静态服务（固定端口 17865 起、MIME、Range、路径穿越防护、单测 3/3）；`lib.rs` 1440×920 窗口、跨平台中文菜单、资源自动定位、`TED_SERVE_ONLY` / `TED_SMOKE_LOG` 测试模式
- [x] **数据打包**：`bundle.resources` 将 `dist/desktop-web` 复制到 `Contents/Resources/web-static`，避免 331MB 编进二进制；二进制仅 3MB
- [x] **WKWebView 播放适配**：`site/js/views/talk.js` 在 Safari/WKWebView 优先原生 HLS（`canPlayType`），Chrome/WebView2 走 hls.js；媒体标签动态显示「在线 HLS · 原生 / hls.js」
- [x] **macOS 构建**：`npm run build:mac` → ad-hoc 签名 `.app`（322.85 MiB）；自定义 `scripts/make-dmg.sh`（hdiutil UDZO）绕过 Tauri 自带 DMG 脚本在 macOS 27 的卸载失败，产出 `dist/TED-Insight-macOS-arm64-1.0.0.dmg`
- [x] **图标与菜单**：Swift 生成 1024 图标 → `tauri icon` 产出 icns/ico/png；菜单按平台区分（macOS 应用菜单 / 其他平台 文件·编辑·显示·窗口）
- [x] **跨平台规划**：Windows 用 `build:win`（NSIS + MSI，WebView2 + hls.js 回退）；Linux `build:linux`（AppImage/deb）；`.github/workflows/desktop-build.yml` 三平台 CI；签名/公证/自动更新/本地服务接入路线写入 `desktop/README.md`
- [x] **验证**：静态服务端点全通过；Chrome headless 首页渲染；真实 `.app` WKWebView 探针通过（首页 7772 场、详情页、原生 HLS `readyState=4` / `currentTime=6.08s`、双语字幕、跨启动持久化 + 续播 49.03s）；窗口截图；`codesign --verify`、`hdiutil verify` 通过
- [x] **交付**：`dist/TED-Insight-macOS-arm64-1.0.0.dmg` + `desktop/README.md` + CI workflow

## v4.1 · Desktop 完整能力版 + 数据增量更新 + 自动更新 + Windows 打包（已完成）

- [x] **完整能力接入（方案 A）**：PyInstaller 打包 Python 后端 sidecar（`desktop/scripts/build-sidecar.py`，~10MB）随 Tauri 应用分发；Rust 启动时选端口、拉起、健康检查、失败静态降级；父进程看门狗防止孤儿进程；首次启动复制 5 个测试账号种子库
- [x] **后端路径解耦**：`pipeline/auth.py` / `insight.py` / `thumbs.py` / `desktop_sync.py` / `server.py` 支持 `TED_DATA_DIR` / `TED_STATE_DIR` / `TED_OVERLAY_DIR`；静态文件与 API 均覆盖层优先；桌面静态包保留动态后端探测
- [x] **前端完整模式与桌面更新卡片**：`api.js` 记录 health 信息并新增 desktop API；`me.js` 设置页「桌面端：应用与数据更新」卡片（数据/应用检查、下载应用、进度与刷新）；启动后台检查数据更新并 Toast 提示；`app.js` 启动探测
- [x] **数据增量更新**：`export_static.py --desktop` 生成 `data/update-manifest.json`（7783 文件/451KB）并稳定 `insight.generatedAt`；`pipeline/desktop_sync.py` 差异计划/并发下载/哈希校验/覆盖层写入/裁剪回退/缓存失效；`/api/desktop/update/{check,apply,status}`；Mock 远端验证 2 文件 3.45MB 精确增量、幂等与回退
- [x] **应用自动更新**：`tauri-plugin-updater` + `tauri-plugin-dialog` + `tauri-plugin-single-instance`；GitHub Releases `latest.json` 端点；minisign 密钥对（公钥入库，私钥本机 + CI Secrets）；原生更新对话框、菜单项、设置页文件桥（`app-request.json`/`app-status.json`）、下载进度、重启前停止 sidecar
- [x] **GitHub Pages 数据同步**：更新 `thinkbugs.github.io` 的 `TED-Insight/`（桌面更新 UI、HLS 标签、确定性时间戳、`update-manifest.json`），线上清单与桌面内置数据哈希一致
- [x] **发布仓库与 CI**：源码推送 `thinkbugs/TED-Insight`，tag `v1.0.0` 触发 `Desktop Release`（`macos-15` arm64 + `windows-latest` x64），自动生成 `latest.json` 并创建 GitHub Release；Linux 任务按需求移除
- [x] **体验打磨**：窗口尺寸/位置记忆、深色窗口底色防白闪、单实例聚焦、跨平台中文菜单（编辑/显示/窗口/检查更新/退出）、AI 与静态降级状态提示、桌面版版本/数据版本/覆盖层展示
- [x] **验证**：`cargo test` 4/4；真实 `.app` WKWebView 两阶段探针通过（完整后端 + 种子账号登录 + AI 四接口 + 原生 HLS + 数据检查 + 登录持久化 + 设置页更新卡片 + 截图）；数据增量 Mock 端到端与 UI 应用通过；父进程看门狗通过
- [x] **交付**：`dist/TED-Insight-macOS-arm64-1.0.0.dmg`、`.app.tar.gz(.sig)`、GitHub Release `v1.0.0`（macOS + Windows）、`desktop/README.md`

## 下一步

- [ ] 正式签名与公证（Apple Developer ID + notarization；Windows Authenticode）
- [ ] Windows 实机安装/更新冒烟（CI 产物）
- [ ] Linux 版本（AppImage/deb，按需）
- [ ] 数据更新支持差量按需拉取（当前按单个 talk 文件替换已足够轻量）

## v4.2 · 桌面版发布与自动更新实测（v1.0.1，已完成）

- [x] GitHub Release `v1.0.0`、`v1.0.1` 发布：macOS arm64 DMG / `.app.tar.gz(.sig)`、Windows x64 NSIS 安装包（65MB）/ `.sig`、`latest.json`
- [x] CI 修复：macOS runner 迁移 `macos-15`（`macos-14` 已退役）；Windows sidecar 构建 UTF-8 输出与 `tauri.cmd` shell 调用修复
- [x] 真实自动更新端到端：v1.0.0 应用检测 GitHub Releases v1.0.1 → 下载进度 → 验签安装 → 自动重启 → `Info.plist`/`/api/health` 均为 1.0.1，自动检查 `uptodate`
- [x] v1.0.1 体验修复：`[hidden]{display:none !important}` 修复桌面更新卡片按钮未隐藏；隐藏按钮在无更新/无新版时正确收起
- [x] 本地产物归档：`dist/TED-Insight-macOS-arm64-1.0.1.dmg`（sha256 `4af2fc95…`）、`.app.tar.gz(.sig)`、`TED-Insight-Windows-x64-1.0.1-setup.exe`（sha256 `abe14fe4…`）、`latest.json`

## v4.3 · Windows 真机修复与验证（v1.0.2，已完成）

- [x] 定位 Windows 黑屏 404 根因：Tauri `resource_dir()` 返回 `\\?\` 扩展路径，Python `http.server` 目录判断与 `/` 混用失败（`/index.html` 本身 200）
- [x] 修复：Rust `strip_verbatim()` + Python `_win_clean_path()` 双重剥离；`GET /` 恢复 200
- [x] Windows 无边框无系统菜单：`decorations(false)` + 自定义窗口按钮（最小化/最大化/关闭）+ 顶栏拖拽/双击最大化（`/api/desktop/window/*` → Rust 轮询文件桥）；macOS 保留原生标题栏与菜单
- [x] 发布 v1.0.2（GitHub Release：macOS arm64 DMG/app.tar.gz + Windows x64 NSIS + `latest.json`，latest 指向 1.0.2）
- [x] Windows 真机（X-Books，Windows 11 x64）实测：v1.0.1 自动更新 → v1.0.2 成功；`GET /` 200；`/api/health=1.0.2`；sidecar 路径无 `\\?\`；无边框/无菜单/自定义按钮；toggle-maximize `IsZoomed` true↔false；首页与详情页正常渲染（截图归档 `dist/windows-v1.0.2-*.png`）
- [x] 本地产物归档 v1.0.2：`dist/TED-Insight-macOS-arm64-1.0.2.dmg`、`TED-Insight-Windows-x64-1.0.2-setup.exe`、`latest.json`

## v4.4 · AI 推理模型兼容修复（v1.0.3 · macOS 客户端实测完成）

- [x] 复现 macOS 客户端「AI 返回不是合法 JSON」：`deepseek-flash` 为推理模型，`max_tokens=3600` 时 reasoning 消耗 3213+ tokens，正式 content 截断（`finish_reason=length`）
- [x] `pipeline/insight.py` 加固：输出预算 8192（解析/演讲稿）/4096（趋势）/256（连接测试）；`finish_reason=length` 或 content 为空自动提升至 16000 重试一次；稳健 JSON 解析（`<think>`、Markdown 围栏、前后说明、`raw_decode`、分段 content、空内容/截断明确错误）
- [x] 真实 DeepSeek 验证：首轮截断→16000 重试成功；`/api/ai/test` 返回 `{"ok":true}`；已安装 macOS v1.0.3 客户端 `/api/insight/652` 生成成功（`engine=ai`、5 层/6 链/6 金句/12 词条，结果缓存）
- [x] 发布 v1.0.3（macOS DMG/app.tar.gz + Windows NSIS + `latest.json`）；已安装 macOS 客户端本地替换升级到 v1.0.3 并验证

## v4.5 · 价值模型（Value Model · v1.1.0）

### 设计：从自我出发的层层价值结构
- 六条标准价值链：**自我链路 → 关系链路 → 生存链路 → 组织链路 → 社会链路 → 环境链路**（由内向外逐层扩展；每层明确解决什么问题、创造什么价值、相关的人/群体、2–4 个价值链节点）
- 每场演讲输出 `valueModel`：`origin` 价值原点（核心价值 + 一句话起点 + 起点之问）、`summary`、`layers`、`links`（价值如何从前一层传导到后一层）、`problems`、`tensions`（1–3 组真实张力与取舍）、`applications`（个人/关系协作/公共未来 3 条落地）
- 节点证据：本地规则从字幕中寻找对应原句并附 `timeMs/quote`，详情页点击时间即可跳转播放器

### 本地规则引擎（`pipeline/insight.py`）
- 主题 + 关键词 + 节点命中三重评分选层（至少 3 层、最多 5 层；无强相关不硬凑），节点分强/弱命中并保留 3–4 个，避免无关链路噪音
- 全站 7772 场确定性生成（无随机/时间依赖，适配静态导出与增量更新）；随机 80 场校验 0 问题：3 层 42 / 4 层 18 / 5 层 20，节点均值 3.5，平均 6.7KB/场
- 全量静态导出：382.0 MB / 7802 文件 / 80s；全部 7772 场均含 `valueModel`（3 层 4363 / 4 层 1872 / 5 层 1537，共 95,713 个节点），`update-manifest.json` 462KB

### AI 生成与合并（本地网页 / macOS / Windows）
- `_INSIGHT_SCHEMA_HINT` 新增 `valueModel` 结构与要求：AI 必须从「自我链路」出发选 4–5 层，结合本场内容具体化节点、问题、价值、利益相关方、传导与张力；有字幕依据给 `timeMs`
- `_normalize_value_model` 稳健归一化（缺 `key`/`short`/`tagline` 时回退标准链，节点缺描述保留、仅 2 层时回退本地完整结构）；`_merge_insight` 合并 AI `valueModel`
- 旧缓存自动补齐：`ensure_value_model` 在 GET/POST `/api/insight/{id}` 为旧 AI/本地缓存补 `valueModel` 并回写
- AI 稳健性增强：输出预算重试 16000 → 24000 两档；`_http_json` 超时 150s；网络瞬断（SSL EOF / RemoteDisconnected 等）自动重试 3 次
- **真实 DeepSeek `deepseek-flash` 验证**（《单一故事的危险性》652）：134.6s 生成成功；AI 产出 5 层链路（自我/关系/生存/组织/社会），每层含具体问题、价值、利益相关方与 3–4 个带 `timeMs + quote` 的节点；3 组张力与 3 条落地建议质量饱满

### 前端可视化（`site/js/views/talk.js` + `site/styles.css`）
- 详情页 7 个标签：在「认知架构」后新增「价值模型」；路由 `#/talk/{id}?tab=value`，移动端自动居中激活标签
- 价值原点卡（原点核心价值 / 陈述 / 起点之问 / 三步读图 / 路径 chips）+ 价值同心圆 SVG（中心「我」，逐层虚线环 + 节点光点 + 图例）+ 总览摘要 + 价值传导卡 + 逐层 `<details>` 卡（解决什么问题 / 创造什么价值 / 节点卡 + 原句证据与「听原句」/ 相关的人与群体）+ 张力与取舍 + 落地建议
- 支持 AI 按钮生成/重新生成（复用 `data-ai-regen`，按钮文案区分「AI 生成价值模型 / 重新生成 AI 价值模型」、生成中提示「AI 生成价值模型中…」、成功 toast「AI 价值模型已生成」）；静态版显示本地模型与说明；错误与回退用 `warn-box` 展示
- CSS 响应式：桌面双栏 Hero / 移动端单栏、同心圆缩放、标签栏自动居中；无横向溢出

### 验证与落地
- pytest：**33 passed**（新增 `valueModel` 本地结构、AI 归一化合并、弱结果回退、旧缓存补全与确定性测试）
- 前端 CDP 实测（1440×1000 与 390×844）：价值模型入口/激活标签、5 层 17 节点、同心圆/图例、节点时间点击后视频精准跳转 `currentTime=24.00`、层级折叠展开、移动端无横向溢出并自动居中当前标签
- Mock AI 全流程：`POST /api/insight/66` 返回 AI 价值模型（4 层 8 节点 3 传导 2 张力）；浏览器点击「重新生成 AI 价值模型」→ toast「AI 价值模型已生成」
- GitHub Pages：已推送 `31b51f1`；线上 `https://callmind.yunti.uno/TED-Insight/` 验证 `talk 66` 含 `valueModel`、静态标志为 `true`、线上 `talk.js` 含 `valueHtml`
- macOS v1.1.0：本地构建 `.app`（381.84 MiB）+ sidecar（9.9MB）+ DMG（258MB）+ 更新包（127MB）；安装到 `/Applications/TED Insight.app` 并启动，`/api/health` 返回 `appVersion=1.1.0, dataVersion=2.1.0`；旧缓存 652 自动补齐 `valueModel`
- Windows v1.1.0：GitHub Actions CI 全流程 success（`macos-15` 6min + `windows-latest` + `release`），GitHub Release v1.1.0 已发布全部资产（macOS `.app.tar.gz`+sig+DMG、Windows `TED-Insight-Windows-x64-1.1.0-setup.exe` 66.9MB+`.sig`、`latest.json`）；本地归档 Windows 安装包 67MB，sha256 `7b4f873187a6b2e3fb5aa2fcc330edfd16836ebcbab2041381192ed033a06f35`
- **Windows 真机 X-Books 实测 v1.1.0**：v1.0.2 → v1.1.0 自动更新成功（约 90s，`app-status=uptodate/1.1.0`）；`GET /` 200 含 `TED Insight`；`/api/health=1.1.0`、`talks=7772`、`dataVersion=2.1.0`；sidecar 路径无 `\\?\`；`web-static` 383MB，7772/7772 均含 `valueModel`；`66.json` 4 层链路 + origin/links/tensions/applications；`talk.js` 含 `valueHtml`/`价值模型`；WebView2 实际渲染价值模型页（H2 标题、价值原点卡「创造力」、同心圆 4 环、4 层链路、13 个节点卡、18 个利益相关者 chip、3 条传导、3 组张力、2 个建议面板）；点击「听原句」`video.currentTime` 0 → **23.997s**；toggle-maximize `IsZoomed` true↔false；窗口无系统标题栏/菜单栏；截图归档 X-Books `D:\codeX\ted-player\ted-win-v110-{home,value,value-max}.png`；应用以正常方式保持运行
- **macOS v1.1.0 真机实测**：安装 `/Applications/TED Insight.app`，`codesign --verify --deep --strict` 通过；`/api/health=1.1.0`；已安装客户端后端调用真实 DeepSeek `POST /api/insight/66` → `151.8s` 成功生成 5 层 AI 价值模型（`warning=None`，含 4 条传导/3 组张力/3 条落地）；`/api/insight/652` 旧 AI 缓存自动补齐 `valueModel`；发布后检查更新 `uptodate/1.1.0`；截图 `dist/macos-v1.1.0-home.png`

## v4.6 · AI 解析按用户持久化与刷新恢复（v1.1.1）

### 问题与根因
- 用户反馈：详情页「AI 深度解析」生成后刷新页面内容丢失，且不同用户之间没有隔离。
- 根因 1（前端）：`renderTalk` 优先使用 `talkRaw.insight`（桌面/静态数据包内嵌的本地解析），跳过 `GET /api/insight/{id}`，因此刷新后即使服务端有 AI 缓存也不会被读取（桌面端内置 `web-static/data/talks/*.json` 必然存在内嵌 `insight`）。
- 根因 2（服务端）：AI 解析只缓存到全局 `data/insights/{id}.json`（或状态目录 `insights/`），未按用户隔离；一个账号生成会覆盖/影响其他账号。
- 根因 3（交互）：生成成功未明确提示已保存，用户无法确认是否会保留。

### 实现
- **按用户持久化**：`pipeline/auth.py` 新增 `user_insights(user_id, talk_id, data, updated_at)` 表与 `get_user_insight / save_user_insight / delete_user_insight`（SQLite 文件随用户账号库：本地网页 `data/users.db`、桌面端状态目录 `users.db`；旧库自动 `CREATE TABLE IF NOT EXISTS` 迁移）。
- **服务端缓存策略（`server.py` `/api/insight/{id}`）**：
  - 登录用户 GET：优先返回自己的 AI 解析（`scope=user`）；若无个人缓存且存在 v1.1.0 及更早的共享 AI 缓存（无 `cacheScope=guest` 标记），首次访问自动迁移到当前账号并清理旧共享文件；否则只返回本地规则解析（`allow_ai=False`，绝不读取访客 AI 缓存）。
  - 登录用户 POST（AI 生成）：结果写入 `user_insights`（`cacheScope=user`），不再写入共享 AI 缓存；缓存分支同样优先个人缓存。
  - 未登录访客：沿用 `data/insights/{id}.json`，但写入时标记 `cacheScope=guest`，仅访客 GET 可见，登录用户完全隔离。
- **解析缓存读取控制（`pipeline/insight.py`）**：`get_or_build_local_insight(..., allow_ai=False)` 忽略共享 AI 缓存、返回本地解析且不覆盖共享文件；新增 `delete_cached_insight`。
- **前端刷新恢复（`site/js/views/talk.js`）**：`backendAvailable()` 为真时优先 `GET /api/insight/{id}` 读取服务端缓存（当前用户 AI / 本地），失败或静态模式下才回退数据包内嵌 `insight`；AI 生成成功 toast 明确「已生成并保存」。
- **兼容与迁移**：旧版共享 AI 缓存自动归入首个访问它的登录账号；已存在的桌面端/本地 AI 结果不丢失；访客结果不污染用户账号。

### 验证
- pytest **33 passed**（新增 `user_insights` 双账号隔离/覆盖/删除断言、`allow_ai=False` 忽略共享 AI 且不覆盖文件、`delete_cached_insight` 断言）。
- **本地网页版 API 实测**（临时账号 A/B/C + 访客）：
  - A POST AI → `scope=user, engine=ai`；A GET（模拟刷新）→ `scope=user, engine=ai, cached=True`；A 再次 POST 非强制 → 命中个人缓存；
  - B / C GET → `scope=local, engine=local`（看不到 A 的 AI 结果）；B 生成自己的 AI 后 A 仍保持自己的结果；
  - 访客 POST AI → `scope=guest`；访客 GET → `scope=guest, engine=ai`；登录用户 B GET 仍为 `scope=local`（忽略访客缓存）；
  - SQLite `user_insights` 仅存在 A/B 各自记录；临时账号与测试缓存已清理。
- **本地网页版浏览器实测（Chrome CDP）**：临时账号登录 → 价值模型页点击「AI 生成价值模型」→ AI 渲染（原点「冒险的好奇心」、4 层、按钮变「重新生成 AI 价值模型」、toast「AI 价值模型已生成并保存」）→ `Page.reload` 刷新 → 仍显示 `AI 价值模型`、4 层、原点「冒险的好奇心」，`PERSIST_OK: true`。
- **旧缓存迁移实测**（本地网页版）：写入无 `cacheScope` 的旧共享 AI 缓存 → 临时账号 GET → `scope=user, engine=ai`、旧模型保留且自动补齐 `valueModel`、旧共享文件被移除；再次 GET 命中个人缓存。
- **macOS v1.1.1 已安装客户端**：`/Applications/TED Insight.app` 替换安装、`codesign --verify --deep --strict` 通过；`/api/health = 1.1.1`；登录林知远后 `GET /api/insight/66` → `scope=user, engine=ai, model=deepseek-flash`、5 层价值模型；再次 GET → `scope=user, cached=True`；`users.db` 表包含 `user_insights` 且旧共享 `insights/66.json` 已迁移清理。
- **GitHub Pages**：`talk.js` 刷新优先级修复已推送（`3ba4ee16`）；线上 `site/js/views/talk.js` 已包含新逻辑与 `valueHtml`。
- **CI / GitHub Release v1.1.1**：GitHub Actions 全流程 `success`（macos-15 + windows-latest + release）；Release v1.1.1 已发布并置为 latest（macOS `.app.tar.gz` 125.74MB + `.sig`、DMG 212.56MB、Windows setup 66.91MB + `.sig`、`latest.json`）；本地归档 Windows 安装包 67MB，sha256 `9418910854cdd8f9629901868ab6acaee120e60f371706fd92d0bf3f72411f8d`；macOS 本地 DMG 255MB sha256 `607e1f6a…`，更新包 127MB sha256 `8fd17077…`；`dist/latest.json` 指向 1.1.1。
- **macOS v1.1.1 安装**：`/Applications/TED Insight.app` 替换为本地构建 v1.1.1，`codesign --verify --deep --strict` 通过；`/api/health=1.1.1`；旧 DeepSeek 5 层 AI 价值模型（66）迁移到 `user_insights`，`GET /api/insight/66` 返回 `scope=user, engine=ai, model=deepseek-flash, cached=True`；旧共享 `insights/66.json` 已移除。
- **Windows 真机 X-Books（Windows 11 x64）v1.1.1**：v1.1.0 → v1.1.1 自动更新成功（GitHub 下载较慢约 14.5min，最终 `/api/health=1.1.1`、`app-status=uptodate/1.1.1`，未走备用安装）；`GET /` 200；sidecar 路径无 `\\?\`；`66.json` 价值模型 4 层；`talk.js` 含 `valueHtml`/`价值模型`/新标记「优先于数据包内嵌」；未登录 `GET /api/insight/66` 含 `scope=local`；`users.db` 存在 `user_insights(user_id,talk_id,data,updated_at)`；Mock OpenAI + 临时账号 A/B 实测：A POST → `scope=user, engine=ai, layers=4`；A GET → `scope=user, engine=ai`（刷新持久化）；B GET → `scope=local`（账号隔离）；DB 仅 A 一行；清理后 users=5/sessions=0/user_insights=0/user_data=43 与基线一致；价值模型页界面正常（4 层 13 节点卡）；应用以正常方式运行（无调试端口）。本地网页版（`http://127.0.0.1:8766/`）、GitHub Pages、macOS v1.1.1、Windows v1.1.1 已全部同步一致。

## v4.7 · 首页统计卡片纵向间距优化（v1.1.2）

- 问题：首页 Hero 下方 5 张统计卡片（7,772 / 1,618 小时 / 6,707 / 387 / 60.8 万）与下方「今日一场 · Daily Pick / Editor's Note · 编辑视角」卡片紧贴，纵向留白不足。
- 修复（`site/styles.css`）：`.hero-wrap + .container{padding-top:30px}`（≤760px 为 20px，≤520px 为 18px）；`.stats-strip{margin-top:22px}`（移动端 16px）。统计卡片上方与下方均获得清晰呼吸空间。
- 验证：Chrome 1440×1050 与 390×900 截图对比确认间距拉开、无布局溢出；本地网页版 `http://127.0.0.1:8766/` 与 GitHub Pages 已同步 CSS；macOS v1.1.2 已构建安装并 `/api/health=1.1.2`；Windows v1.1.2 由 CI 构建发布。

## v5.0 · 英语工坊 English Lab（v1.2.0）

### 定位：以每场 TED 讲稿为枢纽的英语认知与表达体系
- 头部「演讲工坊」右侧新增一级入口 **英语工坊**（`#/english`，桌面与移动端导航同步；详情页右上角与逐句精读提示均加入直达入口）。
- 以任意一场 TED 讲稿为核心：把「词汇结构 → 搭配/句式 → 语篇与思维链路 → 价值模型表达 → 口语/写作输出」串成一条可操作的学习与创作链路。

### 五大模块
1. **精读工作台 Read**：紧凑原声播放器（macOS WKWebView 原生 HLS / Chrome/Win WebView2 hls.js / 本地 mp4 / YouTube 提示）；逐句双语（点击英文词查词、点击句子跳转原声、播放本句、上一句/下一句、核心句/中文/搜索筛选）；右侧 **Word Inspector**（在线词典音标/释义/发音 + 本地语境、词形/词缀、本场搭配、相关词形、加入生词本、收藏/复制）+ **Sentence Lab**（语音时间、句式与功能、可积累词块、关键词、听本句/收藏/复制）。
2. **词汇图谱 Lexicon**：词频/独特词/平均句长/语速/CEFR 级别（A2–C2 启发式）+ 高价值词卡（类别、级别、本场次数、原句上下文、查词/跳原句/入生词本）+ 高频搭配词块 + 句式框架（16 类）+ 同族词 + 词缀拆解 + Cloze 随堂自测（交互判题与解析）。
3. **思维表达桥 Bridge**：思维链路各阶段 → 英文表达动作与可迁移句式（开场钩子/定义问题/展开论证/转折深化/收束行动）；价值模型六层（自我→关系→生存→组织→社会→环境）→ 英文证据句 + 关键词 + 价值表达框架；语篇结构时间/句数占比；演讲模型修辞与 hook。
4. **AI 教练 AI Coach**：`POST /api/english/ai/{id}` 生成 AI 英语精读包（overview / level / learningGoals / vocab 8–10 / chunks 6–8 / patterns 5–6 / logicBridge / speakingTips / writingFrames / quiz 5 / studyPlan）；本地完整服务优先；按账号持久化到 `user_insights` 的 `english:{id}`，刷新恢复；访客缓存标记 guest 不串号；未配置 Key / 静态版给出清晰路径；始终提供本地学习路径。
5. **英文创作室 Create**：模式（英文演讲稿 / 观点短文 / 摘要笔记 / 社交帖）、主题、受众、语调、时长；可调用本场词块/句式/关键词；本地英文结构模板立即可用（静态版可用）；AI 生成走 `POST /api/english/create`（完整服务 + AI Key），失败自动回退本地范文；支持复制 Markdown、下载 `.md`、保存到「我的演讲稿」（`language=en`，在用户中心草稿中可查看）。

### 本地分析引擎（`site/js/english-engine.js`）
- 去除 TED 讲稿舞台提示（Laughter/Applause），停用词过滤、专有名词启发式过滤、词频/词形还原、类别/难度启发式、词缀与词族聚合、16 类固定句式识别、2–4 词高频词块、思维链路与价值模型英文证据打分、Cloze 题目生成、四步学习计划。
- 纯前端确定性计算，无 AI / 无后端也可用；任意 7772 场讲稿即时分析（约毫秒级），无需重导出数据。

### 验证
- pytest **34 passed**（新增 `pipeline/english.py`：AI 精读包归一化、空/异常字段处理、AI 英文创作归一化与空内容报错、访客缓存读写；原 33 项全部通过）；Web 引擎 15/15。
- 本地网页版 Chrome CDP 实测（1440×1050）：导航顺序「…演讲工坊 → 英语工坊 → 我的空间」；`#/english?talk=66` 统计 3,097 词 / 831 独特词 / 188 句 / C1；188 句逐句、点词 `education` 出音标/释义/语境/词缀/搭配、`Sentence Lab` 更新；点击句子 → 视频跳转到对应时间；点击词汇图谱 36 词卡、18 词块、7 句式、14 词缀、4 道 Cloze（判题正常）；思维表达桥 6 阶段 / 4 价值层 / 6 结构条 / 4 修辞；英文创作本地生成 7 节 2,062 字符，可复制/保存草稿；浏览器无 console 错误。
- 移动端实测（390×844）：无横向溢出，统计 2 列，播放器堆叠，底部 6 项导航含「英语」。
- **真实 DeepSeek `deepseek-flash`（已安装 macOS v1.2.0 客户端后端 `POST /api/english/ai/66`）**：24.8s 生成成功（`scope=user, engine=ai, model=deepseek-flash`），产出 10 个词汇深讲（creativity / hierarchy / predicated / benignly / engulfed / protracted / inflation 等）、6 个高价值词块（be prepared to be wrong / educate people out of their creative capacities / on the grounds that 等）、5 个句式框架、5 条逻辑表达桥、4 条口语提示、5 个写作框架、5 道练习、5 步学习计划；再次 GET 命中个人缓存（`cached=True, scope=user`）。
- AI 全链路（Mock OpenAI 19081）：登录用户 `POST /api/english/ai/66` → `scope=user, engine=ai`；`GET` 刷新仍返回；另一账号 `GET` 返回 `pack=null`；访客缓存独立；浏览器点击「AI 生成英语精读包」→ 渲染 2 词卡/1 词块/1 句式/1 逻辑桥/1 练习 → `Page.reload` 后仍存在且标签显示 AI 绿点；英文创作 AI 生成并保存草稿（`ted.drafts` 中 `language=en, speech.markdown` 存在）。
- GitHub Pages 静态版实测：`https://callmind.yunti.uno/TED-Insight/#/english?talk=66` 静态标志 `true`，精读/词汇图谱/思维表达桥/本地创作全部可用，HLS 原声经 hls.js 起播，AI 面板显示静态说明；头部与移动导航已含英语工坊入口。
- macOS v1.2.0：本地构建 `.app` + sidecar + DMG；安装后 `/api/health=1.2.0`，内置 `english.js`/`english-engine.js` 与根 `index.html` 导航已包含英语工坊；`/api/english/ai/66` 返回 `ok=true, pack=null, scope=local`。
- Windows v1.2.0/v1.2.1：CI 构建成功；v1.2.1 已在 GitHub Actions 全流程 success 并发布为 latest（含 macOS DMG / 更新包、Windows 安装包、latest.json）。
- **构建与发布状态（v1.2.1）**：本地网页版、GitHub Pages（`#/english` 静态版完整可用）、macOS v1.2.1（已安装 `/Applications/TED Insight.app`，`/api/health=1.2.1`）均已落地验证；GitHub Actions v1.2.1 全流程 success（macOS + Windows + release），GitHub Release v1.2.1 为 latest：macOS `.app.tar.gz` 125.8MB + `.sig`、DMG 219.57MB、Windows setup 66.95MB + `.sig`、`latest.json`；本地归档 Windows 安装包 sha256 `5ad6bc92…`，macOS DMG sha256 `92bbf8b6…`，更新包 sha256 `d854c263…`。

## v5.1 · 英语工坊播放器稳定性修复（v1.2.1）

### 问题
1. 播放视频时报错：`The play() request was interrupted by a call to pause()`。
2. 桌面客户端播放英语工坊视频时出现双重音、听不清楚。

### 根因
- **事件监听泄漏**：`#app` 是单页应用持久根节点，`renderEnglish` / `renderTalk` 每次进入都会向 `root` 追加匿名 click 监听但离开时未移除；多次访问后一次点击会触发多次 `toggleEngPlay`，出现 `play()` 后立刻 `pause()`，导致 `AbortError` 报错（play promise 被 pause 打断）。
- **重复调用 play()**：在视频已播放时点击句子/听本句会再次 `play()`，部分 WebView（macOS 原生 HLS）会出现音频管线重复/重叠。
- **隐藏/离页未停止**：切到其他 Tab 时仅隐藏 dock 未暂停；清理时仅 `pause()` 未 `removeAttribute('src') + load()`，原生 HLS 音频可能残留，与下一段播放叠加。

### 修复（`site/js/views/english.js` + `site/js/views/talk.js`）
- 使用 `AbortController` 统一管理 `root` 上的 click/input/change/focusin/focusout/pagehide 监听，路由切换/清理时 `abort()` 彻底移除，避免重复绑定与陈旧闭包。
- 新增 `safePlay()` / `safePause()`：`AbortError` 静默忽略（暂停/切句/切页属正常中断），`NotAllowedError` 提示点击播放；仅在暂停状态调用 `play()`，正在播放时跳转只 seek 不再重复 `play()`。
- 切换到非「精读工作台」Tab 时自动暂停；`cleanup()` 执行 `abort + pause + hls.destroy() + removeAttribute('src') + load()`，确保离开页面后原声彻底停止。
- 详情页 talk root 点击监听同样加 `AbortController` 清理，避免跨页面陈旧监听。

### 验证（Chrome CDP 本地网页版）
- 单次播放：1 个 video、`paused=false`、`currentTime` 正常推进、无报错 toast；点击句子跳转 `25.11s` 且保持播放；暂停/继续正常。
- 切换词汇图谱 Tab：视频自动暂停（`paused=true`，dock 隐藏）。
- 播放中路由离开：旧 video `paused=true`、无残留音轨；反复「英语工坊 ↔ 详情页」3 次后，单击播放只触发一次播放（`paused=false, currentTime=2.13`），无 AbortError 报错。
- 本地网页版、GitHub Pages 已同步修复；macOS v1.2.1 已重建安装并运行（`/api/health=1.2.1`，bundle 内含 `safePlay`/`rootAbort`）；Windows v1.2.1 由 CI 构建。
- **v1.2.1 发布验证**：GitHub Actions 全流程 success；GitHub Release v1.2.1 = latest（全部资产已上传）；本地网页版/Pages 已同步 `safePlay/rootAbort` 修复；macOS v1.2.1 安装运行；Windows 安装包归档 `dist/TED-Insight-Windows-x64-1.2.1-setup.exe`（sha256 `5ad6bc92…`）。
