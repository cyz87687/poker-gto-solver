/* preflop-ranges.js —— 翻前各档位的权威范围图谱（纯数据 + 解析，无 DOM 依赖）
 *
 * 背景（V1.41 审计结论）：
 *   旧实现在 3bet/4bet/5bet/6bet 档位用「位置防守预设 → 按牌力强度序截断」来近似，
 *   得到的是「防守范围里最强的 N%」，而不是真正的加注范围。两个硬错误：
 *     ① 3bet 范围里混进了 77/88/99/TT —— GTO 上这些牌面对开池是 fold / flat，绝不会 3bet；
 *     ② 4bet 范围完全没有诈唬段（A5s/A4s）—— 4bet 是极化范围，缺诈唬就不成立。
 *   正确做法：**图谱即权威**。每个档位给出手牌清单，宽度由组合数自然导出，
 *   与 V1.40 对「跟 3bet 防守线」的处理方式一致。
 *
 * ── 数据来源 ──────────────────────────────────────────────
 * ① 开池（RFI）9max 100bb：RangeConverter「9-max 100bb cash preflop charts (GTO)」
 *    https://rangeconverter.com/articles/poker-charts-9-max-100bb-no-limit-texas-holdem
 *    （2026-12-07 取数；含每位置 always raise / half fold half raise 完整清单）
 * ② 开池 6max 100bb：about-poker「6-Max vs 9-Max Opening Ranges Compared」
 *    https://about-poker.com/preflop-gto/6-max-vs-9-max-opening-ranges
 *    （2026-12-07 取数；6max 各位置明确手牌清单）
 * ③ 3bet 范围（加注方视角）：posolve「3-Bet Strategy」+ gtopreflop「3bet 范围指南」
 *    + wild.io「3-Bet Strategy」+ 极策 GTO 翻前范围表（四源交叉一致）
 * ④ 4bet / 5bet / 6bet：preflopwizard「Poker 4-Bet Strategy」+ pokerpro.tools「What Is a 4-Bet」
 *    + holdempro「What is a 4-bet」（价值段 + 阻断牌诈唬段）
 *
 * ── 权重语义 ──────────────────────────────────────────────
 *   v = 该手牌在该档位**总是**使用这个动作 → 权重 1.0
 *   h = 该手牌**一半时间**使用这个动作（另一半 fold / flat）→ 权重 0.5
 *   权重直接写进范围矩阵：matrixToCombos 只按 w≥0.02 筛选（席位），
 *   而权益计算按权重加权（等效宽度）—— 两个口径与求解器一致，不做二次裁剪。
 *
 * ── 简写语法 ──────────────────────────────────────────────
 *   '99+'      对子 99 及以上（99 TT JJ QQ KK AA）
 *   'A8s+'     同花 A8s 及以上（A8s A9s ATs AJs AQs AKs）
 *   'AQo+'     非同花 AQo 及以上（AQo AKo）
 *   'A5s-A4s'  区间（A5s A4s）
 *   '44-33'    对子区间（44 33）
 */

const RANKS = '23456789TJQKA';
const R = ch => RANKS.indexOf(ch);

/* ---------------- 简写解析 ---------------- */

/**
 * 把一个范围简写展开为类别标签数组。
 * 标签格式与 classLabelOf 一致：'AA' / 'AKs' / 'AQo'（高张在前）。
 *
 * 语法：
 *   '99+'      对子 99 及以上（99 TT JJ QQ KK AA）
 *   'A8s+'     同花 A8s 及以上（A8s A9s ATs AJs AQs AKs）—— 上界是 hi-1（K2s+ 到 KQs 为止，
 *              因为 KK 是对子，不存在「KK 同花」）
 *   'AQo+'     非同花 AQo 及以上（AQo AKo）
 *   'A5s-A4s'  区间（A5s A4s）
 *   '44-33'    对子区间（44 33）
 */
export function expandSpec(spec) {
  const s = String(spec || '').trim();
  if (!s) return [];
  // 区间：X Y [kind] - X2 Y2 [kind2]
  const rng = /^([A-Z2-9])([A-Z2-9])([so]?)-([A-Z2-9])([A-Z2-9])([so]?)$/.exec(s);
  if (rng) {
    const hi = R(rng[1]), lo = R(rng[2]), kind = rng[3] || '';
    const hi2 = R(rng[4]), lo2 = R(rng[5]), kind2 = rng[6] || kind;
    if (hi === lo) {                       // 对子区间：44-33 → 44 33
      const out = [];
      const [a, b] = lo >= lo2 ? [lo, lo2] : [lo2, lo];
      for (let r = a; r >= b; r--) out.push(RANKS[r] + RANKS[r]);
      return out;
    }
    // 高张固定、低张递减：A5s-A4s → A5s A4s
    const out = [];
    const [a, b] = lo >= lo2 ? [lo, lo2] : [lo2, lo];
    for (let r = a; r >= b; r--) out.push(mkLabel(hi, r, kind2));
    return out;
  }
  // 「+」或单张
  const one = /^([A-Z2-9])([A-Z2-9])([so]?)$/.exec(s);
  const plus = /^([A-Z2-9])([A-Z2-9])([so]?)\+$/.exec(s);
  const m = plus || one;
  if (!m) return [];
  const hi = R(m[1]), lo = R(m[2]);
  const kind = m[3] || '';
  if (plus && hi === lo) {                // 99+ → 99 TT JJ QQ KK AA
    const out = [];
    for (let r = lo; r <= 12; r++) out.push(RANKS[r] + RANKS[r]);
    return out;
  }
  if (plus) {
    /* 同花/非同花的 '+' 语义：副牌（kicker）向上递增到 K。
     * 上界规则：踢脚最高到 K(11)；但当踢脚与高张同点数时会形成**对子**
     * （不存在「QQ 同花」/「QQ 非同花」这类类别），必须跳过。
     * 标签用 mkLabel 按实际大小排序：'Q3s+' 的顶端是 QKs（实际高张是 K），
     * 不能写成 'QKs' 的错序形式。
     * 校验：A8s+ → A8s..AKs ✓；Q3s+ → Q3s..QKs ✓（BTN 确实开 QKs）；
     *       ATo+ → ATo AJo AQo AKo ✓；KTo+ → KTo KJo KQo ✓（KK 非同花不存在）。 */
    const out = [];
    for (let r = lo; r <= 11; r++) {
      if (r === hi) continue;                 // 与高张同点数 = 对子，跳过
      out.push(mkLabel(hi, r, kind));
    }
    return out;
  }
  // 单张
  if (hi === lo) return [RANKS[hi] + RANKS[lo]];
  return [mkLabel(hi, lo, kind)];
}

/** 类别标签 → 矩阵索引（约定：i===j 对子 / i>j 同花 / i<j 非同花，见 cards.js classLabel） */
export function classIndex(label) {
  const l = String(label);
  if (l.length === 2) {
    const i = R(l[0]);
    return (i >= 0 && i === R(l[1])) ? { i, j: i } : null;
  }
  const hi = R(l[0]), lo = R(l[1]);
  if (hi < 0 || lo < 0) return null;
  const suited = l.endsWith('s');
  const h = Math.max(hi, lo), b = Math.min(hi, lo);
  return suited ? { i: h, j: b } : { i: b, j: h };
}

/** 类别组合数：口袋对 6 / 同花 4 / 非同花 12 */
export function classCombos(label) {
  const l = String(label);
  if (l.length === 2) return 6;
  return l.endsWith('s') ? 4 : 12;
}

/** 生成类别标签：点数高的写在前（GTO 惯例：AKs / AQo / KQo）。
 *  '+' 展开时踢脚可能超过「高张」（如 'Q3s+' 的顶端是 QKs —— 此时实际高张是 K），
 *  必须按实际大小重新排序，否则会写出 'QKo' 这种错序标签。 */
function mkLabel(r1, r2, kind) {
  const a = Math.max(r1, r2), b = Math.min(r1, r2);
  if (kind === '') return RANKS[a] + RANKS[b];
  return RANKS[a] + RANKS[b] + kind;
}

/* ---------------- 开池（RFI）范围图谱 ---------------- */

/**
 * 9max 100bb 开池范围（RangeConverter GTO 图谱，2026-12-07 取数）。
 * 键：UTG / UTG+1 / UTG+2 / LJ / HJ / CO / BTN / SB（BB 不做 RFI，见下方说明）。
 */
export const RFI_9MAX = {
  UTG: {
    v: ['99+', 'A8s+', 'A5s-A4s', 'KTs+', 'QJs', 'JTs', 'AQo+'],
    h: ['88', 'A7s-A6s', 'K9s', 'K5s', 'QTs', 'KQo']
  },
  'UTG+1': {
    v: ['88+', 'A8s+', 'A5s-A3s', 'KTs+', 'QTs+', 'JTs', 'AQo+'],
    h: ['77', 'A7s-A6s', 'K9s', 'K5s', 'AJo', 'KQo']
  },
  'UTG+2': {
    v: ['88+', 'A4s+', 'K9s+', 'QTs+', 'JTs', 'T9s', 'AJo+', 'KQo'],
    h: ['77-66', 'A3s', 'K5s', '76s', 'KJo']
  },
  LJ: {
    v: ['77+', 'A3s+', 'K8s+', 'QTs+', 'JTs', 'T9s', 'AJo+', 'KQo'],
    h: ['66', 'K6s-K5s', 'Q9s', 'J9s', '76s', 'ATo', 'KJo']
  },
  HJ: {
    v: ['66+', 'A2s+', 'K6s+', 'Q9s+', 'J9s+', 'T9s', 'ATo+', 'KJo+', 'QJo'],
    h: ['55', 'K5s', 'T8s', '76s', '54s', 'KTo', 'QTo']
  },
  CO: {
    v: ['55+', 'A2s+', 'K4s+', 'Q8s+', 'J8s+', 'T8s+', '98s', 'A9o+', 'KTo+', 'QTo+', 'JTo'],
    h: ['44-33', 'Q7s-Q6s', '97s', '87s', '76s', '54s']
  },
  BTN: {
    v: ['22+', 'A2s+', 'K2s+', 'Q3s+', 'J5s+', 'T6s+', '96s+', '86s+', '76s', '65s', '54s',
      'A4o+', 'K9o+', 'Q9o+', 'J9o+', 'T9o'],
    h: ['75s', 'K8o', 'T8o']
  },
  SB: {
    v: ['22+', 'A2s+', 'K2s+', 'Q2s+', 'J3s+', 'T5s+', '96s+', '85s+', '75s+', '64s+', '53s+',
      'A4o+', 'K7o+', 'Q9o+', 'J9o+', 'T8o+', '98o'],
    h: ['A3o', 'Q8o', 'J8o']
  }
};

/**
 * 6max 100bb 开池范围（about-poker，2026-12-07 取数）。
 * 6max 位置更少、身后人更少 → 各位置范围显著宽于 9max。
 */
export const RFI_6MAX = {
  UTG: {
    v: ['55+', 'ATs+', 'A9s-A4s', 'KTs+', 'K9s', 'QTs+', 'JTs', 'J9s', 'T9s', 'T8s',
      '98s', '87s', '76s', '65s', '54s', 'ATo+', 'KQo'],
    h: []
  },
  MP: {
    v: ['22+', 'ATs+', 'A9s-A4s', 'KTs+', 'K9s', 'QJs', 'QTs+', 'J9s+', 'T9s', 'T8s', 'T7s',
      '98s', '97s', '87s', '86s', '76s', '75s', '64s', '54s', 'ATo+', 'KJo+', 'QJo'],
    h: []
  },
  CO: {
    v: ['22+', 'A2s+', 'K7s+', 'Q8s+', 'J7s+', 'T6s+', '96s+', '85s+', '75s+', '64s+', '53s+', '43s',
      'A9o+', 'KTo+', 'QTo+', 'JTo'],
    h: []
  },
  BTN: {
    v: ['22+', 'A2s+', 'K2s+', 'Q5s+', 'J5s+', 'T5s+', '95s+', '84s+', '74s+', '63s+', '52s+', '42s+', '32s',
      'A2o+', 'K7o+', 'Q9o+', 'J9o+', 'T9o', '98o', '87o', '76o'],
    h: []
  },
  SB: {
    v: ['22+', 'A2s+', 'K2s+', 'Q5s+', 'J7s+', 'T7s+', '97s+', '76s', '65s', '54s', '43s',
      'A3o+', 'K8o+', 'Q9o+', 'JTo', 'J9o', 'T9o'],
    h: []
  }
};

/**
 * BB 作为开池方（所有人弃牌后 BB raise）。
 * ⚠ 9max GTO 明确「BB 只防守，从不 RFI」（preflopwizard 9-Max Preflop Chart）；
 *   6max 下 BB 也极少开池（GTO 建议 limp 或 raise-fold）。
 *   这里没有可引用的权威 RFI 清单，**不编造精确数字**：
 *   取「SB 开池范围的一半左右」作为保守近似，并在 UI 标注「近似值」。
 */
export const RFI_BB_APPROX = {
  v: ['22+', 'A2s+', 'K2s+', 'Q5s+', 'J7s+', 'T7s+', '97s+', '87s+', '76s', '65s',
    'A5o+', 'K9o+', 'Q9o+', 'J9o', 'T9o'],
  h: []
};

/* ---------------- 加注方（进攻方）范围图谱 ---------------- */

/**
 * 3bet 范围（加注方视角）——按加注方位置。
 * 结构：极化。价值段 = AA/KK/QQ(+/JJ/TT 视位置) + AK；诈唬段 = 阻断牌诈唬
 * （A5s-A2s 挡 AA/AK）+ 少量 suited connector（越靠后越多）。
 *
 * 依据（posolve / gtopreflop / wild.io / 极策 GTO 表，四源交叉一致）：
 *   · 面对 EP 开池（范围紧）→ 3bet 范围极窄（~3-4%），价值段 QQ+/AK，诈唬仅 A5s-A4s
 *   · 面对 CO/BTN 开池（范围宽）→ 3bet 范围宽（~6-10%），诈唬段明显变长
 *   · 加注方位置越靠后 → 3bet 范围越宽（BB 有底池赔率，SB/CO 也有位置优势）
 */
export const AGGR_3BET = {
  // 早期位：3bet 极罕见，即使做也只玩最强的价值牌 + 极少诈唬
  EP: {
    v: ['AA', 'KK', 'QQ', 'AKs', 'AKo'],
    h: ['A5s', 'A4s']
  },
  CO: {
    v: ['AA', 'KK', 'QQ', 'JJ', 'AKs', 'AKo', 'AQs'],
    h: ['A5s', 'A4s', 'A3s', 'A2s', 'K5s', 'K4s', '76s', '65s']
  },
  BTN: {
    v: ['AA', 'KK', 'QQ', 'JJ', 'TT', 'AKs', 'AKo', 'AQs', 'AJs'],
    h: ['A5s', 'A4s', 'A3s', 'A2s', 'K5s', 'K4s', '76s', '65s', '54s', '87s', '98s']
  },
  SB: {
    v: ['AA', 'KK', 'QQ', 'JJ', 'TT', 'AKs', 'AKo', 'AQs', 'AJs', 'AQo'],
    h: ['A5s', 'A4s', 'A3s', 'A2s', 'K5s', 'K4s', '76s', '65s', '54s', '87s', '98s']
  },
  BB: {
    v: ['AA', 'KK', 'QQ', 'JJ', 'TT', '99', 'AKs', 'AKo', 'AQs', 'AJs', 'AQo'],
    h: ['A5s', 'A4s', 'A3s', 'A2s', 'K5s', 'K4s', '76s', '65s', '54s', '87s', '98s']
  }
};

/**
 * 4bet 范围（加注方视角）——极化，阻断牌诈唬。
 * 依据 preflopwizard「Poker 4-Bet Strategy」+ pokerpro.tools：
 *   · 价值段：AA KK QQ（JJ/AK 视位置）+ 薄价值 TT AQs AJs
 *   · 诈唬段：A5s A4s A3s A2s（挡 AA/AK）+ 少量 KQs QJs
 *   · 明确不 4bet：offsuit broadway、中对子（88-99）——它们是 flat 档
 * 绝对宽度约 2-3.5% 全范围。
 */
export const AGGR_4BET = {
  EP: {
    v: ['AA', 'KK', 'QQ', 'AKs'],
    h: ['AKo', 'A5s', 'A4s']
  },
  CO: {
    v: ['AA', 'KK', 'QQ', 'AKs', 'AKo'],
    h: ['A5s', 'A4s', 'A3s']
  },
  BTN: {
    v: ['AA', 'KK', 'QQ', 'AKs', 'AKo', 'AQs'],
    h: ['A5s', 'A4s', 'A3s', 'A2s']
  },
  SB: {
    v: ['AA', 'KK', 'QQ', 'AKs', 'AKo', 'AQs'],
    h: ['A5s', 'A4s', 'A3s', 'A2s']
  },
  BB: {
    v: ['AA', 'KK', 'QQ', 'AKs', 'AKo', 'AQs', 'AJs'],
    h: ['A5s', 'A4s', 'A3s', 'A2s', 'KQs', 'QJs']
  }
};

/**
 * 5bet 范围（加注方视角）——100bb 下 5bet 接近全下前一步，范围极紧。
 * 依据 holdempro「What is a 4-bet」：100bb 时 5bet 几乎总是全下，
 * 价值段 QQ+ 与 AK，诈唬极少。
 */
export const AGGR_5BET = {
  EP: { v: ['AA', 'KK', 'QQ', 'AKs'], h: ['AKo'] },
  CO: { v: ['AA', 'KK', 'QQ', 'AKs', 'AKo'], h: ['A5s'] },
  BTN: { v: ['AA', 'KK', 'QQ', 'AKs', 'AKo'], h: ['AQs', 'A5s'] },
  SB: { v: ['AA', 'KK', 'QQ', 'AKs', 'AKo'], h: ['AQs', 'A5s'] },
  BB: { v: ['AA', 'KK', 'QQ', 'AKs', 'AKo', 'AQs'], h: ['A5s', 'A4s'] }
};

/**
 * 6bet+ 范围（加注方视角）——全下档，只有最强价值牌（+ 极少数阻断诈唬）。
 */
export const AGGR_6BET = {
  EP: { v: ['AA', 'KK'], h: ['AKs'] },
  CO: { v: ['AA', 'KK'], h: ['AKs'] },
  BTN: { v: ['AA', 'KK'], h: ['QQ', 'AKs'] },
  SB: { v: ['AA', 'KK'], h: ['QQ', 'AKs'] },
  BB: { v: ['AA', 'KK'], h: ['QQ', 'AKs'] }
};

/* ---------------- 防守方（面对更高加注的继续范围） ---------------- */

/**
 * 面对 4bet 的防守范围（防守方跟注 4bet 的那部分牌）。
 * 依据 preflopwizard「Poker 3-Bet Defense」：面对 3bet 后的 4bet 决策
 * 「严谨地跟：JJ+、偶尔 AK、鲜少其他」；绝对宽度约 2-3%。
 */
export const DEF_4BET = {
  EP: { v: ['AA', 'KK', 'QQ', 'JJ', 'AKs'], h: ['AKo', 'AQs'] },
  CO: { v: ['AA', 'KK', 'QQ', 'JJ', 'AKs', 'AKo'], h: ['AQs'] },
  BTN: { v: ['AA', 'KK', 'QQ', 'JJ', 'AKs', 'AKo', 'AQs'], h: ['AJs'] },
  SB: { v: ['AA', 'KK', 'QQ', 'JJ', 'AKs', 'AKo'], h: ['AQs'] },
  BB: { v: ['AA', 'KK', 'QQ', 'JJ', 'AKs', 'AKo', 'AQs'], h: ['AJs'] }
};

/**
 * 面对 5bet 的防守范围 —— 约 1.5-2%，以坚果为主。
 */
export const DEF_5BET = {
  EP: { v: ['AA', 'KK', 'QQ', 'AKs'], h: [] },
  CO: { v: ['AA', 'KK', 'QQ', 'AKs'], h: ['AKo'] },
  BTN: { v: ['AA', 'KK', 'QQ', 'AKs'], h: ['AKo'] },
  SB: { v: ['AA', 'KK', 'QQ', 'AKs'], h: ['AKo'] },
  BB: { v: ['AA', 'KK', 'QQ', 'AKs'], h: ['AKo'] }
};

/**
 * 面对 6bet+（全下）的防守范围 —— 约 1%，AA/KK 为主。
 */
export const DEF_6BET = {
  EP: { v: ['AA', 'KK'], h: [] },
  CO: { v: ['AA', 'KK'], h: ['AKs'] },
  BTN: { v: ['AA', 'KK'], h: ['AKs'] },
  SB: { v: ['AA', 'KK'], h: ['AKs'] },
  BB: { v: ['AA', 'KK'], h: ['AKs'] }
};

/* ---------------- 图谱 → 范围矩阵 ---------------- */

/**
 * 把图谱（{v:[简写], h:[简写]}）展开成类别明细。
 * 返回 [{ label, i, j, weight, combos }]，weight 1.0=总是 / 0.5=一半。
 */
export function expandProfile(profile) {
  const out = [];
  const seen = new Set();
  const push = (spec, weight) => {
    for (const label of expandSpec(spec)) {
      const idx = classIndex(label);
      if (!idx) continue;
      const key = idx.i + ',' + idx.j;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ label, i: idx.i, j: idx.j, weight, combos: classCombos(label) });
    }
  };
  (profile?.v || []).forEach(s => push(s, 1.0));
  (profile?.h || []).forEach(s => push(s, 0.5));
  return out;
}
