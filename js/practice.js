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
/* V1.44（P2）：移除未使用的 SUIT_SYM 导入（牌面花色符号由 practice-ui.js 负责渲染）；
 * 顺带把 expandSpec / classIndex 一并清掉（脚本核验均无引用）。 */
import { RANKS, SUITS, classLabel, emptyMatrix, rankStrength, mulberry32 } from './cards.js?v=1.44.4';
import {
  RFI_9MAX, RFI_6MAX, RFI_BB_APPROX, AGGR_3BET, AGGR_4BET, AGGR_5BET,
  DEF_5BET, DEF_6BET, expandProfile, classCombos
} from './preflop-ranges.js?v=1.44.4';
import {
  V3BET_PROFILES, v3betProfile, coldCallClassWeight, buildColdCallRangeMatrix
} from './range-by-action.js?v=1.44.4';
import { deriveState } from './hand.js?v=1.44.4';
import { presetMatrix } from './cards.js?v=1.44.4';
export { V3BET_PROFILES, v3betProfile };
import { PRACTICE_BANK } from './practice-bank.js?v=1.44.4';
/* V1.44（P1-11）：复用 practice-random 的可剥削度分级（该模块不反向依赖本文件，无循环） */
import { convergenceGrade as convergenceGradeOf } from './practice-random.js?v=1.44.4';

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

/**
 * 面对开池：3bet（AGGR_3BET）+ 平跟（冷跟注）+ 弃牌
 *
 * V1.44 修正：旧实现收了 openerPos 却完全不用（只在拼 title 时出现），冷跟注部分
 * 直接把 coldCallClassWeight 的**全部 78 个非零类别**铺满，不做任何宽度截断。
 * 实测 BB vs BTN 2.5x 跟注只有 9.5%（GTO 约 38%，复盘页 targetColdCallPct 锚点 39.6%），
 * 400 题抽检 GTO 主策略分布 fold 338 / call 42 / raise 20 —— 用户选「跟注」约 90% 被判错，
 * 属于教学方向性错误。
 *
 * 修法：与复盘页同源，改用 buildColdCallRangeMatrix（已实现「跳过装不下的继续填」+
 * 「挤掉低权重换入大类别」两阶段填充）。该函数的输出矩阵**与 hand.ranges 无关**
 * （实测 base=btn/bb/all 三种预设产出完全相同的矩阵），只依赖 targetColdCallPct
 * 的目标组合数与平跟倾向表，因此练习模块可以安全复用。
 *
 * 口径：矩阵值 = w0 × 位置乘子 × 开池方乘子 × 风格，可能是 0~3.3 的加权值（复盘页用它
 * 做「是否进范围」的阈值判断，matrixToCombos 的 minWeight=0.02）。练习需要的是**频率**，
 * 故 clamp 到 [0,1] 后作为平跟频率；与 3bet 频率按 (1 - r) 拆分，三路和恒为 1。
 *
 * 已知边界（非本模块引入）：平跟倾向表容量上限 422 组合（31.8%），BB vs BTN 的
 * 39.6% 目标（525 组合）复盘页自身也装不满，实际跟注约 19%。这是既有模型边界。
 */
export function vsOpenChart(heroPos, openerPos, tableSize = 9, openTo = 2.5, stackBB = 100) {
  const hero = String(heroPos || '').toUpperCase();
  const opener = String(openerPos || '').toUpperCase();
  const cls = POS_CLASS[hero] || 'CO';
  const aggr = AGGR_3BET[cls] || AGGR_3BET.CO;
  const freq = new Map();
  for (const c of expandProfile(aggr)) {
    addFreq(freq, c.label, 'raise', c.weight);
    if (c.weight < 1) addFreq(freq, c.label, 'fold', 1 - c.weight);
  }
  /* 构造「假想 Hero 已冷跟注」的最小牌谱，让 buildColdCallRangeMatrix 走真实派生链
   * （preflopCallerInfo 需要目标方有 CALL 且自身无加注）。side='hero' 表示派生 Hero 的范围。 */
  const coldHand = {
    stakes: { sb: 1, bb: 2 }, tableSize: Number(tableSize) === 6 ? 6 : 9,
    positions: { hero, villain: opener }, stackBB,
    ranges: { hero: presetMatrix('btn'), villain: presetMatrix('btn') },
    actions: [
      { street: 'PREFLOP', actor: opener, type: 'RAISE_TO', amountBB: openTo },
      { street: 'PREFLOP', actor: hero, type: 'CALL', amountBB: openTo }
    ]
  };
  const cold = buildColdCallRangeMatrix(coldHand, coldHand.actions.length, { side: 'hero', styleWidth: 1, stackBB });
  const coldPct = cold ? cold.target.pct : null;
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const label = classLabel(i, j);
    const cur = freq.get(label) || emptyFreq();
    const r = cur.raise || 0;
    if (r >= 1) continue;
    const w = cold ? Math.min(1, Math.max(0, cold.matrix[i][j] || 0)) : 0;
    addFreq(freq, label, 'call', w * (1 - r));
    addFreq(freq, label, 'fold', (1 - w) * (1 - r));
  }
  return finishChart(freq, ALL_LABELS, {
    title: `${hero} 面对 ${opener} 开池`,
    source: `AGGR_3BET 加注方图谱 + 冷跟注平跟倾向表（V1.41 · 目标平跟宽度 ${coldPct == null ? '—' : coldPct.toFixed(1) + '%'}）`,
    approx: false, fullDeck: true, coldCallTargetPct: coldPct,
    note: '3bet 为极化范围（AA/KK/QQ/AK 价值 + A5s 等阻断诈唬）；平跟为位置对感知的冷跟注范围'
      + '（宽度由复盘页同源的 targetColdCallPct 决定，含「跳过装不下的继续填」两阶段填充）；其余弃牌。'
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
    s: { call: 0.5, raise: 0.5 }, f: { fold: 0.5, call: 0.5 },
    /* V1.44.1：来源「Half fold, half raise」独立成档（如 BTN>SB 的 ATo、CO>BB 的 K5s），
     * 不能塞进 f（半弃半跟）—— 那会把「加注」误教成「跟注」。 */
    h: { fold: 0.5, raise: 0.5 }, n: { fold: 1 }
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
    note: 'r=4bet（含「半 4bet 半全下」），c=跟注，m=跟注/4bet 混合，s=跟注/全下混合，f=弃牌/跟注混合，h=弃牌/4bet 混合，n=弃牌；未列在手牌表里的开池牌默认弃牌。'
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
/* V1.44（P2）：mulberry32 原本在 cards.js / practice.js / practice-random.js 三处各写一份
 * （cards.js 用 `a |= 0` 写法，另两处用 `>>> 0`，虽逐位等价但易分叉）。
 * 现统一复用 cards.js 的实现并 re-export，保持既有 import 路径不变。
 * 已核验：7 个 seed × 200 次逐位等价。 */
export { mulberry32 };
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

const PREFLOP_ORDER = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];

/** Hero 位置：vs3bet 的 Hero 是开池方（openerPos），其余关卡用 pos
 *  V1.44 修正：旧实现无条件 `lesson.openerPos || lesson.pos`，把 vs_open 的**对手**（开池方）
 *  当成了 Hero —— 实测 vs-open-btn 产出 hero=CO / villain=CO（位置相同，非法牌谱）。 */
function heroPosOf(lesson) {
  return lesson.kind === 'vs3bet' ? lesson.openerPos : lesson.pos;
}
/** 对手位置：vs_open → 开池方；vs3bet → 3bet 方；vs_higher → villainPos；rfi → 剩 BB */
function villainPosOf(lesson) {
  if (lesson.kind === 'vs_open') return lesson.openerPos;
  if (lesson.kind === 'vs3bet') return lesson.reraiserPos;
  return lesson.villainPos || 'BB';
}

/** 翻前题目的牌桌行动序列（给 UI 展示底池与位置，不参与图谱判分）
 *
 *  口径（V1.44 修正）：actions 只含 **Hero 决策之前** 的历史，最后一条必须是对手的动作。
 *  · 旧实现把 Hero 自己的待决策动作也 push 进去（rfi / vs_open / vs_higher 末条都是 Hero 自己），
 *    → meta.pot 把 Hero 尚未投入的筹码算进底池（实测 rfi-btn 3.5 vs 决策点 1.5、
 *      vs-open-btn 4 vs 1.5、vs3-btn-bb 11 vs 3.5、vs4-btn 73 vs 29、vs5-btn 201 vs 145），
 *    且 UI 行动日志把「未来动作」当历史展示。
 *  · tier 6 旧序列 `BTN ALLIN 100 → CO ALLIN 100` 物理非法：Hero 已全下后对手不可能再「全下」
 *    （实测决策点 stack=0、rem.villain=56）。正确序列是 CO 开池 → BTN 3bet → CO 4bet →
 *    BTN 5bet → CO 6bet 全下，Hero 面对全下（与 vsHigherBetChart 的 AGGR_5BET + DEF_6BET 口径一致）。
 *  Hero 自己的**过去**动作仍要保留（vs3bet 的开池、vs_higher 的 4bet/5bet）。
 */
function preflopActions(lesson, heroCards) {
  const acts = [];
  const push = (actor, type, amountBB) => acts.push({ street: 'PREFLOP', actor, type, amountBB });
  const hero = heroPosOf(lesson);
  const villain = villainPosOf(lesson);
  const heroIdx = PREFLOP_ORDER.indexOf(hero);
  const foldRange = (from, to) => { for (let i = from; i < to; i++) push(PREFLOP_ORDER[i], 'FOLD', null); };

  if (lesson.kind === 'rfi') {
    /* 前面位置全部弃牌，轮到 Hero（底池 = 盲注 1.5 BB） */
    foldRange(0, heroIdx);
    return acts;
  }
  if (lesson.kind === 'vs_open') {
    const opIdx = PREFLOP_ORDER.indexOf(lesson.openerPos);
    foldRange(0, opIdx);
    push(lesson.openerPos, 'RAISE_TO', lesson.openTo);
    foldRange(opIdx + 1, heroIdx);
    return acts;
  }
  if (lesson.kind === 'vs3bet') {
    /* Hero 是开池方（过去动作），对手 3bet 后轮到 Hero */
    const opIdx = PREFLOP_ORDER.indexOf(lesson.openerPos);
    const rIdx = PREFLOP_ORDER.indexOf(lesson.reraiserPos);
    foldRange(0, opIdx);
    push(lesson.openerPos, 'RAISE_TO', lesson.openTo);
    foldRange(opIdx + 1, rIdx);
    push(lesson.reraiserPos, 'RAISE_TO', lesson.threeBetTo);
    return acts;
  }
  if (lesson.kind === 'vs_higher') {
    if (lesson.tier === 6) {
      /* Hero = 5bet 方（AGGR_5BET 口径）：CO 开池 → BTN 3bet → CO 4bet → BTN 5bet → CO 6bet 全下 */
      push(villain, 'RAISE_TO', 2.5);
      push(hero, 'RAISE_TO', 8);
      push(villain, 'RAISE_TO', 20);
      push(hero, 'RAISE_TO', 44);
      push(villain, 'ALLIN', 100);
    } else {
      /* Hero = 4bet 方（AGGR_4BET 口径）：BTN 开池 → CO 3bet → BTN 4bet → CO 5bet */
      push(hero, 'RAISE_TO', 2.5);
      push(villain, 'RAISE_TO', 8);
      push(hero, 'RAISE_TO', 20);
      push(villain, 'RAISE_TO', 52);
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
      /* V1.44（P1-11）：固定题库同样带上 convergence 分级与 targetMbb，
       * 让 UI 的求解精度提示对随机题与固化题一致生效。 */
      meta: {
        scenarioId: lesson.scenarioId, pot: sc.pot, facingBet: sc.facingBet, boardText: sc.board.join(' '),
        solver: {
          ...sc.meta,
          targetMbb: sc.meta && sc.meta.targetMbb != null ? sc.meta.targetMbb : 1,
          convergence: convergenceGradeOf(sc.meta && sc.meta.exploitabilityMbb, sc.meta && sc.meta.converged)
        }
      }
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
    return attachOptions(vsOpenChart(lesson.pos, lesson.openerPos, lesson.size, lesson.openTo, 100), options);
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
  const hero = heroPosOf(lesson);
  const villain = villainPosOf(lesson);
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

/** 按逐动作手牌级频率判分：主策略=正确；混合等价=可接受；其余=错误
 *  V1.44：新增 `invalid` 状态 —— 向量缺失 / 全零 / 选项越界时**拒绝判分**，
 *  不再退化成「可接受混合」（旧实现会误计入通关数，见下）。 */
export function gradeAnswer(question, chosenIndex) {
  const opts = question.options || [];
  const raw = question.chart && question.chart.vectors ? question.chart.vectors.get(question.handLabel) : undefined;
  /* V1.44 数据完整性防线：旧实现 `vectors.get(label) || opts.map(() => 0)` 在向量缺失时
   * 退化为全 0 → bestFreq=0 → `v >= 0 - 0.02` 让**全部选项**进入 bestIndices
   * → 任何选择都走 mixed 分支（chosenFreq 0 < 0.9）并被 recordPracticeAnswer 计入通关数。
   * 实测：vec=[0,0] → mixed；vec=[0,0,0,0] → mixed。现改为返回 invalid，不计入任何统计。 */
  const vecOk = Array.isArray(raw) && raw.length === opts.length && opts.length > 0 && raw.some(v => v > 0);
  /* chosenIndex 只接受「数字或纯数字字符串」：Number(null)=0 / Number(true)=1 / Number('')=0
   * 都会静默变成合法下标，必须显式挡掉。 */
  const isNumLike = typeof chosenIndex === 'number'
    ? Number.isFinite(chosenIndex)
    : (typeof chosenIndex === 'string' && chosenIndex.trim() !== '' && Number.isFinite(Number(chosenIndex)));
  const ci = isNumLike ? Number(chosenIndex) : NaN;
  const idxOk = Number.isInteger(ci) && ci >= 0 && ci < opts.length;
  if (!vecOk || !idxOk) {
    const reason = !idxOk ? 'bad_choice'
      : !Array.isArray(raw) ? 'no_vector'
        : raw.length !== opts.length ? 'vec_len_mismatch' : 'zero_vector';
    return {
      status: 'invalid', invalidReason: reason,
      chosenIndex, chosenKey: '', chosenLabel: String(chosenIndex),
      chosenFreq: 0, bestFreq: 0, bestIndices: [], bestKeys: [], bestLabel: '',
      freqs: Array.isArray(raw) ? raw : opts.map(() => 0),
      evLossBB: null, eqVsVillainRange: null,
      explanation: !idxOk
        ? `无效作答：选项序号 ${String(chosenIndex)} 超出范围（本节点共 ${opts.length} 个选项），未计分。`
        : `题目数据缺失（${reason}）：${question.handLabel} 在该节点没有可用的逐动作频率，未计分。请返回关卡重新抽题。`
    };
  }
  const vec = raw;
  const bestFreq = Math.max(...vec);
  const bestIndices = vec.map((v, i) => v >= bestFreq - 0.02 ? i : -1).filter(i => i >= 0);
  const chosenFreq = vec[ci] || 0;
  const status = bestIndices.includes(ci) ? (chosenFreq >= 0.9 ? 'correct' : 'mixed') : 'wrong';
  /* V1.44（P1-7）：bestIndices 是按下标升序的「并列最优集合」，bestIndices[0] 不一定是
   * 频率最高的那个 —— 实测 vec=[0.45,0,0.47] 时 bestIndices=[0,2]，旧实现取 [0] 报
   * 「AA 应以弃牌为主（47%）」，而真 argmax 是加注。文案一律取 argmax。 */
  const argmax = vec.indexOf(bestFreq);
  const bestLabel = opts[argmax] ? opts[argmax].label : '';
  const chosenLabel = opts[ci].label;
  // 翻后题库有逐手牌 EV（手牌级口径），翻前图谱没有 EV，不编造
  let evLossBB = null, eqVsVillainRange = null;
  if (question.kind === 'postflop') {
    const sc = PRACTICE_BANK.scenarios[question.meta.scenarioId];
    const h = question.focus || (sc && sc.hands && sc.hands[question.handLabel]);
    if (h && Array.isArray(h.strategy)) {
      eqVsVillainRange = h.equityVsVillainRange;
      const bestEV = Math.max(...h.strategy.map(a => a.ev || 0));
      const chosenStrat = h.strategy[ci];
      if (chosenStrat && chosenStrat.ev != null) evLossBB = Math.max(0, +(bestEV - chosenStrat.ev).toFixed(2));
    }
  }
  return {
    status, chosenIndex: ci, chosenKey: opts[ci].key,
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

/** V1.44.3：三路合并范围表数据源 —— 每格同时给出 弃/跟/加 频率 + 是否在 Hero 范围内。
 *  随机翻后题用 chart.classStrategy（手牌级逐组合策略均值，与正式复盘页频率详情同源）；
 *  固化题库 / 翻前题由 chart.vectors 按 freqKey 汇总。
 *  焦点手牌格一律取 chart.vectors.get(handLabel) 汇总（与判分、频率表同源）。
 *  inRange=false 的手牌是「翻前不在 Hero 范围内」，不是「在该节点选择弃牌」，UI 用斜纹区分。 */
export function unifiedRangeChart(q) {
  const chart = q && q.chart;
  if (!chart) return null;
  const opts = chart.options || [];
  const cs = chart.classStrategy || null;
  const hm = chart.heroRangeMatrix || null;
  const heroSet = Array.isArray(chart.heroRange) ? new Set(chart.heroRange) : null;
  const focusVec = chart.vectors && q.handLabel ? chart.vectors.get(q.handLabel) : null;
  const vecThree = vec => {
    const o = { fold: 0, call: 0, raise: 0 };
    opts.forEach((opt, i) => {
      const k = opt && opt.freqKey;
      if (k === 'fold' || k === 'call' || k === 'raise') o[k] += (vec && vec[i]) || 0;
    });
    const s = o.fold + o.call + o.raise;
    return s > 0 ? { fold: o.fold / s, call: o.call / s, raise: o.raise / s } : null;
  };
  const grid = Array.from({ length: 13 }, () => new Array(13).fill(null));
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const label = classLabel(i, j);
    let inRange;
    if (hm) inRange = ((hm[i] && hm[i][j]) || 0) > 0;
    /* fullDeck 表示全牌堆都是合法决策空间（如开池题里的「100% 弃牌」是真实答案），
     * 不能把非开池手牌标成斜纹「不在范围」；优先于 heroRange 判定。 */
    else if (chart.fullDeck) inRange = true;
    else if (heroSet) inRange = heroSet.has(label);
    else inRange = !!(chart.vectors && chart.vectors.has(label));
    let three = cs && cs[i] && cs[i][j] ? cs[i][j] : vecThree(chart.vectors && chart.vectors.get(label));
    if (label === q.handLabel && focusVec) three = vecThree(focusVec) || three;
    grid[i][j] = {
      inRange: !!inRange,
      fold: three ? three.fold : 0,
      call: three ? three.call : 0,
      raise: three ? three.raise : 0
    };
  }
  /* V1.44.4：口径标签以 chart.strategyLevel 为准（此前只看 classStrategy 是否非空，
   * 桶级回退网格也会被误标为「逐花色组合手牌级」）。 */
  const level = chart.strategyLevel || (cs ? 'combo' : 'bucket');
  return { grid, level: level === 'combo' && cs ? 'combo' : 'bucket' };
}

/* ---------------- 掌握度 / 错题本（localStorage，绝不触碰业务台账） ---------------- */
/** V1.43：每个场景需累计答对（含可接受混合）20 题才算通过并解锁下一关 */
export const PASS_TARGET = 20;
const STATE_KEY = 'poker_practice_state_v1';
/* V1.44：answered —— 已计入掌握度的题目列表（{qid, lessonId, right}），用于**按题去重**。
 * 旧实现无去重：「重看本题」只清 grade 不清 question，同一 qid 连答 20 次即通关
 * （实测 {correct:20,total:20,passed:true}），通关门槛形同虚设。
 * 现规则：每题只计一次分，重复作答按最新结果改写（见 recordPracticeAnswer）。 */
const DEFAULT_STATE = { mastery: {}, mistakes: [], totalAnswered: 0, unlockedAll: false, answered: [] };
/** answered 只保留最近 N 条（远大于单关 20 题所需，避免无限增长） */
const ANSWERED_KEEP = 2000;

export function loadPracticeState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_STATE, mastery: {}, mistakes: [] };
    return {
      mastery: raw.mastery && typeof raw.mastery === 'object' ? raw.mastery : {},
      mistakes: Array.isArray(raw.mistakes) ? raw.mistakes : [],
      totalAnswered: Number(raw.totalAnswered) || 0,
      unlockedAll: !!raw.unlockedAll,
      answered: Array.isArray(raw.answered)
        ? raw.answered.filter(x => x && typeof x === 'object' && typeof x.qid === 'string')
          .map(x => ({ qid: x.qid, lessonId: x.lessonId || '', right: !!x.right }))
        : []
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
/** 该题是否已计入过掌握度（V1.44：用于按题去重） */
export function isAnswered(state, qid) {
  const list = state && Array.isArray(state.answered) ? state.answered : [];
  return !!qid && list.some(x => x && x.qid === qid);
}
/**
 * 记录一次作答。V1.44：**按 qid 去重 —— 每题只计一次分**。
 * 旧实现无去重：「重看本题」只清 grade 不清 question，同一 qid 连答 20 次即通关
 * （实测 {correct:20,total:20,passed:true}），通关门槛形同虚设。
 *
 * 现规则（替换语义，保留错题本重做的学习价值）：
 *  · 首次作答 → total += 1，correct 按结果累加，并记入 answered。
 *  · 重复作答（重看本题 / 错题重做）→ total 不变；correct **按该题最新结果改写**
 *    （先减去上次计入的 1，再按本次结果加回），即「每题 1 分，以最新作答为准」。
 *  · 无 qid 的异常题目退回旧行为（逐次计数），避免静默丢分。
 *  · grade.status === 'invalid'（V1.44 新增）一律不计数、不进错题本。
 */
export function recordPracticeAnswer(state, question, grade) {
  const s = state || { ...DEFAULT_STATE, mastery: {}, mistakes: [] };
  if (!Array.isArray(s.answered)) s.answered = [];
  /* V1.44：`invalid`（向量缺失 / 全零 / 选项越界）**一律不计数**，也不进错题本 ——
   * 题目数据本身有问题时，既不能算答对也不该算答错。 */
  if (!grade || grade.status === 'invalid') { savePracticeState(s); return s; }
  const qid = typeof question.qid === 'string' && question.qid ? question.qid : null;
  const hit = qid ? s.answered.find(x => x && x.qid === qid) : null;
  const isRight = grade.status === 'correct' || grade.status === 'mixed';
  const m = s.mastery[question.lessonId] || { correct: 0, total: 0 };
  m.total = Number(m.total) || 0;
  m.correct = Number(m.correct) || 0;
  if (!hit) {
    m.total += 1;
    if (isRight) m.correct += 1;
    s.totalAnswered = (Number(s.totalAnswered) || 0) + 1;
    if (qid) {
      s.answered.push({ qid, lessonId: question.lessonId, right: isRight });
      if (s.answered.length > ANSWERED_KEEP) s.answered = s.answered.slice(-ANSWERED_KEEP);
    }
  } else {
    /* 替换该题上次的结果，不新增计数 */
    if (hit.right) m.correct = Math.max(0, m.correct - 1);
    if (isRight) m.correct += 1;
    hit.right = isRight;
  }
  m.correct = Math.min(m.correct, m.total);
  s.mastery[question.lessonId] = m;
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
