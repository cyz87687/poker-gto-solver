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
import { emptyMatrix, applyRangeWidth, matrixToCombos, rankStrength, RANKS, eval7 } from './cards.js?v=1.44.4';
import { ARCHETYPE_PARAMS } from './archetypes.js?v=1.44.4';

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
    /* V1.41：记录 actor 位置标签 —— 链上若有第三方开池，
     * sidePos(hand,'other') 取不到位置，需用 actor 兜底（与冷跟注路径同源修复）。 */
    chain.push({ idx: i, side: actorSide(hand, a), actor: a.actor, amountBB: amt });
    highest = amt;
  }
  return chain;
}

/**
 * 判定某一方在决策点所处的加注档位。
 *   对方是再加注方（链中位置 ≥ 2）→ 3bet / 4bet / 5bet 档，按 L1 位置对表收窄
 *   对方是开池方（链中第 1 位）   → 开池档，按各位置开池宽度收窄
 *   对方完全未加注                → null，维持位置预设
 *
 * V1.41：**档位必须按「对手自己的加注层级」判定，不能按链上的绝对位置。**
 * 旧实现 `chainIndex = last + 1`（last = 对手在链中的下标），把「链上有几个加注」
 * 当成了「对手是第几档加注」。多方混战时二者会脱节：
 *   例：UTG open → BTN 3bet → Hero 4bet → 对手(UTG) 5bet
 *       链 = [UTG, BTN, Hero, 对手]，对手在链上的下标是 3 → 旧实现判成 5bet 档（正确），
 *       但反过来：UTG open → 对手(UTG) 只跟注 → 链 = [UTG]，下标 0 → 判成开池档（也正确）。
 *       真正的错例是**链上有第三方**：UTG open → 第三方 3bet → 对手(CO) 4bet
 *       → 链 = [UTG, third, CO]，对手下标 2 → 旧实现判成 4bet 档（正确），
 *       但 UTG open → 第三方 3bet → 第三方 4bet → 对手(CO) 跟注
 *       → 对手下标 = -1（对手没加注）→ 返回 null（正确）。
 *       真正被误判的是：**对手开池后被 3bet 跟注**，此时对手在链上下标为 0，
 *       旧实现判成「开池档」→ 用了开池范围（AA/KK/QQ 全在），
 *       而对手实际只跟注了 3bet，其范围是「跟 3bet 防守范围」（不该含 AA/KK）。
 *       V1.37 已为此新增 call3bet 防守线，但**若第三方先开池**，
 *       open/re 的归属判定会失效（见 preflopCall3BetInfo 的注释）。
 * 因此 V1.41 改为：档位 = 对手在链中**最后一次加注**所处的层级，
 * 即「链中到对手为止的加注总数」——这与 GTO 的 open/3bet/4bet 计数口径一致
 * （BB 的 3bet 前面有 1 次开池；UTG 面对 3bet 后的 4bet 前面有 2 次加注）。
 */
export function preflopRaiseTier(hand, side, decisionIndex = Infinity) {
  const st = preflopFinalState(hand, side, decisionIndex);
  if (!st) return null;
  return {
    chain: st.chain, chainIndex: st.chainIndex, tier: st.tier,
    tierLabel: TIER_LABEL[st.tier], isOpener: st.role === 'aggressor' && st.tier === 2,
    opener: st.chain[0], responderRaise: st.chain[st.lastIdx],
    openerPos: st.openerPos, responderPos: st.responderPos,
    /* V1.41：透出 subjectPos（**对手自己**的位置）—— 图谱按它选，
     * 不能用 responderPos（那是最后一次加注者，可能是 Hero）。 */
    subjectPos: st.subjectPos,
    role: st.role
  };
}

/**
 * 决策点处，某一方在翻前的**最终状态**（V1.41 新增，统一口径）。
 *
 * 物理问题：对手的档位不是由「它最后一次加注在链中的位置」决定的，
 * 而是由**决策点处它面对的最后一次加注**决定 —— 谁做的这手加注，
 * 决定了对手此刻是「进攻方」还是「防守方」：
 *   · 最后那次加注是**对手自己**做的 → 对手是进攻方，
 *     其范围 = 该档位的**加注方范围**（open/3bet/4bet/5bet/6bet 图谱）；
 *   · 最后那次加注是**别人**做的 → 对手是防守方，
 *     其范围 = 「面对该档位的继续范围」（跟 3bet / 跟 4bet / 跟 5bet / 跟 6bet）。
 *
 * 旧实现用「对手在链中的下标」判档位，两个后果：
 *   ① 对手开池→被 3bet→只 call→**对方再 4bet** 时，对手下标仍是 0（开池位），
 *      被判成「开池档」→ 用了 10~50% 的开池范围，而不是 ~3% 的跟 4bet 防守范围；
 *   ② 对手一路加到 5bet、随后面对 6bet 只是 call 时，
 *      被判成「5bet 加注方范围」，而实际应按「跟 6bet 防守」处理。
 *
 * 返回 { role:'aggressor'|'defender', tier, chain, chainIndex, lastIdx, ... }
 */
export function preflopFinalState(hand, side, decisionIndex = Infinity) {
  const chain = preflopRaiseChain(hand, decisionIndex);
  if (!chain.length) return null;
  const s = String(side || 'villain').toLowerCase();
  const lastIdx = chain.length - 1;
  const last = chain[lastIdx];
  const role = last.side === s ? 'aggressor' : 'defender';
  /* 档位：链中第 k 次加注（0-based）对应 GTO 的 (k+2) 档 —— 0=open(2bet)、1=3bet… */
  const tier = Math.min(6, lastIdx + 2);
  /* 开池方位置：链中首次加注者的位置。第三方开池时用 actor 标签兜底
   * （V1.32 已在冷跟注路径修过同类问题，这里同步）。 */
  const first = chain[0];
  const openerPos = (first.side === 'other'
    ? String(first.actor || '').toUpperCase()
    : sidePos(hand, first.side)) || String(first.actor || '').toUpperCase();
  /* responderPos = **对手自己**的位置（图谱按「谁在做这个动作」选）。
   * 注意不能取最后一次加注者的位置 —— 那是 Hero，不是对手。 */
  const sPos = sidePos(hand, s) || String(side || '').toUpperCase();
  const responderPos = (last.side === 'other'
    ? String(last.actor || '').toUpperCase()
    : sidePos(hand, last.side)) || String(last.actor || '').toUpperCase();
  return {
    role, tier, chain, chainIndex: lastIdx + 1, lastIdx,
    opener: first, last,
    openerPos, responderPos, subjectPos: sPos
  };
}

/** 画像宽度倍率：1 + (width - 1) × intensity */
export function archetypeWidth(archetype, intensity = 1) {
  const A = ARCHETYPE_PARAMS[archetype] || null;
  if (!A) return 1;
  const k = Number(intensity);
  return 1 + (A.width - 1) * (Number.isFinite(k) ? k : 1);
}

/**
 * 由档位与结构修正算出目标绝对宽度（占全范围 %）
 *
 * V1.41：**单位换算修正**。
 * 旧实现 `openRel = amountBB / bb`（bb = stakes.bb = 2）把「以 BB 为单位」的加注额
 * 又除了一次盲注面值 → 标准 2.5x 开池被当成 1.25x，尺寸修正系数系统性取到 1.12
 * 而不是 1.00，所有档位宽度被高估约 12%。
 * 依据：deriveState 的底池是 `sb/bb + 1 = 1.5`（BB 为单位）后直接累加 amountBB，
 * 全代码链路的 amountBB 均为 BB 数量，故此处**不再除以 bb**。
 */
export function targetWidthPct(info, opts = {}) {
  const styleWidth = Number(opts.styleWidth) || 1;
  const openRel = Number(info.opener?.amountBB) || 0;     // BB 为单位
  const raiseRel = Number(info.responderRaise?.amountBB) || 0;
  const stackBB = Number(opts.stackBB) || 0;
  let base;
  if (info.tier === 2) {
    // 开池档：对手自己开的池 → 范围宽度由其位置决定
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
  const styleWidth = Number(opts.styleWidth) || 1;
  /* V1.41：单位修正 —— amountBB 已是 BB 为单位，不再除以 stakes.bb（见 targetWidthPct 注释）。 */
  const openRel = Number(info.opener?.amountBB) || 0;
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
  /* 双向遍历 (i,j)：矩阵约定（cards.js comboClass）是
   *   同花 → matrix[hi, lo]（i>j）、非同花 → matrix[lo, hi]（i<j）。
   * 因此 i>j 与 i<j 两侧分别是**不同**的类别（同花 vs 同点数的非同花），
   * 必须都遍历 —— 单向遍历会丢掉全部非同花类别。
   * coldCallClassWeight(i,j) 的 i>j 判断与该约定一致，无需额外归一化。 */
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
  /* V1.41：**宽度选取改为「跳过装不下的、继续往下填」**。
   * 旧实现「装不下即停（break）」：当剩余空间装不下当前类别（如 KQo 需 12 组合、
   * 只剩 9 个）就整体中断，导致**后面所有类别一并丢失** —— 一个类别的组合数
   * 边界就能让范围少出好几类（实测 CO 冷跟注 BTN 3.5x open 时 KQo 被整段丢掉，
   * 范围少了 12 个组合）。
   * 改为「跳过装不下的、继续往下填」：只丢当前这一类，后续类别仍有机会进范围，
   * 且总宽度不会超过目标（acc < targetCombos 才继续）。 */
  /* 两阶段填充（V1.41）：
   *  ① 先按权重降序装入**能装下**的类别；
   *  ② 若结束时仍有较大组合数（12 组合的非同花大牌）因「剩余空间不足」被跳过，
   *     则允许「挤掉已选中的**低权重**类别」把它换进来 ——
   *     否则会出现「AQo(权重0.595, 12组合) 因放不下被跳过，
   *     而 AQs(权重0.425, 4组合) 反而入选」这种权重倒挂。
   * 换入条件：被挤掉的类别权重必须**低于**换入者，且宽度仍不超目标。 */
  for (const c of classes) {
    if (acc >= targetCombos) break;                 // 已达目标宽度
    if (acc + c.combos > targetCombos) continue;    // 这一类装不下 → 先跳过，稍后尝试换入
    matrix[c.i][c.j] = c.w;
    acc += c.combos;
    used.push({ label: classLabelOf(c.i, c.j), combos: c.combos, w: c.w, i: c.i, j: c.j });
  }
  /* ② 换入被跳过的较大类别：挤掉权重最低的已选类别（同等数量） */
  for (const c of classes) {
    if (acc >= targetCombos) break;
    if (acc + c.combos <= targetCombos) continue;    // 这一类其实装得下（已在上一步入选）
    if (used.some(u => u.label === classLabelOf(c.i, c.j))) continue;  // 已入选
    /* 找出权重最低且组合数 ≤ 剩余空间的已选类别，作为被挤掉的候选 */
    let worst = -1;
    for (let k = 0; k < used.length; k++) {
      if (used[k].w >= c.w) continue;               // 只挤掉权重更低的
      if (used[k].combos > targetCombos - acc) continue;
      if (worst < 0 || used[k].w < used[worst].w) worst = k;
    }
    if (worst < 0) continue;
    const drop = used[worst];
    matrix[drop.i] = matrix[drop.i] || emptyMatrix();
    delete matrix[drop.i][drop.j];
    if (!matrix[drop.i][drop.j]) matrix[drop.i][drop.j] = 0;
    acc -= drop.combos;
    used.splice(worst, 1);
    matrix[c.i][c.j] = c.w;
    acc += c.combos;
    used.push({ label: classLabelOf(c.i, c.j), combos: c.combos, w: c.w, i: c.i, j: c.j });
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

/* ---------------- V1.41：跟 4bet/5bet/6bet 的防守范围 ---------------- */
/**
 * 背景（V1.41 审计）：
 *   场景「对手开池 → 被再加注 → 只 call」，若对手面对的是 4bet 及以上，
 *   其范围是**极窄的继续范围**（AA/KK 级别，1~3.5%），而不是开池范围（10~50%）。
 *   旧实现完全没有这条线 → 这类牌谱会退化成「开池档」，
 *   把 AA/KK/QQ/AK 全部留在范围里 → 对手权益被系统性高估。
 *
 * 物理口径：面对 4bet 的继续范围（GTO 约 3%）以 JJ+/AK 为主；
 * 面对 5bet 约 2%；面对 6bet（全下）约 1%。
 * 数据依据见 preflop-ranges.js 的 DEF_4BET / DEF_5BET / DEF_6BET 注释。
 *
 * 识别方式：对手开池（链上首次加注）→ 被他人加注 → 对手只 call 未再加注，
 * 且被加注的档位 ≥ 4bet。
 */
export function preflopHigherBetDefenseInfo(hand, side, decisionIndex = Infinity) {
  const d = preflopDefenseInfo(hand, side, decisionIndex);
  if (!d || d.tier < 4) return null;
  return {
    openerPos: d.openerPos, aggressorPos: d.aggressorPos,
    openAmountBB: d.openAmountBB, raiseAmountBB: d.raiseAmountBB,
    tier: d.tier, tierLabel: TIER_LABEL[d.tier] || `${d.tier}bet+`
  };
}

/** 为「跟 4bet/5bet/6bet 防守方」派生范围；返回 null 表示不在这条线上。 */
export function buildHigherBetDefenseMatrix(hand, decisionIndex = Infinity, opts = {}) {
  const info = preflopHigherBetDefenseInfo(hand, opts.side || 'villain', decisionIndex);
  if (!info) return null;
  const prof = defProfile(info.tier, info.openerPos);
  const built = profileToMatrix(prof);
  if (!built) return null;
  const matrix = emptyMatrix();
  let seat = 0, eff = 0;
  const used = [];
  for (const c of built.classes) {
    matrix[c.i][c.j] = c.weight;
    seat += c.combos;
    eff += c.combos * c.weight;
    used.push({ label: c.label, combos: c.combos, w: c.weight });
  }
  if (!seat) return null;
  return {
    matrix, info,
    target: {
      pct: seat / TOTAL_COMBOS * 100,
      basePct: built.effCombos / TOTAL_COMBOS * 100,
      f: 1, styleWidth: 1,
      openRel: Number(info.openAmountBB) || 0,
      raiseRel: Number(info.raiseAmountBB) || 0
    },
    targetCombos: seat, presetCombos: seat,
    actualCombos: matrixToCombos(matrix, [], 0.02, TOTAL_COMBOS).length,
    effCombos: Math.round(eff),
    classes: used,
    profileKind: 'def' + info.tier
  };
}

/* ---------------- V1.41：图谱驱动的翻前档位范围 ---------------- */
/**
 * 背景（V1.41 审计）：
 *   旧实现在 3bet/4bet/5bet/6bet 档位用「位置防守预设 → 按牌力强度序截断」近似，
 *   得到的是「防守范围里最强的 N%」而非真正的加注范围。三处硬错误：
 *     ① 3bet 范围里混进 77/88/99/TT —— GTO 上这些牌面对开池是 fold/flat，绝不会 3bet；
 *     ② 4bet 范围完全没有诈唬段（A5s/A4s）—— 4bet 是极化范围，缺诈唬就不成立；
 *     ③ 6bet 范围是 AA/KK/QQ —— 6bet 是全下档，QQ 不在其中。
 *   正确做法：**图谱即权威**（与 V1.40 对「跟 3bet 防守线」的处理一致）。
 *   每个档位给出「价值带 + 诈唬带」清单，权重即平跟/加注倾向，宽度由组合数自然导出。
 */
import {
  RFI_9MAX, RFI_6MAX, RFI_BB_APPROX,
  AGGR_3BET, AGGR_4BET, AGGR_5BET, AGGR_6BET,
  DEF_4BET, DEF_5BET, DEF_6BET,
  expandProfile
} from './preflop-ranges.js?v=1.44.4';

/** 位置 → 位置类（EP 覆盖 UTG~MP；与 OPENER_CLASS 同口径） */
const POS_CLASS = { ...OPENER_CLASS };

/** 开池图谱：按位置取（RFI 档用）。9max/6max 分表；BB 无权威 RFI 数据 → 近似标注。 */
function openProfile(hand, pos) {
  const p = String(pos || '').toUpperCase();
  const size = Number(hand?.tableSize) === 6 ? 6 : 9;
  const tbl = size === 6 ? RFI_6MAX : RFI_9MAX;
  if (p === 'BB') return { profile: RFI_BB_APPROX, approx: true };
  /* 先按精确名查表（9max 表：UTG/UTG+1/UTG+2/LJ/HJ/CO/BTN/SB；
   * 6max 表：UTG/MP/CO/BTN/SB）。 */
  const direct = tbl[p];
  if (direct) return { profile: direct, approx: false };
  /* 跨桌型位置名兜底：6max 的 MP 落到 9max 的 UTG+2（都是「第三个位置」）；
   * 9max 的 UTG+1/UTG+2/LJ 落到 6max 的 MP。 */
  const EP9 = { 'UTG+1': 'UTG+1', 'UTG+2': 'UTG+2', LJ: 'LJ', HJ: 'HJ' };
  const EP6 = { 'UTG+1': 'MP', 'UTG+2': 'MP', LJ: 'MP', HJ: 'MP' };
  const alt = size === 9 ? EP9[p] : EP6[p];
  if (alt && tbl[alt]) return { profile: tbl[alt], approx: false };
  /* 仍查不到（如 9max 的 MP）→ 退到同类早期位，并标注为近似 */
  const fallback = tbl[POS_CLASS[p] === 'EP' ? 'UTG' : POS_CLASS[p]];
  return { profile: fallback || tbl.UTG, approx: true };
}

/** 加注方图谱：tier 3/4/5/6 → 按加注方位置类 */
function aggrProfile(tier, pos) {
  const cls = POS_CLASS[String(pos || '').toUpperCase()] || 'CO';
  const tbl = { 3: AGGR_3BET, 4: AGGR_4BET, 5: AGGR_5BET, 6: AGGR_6BET }[tier];
  return tbl?.[cls] || tbl?.CO || null;
}

/** 防守方图谱：面对 4bet/5bet/6bet 的继续范围 */
function defProfile(tier, pos) {
  const cls = POS_CLASS[String(pos || '').toUpperCase()] || 'CO';
  const tbl = { 4: DEF_4BET, 5: DEF_5BET, 6: DEF_6BET }[tier];
  return tbl?.[cls] || tbl?.CO || null;
}

/**
 * 图谱 → 范围矩阵 + 统计。
 * 权重 1.0 = 总是该动作；0.5 = 一半时间。席位宽度与等效宽度分别统计。
 */
function profileToMatrix(profile) {
  if (!profile) return null;
  const classes = expandProfile(profile);
  if (!classes.length) return null;
  const matrix = emptyMatrix();
  let seat = 0, eff = 0;
  for (const c of classes) {
    matrix[c.i][c.j] = c.weight;
    seat += c.combos;
    eff += c.combos * c.weight;
  }
  return { matrix, classes, seatCombos: seat, effCombos: Math.round(eff) };
}

/**
 * 为本次求解派生最终对手范围（绝对宽度口径）。
 * 返回 null 表示「无需收窄」（对手不是再加注方 / 无加注）。
 *
 * V1.41：改为**图谱驱动** —— tier 2（开池）走 RFI 图谱，tier 3/4/5/6（再加注）
 * 走对应加注方图谱。旧实现用「位置防守预设按牌力截断」，构成与 GTO 明显不符。
 */
export function buildPreflopRangeMatrix(hand, decisionIndex = Infinity, opts = {}) {
  const info = preflopRaiseTier(hand, opts.side || 'villain', decisionIndex);
  if (!info) return null;
  const t = targetWidthPct(info, {
    bb: hand?.stakes?.bb, stackBB: opts.stackBB, styleWidth: opts.styleWidth
  });

  /* 图谱选择（V1.41）：
   *   进攻方（role='aggressor'，最后那次加注是自己做的）：
   *     tier 2 → 该位置的开池（RFI）图谱
   *     tier ≥3 → 该位置对应档位的加注方图谱
   *   防守方（role='defender'）→ 面对该档位的继续范围（DEF_* 图谱）。
   *
   * 结构修正（尺寸/深度/风格）作用在**权重**上而非裁剪组合 —— 图谱构成是权威。 */
  let prof = null, profKind = '', approx = false;
  /* 图谱按**对手自己的位置**选取（subjectPos）——
   * responderPos 是最后一次加注者（可能是 Hero），不能用于选图谱。 */
  const myPos = info.subjectPos;
  if (info.role === 'defender') {
    if (info.tier === 3) {
      /* 面对 3bet：沿用 V1.40 的**位置对感知**应对表（V3BET_PROFILES）——
       * 它比通用 DEF 表更准（不同位置对的 3bet 应对结构完全不同）。 */
      const v3 = v3betProfile(info.openerPos, info.responderPos);
      prof = { v: v3.c, h: [].concat(v3.m || [], v3.s || [], v3.f || []) };
      profKind = 'def3';
    } else {
      prof = defProfile(info.tier, myPos);
      profKind = 'def' + info.tier;
    }
  } else if (info.tier === 2) {
    const o = openProfile(hand, myPos);
    prof = o.profile; approx = o.approx; profKind = 'rfi';
  } else {
    prof = aggrProfile(info.tier, myPos);
    profKind = 'aggr' + info.tier;
  }
  const built = profileToMatrix(prof);
  if (!built) return null;

  /* 结构修正（尺寸/深度/风格）：
   *  f < 1（深码/大尺寸）→ 诈唬带权重下调（更紧）；f > 1 → 上调（更松）。
   *
   * V1.41：**风格倍率必须真正改变范围宽度** —— 否则剥削模式（TAG 紧 / LAG 松）
   * 会完全失效（旧实现是「目标宽度 × styleWidth → 截断」，宽度随画像变化）。
   * 现在图谱给的是**基准构成**，styleWidth 决定「取多宽」：
   *   宽度 = 图谱席位宽度 × styleWidth（夹紧在 [0.55, 1.6] × 基准），
   *   再按**权重降序**裁到该宽度 —— 保证「紧画像留下最强牌、松画像带上更多诈唬」。
   */
  const style = Number(opts.styleWidth) || 1;
  const f = t.f;
  const k = f >= 1 ? Math.min(1.6, f) : 1 / Math.max(0.4, 1 / f);
  /* 风格化后的目标席位宽度 */
  const styleTarget = Math.max(1, Math.round(built.seatCombos * Math.min(1.6, Math.max(0.55, style))));
  /* 候选类别：权重 = 图谱权重 × 结构修正（value 带满权重，bluff 带随 k 缩放） */
  const cands = built.classes.map(c => ({
    ...c,
    w: c.weight >= 1 ? 1 : Math.min(1, 0.5 * k)
  })).filter(c => c.w >= 0.02);
  /* 按权重降序（同权重按组合数小优先），累计到目标宽度 */
  cands.sort((a, b) => b.w - a.w || a.combos - b.combos);
  const matrix = emptyMatrix();
  let seat = 0, eff = 0;
  const used = [];
  for (const c of cands) {
    if (seat >= styleTarget) break;
    if (seat + c.combos > styleTarget) continue;    // 装不下 → 跳过，继续看更小的
    matrix[c.i][c.j] = c.w;
    seat += c.combos;
    eff += c.combos * c.w;
    used.push({ label: c.label, combos: c.combos, w: c.w, i: c.i, j: c.j });
  }
  if (!seat) return null;
  /* V1.41：**显示口径与实际范围对齐** —— widthInfo.pct 现在代表「实际范围宽度」，
   * 而不是旧链路里的「目标宽度」（旧链路下两者常常差好几个百分点，UI 会误导）。 */
  const actualSeat = matrixToCombos(matrix, [], 0.02, TOTAL_COMBOS).length;
  const actualPct = actualSeat / TOTAL_COMBOS * 100;
  return {
    matrix, info,
    target: { ...t, pct: actualPct, basePct: built.seatCombos / TOTAL_COMBOS * 100 },
    targetCombos: actualSeat,
    presetCombos: seat,
    actualCombos: actualSeat,
    effCombos: Math.round(eff),
    classes: used,
    profileKind: profKind,
    approx: approx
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
 *   · BTN 面对 BB 3bet：KK/AKs 总是加注，AKo 一半 28bb 一半全下（两支均为加注）；
 *     AA/QQ/AJo 一半跟一半加；JJ/A3s 一半跟一半全下；
 *     TT/99/88/77/66/AQs/AJs/KQs/AQo/KQo 等总是跟。
 *   · CO 面对 BTN 3bet：AA/KK/QQ/AKs 总是加注；TT/ATs/KJs/QJs/AQo 一半跟一半加。
 *   · CO 面对 SB/BB 3bet：AA/KK/QQ 一半跟一半加；JJ/TT/99 总是跟。
 * 也就是说「哪些牌只加注不跟」取决于**谁开的池、谁 3bet**，不是固定集合。
 *
 * 新模型：对每个位置对给出「面对 3bet 的平跟倾向」权重（0 = 不会平跟），
 * 再按位置乘子缩放。这与 COLDCALL 平跟倾向表是同一套机制，只是换了一张图谱。
 */

/** 面对 3bet 的应对分档（每类手牌在来源图谱里的处置方式）
 *  r = 总是加注（4bet），c = 总是跟注，m = 一半跟一半加注，s = 一半跟一半全下，
 *  f = 一半弃一半跟（跟注频率 50%），h = 一半弃一半加注（跟注频率 0，V1.44.1 新增），
 *  n = 总是弃牌（不进范围）
 *  注：来源的「Half raise X, half all-in」（如 AKo）两支都是加注，归入 r；
 *      「Half fold, half raise」归入 h，不能塞进 f（f 是「半弃半跟」）。
 *  键：牌面标签（AA / AKs / KQo …） */
export const V3BET_PROFILES = {
  // BTN 面对 BB 3bet（盲注 3bet → 防守方可以很松地平跟）
  'BTN>BB': {
    /* V1.44.1：来源「Half raise to 28bb, half all-in: AKo」漏录 → AKo 曾被兜底判 100% 弃牌 */
    r: ['KK', 'AKs', 'AKo'],
    c: ['TT', '99', '88', '77', '66', 'AQs', 'AJs', 'ATs', 'A9s', 'A8s', 'A7s', 'A6s', 'A5s', 'A4s',
      'KQs', 'KJs', 'KTs', 'K9s', 'K6s', 'QJs', 'QTs', 'Q9s', 'JTs', 'J9s', 'T9s', 'T8s', '76s', '54s', 'AQo', 'KQo'],
    m: ['AA', 'QQ', 'AJo'],
    s: ['JJ', 'A3s'],
    f: ['55', '44', '33', 'A2s', 'K8s', '98s', '87s', '65s', 'KJo'],
    h: [],
    n: []
  },
  // BTN 面对 SB 3bet（SB 3bet 极紧 → 防守方平跟更少、更多 4bet）
  'BTN>SB': {
    r: ['KK', 'AKs', 'AKo'],
    c: ['99', '88', '77', '66', '55', '44', '33', '22', 'AQs', 'AJs', 'ATs', 'A9s', 'A8s', 'A7s', 'A3s',
      'KQs', 'KJs', 'KTs', 'K9s', 'K6s', 'QJs', 'QTs', 'Q9s', 'JTs', 'J9s', 'T9s', 'T8s', '98s', '87s', '76s', '65s', '54s', 'AQo', 'AJo', 'KQo'],
    m: ['AA', 'QQ', 'TT'],
    s: ['JJ', 'A5s', 'A4s'],
    f: ['A6s', 'K8s', 'J8s', 'KJo'],
    h: ['ATo'],
    n: []
  },
  // CO 面对 BTN 3bet（后位 3bet 最紧 → 防守方几乎只能弃或加注）
  'CO>BTN': {
    r: ['AA', 'KK', 'QQ', 'AKs', 'AKo'],
    c: ['99', '88', '77', '66', '44', '33', '22', 'AQs', 'AJs', 'KQs', 'QTs', 'JTs', '76s', '65s', '54s'],
    m: ['TT', 'ATs', 'A8s', 'A5s', 'A4s', 'KJs', 'KTs', 'K9s', 'QJs', 'AQo'],
    s: ['JJ'],
    f: ['55', 'A9s', 'T9s'],
    h: [],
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
    h: ['K5s'],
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
export function v3betProfile(openerPos, reraiserPos) {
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
  /* V1.44.1：h（半弃半加）从不平跟，权重与 r 同为 0 */
  put(profile.h || [], 0);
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

/**
 * 目标方在翻前的「防守线」识别（统一入口）。
 *
 * V1.41：**重写**。旧实现只处理「开池 → 被 3bet → 只 call」这一种形态，
 * 且把「目标方的第一个加注」当成开池，导致三类错误：
 *   ① 目标方若是链上的第 2 次加注（实为 3bet），会被误当成开池 →
 *      「跟 3bet 防守线」被套到真实的 3bet/4bet 场景上（实测 5bet 场景整条判错）；
 *   ② 目标方开池→被 3bet→只 call→**对方再 4bet**→目标方只 call 时，
 *      旧实现仍判成「跟 3bet 防守线」（17%），实际应是「跟 4bet 防守线」（约 3%）；
 *   ③ 第三方先开池时，open/re 归属错位。
 *
 * 新实现按**加注链**判定：
 *   · 目标方必须是全桌的**首次加注者**（开池方）；
 *   · 之后目标方**只跟注、从未再加注**；
 *   · 记录目标方最终面对的那次再加注的档位（3bet/4bet/5bet/6bet）。
 *
 * 返回 { tier, openerPos, aggressorPos, openAmountBB, raiseAmountBB }；
 * tier = 目标方面对的再加注档位（3/4/5/6）。不构成防守线时返回 null。
 */
export function preflopDefenseInfo(hand, side, decisionIndex = Infinity) {
  const actions = (hand && hand.actions) || [];
  const target = String(side || 'villain').toLowerCase();
  const n = Math.max(0, Math.min(Number(decisionIndex) === Infinity ? actions.length : Number(decisionIndex), actions.length));
  /* 逐动作跟踪：chainIdx = 已发生的加注次数（链序号，0-based）。 */
  let raiseCount = 0;
  let openedByTarget = false;
  let targetReRaised = false;
  let lastAggressor = null;      // 目标方面对的最近一次「他人加注」
  let lastAggressorAmt = 0;
  let targetCalledAfter = false;  // 目标方在 lastAggressor 之后是否跟注过
  let openAmt = 0;
  for (let i = 0; i < n; i++) {
    const a = actions[i];
    if (String(a.street).toUpperCase() !== 'PREFLOP') continue;
    const u = actorSide(hand, a);
    const amt = Number(a.amountBB) || 0;
    if (a.type === 'RAISE_TO' || a.type === 'ALLIN' || a.type === 'BET') {
      raiseCount++;
      if (u === target) {
        if (raiseCount === 1) { openedByTarget = true; openAmt = amt; }
        else targetReRaised = true;      // 目标方自己又加了 → 不是防守线
      } else {
        lastAggressor = { side: u, actor: a.actor, amountBB: amt, chainIdx: raiseCount };
        lastAggressorAmt = amt;
        targetCalledAfter = false;       // 新的一次加注，之前跟注过的不算
      }
    } else if (a.type === 'CALL' && u === target) {
      if (lastAggressor) targetCalledAfter = true;
    }
  }
  if (!openedByTarget || targetReRaised) return null;
  if (!lastAggressor) return null;
  /* 目标方必须跟注了「最后一次面对的加注」才算防守线；
   * 若之后又出现新加注且目标方未跟注 → 那是目标方**面对**更高档加注的决策点，
   * 其范围是「面对该档位的继续范围」（即更高一档的防守线），由本函数按 tier 区分。 */
  const tier = lastAggressor.chainIdx + 1;   // chainIdx 1 = 3bet → tier 3
  if (tier < 3) return null;
  /* 「对方再 4bet、目标方只跟注过 3bet」的情形：targetCalledAfter 为 false，
   * 说明目标方尚未对 4bet 做出回应 —— 此时决策点正是目标方面对 4bet，
   * 其范围 = 跟 4bet 防守线 → tier 应为 4（lastAggressor.chainIdx=3 → 4）。 */
  const aggressorPos = (lastAggressor.side === 'other'
    ? String(lastAggressor.actor || '').toUpperCase()
    : sidePos(hand, lastAggressor.side)) || String(lastAggressor.actor || '').toUpperCase();
  return {
    tier,
    openerPos: sidePos(hand, target), aggressorPos,
    openAmountBB: openAmt, raiseAmountBB: lastAggressorAmt,
    targetCalledAfter
  };
}

/** 目标方是否在「自己开池 → 对方 3bet → 自己只 call」的防守线上 */
export function preflopCall3BetInfo(hand, side, decisionIndex = Infinity) {
  const d = preflopDefenseInfo(hand, side, decisionIndex);
  if (!d || d.tier !== 3 || !d.targetCalledAfter) return null;
  return {
    openerPos: d.openerPos, reraiserPos: d.aggressorPos,
    openAmountBB: d.openAmountBB, reraiseAmountBB: d.raiseAmountBB,
    callAmountBB: Math.max(0, d.raiseAmountBB - d.openAmountBB)
  };
}

/**
 * 判断 actions[beforeIdx] 之前是否还没有过任何翻前加注（即该动作是否为全桌首次加注）。
 * 翻前的连续 CALL 不算加注（limp 不改变「谁开池」的判定）。
 */
function chainIsEmpty(actions, beforeIdx) {
  for (let i = 0; i < beforeIdx; i++) {
    const a = actions[i];
    if (String(a.street).toUpperCase() !== 'PREFLOP') continue;
    if (a.type === 'RAISE_TO' || a.type === 'ALLIN' || a.type === 'BET') return false;
  }
  return true;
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
  /* V1.41：单位修正 —— reraiseAmountBB 已是 BB 为单位，不再除以 stakes.bb。 */
  const sizeF = stepF(CALL3BET_SIZE_F, Number(info.reraiseAmountBB) || 0);
  const depthF = stepF(STACK_F, stackBB);
  const f = sizeF * depthF;
  const pct = clamp(seatPct * f * styleWidth, CALL3BET_CLAMP[0], CALL3BET_CLAMP[1]);
  return {
    pct, basePct: seatPct, effPct, f, styleWidth,
    cCombos, mixCombos,
    openRel: Number(info.openAmountBB) || 0, raiseRel: Number(info.reraiseAmountBB) || 0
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
  const excluded = new Set([...profile.r, ...(profile.h || [])]);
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
  /* 双向遍历 (i,j)：同花在 i>j 侧、非同花在 i<j 侧，两侧是不同类别（见冷跟注路径注释）。 */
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
   * 保留 AA/KK/QQ/AK），再判纯加注方，最后判冷跟注方。三者互斥。
   * V1.41：中间插入「跟 4bet/5bet/6bet 防守线」—— 对手开池→被再加注→只 call 时，
   * 其范围是「面对更高加注的继续范围」（极窄，AA/KK 级别），而非开池范围。 */
  let built = buildCall3BetRangeMatrix(hand, decisionIndex, sizeOpts);
  let kind = built ? 'call3bet' : null;
  if (!built) {
    built = buildHigherBetDefenseMatrix(hand, decisionIndex, sizeOpts);
    if (built) kind = 'callhigher';
  }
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
