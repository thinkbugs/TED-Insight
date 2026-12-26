# TED Insight — 精读 · 演讲 · 思考平台（v2）

> v2 专业站点（`/`）：首页 / 发现 / 详情 / 趋势洞察 / 演讲工坊 / **英语工坊 English Lab** / 用户中心；Apple TV 风格深色影院体验；**全站 7772 场中英双语标题（100%）** 与封面；AI 深度解析（核心观点 → 认知架构 → 价值模型 → 思维链路 → 演讲模型）、**英语工坊**（以每场讲稿为枢纽的精读工作台 / 词汇图谱 / 思维表达桥 / AI 教练 / 英文创作）与 AI 演讲稿生成；**本地账号登录 + 完整用户资料 + 云端同步（本机 SQLite）**；**所有有字幕的 talk 均已具备中文字幕**。旧版精读播放器保留在 `/web/index.html`。

两个痛点出发：

1. **TED 官方中文字幕覆盖率太低** → 用「官方中文字幕优先 + AI 翻译兜底」把任意一场 talk 补齐到句级双语。
2. **官方播放器交互差** → 本地播放器：逐句文稿、卡拉OK 逐词高亮、单句循环 / A-B 循环、生词本、句子收藏、关联演讲连播。

外加第三层能力：**全站目录（20 个主分类 / 273 个子主题 / 7772 场 talk）** 落盘成结构化数据，界面可直接按分类浏览、按主题筛选、按主题/讲者跳转关联播放。

> 纯本地、纯自用。不联网写任何数据，不上传任何东西（除你自己在「问 AI」里配的 Key）。

---

## 1. 30 秒跑起来

```bash
python3 -m pipeline.cli serve --port 8765
# 新站点（推荐）：http://127.0.0.1:8765/
# 旧版精读播放器：http://127.0.0.1:8765/web/index.html
```

依赖：Python 3.10+（标准库即可跑播放器）；可选 `pip install imageio-ffmpeg pytest`（本地 mp4 下载混流 / 跑测试）。
无需 Node（Node 只用于跑前端引擎测试）。在线 HLS 播放依赖 `web/vendor/hls.min.js`（已随项目内置，浏览器端用）。

**全站 7772 场已全部入库**（视频默认在线播，不占本地视频空间）：7399 场走 TED HLS（其中 `194922` 额外有本地 720p mp4）、373 场仅 YouTube 外链（iframe 嵌入）、1065 场无 TED 字幕（仅视频可播）；**6707 场有字幕的 talk 全部带中文**（官方中文字幕 6389 场 + 机器翻译补齐 318 场缺失 / 90 场部分缺失，共 50,212 句；6684 场中文覆盖 ≥99.9%）。数据占用约 1.1 GB（`data/talks` 953 MB + `data/raw` 122 MB）。
日常新增/重建（默认只拉字幕 + 在线播放视频，不下载视频文件）：

```bash
python3 -m pipeline.cli build <slug 或数字 id 或 TED 链接>
python3 -m pipeline.cli build 194922 --video        # 可选：下载本地 mp4（720p，含音轨）
python3 -m pipeline.cli build 194922 --audio        # 可选：只下载本地音频 m4a
python3 -m pipeline.cli batch --all --limit 0 --jobs 24  # 全量（已入库自动 skip，可断点续跑）
```

---

## 2. TED Insight 专业站点（v2 · 根路径 `/`）

以 TED「Ideas Worth Spreading」为内核，把每场演讲从「可播放的视频」升级为**可层层穿透的认知资产**，服务英语学习、公众演讲、思考分析、趋势洞察四类目标用户。

### 2.1 信息架构与页面

| 页面 | 路由 | 核心能力 |
|---|---|---|
| 首页 | `#/home` | 电影感 Hero 轮播（6 场本周精选）· 全站数据条 · 今日一场 + 编辑视角 · 继续学习 · 7 个主题合集横滑（演讲范本/英语精读/AI 与未来/思维与认知/气候与地球/领导力与表达/TED-Ed）· 按主题探索 · 升温主题 · 值得追踪的讲者 |
| 发现 | `#/discover` | 全站 7772 场搜索（标题/中英简介/讲者/主题，英文词边界精确匹配）· 20 主分类 + 273 子主题筛选 · 仅中文字幕 / 短视频≤6min / 经典必看 · 5 种排序 · 加载更多 · 合集筛选 |
| 详情 | `#/talk/{id}` | 本地 mp4 / 在线 HLS / YouTube iframe 三种播放源；封面 poster + 大播放按钮；字幕层 + 自定义控制；**核心观点阐述**（一句话核心 / 论点 / 阐述 / 3-4 要点 / 关键问题 / 为什么值得看 / 关键词）；**七个穿透标签**（新顺序）：**思维链路**（默认）→ **深度分析** → **认知架构 L1–L5** → **价值模型**（从「自我」出发沿关系 → 生存 → 组织 → 社会 → 环境层层展开：价值原点 + 同心圆 + 每层价值链节点/解决什么问题/创造什么价值/相关利益方 + 价值传导 + 张力与取舍 + 落地建议；节点证据可点击跳转原句；支持一键 **AI 生成/重新生成**，静态版内置本地规则结果）→ **演讲模型** → **逐句精读**（点词查义/收藏句子/字幕搜索/跳转）→ **关联延伸**；右上角新增「英语工坊」入口与「经典精读模式」按钮（切换逐句精读 Tab，不再跳旧站）；逐句精读支持点击任意英文词查词（音标/释义/加入生词本）与点击句子跳转原声；缺失中文字幕时提供一键生成（`POST /api/translate/{id}`） |
| 趋势洞察 | `#/trends` | 5 项站点指标 · 关键信号 · 本地趋势简报 + 一键 AI 趋势研判 · 升温最快主题榜（近两年占比/热度倍数）· 分类版图 · 年度发布分布 · 主题热度地图 · 高频讲者 · 近期新演讲 |
| 演讲工坊 | `#/studio` | 主题/目标/受众/时长/语调/语言/参考演讲模型 → 生成演讲稿（开场/小节/收束/表达提示/修辞技巧/大纲）· 概览/逐字稿结构 · 保存我的演讲稿 · 复制/下载 Markdown |
| 英语工坊 | `#/english` | 头部「演讲工坊」右侧一级入口；以任意一场 TED 讲稿为枢纽：**精读工作台**（逐句双语、任意英文词查词、点击句子跳转原声、紧凑 HLS/mp4 播放器、搜索/中文/核心句筛选）、**词汇图谱**（高频/学术/价值词卡、原句上下文、高频搭配、句式框架、同族词、词缀拆解、Cloze 自测）、**思维表达桥**（思维链路 → 英语表达动作 / 价值模型 → 英语价值表达 / 语篇结构时间分配 / 演讲模型修辞）、**AI 教练**（AI 英语精读包：词汇深讲/词块/句式/逻辑表达桥/口语提示/写作框架/练习/计划，按账号持久化）、**英文创作**（英文演讲稿 / 观点短文 / 摘要笔记 / 社交帖：本地结构模板 + AI 生成，可复制/下载/保存草稿）；支持演讲搜索切换，静态版可用全部本地能力 |
| 用户中心 | `#/me` | **需要登录**：未登录只显示登录/注册引导页（不渲染任何资料、设置或数据 Tab）；登录后 8 个 Tab：**个人资料**（头像 emoji/颜色、昵称、学习目标、简介、英语水平、每日目标、兴趣主题、完整度）· 学习记录 · 收藏 · 生词本 · 我的演讲稿 · **偏好与 AI**（AI 配置/双语标题/播放速度，所有设置统一收口于此）· **账号与安全**（账号信息、修改密码、退出登录、同步状态）· 数据（导入/导出/清空） |

**全局能力**
- **双语标题切换**：顶栏 `EN / 中文` 全局切换；详情页主标题按选择显示、副标题显示另一语言。中文标题来源：TED 官方本地化页（`?language=zh-cn → zh-tw`，Range 32KB 前缀抓取，6368 个标题 / 6375 条简介）→ 人工校对（29 个首页精选）→ Google Translate 批量补齐（剩余 1418 条标题/简介：1011 标题 + 407 简介）→ 共 **7772 / 7772（100%）中文标题**、6782 条中文简介；繁体官方标题/简介已用 OpenCC 转简体并清理讲者前缀。
- **封面体系**：TED oEmbed → `pi.tedcdn.com`（CORS `*`），**7772 场封面已全部预热缓存**（`data/catalog/_thumbs.json`），卡片即时加载 + 渐变兜底；`/api/thumb/{slug}?w=1280&h=720` 支持懒加载与高清参数。
- **AI 双引擎**：未配置 Key 时全部页面可用「本地规则解析」与本地演讲稿模板；**AI 配置统一放在「我的空间 → 偏好与 AI」**（不再有顶栏设置弹窗；其他页面「配置 AI」按钮会跳转到用户中心并聚焦配置区）；配置任意 OpenAI 兼容 Base URL + Key + 模型后，可升级「AI 深度解析」「AI 演讲稿」「AI 趋势研判」。**AI 深度解析按用户隔离持久化**：登录用户生成结果写入本机 SQLite `user_insights` 表（每用户 × 每场 talk 独立保存），刷新页面 / 再次访问 / 重启应用后自动恢复；不同账号互不可见；旧版共享 `data/insights/{id}.json` AI 缓存首次访问自动迁移到当前账号；未登录访客的 AI 结果标记为 guest 仅访客可见，不影响登录用户。Key 仅保存在本机浏览器 / 你的本机账号。
- **登录与用户资料体系**：本机 SQLite（`data/users.db`）账号库 + PBKDF2-HMAC-SHA256 加盐密码 + HttpOnly SameSite=Lax 会话 Cookie（30 天）；**用户中心、AI 配置与所有设置需要登录**（访客访问 `#/me` 仅看到登录/注册引导页；从其他页面点「配置 AI」会先弹登录框，登录后自动落到偏好设置）；访客仍可浏览全站、观看视频与使用本地规则解析，本地收藏/草稿在注册时自动迁移到新账号；登录后个人资料与学习数据（进度/历史/收藏/生词/演讲稿/设置）自动防抖同步到账号，退出登录清空本机；与旧播放器 localStorage key 兼容，并支持一键导出/导入。

### 2.2 AI 解析数据结构（`GET/POST /api/insight/{id}`）

`core`（核心观点）· `cognitive.layers`（L1 现象 → L2 概念 → L3 论证 → L4 模型 → L5 应用）· `valueModel`（价值模型：`origin` 价值原点 / `summary` / `layers`（自我 → 关系 → 生存 → 组织 → 社会 → 环境，每层含 `problem` 解决什么问题、`value` 创造什么价值、`stakeholders` 相关的人与群体、`nodes` 价值链节点且证据节点带 `timeMs/quote` 可跳转原句）/ `links` 价值传导 / `problems` / `tensions` 价值张力与取舍 / `applications` 落地建议；本地规则确定性生成 3–5 层，AI 生成要求 4–5 层并贴合字幕细节，旧缓存自动补齐；登录用户的 AI 结果保存到 `users.db` 的 `user_insights` 表，按用户与 talk 隔离，刷新/再次访问自动恢复）· `thoughtChain`（开场→定义→展开→论证→转折→收束，带 startMs 可跳转）· `speechModel`（hook / structure / rhetoric / rhythm / persuasion / template）· `quotes` · `vocab` · `deepAnalysis`（summary / strengths / blindSpots / counterarguments / applications / followUps）。

**英语工坊接口（v1.2.0）**：`GET/POST /api/english/ai/{id}`（AI 英语精读包：词汇深讲 / 词块 / 句式 / 逻辑与价值表达桥 / 口语提示 / 写作框架 / 练习 / 计划；登录用户保存到 `user_insights` 的 `english:{id}` 键，按账号隔离且刷新后恢复；访客缓存独立）；`POST /api/english/create`（英文演讲稿 / 观点短文 / 摘要笔记 / 社交帖 AI 生成，返回 `title / markdown / sections / keyPhrases / wordCount / followUp`）。本地基线分析由 `site/js/english-engine.js` 在浏览器即时计算，离线与静态 Pages 可用。

### 2.3 站点数据与生成

```bash
python3 -m pipeline.cli resolve --jobs 8        # GraphQL 未收录 talk 页面 → HLS/YouTube（缓存 _page_videos.json）
python3 -m pipeline.cli i18n --jobs 16          # TED 官方中文标题/简介（缓存 _i18n.json）
python3 -m pipeline.cli thumbs --jobs 24        # 封面（缓存 _thumbs.json）
python3 -m pipeline.cli site-build              # 生成 data/site/home.json + trends.json（自动预热缺失封面）
python3 -m tools.translate_titles --jobs 6      # Google 批量补无官方中译的标题/简介 → _title_mt.json
python3 -m pipeline.cli translate --zh mt --only-missing --jobs 6   # MT 补齐无中文字幕 / 部分缺失
echo 'build / batch 默认 --zh auto：官方中文字幕优先，缺失句自动 MT 补齐'
```

新增数据文件：`data/site/home.json`、`trends.json`、`data/insights/{id}.json`、`data/catalog/_i18n.json`、`_title_mt.json`、`_thumbs.json`、`_page_videos.json`。

---

## 2.4 旧版精读播放器（`/web/index.html`）


| 区域 | 能力 |
|---|---|
| 顶栏搜索 | 标题 / 讲者 / 中英文全文（有已入库文稿时）搜索 |
| 左栏 · 已入库 | 只列已入库（可播）的 talk，显示中文覆盖率、句数、媒体标记（`视频` 本地 mp4 / `音频` 本地 m4a / `在线视频` HLS） |
| 左栏 · 全站目录 | 7772 场；**主分类下拉（20 个）→ 子主题 chips（273 个）**；显示「命中 N / 全站 7772」；已入库标绿「已入库」，未入库标灰「未入库」 |
| 未入库 talk | 点一下给出可复制的入库命令：`python -m pipeline.cli build <slug>`；有数字 id 的场次（5339 场）可点 **「▶ 在线播放视频」** 直接看（未入库暂无逐句字幕）；**照样渲染主题标签 + 关联推荐** |
| 媒体播放 | **本地优先**：有 `data/media/{id}.mp4`（或 `.m4a`）就本地播放；没有本地文件时走 **在线 HLS**（`https://hls.ted.com/talks/{id}.m3u8` + hls.js，自适应码率、不占本地空间）。本地 mp4/m4a 走服务器的 Range/206 可拖动 |
| 中栏字幕层 | 中文按「字幕单元」逐块高亮、英文按词逐词高亮、语速徽标（字/秒，超 9 字/秒变红） |
| 中栏控制 | 上一/下一句、单句循环、A-B 循环、倍速 0.6~1.5、字幕模式（双语中上/英上/仅中/仅英）、字幕位置/字号/最大字数、跟读自动暂停、进度记忆 |
| 逐句文稿 | 点任意一句跳转；高亮跟随播放；收藏句子 |
| 右栏 · 关联 | **按「共同主题」排序的关联演讲**（`relatedTalks`），外加「同讲者」；点一下直接接着听；可开「播完自动跳第一条关联」 |
| 右栏 · 查词 | 点字幕里的英文单词 → 查词（dictionaryapi.dev）；一键入生词本 |
| 右栏 · 问 AI | 解释 / 语法 / 文化背景 / 修辞 / 翻译 五个按钮 + 自由提问（自配 OpenAI 兼容 Key） |
| 键盘 | `空格` 播放 · `←/→` 上一/下一句 · `↑/↓` 倍速 · `R` 单句循环 · `A/B` 设循环点 · `D` 清循环 · `S` 收藏 · `M` 入生词本 · `?` 帮助 |

---

## 2.5 静态托管发布（GitHub Pages）

线上地址：**https://callmind.yunti.uno/TED-Insight/**（仓库 `thinkbugs/thinkbugs.github.io` → `TED-Insight/`）

### 接入方式结论（为什么选静态 JSON）

| 方案 | 结论 | 原因 |
|---|---|---|
| **静态 JSON + manifest + 按需单场文件** | ✅ 采用 | GitHub Pages 纯静态；浏览器原生 `fetch`、CDN 缓存、单场 10–60KB 按需加载、无需后端运维 |
| XML | ❌ | 体积大、解析慢、无原生数组/数字类型 |
| API | ❌（当前形态） | Pages 无服务端；只读内容不值得额外服务器/数据库成本 |

### 数据瘦身与打包

原始 `data/talks`（约 1.0GB）＋ `data/raw`（122MB）会逼近 GitHub Pages 1GB 限制且大部分字段前端不用：

- 不上传 `raw/*.vtt`（可由 `sentences.en` 还原）、`words/units/qa` 与本地 `media/*`
- 单场精简为 `id/slug/title/titleZh/speaker/durationMs/topics/description(+/Zh)/streamUrl/youtubeId/media:""/sentences[{id,startMs,endMs,en,zh}]` + **内嵌本地规则解析 `insight`**（核心观点/认知架构/价值模型/思维链路/演讲模型/深度分析）
- 视频不落库（HLS 7399 场 / YouTube 373 场在线播放）；封面用 TED CDN（`_thumbs.json` 映射，7772 场）
- 导出结果：**332MB / 7801 文件**（其中 talks 313MB，7772 场 × 约 40KB）

```bash
python3 tools/export_static.py --out /tmp/ted-static/TED-Insight
# 本地模拟 GitHub Pages 子路径预览：
cd /tmp/ted-static && python3 -m http.server 8899
# 打开 http://127.0.0.1:8899/TED-Insight/
```

导出包结构：`index.html`、`site/`（CSS+JS，全部相对路径）、`web/engine.js + vendor/hls.min.js`、`data/talks/{id}.json`、`data/index.json`、`data/catalog/*`、`data/site/*`、`data/manifest.json`（schema/接入示例）、`data/README.md`、`README.md`。

### 前端静态模式（同一套代码，自动降级）

- 运行时检测：导出包设置 `window.__TED_STATIC__ = true`，跳过 `/api` 探测；本地完整服务仍自动走 `/api/*`
- 静态版可用：首页、发现搜索/筛选、趋势洞察、详情（视频/HLS、中英双语字幕、核心观点、思维链路、深度分析、认知架构、价值模型、演讲模型、逐句精读、关联推荐、点词查义）、**英语工坊全部本地能力**（精读工作台 / 词汇图谱 / 思维表达桥 / 本地英文创作模板 / Cloze 自测；AI 精读包与 AI 创作为完整服务能力）
- 静态版降级提示：账号登录 / 个人资料 / AI 配置 / 演讲工坊 / AI 深度解析 / 趋势 AI 研判 / 在线生成字幕（需要本地 Python 服务）
- 路径统一为相对路径（`site/`、`web/`、`data/`），同一份代码同时兼容 `http://127.0.0.1:8766/` 与 `/TED-Insight/` 子路径
- 封面改用 `_thumbs.json` 映射直连 TED CDN，不再依赖 `/api/thumb`

### 线上验收结果

| 验证 | 结果 |
|---|---|
| `https://callmind.yunti.uno/TED-Insight/` | **200**，首页 6 Hero / 7 合集 / 112 卡片，封面 7772 映射 |
| 线上数据接口 | `data/manifest.json`、`data/index.json`、`data/talks/{id}.json`、`data/catalog/*`、`data/site/*` 全部 200 |
| 线上 Chrome 全链路 | 发现 7772 场列表 + 中文标题 → 详情 194922 内嵌 core/6 节点链路/8 深度分析卡/6 模型模块/12 关联 → HLS 1280×720 可播 → MT 场次 ed4637 中文正常 → 工坊/我的空间静态提示 → **0 `/api` 请求、0 JS 报错** |
| 仓库提交 | `8558b41`（静态站+数据 7801 文件）+ `146cd65`（修正清单中文覆盖口径） |

---

## 3. 全站目录数据（"所有分类 所有视频 打透"）

数据通过 `www.ted.com/graphql` 全量分页抓取（`Query.videos`，`totalCount = 5339`），再与 TED talks 列表页的 7772 个 slug 合并。

### 3.1 落盘文件（`data/catalog/`）

| 文件 | 内容 |
|---|---|
| `catalog.json` | **最终数据（5.4 MB）**：`talkCount / topicCount / talks[] / topics{}`；每场 talk 含 `slug / title / speaker / duration / durationMs / topics[] / url / id / description / publishedAt / recordedOn` |
| `talks.json` | 与 `catalog.json` 相同的 `talks[]`（外加 `count`），不含 topics 字典 —— 只想遍历 talk 时更省解析 |
| `topics.json` | 387 个官方 topic（`slug / name / talkCount`） |
| `topic-talks.json` | `topicSlug → [talkSlug...]` 映射（367 个 topic 有人归属） |
| `category-tree.json` | 20 个主分类 + 273 个子主题（含中文名 `nameZh` + 每个子主题的归属数） |
| `coverage.json` | 覆盖率体检报告（见下） |
| `_graphql_videos.json` | GraphQL 原始快照（5339 条，含数字 `id`） |
| `_talks_raw.json` | 列表页原始快照（7767 条） |
| `snapshots/` | 抓取时保存的原始页面文本（**体积大，非必需，可删**） |

### 3.2 覆盖率（`coverage.json`）

```json
{"talks": 7772, "topics": 387, "categories": 20,
 "graphqlMatched": 5339, "talksWithId": 5339, "talksWithTopics": 5339,
 "topicsWithTalks": 367, "subtopicsTotal": 273, "subtopicsWithTalks": 273}
```

### 3.3 三层数据模型（很重要）

| 层 | 数量 | 含义 |
|---|---|---|
| **目录全量** | 7772 | 标题/讲者/时长/主题齐全，可搜索、可筛选、可算关联 |
| **可播（可按需入库）** | 5339 | 有 TED 数字 `id`（= `hls.ted.com/talks/{id}.m3u8` 需要的 id），一条命令即可抓字幕+音频 |
| **已入库** | 现状 1 场 | 真正下载了字幕+音频、可在界面里播的 |

> 5339 场「全量预下」不现实（音频按 64k 算也是数十 GB），所以是 **全量目录 + 按需入库**：在目录里逛 → 点「想听」→ 跑一条命令 → 刷新即出。

---

## 4. 命令行速查

```bash
# 看全站目录 / 搜目录
python3 -m pipeline.cli catalog -q ethereum --limit 10
# 分类树与归属统计（20 个主分类各多少场）
python3 -m pipeline.cli topics

# 入库一场（默认：只拉字幕，视频播放时走在线 HLS；reference = 官方中文字幕，没有就留空；llm = AI 翻译）
python3 -m pipeline.cli build vitalik_buterin_...
python3 -m pipeline.cli build 194922                    # 数字 id 也行
python3 -m pipeline.cli build https://www.ted.com/talks/...  # 链接也行
python3 -m pipeline.cli build 194922 --video            # 下载本地 mp4（含音轨，默认 ≤720p，可 --video-height 480/720/1080）
python3 -m pipeline.cli build 194922 --audio            # 只下载本地 m4a

# 批量入库（可断点续跑：已有 JSON 自动 skip；失败不中断，最后汇总 + batch_failures.json）
python3 -m pipeline.cli batch --topic ai --limit 20 --jobs 16  # 按主题
python3 -m pipeline.cli batch --category technology --limit 20 # 按主分类（slug / 英文名 / 中文名）
python3 -m pipeline.cli batch --all --limit 0 --jobs 24        # 全站（默认只拉字幕，视频在线）
python3 -m pipeline.cli batch --limit 20 --offset 20           # 分段；--limit 0 不限
python3 -m pipeline.cli batch --all --limit 0 --dry-run        # 只列出会处理哪些场次
python3 -m pipeline.cli batch --topic ai --limit 20 --video    # 批量下载本地视频（占空间，谨慎）

# 解析 GraphQL 未收录的 talk 页面（TED-Ed HLS / YouTube 外链），写入 _page_videos.json
python3 -m pipeline.cli resolve --jobs 8
# 全站 7772 场 = 7399 HLS（5291 GraphQL talk + 2108 页面解析的 TED-Ed/其他） + 373 YouTube 外链

# 新站点数据链路
python3 -m pipeline.cli resolve --jobs 8        # 解析未收录页面的 HLS / YouTube
python3 -m pipeline.cli i18n --jobs 16          # 官方中文标题 / 简介
python3 -m pipeline.cli thumbs --jobs 24        # 封面（oEmbed）
python3 -m pipeline.cli site-build              # 生成首页 / 趋势数据

# 已有成品重跑中文
python3 -m pipeline.cli translate --zh llm --only-missing
python3 -m pipeline.cli qa         # 全部成品质检
python3 -m pipeline.cli index      # 重建 data/index.json
python3 -m pipeline.cli langs 194922   # 看这场有哪些字幕语言
python3 -m pipeline.cli serve --port 8765
```

> **YouTube 外链**：373 场页面没有可用 TED HLS、只有 YouTube 外链（`VideoPlayerExternal` code；其中 325 场来自页面解析，48 场是 GraphQL id 失效 404 后回退），这些场次入库为可播条目，前端用 `<iframe>` 嵌入 `youtube.com/embed/{code}`（无 TED 逐句字幕；自定义播放/字幕控件不接管 iframe）。
>
> **在线播放 vs 本地下载**：TED 的 HLS master / 变体 / 分片都带 `Access-Control-Allow-Origin: *`，浏览器可直连；hls.js 负责把 HLS 里的独立视频轨和音轨解复用并同步进同一个 `<video>`，无需手写双轨同步。
> - 在线：不占本地空间，播放器自动选档（`capLevelToPlayerSize`）；需要联网，首次起播约 1~3 秒。
> - 本地：`--video` 用 ffmpeg 把视频分片 + 音频分片 `-c copy` 混流成 `data/media/{id}.mp4`（含 faststart，可拖动），可离线。

### 中文字幕策略（`--zh`）

- `--zh auto`（build / batch / translate 默认）：先取 TED 官方中文字幕（候选顺序 `--zh-lang (默认 zh-cn) → zh-cn → zh-tw → zh`），缺失的句子自动调用 Google Translate 机器翻译补齐（`zhSource="mt"`，`zhMeta.tag="mt"`），无官方中文字幕时也可零配置生成。
- `--zh reference`：只用官方中文字幕，缺失句留空（纯离线可复现）。
- `--zh mt`：只补缺失中文（已有官方中文的句子不覆盖）；可配 `--jobs 6 --only-missing` 批量。
- `--zh llm`：调 OpenAI 兼容接口逐句翻译（4 并发、带上下文、术语表）；需要 `OPENAI_API_KEY`（或 `--api-key-env` 指定），可选 `--model` / `--base-url` / `--glossary`。
  ⚠️ `--zh llm` 尚未用真实 Key 端到端验证；`--zh mt` 已全量跑通（408 场 / 50,212 句 / 0 失败），质量良好但属句级机翻、未人工校阅。

已知取舍：`--zh-lang zh-cn` 而该场只有繁体时，会回退用 `zh-tw`（繁体）并在 `zhMeta.lang` 里如实记录；详情页字幕保留源语言版本，标题/简介中文优先简体。

---

## 5. 工程结构

```
ted-player/
├── pipeline/                 # 抓取与处理流水线（Python 标准库）
│   ├── ted_source.py         # HLS master playlist 解析、字幕/音频抓取、slug/id 归一
│   ├── vtt.py                # VTT 解析/去重/合并/生成
│   ├── segment.py            # 英文 VTT → 句子 + 逐词时间戳（估算）
│   ├── align.py              # 中文文本 → 与英文句对齐的「字幕单元」（含语速修复、换行）
│   ├── translate.py          # reference 对齐 or LLM 翻译（OpenAI 兼容）
│   ├── qa.py                 # 质检（覆盖率/空句/无中文/字数比/重叠）
│   ├── build.py              # 一场 talk 的完整构建 + index.json
│   ├── catalog.py            # 目录解析与写盘
│   ├── insight.py            # 认知解析引擎：本地规则 + AI 深度解析 + 演讲稿
│   ├── auth.py               # 本地账号体系（SQLite / PBKDF2 / 会话 / 资料 / 数据同步）
│   ├── mt.py                 # 机器翻译（Google 批量英/多语→中，字幕/标题/简介）
│   ├── i18n.py               # TED 官方中文标题/简介（Range 前缀）
│   ├── thumbs.py             # oEmbed 封面缓存
│   ├── sitebuild.py          # 首页 / 趋势数据生成
│   └── cli.py                # 命令行入口
├── server.py                 # 站点 + API 服务（静态 Range/206、/api/insight、/api/speech、/api/thumb、/api/trends/ai…）
├── site/                     # TED Insight v2 专业站点（Apple TV 风格）
│   ├── index.html            # 应用壳（顶栏/搜索/语言切换/设置弹窗）
│   ├── styles.css            # 设计系统（深色影院、玻璃拟态、响应式）
│   └── js/
│       ├── app.js            # 路由（hash）/ 顶栏 / 全局交互
│       ├── store.js          # 数据装载、双语标题、localStorage 用户数据 + 同步钩子
│       ├── api.js            # 后端 API 封装
│       ├── auth.js           # 登录/注册/会话/资料/脏数据防抖同步
│       ├── ui.js             # 卡片 / 图标 / 骨架 / 合集组件
│       ├── dialog.js         # 输入弹窗；设置入口统一跳转用户中心
│       └── views/            # home / discover / talk / trends / studio / me
├── web/
│   ├── index.html            # 三栏界面
│   ├── styles.css            # 深色主题
│   ├── engine.js             # 纯函数引擎（查找/排版/搜索/分类/关联）+ 单测
│   ├── app.js                # 界面逻辑（本地优先 + 在线 HLS；localStorage: 设置/生词/收藏/进度/笔记）
│   └── vendor/hls.min.js     # hls.js 1.5.20（内置，在线 HLS 播放；Apache-2.0）
├── tools/
│   ├── fetch_graphql.py      # 抓全站 GraphQL 目录（断点续跑）
│   ├── build_catalog.py      # 原始快照 → catalog.json / category-tree.json / topic-talks.json
│   └── category_tree_src.json# 20 主分类 → 子主题的人工映射源
├── tests/
│   ├── test_pipeline.py      # 32 项（vtt/排版/对齐/QA/目录/视频/批量/解析/YouTube/认知解析/站点数据/账号体系/MT/中文覆盖…）
│   ├── engine.test.mjs       # 15 项（node --test）
│   ├── ui_smoke.mjs          # 旧播放器 23~27 项真实浏览器点击流
│   └── site_smoke.mjs        # 新站点 49 项真实浏览器点击流（首页/发现/详情/工坊/趋势/注册登录/资料/同步/改密…）
├── tools/
│   ├── translate_titles.py   # Google 批量补中文标题/简介
│   └── export_static.py      # 导出 GitHub Pages 静态站 + 精简数据集（332MB）
└── data/
    ├── talks/{id}.json       # 成品：句子/词/单元/主题/qa
    ├── raw/{id}.en.vtt       # 英文原始字幕
    ├── media/{id}.mp4        # 可选：本地视频（--video；在线播放不需要）
    ├── media/{id}.m4a        # 可选：本地音频（--audio；在线播放不需要）
    ├── site/                 # 新站点数据：home.json / trends.json / trends_ai.json
    ├── users.db              # 本地账号库（users / sessions / user_data；首次登录自动建表）
    ├── insights/{id}.json    # 认知解析缓存（本地规则或 AI）
    ├── catalog/…             # 全站目录（见 §3；含 _i18n/_title_mt/_thumbs/_page_videos）
    └── index.json            # 已入库索引
```

---

## 6. 测试与验证（本次实跑结果）

| 套件 | 命令 | 结果 |
|---|---|---|
| Python 单元测试 | `python3 -m pytest tests/test_pipeline.py -q` | **32 passed** |
| 前端引擎单测 | `node --test tests/engine.test.mjs` | **15 passed** |
| 新站点 UI 冒烟 | `python3 -m pipeline.cli serve --port 8791 &`<br>`node tests/site_smoke.mjs 8791` | **50/50 passed** |
| 旧播放器 UI 冒烟 | `node tests/ui_smoke.mjs 8791` | **23/23 passed**（全量库） |
| 站点数据 | `resolve` / `i18n` / `thumbs` / `site-build` / `translate --zh mt` / `translate_titles` | 解析 7772/7772；中文标题 **7772/7772（100%）**；封面 7772/7772；MT 补齐 408 场 / 50,212 句，0 失败；有字幕 talk 中文覆盖 **6707/6707** |
| AI 链路（Mock OpenAI 兼容服务） | `/api/ai/test`、`POST /api/insight/{id}`、`POST /api/speech`、`POST /api/trends/ai` + 浏览器点击 | 连接测试 OK；AI 深度解析切换为 `AI 深度解析 · mock-model`；AI 演讲稿生成并保存；AI 趋势研判生成；0 JS 报错 |
| 账号体系（curl + Chrome） | 注册 / 登录 / 会话 / 资料 / 改密 / 退出 / 数据同步 / 访客迁移 | 全部通过；PBKDF2 校验、错误密码拒绝、退出后本机清空、重新登录数据恢复、设置入口统一跳转 `#/me?tab=settings` |
| Chrome 实播 | `site_smoke.mjs` | 本地 720p mp4、在线 HLS（hls.js）、YouTube iframe、无字幕仅视频、词义查询、封面图加载全部通过 |

`site_smoke.mjs` 覆盖的真实行为：首页 Hero/统计/7 行合集/封面 → EN/中文标题切换 → 发现页 7772 列表/分类计数/「AI」精确搜索/分类+子主题筛选/中文标题 → 详情 194922 双语标题/核心观点/封面 poster/标签新顺序（思维链路默认、经典精读按钮切逐句精读、不跳旧站）/本地 1280×720 播放/收藏 → 在线 HLS → YouTube 内嵌 → MT 补齐字幕场次（ed4637）中文标题+中文逐句 → 工坊生成与保存 → 趋势页 → 未登录访问用户中心只显示登录引导/无 Tab/无 AI 输入 → 访客触发「配置 AI」先弹登录框 → 注册并迁移访客数据 → 资料编辑同步 → AI 设置在用户中心保存 → 账号安全改密 → 退出登录清空 → 新密码登录恢复资料/收藏/草稿/AI 配置 → 设置入口跳转用户中心 → 无 JS 报错。

---

## 7. 已知限制（如实说明）

1. **`--zh llm` 未用真实 API Key 验证过**；需要你自己配 Key 后跑一场确认译文质量。
2. **媒体默认不下载到本地**：没传 `--video/--audio` 时只用字幕，视频播放走在线 HLS（需联网，CDN 需可访问）；`--video` 才下载本地 mp4（720p 约 90MB/场，全站 5000+ 场会到几百 GB 级，不建议全量下载）。
3. **逐词时间戳是按字符长度估算**（英文 VTT 只有句子级时间），不是 TED 官方词级对齐；语速徽标与卡拉OK因此是估算值。
4. 全站 7772 场已全部可播：5339 场 GraphQL 记录中 5291 场走 `hls.ted.com/talks/{id}.m3u8`（48 场 GraphQL id 失效 404，已回退页面解析），2108 场 TED-Ed/其他页走页面解析的 `project_masters/{n}/manifest.m3u8`（`ed{internal}`，部分带 `?intro_master_id=` 查询参数），共 7399 场 HLS；373 场仅 YouTube 外链（`yt{code}`，iframe 嵌入、无 TED 字幕，原生控件播放）；1065 场没有字幕轨，入库为仅视频可播（`sentences: []`）。
5. 目录 `catalog.json` 5.4 MB，首屏一次性加载；本机访问无明显卡顿，如需可改为按分类切片加载。
6. 长度比 QA 对繁体中文常见告警（`length_ratio` warn），非错误。
7. 批量 `batch --jobs N` 并发（每场内部英/中字幕并行 + 6 并发分片 + keep-alive 连接池，失败重试）。实测 7772 场全量首轮 24 并发约 17 分钟（7723 成功 / 49 失败），失败场次页面解析兜底后重跑补齐到 **7772/7772**。
8. 中文字幕策略已升级：`build / batch / translate` 默认 `--zh auto`（官方字幕优先，缺失句自动 Google MT 补齐）；全站 408 场缺失中文已用 MT 补齐 50,212 句（0 失败），但 MT 为句级机器翻译、未人工校阅，专业术语/人名可能有瑕疵；23 场存在少量空译句（源句为空或纯音乐符号）；1065 场无任何字幕仍为仅视频可播。
9. `data/catalog/snapshots/` 与 `_talks_raw.json` 是抓取过程留痕，**可删**，不影响运行。
10. **AI 能力已用本地 Mock OpenAI 兼容服务端到端验证**，但未接入真实厂商 Key 做质量评估；无 Key 时的「本地规则解析」是启发式摘要/结构推断，不等同于 LLM 深度分析。
11. **中文标题已 100% 覆盖（7772/7772）**：官方本地化 6368 + 人工 29 + Google 机翻 1418 条元数据；繁体官方标题/简介已转简体，但逐句字幕仍保留原语言版本（少量 zh-tw）。
12. **账号体系是本机自用级实现**：SQLite 存在 `data/users.db`，无邮箱验证/找回密码/二次验证/多端冲突合并；会话 Cookie 有效期 30 天；同一浏览器多账号切换通过退出登录清空本机。**用户中心 / 偏好与 AI 需要登录才可见可操作**；访客本地数据在注册时迁移。登录后 AI 配置（含 Key）会同步到本机账号库，请勿在共享机器使用。
13. **站点搜索**目前覆盖标题、中英简介、讲者、主题；全文检索 60.8 万句字幕尚未接入。
14. 演示/测试中产生的 AI Mock 缓存已清理；真实 AI 解析结果按 `talk id` 缓存在 `data/insights/`，删除该目录即可重新生成。

---

## 8. Android 原生版（v3.1 · 手机 / 平板 / Android TV）

原生 Kotlin + Jetpack Compose + Media3(ExoPlayer) 客户端，一套代码按设备形态自适应三种布局，数据复用 GitHub Pages 静态源（`https://callmind.yunti.uno/TED-Insight/data/`，本机磁盘缓存 + TTL 回退）。

- **交付 APK**：`dist/TED-Insight-Android-v1.1.0.apk`（9.3MB，v2 签名，minSdk 24 / targetSdk 34）
- **工程目录**：`android/`（详细架构、构建命令、验证记录与限制见 [`android/README.md`](android/README.md)）
- **形态适配**
  - 手机：顶部品牌栏 + 底部 4 项导航；首页 Hero / 合集 / 继续学习；发现页 2 列网格 + 搜索 + 筛选排序；详情页单栏播放 + 6 标签。
  - 平板：固定侧边栏 + 常驻顶栏（详情含返回）+ 4 列发现网格 + 详情双栏（播放器 + 本场数据卡），底部避让系统任务栏。
  - Android TV：10-foot 顶栏导航 + 焦点放大/橙色焦点环 + D-pad 操作；`LEANBACK_LAUNCHER`、TV banner、`touchscreen/leanback required=false`。
- **播放体验（v1.1.0）**：详情页视频右上角「⛶ 全屏」按钮 → 隐藏系统栏/顶栏/底部导航，横屏全屏；电影画面与字幕分离：内嵌手机/平板字幕显示在视频下方专属字幕卡（中文 3 行 + 英文 2 行，平板紧凑版），全屏时字幕固定在画面下方 72dp 字幕槽，不再遮挡画面；TV 大屏使用画面内半透明字幕；点击画面显隐控制层（播放中自动隐藏），返回键退出全屏并恢复竖屏继续播放。
- **功能节点**：首页 / 发现（7772 场，中英双语标题、搜索、分类/子主题/讲者/仅中文/短视频筛选、4 种排序）/ 详情（HLS 实播、YouTube WebView、双语字幕叠加、倍速、进度记忆、核心观点、思维链路→深度分析→认知架构→价值模型→演讲模型→逐句精读→关联延伸）/ 趋势 / 我的（本机资料、历史、收藏演讲与金句、生词本、偏好设置）。
- **验证**
  - JVM 单测 `DataLogicTest` 5/5 通过；`assembleRelease` 成功，`apksigner` v2 校验通过，`aapt` 确认 leanback/banner 声明。
  - 模拟器：手机（Pixel 6）、平板（Pixel Tablet，release 包）、Android TV（tv_1080p + `force_tv`）均完成真实点击/遥控器验证：HLS 出画、字幕叠加、进度推进、返回、焦点导航，无崩溃。
- **当前限制**：本机资料/收藏/历史为本地存储，未接入 Web 端账号同步；端内不含 AI 自定义 Key、演讲稿工坊、登录注册；AI 解析使用静态数据内嵌的本地规则解析；release 复用 debug 签名，仅作内部分发/测试。

---

---

## 9. Desktop 完整版（v4.1 · Tauri 2 · macOS arm64 / Windows x64）

Tauri 2（Rust 外壳 + 系统 WebView）桌面客户端升级为**完整能力版**：随包内置 Python sidecar 本地服务（账号体系、AI 深度解析、演讲稿工坊、趋势 AI、数据增量更新），内容数据为 7772 场 TED 演讲静态包（382MB，内嵌本地认知解析与价值模型）。不再打包 Chromium / Node。

- **源码仓库**：https://github.com/thinkbugs/TED-Insight
- **自动更新源（GitHub Releases）**：https://github.com/thinkbugs/TED-Insight/releases/latest/download/latest.json
- **本地产物（v1.2.1）**：`dist/TED-Insight-macOS-arm64-1.2.1.dmg`（245MB，sha256 `92bbf8b611a7f3f997b88b9feffde72a5b59e2b80b46fb9044383d626d7d6f71`，GitHub Release 同版 DMG 219.57MB）、`.app.tar.gz`（127MB，sha256 `d854c263aeea13cffad77741b9d8d4feef6f0f7c654321a5125b4f4cb7f4df75`，+ `.sig`）；`dist/TED-Insight-Windows-x64-1.2.1-setup.exe`（67MB，sha256 `5ad6bc9247c5aca6e1519e77fcb82923d97a47603e249f05361262a82a4f00fd`，+ `.sig`，CI `windows-latest` 构建）；`dist/latest.json`（指向 v1.2.1）；macOS 截图 `dist/macos-v1.1.0-home.png`；Windows 真机截图归档于 X-Books：`D:\codeX\ted-player\ted-win-v110-home.png`、`ted-win-v110-value.png`、`ted-win-v110-value-max.png`
- **工程目录**：`desktop/`（完整架构、构建、签名与验证见 [`desktop/README.md`](desktop/README.md)）

### 架构（方案 A：完整能力接入）
- **Tauri Rust 壳**：`backend.rs` 选取本地端口（17865 起）并拉起内置 sidecar（PyInstaller 单文件 ~10MB；开发模式回退系统 `python3 server.py`）；`lib.rs` 创建 1440×920 窗口（记忆尺寸/位置、深色底）、跨平台中文菜单、单实例、后端意外退出时同端口接管为静态服务并热刷新；`updater.rs` 负责 GitHub Releases 应用更新（原生对话框 + 设置页文件桥）。
- **完整本地后端**：`server.py` + `pipeline/*` 打包进 sidecar，`TED_DATA_DIR` 指向内置内容、`TED_STATE_DIR` 指向可写应用数据目录（`users.db`、`overlay/`、`insights/`、缓存与日志）；首次启动复制含 5 个测试账号的种子库；`TED_OVERLAY_DIR` 让数据读取与静态文件服务都优先覆盖层。
- **前端**：桌面包保留 `__TED_STATIC__ = false`，启动探测 `/api/health`：后端可用 → 登录/同步/AI/工坊完整模式；不可用 → 自动降级静态模式。设置页新增「桌面端：应用与数据更新」卡片，启动后静默检查数据更新并 Toast 提示。
- **数据增量更新**：`tools/export_static.py` 生成 `data/update-manifest.json`（7783 文件 size + sha256 前缀，462KB）并将 `insight.generatedAt` 稳定为 0；`pipeline/desktop_sync.py` 比对内置/远端清单，只下载变更文件到覆盖层（8 并发、校验、原子替换、失败重试），支持过期覆盖裁剪与内存缓存热刷新；实测 2 个文件变更（3.3MB）精确增量同步。
- **自动更新**：`tauri-plugin-updater` + GitHub Releases `latest.json`；`bundle.createUpdaterArtifacts: true` 产出签名 `.app.tar.gz` / Windows NSIS `.exe`；macOS 菜单与设置页均可触发（原生对话框 / 进度状态 / 自动重启）；私钥仅保存在本机 `~/.config/ted-insight` 与仓库 Secrets，公钥写入 `tauri.conf.json`。
- **跨平台**：`macos-15`（arm64）与 `windows-latest`（x64）由 `.github/workflows/desktop-build.yml` 自动构建、生成 `latest.json` 并发布 GitHub Release；Windows 使用 WebView2 + hls.js 回退、NSIS 安装包（SimpChinese/English，currentUser）；菜单非 macOS 分支为 文件/编辑/显示/窗口。Linux 按需求暂不交付。

### 验证（macOS 27.3.1 arm64 实机）
- `cargo test` 4/4；Python 测试 34/34；Web 引擎单测 15/15。
- 真实 `.app` WKWebView 探针（`phase=1`）：`desktop=true`、`data_version=2.1.0`、首页 7772 场；种子账号 `lin.zhiyuan@ted-insight.test` 登录成功（林知远）、`/api/auth/me`、`/api/user/data` 读写成功；Mock OpenAI 下 `/api/ai/test`、`/api/insight/66`（engine=ai）、`/api/speech`（engine=ai）、`/api/trends/ai`（engine=ai）全部通过；原生 HLS 起播（`readyState=4`、`source=hls.ted.com/talks/66.m3u8`、`error=none`、字幕随播放推进）；数据检查与云端一致（0 变更）。
- 二次启动（`phase=2`）：Cookie 登录态保持（`chip_name=林知远`）；设置页桌面更新卡片显示 `v1.0.0` / 数据 `v2.1.0` / 覆盖层状态；检查数据更新提示「发现更新：2 个文件变更 · 约 3.3 MB」，点击应用后覆盖层写入 `data/index.json`、`data/talks/66.json` 并热刷新为更新内容；检查应用更新提示 GitHub Releases 通道（正式发布后为「已是最新」）。
- 数据增量算法（Mock 远端）：7783 文件中仅下载 2 个变更（3.45MB）；二次检查 0 变更；远端回退时裁剪 2 个覆盖文件恢复内置版本。
- 父进程看门狗：强杀应用后 sidecar 2 秒内自动退出、端口释放。
- 发布与自动更新：GitHub Releases 已发布 `v1.0.0`、`v1.0.1`、`v1.0.2`、`v1.0.3`、`v1.1.0`、`v1.1.1`、`v1.1.2`、`v1.2.1`（latest=v1.2.1；v1.1.0 价值模型，v1.1.1 AI 解析按用户持久化，v1.1.2 首页间距，v1.2.0 英语工坊，v1.2.1 英语工坊播放器稳定性修复）；**真实自动更新端到端**：macOS v1.0.0 → v1.0.1、**Windows 真机 X-Books v1.0.1 → v1.0.2、v1.0.2 → v1.1.0 与 v1.1.1** 均完成「检查 → 下载 → 验签 → 安装 → 自动重启」，重启后 `/api/health` 版本正确且自动检查为已是最新。
- **Windows 真机修复（v1.0.2）**：修复 Tauri `\\?\` 扩展路径导致 Python 静态服务 `GET /` 404 的黑屏问题；Windows 改为无边框 + 无系统菜单，顶栏可拖拽/双击最大化，右上角自定义最小化/最大化/关闭按钮；在 X-Books（Windows 11）实测首页/详情页渲染、HLS 出画、最大化/还原与自动更新全部通过（截图 `dist/windows-v1.0.2-*.png`）。
- **AI 推理模型修复（v1.0.3）**：修复 DeepSeek `deepseek-flash` 等推理模型先消耗 `reasoning_content` 导致输出预算不足、JSON 截断/为空的问题——预算提升 + `finish_reason=length`/空内容自动升至 16000 重试 + 稳健 JSON 解析；已在已安装的 macOS v1.0.3 客户端实测 `/api/ai/test` 与 `/api/insight/652` 生成成功（`engine=ai`，结果已缓存）。
- **价值模型 v1.1.0**：详情页「认知架构」后新增「价值模型」Tab——本地规则为 7772 场生成 3–5 层价值链路（自我 → 关系 → 生存 → 组织 → 社会 → 环境），展示价值原点、同心圆、每层问题/价值/节点/相关人群、价值传导、张力与落地，节点证据可跳转原句；支持一键 AI 生成 4–5 层（真实 DeepSeek `deepseek-flash` 实测 macOS v1.1.0 客户端 151.8s 生成 5 层成功；网络瞬断自动重试 + 输出预算 16000/24000 两档）；静态数据重导出 382MB 并同步 GitHub Pages（线上已验证 `talk 66` 与 `valueHtml`）。
- **AI 解析按用户持久化修复 v1.1.1**：修复详情页 AI 深度解析刷新后丢失——前端加载优先读取服务端缓存（当前用户 AI / 本地解析），登录用户的 AI 结果按 `user_id × talk_id` 持久化到 `users.db` 的 `user_insights` 表，刷新/再次访问/重启后自动恢复；不同账号互不可见，旧共享 AI 缓存首次访问自动迁移当前账号，访客缓存标记 `cacheScope=guest` 不污染用户；本地网页版已实测双账号隔离 + Chrome 刷新恢复（`PERSIST_OK=true`），macOS v1.1.1 已安装并验证旧 5 层 AI 价值模型迁移至林知远个人缓存；Windows v1.1.1 真机（X-Books）验证自动更新、`user_insights` 表及 Mock AI 双账号隔离/刷新持久化全部通过；本地网页版（`http://127.0.0.1:8766/`）已同步全部价值模型与持久化修复。
- **英语工坊播放器修复 v1.2.1**：修复英语工坊播放报错 `The play() request was interrupted by a call to pause()` 与客户端双重音——根因是 SPA 根节点事件监听泄漏导致单次点击重复 play/pause、正在播放时重复 `play()`、切换标签/离开页面时原生 HLS 音频未彻底停止。现使用 `AbortController` 清理路由监听、`safePlay/safePause` 忽略正常 `AbortError` 并仅在暂停时 `play()`、切 Tab 自动暂停、离页 `removeAttribute(src)+load()` 彻底释放；本地网页版 Chrome CDP 验证反复切换 3 次仍单击单播、无报错、旧视频离页即暂停；Pages 与 macOS v1.2.1 已同步。
- **英语工坊 v1.2.0**：头部「演讲工坊」右侧新增「英语工坊」一级入口（`#/english`），以每场 TED 讲稿为枢纽打通「精读工作台 → 词汇图谱 → 思维表达桥 → AI 教练 → 英文创作」；详情页逐句精读的点词查词/点句跳转已验证可用（点击词弹出音标释义/加入生词本，点击句子跳转原声），英语工坊将其升级为完整英语认知与表达体系；本地分析纯前端即时计算，GitHub Pages 静态版完整可用；真实 DeepSeek `deepseek-flash` 实测 24.8s 生成 AI 英语精读包（10 词深讲/6 词块/5 句式/5 逻辑表达桥/5 练习/5 步计划），按账号持久化；pytest 34 passed。
- **首页间距优化 v1.1.2**：统计卡片条与「今日一场 / 编辑视角」之间新增 30px 纵向留白（移动端 20px），统计卡片上方间距调整为 22px（移动端 16px）；Chrome 桌面/移动截图确认，Pages、macOS v1.1.2、Windows CI 同步。

### 当前限制
- 应用分发为内部/测试级签名：macOS ad-hoc（外发需 Developer ID + 公证）、Windows 未做 Authenticode（SmartScreen 可能提示未知发布者）；Windows 构建产物由 CI 产出，已在 X-Books（Windows 11 真机）验证到 v1.1.0（自动更新、价值模型页、播放与窗口交互）。
- 数据增量更新仅覆盖 `data/**`；前端/壳更新随应用版本发布。
- 视频（HLS / YouTube）需联网；AI 质量取决于用户配置的 OpenAI 兼容 Key；未配置时回退本地规则解析。
