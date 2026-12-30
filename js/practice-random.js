/* practice-random.js —— V1.43：翻后 3bet 底池随机发牌 + solveCore 实时求解
 *
 * 纪律：
 *  · 每道题按 seed 随机抽取公共牌（满足牌面原型约束）、Hero 手牌与下注尺度，
 *    绝不使用固定牌面 / 固定手牌表；同一 seed 可完全复现（错题本重做）。
 *  · 所有频率、EV、13×13 策略网格均来自本仓库 solveCore 真实求解，零编造。
 *  · Hero 与对手范围严格沿用 V1.41 图谱与 rangesForDecision，与正式复盘页同源。
 *  · 浏览器侧由 practice.worker.js 调用本模块，避免阻塞主线程；Node 测试可直接调用。
 */
import { RANKS, SUITS, parseCard, presetMatrix, emptyMatrix, classLabel } from './cards.js?v=1.43.0';
import { solveCore } from './solver-core.js?v=1.43.0';
import { rangesForDecision, V3BET_PROFILES } from './range-by-action.js?v=1.43.0';
import { deriveState } from './hand.js?v=1.43.0';
import { RFI_9MAX, AGGR_3BET, expandProfile, classCombos } from './preflop-ranges.js?v=1.43.0';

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
function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}
function labelIndices(label) {
  const a = RANKS.indexOf(label[0]);
  if (label.length === 2) return { i: a, j: a };
  const b = RANKS.indexOf(label[1]);
  return label[2] === 's' ? { i: Math.max(a, b), j: Math.min(a, b) } : { i: Math.min(a, b), j: Math.max(a, b) };
}
function labelToCards(label, blocked = []) {
  const { i, j } = labelIndices(label);
  const b = new Set(blocked);
  const hi = RANKS[i], lo = RANKS[j], out = [];
  if (i === j) {
    for (let s1 = 0; s1 < 4; s1++) for (let s2 = s1 + 1; s2 < 4; s2++) {
      const a = hi + SUITS[s1], c = hi + SUITS[s2];
      if (!b.has(a) && !b.has(c)) out.push([a, c]);
    }
  } else if (i > j) {
    for (let s = 0; s < 4; s++) {
      const a = hi + SUITS[s], c = lo + SUITS[s];
      if (!b.has(a) && !b.has(c)) out.push([a, c]);
    }
  } else {
    for (let s1 = 0; s1 < 4; s1++) for (let s2 = 0; s2 < 4; s2++) {
      if (s1 === s2) continue;
      const a = lo + SUITS[s1], c = hi + SUITS[s2];
      if (!b.has(a) && !b.has(c)) out.push([a, c]);
    }
  }
  return out;
}
function cardsToLabel(cards) {
  const a = cards[0], b = cards[1];
  const r0 = RANKS.indexOf(a[0]), r1 = RANKS.indexOf(b[0]);
  if (r0 === r1) return RANKS[r0] + RANKS[r0];
  const suited = a[1] === b[1];
  return suited ? classLabel(Math.max(r0, r1), Math.min(r0, r1))
                : classLabel(Math.min(r0, r1), Math.max(r0, r1));
}

/** 按牌面原型随机抽公共牌：无固定牌面，只约束最高张 / 花色 / 是否同点数 */
export function drawBoard(rule, rng) {
  const deck = [];
  for (let r = 0; r < 13; r++) for (let s = 0; s < 4; s++) deck.push(RANKS[r] + SUITS[s]);
  for (let attempt = 0; attempt < 4000; attempt++) {
    shuffle(deck, rng);
    const b = deck.slice(0, rule.n);
    const ranks = b.map(c => RANKS.indexOf(c[0]));
    const suits = b.map(c => c[1]);
    if (new Set(ranks).size !== ranks.length) continue;
    if (rule.topRank != null && Math.max(...ranks) !== rule.topRank) continue;
    if (rule.maxRank != null && Math.max(...ranks) > rule.maxRank) continue;
    if (rule.rainbow && new Set(suits).size !== suits.length) continue;
    if (rule.maxSameSuit && suits.some(s => suits.filter(x => x === s).length > rule.maxSameSuit)) continue;
    if (rule.noStraight) {
      const rs = ranks.slice().sort((a, b) => a - b);
      if (rs.some((x, k) => k + 2 < rs.length && rs[k + 2] - rs[k] === 2)) continue;
    }
    return b;
  }
  throw new Error('无法生成符合约束的随机牌面: ' + JSON.stringify(rule));
}

/** 翻前 Hero 范围：与 build-practice-bank.mjs 完全一致（V1.41 图谱） */
function heroRangeFor(sc) {
  const matrix = emptyMatrix();
  if (sc.heroRangeMode === 'call3bet') {
    const v3 = V3BET_PROFILES[sc.v3Profile];
    if (!v3) throw new Error('缺少 V3BET_PROFILES: ' + sc.v3Profile);
    const open = emptyMatrix();
    for (const c of expandProfile(RFI_9MAX[sc.heroPos])) open[c.i][c.j] = c.weight;
    const put = (labels, w) => {
      for (const l of labels) {
        const p = labelIndices(l);
        if (p) matrix[p.i][p.j] = Math.min(open[p.i][p.j] || 0, w);
      }
    };
    put(v3.c, 1);
    put([...v3.m, ...v3.s, ...v3.f], 0.5);
  } else {
    const prof = AGGR_3BET[sc.heroPos];
    if (!prof) throw new Error('缺少 AGGR_3BET: ' + sc.heroPos);
    for (const c of expandProfile(prof)) matrix[c.i][c.j] = c.weight;
  }
  return matrix;
}

/** 按范围权重 × 组合数随机抽 Hero 两张牌，避开公共牌 */
export function pickHeroCards(matrix, board, rng) {
  const pool = [];
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const w = matrix[i][j] || 0;
    if (w <= 0) continue;
    pool.push({ label: classLabel(i, j), weight: w * classCombos(classLabel(i, j)) });
  }
  const total = pool.reduce((a, x) => a + x.weight, 0);
  let r = rng() * total;
  let label = pool[pool.length - 1].label;
  for (const x of pool) { r -= x.weight; if (r < 0) { label = x.label; break; } }
  const combos = labelToCards(label, board);
  if (!combos.length) throw new Error('无法为 ' + label + ' 抽到合法手牌');
  return combos[Math.floor(rng() * combos.length)];
}

/** 按当前底池动态生成下注 / 跟注尺度 */
function buildActions(tpl, base) {
  const acts = [];
  for (const s of tpl) {
    const st = deriveState({ ...base, actions: acts }, acts.length);
    const a = { street: s.street, actor: s.actor, type: s.type };
    if (s.amountBB != null) a.amountBB = s.amountBB;
    else if (s.call) a.amountBB = Math.round(st.facingBet * 2) / 2;
    else if (s.potPct) a.amountBB = Math.max(0.5, Math.round(st.pot * s.potPct * 2) / 2);
    acts.push(a);
  }
  return acts;
}

const P = (street, actor, type, amountBB) => ({ street, actor, type, amountBB });
const C = (street, actor) => ({ street, actor, type: 'CALL', call: true });
const B = (street, actor, potPct) => ({ street, actor, type: 'BET', potPct });
const K = (street, actor) => ({ street, actor, type: 'CHECK' });
const PREFLOP_3BET = [
  P('PREFLOP', 'BTN', 'RAISE_TO', 2.5), P('PREFLOP', 'BB', 'RAISE_TO', 9), P('PREFLOP', 'BTN', 'CALL', 6.5)
];

export const RANDOM_POSTFLOP = [
  {
    lessonId: 'post3_flop_ip_k72', scenarioId: 'p3_flop_ip_k72',
    heroPos: 'BTN', villainPos: 'BB', tableSize: 6, stackBB: 100,
    heroRangeMode: 'call3bet', v3Profile: 'BTN>BB',
    boardRule: { n: 3, topRank: 11, rainbow: true, noPair: true },
    actionTpl: [...PREFLOP_3BET, B('FLOP', 'BB', 1 / 3)],
    note: '3bet 底池 SPR≈4.6，BB 翻牌 1/3 底池持续下注：顶对好踢脚与超对以跟注为主，强成牌混合加注，空气与弱听牌弃牌。'
  },
  {
    lessonId: 'post3_flop_ip_964', scenarioId: 'p3_flop_ip_964',
    heroPos: 'BTN', villainPos: 'BB', tableSize: 6, stackBB: 100,
    heroRangeMode: 'call3bet', v3Profile: 'BTN>BB',
    boardRule: { n: 3, maxRank: 8, rainbow: true, noPair: true },
    actionTpl: [...PREFLOP_3BET, B('FLOP', 'BB', 1 / 3)],
    note: '低牌面里 AA/KK 是超对，BB 的 3bet 范围并无太多 9x 大牌；听牌与中对子应对价格敏感，注意阻挡与后门潜力。'
  },
  {
    lessonId: 'post3_flop_ip_a52', scenarioId: 'p3_flop_ip_a52',
    heroPos: 'BTN', villainPos: 'BB', tableSize: 6, stackBB: 100,
    heroRangeMode: 'call3bet', v3Profile: 'BTN>BB',
    boardRule: { n: 3, topRank: 12, rainbow: true, noPair: true, noStraight: true },
    actionTpl: [...PREFLOP_3BET, B('FLOP', 'BB', 1 / 3)],
    note: 'A 高干燥面对 3bet 范围高度有利：BB 有大量 AK/AQ/A5s 等 A 牌，Hero 的 KK/QQ 面对持续下注只能按价格与踢脚精确取舍。'
  },
  {
    lessonId: 'post3_turn_ip_k72t', scenarioId: 'p3_turn_ip_k72t',
    heroPos: 'BTN', villainPos: 'BB', tableSize: 6, stackBB: 100,
    heroRangeMode: 'call3bet', v3Profile: 'BTN>BB',
    boardRule: { n: 4, topRank: 11, rainbow: true, noPair: true },
    actionTpl: [...PREFLOP_3BET, K('FLOP', 'BB'), B('FLOP', 'BTN', 1 / 3), C('FLOP', 'BB'), B('TURN', 'BB', 0.5)],
    note: '转牌第二枪让顺子听牌与两对组合改善；BB 过牌-跟注后主动领打，价值/诈唬结构明显收窄，薄顶对与听牌要重算赔率。'
  },
  {
    lessonId: 'post3_river_ip_k72t3', scenarioId: 'p3_river_ip_k72t3',
    heroPos: 'BTN', villainPos: 'BB', tableSize: 6, stackBB: 100,
    heroRangeMode: 'call3bet', v3Profile: 'BTN>BB',
    boardRule: { n: 5, topRank: 11, noPair: true, maxSameSuit: 2 },
    actionTpl: [...PREFLOP_3BET, K('FLOP', 'BB'), K('FLOP', 'BTN'), K('TURN', 'BB'), K('TURN', 'BTN'), B('RIVER', 'BB', 1.5)],
    note: '河牌大注要求按抓诈门槛（需胜率 ≈ facing/(pot+facing)）判断：单层顶对与弱两对面对价值/诈唬极化范围时差异显著。'
  },
  {
    lessonId: 'post3_flop_oop_a73', scenarioId: 'p3_flop_oop_a73',
    heroPos: 'BB', villainPos: 'BTN', tableSize: 6, stackBB: 100,
    heroRangeMode: 'bb3bet',
    boardRule: { n: 3, topRank: 12, rainbow: true, noPair: true },
    actionTpl: PREFLOP_3BET,
    note: '3bet 方在 A 高面拥有范围与坚果优势，但对手跟 3bet 后同样有大量 Ax；OOP 需要用下注频率与尺度控制底池。'
  },
  {
    lessonId: 'post3_flop_oop_964', scenarioId: 'p3_flop_oop_964',
    heroPos: 'BB', villainPos: 'BTN', tableSize: 6, stackBB: 100,
    heroRangeMode: 'bb3bet',
    boardRule: { n: 3, maxRank: 8, rainbow: true, noPair: true },
    actionTpl: PREFLOP_3BET,
    note: '低牌面 BB 的 3bet 范围以高张与对子为主，与对手跟 3bet 范围交叠少；这是 cbet 频率最高的典型牌面之一。'
  }
];

const SOURCE = '本仓库 solveCore 近似均衡实时求解（V1.43 随机牌面 · V1.41 范围图谱驱动 · 逐手牌条件策略）';
const isRaiseType = t => t === 'BET' || t === 'RAISE_TO' || t === 'ALLIN';
function normalizeFreq(f) {
  const s = (f.fold || 0) + (f.call || 0) + (f.raise || 0);
  if (s <= 1.0001) return { fold: +(f.fold || 0).toFixed(3), call: +(f.call || 0).toFixed(3), raise: +(f.raise || 0).toFixed(3) };
  return { fold: +(f.fold / s).toFixed(3), call: +(f.call / s).toFixed(3), raise: +(f.raise / s).toFixed(3) };
}
function optionsFromActions(acts) {
  return acts.map(a => {
    if (a.type === 'FOLD') return { key: 'fold', label: '弃牌', freqKey: 'fold', type: a.type };
    if (a.type === 'CHECK') return { key: 'check', label: '过牌', freqKey: 'call', type: a.type };
    if (a.type === 'CALL') return { key: 'call', label: a.label || '跟注', freqKey: 'call', type: a.type };
    return { key: 'raise', label: a.label || '加注', freqKey: 'raise', type: a.type };
  });
}

/** 生成一道随机翻后 3bet 底池题（含真实求解的策略网格与逐手牌条件策略） */
export function buildPostflopQuestion(lesson, seed) {
  const sc = RANDOM_POSTFLOP.find(x => x.lessonId === (lesson && lesson.id));
  if (!sc) return null;
  const s = (Number(seed) || 0) >>> 0;
  const rng = mulberry32(s);
  const board = drawBoard(sc.boardRule, rng);
  const heroRange = heroRangeFor(sc);
  const heroCards = pickHeroCards(heroRange, board, rng);
  const qid = `${sc.lessonId}#r${s}`;
  const hand = {
    id: 'practice_' + qid, createdAt: '2026-12-30', updatedAt: '2026-12-30',
    sessionId: null, game: 'NLHE', stakes: { sb: 1, bb: 2 }, tableSize: sc.tableSize,
    positions: { hero: sc.heroPos, villain: sc.villainPos },
    heroCards, villainCards: [], board, deadCards: [], actions: [],
    result: null, stackBB: sc.stackBB, potBB: null,
    ranges: {
      hero: presetMatrix(sc.heroPos === 'BB' ? 'bb' : 'btn'),
      villain: presetMatrix(sc.villainPos === 'BB' ? 'bb' : 'btn')
    },
    rangePresets: { hero: sc.heroPos.toLowerCase(), villain: sc.villainPos.toLowerCase() },
    sizes: [0.5], allowCheckRaise: false, preset: 'fast', quality: 'daily',
    mode: 'gto', archetype: 'tag', intensity: 1, tags: [], favorite: false, note: '', solvedJobId: null
  };
  hand.actions = buildActions(sc.actionTpl, hand);
  const st = deriveState(hand, hand.actions.length);
  const ranges = rangesForDecision(hand, hand.actions.length, {
    mode: 'gto', archetype: 'tag', intensity: 1, stackBB: st.stack
  });
  const req = {
    board: board.map(parseCard), heroCards: heroCards.map(parseCard), villainCards: [], deadCards: [],
    heroRange, villainRange: ranges.villain,
    heroGateRange: ranges.heroGate ? ranges.heroGate.matrix : null,
    villainRangeLocked: ranges.villainLevel > 0,
    villainRangePreNarrowed: ranges.widthInfo != null,
    rangeWidthInfo: ranges.widthInfo,
    pot: st.pot, stack: st.stack, facingBet: st.facingBet,
    heroOOP: st.heroOOP, oppChecked: st.oppChecked,
    sizes: [0.5], allowCheckRaise: false, preset: 'fast', mode: 'gto',
    quality: 'daily', iterations: 50000, maxDurationMs: 1100,
    userAction: null,
    decisionNode: `${st.street}|${sc.heroPos}|${st.facingBet > 0 ? 'vs_bet' : 'vs_check'}`
  };
  const r = solveCore(req);
  const options = optionsFromActions(r.actions);
  const grid = r.heatmap.strategy.hero || [];
  const freq = new Map(), heroLabels = new Set();
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const cell = grid[i] && grid[i][j];
    if (!cell) continue;
    const label = classLabel(i, j);
    heroLabels.add(label);
    freq.set(label, normalizeFreq(cell));
  }
  const raiseIdx = options.map((o, i) => o.freqKey === 'raise' ? i : -1).filter(i => i >= 0);
  const raiseFreqs = r.actions.filter(a => isRaiseType(a.type)).map(a => a.freq || 0);
  const rs = raiseFreqs.reduce((a, b) => a + b, 0);
  const split = rs > 0 ? raiseFreqs.map(x => x / rs) : raiseIdx.map(() => 1 / Math.max(1, raiseIdx.length));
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
  const handLabel = cardsToLabel(heroCards);
  const focus = {
    strategy: r.focus.strategy.map(a => ({ type: a.type, label: a.label, freq: a.freq, ev: a.ev })),
    equityVsVillainRange: r.focus.equityVsVillainRange
  };
  /* 焦点手牌用逐手牌精确条件策略覆盖桶级拆分 */
  if (focus.strategy.length === options.length) vectors.set(handLabel, focus.strategy.map(a => a.freq || 0));
  const chart = {
    freq, heroRange: Array.from(heroLabels), vectors, options,
    title: lesson.title, source: SOURCE, approx: false, scenario: sc, note: sc.note
  };
  return {
    qid, seed: s, lessonId: sc.lessonId, lessonTitle: lesson.title, group: lesson.group,
    source: SOURCE, note: sc.note, chart, kind: 'postflop',
    handLabel, heroCards: heroCards.slice(), board: board.slice(), hand, options, focus,
    meta: {
      scenarioId: sc.scenarioId, pot: Math.round(st.pot * 10) / 10,
      facingBet: Math.round(st.facingBet * 10) / 10, boardText: board.join(' '),
      solver: {
        source: SOURCE, iterations: r.iterations, exploitabilityMbb: r.exploitabilityMbb,
        stopReason: r.stopReason, converged: r.converged, durationMs: r.durationMs,
        rangeNote: ranges.note, actions: r.actions
      }
    }
  };
}
