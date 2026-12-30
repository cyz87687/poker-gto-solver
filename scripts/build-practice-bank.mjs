/* build-practice-bank.mjs —— 由本仓库 solveCore 真实求解生成翻后 3bet 底池题库
 *
 * 用法：node scripts/build-practice-bank.mjs
 * 输出：js/practice-bank.js（纯数据，无随机性；每个场景与手牌均来自 solveCore 输出）
 *
 * 纪律：
 *  · 不编造任何牌面结论：所有频率、EV、13×13 网格都直接取自求解结果。
 *  · Hero 翻前范围严格按 V1.41 图谱（跟 3bet 防守 / BB 3bet 加注）构造，
 *    对手范围用 rangesForDecision 统一派生，与正式复盘页同源。
 *  · 生成结果带 meta（迭代数、可剥削度、停止原因），便于追溯与测试。
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { solveCore } from '../js/solver-core.js';
import { rangesForDecision, V3BET_PROFILES } from '../js/range-by-action.js';
import { deriveState } from '../js/hand.js';
import { presetMatrix, emptyMatrix, parseCard, cardStr } from '../js/cards.js';
import { RFI_9MAX, AGGR_3BET, expandProfile } from '../js/preflop-ranges.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RANKS = '23456789TJQKA';

function parseLabel(label) {
  const r0 = RANKS.indexOf(label[0]);
  const r1 = label.length > 2 ? RANKS.indexOf(label[1]) : r0;
  if (r0 < 0 || r1 < 0) return null;
  const suited = label.length > 2 && label.endsWith('s');
  const hi = Math.max(r0, r1), lo = Math.min(r0, r1);
  return { i: r0 === r1 ? r0 : (suited ? hi : lo), j: r0 === r1 ? r0 : (suited ? lo : hi) };
}
function labelToCards(label, blocked = []) {
  const idx = parseLabel(label);
  if (!idx) return [];
  const { i, j } = idx;
  const b = new Set(blocked);
  const hi = RANKS[i], lo = RANKS[j], out = [];
  if (i === j) {
    for (let s1 = 0; s1 < 4; s1++) for (let s2 = s1 + 1; s2 < 4; s2++) {
      const a = hi + 'cdhs'[s1], c = hi + 'cdhs'[s2];
      if (!b.has(a) && !b.has(c)) out.push([a, c]);
    }
  } else if (i > j) {
    for (let s = 0; s < 4; s++) {
      const a = hi + 'cdhs'[s], c = lo + 'cdhs'[s];
      if (!b.has(a) && !b.has(c)) out.push([a, c]);
    }
  } else {
    for (let s1 = 0; s1 < 4; s1++) for (let s2 = 0; s2 < 4; s2++) {
      if (s1 === s2) continue;
      const a = lo + 'cdhs'[s1], c = hi + 'cdhs'[s2];
      if (!b.has(a) && !b.has(c)) out.push([a, c]);
    }
  }
  return out[0] || [];
}
function heroRangeFor(sc) {
  const matrix = emptyMatrix();
  if (sc.heroRangeMode === 'call3bet') {
    const v3 = V3BET_PROFILES[sc.v3Profile];
    if (!v3) throw new Error('缺少 V3BET_PROFILES: ' + sc.v3Profile);
    const open = emptyMatrix();
    for (const c of expandProfile(RFI_9MAX[sc.heroPos])) open[c.i][c.j] = c.weight;
    const put = (labels, w) => {
      for (const l of labels) {
        const p = parseLabel(l);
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
function makeHand(sc) {
  return {
    id: 'bank_' + sc.id, createdAt: '2026-12-30', updatedAt: '2026-12-30',
    sessionId: null, game: 'NLHE', stakes: { sb: 1, bb: 2 }, tableSize: sc.tableSize,
    positions: { hero: sc.heroPos, villain: sc.villainPos },
    heroCards: [], villainCards: [], board: sc.board.slice(), deadCards: [],
    actions: sc.actions.map(a => ({ street: a[0], actor: a[1], type: a[2], amountBB: a[3] })),
    result: null, stackBB: sc.stackBB, potBB: null,
    ranges: { hero: presetMatrix(sc.heroPos === 'BB' ? 'bb' : 'btn'), villain: presetMatrix(sc.villainPos === 'BB' ? 'bb' : 'btn') },
    rangePresets: { hero: sc.heroPos.toLowerCase(), villain: sc.villainPos.toLowerCase() },
    sizes: sc.sizes, allowCheckRaise: false, preset: 'fast', quality: 'daily',
    mode: 'gto', archetype: 'tag', intensity: 1, tags: [], favorite: false, note: '', solvedJobId: null
  };
}
function buildReq(sc, hand, heroCards = []) {
  const st = deriveState(hand, hand.actions.length);
  const ranges = rangesForDecision(hand, hand.actions.length, {
    mode: 'gto', archetype: 'tag', intensity: 1, stackBB: st.stack
  });
  const heroRange = heroRangeFor(sc);
  const req = {
    board: sc.board.map(parseCard),
    heroCards: heroCards.map(parseCard), villainCards: [], deadCards: [],
    heroRange, villainRange: ranges.villain,
    /* V1.44（P1-12）：与 practice-random.js 同源修正 —— heroGateRange 直接用 heroRange
     * （已是翻前应对档精确图谱），不再用 ranges.heroGate（位置预设 + 固定档位截断）。 */
    heroGateRange: heroRange,
    villainRangeLocked: ranges.villainLevel > 0,
    villainRangePreNarrowed: ranges.widthInfo != null,
    rangeWidthInfo: ranges.widthInfo,
    pot: st.pot, stack: st.stack, facingBet: st.facingBet,
    heroOOP: st.heroOOP, oppChecked: st.oppChecked,
    sizes: sc.sizes, allowCheckRaise: false, preset: 'fast', mode: 'gto',
    quality: 'daily',
    /* V1.44（P1-11 同源）：题库是**固化**的，必须一次解到位 —— 旧实现固定 80000 次，
     * 实测转牌 44.1 mbb / 河牌 52.6 mbb（目标 <1 mbb），固化下来的却是未收敛策略。
     * 预算与 practice-random.js 的 SOLVE_BUDGET_BY_STREET 对齐（离线生成，无实时性约束）。 */
    iterations: sc.board.length >= 5 ? 2000000 : sc.board.length === 4 ? 2000000 : 600000,
    maxDurationMs: 30000,
    userAction: null, decisionNode: `${st.street}|${sc.heroPos}|${st.facingBet > 0 ? 'vs_bet' : 'vs_check'}`
  };
  return { req, st, ranges };
}
/* V1.44 修正：solver-core 的 actionList 产出 { type: 'RAISE', ... }（solver-core.js:115）。
 * 旧实现漏掉 RAISE → 已污染固化题库：p3_turn_ip_k72t 的 raiseSplit 存为 [1]，
 * 而 options 里 raiseIdx 有 2 个（长度不匹配 → 拆分频率落到错误档位）。
 * 修法同 practice-random.js：补 RAISE + 按 options 下标取频率。 */
const isRaiseType = t => t === 'BET' || t === 'RAISE_TO' || t === 'RAISE' || t === 'ALLIN';
function optionsFromActions(acts) {
  return acts.map(a => {
    if (a.type === 'FOLD') return { key: 'fold', label: '弃牌', freqKey: 'fold', type: a.type };
    if (a.type === 'CHECK') return { key: 'check', label: '过牌', freqKey: 'call', type: a.type };
    if (a.type === 'CALL') return { key: 'call', label: a.label || '跟注', freqKey: 'call', type: a.type };
    return { key: isRaiseType(a.type) ? 'raise' : a.type, label: a.label || '加注', freqKey: 'raise', type: a.type };
  });
}

const SCENARIOS = [
  {
    id: 'p3_flop_ip_k72', lessonId: 'post3_flop_ip_k72',
    title: '3bet 底池 · K 高彩虹面（面对 1/3 底池下注）',
    subtitle: 'BTN 跟 BB 3bet · 翻牌 IP · 下注 6.5 BB',
    weight: '极高', heroPos: 'BTN', villainPos: 'BB', tableSize: 6, stackBB: 100,
    heroRangeMode: 'call3bet', v3Profile: 'BTN>BB',
    board: ['Kh', '7s', '2c'],
    actions: [
      ['PREFLOP', 'BTN', 'RAISE_TO', 2.5], ['PREFLOP', 'BB', 'RAISE_TO', 9], ['PREFLOP', 'BTN', 'CALL', 6.5],
      ['FLOP', 'BB', 'BET', 6.5]
    ],
    sizes: [0.5],
    note: '3bet 底池 SPR≈4.6，BB 翻牌 1/3 底池持续下注：顶对好踢脚与超对以跟注为主，强成牌混合加注，空气与弱听牌弃牌。',
    handLabels: ['AA', 'KK', 'QQ', 'JJ', 'AKs', 'AKo', 'AQs', 'KQs', 'KJs', 'KTs', 'K9s', 'A5s', '76s', '54s', 'AJo', 'QJs']
  },
  {
    id: 'p3_flop_ip_964', lessonId: 'post3_flop_ip_964',
    title: '3bet 底池 · 低牌彩虹面（面对 1/3 底池下注）',
    subtitle: 'BTN 跟 BB 3bet · 翻牌 IP · 下注 7 BB',
    weight: '极高', heroPos: 'BTN', villainPos: 'BB', tableSize: 6, stackBB: 100,
    heroRangeMode: 'call3bet', v3Profile: 'BTN>BB',
    board: ['9s', '6d', '4c'],
    actions: [
      ['PREFLOP', 'BTN', 'RAISE_TO', 2.5], ['PREFLOP', 'BB', 'RAISE_TO', 9], ['PREFLOP', 'BTN', 'CALL', 6.5],
      ['FLOP', 'BB', 'BET', 7]
    ],
    sizes: [0.5],
    note: '低牌面里 AA/KK 是超对，BB 的 3bet 范围并无太多 9x 大牌；听牌与中对子应对价格敏感，注意阻挡与后门潜力。',
    handLabels: ['AA', 'KK', 'QQ', 'JJ', 'TT', 'AKo', 'AQs', 'ATs', '99', '66', '44', '76s', '87s', 'T8s', 'QJs', 'K9s']
  },
  {
    id: 'p3_flop_ip_a52', lessonId: 'post3_flop_ip_a52',
    title: '3bet 底池 · A 高干燥面（面对 1/3 底池下注）',
    subtitle: 'BTN 跟 BB 3bet · 翻牌 IP · 下注 6.5 BB',
    weight: '极高', heroPos: 'BTN', villainPos: 'BB', tableSize: 6, stackBB: 100,
    heroRangeMode: 'call3bet', v3Profile: 'BTN>BB',
    board: ['Ah', '5s', '2d'],
    actions: [
      ['PREFLOP', 'BTN', 'RAISE_TO', 2.5], ['PREFLOP', 'BB', 'RAISE_TO', 9], ['PREFLOP', 'BTN', 'CALL', 6.5],
      ['FLOP', 'BB', 'BET', 6.5]
    ],
    sizes: [0.5],
    note: 'A 高面对 3bet 范围高度有利：BB 有大量 AK/AQ/A5s 等 A 牌，Hero 的 KK/QQ 面对持续下注只能按价格与踢脚精确取舍。',
    handLabels: ['AA', 'AKs', 'AKo', 'AQs', 'AJo', 'ATs', 'A5s', 'A2s', 'KK', 'QQ', 'JJ', 'TT', 'KQs', 'QJs', '76s', '54s']
  },
  {
    id: 'p3_turn_ip_k72t', lessonId: 'post3_turn_ip_k72t',
    title: '3bet 底池 · K 高面转牌（面对半池第二枪）',
    subtitle: 'BTN 跟 BB 3bet · 翻牌跟注 · 转牌下注 16 BB',
    weight: '高', heroPos: 'BTN', villainPos: 'BB', tableSize: 6, stackBB: 100,
    heroRangeMode: 'call3bet', v3Profile: 'BTN>BB',
    board: ['Kh', '7s', '2c', 'Ts'],
    actions: [
      ['PREFLOP', 'BTN', 'RAISE_TO', 2.5], ['PREFLOP', 'BB', 'RAISE_TO', 9], ['PREFLOP', 'BTN', 'CALL', 6.5],
      ['FLOP', 'BB', 'CHECK'], ['FLOP', 'BTN', 'BET', 6.5], ['FLOP', 'BB', 'CALL', 6.5],
      ['TURN', 'BB', 'BET', 16]
    ],
    sizes: [0.5],
    note: '转牌 T 改善了顺子听牌与两对组合；BB 过牌-跟注后转牌主动领打，价值/诈唬结构明显收窄，薄顶对与听牌要重算赔率。',
    handLabels: ['AA', 'KK', 'QQ', 'JJ', 'AKs', 'AKo', 'KQs', 'KJs', 'KTs', 'K9s', 'A5s', 'TT', '77', '22', 'QJs', 'AJo']
  },
  {
    id: 'p3_river_ip_k72t3', lessonId: 'post3_river_ip_k72t3',
    title: '3bet 底池 · K 高面河牌（面对大注）',
    subtitle: 'BTN 跟 BB 3bet · 过牌到河牌 · BB 下注 30 BB',
    weight: '极高', heroPos: 'BTN', villainPos: 'BB', tableSize: 6, stackBB: 100,
    heroRangeMode: 'call3bet', v3Profile: 'BTN>BB',
    board: ['Kh', '7s', '2c', 'Ts', '3d'],
    actions: [
      ['PREFLOP', 'BTN', 'RAISE_TO', 2.5], ['PREFLOP', 'BB', 'RAISE_TO', 9], ['PREFLOP', 'BTN', 'CALL', 6.5],
      ['FLOP', 'BB', 'CHECK'], ['FLOP', 'BTN', 'BET', 6.5], ['FLOP', 'BB', 'CALL', 6.5],
      ['TURN', 'BB', 'CHECK'], ['TURN', 'BTN', 'CHECK'],
      ['RIVER', 'BB', 'BET', 30]
    ],
    sizes: [0.5],
    note: '河牌大注要求按抓诈门槛（需胜率 ≈ facing/(pot+facing)）判断：单层顶对与弱两对面对价值/诈唬极化范围时差异显著。',
    handLabels: ['AA', 'KK', 'AKs', 'AKo', 'KQs', 'KJs', 'KTs', 'K9s', 'QQ', 'JJ', '77', '22', 'A3s', 'T3s', '87s', 'QJs']
  },
  {
    id: 'p3_flop_oop_a73', lessonId: 'post3_flop_oop_a73',
    title: '3bet 底池 · A 高面先手方（OOP 过牌还是下注）',
    subtitle: 'BB 3bet 后 OOP 先动 · 过牌 / 下注 6.5 BB',
    weight: '高', heroPos: 'BB', villainPos: 'BTN', tableSize: 6, stackBB: 100,
    heroRangeMode: 'bb3bet',
    board: ['Ah', '7s', '3c'],
    actions: [
      ['PREFLOP', 'BTN', 'RAISE_TO', 2.5], ['PREFLOP', 'BB', 'RAISE_TO', 9], ['PREFLOP', 'BTN', 'CALL', 6.5]
    ],
    sizes: [0.5],
    note: '3bet 方在 A 高面拥有范围与坚果优势，但对手跟 3bet 后同样有大量 Ax；OOP 需要用下注频率与尺度控制底池。',
    handLabels: ['AA', 'AKs', 'AKo', 'AQs', 'AJs', 'ATs', 'A5s', 'A3s', 'KK', 'QQ', 'JJ', 'TT', 'KQs', 'QJs', '76s', '54s']
  },
  {
    id: 'p3_flop_oop_964', lessonId: 'post3_flop_oop_964',
    title: '3bet 底池 · 低牌面先手方（OOP 过牌还是下注）',
    subtitle: 'BB 3bet 后 OOP 先动 · 过牌 / 下注 6.5 BB',
    weight: '高', heroPos: 'BB', villainPos: 'BTN', tableSize: 6, stackBB: 100,
    heroRangeMode: 'bb3bet',
    board: ['9s', '6d', '4c'],
    actions: [
      ['PREFLOP', 'BTN', 'RAISE_TO', 2.5], ['PREFLOP', 'BB', 'RAISE_TO', 9], ['PREFLOP', 'BTN', 'CALL', 6.5]
    ],
    sizes: [0.5],
    note: '低牌面 BB 的 3bet 范围以高张与对子为主，与对手跟 3bet 范围交叠少；这是 cbet 频率最高的典型牌面之一。',
    handLabels: ['AA', 'KK', 'QQ', 'JJ', 'TT', 'AKs', 'AKo', 'AQs', '99', '66', '44', '76s', '87s', 'T8s', 'KQs', 'QJs']
  }
];

const scenarios = {}, lessons = [];
const started = Date.now();
for (const sc of SCENARIOS) {
  const hand = makeHand(sc);
  const { req, st, ranges } = buildReq(sc, hand, []);
  const base = solveCore(req);
  const grid = base.heatmap.strategy.hero || [];
  const options = optionsFromActions(base.actions);
  if (options.length < 2) throw new Error('场景选项不足: ' + sc.id);
  const hands = {};
  for (const label of sc.handLabels) {
    const cards = labelToCards(label, sc.board);
    if (cards.length !== 2) throw new Error(`无法为 ${label} 找到合法组合（牌面 ${sc.board}）`);
    const { req: hReq } = buildReq(sc, hand, cards);
    const r = solveCore(hReq);
    hands[label] = {
      cards,
      strategy: r.focus.strategy.map(a => ({ type: a.type, label: a.label, freq: a.freq, ev: a.ev })),
      equityVsVillainRange: r.focus.equityVsVillainRange
    };
  }
  const source = '本仓库 solveCore 近似均衡求解（V1.41 模型 · 翻前范围图谱驱动 · 逐手牌条件策略）';
  scenarios[sc.id] = {
    id: sc.id, title: sc.title, subtitle: sc.subtitle, note: sc.note,
    board: sc.board.slice(), positions: { hero: sc.heroPos, villain: sc.villainPos },
    tableSize: sc.tableSize, stackBB: sc.stackBB, actions: sc.actions.map(a => ({ street: a[0], actor: a[1], type: a[2], amountBB: a[3] })),
    sizes: sc.sizes, pot: Math.round(st.pot * 10) / 10, facingBet: Math.round(st.facingBet * 10) / 10,
    options, grid, hands,
    raiseSplit: (() => {
      const idx = options.map((o, i) => o.freqKey === 'raise' ? i : -1).filter(i => i >= 0);
      const rs = idx.map(i => (base.actions[i] && base.actions[i].freq) || 0);
      const s = rs.reduce((a, b) => a + b, 0);
      return s > 0 ? rs.map(x => x / s) : idx.map(() => 1 / Math.max(1, idx.length));
    })(),
    meta: {
      source, iterations: base.iterations, exploitabilityMbb: base.exploitabilityMbb,
      stopReason: base.stopReason, converged: base.converged, durationMs: base.durationMs,
      rangeNote: ranges.note, actions: base.actions
    }
  };
  lessons.push({
    id: sc.lessonId, group: '翻后 · 3Bet 底池', title: sc.title, subtitle: sc.subtitle,
    weight: sc.weight, kind: 'postflop', scenarioId: sc.id, source, note: sc.note
  });
  console.log(`[${sc.id}] ${options.map(o => o.label).join(' / ')} · ${Object.keys(hands).length} 手牌 · ${base.iterations} 次 · ${base.durationMs}ms`);
}
const out = `/* practice-bank.js —— 翻后 3bet 底池题库（自动生成，请勿手改）
 * 生成脚本：scripts/build-practice-bank.mjs
 * 数据来源：本仓库 solveCore（V1.41 模型），每个场景/手牌均为真实求解输出。
 */
export const PRACTICE_BANK = ${JSON.stringify({ generatedAt: '2026-12-30', solverVersion: 'V1.41', lessons, scenarios }, null, 1)};
`;
writeFileSync(join(ROOT, 'js', 'practice-bank.js'), out, 'utf8');
console.log(`已生成 js/practice-bank.js（${SCENARIOS.length} 场景，耗时 ${((Date.now() - started) / 1000).toFixed(1)}s，${(out.length / 1024).toFixed(1)} KB）`);
