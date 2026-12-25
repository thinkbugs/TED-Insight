(async () => {
  const report = (k, v) => fetch('/__smoke?' + encodeURIComponent(k + '=' + String(v))).catch(() => {});
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 20000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      try { const v = fn(); if (v) return v; } catch (e) {}
      await wait(250);
    }
    return null;
  };
  const jget = (path) => fetch(path, { cache: 'no-store' }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => ({})) }));
  const jpost = (path, body, method = 'POST') => fetch(path, {
    method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}),
  }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => ({})) }));
  try {
    await report('stage', 'start');
    await report('url', location.href);
    await report('vendor', navigator.vendor || '');
    const phase = localStorage.getItem('__smoke_phase') || '1';
    await report('phase', phase);

    // ---------- 后端模式与版本 ----------
    const health = await jget('api/health');
    await report('backend_ok', health.data.ok === true);
    await report('desktop', health.data.desktop === true);
    await report('app_version', health.data.appVersion || '');
    await report('data_version', health.data.dataVersion || '');
    await report('overlay', health.data.overlay === true);

    // ---------- 首页数据 ----------
    const homeReady = await waitFor(
      () => (document.body.innerText.includes('7,772') || document.body.innerText.includes('7772')) &&
            document.querySelectorAll('a[href^="#/talk/"]').length > 0,
      25000
    );
    await report('home_ready', !!homeReady);
    await report('home_talk_links', document.querySelectorAll('a[href^="#/talk/"]').length);
    const idx = await jget('data/index.json');
    await report('index_talks', (idx.data.talks || []).length);

    if (phase === '2') {
      // ================= 第二阶段：登录态持久化 + 设置页桌面更新卡片 =================
      const chip = await waitFor(() => {
        const t = (document.getElementById('profileChipName')?.textContent || '').trim();
        return t && t !== '登录 / 注册' ? t : null;
      }, 10000);
      await report('chip_name', chip || '');
      await report('login_persisted', !!chip && chip !== '静态浏览版');
      location.hash = '#/me?tab=settings';
      const card = await waitFor(() => document.querySelector('#desktopCard'), 12000);
      await report('desktop_card', !!card);
      if (card) {
        await report('dt_app_ver', (card.querySelector('#dtAppVer')?.textContent || '').trim());
        await report('dt_data_ver', (card.querySelector('#dtDataVer')?.textContent || '').trim());
        await report('dt_overlay', (card.querySelector('#dtOverlay')?.textContent || '').trim());
        const msg = card.querySelector('#dtMsg');
        card.querySelector('#btnDataCheck')?.click();
        await waitFor(() => {
          const t = (msg?.textContent || '').trim();
          return t && !t.includes('正在检查') ? t : null;
        }, 15000);
        await report('data_check_msg', (msg?.textContent || '').trim());
        const applyVisible = !(card.querySelector('#btnDataApply')?.hidden ?? true);
        await report('data_apply_visible', applyVisible);
        if (applyVisible) {
          // 有增量更新时自动点击应用（页面随后会 reload；外部验证 overlay 文件与数据）
          card.querySelector('#btnDataApply')?.click();
          await wait(150);
          await report('data_apply_clicked', '1');
          return;
        }
        card.querySelector('#btnAppCheck')?.click();
        await waitFor(() => {
          const t = (msg?.textContent || '').trim();
          return t && (t.includes('应用') || t.includes('发现新版本') || t.includes('失败')) && !t.includes('正在检查') ? t : null;
        }, 15000);
        await report('app_check_msg', (msg?.textContent || '').trim());
      }
      await report('done', '1');
      return;
    }

    // ================= 第一阶段：完整能力 + 详情播放 =================
    // 1) 账号：使用种子账号登录（验证自带 5 个测试账号 + Cookie 会话）
    const login = await jpost('api/auth/login', { email: 'lin.zhiyuan@ted-insight.test', password: 'Lin@2026Test' });
    await report('login_ok', login.data.ok === true);
    await report('login_user', (login.data.user || {}).name || '');
    const me = await jget('api/auth/me');
    await report('me_ok', me.data.ok === true);
    await report('me_email', (me.data.user || {}).email || '');
    const saveData = await jpost('api/user/data', { items: { settings: { titleLang: 'zh' }, notes: 'desktop-smoke-note' } });
    await report('userdata_save', saveData.data.ok === true);
    const loadData = await jget('api/user/data');
    await report('userdata_notes', ((loadData.data.data || {}).notes) || '');

    // 2) AI 全链路（需外部 Mock OpenAI 服务运行在 127.0.0.1:19080）
    const cfg = { baseUrl: 'http://127.0.0.1:19080/v1', apiKey: 'mock-key', model: 'mock-model' };
    const aiTest = await jpost('api/ai/test', { settings: cfg });
    await report('ai_test', aiTest.data.ok === true ? 'ok' : (aiTest.data.error || 'fail'));
    const aiInsight = await jpost('api/insight/66', { settings: cfg, force: true });
    await report('ai_insight_engine', (aiInsight.data.insight || {}).engine || aiInsight.data.warning || '');
    const aiSpeech = await jpost('api/speech', {
      topic: '如何讲好一个想法', audience: '工程师', durationMin: 3, tone: '激励',
      goal: '让听众记住一个观点', language: 'zh', settings: cfg,
    });
    await report('ai_speech_engine', (aiSpeech.data.speech || {}).engine || aiSpeech.data.warning || '');
    await report('ai_speech_title', (aiSpeech.data.speech || {}).title || '');
    const aiTrends = await jpost('api/trends/ai', { settings: cfg, force: true });
    await report('ai_trends_engine', (aiTrends.data.brief || {}).engine || aiTrends.data.warning || '');
    await report('ai_trends_headline', (aiTrends.data.brief || {}).headline || '');

    // 3) 内容数据增量更新检查 & 应用更新状态
    const upd = await jget('api/desktop/update/check?force=1');
    await report('data_update_ok', upd.data.ok === true);
    await report('data_update_available', upd.data.updateAvailable === true);
    await report('data_update_changes', upd.data.changes ?? '');
    await report('data_update_remote', (upd.data.remote || {}).version || upd.data.error || '');
    const appSt = await jget('api/desktop/app/status');
    await report('app_status_ok', appSt.data.ok === true);
    await report('app_status_ver', appSt.data.version || '');
    await report('app_update_state', (appSt.data.update || {}).state || '');

    // 4) HLS 能力 & 详情页（Ken Robinson · 66）
    const probe = document.createElement('video');
    await report('canPlayHls', probe.canPlayType('application/vnd.apple.mpegurl'));
    await report('hls_js_supported', !!(window.Hls && window.Hls.isSupported()));
    location.hash = '#/talk/66';
    const video = await waitFor(() => document.querySelector('#video'), 15000);
    await report('detail_video_el', !!video);
    await report('detail_title', (document.querySelector('.talk-title-main')?.textContent || '').trim().slice(0, 60));
    const subBefore = await waitFor(() => (document.querySelector('#subZh')?.textContent || '').trim(), 12000);
    await report('subtitle_text', subBefore ? subBefore.slice(0, 50) : '');
    if (video) {
      video.muted = true;
      let playRes = '';
      try { await video.play(); playRes = 'ok'; } catch (e) { playRes = 'err:' + e.name + ':' + e.message; }
      await report('play_call', playRes);
      await wait(6000);
      await report('video_readyState', video.readyState);
      await report('video_currentTime', Number(video.currentTime || 0).toFixed(2));
      await report('video_source', (video.currentSrc || video.src || '').slice(0, 90));
      await report('video_error', video.error ? (video.error.code + ':' + video.error.message) : 'none');
      const subAfter = (document.querySelector('#subZh')?.textContent || '').trim();
      await report('subtitle_after', subAfter.slice(0, 50));
    }
    await report('media_pill', (document.querySelector('#mediaPill')?.textContent || '').trim());

    // 5) localStorage 持久化标记（供下次启动验证/续播）
    const prev = localStorage.getItem('__smoke_persist');
    await report('persist_prev', prev || 'none');
    localStorage.setItem('__smoke_persist', String(Date.now()));
    await report('persist_set', localStorage.getItem('__smoke_persist'));
    localStorage.setItem('__smoke_phase', '2');
    await report('done', '1');
  } catch (e) {
    await report('smoke_error', (e && (e.stack || e.message)) || String(e));
    await report('done', '1');
  }
})();
