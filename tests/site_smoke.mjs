// 新站点 UI 冒烟：首页 / 发现 / 详情（播放/核心观点/七标签/价值模型/精读切换）/ 工坊 / 趋势 / 登录注册 / 用户中心
// 用法：先起服务 python3 -m pipeline.cli serve --port 8791
//      再 node tests/site_smoke.mjs 8791
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
let puppeteer;
try {
  puppeteer = require('puppeteer');
} catch {
  try {
    const root = execSync('npm root -g').toString().trim();
    puppeteer = require(`${root}/puppeteer`);
  } catch {
    puppeteer = require('puppeteer-core');
  }
}

const PORT = process.argv[2] || '8791';
const BASE = `http://127.0.0.1:${PORT}/`;
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const EMAIL = `smoke_${Date.now()}@example.com`;
const PASS1 = 'testpass123';
const PASS2 = 'newpass456';

const chromePath = [
  process.env.CHROME_PATH,
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
].filter(Boolean).find((p) => fs.existsSync(p));

const browser = await puppeteer.launch({
  ...(chromePath ? { executablePath: chromePath } : {}),
  headless: 'shell',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
  defaultViewport: { width: 1440, height: 900 },
});

try {
  const page = await browser.newPage();
  page.on('dialog', async (d) => { try { await d.accept(); } catch { /* ignore */ } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/youtube\.com|dictionaryapi|Failed to load resource/.test(t)) return;
    errors.push('console: ' + t);
  });

  // ============================================================ 首页
  await page.goto(BASE, { waitUntil: 'networkidle2' });
  await page.waitForFunction('window.__ted && window.__ted.state.ready', { timeout: 30000 });
  await wait(900);
  const home = await page.evaluate(() => ({
    hero: document.querySelectorAll('.hero-slide').length,
    heroTitle: document.querySelector('.hero-slide.active .hero-title')?.textContent?.trim(),
    heroZh: document.querySelector('.hero-slide.active .hero-title')?.dataset.zh,
    heroEn: document.querySelector('.hero-slide.active .hero-title')?.dataset.en,
    stats: document.querySelectorAll('.stat-tile').length,
    rails: document.querySelectorAll('.rail').length,
    cards: document.querySelectorAll('.rail .card').length,
    catTiles: document.querySelectorAll('.cat-tile').length,
    rising: document.querySelectorAll('.rising-item').length,
    thumbOk: [...document.querySelectorAll('.card-poster img')].slice(0, 4).every((i) => i.complete && i.naturalWidth > 0),
    chip: document.querySelector('#profileChipName')?.textContent?.trim(),
    noSettingsDlg: !document.getElementById('dlgSettings'),
  }));
  check('首页加载：Hero 精选', home.hero >= 5 && !!home.heroTitle, `${home.hero} 张 · ${home.heroTitle}`);
  check('首页加载：统计条', home.stats === 5, `${home.stats} 项`);
  check('首页加载：内容合集 rails', home.rails >= 7 && home.cards > 80, `${home.rails} 行 / ${home.cards} 卡片`);
  check('首页加载：分类与趋势入口', home.catTiles >= 10 && home.rising >= 6, `${home.catTiles} 分类 / ${home.rising} 升温主题`);
  check('首页封面图加载', home.thumbOk);
  check('访客顶栏 + 设置已迁出弹窗', home.chip.includes('登录') && home.noSettingsDlg, `chip=${home.chip}`);

  await page.click('#langToggle button[data-lang="en"]');
  await wait(250);
  const enTitle = await page.evaluate(() => document.querySelector('.hero-slide.active .hero-title')?.textContent?.trim());
  check('标题切换 EN', enTitle && enTitle === home.heroEn, enTitle?.slice(0, 40));
  await page.click('#langToggle button[data-lang="zh"]');
  await wait(250);
  const zhTitle = await page.evaluate(() => document.querySelector('.hero-slide.active .hero-title')?.textContent?.trim());
  check('标题切换 中文', zhTitle && zhTitle === home.heroZh, zhTitle?.slice(0, 40));

  // ============================================================ 发现
  await page.goto(BASE + '#/discover', { waitUntil: 'networkidle2' });
  await page.waitForSelector('#discGrid .card', { timeout: 15000 });
  await wait(500);
  const disc = await page.evaluate(() => ({
    cards: document.querySelectorAll('#discGrid .card').length,
    count: document.querySelector('#discCount')?.textContent || '',
    catCounts: [...document.querySelectorAll('#catChips .chip')].slice(1, 5).map((c) => c.textContent.trim()),
    firstTitleZh: document.querySelector('#discGrid .card-title')?.getAttribute('data-zh') || '',
  }));
  check('发现页：全站列表', disc.cards >= 30 && /7,?772/.test(disc.count), `${disc.cards} 卡片 · ${disc.count}`);
  check('发现页：分类计数生效', disc.catCounts.every((t) => Number((t.match(/(\d[\d,]*)$/) || [])[1]?.replace(/,/g, '') || 0) > 100), disc.catCounts.join(' | '));
  check('发现页：中文标题全覆盖（首卡）', !!disc.firstTitleZh, disc.firstTitleZh.slice(0, 30));

  await page.type('#discSearch', 'AI');
  await wait(500);
  const search = await page.evaluate(() => ({
    count: document.querySelector('#discCount')?.textContent || '',
    first: document.querySelector('#discGrid .card-title')?.textContent || '',
  }));
  const nMatch = Number((search.count.match(/命中 ([\d,]+)/) || [])[1]?.replace(/,/g, '') || 0);
  check('发现页：搜索「AI」精确匹配', nMatch > 100 && nMatch < 1500, `${search.count} · 例：${search.first.slice(0, 30)}`);

  await page.evaluate(() => { const s = document.querySelector('#discSearch'); s.value = ''; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await wait(300);
  await page.click('#catChips .chip[data-cat="technology"]');
  await wait(700);
  const cat = await page.evaluate(() => ({
    count: document.querySelector('#discCount')?.textContent || '',
    subChips: document.querySelectorAll('.subchips .chip').length,
    cards: document.querySelectorAll('#discGrid .card').length,
  }));
  check('发现页：分类 + 子主题筛选', cat.subChips > 5 && cat.cards > 0, `${cat.count} · ${cat.subChips} 子主题`);

  // ============================================================ 详情 194922
  await page.goto(BASE + '#/talk/194922', { waitUntil: 'networkidle2' });
  await page.waitForSelector('.core-one', { timeout: 20000 });
  await wait(1200);
  const talk = await page.evaluate(() => ({
    title: document.querySelector('.talk-title-main')?.textContent?.trim(),
    alt: document.querySelector('.talk-alt-title')?.textContent?.trim(),
    one: document.querySelector('.core-one')?.textContent?.trim(),
    abstract: document.querySelector('.core-abstract')?.textContent?.trim(),
    takeaways: document.querySelectorAll('.takeaway').length,
    questions: document.querySelectorAll('.core-questions li').length,
    keywords: document.querySelectorAll('.core-keywords .kw').length,
    tabs: [...document.querySelectorAll('#talkTabs button')].map((b) => b.textContent.trim()),
    activeTab: document.querySelector('#talkTabs button.active')?.textContent.trim(),
    chainItems: document.querySelectorAll('.chain-item').length,
    classicTag: document.querySelector('#btnClassicRead')?.tagName,
    classicHref: document.querySelector('#btnClassicRead')?.getAttribute('href'),
    cfgBtn: [...document.querySelectorAll('.core-card [data-open-settings]')].map((b) => b.textContent.trim())[0] || '',
    poster: document.querySelector('#video')?.poster || '',
    bigPlay: !!document.querySelector('#bigPlay'),
  }));
  const expectedOrder = ['思维链路', '深度分析', '认知架构', '价值模型', '演讲模型', '逐句精读', '关联延伸'];
  check('详情页：双语标题', !!talk.title && !!talk.alt && talk.title !== talk.alt, `${talk.title} / ${talk.alt?.slice(0, 26)}`);
  check('详情页：核心观点阐述', !!talk.one && !!talk.abstract && talk.takeaways >= 3 && talk.questions >= 1,
    `${talk.one?.slice(0, 28)} · ${talk.takeaways} 要点`);
  check('详情页：关键词与封面播放态', talk.keywords >= 2 && !!talk.poster && talk.bigPlay, `${talk.keywords} 关键词`);
  check('详情页：标签新顺序', talk.tabs.join('|') === expectedOrder.join('|'), talk.tabs.join(' → '));
  check('详情页：默认激活思维链路', talk.activeTab === '思维链路' && talk.chainItems >= 3, `${talk.activeTab} · ${talk.chainItems} 节点`);
  check('详情页：经典精读按钮切 Tab 而非跳旧站', talk.classicTag === 'BUTTON' && !talk.classicHref, `${talk.classicTag} href=${talk.classicHref}`);
  check('详情页：AI 配置入口指向用户中心', /用户中心/.test(talk.cfgBtn), talk.cfgBtn);

  await page.click('#btnClassicRead');
  await wait(650);
  const classic = await page.evaluate(() => ({
    active: document.querySelector('#talkTabs button.active')?.textContent.trim(),
    rows: document.querySelectorAll('.t-row').length,
    path: location.pathname,
    hash: location.hash,
  }));
  check('经典精读模式 → 切到逐句精读 Tab', classic.active === '逐句精读' && classic.rows > 50 && classic.path === '/',
    `${classic.active} · ${classic.rows} 句 · ${classic.hash}`);

  // 播放本地 mp4
  const localPlay = await page.evaluate(() => new Promise((res) => {
    const v = document.querySelector('#video'); const t0 = Date.now();
    const go = () => {
      if (v.videoWidth > 0 && v.readyState >= 2) {
        v.currentTime = 15;
        v.play().then(() => setTimeout(() => res({ ok: v.currentTime > 15.3, w: v.videoWidth, h: v.videoHeight, t: v.currentTime }), 1100))
          .catch((e) => res({ ok: false, err: String(e) }));
      } else if (Date.now() - t0 > 15000) res({ ok: false, timeout: true, rs: v.readyState });
      else setTimeout(go, 150);
    };
    go();
  }));
  check('详情页：本地 mp4 播放（1280×720）', localPlay.ok && localPlay.w === 1280 && localPlay.h === 720, JSON.stringify(localPlay));

  const tabInfo = {};
  for (const tab of ['cognitive', 'value', 'model', 'analysis', 'related', 'chain']) {
    await page.click(`#talkTabs button[data-tab="${tab}"]`);
    await wait(350);
    tabInfo[tab] = await page.evaluate(() => ({
      layers: document.querySelectorAll('.layer-card').length,
      chain: document.querySelectorAll('.chain-item').length,
      model: document.querySelectorAll('.model-card').length,
      analysis: document.querySelectorAll('.analysis-card').length,
      related: document.querySelectorAll('#tabPanel .card').length,
      valueLayers: document.querySelectorAll('.v-layer').length,
      valueNodes: document.querySelectorAll('.vnode-card').length,
      valueLinks: document.querySelectorAll('.v-link-card').length,
      valuePanels: document.querySelectorAll('.v-panel').length,
      valueGuide: document.querySelectorAll('.v-guide-item').length,
      valueSeek: document.querySelectorAll('.value-wrap [data-seek]').length,
    }));
  }
  check('详情页：认知架构 L1–L5', tabInfo.cognitive.layers === 5, `${tabInfo.cognitive.layers} 层`);
  check('详情页：价值模型（链路 + 节点 + 传导 + 张力）',
    tabInfo.value.valueLayers >= 3 && tabInfo.value.valueNodes >= 6 && tabInfo.value.valueLinks >= 2 && tabInfo.value.valuePanels === 2 && tabInfo.value.valueGuide === 3,
    `${tabInfo.value.valueLayers} 层 · ${tabInfo.value.valueNodes} 节点 · ${tabInfo.value.valueLinks} 传导 · ${tabInfo.value.valuePanels} 面板`);
  check('详情页：思维链路时间线', tabInfo.chain.chain >= 3, `${tabInfo.chain.chain} 节点`);
  check('详情页：演讲模型', tabInfo.model.model >= 4, `${tabInfo.model.model} 模块`);
  check('详情页：深度分析 + 金句/生词', tabInfo.analysis.analysis >= 4, `${tabInfo.analysis.analysis} 卡片`);
  check('详情页：关联延伸', tabInfo.related.related >= 3, `${tabInfo.related.related} 条关联`);

  await page.click('[data-fav-talk]');
  await wait(250);
  const favOn = await page.evaluate(() => JSON.parse(localStorage.getItem('ted.favTalks') || '[]').some((x) => x.id === '194922'));
  check('详情页：收藏演讲（访客本地数据）', favOn);

  // ============================================================ 详情 193328（HLS）
  await page.goto(BASE + '#/talk/193328', { waitUntil: 'networkidle2' });
  await page.waitForSelector('.core-one', { timeout: 20000 });
  const hls = await page.evaluate(() => new Promise((res) => {
    const v = document.querySelector('#video'); const t0 = Date.now();
    const go = () => {
      if (v.videoWidth > 0 && v.readyState >= 2) {
        v.play().then(() => setTimeout(() => res({ ok: v.currentTime > 0.3, w: v.videoWidth, t: v.currentTime }), 1000))
          .catch((e) => res({ ok: false, err: String(e) }));
      } else if (Date.now() - t0 > 18000) res({ ok: false, timeout: true, rs: v.readyState });
      else setTimeout(go, 150);
    };
    go();
  }));
  check('详情页：在线 HLS 播放（hls.js）', hls.ok && hls.w > 0, JSON.stringify(hls));

  // ============================================================ 详情 YouTube
  await page.goto(BASE + '#/talk/ytwqbFUpnZTDA', { waitUntil: 'networkidle2' });
  await page.waitForSelector('.core-one', { timeout: 20000 });
  await wait(600);
  const yt = await page.evaluate(() => ({
    frame: document.querySelector('#ytFrame')?.src || '',
    hidden: document.querySelector('#ytFrame')?.hidden,
    head: document.querySelector('.talk-title-main')?.textContent?.trim(),
  }));
  check('详情页：YouTube 外链内嵌', !yt.hidden && /youtube\.com\/embed\//.test(yt.frame), `${yt.head}`);

  // ============================================================ 详情 MT 补齐字幕的 talk（ed4637 原为葡语无中文字幕）
  await page.goto(BASE + '#/talk/ed4637', { waitUntil: 'networkidle2' });
  await page.waitForSelector('.core-one', { timeout: 20000 });
  await wait(500);
  await page.click('#talkTabs button[data-tab="transcript"]');
  await wait(400);
  const mtTalk = await page.evaluate(() => ({
    title: document.querySelector('.talk-title-main')?.textContent?.trim(),
    zh: [...document.querySelectorAll('.t-row .t-zh')].slice(0, 3).map((e) => e.textContent.trim()),
    banner: !!document.querySelector('[data-gen-zh]'),
  }));
  const mtTitleOk = !!mtTalk.title && /[\u4e00-\u9fff]/.test(mtTalk.title);
  check('MT 补齐字幕：中文标题 + 中文逐句', mtTitleOk && mtTalk.zh.length > 0 && /[\u4e00-\u9fff]/.test(mtTalk.zh[0]) && !mtTalk.banner,
    `${mtTalk.title} · ${mtTalk.zh[0]?.slice(0, 24)}`);

  // ============================================================ 演讲工坊
  await page.goto(BASE + '#/studio?ref=194922', { waitUntil: 'networkidle2' });
  await page.waitForSelector('#stTopic', { timeout: 15000 });
  await wait(700);
  const refBox = await page.evaluate(() => document.querySelector('#refModelBox')?.innerText?.slice(0, 50) || '');
  check('工坊：加载参考演讲模型', /参考演讲|模型/.test(refBox), refBox.replace(/\s+/g, ' '));
  await page.type('#stTopic', 'AI 时代更需要深度思考');
  await page.click('#btnGenSpeech');
  await page.waitForSelector('#speechDoc', { timeout: 15000 });
  await wait(300);
  const speech = await page.evaluate(() => ({
    title: document.querySelector('#speechDoc h2')?.textContent || '',
    sections: document.querySelectorAll('#speechDoc .speech-section').length,
  }));
  check('工坊：生成演讲稿（结构模板）', !!speech.title && speech.sections >= 5, `${speech.title} · ${speech.sections} 节`);
  await page.click('#btnSaveDraft');
  await wait(300);
  const draftN = await page.evaluate(() => document.querySelectorAll('.draft-item').length);
  check('工坊：保存到我的演讲稿', draftN >= 1, `${draftN} 篇`);

  // ============================================================ 趋势洞察
  await page.goto(BASE + '#/trends', { waitUntil: 'networkidle2' });
  await page.waitForSelector('.rising-row', { timeout: 15000 });
  await wait(500);
  const trends = await page.evaluate(() => ({
    rising: document.querySelectorAll('.rising-row').length,
    bars: document.querySelectorAll('.year-col').length,
    insights: document.querySelectorAll('.insight-card').length,
    cloud: document.querySelectorAll('.topic-cloud a').length,
    signals: document.querySelectorAll('.ai-signal').length,
    hasN: /N 条观察/.test(document.body.innerText),
  }));
  check('趋势页：升温主题 / 年度分布 / 洞察', trends.rising >= 8 && trends.bars >= 15 && trends.insights >= 4 && !trends.hasN,
    `${trends.rising} 主题 · ${trends.bars} 年 · ${trends.insights} 信号`);
  check('趋势页：主题地图与 AI 简报', trends.cloud >= 20 && trends.signals >= 3, `${trends.cloud} 主题`);

  // ============================================================ 用户中心：未登录守卫 → 注册 → 资料 → 设置 → 账号 → 登录恢复
  await page.goto(BASE + '#/me', { waitUntil: 'networkidle2' });
  await page.waitForSelector('.auth-wall', { timeout: 15000 });
  await wait(700);
  const guest = await page.evaluate(() => ({
    chip: document.querySelector('#profileChipName')?.textContent?.trim(),
    wall: !!document.querySelector('.auth-wall'),
    tabs: document.querySelectorAll('#meTabs').length,
    hasAiInput: !!document.getElementById('meAiBase'),
    hasProfileForm: !!document.getElementById('pfName'),
    authBtns: [...document.querySelectorAll('[data-auth-action]')].map((b) => b.textContent.trim()),
  }));
  check('未登录守卫：用户中心只显示登录引导', guest.wall && guest.tabs === 0 && !guest.hasAiInput && !guest.hasProfileForm && guest.authBtns.length >= 2,
    `wall=${guest.wall} tabs=${guest.tabs} ai=${guest.hasAiInput}`);
  // 访客从其他页面触发「配置 AI」→ 只弹登录框 + 落到登录引导，不暴露设置
  await page.evaluate(() => window.__ted.openSettingsDialog());
  await wait(600);
  const guard = await page.evaluate(() => ({
    dialog: !!document.querySelector('#dlgAuth[open]'),
    wall: !!document.querySelector('.auth-wall'),
    hasAi: !!document.getElementById('meAiBase'),
    hash: location.hash,
  }));
  check('未登录守卫：配置入口先登录', guard.dialog && guard.wall && !guard.hasAi && guard.hash === '#/me?tab=settings', JSON.stringify(guard));
  await page.click('#dlgAuth [data-auth-close]');
  await wait(250);
  await page.goto(BASE + '#/me', { waitUntil: 'networkidle2' });
  await page.waitForSelector('.auth-wall', { timeout: 10000 });
  await wait(400);

  await page.click('.auth-wall [data-auth-action="register"]');
  await page.waitForSelector('#dlgAuth[open]', { timeout: 5000 });
  await page.type('#authName', '测试学习者');
  await page.type('#authEmail', EMAIL);
  await page.type('#authPassword', PASS1);
  await page.click('#authSubmit');
  await page.waitForFunction("!document.querySelector('#dlgAuth')?.open", { timeout: 15000 });
  await wait(1500);
  const afterReg = await page.evaluate(async () => {
    const me = await (await fetch('/api/auth/me')).json();
    const data = await (await fetch('/api/user/data')).json();
    return {
      chip: document.querySelector('#profileChipName')?.textContent?.trim(),
      email: document.querySelector('.profile-email')?.textContent?.trim(),
      tabs: [...document.querySelectorAll('#meTabs button')].map((b) => b.textContent.trim()),
      serverName: me.user?.name,
      fav: (data.data?.favTalks || []).length, drafts: (data.data?.drafts || []).length,
    };
  });
  check('注册登录：新账号创建 + 访客数据迁移', afterReg.chip === '测试学习者' && afterReg.tabs.length === 8 && afterReg.fav >= 1 && afterReg.drafts >= 1,
    `${afterReg.chip} · 同步 收藏${afterReg.fav}/稿${afterReg.drafts}`);
  check('用户资料：登录邮箱展示', afterReg.email === EMAIL, afterReg.email);

  await page.evaluate(() => { const n = document.getElementById('pfName'); n.value = '精读达人'; n.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.type('#pfGoal', '每天精读一场 TED 并完成演讲拆解');
  await page.type('#pfBio', '英语学习者，关注 AI 与心理学。');
  await page.select('#pfLevel', 'advanced');
  await page.click('#pfDaily [data-daily="30"]');
  await page.click('#pfEmojiGrid [data-emoji="🚀"]');
  await page.click('#pfColorGrid [data-color="#5ac8fa"]');
  const checks = await page.$$('.interest-grid input');
  for (const c of checks.slice(0, 5)) { const on = await c.evaluate((el) => el.checked); if (!on) await c.click(); }
  await page.click('#btnSaveProfile');
  await wait(1400);
  const afterProfile = await page.evaluate(async () => {
    const me = await (await fetch('/api/auth/me')).json();
    return { name: me.user?.name, level: me.user?.level, daily: me.user?.dailyTarget, emoji: me.user?.avatarEmoji, color: me.user?.avatarColor, chip: document.querySelector('#profileChipName')?.textContent?.trim() };
  });
  check('用户资料：编辑头像/昵称/目标/水平/每日目标并同步', afterProfile.name === '精读达人' && afterProfile.level === 'advanced'
    && afterProfile.daily === 30 && afterProfile.emoji === '🚀' && afterProfile.color === '#5ac8fa', JSON.stringify(afterProfile));

  await page.click('#meTabs button[data-tab="settings"]');
  await wait(450);
  const settings = await page.evaluate(() => ({
    hasAI: !!document.getElementById('meAiBase') && !!document.getElementById('meAiKey') && !!document.getElementById('meAiModel'),
    titleLang: document.querySelectorAll('input[name="titleLang"]').length,
    speed: !!document.getElementById('meSpeed'),
  }));
  check('用户中心：偏好与 AI 配置齐全', settings.hasAI && settings.titleLang === 2 && settings.speed);
  await page.evaluate(() => {
    document.getElementById('meAiBase').value = 'http://127.0.0.1:1234/v1';
    document.getElementById('meAiModel').value = 'test-model';
    document.getElementById('meAiKey').value = 'sk-test-123';
  });
  await page.click('#btnSaveAI');
  await wait(800);
  const aiSaved = await page.evaluate(() => ({
    key: JSON.parse(localStorage.getItem('ted.settings') || '{}').aiKey,
    badge: document.querySelector('.settings-card .badge')?.textContent?.trim(),
  }));
  check('用户中心：AI 配置保存', aiSaved.key === 'sk-test-123' && /已配置/.test(aiSaved.badge || ''), aiSaved.badge);

  await page.click('#meTabs button[data-tab="account"]');
  await wait(450);
  const acct = await page.evaluate(() => ({
    email: document.querySelector('.account-item b')?.textContent?.trim(),
    hasPwForm: !!document.getElementById('pwOld') && !!document.getElementById('btnLogout'),
  }));
  check('账号与安全：账号信息 + 改密/退出', acct.email === EMAIL && acct.hasPwForm, acct.email);
  await page.type('#pwOld', PASS1);
  await page.type('#pwNew', PASS2);
  await page.type('#pwNew2', PASS2);
  await page.click('#btnChangePw');
  await wait(1100);
  const pwMsg = await page.evaluate(() => document.getElementById('pwMsg')?.textContent || '');
  check('账号与安全：修改密码', /已更新/.test(pwMsg), pwMsg);

  await page.click('#btnLogout');
  await page.waitForFunction("document.querySelector('#profileChipName')?.textContent?.includes('登录')", { timeout: 15000 });
  await wait(600);
  const loggedOut = await page.evaluate(() => ({
    chip: document.querySelector('#profileChipName')?.textContent?.trim(),
    fav: JSON.parse(localStorage.getItem('ted.favTalks') || '[]').length,
    drafts: JSON.parse(localStorage.getItem('ted.drafts') || '[]').length,
  }));
  check('退出登录：本地数据清空、回到访客态', loggedOut.chip.includes('登录') && loggedOut.fav === 0 && loggedOut.drafts === 0, `fav=${loggedOut.fav} drafts=${loggedOut.drafts}`);

  await page.click('#profileChip');
  await page.waitForSelector('#dlgAuth[open]', { timeout: 5000 });
  await page.type('#authEmail', EMAIL);
  await page.type('#authPassword', PASS2);
  await page.click('#authSubmit');
  await page.waitForFunction("!document.querySelector('#dlgAuth')?.open", { timeout: 15000 });
  await wait(1500);
  const afterLogin = await page.evaluate(async () => {
    const me = await (await fetch('/api/auth/me')).json();
    return {
      chip: document.querySelector('#profileChipName')?.textContent?.trim(),
      name: me.user?.name,
      fav: JSON.parse(localStorage.getItem('ted.favTalks') || '[]').length,
      drafts: JSON.parse(localStorage.getItem('ted.drafts') || '[]').length,
      aiKey: JSON.parse(localStorage.getItem('ted.settings') || '{}').aiKey || '',
    };
  });
  check('重新登录：新密码登录 + 资料与数据恢复', afterLogin.chip === '精读达人' && afterLogin.name === '精读达人' && afterLogin.fav >= 1
    && afterLogin.drafts >= 1 && afterLogin.aiKey === 'sk-test-123', JSON.stringify(afterLogin));

  await page.click('#meTabs button[data-tab="favorites"]');
  await wait(350);
  const favRestored = await page.evaluate(() => document.querySelectorAll('#meContent .card').length);
  check('重新登录：收藏夹恢复', favRestored >= 1, `${favRestored} 场`);

  await page.goto(BASE + '#/home', { waitUntil: 'networkidle2' });
  await page.waitForFunction('window.__ted && window.__ted.state.ready', { timeout: 20000 });
  await page.evaluate(() => window.__ted.openSettingsDialog());
  await wait(800);
  const redirect = await page.evaluate(() => ({
    hash: location.hash,
    activeTab: document.querySelector('#meTabs button.active')?.textContent.trim() || '',
    hasAi: !!document.getElementById('meAiBase'),
  }));
  check('设置入口统一跳转用户中心', redirect.hash === '#/me?tab=settings' && /偏好/.test(redirect.activeTab) && redirect.hasAi, `${redirect.hash} · ${redirect.activeTab}`);

  check('无 JS 运行时错误', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('脚本异常', false, String(e && e.stack || e).slice(0, 500));
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
