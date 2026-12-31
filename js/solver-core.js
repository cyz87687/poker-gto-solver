/* solver-core.js —— 翻前近似 / 翻后单挑近似均衡求解器
 * 牌力分档抽象 + 街内有限博弈树 + 反事实遗憾最小化(CFR)
 * 翻前：board=0，用蒙特卡洛补全 5 张公共牌估算起手牌范围权益（不展开翻后博弈树）
 * 剥削模式 = 对手画像 -> 节点锁定(Node Locking) -> 求解 Hero 最优应对
 * 纯逻辑，无 DOM 依赖，可在 Web Worker / Node 中运行。
 */
import {
  matrixToCombos, comboEquityVsRange, bucketize, buildEquityMatrix,
  deckExcluding, mulberry32, hashSeed, cardStr, eval7, classLabel, comboClass, comboStrength
} from './cards.js?v=1.44.4';
import { applyArchetypeToRange } from './range-by-action.js?v=1.44.4';
import {
  ARCHETYPE_PARAMS, rangeConditionParams, foldToRaiseByStreet, streetAdjustedRangeCondition
} from './archetypes.js?v=1.44.4';

export const N_BUCKETS = 10;
/* V1.15：画像参数集中到 archetypes.js，solver-core 与范围派生层共用同一份口径 */
export { ARCHETYPE_PARAMS };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const other = p => p === 'hero' ? 'villain' : 'hero';
/** 频率四舍五入后把舍入残差并入最大项，保证合计严格 = 100%（PRD U2 验收） */
function roundedFreqs(arr, digits = 4) {
  const f = Math.pow(10, digits);
  const out = arr.map(x => Math.round(x * f) / f);
  const diff = 1 - out.reduce((a, b) => a + b, 0);
  if (Math.abs(diff) > 1e-9 && out.length) {
    let bi = 0;
    for (let i = 1; i < out.length; i++) if (out[i] > out[bi]) bi = i;
    out[bi] = Math.round((out[bi] + diff) * f) / f;
  }
  return out;
}

function normalize(s) {
  const t = s.reduce((a, b) => a + Math.max(0, b), 0);
  if (t <= 1e-12) return s.map(() => 1 / s.length);
  return s.map(v => Math.max(0, v) / t);
}
function redistribute(s, idx, target) {
  const old = s[idx];
  target = clamp(target, 0, 0.98);
  const restTarget = 1 - target;
  const restOld = Math.max(0, 1 - old);
  const out = s.slice();
  if (restOld <= 1e-9) { out[idx] = target; const each = restTarget / Math.max(1, s.length - 1); for (let i = 0; i < s.length; i++) if (i !== idx) out[i] = each; }
  else { for (let i = 0; i < s.length; i++) if (i !== idx) out[i] = s[i] * restTarget / restOld; out[idx] = target; }
  return out;
}

/* ---------------- 街内博弈树 ---------------- */
function makeRoot(req) {
  const stack = Math.max(0, req.stack);
  // 面对下注钳制到有效后手以内（对手下注多于短码后手时等价于短码全下），杜绝「跟注 0 BB」退化
  const facing = Math.min(Math.max(0, req.facingBet), stack);
  return {
    key: '', pot: Math.max(0.1, req.pot), hInv: 0, vInv: facing,
    toCall: facing, toAct: 'hero', raises: facing > 0 ? 1 : 0,
    checked: { hero: false, villain: !!req.oppChecked }, afterCheck: false,
    allin: false, terminal: null, stack: Math.max(1, stack)
  };
}
function inv(s, p) { return p === 'hero' ? s.hInv : s.vInv; }
function setInv(s, p, v) { if (p === 'hero') s.hInv = v; else s.vInv = v; }
function remFor(s, p) { return Math.max(0, s.stack - inv(s, p)); }

function actionList(s, ctx) {
  const hit = ctx.actsCache && ctx.actsCache.get(s.key);
  if (hit) return hit;
  const finish = out => {
    const seen = new Set();
    const res = out.filter(a => { if (seen.has(a.key)) return false; seen.add(a.key); return true; });
    if (ctx.actsCache) ctx.actsCache.set(s.key, res);
    return res;
  };
  const acts = [];
  const rem = Math.min(remFor(s, 'hero'), remFor(s, 'villain'));
  // 跟注额按「行动者自己的剩余后手」封顶：对手全下 / 下注超过短码后手时，跟注=自己的全部后手，而不是 0
  const actorRem = remFor(s, s.toAct);
  const toCallEff = Math.min(s.toCall, actorRem);
  const callLabel = amt => {
    const a = (Math.round(amt * 10) / 10).toFixed(1);
    const isAllin = actorRem > 1e-6 && amt >= actorRem - 1e-6;
    return `跟注 ${a} BB${isAllin ? '（全下）' : ''}`;
  };
  const A = t => acts.push(t);
  if (s.allin) {
    if (toCallEff > 1e-6) {
      A({ type: 'FOLD', key: 'F', label: '弃牌' });
      A({ type: 'CALL', amount: toCallEff, key: 'C', label: callLabel(toCallEff) });
    }
    else A({ type: 'CHECK', key: 'X', label: '过牌' });
    return finish(acts);
  }
  if (toCallEff > 1e-6) {
    A({ type: 'FOLD', key: 'F', label: '弃牌' });
    A({ type: 'CALL', amount: toCallEff, key: 'C', label: callLabel(toCallEff) });
    const canRaise = s.raises < ctx.maxRaises && !(ctx.checkRaise === false && s.afterCheck);
    // V1.20：区分「行动者自己的后手」与「有效后手」（双方还能 contested 的筹码）。
    // 面对的下注可能大于对手剩余（对手已近全下），此时常规加注在筹码上放不下，
    // 但「全下」仍然是物理可行的唯一加注形态——必须进动作集，
    // 否则坚果（例如 A-K-T 河牌的 QJ 顺子）连加注都没有，模型结构性失真。
    const actorRemNow = remFor(s, s.toAct);
    const oppRem = remFor(s, other(s.toAct));
    const remEff = Math.min(actorRemNow, oppRem);
    if (canRaise) {
      const pool = s.pot + s.toCall;
      const actorInv = inv(s, s.toAct);
      let ladder = false;
      for (const size of ctx.sizes) {
        const inc = clamp(size * pool, s.toCall, Math.max(s.toCall, remEff - s.toCall));
        if (inc > s.toCall + 0.2) {
          // 展示口径：加注至 = 行动者本街总投入（已投入 + 跟注 + 加注增量），直接给具体 BB 数
          const incR = Math.round(inc * 10) / 10;
          const raiseTo = Math.round((actorInv + s.toCall + incR) * 10) / 10;
          acts.push({ type: 'RAISE', amount: incR, raiseTo, size, key: 'R' + size, label: `加注至 ${raiseTo.toFixed(1)} BB` });
          ladder = true;
        }
      }
      // 全下（shove）：对手还需再跟的筹码 = min(自己剩余 − 跟注额, 对手剩余)
      const shoveExtra = Math.min(actorRemNow - s.toCall, oppRem);
      // 深码超底池全下不进均衡动作集：近似模型会系统性高估其 EV（深码 5bet 弱牌被判 100% 全下）
      const notOverPot = remEff <= 1.5 * s.pot;
      // 常规加注存在时，仍要求有效后手大于两倍下注（保留 V1.13 口径）；
      // 常规加注放不下时（ladder=false），全下是唯一可行形态，放宽该门槛。
      const deepOk = !ladder || remEff > s.toCall * 2;
      if (shoveExtra > 0.5 && notOverPot && deepOk) {
        const total = Math.round((s.toCall + shoveExtra) * 10) / 10;
        acts.push({ type: 'ALLIN', amount: Math.round(shoveExtra * 10) / 10, raiseTo: total, key: 'AI', label: `全下 ${total.toFixed(1)} BB` });
      }
    }
  } else {
    A({ type: 'CHECK', key: 'X', label: '过牌' });
    if (s.raises < ctx.maxRaises && rem > 0.6) {
      for (const size of ctx.sizes) {
        const amt = clamp(size * s.pot, 1, rem);
        if (amt >= 0.9) {
          const amtR = Math.round(amt * 10) / 10;
          acts.push({ type: 'BET', amount: amtR, size, key: 'B' + size, label: `下注 ${amtR.toFixed(1)} BB` });
        }
      }
      if (rem <= 1.5 * s.pot && rem > 1.2) {
        const aiAmt = Math.round(rem * 10) / 10;
        acts.push({ type: 'ALLIN', amount: aiAmt, key: 'AI', label: `全下 ${aiAmt.toFixed(1)} BB` });
      }
    }
  }
  // 去重（尺度裁剪后可能生成相同 key）
  return finish(acts);
}
function applyAction(s, a) {
  const n = {
    key: s.key ? s.key + '|' + a.key : a.key, pot: s.pot, hInv: s.hInv, vInv: s.vInv,
    toCall: s.toCall, toAct: s.toAct, raises: s.raises,
    checked: { ...s.checked }, afterCheck: s.afterCheck, allin: s.allin, terminal: null, stack: s.stack
  };
  const p = s.toAct;
  // V1.16：摊牌终局记录 caller，用于范围条件化收益
  //   caller==='hero'   → Hero call 对手下注 → 对手范围是「下注范围」(含诈唬) → E_call
  //   caller==='villain'→ 对手 call Hero 加注 → 对手范围是「跟注范围」(纯价值) → E_raise
  //   无 caller(双CHECK) → 完整范围 → E
  const term = (type, winner, caller) => { n.terminal = { type, winner, pot: n.pot, hInv: n.hInv, caller }; };
  switch (a.type) {
    case 'FOLD': term('fold', other(p)); break;
    case 'CHECK':
      n.checked[p] = true;
      if (n.checked.hero && n.checked.villain) term('showdown', null);
      else { n.toAct = other(p); n.afterCheck = true; }
      break;
    case 'CALL': {
      const amt = Math.max(0, Math.min(a.amount, remFor(s, p)));
      n.pot += amt; setInv(n, p, inv(n, p) + amt); term('showdown', null, p); break;
    }
    case 'BET': {
      const amt = Math.max(0, Math.min(a.amount, remFor(s, p)));
      n.pot += amt; setInv(n, p, inv(n, p) + amt); n.toCall = amt; n.raises++;
      n.checked = { hero: false, villain: false }; n.afterCheck = false; n.toAct = other(p); break;
    }
    case 'RAISE': {
      const call = Math.min(s.toCall, remFor(s, p));
      const inc = Math.max(0, Math.min(a.amount, remFor(s, p) - call));
      n.pot += call + inc; setInv(n, p, inv(n, p) + call + inc); n.toCall = inc; n.raises++;
      n.checked = { hero: false, villain: false }; n.afterCheck = false; n.toAct = other(p); break;
    }
    case 'ALLIN': {
      // V1.20：面对下注时的全下先补齐跟注额、再投入剩余筹码。
      // 旧实现只投入增量、漏算跟注段 → 底池少算，且对手被要求跟一个错误的额度（把跟注额当增量）。
      // a.amount 统一为「跟注额之外的增量」；无人下注时 toCall=0，增量=总投入，语义不变。
      const call = Math.min(s.toCall, remFor(s, p));
      const inc = Math.max(0, Math.min(a.amount, remFor(s, p) - call));
      n.pot += call + inc; setInv(n, p, inv(n, p) + call + inc); n.toCall = inc; n.raises++; n.allin = true;
      n.checked = { hero: false, villain: false }; n.toAct = other(p); break;
    }
  }
  return n;
}
function payoff(t, bh, bv, ctx) {
  if (!t) return 0;
  if (t.type === 'showdown') {
    // V1.16 范围条件化：摊牌收益按「谁 call 到摊牌」选权益矩阵。
    // Hero call 对手下注 → 对手下注范围含诈唬弱牌 → E_call（诈唬捕捉价值）。
    // 对手 call Hero 加注 → 对手跟注范围只剩价值牌 → E_raise（权益骤降，造池不再必杀）。
    let E = ctx.E;
    if (t.caller === 'hero' && ctx.E_call) E = ctx.E_call;
    else if (t.caller === 'villain' && ctx.E_raise) E = ctx.E_raise;
    // 隐含赔率：仅 Hero call 路径计入「后续街击中提升牌」的期望收益；河牌为 0。
    const implied = (t.caller === 'hero' && ctx.implied) ? (ctx.implied[bh] || 0) : 0;
    return E[bh][bv] * t.pot - t.hInv + implied;
  }
  return t.winner === 'hero' ? t.pot - t.hInv : -t.hInv;
}

function makeCtx(req, iterations) {
  const sizes = (req.sizes || [0.33, 0.67, 1]).slice(0, 4).map(Number).filter(v => v > 0 && v <= 3);
  return {
    sizes: sizes.length ? sizes : [0.5, 1],
    checkRaise: req.allowCheckRaise !== false,
    maxRaises: req.preset === 'precise' ? 3 : 2,
    iterations, NB: N_BUCKETS, E: null, E_call: null, E_raise: null, implied: null,
    nodes: new Map(), actsCache: new Map(),
    archetype: req.archetype || 'tag', intensity: clamp(Number(req.intensity) || 1, 0.5, 1.5),
    boardLen: (req.board || []).length, // V1.17：翻前/翻后按街选弃牌率
    locked: false, baseNodes: null, cancelled: false
  };
}
function getNode(ctx, key, n) {
  let node = ctx.nodes.get(key);
  if (!node) {
    node = { n, reg: { hero: [], villain: [] }, sum: { hero: [], villain: [] } };
    for (const p of ['hero', 'villain']) for (let b = 0; b < ctx.NB; b++) {
      node.reg[p].push(new Float64Array(n)); node.sum[p].push(new Float64Array(n));
    }
    ctx.nodes.set(key, node);
  }
  return node;
}
function regretMatch(reg, n) {
  const pos = new Float64Array(n); let t = 0;
  for (let a = 0; a < n; a++) { pos[a] = Math.max(0, reg[a]); t += pos[a]; }
  if (t <= 1e-12) return new Float64Array(n).fill(1 / n);
  for (let a = 0; a < n; a++) pos[a] /= t;
  return pos;
}
function avgStrat(node, p, bucket, n) {
  if (!node) return new Float64Array(n).fill(1 / n);
  const s = node.sum[p][bucket];
  return normalize(Array.from(s));
}
function lockedStrategy(ctx, state, bucket, acts) {
  const n = acts.length;
  const base = ctx.baseNodes ? avgStrat(ctx.baseNodes.get(state.key), 'villain', bucket, n) : new Float64Array(n).fill(1 / n);
  let s = Array.from(base);
  const A = ARCHETYPE_PARAMS[ctx.archetype] || ARCHETYPE_PARAMS.tag;
  const k = ctx.intensity;
  const facing = state.toCall > 0;
  if (facing) {
    const fi = acts.findIndex(a => a.type === 'FOLD');
    if (fi >= 0) {
      // V1.17 解耦：翻前面对再加注用 foldToRaise（TAG 高弃/LAG 低弃）；
      // 翻后用 postflopFoldToRaise（TAG 主动开枪=强范围→少弃，LAG cbet 空气多→多弃）。
      // 面对首次下注（非再加注）仍用 foldToBet，保持既有翻后下注响应口径。
      const isPostflop = ctx.boardLen > 0;
      const shift = isPostflop && state.raises > 1
        ? foldToRaiseByStreet(ctx.archetype, true, k)
        : (state.raises > 1 ? A.foldToRaise : A.foldToBet) * k;
      s = redistribute(s, fi, s[fi] + shift);
    }
    const ri = acts.findIndex(a => a.type === 'RAISE' || a.type === 'ALLIN');
    if (ri >= 0 && bucket < ctx.NB * 0.5) {
      s[ri] *= (1 - Math.min(0.9, A.raiseThreshold * k));
      s = normalize(s);
    }
  } else {
    const betIdx = [];
    acts.forEach((a, i) => { if (a.type === 'BET' || a.type === 'ALLIN') betIdx.push(i); });
    if (betIdx.length) {
      const m = betIdx.reduce((acc, i) => acc + s[i], 0);
      const shift = (A.aggression + (bucket < 4 ? A.bluff : 0)) * k;
      const nm = clamp(m + shift, 0, 0.97);
      if (m > 1e-9) betIdx.forEach(i => { s[i] *= nm / m; });
      else betIdx.forEach(i => { s[i] = nm / betIdx.length; });
      const ci = acts.findIndex(a => a.type === 'CHECK');
      if (ci >= 0) s[ci] = Math.max(0, 1 - nm);
      s = normalize(s);
    }
  }
  return normalize(s);
}

function cfr(state, bh, bv, reachH, reachV, pD, ctx) {
  if (state.terminal) return payoff(state.terminal, bh, bv, ctx);
  const acts = actionList(state, ctx);
  if (!acts.length) return payoff({ type: 'showdown', pot: state.pot, hInv: state.hInv, winner: null }, bh, bv, ctx);
  const n = acts.length, player = state.toAct, bucket = player === 'hero' ? bh : bv;
  const node = getNode(ctx, state.key, n);
  const strat = (player === 'villain' && ctx.locked)
    ? lockedStrategy(ctx, state, bucket, acts)
    : regretMatch(node.reg[player][bucket], n);
  const utils = new Float64Array(n);
  for (let a = 0; a < n; a++) {
    const child = applyAction(state, acts[a]);
    const rH = reachH * (player === 'hero' ? strat[a] : 1);
    const rV = reachV * (player === 'villain' ? strat[a] : 1);
    utils[a] = cfr(child, bh, bv, rH, rV, pD, ctx);
  }
  let u = 0;
  for (let a = 0; a < n; a++) u += strat[a] * utils[a];
  const cf = pD * (player === 'hero' ? reachV : reachH);
  if (player === 'hero' || !ctx.locked) {
    const reg = node.reg[player][bucket];
    const sign = player === 'hero' ? 1 : -1; // Hero 最大化 EV，Villain 最小化 Hero EV
    for (let a = 0; a < n; a++) reg[a] += sign * cf * (utils[a] - u);
  }
  const own = pD * (player === 'hero' ? reachH : reachV);
  const sums = node.sum[player][bucket];
  for (let a = 0; a < n; a++) sums[a] += own * strat[a];
  return u;
}

function evaluate(state, bh, bv, pD, ctx, opts) {
  if (state.terminal) return payoff(state.terminal, bh, bv, ctx);
  const acts = actionList(state, ctx);
  if (!acts.length) return payoff({ type: 'showdown', pot: state.pot, hInv: state.hInv, winner: null }, bh, bv, ctx);
  const n = acts.length, player = state.toAct, bucket = player === 'hero' ? bh : bv;
  let strat;
  if (state.key === '' && opts.rootIdx != null) {
    strat = new Float64Array(n); strat[Math.min(opts.rootIdx, n - 1)] = 1;
  } else {
    const provider = player === 'hero' ? opts.heroStrat : opts.villainStrat;
    strat = provider ? provider(state, bucket, acts, ctx) : avgStrat(ctx.nodes.get(state.key), player, bucket, n);
  }
  let v = 0;
  for (let a = 0; a < n; a++) v += strat[a] * evaluate(applyAction(state, acts[a]), bh, bv, pD, ctx, { heroStrat: opts.heroStrat, villainStrat: opts.villainStrat });
  return v;
}
/** 最优应对（BR）：策略只能依赖自身牌力档，不得偷看对手档位。
 * 返回按「对手档位」索引的收益向量；在 BR 玩家节点先对对手档位取期望再选动作。 */
function bestResponseVector(state, ownBucket, pOpp, ctx, brPlayer, oppProvider, isHeroBR) {
  const term = t => pOpp.map((_, ob) => payoff(t, isHeroBR ? ownBucket : ob, isHeroBR ? ob : ownBucket, ctx));
  if (state.terminal) return term(state.terminal);
  const acts = actionList(state, ctx);
  if (!acts.length) return term({ type: 'showdown', pot: state.pot, hInv: state.hInv, winner: null });
  const n = acts.length;
  const vecs = acts.map(a => bestResponseVector(applyAction(state, a), ownBucket, pOpp, ctx, brPlayer, oppProvider, isHeroBR));
  const score = vec => vec.reduce((acc, x, i) => acc + pOpp[i] * x, 0);
  if (state.toAct === brPlayer) {
    const scores = vecs.map(score);
    let bi = 0;
    for (let a = 1; a < n; a++) if (isHeroBR ? scores[a] > scores[bi] : scores[a] < scores[bi]) bi = a;
    return vecs[bi];
  }
  const out = new Array(pOpp.length).fill(0);
  for (let ob = 0; ob < pOpp.length; ob++) {
    const strat = oppProvider(state, ob, acts, ctx);
    for (let a = 0; a < n; a++) out[ob] += strat[a] * vecs[a][ob];
  }
  return out;
}
function brRootChoice(root, bh, ctx, oppProvider) {
  const acts = actionList(root, ctx), pOpp = Array.from(ctx.pV);
  const vecs = acts.map(a => bestResponseVector(applyAction(root, a), bh, pOpp, ctx, 'hero', oppProvider, true));
  const scores = vecs.map(v => v.reduce((acc, x, i) => acc + pOpp[i] * x, 0));
  let bi = 0;
  for (let a = 1; a < acts.length; a++) if (scores[a] > scores[bi]) bi = a;
  return bi;
}
function heroBRValue(root, ctx, oppProvider) {
  const pOpp = Array.from(ctx.pV);
  let total = 0;
  for (let bh = 0; bh < ctx.NB; bh++) {
    if (ctx.pH[bh] <= 0) continue;
    const vec = bestResponseVector(root, bh, pOpp, ctx, 'hero', oppProvider, true);
    total += ctx.pH[bh] * vec.reduce((acc, x, i) => acc + pOpp[i] * x, 0);
  }
  return total;
}
function villainBRValue(root, ctx, oppProvider) {
  const pOpp = Array.from(ctx.pH);
  let total = 0;
  for (let bv = 0; bv < ctx.NB; bv++) {
    if (ctx.pV[bv] <= 0) continue;
    const vec = bestResponseVector(root, bv, pOpp, ctx, 'villain', oppProvider, false);
    total += ctx.pV[bv] * vec.reduce((acc, x, i) => acc + pOpp[i] * x, 0);
  }
  return total;
}

function countTree(ctx, root) {
  let count = 0; const queue = [root]; const seen = new Set();
  while (queue.length) {
    const s = queue.pop();
    if (s.terminal || seen.has(s.key)) continue;
    seen.add(s.key); count++;
    if (count > 900) return count;
    for (const a of actionList(s, ctx)) queue.push(applyAction(s, a));
  }
  return count;
}
function dealLoop(ctx, root, fn) {
  let total = 0, weight = 0;
  const { pH, pV } = ctx;
  for (let bh = 0; bh < ctx.NB; bh++) for (let bv = 0; bv < ctx.NB; bv++) {
    const pD = pH[bh] * pV[bv];
    if (pD <= 0) continue;
    total += pD * fn(bh, bv, pD); weight += pD;
  }
  return weight > 0 ? total / weight : 0;
}
/* 停止条件（V1.27）：三选一，先到先停 —— ①迭代 1000 万次 ②NashConv < 1 mbb ③迭代时长 > 5 秒。
 * V1.14~V1.26 只把 NashConv 达标视为有效停止、迭代次数仅作预算，常出现「尚未达标；迭代已到预算上限」。
 * 现改为明确的物理上限三选一，并由 stopReason 如实标注实际触发条件；converged 仍只代表 NashConv 达标，不伪造收敛。 */
export const STOP_LIMITS = Object.freeze({
  maxIterations: 10000000, // 1000 万次 CFR 迭代
  targetMbb: 1,            // NashConv < 1 mbb/hand
  maxDurationMs: 5000      // 迭代时长 > 5 秒
});
const STOP_HINT = `停止条件（三选一，先到先停）：迭代 ${STOP_LIMITS.maxIterations.toLocaleString('en-US')} 次 / NashConv <${STOP_LIMITS.targetMbb} mbb/hand / 迭代时长 >${STOP_LIMITS.maxDurationMs / 1000} 秒。档位仅作复盘用途标签，不改变停止上限。`;
export const CONVERGENCE_TARGETS = {
  teaching: {
    id: 'teaching', label: '教学 / 粗略复盘', targetMbb: STOP_LIMITS.targetMbb,
    maxIterations: STOP_LIMITS.maxIterations, maxDurationMs: STOP_LIMITS.maxDurationMs, hint: STOP_HINT
  },
  daily: {
    id: 'daily', label: '日常可靠复盘（对标 PioSolver）', targetMbb: STOP_LIMITS.targetMbb,
    maxIterations: STOP_LIMITS.maxIterations, maxDurationMs: STOP_LIMITS.maxDurationMs, hint: STOP_HINT
  },
  fine: {
    id: 'fine', label: '精细 / 三街大树深码', targetMbb: STOP_LIMITS.targetMbb,
    maxIterations: STOP_LIMITS.maxIterations, maxDurationMs: STOP_LIMITS.maxDurationMs, hint: STOP_HINT
  }
};
export const SOLVE_ITER = { fast: 100000, precise: 500000 }; // 兼容旧调用：仅作为预算别名，不再作为「有效性」判据

/** 解析停止配置：三档统一三选一上限；显式 iterations / maxDurationMs 仅供实时预览与测试收紧上限。 */
export function resolveConvergence(req = {}) {
  const q = CONVERGENCE_TARGETS[req.quality] ? req.quality : 'daily';
  const t = CONVERGENCE_TARGETS[q];
  const rawIter = Number(req.iterations);
  const maxIterations = Number.isFinite(rawIter) && rawIter > 0 ? Math.floor(rawIter) : STOP_LIMITS.maxIterations;
  const rawMs = Number(req.maxDurationMs);
  const maxDurationMs = Number.isFinite(rawMs) && rawMs > 0 ? Math.floor(rawMs) : STOP_LIMITS.maxDurationMs;
  return { quality: q, targetMbb: STOP_LIMITS.targetMbb, maxIterations, maxDurationMs, label: t.label, hint: t.hint };
}

/** 当前平均策略的可剥削度 NashConv = max(0, BR_H - Eq) + max(0, Eq - BR_V)，单位 mbb/hand */
function measureNashConv(ctx, root) {
  const heroStrat = (s, b, acts) => avgStrat(ctx.nodes.get(s.key), 'hero', b, acts.length);
  const villainStrat = (s, b, acts) => avgStrat(ctx.nodes.get(s.key), 'villain', b, acts.length);
  const eqEV = dealLoop(ctx, root, (bh, bv, pD) => evaluate(root, bh, bv, pD, ctx, { heroStrat, villainStrat }));
  const brHero = heroBRValue(root, ctx, villainStrat);
  const brVillain = villainBRValue(root, ctx, heroStrat);
  // 与正式结果同一口径：max(0, BR_H - Eq) + max(0, Eq - BR_V)。
  // 近似模型个别局面会出现 BR 顺序反转（brHero < eqEV 或 brVillain > eqEV）使两项都被钳成 0。
  // 按 V1.14 契约：0 必须视为「测量下限」而非达标，否则会伪造收敛。
  // 检测到反转时返回一个小的正下限（0.1 mbb），确保 converged=false 且如实标注未达标。
  // 与正式结果同一口径：max(0, BR_H - Eq) + max(0, Eq - BR_V)。
  // 近似模型个别局面会出现 BR 顺序反转得到 0，调用方必须把 0 视为「测量下限」而非达标。
  const gainH = Math.max(0, brHero - eqEV), gainV = Math.max(0, eqEV - brVillain);
  return Math.round((gainH + gainV) * 1000 * 10) / 10;
}

function runCFR(ctx, root, onProgress, label, conv = null) {
  const { pH, pV } = ctx;
  const pairs = [];
  for (let bh = 0; bh < ctx.NB; bh++) for (let bv = 0; bv < ctx.NB; bv++) {
    const pD = pH[bh] * pV[bv];
    if (pD > 0) pairs.push([bh, bv, pD]);
  }
  if (!pairs.length) return { iterations: 0, exploitabilityMbb: null, converged: false, targetMbb: conv ? conv.targetMbb : null, stopReason: 'iterations', durationMs: 0 };
  const iters = Math.max(1, Math.floor(ctx.iterations) || 0);
  const step = Math.max(10, Math.floor(iters / 120));
  // 检查点对齐「一轮完整牌力档扫描」，避免半轮采样造成的 NashConv 假震荡
  const checkEvery = conv
    ? Math.max(pairs.length, Math.ceil(Math.max(pairs.length, Math.floor(iters / 24)) / pairs.length) * pairs.length)
    : Infinity;
  // 采样式 CFR 的单次 NashConv 会震荡（偶发 0 值），必须用 3 点滑动窗口 + 连续达标 + 最小迭代门槛防误判
  const history = [];
  const minIters = Math.min(Math.floor(iters * 0.1), 5000);
  // V1.27：三选一停止条件中的「时长 > 5s」。每 128 次迭代看一次时钟，避免千万级循环被 Date.now 拖慢。
  const maxMs = conv && conv.maxDurationMs ? conv.maxDurationMs : STOP_LIMITS.maxDurationMs;
  const started = Date.now();
  let lastMbb = null, converged = false, ran = 0, stopReason = 'iterations';
  for (let it = 0; it < iters; it++) {
    if (ctx.cancelled) throw new Error('CANCELLED');
    if ((it & 127) === 0 && Date.now() - started > maxMs) { stopReason = 'time'; break; }
    const pr = pairs[it % pairs.length]; // 轮转覆盖全部牌力档组合，等价于按序全量扫描
    cfr(root, pr[0], pr[1], 1, 1, pr[2], ctx);
    ran = it + 1;
    if (conv && ran % checkEvery === 0) {
      history.push(measureNashConv(ctx, root));
      if (history.length > 3) history.shift();
      lastMbb = Math.round(history.reduce((a, b) => a + b, 0) / history.length * 10) / 10;
      if (ran >= minIters && history.length >= 3 && history.every(x => x > 0 && x <= conv.targetMbb)) {
        converged = true; stopReason = 'nash';
      }
    }
    if (onProgress && (it % step === 0 || ran === iters || converged)) {
      onProgress(ran / iters, label, {
        iterations: ran, exploitabilityMbb: lastMbb,
        targetMbb: conv ? conv.targetMbb : null, converged
      });
    }
    if (converged) break;
  }
  if (conv && lastMbb == null) lastMbb = measureNashConv(ctx, root);
  // 实际执行的迭代次数（界面显示为「辅助信息」，有效性只看 exploitabilityMbb）
  return { iterations: ran, exploitabilityMbb: lastMbb, converged, targetMbb: conv ? conv.targetMbb : null,
    stopReason, durationMs: Date.now() - started, reachedIterationCap: ran >= iters };
}
function heatFor(ctx, root, heroCombos, hb, villainCombos, vb, who) {
  const heat = Array.from({ length: 13 }, () => new Array(13).fill(0));
  const cnt = Array.from({ length: 13 }, () => new Array(13).fill(0));
  const isHero = who === 'hero';
  const combos = isHero ? heroCombos : villainCombos;
  const buckets = isHero ? hb : vb;
  const actsAtRoot = actionList(root, ctx);
  const stateForStrat = (() => {
    for (const a of actsAtRoot) {
      const child = applyAction(root, a);
      if (!child.terminal && child.toAct === (isHero ? 'hero' : 'villain')) return child;
    }
    return root;
  })();
  const acts = actionList(stateForStrat, ctx);
  const node = ctx.nodes.get(stateForStrat.key);
  combos.forEach((c, i) => {
    const [ci, cj] = comboClassIndices(c[0], c[1]);
    const b = buckets.bucketOf[i];
    const s = avgStrat(node, isHero ? 'hero' : 'villain', b, acts.length);
    let score = 0;
    acts.forEach((a, k) => {
      if (a.type === 'BET' || a.type === 'RAISE' || a.type === 'ALLIN') score += s[k];
    });
    if (!isHero && acts.some(a => a.type === 'FOLD')) {
      const fi = acts.findIndex(a => a.type === 'FOLD');
      score = 1 - s[fi];
    }
    heat[ci][cj] += score; cnt[ci][cj]++;
  });
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) if (cnt[i][j]) heat[i][j] /= cnt[i][j];
  return heat;
}
function comboClassIndices(c1, c2) {
  const a = c1 % 13, b = c2 % 13, suited = ((c1 / 13) | 0) === ((c2 / 13) | 0);
  const hi = Math.max(a, b), lo = Math.min(a, b);
  if (hi === lo) return [hi, lo];
  return suited ? [hi, lo] : [lo, hi];
}

/* V1.18 策略热力图：每个 13×13 类别格输出 fold/call/raise 三路频率，
 * 直接面对下注的决策节点取 root 策略（与 focus 同源），不再经过「应用到子节点」。
 * 输出 { hero: [[{fold,call,raise,main,mix,n}]] }，main=主策略动作，mix=是否混合策略。 */
function strategyHeatFor(ctx, root, combos, buckets, who) {
  const grid = Array.from({ length: 13 }, () => Array.from({ length: 13 }, () => ({ fold: 0, call: 0, raise: 0, n: 0, cards: [] })));
  const acts = actionList(root, ctx);
  const node = ctx.nodes.get(root.key);
  if (!node || !acts.length) return { hero: [], villain: [] };
  const foldIdx = acts.findIndex(a => a.type === 'FOLD');
  const callIdx = acts.findIndex(a => a.type === 'CALL' || a.type === 'CHECK');
  combos.forEach((c, i) => {
    const [ci, cj] = comboClassIndices(c[0], c[1]);
    const b = buckets.bucketOf[i];
    const s = avgStrat(node, who, b, acts.length);
    const cell = grid[ci][cj];
    cell.fold += foldIdx >= 0 ? (s[foldIdx] || 0) : 0;
    cell.call += callIdx >= 0 ? (s[callIdx] || 0) : 0;
    for (let k = 0; k < acts.length; k++) {
      if (acts[k].type === 'BET' || acts[k].type === 'RAISE' || acts[k].type === 'ALLIN') cell.raise += s[k] || 0;
    }
    // 完整花色组合（title 里展示，最多 4 个）
    if (cell.cards.length < 4) cell.cards.push(cardStr(c[0]) + cardStr(c[1]));
    cell.n++;
  });
  const out = Array.from({ length: 13 }, () => new Array(13).fill(null));
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const c = grid[i][j];
    if (!c.n) continue;
    const f = c.fold / c.n, ca = c.call / c.n, r = c.raise / c.n;
    const arr = [{ k: 'fold', v: f }, { k: 'call', v: ca }, { k: 'raise', v: r }];
    const top = arr.slice().sort((a, b) => b.v - a.v);
    out[i][j] = {
      fold: Math.round(f * 1000) / 1000, call: Math.round(ca * 1000) / 1000, raise: Math.round(r * 1000) / 1000,
      main: top[0].v > 0.02 ? top[0].k : 'fold', mix: top[0].v < 0.9, n: c.n,
      cards: c.cards
    };
  }
  return out;
}

/* V1.18 河牌教学拆解：把 Villain 下注范围按权益排序切成价值区(top betValueFrac)
 * 与诈唬区(bottom betBluffFrac_跨街衰减)，按手牌类别聚合，展示完整花色组合。
 * 河牌权益为穷举精确值(villainEq)，可直接用；仅在河牌面对下注时生成。 */
function buildRiverLesson(req, heroCombos, villainCombos, villainEq, board, rangeCond, pot, facing, focus) {
  if (board.length !== 5 || !(facing > 0)) return null;
  const n = villainCombos.length;
  if (!n) return null;
  /* V1.32：优先展示求解器**真正使用**的下注范围（focus.conditional 里的真货带 / 假货带），
   * 而不是旧口径的「按 75%/25% 在全范围两头切」—— 后者与 V1.26 的河牌条件化脱节，
   * 会出现「教学卡说 75/25、求解器实际只下注 29 个组合」的自相矛盾。 */
  const eqIndex = new Map(villainCombos.map((c, i) => [c[0] * 1000 + c[1], i]));
  const pickBy = list => list.map(c => {
    const idx = eqIndex.get(c[0] * 1000 + c[1]);
    return { c, eq: idx == null ? 0 : (villainEq[idx] || 0) };
  }).sort((a, b) => b.eq - a.eq);
  const condV = focus && focus.conditional && focus.conditional.betValueList;
  const condB = focus && focus.conditional && focus.conditional.betBluffList;
  const useCond = Array.isArray(condV) && Array.isArray(condB) && condV.length && condB.length;
  const pairs = useCond ? pickBy(condV) : villainCombos.map((c, i) => ({ c, eq: villainEq[i] })).sort((a, b) => b.eq - a.eq);
  const nVal = useCond ? pairs.length : Math.max(1, Math.round(n * rangeCond.betValueFrac));
  const nBluff = useCond ? 0 : Math.max(0, Math.round(n * rangeCond.betBluffFrac));
  /* V1.28：河牌教学分组同时标注「起手牌类别」与「当前牌面的实际成牌牌力」。
   * 旧版只显示起手牌名（如 J2s / Q6s），在三梅花牌面 Ac5d9c7c2h 上，
   * Jc2c/Qc6c 实际是同花（真 nuts），却被读成「J2 垃圾牌也在价值区」。
   * 现用 eval7 类别给每个分组补 madeHand 字段（同花/顺子/两对/一对/高张…），
   * UI 同显两者，避免把成牌强牌误判为范围过宽。求解与切分逻辑完全不动。 */
  const MADE_LABELS = ['高张', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺'];
  const madeOf = c => {
    const sc = Math.floor(eval7([...board, c[0], c[1]]) / (15 ** 5));
    return MADE_LABELS[sc] || ('类别' + sc);
  };
  const classify = (list, kind) => {
    const byCls = new Map();
    list.forEach(x => {
      const label = classLabel(...comboClassIndices(x.c[0], x.c[1]));
      const made = madeOf(x.c);
      const key = label + '|' + made;
      if (!byCls.has(key)) byCls.set(key, { label, made, kind, n: 0, eqSum: 0, examples: [], hi: -Infinity, lo: Infinity });
      const g = byCls.get(key);
      g.n++; g.eqSum += x.eq; g.hi = Math.max(g.hi, x.eq); g.lo = Math.min(g.lo, x.eq);
      if (g.examples.length < 4) g.examples.push(cardStr(x.c[0]) + cardStr(x.c[1]));
    });
    return [...byCls.values()].map(g => ({
      label: g.label, madeHand: g.made, kind: g.kind, combos: g.n,
      eq: Math.round(g.eqSum / g.n * 1000) / 1000,
      examples: g.examples
    })).sort((a, b) => b.eq - a.eq);
  };
  const needPct = facing / (pot + facing);          // 底池赔率门槛 = 跟注额 / (底池 + 跟注额)
  const mdf = pot / (pot + facing);                 // 最小防守频率 = 底池 / (底池 + 下注)
  // V1.18.1 关键口径：抓诈门槛必须对比「你对 Villain 实际下注范围」的权益（eqCall），
  // 不是对 Villain 全范围的权益。GTO 档两者巧合相等（下注范围=全范围），剥削档下注范围
  // 被极化收窄后 eqCall 会远低于全范围权益（实测 TAG 2.6% vs 35.3%），用错口径会误报
  // 「权益达标应跟注」而实际跟注 −35BB。优先取 conditional.eqCall，回退全范围值。
  const eqBet = focus && focus.conditional && focus.conditional.eqCall != null ? focus.conditional.eqCall : null;
  const eqAll = focus && focus.equityVsVillainRange != null ? focus.equityVsVillainRange : null;
  const eq = eqBet != null ? eqBet : eqAll;
  const valueList = useCond ? pairs : pairs.slice(0, nVal);
  const bluffList = useCond ? pickBy(condB) : pairs.slice(-nBluff);
  return {
    pot: Math.round(pot * 10) / 10, bet: Math.round(facing * 10) / 10,
    needPct: Math.round(needPct * 1000) / 1000, mdf: Math.round(mdf * 1000) / 1000,
    heroEquity: eq, heroEquityAllRange: eqAll, bluffCatchOk: eq != null && eq >= needPct,
    value: classify(valueList, 'value'),
    bluff: classify(bluffList, 'bluff'),
    valueCombos: valueList.length, bluffCombos: bluffList.length, totalCombos: n,
    // V1.32：下注范围占对手范围的比例 + 切分规则（教学卡据此说明「他这一注花多少牌」）
    betTotalCombos: valueList.length + bluffList.length,
    betRule: (focus && focus.conditional && focus.conditional.betRule) || '',
    valueFrac: rangeCond.betValueFrac, bluffFrac: rangeCond.betBluffFrac,
    polarization: Math.round((rangeCond.polarization || 0) * 100) / 100,
    streetSteps: rangeCond.streetSteps || 0
  };
}

/** 主入口：求解一个决策点 */
export function solveCore(req, onProgress = () => {}) {
  const t0 = Date.now();
  const board = (req.board || []).slice(0, 5);
  if (board.length === 1 || board.length === 2) throw new Error('公共牌需为 0 张（翻前）或 3–5 张（翻后）；当前 1–2 张无法求解');
  const phase = board.length === 0 ? 'preflop' : 'postflop';
  if ((req.sizes || []).length > 4) throw new Error('每街下注尺度最多 4 个，请压缩尺度集合');
  // 停止指标 = 可剥削度目标；迭代次数仅为预算上限（显式 iterations 用于实时预览/测试收紧预算）
  const conv = resolveConvergence(req);
  const ctx = makeCtx(req, conv.maxIterations);
  const root = makeRoot(req);
  const treeSize = countTree(ctx, root);
  if (treeSize > 600) throw new Error('分支过大：请压缩下注尺度集合或收窄对手范围后重试');

  // 随机种子只纳入真正影响求解的输入：GTO 结果与 UI 上残留的画像参数无关。
  // 否则 archetype/intensity 变化会改变蒙特卡洛采样，同一局面可能随机翻转成「100% 全下」。
  const seedKey = [board, req.heroRange, req.villainRange, req.pot, req.stack, req.sizes, req.mode];
  if (req.mode === 'exploit') seedKey.push(req.archetype, req.intensity);
  const seed = hashSeed(JSON.stringify(seedKey));
  const rng = mulberry32(seed);
  onProgress(0.03, '展开范围与计算摊牌权益');
  // Hero 组合集不能排除 Hero 自己的手牌：否则 focusStrategy 永远找不到目标手牌，
  // 权益取 eq[0]（随手一张牌）、策略桶取全范围平均。对手组合仍须排除 Hero 已知牌。
  const blockedShared = [...board, ...(req.villainCards || []), ...(req.deadCards || [])];
  const usedVillain = [...blockedShared, ...(req.heroCards || [])];
  let heroRange = req.heroRange, villainRange = req.villainRange;
  if (req.mode === 'exploit') {
    const A = ARCHETYPE_PARAMS[req.archetype] || ARCHETYPE_PARAMS.tag;
    // V1.15：范围宽度已由派生层按「绝对宽度目标」算好（位置对 × 风格 × 结构修正），
    // 此处不再二次调整宽度，否则松型画像会重复放大已经按绝对宽度收窄的范围。
    villainRange = applyArchetypeToRange(villainRange, A.width, ctx.intensity, req.villainRangeLocked === true, req.villainRangePreNarrowed === true);
  }
  const heroCombos = matrixToCombos(heroRange, blockedShared, 0.02, 380);
  // cap 采样可能剔除 Hero 已知手牌：强制补入，保证手牌条件频率与权益取到真实目标
  const heroHand = req.heroCards || [];
  if (heroHand.length === 2) {
    const hit = heroCombos.findIndex(c => c[0] === heroHand[0] && c[1] === heroHand[1]);
    if (hit < 0) {
      const [i, j] = comboClassIndices(heroHand[0], heroHand[1]);
      const w = Math.max(0.02, Number(heroRange?.[i]?.[j]) || 0.02);
      const known = [heroHand[0], heroHand[1], w];
      if (heroCombos.length >= 380) heroCombos[heroCombos.length - 1] = known;
      else heroCombos.push(known);
    }
  }
  const villainCombos = matrixToCombos(villainRange, usedVillain, 0.02, 380);
  if (!heroCombos.length || !villainCombos.length) throw new Error('范围为空：与手牌/公共牌/死牌冲突后无可用组合，请放宽范围');

  /* V1.15：翻前权益采样数 96 → 512。原先 96 次采样的标准误约 4.9%，
   * 会让「33 面对 3bet」的权益在门槛线两侧抖动，推荐动作随之翻转（弃牌/跟注）。 */
  const samples = board.length >= 5 ? 0 : board.length === 0 ? 512 : 256;
  const heroEq = heroCombos.map(c => comboEquityVsRange([c[0], c[1]], villainCombos, board, samples, rng));
  const villainEq = villainCombos.map(c => comboEquityVsRange([c[0], c[1]], heroCombos, board, samples, rng));
  // focus 手牌的高精度权益重算上下文（独立 rng，seed 只取已确定的求解输入）
  const eqCtx = { villainCombos, board, samples: board.length >= 5 ? 2048 : 4096, key: seed };
  const hb = bucketize(heroCombos, heroEq, N_BUCKETS);
  const vb = bucketize(villainCombos, villainEq, N_BUCKETS);
  /* 桶级权益矩阵：原先每桶对仅 28 次采样（标准误约 9.4%），会把 EV 估算出噪声，
   * 直接影响 CFR 的动作选择。V1.15 提到 128 次（标准误约 4.4%）。 */
  ctx.E = buildEquityMatrix(heroCombos, villainCombos, hb, vb, board, N_BUCKETS, board.length === 0 ? 128 : 96, rng);

  /* V1.17 范围条件化（方案 B 解耦 + 跨街收窄）：摊牌收益不再对每条路径用同一套权益。
   * 桶按 villainEq 等数量划分 → 桶 b 覆盖全局权益分位 [b/NB, (b+1)/NB]，
   * 因此可用「保留区间」精确映射到「桶内该留哪些组合」：
   *   E_call  = 下注范围 = 高权益价值牌(top betValueFrac) + 低权益诈唬牌(bottom betBluffFrac_跨街衰减)
   *   E_raise = 被跟注范围 = cbet 价值子集内的更强子集(top contTopFrac = betValueFrac × continueValueFrac)，
   *             而非 V1.16 的「全范围 top callContinueFrac」——这样「翻后弃牌率」与「被跟注强度」彻底解耦。
   * 跨街：诈唬占比逐街 ×streetBluffDecay、继续范围逐街 ×streetNarrowPerBet → 范围逐步收窄且更极化。
   * 弃牌率由 postflopContinueFrac 单独决定（不在权益矩阵里，而在 focusStrategy/节点锁定里）。
   * E_call ≥ E_raise 恒成立（加采样噪声钳制），这就是「诈唬捕捉价值」的数学表达。 */
  const rangeCondRaw = rangeConditionParams(req.mode, req.archetype, req.intensity);
  const rangeCond = streetAdjustedRangeCondition(rangeCondRaw, board.length);
  ctx.rangeCondition = rangeCond;
  /* V1.22-②③：把 Hero 范围透给 focusStrategy ——
   * 价格闸门必须用「对手对 Hero 范围」的权益（对手不知道 Hero 的牌），
   * 不能用「对手对 Hero 这手牌」的先知视角权益。详见 focusStrategy 内的说明。 */
  ctx.heroCombosForFocus = heroCombos;
  /* V1.22-⑥：价格闸门的权益基准改用「对手眼中的 Hero 范围」（按翻前应对档收窄）。
   * 对手只知道 Hero 跟了 3bet，不知道这是位置预设的开池范围 —— 用开池范围算会把
   * 对手所有组合的权益系统性抬高，弃牌率接近 0，Hero 的大尺度加注 EV 被虚抬。 */
  let heroGateCombos = null;
  if (req.heroGateRange) {
    const gc = matrixToCombos(req.heroGateRange, blockedShared, 0.02, 260);
    if (gc.length) heroGateCombos = gc;
  }
  ctx.heroGateCombos = heroGateCombos;
  if (board.length > 0) {
    const eqOf = new Map();
    villainCombos.forEach((c, i) => eqOf.set(c, villainEq[i]));
    const byEq = (x, y) => (eqOf.get(x) ?? 0.5) - (eqOf.get(y) ?? 0.5);
    const intervalsCall = [[0, rangeCond.betBluffFrac], [1 - rangeCond.betValueFrac, 1]];
    const intervalsRaise = [[1 - rangeCond.contTopFrac, 1]];
    const provider = intervals => (bucket, fullList) => {
      const sorted = fullList.slice().sort(byEq);
      const lo = bucket / N_BUCKETS, hi = (bucket + 1) / N_BUCKETS, m = sorted.length;
      const keep = sorted.filter((_, k) => {
        const frac = lo + (hi - lo) * (k + 0.5) / m;
        return intervals.some(([a, b]) => frac >= a - 1e-9 && frac < b);
      });
      return keep.length ? keep : fullList; // 空子集回退全量，避免除零/偏差
    };
    // V1.16：新增矩阵用独立 rng，避免消耗主求解采样序列导致既有局面收敛判定漂移。
    const subRng = mulberry32(hashSeed('cond|' + seed));
    const subE = intervals => buildEquityMatrix(heroCombos, villainCombos, hb, vb, board, N_BUCKETS, 80, subRng, { subsetForBucket: provider(intervals) });
    ctx.E_call = subE(intervalsCall);
    ctx.E_raise = subE(intervalsRaise);
    for (let a = 0; a < N_BUCKETS; a++) for (let b = 0; b < N_BUCKETS; b++) {
      ctx.E_raise[a][b] = Math.max(ctx.E_raise[a][b], ctx.E_call[a][b] - 0.02);
    }
    /* 隐含赔率（V1.40 修正量纲）：
     * 隐含赔率是「额外能赢多少」，其**价值上限是底池**，不是有效后手。
     * 旧口径 `implied = 提升空间 × 有效后手 × 实现系数` 会放大数十倍
     * （本手有效后手 278 BB → 隐含赔率 2.73 BB，而权益收益本身仅 0.68 BB）。
     * 改为按底池缩放：隐含赔率与底池同量级，才符合「赢不到超过底池的钱」。 */
    // 仅 Hero call 路径计入「后续街击中提升牌」的期望收益；河牌为 0。
    // improve[b] = max(0, 0.55 - 桶均权益)：边缘牌提升空间大，坚果/垃圾牌提升小。
    // realization：IP 0.35 / OOP 0.20；深码(≥150BB)再 ×0.7（隐含赔率更难兑现）。
    ctx.implied = new Float64Array(N_BUCKETS);
    if (board.length < 5) {
      const bEq = new Float64Array(N_BUCKETS), bCnt = new Float64Array(N_BUCKETS);
      heroCombos.forEach((c, i) => { bEq[hb.bucketOf[i]] += heroEq[i]; bCnt[hb.bucketOf[i]]++; });
      const realization = (req.heroOOP ? 0.20 : 0.35) * ((Number(req.stack) || 0) >= 150 ? 0.7 : 1);
      const potBase = Math.max(1, Number(req.pot) || 0);
      for (let b = 0; b < N_BUCKETS; b++) {
        const eq = bCnt[b] ? bEq[b] / bCnt[b] : 0.5;
        ctx.implied[b] = Math.max(0, 0.55 - eq) * potBase * realization;
      }
    }
  }
  const pH = new Float64Array(N_BUCKETS), pV = new Float64Array(N_BUCKETS);
  heroCombos.forEach((_, i) => { pH[hb.bucketOf[i]] += 1; });
  villainCombos.forEach((_, i) => { pV[vb.bucketOf[i]] += 1; });
  for (let b = 0; b < N_BUCKETS; b++) { pH[b] /= heroCombos.length; pV[b] /= villainCombos.length; }
  ctx.pH = pH; ctx.pV = pV;

  onProgress(0.18, '求解均衡策略', { iterations: 0, exploitabilityMbb: null, targetMbb: conv.targetMbb, converged: false });
  const gtoRun = runCFR(ctx, root, (p, l, info) => onProgress(0.18 + p * 0.62, l, info), 'gto', conv);
  const itersRun = gtoRun.iterations;

  const rootActs = actionList(root, ctx);
  const avgHero = (state, bucket, acts, c) => avgStrat(c.nodes.get(state.key), 'hero', bucket, acts.length);
  const avgVillain = (state, bucket, acts, c) => avgStrat(c.nodes.get(state.key), 'villain', bucket, acts.length);
  const eqEV = dealLoop(ctx, root, (bh, bv, pD) => evaluate(root, bh, bv, pD, ctx, { heroStrat: avgHero, villainStrat: avgVillain }));
  const brHero = heroBRValue(root, ctx, avgVillain);
  const brVillain = villainBRValue(root, ctx, avgHero);
  const gainH = Math.max(0, brHero - eqEV), gainV = Math.max(0, eqEV - brVillain);
  // 以 CFR 过程中最后一次 NashConv 测量为准（达标提前停止时与最终策略一致），避免口径漂移
  const exploitabilityMbb = gtoRun.exploitabilityMbb != null
    ? gtoRun.exploitabilityMbb : Math.max(0, Math.round((gainH + gainV) * 1000 * 10) / 10);

  const rootNode = ctx.nodes.get('');
  const gtoFreq = new Array(rootActs.length).fill(0);
  for (let b = 0; b < N_BUCKETS; b++) {
    const s = avgStrat(rootNode, 'hero', b, rootActs.length);
    for (let a = 0; a < rootActs.length; a++) gtoFreq[a] += pH[b] * s[a];
  }
  const gtoFreqRounded = roundedFreqs(gtoFreq);
  const gtoEV = rootActs.map((_, idx) => dealLoop(ctx, root, (bh, bv, pD) => evaluate(root, bh, bv, pD, ctx, { rootIdx: idx, heroStrat: avgHero, villainStrat: avgVillain })));
  const bestEV = Math.max(...gtoEV);
  const userIdx = matchUserAction(rootActs, req.userAction);
  const evLossBB = userIdx >= 0 ? Math.max(0, Math.round((bestEV - gtoEV[userIdx]) * 100) / 100) : null;

  // V1.18：focus 先算一次（教学拆解与结果页共用，避免重复高精度采样）
  const focusGto = focusStrategy(req, rootNode, rootActs, heroCombos, hb, heroEq, pH, eqCtx, ctx, gtoEV);
  const lesson = buildRiverLesson(req, heroCombos, villainCombos, villainEq, board,
    ctx.rangeCondition || {}, req.pot, req.facingBet, focusGto);
  const comboStrategyGto = buildComboStrategies(req, heroCombos, rootActs, focusGto, hb, ctx, gtoEV);
  const decisionLessonGto = buildDecisionLesson(req, focusGto, rootActs, gtoEV, lesson, ctx.rangeCondition || {});
  const stratHero = board.length > 0 ? strategyHeatFor(ctx, root, heroCombos, hb, 'hero') : [];

  const base = {
    mode: 'gto', archetype: null, phase, boardCount: board.length,
    quality: conv.quality, targetMbb: conv.targetMbb, converged: gtoRun.converged,
    maxIterations: conv.maxIterations,
    decisionNode: req.decisionNode || (phase === 'preflop' ? 'PREFLOP|HERO' : 'FLOP|HERO'),
    pot: Math.round(req.pot * 10) / 10, stacks: Math.round(req.stack * 10) / 10,
    actions: rootActs.map((a, i) => ({ type: a.type, sizeBB: a.raiseTo != null ? a.raiseTo : (a.amount != null ? a.amount : null), label: a.label, freq: gtoFreqRounded[i], ev: Math.round(gtoEV[i] * 100) / 100 })),
    userAction: req.userAction || null, evLossBB,
    exploitGainBB: null, exploitabilityMbb, iterations: itersRun, iterationsExploit: null, treeSize,
    // V1.27：实际触发的停止条件（nash / iterations / time），供结果页如实标注
    stopReason: gtoRun.stopReason || (gtoRun.converged ? 'nash' : 'iterations'),
    durationMs: Date.now() - t0,
    convergenceNote: phase === 'preflop'
      ? '翻前近似：起手牌范围对抗权益分档（蒙特卡洛补全 5 张公共牌）+ 街内 CFR；未展开翻后博弈树，不等同商业 Solver 的翻前解，仅供范围对抗参考。迭代口径：1 次迭代 = 1 次 CFR 遍历，统计次数 = 实际执行次数'
      : '近似均衡：10 档牌力抽象 + 街内有限博弈树 + CFR 线性平均；摊牌收益按路径条件化（call 面对对手下注范围含诈唬、raise 被跟注面对纯价值范围），call 计入隐含赔率近似。可剥削度按牌力分档先验下的最优应对增益估计，非 PioSolver 级精度。迭代口径：1 次迭代 = 1 次 CFR 遍历，统计次数 = 实际执行次数',
    rangeCondition: ctx.rangeCondition || null,
    impliedMbb: ctx.implied ? Math.round((Array.from(ctx.implied).reduce((a, b) => a + b, 0) / N_BUCKETS) * 1000) / 10 : null,
    ranges: { hero: req.heroRange, villain: villainRange, heroCombos: heroCombos.length, villainCombos: villainCombos.length },
    heatmap: {
      hero: heatFor(ctx, root, heroCombos, hb, villainCombos, vb, 'hero'),
      villain: heatFor(ctx, root, heroCombos, hb, villainCombos, vb, 'villain'),
      // V1.18 策略分区：每格 fold/call/raise 频率 + 主策略/混合标记
      strategy: { hero: stratHero },
      // V1.39：逐花色组合重算的三路频率，供频率详情展示（焦点手牌与 focus 同源）
      comboStrategy: comboStrategyGto
    },
    // V1.18 河牌教学拆解（仅河牌面对下注时非空）
    lesson,
    // V1.39：任何已求解节点都会生成决策教学；河牌拆解作为其 river 子对象保留
    decisionLesson: decisionLessonGto,
    focus: focusGto,
    eqEV: Math.round(eqEV * 100) / 100,
    convergence: {
      equilibriumEV: Math.round(eqEV * 100) / 100,
      heroBestResponseEV: Math.round(brHero * 100) / 100,
      villainBestResponseEV: Math.round(brVillain * 100) / 100,
      gapBB: Math.round((brHero - brVillain) * 100) / 100
    }
  };

  if (req.mode !== 'exploit') return base;

  onProgress(0.83, '节点锁定并求解剥削路线');
  const lockedProvider = (state, bucket, acts, c) => lockedStrategy({ ...ctx, baseNodes: ctx.nodes, locked: true }, state, bucket, acts);
  const exp = makeCtx(req, Math.max(8000, Math.round(itersRun * 0.6)));
  exp.E = ctx.E; exp.E_call = ctx.E_call; exp.E_raise = ctx.E_raise; exp.implied = ctx.implied;
  exp.rangeCondition = ctx.rangeCondition;
  /* V1.22-②：exploit 档必须与 GTO 档用同一套「对手对 Hero 范围」的权益口径，
   * 否则价格闸门会退化回先知视角（对手知道 Hero 的牌），弃牌率虚高、加注 EV 假性转正。 */
  exp.heroCombosForFocus = heroCombos;
  exp.heroGateCombos = ctx.heroGateCombos;
  exp.pH = pH; exp.pV = pV; exp.locked = true; exp.baseNodes = ctx.nodes;
  const expRoot = makeRoot(req);
  const expItersRun = runCFR(exp, expRoot, (p, l, info) => onProgress(0.83 + p * 0.15, l, {
    ...info, exploitabilityMbb, targetMbb: conv.targetMbb, converged: gtoRun.converged
  }), 'exploit').iterations;

  const expHeroStrat = (state, bucket, acts) => avgStrat(exp.nodes.get(state.key), 'hero', bucket, acts.length);
  const gtoVsLocked = dealLoop(ctx, root, (bh, bv, pD) => evaluate(root, bh, bv, pD, ctx, { heroStrat: avgHero, villainStrat: lockedProvider }));
  const expVsLocked = dealLoop(ctx, root, (bh, bv, pD) => evaluate(root, bh, bv, pD, exp, { heroStrat: expHeroStrat, villainStrat: lockedProvider }));
  // 允许负增益：剥削路线劣于 GTO 时必须如实呈现，供 UI 提示「剥削更差」
  const exploitGainBB = Math.round((expVsLocked - gtoVsLocked) * 100) / 100;

  const expRootNode = exp.nodes.get('');
  const brChoice = new Array(rootActs.length).fill(0);
  for (let b = 0; b < N_BUCKETS; b++) {
    const s = avgStrat(expRootNode, 'hero', b, rootActs.length);
    for (let a = 0; a < rootActs.length; a++) brChoice[a] += pH[b] * s[a];
  }
  const expEV = rootActs.map((a, idx) => Math.round(dealLoop(ctx, root, (bh, bv, pD) =>
    evaluate(root, bh, bv, pD, exp, { rootIdx: idx, heroStrat: expHeroStrat, villainStrat: lockedProvider })) * 100) / 100);
  const expFreqRounded = roundedFreqs(brChoice);
  const expBest = Math.max(...expEV);
  const expUserLoss = userIdx >= 0 ? Math.max(0, Math.round((expBest - expEV[userIdx]) * 100) / 100) : null;

  // V1.18：剥削档的策略热力图与教学拆解都对齐剥削结果（对手画像已锁定）
  const expFocus = focusStrategy(req, expRootNode, rootActs, heroCombos, hb, heroEq, pH, eqCtx, exp, expEV);
  const expStratHero = board.length > 0 ? strategyHeatFor(exp, expRoot, heroCombos, hb, 'hero') : [];
  const expLesson = buildRiverLesson(req, heroCombos, villainCombos, villainEq, board,
    ctx.rangeCondition || {}, req.pot, req.facingBet, expFocus);
  const comboStrategyExp = buildComboStrategies(req, heroCombos, rootActs, expFocus, hb, exp, expEV);
  const decisionLessonExp = buildDecisionLesson(req, expFocus, rootActs, expEV, expLesson, ctx.rangeCondition || {});

  return {
    ...base, mode: 'exploit', archetype: req.archetype, intensity: ctx.intensity,
    exploitGainBB, archetypeLabel: (req.archetype || '').toUpperCase(),
    // 剥削路线本身不是均衡，NashConv 无意义；保留 GTO 基线值供 UI 标注「均衡参考可剥削度」
    exploitabilityMbb, nashConvScope: 'gto-reference',
    // 剥削路线也要给出「你的手牌」条件策略，否则结果页仍显示 GTO 档位
    focus: expFocus || base.focus,
    // V1.33：同时保留 GTO 侧的手牌策略与教学拆解 —— 剥削档结果页的「GTO 均衡」标签页
    // 若继续用剥削路线的 focus/lesson，就会出现「GTO 动作列表配剥削频率」的口径串味
    gtoFocus: base.focus,
    gtoLesson: base.lesson,
    gtoDecisionLesson: base.decisionLesson,
    heatmap: {
      ...base.heatmap,
      strategy: { hero: expStratHero, gto: stratHero },
      comboStrategy: comboStrategyExp,
      comboStrategyGto: base.heatmap.comboStrategy
    },
    lesson: expLesson,
    decisionLesson: decisionLessonExp,
    iterationsExploit: expItersRun,
    actions: rootActs.map((a, i) => ({ type: a.type, sizeBB: a.raiseTo != null ? a.raiseTo : (a.amount != null ? a.amount : null), label: a.label, freq: expFreqRounded[i], ev: expEV[i] })),
    evLossBB: expUserLoss,
    gtoActions: base.actions,
    gtoEvLossBB: base.evLossBB,
    lockedInfo: { params: ARCHETYPE_PARAMS[req.archetype] || ARCHETYPE_PARAMS.tag, widthApplied: true, rangeClamped: req.villainRangeLocked === true, widthSource: req.villainRangePreNarrowed === true ? 'action-consistent-absolute' : 'preset-width' },
    durationMs: Date.now() - t0
  };
}
function matchUserAction(acts, user) {
  if (!user) return -1;
  const t = String(user.type || '').toUpperCase();
  let idx = acts.findIndex(a => a.type === t);
  if (idx < 0 && (t === 'RAISE_TO' || t === '3BET' || t === '4BET')) idx = acts.findIndex(a => a.type === 'RAISE' || a.type === 'ALLIN');
  if (idx < 0 && t === 'BET') idx = acts.findIndex(a => a.type === 'ALLIN');
  if (user.amountBB != null && idx >= 0) {
    let best = idx, d = Infinity;
    acts.forEach((a, i) => {
      if (a.type !== acts[idx].type) return;
      // RAISE 的 amount 是加注增量，用户录入的 amountBB 是「加注至」总额 → 用 raiseTo 对齐
      const dd = Math.abs(((a.raiseTo != null ? a.raiseTo : a.amount) || 0) - user.amountBB);
      if (dd < d) { d = dd; best = i; }
    });
    idx = best;
  }
  return idx;
}
/* ---------------- V1.37：转牌专属下注范围（实际成牌 + 听牌） ---------------- */
/**
 * 背景：V1.26 的「按实际成牌牌力条件化」只覆盖河牌（board=5），转牌仍走 V1.22
 * 起手牌强度档位切分（价值 75% + 诈唬 25% 覆盖几乎全部类别），betSet 虚宽到 216 组合，
 * 顶对好踢脚面对 1/3 池被算出 100% 加注。但直接套河牌口径（只认两对+，一对全算过牌）
 * 又走到另一极端（98.5% 弃牌）。转牌需要专属口径：
 *   价值带 = 两对及以上 + 顶对/超对且踢脚 ≥ T（转牌顶对好踢脚可价值下注）
 *   诈唬带 = 同花听 / 双端顺子听（含弱对+强听的半诈唬），按底池赔率配比
 *   中间段 = 弱一对 / 无听高张 → 过牌跟注段，不进入下注范围
 */
function turnDrawStrength(cards) {
  const sc = [0, 0, 0, 0];
  const ranks = new Set();
  for (const c of cards) {
    sc[(c / 13) | 0]++;
    ranks.add((c % 13) + 2);
  }
  if (ranks.has(14)) ranks.add(1);           // A 可作轮子顺子的 1
  let flushDraw = false;
  for (let s = 0; s < 4; s++) if (sc[s] >= 4) flushDraw = true;
  let oesd = false, gutshot = false;
  for (let hi = 5; hi <= 14; hi++) {
    let cnt = 0, miss = -1;
    for (let r = hi - 4; r <= hi; r++) { if (ranks.has(r)) cnt++; else miss = r; }
    if (cnt !== 4) continue;
    if (miss === hi - 4 || miss === hi) oesd = true;
    else gutshot = true;
  }
  if (flushDraw && oesd) return 3;
  if (flushDraw || oesd) return 2;
  return gutshot ? 1 : 0;
}

/**
 * 组合的下注归类：{kind: value|bluff|semi|middle, score, draw}
 *
 * V1.41：**按街区分「价值带」门槛**（同一张牌在不同街的成牌强度差异巨大）：
 *   · 翻牌（3 张牌）：成对/三条都算价值段 —— 3bet 方会用一对 A/K 开 1/3 底池 bet；
 *     只有「不成对的高张」才是诈唬候选。
 *   · 转牌/河牌（4~5 张牌）：成牌更明确，价值段收紧为「两对+/三条」或「顶对且好踢脚」——
 *     河牌一张弱顶对（A5s 配牌面 Ac）不该开 40% 底池大注。
 * @param strictTopPair true = 转牌/河牌口径（要求顶对好踢脚）；false = 翻牌口径（一对即价值）
 */
function turnComboBetClass(c, board, strictTopPair = true) {
  const cards = [...board, c[0], c[1]];
  const score = eval7(cards);
  const cat = Math.floor(score / (15 ** 5));
  if (cat >= 2) return { kind: 'value', score, draw: 0, twoPairOrMore: true };  // 两对及以上
  const k = [];
  let t = score;
  for (let i = 0; i < 6; i++) { k.unshift(t % 15); t = Math.floor(t / 15); }
  // k[0]=成牌类别，k[1]=对子点数（高张时为最大牌），k[2]=最大踢脚
  /* V1.41：**顶对判定必须用玩家手里的牌，不能用 eval7 的 k[2]**。
   * eval7 的 k[2] 是「最大的非对子张」—— 可能是**牌面牌**：
   *   牌面 Kh7s2cTsAc，对手拿 A5s → 实际成「一对 A，踢脚 K（来自牌面）」，
   *   eval7 给 k[1]=14(A), k[2]=13(K) → 旧判据 k[2]>=10 成立 → 误判成「好踢脚顶对」。
   * 但对手手里只有 A5s，踢脚是 5 —— 这种「顶对但踢脚是牌面牌」的组合
   * 在 GTO 上属于 fold / 小注档，**不会**在河牌开 40% 底池大注。
   * 修正：顶对 = 玩家手里的对子牌点数 == 牌面顶牌点数；
   *       踢脚取**玩家手里另一张牌**的点数；好踢脚要求 ≥ T(1-based 10)。 */
  const boardTop = Math.max(...board.map(x => (x % 13) + 2));      // 1-based：A=14
  /* 顶对/超对判定（V1.41 统一口径）：
   *   **玩家手里的对子牌**点数 vs 牌面顶牌点数；
   *   踢脚取**玩家手里另一张牌**（不是 eval7 的 k[2] —— 那是「最大的非对子张」，
   *   可能是牌面牌，如 A5s 在 Kh 牌面会被算成「一对 A + K 踢脚」而误判为好踢脚）。
   *
   * 关键：只有「手里的对子牌 == 牌面顶牌点数」才是**顶对**；
   * 「手里的对子牌 > 牌面顶牌」是**超对**（如 AKs 在 7s2c3d 牌面 → 一对 A 是超对）。
   * 「手里的对子牌 < 牌面顶牌」只是普通一对（如 QAo 在 Kh 牌面 → 一对 Q，不是顶对）。
   *
   *   例：牌面 Kh7s2cTsAc，对手拿 A5s → 手里的 A 与牌面 Ac 配对 → 顶对 A，
   *       但踢脚是 5（自己手里）→ 弱顶对 → GTO 上 fold/小注档，不开 40% 大注。
   *   例：牌面 3d7h9h4s（无 A/K/Q），对手拿 AA → 一对 A（不是顶对），
   *       它是 5bet 方最强的牌，开大注合理 → 应算价值带。
   */
  if (cat === 1 && !strictTopPair) {
    /* 翻牌口径（宽松）：**超对 / 顶对好踢脚 / 两对以上**才算价值段；
     * 普通一对（QQ/JJ 在 Kh 牌面上）只是「一对」，不会被 3bet 方用来开 1/3 底池 bet。
     * 注意「超对」= 手里对子点数 > 牌面顶牌点数（如 AA 在 Kh 牌面）。 */
    const myPair = (c[0] % 13) + 2, myOther = (c[1] % 13) + 2;
    const isPocket = myPair === myOther;
    if (isPocket) {
      if (myPair > boardTop) return { kind: 'value', score, draw: 0 };          // 超对
      if (myPair === boardTop && myOther >= 10) return { kind: 'value', score, draw: 0 }; // 顶对好踢脚
      /* 翻牌口径补充「薄价值」档：GTO 上 3bet 方翻牌 bet 的范围比河牌宽得多 ——
       * 除两对/三条/超对/顶对外，还会用部分**中对子**做薄价值（频率低）。
       * 这些牌既不是顶对也不是听牌 → 归入 'thin'（薄价值），参与价值带但权重最低。 */
      return { kind: 'thin', score, draw: 0 };
    }
    const boardRanks = board.map(x => (x % 13) + 2);
    const pairedWith = [myPair, myOther].find(r => boardRanks.includes(r));
    if (pairedWith != null) {
      if (pairedWith > boardTop) return { kind: 'value', score, draw: 0 };        // 超对（如 AKs 在低牌面）
      if (pairedWith === boardTop) {                                             // 顶对
        /* 踢脚 = 手里**另一张**牌（不是配对的那张） */
        const kicker = myPair === pairedWith ? myOther : myPair;
        if (kicker >= 10) return { kind: 'value', score, draw: 0 };              // 顶对 + 好踢脚
      }
    }
    /* 手里不成对（两张不同点数）→ 在这张牌面是普通高张或已配对的一对，
     * 归入 'middle'（不进价值带）。 */
    return { kind: 'middle', score, draw: 0 };
  }
  if (cat === 1) {
    const myPair = (c[0] % 13) + 2, myOther = (c[1] % 13) + 2;
    const pairRank = Math.max(myPair, myOther);
    const myKicker = Math.min(myPair, myOther);
    /* 手里是否成对（两张同点数）→ 是则对子点数就是该点数 */
    const isPocket = myPair === myOther;
    if (!isPocket) {
      /* 非口袋对：成的一对来自「手里一张 + 牌面一张」→ 对子点数 = 手里与牌面配对的那张 */
      const boardRanks = board.map(x => (x % 13) + 2);
      const pairedWith = [myPair, myOther].find(r => boardRanks.includes(r));
      if (pairedWith != null) {
        /* 顶对：配对点数 == 牌面顶牌 */
        if (pairedWith === boardTop) {
          const kicker = myPair === pairedWith ? myOther : myPair;
          if (kicker >= 10) return { kind: 'value', score, draw: 0 };   // 顶对 + 好踢脚
        }
        /* 超对：手里有一张比牌面顶牌大，且它与牌面配对 → 实际是「超对」 */
        if (pairedWith > boardTop) return { kind: 'value', score, draw: 0 };
      }
    } else {
      /* 口袋对：AA/KK/QQ… */
      if (pairRank > boardTop) return { kind: 'value', score, draw: 0 };    // 超对
      if (pairRank === boardTop && myKicker >= 10) return { kind: 'value', score, draw: 0 }; // 顶对
    }
  }
  const draw = turnDrawStrength(cards);
  if (draw >= 2) return { kind: 'bluff', score, draw };            // 同花听 / 双端顺子听
  if (draw === 1 && cat === 0) return { kind: 'semi', score, draw };
  return { kind: 'middle', score, draw };
}

/** 计算转牌下注范围；无可识别价值带时返回 null（调用方回退 V1.22 类别口径） */
function turnBetProfile(vc, board, facing, pot) {
  /* 翻牌用宽松口径（一对即价值），转牌/河牌用严格口径（顶对+好踢脚） */
  const strict = board.length >= 4;
  const streetName = board.length >= 5 ? '河牌' : (board.length === 4 ? '转牌' : '翻牌');
  const prof = vc.map(c => ({ c, ...turnComboBetClass(c, board, strict) }));
  let valueCombos = prof.filter(p => p.kind === 'value').map(p => p.c);
  /* V1.41：**没有「顶对好踢脚」时回退到「两对及以上」**，而不是返回 null。
   * 旧口径返回 null → betSet 落空 → 求解器拿不到下注范围（深码 QQ 面对 212 大注
   * 那类「对手只有中强牌」的场景会整段崩掉）。
   * 物理：顶对判定是「严格价值带」；若该牌面没有一手够格的顶对，
   * 那两对/三条仍是明确的价值牌，应作为价值带继续用。 */
  if (!valueCombos.length) {
    valueCombos = prof.filter(p => p.twoPairOrMore).map(p => p.c);
  }
  if (!valueCombos.length) return null;
  /* V1.41：诈唬带只取**有听牌**的牌（bluff=强听牌 / semi=弱听牌）。
   * 不取 middle（无听牌的普通高张）—— 物理上，无听牌的高张不会在 33%+ 底池
   * 开大注（纯送钱）。旧口径的「按牌力档位切分」会把这类牌按「最弱」塞进诈唬带，
   * 造成它们出现在 betSet 里 → 拉高 Hero 权益（V1.40 的 AKs 被当价值带，
   * 修正后又被当诈唬带，两次都错）。 */
  /* 薄价值（翻牌口径的中对子）并入价值带 —— 它们开火的频率低，但不是诈唬。 */
  const thinCombos = prof.filter(p => p.kind === 'thin').map(p => p.c);
  valueCombos = valueCombos.concat(thinCombos);
  /* 诈唬带 = **所有有听牌的牌**（bluff=同花听/双端顺子听，semi=卡顺听），
   * 按听牌强度降序取。V1.41 修正：旧实现只取 kind==='bluff'，
   * semi（卡顺听）被整体排除 → 卡顺听牌（如 JTs 在三连张牌面）
   * 既不进价值带也不进诈唬带，直接从 betSet 消失。 */
  let bluffPool = prof.filter(p => p.kind === 'bluff' || p.kind === 'semi');
  bluffPool.sort((a, b) => b.draw - a.draw || b.score - a.score);
  const bluffRatio = clamp(facing / Math.max(1e-6, pot + facing), 0, 0.45);
  const nBluff = Math.min(bluffPool.length,
    Math.max(1, Math.round(valueCombos.length * bluffRatio / Math.max(1e-6, 1 - bluffRatio))));
  const keys = new Set();
  for (const c of valueCombos) keys.add(c[0] * 1000 + c[1]);
  const bluffList = bluffPool.slice(0, nBluff).map(p => p.c);
  for (const c of bluffList) keys.add(c[0] * 1000 + c[1]);
  const betSet = vc.filter(c => keys.has(c[0] * 1000 + c[1]))
    .sort((a, b) => eval7([...board, b[0], b[1]]) - eval7([...board, a[0], a[1]]));
  /* 价值带与诈唬带去重：同一组合可能同时满足两档（如 cat=0 的听牌在旧口径下
   * 也可能被划进价值带）→ 展示时以「先入价值带」为准，诈唬带剔除重叠。
   * （V1.32 只做了单向过滤，这里补齐另一侧，避免教学卡出现同一组合两处。） */
  const valKeys2 = new Set(valueCombos.map(c => c[0] * 1000 + c[1]));
  const bluffListDedup = bluffList.filter(c => !valKeys2.has(c[0] * 1000 + c[1]));
  return {
    betSet, betValueList: valueCombos, betBluffList: bluffListDedup,
    betRule: `${streetName}两对+/顶对好踢脚为价值带 + 同花/顺子听牌按底池赔率配比当诈唬带`
  };
}

function focusStrategy(req, rootNode, acts, combos, hb, eq, pH, eqCtx, ctx, rangeEv = []) {
  const hc = req.heroCards || [];
  if (hc.length !== 2) return null;
  const target = combos.findIndex(c => c[0] === hc[0] && c[1] === hc[1]);
  let b;
  if (target >= 0) b = hb.bucketOf[target];
  else {
    const avg = eq.reduce((a, x) => a + x, 0) / Math.max(1, eq.length);
    b = clamp(Math.floor(avg * N_BUCKETS), 0, N_BUCKETS - 1);
  }
  const s = avgStrat(rootNode, 'hero', b, acts.length);
  let sr = roundedFreqs(Array.from(s));
  // V1.15：focus 手牌的权益单独用高精度采样重算（独立 rng，不污染主流，结论可复现）。
  // 全范围的桶权益仍用主采样值，保证策略频率与分桶口径一致。
  let eqFocus = (eq[target >= 0 ? target : 0] || 0.5);
  if (target >= 0 && eqCtx && eqCtx.villainCombos && eqCtx.villainCombos.length && eqCtx.samples > 0) {
    const r2 = mulberry32(hashSeed('focus|' + JSON.stringify(eqCtx.key || '')));
    eqFocus = comboEquityVsRange([hc[0], hc[1]], eqCtx.villainCombos, eqCtx.board || [], eqCtx.samples, r2);
  }

  /* V1.16 手牌级条件收益重算（关键）：
   * 桶策略把「K4 顶对弱踢脚」和「AK/KK 强牌」混在同一权益桶，都会 raise。
   * 但对具体手牌，call 面对对手「下注范围」(含诈唬)、raise 被跟注面对「纯价值范围」，
   * 二者权益天差地别。这里用手牌级条件权益重估各动作的收益，覆盖桶策略。
   * 仅在翻后 + 面对下注 + 有三套矩阵时启用，翻前维持原桶策略不变。 */
  let conditional = null;
  let evs = null;
  /* V1.39：把「每个加注尺度下的对手跟注/弃牌/再加注集合」留在结果里。
   * 频率详情要按花色逐组合重算时，必须复用同一套响应结构，否则同一种类别的不同花色
   * 仍会共用桶级平均。这里只记录结构，不改变 focus 本身的求解口径。 */
  const responsesByAction = {};
  const rc = ctx && ctx.rangeCondition;
  /* V1.44.4：不再限制 facingBet > 0 —— 翻后无人下注节点（Hero 先行动：过牌 vs 下注，
   * OOP 3bet 底池的典型形态）同样需要手牌级条件策略；旧口径直接跳过 → focus 退化成
   * 10 档桶策略，练习范围表只能拿热力图桶级平均（同一桶多手牌显示完全相同频率）。 */
  if (rc && ctx.E_call && ctx.E_raise && target >= 0 && (req.board || []).length > 0) {
    const board = req.board || [];
    const facing = Math.min(Math.max(0, Number(req.facingBet) || 0), req.stack || Infinity);
    const pot = req.pot;
    // 范围条件化参数：call 用下注范围(价值+诈唬)，raise 被跟注用「实际会跟注」的子集
    const vc = eqCtx.villainCombos;
    /* V1.22：价值带/诈唬带改「类别级 + 绝对强度」切分
     *  旧实现两处错误：
     *   ① 用 comboEquityVsRange(c, combos, ...) 计算「对手对 Hero 范围的权益」来排序，
     *      但 c 是 3 元素数组 [牌,牌,权重] → 权重被当成牌塞进 eval7，权益全面失真；
     *   ② 「相对 Hero 的强弱」被误当「绝对强弱」，且按组合数切分会切在类别中间（任意截断）。
     *  新口径：按 rankStrength 排「绝对强度」，再按「类别」成带切分：
     *   价值带 = 最强的 nValCls 个类别；诈唬带 = 最弱的 nBluffCls 个类别；中间段 = 不下注的手。
     *   类别级切分保证不会出现「半个 QQ 类别」这种任意截断。
     */
    /* V1.26：河牌「按实际成牌牌力」条件化对手下注范围。
     *  V1.22 的类别级切分用 comboStrength（起手牌强弱）在河牌上严重错位：
     *    牌面 As5c7s3sKd，起手牌 53 是两对、起手牌 AK 只是一对 A；
     *    且 GTO 的 betValueFrac(0.75)+betBluffFrac(0.25)=1 让两带覆盖全部起手牌类别，
     *    betSet 退化为对手全范围 → AJ 顶对 eqCall 被高估到 83.9%，
     *    推出「全下 54.7% / 跟注 0%」的反常识结论。
     *  物理口径（仅河牌 + GTO + 对手未加注的全范围时启用）：
     *    价值带 = 两对及以上（eval7 实际成牌类别 ≥ 2）；
     *    诈唬带 = 最弱高张，按底池赔率 bluff/(value+bluff)=facing/(pot+facing) 配比；
     *    中间段（一对，含弱 A）视为过牌/跟注段，不进入下注范围。
     *  剥削模式与「对手已加注的收窄范围」保留 V1.22 画像口径（其价值/诈唬系数显式 <1，
     *  且其窄范围已含位置/加注档信息，无需按牌力二次收窄）。
     */
    const catOf = c => Math.floor(eval7([...board, c[0], c[1]]) / (15 ** 5));
    /* V1.29：判据细化 —— 区分「翻前加注方的窄范围」与「冷跟注的防守范围」。
     *  V1.26 用 villainRangePreNarrowed / rangeWidthInfo 一律跳过条件化，
     *  但冷跟注范围是**翻前防守范围**（如 CO 冷跟注 BTN open 约 11%），
     *  对手翻后不可能用全部 11% 连开三枪；若直接当下注范围，AJ 顶对权益会被抬到 72.8%
     *  → 再次推出「全下」。因此冷跟注必须按翻后实际牌力条件化。
     *  只有「翻前加注档位收窄的窄范围」（3bet/4bet/5bet，本身已含强度信息）才跳过。
     */
    const widthKind = req.rangeWidthInfo && req.rangeWidthInfo.kind ? String(req.rangeWidthInfo.kind) : '';
    /* V1.37：冷跟注 与 「开池→跟 3bet」都是翻前**防守**范围。它们虽被派生收窄，
     * 但不含「翻前加注档位的强度信息」——对手翻后仍须按实际牌力选下注牌，
     * 否则整段防守范围会被当成下注范围，顶对权益虚高。只有进攻方（3bet/4bet/5bet）
     * 的窄范围才跳过翻后条件化。 */
    /* V1.41：新增的「跟 4bet/5bet/6bet 防守线」也是**防守范围** ——
     * 对手开池后面对更高加注只跟注，其范围是「翻前防守范围」，
     * 翻后仍须按实际牌力选下注牌，不能整段当下注范围用。 */
    const isDefensive = widthKind === 'coldcall' || widthKind === 'call3bet' || widthKind === 'callhigher';
    const narrowedByRaise = (req.villainRangePreNarrowed || !!req.rangeWidthInfo) && !isDefensive;
    /* V1.41：「范围已锁定」仍阻断翻后条件化（V1.37 语义不变）——
     * 但**河牌/转牌的下注范围切分**改为独立于该开关：下注范围由牌面成牌决定，
     * 与「对手范围是否已锁定」是两件事。
     * （V1.40 的问题：76s/65s/K4s/A5s 这些不成顺子的一对牌被划进价值带。） */
    const rangeLockedForPostflop = !!req.villainRangeLocked && !isDefensive;
    const gtoPostflop = String(req.mode || 'gto').toLowerCase() !== 'exploit';
    const riverFullRange = board.length >= 5 && !rangeLockedForPostflop
      && !narrowedByRaise && gtoPostflop;
    /* V1.41：**按成牌切分 betSet 对进攻方同样必要** ——
     * 3bet/4bet 方在河牌开的下注范围同样取决于牌面成牌，
     * 不能整段用「翻前窄范围」当前置下注范围（旧口径把 76s/65s 这类
     * 在 A-K-T 河牌不成顺子的一对牌划进价值带）。
     * narrowedByRaise 保留它对「权益基准」的作用（不退回全范围权益），
     * 但不再阻止 betSet 的成牌条件化。 */
    const turnBet = board.length === 4 && gtoPostflop
      ? turnBetProfile(vc, board, facing, pot) : null;
    /* V1.41：翻牌同样按**实际成牌**切分价值/诈唬带。
     * 旧口径（按牌力档位切分）会把 98s / A5s 这类**高张**放进「价值带」——
     * 它们在翻牌既不成对也没听牌，3bet 方不会用它们开 1/3 底池的 bet。 */
    const flopBet = board.length === 3 && gtoPostflop
      ? turnBetProfile(vc, board, facing, pot) : null;
    /* V1.41：河牌也按**实际成牌**切分价值带/诈唬带。
     * 旧实现河牌只在「全范围」路径（riverFullRange）下按成牌切分；
     * 窄范围路径（narrowedByRaise，即对手翻前有加注 → 范围已很窄）走
     * 「按牌力档位切分」的兜底 —— 结果在这张 A-K-T 河牌上把
     * 76s / 65s / K4s / A5s 这些**不成顺子的一对牌**划进了「价值带」，
     * 而它们其实是标准的 blocker 诈唬。 */
    const riverBet = board.length >= 5 && gtoPostflop
      ? turnBetProfile(vc, board, facing, pot) : null;
    let betSet, betValueList = [], betBluffList = [], betRule = '';
    /* V1.41：**成牌切分路径优先于「全范围路径」** ——
     * riverFullRange（V1.26 原口径：两对及以上为价值带 + 最弱高张当诈唬）
     * 对**冷跟注/跟3bet 防守方**会给出错误构成：
     *   冷跟注方范围宽 → 「最弱高张」里混进大量垃圾牌当诈唬，
     *   而真正的价值牌（一对 A/K）反而落进诈唬带 → 价值/诈唬完全颠倒。
     * 河牌/转牌/翻牌的 betSet 一律按**该街实际成牌**切分。 */
    if (flopBet) {
      betSet = flopBet.betSet;
      betValueList = flopBet.betValueList;
      betBluffList = flopBet.betBluffList;
      betRule = flopBet.betRule;   // 街别已在 turnBetProfile 内部标注
    } else if (turnBet) {
      betSet = turnBet.betSet;
      betValueList = turnBet.betValueList;
      betBluffList = turnBet.betBluffList;
      betRule = turnBet.betRule;
    } else if (riverBet) {
      betSet = riverBet.betSet;
      betValueList = riverBet.betValueList;
      betBluffList = riverBet.betBluffList;
      betRule = riverBet.betRule;   // 街别已在 turnBetProfile 内部标注
    } else if (riverFullRange) {   // 全范围路径（V1.26 原口径）作为兜底
      const valueCombos = vc.filter(c => catOf(c) >= 2);
      const bluffPool = vc.filter(c => catOf(c) === 0)
        .sort((a, b) => eval7([...board, a[0], a[1]]) - eval7([...board, b[0], b[1]]));
      const bluffRatio = clamp(facing / Math.max(1e-6, pot + facing), 0, 0.45);
      const nBluff = valueCombos.length
        ? Math.max(1, Math.round(valueCombos.length * bluffRatio / Math.max(1e-6, 1 - bluffRatio))) : 0;
      const keys = new Set();
      for (const c of valueCombos) keys.add(c[0] * 1000 + c[1]);
      for (const c of bluffPool.slice(0, nBluff)) keys.add(c[0] * 1000 + c[1]);
      betSet = vc.filter(c => keys.has(c[0] * 1000 + c[1]))
        .sort((a, b) => eval7([...board, b[0], b[1]]) - eval7([...board, a[0], a[1]]));
      // V1.32：把「真货带 / 假货带」显式带出去，供教学卡展示求解器真正使用的下注范围
      betValueList = valueCombos.slice();
      betBluffList = bluffPool.slice(0, nBluff);
      betRule = '两对及以上为价值带 + 最弱高张按底池赔率配比当诈唬';
    } else {
      const clsMap = new Map();
      for (const c of vc) {
        const cls = comboClass(c[0], c[1]);
        const key = cls[0] + '-' + cls[1];
        let g = clsMap.get(key);
        if (!g) { g = { key, cls, s: comboStrength(c[0], c[1]), combos: [] }; clsMap.set(key, g); }
        g.combos.push(c);
      }
      const clsList = [...clsMap.values()].sort((a, b) => b.s - a.s);
      /* V1.41：**按组合数比例切分价值带/诈唬带**，而非按**类别数**比例。
       * 旧口径用 `nCls * betValueFrac`（类别数）—— 当对手范围被收窄（如 TAG 画像
       * 只剩 10 来个类别）时，类别数比例与组合数比例严重脱节：
       *   价值带只取 1~2 个类别（可能是 12 组合的大类），
       *   诈唬带却取 1~2 个类别（可能是 4 组合的小类）→ 切出来的 betSet 构成失衡，
       *   权益方向反转（TAG 紧范围反而算出更高权益）。
       * 改为按组合数切分后，窄范围下的构成比例与宽范围一致 → 画像方向恢复正确。 */
      const totalCombos = clsList.reduce((s, g) => s + g.combos.length, 0);
      const nValCombos = Math.max(1, Math.round(totalCombos * rc.betValueFrac));
      const nBluffCombos = Math.max(1, Math.round(totalCombos * rc.betBluffFrac));
      /* 从强到弱累计价值带，直到达到组合数配额 */
      const valGroups = [];
      let valAcc = 0;
      for (const g of clsList) {
        if (valAcc >= nValCombos) break;
        valGroups.push(g); valAcc += g.combos.length;
      }
      /* 从弱到强累计诈唬带（跳过已进价值带的），直到达到组合数配额 */
      const bluffGroups = [];
      let bluffAcc = 0;
      for (let k = clsList.length - 1; k >= 0 && bluffAcc < nBluffCombos; k--) {
        const g = clsList[k];
        if (valGroups.includes(g)) continue;
        bluffGroups.push(g); bluffAcc += g.combos.length;
      }
      const betKeys = new Set();
      for (const g of valGroups) for (const c of g.combos) betKeys.add(c[0] * 1000 + c[1]);
      for (const g of bluffGroups) for (const c of g.combos) betKeys.add(c[0] * 1000 + c[1]);
      betSet = vc.filter(c => betKeys.has(c[0] * 1000 + c[1]))
        .sort((a, b) => comboStrength(b[0], b[1]) - comboStrength(a[0], a[1]));
      // 价值带与诈唬带可能重叠（同一类别既强又弱）→ 诈唬带扣掉重叠部分
      const valKeys = new Set();
      for (const g of valGroups) for (const c of g.combos) valKeys.add(c[0] * 1000 + c[1]);
      betValueList = valGroups.flatMap(g => g.combos);
      betBluffList = bluffGroups.flatMap(g => g.combos).filter(c => !valKeys.has(c[0] * 1000 + c[1]));
      betRule = `按牌力档位切分（价值带 ${Math.round(rc.betValueFrac * 100)}% / 诈唬带 ${Math.round(rc.betBluffFrac * 100)}%，按组合数配比）`;
    }
    /* V1.44.4：对手响应池 —— 面对下注时是「对手下注范围」(betSet)；
     * 无人下注（facing=0，Hero 先行动）时是「对手全范围」(vc)：
     * Hero 下注后，对手用整段范围按底池价格决定跟注 / 加注 / 弃牌。 */
    const respondPool = facing > 0 ? betSet : vc;
    // 继续范围（旧口径兜底，仅当动作集里没有加注/全下时用于汇报 eqCont）
    const nCont = Math.max(1, Math.round(respondPool.length * (rc.contTopFrac || 0.6)));
    const contSet = respondPool.slice(0, nCont);
    const eqCall = respondPool.length ? comboEquityVsRange(hc, respondPool, board, 2048, mulberry32(777)) : eqFocus;
    const eqContLegacy = contSet.length ? comboEquityVsRange(hc, contSet, board, 2048, mulberry32(777)) : eqFocus;

    /* V1.22-②③：对手响应模型（价格驱动 + 风格只调节「临界组合」）
     *
     * 旧口径的两处错误（深码 QQ 面对 212 BB 大注、底池 636 的节点）：
     *   ② 弃牌率 foldP = 1 − postflopContinueFrac 是固定画像值（GTO 0.35），与价格无关。
     *      但该节点对手只需再投 76 赢 1000 底池 → 盈亏平衡权益仅 7.6%，
     *      对手范围内没有任何组合的权益低于 7.6% → 理性弃牌率为 0。
     *      用 0.35 把全下 EV 从 ~252 虚抬到 ~386（+134 BB）。
     *   ③ 「被跟注」权益用 eqCont（对手 top-contTopFrac 最强组合）代表，
     *      但对手跟注门槛只有 7.6%，实际会拿整个范围跟注 → 真实被跟注权益 ≈ 全范围权益。
     *      ②③ 偏差方向相反，必须同时修正，否则会把全下从「不划算」翻转成「划算」。
     *
     * V1.22 新口径（对手面对 Hero 的加注/全下）：
     *   ① 价格闸门：对手需再投 oppToCall 赢 potIfCall → 盈亏平衡权益 needEquity = oppToCall / potIfCall。
     *      对手组合 c 对 Hero 这手牌的权益 ec 分三档：
     *        ec ≥ needEquity × CONFIRM(1.5) → 「明显划算」→ 继续（绝不弃牌，物理封顶）
     *        needEquity ≤ ec < 1.5×needEquity → 「临界」→ 由风格 postflopContinueFrac 决定
     *        ec < needEquity → 「不划算」→ 弃牌（物理下限）
     *   ② 弃牌率 foldP = 1 − 继续组合占比。风格只作用于「临界」组合，
     *      所以价格便宜到荒谬时（深码超额下注）弃牌率被物理压到 0，而不是固定画像值 0.35。
     *   ③ 被跟注范围 respSet = 明显划算 ∪ 风格选中的临界组合，必然是 betSet 的子集，
     *      与 CALL 分支的「对手下注范围」同源 —— 两个分支不再口径打架
     *      （V1.22 初版 TAG 档出现「全下 100%」，正是因为 CALL 用 betSet 权益、
     *       RAISE 用全范围权益，两个分支各算各的）。
     */
    const heroPair = [hc[0], hc[1]];
    /* V1.22-②③ 价格闸门的权益口径（重要，勿退回手牌级）：
     *
     * 初版用「对手组合 c 对 Hero 这手牌」的权益（手牌级）来判定对手是否跟注，
     * 隐含假设「对手知道 Hero 的两张牌」——这是先知视角（clairvoyant），物理上不成立：
     * 对手面对 Hero 的加注时，只知道 Hero 的**范围**，不知道 Hero 拿的是哪张牌。
     *
     * 后果实测（翻牌 K4 vs TAG 剥削档，pot 26.4 / facing 8.8）：
     *   手牌级：对手中位权益仅 14% → 几乎全范围被判「打不过 → 弃牌」→ foldP 高达 0.571
     *           → 加注 EV 转正（+9.93 BB），与 V1.17 契约「TAG 造池不划算」直接冲突。
     *   范围级：对手中位权益 68% → 绝大多数组合的权益高于跟注门槛 → 理性弃牌率骤降
     *           → 加注 EV 恢复为负，与 V1.17 契约一致。
     *
     * 正确口径：对手组合 c 对 **Hero 范围**（heroCombos）的权益 —— 即对手视角的
     * 「我面对的范围有多强」。这与 solver 主体里已有的 villainEq（对手对 Hero 范围权益）同源，
     * 但 focusStrategy 内需按手牌级精度重算（独立 rng，不消耗主流序列）。
     */
    const heroRangeCombos = (ctx && (ctx.heroGateCombos || ctx.heroCombosForFocus)) || null;
    const veqHero = vc.map(c => {
      if (heroRangeCombos && heroRangeCombos.length) {
        // 范围级：对手组合 c 对 Hero 全范围的权益
        return comboEquityVsRange([c[0], c[1]], heroRangeCombos, board, 256, mulberry32(20261120), [heroPair[0], heroPair[1]]);
      }
      // 兜底：无 Hero 范围上下文时才退化到手牌级（仅单点权益）
      return comboEquityVsRange([c[0], c[1]], [[heroPair[0], heroPair[1], 1]], board, 256, mulberry32(20261120), [heroPair[0], heroPair[1]]);
    });
    const eqOf = new Map();
    vc.forEach((c, i) => eqOf.set(c[0] * 1000 + c[1], veqHero[i]));
    const styleContFrac = rc.postflopContinueFrac != null ? rc.postflopContinueFrac
      : (rc.callContinueFrac != null ? rc.callContinueFrac : 0.65);
    const PRICE_CONFIRM = 1.5; // 「明显划算」确认倍数：ec ≥ needEquity × 1.5 视为不会弃
    /* V1.22-⑤：对手「再加注（4bet/5bet）」分支 —— 本轮定位到的第 5 个结构性缺口。
     *
     * 原模型只有「弃牌 / 跟注」两档，把对手的最强牌（AA/KK/AK）当成「愿意跟注 Hero 的加注」，
     * 于是 Hero 用弱牌大幅加注时凭空多出一整条「被最强牌跟注但我仍有 60%+ 权益」的分支，
     * 把加注 EV 顶到虚高。实测（翻牌 K4 / pot 26.4 / facing 8.8 / 后手 91.2）：
     *   · 加注至 44.0 BB（底池的 1.67 倍、48% 后手）EV 被算成 +23.4 BB，成为最优动作；
     *   · 现实里对手的 AA/KK/AK 面对这一加注是 4bet/5bet，Hero 只能弃牌，
     *     这条分支的 EV 是 −44 BB（投入沉没），会直接把大幅加注打成负 EV。
     *
     * 物理判据：对手组合 c 对 Hero **范围**的权益 ec ≥ RR_MONSTER(0.72) 时，
     * 它是「怪物牌」，面对加注选择再加注而不是跟注（再加注能让 Hero 弃牌、拿更大的池）。
     * 该门槛用「对手对 Hero 范围」的权益（范围级，非先知视角），与价格闸门同源。
     * Hero 全下时对手无从再加注 → rrSet 为空。
     */
    const RR_MONSTER = 0.72;
    /** Hero 面对对手再加注时「继续跟注」所需的安全边际（单街模型看不到 5bet 与后续街） */
    const RR_SAFETY = 1.5;
    /** 某个加注/全下金额下，对手的跟注门槛、弃牌率、被跟注权益与再加注分支 */
    const opponentResponse = (invest, isAllIn) => {
      const oppToCall = Math.max(0, invest - facing);
      const potIfCall = pot + invest + oppToCall;
      const needEquity = potIfCall > 0 ? oppToCall / potIfCall : 0;
      const margin = needEquity * PRICE_CONFIRM;
      // Hero 全下 / 对手后手不足 → 对手无法再加注
      const canReRaise = !isAllIn && Number(req.stack) > invest + 0.5;
      const callSet = [], rrSet = [], marginal = [];
      for (const c of respondPool) {
        const ec = eqOf.get(c[0] * 1000 + c[1]);
        if (ec == null) { callSet.push(c); continue; }
        if (ec < needEquity) continue;              // 理性弃牌（物理下限，不入任何继续集合）
        if (canReRaise && ec >= RR_MONSTER) { rrSet.push(c); continue; }  // 怪物牌 → 再加注
        if (ec >= margin) callSet.push(c);          // 明显划算 → 跟注
        else marginal.push(c);                      // 临界 → 风格决定
      }
      // 临界组合按「对 Hero 的权益」降序，风格取前 styleContFrac 继续
      // → TAG 继续人多但范围更弱，LAG 继续人少但更强（V1.17 的解耦语义保留）。
      /* V1.40：临界组的保留比例按**加注尺度**折扣。
       * 物理依据：临界组是「勉强划算」的组合（needEquity ≤ 权益 < needEquity×1.5）。
       * 加注越大，弱牌越没有理由跟 —— 面对 1.67 倍底池的加注，AQo/AJs 这类
       * 弱一对必然弃牌。旧口径一律按 styleContFrac（默认 0.65）保留，
       * 导致「加注几乎不被跟注」→ eqCont 虚高（如顶对 A 对 0.895）→
       * 加注 EV 虚高 → 出现「顶对 A 转牌加注 42%」这类失真结论。
       * 折扣口径：加注占底池的比例越大，临界组保留得越少。 */
      const raiseRatio = pot > 0 ? (invest - facing) / pot : 0;   // 加注额相对底池的比例
      const scaleDisc = raiseRatio >= 1.0 ? 0.15
        : raiseRatio >= 0.75 ? 0.35
          : raiseRatio >= 0.5 ? 0.6
            : raiseRatio >= 0.25 ? 0.85 : 1;
      const marginalKeep = Math.round(marginal.length * styleContFrac * scaleDisc);
      marginal.sort((a, b) => (eqOf.get(b[0] * 1000 + b[1]) || 0) - (eqOf.get(a[0] * 1000 + a[1]) || 0));
      const mKeep = marginalKeep;                       // V1.40：按加注尺度折扣后的保留数
      const keptMarginal = marginal.slice(0, mKeep);
      const droppedMarginal = marginal.length - mKeep;
      const callCombos = callSet.concat(keptMarginal);
      const n = respondPool.length || 1;
      // 弃牌 = 价格不划算的组合 + 临界但风格放弃的组合
      // V1.26 修正：betSet − callCombos − rrSet 已包含被风格放弃的临界组合
      //   (droppedMarginal 是 marginal 的子集，而 callCombos 只含 keptMarginal)，
      //   再加一次 droppedMarginal 会让 foldP+callP+rrP > 1（实测 1.092），
      //   直接虚高加注/全下的弃牌收益分支。
      const foldP = clamp((respondPool.length - callCombos.length - rrSet.length) / n, 0, 1);
      const callP = callCombos.length / n;
      const rrP = rrSet.length / n;
      const eqCont = callCombos.length ? comboEquityVsRange(hc, callCombos, board, 2048, mulberry32(777)) : 0;
      const eqRR = rrSet.length ? comboEquityVsRange(hc, rrSet, board, 2048, mulberry32(778)) : 0;
      const rationalShare = respondPool.length ? (callCombos.length + rrSet.length) / respondPool.length : 0;
      return {
        oppToCall, potIfCall, needEquity, margin, foldP, contFrac: 1 - foldP, callP, rrP,
        respCombos: callCombos.length, eqCont, eqRR, priceContFrac: rationalShare,
        comfortable: callSet.length, marginal: marginal.length, rrCombos: rrSet.length,
        callCombos, rrSet
      };
    };
    const investOf = (a) => (a.raiseTo != null ? a.raiseTo : (a.amount || 0) + facing);
    /* 隐含赔率（V1.40 修正两处缺陷）：
     *
     * ① **量纲错误**：旧口径 implied = 权益提升空间 × 有效后手 × 实现系数。
     *    隐含赔率的价值上限是**底池**（最多赢下这个底池），不是后手。
     *    实测本手有效后手 278 BB → implied 2.73 BB，而权益收益本身仅 0.68 BB，
     *    隐含赔率竟是权益收益的 4 倍 —— 量级失真，直接把 marginal 的 call 推成高频率。
     * ② **重复计入**：eqCall = comboEquityVsRange(..., board, 2048) 在 board<5 时
     *    走蒙特卡洛采样到摊牌（need = 5 - board.length），权益**已经包含**河牌结果。
     *    再叠一层「后续街提升收益」就是重复计算。
     *
     * 修正后口径：
     *  - 基准从「有效后手」改为「底池」（隐含赔率与底池同量级）；
     *  - 隐含赔率只保留 eqCall **未覆盖**的部分 —— 按「河牌改善的期望收益占比」
     *    折算，且显式记录重叠量到 impliedOverlap 供诊断，不再叠加进 CALL EV。
     */
    let implied = ctx.implied ? (ctx.implied[b] || 0) : 0;
    let impliedOverlap = 0;
    /* 隐含赔率只影响 CALL EV；facing=0 节点没有跟注动作，跳过采样 */
    if (facing > 0 && board.length < 5 && board.length > 0) {
      const pool = deckExcluding([...hc, ...board]);
      if (pool.length) {
        const rngImp = mulberry32(hashSeed('implied|' + JSON.stringify(hc) + JSON.stringify(board)));
        let gain = 0, m = 0;
        for (let s = 0; s < 96; s++) {
          const turn = pool[Math.floor(rngImp() * pool.length)];
          const b4 = [...board, turn];
          const eqNow = comboEquityVsRange(hc, betSet.slice(0, 24), board, 32, rngImp);
          const eqNext = comboEquityVsRange(hc, betSet.slice(0, 24), b4, 32, rngImp);
          gain += Math.max(0, eqNext - eqNow); m++;
        }
        const realization = (req.heroOOP ? 0.20 : 0.35) * ((Number(req.stack) || 0) >= 150 ? 0.7 : 1);
        /* 基准：底池（隐含赔率最多赢下底池） */
        const potBase = Math.max(1, pot);
        implied = (gain / Math.max(1, m)) * potBase * realization;
        /* V1.40：eqCall 已按蒙特卡洛采样河牌，其权益本身已包含「河牌改善」的期望。
         * 因此这里**不再把隐含赔率叠加进 CALL EV**（否则是同一份收益算两遍），
         * 只记录重叠量供诊断。 */
        impliedOverlap = implied;
        implied = 0;
      }
    }
    // 加注/全下的三分支记账（V1.22-②③⑤）：拆成 fold / call / rr 三段，便于结果页与自测核对
    const raiseEvParts = (a, ai = null) => {
      const to = investOf(a);
      const invest = to; // Hero 本街总投入（含已投入与跟注段）
      const resp = opponentResponse(invest, a.type === 'ALLIN');
      const foldP = resp.foldP, callP = resp.callP, rrP = resp.rrP;
      // V1.20 记账修正：pot = req.pot 已含对手这手下注额 facing
      //   · 对手弃牌：底池 = pot + (invest - facing)（只加 Hero 本街新投入的那段），
      //     Hero 总投入 = invest → 净收益 = pot - facing
      //     （旧式 potIfFold = pot + invest 假设底池加满 invest，多算了一次 facing，
      //      每遇一次弃牌分支就虚高 facing 的 BB —— V1.40 实测在「底池 39 / 加注至 65」
      //      的节点上虚高 13 BB，直接把加注 EV 顶成正值）
      //   · 对手跟注：对手再补 (invest - facing) → 底池 = pot + invest + (invest - facing)
      //     （旧式 pot + invest*2 多算了一个 facing，虚高被跟注分支）
      const potIfFold = pot + (invest - facing);
      const potIfCall = resp.potIfCall;
      const eqCont = resp.eqCont;
      const foldPart = foldP * (potIfFold - invest);
      const callPart = callP * (eqCont * potIfCall - invest);
      let rrPart = 0, rrDetail = null;
      if (rrP > 0) {
        /* V1.22-⑤ 再加注分支：对手 4bet/5bet，Hero 要么弃牌（投入沉没 → −invest），
         * 要么跟注。跟注是否划算按底池赔率判定：Hero 跟注额 heroCall 进入底池 potFinal，
         * 需要 eqRR × potFinal > heroCall 才继续（等价于 eqRR > heroCall / potFinal）。
         * 另加 1.5 倍安全边际：本模型是单街近似，看不到对手 5bet 与后续街的再施压，
         * 「继续」必须留出额外缓冲，否则会把「被再加注后仍跟注」高估成稳赚。 */
        const oppStack = Number(req.oppStack) > 0 ? Number(req.oppStack) : (Number(req.stack) || Infinity);
        const rrTo = Math.min(2 * invest - facing, Math.max(invest + 0.5, oppStack));
        const villainAdded = Math.max(0, rrTo - facing);
        const heroCall = Math.max(0, rrTo - invest);
        const potFinal = pot + invest + villainAdded + heroCall;
        const needHeroRR = potFinal > 0 ? heroCall / potFinal : 1;
        const evContinue = resp.eqRR * potFinal - rrTo;
        const heroFolds = resp.eqRR < needHeroRR * RR_SAFETY;
        const evRR = heroFolds ? -invest : Math.max(evContinue, -invest);
        rrPart = rrP * evRR;
        rrDetail = { rrTo, villainAdded, heroCall, potFinal, needHeroRR, evContinue, evRR, heroFolds };
      }
      if (ai != null) {
        responsesByAction[ai] = {
          foldP, callP, rrP, invest, potIfCall, potIfFold, needEquity: resp.needEquity,
          callCombos: resp.callCombos.map(c => [c[0], c[1]]),
          rrSet: resp.rrSet.map(c => [c[0], c[1]]),
          rrDetail
        };
      }
      return { ev: foldPart + callPart + rrPart, foldPart, callPart, rrPart, foldP, callP, rrP, invest, potIfCall, rrDetail };
    };
    // 各动作手牌级 EV（BB）
    const evOf = (a, i) => {
      if (a.type === 'FOLD') return 0;
      if (a.type === 'CHECK') return eqCall * pot;
      if (a.type === 'CALL') {
        const amt = a.amount != null ? a.amount : facing;
        return eqCall * (pot + amt) - amt + implied;
      }
      if (a.type === 'RAISE' || a.type === 'BET' || a.type === 'ALLIN') return raiseEvParts(a, i).ev;
      return 0;
    };
    evs = acts.map((a, i) => evOf(a, i));
    const best = evs.reduce((bi, v, i) => v > evs[bi] ? i : bi, 0);
    // 用 softmax 保留一定混合（避免硬切换），温度按 EV 差缩放。
    // V1.20：温度设上限——旧式 temp ∝ EV 差距意味着「差距越大越混」，
    // 而记账修正后 EV 差距普遍变大（例：河牌 call +4.0 vs 全下 −7.6），
    // 会把明显负 EV 的动作也分到两成频率。现在温度封顶 1.5 BB：
    // EV 差距大时按固定不确定性近似，差距小时仍保留混合。
    const maxEv = Math.max(...evs), minEv = Math.min(...evs);
    const temp = Math.min(1.5, Math.max(0.3, (maxEv - minEv) * 0.35));
    const w = evs.map(v => Math.exp((v - maxEv) / temp));
    const wsum = w.reduce((a, x) => a + x, 0);
    sr = roundedFreqs(w.map(x => x / wsum));
    // 诊断：以「EV 最高的加注/全下动作」汇报对手的跟注/弃牌结构（V1.22）
    const raiseDiag = acts.map((a, i) => ({ a, i, ev: evs[i] }))
      .filter(x => x.a.type === 'RAISE' || x.a.type === 'BET' || x.a.type === 'ALLIN')
      .sort((x, y) => y.ev - x.ev)[0];
    const respDiag = raiseDiag ? opponentResponse(investOf(raiseDiag.a), raiseDiag.a.type === 'ALLIN') : null;
    const partsDiag = raiseDiag ? raiseEvParts(raiseDiag.a) : null;
    const eqCont = respDiag ? respDiag.eqCont : eqContLegacy;
    const foldP = respDiag ? respDiag.foldP : (1 - styleContFrac);
    conditional = { eqCall: Math.round(eqCall * 1000) / 1000, eqCont: Math.round(eqCont * 1000) / 1000,
      impliedBB: Math.round(implied * 100) / 100, bestLabel: acts[best].label, evs: evs.map(v => Math.round(v * 100) / 100),
      responsesByAction,
      betCombos: respondPool.length, contCombos: contSet.length,
      /* V1.44.4：对手响应池组合（facing>0 = 下注范围；facing=0 = 对手全范围），
       * 供逐组合策略复用同一套「Hero 过牌 / 下注 → 对手跟/弃/加」结构。 */
      poolCombos: respondPool.map(c => [c[0], c[1]]),
      // V1.32：真实下注范围的真货带 / 假货带（教学卡据此展示，避免与模型脱节）
      betValueList: betValueList.map(c => [c[0], c[1]]),
      betBluffList: betBluffList.map(c => [c[0], c[1]]),
      betRule,
      // V1.17 解耦诊断字段
      foldP: Math.round(foldP * 1000) / 1000,
      contTopFrac: Math.round((rc.contTopFrac || 0) * 1000) / 1000,
      streetSteps: rc.streetSteps || 0, polarization: Math.round((rc.polarization || 0) * 100) / 100,
      // V1.22-②③ 价格诊断字段
      styleContFrac: Math.round(styleContFrac * 1000) / 1000,
      oppNeedEquity: respDiag ? Math.round(respDiag.needEquity * 1000) / 1000 : null,
      oppToCall: respDiag ? Math.round(respDiag.oppToCall * 100) / 100 : null,
      potIfCall: respDiag ? Math.round(respDiag.potIfCall * 100) / 100 : null,
      priceContFrac: respDiag ? Math.round(respDiag.priceContFrac * 1000) / 1000 : null,
      priceMargin: respDiag ? Math.round(respDiag.margin * 1000) / 1000 : null,
      respComfortable: respDiag ? respDiag.comfortable : null,
      respMarginal: respDiag ? respDiag.marginal : null,
      respCombos: respDiag ? respDiag.respCombos : null,
      // V1.22-⑤ 再加注分支诊断
      respCallP: respDiag ? Math.round(respDiag.callP * 1000) / 1000 : null,
      respRrP: respDiag ? Math.round(respDiag.rrP * 1000) / 1000 : null,
      respRrCombos: respDiag ? respDiag.rrCombos : null,
      eqVsReraise: respDiag ? Math.round(respDiag.eqRR * 1000) / 1000 : null,
      rrMonsterThreshold: RR_MONSTER,
      // V1.22-⑤ 三分支记账明细（供结果页与自测核对）
      evParts: partsDiag ? {
        pot: Math.round(pot * 100) / 100,
        invest: Math.round(partsDiag.invest * 100) / 100,
        /* V1.41：补 facing（Hero 已跟注额）—— 弃牌分支净收益 = pot − facing，
         * 自测需要 facing 才能对上账。 */
        facing: Math.round(facing * 100) / 100,
        potIfCall: Math.round(partsDiag.potIfCall * 100) / 100,
        /* V1.40：概率与金额统一到 4 位小数 —— 原先 foldP 3 位 / foldPart 2 位
         * 精度不一致，导致「foldPart == foldP × (pot − facing)」的自测对不上账（差 0.02）。 */
        foldP: Math.round(partsDiag.foldP * 10000) / 10000,
        callP: Math.round(partsDiag.callP * 10000) / 10000,
        rrP: Math.round(partsDiag.rrP * 10000) / 10000,
        foldPart: Math.round(partsDiag.foldPart * 10000) / 10000,
        callPart: Math.round(partsDiag.callPart * 10000) / 10000,
        rrPart: Math.round(partsDiag.rrPart * 10000) / 10000,
        total: Math.round(partsDiag.ev * 100) / 100,
        rrDetail: partsDiag.rrDetail ? {
          rrTo: Math.round(partsDiag.rrDetail.rrTo * 100) / 100,
          heroCall: Math.round(partsDiag.rrDetail.heroCall * 100) / 100,
          potFinal: Math.round(partsDiag.rrDetail.potFinal * 100) / 100,
          needHeroRR: Math.round(partsDiag.rrDetail.needHeroRR * 1000) / 1000,
          heroFolds: partsDiag.rrDetail.heroFolds
        } : null
      } : null };
  }
  const out = { cards: hc.map(cardStr), bucket: b, equityVsVillainRange: Math.round(eqFocus * 1000) / 1000,
    strategy: acts.map((a, i) => ({
      type: a.type, label: a.label, freq: sr[i],
      ev: evs ? Math.round(evs[i] * 100) / 100 : (rangeEv[i] != null ? Math.round(rangeEv[i] * 100) / 100 : null),
      evScope: evs ? 'hand' : 'range'
    })) };
  if (conditional) out.conditional = conditional;
  return out;
}

/* V1.39 逐花色组合策略：频率详情里同一种起手牌不同花色必须分别用该组合的
 * 实际成牌/阻挡重算权益，不能沿用类别桶平均。这里复用 focus.conditional 里
 * 同一套“对手下注范围 / 跟注集合 / 再加注集合”，只把 Hero 两张牌换成当前组合。
 * 口径说明：flop/turn 仍为蒙特卡洛权益（样本数降到 96 以控制全范围重算耗时），river 为穷举。 */
function comboKeyOfCards(a, b) {
  return [cardStr(a), cardStr(b)].sort().join('');
}
function threeWayOfStrategy(strategy, acts) {
  const o = { fold: 0, call: 0, raise: 0 };
  (strategy || []).forEach((s, i) => {
    const t = String((s && s.type) || (acts && acts[i] && acts[i].type) || '').toUpperCase();
    const f = Number(s && s.freq) || 0;
    if (t === 'FOLD') o.fold += f;
    else if (t === 'CALL' || t === 'CHECK') o.call += f;
    else o.raise += f;
  });
  return { fold: Math.round(o.fold * 1000) / 1000, call: Math.round(o.call * 1000) / 1000, raise: Math.round(o.raise * 1000) / 1000 };
}
function buildComboStrategies(req, heroCombos, acts, focus, hb, ctx, rangeEv = []) {
  const board = (req.board || []).slice(0, 5);
  if (!board.length || !focus || !focus.conditional || !Array.isArray(acts) || !acts.length) return null;
  const c = focus.conditional;
  const seen = new Set(), betSet = [];
  /* V1.44.4：逐组合 EV 的「对手响应池」—— 面对下注用下注范围（betValueList + betBluffList）；
   * 无人下注（facing=0，Hero 先行动）用对手全范围 poolCombos：CHECK EV = 对全范围权益 × pot，
   * BET EV = 对手按价格跟/弃/加三分支（responsesByAction 同源）。 */
  const poolSrc = (Number(req.facingBet) || 0) > 0
    ? (c.betValueList || []).concat(c.betBluffList || [])
    : (c.poolCombos || []);
  poolSrc.forEach(x => {
    if (!Array.isArray(x) || x.length < 2) return;
    const k = x[0] * 1000 + x[1];
    if (seen.has(k)) return;
    seen.add(k); betSet.push([x[0], x[1], 1]);
  });
  if (!betSet.length) return null;
  const responses = c.responsesByAction || {};
  const pot = Math.max(0, Number(req.pot) || 0), facing = Math.max(0, Number(req.facingBet) || 0);
  const samples = board.length >= 5 ? 0 : 96;
  /* 频率详情要覆盖整张 Hero 范围，而不是被 380 组合采样上限截掉的那一批。
   * 否则热力图点 K4o 只列出 1 个花色有结果，其余 11 个仍是桶级平均。 */
  const blockedDetail = [...board, ...(req.villainCards || []), ...(req.deadCards || [])];
  /* 热力图 13×13 覆盖所有类别，包括 Hero 范围权重为 0 的格（例如 BTN 开池范围里的 K4o）。
   * 频率详情必须对这些格也能逐花色重算，所以这里用全范围展开，不受 heroRange 过滤。 */
  const fullRange = Array.from({ length: 13 }, () => new Array(13).fill(1));
  const detailCombos = matrixToCombos(fullRange, blockedDetail, 0, 1326);
  const bucketOfKey = new Map();
  heroCombos.forEach((c2, i2) => bucketOfKey.set(c2[0] * 1000 + c2[1], hb ? hb.bucketOf[i2] : 5));
  const out = {};
  detailCombos.forEach(combo => {
    const h = [combo[0], combo[1]];
    const key = comboKeyOfCards(h[0], h[1]);
    const seed = hashSeed('combo|' + key + '|' + board.join(',') + '|' + pot + '|' + facing);
    const eqCall = comboEquityVsRange(h, betSet, board, samples, mulberry32(seed));
    const bucket = bucketOfKey.get(combo[0] * 1000 + combo[1]) ?? 5;
    const implied = ctx && ctx.implied ? (ctx.implied[bucket] || 0) : 0;
    const evs = acts.map((a, i) => {
      if (a.type === 'FOLD') return 0;
      if (a.type === 'CHECK') return eqCall * pot;
      if (a.type === 'CALL') {
        const amt = a.amount != null ? a.amount : facing;
        return eqCall * (pot + amt) - amt + implied;
      }
      if (a.type === 'RAISE' || a.type === 'BET' || a.type === 'ALLIN') {
        const rp = responses[i];
        if (!rp) return Number(rangeEv[i]) || 0;
        const rng = mulberry32(hashSeed('comboResp|' + seed + '|' + i));
        const eqCont = rp.callCombos && rp.callCombos.length
          ? comboEquityVsRange(h, rp.callCombos, board, samples, rng) : 0;
        const eqRR = rp.rrSet && rp.rrSet.length
          ? comboEquityVsRange(h, rp.rrSet, board, samples, rng) : 0;
        const foldPart = rp.foldP * (rp.potIfFold - rp.invest);
        const callPart = rp.callP * (eqCont * rp.potIfCall - rp.invest);
        let rrPart = 0;
        if (rp.rrP > 0 && rp.rrDetail) {
          const d = rp.rrDetail;
          const heroFolds = eqRR < d.needHeroRR * 1.5;
          rrPart = rp.rrP * (heroFolds ? -rp.invest : Math.max(eqRR * d.potFinal - d.rrTo, -rp.invest));
        }
        return foldPart + callPart + rrPart;
      }
      return 0;
    });
    const maxEv = Math.max(...evs), minEv = Math.min(...evs);
    const temp = Math.min(1.5, Math.max(0.3, (maxEv - minEv) * 0.35));
    const w = evs.map(v => Math.exp((v - maxEv) / temp));
    const sum = w.reduce((a, b) => a + b, 0) || 1;
    const freqs = roundedFreqs(w.map(x => x / sum));
    out[key] = {
      actions: acts.map((a, i) => ({ type: a.type, label: a.label, freq: freqs[i] })),
      ...threeWayOfStrategy(acts.map((a, i) => ({ type: a.type, freq: freqs[i] })), acts)
    };
  });
  // 焦点手牌用 focus 的高精度结果覆盖，保证与频率表/热力图焦点格完全一致
  if (focus.cards && focus.cards.length === 2 && Array.isArray(focus.strategy)) {
    const key = [focus.cards[0], focus.cards[1]].sort().join('');
    out[key] = {
      actions: focus.strategy.map((s, i) => ({ type: s.type, label: s.label, freq: s.freq })),
      ...threeWayOfStrategy(focus.strategy, acts)
    };
  }
  return out;
}

/* V1.39 决策教学：任何求解结果都生成，不再限定河牌面对下注。
 * 动作原因全部从本次求解取数（频率取手牌级，EV 在条件化场景取手牌级，
 * 其余场景明确标成「全范围模型 EV」），不写死具体牌或尺度。 */
function buildDecisionLesson(req, focus, acts, rangeEv, river, rc) {
  const TYPE_CN = { FOLD: '弃牌', CHECK: '过牌', CALL: '跟注', BET: '下注', RAISE: '加注', ALLIN: '全下' };
  const pot = Math.max(0, Number(req.pot) || 0), facing = Math.max(0, Number(req.facingBet) || 0);
  const need = facing > 0 ? facing / (pot + facing) : null;
  const eqCall = focus && focus.conditional && focus.conditional.eqCall != null
    ? focus.conditional.eqCall
    : (focus && focus.equityVsVillainRange != null ? focus.equityVsVillainRange : null);
  const fstrat = focus && Array.isArray(focus.strategy) ? focus.strategy : [];
  const rows = (acts || []).map((a, i) => {
    const fs = fstrat[i] || {};
    const freq = Number(fs.freq) || 0;
    const ev = fs.ev != null ? Number(fs.ev) : (rangeEv[i] != null ? Number(rangeEv[i]) : null);
    return {
      i, type: a.type, label: a.label || a.type, size: a.size != null ? a.size : null,
      freq: Math.round(freq * 1000) / 1000, ev: ev != null && Number.isFinite(ev) ? Math.round(ev * 100) / 100 : null,
      evScope: fs.evScope || (fs.ev != null ? 'hand' : 'range')
    };
  });
  const validEv = rows.filter(r => r.ev != null);
  const bestEv = validEv.length ? Math.max(...validEv.map(r => r.ev)) : null;
  const top = rows.slice().sort((a, b) => b.freq - a.freq)[0] || null;
  const p1 = v => (Number(v) * 100).toFixed(1) + '%';
  rows.forEach(row => {
    const t = String(row.type || '').toUpperCase();
    const word = TYPE_CN[t] || row.label;
    const evText = row.ev == null ? '模型未给出该动作 EV' : `${row.evScope === 'hand' ? '手牌级' : '全范围'} EV ${row.ev.toFixed(2)} BB`;
    const gap = row.ev != null && bestEv != null ? Math.max(0, bestEv - row.ev) : null;
    const gapText = gap == null ? ''
      : (gap > 0.005 ? `，比当前最优低 ${gap.toFixed(2)} BB` : '，与当前最优基本持平');
    if (row.freq >= 0.995) {
      row.reason = `${word}是这手牌在当前模型下的主选（${p1(row.freq)}）；${evText}为动作中最高，均衡把全部频率放在这里。`;
    } else if (row.freq > 0) {
      row.reason = `${word}保留 ${p1(row.freq)} 的混合：${evText}${gapText}。保留它可避免范围被单一动作针对，属于均衡里的平衡分支。`;
    } else if (t === 'FOLD') {
      row.reason = `弃牌收益固定为 0 BB；继续打的模型最优为 ${bestEv != null ? bestEv.toFixed(2) + ' BB' : '正收益'}，所以这手牌不分配弃牌频率。`;
    } else if (t === 'CHECK') {
      row.reason = `过牌的${evText}${gapText}：主动下注能把这手牌的价值或施压收益兑现，过牌等于把主动权交回对手，因此均衡给 0%。`;
    } else if (t === 'CALL') {
      const needText = need != null ? `回本线 ${p1(need)}%` : '当前无人下注，无需跟注';
      const eqText = eqCall != null ? `这手牌权益 ${p1(eqCall)}%` : '手牌权益未重算';
      row.reason = `${needText}，${eqText}；${evText}${gapText}，所以跟注不进入这手牌的均衡混合。`;
    } else if (row.size != null && Math.abs(row.size - 0.5) < 1e-6) {
      row.reason = `半池尺度的${evText}${gapText}：在此后手与对手范围下，这个金额既不足以逼出足够弃牌，被跟注时也不够赚，所以均衡给 0%。`;
    } else {
      row.reason = `${word}（${row.label}）的${evText}${gapText}：收益被更好的尺度/动作覆盖，均衡不给它频率。`;
    }
  });
  return {
    phase: req.board && req.board.length ? 'postflop' : 'preflop',
    decisionNode: req.decisionNode || null,
    pot: Math.round(pot * 10) / 10, facing: Math.round(facing * 10) / 10,
    needPct: need != null ? Math.round(need * 1000) / 1000 : null,
    equity: eqCall != null ? Math.round(eqCall * 1000) / 1000 : null,
    bluffCatchOk: need != null && eqCall != null ? eqCall >= need : null,
    topLabel: top ? top.label : null, topFreq: top ? top.freq : null,
    rows, river: river || null,
    note: rc && rc.betRule ? rc.betRule : ''
  };
}

/** 路线预览：在采样 runout 后的下一条街重新快解 */
export function previewCore(req, chosenActionLabel, onProgress = () => {}) {
  const board = (req.board || []).slice(0, 5);
  if (board.length >= 5) return { available: false, reason: '已是河牌，无后续街可预览' };
  const pool = deckExcluding([...board, ...(req.heroCards || []), ...(req.villainCards || [])]);
  if (!pool.length) return { available: false, reason: '无可用的后续公共牌' };
  const rng = mulberry32(hashSeed('preview|' + JSON.stringify(board) + chosenActionLabel));
  // 翻前一次补齐 3 张翻牌；翻后每次补 1 张
  const need = board.length === 0 ? 3 : 1;
  const bag = pool.slice(), drawn = [];
  for (let k = 0; k < need && bag.length; k++) drawn.push(bag.splice(Math.floor(rng() * bag.length), 1)[0]);
  if (drawn.length < need) return { available: false, reason: '无可用的后续公共牌' };
  const newBoard = [...board, ...drawn];
  const extra = (req.sizes || [0.5])[0] * Math.max(1, req.pot) * 2;
  const sub = solveCore({
    ...req, board: newBoard, pot: Math.max(1, req.pot + extra),
    stack: Math.max(1, req.stack - extra / 2), facingBet: 0, oppChecked: true,
    iterations: 30000, preset: 'fast', mode: 'gto', userAction: null,
    decisionNode: (newBoard.length === 3 ? 'FLOP' : newBoard.length === 4 ? 'TURN' : 'RIVER') + '|HERO'
  }, onProgress);
  return {
    available: true, street: newBoard.length === 3 ? 'FLOP' : newBoard.length === 4 ? 'TURN' : 'RIVER',
    newCard: drawn.map(cardStr).join(' '), board: newBoard.map(cardStr),
    actions: sub.actions, exploitabilityMbb: sub.exploitabilityMbb, iterations: sub.iterations
  };
}
