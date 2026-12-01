/* cards.js —— 卡牌编解码、7 张牌牌力评估、范围矩阵与蒙特卡洛权益
 * 纯逻辑模块，无 DOM 依赖，可在 Web Worker / Node 中运行。
 */
export const RANKS = '23456789TJQKA';
export const SUITS = 'cdhs';
export const SUIT_SYM = { c: '\u2663', d: '\u2666', h: '\u2665', s: '\u2660' };

export function parseCard(token) {
  if (typeof token !== 'string') throw new Error('非法牌面: ' + token);
  const t = token.trim();
  if (t.length < 2) throw new Error('非法牌面: ' + token);
  const r = RANKS.indexOf(t[0].toUpperCase());
  const s = SUITS.indexOf(t[1].toLowerCase());
  if (r < 0 || s < 0) throw new Error('非法牌面: ' + token);
  return s * 13 + r;
}
export function cardStr(c) { return RANKS[c % 13] + SUITS[(c / 13) | 0]; }
export function isRed(c) { const s = (c / 13) | 0; return s === 1 || s === 2; }
export function cardLabel(c) { return RANKS[c % 13] + SUIT_SYM[SUITS[(c / 13) | 0]]; }
export function parseCardList(text) {
  const m = String(text || '').replace(/[\[\]]/g, ' ').trim().match(/[2-9TJQKA][cdhs]/gi);
  return m ? m.map(parseCard) : [];
}
export function rankOf(c) { return c % 13; }
export function suitOf(c) { return (c / 13) | 0; }

function packScore(cat, k) {
  let s = cat;
  for (let i = 0; i < 5; i++) s = s * 15 + (k[i] || 0);
  return s;
}
function straightHigh(mask) {
  for (let hi = 14; hi >= 5; hi--) {
    const need = 31 << (hi - 4);
    if ((mask & need) === need) return hi;
  }
  return 0;
}
/** 7 张牌取最佳 5 张；返回可比较的整数（越大越强） */
export function eval7(cards) {
  const rc = new Int32Array(15);
  const sc = [0, 0, 0, 0];
  const sm = [0, 0, 0, 0];
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i], r = (c % 13) + 2, s = (c / 13) | 0;
    rc[r]++; sc[s]++; sm[s] |= 1 << r;
  }
  let mask = 0;
  const desc = [];
  for (let r = 14; r >= 2; r--) {
    if (rc[r]) { mask |= 1 << r; for (let k = 0; k < rc[r]; k++) desc.push(r); }
  }
  if (rc[14]) mask |= 2; // A 亦可作 1，组成轮子顺子
  const kick = (ex, n) => {
    const out = [];
    for (const r of desc) { if (ex.indexOf(r) < 0) { out.push(r); if (out.length === n) break; } }
    return out;
  };
  let fs = -1;
  for (let s = 0; s < 4; s++) if (sc[s] >= 5) { fs = s; break; }
  if (fs >= 0) {
    const fm = sm[fs] | ((sm[fs] & (1 << 14)) ? 2 : 0);
    const sf = straightHigh(fm);
    if (sf) return packScore(8, [sf]);
    const fr = [];
    for (let r = 14; r >= 2; r--) if (sm[fs] & (1 << r)) fr.push(r);
    return packScore(5, fr.slice(0, 5));
  }
  const quads = [], trips = [], pairs = [];
  for (let r = 14; r >= 2; r--) {
    if (rc[r] === 4) quads.push(r);
    else if (rc[r] === 3) trips.push(r);
    else if (rc[r] === 2) pairs.push(r);
  }
  if (quads.length) return packScore(7, [quads[0], ...kick([quads[0]], 1)]);
  if (trips.length) {
    let pr = 0;
    if (trips.length >= 2) pr = trips[1];
    else if (pairs.length) pr = pairs[0];
    if (pr) return packScore(6, [trips[0], pr]);
  }
  const sh = straightHigh(mask);
  if (sh) return packScore(4, [sh]);
  if (trips.length) return packScore(3, [trips[0], ...kick([trips[0]], 2)]);
  if (pairs.length >= 2) return packScore(2, [pairs[0], pairs[1], ...kick([pairs[0], pairs[1]], 1)]);
  if (pairs.length === 1) return packScore(1, [pairs[0], ...kick([pairs[0]], 3)]);
  return packScore(0, desc.slice(0, 5));
}

/** 13x13 范围矩阵：matrix[hi][lo]=权重，hi>lo 为同花，hi<lo 为杂色，hi==lo 为对子 */
export function emptyMatrix() {
  return Array.from({ length: 13 }, () => new Array(13).fill(0));
}
function classScore(i, j) {
  if (i === j) return 0.50 + i * 0.038;
  const hi = Math.max(i, j), lo = Math.min(i, j);
  const suited = i > j;
  const gap = hi - lo;
  let s = 0.10 + hi * 0.030 + lo * 0.022;
  s += suited ? 0.085 : 0;
  s += gap <= 1 ? 0.05 : gap <= 2 ? 0.03 : gap <= 4 ? 0 : -0.03;
  if (hi === 12 && lo >= 10) s += 0.10;
  if (hi >= 11 && lo >= 9) s += 0.03;
  return Math.min(s, 0.98);
}
/* V1.30：范围预设重标定 + 补齐位置档
 *
 * ── 旧表两个问题 ──
 * ① 标签宽度全部虚标。presetMatrix 产出的是渐变权重矩阵，而 matrixToCombos 的进池阈值是
 *    w ≥ 0.02；classScore 的过渡带只有 0.11 宽 → 只要 classScore > cut − 0.055 就整格进池。
 *    结果是「BTN 开池 40%」实际给到 61.7%（818 组合）、「BB 防守 70%」实际 89.1%（1182 组合）。
 *    UI 标签与求解器真正看到的范围差出 20 个百分点，用户据标签判断范围必然失真。
 * ② 位置档只覆盖 BB/SB/BTN，枪口位（UTG/MP/HJ/CO）在 hand.js 里全部 fallback 到 btn，
 *    于是 6max UTG 与 BTN 拿到同一套 61.7% 的范围——枪口开得比庄位还宽，物理上就不成立。
 *
 * ── 新口径 ──
 * name 一律标注「进池组合数 / 1326」的实测宽度（与求解器 matrixToCombos 口径一致），
 * 位置档按 100BB 现金局 GTO 开池宽度重新标定：
 *   UTG 13% < HJ 20% < CO 25% < SB 40% < BTN 50%
 * 风格档（tag/lag/bb/station）cut 不动，只把标签改成实测值，避免行为漂移。 */
export const RANGE_PRESETS = [
  { id: 'utg', name: 'UTG 枪口开池（约前 13%）', cut: 0.700 },
  { id: 'hj', name: 'HJ/MP 中位开池（约前 20%）', cut: 0.640 },
  { id: 'co', name: 'CO 关位开池（约前 25%）', cut: 0.612 },
  { id: 'btn', name: 'BTN 庄位开池（约前 50%）', cut: 0.505 },
  { id: 'sb', name: 'SB 小盲应对（约前 40%）', cut: 0.545 },
  { id: 'tag', name: '紧凶画像（约前 23%）', cut: 0.63 },
  { id: 'lag', name: '松凶画像（约前 55%）', cut: 0.49 },
  { id: 'bb', name: 'BB 大盲防守（约前 89%）', cut: 0.33 },
  { id: 'station', name: '跟注站（约前 99%，近乎全范围）', cut: 0.24 },
  { id: 'all', name: '全范围（100%）', cut: -1 }
];
export function presetMatrix(id) {
  // fallback 显式指向 btn：旧代码取 RANGE_PRESETS[1]，数组一插位置档就会悄悄换成别的预设
  const p = RANGE_PRESETS.find(x => x.id === id)
    || RANGE_PRESETS.find(x => x.id === 'btn')
    || RANGE_PRESETS[0];
  const m = emptyMatrix();
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    m[i][j] = Math.max(0, Math.min(1, (classScore(i, j) - (p.cut - 0.055)) / 0.11));
  }
  return m;
}
/** 对手画像范围宽窄倍率（附录 D），intensity=0.5/1/1.5 */
export function applyRangeWidth(matrix, width, intensity = 1) {
  const w = 1 + (width - 1) * intensity;
  const out = emptyMatrix();
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const v = matrix[i][j] || 0;
    out[i][j] = w >= 1
      ? Math.min(1, v + (w - 1) * 0.28 * (1 - v))
      : Math.max(0, v * Math.pow(Math.max(w, 0.2), 1.5));
  }
  return out;
}
export function comboClass(c1, c2) {
  const a = rankOf(c1), b = rankOf(c2), suited = suitOf(c1) === suitOf(c2);
  const hi = Math.max(a, b), lo = Math.min(a, b);
  if (hi === lo) return [hi, lo];
  return suited ? [hi, lo] : [lo, hi];
}
export function classLabel(i, j) {
  if (i === j) return RANKS[i] + RANKS[j];
  return RANKS[Math.max(i, j)] + RANKS[Math.min(i, j)] + (i > j ? 's' : 'o');
}
/**
 * V1.22：组合的「绝对强度」评分（0~100+，越大越强）。
 * 这是纯手牌强弱（不含同花/顺子成牌率的粗略加成），用于：
 *   ① 对手范围派生时的强度排序（range-by-action 的 narrowRangeTop）；
 *   ② 对手下注范围的「价值带 / 诈唬带」切分（solver-core 的 focusStrategy）。
 * 关键序：AA > KK > QQ > JJ > AKs > AQs > AKo > AJs > KQs（AKs 不再压过 AA）。
 */
export function rankStrength(hi, lo, suited) {
  if (hi === lo) return 100 - (12 - hi) * 3;          // 口袋对：22=64 … AA=100
  const gap = hi - lo;
  let s;
  if (hi === 12) s = 86 - (11 - lo) * 1.5;           // AK 86 / AQ 84.5 / AJ 83 / AT 81.5 …
  else if (hi === 11) s = 82 - (10 - lo) * 1.5;      // KQ 82 / KJ 80.5 / KT 79 …
  else if (hi === 10) s = 78 - (9 - lo) * 1.5;       // QJ 78 / QT 76.5 …
  else if (hi === 9) s = 74 - (8 - lo) * 1.5;        // JT 74 …
  else if (hi === 8) s = 70 - (7 - lo) * 1.5;        // T9 70 …
  else s = 60 + lo * 1.2 + (gap <= 2 ? 3 : 0);       // 其余：低张连张
  if (suited) s += 2.5;                              // 同花加成
  if (gap >= 3) s -= 1.5;                            // 间隔惩罚（越大越差）
  if (gap >= 5) s -= 1.5;
  if (hi <= 10 && gap <= 2) s += 2;                  // 有成顺可能
  return s;
}
/** 具体两张牌的绝对强度（自动识别同花） */
export function comboStrength(c1, c2) {
  const a = rankOf(c1), b = rankOf(c2);
  const hi = Math.max(a, b), lo = Math.min(a, b);
  return rankStrength(hi, lo, suitOf(c1) === suitOf(c2));
}
/** 展开为 1326 组合（剔除与 used 冲突的组合），按权重过滤 */
export function matrixToCombos(matrix, used = [], minWeight = 0.02, cap = 420) {
  const blocked = new Set(used);
  const out = [];
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const w = matrix[i][j] || 0;
    if (w < minWeight) continue;
    const hi = i === j ? i : Math.max(i, j);
    const lo = i === j ? i : Math.min(i, j);
    const suited = i > j;
    const pair = i === j;
    for (let s1 = 0; s1 < 4; s1++) for (let s2 = 0; s2 < 4; s2++) {
      if (pair && s2 <= s1) continue;
      if (!pair && suited && s1 !== s2) continue;
      if (!pair && !suited && s1 === s2) continue;
      if (!pair && !suited && hi === lo) continue;
      const c1 = s1 * 13 + hi, c2 = s2 * 13 + lo;
      if (blocked.has(c1) || blocked.has(c2)) continue;
      out.push([c1, c2, w]);
    }
  }
  if (out.length > cap) {
    const step = out.length / cap;
    const sampled = [];
    for (let k = 0; k < cap; k++) sampled.push(out[Math.floor(k * step)]);
    return sampled;
  }
  return out;
}
export function handClassOfCards(cards) {
  if (!cards || cards.length !== 2) return '未知';
  const [a, b] = cards;
  const ra = rankOf(a), rb = rankOf(b), suited = suitOf(a) === suitOf(b);
  if (ra === rb) return '对子';
  const gap = Math.abs(ra - rb);
  if (suited && gap <= 2) return '同花连张';
  if (suited) return '同花散牌';
  if (ra >= 10 && rb >= 10) return '高张';
  return '其他';
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function deckExcluding(used) {
  const b = new Set(used), out = [];
  for (let c = 0; c < 52; c++) if (!b.has(c)) out.push(c);
  return out;
}
function drawCards(pool, n, rng) {
  const out = [];
  for (let k = 0; k < n && pool.length; k++) {
    const i = k + Math.floor(rng() * (pool.length - k));
    const t = pool[k]; pool[k] = pool[i]; pool[i] = t;
    out.push(pool[k]);
  }
  return out;
}
function pickWeighted(combos, rng) {
  let total = 0;
  for (const c of combos) total += c[2];
  if (total <= 0) return combos[Math.floor(rng() * combos.length)];
  let x = rng() * total;
  for (const c of combos) { x -= c[2]; if (x <= 0) return c; }
  return combos[combos.length - 1];
}
/** 单一组合对范围的摊牌权益（0..1）；未发完的公共牌用蒙特卡洛 runout 采样
 *  V1.15 性能与精度：牌堆一次构建 + 部分洗牌（原实现每采样一次重建 52 张牌堆并分配数组），
 *  对手组合改用累积权重二分抽样，避免每次遍历整个范围求权重和。
 *  抽样分布与原实现等价，但把翻前权益的采样数从 96 提到 256 成为可承受的代价。 */
/**
 * combo 对 villainCombos（组合数组）的摊牌权益（蒙特卡洛）。
 * ⚠ 契约：第一个参数 combo 必须「恰好 2 张牌」——多传元素会被 eval7 当成牌，
 *   把权重（1）当成 '2♦' 塞进牌面，导致权益全面失真（V1.22 修掉的两个历史 bug 之一）。
 *   第二个参数必须是「组合的数组」，不能写成扁平数组 [c0,c1,1]（那样 filter 会拿到数字，
 *   权重求和变 NaN，权益随机化）。
 * @param exclude 额外从补牌牌堆中排除的牌（当第二参数是「已知的一手牌」时，
 *   必须把该手牌排除，否则补牌可能撞出重复牌，导致那些样本被丢弃 → 权益有偏）。
 */
export function comboEquityVsRange(combo, villainCombos, board, samples, rng, exclude = null) {
  const blocked = new Set([...combo, ...board]);
  const vc = villainCombos.filter(c => !blocked.has(c[0]) && !blocked.has(c[1]));
  if (!vc.length) return 0.5;
  const full = board.length >= 5;
  const hero7 = [...combo, ...board];
  let eq = 0, n = 0;
  if (full) {
    const hs = eval7(hero7);
    for (const v of vc) { const vs = eval7([...v.slice(0, 2), ...board]); eq += hs > vs ? 1 : hs < vs ? 0 : 0.5; n++; }
  } else {
    const need = 5 - board.length;
    const pool = deckExcluding([...combo, ...board, ...(exclude || [])]);
    const nPool = pool.length;
    if (!nPool) return 0.5;
    const work = pool.slice();
    const cum = new Float64Array(vc.length);
    let tot = 0;
    for (let i = 0; i < vc.length; i++) { tot += vc[i][2]; cum[i] = tot; }
    const run = new Array(need);
    for (let s = 0; s < samples; s++) {
      for (let k = 0; k < need && k < nPool; k++) {
        const i = k + Math.floor(rng() * (nPool - k));
        const t = work[k]; work[k] = work[i]; work[i] = t;
        run[k] = work[k];
      }
      let x = rng() * tot;
      let lo = 0, hi = vc.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < x) lo = mid + 1; else hi = mid; }
      let v = vc[lo];
      let clash = false;
      for (let k = 0; k < need; k++) if (run[k] === v[0] || run[k] === v[1]) { clash = true; break; }
      if (clash) {
        const ok = vc.filter(c => !run.includes(c[0]) && !run.includes(c[1]));
        if (!ok.length) continue;
        v = pickWeighted(ok, rng);
      }
      const b7 = [...board, ...run];
      const hs = eval7([...combo, ...b7]), vs = eval7([v[0], v[1], ...b7]);
      eq += hs > vs ? 1 : hs < vs ? 0 : 0.5; n++;
    }
  }
  return n ? eq / n : 0.5;
}
/** 按权益分位把组合分成 n 档（等数量），返回每组合的档位与分位边界 */
export function bucketize(combos, equities, n) {
  const idx = combos.map((_, i) => i).sort((a, b) => equities[a] - equities[b]);
  const bucketOf = new Array(combos.length).fill(0);
  const bounds = [];
  for (let k = 0; k < idx.length; k++) {
    const b = Math.min(n - 1, Math.floor(k * n / idx.length));
    bucketOf[idx[k]] = b;
    if (k > 0 && b > bucketOf[idx[k - 1]]) bounds.push(equities[idx[k]]);
  }
  return { bucketOf, bounds };
}
/** 档位对档位的摊牌权益矩阵 E[bh][bv]
 *  V1.16：opts.subsetForBucket(bucket, fullList) 可为每个 villain 桶提供子集
 *  （范围条件化：call 用下注范围、raise 被跟注用跟注范围）。子集为空时回退全量。 */
export function buildEquityMatrix(heroCombos, villainCombos, hb, vb, board, nBuckets, samplesPerPair, rng, opts = {}) {
  const hg = Array.from({ length: nBuckets }, () => []);
  const vg = Array.from({ length: nBuckets }, () => []);
  heroCombos.forEach((c, i) => hg[hb.bucketOf[i]].push(c));
  villainCombos.forEach((c, i) => vg[vb.bucketOf[i]].push(c));
  if (typeof opts.subsetForBucket === 'function') {
    for (let b = 0; b < nBuckets; b++) {
      const sub = opts.subsetForBucket(b, vg[b]);
      if (sub && sub.length) vg[b] = sub;
    }
  }
  const E = Array.from({ length: nBuckets }, () => new Float64Array(nBuckets).fill(0.5));
  const need = Math.max(0, 5 - board.length);
  for (let a = 0; a < nBuckets; a++) for (let b = 0; b < nBuckets; b++) {
    if (!hg[a].length || !vg[b].length) continue;
    let eq = 0, n = 0;
    for (let s = 0; s < samplesPerPair; s++) {
      const h = hg[a][Math.floor(rng() * hg[a].length)];
      const v = vg[b][Math.floor(rng() * vg[b].length)];
      if (!h || !v) continue;
      const used = new Set([h[0], h[1], v[0], v[1]]);
      if (used.size < 4) continue;
      let b7 = board;
      if (need) {
        const pool = deckExcluding([...used, ...board]);
        b7 = [...board, ...drawCards(pool, need, rng)];
      }
      const hs = eval7([h[0], h[1], ...b7]), vs = eval7([v[0], v[1], ...b7]);
      eq += hs > vs ? 1 : hs < vs ? 0 : 0.5; n++;
    }
    E[a][b] = n ? eq / n : 0.5;
  }
  return E;
}
