/* range-by-action.js —— 按行动历史派生「行动一致范围」（纯逻辑，无 DOM / DB 依赖）
 *
 * 背景：求解器收到的范围默认是位置预设（如 BB 防守约前 70%）。当对手在翻前
 * 连续加注（3bet / 4bet / 5bet）后，其真实范围必然远窄于位置预设。若仍用
 * 全范围求解，弱牌（如 33）会被算出虚高权益，进而推出「100% 4bet」这类
 * 明显失真的建议。
 *
 * ── V1.15：宽度口径由「相对位置预设的固定 fraction」改为「绝对全范围百分比」 ──
 * 旧口径：范围 = 位置预设 × fraction(0.40) → BB 3bet 后仍剩 36.5% 全范围
 *         → 33 权益 53.6% → 伪「100% 4bet」
 * 新口径：W% = 位置对基准(L1) × 风格倍率(L2) × 结构修正(L4)
 *
 *   L1 位置对基准：锚点 = BTN 作为再加注方面对 EP 开池 → GTO 8~12%（中值 10%）
 *                   其余位置对由两个可解释乘子推导（opener 越早越宽、responder 越靠后越宽）
 *   L2 风格倍率：复用 ARCHETYPE_PARAMS.width（tag 0.70 / lag 1.40 / lp 1.30 / tp 0.75 / cs 1.60）
 *   L3 加注档位：按「对手最后一次加注在翻前加注链中的序号」判定 3bet / 4bet / 5bet / 6bet+
 *   L4 结构修正：开池尺寸 / 再加注尺寸 / 有效后手
 *
 * 设计约束：仅用于本次求解；不写回 hand.ranges，不改动 IndexedDB 已录数据。
 * Hero 手牌已知，其范围保持原样，避免手牌条件频率因手牌被排除而退化。
 */
import { emptyMatrix, applyRangeWidth, matrixToCombos, rankStrength, RANKS } from './cards.js?v=1.39.0';
import { ARCHETYPE_PARAMS } from './archetypes.js?v=1.39.0';

/** 52 choose 2 —— 全范围组合总数，宽度百分比以此为分母 */
export const TOTAL_COMBOS = 1326;

/* ---------------- L1 位置对基准（绝对全范围 %） ---------------- */
/** 锚点：BTN 作为再加注方面对 EP 开池，GTO 8~12% 的中值 */
const ANCHOR_PCT = 10;
/** 开池方位置 → 3bet 宽度乘子（开池越早、范围越宽 → 再加注方需要越宽的应对范围） */
const F_OPENER = { EP: 1.00, CO: 0.92, BTN: 0.85, SB: 0.72 };
/** 再加注方位置 → 乘子（位置越靠后，防守压力越小 → 范围越宽） */
const F_RESPONDER = { UTG: 0.85, LJ: 0.87, HJ: 0.88, MP: 0.90, CO: 0.94, BTN: 1.00, SB: 1.08, BB: 1.20 };
/** 位置归类：6max / 9max 统一映射 */
const OPENER_CLASS = { UTG: 'EP', 'UTG+1': 'EP', 'UTG+2': 'EP', LJ: 'EP', HJ: 'EP', MP: 'EP', CO: 'CO', BTN: 'BTN', SB: 'SB', BB: 'BB' };
const RESPONDER_CLASS = { UTG: 'UTG', 'UTG+1': 'UTG', 'UTG+2': 'UTG', LJ: 'LJ', HJ: 'HJ', MP: 'MP', CO: 'CO', BTN: 'BTN', SB: 'SB', BB: 'BB' };

/* ---------------- L3 加注链档位基准宽度（绝对全范围 %） ---------------- */
/** 加注链序号 → 档位：1=开池，2=3bet，3=4bet，4=5bet，5+=6bet+ */
const TIER_WIDTH = { 4: [4, 6], 5: [1.5, 3], 6: [1, 1.5] };
const TIER_CLAMP = { 4: [1.5, 8], 5: [0.8, 4], 6: [0.5, 2] };
const TIER_LABEL = { 2: '开池', 3: '3bet', 4: '4bet', 5: '5bet', 6: '6bet+' };
/** 开池档：各位置的开池范围宽度（GTO 口径，绝对全范围 %）
 *  V1.30：与 cards.js 的位置预设对齐 —— 枪口收紧（EP 16.5 → 15）、庄位放宽（BTN 42.5 → 48）、
 *  关位微调（CO 23.5 → 25）。小盲 37.5 → 40 与新增的 SB 预设（40%）保持同一口径，
 *  避免「Hero 侧按 40% 应对、对手侧按 37.5% 开池」这种一侧紧一侧松的错配。 */
const OPEN_WIDTH = { EP: 15, CO: 25, BTN: 48, SB: 40, BB: 78 };
const OPEN_CLAMP = [4, 90];

/* ---------------- L4 结构修正阶梯（按「几个 BB」分段） ---------------- */
const OPEN_SIZE_F = [[2.0, 1.12], [2.5, 1.00], [3.5, 0.88], [Infinity, 0.78]];
const RAISE_SIZE_F = [[3, 1.08], [8, 1.00], [15, 0.92], [Infinity, 0.85]];
const STACK_F = [[40, 0.90], [150, 1.00], [Infinity, 1.06]];
/** 宽度硬边界，防止画像放宽后爆表 */
const W_BASE_CLAMP = [3, 20];
const W_FINAL_CLAMP = [2, 22];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function stepF(table, v) {
  for (const [lim, f] of table) if (v <= lim) return f;
  return table[table.length - 1][1];
}

/**
 * 把剥削画像宽度作用到对手范围。
 * V1.15：范围宽度已由派生层按「绝对宽度目标」算好（preNarrowed=true），
 * 此处不再重复调整宽度；actionLocked 仍禁止松型复活已剔除组合。
 */
export function applyArchetypeToRange(actionMatrix, width, intensity = 1, actionLocked = false, preNarrowed = false) {
  if (!actionMatrix) return actionMatrix;
  if (preNarrowed) return actionMatrix;
  if (!actionLocked) return applyRangeWidth(actionMatrix, width, intensity);
  const tightened = applyRangeWidth(actionMatrix, Math.min(1, Number(width) || 1), intensity);
  const out = emptyMatrix();
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const locked = Number(actionMatrix[i]?.[j]) || 0;
    out[i][j] = locked < 0.02 ? 0 : Math.min(locked, Number(tightened[i]?.[j]) || 0);
  }
  return out;
}

/**
 * 翻前起手牌类强度评分（数值越大越强）。
 *
 * V1.22 重写。旧公式把口袋对与非同花放在两套互不兼容的量纲里：
 *   口袋对 = 0.50 + i*0.038            → AA 0.956 / KK 0.918 / QQ 0.880
 *   非同花 = 0.10 + hi*0.030 + lo*0.022 + 同花 0.085 + 间隔调整 + Broadway 加成（上限 0.98）
 * 于是顶端被非同花占据，出现反常识排序：AKs 0.967 > AA 0.956、AQs 0.925 > KK 0.918、AKo 0.882 > QQ 0.880。
 * 后果：「取最强 N 组合」时 AKo 一格 12 组合会整格压在 QQ 之前，把 QQ 完全挤出 5bet 范围，
 * 对手范围里只剩 AA/AKo/AKs/AQs/KK（口袋对仅 12/30、QQ 缺席），AK 占 16/30，
 * 于是 Hero 的 QQ 权益被系统性虚高（52.7%，真实约 37%）。
 *
 * 新口径与通用起手牌强度序一致：
 *   AA > KK > QQ > JJ > AKs > TT > 99 > AQs > AKo > AJs > KQs > …
 * 实现：口袋对按点数单调；非同花按「高张点数 + 同花加成 + 连张加成 − 间隔惩罚」。
 * 注：cards.js 的 classScore 是「预设权重渐变函数」（刻度与 RANGE_PRESETS 的 cut 绑定），
 *     本函数是「强度排序函数」，两者用途不同，不共用刻度。
 */
function strength(i, j) {
  // V1.22：强度公式迁到 cards.js 的 rankStrength（与 solver-core 的价值/诈唬带共用一份）
  const hi = Math.max(i, j), lo = Math.min(i, j);
  return rankStrength(hi, lo, i > j);                 // i>j → 同花（与 cards.js 的 matrix 约定一致）
}

/**
 * 统计一方在决策点之前的翻前「再加注级别」：
 *   0 = 未加注（limp / 仅跟注）；1 = 开池加注或 3bet；2 = 4bet；3+ = 5bet 及以上。
 * 仅在对手的加注高于当时桌面最高额时计一级，避免把「加注额被反超后被动跟注」误判。
 * 保留此函数供旧口径与既有断言使用；V1.15 的宽度派生改用 preflopRaiseTier。
 */
export function preflopRaiseLevel(hand, side, decisionIndex = Infinity) {
  const actions = (hand && hand.actions) || [];
  const target = String(side || '').toLowerCase();
  let highest = 1, level = 0;
  const n = Math.max(0, Math.min(Number(decisionIndex) === Infinity ? actions.length : Number(decisionIndex), actions.length));
  for (let i = 0; i < n; i++) {
    const a = actions[i];
    if (String(a.street).toUpperCase() !== 'PREFLOP') continue;
    if (a.type !== 'RAISE_TO' && a.type !== 'ALLIN' && a.type !== 'BET') continue;
    const amt = Number(a.amountBB) || 0;
    if (amt <= highest + 1e-6) continue;
    const actor = String(a.actor || '').toUpperCase();
    const u = actor === 'HERO' || actor === String(hand.positions?.hero || '').toUpperCase() ? 'hero'
      : actor === 'VILLAIN' || actor === String(hand.positions?.villain || '').toUpperCase() ? 'villain' : 'other';
    if (u === target) level++;
    highest = amt;
  }
  return level;
}

/** 旧口径收窄比例（相对位置预设）。V1.15 起不再用于宽度派生，仅保留兼容。 */
export function raiseLevelFraction(level, stackBB) {
  const base = level <= 0 ? 1 : level === 1 ? 0.40 : level === 2 ? 0.20 : level === 3 ? 0.12 : 0.09;
  const deep = Number(stackBB) >= 150 && level >= 2;
  return deep ? Math.max(0.06, Math.round(base * 0.8 * 1000) / 1000) : base;
}

/**
 * 按牌型强度把范围收窄到最强的 fraction 组合数；返回新矩阵，不修改输入。
 *
 * V1.22：旧实现按「格子整块累加」，一个 12 组合的 AKo 格会把累计值从 20 直接跳到 32，
 * 越过 limit 后立即 break —— 中间所有更弱的类别（尤其 QQ）被整格丢弃。
 * 新实现改为「前缀语义」：按强度降序逐类纳入；装不下的那一类直接停止，
 * 不再往下捡更弱的类别补位 → 范围 = 强度序列的一个前缀，类别完整、不会半类，
 * 且最弱的缺口由「下一类装不下」自然界定（宽度略低于目标属正常）。
 */
export function narrowRangeTop(matrix, fraction, minWeight = 0.02) {
  if (!matrix || !(fraction > 0) || fraction >= 1) return matrix;
  const cells = [];
  let total = 0;
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const w = Number(matrix[i]?.[j]) || 0;
    if (w < minWeight) continue;
    const combos = i === j ? 6 : (i > j ? 4 : 12);
    total += combos;
    cells.push({ i, j, w, combos, s: strength(i, j) });
  }
  if (!cells.length) return matrix;
  cells.sort((a, b) => b.s - a.s || b.w - a.w || (b.i - a.i) || (b.j - a.j));
  const out = emptyMatrix();
  const limit = total * fraction;
  let acc = 0;
  for (const c of cells) {
    if (acc >= limit) break;
    const next = acc + c.combos;
    if (next <= limit) { out[c.i][c.j] = c.w; acc = next; continue; }
    // 装不下：若超限量不超过缺口，纳入这一类（更接近目标宽度）后停止
    if (next - limit <= limit - acc) { out[c.i][c.j] = c.w; acc = next; }
    break;
  }
  return out;
}

/* ---------------- V1.15：绝对宽度口径 ---------------- */

/** 动作方归属：hero / villain / other */
function actorSide(hand, a) {
  const actor = String(a.actor || '').toUpperCase();
  const hero = String(hand?.positions?.hero || '').toUpperCase();
  const villain = String(hand?.positions?.villain || '').toUpperCase();
  if (actor === 'HERO' || (hero && actor === hero)) return 'hero';
  if (actor === 'VILLAIN' || (villain && actor === villain)) return 'villain';
  return 'other';
}

function sidePos(hand, side) {
  return String(hand?.positions?.[side] || '').toUpperCase();
}

/**
 * V1.22-⑥：Hero 的「翻后应对范围」（价格闸门用）。
 *
 * 背景：Hero 的翻后范围由翻前行动决定 —— 跟了对手的 3bet，范围就只剩 QQ+/AK 一类；
 * 但 hand.ranges.hero 是**位置预设**（BTN 开池约前 62%），完全没有按翻前加注链收窄。
 * 价格闸门要回答的是「对手面对 Hero 的加注时，Hero 的范围有多强」，
 * 对手只知道自己面对的是「跟了 3bet 的 BTN」，并不知道这是开池范围。
 * 若用开池范围算，对手所有组合的权益被系统性抬高 → 判成「都能跟注」→ 弃牌率接近 0
 * → Hero 的大尺度加注 EV 被虚抬（实测 K4 翻牌：加注至 44 BB 凭空多出 +23 BB）。
 *
 * 本函数只产出「对手眼中 Hero 的范围」，供价格闸门做权益基准；
 * 不写回 hand.ranges、不改动 IndexedDB 已录数据、不改变 CFR 树使用的 Hero 范围。
 *
 * 宽度口径（占全范围 %）：
 *   防守方（Hero 跟注了对手最后一手加注）：open 40 / 3bet 13 / 4bet 6 / 5bet 3 / 6bet+ 2
 *   进攻方（Hero 自己最后加注）        ：open 42 / 3bet 10 / 4bet 5 / 5bet 2.5 / 6bet+ 1.5
 */
const HERO_DEFENSE_PCT = { 1: 40, 2: 13, 3: 6, 4: 3, 5: 2 };
const HERO_AGGRESS_PCT = { 1: 42, 2: 10, 3: 5, 4: 2.5, 5: 1.5 };
export function heroGateRangeMatrix(hand, decisionIndex = Infinity) {
  const base = hand?.ranges?.hero || null;
  if (!base) return null;
  const chain = preflopRaiseChain(hand, decisionIndex);
  if (!chain.length) return null;           // 无人加注 → 维持位置预设
  const last = chain[chain.length - 1];
  const level = Math.min(5, chain.length);  // 1=开池 2=3bet 3=4bet 4=5bet 5=6bet+
  const heroIsAggressor = last.side === 'hero';
  const pct = heroIsAggressor ? HERO_AGGRESS_PCT[level] : HERO_DEFENSE_PCT[level];
  const presetCombos = matrixToCombos(base, [], 0.02, TOTAL_COMBOS).length;
  if (!presetCombos) return null;
  const targetCombos = Math.max(1, Math.round(pct / 100 * TOTAL_COMBOS));
  const matrix = narrowRangeTop(base, targetCombos / presetCombos);
  return {
    matrix, level, pct, heroIsAggressor,
    actualCombos: matrixToCombos(matrix, [], 0.02, TOTAL_COMBOS).length,
    label: heroIsAggressor
      ? `Hero 作为加注方（${level}bet 档）应对范围 ≈ ${pct}%`
      : `Hero 应对 ${level}bet 的防守范围 ≈ ${pct}%`
  };
}

/**
 * 决策点之前的翻前加注链（每次加注额高于当时桌面最高额者入链）。
 * 链序号即加注层级：第 1 位 = 开池，第 2 位 = 3bet，第 3 位 = 4bet，以此类推。
 */export function preflopRaiseChain(hand, decisionIndex = Infinity) {
  const actions = (hand && hand.actions) || [];
  const n = Math.max(0, Math.min(Number(decisionIndex) === Infinity ? actions.length : Number(decisionIndex), actions.length));
  const chain = [];
  let highest = Number(hand?.stakes?.sb) || 1;
  for (let i = 0; i < n; i++) {
    const a = actions[i];
    if (String(a.street).toUpperCase() !== 'PREFLOP') continue;
    if (a.type !== 'RAISE_TO' && a.type !== 'ALLIN' && a.type !== 'BET') continue;
    const amt = Number(a.amountBB) || 0;
    if (amt <= highest + 1e-6) continue;
    chain.push({ idx: i, side: actorSide(hand, a), amountBB: amt });
    highest = amt;
  }
  return chain;
}

/**
 * 判定某一方在决策点所处的加注档位。
 *   对方是再加注方（链中位置 ≥ 2）→ 3bet / 4bet / 5bet 档，按 L1 位置对表收窄
 *   对方是开池方（链中第 1 位）   → 开池档，按各位置开池宽度收窄
 *   对方完全未加注                → null，维持位置预设
 */
export function preflopRaiseTier(hand, side, decisionIndex = Infinity) {
  const chain = preflopRaiseChain(hand, decisionIndex);
  const s = String(side || 'villain').toLowerCase();
  let last = -1;
  chain.forEach((c, i) => { if (c.side === s) last = i; });
  if (last < 0) return null;
  const chainIndex = last + 1;
  const isOpener = last === 0;
  const tier = isOpener ? 2 : chainIndex <= 2 ? 3 : chainIndex === 3 ? 4 : chainIndex === 4 ? 5 : 6;
  return {
    chain, chainIndex, tier, tierLabel: TIER_LABEL[tier], isOpener,
    opener: chain[0], responderRaise: chain[last],
    openerPos: sidePos(hand, chain[0].side), responderPos: sidePos(hand, s)
  };
}

/** 画像宽度倍率：1 + (width - 1) × intensity */
export function archetypeWidth(archetype, intensity = 1) {
  const A = ARCHETYPE_PARAMS[archetype] || null;
  if (!A) return 1;
  const k = Number(intensity);
  return 1 + (A.width - 1) * (Number.isFinite(k) ? k : 1);
}

/** 由档位与结构修正算出目标绝对宽度（占全范围 %） */
export function targetWidthPct(info, opts = {}) {
  const bb = Number(opts.bb) || 2;
  const styleWidth = Number(opts.styleWidth) || 1;
  const openRel = (Number(info.opener?.amountBB) || 0) / bb;
  const raiseRel = (Number(info.responderRaise?.amountBB) || 0) / bb;
  const stackBB = Number(opts.stackBB) || 0;
  let base;
  if (info.tier === 2) {
    // 开池档：对手自己开的池 → 范围宽度由其位置决定（BTN 约 42%、CO 约 24%、EP 约 16%）
    base = clamp(OPEN_WIDTH[OPENER_CLASS[info.openerPos]] ?? 20, OPEN_CLAMP[0], OPEN_CLAMP[1]);
  } else if (info.tier === 3) {
    const fo = F_OPENER[OPENER_CLASS[info.openerPos]] ?? 1;
    const fr = F_RESPONDER[RESPONDER_CLASS[info.responderPos]] ?? 1;
    base = clamp(ANCHOR_PCT * fo * fr, W_BASE_CLAMP[0], W_BASE_CLAMP[1]);
  } else {
    const t = TIER_WIDTH[info.tier] || TIER_WIDTH[6];
    const c = TIER_CLAMP[info.tier];
    base = clamp((t[0] + t[1]) / 2, c[0], c[1]);
  }
  const f = stepF(OPEN_SIZE_F, openRel)
    * (info.tier === 2 ? 1 : stepF(RAISE_SIZE_F, raiseRel))
    * stepF(STACK_F, stackBB);
  let pct = base * f * styleWidth;
  if (info.tier === 2) pct = clamp(pct, OPEN_CLAMP[0], OPEN_CLAMP[1]);
  else if (info.tier === 3) pct = clamp(pct, W_FINAL_CLAMP[0], W_FINAL_CLAMP[1]);
  else {
    const c = TIER_CLAMP[info.tier];
    pct = clamp(pct, c[0], c[1]);
  }
  return { pct, basePct: base, f, styleWidth, openRel, raiseRel };
}

/* ---------------- V1.29：冷跟注（cold call）范围 ---------------- */
/**
 * 背景（老大指出「CO 冷跟注 BTN open 怎么会有 J2s」后的真实缺陷）：
 * 旧实现只对「加注方」派生范围（preflopRaiseChain 只看 RAISE_TO/ALLIN/BET）。
 * 对手若只是 CALL，tier=null → widthInfo=null → 直接使用位置预设矩阵，
 * 而 posPreset 只映射 BB/SB/BTN，其余位置（含 CO）全部 fallback 到 'btn'
 * → CO 的「冷跟注范围」被当成 BTN 开池 62%（826 组合），J2s 权重 0.455 直接进池。
 *
 * 物理口径：冷跟注范围用于「翻前没有加注、只是跟了别人开池」的对手。
 * 锚点取 BTN 冷跟注 CO 开池 ≈ 12%（有位置、无身后压力）。
 *   L1 跟注方位置：越靠后越宽（有位置优势）；BB 因有底池赔率与关池特性显著更宽
 *   L2 开池方位置：开池越早范围越强 → 冷跟注越窄
 *   L3 结构修正：复用开池尺寸/后手深度阶梯
 * 夹紧 [3, 55]，避免画像放宽后爆表。
 */
const COLDCALL_ANCHOR_PCT = 12;
const F_COLDCALL_POS = { UTG: 0.62, LJ: 0.68, HJ: 0.74, MP: 0.72, CO: 0.85, BTN: 1.00, SB: 0.88, BB: 3.30 };
const F_COLDCALL_OPENER = { EP: 0.85, CO: 0.96, BTN: 1.00, SB: 1.05 };
const COLDCALL_CLAMP = [3, 55];

/**
 * 判断对手是否为「翻前冷跟注方」：对手有 CALL 动作，且自身没有任何加注。
 * 返回开池信息（供宽度派生），否则 null。
 */
export function preflopCallerInfo(hand, side, decisionIndex = Infinity) {
  const actions = (hand && hand.actions) || [];
  const target = String(side || 'villain').toLowerCase();
  const n = Math.max(0, Math.min(Number(decisionIndex) === Infinity ? actions.length : Number(decisionIndex), actions.length));
  let called = false, raised = false, openerAmount = 0;
  let highest = Number(hand?.stakes?.sb) || 1;
  let opener = null;
  for (let i = 0; i < n; i++) {
    const a = actions[i];
    if (String(a.street).toUpperCase() !== 'PREFLOP') continue;
    const u = actorSide(hand, a);
    const amt = Number(a.amountBB) || 0;
    if (a.type === 'RAISE_TO' || a.type === 'ALLIN' || a.type === 'BET') {
      if (amt <= highest + 1e-6) continue;
      if (u === target) raised = true;
      else if (!opener) opener = { side: u, amountBB: amt, actor: a.actor };
      highest = amt;
    } else if (a.type === 'CALL' && u === target) {
      called = true;
    }
  }
  if (!called || raised || !opener) return null;
  /* V1.32：开池方可能是第三方位置（如 UTG open、CO 冷跟注、Hero/BTN 在后位），
   * 这时 sidePos(hand,'other') 取不到位置 → 宽度修正里的「开池方位置乘子」会静默失效。
   * 改为直接用行动记录里的 actor 位置标签。 */
  const openerPos = (opener.side === 'other'
    ? String(opener.actor || '').toUpperCase()
    : sidePos(hand, opener.side)) || String(opener.actor || '').toUpperCase();
  return { opener, openerPos, responderPos: sidePos(hand, target), callAmountBB: 0 };
}

/** 冷跟注目标宽度（绝对全范围 %） */
export function targetColdCallPct(info, opts = {}) {
  const bb = Number(opts.bb) || 2;
  const styleWidth = Number(opts.styleWidth) || 1;
  const openRel = (Number(info.opener?.amountBB) || 0) / bb;
  const stackBB = Number(opts.stackBB) || 0;
  const base = clamp(
    COLDCALL_ANCHOR_PCT * (F_COLDCALL_POS[RESPONDER_CLASS[info.responderPos]] ?? 0.85)
      * (F_COLDCALL_OPENER[OPENER_CLASS[info.openerPos]] ?? 1),
    COLDCALL_CLAMP[0], COLDCALL_CLAMP[1]);
  const f = stepF(OPEN_SIZE_F, openRel) * stepF(STACK_F, stackBB);
  const pct = clamp(base * f * styleWidth, COLDCALL_CLAMP[0], COLDCALL_CLAMP[1]);
  return { pct, basePct: base, f, styleWidth, openRel, raiseRel: 0 };
}

/** 为冷跟注方派生范围；返回 null 表示对手不是冷跟注方。 */
export function buildColdCallRangeMatrix(hand, decisionIndex = Infinity, opts = {}) {
  const info = preflopCallerInfo(hand, opts.side || 'villain', decisionIndex);
  if (!info) return null;
  const base = hand?.ranges?.villain || null;
  if (!base) return null;
  const presetCombos = matrixToCombos(base, [], 0.02, TOTAL_COMBOS).length;
  if (!presetCombos) return null;
  const t = targetColdCallPct(info, { bb: hand?.stakes?.bb, stackBB: opts.stackBB, styleWidth: opts.styleWidth });
  const targetCombos = Math.max(1, Math.round(t.pct / 100 * TOTAL_COMBOS));
  /* ---------------- V1.32：改用「平跟倾向表」选取类别 ----------------
   * V1.29 用 narrowRangeTop 从位置预设里取「最强的 N 组合」，于是 AA/KK/QQ/AK
   * 全部留在冷跟注范围里 —— 物理上矛盾：这些牌面对开池会 3bet，不会平跟。
   * 而按强度序取连续带也不可行：强度序把 A9o 排在 66 之前、把 54s 排在 44 之前，
   * 与 GTO 平跟图谱（88-22、87s-54s、AJ/AT 宽子跟注；A9o/54o 弃牌）不符。
   * 改法：逐类别给「平跟倾向」权重（0 = 不会平跟），按权重降序累计到目标宽度 ——
   * 位置越差、开池方越强，最弱的平跟牌自然先掉出宽度。 */
  const posF = F_COLDCALL_POS[RESPONDER_CLASS[info.responderPos]] ?? 0.85;
  const openerF = F_COLDCALL_OPENER[OPENER_CLASS[info.openerPos]] ?? 1;
  const f = posF * openerF * (Number(opts.styleWidth) || 1);
  const classes = [];
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const w0 = coldCallClassWeight(i, j);
    if (w0 <= 0) continue;
    classes.push({ i, j, w: w0 * f, combos: i === j ? 6 : (i > j ? 4 : 12) });
  }
  if (!classes.length) return null;
  classes.sort((a, b) => b.w - a.w || (b.i - a.i) || (b.j - a.j));
  const matrix = emptyMatrix();
  let acc = 0;
  const used = [];
  for (const c of classes) {
    if (acc + c.combos > targetCombos) break;   // 装不下即停：不超目标宽度
    matrix[c.i][c.j] = c.w;
    acc += c.combos;
    used.push({ label: classLabelOf(c.i, c.j), combos: c.combos, w: c.w });
  }
  if (!acc) return null;
  return {
    matrix, info, target: t, targetCombos, presetCombos,
    actualCombos: acc, classes: used,
    // 顶端被剔除的「会再加注」类别（供 UI 如实说明为什么没有 AA/KK）
    excludedTop: coldCallExcludedTop()
  };
}

/* ---------------- V1.32：平跟倾向表（锚点 = CO 面对 BTN 开池 2.5~3x，100bb） ---------------- */
/**
 * 权重含义：该类别「平跟（冷跟注）」的倾向，0 = 不会平跟
 *   · 权重 0 且很强（AA/KK/QQ/AK）→ 面对开池会再加注，绝不平跟
 *   · 权重 0 且很弱（A8o 以下、K9o 以下等）→ 面对开池直接弃牌
 * 非同花里 A8o 及以下默认 0（表内未列出的即为 0）。
 */
const COLDCALL_PAIR_W = {
  '2': 0.10, '3': 0.20, '4': 0.35, '5': 0.55, '6': 0.75, '7': 0.95, '8': 1.00,
  '9': 0.85, 'T': 0.70, 'J': 0.50, 'Q': 0.30, 'K': 0, 'A': 0
};
const COLDCALL_SUITED_W = {
  'AK': 0, 'AQ': 0.50, 'AJ': 0.90, 'AT': 1.00, 'A9': 0.95, 'A8': 0.80, 'A7': 0.70,
  'A6': 0.60, 'A5': 0.60, 'A4': 0.35, 'A3': 0.25, 'A2': 0.20,
  'KQ': 0.85, 'KJ': 0.95, 'KT': 0.85, 'K9': 0.75, 'K8': 0.60, 'K7': 0.45, 'K6': 0.35,
  'K5': 0.30, 'K4': 0.20, 'K3': 0.15, 'K2': 0.10,
  'QJ': 0.90, 'QT': 0.70, 'Q9': 0.55, 'Q8': 0.40, 'Q7': 0.30, 'Q6': 0.20, 'Q5': 0.15,
  'Q4': 0.10, 'Q3': 0.10, 'Q2': 0.05,
  'JT': 0.80, 'J9': 0.60, 'J8': 0.40, 'J7': 0.25, 'J6': 0.15, 'J5': 0.15, 'J4': 0.10,
  'J3': 0.05, 'J2': 0.05,
  'T9': 0.60, 'T8': 0.40, 'T7': 0.20, 'T6': 0.15, 'T5': 0.10, 'T4': 0.05, 'T3': 0.05, 'T2': 0.05,
  '98': 0.45, '87': 0.30, '76': 0.25, '65': 0.20, '54': 0.15, '43': 0.05, '32': 0.05, '23': 0.05
};
const COLDCALL_OFFSUIT_W = {
  'AQ': 0.70, 'AJ': 0.60, 'AT': 0.30, 'A9': 0.10,
  'KQ': 0.50, 'KJ': 0.25, 'KT': 0.10,
  'QJ': 0.35, 'QT': 0.15,
  'JT': 0.20,
  'T9': 0.05
};
/** 类别 (i,j) 的平跟倾向（0 = 不会平跟）。矩阵约定：i===j 对子，i>j 同花，i<j 非同花。 */
export function coldCallClassWeight(i, j) {
  if (i === j) return COLDCALL_PAIR_W[RANKS[i]] ?? 0;
  const hi = Math.max(i, j), lo = Math.min(i, j);
  const key = RANKS[hi] + RANKS[lo];
  return i > j ? (COLDCALL_SUITED_W[key] ?? 0) : (COLDCALL_OFFSUIT_W[key] ?? 0);
}
function classLabelOf(i, j) {
  if (i === j) return RANKS[i] + RANKS[j];
  return RANKS[Math.max(i, j)] + RANKS[Math.min(i, j)] + (i > j ? 's' : 'o');
}
/** 顶端「会再加注」段：面对开池会 3bet / 加注的牌，绝不平跟（故平跟倾向为 0）。
 *  QQ / JJ / TT / 99 / AQs / AQo 在图谱里是混合档（部分平跟、部分再加注），
 *  由平跟倾向表里的非零权重表达，不列入本清单。 */
const COLDCALL_RAISE_SEGMENT = ['AA', 'KK', 'AKs', 'AKo'];
/** 顶端被剔除的「会再加注」类别（供 UI 说明为什么范围里没有 AA/KK） */
function coldCallExcludedTop() {
  return COLDCALL_RAISE_SEGMENT.filter(lbl => {
    if (lbl.length === 2) return (COLDCALL_PAIR_W[lbl[0]] ?? 0) === 0;
    const r0 = RANKS.indexOf(lbl[0]), r1 = RANKS.indexOf(lbl[1]);
    const key = r0 > r1 ? lbl[0] + lbl[1] : lbl[1] + lbl[0];
    const tbl = lbl.endsWith('s') ? COLDCALL_SUITED_W : COLDCALL_OFFSUIT_W;
    return (tbl[key] ?? 0) === 0;
  });
}

/**
 * 为本次求解派生最终对手范围（绝对宽度口径）。
 * 返回 null 表示「无需收窄」（对手不是再加注方 / 无加注）。
 */
export function buildPreflopRangeMatrix(hand, decisionIndex = Infinity, opts = {}) {
  const info = preflopRaiseTier(hand, opts.side || 'villain', decisionIndex);
  if (!info) return null;
  const base = hand?.ranges?.villain || null;
  if (!base) return null;
  const presetCombos = matrixToCombos(base, [], 0.02, TOTAL_COMBOS).length;
  if (!presetCombos) return null;
  const t = targetWidthPct(info, {
    bb: hand?.stakes?.bb, stackBB: opts.stackBB, styleWidth: opts.styleWidth
  });
  const targetCombos = Math.max(1, Math.round(t.pct / 100 * TOTAL_COMBOS));
  const matrix = narrowRangeTop(base, targetCombos / presetCombos);
  return {
    matrix, info, target: t, targetCombos, presetCombos,
    actualCombos: matrixToCombos(matrix, [], 0.02, TOTAL_COMBOS).length
  };
}

/* ---------------- V1.37：先开池、后跟 3bet 的防守范围 ---------------- */
/**
 * 背景（老大用 AcKd / Ad9h6sTd 转牌牌谱抓出的真实缺陷）：
 *   CO 开池 4 → BTN 3bet 12.5 → CO 只 call 8.5。
 *   旧实现：preflopCallerInfo 要求「全程无加注」→ CO 自己加注过，不触发冷跟注；
 *   preflopRaiseTier 认 CO 为开池方（tier=2）→ 用「CO 开池 25%」范围，
 *   把 AA/KK/QQ/AK 全留在范围里。但 CO 若持这些牌面对 3bet 必然 4bet 或弃牌，
 *   只 call 说明其范围是「开池范围 − 4bet 段」，物理上不应含顶端牌。
 *
 * 物理口径：目标方先开池、对方 3bet、目标方只 call（未 4bet）→ 跟 3bet 防守范围。
 * 宽度锚点取 CO 面对 BTN 标准 3bet ≈ 12%（全范围），按防守方位置 / 3bet 方位置 /
 * 3bet 尺寸 / 后手深度修正，夹紧 [4, 30]。选牌用「跟 3bet 平跟倾向表」：
 * 顶端 4bet 段权重为 0，小对子保留（set mining），同花连张按强度递减。
 */
const CALL3BET_ANCHOR_PCT = 12;
const F_CALL3BET_DEF = { UTG: 0.55, LJ: 0.60, HJ: 0.68, MP: 0.66, CO: 0.82, BTN: 1.00, SB: 0.88, BB: 1.15 };
const F_CALL3BET_AGG = { EP: 0.80, CO: 0.90, BTN: 1.00, SB: 1.08, BB: 1.15 };
const CALL3BET_SIZE_F = [[3, 1.12], [4.5, 1.00], [7, 0.88], [Infinity, 0.75]];
const CALL3BET_CLAMP = [4, 30];
/** 面对 3bet 的稳定 4bet 段：绝不会只 call。
 * V1.39 修正：KQs 不属于“只 4bet”段——100bb 6max 的 UTG vs SB 3bet 节点 KQs 是 100% call
 * （ART/GTO 100bb 6max 范围文件，2026-11-20），旧实现把 KQs 一并剔除过紧。
 * KQo 在同一节点是 100% fold，也不是 4bet；放到下面的「早期位弃牌段」单独说明。 */
const CALL3BET_4BET_SEG = ['AA', 'KK', 'QQ', 'JJ', 'AKs', 'AKo', 'AQs', 'AQo', 'AJs', 'AJo'];
/** 早期位开池后面对盲注 3bet 的 KQo：高额底池赔率与位置劣势下不进平跟范围。
 * 仅对 UTG/LJ/HJ/MP/CO 生效；BTN/SB/BB 面对盲注 3bet 时 KQo 可跟/混合，不应一刀切。 */
const CALL3BET_EARLY_FOLD_SEG = ['KQo'];
const CALL3BET_FOLD_DEF = new Set(['UTG', 'LJ', 'HJ', 'MP', 'CO']);
/** 按防守方原始位置确定被剔除的类别（返回两个原因不同的集合） */
function call3betExcludedSegments(info) {
  const responder = RESPONDER_CLASS[info && info.openerPos] || '';
  const fold = CALL3BET_FOLD_DEF.has(responder) ? CALL3BET_EARLY_FOLD_SEG.slice() : [];
  return { fourBet: CALL3BET_4BET_SEG.slice(), fold, all: new Set(CALL3BET_4BET_SEG.concat(fold)) };
}

/** 目标方是否在「自己开池 → 对方 3bet → 自己只 call」的防守线上 */
export function preflopCall3BetInfo(hand, side, decisionIndex = Infinity) {
  const actions = (hand && hand.actions) || [];
  const target = String(side || 'villain').toLowerCase();
  const n = Math.max(0, Math.min(Number(decisionIndex) === Infinity ? actions.length : Number(decisionIndex), actions.length));
  let open = null, re = null, called = false, reRaised = false;
  let highest = Number(hand?.stakes?.sb) || 1;
  for (let i = 0; i < n; i++) {
    const a = actions[i];
    if (String(a.street).toUpperCase() !== 'PREFLOP') continue;
    const u = actorSide(hand, a);
    const amt = Number(a.amountBB) || 0;
    if (a.type === 'RAISE_TO' || a.type === 'ALLIN' || a.type === 'BET') {
      if (amt <= highest + 1e-6) continue;
      if (u === target && !open) open = { idx: i, amountBB: amt, actor: a.actor };
      else if (u !== target && open && !re) re = { idx: i, amountBB: amt, side: u, actor: a.actor };
      else if (u === target && re) reRaised = true;   // 目标方 4bet → 不是防守线
      highest = amt;
    } else if (a.type === 'CALL' && u === target && re) {
      called = true;
    }
  }
  if (!open || !re || !called || reRaised) return null;
  const reraiserPos = (re.side === 'other'
    ? String(re.actor || '').toUpperCase()
    : sidePos(hand, re.side)) || String(re.actor || '').toUpperCase();
  return {
    openerPos: sidePos(hand, target), reraiserPos,
    openAmountBB: open.amountBB, reraiseAmountBB: re.amountBB,
    callAmountBB: Math.max(0, re.amountBB - open.amountBB)
  };
}

/** 跟 3bet 目标宽度（绝对全范围 %） */
export function targetCall3BetPct(info, opts = {}) {
  const bb = Number(opts.bb) || 2;
  const styleWidth = Number(opts.styleWidth) || 1;
  const stackBB = Number(opts.stackBB) || 0;
  const base = clamp(
    CALL3BET_ANCHOR_PCT * (F_CALL3BET_DEF[RESPONDER_CLASS[info.openerPos]] ?? 0.82)
      * (F_CALL3BET_AGG[OPENER_CLASS[info.reraiserPos]] ?? 1),
    CALL3BET_CLAMP[0], CALL3BET_CLAMP[1]);
  const f = stepF(CALL3BET_SIZE_F, (Number(info.reraiseAmountBB) || 0) / bb) * stepF(STACK_F, stackBB);
  const pct = clamp(base * f * styleWidth, CALL3BET_CLAMP[0], CALL3BET_CLAMP[1]);
  return { pct, basePct: base, f, styleWidth, openRel: (info.openAmountBB || 0) / bb, raiseRel: (info.reraiseAmountBB || 0) / bb };
}

/** 跟 3bet 的平跟倾向：4bet 段与早期位 KQo 弃牌段权重 0；99/TT 降权；其余沿用冷跟注图谱 */
function call3betClassWeight(i, j, excluded) {
  if (excluded && excluded.has(classLabelOf(i, j))) return 0;
  const w = coldCallClassWeight(i, j);
  if (!w) return 0;
  const hi = Math.max(i, j);
  if (i === j && hi >= 8) return w * 0.4;   // 99 / TT：混合档，降权
  return w;
}

/** 为「先开池 → 跟 3bet」方派生范围；返回 null 表示不在该防守线 */
export function buildCall3BetRangeMatrix(hand, decisionIndex = Infinity, opts = {}) {
  const info = preflopCall3BetInfo(hand, opts.side || 'villain', decisionIndex);
  if (!info) return null;
  const base = hand?.ranges?.villain || null;
  if (!base) return null;
  const presetCombos = matrixToCombos(base, [], 0.02, TOTAL_COMBOS).length;
  if (!presetCombos) return null;
  const t = targetCall3BetPct(info, { bb: hand?.stakes?.bb, stackBB: opts.stackBB, styleWidth: opts.styleWidth });
  const targetCombos = Math.max(1, Math.round(t.pct / 100 * TOTAL_COMBOS));
  const posF = F_CALL3BET_DEF[RESPONDER_CLASS[info.openerPos]] ?? 0.82;
  const aggF = F_CALL3BET_AGG[OPENER_CLASS[info.reraiserPos]] ?? 1;
  const f = posF * aggF * (Number(opts.styleWidth) || 1);
  const excluded = call3betExcludedSegments(info);
  const classes = [];
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const w0 = call3betClassWeight(i, j, excluded.all);
    if (w0 <= 0) continue;
    classes.push({ i, j, w: w0 * f, combos: i === j ? 6 : (i > j ? 4 : 12) });
  }
  if (!classes.length) return null;
  classes.sort((a, b) => b.w - a.w || (b.i - a.i) || (b.j - a.j));
  const matrix = emptyMatrix();
  let acc = 0;
  const used = [];
  for (const c of classes) {
    if (acc + c.combos > targetCombos) break;
    matrix[c.i][c.j] = c.w;
    acc += c.combos;
    used.push({ label: classLabelOf(c.i, c.j), combos: c.combos, w: c.w });
  }
  if (!acc) return null;
  return {
    matrix, info, target: t, targetCombos, presetCombos,
    actualCombos: acc, classes: used,
    excludedTop: excluded.fourBet, excludedFold: excluded.fold
  };
}

/**
 * 为本次求解派生双方范围。仅收窄对手（对手手牌未知，需从行动反推）；
 * Hero 手牌已知，保持其范围原样，确保手牌条件频率可用。
 * 返回 { hero, villain, villainLevel, fraction, note, widthInfo }。
 *
 * opts: { mode, archetype, intensity, stackBB }
 *   mode=exploit 时按画像宽度修正对手范围；GTO 模式不假设对手风格。
 */
export function rangesForDecision(hand, decisionIndex = Infinity, opts = {}) {
  const hero = hand?.ranges?.hero || null;
  const villainBase = hand?.ranges?.villain || null;
  const level = preflopRaiseLevel(hand, 'villain', decisionIndex);
  const mode = String(opts.mode || 'gto').toLowerCase();
  const styleWidth = mode === 'exploit' ? archetypeWidth(opts.archetype, opts.intensity) : 1;
  const sizeOpts = { side: 'villain', styleWidth, stackBB: opts.stackBB };
  /* V1.37：派生优先级 —— 先判「开池 → 跟 3bet」防守线（否则会被误判成开池档、
   * 保留 AA/KK/QQ/AK），再判纯加注方，最后判冷跟注方。三者互斥。 */
  let built = buildCall3BetRangeMatrix(hand, decisionIndex, sizeOpts);
  let kind = built ? 'call3bet' : null;
  if (!built) {
    built = buildPreflopRangeMatrix(hand, decisionIndex, sizeOpts);
    if (built) kind = 'raise';
  }
  if (!built) {
    built = buildColdCallRangeMatrix(hand, decisionIndex, sizeOpts);
    if (built) kind = 'coldcall';
  }
  const heroGate = heroGateRangeMatrix(hand, decisionIndex);
  if (!built) {
    return {
      hero, villain: villainBase, villainLevel: level, fraction: 1,
      note: '', widthInfo: null, heroGate
    };
  }
  const t = built.target;
  const info = built.info;
  const head = kind === 'call3bet'
    ? `对手 ${info.openerPos} 开池（${t.openRel.toFixed(2)}x）→ 跟 ${info.reraiserPos} 3bet（${t.raiseRel.toFixed(2)}x）`
    : kind === 'coldcall'
      ? `对手 ${info.openerPos} 开池（${t.openRel.toFixed(2)}x）· 冷跟注`
      : info.tier === 2
        ? `对手 ${info.openerPos} 开池（${t.openRel.toFixed(2)}x）`
        : `对手 ${info.tierLabel}（对 ${info.openerPos} ${t.openRel.toFixed(2)}x 开池）`;
  /* 冷跟注 / 跟 3bet 都是防守线：顶端再加注段不应出现在范围里。
   * 注释并入同一分支，避免 UI 与教学卡再各自切一遍。 */
  const topNote = (kind === 'coldcall' || kind === 'call3bet') && built.excludedTop && built.excludedTop.length
    ? ` · 已剔除顶端${kind === 'call3bet' ? '4bet' : '再加注'}段（${built.excludedTop.join(' ')}：对手只 call 未再加注，这些牌不在他范围里）`
    : '';
  const foldNote = kind === 'call3bet' && built.excludedFold && built.excludedFold.length
    ? ` · 早期位弃牌段（${built.excludedFold.join(' ')}：面对盲注 3bet 直接弃，不进平跟范围）`
    : '';
  const note = `${head} · 范围收窄至全范围 ${t.pct.toFixed(1)}%`
    + `（GTO 基准 ${t.basePct.toFixed(1)}% × 结构修正 ${t.f.toFixed(2)} × 风格 ×${t.styleWidth.toFixed(2)}）`
    + ` · 实际 ${built.actualCombos} 组合 / ${TOTAL_COMBOS}${topNote}${foldNote}`;
  return {
    hero, villain: built.matrix, villainLevel: level, heroGate,
    fraction: built.targetCombos / built.presetCombos,
    note, widthInfo: {
      pct: t.pct, basePct: t.basePct, styleWidth: t.styleWidth, f: t.f,
      tier: kind === 'call3bet' ? '跟3bet' : kind === 'coldcall' ? '冷跟注' : info.tierLabel,
      tierCode: kind === 'call3bet' ? 2 : kind === 'coldcall' ? 1 : info.tier,
      chainIndex: kind === 'call3bet' ? 2 : kind === 'coldcall' ? 1 : info.chainIndex,
      kind,
      openerPos: info.openerPos,
      responderPos: info.responderPos || info.openerPos,
      openRel: t.openRel, raiseRel: t.raiseRel,
      excludedTop: (kind === 'coldcall' || kind === 'call3bet') ? (built.excludedTop || []) : [],
      excludedFold: kind === 'call3bet' ? (built.excludedFold || []) : [],
      targetCombos: built.targetCombos, actualCombos: built.actualCombos, totalCombos: TOTAL_COMBOS
    }
  };
}
