import {
  state, esc, fmtCount, applyLanguage, toast, hasAIKey,
} from '../store.js';
import { icon, talkCard, sectionHead } from '../ui.js';
import { fetchTrendsAI, backendAvailable } from '../api.js';
import { openSettingsDialog } from '../dialog.js';

function localBrief(trends) {
  return {
    engine: 'local', engineLabel: '本地趋势统计', model: '',
    headline: 'TED 内容趋势速览',
    summary: '基于全站演讲的主题分布与近两年新演讲占比计算。配置 AI Key 后可生成跨主题的趋势研判与学习机会分析。',
    signals: (trends.insights || []).map((x) => ({ title: x.title, detail: x.text, topic: x.topic || '' })),
    outlook: 'AI 与科技议题占比持续提升，同时公众对心理、关系与社会影响的关注同步上升；建议把「技术理解 × 人文视角」作为长期学习组合。',
  };
}

function briefHtml(b) {
  return `<div class="ai-brief-head">
      <div>
        <div class="eyebrow">AI Trend Brief · 趋势研判</div>
        <h3 style="margin-top:6px">${esc(b.headline || '')}</h3>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <span class="badge ${b.engine === 'ai' ? 'ai' : 'local'}">${icon('sparkles')} ${esc(b.engineLabel || '本地统计')}${b.model ? ` · ${esc(b.model)}` : ''}</span>
        <button class="btn sm ${b.engine === 'ai' ? 'ghost' : 'accent'}" type="button" id="btnTrendsAI">${icon('sparkles')} ${b.engine === 'ai' ? '重新生成' : '生成 AI 趋势简报'}</button>
      </div>
    </div>
    <p class="summary">${esc(b.summary || '')}</p>
    <div class="ai-signals">
      ${(b.signals || []).map((s) => `<div class="ai-signal"><b>${esc(s.title || '')}</b><p>${esc(s.detail || '')}</p>${s.topic ? `<a class="section-link" style="margin-top:6px;display:inline-flex" href="#/discover?topic=${encodeURIComponent(s.topic)}">探索主题 ${icon('arrowRight')}</a>` : ''}</div>`).join('')}
    </div>
    ${b.outlook ? `<div class="ai-outlook"><b>展望与学习建议：</b>${esc(b.outlook)}</div>` : ''}`;
}

export async function renderTrends(root) {
  const t = state.trends;
  if (!t) {
    root.innerHTML = '<div class="container"><div class="empty-state"><h3>趋势数据未生成</h3><p>请先运行 <code>python3 -m pipeline.cli site-build</code></p></div></div>';
    return;
  }
  const s = t.stats || {};
  const rising = t.rising || [];
  const maxMom = Math.max(1, ...rising.map((r) => r.momentum || 1));
  const cats = (t.categories || []).slice(0, 10);
  const maxCat = Math.max(1, ...cats.map((c) => c.count || 1));
  const years = t.yearly || [];
  const maxYear = Math.max(1, ...years.map((y) => y.count || 1));
  const topics = (t.topics || []).slice(0, 30);
  const speakers = (t.speakers || []).slice(0, 12);
  let brief = localBrief(t);

  root.innerHTML = `<div class="view">
    <div class="container">
      <div class="trend-hero">
        <div class="eyebrow">Trends & Signals · 趋势洞察</div>
        <h1>想法正在往哪里流动</h1>
        <p>基于全站 ${fmtCount(s.talks)} 场演讲的主题分布、发布时间与语言覆盖，观察哪些议题正在加速，以及它们对英语学习、演讲表达与思考方式的启示。</p>
        <div class="stat-tiles">
          <div class="stat-tile"><b>${fmtCount(s.talks)}</b><span>场演讲</span></div>
          <div class="stat-tile"><b>${fmtCount(s.topics)}</b><span>个主题</span></div>
          <div class="stat-tile"><b>${s.categories}</b><span>大分类</span></div>
          <div class="stat-tile"><b>${fmtCount(s.withChinese)}</b><span>场带中文</span></div>
          <div class="stat-tile"><b>${fmtCount(s.hours)}<small style="font-size:11px;color:var(--muted)"> h</small></b><span>累计时长</span></div>
        </div>
      </div>

      <div class="trend-section trend-two-col">
        <div>
          <div class="section-head"><div><h2>关键信号</h2><div class="sub">从数据自动提取的 ${(t.insights || []).length} 条观察</div></div></div>
          <div class="insight-list">
            ${(t.insights || []).map((x, i) => `<div class="insight-card">
              <span class="num">0${i + 1}</span>
              <div><h4>${esc(x.title)}</h4><p>${esc(x.text)}</p>
              ${x.topic ? `<a class="section-link" style="margin-top:6px;display:inline-flex" href="#/discover?topic=${encodeURIComponent(x.topic)}">查看相关演讲 ${icon('arrowRight')}</a>` : ''}</div>
            </div>`).join('')}
          </div>
        </div>
        <div class="ai-brief" id="aiBrief">${briefHtml(brief)}</div>
      </div>

      <div class="trend-section">
        ${sectionHead('升温最快的主题', '近两年新演讲占比相对历史平均的倍数（热度 ×）', '#/discover')}
        <div class="rising-rank">
          ${rising.map((r, i) => `<a class="rising-row" href="#/discover?topic=${encodeURIComponent(r.slug)}">
            <span class="rising-rank-num">${String(i + 1).padStart(2, '0')}</span>
            <span class="rising-name"><b>${esc(r.nameZh)}</b><span>${esc(r.name)}</span></span>
            <span class="rising-bar-wrap">
              <span class="rising-bar"><i style="width:${Math.min(100, Math.round((r.momentum / maxMom) * 100))}%"></i></span>
              <small>近两年占比 ${r.recentShare}% · 历史均值 ${r.overallShare}% · 共 ${r.total} 场</small>
            </span>
            <span class="rising-mom"><b>×${r.momentum}</b><span>热度倍数</span></span>
          </a>`).join('')}
        </div>
      </div>

      <div class="trend-section trend-two-col">
        <div>
          ${sectionHead('分类版图', '20 个主分类的演讲数量分布', '#/discover')}
          <div class="bar-list">
            ${cats.map((c) => `<a class="bar-row" href="#/discover?category=${encodeURIComponent(c.slug)}">
              <span class="bar-label">${esc(c.nameZh)} <span class="muted tiny">${esc(c.name)}</span></span>
              <span class="bar-track"><i style="width:${Math.round((c.count / maxCat) * 100)}%"></i></span>
              <span class="bar-val">${fmtCount(c.count)}</span>
            </a>`).join('')}
          </div>
        </div>
        <div>
          ${sectionHead('发布时间分布', '演讲发布年份统计', '')}
          <div class="panel-card" style="padding:18px 16px 10px">
            <div class="year-chart">
              ${years.map((y) => `<div class="year-col" title="${y.year} 年 · ${y.count} 场">
                <div class="y-bar" data-count="${y.count}" style="height:${Math.max(2, Math.round((y.count / maxYear) * 100))}%"></div>
                <span>${String(y.year).slice(2)}</span>
              </div>`).join('')}
            </div>
          </div>
        </div>
      </div>

      <div class="trend-section">
        ${sectionHead('主题热度地图', '点击任意主题直达相关演讲', '#/discover')}
        <div class="topic-cloud">
          ${topics.map((tp, i) => `<a href="#/discover?topic=${encodeURIComponent(tp.slug)}" style="font-size:${Math.max(11.5, 15 - i * 0.12)}px"><b>${esc(tp.nameZh)}</b><span>${fmtCount(tp.count)}</span></a>`).join('')}
        </div>
      </div>

      <div class="trend-section trend-two-col">
        <div>
          ${sectionHead('高频讲者', '按入库演讲数量排序', '#/discover')}
          <div class="speaker-grid">
            ${speakers.map((sp) => `<a class="speaker-row-item" href="#/discover?speaker=${encodeURIComponent(sp.name)}">
              <span class="avatar">${esc((sp.name || 'T').slice(0, 1))}</span>
              <span><b>${esc(sp.name)}</b><span>${sp.count} 场演讲</span></span>
            </a>`).join('')}
          </div>
        </div>
        <div>
          ${sectionHead('趋势阅读方式', '如何把趋势洞察转化为行动', '')}
          <div class="insight-list">
            <div class="insight-card"><span class="num">A</span><div><h4>选定 1 个升温主题</h4><p>从上方主题地图挑一个与你的领域相关的主题，建立持续追踪清单。</p></div></div>
            <div class="insight-card"><span class="num">B</span><div><h4>拆解 2 场代表演讲</h4><p>进入详情页看核心观点、思维链路与演讲模型，把内容结构与表达结构分开吸收。</p></div></div>
            <div class="insight-card"><span class="num">C</span><div><h4>用演讲工坊输出 1 篇</h4><p>选择一个模型作为骨架，就同一主题写 5 分钟演讲稿，完成从输入到输出。</p></div></div>
          </div>
        </div>
      </div>

      <div class="trend-section">
        ${sectionHead('近期值得关注的新演讲', '最近发布且带完整中文字幕的演讲', '#/discover?zh=1')}
        <div class="grid-cards" style="padding-top:4px">${(t.recent || []).map((x) => talkCard(x)).join('')}</div>
      </div>
    </div>
  </div>`;

  applyLanguage(root);

  const briefEl = root.querySelector('#aiBrief');
  const bindBrief = () => {
    const btn = briefEl.querySelector('#btnTrendsAI');
    if (btn) btn.addEventListener('click', async () => {
      if (!backendAvailable()) {
        toast('当前为静态浏览版：已展示本地趋势统计；AI 趋势研判请在本地完整服务使用', 3200);
        return;
      }
      if (!hasAIKey()) {
        openSettingsDialog();
        toast('先配置 AI Key 后可生成趋势研判（无 Key 时展示本地统计）', 3000);
        return;
      }
      btn.disabled = true;
      btn.innerHTML = `${icon('sparkles')} AI 研判生成中…`;
      try {
        const res = await fetchTrendsAI(true);
        brief = res.brief || brief;
        briefEl.innerHTML = briefHtml(brief);
        if (res.warning) toast(res.warning, 4000);
        else toast('AI 趋势简报已生成', 2000);
        applyLanguage(root);
        bindBrief();
      } catch (e) {
        toast(`生成失败：${e.message}`, 3200);
        btn.disabled = false;
        btn.innerHTML = `${icon('sparkles')} 重新生成`;
      }
    });
  };
  bindBrief();
  window.scrollTo(0, 0);
}
