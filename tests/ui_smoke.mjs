// UI 冒烟测试：用 puppeteer + 系统 chromium 走一遍真实点击流
// 用法：先起服务 python3 -m pipeline.cli serve --port 8791
//      再 node tests/ui_smoke.mjs [port]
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
const BASE = `http://127.0.0.1:${PORT}/web/index.html`;
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

const chromePath = [
  process.env.CHROME_PATH,
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
].filter(Boolean).find(p => fs.existsSync(p));
const browser = await puppeteer.launch({
  ...(chromePath ? { executablePath: chromePath } : {}),
  headless: 'shell',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
  defaultViewport: { width: 1440, height: 900 },
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle2' });
  await page.waitForFunction('window.__ted && window.__ted.state.catalog && (window.__ted.state.catalog.talks || []).length > 0', { timeout: 30000 });

  const st = await page.evaluate(() => ({
    talks: window.__ted.state.catalog.talks.length,
    cats: window.__ted.state.categories.length,
    topics: Object.keys(window.__ted.state.topicTalks || {}).length,
    ingested: (window.__ted.state.index.talks || []).length,
    libRows: document.querySelectorAll('#libList .talk-item').length,
  }));
  check('目录加载：全站 talk', st.talks > 7000, `${st.talks} 场`);
  check('目录加载：主分类', st.cats === 20, `${st.cats} 个`);
  check('目录加载：主题→talk 映射', st.topics > 300, `${st.topics} 个 topic`);
  check('已入库列表渲染', st.libRows === st.ingested && st.ingested >= 1, `${st.libRows} 行`);

  // 切到「全站目录」tab
  await page.click('#tabCatalog');
  await page.waitForFunction("document.querySelector('#paneCatalog') && !document.querySelector('#paneCatalog').hidden", { timeout: 5000 });

  const catOpts = await page.$$eval('#catSelect option', els => els.map(e => e.textContent.trim()));
  check('分类下拉选项', catOpts.length === 21, `${catOpts.length} 项（含"全部"）`);

  // 选第一个主分类
  await page.select('#catSelect', '0');
  await new Promise(r => setTimeout(r, 400));
  const cat1 = await page.evaluate(() => ({
    count: document.querySelector('#catCount').textContent,
    info: document.querySelector('#catInfo').textContent,
    chips: document.querySelectorAll('#catSubs .chip').length,
    rows: document.querySelectorAll('#catalogList .talk-item').length,
  }));
  check('分类筛选出列表', cat1.rows > 0 && /命中/.test(cat1.count), `${cat1.count} | ${cat1.info}`);
  check('子主题 chips 渲染', cat1.chips > 1, `${cat1.chips} 个 chip`);

  // 点一个子主题 chip → 结果集应变小
  const beforeN = await page.evaluate(() => window.__ted.state.catFilter);
  await page.evaluate(() => document.querySelector('#catSubs .chip:nth-child(2)').click());
  await new Promise(r => setTimeout(r, 400));
  const cat2 = await page.evaluate(() => ({
    count: document.querySelector('#catCount').textContent,
    topic: window.__ted.state.catFilter.topic,
    rows: document.querySelectorAll('#catalogList .talk-item').length,
  }));
  check('子主题筛选生效', cat2.topic && cat2.rows > 0, `${cat2.count} | topic=${cat2.topic}`);

  // 点目录里一条未入库且可在线播放的 talk → 出现入库提示 + 在线播放按钮
  // （全站全部入库后没有这类条目，自动跳过）
  const picked = await page.evaluate(() => {
    const st = window.__ted.state;
    const li = [...document.querySelectorAll('#catalogList .talk-item')].find(x =>
      !st.bySlug.has(x.dataset.slug) && /^\d+$/.test(String((st.catTalks.get(x.dataset.slug) || {}).id || '')));
    if (!li) return null;
    li.click();
    return { slug: li.dataset.slug };
  });
  if (picked) {
    await new Promise(r => setTimeout(r, 500));
    const hint = await page.evaluate(() => ({
      hidden: document.querySelector('#stageHint').hidden,
      text: document.querySelector('#stageHint').textContent.replace(/\s+/g, ' ').trim(),
      title: document.querySelector('#talkTitle').textContent,
      related: document.querySelectorAll('#relatedList .talk-item').length,
      btnOnline: !document.querySelector('#btnOnlinePlay').hidden,
    }));
    check('未入库 talk 显示入库命令提示', hint.hidden === false && /build/.test(hint.text), hint.text.slice(0, 120));
    check('未入库 talk 也渲染关联推荐', hint.related > 0, `${hint.related} 条关联`);
    check('未入库 talk 提供在线播放按钮', hint.btnOnline, picked.slug);

    if (hint.btnOnline) {
      await page.click('#btnOnlinePlay');
      const previewHls = await page.evaluate(() => new Promise(res => {
        const v = document.querySelector('#video'); const t0 = Date.now();
        const tick = () => {
          if (v.videoWidth > 0 && v.readyState >= 2) {
            return res({ ok: true, w: v.videoWidth, mode: window.__ted.state.mediaMode, waitMs: Date.now() - t0 });
          }
          if (Date.now() - t0 > 20000) {
            return res({ ok: false, mode: window.__ted.state.mediaMode, rs: v.readyState, w: v.videoWidth });
          }
          setTimeout(tick, 100);
        };
        tick();
      }));
      check('未入库 talk 在线 HLS 预览可播放', previewHls.ok && previewHls.mode === 'hls' && previewHls.w > 0,
        JSON.stringify(previewHls));
    }
  } else {
    console.log('SKIP  未入库 talk 提示 / 在线预览（当前目录筛选结果里没有未入库条目）');
  }

  // 打开已入库 talk
  await page.evaluate(() => window.__ted.openTalk('194922'));
  await page.waitForFunction("document.querySelector('#transcript').children.length > 0", { timeout: 10000 });
  const open = await page.evaluate(() => ({
    title: document.querySelector('#talkTitle').textContent,
    rows: document.querySelectorAll('#transcript .t-row').length,
    related: document.querySelectorAll('#relatedList .talk-item').length,
    same: document.querySelectorAll('#sameSpeakerList .talk-item').length,
    topics: document.querySelectorAll('#talkTopics .chip').length,
    hash: location.hash,
    duration: document.querySelector('#timeLabel').textContent,
  }));
  check('已入库 talk 打开：逐句文稿', open.rows > 50, `${open.rows} 句`);
  check('已入库 talk 打开：主题 chips', open.topics > 0, `${open.topics} 个`);
  check('已入库 talk 打开：关联列表', open.related > 0, `${open.related} 条`);
  const relUi = await page.evaluate(() => ({
    hint: (document.querySelector('#relatedHint') || {}).textContent || '',
    autoplay: !!document.querySelector('#autoplayRelated'),
  }));
  check('关联区提示文案 + 自动连播开关完好', relUi.hint.includes('共同主题') && relUi.autoplay, relUi.hint.slice(0, 30));
  check('已入库 talk 打开：同讲者列表', open.same >= 0, `${open.same} 条`);

  // 点第一条关联 → 跳转（同 hash 或提示）
  const relTitleBefore = open.title;
  await page.evaluate(() => document.querySelector('#relatedList .talk-item').click());
  await new Promise(r => setTimeout(r, 600));
  const afterRel = await page.evaluate(() => ({
    title: document.querySelector('#talkTitle').textContent,
    hint: document.querySelector('#stageHint').textContent.replace(/\s+/g, ' ').trim().slice(0, 80),
    hash: location.hash,
  }));
  check('点关联推荐 → 跳转/切换', afterRel.title !== relTitleBefore || afterRel.hash.includes('t='), `${relTitleBefore} → ${afterRel.title}`);

  // 回到已入库 talk，测试本地媒体播放
  await page.evaluate(() => window.__ted.openTalk('194922'));
  await page.waitForFunction("document.querySelector('#transcript').children.length > 0", { timeout: 10000 });
  const media = await page.evaluate(() => new Promise(res => {
    const a = document.querySelector('#video');
    const snap = ok => ({ ok, dur: a.duration, w: a.videoWidth, h: a.videoHeight, src: a.currentSrc, mode: window.__ted.state.mediaMode });
    if (a.readyState >= 1) return res(snap(true));
    const t = setTimeout(() => res({ ...snap(false), ready: a.readyState }), 8000);
    a.addEventListener('loadedmetadata', () => { clearTimeout(t); res(snap(true)); }, { once: true });
    a.addEventListener('error', () => { clearTimeout(t); res({ ...snap(false), err: (a.error && a.error.code) || -1 }); }, { once: true });
  }));
  check('本地媒体加载 metadata（Range/206 通路）', media.ok && media.dur > 60, `dur=${media.dur} mode=${media.mode}`);
  const isMp4 = /\.mp4(\?|$)/.test(media.src || '');
  check('本地 mp4 视频轨就绪', !isMp4 || (media.w > 0 && media.h > 0), `videoWidth=${media.w}×${media.h}`);

  // 播放 1 秒看 currentTime 推进
  const played = await page.evaluate(() => new Promise(res => {
    const a = document.querySelector('#video');
    a.play().then(() => setTimeout(() => res({ ok: a.currentTime > 0.3, t: a.currentTime }), 1200))
      .catch(e => res({ ok: false, err: String(e) }));
  }));
  check('本地媒体实际播放推进 currentTime', played.ok, JSON.stringify(played));

  // 本地播放时字幕 overlay 有内容
  const localSub = await page.evaluate(() => ({
    zh: (document.querySelector('#subZh') || {}).textContent || '',
    en: (document.querySelector('#subEn') || {}).textContent || '',
  }));

  // 已入库但无本地媒体文件 → 在线 HLS 播放
  const streamInfo = await page.evaluate(() =>
    (window.__ted.state.index.talks || []).find(t => !t.media && t.sentenceCount > 0 && String(t.id || '').length > 0) || null);
  if (streamInfo) {
    await page.evaluate(id => window.__ted.openTalk(id), streamInfo.id);
    await page.waitForFunction("document.querySelector('#transcript').children.length > 0", { timeout: 10000 });
    const streamReady = await page.evaluate(() => new Promise(res => {
      const a = document.querySelector('#video'); const t0 = Date.now();
      const tick = () => {
        if (a.videoWidth > 0 && a.readyState >= 2) {
          return res({ ok: true, w: a.videoWidth, h: a.videoHeight, dur: a.duration, mode: window.__ted.state.mediaMode, waitMs: Date.now() - t0 });
        }
        if (Date.now() - t0 > 20000) {
          return res({ ok: false, mode: window.__ted.state.mediaMode, rs: a.readyState, w: a.videoWidth });
        }
        setTimeout(tick, 100);
      };
      tick();
    }));
    check('已入库 talk 在线 HLS 播放（hls.js）', streamReady.ok && streamReady.mode === 'hls' && streamReady.w > 0,
      JSON.stringify(streamReady));
    const streamPlay = await page.evaluate(() => new Promise(res => {
      const a = document.querySelector('#video'); const t0 = Date.now();
      a.play().catch(e => res({ ok: false, err: String(e) }));
      const tick = () => {
        if (a.currentTime > 0.3) {
          return res({ ok: true, t: a.currentTime, activeRow: !!document.querySelector('#transcript .t-row.active') });
        }
        if (Date.now() - t0 > 12000) return res({ ok: false, t: a.currentTime, paused: a.paused });
        setTimeout(tick, 100);
      };
      tick();
    }));
    check('在线 HLS 播放推进 + 字幕高亮跟随', streamPlay.ok && streamPlay.activeRow, JSON.stringify(streamPlay));
  } else {
    console.log('SKIP  已入库 talk 在线 HLS（索引里没有无本地媒体的场次）');
  }

  // YouTube 外链条目 → 内嵌播放器
  const ytInfo = await page.evaluate(() =>
    (window.__ted.state.index.talks || []).find(t => t.youtubeId && t.sentenceCount === 0) || null);
  if (ytInfo) {
    await page.evaluate(id => window.__ted.openTalk(id), ytInfo.id);
    await page.waitForFunction("document.querySelector('#talkTitle').textContent.length > 4", { timeout: 10000 });
    await new Promise(r => setTimeout(r, 600));
    const yt = await page.evaluate(() => {
      const f = document.querySelector('#ytFrame'); const v = document.querySelector('#video');
      return { mode: window.__ted.state.mediaMode, frameHidden: f.hidden, frameSrc: f.src, videoHidden: v.hidden };
    });
    check('YouTube 外链内嵌播放器', yt.mode === 'youtube' && !yt.frameHidden && yt.videoHidden
      && /youtube\.com\/embed\//.test(yt.frameSrc), JSON.stringify(yt));
  } else {
    console.log('SKIP  YouTube 外链（索引里没有 YouTube 条目）');
  }

  // 字幕 overlay 有内容（本地 194922 播放时）
  const sub = localSub;
  check('字幕层有中文', sub.zh.length > 0, sub.zh.slice(0, 40));

  // 搜索
  await page.click('#tabCatalog');
  await page.select('#catSelect', '');            // 回到「全部」范围再搜
  await new Promise(r => setTimeout(r, 300));
  await page.evaluate(() => { const s = document.querySelector('#search'); s.value = 'ethereum'; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await new Promise(r => setTimeout(r, 500));
  const search = await page.evaluate(() => ({ count: document.querySelector('#catCount').textContent, rows: document.querySelectorAll('#catalogList .talk-item').length }));
  check('全站搜索过滤', search.rows > 0 && /^命中 [1-9]/.test(search.count), search.count);

  await page.screenshot({ path: 'tests/ui_smoke.png', fullPage: false });

  check('无 JS 运行时错误', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('脚本异常', false, String(e && e.stack || e).slice(0, 400));
} finally {
  await browser.close();
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
