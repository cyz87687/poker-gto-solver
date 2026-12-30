/* practice.js —— GTO 练习题核心逻辑（纯函数 / 无 DOM 依赖）
 *
 * 设计口径（V1.42）：
 *  1. 翻前题目直接由 V1.41 审计过的权威图谱派生，不二次造数：
 *     · 开池：RFI_9MAX / RFI_6MAX / RFI_BB_APPROX
 *     · 面对开池：AGGR_3BET + 冷跟注平跟倾向表 coldCallClassWeight
 *     · 面对 3bet：位置对感知 V3BET_PROFILES（r/c/m/s/f/n 六档）
 *     · 面对 4bet/5bet/6bet：DEF_4BET / DEF_5BET / DEF_6BET + AGGR_4BET
 *  2. 翻后 3bet 底池题目来自 PRACTICE_BANK —— 由本仓库 solveCore 真实求解
 *     并固化，含 13×13 策略网格与逐手牌条件频率；不编造任何牌面结论。
 *  3. 判分遵循 GTO 混合策略：取该手牌在所有合法动作中的频率，主策略（≥90%）
 *     为「正确」，与最高频动作接近（差 ≤2pp）的混合选择为「可接受混合」，
 *     其余为「错误」。EV 损失只在求解器题库中给出（手牌级口径）。
 *  4. 每个选项对应的范围 = 该动作在 13×13 类别格上的频率矩阵，可直接渲染热力图。
 */
import { RANKS, SUITS, SUIT_SYM, classLabel, emptyMatrix, rankStrength } from './cards.js?v=1.43.0';
import {
  RFI_9MAX, RFI_6MAX, RFI_BB_APPROX, AGGR_3BET, AGGR_4BET, AGGR_5BET,
  DEF_5BET, DEF_6BET, expandProfile, expandSpec, classIndex, classCombos
} from './preflop-ranges.js?v=1.43.0';
import { V3BET_PROFILES, v3betProfile, coldCallClassWeight } from './range-by-action.js?v=1.43.0';
import { deriveState } from './hand.js?v=1.43.0';
export { V3BET_PROFILES, v3betProfile };
import { PRACTICE_BANK } from './practice-bank.js?v=1.43.0';

const POS_CLASS = {
  UTG: 'EP', 'UTG+1': 'EP', 'UTG+2': 'EP', LJ: 'EP', HJ: 'EP', MP: 'EP',
  CO: 'CO', BTN: 'BTN', SB: 'SB', BB: 'BB'
};
const RANK_OF = ch => RANKS.indexOf(ch);

/** 把类别标签拆成 (i,j)，与 cards.js::classLabel 同约定：i===j 对子 / i>j 同花 / i<j 非同花 */
export function labelIndices(label) {
  const l = String(label || '');
  if (l.length === 2 && l[0] === l[1]) {
    const i = RANK_OF(l[0]);
    return i >= 0 ? { i, j: i } : null;
  }
  if (l.length !== 3) return null;
  const a = RANK_OF(l[0]), b = RANK_OF(l[1]);
  if (a < 0 || b < 0) return null;
  const suited = l[2] === 's';
  return suited ? { i: Math.max(a, b), j: Math.min(a, b) } : { i: Math.min(a, b), j: Math.max(a, b) };
}

/** 类别标签 → 具体两张牌（尽量避开 used） */
export function labelToCards(label, used = [], pick = 0) {
  const idx = labelIndices(label);
  if (!idx) return [];
  const { i, j } = idx;
  const blocked = new Set((used || []).filter(Boolean));
  const hi = RANKS[i], lo = RANKS[j];
  const out = [];
  if (i === j) {
    for (let s1 = 0; s1 < 4; s1++) for (let s2 = s1 + 1; s2 < 4; s2++) {
      const a = hi + SUITS[s1], b = hi + SUITS[s2];
      if (!blocked.has(a) && !blocked.has(b)) out.push([a, b]);
    }
  } else if (i > j) {
    for (let s = 0; s < 4; s++) {
      const a = hi + SUITS[s], b = lo + SUITS[s];
      if (!blocked.has(a) && !blocked.has(b)) out.push([a, b]);
    }
  } else {
    for (let s1 = 0; s1 < 4; s1++) for (let s2 = 0; s2 < 4; s2++) {
      if (s1 === s2) continue;
      const a = lo + SUITS[s1], b = hi + SUITS[s2];
      if (!blocked.has(a) && !blocked.has(b)) out.push([a, b]);
    }
  }
  if (!out.length) return [];
  return out[Math.abs(Math.floor(pick)) % out.length];
}

function emptyFreq() { return { fold: 0, call: 0, raise: 0 }; }
function addFreq(freq, label, key, w) {
  const cur = freq.get(label) || emptyFreq();
  cur[key] = Math.min(1, (cur[key] || 0) + w);
  freq.set(label, cur);
}
function normalizeFreq(f) {
  const s = (f.fold || 0) + (f.call || 0) + (f.raise || 0);
  if (s <= 1.0001) return { fold: +(f.fold || 0).toFixed(3), call: +(f.call || 0).toFixed(3), raise: +(f.raise || 0).toFixed(3) };
  return { fold: +(f.fold / s).toFixed(3), call: +(f.call / s).toFixed(3), raise: +(f.raise / s).toFixed(3) };
}
function finishChart(freq, heroRange, meta) {
  // 归一化并补齐 0 频率，保证每个可能手牌都有三项频率
  const out = new Map();
  for (const label of heroRange) out.set(label, normalizeFreq(freq.get(label) || emptyFreq()));
  return { freq: out, heroRange: Array.from(heroRange), ...meta };
}
/** 把三路频率表挂到具体动作选项上（每个选项一个独立频率向量，支持多于一个加注档） */
function attachOptions(chart, optionDefs) {
  const options = optionDefs.map((o, i) => ({ ...o, index: i }));
  const vectors = new Map();
  const labels = chart.fullDeck ? ALL_LABELS : chart.heroRange;
  for (const label of labels) {
    const f = chart.freq.get(label) || (chart.fullDeck ? { fold: 1, call: 0, raise: 0 } : emptyFreq());
    vectors.set(label, options.map(o => f[o.freqKey] || 0));
  }
  return { ...chart, options, vectors };
}
function allLabels() {
  const out = [];
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) out.push(classLabel(i, j));
  return out;
}
const ALL_LABELS = allLabels();
function strengthOf(label) {
  const idx = labelIndices(label);
  if (!idx) return 0;
  return rankStrength(Math.max(idx.i, idx.j), Math.min(idx.i, idx.j), idx.i > idx.j);
}
const STRENGTH_MAP = new Map(ALL_LABELS.map(l => [l, strengthOf(l)]));

/* ---------------- 翻前图谱 → 决策频率表 ---------------- */

/** 开池（RFI）频率表：Hero 尚未加注，范围为 0 或加注（无跟注档） */
export function rfiChart(pos, tableSize = 9) {
  const size = Number(tableSize) === 6 ? 6 : 9;
  const p = String(pos || 'BTN').toUpperCase();
  let profile, approx = false, source;
  if (p === 'BB') {
    profile = RFI_BB_APPROX; approx = true;
    source = 'BB 开池近似图谱（V1.41 标注 approx，无权威 RFI 清单）';
  } else {
    const tbl = size === 6 ? RFI_6MAX : RFI_9MAX;
    const direct = tbl[p];
    if (direct) {
      profile = direct;
      source = size === 6 ? 'about-poker 6-Max 100bb GTO 开池图谱' : 'RangeConverter 9-max 100bb GTO 开池图谱';
    } else {
      const alt = size === 9 ? ({ 'UTG+1': 'UTG+1', 'UTG+2': 'UTG+2', LJ: 'LJ', HJ: 'HJ' }[p]) : ({ 'UTG+1': 'MP', 'UTG+2': 'MP', LJ: 'MP', HJ: 'MP' }[p]);
      profile = (alt && tbl[alt]) || tbl.UTG;
      approx = !(alt && tbl[alt]);
      source = approx ? '早期位近似开池图谱' : (size === 6 ? 'about-poker 6-Max 100bb GTO 开池图谱' : 'RangeConverter 9-max 100bb GTO 开池图谱');
    }
  }
  const freq = new Map(), heroRange = new Set();
  for (const c of expandProfile(profile)) {
    heroRange.add(c.label);
    addFreq(freq, c.label, 'raise', c.weight);
    if (c.weight < 1) addFreq(freq, c.label, 'fold', 1 - c.weight);
  }
  // V1.43：开池题面向全牌堆发牌，范围外手牌 100% 弃牌，必须进入弃牌范围表
  for (const label of ALL_LABELS) if (!freq.has(label)) addFreq(freq, label, 'fold', 1);
  return finishChart(freq, heroRange, {
    title: `${p} 开池`, source, approx, fullDeck: true,
    note: 'v 档总是加注；h 档一半加注一半弃牌；其余手牌 100% 弃牌。'
  });
}

/** 面对开池：3bet（AGGR_3BET）+ 平跟（冷跟注倾向表）+ 弃牌 */
export function vsOpenChart(heroPos, openerPos, tableSize = 9) {
  const cls = POS_CLASS[String(heroPos || '').toUpperCase()] || 'CO';
  const aggr = AGGR_3BET[cls] || AGGR_3BET.CO;
  const freq = new Map();
  for (const c of expandProfile(aggr)) {
    addFreq(freq, c.label, 'raise', c.weight);
    if (c.weight < 1) addFreq(freq, c.label, 'fold', 1 - c.weight);
  }
  for (const label of ALL_LABELS) {
    if (freq.has(label) && (freq.get(label).raise || 0) >= 1) continue;
    const idx = labelIndices(label);
    const w = Math.min(1, coldCallClassWeight(idx.i, idx.j) || 0);
    const r = (freq.get(label) || emptyFreq()).raise || 0;
    addFreq(freq, label, 'call', w * (1 - r));
    addFreq(freq, label, 'fold', (1 - w) * (1 - r));
  }
  return finishChart(freq, ALL_LABELS, {
    title: `${heroPos} 面对 ${openerPos} 开池`,
    source: 'AGGR_3BET 加注方图谱 + 冷跟注平跟倾向表（V1.41）',
    approx: false, fullDeck: true,
    note: '3bet 为极化范围（AA/KK/QQ/AK 价值 + A5s 等阻断诈唬）；平跟为位置感知冷跟注范围；其余弃牌。'
  });
}

/** 翻前面对 3bet：Hero 开池后遭再加注，按位置对感知 V3BET_PROFILES 六档判定 */
export function vs3betChart(openerPos, reraiserPos) {
  const v3 = v3betProfile(openerPos, reraiserPos);
  const open = rfiChart(openerPos, 9);
  const heroRange = new Set(open.heroRange);
  const freq = new Map();
  const buckets = {
    r: { raise: 1 }, c: { call: 1 }, m: { call: 0.5, raise: 0.5 },
    s: { call: 0.5, raise: 0.5 }, f: { fold: 0.5, call: 0.5 }, n: { fold: 1 }
  };
  for (const [key, dist] of Object.entries(buckets)) {
    for (const label of (v3[key] || [])) {
      if (!heroRange.has(label)) continue;
      for (const [act, w] of Object.entries(dist)) addFreq(freq, label, act, w);
    }
  }
  for (const label of heroRange) if (!freq.has(label)) addFreq(freq, label, 'fold', 1);
  return finishChart(freq, heroRange, {
    title: `${openerPos} 开池遭 ${reraiserPos} 3bet`,
    source: 'V3BET_PROFILES 位置对感知应对表（V1.40，MyPokerCoaching / GTO 图谱）',
    approx: false,
    profile: v3,
    note: 'r=4bet，c=跟注，m=跟注/4bet 混合，s=跟注/全下混合，f=弃牌/跟注混合，n=弃牌；未列在手牌表里的开池牌默认弃牌。'
  });
}

/** 面对 5bet（Hero 4bet 后）与面对 6bet（全下） */
export function vsHigherBetChart(heroPos, tier) {
  const t = Number(tier) === 6 ? 6 : 5;
  const cls = POS_CLASS[String(heroPos || '').toUpperCase()] || 'CO';
  const myAggro = expandProfile((t === 6 ? AGGR_5BET : AGGR_4BET)[cls] || (t === 6 ? AGGR_5BET : AGGR_4BET).CO);
  const heroRange = new Set(myAggro.map(c => c.label));
  const def5 = new Map(expandProfile(DEF_5BET[cls] || DEF_5BET.CO).map(c => [c.label, c.weight]));
  const def6 = new Map(expandProfile(DEF_6BET[cls] || DEF_6BET.CO).map(c => [c.label, c.weight]));
  const freq = new Map();
  for (const label of heroRange) {
    const w5 = def5.get(label) || 0;
    const w6 = def6.get(label) || 0;
    if (t === 5) {
      addFreq(freq, label, 'raise', w6);
      addFreq(freq, label, 'call', Math.max(0, w5 - w6));
      addFreq(freq, label, 'fold', Math.max(0, 1 - w5));
    } else {
      addFreq(freq, label, 'call', w6);
      addFreq(freq, label, 'fold', Math.max(0, 1 - w6));
    }
  }
  return finishChart(freq, heroRange, {
    title: `${heroPos} 4bet 后面对 ${t === 5 ? '5bet' : '6bet 全下'}`,
    source: `AGGR_${t === 6 ? '5BET' : '4BET'} + DEF_${t === 5 ? '5BET' : '6BET'} 图谱（V1.41）`,
    approx: false,
    note: t === 5 ? '面对 5bet 时 Hero 自身范围是 4bet 档：AA/KK/QQ/AKs 继续，其余弃牌，仅极少数牌 6bet 全下。' : '面对 6bet 全下只保留 AA/KK（部分位置含 AKs）。'
  });
}

/** 翻后题库：从 PRACTICE_BANK 场景取决策频率表（支持指定手牌级条件策略） */
export function bankChart(scenarioId, handLabel = null) {
  const sc = PRACTICE_BANK.scenarios[scenarioId];
  if (!sc) return null;
  const freq = new Map(), heroRange = new Set();
  const grid = sc.grid || [];
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const cell = grid[i] && grid[i][j];
    if (!cell) continue;
    const label = classLabel(i, j);
    heroRange.add(label);
    freq.set(label, normalizeFreq(cell));
  }
  const options = (sc.options || []).map((o, i) => ({ ...o, index: i }));
  const raiseIdx = options.map((o, i) => o.freqKey === 'raise' ? i : -1).filter(i => i >= 0);
  const split = sc.raiseSplit && sc.raiseSplit.length ? sc.raiseSplit : raiseIdx.map(() => 1 / Math.max(1, raiseIdx.length));
  const vectors = new Map();
  for (const [label, f] of freq) {
    const vec = options.map(() => 0);
    options.forEach((o, i) => {
      if (o.freqKey === 'fold') vec[i] = f.fold || 0;
      else if (o.freqKey === 'call') vec[i] = f.call || 0;
    });
    raiseIdx.forEach((idx, k) => { vec[idx] = (f.raise || 0) * (split[k] || 0); });
    vectors.set(label, vec);
  }
  /* 焦点手牌用逐手牌精确条件策略覆盖，避免把两个加注档按全范围比例拆分 */
  if (handLabel && sc.hands && sc.hands[handLabel]) {
    const h = sc.hands[handLabel];
    if (Array.isArray(h.strategy) && h.strategy.length === options.length) {
      vectors.set(handLabel, h.strategy.map(a => a.freq || 0));
    }
  }
  return {
    freq, heroRange: Array.from(heroRange), vectors, options,
    title: sc.title, source: sc.meta.source, approx: false, scenario: sc,
    note: sc.note
  };
}

/* ---------------- 课程定义 ---------------- */

const OPT = {
  FOLD: { key: 'fold', label: '弃牌', freqKey: 'fold' },
  CALL: { key: 'call', label: '跟注', freqKey: 'call' },
  CHECK: { key: 'check', label: '过牌', freqKey: 'call' },
  BET: label => ({ key: 'bet', label, freqKey: 'raise' }),
  RAISE: label => ({ key: 'raise', label, freqKey: 'raise' }),
  ALLIN: label => ({ key: 'allin', label, freqKey: 'raise' })
};

export const LESSONS = [
  /* 开池 */
  { id: 'rfi-btn', group: '开池加注', title: 'BTN 开池', subtitle: '9max · 100bb · 无人入池', weight: '极高', kind: 'rfi', pos: 'BTN', size: 9, openTo: 2.5 },
  { id: 'rfi-sb', group: '开池加注', title: 'SB 开池', subtitle: '9max · 100bb · 无人入池', weight: '极高', kind: 'rfi', pos: 'SB', size: 9, openTo: 3 },
  { id: 'rfi-co', group: '开池加注', title: 'CO 开池', subtitle: '9max · 100bb · 无人入池', weight: '高', kind: 'rfi', pos: 'CO', size: 9, openTo: 2.5 },
  { id: 'rfi-utg', group: '开池加注', title: 'UTG 开池', subtitle: '9max · 100bb · 最紧起手范围', weight: '高', kind: 'rfi', pos: 'UTG', size: 9, openTo: 2.5 },
  /* 面对开池 */
  { id: 'vs-open-btn', group: 'VS 开池加注', title: 'BTN 面对 CO 开池', subtitle: '3bet / 跟注 / 弃牌', weight: '高', kind: 'vs_open', pos: 'BTN', openerPos: 'CO', size: 9, openTo: 2.5, threeBetTo: 8.5 },
  { id: 'vs-open-bb', group: 'VS 开池加注', title: 'BB 面对 BTN 开池', subtitle: '盲注防守 · 3bet / 跟注 / 弃牌', weight: '高', kind: 'vs_open', pos: 'BB', openerPos: 'BTN', size: 9, openTo: 2.5, threeBetTo: 9 },
  /* 面对 3bet（用户点名重点） */
  { id: 'vs3-btn-bb', group: 'VS 3Bet', title: 'BTN 开池遭 BB 3bet', subtitle: '位置优势 · 跟注范围最宽', weight: '极高', kind: 'vs3bet', openerPos: 'BTN', reraiserPos: 'BB', size: 9, openTo: 2.5, threeBetTo: 8.5, fourBetTo: 20 },
  { id: 'vs3-btn-sb', group: 'VS 3Bet', title: 'BTN 开池遭 SB 3bet', subtitle: 'SB 3bet 偏紧 · 弃牌率上升', weight: '极高', kind: 'vs3bet', openerPos: 'BTN', reraiserPos: 'SB', size: 9, openTo: 2.5, threeBetTo: 9, fourBetTo: 21 },
  { id: 'vs3-co-btn', group: 'VS 3Bet', title: 'CO 开池遭 BTN 3bet', subtitle: 'OOP 无位置 · fold-heavy', weight: '高', kind: 'vs3bet', openerPos: 'CO', reraiserPos: 'BTN', size: 9, openTo: 2.5, threeBetTo: 8, fourBetTo: 19 },
  { id: 'vs3-co-bb', group: 'VS 3Bet', title: 'CO 开池遭 BB 3bet', subtitle: '盲注 3bet · 混合跟注/4bet', weight: '高', kind: 'vs3bet', openerPos: 'CO', reraiserPos: 'BB', size: 9, openTo: 2.5, threeBetTo: 9, fourBetTo: 21 },
  { id: 'vs3-ep-btn', group: 'VS 3Bet', title: 'UTG 开池遭 BTN 3bet', subtitle: '紧开池 vs 紧 3bet · 最难决策', weight: '极高', kind: 'vs3bet', openerPos: 'UTG', reraiserPos: 'BTN', size: 9, openTo: 2.5, threeBetTo: 8, fourBetTo: 20 },
  { id: 'vs3-ep-bb', group: 'VS 3Bet', title: 'UTG 开池遭 BB 3bet', subtitle: '早期位防守 · 88/99 多为弃牌', weight: '高', kind: 'vs3bet', openerPos: 'UTG', reraiserPos: 'BB', size: 9, openTo: 2.5, threeBetTo: 9.5, fourBetTo: 22 },
  /* 面对更高加注 */
  { id: 'vs4-btn', group: 'VS 4Bet+', title: 'BTN 4bet 后面对 5bet', subtitle: '100bb · 继续范围 ~3%', weight: '中', kind: 'vs_higher', pos: 'BTN', villainPos: 'CO', tier: 5 },
  { id: 'vs5-btn', group: 'VS 4Bet+', title: 'BTN 5bet 后面对 6bet 全下', subtitle: '只留 AA/KK(+AKs)', weight: '中', kind: 'vs_higher', pos: 'BTN', villainPos: 'CO', tier: 6 },
  /* 翻后 3bet 底池（来自真实求解题库） */
  ...(PRACTICE_BANK.lessons || [])
];

export const LESSON_GROUPS = ['开池加注', 'VS 开池加注', 'VS 3Bet', 'VS 4Bet+', '翻后 · 3Bet 底池'];

export function lessonById(id) { return LESSONS.find(l => l.id === id) || null; }

/* ---------------- 随机发牌（V1.43）与确定性题目生成 ---------------- */

/** 生成 32 位随机种子；同一 seed 可完全复现同一道题（用于错题本重做） */
export function randomSeed() {
  const a = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(a);
  else a[0] = Math.floor(Math.random() * 4294967296);
  return a[0] >>> 0;
}
export function mulberry32(seed) {
  let a = (Number(seed) || 0) >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** 按组合数权重从手牌类别池随机抽一张 */
export function weightedLabel(rng, labels) {
  const weights = labels.map(l => classCombos(l));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < labels.length; i++) {
    r -= weights[i];
    if (r < 0) return labels[i];
  }
  return labels[labels.length - 1];
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < String(s).length; i++) { h ^= String(s).charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** 把关卡的手牌池按强度分层确定性洗牌，保证同关卡连续题目不重复且覆盖价值/混合/边缘档 */
function orderedPool(chart, lessonId) {
  const labels = chart.heroRange.slice().sort((a, b) => (STRENGTH_MAP.get(b) || 0) - (STRENGTH_MAP.get(a) || 0));
  // 把强牌、中档、弱牌交错，避免前几题全是 AA/KK
  const n = labels.length;
  const stride = Math.max(1, Math.floor(n / 12));
  const out = [];
  const used = new Set();
  for (let k = 0; k < stride && out.length < n; k++) {
    for (let i = k; i < n && out.length < n; i += stride) {
      if (!used.has(labels[i])) { used.add(labels[i]); out.push(labels[i]); }
    }
  }
  // 关卡内固定旋转，保持每题不同
  const rot = hashStr(lessonId) % Math.max(1, out.length);
  return out.slice(rot).concat(out.slice(0, rot));
}

/** 翻前题目的牌桌行动序列（给 UI 展示底池与位置，不参与图谱判分） */
function preflopActions(lesson, heroCards) {
  const hero = lesson.openerPos || lesson.pos;
  const vill = lesson.reraiserPos || lesson.openerPos || 'BB';
  const acts = [];
  const push = (actor, type, amountBB) => acts.push({ street: 'PREFLOP', actor, type, amountBB });
  if (lesson.kind === 'rfi') {
    const order = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    const myIdx = order.indexOf(hero);
    for (let i = 0; i < myIdx; i++) push(order[i], 'FOLD');
    push(hero, 'RAISE_TO', lesson.openTo);
    return acts;
  }
  if (lesson.kind === 'vs_open') {
    const order = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    const opIdx = order.indexOf(lesson.openerPos);
    const myIdx = order.indexOf(hero);
    for (let i = 0; i < opIdx; i++) push(order[i], 'FOLD');
    push(lesson.openerPos, 'RAISE_TO', lesson.openTo);
    for (let i = opIdx + 1; i < myIdx; i++) push(order[i], 'FOLD');
    return acts;
  }
  if (lesson.kind === 'vs3bet') {
    const order = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    const opIdx = order.indexOf(lesson.openerPos);
    const rIdx = order.indexOf(lesson.reraiserPos);
    for (let i = 0; i < opIdx; i++) push(order[i], 'FOLD');
    push(lesson.openerPos, 'RAISE_TO', lesson.openTo);
    for (let i = opIdx + 1; i < rIdx; i++) push(order[i], 'FOLD');
    push(lesson.reraiserPos, 'RAISE_TO', lesson.threeBetTo);
    return acts;
  }
  if (lesson.kind === 'vs_higher') {
    push('BTN', 'RAISE_TO', 2.5);
    push('CO', 'RAISE_TO', 8);
    push('BTN', 'RAISE_TO', 20);
    if (lesson.tier === 6) {
      push('CO', 'RAISE_TO', 44);
      push('BTN', 'ALLIN', 100);
      push('CO', 'ALLIN', 100);
    } else {
      push('CO', 'RAISE_TO', 52);
    }
    return acts;
  }
  return acts;
}

/** 生成一道练习题。n 为关卡内题号（0,1,2…），确定性可复现。 */
export function generateQuestion(lesson, n = 0) {
  if (!lesson) return null;
  const idx = Math.abs(Math.floor(n)) || 0;
  const qid = `${lesson.id}#${idx}`;
  if (lesson.kind === 'postflop') {
    const sc = PRACTICE_BANK.scenarios[lesson.scenarioId];
    if (!sc) return null;
    const labels = Object.keys(sc.hands || {});
    if (!labels.length) return null;
    const handLabel = labels[idx % labels.length];
    const h = sc.hands[handLabel];
    const chart = bankChart(lesson.scenarioId, handLabel);
    return {
      qid, lessonId: lesson.id, lessonTitle: lesson.title, group: lesson.group,
      source: chart.source, note: chart.note, chart,
      kind: 'postflop', handLabel, heroCards: h.cards.slice(), board: sc.board.slice(),
      hand: {
        id: 'practice_' + qid, game: 'NLHE', stakes: { sb: 1, bb: 2 },
        tableSize: sc.tableSize || 6, positions: sc.positions,
        heroCards: h.cards.slice(), board: sc.board.slice(), deadCards: [],
        actions: sc.actions.slice(), stackBB: sc.stackBB || 100,
        sizes: sc.sizes || [0.33, 0.67], mode: 'gto', preset: 'fast'
      },
      options: sc.options.map((o, i) => ({ ...o, index: i })),
      meta: { scenarioId: lesson.scenarioId, pot: sc.pot, facingBet: sc.facingBet, boardText: sc.board.join(' '), solver: sc.meta }
    };
  }
  return preflopQuestion(lesson, qid, idx, null);
}

/** 按关卡构造翻前决策频率表 */
export function preflopChartFor(lesson) {
  let options;
  if (lesson.kind === 'rfi') {
    options = [OPT.FOLD, OPT.RAISE(`加注 ${lesson.openTo} BB`)];
    return attachOptions(rfiChart(lesson.pos, lesson.size), options);
  } else if (lesson.kind === 'vs_open') {
    options = [OPT.FOLD, OPT.CALL, OPT.RAISE(`3bet ${lesson.threeBetTo} BB`)];
    return attachOptions(vsOpenChart(lesson.pos, lesson.openerPos, lesson.size), options);
  } else if (lesson.kind === 'vs3bet') {
    options = [OPT.FOLD, OPT.CALL, OPT.RAISE(`4bet ${lesson.fourBetTo} BB`)];
    return attachOptions(vs3betChart(lesson.openerPos, lesson.reraiserPos), options);
  } else if (lesson.kind === 'vs_higher') {
    options = lesson.tier === 6 ? [OPT.FOLD, OPT.CALL] : [OPT.FOLD, OPT.CALL, OPT.ALLIN('6bet 全下')];
    return attachOptions(vsHigherBetChart(lesson.pos, lesson.tier), options);
  }
  return null;
}

function preflopQuestion(lesson, qid, idx, seed) {
  const chart = preflopChartFor(lesson);
  if (!chart) return null;
  const options = chart.options;
  const hero = lesson.openerPos || lesson.pos;
  const villain = lesson.villainPos || lesson.reraiserPos || lesson.openerPos || 'BB';
  let handLabel, pick;
  if (seed != null) {
    // V1.43 随机发牌：按组合数加权抽类别，再随机抽花色组合
    const rng = mulberry32(seed);
    const pool = chart.fullDeck ? ALL_LABELS : chart.heroRange;
    if (!pool.length) return null;
    handLabel = weightedLabel(rng, pool);
    pick = Math.floor(rng() * 64);
  } else {
    const pool = orderedPool(chart, lesson.id);
    if (!pool.length) return null;
    handLabel = pool[idx % pool.length];
    pick = Math.floor(idx / pool.length);
  }
  const heroCards = labelToCards(handLabel, [], pick);
  if (!heroCards || heroCards.length !== 2) return null;
  const hand = {
    id: 'practice_' + qid, game: 'NLHE', stakes: { sb: 1, bb: 2 },
    tableSize: lesson.size || 9, positions: { hero, villain },
    heroCards: heroCards.slice(), board: [], deadCards: [],
    actions: preflopActions(lesson, heroCards), stackBB: 100,
    sizes: [0.33, 0.67], mode: 'gto', preset: 'fast'
  };
  return {
    qid, seed: seed == null ? undefined : seed,
    lessonId: lesson.id, lessonTitle: lesson.title, group: lesson.group,
    source: chart.source, note: chart.note, chart,
    kind: lesson.kind, handLabel, heroCards, board: [],
    hand, options,
    meta: { tier: lesson.kind === 'vs_higher' ? lesson.tier : undefined, pot: deriveState(hand, hand.actions.length).pot }
  };
}

/** V1.43：按随机种子发一道翻前题（翻后由 practice-random.js 实时求解） */
export function generateRandomQuestion(lesson, seed = randomSeed()) {
  if (!lesson || lesson.kind === 'postflop') return null;
  const s = (Number(seed) || 0) >>> 0;
  return preflopQuestion(lesson, `${lesson.id}#r${s}`, 0, s);
}

/* ---------------- 判分与「不同选择代表的范围」 ---------------- */

/** 按逐动作手牌级频率判分：主策略=正确；混合等价=可接受；其余=错误 */
export function gradeAnswer(question, chosenIndex) {
  const opts = question.options;
  const vec = question.chart.vectors.get(question.handLabel) || opts.map(() => 0);
  const bestFreq = Math.max(...vec);
  const bestIndices = vec.map((v, i) => v >= bestFreq - 0.02 ? i : -1).filter(i => i >= 0);
  const chosenFreq = vec[chosenIndex] || 0;
  const status = bestIndices.includes(chosenIndex) ? (chosenFreq >= 0.9 ? 'correct' : 'mixed') : 'wrong';
  const bestLabel = opts[bestIndices[0]] ? opts[bestIndices[0]].label : '';
  const chosenLabel = opts[chosenIndex] ? opts[chosenIndex].label : String(chosenIndex);
  // 翻后题库有逐手牌 EV（手牌级口径），翻前图谱没有 EV，不编造
  let evLossBB = null, eqVsVillainRange = null;
  if (question.kind === 'postflop') {
    const sc = PRACTICE_BANK.scenarios[question.meta.scenarioId];
    const h = question.focus || (sc && sc.hands && sc.hands[question.handLabel]);
    if (h && Array.isArray(h.strategy)) {
      eqVsVillainRange = h.equityVsVillainRange;
      const bestEV = Math.max(...h.strategy.map(a => a.ev || 0));
      const chosenStrat = h.strategy[chosenIndex];
      if (chosenStrat && chosenStrat.ev != null) evLossBB = Math.max(0, +(bestEV - chosenStrat.ev).toFixed(2));
    }
  }
  return {
    status, chosenIndex, chosenKey: opts[chosenIndex] ? opts[chosenIndex].key : '',
    chosenLabel, chosenFreq, bestFreq, bestIndices,
    bestKeys: bestIndices.map(i => opts[i].freqKey), bestLabel,
    freqs: vec,
    evLossBB, eqVsVillainRange,
    explanation: buildExplanation(question, status, chosenFreq, bestLabel, bestFreq, evLossBB)
  };
}

function buildExplanation(q, status, chosenFreq, bestLabel, bestFreq, evLossBB) {
  const label = q.handLabel;
  const head = status === 'correct'
    ? `正确。${label} 在该节点的 GTO 主策略是「${bestLabel}」（频率 ${(bestFreq * 100).toFixed(0)}%）。`
    : status === 'mixed'
      ? `可接受混合。${label} 在 GTO 下按频率混合，「${bestLabel}」${(bestFreq * 100).toFixed(0)}% / 你的选择 ${(chosenFreq * 100).toFixed(0)}%，两者都在均衡混合带内。`
      : `错误。${label} 应以「${bestLabel}」为主（${(bestFreq * 100).toFixed(0)}%），你的选择仅占 ${(chosenFreq * 100).toFixed(0)}%。`;
  const ev = evLossBB != null ? ` 手牌级 EV 损失约 ${evLossBB.toFixed(2)} BB（所选动作相对最优动作）。` : '';
  return head + ev + ` 依据：${q.source}。`;
}

/** 某一选项对应的 13×13 范围矩阵 + 统计（与热力图/组合清单同源） */
export function optionRange(question, optionIndex) {
  const matrix = emptyMatrix();
  let combos = 0, seat = 0, heroRangeCombos = 0;
  const labels = [];
  const nodeRange = question.chart.fullDeck ? ALL_LABELS : (question.chart.heroRange || []);
  const nodeCombos = nodeRange.reduce((a, l) => a + classCombos(l), 0);
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const label = classLabel(i, j);
    const vec = question.chart.vectors.get(label);
    const w = vec ? (vec[optionIndex] || 0) : 0;
    if (w <= 0) continue;
    const c = classCombos(label);
    matrix[i][j] = +w.toFixed(3);
    combos += c * w;
    if (w >= 0.5) seat += c;
    labels.push({ label, weight: w, combos: c });
  }
  labels.sort((a, b) => b.weight - a.weight || (STRENGTH_MAP.get(b.label) || 0) - (STRENGTH_MAP.get(a.label) || 0));
  return {
    key: optionIndex, matrix,
    effCombos: Math.round(combos), seatCombos: seat,
    pctFull: +(combos / 1326 * 100).toFixed(1),
    pctHeroRange: nodeCombos ? +(combos / nodeCombos * 100).toFixed(1) : 0,
    heroRangeCombos: nodeCombos,
    always: labels.filter(x => x.weight >= 0.9).map(x => x.label),
    mixed: labels.filter(x => x.weight > 0 && x.weight < 0.9).map(x => ({ label: x.label, weight: x.weight }))
  };
}

/* ---------------- 掌握度 / 错题本（localStorage，绝不触碰业务台账） ---------------- */
/** V1.43：每个场景需累计答对（含可接受混合）20 题才算通过并解锁下一关 */
export const PASS_TARGET = 20;
const STATE_KEY = 'poker_practice_state_v1';
const DEFAULT_STATE = { mastery: {}, mistakes: [], totalAnswered: 0, unlockedAll: false };

export function loadPracticeState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_STATE, mastery: {}, mistakes: [] };
    return {
      mastery: raw.mastery && typeof raw.mastery === 'object' ? raw.mastery : {},
      mistakes: Array.isArray(raw.mistakes) ? raw.mistakes : [],
      totalAnswered: Number(raw.totalAnswered) || 0,
      unlockedAll: !!raw.unlockedAll
    };
  } catch { return { ...DEFAULT_STATE, mastery: {}, mistakes: [] }; }
}
export function savePracticeState(s) {
  try { localStorage.setItem(STATE_KEY, JSON.stringify(s || DEFAULT_STATE)); } catch { /* 隐私模式忽略 */ }
}
export function masteryOf(state, lessonId) {
  const m = (state && state.mastery && state.mastery[lessonId]) || { correct: 0, total: 0 };
  const correct = Number(m.correct) || 0, total = Number(m.total) || 0;
  return { correct, total, pct: total ? Math.round(correct / total * 100) : null, passed: correct >= PASS_TARGET };
}
export function isLessonPassed(state, lessonId) {
  return masteryOf(state, lessonId).passed;
}
export function isLessonUnlocked(state, index) {
  if (!state || state.unlockedAll || index <= 0) return true;
  return isLessonPassed(state, LESSONS[index - 1].id);
}
export function recordPracticeAnswer(state, question, grade) {
  const s = state || { ...DEFAULT_STATE, mastery: {}, mistakes: [] };
  const m = s.mastery[question.lessonId] || { correct: 0, total: 0 };
  m.total = (Number(m.total) || 0) + 1;
  if (grade.status === 'correct' || grade.status === 'mixed') m.correct = (Number(m.correct) || 0) + 1;
  s.mastery[question.lessonId] = m;
  s.totalAnswered = (Number(s.totalAnswered) || 0) + 1;
  if (grade.status === 'wrong') {
    s.mistakes = s.mistakes.filter(x => x.qid !== question.qid);
    s.mistakes.unshift({
      qid: question.qid, seed: question.seed, lessonId: question.lessonId, lessonTitle: question.lessonTitle,
      handLabel: question.handLabel, heroCards: question.heroCards.slice(),
      board: (question.board || []).slice(),
      optionLabels: (question.options || []).map(o => o.label),
      chosen: grade.chosenIndex, correct: grade.bestIndices.slice(),
      at: new Date().toISOString()
    });
    s.mistakes = s.mistakes.slice(0, 200);
  } else {
    s.mistakes = s.mistakes.filter(x => x.qid !== question.qid);
  }
  savePracticeState(s);
  return s;
}
