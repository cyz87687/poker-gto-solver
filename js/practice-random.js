/* practice-random.js —— V1.43：翻后 3bet 底池随机发牌 + solveCore 实时求解
 *
 * 纪律：
 *  · 每道题按 seed 随机抽取公共牌（满足牌面原型约束）、Hero 手牌与下注尺度，
 *    绝不使用固定牌面 / 固定手牌表；同一 seed 可完全复现（错题本重做）。
 *  · 所有频率、EV、13×13 策略网格均来自本仓库 solveCore 真实求解，零编造。
 *  · Hero 与对手范围严格沿用 V1.41 图谱与 rangesForDecision，与正式复盘页同源。
 *  · 浏览器侧由 practice.worker.js 调用本模块，避免阻塞主线程；Node 测试可直接调用。
 */
import { RANKS, SUITS, parseCard, presetMatrix, emptyMatrix, classLabel, mulberry32 } from './cards.js?v=1.44.0';
import { solveCore } from './solver-core.js?v=1.44.0';
import { rangesForDecision, V3BET_PROFILES } from './range-by-action.js?v=1.44.0';
import { deriveState } from './hand.js?v=1.44.0';
import { RFI_9MAX, AGGR_3BET, expandProfile, classCombos } from './preflop-ranges.js?v=1.44.0';

/* V1.44（P2）：mulberry32 统一复用 cards.js 实现并 re-export，保持既有 import 路径不变。
 * 原三处各写一份（cards.js 用 `a |= 0`、另两处用 `>>> 0`），已核验逐位等价但易分叉。 */
export { mulberry32 };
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

/** 按牌面原型随机抽公共牌：无固定牌面，只约束最高张 / 花色 / 是否同点数
 *
 *  boardRule 字段契约（V1.44 明确化）：
 *   · n            公共牌张数（3/4/5）
 *   · topRank      最高张必须**等于**该下标（如 12 = A）
 *   · maxRank      最高张**不超过**该下标
 *   · rainbow      true = 每张牌花色互不相同
 *   · maxSameSuit  任一花色最多出现几张
 *   · noPair       true = 禁止重复点数；**false = 明确允许对子**；未声明 = 按禁止处理（保守）
 *   · noStraight   true = 禁止出现三张连续点数
 */
export function drawBoard(rule, rng) {
  const deck = [];
  for (let r = 0; r < 13; r++) for (let s = 0; s < 4; s++) deck.push(RANKS[r] + SUITS[s]);
  /* V1.44（P1-9）：noPair 之前是**死字段** —— 7 个模板全部声明 noPair:true，
   * 但函数体内 0 次读取，只用硬编码 `Set(ranks).size !== ranks.length` 禁对子。
   * 结果：配置项形同虚设，将来若要「明确允许对子」会静默失效。
   * 现按上表契约读取；所有现有模板都是 true，行为不变。 */
  const forbidPair = rule.noPair !== false;
  for (let attempt = 0; attempt < 4000; attempt++) {
    shuffle(deck, rng);
    const b = deck.slice(0, rule.n);
    const ranks = b.map(c => RANKS.indexOf(c[0]));
    const suits = b.map(c => c[1]);
    if (forbidPair && new Set(ranks).size !== ranks.length) continue;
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
    /* V1.44 修正：跟注额必须取 st.toCall（本街待跟注额，与视角无关），
     * 不能取 st.facingBet —— 后者是「Hero 视角」口径，翻后只有对手最后加注才非 0。
     * 模板 [K('FLOP','BB'), B('FLOP','BTN',1/3), C('FLOP','BB')] 里 Hero=BTN，
     * 翻牌 BTN 下注后 lastAggSide='hero' → facingBet=0 → 生成 `FLOP BB CALL 0`：
     * 底池少算整笔下注（实测 36 vs 43.5 BB）、后续街下注额按错误底池派生（12 vs 13.5 BB）。
     * 无待跟注额时（模板写错）兜底 0 并保持原行为。 */
    else if (s.call) a.amountBB = Math.round((st.toCall || 0) * 2) / 2;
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
/* V1.44 修正：solver-core 的 actionList 实际产出 { type: 'RAISE', raiseTo, size, label }
 * （见 solver-core.js:115），旧实现只认 BET / RAISE_TO / ALLIN → **漏掉所有 RAISE 档**。
 * 实测后果（post3_river_ip_k72t3 · seed 777）：河牌双加注档 split 退化成 [1]（只按 ALLIN 拆），
 * 「全下 91.0 BB」选项 effCombos 恒为 0、「加注至 63.0 BB」被高估到 90 组合；
 * 真实 r.actions 为 RAISE:0.1096 + ALLIN:0.2513。
 * 另：频率不再用「独立 filter」取，改为按下标从 r.actions 取 —— options 由 acts.map 生成，
 * 下标严格对齐；两次独立 filter 在类型集合不全时会静默错位。 */
const isRaiseType = t => t === 'BET' || t === 'RAISE_TO' || t === 'RAISE' || t === 'ALLIN';

/* V1.44（P1-11）求解预算：旧实现所有街固定 50000 次迭代 / 1100ms，
 * 河牌场景实测可剥削度 134~182 mbb（目标 <1 mbb）却仍按 GTO 判分 —— 用户会学到未收敛的策略。
 *
 * 实测收敛曲线（5 题平均 mbb / 平均耗时）：
 *   场景                     50k      100k     200k     400k     600k     1M       2M       4M
 *   post3_flop_ip_k72       8.7      4.8      3.4      2.1      1.8      —        —        —      (1.0s)
 *   post3_flop_ip_964       7.0      4.5      2.2      1.4      1.1      —        —        —      (1.3s)
 *   post3_flop_ip_a52       14.2     10.0     5.2      3.1      2.1      —        —        —      (1.3s)
 *   post3_turn_ip_k72t      29.6     16.5     13.1     8.3      6.1      3.6      2.0      1.4    (2.0s @2M)
 *   post3_river_ip_k72t3    153.5    94.7     66.1     46.1     34.8     27.9     20.6     14.7   (3.9s @4M)
 *   post3_flop_oop_a73/964  0.0（近似模型测量下限，非真收敛）
 *
 * 结论：河牌即使 400 万次仍只有 ~15 mbb —— 这是近似模型固有下限（MEMORY 记录正式解算约 7 mbb），
 * 加预算无法收敛到 1 mbb。故**不靠堆迭代**，而是 ① 按街给差异化预算把能收敛的街压到位；
 * ② UI 如实标注可剥削度与停止原因，让用户知道该题策略的可靠程度。 */
const SOLVE_BUDGET_BY_STREET = {
  3: { iterations: 600000, maxDurationMs: 2500 },   // 翻牌：600k → 1.1~2.1 mbb
  4: { iterations: 2000000, maxDurationMs: 3500 },  // 转牌：2M   → ~2.0 mbb
  5: { iterations: 2000000, maxDurationMs: 4000 }   // 河牌：2M   → ~20 mbb（模型下限，如实标注）
};
const SOLVE_BUDGET = { iterations: 50000, maxDurationMs: 1100 }; // 兜底：未知牌面张数
const budgetFor = n => SOLVE_BUDGET_BY_STREET[n] || SOLVE_BUDGET;
/** 可剥削度分级：用于 UI 提示该题策略的可靠程度（不改变判分口径） */
export function convergenceGrade(mbb, converged) {
  if (converged) return { level: 'ok', text: '已收敛' };
  const v = Number(mbb);
  if (!Number.isFinite(v) || v <= 0) return { level: 'ok', text: '测量下限' };
  if (v <= 5) return { level: 'ok', text: '基本收敛' };
  if (v <= 25) return { level: 'warn', text: '近似收敛' };
  return { level: 'bad', text: '未收敛' };
}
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

/** 生成一道随机翻后 3bet 底池题（含真实求解的策略网格与逐手牌条件策略）
 *  opts.iterations / opts.maxDurationMs 仅供测试与调参覆盖默认求解预算。 */
export function buildPostflopQuestion(lesson, seed, opts = {}) {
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
    /* V1.44（P1-12）：heroGateRange 必须与 heroRange **同源**。
     * 旧实现取 `ranges.heroGate.matrix` —— 它由 heroGateRangeMatrix 从 `hand.ranges.hero`
     * （位置预设，BTN 开池约 62%）按 narrowRangeTop 二次截断到固定档位（3bet 防守 13% / 加注 10%），
     * 与本题实际用的 heroRange（V1.41 图谱：V3BET_PROFILES 位置对精确应对表 / AGGR_3BET）**不同源**。
     * 实测宽度差：bb3bet 场景 94 组合（7.1%）vs 闸门 134 组合（10.1%），差 3pp。
     *
     * solver-core 里 heroGateCombos 的用途是「对手眼中的 Hero 范围」（V1.22-⑥：
     * 对手只知道 Hero 跟了 3bet，用开池范围算会把对手权益系统性抬高）。
     * 本模块的 heroRange **就是**翻前应对档的精确范围（call3bet → V3BET_PROFILES 位置对图谱，
     * bb3bet → AGGR_3BET），正是「对手眼中的 Hero 范围」，且比「预设 + 固定档位截断」更准。
     *
     * 实测影响（10 万次迭代，3 个 seed）：
     *   · bb3bet 场景（OOP 先动、无人下注）：闸门不生效，三种方案结果**完全一致**；
     *   · call3bet 场景（面对下注）：K8s 跟注 91%→100%、AA 加注 86%→100%、AQs 95%→94%
     *     —— 均落在合理 GTO 区间，方向是主策略更确定（闸门权益基准换成精确范围后加注 EV 略降）。 */
    heroGateRange: heroRange,
    villainRangeLocked: ranges.villainLevel > 0,
    villainRangePreNarrowed: ranges.widthInfo != null,
    rangeWidthInfo: ranges.widthInfo,
    pot: st.pot, stack: st.stack, facingBet: st.facingBet,
    heroOOP: st.heroOOP, oppChecked: st.oppChecked,
    sizes: [0.5], allowCheckRaise: false, preset: 'fast', mode: 'gto',
    quality: 'daily',
    iterations: Number.isFinite(opts.iterations) && opts.iterations > 0 ? Math.floor(opts.iterations) : budgetFor(board.length).iterations,
    maxDurationMs: Number.isFinite(opts.maxDurationMs) && opts.maxDurationMs > 0 ? Math.floor(opts.maxDurationMs) : budgetFor(board.length).maxDurationMs,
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
  /* 按 raiseIdx 下标取频率：split[k] 天然对应 raiseIdx[k]，长度必然一致 */
  const raiseFreqs = raiseIdx.map(idx => (r.actions[idx] && r.actions[idx].freq) || 0);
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
        targetMbb: r.targetMbb != null ? r.targetMbb : 1,
        convergence: convergenceGrade(r.exploitabilityMbb, r.converged),
        rangeNote: ranges.note, actions: r.actions
      }
    }
  };
}
