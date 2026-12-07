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
import { emptyMatrix, applyRangeWidth, matrixToCombos, rankStrength, RANKS, eval7 } from './cards.js?v=1.40.0';
import { ARCHETYPE_PARAMS } from './archetypes.js?v=1.40.0';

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
  /* V1.40：截断顺序改为「顶端牌必留 → 预设权重优先 → 牌力强度序兜底」。
   *
   * 旧实现按 strength(i,j)（牌力强度序）排序后截断 —— 这会让
   * 「弱 K」（K4/K5 这类低踢脚 K）等预设里就属于合理范围的类别被系统性剔除：
   * 牌力序把它们排在末尾，而宽度截断先到为止。
   * 后果实测（V1.18 场景 / 6max Kc4d 对 BB 3bet 河牌大注）：
   *   对手范围被削到 102 组合、几乎没有 K 类组合 → Hero 权益从
   *   27.3% 塌到 4.8%，把「顶对 K 高牌面对河牌大注」误判成天塌。
   *
   * 但纯按预设权重排序也不行：5bet 这类**极窄范围**（2.3%）里，
   * 权重高的 AKs 会把 QQ 挤出去（实测 QQ 整体退出 5bet 范围，V1.22 缺陷 A 复发）。
   *
   * 正确口径（三段）：
   *  ① **顶端牌必留**：AA/KK/QQ/AKs 这类顶端价值牌在任何窄范围里都必须在
   *     （它们是加注/再加注的必然选择，不受宽度挤压）—— 按牌力强度序取前若干类。
   *  ② 其余按**预设权重**降序填充（权重 = 预设给该类别的范围优先级）。
   *  ③ 权重完全相同时用牌力强度序兜底，保证结果可复现且更合理。
   */
  const TOP_ALWAYS = new Set(['AA', 'KK', 'QQ', 'AKs', 'AKo']);
  cells.sort((a, b) => {
    const ta = TOP_ALWAYS.has(classLabelOf(a.i, a.j)) ? 1 : 0;
    const tb = TOP_ALWAYS.has(classLabelOf(b.i, b.j)) ? 1 : 0;
    if (ta !== tb) return tb - ta;                        // ① 顶端牌优先
    if (Math.abs(b.w - a.w) > 1e-9) return b.w - a.w;    // ② 预设权重
    return b.s - a.s || (b.i - a.i) || (b.j - a.j);       // ③ 强度序兜底
  });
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

/* ---------------- V1.40：位置对感知的 3bet 应对表 ----------------
 *
 * V1.39 的错误：剔除清单 CALL3BET_4BET_SEG 是**位置无关**的全局硬编码，
 * 把 AA/KK/QQ/JJ/AKs/AKo/AQs/AQo/AJs/AJo 一律剔除。老大指出 AJo/AQo/TT
 * 也能 call 3bet —— 核实无误。
 *
 * 物理事实（9max 100bb GTO，来源：RangeConverter「9-max 100bb cash preflop
 * charts (GTO)」，https://rangeconverter.com/articles/poker-charts-9-max-100bb-no-limit-texas-holdem，
 * 2026-12-07 取数）：面对 3bet 时，不同位置对的应对**结构完全不同**：
 *   · BTN 面对 BB 3bet：KK/AKs 总是加注；AA/QQ/AJo 一半跟一半加；JJ/A3s 一半跟一半全下；
 *     TT/99/88/77/66/AQs/AJs/KQs/AQo/KQo 等总是跟。
 *   · CO 面对 BTN 3bet：AA/KK/QQ/AKs 总是加注；TT/ATs/KJs/QJs/AQo 一半跟一半加。
 *   · CO 面对 SB/BB 3bet：AA/KK/QQ 一半跟一半加；JJ/TT/99 总是跟。
 * 也就是说「哪些牌只加注不跟」取决于**谁开的池、谁 3bet**，不是固定集合。
 *
 * 新模型：对每个位置对给出「面对 3bet 的平跟倾向」权重（0 = 不会平跟），
 * 再按位置乘子缩放。这与 COLDCALL 平跟倾向表是同一套机制，只是换了一张图谱。
 */

/** 面对 3bet 的应对分档（每类手牌在三张图里的处置方式）
 *  r = 总是加注（4bet），c = 总是跟注，m = 一半跟一半加注，s = 一半跟一半全下，
 *  f = 一半弃一半跟（跟注频率 50%），n = 总是弃牌（不进范围）
 *  键：牌面标签（AA / AKs / KQo …） */
const V3BET_PROFILES = {
  // BTN 面对 BB 3bet（盲注 3bet → 防守方可以很松地平跟）
  'BTN>BB': {
    r: ['KK', 'AKs'],
    c: ['TT', '99', '88', '77', '66', 'AQs', 'AJs', 'ATs', 'A9s', 'A8s', 'A7s', 'A6s', 'A5s', 'A4s',
      'KQs', 'KJs', 'KTs', 'K9s', 'K6s', 'QJs', 'QTs', 'Q9s', 'JTs', 'J9s', 'T9s', 'T8s', '76s', '54s', 'AQo', 'KQo'],
    m: ['AA', 'QQ', 'AJo'],
    s: ['JJ', 'A3s'],
    f: ['55', '44', '33', 'A2s', 'K8s', '98s', '87s', '65s', 'KJo'],
    n: []
  },
  // BTN 面对 SB 3bet（SB 3bet 极紧 → 防守方平跟更少、更多 4bet）
  'BTN>SB': {
    r: ['KK', 'AKs'],
    c: ['99', '88', '77', '66', '55', '44', '33', '22', 'AQs', 'AJs', 'ATs', 'A9s', 'A8s', 'A7s', 'A3s',
      'KQs', 'KJs', 'KTs', 'K9s', 'K6s', 'QJs', 'QTs', 'Q9s', 'JTs', 'J9s', 'T9s', 'T8s', '98s', '87s', '76s', '65s', '54s', 'AQo', 'AJo', 'KQo'],
    m: ['AA', 'QQ', 'TT'],
    s: ['JJ', 'A5s', 'A4s'],
    f: ['A6s', 'K8s', 'J8s', 'KJo'],
    n: []
  },
  // CO 面对 BTN 3bet（后位 3bet 最紧 → 防守方几乎只能弃或加注）
  'CO>BTN': {
    r: ['AA', 'KK', 'QQ', 'AKs'],
    c: ['99', '88', '77', '66', '44', '33', '22', 'AQs', 'AJs', 'KQs', 'QTs', 'JTs', '76s', '65s', '54s'],
    m: ['TT', 'ATs', 'A8s', 'A5s', 'A4s', 'KJs', 'KTs', 'K9s', 'QJs', 'AQo'],
    s: ['JJ'],
    f: ['55', 'A9s', 'T9s'],
    n: []
  },
  // CO 面对 SB 3bet
  'CO>SB': {
    r: ['AKs'],
    c: ['QQ', 'TT', '99', '88', '33', '22', 'AQs', 'AJs', 'ATs', 'A5s', 'A4s', 'KQs', 'KJs', 'KTs',
      'QJs', 'QTs', 'JTs', 'T9s', '87s', '76s', '65s', '54s', 'AKo', 'AQo'],
    m: ['AA', 'KK', 'JJ', 'K6s'],
    s: [],
    f: ['77', '66', '55', '44', 'A9s', 'J9s'],
    n: []
  },
  // CO 面对 BB 3bet
  'CO>BB': {
    r: [],
    c: ['JJ', 'TT', '99', 'AQs', 'AJs', 'ATs', 'A5s', 'A4s', 'KQs', 'KJs', 'KTs', 'QJs', 'QTs', 'JTs', '65s', '54s'],
    m: ['AA', 'KK', 'QQ', 'AKs', 'A8s', 'AQo'],
    s: ['AKo'],
    f: ['88', '77', '66', '33', '22', 'A9s', 'A7s', 'K9s', 'K6s', 'T9s', '87s', '76s', 'KQo'],
    n: []
  },
  /* 早期位（UTG/LJ/HJ/MP）开池面对 3bet：fold-heavy，防守范围最窄。
   * 数据来源：MyPokerCoaching「3 Bet Defense from Early Position (100BB Guide)」
   * —— UTG vs BTN 3bet：call 33.6% / 4bet 12.4%；UTG vs CO 3bet：call 32.6%；
   * UTG vs HJ 3bet：call 31%；UTG vs BB 3bet：call 36.7% / 4bet 6.9%。
   * 关键定性（该来源）：「88、99、TT 面对 3bet 多为弃牌，JJ 也约 50% 弃牌」。
   * 早期位开池范围本身就窄，面对 3bet 只能保留小口袋对与最强同花连张。 */
  'EP>BTN': {
    r: ['AA', 'KK', 'QQ', 'AKs'],
    c: ['JJ', 'TT', '99', '88', 'AQs', 'AJs', 'KQs', 'QJs', 'JTs'],
    m: ['AKo', 'AQo', 'AJo'],
    s: [],
    f: ['77', '66', '55', '44', '22', 'A5s', 'A4s', 'KJs', 'KTs', 'T9s', '98s', '87s'],
    n: []
  },
  'EP>SB': {
    r: ['AA', 'KK', 'QQ', 'AKs'],
    c: ['JJ', 'TT', '99', '88', 'AQs', 'AJs', 'ATs', 'A5s', 'A4s', 'KQs', 'KJs', 'KTs', 'QJs', 'JTs', 'T9s', '98s', '87s', 'AQo'],
    m: ['AKo', 'AJo', 'A8s'],
    s: [],
    f: ['77', '66', '55', '44', '33', '22', 'K9s', 'Q9s', 'QTs', '76s', '65s', '54s', 'KQo'],
    n: []
  },
  'EP>BB': {
    r: ['AA', 'KK', 'QQ', 'AKs'],
    c: ['JJ', 'TT', '99', '88', '77', 'AQs', 'AJs', 'ATs', 'A5s', 'A4s', 'KQs', 'KJs', 'KTs', 'QJs', 'QTs', 'JTs', 'T9s', '98s', '87s', '76s', 'AQo'],
    m: ['AKo', 'AJo', 'A8s'],
    s: [],
    f: ['66', '55', '44', '33', '22', 'K9s', 'Q9s', '65s', '54s', 'KQo', 'A9s', 'A6s'],
    n: []
  }
};

/** 该位置对的应对表；无精确数据时按「开池方早/晚 × 3bet 方盲注/后位」取最接近的一档 */
function v3betProfile(openerPos, reraiserPos) {
  const key = `${openerPos}>${reraiserPos}`;
  if (V3BET_PROFILES[key]) return V3BET_PROFILES[key];
  const openerClass = OPENER_CLASS[openerPos] || 'CO';       // EP / CO / BTN / SB / BB
  const blind = reraiserPos === 'SB' || reraiserPos === 'BB';
  const ip = !blind && reraiserPos !== 'CO' && reraiserPos !== 'BTN';
  /* 早期位开池 → 用早期位图谱（fold-heavy）；
   * 其余按「3bet 方是盲注 → 盲注档，否则后位档」取。 */
  if (openerClass === 'EP') {
    if (blind) return V3BET_PROFILES[`EP>${reraiserPos}`] || V3BET_PROFILES['EP>BB'];
    return V3BET_PROFILES['EP>BTN'];
  }
  if (blind) {
    if (openerClass === 'BTN') return V3BET_PROFILES['BTN>BB'];
    return V3BET_PROFILES['CO>BB'];
  }
  if (openerClass === 'BTN') return V3BET_PROFILES['BTN>SB'];
  return V3BET_PROFILES['CO>BTN'];
}

/** 把应对分档折算成「平跟倾向」权重（0 = 不会平跟）
 *  c(总是跟)=1.0；f(一半弃一半跟)=0.5；m(一半跟一半加)=0.5；s(一半跟一半全下)=0.5；
 *  r(总是加注)=0；n(总是弃)=0 */
function v3betWeights(profile) {
  const w = new Map();
  const put = (list, val) => list.forEach(l => w.set(l, val));
  put(profile.c, 1.0);
  put(profile.f, 0.5);
  put(profile.m, 0.5);
  put(profile.s, 0.5);
  put(profile.r, 0);
  put(profile.n, 0);
  return w;
}

/** 跟 3bet 的平跟倾向：按位置对图谱取权重；顶端「总是加注」段权重为 0 */
function call3betClassWeight(i, j, excluded, weights) {
  if (excluded && excluded.has(classLabelOf(i, j))) return 0;
  const lbl = classLabelOf(i, j);
  if (weights) {
    const w = weights.get(lbl);
    if (w != null) return w;
  }
  const w = coldCallClassWeight(i, j);
  if (!w) return 0;
  const hi = Math.max(i, j);
  if (i === j && hi >= 8) return w * 0.4;   // 99 / TT：混合档，降权
  return w;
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

/** 某个类别标签的花色组合数（同花 4 / 口袋对 6 / 非同花 12） */
function classComboCount(label) {
  if (label.length === 2) return 6;                       // 口袋对
  return label.endsWith('s') ? 4 : 12;                    // 同花 / 非同花
}
/** 跟 3bet 目标宽度（绝对全范围 %）
 *  V1.40：宽度**直接从 GTO 图谱推导**（总是跟注档 + 混合档半权重），
 *  不再用通用锚点 12% × 位置乘子 —— 那样算出的宽度与图谱构成对不上
 *  （BTN>BB 节点图谱宽度 14.2%，锚点只给 12.9%，尾部类别被整段挤掉）。
 *  尺寸/深度/风格修正改为作用在图谱宽度上（结构修正只做小幅缩放）。 */
export function targetCall3BetPct(info, opts = {}) {
  const bb = Number(opts.bb) || 2;
  const styleWidth = Number(opts.styleWidth) || 1;
  const stackBB = Number(opts.stackBB) || 0;
  const profile = v3betProfile(info.openerPos, info.reraiserPos);
  /* GTO 图谱的**组合数口径**：
   *   总是跟注档（c）—— 全量进范围
   *   混合档（m/s/f）—— 牌在范围里，但只有一半时间跟注；
   *     这些牌**仍然占据范围席位**（组合数照算），只是权重减半。
   * 所以「范围宽度」= c + 混合档全量组合数；
   * 而「等效平跟宽度」（用于与 GTO 的 call% 对比）= c + 混合档 × 0.5。 */
  const cCombos = profile.c.reduce((s, l) => s + classComboCount(l), 0);
  const mixCombos = profile.m.concat(profile.s, profile.f).reduce((s, l) => s + classComboCount(l), 0);
  const seatPct = (cCombos + mixCombos) / TOTAL_COMBOS * 100;
  const effPct = (cCombos + mixCombos * 0.5) / TOTAL_COMBOS * 100;
  // 结构修正：3bet 尺寸越大 → 防守范围越紧；深度越大 → 范围略宽（隐含赔率）
  const sizeF = stepF(CALL3BET_SIZE_F, (Number(info.reraiseAmountBB) || 0) / bb);
  const depthF = stepF(STACK_F, stackBB);
  const f = sizeF * depthF;
  const pct = clamp(seatPct * f * styleWidth, CALL3BET_CLAMP[0], CALL3BET_CLAMP[1]);
  return {
    pct, basePct: seatPct, effPct, f, styleWidth,
    cCombos, mixCombos,
    openRel: (info.openAmountBB || 0) / bb, raiseRel: (info.reraiseAmountBB || 0) / bb
  };
}

/** 结构修正后的权重系数：作用在**权重**上，不裁剪组合
 *  V1.40：GTO 图谱的构成是权威的 —— 尺寸/深度修正只应改变各类别的相对频率，
 *  不该把「确实会跟注」的牌整段踢出范围（旧实现正是这么做的，
 *  导致 AQo/AJo/KQo 消失）。 */
function call3betWeightScale(t) {
  const f = Number(t && t.f) || 1;
  const s = Number(t && t.styleWidth) || 1;
  const k = f * s;
  return k >= 1 ? k : 1 / Math.max(0.35, k);   // 收紧时按比例压低所有权重（保序）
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
  /* V1.40：按位置对取「面对 3bet 应对表」，权重即平跟倾向。
   * 旧实现用全局硬编码清单（位置无关），把 AQo/AJo/TT 等可跟注的牌全剔除。
   * 构造方式改为**直接按图谱建范围**：图谱里「总是跟注」的类别全部进范围，
   * 混合档按半权重进 —— 不再经过「排序 + 宽度截断」，因此不会有关键类别被误挤掉
   * （旧排序用牌力强度序，AQo/AJo/KQo 这类组合数多的类别恒被排到末尾）。 */
  const profile = v3betProfile(info.openerPos, info.reraiserPos);
  const weights = v3betWeights(profile);
  const excluded = new Set(profile.r);
  let matrix = emptyMatrix();
  const used = [];
  let acc = 0;
  /* V1.40：宽度修正改为**权重缩放**，不再裁剪组合。
   * GTO 图谱的构成是权威的：图谱里「总是跟注」的类别必须全在范围里。
   * 旧实现按宽度截断组合，把 AQo/AJo/KQo 这类组合数多的类别整段挤掉 ——
   * 老大指出「AJo、AQo、TT 也能 call3bet」，正是这个缺陷。 */
  const kScale = call3betWeightScale(t);
  /** 解析 GTO 图谱标签 → 矩阵索引
   *  矩阵约定（见 cards.js comboClass / classLabel）：
   *    i === j  → 口袋对
   *    i >  j   → 同花（高张在前）
   *    i <  j   → 非同花（低张在前）
   *  搞错这个约定会让 AQo 被当成 AQs、KQo 被当成 KQs（组合数 12 → 4）。 */
  const parseLabel = label => {
    const r0 = RANKS.indexOf(label[0]);
    const r1 = label.length > 2 ? RANKS.indexOf(label[1]) : r0;
    if (r0 < 0 || r1 < 0) return null;
    const suited = label.length > 2 && label.endsWith('s');
    const hi = Math.max(r0, r1), lo = Math.min(r0, r1);
    const i = r0 === r1 ? r0 : (suited ? hi : lo);
    const j = r0 === r1 ? r0 : (suited ? lo : hi);
    return { i, j, combos: r0 === r1 ? 6 : (suited ? 4 : 12) };
  };
  // 1) 图谱「总是跟注」档 —— 全部保留（权重 1.0）
  // 2) 图谱混合档 —— 全部保留（权重 0.5）
  const graphClasses = [];
  profile.c.forEach(l => { const p = parseLabel(l); if (p) graphClasses.push({ ...p, w: 1.0 * kScale }); });
  profile.m.concat(profile.s, profile.f).filter(x => !profile.r.includes(x))
    .forEach(l => { const p = parseLabel(l); if (p) graphClasses.push({ ...p, w: 0.5 * kScale }); });
  /* 3) 兜底来源（图谱未列明的类别，沿用冷跟注图谱）—— 权重最低，
   *    且只在图谱宽度不足目标时才补入。 */
  const fallback = [];
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const lbl = classLabelOf(i, j);
    if (excluded.has(lbl)) continue;
    if (weights.has(lbl)) continue;                 // 已在图谱中
    const w0 = coldCallClassWeight(i, j);
    if (!w0) continue;
    fallback.push({ i, j, w: w0 * 0.4 * kScale, combos: i === j ? 6 : (i > j ? 4 : 12) });
  }
  // 4) 落盘：图谱类别优先，兜底补到目标宽度（不超）
  const put = c => {
    matrix[c.i][c.j] = c.w;
    acc += c.combos;
    used.push({ label: classLabelOf(c.i, c.j), combos: c.combos, w: c.w, i: c.i, j: c.j });
  };
  graphClasses.forEach(put);
  for (const c of fallback) {
    if (acc >= targetCombos) break;
    put(c);
  }
  /* 5) 宽度收敛：图谱全量（c + 混合档）本身可能超过目标宽度。
   *    此时**只裁兜底类别**（权重最低），图谱构成保持完整 ——
   *    图谱是权威依据，不能为了凑宽度把「确实会跟注」的牌丢掉。 */
  if (acc > targetCombos) {
    const graphKeys = new Set(graphClasses.map(c => c.i + ',' + c.j));
    const m2 = emptyMatrix();
    let acc2 = 0;
    const kept = [];
    const supp = [];
    for (const c of used) {
      if (graphKeys.has(c.i + ',' + c.j)) {
        m2[c.i][c.j] = c.w; acc2 += c.combos; kept.push(c);
      } else {
        supp.push(c);
      }
    }
    // 兜底类别按权重升序加回（先加最弱的），直到接近目标
    for (const c of supp.sort((a, b) => a.w - b.w)) {
      if (acc2 >= targetCombos) break;
      m2[c.i][c.j] = c.w; acc2 += c.combos; kept.push(c);
    }
    matrix = m2; acc = acc2; used.length = 0; kept.forEach(c => used.push(c));
  }
  if (!acc) return null;
  return {
    matrix, info, target: t, targetCombos, presetCombos,
    actualCombos: acc, classes: used,
    // V1.40：顶端「总是加注」段按位置对给出（不同位置对的 4bet 段不同）
    excludedTop: profile.r.slice(),
    // V1.40：混合档（部分跟注、部分加注）——这些牌**在**范围里，只是频率减半
    mixedSeg: profile.m.concat(profile.s).filter(x => !profile.r.includes(x)),
    profileKey: `${info.openerPos}>${info.reraiserPos}`
  };
}

/* ---------------- V1.40：翻后下注收窄（范围随街更新） ----------------
 *
 * 老大指出：对手的范围并没有随着每轮更新。
 * 根因：范围派生层**只看翻前行动** —— BTN 开池→跟 3bet 之后，翻牌 bet 11、
 * 转牌 bet 29.5 这些**翻后开火动作完全没有参与范围推导**，
 * 于是所有决策点拿到的对手范围都一样（实测各街恒为 230 组合 / 17.3%）。
 *
 * 物理事实：对手翻后下注是最强的范围信号之一。
 * 连续两枪（翻牌 bet 11 → 转牌 bet 29.5）意味着他的手牌集中在
 * 「已成牌 + 强听牌」；88/99/TT 这类弱牌不可能连续开火。
 * 第二次下注（barrel）尤其收窄 —— 因为它是在「被跟注后仍继续开火」。
 *
 * 本函数按**已发生的翻后开火动作**收窄对手范围：
 *   对手翻后 BET/RAISE 过 → 其范围按该街牌面成牌牌力条件化：
 *     价值带（两对+/顶对好踢脚/超对）+ 听牌带（同花听/顺子听），
 *     中间段（弱一对、无听牌）不进下注范围。
 *   对手翻后 CHECK 过 → 范围不变（过牌不收窄）。
 */

/** 对手在指定决策点之前的翻后开火记录 */
function villainPostflopAggression(hand, side, decisionIndex = Infinity) {
  const actions = (hand && hand.actions) || [];
  const target = String(side || 'villain').toLowerCase();
  const n = Math.max(0, Math.min(Number(decisionIndex) === Infinity ? actions.length : Number(decisionIndex), actions.length));
  const fires = [];
  for (let i = 0; i < n; i++) {
    const a = actions[i];
    const st = String(a.street || '').toUpperCase();
    if (st === 'PREFLOP') continue;
    if (actorSide(hand, a) !== target) continue;
    if (a.type === 'BET' || a.type === 'RAISE_TO' || a.type === 'ALLIN') {
      fires.push({ idx: i, street: st, type: a.type, amountBB: Number(a.amountBB) || 0 });
    }
  }
  return fires;
}

/** 该街的公共牌（FLOP→前 3 张，TURN→前 4 张，RIVER→前 5 张） */
function boardForStreet(hand, street) {
  const board = (hand && hand.board) || [];
  const need = street === 'FLOP' ? 3 : street === 'TURN' ? 4 : street === 'RIVER' ? 5 : 0;
  return need ? board.slice(0, need) : [];
}

/** 组合在该街牌面的成牌档（0 高张 / 1 一对 / 2 两对及以上）与听牌强度
 *  口径与 solver-core 的 turnComboBetClass 保持一致，避免两处口径打架。
 *  highCard：是否属于「可作诈唬的中等强度高张」（极化下注的诈唬端）。 */
function comboPostflopClass(combo, board) {
  const cards = [...board, combo[0], combo[1]];
  const score = eval7(cards);
  const cat = Math.floor(score / (15 ** 5));
  if (cat >= 2) return { cat, draw: 0, made: true, highCard: false };
  const k = [];
  let t = score;
  for (let i = 0; i < 6; i++) { k.unshift(t % 15); t = Math.floor(t / 15); }
  /* V1.40：顶对/超对判定修正。
   * 旧判据 `k[1] >= boardTop` 在**牌面含 A** 时永远不成立
   * （boardTop = 14，任何对子都 < 14），导致所有「一对」被判为不成牌。
   * 后果实测（V1.18 / 河牌 Kh7s2cTsAc）：K 类（顶对 K）全被剔出范围 →
   *   Hero 权益从 27.3% 塌到 4.8%。
   *
   * 正确物理口径：顶对 = 「手里的对子与牌面最大牌成对」；超对 = 对子大于牌面最大牌。
   *   判据 → 对子点数 == 牌面最大牌点数（顶对）或 > （超对）。
   * 注意 k[1] 是 0-based 点数（2→0, A→12），boardTop 同样是 (x%13)+2 的 1-based，
   * 这里统一换算到 0-based 比较。 */
  const boardTop0 = Math.max(...board.map(x => x % 13));      // 0-based：A=12
  const pairRank = k[1];                                      // 0-based
  const isTopOrOverPair = cat === 1 && pairRank >= boardTop0 && (k[2] || 0) >= 9;
  /* V1.40：口袋对（QQ/JJ/TT…）本身即成牌 —— 对手拿 QQ 在转牌开大注完全合理，
   * 不能因为「不是顶对」就当空气剔掉（旧实现把它们误判为不成牌，
   * 导致 5bet 深码场景 QQ 整体退出范围，见 V1.22 断言）。
   * 但**一对 8/9 这类弱于牌面顶牌的对子**（boardTop = Q 时的一对 8/9）
   * 不算「成牌」—— 它们在 67% 底池的大注下不会开火。
   * 判据：恰一对 + 手牌本身是对子 + 对子点数 > 牌面顶牌（= 超对）。 */
  const isPocketPair = cat === 1 && combo[0] % 13 === combo[1] % 13 && pairRank > boardTop0;
  if (isTopOrOverPair || isPocketPair) return { cat, draw: 0, made: true, highCard: false };
  /* 一对但弱于牌面顶牌（如 33/44 这类中对子）：也是成牌，但强度不足以在
   * 大尺度下注里开火 —— 交给下面的 draw/highCard 分支处理。 */
  const draw = postflopDrawStrength(cards);
  /* 高张强度：k[1] 是该手牌的最大张（cat=0 时为高张，0-based）。
   * 诈唬端取「比牌面顶牌低、但仍有一定强度」的中等高张（如 A5s/Q9s/T8s）：
   * 太空的牌（32/42/…）诈唬频率极低，太强的牌（AK/AQ）会是价值带。 */
  const highCard = cat === 0 && pairRank >= boardTop0 - 3 && pairRank >= 8;
  return { cat, draw, made: false, highCard };
}

/** 听牌强度：3 = 同花听+双端顺子听；2 = 同花听或双端顺子听；1 = 卡顺；0 = 无 */
function postflopDrawStrength(cards) {
  const sc = [0, 0, 0, 0];
  const ranks = new Set();
  for (const c of cards) { sc[(c / 13) | 0]++; ranks.add((c % 13) + 2); }
  if (ranks.has(14)) ranks.add(1);
  let flushDraw = false;
  for (let s = 0; s < 4; s++) if (sc[s] >= 4) flushDraw = true;
  let oesd = false, gutshot = false;
  for (let hi = 5; hi <= 14; hi++) {
    let cnt = 0, miss = -1;
    for (let r = hi - 4; r <= hi; r++) { if (ranks.has(r)) cnt++; else miss = r; }
    if (cnt !== 4) continue;
    if (miss === hi - 4 || miss === hi) oesd = true; else gutshot = true;
  }
  if (flushDraw && oesd) return 3;
  if (flushDraw || oesd) return 2;
  return gutshot ? 1 : 0;
}

/**
 * 推算对手某次翻后开火时的底池（用于判断下注尺度）
 * 从行动序列累加投入；只算到该次开火为止。
 */
function potBeforeFire(hand, side, fireIdx) {
  const actions = (hand && hand.actions) || [];
  const bb = Number(hand?.stakes?.bb) || 2;
  const sb = Number(hand?.stakes?.sb) || 1;
  let pot = sb / bb + 1;                       // 盲注计入起始底池
  let streetSeen = -1;
  const STREETS = ['PREFLOP', 'FLOP', 'TURN', 'RIVER'];
  const preInvest = new Map();                 // 翻前累计投入（局部变量，不污染 hand）
  for (let i = 0; i < fireIdx && i < actions.length; i++) {
    const a = actions[i];
    const si = STREETS.indexOf(String(a.street || '').toUpperCase());
    if (si < 0) continue;
    if (si > streetSeen) streetSeen = si;
    const amt = Number(a.amountBB);
    if (!Number.isFinite(amt)) continue;
    const st = String(a.street || '').toUpperCase();
    if (st === 'PREFLOP') {
      // 翻前加注是「补到该总额」，不是新增投入
      const cur = preInvest.get(a.actor) || 0;
      const pay = a.type === 'CALL' ? amt : Math.max(0, amt - cur);
      pot += pay;
      preInvest.set(a.actor, cur + pay);
    } else {
      pot += amt;
    }
  }
  return Math.max(1, pot);
}

/**
 * 按对手翻后开火动作收窄其范围。
 * 返回 { matrix, narrowed, detail }；无可收窄信息时返回 null。
 */
function narrowByPostflopFiring(hand, side, decisionIndex, baseMatrix, opts = {}) {
  const fires = villainPostflopAggression(hand, side, decisionIndex);
  if (!fires.length) return null;
  // 只用**最后一街**的开火做条件化（最新信息最强）
  const last = fires[fires.length - 1];
  const street = last.street;
  const board = boardForStreet(hand, street);
  if (!board.length) return null;
  /* V1.40：连续开火（barrel）跨街累计 —— 翻牌一枪 + 转牌又一枪 = 两枪，
   * 比单枪收窄更狠（对手是「被跟注后仍继续开火」）。
   * 旧口径只统计同一街，导致转牌的 barrelCount 仍是 1，收窄不够。 */
  const firedStreets = new Set(fires.map(f => f.street));
  const barrelCount = firedStreets.size;
  const combos = matrixToCombos(baseMatrix, [], 0.02, TOTAL_COMBOS);
  if (!combos.length) return null;
  /* V1.40：下注尺度决定范围形态（这是比「枪数」更本质的判据）。
   *   · 小/中尺度（< 约 60% 底池）→ 极化下注：价值带 + 诈唬带（含无听牌的中等高张）
   *   · 大尺度（≥ 约 60% 底池）→ 价值下注：只有成牌与强听牌
   * 河牌尤其明显：河牌没有「后续街」这层考虑，大尺度河牌注基本是纯价值。 */
  const potBefore = potBeforeFire(hand, side, last.idx);
  const betRatio = (Number(last.amountBB) || 0) / potBefore;
  const polarized = betRatio < 0.6;
  const isRiver = street === 'RIVER';
  /* V1.40：收窄按**类别**判定（不是逐花色组合）。
   * 原因：范围矩阵是**类别级**表示（matrix[i][j] 一个权重代表整类），
   * 若按组合粒度剔除（同类只留部分花色），矩阵表达不了 —— 展开时整类会回来
   * （实测「收窄至 200 组合」但 matrixToCombos 仍展开 230 组合）。
   * 因此判据必须落在「这一类在这张牌面是什么成牌」这个类别级事实上。 */
  const classInfo = new Map();          // 'i,j' → { keep, w }
  for (const c of combos) {
    const r0 = c[0] % 13, r1 = c[1] % 13;
    const hi = Math.max(r0, r1), lo = Math.min(r0, r1);
    const suited = ((c[0] / 13) | 0) === ((c[1] / 13) | 0);
    const i = hi === lo ? hi : (suited ? hi : lo);
    const j = hi === lo ? lo : (suited ? lo : hi);
    const key = i + ',' + j;
    if (classInfo.has(key)) continue;   // 同类别只判定一次
    const cls = comboPostflopClass([c[0], c[1]], board);
    /* 极化下注：价值带（成牌）+ 诈唬带（听牌 或 中等高张）
     * 价值下注：只有成牌与强听牌（同花听/双端顺子听，draw>=2）；
     *            河牌大注下，卡顺（draw=1）也不该开火 —— 没有下一张牌可兑现。
     *
     * V1.40：收窄**保留一个下限** —— 若收窄后组合数不足原范围的 55%，
     * 说明判据过严（会把对手范围削得过窄，进而让「对手愿意跟注的子集」过小，
     * Hero 对该子集的权益虚高 → 加注 EV 虚高，转牌出现「顶对 A 加注 42%」这类
     * 失真结论）。此时放弃收窄，保留原范围。 */
    const keep = cls.made ? true
      : (polarized
        ? (cls.draw >= 1 || cls.highCard)                       // 极化：听牌或中等高张
        : (cls.draw >= 2) || (isRiver ? false : cls.draw >= 1)); // 价值向：强听牌（河牌需 draw>=2）
    classInfo.set(key, { keep, w: c[2] || 0.5 });
  }
  const matrix = emptyMatrix();
  const kept = [];
  const dropped = [];
  let keptCombos = 0;
  for (const [key, info] of classInfo) {
    const [i, j] = key.split(',').map(Number);
    const nInClass = i === j ? 6 : (i > j ? 4 : 12);
    if (info.keep) {
      matrix[i][j] = info.w;
      keptCombos += nInClass;
      kept.push(classLabelOf(i, j));
    } else {
      dropped.push(classLabelOf(i, j));
    }
  }
  /* V1.40：收窄下限保护 —— 收得太狠就放弃（避免下游价格闸门被极窄范围带偏）。 */
  if (!keptCombos || keptCombos < combos.length * 0.55) return null;
  return {
    matrix,
    detail: {
      street, barrelCount, firedAmountBB: last.amountBB,
      firedStreets: [...firedStreets],
      keptCombos, droppedCombos: combos.length - keptCombos,
      keptClasses: kept, droppedClasses: dropped,
      fromCombos: combos.length,
      note: `对手在 ${street} 开火（累计 ${barrelCount} 枪：${[...firedStreets].join('/')}）→ 范围按该街牌力收窄至 ${keptCombos} 组合`
    }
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
  /* V1.40：翻后开火收窄 —— 范围随街更新。
   * 对手翻后下注/加注是最强的范围信号；旧实现只看翻前，导致各街范围恒定。 */
  let villainMatrix = built.matrix;
  let actualCombos = built.actualCombos;
  let fireDetail = null;
  const narrowed = narrowByPostflopFiring(hand, 'villain', decisionIndex, built.matrix, opts);
  if (narrowed) {
    villainMatrix = narrowed.matrix;
    actualCombos = narrowed.detail.keptCombos;
    fireDetail = narrowed.detail;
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
  /* V1.40：跟 3bet 的顶端剔除是**位置对相关**的 —— 不同位置对的 4bet 段不同。
   * 措辞必须说清「哪些牌在这个节点是总是加注」，而不是笼统说"这些牌不在他范围里"。 */
  const topNote = (kind === 'coldcall' || kind === 'call3bet') && built.excludedTop && built.excludedTop.length
    ? (kind === 'call3bet'
      ? ` · 本位置对（${built.profileKey || ''}）中「总是加注」的牌已剔除（${built.excludedTop.join(' ')}：对手只 call 未再加注，这些牌不在他范围里）`
      : ` · 已剔除顶端${kind === 'call3bet' ? '4bet' : '再加注'}段（${built.excludedTop.join(' ')}：对手只 call 未再加注，这些牌不在他范围里）`)
    : '';
  const mixNote = kind === 'call3bet' && built.mixedSeg && built.mixedSeg.length
    ? ` · 混合档（${built.mixedSeg.join(' ')}：一半跟注一半加注，已按半权重计入）`
    : '';
  const note = `${head} · 范围收窄至全范围 ${t.pct.toFixed(1)}%`
    + `（GTO 图谱基准 ${t.basePct.toFixed(1)}%，其中等效平跟 ${t.effPct != null ? t.effPct.toFixed(1) : '—'}% · 结构修正 ${t.f.toFixed(2)} × 风格 ×${t.styleWidth.toFixed(2)}）`
    + ` · 实际 ${actualCombos} 组合 / ${TOTAL_COMBOS}${topNote}${mixNote}`
    + (fireDetail ? ` · ${fireDetail.note}` : '');
  return {
    hero, villain: villainMatrix, villainLevel: level, heroGate,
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
      mixedSeg: kind === 'call3bet' ? (built.mixedSeg || []) : [],
      profileKey: kind === 'call3bet' ? (built.profileKey || null) : null,
      targetCombos: built.targetCombos, actualCombos, totalCombos: TOTAL_COMBOS,
      // V1.40：翻后开火收窄的诊断信息（UI 如实展示范围为何变窄）
      postflopFiring: fireDetail
    }
  };
}
