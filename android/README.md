# TED Insight · Android 原生客户端（手机 / 平板 / Android TV）

Kotlin + Jetpack Compose + Media3(ExoPlayer) 原生实现，一套代码自适应 **手机（竖屏底部导航）**、**平板（侧边栏 + 双栏详情）**、**Android TV（10-foot 顶栏 + 遥控器焦点环）**。

数据源与 Web 静态版共用同一份 GitHub Pages 数据：`https://callmind.yunti.uno/TED-Insight/data/`（离线缓存到本机 `filesDir/ted_cache`，TTL 过期自动回退旧缓存）。

---

## 1. 交付物

| 产物 | 路径 |
|---|---|
| Release APK（v2 签名，可直接安装） | `dist/TED-Insight-Android-v1.1.0.apk` |
| 构建产物 | `android/app/build/outputs/apk/release/app-release.apk` |
| Debug APK | `android/app/build/outputs/apk/debug/app-debug.apk` |
| SHA-256（release） | `f895e41c4bcc46a8242e9795bebcfad3bcdd522a146bae71e86961abdf2972ff` |

安装：

```bash
adb install -r "dist/TED-Insight-Android-v1.1.0.apk"
# 模拟器上强制验证 TV 布局（非 TV 系统镜像）：
adb shell am start -n com.tedinsight.app/.MainActivity --ez force_tv true
```

---

## 2. 链路节点（已逐步验证）

1. **数据接入层** `data/TedRepository.kt`
   - OkHttp 4.12 + 80MB 磁盘 HTTP 缓存；`filesDir/ted_cache` 本地 JSON 缓存（catalog/home/trends/taxonomy/`_i18n`/`_title_mt`/`_thumbs`/`talks/{id}.json`），TTL 到期或断网回退本地旧缓存。
   - 启动拉取全站目录并合并出 `AppData`：7772 场演讲（英文/中文标题、简介、封面、时长、讲者、分类、主题、字幕句、内嵌本地认知解析）。
   - 单场详情按需拉取 `data/talks/{id}.json`（30 天缓存，含逐句中英字幕 + 内嵌 insight）。
   - `related()` 基于共享主题与同讲者做相关推荐；封面经 `_thumbs.json` + TED CDN 缩放。
2. **本地状态层** `data/LocalStore.kt` + `ui/TedViewModel.kt`
   - SharedPreferences 持久化 `LocalState`：个人资料（emoji 头像/颜色/昵称/目标/水平/每日目标）、双语标题偏好、播放倍速、字幕模式、学习记录（含进度秒数）、收藏演讲、收藏金句、生词本。
   - `QueryEngine.kt`：中英标题回退、英文词边界 / 中文子串搜索、分类 + 子主题 + 讲者 + 仅中文 + 短视频筛选、多种排序。
3. **自适应导航壳** `ui/TedApp.kt` + `MainActivity.kt`
   - 设备形态判定：TV（`UI_MODE_TELEVISION` / `FEATURE_LEANBACK` / 调试参数 `force_tv`）、平板（`screenWidthDp >= 600`）、手机。
   - 手机：顶部品牌栏 + 底部 5 项导航（首页/发现/趋势/我的，详情页隐藏底栏并显示返回）。
   - 平板：固定侧边栏（TED 徽标 + 首页/发现/趋势/我的）+ 常驻顶部栏（详情页含返回）+ 窗口内边距避让系统任务栏。
   - TV：顶部 10-foot 导航（首页/发现/趋势/我的 + 语言切换），全交互元素 `focusRing` 焦点放大 + 橙色描边，详情页首焦点落在播放按钮，D-pad 上下滚动/左右切标签。
   - 系统返回栈 + `BackHandler` 逐级回退。
4. **首页** `ui/HomeScreen.kt`
   - Hero 轮播（渐变叠层、双语标题/简介、徽标、CTA、页码指示；TV 关闭自动轮播）。
   - 继续学习（本地历史进度）、数据概览、每日卡片 + 编辑精选、合集横滑、分类、升温主题、讲者、页脚。
5. **发现页** `ui/DiscoverScreen.kt`
   - 响应式网格（手机 2 列 / 平板 4 列 / TV 5 列）、实时搜索、快捷筛选（仅中文字幕 / ≤6 分钟 / 4 种排序）、分类与子主题芯片、已生效筛选、命中计数、分页加载（36 / 80）。
6. **详情页** `ui/DetailScreen.kt`
   - 头部：主题芯片、大号双语标题、讲者/时长/中文覆盖率、收藏、**经典精读**（直接切到逐句精读并定位）。
   - 播放：HLS 走 Media3 ExoPlayer（`PlayerView` + 自定义控制层：进度条、播放/暂停、倍速、双语/仅中/仅英/关字幕、中央播放键、加载态）；YouTube 场次走 WebView iframe；本地播放进度每 5 秒写回历史，播完计入记录。
   - **全屏播放（v1.1.0 新增）**：画面右上角「⛶ 全屏」按钮；进入后隐藏顶栏/底部导航/侧边栏与系统栏，锁定横屏，播放器独占全屏；点击画面显隐控制层（播放中 3.8 秒自动隐藏），支持进度条、播放/暂停、倍速、字幕模式；「⤡ 退出全屏」按钮或系统返回键退出，手机自动恢复竖屏并继续播放。
   - **字幕独立区（v1.1.0 新增）**：内嵌播放时字幕不再叠加在画面上，而是显示在视频下方的专属字幕卡（手机 3 行中文 + 2 行英文，15sp/11.5sp；平板更紧凑），画面保持完整 16:9；全屏时字幕位于画面下方的固定字幕槽（2 行中文 + 1 行英文，高 72dp），同样不遮挡视频；TV 大屏考虑首屏高度，仍使用画面内半透明字幕（24sp 中文 + 16sp 英文）。字幕模式（双语/仅中/仅英/关）对两种位置均生效。
   - 以当前播放毫秒定位逐句字幕；逐句精读中点击句子可跳转对应时间并收藏金句。
   - 平板/TV 双栏：播放器 + 右侧「本场数据」卡（句数、中文覆盖、思维链路节点、修辞/技巧、解析引擎）。
   - 核心观点区（一句话、摘要、要点、问题、意义、关键词）。
   - 6 个标签页顺序：**思维链路 → 深度分析 → 认知架构 → 演讲模型 → 逐句精读 → 关联延伸**；思维链路支持按时间跳转；认知架构 L1–L5 可展开；演讲模型支持复制模板。
7. **趋势页** `ui/TrendsScreen.kt`
   - 总览卡、关键信号、升温最快主题（热度条）、分类版图、年度发布柱状图、主题热度地图、高频讲者、近期新演讲；点击主题/分类/讲者直达发现页筛选。
8. **我的（本机空间）** `ui/MeScreen.kt`
   - 本机资料卡（编辑资料弹窗：头像 emoji/颜色/昵称/目标/水平/每日目标）、统计行、4 个 Tab：学习记录 / 收藏（演讲 + 金句）/ 生词本 / 偏好设置（双语标题、默认倍速、默认字幕模式、清空本机数据、关于与数据源）。
9. **视觉与组件** `ui/Theme.kt`、`ui/Components.kt`
   - 深色 Apple TV 风格色板（#050506 背景、#E62B1E 强调红）、海报卡、渐变占位、章节标题、主按钮、TV 焦点环。
10. **资源与 TV 合规** `AndroidManifest.xml`、`res/`
    - `LEANBACK_LAUNCHER` + 普通 `LAUNCHER`；`android:banner` 320×180 TV 横幅；`touchscreen` / `leanback` 均为 `required=false`；Android 24–34。

---

## 3. 构建

环境：JDK 17（`/opt/homebrew/opt/openjdk@17`）、Android SDK（compileSdk 34 / build-tools 34.0.0）、Gradle 8.9。

```bash
export JAVA_HOME=/opt/homebrew/opt/openjdk@17
export ANDROID_HOME="$HOME/Library/Android/sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"

cd android
/tmp/android-setup/gradle-8.9/bin/gradle testDebugUnitTest assembleRelease --no-daemon
# 或已安装 gradle 时：gradle testDebugUnitTest assembleRelease
```

说明：`release` 目前复用 debug 签名密钥（便于本机/内部分发直接安装）；正式上架需替换为自有 keystore。`local.properties` 指向本机 SDK 路径。

---

## 4. 模拟器验证记录

| 设备形态 | AVD / 真机 | 验证结果 |
|---|---|---|
| 手机（真机） | HONOR ALI-AN00，Android 15，1200×2652，无线 ADB | v1.1.0 安装成功；首页 7772 场数据与封面加载；详情内嵌字幕卡（中文 3 行 + 英文 2 行）不遮挡画面；点「全屏」→ 横屏全屏 → 画面+底部字幕槽 → 控制层自动隐藏 → 返回键退出恢复竖屏，播放进度继续；未崩溃 |
| 手机模拟器 | `ted_phone`（Pixel 6，1080×2400 @420） | 首页 Hero/合集/封面加载；发现页中文标题与筛选；详情页 HLS 实际出画、进度推进、标签切换；v1.1.0 字幕独立区与全屏布局验证；无崩溃 |
| 平板模拟器 | `ted_tablet`（Pixel Tablet，2560×1600 @320） | 侧边栏 + 顶栏；详情页返回按钮；双栏播放器 + 本场数据卡；底部控件/内容避让系统任务栏；release 包安装运行正常 |
| Android TV | `ted_tv`（tv_1080p，1920×1080 @320） | 顶栏 10-foot 导航；D-pad 进入详情并聚焦播放按钮；按确认键起播、字幕/进度推进；下键滚动到思维链路；返回键回首页；v1.1.0 回归正常（TV 画面内半透明字幕） |

单元测试（JVM）：`DataLogicTest` 5 项全部通过（时长/计数格式化、中英标题回退、英文词边界搜索、筛选与排序、媒体源语义）。

Release APK 校验：

```
apksigner verify --verbose app-release.apk
  Verified using v2 scheme: true
aapt dump badging app-release.apk
  package: com.tedinsight.app  versionName 1.0.0  minSdk 24  targetSdk 34
  leanback-launchable-activity: com.tedinsight.app.MainActivity
  uses-feature-not-required: android.hardware.touchscreen / android.software.leanback
```

---

## 5. 已知限制

1. **数据依赖在线静态源**：首次启动需联网拉取 `callmind.yunti.uno/TED-Insight/data/`；离线时只能用已缓存过的内容。HLS/YouTube 播放同样需要网络（YouTube 场次依赖设备 WebView 可访问 YouTube）。
2. **本机空间不是云端账号**：Android 端资料/收藏/历史等保存在本机 SharedPreferences，尚未接入 Web 端的 `/api/auth` 账号同步；未包含 AI 深度解析自定义 Key、演讲稿工坊、登录注册。
3. **AI 解析使用数据内嵌的本地规则解析**：端内不发起 AI 调用；Web 端 AI 配置不会同步到 Android。
4. **字幕为句级**：逐句高亮依赖句级时间戳，不是词级对齐。
5. **TV 验证方式**：使用 `tv_1080p` 模拟器 + `force_tv` 调试参数验证布局与遥控器逻辑；真机 Google TV 的商店分发、Leanback 库推荐位、音画 DRM 等未涉及。
6. **签名**：release 复用 debug 签名，仅供安装测试；上架需更换正式签名并补隐私政策/分级信息。
7. 平板/手机仅验证了模拟器，未做多厂商真机兼容性与性能压测。
