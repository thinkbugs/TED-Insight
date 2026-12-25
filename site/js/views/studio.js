import {
  state, esc, titleText, fmtDuration, user, applyLanguage, toast, hasAIKey, timeAgo,
} from '../store.js';
import { icon, staticNotice } from '../ui.js';
import { fetchInsight, generateSpeech, backendAvailable } from '../api.js';
import { openSettingsDialog } from '../dialog.js';

const DURATIONS = [3, 5, 8, 12, 18];
const TONES = ['激励', '理性', '故事', '专业', '温和'];

function speechDocHtml(sp) {
  if (!sp) return '';
  const isAI = sp.engine === 'ai';
  const sections = (sp.body || []).map((b) => `<div class="speech-section">
      <h3>${esc(b.heading || '')}</h3>
      <div class="sp-content">${esc(b.content || '')}</div>
      ${b.tips ? `<div class="sp-tips">表达提示：${esc(b.tips)}</div>` : ''}
    </div>`).join('');
  const tips = (sp.deliveryTips || []).map((x) => `<li>${esc(x)}</li>`).join('');
  const devices = (sp.rhetoricalDevices || []).map((d) => `<span class="chip small"><b>${esc(d.name || '')}</b>${d.usage ? ` · ${esc(d.usage)}` : ''}</span>`).join('');
  return `<div class="speech-doc ${isAI ? 'is-ai' : ''}" id="speechDoc">
    <div class="speech-meta">
      <span class="badge ${isAI ? 'ai' : 'local'}">${icon('sparkles')} ${esc(sp.engineLabel || (isAI ? 'AI 演讲稿' : '本地结构模板'))}${sp.model ? ` · ${esc(sp.model)}` : ''}</span>
      <span class="badge">${esc(sp.speechModelName || '经典 TED 结构')}</span>
      <span class="badge">${esc(String(sp.durationMin || ''))} 分钟</span>
      ${sp.charCount ? `<span class="badge">${esc(String(sp.charCount))} 字符</span>` : ''}
      ${sp.referenceTalk ? `<span class="badge accent">参考：${esc(String(sp.referenceTalk).slice(0, 26))}</span>` : ''}
    </div>
    <h2>${esc(sp.title || '')}</h2>
    <div class="speech-meta">
      <span class="muted small">受众：${esc(sp.audience || '')} · 语调：${esc(sp.tone || '')} · ${esc(sp.minutesNote || '')}</span>
    </div>
    <div class="speech-section"><h3>开场 · Opening</h3><div class="sp-content">${esc(sp.opening || '')}</div></div>
    ${sections}
    <div class="speech-section"><h3>收束 · Closing</h3><div class="sp-content">${esc(sp.closing || '')}</div></div>
    ${tips ? `<div class="speech-section"><h3>演讲提示 · Delivery Tips</h3><ul class="layer-points">${tips}</ul></div>` : ''}
    ${devices ? `<div class="speech-section"><h3>修辞与技巧</h3><div class="chips-row">${devices}</div></div>` : ''}
    <div class="speech-actions">
      <button class="btn primary" type="button" id="btnSaveDraft">${icon('book')} 保存到我的演讲稿</button>
      <button class="btn ghost" type="button" id="btnCopyMd">${icon('copy')} 复制 Markdown</button>
      <button class="btn ghost" type="button" id="btnDownloadMd">${icon('download')} 下载 .md</button>
      <button class="btn ghost" type="button" id="btnNewSpeech">${icon('plus')} 新建一篇</button>
    </div>
  </div>`;
}

export async function renderStudio(root, params = {}) {
  if (!backendAvailable()) {
    root.innerHTML = staticNotice('演讲工坊',
      '演讲工坊依赖本地服务的 AI 代理与演讲稿生成接口，在 GitHub Pages 静态浏览版中暂不可用。',
      ['静态浏览版可完整使用：首页、发现搜索、详情页核心观点 / 认知架构 / 思维链路 / 演讲模型 / 深度分析 / 逐句精读 / 相关推荐。',
       '如需生成演讲稿与 AI 深度解析，请在本地运行 python3 -m pipeline.cli serve 使用完整服务。',
       '你也可以直接调用 data/talks/{id}.json 中的 insight.speechModel 获取每场演讲的可复用演讲模型。']);
    window.scrollTo(0, 0);
    return;
  }
  let refId = params.ref ? String(params.ref) : '';
  let refInsight = null;
  let refTalk = refId ? (state.byId.get(refId) || state.talks.find((t) => t.slug === refId)) : null;
  if (refTalk) refId = String(refTalk.id);
  let currentSpeech = null;
  let editingDraftId = null;
  let durationMin = 5;
  let tone = '激励';
  let language = 'zh';
  let busy = false;

  // 可选参考演讲模型来源
  const classicItems = state.home?.collections?.find((c) => c.key === 'classics')?.items || state.home?.hero || [];
  const refOptions = [];
  const seen = new Set();
  if (refTalk) { refOptions.push({ id: String(refTalk.id), talk: refTalk }); seen.add(String(refTalk.id)); }
  for (const t of classicItems) {
    if (!seen.has(String(t.id))) { seen.add(String(t.id)); refOptions.push({ id: String(t.id), talk: t }); }
  }

  root.innerHTML = `<div class="view">
    <div class="container">
      <div class="page-head">
        <div class="eyebrow">Speech Studio · 演讲工坊</div>
        <h1>让想法拥有结构</h1>
        <p>选定一场 TED 演讲的模型作为骨架，输入主题与受众，生成可逐字讲演的演讲稿；也可以从零开始，用经典 TED 结构完成第一篇。</p>
      </div>
      <div class="studio-grid">
        <div class="panel sticky" id="studioForm">
          <div>
            <div class="eyebrow">Brief · 创作简报</div>
            <div class="muted small" style="margin-top:4px">先想清楚：讲给谁、听完带走什么。</div>
          </div>
          <label class="field">主题 / 核心想法 *
            <input id="stTopic" type="text" placeholder="例如：AI 时代，我们更需要深度思考" autocomplete="off">
          </label>
          <label class="field">目标（希望听众带走什么）
            <input id="stGoal" type="text" placeholder="例如：理解一个反常识观点，并愿意尝试一个小行动" autocomplete="off">
          </label>
          <div class="form-grid">
            <label class="field">受众
              <input id="stAudience" type="text" value="对主题好奇的普通听众" autocomplete="off">
            </label>
            <label class="field">语言
              <select id="stLang"><option value="zh">简体中文</option><option value="en">English</option></select>
            </label>
          </div>
          <div class="field">目标时长
            <div class="chip-group" id="stDuration">
              ${DURATIONS.map((d) => `<button class="chip${d === durationMin ? ' on' : ''}" type="button" data-dur="${d}">${d} 分钟</button>`).join('')}
            </div>
          </div>
          <div class="field">语调
            <div class="chip-group" id="stTone">
              ${TONES.map((t) => `<button class="chip${t === tone ? ' on' : ''}" type="button" data-tone="${t}">${esc(t)}</button>`).join('')}
            </div>
          </div>
          <label class="field">参考演讲模型（可选）
            <select id="stRef">
              <option value="">经典 TED 结构（钩子 → 问题 → 主张 → 证据 → 转折 → 行动）</option>
              ${refOptions.map((o) => `<option value="${esc(o.id)}"${o.id === refId ? ' selected' : ''}>${esc(titleText(o.talk))} · ${esc(o.talk.speaker || '')}</option>`).join('')}
            </select>
          </label>
          <div id="refModelBox"></div>
          <button class="btn accent lg" type="button" id="btnGenSpeech">${icon('sparkles')} 生成演讲稿</button>
          <div class="muted small" id="studioHint">${hasAIKey()
            ? '已配置 AI Key：将调用 AI 生成完整演讲稿（含逐字稿）。'
            : '未配置 AI Key：将使用本地 TED 结构模板生成可填写的完整骨架；配置 Key 后可生成逐字稿。'}</div>
        </div>
        <div>
          <div id="speechOut">
            <div class="empty-box" style="padding:70px 24px">
              <div style="font-size:34px;margin-bottom:10px">🎙</div>
              <b style="color:var(--fg);font-size:16px">你的演讲稿将出现在这里</b><br>
              在左侧填写主题、受众与时长，选择一个演讲模型作为骨架，然后点击「生成演讲稿」。
            </div>
          </div>
          <div id="draftSection" style="margin-top:18px"></div>
        </div>
      </div>
    </div>
  </div>`;

  const topicEl = root.querySelector('#stTopic');
  const goalEl = root.querySelector('#stGoal');
  const audienceEl = root.querySelector('#stAudience');
  const langEl = root.querySelector('#stLang');
  const refSel = root.querySelector('#stRef');
  const refBox = root.querySelector('#refModelBox');
  const outEl = root.querySelector('#speechOut');
  const draftEl = root.querySelector('#draftSection');
  const genBtn = root.querySelector('#btnGenSpeech');
  const hintEl = root.querySelector('#studioHint');

  async function loadRef(id) {
    refId = id || '';
    refInsight = null;
    refTalk = refId ? (state.byId.get(refId) || state.talks.find((t) => t.slug === refId)) : null;
    if (!refId) { paintRefBox(); return; }
    paintRefBox('加载模型…');
    try {
      refInsight = await fetchInsight(refId);
    } catch { refInsight = null; }
    paintRefBox();
  }
  function paintRefBox(loading = '') {
    if (!refId) {
      refBox.innerHTML = '<div class="ref-model-box" style="background:rgba(255,255,255,.04);border-color:var(--line);color:var(--muted)">不使用特定演讲模型：采用经典 TED 六段结构（钩子 → 问题 → 概念 → 证据 → 转折 → 行动）。</div>';
      return;
    }
    if (loading) { refBox.innerHTML = `<div class="ref-model-box">${esc(loading)}</div>`; return; }
    const sm = refInsight?.speechModel || {};
    const steps = (sm.structure || []).slice(0, 6).map((s) => s.step).filter(Boolean).join(' → ');
    refBox.innerHTML = `<div class="ref-model-box">
      <b>参考演讲：</b>${esc(refTalk ? titleText(refTalk) : refId)}<br>
      <b>模型：</b>${esc(sm.title || '经典结构')}<br>
      ${steps ? `<b>结构：</b>${esc(steps)}<br>` : ''}
      <b>修辞：</b>${esc((sm.rhetoric || []).map((r) => r.name).join(' / ') || '—')}
      ${refInsight?.engine ? `<br><span class="tiny" style="opacity:.7">解析来源：${esc(refInsight.engineLabel || refInsight.engine)}</span>` : ''}
    </div>`;
  }

  root.querySelector('#stDuration').addEventListener('click', (e) => {
    const b = e.target.closest('[data-dur]');
    if (!b) return;
    durationMin = Number(b.dataset.dur);
    root.querySelectorAll('#stDuration .chip').forEach((c) => c.classList.toggle('on', Number(c.dataset.dur) === durationMin));
  });
  root.querySelector('#stTone').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tone]');
    if (!b) return;
    tone = b.dataset.tone;
    root.querySelectorAll('#stTone .chip').forEach((c) => c.classList.toggle('on', c.dataset.tone === tone));
  });
  langEl.addEventListener('change', () => { language = langEl.value; });
  refSel.addEventListener('change', () => loadRef(refSel.value));

  function paintDrafts() {
    const drafts = state.drafts || [];
    if (!drafts.length) {
      draftEl.innerHTML = `<div class="panel">
        <div class="section-head" style="margin-bottom:0"><div><h2 style="font-size:17px">我的演讲稿</h2><div class="sub">生成后点击「保存到我的演讲稿」，随时回来修改与复用</div></div></div>
        <div class="empty-box">还没有保存的演讲稿</div>
      </div>`;
      return;
    }
    draftEl.innerHTML = `<div class="panel">
      <div class="section-head" style="margin-bottom:4px"><div><h2 style="font-size:17px">我的演讲稿</h2><div class="sub">共 ${drafts.length} 篇 · 本地保存</div></div></div>
      <div class="kv-list">
        ${drafts.map((d) => `<div class="draft-item">
          <div class="d-main">
            <b>${esc(d.title || d.topic || '未命名演讲稿')}</b>
            <span>${esc(d.topic || '')} · ${esc(String(d.durationMin || ''))} 分钟 · ${esc(d.language === 'en' ? 'English' : '中文')} · ${esc(timeAgo(d.updatedAt || d.createdAt))}</span>
          </div>
          <button class="btn sm ghost" type="button" data-open-draft="${esc(d.id)}">打开</button>
          <button class="btn sm ghost" type="button" data-del-draft="${esc(d.id)}">${icon('trash')}</button>
        </div>`).join('')}
      </div>
    </div>`;
  }

  function paintSpeech(warning = '') {
    if (!currentSpeech) { outEl.innerHTML = ''; return; }
    outEl.innerHTML = `${warning ? `<div class="warn-box" style="margin-bottom:12px">${esc(warning)}</div>` : ''}${speechDocHtml(currentSpeech)}`;
    outEl.querySelector('#btnSaveDraft')?.addEventListener('click', () => {
      const rec = user.saveDraft({
        id: editingDraftId || undefined,
        title: currentSpeech.title,
        topic: topicEl.value.trim(),
        goal: goalEl.value.trim(),
        audience: audienceEl.value.trim(),
        durationMin,
        tone,
        language,
        referenceId: refId,
        engine: currentSpeech.engine,
        speech: currentSpeech,
      });
      editingDraftId = rec.id;
      paintDrafts();
      toast('已保存到「我的演讲稿」', 1800);
    });
    outEl.querySelector('#btnCopyMd')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(currentSpeech.markdown || '').then(() => toast('已复制 Markdown 文稿', 1800), () => toast('复制失败', 1800));
    });
    outEl.querySelector('#btnDownloadMd')?.addEventListener('click', () => {
      const blob = new Blob([currentSpeech.markdown || ''], { type: 'text/markdown;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${(currentSpeech.title || 'speech').replace(/[\\/:*?"<>|]/g, '_')}.md`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast('已下载 Markdown 文件', 1600);
    });
    outEl.querySelector('#btnNewSpeech')?.addEventListener('click', () => {
      editingDraftId = null;
      currentSpeech = null;
      outEl.innerHTML = '<div class="empty-box" style="padding:70px 24px">开始一篇新演讲稿：填写左侧简报后点击「生成演讲稿」。</div>';
      topicEl.focus();
    });
  }

  draftEl.addEventListener('click', (e) => {
    const open = e.target.closest('[data-open-draft]');
    if (open) {
      const d = state.drafts.find((x) => x.id === open.dataset.openDraft);
      if (!d) return;
      editingDraftId = d.id;
      currentSpeech = d.speech;
      if (d.topic && !topicEl.value) topicEl.value = d.topic;
      if (d.goal && !goalEl.value) goalEl.value = d.goal;
      if (d.audience) audienceEl.value = d.audience;
      if (d.durationMin) durationMin = Number(d.durationMin);
      if (d.tone) tone = d.tone;
      if (d.language) { language = d.language; langEl.value = d.language; }
      paintSpeech();
      outEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const del = e.target.closest('[data-del-draft]');
    if (del) {
      if (!window.confirm('删除这篇演讲稿？此操作不可撤销。')) return;
      user.deleteDraft(del.dataset.delDraft);
      if (editingDraftId === del.dataset.delDraft) editingDraftId = null;
      paintDrafts();
      toast('已删除', 1400);
    }
  });

  genBtn.addEventListener('click', async () => {
    const topic = topicEl.value.trim();
    if (!topic) { topicEl.focus(); toast('请先填写演讲主题', 2000); return; }
    if (busy) return;
    busy = true;
    genBtn.disabled = true;
    genBtn.innerHTML = `${icon('sparkles')} 生成中…`;
    try {
      const payload = {
        topic, goal: goalEl.value.trim(), audience: audienceEl.value.trim(),
        durationMin, tone, language, referenceId: refId || '',
      };
      const res = await generateSpeech(payload);
      currentSpeech = res.speech;
      if (!editingDraftId) editingDraftId = null;
      paintSpeech(res.warning || '');
      if (res.warning) toast(res.warning, 3600);
      else toast(res.speech?.engine === 'ai' ? 'AI 演讲稿已生成' : '结构模板稿已生成', 1800);
      if (window.innerWidth < 1100) outEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      toast(`生成失败：${e.message}`, 3600);
    } finally {
      busy = false;
      genBtn.disabled = false;
      genBtn.innerHTML = `${icon('sparkles')} 生成演讲稿`;
    }
  });

  paintRefBox();
  if (refId) loadRef(refId);
  paintDrafts();
  applyLanguage(root);
  window.scrollTo(0, 0);
}
