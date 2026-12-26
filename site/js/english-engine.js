/* 英语工坊本地分析引擎：把一场 TED 讲稿拆成词汇、搭配、句式、语篇结构与思维/价值表达桥。
   纯前端确定性计算，离线与 GitHub Pages 静态浏览版均可使用；不依赖 AI。 */

const STOP = new Set(`a an the and or but if then than that this these those of in on at to for from by with as is are was were be been being am do does did done have has had having i you he she it we they me him her us them my your his its our their mine yours ours theirs who whom whose which what when where why how not no nor so too very can could will would shall should may might must about into over after before under between out up down off again further once all any both each few more most other some such only own same just also there here up when while because through during without within across against among around toward towards upon per via etc said says say saying it's she's he's that's there's i'm we're you're they're don't doesn't didn't can't won't isn't aren't wasn't weren't haven't hasn't hadn't wouldn't couldn't shouldn't went gone one ones thing things way ways lot lots get got getting really actually maybe okay yes yeah oh well`.split(/\s+/));

const CATEGORY_WORDS = {
  academic: new Set(('idea ideas reason evidence research study studies system systems structure culture society economy economic education technology government policy policies science data result results problem problems solution solutions perspective perspectives experience experiences knowledge information power freedom justice value values model models process processes principle principles theory theories argument arguments conclusion conclusions context identity community communities environment environments analysis approach method factor impact issue issues concept concepts framework insight insights meaning purpose responsibility challenge opportunities opportunity').split(/\s+/)),
  speech: new Set(('story stories question questions answer answers listen imagine remember believe explain tell show think understand speak voice message audience example examples lesson lessons truth point points vision hope future change changes start begin share listen talking talk speak saying said claim argue argue suggest note remind promise admit realize realized realize recognize describe connect inspire inspire inspire invite ask allow learn teach mean means word words language sentence sentences communicate expression expressions narrative').split(/\s+/)),
  value: new Set(('love fear courage trust care hope dream passion kindness empathy compassion happiness joy meaning purpose integrity respect dignity fairness equality freedom responsibility commitment resilience vulnerability shame guilt gratitude humility patience generosity sacrifice belonging connection relationships family friendship truth beauty wonder curiosity confidence humility wisdom courage faith').split(/\s+/)),
  action: new Set(('make build create change learn teach help give take find keep try work live lead grow share write read speak listen solve start stop move push pull open close show tell bring carry choose decide act commit practice protect support challenge question explore discover imagine design invent transform improve accept embrace face fight win lose rise fall build create shape drive fuel spark unlock empower enable inspire encourage invite demand fight defend stand walk run jump reach touch feel look watch see hear know remember forget forgive thank welcome invite join unite gather stand rise shine spread grow thrive survive adapt evolve').split(/\s+/)),
  narrative: new Set(('story stories child children kid kids mother father parent parents family friend friends people person life lives world time times place places home school schools teacher teachers student students country countries city cities village town community communities river water sky earth night morning day days year years moment moments journey road path door window room house house book books letter letters picture pictures memory memories dream dreams voice silence sound music song light shadow fire rain snow ocean mountain tree trees flower flowers bird birds animal animals human humans').split(/\s+/)),
};
const CATEGORY_META = {
  academic: ['academic', '学术/抽象'],
  speech: ['speech', '演讲/表达'],
  value: ['value', '价值/情感'],
  action: ['action', '行动/动词'],
  narrative: ['narrative', '叙事/具象'],
  core: ['core', '核心词'],
};

const NO_AFFIX = new Set(('laughter water mother father brother sister daughter number matter other another later better never ever after under over power flower tower river whether together rather either neither however whatever whenever wherever teacher theater centre center people simple single little gentle able table apple bottle candle').split(/\s+/));

const SUFFIXES = [
  ['ization', '名词后缀 · 过程/化'], ['ation', '名词后缀 · 行为/结果'], ['ition', '名词后缀 · 行为/结果'],
  ['sion', '名词后缀 · 状态/结果'], ['tion', '名词后缀 · 行为/结果'], ['ment', '名词后缀 · 行为/结果'],
  ['ness', '名词后缀 · 性质/状态'], ['ity', '名词后缀 · 性质'], ['ship', '名词后缀 · 身份/关系'],
  ['able', '形容词后缀 · 可…的'], ['ible', '形容词后缀 · 可…的'], ['ous', '形容词后缀 · 具有…的'],
  ['ious', '形容词后缀 · 具有…的'], ['ive', '形容词后缀 · 有…倾向的'], ['ful', '形容词后缀 · 充满…的'],
  ['less', '形容词后缀 · 无…的'], ['ize', '动词后缀 · 使…'], ['ise', '动词后缀 · 使…'],
  ['ify', '动词后缀 · 使…'], ['ist', '名词后缀 · 从事…的人'], ['ism', '名词后缀 · 主义/现象'],
  ['ical', '形容词后缀 · …的'], ['ing', '分词/动名词后缀'], ['ly', '副词后缀 · …地'],
  ['er', '名词后缀 · 做…的人/物'], ['or', '名词后缀 · 做…的人/物'], ['al', '形容词后缀 · 与…相关'],
  ['ic', '形容词后缀 · …的'],
];
const PREFIXES = [
  ['inter', '相互/之间'], ['super', '超级/之上'], ['trans', '跨越/转换'], ['under', '在下/不足'],
  ['over', '过度/在上'], ['anti', '反对'], ['auto', '自动/自我'], ['multi', '多'],
  ['pre', '预先'], ['pro', '向前/支持'], ['mis', '错误'], ['dis', '否定/分离'],
  ['un', '否定'], ['re', '再次/向后'], ['im', '否定/向内'], ['in', '否定/向内'],
  ['ir', '否定'], ['il', '否定'], ['sub', '在下/次级'], ['co', '共同'],
  ['de', '去除/向下'], ['ex', '向外/前任'], ['en', '使…'], ['em', '使…'],
];

const PATTERNS = [
  { key: 'not-but', label: '不是…而是…', mode: 'contrast', cn: '先立后破，制造反差与张力', template: 'It is not about …, it is about …', re: /\bnot\s+(?:just\s+|only\s+)?[^.!?]{2,60}?\bbut\s+[^.!?]{2,70}/i },
  { key: 'not-only', label: '不仅…而且…', mode: 'addition', cn: '递进叠加，强化观点', template: 'Not only …, but also …', re: /\bnot only\b[^.!?]{2,70}?\b(?:but\s+also|but)\b[^.!?]{2,70}/i },
  { key: 'what-if', label: 'What if 设问', mode: 'question', cn: '用假设式提问打开想象空间', template: 'What if we …?', re: /\bwhat\s+if\b[^?]{2,90}\?/i },
  { key: 'the-more', label: 'The more… the more…', mode: 'gradient', cn: '越…越…，呈现递进关系', template: 'The more we …, the more we …', re: /\bthe\s+more\b[^.!?]{2,50}\bthe\s+(?:more|less)\b[^.!?]{2,60}/i },
  { key: 'problem-is', label: 'The problem/truth is…', mode: 'definition', cn: '直接命名问题或真相，快速聚焦', template: 'The real problem / truth is …', re: /\bthe\s+(?:real\s+)?(?:problem|truth|reason|key|danger|power|secret|beauty)\s+(?:is|was|of)\b[^.!?]{4,90}/i },
  { key: 'thats-why', label: "That's why…", mode: 'cause', cn: '收束因果，把前文论证导向结论', template: "That's why …", re: /\b(?:that's|that is)\s+why\b[^.!?]{4,90}/i },
  { key: 'i-believe', label: 'I believe / I realized…', mode: 'stance', cn: '第一人称表明立场或顿悟，拉近距离', template: 'I realized / I believe that …', re: /\bI\s+(?:really\s+|strongly\s+|firmly\s+)?(?:believe|think|know|realized|realized|learned|discovered|found|want to|need to|hope)\b[^.!?]{4,90}/i },
  { key: 'we-need', label: 'We need / must / should…', mode: 'call', cn: '第一人称复数呼吁行动', template: 'We need to / We must …', re: /\bwe\s+(?:all\s+)?(?:need|must|should|have to|can|can't afford to)\b[^.!?]{4,90}/i },
  { key: 'for-example', label: 'For example / instance', mode: 'example', cn: '举例论证，把抽象落到具体', template: 'For example, …', re: /\b(?:for\s+example|for\s+instance|take\s+[^,.!?]{2,40}\s+as\s+an\s+example)\b[^.!?]{0,90}/i },
  { key: 'however', label: 'However / But the…', mode: 'turn', cn: '转折推进，引入反例或深化', template: 'However, the real issue is …', re: /\b(?:however|but\s+the|yet\s+the|on\s+the\s+other\s+hand)\b[^.!?]{4,90}/i },
  { key: 'because', label: 'Because / So that…', mode: 'cause', cn: '解释原因或目的，建立逻辑链', template: '… because … / … so that …', re: /\b(?:because|since|so\s+that|as\s+a\s+result|which\s+is\s+why)\b[^.!?]{4,90}/i },
  { key: 'if-then', label: 'If… then…', mode: 'condition', cn: '条件推演，展示选择与后果', template: 'If we …, then we will …', re: /\bif\b[^.!?]{4,70},?\s*(?:then\s+)?[^.!?]{4,70}/i },
  { key: 'instead-of', label: 'Instead of…', mode: 'contrast', cn: '用替代方案完成观点翻转', template: 'Instead of …, we should …', re: /\binstead\s+of\b[^.!?]{4,90}/i },
  { key: 'in-other-words', label: 'In other words…', mode: 'gloss', cn: '换句话说，降低理解门槛', template: 'In other words, …', re: /\b(?:in\s+other\s+words|that\s+is\s+to\s+say|put\s+simply)\b[^.!?]{4,90}/i },
  { key: 'the-power-of', label: 'The power/future of…', mode: 'theme', cn: '提炼主题概念，适合做标题与主旨句', template: 'The power / future / danger of …', re: /\bthe\s+(?:power|future|danger|beauty|magic|cost|price|promise)\s+of\b[^.!?]{2,70}/i },
  { key: 'im-here', label: "I'm here to…", mode: 'hook', cn: '开场表明来意，直接建立期待', template: "I'm here to talk about …", re: /\b(?:I'm\s+here\s+to|I\s+want\s+to\s+talk\s+about|today\s+I\s+want\s+to|let\s+me\s+tell\s+you)\b[^.!?]{4,90}/i },
];

const VALUE_THEMES = {
  self: ['i', 'me', 'my', 'myself', 'think', 'believe', 'feel', 'know', 'realize', 'realized', 'learn', 'learned', 'understand', 'identity', 'experience', 'life', 'mind', 'story', 'stories', 'confidence', 'fear', 'courage', 'curious', 'curiosity', 'imagine', 'imagination', 'remember'],
  relationship: ['we', 'us', 'our', 'you', 'your', 'people', 'person', 'family', 'mother', 'father', 'parent', 'child', 'children', 'friend', 'friends', 'love', 'trust', 'listen', 'share', 'care', 'help', 'connect', 'connection', 'together', 'relate', 'empathy', 'compassion', 'vulnerable', 'vulnerability', 'community'],
  survival: ['work', 'job', 'money', 'life', 'live', 'health', 'food', 'water', 'safe', 'safety', 'survive', 'need', 'needs', 'risk', 'future', 'change', 'crisis', 'problem', 'learn', 'skill', 'skills', 'home', 'hungry', 'poor', 'poverty', 'earn', 'pay', 'cost'],
  organization: ['school', 'schools', 'system', 'system', 'company', 'team', 'teacher', 'teachers', 'student', 'students', 'education', 'leader', 'leaders', 'leadership', 'rule', 'rules', 'policy', 'institution', 'organization', 'organizations', 'government', 'business', 'market', 'manage', 'manager', 'culture', 'structure', 'process'],
  society: ['society', 'social', 'world', 'country', 'countries', 'culture', 'community', 'people', 'public', 'citizen', 'citizens', 'rights', 'power', 'justice', 'equal', 'equality', 'freedom', 'democracy', 'media', 'story', 'stories', 'history', 'war', 'peace', 'law', 'politics', 'political', 'women', 'children'],
  environment: ['earth', 'world', 'nature', 'environment', 'climate', 'energy', 'water', 'ocean', 'planet', 'future', 'science', 'technology', 'technology', 'space', 'animals', 'species', 'forest', 'river', 'air', 'green', 'sustainable', 'resources', 'planet', 'global'],
};

const VALUE_FRAMES = {
  self: { label: '自我表达 / 顿悟', frame: 'What I realized about myself is …, / I used to think …, but now I …' },
  relationship: { label: '关系与共情', frame: 'It is about seeing people as …, / We connect when we …' },
  survival: { label: '现实与需求', frame: 'What people really need is …, / The real challenge is …' },
  organization: { label: '制度与协作', frame: 'The system rewards …, / We need to redesign how …' },
  society: { label: '公共与文明', frame: 'That is why this matters to all of us: …, / In our society, …' },
  environment: { label: '未来与系统', frame: 'The future depends on …, / If we don’t change …, we will …' },
};

const STAGE_MATCH = [
  [/(收束|总结|结尾|升华|行动号召|closing)/i, '收束行动', '回到开场的画面或问题，只给一个清晰、可执行的行动号召。'],
  [/(转折|冲突|反例|深化|turn)/i, '转折深化', '承认反方或展示矛盾，用 but / however 推进到更深一层。'],
  [/(论证|证据|展开|分析|举例)/i, '展开论证', '用例子、数据或对比支撑核心观点，每个论据都回扣主旨。'],
  [/(定义|概念|边界|问题|背景|context|problem)/i, '定义问题', '先指出共识或误区，再用一句话重新定义问题。'],
  [/(开场|钩子|破题|hook|opening)/i, '开场钩子', '用故事、问题或反常识事实开场，先建立画面，再给出观点。'],
];

function normToken(w) { return String(w || '').toLowerCase().replace(/['’]s$/, ''); }
export function tokenize(text) {
  return (String(text || '').match(/[A-Za-z][A-Za-z'-]*/g) || [])
    .map((w) => w.replace(/^[-']+|[-']+$/g, '')).filter((w) => w.length > 0);
}
export function stemWord(w) {
  let s = normToken(w);
  if (s.length > 4 && s.endsWith('ies')) s = s.slice(0, -3) + 'y';
  else if (s.length > 4 && /(sh|ch|x|z|s)es$/.test(s)) s = s.slice(0, -2);
  else if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) s = s.slice(0, -1);
  if (s.length > 5 && s.endsWith('ing')) {
    s = s.slice(0, -3);
    if (/([b-df-hj-np-tv-z])\1$/.test(s)) s = s.slice(0, -1);
  } else if (s.length > 4 && s.endsWith('ied')) s = s.slice(0, -3) + 'y';
  else if (s.length > 4 && s.endsWith('ed')) {
    s = s.slice(0, -2);
    if (/([b-df-hj-np-tv-z])\1$/.test(s)) s = s.slice(0, -1);
  }
  return s || normToken(w);
}
function categoryOf(lower) {
  if (CATEGORY_WORDS.academic.has(lower)) return 'academic';
  if (CATEGORY_WORDS.value.has(lower)) return 'value';
  if (CATEGORY_WORDS.speech.has(lower)) return 'speech';
  if (CATEGORY_WORDS.action.has(lower)) return 'action';
  if (CATEGORY_WORDS.narrative.has(lower)) return 'narrative';
  return 'core';
}
export function levelOf(word, count = 1, category = 'core') {
  const w = normToken(word);
  let score = w.length;
  if (/[a-z]{4,}(tion|sion|ment|ness|ity|ize|ise|ify|ous|ious|able|ible|ism|ical)$/.test(w)) score += 3;
  if (category === 'academic') score += 2;
  if (category === 'value') score += 1;
  if (count >= 3) score -= 1;
  if (score <= 6) return { code: 'A2', label: '基础 A2' };
  if (score <= 8) return { code: 'B1', label: '进阶 B1' };
  if (score <= 10) return { code: 'B2', label: '中高级 B2' };
  if (score <= 13) return { code: 'C1', label: '高级 C1' };
  return { code: 'C2', label: '精通 C2' };
}
export function morphologyOf(word) {
  const w = String(word || '').toLowerCase();
  if (NO_AFFIX.has(w)) {
    return { word: w, prefix: null, suffix: null, root: w, note: '基础词 / 无明显前后缀（可结合语境记忆）', hasAffix: false };
  }
  let prefix = null, prefixMeaning = '';
  for (const [p, m] of PREFIXES) {
    if (w.startsWith(p) && w.length - p.length >= 3) { prefix = p; prefixMeaning = m; break; }
  }
  let suffix = null, suffixMeaning = '';
  for (const [s, m] of SUFFIXES) {
    if (w.endsWith(s) && w.length - s.length >= 3) { suffix = s; suffixMeaning = m; break; }
  }
  const start = prefix ? prefix.length : 0;
  const end = suffix ? w.length - suffix.length : w.length;
  const root = end > start ? w.slice(start, end) : w;
  const parts = [];
  if (prefix) parts.push(`前缀 ${prefix}-（${prefixMeaning}）`);
  if (suffix) parts.push(`后缀 -${suffix}（${suffixMeaning}）`);
  return {
    word: w, prefix, suffix, root,
    note: parts.length ? `${parts.join(' + ')} · 词根提示 “${root}”（启发式拆解，供记忆参考）` : '基础词 / 无明显前后缀（可结合语境记忆）',
    hasAffix: !!(prefix || suffix),
  };
}
function fmtMs(ms) {
  const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

function nearestSentenceIndex(sents, ms) {
  if (!sents.length) return 0;
  let best = 0, diff = Infinity;
  for (let i = 0; i < sents.length; i++) {
    const d = Math.abs((sents[i].startMs || 0) - ms);
    if (d < diff) { diff = d; best = i; }
  }
  return best;
}

function parseTimeMs(str) {
  if (typeof str === 'number') return str;
  const m = String(str || '').match(/^(\d+):(\d{1,2})$/);
  if (!m) return null;
  return (Number(m[1]) * 60 + Number(m[2])) * 1000;
}

function extractPatterns(sents) {
  const out = [];
  for (const P of PATTERNS) {
    const examples = [];
    const seen = new Set();
    for (const s of sents) {
      const m = P.re.exec(s.en);
      if (!m) continue;
      const snippet = (m[0] || '').replace(/\s+/g, ' ').trim().slice(0, 110);
      const key = snippet.toLowerCase();
      if (!snippet || seen.has(key)) continue;
      seen.add(key);
      examples.push({ idx: s.idx, timeMs: s.startMs, text: s.en, match: snippet, zh: s.zh });
      if (examples.length >= 2) break;
    }
    if (examples.length) out.push({ key: P.key, label: P.label, mode: P.mode, cn: P.cn, template: P.template, examples });
  }
  return out;
}

function extractNGrams(sents) {
  const gramMap = new Map();
  for (const s of sents) {
    const toks = tokenize(s.en).map((w) => w.toLowerCase());
    for (let n = 2; n <= 4; n++) {
      for (let i = 0; i + n <= toks.length; i++) {
        const arr = toks.slice(i, i + n);
        if (arr.some((w) => w.length < 2)) continue;
        const content = arr.filter((w) => !STOP.has(w));
        if (!content.length) continue;
        if (STOP.has(arr[0]) || STOP.has(arr[arr.length - 1])) continue;
        if (content.length < (n === 2 ? 2 : n === 3 ? 2 : 3)) continue;
        const phrase = arr.join(' ');
        const rec = gramMap.get(phrase) || { text: phrase, n, count: 0, idx: s.idx, timeMs: s.startMs, en: s.en, zh: s.zh, content: content.length };
        rec.count++;
        if (!rec.en) { rec.en = s.en; rec.idx = s.idx; rec.timeMs = s.startMs; rec.zh = s.zh; }
        gramMap.set(phrase, rec);
      }
    }
  }
  let grams = [...gramMap.values()].filter((g) => g.count >= 2);
  grams.sort((a, b) => (b.count * (b.n >= 3 ? 1.35 : 1) * (b.content >= 2 ? 1.15 : 1)) - (a.count * (a.n >= 3 ? 1.35 : 1) * (a.content >= 2 ? 1.15 : 1)));
  const picked = [];
  for (const g of grams) {
    if (picked.length >= 26) break;
    if (picked.some((p) => p.text.includes(g.text) || g.text.includes(p.text))) continue;
    picked.push(g);
  }
  return picked;
}

function buildQuiz(lexicon, sents) {
  const candidates = lexicon.filter((e) => e.word.length >= 5 && e.count >= 1 && sents[e.sentenceIdx]);
  const picked = [];
  const usedIdx = new Set();
  for (const e of candidates) {
    if (picked.length >= 4) break;
    if (usedIdx.has(e.sentenceIdx)) continue;
    const s = sents[e.sentenceIdx];
    const re = new RegExp(`\\b${e.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (!re.test(s.en)) continue;
    const blanked = s.en.replace(re, '______');
    if (!blanked.includes('______')) continue;
    const pool = lexicon.filter((x) => x.word !== e.word && x.level.code === e.level.code && x.word.length >= 4);
    const opts = [e.word];
    for (const x of pool) {
      if (opts.length >= 4) break;
      if (!opts.includes(x.word)) opts.push(x.word);
    }
    for (const x of lexicon) {
      if (opts.length >= 4) break;
      if (!opts.includes(x.word)) opts.push(x.word);
    }
    if (opts.length < 4) continue;
    // 确定性打乱选项顺序
    const shift = (e.word.length + picked.length) % opts.length;
    const options = opts.slice(shift).concat(opts.slice(0, shift));
    picked.push({
      question: blanked,
      options,
      answer: options.indexOf(e.word),
      explanation: `${e.word}：${e.meaningZh || e.categoryLabel}（${e.level.label} · 本场出现 ${e.count} 次）`,
      idx: s.idx, timeMs: s.startMs, word: e.word,
    });
    usedIdx.add(e.sentenceIdx);
  }
  return picked;
}

export function analyzeEnglish(talk, insight) {
  talk = talk || {};
  insight = insight || {};
  let sents = (talk.sentences || []).filter((s) => (s.en || '').trim()).map((s, idx) => {
    const en = String(s.en || '')
      .replace(/\((?:laughter|applause|crosstalk|inaudible|audience[^)]*)\)/gi, ' ')
      .replace(/\[(?:laughter|applause|crosstalk|inaudible)[^\]]*\]/gi, ' ')
      .replace(/\s+/g, ' ').trim();
    const zh = String(s.zh || '').replace(/\s+/g, ' ').trim();
    const words = tokenize(en);
    const startMs = Number(s.startMs) || 0;
    const endMs = Number(s.endMs) || (startMs + Math.max(1500, words.length * 420));
    return { idx, en, zh, startMs, endMs, time: fmtMs(startMs), words, wordCount: words.length, charCount: en.length };
  });
  if (!sents.length) {
    return null;
  }
  const durationMs = Number(talk.durationMs) || (sents[sents.length - 1].endMs + 1000);
  const durationMin = Math.max(0.5, durationMs / 60000);

  // 词频
  const wordMap = new Map();
  let totalTokens = 0;
  for (const s of sents) {
    for (let wi = 0; wi < s.words.length; wi++) {
      const raw = s.words[wi];
      const w = raw.toLowerCase().replace(/^[-']+|[-']+$/g, '');
      if (!w) continue;
      totalTokens++;
      let rec = wordMap.get(w);
      if (!rec) {
        rec = { word: w, count: 0, display: raw, firstIdx: s.idx, firstMs: s.startMs, sentenceIdx: s.idx, sentence: s.en, sentenceZh: s.zh, midCap: 0 };
        wordMap.set(w, rec);
      }
      rec.count++;
      if (wi > 0 && /^[A-Z]/.test(raw)) rec.midCap++;
    }
  }
  const uniqueWords = wordMap.size;
  const avgSentenceLen = sents.reduce((a, s) => a + s.wordCount, 0) / sents.length;
  const avgWordLen = [...wordMap.keys()].reduce((a, w) => a + w.length, 0) / Math.max(1, uniqueWords);
  const longWordPct = [...wordMap.keys()].filter((w) => w.length >= 8).length / Math.max(1, uniqueWords) * 100;
  const ttr = uniqueWords / Math.max(1, totalTokens);
  const levelScore = avgSentenceLen * 0.38 + avgWordLen * 1.25 + longWordPct * 0.12 + ttr * 10;
  const overallLevel = levelScore < 11 ? { code: 'A2', label: '基础 A2', desc: '句子较短、用词直接，适合打基础与跟读。' }
    : levelScore < 14 ? { code: 'B1', label: '进阶 B1', desc: '表达自然流畅，适合积累高频搭配与核心句式。' }
    : levelScore < 17 ? { code: 'B2', label: '中高级 B2', desc: '句法有层次、词汇较丰富，适合精读与观点输出。' }
    : levelScore < 20 ? { code: 'C1', label: '高级 C1', desc: '抽象表达与论证密集，适合深挖逻辑与地道修辞。' }
    : { code: 'C2', label: '精通 C2', desc: '语言密度高、修辞复杂，适合拆解顶级表达与创作迁移。' };

  // 内容词表
  const lex = [];
  const entriesByWord = new Map();
  for (const rec of wordMap.values()) {
    if (STOP.has(rec.word) || rec.word.length < 2) continue;
    // 过滤人名/地名等专有名词（句中多次大写且非常见术语）——启发式
    if (rec.midCap >= Math.max(1, rec.count * 0.6) && rec.midCap >= 1) continue;
    const category = categoryOf(rec.word);
    const [catKey, catLabel] = CATEGORY_META[category];
    const lv = levelOf(rec.word, rec.count, category);
    const entry = {
      ...rec,
      stem: stemWord(rec.word),
      category: catKey,
      categoryLabel: catLabel,
      level: lv,
      meaningZh: '',
      collocations: [],
      family: [],
      morph: morphologyOf(rec.word),
    };
    lex.push(entry);
    entriesByWord.set(rec.word, entry);
  }
  const catBoost = { academic: 8, value: 7, speech: 5, action: 3, narrative: 3, core: 1 };
  const coreKeySet = new Set(((insight.core && insight.core.keywords) || []).map((k) => String((k && k.en) || k || '').toLowerCase()).filter(Boolean));
  const vocabSet = new Set(((insight.vocab || []).map((v) => String((v && v.word) || '').toLowerCase()).filter(Boolean)));
  const COMMON_WORDS = new Set('think know want like now people school see look get got go going make made say said take come give feel find need help tell talk thing things lot'.split(/\s+/));
  const lexScore = (e) => e.count * 10 + catBoost[e.category] + Math.min(e.word.length, 12)
    + (coreKeySet.has(e.word) ? 70 : 0) + (vocabSet.has(e.word) ? 22 : 0) - (COMMON_WORDS.has(e.word) ? 30 : 0);
  lex.sort((a, b) => lexScore(b) - lexScore(a));
  const topLexicon = lex.slice(0, 96);

  // 固定句式
  const patterns = extractPatterns(sents);
  // 高频搭配 / 词块
  const grams = extractNGrams(sents);
  const patternPhrases = new Set(patterns.flatMap((p) => p.examples.map((e) => e.match.toLowerCase())));
  const chunks = grams.slice(0, 16).map((g) => ({
    text: g.text,
    count: g.count,
    type: '高频搭配',
    typeLabel: g.n === 2 ? '双词搭配' : g.n === 3 ? '三词词块' : '四词词块',
    meaning: '',
    example: g.en,
    exampleZh: g.zh,
    idx: g.idx,
    timeMs: g.timeMs,
  }));
  // 高价值短语（从固定句式中提炼，避免与高频搭配重复）
  for (const p of patterns) {
    for (const ex of p.examples.slice(0, 1)) {
      const text = ex.match;
      if (!text || text.length < 4) continue;
      if (chunks.some((c) => c.text.toLowerCase() === text.toLowerCase())) continue;
      if (chunks.length >= 22) break;
      chunks.push({
        text, count: 1, type: p.label, typeLabel: p.label, meaning: p.cn,
        example: ex.text, exampleZh: ex.zh, idx: ex.idx, timeMs: ex.timeMs,
      });
    }
  }
  // 词缀拆解 + 搭配补全 + 家族
  const morphology = [];
  for (const e of lex) {
    if (e.word.length >= 7 && e.morph.hasAffix) morphology.push(e.morph);
    if (morphology.length >= 14) break;
  }
  for (const e of lex) {
    const cols = grams.filter((g) => g.text.split(' ').includes(e.word)).slice(0, 3).map((g) => g.text);
    e.collocations = cols;
  }
  const famMap = new Map();
  for (const e of lex) {
    const key = e.stem.length >= 6 ? e.stem.slice(0, 5) : e.stem;
    const rec = famMap.get(key) || { key, words: [], total: 0 };
    if (!rec.words.some((x) => x.word === e.word)) {
      rec.words.push({ word: e.word, count: e.count, level: e.level });
      rec.total += e.count;
    }
    famMap.set(key, rec);
  }
  const families = [...famMap.values()].filter((f) => f.words.length >= 2).sort((a, b) => b.total - a.total).slice(0, 10);

  // 思维链路 → 英语表达动作
  const chain = Array.isArray(insight.thoughtChain) ? insight.thoughtChain : [];
  const stageSource = chain.length ? chain : [
    { stage: '开场 · Hook', purpose: '建立连接', startMs: 0, summary: '' },
    { stage: '展开 · Body', purpose: '核心概念与证据', startMs: Math.round(durationMs * 0.25), summary: '' },
    { stage: '转折 · Turn', purpose: '深化矛盾', startMs: Math.round(durationMs * 0.6), summary: '' },
    { stage: '收束 · Close', purpose: '行动号召', startMs: Math.round(durationMs * 0.82), summary: '' },
  ];
  const stages = stageSource.map((c, i) => {
    let ms = c.startMs != null ? Number(c.startMs) : null;
    if (ms == null) ms = parseTimeMs(c.time);
    if (ms == null) ms = Math.round(durationMs * (i / Math.max(1, stageSource.length)));
    const idx = nearestSentenceIndex(sents, ms);
    const s = sents[idx];
    const stageText = String(c.stage || '');
    const text = `${stageText} ${c.purpose || ''}`;
    let func = '推进观点';
    let tip = '注意这一段如何把听众从上一个问题带向下一层。';
    let matched = STAGE_MATCH.find(([re]) => re.test(stageText)) || STAGE_MATCH.find(([re]) => re.test(text));
    if (matched) { func = matched[1]; tip = matched[2]; }
    const matchedPattern = patterns.find((p) => p.examples.some((e) => e.idx === idx));
    const matchedChunk = grams.find((g) => g.idx === idx && g.content >= 2) || null;
    const keyWords = s.words.map((w) => w.toLowerCase()).filter((w) => !STOP.has(w)).slice(0, 4);
    return {
      idx: c.idx ?? i,
      stage: c.stage || `Stage ${i + 1}`,
      purpose: c.purpose || '',
      summary: c.summary || '',
      timeMs: ms,
      time: c.time || fmtMs(ms),
      sentenceIdx: idx,
      en: s.en,
      zh: s.zh,
      keyWords,
      keyPhrase: matchedPattern?.label || matchedChunk?.text || keyWords.slice(0, 2).join(' '),
      patternLabel: matchedPattern?.label || '',
      functionLabel: func,
      speakingTip: tip,
    };
  });
  // 价值模型 → 英语证据与表达框架
  const vm = insight.valueModel || {};
  const valueLayers = Array.isArray(vm.layers) ? vm.layers : [];
  const values = valueLayers.map((l, i) => {
    const key = l.key || ['self', 'relationship', 'survival', 'organization', 'society', 'environment'][i] || 'self';
    const theme = VALUE_THEMES[key] || [];
    const nodeTimes = (Array.isArray(l.nodes) ? l.nodes : []).map((n) => Number(n.timeMs)).filter((x) => Number.isFinite(x));
    let bestIdx = -1, bestScore = -1;
    for (let si = 0; si < sents.length; si++) {
      const toks = sents[si].words.map((w) => w.toLowerCase());
      let score = 0;
      for (const t of toks) if (theme.includes(t)) score += 1;
      if (nodeTimes.some((ms) => Math.abs(ms - sents[si].startMs) <= 5000)) score += 2.5;
      if (score > bestScore) { bestScore = score; bestIdx = si; }
    }
    if (bestIdx < 0 || bestScore <= 0) bestIdx = Math.min(sents.length - 1, Math.round((i + 0.5) / Math.max(1, valueLayers.length) * (sents.length - 1)));
    const s = sents[bestIdx];
    const toks = s.words.map((w) => w.toLowerCase());
    const matchedWords = [...new Set(toks.filter((w) => theme.includes(w) && !STOP.has(w)))].slice(0, 5);
    const frame = VALUE_FRAMES[key] || VALUE_FRAMES.self;
    return {
      key, name: l.name || key, short: l.short || '', tagline: l.tagline || '', essence: l.essence || '',
      problem: l.problem || '', value: l.value || '',
      evidence: { idx: bestIdx, timeMs: s.startMs, time: s.time, en: s.en, zh: s.zh },
      keywords: matchedWords.length ? matchedWords : toks.filter((w) => !STOP.has(w)).slice(0, 4),
      frameLabel: frame.label, frame: frame.frame,
    };
  });

  // 内容结构（时间/句数占比）
  const sortedStages = stages.map((s, i) => ({ ...s, i })).sort((a, b) => a.timeMs - b.timeMs);
  const structureParts = sortedStages.map((st, i) => {
    const startMs = Math.max(0, Math.min(durationMs, st.timeMs));
    const endMs = i + 1 < sortedStages.length ? Math.max(startMs, Math.min(durationMs, sortedStages[i + 1].timeMs)) : durationMs;
    const sentenceCount = sents.filter((s) => s.startMs >= startMs && (i + 1 === sortedStages.length ? s.startMs <= endMs : s.startMs < endMs)).length;
    return {
      stage: st.stage, functionLabel: st.functionLabel, startMs, endMs,
      pct: Math.round((endMs - startMs) / Math.max(1, durationMs) * 100),
      sentenceCount,
      idx: st.sentenceIdx,
    };
  });

  // 核心句与学习计划
  const keyMap = new Map();
  for (const st of stages) {
    if (st.idx == null) continue;
    if (!keyMap.has(st.sentenceIdx) && st.sentenceIdx < sents.length) {
      keyMap.set(st.sentenceIdx, { idx: st.sentenceIdx, timeMs: st.timeMs, time: st.time, en: st.en, zh: st.zh, reason: st.functionLabel, words: st.keyWords });
    }
  }
  for (const p of patterns.slice(0, 3)) {
    const ex = p.examples[0];
    if (ex && !keyMap.has(ex.idx) && ex.idx < sents.length) {
      const s = sents[ex.idx];
      keyMap.set(ex.idx, { idx: ex.idx, timeMs: s.startMs, time: s.time, en: s.en, zh: s.zh, reason: p.label, words: [] });
    }
    if (keyMap.size >= 6) break;
  }
  const keySentences = [...keyMap.values()].slice(0, 6);
  const topWords = topLexicon.slice(0, 5);
  const bestStage = stages.find((s) => /论证|概念/.test(s.functionLabel)) || stages[0];
  const studyPlan = [
    { step: '01', title: '精读核心句', desc: `先拆解 ${Math.min(3, keySentences.length)} 个核心句（开场/论证/收束），标出主干与连接词`, idx: keySentences[0]?.idx, timeMs: keySentences[0]?.timeMs, action: '读核心句' },
    { step: '02', title: '攻克高价值词', desc: `掌握本场 ${topWords.map((w) => w.word).slice(0, 4).join(' / ')} 等高频/高价值词，并加入生词本`, idx: topWords[0]?.sentenceIdx, timeMs: topWords[0]?.firstMs, action: '看词汇图谱' },
    { step: '03', title: '跟读表达节奏', desc: `选取 ${Math.min(3, sents.length)} 句进行影子跟读（Shadowing），模仿重音、停顿与语调`, idx: keySentences[1]?.idx ?? 0, timeMs: keySentences[1]?.timeMs ?? sents[0].startMs, action: '听原句跟读' },
    { step: '04', title: '用结构输出', desc: `用「${patterns[0]?.template || 'It is not about …, it is about …'}」+ 本场关键词，写 80–120 词英文段落或 1 分钟演讲`, idx: bestStage?.sentenceIdx, timeMs: bestStage?.timeMs, action: '去英文创作' },
  ];

  const columns = { chunks: chunks.slice(0, 18), collocations: grams.slice(0, 14) };
  const quiz = buildQuiz(topLexicon, sents);

  return {
    talkId: String(talk.id || ''),
    durationMs,
    stats: {
      sentences: sents.length, words: totalTokens, uniqueWords, avgSentenceLen: Number(avgSentenceLen.toFixed(1)),
      avgWordLen: Number(avgWordLen.toFixed(1)), longWordPct: Math.round(longWordPct), ttr: Number(ttr.toFixed(2)),
      speakingRate: Math.round(totalTokens / durationMin), level: overallLevel, keySentences: keySentences.length,
      lexiconSize: lex.length, patternCount: patterns.length, chunkCount: columns.chunks.length,
    },
    sentences: sents,
    lexicon: topLexicon,
    allLexicon: lex,
    entriesByWord: Object.fromEntries(entriesByWord),
    chunks: columns.chunks,
    collocations: columns.collocations,
    patterns,
    families,
    morphology,
    bridge: {
      stages, values, structure: { totalMs: durationMs, parts: structureParts },
      speech: {
        title: insight.speechModel?.title || '',
        hook: insight.speechModel?.hook || '',
        rhetoric: (insight.speechModel?.rhetoric || []).slice(0, 6).map((r) => ({
          name: r.name || '', example: r.example || '', effect: r.effect || '',
        })),
      },
      core: insight.core || {},
    },
    studyPlan,
    keySentences,
    quiz,
  };
}

export function localWordInfo(analysis, word) {
  const w = String(word || '').toLowerCase().replace(/^[^a-z]+|[^a-z'-]+$/g, '');
  if (!analysis || !w) return null;
  const entry = analysis.entriesByWord[w] || null;
  const stem = stemWord(w);
  const familyEntry = analysis.entriesByWord[stem] || null;
  const morph = morphologyOf(w);
  const suggestions = entry ? [] : analysis.lexicon.filter((e) => e.stem === stem || e.word.startsWith(stem.slice(0, 4))).slice(0, 4);
  return { word: w, entry, stem, familyEntry, morph, suggestions };
}

export function localEnglishCreation(analysis, insight, req) {
  const mode = req.mode || 'speech';
  const topic = String(req.topic || '').trim() || 'A new idea worth spreading';
  const audience = String(req.audience || '').trim() || 'curious English-speaking listeners';
  const tone = String(req.tone || '').trim() || 'Inspiring';
  const durationMin = Number(req.durationMin) || 3;
  const words = (analysis?.lexicon || []).slice(0, 8).map((x) => x.word);
  const chunks = (analysis?.chunks || []).slice(0, 4).map((x) => x.text);
  const patterns = analysis?.patterns || [];
  const stage = analysis?.bridge?.stages || [];
  const keySents = analysis?.keySentences || [];
  const patternFrame = patterns[0]?.template || 'It is not about …, it is about …';
  const kv = words.slice(0, 4).join(', ') || 'story, courage, change';
  const ch = chunks.slice(0, 3).join(' / ') || 'the power of a story';
  const hookRef = stage[0]?.en ? `“${stage[0].en.slice(0, 110)}”` : 'a vivid opening image';
  const titleTopic = topic.replace(/^["“]|["”]$/g, '');
  let title = '', subtitle = '', sections = [], mdParts = [], keyPhrases = [], followUp = '';
  if (mode === 'speech') {
    title = `${titleTopic}: From Insight to Action`;
    subtitle = `A ${tone.toLowerCase()} ${durationMin}-minute talk for ${audience}`;
    sections = [
      { heading: 'Opening · 30 seconds', body: `[0:00–0:30] Imagine this: ${hookRef}. Today I want to talk about ${titleTopic} — not as an abstract idea, but as something that changes what we notice, what we say, and what we choose to do next.` },
      { heading: '1. Reframe the Problem', body: `Most of us think the issue is simple. But ${patternFrame.replace(/…/g, 'the surface')} — the real question is deeper: who benefits from the old story, and who is left out? For ${audience}, this is not a distant debate; it is a daily choice.` },
      { heading: '2. The Core Idea', body: `Here is the one idea I want you to remember: ${titleTopic} matters because it connects ${kv}. When we see that connection, we stop treating ${ch} as decoration and start treating it as a tool for change.` },
      { heading: '3. Evidence in Three Moves', body: `First, a story: imagine someone who had to choose between the familiar script and a truer voice. Second, a contrast: what changes when we listen more carefully? Third, a number or a vivid detail that makes the cost of ignoring this real. Each move brings us back to the same point: ideas become powerful only when they meet a human life.` },
      { heading: '4. The Turn', body: `Of course, there is an objection: this sounds idealistic. But the opposite is also true — without ${ch}, we keep repeating the same answers to new problems. The turn is not to abandon what works; it is to widen the circle of who gets to speak and be heard.` },
      { heading: 'Closing · Call to Action', body: `So here is my invitation to ${audience}: today, notice one moment when ${titleTopic} shows up in your own life. Tell that story, ask a better question, and take one small action — because the future is built from the stories we choose to repeat.` },
    ];
    keyPhrases = ['Here is the one idea I want you to remember:', 'Most of us think the issue is simple. But …', 'The turn is not to abandon what works; it is to widen …', patternFrame];
    followUp = '试着把开场改成你亲身经历的一个画面，并用 30 秒录音对比节奏。';
  } else if (mode === 'essay') {
    title = `The Hidden Power of ${titleTopic}`;
    subtitle = `An opinion essay on ${titleTopic} · ${tone}`;
    sections = [
      { heading: 'Introduction', body: `${titleTopic} is often treated as a familiar topic, yet it quietly shapes how ${audience} see the world. In this essay, I argue that ${titleTopic} is not a footnote to our lives; it is a lens that determines what we notice, what we value, and what we are willing to change.` },
      { heading: 'Body 1 · The problem with the old story', body: `A common assumption is that the matter is already settled. However, ${patternFrame.replace(/…/g, 'a familiar answer')} often hides a deeper tension. When we rely on a single story, we trade understanding for speed — and the people closest to the problem pay the price.` },
      { heading: 'Body 2 · A richer frame', body: `A better frame begins with ${kv}. Consider ${ch}: they are not decorative details; they are evidence that meaning lives in specific people and places. By paying attention to ${titleTopic}, we move from judging quickly to seeing clearly.` },
      { heading: 'Body 3 · What it changes', body: `This shift changes the way we speak, teach, lead, and learn. For ${audience}, the practical test is simple: when we tell a story about someone, do we leave room for a second story? When we make a decision, do we ask who was heard and who was not? Those questions turn reflection into responsibility.` },
      { heading: 'Conclusion', body: `In the end, ${titleTopic} is less about a single answer than about a way of seeing. If we accept that, we can stop asking only “What is the fastest conclusion?” and start asking “Whose life does this conclusion make visible?” That is how a better story begins.` },
    ];
    keyPhrases = ['A common assumption is that …', 'However, … often hides a deeper tension.', 'A better frame begins with …', 'That is how a better story begins.'];
    followUp = '用本场的一个核心词替换 Body 1 中的关键词，重写一段 120 词的论证。';
  } else if (mode === 'summary') {
    title = `English Study Notes: ${titleTopic}`;
    subtitle = `A learner-friendly summary · ${durationMin}-minute read`;
    sections = [
      { heading: 'Overview', body: `${titleTopic} is developed through ${stage.length || 4} moves of thought, moving from a personal observation to a wider claim about ${kv}. The central idea is that small stories and everyday choices are not separate from big systems — they shape them.` },
      { heading: 'Key Ideas', body: `• The opening uses ${hookRef} to create a concrete image.\n• The middle reframes the problem and supports it with contrast, example, and lived detail.\n• The close turns insight into a question the audience can carry: what will you notice, and what will you do differently?` },
      { heading: 'Language Takeaways', body: `Useful expressions from the talk include: ${keyPhrases.concat(keyPhrases.length ? [] : chunks).slice(0, 4).join(' · ') || 'not … but …, the problem is …'}.\nSentence frame to reuse: ${patternFrame}\nKey vocabulary: ${kv}.` },
      { heading: 'Reflection & Output', body: `In 3 sentences, answer: What single story does this talk challenge? Which example stayed with you? How would you explain ${titleTopic} to a friend in English? Then record a 60-second summary using at least three expressions from the list above.` },
    ];
    keyPhrases = ['The central idea is that …', 'Sentence frame to reuse: ' + patternFrame, 'In 3 sentences, answer: …'];
    followUp = '合上笔记，用 60 秒英文口述本场核心观点，再对照原文补漏。';
  } else {
    title = `${titleTopic}: 3 Things I Keep Thinking About`;
    subtitle = `${tone} post · ${audience}`;
    const s1 = stage[0];
    sections = [
      { heading: 'Hook', body: `What if the most important thing in ${titleTopic} is not the answer, but the question we were afraid to ask?` },
      { heading: '3 Things', body: `1) The stories we repeat become the limits we accept — “${s1?.keyPhrase || ch}” is never neutral.\n2) Real understanding starts with specifics: a person, a place, a detail that refuses a label.\n3) The smallest action is refusing one simplification today.` },
      { heading: 'Call to Action', body: `Which story have you believed too quickly? Tell me one example in the comments — and let’s practise telling a second story.` },
      { heading: 'Hashtags', body: `#${(titleTopic.replace(/[^A-Za-z0-9]+/g, '').slice(0, 24) || 'Ideas')} #EnglishLearning #TEDIdeas #Storytelling #CriticalThinking` },
    ];
    keyPhrases = ['What if the most important thing is not …, but …?', 'Real understanding starts with specifics.', 'Let’s practise telling a second story.'];
    followUp = '把这条帖子压缩成 50 词版本，并换一个更强的开头问题。';
  }
  mdParts = [`# ${title}`, subtitle ? `\n> ${subtitle}` : ''];
  for (const s of sections) mdParts.push(`\n## ${s.heading}\n\n${s.body}`);
  if (req.referenceTitle) mdParts.push(`\n---\n*Inspired by the bilingual transcript and cognitive structure of “${req.referenceTitle}”.*`);
  const md = mdParts.join('\n').trim();
  const wordCount = tokenize(sections.map((s) => s.body).join(' ')).length;
  return {
    engine: 'local', engineLabel: '本地英文结构模板', model: '', mode, title, subtitle,
    markdown: md, sections, keyPhrases, vocabUsed: (analysis?.lexicon || []).slice(0, 6).map((w) => ({ word: w.word, meaningZh: w.categoryLabel })),
    wordCount, followUp, topic, audience, tone, durationMin,
    referenceId: req.referenceId || '', referenceTalk: req.referenceTitle || '', generatedAt: Date.now(),
  };
}
