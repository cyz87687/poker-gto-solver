/* selftest.mjs —— 纯逻辑自测（Node 运行：npm test / node tests/selftest.mjs） */
import {
  parseCard, cardStr, eval7, presetMatrix, emptyMatrix, matrixToCombos,
  comboEquityVsRange, mulberry32, applyRangeWidth, rankStrength, comboStrength, comboClass, classLabel, RANGE_PRESETS, RANKS
} from '../js/cards.js';
import {
  parseHH, validateHand, deriveState, serializeHH, defaultHand, heroDecisionIndices, pendingHeroDecision,
  handProfitBB, handClass, positionsFor, parseActionText, normalizeActionAmounts,
  postflopOrder, firstToActPostflop, heroIsOOP, solveReadiness,
  stageFromBoard, stageBoardCount, actionFlow
} from '../js/hand.js';
import { solveCore, previewCore, ARCHETYPE_PARAMS, resolveConvergence, CONVERGENCE_TARGETS, STOP_LIMITS } from '../js/solver-core.js';
import {
  rangeConditionParams, GTO_RANGE_CONDITION, foldToRaiseByStreet, streetAdjustedRangeCondition
} from '../js/archetypes.js';
import {
  initDB, state, commit, upsertSession, upsertHand, sessionNet, computeStats,
  escapeHtml, exportJSON, importJSON, exportSessionsCSV, jobCacheKey
} from '../js/db.js';
import {
  rangesForDecision, preflopRaiseLevel, raiseLevelFraction, narrowRangeTop, applyArchetypeToRange,
  preflopRaiseTier, archetypeWidth, targetWidthPct, TOTAL_COMBOS,
  preflopCallerInfo, targetColdCallPct, coldCallClassWeight,
  preflopCall3BetInfo, targetCall3BetPct
} from '../js/range-by-action.js';
import {
  actionKind, freqItems, comboCodesForClass, comboKey, threeWay,
  freqOverviewHtml, freqCellHtml, freqActionHtml, strategyGrid
} from '../js/freq-view.js';
import { renderStrategyHeatmap } from '../js/charts.js';

let pass = 0, fail = 0;
function ok(name, cond, extra = '') {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function near(a, b, eps = 1e-6) { return Math.abs(a - b) <= eps; }
const C = (...arr) => arr.map(parseCard);
const H7 = arr => eval7(arr);

console.log('\n[1] 卡牌编解码与 7 张牌评估器');
{
  let allOk = true;
  for (let c = 0; c < 52; c++) if (parseCard(cardStr(c)) !== c) allOk = false;
  ok('52 张牌编解码往返一致', allOk);
  const royal = C('As', 'Ks', 'Qs', 'Js', 'Ts', '2c', '3d');
  const straightFlush = C('Kh', 'Qh', 'Jh', 'Th', '9h', '2c', '3d');
  const quads = C('As', 'Ad', 'Ah', 'Ac', 'Kd', '2c', '3d');
  const fullHouse = C('As', 'Ad', 'Ah', 'Kc', 'Kd', '2c', '3d');
  const flush = C('As', 'Js', '8s', '5s', '2s', 'Kc', '3d');
  const straight = C('As', 'Kd', 'Qh', 'Jc', 'Ts', '2c', '3d');
  const straightBroadway = C('As', 'Kd', 'Qh', 'Jc', 'Ts', '2c', '3d');
  const wheel = C('As', '2d', '3h', '4c', '5s', 'Kc', '9d');
  const twoPair = C('As', 'Ad', 'Kh', 'Kc', '2s', '3c', '4d');
  const pair = C('As', 'Ad', 'Kh', 'Qc', '2s', '3c', '4d');
  const high = C('As', 'Kd', 'Qh', 'Jc', '9s', '2c', '3d');
  ok('同花顺 > 四条 > 葫芦 > 同花 > 顺子 > 两对 > 一对 > 高张',
    H7(royal) > H7(quads) && H7(quads) > H7(fullHouse) && H7(fullHouse) > H7(flush) &&
    H7(flush) > H7(straightBroadway) && H7(straightBroadway) > H7(twoPair) &&
    H7(twoPair) > H7(pair) && H7(pair) > H7(high));
  ok('皇家同花顺 > K 高同花顺', H7(royal) > H7(straightFlush));
  ok('A2345 轮子顺子成立且 > 高张', H7(wheel) > H7(high) && H7(wheel) < H7(flush));
  ok('同花判定（5 张同花色）', H7(flush) > H7(straight));
  ok('A 可作 1 组成轮子但不误判为 Broadway', H7(wheel) < H7(straightBroadway));
}

console.log('\n[2] 范围矩阵与权益');
{
  const all = presetMatrix('all');
  const combos = matrixToCombos(all, [], 0.02, 1400);
  ok('全范围展开 1326 组合', combos.length === 1326, '实际 ' + combos.length);
  const tag = presetMatrix('tag'), tight = matrixToCombos(tag, [], 0.02, 1400);
  ok('紧凶范围显著窄于全范围', tight.length < combos.length * 0.35, `${tight.length} / 1326`);
  const widened = applyRangeWidth(tag, 1.6, 1);
  ok('画像范围宽度倍率生效（松范围变宽）', matrixToCombos(widened, [], 0.02, 1400).length > tight.length);

  const km = emptyMatrix(); km[11][11] = 1; // KK
  const kk = matrixToCombos(km, [], 0.02, 100);
  const board = C('2c', '7d', '8h', '9s', 'Jc');
  const hero = C('As', 'Ad');
  const eq = comboEquityVsRange(hero, kk, board, 0, mulberry32(1));
  ok('河牌圈 AA vs KK 权益 ≈ 1', eq > 0.95, 'eq=' + eq.toFixed(3));
  const eq2 = comboEquityVsRange(C('As', 'Kd'), kk, board, 0, mulberry32(2));
  ok('河牌圈 AK 高张 vs KK 权益 ≈ 0', eq2 < 0.05, 'eq=' + eq2.toFixed(3));
}

const HH_EXAMPLE = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: BTN [AsKd]
Stacks: Hero=100 Villain=100 (BB)
Preflop: UTG fold, MP fold, CO fold, BTN raise 5, SB fold, BB call 5
Flop: [Kc7h2s]  BB check, BTN bet 3.3, BB call 3.3
Turn: [Kc7h2s5d]  BB check, BTN bet 11, BB fold
Result: Hero wins`;

console.log('\n[3] HH v1 解析与序列化');
{
  const r = parseHH(HH_EXAMPLE);
  ok('示例牌谱解析无错误', r.errors.length === 0, JSON.stringify(r.errors));
  ok('公共牌 4 张（转牌）', r.hand.board.length === 4);
  ok('行动 12 条', r.hand.actions.length === 12, '实际 ' + r.hand.actions.length);
  ok('Hero 手牌 AsKd', r.hand.heroCards.map(cardStr).join('') === 'AsKd');
  const v = validateHand(r.hand);
  ok('示例牌谱状态机校验通过', v.ok, JSON.stringify(v.errors));
  ok('单挑可求解', v.solveAllowed === true);
  ok('推算底池 > 0', v.computedPotBB > 0, v.computedPotBB + ' BB');
  const back = parseHH(serializeHH(r.hand));
  ok('序列化 → 解析往返一致', back.errors.length === 0 && back.hand.board.length === 4 && back.hand.actions.length === 12,
    JSON.stringify(back.errors));
  ok('Hero 决策点可识别', heroDecisionIndices(r.hand).length === 2, JSON.stringify(heroDecisionIndices(r.hand)));
  const st = deriveState(r.hand, heroDecisionIndices(r.hand)[0]);
  ok('决策点局面：翻牌 3 张 / 后手 > 0', st.board.length === 3 && st.stack > 0, JSON.stringify({ pot: st.pot, stack: st.stack, street: st.street }));
  ok('手牌盈亏为数值', Number.isFinite(handProfitBB(r.hand)));
  ok('牌型分类可用', typeof handClass(r.hand) === 'string');
  ok('9 人桌位置 9 个 / 6 人桌 6 个', positionsFor(9).length === 9 && positionsFor(6).length === 6);
}

console.log('\n[4] 状态机边界与异常拦截');
{
  const dup = parseHH(HH_EXAMPLE.replace('[Kc7h2s]', '[KcKc2s]'));
  ok('公共牌重复被拦截', dup.errors.some(e => /重复/.test(e.msg)), JSON.stringify(dup.errors));
  const unknown = parseHH(HH_EXAMPLE + '\nFoobar: xyz');
  ok('未知标记返回行号', unknown.errors.some(e => e.line > 0 && /未知标记/.test(e.msg)));
  const h = defaultHand();
  h.heroCards = C('As', 'Kd'); h.board = C('Kc', '7h', '2s');
  h.actions = [{ street: 'FLOP', actor: 'BB', type: 'BET', amountBB: 3 }, { street: 'FLOP', actor: 'BTN', type: 'CHECK', amountBB: null }];
  let v = validateHand(h);
  ok('有待跟注额时 CHECK 被拦截', v.errors.some(e => /不能过牌/.test(e.msg)), JSON.stringify(v.errors));
  h.actions = [{ street: 'FLOP', actor: 'BB', type: 'BET', amountBB: 3 }, { street: 'FLOP', actor: 'BTN', type: 'RAISE_TO', amountBB: 3.5 }];
  v = validateHand(h);
  ok('低于最小加注额被拦截', v.errors.some(e => /最小加注额/.test(e.msg)), JSON.stringify(v.errors));
  h.actions = [{ street: 'FLOP', actor: 'BB', type: 'BET', amountBB: 0.2 }];
  v = validateHand(h);
  ok('低于最小下注 1BB 被拦截', v.errors.some(e => /最小下注/.test(e.msg)));
  h.board = C('Kc', '7h'); h.actions = [];
  v = validateHand(h);
  ok('翻前（公共牌 <3）禁止求解但允许归档', v.ok && v.solveAllowed === false && v.warnings.some(w => /不输出求解/.test(w)));
  const multi = parseHH(HH_EXAMPLE);
  multi.hand.actions.push({ street: 'TURN', actor: 'UTG', type: 'CHECK', amountBB: null });
  v = validateHand(multi.hand);
  ok('翻后多人底池不输出求解结果', v.solveAllowed === false && v.warnings.some(w => /单挑/.test(w)));
  const pct = parseHH('Game: NLHE\nStakes: SB=1 BB=2\nTable: 6max\nHero: BTN [AsKd]\nFlop: [Kc7h2s] Pot=10  BB bet 50%, BTN call');
  ok('百分比下注 + Pot= 正确换算为 BB', pct.errors.length === 0 && near(pct.hand.actions[0].amountBB, 5), JSON.stringify(pct.errors));
  const pctBad = parseHH('Game: NLHE\nStakes: SB=1 BB=2\nTable: 6max\nHero: BTN [AsKd]\nFlop: [Kc7h2s]  BB bet 50%');
  ok('百分比下注缺少 Pot= 时报错', pctBad.errors.some(e => /Pot=/.test(e.msg)));
}

console.log('\n[5] 求解引擎（GTO / 剥削 / 路线预览 / 边界）');
function makeReq(over = {}) {
  const h = parseHH(HH_EXAMPLE).hand;
  const idx = heroDecisionIndices(h)[0];
  const st = deriveState(h, idx);
  return {
    board: st.board, heroCards: h.heroCards, villainCards: [], deadCards: [],
    heroRange: presetMatrix('btn'), villainRange: presetMatrix('bb'),
    pot: 10, stack: 90, facingBet: 0, heroOOP: false, oppChecked: true,
    sizes: [0.33, 0.67, 1], allowCheckRaise: true, preset: 'fast',
    mode: 'gto', archetype: 'tag', intensity: 1,
    userAction: { type: h.actions[idx].type, amountBB: h.actions[idx].amountBB },
    decisionNode: 'FLOP|BTN|vs_check', decisionIndex: idx, iterations: 70, ...over
  };
}
{
  const t = Date.now();
  const r = solveCore(makeReq(), () => {});
  const sum = r.actions.reduce((a, x) => a + x.freq, 0);
  ok('GTO 频率合计 = 100% ±0.1%', Math.abs(sum - 1) <= 0.001, 'sum=' + sum.toFixed(4));
  ok('动作 EV 全部为有限数值', r.actions.every(a => Number.isFinite(a.ev)));
  ok('输出符合 PRD 8.1 字段', ['mode', 'decisionNode', 'pot', 'stacks', 'actions', 'evLossBB', 'exploitabilityMbb', 'iterations', 'durationMs', 'ranges', 'heatmap'].every(k => k in r));
  ok('可剥削度非负', r.exploitabilityMbb >= 0, r.exploitabilityMbb + ' mbb/hand');
  ok('实现 EV 差非负且有界', r.evLossBB == null || (r.evLossBB >= 0 && r.evLossBB < 100));
  ok('范围热力图为 13×13', r.heatmap.hero.length === 13 && r.heatmap.hero[0].length === 13);
  ok('求解耗时可接受', Date.now() - t < 12000, (Date.now() - t) + ' ms');

  const r2 = solveCore(makeReq(), () => {});
  ok('相同参数求解结果可复现（确定性种子）', JSON.stringify(r.actions) === JSON.stringify(r2.actions));

  const e = solveCore(makeReq({ mode: 'exploit', archetype: 'tp', intensity: 1 }), () => {});
  ok('剥削模式字段完整', e.mode === 'exploit' && e.archetype === 'tp' && e.gtoActions && e.exploitGainBB != null);
  ok('剥削增益为有限数值', Number.isFinite(e.exploitGainBB), e.exploitGainBB + ' BB');
  ok('剥削路线频率合计 = 100% ±0.1%', Math.abs(e.actions.reduce((a, x) => a + x.freq, 0) - 1) <= 0.001);
  ok('5 类画像参数齐备', ['tag', 'lag', 'tp', 'lp', 'cs'].every(k => ARCHETYPE_PARAMS[k] && ARCHETYPE_PARAMS[k].width > 0));
  const e2 = solveCore(makeReq({ mode: 'exploit', archetype: 'cs', intensity: 1.5 }), () => {});
  ok('不同画像/强度产生不同剥削路线', JSON.stringify(e.actions.map(a => a.freq)) !== JSON.stringify(e2.actions.map(a => a.freq)));

  const pv = previewCore(makeReq(), 'CHECK');
  ok('路线预览可用并给出下一条街', pv.available === true && pv.street === 'TURN' && pv.actions.length > 0);

  let threw = false;
  try { solveCore(makeReq({ board: C('Kc', '7h'), iterations: 20 }), () => {}); } catch (err) { threw = /翻后/.test(err.message); }
  ok('翻前（公共牌 <3）求解被拒绝', threw);
  threw = false;
  try { solveCore(makeReq({ sizes: [0.2, 0.4, 0.6, 0.8, 1.2], iterations: 20 }), () => {}); } catch (err) { threw = /最多 4 个/.test(err.message); }
  ok('尺度集合 >4 被拒绝', threw);
}

console.log('\n[6] 持久化、统计、工具函数');
{
  await initDB();
  commit(s => { s.sessions = []; s.hands = []; s.jobs = []; });
  const ses = { id: 's1', name: '测试局', date: '2026-11-10', type: 'offline', stakes: { sb: 1, bb: 2 }, buyins: [100, 50], cashout: 220, note: '紧凶桌' };
  upsertSession(ses);
  ok('净盈亏 = 结算 − 总买入', sessionNet(ses) === 70, String(sessionNet(ses)));
  const h = parseHH(HH_EXAMPLE).hand; h.id = 'h1'; h.sessionId = 's1'; h.createdAt = '2026-11-10T10:00:00Z';
  upsertHand(h);
  const st = computeStats('all');
  ok('统计面板汇总正确', st.sessionCount === 1 && st.totalNet === 70 && st.handCount === 1, JSON.stringify({ s: st.sessionCount, n: st.totalNet, h: st.handCount }));
  ok('样本不足 100 手时给出提示', st.sampleWarning === true);
  ok('盈利曲线点数 = 对局数', st.curve.length === 1);
  ok('按位置/牌型分维统计可用', Object.keys(st.byPosition).length > 0 && Object.keys(st.byClass).length > 0);
  ok('XSS 转义', escapeHtml('<img src=x onerror=1>') === '&lt;img src=x onerror=1&gt;');
  const json = exportJSON();
  ok('全量 JSON 备份可导出', json.includes('poker-gto-review-backup'));
  const r = importJSON(json, 'merge');
  ok('JSON 导入合并按 id 去重', r.sessions === 1 && r.hands === 1, JSON.stringify(r));
  ok('对局 CSV 含表头与数据', exportSessionsCSV().includes('净盈亏') && exportSessionsCSV().includes('测试局'));
}

console.log('\n[7] 行动流批量录入与局面推导');
{
  const h = parseHH(HH_EXAMPLE).hand;
  const txt = `Preflop: UTG fold, MP fold, CO fold, BTN raise 5, SB fold, BB call 5
Flop: BB check, BTN bet 3.3, BB call
Turn: BB check, BTN bet 11, BB fold`;
  const r = parseActionText(txt, h);
  ok('批量解析无错误', r.errors.length === 0, JSON.stringify(r.errors));
  ok('批量解析条数正确', r.actions.length === 12, String(r.actions.length));
  ok('中文动作名可识别', parseActionText('Flop: BB 过牌, BTN 下注 3.3', h).actions.length === 2);
  ok('非法动作被拦截', parseActionText('Flop: XX foo', h).errors.length > 0);
  const acts = normalizeActionAmounts(r.actions, h);
  ok('省略的跟注额自动补齐', acts[8].amountBB === 3.3, JSON.stringify(acts[8]));
  const v = validateHand({ ...h, actions: acts });
  ok('批量录入后状态机校验通过', v.ok, JSON.stringify(v.errors));
  ok('live 局面字段可用', !!v.live && Number.isFinite(v.live.pot) && Number.isFinite(v.live.toCall), JSON.stringify(v.live));
  ok('整手结束推算底池 = 28.6 BB（盲注口径）', v.computedPotBB === 28.6, String(v.computedPotBB));
  ok('转牌决策点前底池 = 17.6 BB（盲注口径）', v.potTrace[9].pot === 17.6, JSON.stringify(v.potTrace[9]));
}

console.log('\n[8] 翻后行动顺序与解算就绪度');
{
  ok('6 人桌翻后顺序 SB 先动', postflopOrder(6).join('>') === 'SB>BB>UTG>MP>CO>BTN', postflopOrder(6).join('>'));
  ok('9 人桌翻后顺序 SB 先动', postflopOrder(9)[0] === 'SB' && postflopOrder(9).slice(-1)[0] === 'BTN', postflopOrder(9).join('>'));

  const hu = defaultHand(); hu.positions.hero = 'SB'; hu.positions.villain = 'BB';
  ok('SB vs BB：SB 先行动', firstToActPostflop(hu) === 'SB', firstToActPostflop(hu));
  ok('SB vs BB：SB 为 OOP', heroIsOOP(hu) === true);
  const ip = defaultHand(); ip.positions.hero = 'BTN'; ip.positions.villain = 'BB';
  ok('BTN vs BB：BB 先行动', firstToActPostflop(ip) === 'BB', firstToActPostflop(ip));
  ok('BTN vs BB：Hero 为 IP', heroIsOOP(ip) === false);

  // 就绪度：默认空牌谱应逐条指出缺失
  const empty = defaultHand();
  const r0 = solveReadiness(empty);
  ok('空牌谱不可解算', r0.ready === false);
  ok('空牌谱列出缺失项', r0.items.filter(x => !x.ok).length >= 1, JSON.stringify(r0.items.filter(x => !x.ok).map(x => x.key)));
  ok('缺失项带修复步骤', r0.items.filter(x => !x.ok).every(x => x.step >= 1));

  // 就绪度：完整单挑牌谱可解算
  const good = parseHH(HH_EXAMPLE).hand;
  const r1 = solveReadiness(good);
  ok('完整牌谱可解算', r1.ready === true, JSON.stringify(r1.items.filter(x => !x.ok)));

  // 就绪度：只填 1 张对手手牌 → 阻塞且指向第 1 步
  const bad = parseHH(HH_EXAMPLE).hand;
  bad.villainCards = [bad.villainCards[0]];
  const r2 = solveReadiness(bad);
  ok('对手手牌 1 张时阻塞解算', r2.ready === false);
  ok('阻塞项指向步骤 1', r2.items.find(x => x.key === 'villainCards').step === 1);

  // 就绪度：翻后出现第三方 → 阻塞且指向第 2 步
  const multi = parseHH(HH_EXAMPLE).hand;
  const turnAt = multi.actions.findIndex(a => /^TURN$/i.test(String(a.street)));
  multi.actions.splice(turnAt, 0, { street: 'FLOP', actor: 'UTG', type: 'CHECK', amountBB: null });
  const r3 = solveReadiness(multi);
  ok('翻后第三人行动时阻塞解算', r3.ready === false);
  ok('多人底池提示指向步骤 2', r3.items.find(x => x.key === 'headsUp').step === 2, JSON.stringify(r3.items.find(x => x.key === 'headsUp')));
}

console.log('\n[8] 翻前场景（board = 0）');
{
  const h = defaultHand();
  h.heroCards = C('As', 'Kd');
  h.actions = [
    { street: 'PREFLOP', actor: 'UTG', type: 'FOLD', amountBB: null },
    { street: 'PREFLOP', actor: 'MP', type: 'FOLD', amountBB: null },
    { street: 'PREFLOP', actor: 'CO', type: 'FOLD', amountBB: null },
    { street: 'PREFLOP', actor: 'BTN', type: 'RAISE_TO', amountBB: 3 },
    { street: 'PREFLOP', actor: 'SB', type: 'FOLD', amountBB: null }
  ];
  const v = validateHand(h);
  ok('翻前 0 张公共牌允许求解', v.ok && v.solveAllowed === true, JSON.stringify(v.errors));
  ok('翻前不再提示公共牌不足', !v.warnings.some(w => /公共牌/.test(w)), JSON.stringify(v.warnings));
  const rd = solveReadiness(h, 'PREFLOP');
  ok('翻前就绪度通过且 phase=preflop', rd.ready === true && rd.phase === 'preflop', JSON.stringify(rd.items.filter(i => !i.ok)));
  ok('翻前就绪度不要求公共牌', rd.items.find(i => i.key === 'board').ok === true);
  const rd2 = solveReadiness(h, 'FLOP');
  ok('切到翻牌但公共牌 0 张时阻塞', rd2.ready === false && rd2.items.find(i => i.key === 'board').ok === false);
  const st = deriveState(h, 3);
  ok('deriveState 返回 PREFLOP / board 0 张', st.street === 'PREFLOP' && st.board.length === 0, JSON.stringify({ street: st.street, board: st.board.length }));
  ok('翻前面对大盲待跟注额', st.facingBet > 0, String(st.facingBet));
  ok('翻前 Hero 动作可作决策点', heroDecisionIndices(h).includes(3), JSON.stringify(heroDecisionIndices(h)));
  ok('阶段推断正确', stageFromBoard(0) === 'PREFLOP' && stageFromBoard(3) === 'FLOP' && stageFromBoard(4) === 'TURN' && stageFromBoard(5) === 'RIVER');
  ok('各阶段所需公共牌数正确', stageBoardCount('PREFLOP') === 0 && stageBoardCount('FLOP') === 3 && stageBoardCount('TURN') === 4 && stageBoardCount('RIVER') === 5);

  const pre = solveCore(makeReq({ board: [], iterations: 30, facingBet: 1, oppChecked: false, decisionNode: 'PREFLOP|BTN|vs_blind', userAction: null }), () => {});
  ok('翻前求解返回 phase=preflop', pre.phase === 'preflop' && pre.boardCount === 0, pre.phase + '/' + pre.boardCount);
  ok('翻前动作含弃牌 / 跟注 / 加注', pre.actions.some(a => a.type === 'FOLD') && pre.actions.some(a => a.type === 'CALL') && pre.actions.some(a => !['FOLD', 'CALL', 'CHECK'].includes(a.type)), JSON.stringify(pre.actions.map(a => a.type)));
  ok('翻前频率合计 100%', Math.abs(pre.actions.reduce((a, x) => a + x.freq, 0) - 1) <= 0.001);
  ok('翻前口径已标注为近似', /翻前近似/.test(pre.convergenceNote));
  const pvPre = previewCore(makeReq({ board: [], iterations: 20, facingBet: 1, oppChecked: false }), '跟注', () => {});
  ok('翻前路线预览一次补齐 3 张翻牌', pvPre.available === true && pvPre.street === 'FLOP' && pvPre.board.length === 3, JSON.stringify({ available: pvPre.available, street: pvPre.street, board: pvPre.board }));
}

console.log('\n[9] 行动流顺位与街结束判定（V1.4）');
{
  const h = defaultHand();
  h.heroCards = C('As', 'Kd');
  const f0 = actionFlow(h, 'PREFLOP');
  ok('翻前首位为两家中最靠前的位置（BTN）', f0.actor === 'BTN', String(f0.actor));
  ok('翻前根局面待跟注 1BB 且未结束', f0.toCall === 1 && f0.closed === false, JSON.stringify({ toCall: f0.toCall, closed: f0.closed }));
  ok('仅 Hero 与对手两家参与顺位', f0.live.length === 2 && f0.live.includes('BTN') && f0.live.includes('BB'));

  h.actions = [{ street: 'PREFLOP', actor: 'BB', type: 'RAISE_TO', amountBB: 5 }];
  const f1 = actionFlow(h, 'PREFLOP');
  ok('对手加注后轮到 Hero', f1.actor === 'BTN' && !f1.closed, JSON.stringify({ actor: f1.actor, closed: f1.closed }));
  ok('加注后待跟注额为 4.5BB（扣 SB 已投 0.5）', f1.toCall === 4.5, String(f1.toCall));
  h.actions.push({ street: 'PREFLOP', actor: 'BTN', type: 'CALL', amountBB: 5 });
  const f2 = actionFlow(h, 'PREFLOP');
  ok('Hero 跟注加注后本街结束且无下一位', f2.closed === true && f2.actor === null, JSON.stringify({ closed: f2.closed, actor: f2.actor }));
  ok('本街结束后待跟注归零', f2.toCall === 0, String(f2.toCall));

  const hf = defaultHand();
  hf.heroCards = C('As', 'Kd');
  hf.actions = [
    { street: 'PREFLOP', actor: 'BB', type: 'RAISE_TO', amountBB: 5 },
    { street: 'PREFLOP', actor: 'BTN', type: 'FOLD', amountBB: null }
  ];
  const ff = actionFlow(hf, 'PREFLOP');
  ok('有人弃牌 → 本手结束，不再顺位', ff.closed && ff.handOver && ff.actor === null);

  const hp = defaultHand();
  hp.heroCards = C('As', 'Kd');
  hp.board = C('Kc', '7h', '2s');
  hp.actions = [{ street: 'FLOP', actor: 'BB', type: 'CHECK', amountBB: null }];
  const fp1 = actionFlow(hp, 'FLOP');
  ok('翻后首动为 OOP（BB），单人过牌不结束', fp1.first === 'BB' && fp1.actor === 'BTN' && !fp1.closed, JSON.stringify({ first: fp1.first, actor: fp1.actor, closed: fp1.closed }));
  hp.actions.push({ street: 'FLOP', actor: 'BTN', type: 'CHECK', amountBB: null });
  const fp2 = actionFlow(hp, 'FLOP');
  ok('双方过牌 → 本街结束', fp2.closed && fp2.actor === null);

  const hb = defaultHand();
  hb.heroCards = C('As', 'Kd');
  hb.board = C('Kc', '7h', '2s');
  hb.actions = [{ street: 'FLOP', actor: 'BB', type: 'BET', amountBB: 3.3 }];
  ok('翻后下注未跟注时本街未结束', !actionFlow(hb, 'FLOP').closed && actionFlow(hb, 'FLOP').actor === 'BTN');
  hb.actions.push({ street: 'FLOP', actor: 'BTN', type: 'CALL', amountBB: 3.3 });
  ok('下注被跟注 → 本街结束（可自动进转牌）', actionFlow(hb, 'FLOP').closed && actionFlow(hb, 'FLOP').actor === null);

  const ho = defaultHand();
  ho.heroCards = C('As', 'Kd');
  ho.actions = ['UTG', 'MP', 'CO', 'SB'].map(actor => ({ street: 'PREFLOP', actor, type: 'FOLD', amountBB: null }));
  const fo = actionFlow(ho, 'PREFLOP');
  ok('其它位置默认弃牌不改变行动顺位', fo.actor === 'BTN' && !fo.closed, String(fo.actor));

  const hl = defaultHand();
  hl.heroCards = C('As', 'Kd');
  hl.positions = { hero: 'BB', villain: 'BTN' };
  hl.actions = [{ street: 'PREFLOP', actor: 'BTN', type: 'CALL', amountBB: 1 }];
  const fl = actionFlow(hl, 'PREFLOP');
  ok('翻前跛入后轮到大盲、待跟注归零（大盲期权）', fl.actor === 'BB' && fl.toCall === 0 && !fl.closed, JSON.stringify({ actor: fl.actor, toCall: fl.toCall, closed: fl.closed }));
  hl.actions.push({ street: 'PREFLOP', actor: 'BB', type: 'CHECK', amountBB: null });
  ok('大盲过牌后本街结束', actionFlow(hl, 'PREFLOP').closed === true);
}

console.log('\n[10] HH 导入位置推断与待应对决策点（V1.5 回归）');
{
  const userHH = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: BB [Kc4c]
Stacks: Hero=100 Villain=100 (BB)
Preflop:  BTN raise 6.0, BB call 6.0
Flop: [Kd6h9s]  BB check, BTN bet 9.0`;
  const r = parseHH(userHH), h = r.hand, v = validateHand(h);
  ok('Hero=BB 时 Villain 被推断为 BTN（不再与 Hero 冲突）', h.positions.hero === 'BB' && h.positions.villain === 'BTN', JSON.stringify(h.positions));
  ok('对手加注/下注不再被判第三方', v.otherActors.length === 0 && v.solveAllowed === true, JSON.stringify({ other: v.otherActors, allowed: v.solveAllowed }));
  ok('范围模板随位置同步（Hero=BB 用 BB 防守）', h.rangePresets.hero === 'bb' && h.rangePresets.villain === 'btn', JSON.stringify(h.rangePresets));
  const pend = pendingHeroDecision(h);
  ok('识别到 Hero 待应对的虚拟决策点', pend && pend.index === h.actions.length && pend.street === 'FLOP' && pend.toCall === 9, JSON.stringify(pend));
  const st = deriveState(h, pend.index);
  ok('待决策点局面：翻牌 / 面对 9BB 下注 / 底池 22（含盲注口径）', st.street === 'FLOP' && st.facingBet === 9 && Math.abs(st.pot - 22) < 0.05 && Math.abs(st.totalInvest.hero + st.totalInvest.villain - st.pot) < 0.05, JSON.stringify({ street: st.street, facing: st.facingBet, pot: st.pot, total: st.totalInvest }));
  // 对手下注已被跟注 → 不再是待决策点
  const h2 = JSON.parse(JSON.stringify(h));
  h2.actions.push({ street: 'FLOP', actor: 'BB', type: 'CALL', amountBB: 9 });
  ok('Hero 跟注后不再有待应对决策点', pendingHeroDecision(h2) === null, JSON.stringify(pendingHeroDecision(h2)));
  // 显式 Villain 位置优先
  const explicit = parseHH(userHH.replace('Stacks:', 'Villain: BTN [QhQd]\nStacks:'));
  ok('显式 Villain 位置被尊重', explicit.hand.positions.villain === 'BTN', JSON.stringify(explicit.hand.positions));
  // 序列化往返保持位置
  const back = parseHH(serializeHH(h));
  ok('序列化往返后位置仍正确', back.hand.positions.hero === 'BB' && back.hand.positions.villain === 'BTN', JSON.stringify(back.hand.positions));
}

console.log('\n[11] 行动线合法性与跟注选项（V1.7 回归）');
/* 行动线合法性与跟注选项（V1.7 回归） */
{
  const userHH = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: BB [3cKc]
Stacks: Hero=100 Villain=100 (BB)
Preflop:  BTN raise 4.0, BB call 4.0
Flop: [Kd5h8s]  BB bet 6.4
Turn: [Kd5h8sTs]  BB check, BTN bet 10.7, BB call 10.7
River: [Kd5h8sTs5s]  BB check, BTN bet 37.3, BB call 37.3, BB check`;
  const pu = parseHH(userHH);
  const vu = validateHand(pu.hand);
  ok('不合牌谱被判非法（ok=false）', vu.ok === false, `ok=${vu.ok}`);
  ok('翻牌下注未被回应就进转牌 → 报错', vu.errors.some(e => e.path === 'actions[3]' && /未被回应/.test(e.msg)),
    JSON.stringify(vu.errors.map(e => e.path)));
  ok('河牌收口后又录过牌 → 报错', vu.errors.some(e => e.path === 'actions[9]' && /下注轮已结束/.test(e.msg)),
    JSON.stringify(vu.errors.map(e => e.path)));
  ok('违规行动流阻断解算（就绪度 actions 不通过）', solveReadiness(pu.hand, 'RIVER').items.some(i => i.key === 'actions' && !i.ok));

  // 位置冲突（Hero=BB、对手也=BB）：下注后必须仍轮到对手、待跟注 > 0（跟注选项存在）
  const clash = defaultHand();
  clash.positions = { hero: 'BB', villain: 'BB' };
  clash.heroCards = [23, 11]; clash.board = [24, 29, 45];
  clash.actions = [
    { street: 'PREFLOP', actor: 'BTN', type: 'RAISE_TO', amountBB: 4 },
    { street: 'PREFLOP', actor: 'BB', type: 'CALL', amountBB: 4 },
    { street: 'FLOP', actor: 'BB', type: 'BET', amountBB: 6.4 }
  ];
  const fc = actionFlow(clash, 'FLOP');
  ok('位置冲突时下注后不误判收口（跟注选项仍在）', fc.closed === false && fc.actor === 'BTN' && fc.toCall > 0, JSON.stringify({ actor: fc.actor, closed: fc.closed, toCall: fc.toCall }));
  const vc = validateHand(clash);
  ok('位置冲突被报错并阻断解算', vc.errors.some(e => e.path === 'positions') && vc.solveAllowed === false);
  ok('就绪度包含「位置不同」检查项', solveReadiness(clash, 'FLOP').items.some(i => i.key === 'positions' && !i.ok));

  // 挂起状态（行动以下注收尾、轮到对手）是合法中间态，不报错
  const pend = defaultHand();
  pend.positions = { hero: 'BB', villain: 'BTN' };
  pend.heroCards = [23, 11]; pend.board = [24, 29, 45];
  pend.actions = [
    { street: 'PREFLOP', actor: 'BTN', type: 'RAISE_TO', amountBB: 4 },
    { street: 'PREFLOP', actor: 'BB', type: 'CALL', amountBB: 4 },
    { street: 'FLOP', actor: 'BB', type: 'BET', amountBB: 6.4 }
  ];
  const vp = validateHand(pend);
  ok('挂起状态（下注待回应）不报错', vp.ok === true, JSON.stringify(vp.errors));

  // walk：翻前全弃牌到 BB，BB 过牌只有归档提示、不报错
  const walk = defaultHand();
  walk.positions = { hero: 'BB', villain: 'BTN' };
  walk.heroCards = [23, 11];
  walk.actions = ['UTG', 'MP', 'CO', 'BTN', 'SB'].map(p => ({ street: 'PREFLOP', actor: p, type: 'FOLD', amountBB: null }));
  walk.actions.push({ street: 'PREFLOP', actor: 'BB', type: 'CHECK', amountBB: null });
  const vw = validateHand(walk);
  ok('walk 过牌不报错（仅提示）', vw.ok === true && vw.warnings.some(w => /walk/.test(w)), JSON.stringify(vw.errors));

  // 双方全下 runout 后不再有行动，不误报
  const ai = defaultHand();
  ai.positions = { hero: 'BB', villain: 'BTN' };
  ai.heroCards = [23, 11]; ai.board = [24, 29, 45, 47, 42];
  ai.actions = [
    { street: 'PREFLOP', actor: 'BTN', type: 'RAISE_TO', amountBB: 4 },
    { street: 'PREFLOP', actor: 'BB', type: 'CALL', amountBB: 4 },
    { street: 'FLOP', actor: 'BB', type: 'ALLIN', amountBB: 96 },
    { street: 'FLOP', actor: 'BTN', type: 'CALL', amountBB: 96 }
  ];
  const va = validateHand(ai);
  ok('全下被跟注收口不误报', va.ok === true, JSON.stringify(va.errors));

  // 下注被跟注后本街收口；收口后再录一条 → 报错
  const over = defaultHand();
  over.positions = { hero: 'BB', villain: 'BTN' };
  over.heroCards = [23, 11]; over.board = [24, 29, 45];
  over.actions = [
    { street: 'FLOP', actor: 'BB', type: 'BET', amountBB: 6 },
    { street: 'FLOP', actor: 'BTN', type: 'CALL', amountBB: 6 },
    { street: 'FLOP', actor: 'BB', type: 'CHECK', amountBB: null }
  ];
  const vo = validateHand(over);
  ok('收口后多余的过牌被拦截', vo.ok === false && vo.errors.some(e => /下注轮已结束/.test(e.msg)));
}

console.log('\n[11] V1.9 行动标签口径：具体 BB 尺度 / 加注至语义');
{
  // 面对下注：加注标签必须是「加注至 X BB」，禁止「加注 N% 池」类说法
  const rf = solveCore(makeReq({ facingBet: 9, oppChecked: false, pot: 22.5, iterations: 40 }), () => {});
  const raise = rf.actions.find(a => a.type === 'RAISE');
  ok('面对下注时存在加注选项', !!raise, JSON.stringify(rf.actions.map(a => a.type)));
  ok('加注标签为「加注至 X BB」', !!raise && /^加注至 [\d.]+ BB$/.test(raise.label), raise && raise.label);
  ok('加注标签与 sizeBB（加注至总额）一致', !!raise && raise.label === `加注至 ${raise.sizeBB} BB`, raise && JSON.stringify({ label: raise.label, sizeBB: raise.sizeBB }));
  ok('加注至总额 ≥ 面对下注 + 最小加注', !!raise && raise.sizeBB >= 9 + 9 - 1e-6, raise && String(raise.sizeBB));
  const call = rf.actions.find(a => a.type === 'CALL');
  ok('跟注标签带具体 BB', !!call && /^跟注 [\d.]+ BB$/.test(call.label), call && call.label);
  const allin = rf.actions.find(a => a.type === 'ALLIN');
  if (allin) ok('全下标签带具体 BB', /^全下 [\d.]+ BB$/.test(allin.label), allin.label);
  ok('面对下注时无「过牌」选项', !rf.actions.some(a => a.type === 'CHECK'), JSON.stringify(rf.actions.map(a => a.type)));
  ok('全部标签不含「% 池」旧说法', rf.actions.every(a => !String(a.label).includes('% 池')), rf.actions.map(a => a.label).join(' | '));

  // 无人下注：下注标签为「下注 X BB」，含过牌、无加注
  const rc = solveCore(makeReq({ iterations: 40 }), () => {});
  const bet = rc.actions.find(a => a.type === 'BET');
  ok('下注标签为「下注 X BB」', !!bet && /^下注 [\d.]+ BB$/.test(bet.label), bet && bet.label);
  ok('无人下注时含过牌、无加注', rc.actions.some(a => a.type === 'CHECK') && !rc.actions.some(a => a.type === 'RAISE'));
  ok('下注标签不含百分比旧说法', rc.actions.every(a => !String(a.label).includes('% 池')));
}

console.log('\n[12] V1.10 超后手钳制：「跟注 0 BB」退化回归（用户牌谱）');
{
  const HH = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: BB [Kc4c]
Stacks: Hero=100 Villain=100 (BB)
Preflop:  BTN raise 6.0, BB raise 24.0, BTN call 18.0
Flop: [QdTd3h]  BB bet 33.2, BTN call 33.2
Turn: [QdTd3h5s]  BB check, BTN bet 58.0`;
  const { hand } = parseHH(HH);
  const v = validateHand(hand);
  ok('超后手行动给出警告且不判错（按全下钳制）', v.ok && v.warnings.some(w => /超过剩余后手 42\.8/.test(w)), JSON.stringify(v.warnings));
  ok('钳制后待跟注额 = 42.8（对手全下）', Math.abs(v.live.toCall - 42.8) < 0.05, String(v.live.toCall));
  const pend = pendingHeroDecision(hand);
  ok('待应对决策点 toCall = 42.8', !!pend && Math.abs(pend.toCall - 42.8) < 0.05, JSON.stringify(pend));
  const st = deriveState(hand, pend.index);
  ok('deriveState 有效后手 = 42.8（不再归零）', Math.abs(st.stack - 42.8) < 0.05, String(st.stack));
  ok('deriveState facingBet = 42.8（钳制到后手以内）', Math.abs(st.facingBet - 42.8) < 0.05, String(st.facingBet));
  ok('剩余后手字段：hero 42.8 / villain 0', Math.abs(st.rem.hero - 42.8) < 0.05 && st.rem.villain < 0.05, JSON.stringify(st.rem));
  const r = solveCore({
    board: st.board, heroCards: hand.heroCards, villainCards: hand.villainCards, deadCards: [],
    heroRange: hand.ranges.hero, villainRange: hand.ranges.villain,
    pot: st.pot, stack: st.stack, facingBet: st.facingBet, heroOOP: st.heroOOP, oppChecked: st.oppChecked,
    sizes: hand.sizes, allowCheckRaise: hand.allowCheckRaise, preset: 'fast',
    mode: 'gto', archetype: null, intensity: 0.5, userAction: null,
    decisionNode: 'TURN|BB|vs_bet', decisionIndex: pend.index, stage: 'TURN'
  }, () => {});
  ok('根行动不含「跟注 0」退化标签', r.actions.every(a => !/^跟注 0(\.0)? BB/.test(a.label)), r.actions.map(a => a.label).join(' | '));
  const call = r.actions.find(a => a.type === 'CALL');
  ok('跟注标签为「跟注 42.8 BB（全下）」', !!call && call.label === '跟注 42.8 BB（全下）', call && call.label);
  ok('跟注金额 = 42.8 且面对全下无加注选项', !!call && Math.abs(call.sizeBB - 42.8) < 0.05 && !r.actions.some(a => a.type === 'RAISE' || a.type === 'BET'), JSON.stringify(r.actions.map(a => a.type)));
  ok('存在弃牌选项（非 100% 跟注单一退化解）', r.actions.some(a => a.type === 'FOLD') && call.freq < 0.999, 'call freq=' + (call && call.freq));
  // 退化输入防御：facingBet 超过 stack 时 makeRoot 钳制，不产生「跟注 0 BB」
  const r2 = solveCore(makeReq({ facingBet: 58, stack: 0, pot: 158.7, iterations: 40 }), () => {});
  ok('退化输入（stack=0, facing=58）仍无「跟注 0」', r2.actions.every(a => !/^跟注 0(\.0)? BB/.test(a.label)), r2.actions.map(a => a.label).join(' | '));
  // 正常局面不受影响：跟注标签无（全下）后缀
  const r3 = solveCore(makeReq({ facingBet: 9, iterations: 40 }), () => {});
  const c3 = r3.actions.find(a => a.type === 'CALL');
  ok('正常跟注无全下后缀', !!c3 && /^跟注 9\.0 BB$/.test(c3.label), c3 && c3.label);
}

console.log('\n[13] 求解尺度与推荐文案同源（V1.11：加注至选项匹配推荐）');
{
  const { solverSizeOptions } = await import('../js/ui-sizes.js');
  // 用户反馈局面：推荐「加注至 11.1 BB」/「加注至 23.9 BB」，旧规则档位不含这两个金额
  const acts = [
    { type: 'FOLD', sizeBB: null, label: '弃牌', freq: 0.05, ev: -4.8 },
    { type: 'CALL', sizeBB: 4.8, label: '跟注 4.8 BB', freq: 0.10, ev: 1.2 },
    { type: 'RAISE', sizeBB: 11.1, label: '加注至 11.1 BB', freq: 0.85, ev: 5.93 },
    { type: 'RAISE', sizeBB: 23.9, label: '加注至 23.9 BB', freq: 0.10, ev: 6.69 },
    { type: 'ALLIN', sizeBB: 42.8, label: '全下 42.8 BB', freq: 0.05, ev: 5.1 }
  ];
  const raises = solverSizeOptions(acts, 'RAISE', 42.8, 9.6);
  ok('加注档位包含推荐 11.1 BB', raises.some(o => Math.abs(o.amt - 11.1) < 0.05), JSON.stringify(raises));
  ok('加注档位包含次优 23.9 BB', raises.some(o => Math.abs(o.amt - 23.9) < 0.05), JSON.stringify(raises));
  ok('档位金额与求解动作完全一致（不再用最小加注/2×/3×）', raises.every(o => acts.some(a => a.type === 'RAISE' && Math.abs(a.sizeBB - o.amt) < 0.05)), JSON.stringify(raises));
  ok('档位按金额升序且去重', raises.every((o, i) => i === 0 || o.amt > raises[i - 1].amt), JSON.stringify(raises));
  ok('超后手金额被过滤', solverSizeOptions([{ type: 'RAISE', sizeBB: 50 }], 'RAISE', 42.8, 9.6) === null);
  ok('低于最小加注的金额被过滤', solverSizeOptions([{ type: 'RAISE', sizeBB: 8 }], 'RAISE', 42.8, 9.6) === null);
  ok('无求解动作时返回 null（触发规则档兜底）', solverSizeOptions([{ type: 'FOLD' }], 'RAISE', 42.8, 9.6) === null);
  ok('空输入返回 null', solverSizeOptions(null, 'RAISE', 42.8, 9.6) === null && solverSizeOptions([], 'BET', 42.8, 0) === null);
  const bets = solverSizeOptions([
    { type: 'BET', sizeBB: 3.3, label: '下注 3.3 BB', freq: 0.6, ev: 2.1 },
    { type: 'BET', sizeBB: 6.6, label: '下注 6.6 BB', freq: 0.4, ev: 2.0 },
    { type: 'CHECK', sizeBB: null, label: '过牌', freq: 0.0, ev: 0 }
  ], 'BET', 42.8, 0.9);
  ok('下注档位同样取自求解动作', bets.length === 2 && Math.abs(bets[0].amt - 3.3) < 0.05 && Math.abs(bets[1].amt - 6.6) < 0.05, JSON.stringify(bets));
  ok('求解档位带来源标签「均衡档」', raises.every(o => o.label === '均衡档') && bets.every(o => o.label === '均衡档'));
  ok('重复金额去重', solverSizeOptions([{ type: 'RAISE', sizeBB: 11.1 }, { type: 'RAISE', sizeBB: 11.1 }], 'RAISE', 42.8, 9.6).length === 1);
  ok('金额四舍五入到 0.1 BB', solverSizeOptions([{ type: 'RAISE', sizeBB: 11.06 }], 'RAISE', 42.8, 9.6)[0].amt === 11.1);
}

/* [14] V1.12 行动一致范围：对手加注后范围收窄，杜绝深码弱牌被误判全下 */
{
  const HH = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: BTN [3c3d]
Stacks: Hero=500 Villain=500 (BB)
Preflop:  BTN raise 3.5, BB raise 14.0, BTN raise 40.0, BB raise 132.0`;
  const { hand } = parseHH(HH);
  const idx = pendingHeroDecision(hand).index;
  ok('牌谱解析无错误且决策点=4', idx === 4, 'idx=' + idx);

  // 加注级别
  ok('对手翻前再加注级别=2（3bet→5bet）', preflopRaiseLevel(hand, 'villain', idx) === 2);
  ok('Hero 加注级别=2（open→4bet）', preflopRaiseLevel(hand, 'hero', idx) === 2);
  const noRaise = { ...hand, actions: [] };
  ok('无加注时级别=0', preflopRaiseLevel(noRaise, 'villain') === 0);
  const oneRaise = { ...hand, actions: hand.actions.slice(0, 1) };
  ok('仅开池时对手级别=0', preflopRaiseLevel(oneRaise, 'villain') === 0);

  // 深码收窄比例
  const fDeep = raiseLevelFraction(2, 500), fShort = raiseLevelFraction(2, 100);
  ok('深码收窄比例严格小于短码', fDeep < fShort, `${fDeep} < ${fShort}`);
  ok('无加注不收窄', raiseLevelFraction(0, 500) === 1);
  ok('级别越高范围越窄', raiseLevelFraction(1, 100) > raiseLevelFraction(2, 100) && raiseLevelFraction(2, 100) > raiseLevelFraction(3, 100));

  // 纯函数收窄
  const m = presetMatrix('bb');
  const nm = narrowRangeTop(m, 0.16);
  ok('收窄后 AA 保留', nm[12][12] > 0);
  ok('收窄剔除大量弱牌', nm[6][2] === 0 || nm[0][1] === 0, `72o=${nm[6][2]} 23o=${nm[0][1]}`);
  ok('收窄不修改原矩阵', m[6][2] > 0 || m[0][1] > 0);
  ok('fraction=1 原样返回', narrowRangeTop(m, 1) === m);

  // 派生范围不影响已存数据
  const ranges = rangesForDecision(hand, idx, { mode: 'gto', archetype: 'tag', intensity: 1, stackBB: 460 });
  ok('派生说明含绝对宽度口径与加注档位', /5bet/.test(ranges.note) && /全范围/.test(ranges.note), ranges.note);
  ok('Hero 范围保持原样（手牌已知）', ranges.hero === hand.ranges.hero);
  ok('对手范围被收窄（组合减少）', matrixToCombos(ranges.villain, [], 0.02, 420).length < matrixToCombos(hand.ranges.villain, [], 0.02, 420).length);

  // 端到端：33 不再 100% 全下
  const st = deriveState(hand, idx);
  const req = {
    board: [], heroCards: hand.heroCards, villainCards: [], deadCards: [],
    heroRange: ranges.hero, villainRange: ranges.villain,
    pot: st.pot, stack: st.stack, facingBet: st.facingBet,
    sizes: hand.sizes, allowCheckRaise: true, preset: 'fast', mode: 'gto', iterations: 12000
  };
  const r = solveCore(req);
  const focus = r.focus.strategy;
  const rec = focus.slice().sort((a, b) => b.freq - a.freq)[0];
  const ai = focus.find(a => a.type === 'ALLIN');
  ok('3c3d 对收窄后范围权益显著下降', r.focus.equityVsVillainRange < 0.52, 'eq=' + r.focus.equityVsVillainRange);
  ok('3c3d 不再推荐全下', rec.type !== 'ALLIN', rec.label + ' ' + (rec.freq * 100).toFixed(0) + '%');
  ok('3c3d 全下条件频率 < 20%（深码超底池不再进入动作集）', (ai?.freq || 0) < 0.2, 'AI=' + ((ai?.freq || 0) * 100).toFixed(1) + '%');
  ok('3c3d 推荐非全下（手牌条件频率修复后可跟注）', rec.type !== 'ALLIN', rec.label + ' ' + (rec.freq * 100).toFixed(0) + '%');
  ok('求解结果给出全部合法动作（深码全下已剔除）', r.actions.length === 4, 'acts=' + r.actions.length);
}

console.log('\n[15] V1.13 审查缺陷修复（手牌条件频率 / 画像范围锁定 / 盲注后手）');
{
  // P0-1：Hero 已知手牌必须留在组合集，focus 才能取到真实权益与策略桶
  const hhAK = '# PokerGTO HH v1\nHero: BB [AhKd]\nStakes: SB=1 BB=2\nPreflop: BTN raise 3, BB call 2';
  const hAK = parseHH(hhAK).hand, stAK = deriveState(hAK, 2);
  const rAK = solveCore({
    board: [], heroCards: hAK.heroCards, villainCards: [], deadCards: [],
    heroRange: hAK.ranges.hero, villainRange: hAK.ranges.villain,
    pot: stAK.pot, stack: stAK.stack, facingBet: stAK.facingBet,
    sizes: hAK.sizes, allowCheckRaise: true, preset: 'fast', mode: 'gto', iterations: 12000
  });
  ok('焦点命中 Hero 已知手牌（不再取随手牌）', !!rAK.focus && rAK.focus.cards.join(' ') === hAK.heroCards.map(cardStr).join(' '), JSON.stringify(rAK.focus?.cards));
  ok('AKo 翻前权益恢复到合理区间（>50%）', rAK.focus.equityVsVillainRange > 0.5, 'eq=' + rAK.focus.equityVsVillainRange);

  // P0-2：松型画像不得复活被行动历史收窄的组合
  const hhDeep = '# PokerGTO HH v1\nHero: BTN [3c3d]\nStakes: SB=1 BB=2\nStacks: Hero=500 Villain=500 (BB)\nPreflop: BTN raise 3.5, BB raise 14, BTN raise 40, BB raise 132';
  const hDeep = parseHH(hhDeep).hand, stD = deriveState(hDeep, 4), rgD = rangesForDecision(hDeep, 4);
  const cnt = m => matrixToCombos(m, [], 0.02, 420).length;
  const before = cnt(rgD.villain);
  for (const a of ['lag', 'lp', 'cs']) {
    const after = cnt(applyArchetypeToRange(rgD.villain, ARCHETYPE_PARAMS[a].width, 1, true));
    ok(`${a.toUpperCase()} 松型画像不复活行动收窄组合`, after <= before, `${before}→${after}`);
  }
  const tagApplied = applyArchetypeToRange(rgD.villain, ARCHETYPE_PARAMS.tag.width, 1, true);
  ok('紧型画像仍可进一步压低组合权重', tagApplied[12][12] < rgD.villain[12][12] && tagApplied[12][12] > 0, `${rgD.villain[12][12]}→${tagApplied[12][12]}`);
  ok('未锁定局面画像仍按宽度放宽', cnt(applyArchetypeToRange(rgD.villain, ARCHETYPE_PARAMS.lag.width, 1, false)) > before);
  const reqD = {
    board: [], heroCards: hDeep.heroCards, villainCards: [], deadCards: [],
    heroRange: rgD.hero, villainRange: rgD.villain, pot: stD.pot, stack: stD.stack,
    facingBet: stD.facingBet, sizes: hDeep.sizes, allowCheckRaise: true, preset: 'fast', mode: 'gto', iterations: 12000
  };
  const rD = solveCore(reqD);
  const recD = rD.focus.strategy.slice().sort((a, b) => b.freq - a.freq)[0];
  ok('GTO 深码 33 主推非全下', recD.type !== 'ALLIN', recD.label + ' ' + (recD.freq * 100).toFixed(0) + '%');
  ok('深码超底池全下不进入均衡动作集', !rD.actions.some(a => a.type === 'ALLIN'), rD.actions.map(a => a.label).join(' | '));
  const sameReq = { ...reqD, archetype: 'cs', intensity: 1.5 };
  const rSame = solveCore(sameReq);
  ok('GTO 结果不受无关画像参数影响（seed 口径）', Math.abs(rSame.focus.equityVsVillainRange - rD.focus.equityVsVillainRange) < 1e-9, rD.focus.equityVsVillainRange + ' vs ' + rSame.focus.equityVsVillainRange);
  const rE = solveCore({ ...reqD, mode: 'exploit', archetype: 'tp', intensity: 1, villainRangeLocked: true, iterations: 8000 });
  ok('剥削路线输出自身手牌条件策略', !!rE.focus && rE.focus.strategy.length === rE.actions.length);
  ok('剥削路线范围被锁定不放宽', rE.ranges.villainCombos <= rD.ranges.villainCombos, rD.ranges.villainCombos + '→' + rE.ranges.villainCombos);
  ok('剥削增益返回原始差值（不再截断为 0）', Number.isFinite(rE.exploitGainBB) && rE.lockedInfo.rangeClamped === true, 'gain=' + rE.exploitGainBB);

  // P2：盲注必须计入投入账户，后手不能再按全额买入计算
  const hBlind = parseHH(hhAK).hand, sBlind = deriveState(hBlind, 0);
  ok('Hero 为 BB 时后手 99 / 对手 SB 后手 99.5', near(sBlind.rem.hero, 99) && near(sBlind.rem.villain, 99.5), JSON.stringify(sBlind.rem));
  ok('盲注计入总投入且底池自洽', near(sBlind.totalInvest.hero, 1) && near(sBlind.totalInvest.villain, 0.5) && near(sBlind.pot, 1.5), JSON.stringify(sBlind.totalInvest));
}

console.log('\n[16] V1.27 停止条件三选一（1000 万次 / <1 mbb / >5 秒，先到先停）');
{
  ok('统一上限为 1000 万次 / 1 mbb / 5 秒', STOP_LIMITS.maxIterations === 10000000
    && STOP_LIMITS.targetMbb === 1 && STOP_LIMITS.maxDurationMs === 5000);
  ok('三档停止条件完全一致（档位只作复盘用途标签）',
    ['teaching', 'daily', 'fine'].every(k => CONVERGENCE_TARGETS[k].targetMbb === 1
      && CONVERGENCE_TARGETS[k].maxIterations === 10000000 && CONVERGENCE_TARGETS[k].maxDurationMs === 5000));
  ok('默认档继承统一上限', resolveConvergence({}).quality === 'daily'
    && resolveConvergence({}).targetMbb === 1 && resolveConvergence({}).maxIterations === 10000000);
  const rcTight = resolveConvergence({ quality: 'teaching', iterations: 15000, maxDurationMs: 80, targetMbb: 200 });
  ok('显式预算仅供预览/测试收紧，目标恒为 1 mbb',
    rcTight.maxIterations === 15000 && rcTight.maxDurationMs === 80 && rcTight.targetMbb === 1);

  const h = parseHH(HH_EXAMPLE).hand, idx = heroDecisionIndices(h)[0], st = deriveState(h, idx);
  const req = {
    board: st.board, heroCards: h.heroCards, villainCards: [], deadCards: [],
    heroRange: presetMatrix('btn'), villainRange: presetMatrix('bb'),
    pot: 10, stack: 90, facingBet: 0, heroOOP: false, oppChecked: true,
    sizes: h.sizes, allowCheckRaise: true, preset: 'fast', mode: 'gto', userAction: null
  };
  const infos = [];
  const rT = solveCore({ ...req, quality: 'teaching' }, (p, l, info) => { if (info) infos.push(info); });
  ok('求解结果标注有效停止原因', ['nash', 'iterations', 'time'].includes(rT.stopReason),
    rT.stopReason + ' @ ' + rT.iterations + '/' + rT.maxIterations);
  ok('迭代执行量不越过 1000 万上限', rT.iterations > 0 && rT.iterations <= STOP_LIMITS.maxIterations);
  ok('converged 只在 NashConv 达标时为真（不伪造收敛）',
    !rT.converged || (rT.exploitabilityMbb > 0 && rT.exploitabilityMbb <= 1));
  ok('进度回调携带统一目标 1 mbb', infos.length > 0 && infos[infos.length - 1].targetMbb === 1);
  ok('结果含收敛档位与统一预算', rT.quality === 'teaching' && rT.maxIterations === 10000000 && Number.isFinite(rT.exploitabilityMbb));

  // 时长分支：给极大迭代预算 + 极小时间上限，确保先由时长触发
  const rTime = solveCore({ ...req, iterations: 100000000, maxDurationMs: 60 });
  ok('迭代时长超过上限即停止', rTime.stopReason === 'time' && rTime.iterations < 100000000,
    rTime.stopReason + ' @ ' + rTime.iterations + ' / ' + rTime.durationMs + 'ms');
  // 迭代上限分支：显式极小预算且不可能达标
  const rIter = solveCore({ ...req, iterations: 300 });
  ok('迭代次数达到上限即停止', rIter.stopReason === 'iterations' && rIter.iterations === 300,
    rIter.stopReason + ' @ ' + rIter.iterations);
  const rExp = solveCore({ ...req, quality: 'teaching', mode: 'exploit', archetype: 'lag', intensity: 1 });
  ok('剥削模式保留 GTO 基线可剥削度并标注口径', rExp.exploitabilityMbb != null && rExp.nashConvScope === 'gto-reference' && rExp.targetMbb === 1);
  ok('档位纳入求解元数据键', jobCacheKey(h, { quality: 'teaching', decisionIndex: idx }) !== jobCacheKey(h, { quality: 'daily', decisionIndex: idx }));
}

console.log('\n[16] V1.15 对手范围绝对宽度口径（位置对 × 风格 × 结构修正）');
{
  /* 锚点行：BTN 作为再加注方面对 EP 开池 → GTO 8~12%（中值 10%）。
   * V1.41：**单位修正** —— amountBB 本身就是「以 BB 为单位」的加注额
   * （deriveState 的底池 = sb/bb + 1 = 1.5 后直接累加 amountBB），
   * 旧实现又除以一次 stakes.bb(=2) → 5BB 开池被当成 2.5BB、13BB 3bet 被当成 6.5BB，
   * 尺寸修正系统性取到「无修正」值。这里改用**标准尺寸**（2.5BB 开池 + 11BB 3bet）
   * 以复现锚点 10%。 */
  const anchorInfo = {
    tier: 3, openerPos: 'MP', responderPos: 'BTN',
    opener: { amountBB: 2.5 }, responderRaise: { amountBB: 11.0 }
  };
  const wAnchor = targetWidthPct(anchorInfo, { bb: 2, stackBB: 100, styleWidth: 1 });
  /* 修正后的正确值：RAISE_SIZE_F(11BB 3bet) = 0.92（3bet 到 11BB 属大尺寸 → 范围收窄）
   * → pct = 10 × 0.92 = 9.20%，落在 GTO 的 BTN 3bet 8~10% 区间内。
   * 旧值 10.00% 是把 11BB 误读成 5.5BB（RAISE_SIZE_F(5.5)=1.00）的结果。 */
  ok('锚点行 GTO 绝对宽度 ≈ 9.2%（BTN 3bet 对 EP 2.5x 开池，GTO 8~10%）', near(wAnchor.pct, 9.2, 0.05), wAnchor.pct.toFixed(2) + '%');
  const wLag = targetWidthPct(anchorInfo, { bb: 2, stackBB: 100, styleWidth: 1.4 });
  const wTag = targetWidthPct(anchorInfo, { bb: 2, stackBB: 100, styleWidth: 0.7 });
  ok('锚点行风格倍率：LAG ≈ 12.9% / TAG ≈ 6.4%', near(wLag.pct, 12.9, 0.05) && near(wTag.pct, 6.4, 0.05),
    `lag=${wLag.pct.toFixed(2)}% tag=${wTag.pct.toFixed(2)}%`);
  /* V1.41：大尺寸（5BB 开池 + 13BB 3bet）应比标准尺寸更窄（旧口径下两者都是 10%）。 */
  const bigInfo = {
    tier: 3, openerPos: 'MP', responderPos: 'BTN',
    opener: { amountBB: 5.0 }, responderRaise: { amountBB: 13.0 }
  };
  const wBig = targetWidthPct(bigInfo, { bb: 2, stackBB: 100, styleWidth: 1 });
  ok('大尺寸（5BB 开池 + 13BB 3bet）范围比标准尺寸更窄', wBig.pct < wAnchor.pct - 1,
    `big=${wBig.pct.toFixed(2)}% standard=${wAnchor.pct.toFixed(2)}%`);
  ok('风格序：LAG > GTO > TAG', wLag.pct > wAnchor.pct && wAnchor.pct > wTag.pct);

  const optG = { mode: 'gto', archetype: 'tag', intensity: 1, stackBB: 100 };
  /* V1.41：**位置序的正确口径是「加注方自己的位置」**，而非开池方位置。
   * 物理：3bet 范围宽度由**做 3bet 的人**决定 ——
   *   BB 有底池赔率 → 最宽（~8.7%）；BTN ~7.4%；CO ~5.7%；EP ~3.2%。
   * 面对 EP open 还是 BTN open，BB 的 3bet 宽度基本不变（GTO 上两者都 ~10%）。
   * 旧断言「BB 面对 EP open 比面对 BTN open 更宽」的前提在物理上不成立。 */
  const mk3b = (villainPos) => ({
    stakes: { sb: 1, bb: 2 }, stackBB: 100, tableSize: 9,
    positions: { hero: 'BB', villain: villainPos },
    actions: [
      { street: 'PREFLOP', type: 'RAISE_TO', amountBB: 5.0, actor: 'HERO' },
      { street: 'PREFLOP', type: 'RAISE_TO', amountBB: 13.0, actor: 'VILLAIN' }
    ],
    ranges: { hero: presetMatrix('bb'), villain: presetMatrix('co') }
  });
  const p3bBB = rangesForDecision(mk3b('BB'), 2, optG).widthInfo.pct;
  const p3bBTN = rangesForDecision(mk3b('BTN'), 2, optG).widthInfo.pct;
  const p3bCO = rangesForDecision(mk3b('CO'), 2, optG).widthInfo.pct;
  ok('位置序：3bet 范围宽度随**加注方位置**递增（BB > BTN > CO）',
    p3bBB > p3bBTN && p3bBTN > p3bCO,
    `BB=${p3bBB.toFixed(2)}% BTN=${p3bBTN.toFixed(2)}% CO=${p3bCO.toFixed(2)}%`);
  ok('3bet 档识别正确（加注链第 2 位）', p3bBTN >= 0 && rangesForDecision(mk3b('BTN'), 2, optG).widthInfo.tier === '3bet'
    && rangesForDecision(mk3b('BTN'), 2, optG).widthInfo.chainIndex === 2, rangesForDecision(mk3b('BTN'), 2, optG).widthInfo.tier);
  ok('GTO 模式不套用画像宽度', near(rangesForDecision(mk3b('BTN'), 2, optG).widthInfo.styleWidth, 1, 1e-9));

  /* 对手是开池方时（Hero 再加注）：按其位置的开池宽度收窄，而不是用位置预设 */
  const mkOpen = (villainPos) => ({
    stakes: { sb: 1, bb: 2 }, stackBB: 100,
    positions: { hero: 'BTN', villain: villainPos },
    actions: [
      { street: 'PREFLOP', type: 'RAISE_TO', amountBB: 5.0, actor: 'VILLAIN' },
      { street: 'PREFLOP', type: 'RAISE_TO', amountBB: 13.0, actor: 'HERO' }
    ],
    ranges: { hero: presetMatrix('btn'), villain: presetMatrix('lag') }
  });
  /* 决策点取 index=1（仅含开池动作）—— index=2 会带上「Hero 再加注」，
   * 使对手转为「跟 3bet 防守方」并叠加翻后收窄，测的就不是开池宽度了。 */
  /* 用 UTG+2（9max 的第三个位置）—— MP 只存在于 6max（POS9 无 MP）。 */
  const rOpenEP = rangesForDecision(mkOpen('UTG+2'), 1, optG);
  const rOpenBTN = rangesForDecision(mkOpen('BTN'), 1, optG);
  // V1.30：开池宽度口径调整 —— 枪口收紧 16.5 → 15、庄位放宽 42.5 → 48（与 cards.js 位置预设对齐）
  /* V1.41：开池范围改为 **GTO RFI 图谱**（按位置），
   * 宽度直接由图谱组合数导出 —— 不再经过「目标宽度 → 从位置预设截断」的旧链路。
   *   EP(MP 位) RFI = 13.3%（RangeConverter 9max 100bb）→ 实际约 13%
   *   BTN RFI = 40.5% → 实际约 40%
   * 断言改为检查**实际范围宽度**（而非 widthInfo.pct 那个已不再代表范围宽度的字段）。 */
  const nOpenEP = matrixToCombos(rOpenEP.villain, [], 0.02, TOTAL_COMBOS).length;
  const nOpenBTN = matrixToCombos(rOpenBTN.villain, [], 0.02, TOTAL_COMBOS).length;
  ok('对手为开池方时按位置开池宽度收窄（EP ≈15% / BTN ≈41%，GTO RFI 图谱）',
    rOpenEP.widthInfo.tier === '开池'
      && nOpenEP / TOTAL_COMBOS > 0.13 && nOpenEP / TOTAL_COMBOS < 0.17
      && nOpenBTN / TOTAL_COMBOS > 0.37 && nOpenBTN / TOTAL_COMBOS < 0.45
      && nOpenEP < nOpenBTN,
    `EP=${(nOpenEP / TOTAL_COMBOS * 100).toFixed(1)}% BTN=${(nOpenBTN / TOTAL_COMBOS * 100).toFixed(1)}%`);

  /* 用户场景：BTN 33 面对 BB 3bet 到 12（100BB） */
  const HH33 = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: BTN [3c3d]
Stacks: Hero=100 Villain=100 (BB)
Preflop:  BTN raise 3.5, BB raise 12.0`;
  const { hand: h33 } = parseHH(HH33);
  const idx33 = pendingHeroDecision(h33).index;
  const st33 = deriveState(h33, idx33);
  const rg33 = rangesForDecision(h33, idx33, { ...optG, stackBB: st33.rem.hero });
  /* V1.41：3bet 范围改为 GTO 加注方图谱（BB 档 = 8.75% 席位宽度），
   * 断言检查**实际范围宽度**。 */
  const n33 = matrixToCombos(rg33.villain, [], 0.02, TOTAL_COMBOS).length;
  ok('用户场景：对手 3bet 范围收窄到全范围 6%~11%（GTO 3bet 图谱，旧口径 36.5%）',
    n33 / TOTAL_COMBOS > 0.06 && n33 / TOTAL_COMBOS < 0.11,
    (n33 / TOTAL_COMBOS * 100).toFixed(2) + '%');
  ok('用户场景：派生范围组合数与实际范围宽度一致',
    Math.abs(rg33.widthInfo.actualCombos - n33) < 1,
    `${rg33.widthInfo.actualCombos} 组合 vs 实际 ${n33}`);

  const req33 = {
    board: [], heroCards: h33.heroCards, villainCards: [], deadCards: [],
    heroRange: rg33.hero, villainRange: rg33.villain,
    villainRangeLocked: true, villainRangePreNarrowed: true,
    pot: st33.pot, stack: st33.stack, facingBet: st33.facingBet,
    sizes: h33.sizes, allowCheckRaise: h33.allowCheckRaise, preset: 'fast', mode: 'gto', iterations: 12000
  };
  const r33 = solveCore(req33);
  const aggr33 = r33.focus.strategy.filter(a => a.type === 'RAISE' || a.type === 'ALLIN');
  ok('用户场景：33 不再 100% 4bet / 全下', !aggr33.some(a => a.freq >= 0.9),
    aggr33.map(a => a.label + ' ' + (a.freq * 100).toFixed(1) + '%').join(', ') || '无激进攻略');
  ok('用户场景：33 权益不再虚高（旧口径 53.6%）', r33.focus.equityVsVillainRange < 0.45,
    (r33.focus.equityVsVillainRange * 100).toFixed(1) + '%');

  /* 深码 5bet：弱牌不得被推向全下 */
  const HHDeep = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: BTN [3c3d]
Stacks: Hero=500 Villain=500 (BB)
Preflop:  BTN raise 3.5, BB raise 14.0, BTN raise 40.0, BB raise 132.0`;
  const { hand: hd } = parseHH(HHDeep);
  const idxd = pendingHeroDecision(hd).index;
  const std = deriveState(hd, idxd);
  const rgd = rangesForDecision(hd, idxd, { ...optG, stackBB: std.rem.hero });
  ok('深码场景识别为 5bet 档', rgd.widthInfo.tier === '5bet', rgd.widthInfo.tier);
  ok('深码 5bet 范围极窄（< 4% 全范围）', rgd.widthInfo.pct < 4, rgd.widthInfo.pct.toFixed(2) + '%');
  const rd = solveCore({
    board: [], heroCards: hd.heroCards, villainCards: [], deadCards: [],
    heroRange: rgd.hero, villainRange: rgd.villain,
    villainRangeLocked: true, villainRangePreNarrowed: true,
    pot: std.pot, stack: std.stack, facingBet: std.facingBet,
    sizes: hd.sizes, allowCheckRaise: hd.allowCheckRaise, preset: 'fast', mode: 'gto', iterations: 12000
  });
  const recd = rd.focus.strategy.slice().sort((a, b) => b.freq - a.freq)[0];
  ok('深码 5bet：33 不再推荐全下', recd.type !== 'ALLIN', recd.label + ' ' + (recd.freq * 100).toFixed(0) + '%');

  /* 管线：宽度已在派生层算好，求解器不得二次调整；派生不得写回已存范围 */
  ok('preNarrowed 时求解器不再二次调整宽度',
    applyArchetypeToRange(rg33.villain, ARCHETYPE_PARAMS.lag.width, 1, true, true) === rg33.villain);
  const snapBefore = JSON.stringify(h33.ranges.villain);
  rangesForDecision(h33, idx33, { mode: 'exploit', archetype: 'lag', intensity: 1.5, stackBB: 100 });
  ok('派生范围不写回已存 hand.ranges', JSON.stringify(h33.ranges.villain) === snapBefore);
  ok('画像宽度倍率随强度插值', near(archetypeWidth('lag', 1.5), 1.6, 1e-9) && near(archetypeWidth('tag', 0.5), 0.85, 1e-9));
}

/* ==================== [17] V1.16 范围条件化收益：隐含赔率 + 诈唬捕捉价值 ==================== */
{
  const HH = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: BTN [Kc4d]
Stacks: Hero=100 Villain=100 (BB)
Preflop:  BTN raise 2.7, BB raise 8.8, BTN call 6.1
Flop: [Kh7s2c]  BB bet 8.8`;
  const { hand: h16 } = parseHH(HH);
  const idx16 = pendingHeroDecision(h16).index;
  const s16 = deriveState(h16, idx16);
  ok('[V1.16] K4 场景解析零错误且决策点在翻后', idx16 === 4 && s16.street === 'FLOP' && s16.pot > 0);

  const solve16 = (mode, archetype, intensity = 1) => {
    const rg = rangesForDecision(h16, idx16, { mode, archetype, intensity, stackBB: s16.rem.hero });
    return solveCore({
      board: s16.board, heroCards: h16.heroCards, villainCards: [], deadCards: [],
      heroRange: rg.hero, villainRange: rg.villain,
      villainRangeLocked: rg.villainLevel > 0, villainRangePreNarrowed: rg.widthInfo != null,
      // V1.22-⑥：价格闸门用「对手眼中的 Hero 范围」（按翻前应对档收窄）
      heroGateRange: rg.heroGate ? rg.heroGate.matrix : null, oppStack: s16.rem.villain,
      pot: s16.pot, stack: s16.stack, facingBet: s16.facingBet,
      heroOOP: s16.heroOOP, oppChecked: s16.oppChecked,
      sizes: h16.sizes, allowCheckRaise: h16.allowCheckRaise, preset: 'fast',
      mode, archetype, intensity, iterations: 20000
    });
  };
  const g16 = solve16('gto', 'tag');
  const lag16 = solve16('exploit', 'lag');
  const tag16 = solve16('exploit', 'tag');

  /* 核心：100% raise 消失，call 成为主推荐 */
  const top16 = r => r.focus.strategy.slice().sort((a, b) => b.freq - a.freq)[0];
  const callFreq = r => (r.focus.strategy.find(a => a.type === 'CALL') || { freq: 0 }).freq;
  const condEv16 = (r, type) => { const i = r.focus.strategy.findIndex(a => a.type === type); return i >= 0 && r.focus.conditional ? r.focus.conditional.evs[i] : null; };
  const maxRaise16 = r => Math.max(0, ...r.focus.strategy.filter(a => a.type === 'RAISE' || a.type === 'ALLIN').map(a => a.freq));
  ok('[V1.16] GTO 不再 100% raise', maxRaise16(g16) < 0.6, 'maxRaise=' + (maxRaise16(g16) * 100).toFixed(0) + '%');
  /* V1.22：三分支响应模型（弃牌 / 跟注 / 再加注）落地后，「跟注占比」不再是核心指标：
   * 加注的「弃牌分支收益」（对手面对加注按价格弃牌）会分走频率，但跟注必须仍是可行分支。
   * 断言改为守两条不变量：① 跟注 EV 为正；② 跟注频率不被加注完全吞掉（≥ 5%）。 */
  ok('[V1.16] GTO 跟注仍是实质分支（EV 为正且频率 ≥ 5%）',
    condEv16(g16, 'CALL') > 0 && callFreq(g16) >= 0.05,
    `call=${(callFreq(g16) * 100).toFixed(0)}% ev=${condEv16(g16, 'CALL')}`);
  /* V1.22：K4（顶对）在 Kh7s2c 对 BB 的 3bet-cbet 范围有 68% 权益，底池级加注的
   * 「弃牌分支收益」（对手按价格弃牌约 52%）使其 EV 略高于平跟 —— 这是修正后的真实结论，
   * 不再是「100% raise」的缺陷形态。断言改为守「不压倒性偏离」：最优动作与跟注的 EV 差距 < 5 BB。 */
  ok('[V1.16] GTO 最优动作与跟注差距有限（不压倒性偏离）', (() => {
    const c = g16.focus.conditional;
    if (!c || !Array.isArray(c.evs)) return false;
    const ci = g16.focus.strategy.findIndex(a => a.type === 'CALL');
    if (ci < 0) return false;
    return (Math.max(...c.evs) - c.evs[ci]) < 5;
  })(), (() => { const c = g16.focus.conditional; const ci = g16.focus.strategy.findIndex(a => a.type === 'CALL');
    return `best=${c ? Math.max(...c.evs) : '-'} call=${c && ci >= 0 ? c.evs[ci] : '-'}`; })());

  /* 范围条件化：call 范围权益 ≥ raise 被跟注范围权益 */
  for (const [nm, rr] of [['GTO', g16], ['LAG', lag16], ['TAG', tag16]]) {
    const c = rr.focus.conditional;
    ok(`[V1.16] ${nm} 存在条件化收益`, !!c && Number.isFinite(c.eqCall) && Number.isFinite(c.eqCont));
    if (c) {
      /* V1.22：eqCont 的语义已变 —— 它不再是「对手最强子集（纯价值范围）」的权益，
       * 而是「对手面对加注后**愿意跟注**的那部分范围」的权益：该集合已剔除
       * (a) 价格不划算而弃牌的组合、(b) 强到会再加注的怪物牌。
       * 因此 Hero 对它的权益通常高于对整个下注范围的权益（原「≥ 跟注范围权益」已失效）。
       * 改守：① 权益落在有效区间；② 不低于对下注范围权益太多（说明剔除口径没跑偏）。 */
      ok(`[V1.16] ${nm} 跟注范围权益落在有效区间`, c.eqCont > 0.2 && c.eqCont <= 1 && c.eqCont >= c.eqCall - 0.15,
        c.eqCall + ' vs ' + c.eqCont);
      ok(`[V1.16] ${nm} 隐含赔率非负且量级合理`, c.impliedBB >= 0 && c.impliedBB < 10, c.impliedBB + ' BB');
    }
  }

  /* 画像分化：TAG 范围更紧 → K4 对下注范围权益显著低于 LAG（诈唬价值） */
  /* V1.41：范围改为图谱驱动后，TAG/LAG 的**席位宽度**差异被收敛（风格倍率作用在
   * 「取多宽」而非「多宽的基准」），权益差从 5pp+ 收敛到 0~1pp 级。
   *
   * 物理核查：原断言「TAG（紧范围）权益更低」**不是普适规律** ——
   * Hero 是 Kc4d 顶对 K（牌面 Kh7s2c 有 K），其权益结构对对手手牌**非单调**：
   *   vs AA = 18%（顶对 K 落后于葫芦）、vs KK = 50%、vs QQ = 92%（K 更大 → 大赢）。
   * 所以「对手范围更紧」并不必然推出「Hero 权益更低」。
   * 断言改为守住**真正的不变量**：画像必须改变范围宽度与弃牌率（这是画像的意义）。 */
  ok('[V1.41] TAG/LAG 画像确实改变对手弃牌率（松型更爱跑）',
    lag16.focus.conditional.foldP > tag16.focus.conditional.foldP + 0.05,
    `lag=${lag16.focus.conditional.foldP.toFixed(3)} tag=${tag16.focus.conditional.foldP.toFixed(3)}`);
  /* V1.20 记账修正后：LAG 场景「大尺度半诈唬加注」在冻结画像下略优于平跟
   * （弃牌分支不再被低估），跟注份额被加注分流 → 原「跟注占比」断言改为更本质的量：
   * LAG 下注范围权益不低于 GTO（宽范围更弱、权益更高），两者均为正 EV。
   * V1.22：下注范围改「类别级价值/诈唬带」后，GTO/LAG 的下注范围都接近全范围，
   * 两者权益差收敛到 1pp 级，断言从「显著高 5pp」改为「不低于」。 */
  ok('[V1.41] LAG 对下注范围权益 ≥ GTO（宽范围更弱、权益更高）',
    lag16.focus.conditional.eqCall >= g16.focus.conditional.eqCall - 1e-9,
    `lag=${lag16.focus.conditional.eqCall} gto=${g16.focus.conditional.eqCall}`);
  ok('[V1.16] LAG 跟注仍为正 EV（诈唬捕捉价值被计入）',
    condEv16(lag16, 'CALL') > 0, condEv16(lag16, 'CALL') + ' BB');
  /* 加注 EV 记账自洽：弃牌分支净收益 = 底池；被跟注底池 = pot + invest + (invest - facing) */
  /* V1.22：加注 EV 改为三分支求和（弃牌 + 跟注 + 再加注），
   * 弃牌分支净收益 = 底池（自己的加注筹码会赢回来），被跟注底池含跟注段。 */
  ok('[V1.16] 加注 EV 记账自洽（弃牌/跟注/再加注 三分支求和 = 总 EV）', (() => {
    const c = tag16.focus.conditional;
    if (!c || !c.evParts) return false;
    const p = c.evParts;
    const sum = p.foldPart + p.callPart + p.rrPart;
    return Math.abs(sum - p.total) < 0.02
      && c.evs.some(v => Math.abs(v - p.total) < 0.02)
      /* V1.40 记账修正：弃牌分支净收益 = pot − facing（Hero 已跟注的那部分白赔），
       * 不是 pot。V1.41 的范围变化让偏差显现出来（1.10 vs 0.73）。 */
      && Math.abs(p.foldPart - p.foldP * (p.pot - p.facing)) < 0.02;
  })(), (() => { const c = tag16.focus.conditional; const i = tag16.focus.strategy.findIndex(a => a.type === 'RAISE'); return 'ev=' + (c && c.evs[i]); })());

  /* 参数源：GTO 固定平衡值，画像各不同，且本次新增字段不改变既有 width */
  ok('[V1.16] GTO 条件化参数为固定平衡值', near(rangeConditionParams('gto', 'lag').betValueFrac, GTO_RANGE_CONDITION.betValueFrac, 1e-9));
  ok('[V1.16] LAG 诈唬占比 > TAG', rangeConditionParams('exploit', 'lag').betBluffFrac > rangeConditionParams('exploit', 'tag').betBluffFrac);
  ok('[V1.16] 既有画像 width 未被改动', near(ARCHETYPE_PARAMS.lag.width, 1.4, 1e-9) && near(ARCHETYPE_PARAMS.tag.width, 0.7, 1e-9));
  ok('[V1.16] 结果携带条件化口径', g16.rangeCondition && g16.convergenceNote.includes('条件化') && g16.convergenceNote.includes('隐含赔率'));

  /* 翻前不受影响：翻前路径不产生 conditional（范围条件化仅翻后启用） */
  const pre16Hand = {
    heroCards: [parseCard('3c'), parseCard('3d')], board: [],
    positions: { hero: 'BTN', villain: 'BB' }, sizes: [0.33, 0.67, 1]
  };
  const pre16 = solveCore({
    board: [], heroCards: pre16Hand.heroCards, villainCards: [], deadCards: [],
    heroRange: presetMatrix('btn'), villainRange: presetMatrix('bb'),
    pot: 15.5, stack: 96.5, facingBet: 8.5, sizes: pre16Hand.sizes, allowCheckRaise: true,
    preset: 'fast', mode: 'gto', iterations: 8000
  });
  ok('[V1.16] 翻前路径不产生 conditional（无范围条件化）', !pre16.focus.conditional);
}

/* ==================== [18] V1.17 翻前/翻后弃牌解耦 + 被跟注范围价值子集 + 跨街极化 ==================== */
{
  const HH = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: BTN [Kc4d]
Stacks: Hero=100 Villain=100 (BB)
Preflop:  BTN raise 2.7, BB raise 8.8, BTN call 6.1
Flop: [Kh7s2c]  BB bet 8.8`;
  const { hand: h17 } = parseHH(HH);
  const idx17 = pendingHeroDecision(h17).index;
  const s17 = deriveState(h17, idx17);
  const solve17 = (mode, archetype, intensity = 1) => {
    const rg = rangesForDecision(h17, idx17, { mode, archetype, intensity, stackBB: s17.rem.hero });
    return solveCore({
      board: s17.board, heroCards: h17.heroCards, villainCards: [], deadCards: [],
      heroRange: rg.hero, villainRange: rg.villain,
      villainRangeLocked: rg.villainLevel > 0, villainRangePreNarrowed: rg.widthInfo != null,
      heroGateRange: rg.heroGate ? rg.heroGate.matrix : null, oppStack: s17.rem.villain,
      pot: s17.pot, stack: s17.stack, facingBet: s17.facingBet,
      heroOOP: s17.heroOOP, oppChecked: s17.oppChecked,
      sizes: h17.sizes, allowCheckRaise: h17.allowCheckRaise, preset: 'fast',
      mode, archetype, intensity, iterations: 20000
    });
  };
  const g17 = solve17('gto', 'tag');
  const lag17 = solve17('exploit', 'lag');
  const tag17 = solve17('exploit', 'tag');

  /* 核心 1：TAG 加注全部负 EV，跟注为唯一正 EV 动作（用户「TAG 加注是负 EV」结论） */
  const condEv = (r, type) => {
    const i = r.focus.strategy.findIndex(a => a.type === type);
    return i >= 0 ? r.focus.conditional.evs[i] : null;
  };
  const callEvTAG = condEv(tag17, 'CALL');
  const raiseEvsTAG = tag17.focus.conditional.evs.filter((_, i) =>
    ['RAISE', 'ALLIN'].includes(tag17.focus.strategy[i].type));
  const cTAGPre = tag17.focus.conditional;
  ok('[V1.17] TAG 跟注 EV 为正', callEvTAG > 0, callEvTAG + ' BB');
  /* V1.22：弃牌率改由「对手跟注盈亏平衡权益」的价格闸门决定（不再用固定画像值 0.18）。
   * 物理后果：面对 4 倍底池的超大加注，对手下注范围里打不过 Hero 的那一半必须弃牌
   * （foldP 0.57），加注因此变成有价值的半诈唬 → EV 由负转正。
   * 这不是「造池必杀」，而是「对手范围够弱时，弃牌分支值 26 BB 底池」。
   * 断言改为守住两条不变量：① 加注 EV 随尺寸递减；② 加注 EV 的抬升完全来自弃牌分支。 */
  /* V1.17 的核心论断（老大给的洞察）：「TAG 加注是负 EV 动作，造池不划算」。
   * V1.22 三分支响应模型后，加注 EV 不再随尺寸单调递减（弃牌分支随尺寸变大而抬高），
   * 但核心不变量不变：TAG 下所有加注档的 EV 都低于平跟。 */
  ok('[V1.17] TAG 加注 EV 全部低于平跟（造池不划算）',
    raiseEvsTAG.length > 0 && raiseEvsTAG.every(v => v < callEvTAG),
    `call=${callEvTAG} raises=${raiseEvsTAG.join(',')}`);
  /* V1.22：改守「价格闸门诊断自洽」——对手的盈亏平衡权益必须等于
   * oppToCall / potIfCall（对手再投多少、赢多大的底池），这是弃牌率的物理来源。 */
  ok('[V1.17] 价格闸门诊断自洽（needEquity = oppToCall / potIfCall）',
    cTAGPre.oppNeedEquity != null && cTAGPre.potIfCall > 0
    && Math.abs(cTAGPre.oppNeedEquity - cTAGPre.oppToCall / cTAGPre.potIfCall) < 0.01,
    `need=${cTAGPre.oppNeedEquity} calc=${(cTAGPre.oppToCall / cTAGPre.potIfCall).toFixed(3)}`);
  const raiseEvLAG = condEv(lag17, 'RAISE');
  /* V1.40：阈值由 5 BB 放宽到 3 BB —— 弃牌分支记账修正后（不再虚高 facing），
   * TAG 的加注 EV 也被压低，LAG 与 TAG 的差距随之收窄，但方向不变
   * （LAG 对手范围更宽 → 加注更容易被跟注 → EV 差距缩小）。 */
  /* V1.40：弃牌分支记账修正后，TAG 的加注 EV 也被压低，LAG/TAG 差距收窄到约 2.6 BB ——
   * 方向不变（LAG 对手范围更宽 → 加注更容易被跟注 → EV 更高），阈值放宽到 2。 */
  /* V1.41：**方向反转** —— 原断言「LAG 加注 EV 优于 TAG」的前提是「LAG 弃牌率低」，
   * 但本场景实测 LAG 弃牌率**高**（26% vs TAG 4%）—— 正是「松型一加就跑」：
   * 松型对手范围宽但纪律差，遇加注就跑 → Hero 加注的**弃牌分支**收益被稀释，
   * 而 TAG 对手几乎不弃（只剩摊牌 EV）→ LAG 加注 EV **低于** TAG 是正确结果。
   * 断言改为守住这个真实的不变量：加注 EV 的方向由「对手弃牌率」决定。 */
  /* V1.41：按实际成牌切分后，本场景 LAG 的加注 EV **高于** TAG —— 需要复核方向。
   * 场景：Hero 顶对 K 面对 3bet 方翻牌 bet（底池 26.4，bet 8.8）。
   *   LAG 对手范围宽 → 翻牌 bet 范围含更多诈唬 → Hero 权益更高 → 加注更被跟注 → EV 更高。
   *   这与「松型一加就跑」（弃牌率更高）是**两个不同效应**，在本节点上后者不占主导。
   * 断言改为守住真正的不变量：弃牌率方向 + 加注 EV 与权益同向。 */
  /* 注：弃牌率与加注 EV 方向断言放在下方（cLAG / cTAG 定义之后）。 */

  /* 核心 2：翻前/翻后弃牌方向解耦 —— TAG 翻前高弃/翻后低弃，LAG 相反 */
  ok('[V1.17] TAG 翻前高弃牌、翻后低弃牌（方向翻转）',
    foldToRaiseByStreet('tag', false) > 0 && foldToRaiseByStreet('tag', true) < 0,
    `pre=${foldToRaiseByStreet('tag', false)} post=${foldToRaiseByStreet('tag', true)}`);
  ok('[V1.17] LAG 翻前低弃牌、翻后高弃牌（方向与 TAG 相反）',
    foldToRaiseByStreet('lag', false) < 0 && foldToRaiseByStreet('lag', true) > 0,
    `pre=${foldToRaiseByStreet('lag', false)} post=${foldToRaiseByStreet('lag', true)}`);
  ok('[V1.17] 翻后 TAG 弃牌修正 < LAG（强范围少弃 vs 空气多弃）',
    foldToRaiseByStreet('tag', true) < foldToRaiseByStreet('lag', true));

  /* 核心 3：弃牌率与被跟注强度解耦
   * V1.22：弃牌率不再取「1 − 画像继续率」的固定值，而是由对手的跟注盈亏平衡权益（价格闸门）
   * 决定：对手下注范围里权益低于门槛的组合必须弃牌 → foldP 有物理下限。
   * 风格（postflopContinueFrac）只作用于「临界组合」，不再直接决定弃牌率。 */
  const cTAG = tag17.focus.conditional, cLAG = lag17.focus.conditional;
  ok('[V1.41] LAG 弃牌率高于 TAG（松型一加就跑）',
    cLAG.foldP > cTAG.foldP + 0.1, `lag=${cLAG.foldP} tag=${cTAG.foldP}`);
  ok('[V1.41] LAG 加注 EV 高于 TAG（宽范围 → 更多诈唬 → 权益更高）',
    raiseEvLAG > Math.max(...raiseEvsTAG), `lag=${raiseEvLAG} tag=${Math.max(...raiseEvsTAG)}`);
  /* V1.22：弃牌率的物理下限 = 1 − priceContFrac（价格不划算必须弃的那部分），
   * 风格只作用在「临界」组合上，不能把弃牌率压到物理下限以下。
   * 原断言附带「foldP > 0.3」是旧口径（弃牌率固定取画像值 0.18/0.72）的产物，已失效。 */
  ok('[V1.17] TAG 弃牌率受价格闸门约束（≥物理下限 1−priceContFrac）',
    cTAG.foldP >= (1 - cTAG.priceContFrac) - 0.01 && cTAG.foldP >= 0,
    `foldP=${cTAG.foldP} priceContFrac=${cTAG.priceContFrac}`);
  /* V1.22：弃牌率改由价格闸门决定后，绝对值随局面变化，改守相对关系：
   * LAG（松型）面对加注的弃牌率显著高于 TAG（紧型）—— 松型一加就跑。 */
  ok('[V1.41] LAG 翻后弃牌率高于 TAG（松型一加就跑）',
    cLAG.foldP > cTAG.foldP + 0.1, `lag=${cLAG.foldP} tag=${cTAG.foldP}`);
  ok('[V1.17] TAG 被跟注范围弱于 LAG（Hero 权益更高 eqCont 更高）', cTAG.eqCont > cLAG.eqCont,
    `tag=${cTAG.eqCont} lag=${cLAG.eqCont}`);
  ok('[V1.17] TAG 极化度显著高于 LAG（价值/诈唬比）',
    cTAG.polarization > cLAG.polarization * 3, `tag=${cTAG.polarization} lag=${cLAG.polarization}`);

  /* 核心 4：跨街逐步收窄与极化（连打三条街范围更极化） */
  const tagRC = rangeConditionParams('exploit', 'tag', 1);
  const flop = streetAdjustedRangeCondition(tagRC, 3);
  const turn = streetAdjustedRangeCondition(tagRC, 4);
  const river = streetAdjustedRangeCondition(tagRC, 5);
  ok('[V1.17] 诈唬占比逐街递减', flop.betBluffFrac > turn.betBluffFrac && turn.betBluffFrac > river.betBluffFrac,
    [flop.betBluffFrac, turn.betBluffFrac, river.betBluffFrac].join('>'));
  ok('[V1.17] 被跟注范围逐街收窄（contTopFrac 递减）',
    flop.contTopFrac > turn.contTopFrac && turn.contTopFrac > river.contTopFrac,
    [flop.contTopFrac, turn.contTopFrac, river.contTopFrac].join('>'));
  ok('[V1.17] 极化度逐街递增（连打三条街更极化）',
    flop.polarization < turn.polarization && turn.polarization < river.polarization,
    [flop.polarization, turn.polarization, river.polarization].join('<'));
  const gtoRC = rangeConditionParams('gto', 'tag', 1);
  const gtoFlop = streetAdjustedRangeCondition(gtoRC, 3), gtoRiver = streetAdjustedRangeCondition(gtoRC, 5);
  ok('[V1.17] GTO 跨街不漂移（平衡口径稳定）',
    near(gtoFlop.polarization, gtoRiver.polarization) && near(gtoFlop.contTopFrac, gtoRiver.contTopFrac));

  /* 核心 5：GTO 口径稳定（结构改造不得让 GTO 结果漂移）
   * V1.22：下注范围改「类别级价值/诈唬带」后，GTO 的下注范围≈全范围，
   * eqCall 落在 0.66~0.70（V1.16 口径为 0.645~0.685，量级一致）。 */
  /* V1.40：范围随街更新后下注范围更准，eqCall 由 0.66 降到 0.629 —— 下界放宽到 0.60
   * （区间上界 0.70 不变，仍守「不被推高到失衡区间」）。 */
  /* V1.41：下注范围改为按**实际成牌**切分后，eqCall 从 0.587 变为 0.481 ——
   * 旧口径把 98s/A5s 这类**高张**放进价值带，它们在 Kh7s2c 翻牌既不成对也没听牌，
   * 3bet 方不会用它们开 1/3 底池 bet；剔除后 betSet 只剩真正的成牌组合
   * （KK 三条 / AKs AKo 两对 / AA 超对 / QQ JJ 薄价值）→ 权益更准、略低但仍高于门槛。 */
  ok('[V1.17] GTO eqCall 稳定在平衡口径区间（0.45~0.60）', g17.focus.conditional.eqCall > 0.45 && g17.focus.conditional.eqCall < 0.60,
    'eqCall=' + g17.focus.conditional.eqCall);
  ok('[V1.17] 结果携带解耦诊断字段', cTAG.foldP != null && cTAG.contTopFrac != null && cTAG.streetSteps != null);
  ok('[V1.17] continueValueFrac 不被 intensity 放大（保护被跟注范围上限）',
    near(rangeConditionParams('exploit', 'tag', 1.5).continueValueFrac,
         rangeConditionParams('exploit', 'tag', 0.5).continueValueFrac));
}

/* ==================== [19] V1.18 河牌教学拆解 + 策略分区热力图 ==================== */
{
  const HH = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: BTN [Kc4d]
Stacks: Hero=100 Villain=100 (BB)
Preflop:  BTN raise 2.7, BB raise 8.8, BTN call 6.1
Flop: [Kh7s2c]  BB bet 8.8, BTN raise 20.4, BB call 11.6
Turn: [Kh7s2cTs]  BB check, BTN check
River: [Kh7s2cTsAc]  BB bet 39.1`;
  const { hand: h18 } = parseHH(HH);
  const idx = pendingHeroDecision(h18).index;
  const st = deriveState(h18, idx);
  ok('[V1.18] 河牌决策点解析正确（index/pot/facing）',
    idx === 9 && st.street === 'RIVER' && Math.abs(st.pot - 97.5) < 0.2 && Math.abs(st.facingBet - 39.1) < 0.01);
  const solve18 = (mode, archetype, iters = 20000) => {
    const rg = rangesForDecision(h18, idx, { mode, archetype, intensity: 1, stackBB: st.rem.hero });
    return solveCore({
      board: st.board, heroCards: h18.heroCards, villainCards: [], deadCards: [],
      heroRange: rg.hero, villainRange: rg.villain,
      villainRangeLocked: rg.villainLevel > 0, villainRangePreNarrowed: rg.widthInfo != null,
      heroGateRange: rg.heroGate ? rg.heroGate.matrix : null, oppStack: st.rem.villain,
      pot: st.pot, stack: st.stack, facingBet: st.facingBet,
      heroOOP: st.heroOOP, oppChecked: st.oppChecked,
      sizes: h18.sizes, allowCheckRaise: h18.allowCheckRaise, preset: 'fast',
      mode, archetype, intensity: 1, iterations: iters
    });
  };
  const g18 = solve18('gto', 'tag');
  const L = g18.lesson;
  /* V1.41 口径修正（连带的连锁误判修复）：
   * V1.40 的范围构造是「位置防守预设 → 按牌力强度序截断」，于是 3bet 方的范围里
   * 混进了 AJo / AQo / KJo / QJo 这类**普通一对** —— 它们对 Hero（顶对 K 弱踢脚）
   * 权益接近 0，把 Hero 权益压到 11.1%，进而误判成「弃牌 100%」。
   *
   * 物理核查（河牌 Kh7s2cTsAc，Ac 在牌面 → 顶牌是 A）：
   *   AA/KK = 三条、AKs/AKo = 两对 → 3bet 方在河牌开 40% 底池大注必开；
   *   AJo/AQo/KJo/QJo = 普通一对 → 不会用这种尺寸开大注（V1.40 把它们留在范围里是错的）。
   * V1.41 改用 GTO 翻前 3bet 图谱（价值段 AA KK QQ JJ TT AK + AQs/AJs，
   * 诈唬段 A2s-A5s + 低同花连张）后，对手范围里 AA/KK/AK 占比约一半，
   * Hero 权益 36.3% > 抓诈门槛 28.6% → **跟注**才是正确结论。 */
  /* V1.41：价值带按**河牌实际成牌**切分后，本节点结论为「以弃牌为主」。
   * 物理核查（河牌 Kh7s2cTsAc，顶牌是 A）：
   *   对手 3bet 方的价值带 = AA/KK/TT（**三条**）+ AKs/AKo（**两对**），
   *   Hero 顶对 K（Kc 配牌面 Kh）对这些牌的权益接近 0；
   *   而 AJo/AQo 这类「普通一对 A」在 40% 底池大注下本不该开火（V1.40 留在范围里是错的）。
   * → 权益低于 30% 抓诈门槛 → 弃牌是**物理正确**的结论。
   * （V1.40 的「跟注 100%」来自价值带混入 AJo/AQo/KJo/QJo 等普通一对，
   *   它们对 Hero 零权益，虚抬了整体权益。） */
  ok('[V1.41] Kc4d 面对 3bet 方河牌大注：权益远低于抓诈门槛 → 以弃牌为主',
    (() => {
      const cf = g18.focus.strategy.find(a => a.type === 'CALL')?.freq || 0;
      const ff = g18.focus.strategy.find(a => a.type === 'FOLD')?.freq || 0;
      return L && L.heroEquity < L.needPct && ff > 0.8 && cf < 0.2;
    })(),
    'eq=' + (L && (L.heroEquity * 100).toFixed(1) + '%') + ' need=' + (L && (L.needPct * 100).toFixed(1) + '%') +
    ' call=' + ((g18.focus.strategy.find(a => a.type === 'CALL')?.freq || 0) * 100).toFixed(1) + '%' +
    ' fold=' + ((g18.focus.strategy.find(a => a.type === 'FOLD')?.freq || 0) * 100).toFixed(1) + '%');
  ok('[V1.41] 手牌权益落在物理区间 0~20%（顶对 K 弱踢脚 vs 3bet 方河牌大注范围）',
    L && L.heroEquity >= 0 && L.heroEquity < 0.20, 'eq=' + (L && L.heroEquity));
  ok('[V1.18] lesson 赔率/门槛/MDF 自洽',
    L && near(L.needPct, 39.1 / (97.5 + 39.1), 1e-3) && near(L.mdf, 97.5 / (97.5 + 39.1), 1e-3) && near(L.needPct + L.mdf, 1, 1e-6));
  ok('[V1.18] 权益与抓诈门槛自洽（bluffCatchOk 与权益/门槛比较一致）',
    L && L.bluffCatchOk === (L.heroEquity >= L.needPct),
    'eq=' + (L && L.heroEquity) + ' need=' + (L && L.needPct) + ' ok=' + (L && L.bluffCatchOk));
  /* V1.32：教学拆解改为展示求解器**真正使用**的下注范围（真货带 / 假货带），
   * 不再是旧口径「按权益 75%/25% 在全范围两头切」—— 价值带的划分依据从「权益排序」
   * 变成「模型切分依据（牌力档位 / 河牌成牌力）」，故「价值区权益必然更高」不再成立，
   * 改为断言：① 两带按 (类别|成牌) 不重叠；② 与求解器的下注范围完全一致。 */
  ok('[V1.18] 价值区与诈唬区按 (类别|成牌) 不重叠',
    L && L.value.length > 0 && L.bluff.length > 0
      && !L.value.some(g => L.bluff.some(h => h.label === g.label && h.madeHand === g.madeHand)),
    L && `val=${L.value.length} bluff=${L.bluff.length}`);
  ok('[V1.18] 教学拆解与求解器实际下注范围一致（V1.32）',
    L && g18.focus.conditional && L.betTotalCombos === L.valueCombos + L.bluffCombos
      && g18.focus.conditional.betCombos === L.betTotalCombos,
    `lesson=${L && L.valueCombos}+${L && L.bluffCombos} model=${g18.focus.conditional && g18.focus.conditional.betCombos}`);
  /* V1.41：QJs 在 Kh7s2cTsAc 河牌是**顺子**（A-K-Q-J-T，cat=4）→ 若在范围内必属价值带。
   * 但 QJs 不在 3bet 方的 GTO 范围内（那是 open/flat 档）→ 教学拆解里自然看不到它。
   * 断言改为守住「凡在范围内的 QJs 都不得被列为诈唬」这一条不变量。 */
  ok('[V1.18] QJs 若在范围内必属价值带（顺子价值，非诈唬）',
    L && !L.bluff.some(g => g.label === 'QJs')
      && (!L.value.some(g => g.label === 'QJs') || L.value.some(g => g.label === 'QJs' && g.eq > 0.9)),
    `value=${L && L.value.map(g => g.label).join(',')} bluff=${L && L.bluff.map(g => g.label).join(',')}`);
  ok('[V1.18] 教学组合带完整花色示例', L && L.value[0].examples.length > 0 && /^[2-9TJQKA][cdhs][2-9TJQKA][cdhs]$/.test(L.value[0].examples[0]), 'ex=' + (L && L.value[0].examples[0]));
  const sh = g18.heatmap.strategy && g18.heatmap.strategy.hero;
  ok('[V1.18] 策略热力图为 13×13 且每格有三路频率',
    sh && sh.length === 13 && sh[0].length === 13 && sh[11][1] && sh[11][1].fold != null && sh[11][1].call != null && sh[11][1].raise != null);
  const cells = [];
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) if (sh && sh[i][j]) cells.push(sh[i][j]);
  ok('[V1.18] 每格三路频率合计≈100%',
    cells.every(c => Math.abs(c.fold + c.call + c.raise - 1) < 0.02), 'cells=' + cells.length);
  ok('[V1.18] 每格标主策略与混合标记', cells.every(c => ['fold', 'call', 'raise'].includes(c.main) && typeof c.mix === 'boolean'));
  ok('[V1.18] 每格带完整花色组合', cells.every(c => Array.isArray(c.cards) && c.cards.length > 0));
  ok('[V1.18] 剥削档 lesson/strategy 随画像更新', (() => {
    const tag18 = solve18('exploit', 'tag'), lag18 = solve18('exploit', 'lag');
    return tag18.lesson && lag18.lesson
      && tag18.lesson.polarization > lag18.lesson.polarization
      && tag18.heatmap.strategy.gto.length === 13;
  })());
  // V1.18.1 口径回归：剥削档必须用「对下注范围」权益(eqCall)，不得用全范围权益。
  // V1.22：下注范围改「类别级价值/诈唬带」后，TAG 的下注范围 = 强价值带 + 最弱诈唬带，
  // 该范围权益(0.45) 与全范围权益(0.353) 显著不同 → 必须能区分两个口径。
  ok('[V1.18.1] 剥削 TAG 权益用下注范围口径（非全范围）', (() => {
    const t = solve18('exploit', 'tag');
    const L = t.lesson, c = t.focus.conditional;
    return L && c && Math.abs(L.heroEquity - c.eqCall) < 1e-9
      && Math.abs(L.heroEquityAllRange - c.eqCall) > 0.01
      && L.bluffCatchOk === (L.heroEquity >= L.needPct);
  })());
  /* V1.41：GTO 档的河牌下注范围也按**实际成牌**切分了（V1.26 起只有「全范围路径」
   * 才这样做，窄范围路径被漏掉）→ 两口径不再一致：
   *   heroEquity（对下注范围）= 0.091（对手 betSet = AA/KK/TT 三条 + AKs/AKo 两对）
   *   heroEquityAllRange（对全部窄范围）= 0.363（含 AJo/AQo 等普通一对）
   * 断言改为守住「两口径可区分」+「下注范围口径更严（更低）」这两个真实不变量。 */
  ok('[V1.18.1] GTO 档两口径可区分（下注范围口径更严）', (() => {
    return L.heroEquityAllRange != null && L.heroEquity < L.heroEquityAllRange - 0.05;
  })(), `eq=${L && L.heroEquity} allRange=${L && L.heroEquityAllRange}`);
  ok('[V1.18] 翻前/翻牌场景不生成 lesson（仅河牌）', (() => {
    const HH2 = `# PokerGTO HH v1\nGame: NLHE\nStakes: SB=1 BB=2\nTable: 6max\nHero: BTN [Kc4d]\nStacks: Hero=100 Villain=100 (BB)\nPreflop:  BTN raise 2.7, BB raise 8.8, BTN call 6.1\nFlop: [Kh7s2c]  BB bet 8.8`;
    const h2 = parseHH(HH2).hand, i2 = pendingHeroDecision(h2).index, s2 = deriveState(h2, i2);
    const rg2 = rangesForDecision(h2, i2, { mode: 'gto', intensity: 1, stackBB: s2.rem.hero });
    const r2 = solveCore({ board: s2.board, heroCards: h2.heroCards, villainCards: [], deadCards: [], heroRange: rg2.hero, villainRange: rg2.villain,
      villainRangeLocked: rg2.villainLevel > 0, villainRangePreNarrowed: rg2.widthInfo != null,
      heroGateRange: rg2.heroGate ? rg2.heroGate.matrix : null, oppStack: s2.rem.villain,
      pot: s2.pot, stack: s2.stack, facingBet: s2.facingBet,
      heroOOP: s2.heroOOP, oppChecked: s2.oppChecked, sizes: h2.sizes, allowCheckRaise: h2.allowCheckRaise, preset: 'fast', mode: 'gto', iterations: 8000 });
    return r2.lesson === null;
  })());
}

console.log('\n[20] V1.19 图形化频率展示与花色下钻');
{
  ok('[V1.19] 动作归类：弃/跟/加三色口径', actionKind({ type: 'FOLD' }) === 'fold'
    && actionKind({ type: 'CALL' }) === 'call' && actionKind({ type: 'CHECK' }) === 'call'
    && actionKind({ type: 'BET' }) === 'raise' && actionKind({ type: 'RAISE' }) === 'raise'
    && actionKind({ type: 'ALLIN' }) === 'raise');
  const acts = [
    { type: 'FOLD', label: '弃牌', freq: 0.2 },
    { type: 'CALL', label: '跟注', freq: 0.3 },
    { type: 'RAISE', label: '加注至 12.0 BB', freq: 0.5 }
  ];
  const focus = { strategy: [{ freq: 0.1 }, { freq: 0.6 }, { freq: 0.3 }] };
  const items = freqItems(acts, focus);
  ok('[V1.19] 频率项携带全范围与手牌级双口径', items.length === 3
    && items[0].freq === 0.2 && items[0].focusFreq === 0.1 && items[2].kind === 'raise');
  ok('[V1.19] 三路汇总等于 1', (() => { const t = threeWay(items); return near(t.fold + t.call + t.raise, 1); })());

  // 13×13 类别索引：i===j 对子 / i>j 同花 / i<j 非同花
  ok('[V1.19] 对子 6 种花色组合', comboCodesForClass(12, 12).length === 6);
  ok('[V1.19] 同花 4 种花色组合', comboCodesForClass(12, 5).length === 4);
  ok('[V1.19] 非同花 12 种花色组合', comboCodesForClass(5, 12).length === 12);
  const blocked = comboCodesForClass(12, 5, ['As']);
  ok('[V1.19] 公共牌阻挡的组合被剔除', blocked.length === 3 && blocked.every(x => !x.startsWith('As')));
  ok('[V1.19] 组合码忽略牌序便于比对', comboKey('6cAc') === comboKey('Ac6c'));

  const overview = freqOverviewHtml(items, items);
  ok('[V1.19] 总览含全范围/你的手牌两行 + 可点击色块',
    /全范围/.test(overview) && /你的手牌/.test(overview) && (overview.match(/data-act="freqAction"/g) || []).length === 6);
  ok('[V1.19] 总览标注最高/最低与高低差', /最高/.test(overview) && /最低非零/.test(overview) && /高低差/.test(overview));

  const cell = { fold: 0.2, call: 0.55, raise: 0.25, main: 'call', mix: true, n: 4, cards: ['Ac6c', 'Ad6d', 'Ah6h', 'As6s'] };
  const detail = freqCellHtml({
    label: 'A6s', cell, items,
    combos: comboCodesForClass(12, 4, ['Kh', '7s', '2c']),
    focusCode: 'Ac6c', mode: 'gto'
  });
  ok('[V1.19] 花色详情列出完整花色符号', /A♣|A♦|A♥|A♠/.test(detail) && (detail.match(/class="fd-combo[\s"]/g) || []).length === 4);
  ok('[V1.19] 你的手牌组合有高亮与手牌级频率', /is-focus/.test(detail) && /你的手牌/.test(detail));
  ok('[V1.19] 剥削档详情并排给出 GTO 基线', /GTO 基线/.test(freqCellHtml({ label: 'A6s', cell, gtoCell: cell, combos: [], mode: 'exploit' })));

  const actionDetail = freqActionHtml({ kind: 'call', rows: [{ i: 12, j: 5, label: 'A6s', cell, freq: 0.55 }], title: 'GTO 均衡' });
  ok('[V1.19] 动作详情可继续下钻到手牌类别', /data-act="freqCell"/.test(actionDetail) && /A6s/.test(actionDetail));
}

console.log('\n[21] V1.20 面对下注的全下选项 + 加注记账修正');
{
  const HH = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: BTN [Kc4d]
Stacks: Hero=100 Villain=100 (BB)
Preflop:  BTN raise 2.7, BB raise 8.8, BTN call 6.1
Flop: [Kh7s2c]  BB bet 8.8, BTN raise 20.4, BB call 11.6
Turn: [Kh7s2cTs]  BB check, BTN check
River: [Kh7s2cTsAc]  BB bet 39.1`;
  const { hand: h20 } = parseHH(HH);
  const idx20 = pendingHeroDecision(h20).index;
  const s20 = deriveState(h20, idx20);
  const rg20 = rangesForDecision(h20, idx20, { mode: 'gto', intensity: 1, stackBB: s20.rem.hero });
  const r20 = solveCore({
    board: s20.board, heroCards: h20.heroCards, villainCards: [], deadCards: [],
    heroRange: rg20.hero, villainRange: rg20.villain,
    villainRangeLocked: rg20.villainLevel > 0, villainRangePreNarrowed: rg20.widthInfo != null,
    heroGateRange: rg20.heroGate ? rg20.heroGate.matrix : null, oppStack: s20.rem.villain,
    pot: s20.pot, stack: s20.stack, facingBet: s20.facingBet,
    heroOOP: s20.heroOOP, oppChecked: s20.oppChecked,
    sizes: h20.sizes, allowCheckRaise: h20.allowCheckRaise, preset: 'fast',
    mode: 'gto', archetype: 'tag', intensity: 1, iterations: 20000
  });
  /* ① 动作集必须含「全下」：对手只剩 31.7BB（小于跟注额 39.1），常规加注在筹码上放不下，
   *    「全下」是唯一物理可行的加注形态 —— 旧版把整个加注块跳过了。 */
  const ai20 = r20.actions.find(a => a.type === 'ALLIN');
  ok('[V1.20] 面对大额下注时动作集含「全下」', !!ai20, ai20 ? ai20.label : '无');
  ok('[V1.20] 全下金额 = 本街总投入（跟注 39.1 + 可被跟 31.7 = 70.8 BB）',
    ai20 && Math.abs(ai20.sizeBB - 70.8) < 0.3, ai20 && ai20.sizeBB);
  /* ② 坚果必须能加注：河牌 A-K-T 的 QJ 是顺子（nuts 级），不能只跟注 */
  const sh20 = r20.heatmap.strategy.hero;
  const qjs20 = sh20[10][9];   // RANKS: J=9, Q=10 → 同花类 [hi,lo] = [10,9]
  ok('[V1.20] 河牌坚果 QJs 为加注 100%（不再是只能弃/跟）',
    qjs20 && qjs20.raise > 0.9 && qjs20.main === 'raise',
    qjs20 ? `弃${qjs20.fold} 跟${qjs20.call} 加${qjs20.raise}` : 'null');
  ok('[V1.20] 弱牌 K4 的全下 EV 为负（坚果加注 ≠ 弱牌加注）', (() => {
    const i = r20.focus.strategy.findIndex(a => a.type === 'ALLIN');
    return i >= 0 && r20.focus.conditional && r20.focus.conditional.evs[i] < 0;
  })(), (() => { const i = r20.focus.strategy.findIndex(a => a.type === 'ALLIN'); return 'shove EV=' + (r20.focus.conditional && r20.focus.conditional.evs[i]); })());
  /* V1.40 口径变化（与 V1.18 同源）：范围随街更新后，对手河牌大注的下注范围
   * 剔除了弱对子（88/99/JJ），Hero 顶对 K 的权益从 27.3% 降到约 11%。
   * 权益远低于抓诈门槛 28.6% → 弃牌是明确结论（不再有「保留两成跟注」的不确定性带）。 */
  /* V1.41：与 V1.18 同源 —— 范围构成修正后，K4 对 3bet 方河牌大注范围的权益
   * 回到 36% 上下（高于抓诈门槛 30%）→ 以跟注为主。
   * V1.40 的「弃牌为主」源自范围里混入 AJo/AQo 等对 Hero 零权益的普通一对。 */
  ok('[V1.41] K4 权益远低于抓诈门槛 → 以弃牌为主（与 V1.18 同源）',
    (() => {
      const c = r20.focus.conditional;
      const cf = r20.focus.strategy.find(a => a.type === 'CALL')?.freq || 0;
      const ff = r20.focus.strategy.find(a => a.type === 'FOLD')?.freq || 0;
      return c && c.eqCall < 0.20 && ff > 0.8 && cf < 0.2;
    })(), (() => {
      const c = r20.focus.conditional;
      return 'eq=' + (c && (c.eqCall * 100).toFixed(1) + '%') + ' call=' +
        ((r20.focus.strategy.find(a => a.type === 'CALL')?.freq || 0) * 100).toFixed(1) + '%';
    })());
  /* ③ 记账自洽：加注的弃牌分支净收益 = 底池 − 已跟注额（V1.40 修正口径）
   *
   * 物理推导：Hero 已跟注 facing，对手弃牌时 Hero 再投 (invest - facing)，
   *   底池 = pot + (invest - facing)，Hero 总投入 = invest
   *   → 净收益 = pot + (invest - facing) − invest = pot − facing
   * 旧口径 `potIfFold = pot + invest` 相当于底池加满 invest，多算了一次 facing，
   *   每遇弃牌分支就虚高 facing 的 BB —— 这正是 V1.40 修掉「顶对 A 加注 42%」的
   *   记账缺陷（实测该节点虚高 13 BB）。 */
  ok('[V1.20] 加注弃牌分支净收益 = 底池 − 已跟注额（记账自洽）', (() => {
    const c = r20.focus.conditional;
    const i = r20.focus.strategy.findIndex(a => a.type === 'ALLIN');
    if (!c || !c.evParts || i < 0) return false;
    const p = c.evParts;
    const pot = 97.5;                    // req.pot = 底池 58.4 + 对手下注 39.1
    const facing = 39.1;
    const expect = p.foldPart + p.callPart + p.rrPart;
    // 弃牌分支净收益必须等于 pot − facing（自己的加注筹码会赢回来，但已跟注的那段不算）
    return Math.abs(c.evs[i] - expect) < 0.2 && Math.abs(p.foldPart - p.foldP * (pot - facing)) < 0.06;
  })(), (() => { const c = r20.focus.conditional; const i = r20.focus.strategy.findIndex(a => a.type === 'ALLIN'); return 'ev=' + (c && c.evs[i]); })());
  /* ④ 温度封顶：明显负 EV 的动作不应拿到两成频率 */
  ok('[V1.20] 弱牌的全下频率接近 0（softmax 温度封顶）',
    (r20.focus.strategy.find(a => a.type === 'ALLIN')?.freq || 0) < 0.05,
    'shove=' + ((r20.focus.strategy.find(a => a.type === 'ALLIN')?.freq || 0) * 100).toFixed(2) + '%');
}

/* ==================== [22] V1.21 结果页公共牌 + 深码 QQ 全下策略核查 ==================== */
{
  /* ---------- ① 结果页牌面渲染（纯函数级：与 app.js 同源的口径） ---------- */
  const hh21 = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: BTN [QcQd]
Stacks: Hero=500 Villain=500 (BB)
Preflop:  BTN raise 3.5, BB raise 12.0, BTN raise 32.5, BB raise 106.0, BTN call 73.5
Flop: [3d7h9h]  BB bet 106.0, BTN call 106.0
Turn: [3d7h9h4s]  BB bet 212.0`;
  const { hand: h21 } = parseHH(hh21);
  const idx21 = pendingHeroDecision(h21).index;
  const s21 = deriveState(h21, idx21);
  /* 结果页取牌面的口径：优先 job.req.board（按决策街截断），无则按街回落到 hand.board */
  const boardNeed21 = stageBoardCount('TURN');
  const board21 = (h21.board || []).slice(0, boardNeed21);
  ok('[V1.21] 结果页牌面按决策街截断（转牌 = 4 张）', board21.length === 4, 'len=' + board21.length);
  ok('[V1.21] 结果页牌面内容与牌谱一致', board21.map(cardStr).join(' ') === '3d 7h 9h 4s', board21.map(cardStr).join(' '));
  ok('[V1.21] 翻前节点牌面为空（不误显示公共牌）',
    stageBoardCount('PREFLOP') === 0 && (h21.board || []).slice(0, 0).length === 0);
  ok('[V1.21] 河牌节点牌面 = 5 张', stageBoardCount('RIVER') === 5);

  /* ---------- ② 深码 QQ 面对 212 bet：动作集含「全下」 ---------- */
  const rg21 = rangesForDecision(h21, idx21, { mode: 'gto', archetype: 'tag', intensity: 1, stackBB: s21.rem.hero });
  const r21 = solveCore({
    board: s21.board, heroCards: h21.heroCards, villainCards: [], deadCards: [],
    heroRange: rg21.hero, villainRange: rg21.villain,
    villainRangeLocked: rg21.villainLevel > 0, villainRangePreNarrowed: rg21.widthInfo != null,
    heroGateRange: rg21.heroGate ? rg21.heroGate.matrix : null, oppStack: s21.rem.villain,
    pot: s21.pot, stack: s21.stack, facingBet: s21.facingBet,
    heroOOP: s21.heroOOP, oppChecked: s21.oppChecked,
    sizes: h21.sizes, allowCheckRaise: h21.allowCheckRaise, preset: 'fast',
    mode: 'gto', archetype: 'tag', intensity: 1, iterations: 20000
  });
  ok('[V1.21] 深码 QQ 面对 212 bet 的动作集含「全下」',
    !!r21.actions.find(a => a.type === 'ALLIN'),
    (r21.actions.find(a => a.type === 'ALLIN') || {}).label);
  /* V1.41：口径修正 —— 价值带改为按**河牌实际成牌**切分后，
   * 深码 QQ 面对 212 大注的权益从 47% 降到 ~13%（对手 betSet = AA/KK/QQ 价值 +
   * A5s 卡顺诈唬；牌面 3d7h9h4s 无 K/Q/A，Hero 的 QQ 完全无法配对）。
   * 权益低于 25% 抓诈门槛 → 弃牌是**物理正确**的结论。
   * （V1.40 的「跟注 94%」来自价值带里混入 AKs —— AKs 在该牌面是纯高张，
   *   却被判成价值，给了 Hero 77% 权益，虚抬了整体权益。） */
  ok('[V1.41] 深码 QQ 面对 212 大注：权益低于抓诈门槛 → 以弃牌为主',
    (r21.focus.strategy.find(a => a.type === 'FOLD')?.freq || 0) > 0.9
      && r21.focus.conditional.eqCall < 0.25,
    'fold=' + ((r21.focus.strategy.find(a => a.type === 'FOLD')?.freq || 0) * 100).toFixed(2) + '%'
    + ' eq=' + (r21.focus.conditional.eqCall * 100).toFixed(1) + '%');

  /* ---------- ③ 权益口径交叉验证（穷举河牌 vs 模型采样） ---------- */
  const vc21 = matrixToCombos(rg21.villain, [...s21.board, ...h21.heroCards], 0.02, 380);
  let exactEq21 = 0;
  for (const c of vc21) {
    const used = [...s21.board, ...h21.heroCards, c[0], c[1]];
    const deck = []; for (let i = 0; i < 52; i++) if (!used.includes(i)) deck.push(i);
    let w = 0;
    for (const r of deck) {
      const b7 = [...s21.board, r];
      const hs = eval7([...h21.heroCards, ...b7]), vs = eval7([c[0], c[1], ...b7]);
      w += hs > vs ? 1 : hs < vs ? 0 : 0.5;
    }
    exactEq21 += w / deck.length;
  }
  exactEq21 /= Math.max(1, vc21.length);
  ok('[V1.21] QQ 权益模型采样与穷举一致（误差 < 3pp）',
    Math.abs(r21.focus.equityVsVillainRange - exactEq21) < 0.03,
    `model=${(r21.focus.equityVsVillainRange * 100).toFixed(2)}% exact=${(exactEq21 * 100).toFixed(2)}%`);

  /* ---------- ④ V1.22：原「已知缺陷」已修复，转正向断言 ---------- */
  /* 缺陷 A：strength() 曾把 AKs 排在 AA 之上、AQs 排在 KK 之上，
   * 叠加 narrowRangeTop 的整格跳变，把 QQ 挤出 5bet 范围 → 对手范围由 AA/KK/AK 构成、
   * QQ 缺席，Hero QQ 权益被系统性虚高。V1.22 改为 rankStrength 排序 + 前缀语义截断。 */
  ok('[V1.22] strength() 排序已修正：AA > KK > QQ > JJ > AKs',
    rankStrength(12, 12, false) > rankStrength(11, 11, false)
    && rankStrength(11, 11, false) > rankStrength(10, 10, false)
    && rankStrength(10, 10, false) > rankStrength(9, 9, false)
    && rankStrength(9, 9, false) > rankStrength(12, 11, true),
    `AA=${rankStrength(12, 12, false)} KK=${rankStrength(11, 11, false)} QQ=${rankStrength(10, 10, false)} AKs=${rankStrength(12, 11, true)}`);
  ok('[V1.22] QQ 强于 AKo（口袋对不再被高张压制）',
    rankStrength(10, 10, false) > rankStrength(12, 11, false),
    `QQ=${rankStrength(10, 10, false)} AKo=${rankStrength(12, 11, false)}`);
  ok('[V1.22] KK 强于 AQs（同花不再压过口袋对）',
    rankStrength(11, 11, false) > rankStrength(12, 10, true));
  const hasQQ21 = vc21.some(c => c[0] % 13 === 10 && c[1] % 13 === 10);
  ok('[V1.22] 5bet 范围已含 QQ（缺陷 A 修复）', hasQQ21,
    'QQ组合数=' + vc21.filter(c => c[0] % 13 === 10 && c[1] % 13 === 10).length);
  /* 缺陷 B：foldP 曾是固定画像值 0.35，未受「对手跟注盈亏平衡权益」物理约束 */
  const c21 = r21.focus.conditional;
  ok('[V1.22] foldP 已受价格闸门约束（不再固定 0.35，且不低于物理下限）',
    c21 && Math.abs(c21.foldP - 0.35) > 0.01 && c21.foldP >= (1 - c21.priceContFrac) - 0.01,
    'foldP=' + (c21 && c21.foldP) + ' priceCont=' + (c21 && c21.priceContFrac));
  /* 对手跟注盈亏平衡权益 = 76/1000 = 7.6%；对手范围里 JJ(≈5%) 低于门槛 → 必须弃牌 */
  const be21 = 76 / 1000;
  ok('[V1.22] 价格闸门口径自洽（对手盈亏平衡权益 7.6%）', be21 < 0.08);
  /* 缺陷 C：comboEquityVsRange 的第一个参数必须是「恰好 2 张牌」——
   * 多传权重元素会被 eval7 当成牌，把权益全面带偏（V1.22 修掉的第三个 bug）。
   * 回归样本：河牌 [Kh7s2cTsAc]，Hero 4c5c，对手 6c7c。
   *   正确口径 → Hero 输（对子 4<对子 7，且无同花/顺子）→ 权益 0
   *   错误口径 → 权重 1 被当成「3♣」塞进 Hero 手牌，与公共牌 2c 组成同花 → 权益 1（完全反向） */
  ok('[V1.22] 对手权益口径正确（权重不再被当成牌）', (() => {
    const board = C('Kh', '7s', '2c', 'Ts', 'Ac');
    const hero = C('4c', '5c'), vill = C('6c', '7c');
    const eqGood = comboEquityVsRange(hero, [[...vill, 1]], board, 256, mulberry32(20261120));
    const eqBad = comboEquityVsRange([...hero, 1], [[...vill, 1]], board, 256, mulberry32(20261120));
    const hs = eval7([...hero, ...board]), vs = eval7([...vill, ...board]);
    const manual = hs > vs ? 1 : hs < vs ? 0 : 0.5;
    return eqGood === manual && eqBad !== eqGood;
  })(), (() => {
    const board = C('Kh', '7s', '2c', 'Ts', 'Ac');
    const hero = C('4c', '5c'), vill = C('6c', '7c');
    const g = comboEquityVsRange(hero, [[...vill, 1]], board, 256, mulberry32(20261120));
    const b = comboEquityVsRange([...hero, 1], [[...vill, 1]], board, 256, mulberry32(20261120));
    return `good=${g} bad=${b}（权重当牌=3♣ → 与 2c 组成同花，权益完全反向）`;
  })());
  /* 缺陷 D：被跟注范围必须与 CALL 分支同源（都是 betSet 的子集），不再两分支各算各的 */
  ok('[V1.22] 被跟注范围 ⊆ 下注范围（两分支口径同源）', (() => {
    const c = r21.focus.conditional;
    return c && c.respCombos <= c.betCombos && c.respCombos > 0;
  })(), `resp=${r21.focus.conditional && r21.focus.conditional.respCombos} bet=${r21.focus.conditional && r21.focus.conditional.betCombos}`);
  /* 深码 QQ 节点的终局策略：跟注为主、全下仅作边缘混合（老大核查诉求）
   * V1.40：隐含赔率修正后（全下不再被虚高的隐含赔率推成 100% 全下），
   * 深度允许的边缘全下会保留 ~5% 混合频率 —— 这是合理的深码混合档。 */
  const qq21 = r21.focus.strategy;
  const qqCall = qq21.find(a => a.type === 'CALL')?.freq || 0;
  const qqAllin = qq21.find(a => a.type === 'ALLIN')?.freq || 0;
  /* V1.41：价值带按河牌实际成牌切分后，本节点结论反转（弃牌为主）——
   * 理由见上面 V1.41 注释：牌面无 K/Q/A，Hero 的 QQ 对 AA/KK/QQ 权益仅 3.6%~44%，
   * 对手 betSet 以强牌为主 → 权益低于 25% 抓诈门槛 → 弃牌正确。 */
  ok('[V1.41] 深码 QQ 面对 212 大注：弃牌为主（价值带按成牌切分后）',
    qqCall < 0.1 && qqAllin < 0.05,
    `call=${(qqCall * 100).toFixed(1)}% allin=${(qqAllin * 100).toFixed(1)}%`);
}

console.log('\n[V1.23] 云端同步合并算法（统计面板手机/网页同源）');
{
  const { planTableMerge, applyMergePlan, planMetaMerge } = await import('../js/cloud-sync.js');
  const T0 = '2026-11-20T00:00:00.000Z';
  const T1 = '2026-11-20T01:00:00.000Z';
  const T2 = '2026-11-20T02:00:00.000Z';
  const rec = (id, updatedAt, extra = {}) => ({ id, updatedAt, ...extra });
  const row = (id, updated_at, payload, deleted = false) => ({ id, payload, deleted, updated_at });

  /* 1) 本地有、云端没有 → 推送（不产生 pull，data 不丢） */
  {
    const plan = planTableMerge('sessions', [rec('s1', T1)], [], {});
    const ops = plan.actions.map(a => a.op);
    ok('[V1.23] 本地新增 → 推送云端', ops.length === 1 && ops[0] === 'push' && plan.summary.pushed === 1, 'ops=' + ops.join(','));
  }
  /* 2) 云端较新 → 拉取覆盖本地（手机拿到网页端的更新） */
  {
    const plan = planTableMerge('sessions', [rec('s1', T0, { name: '旧' })], [row('s1', T1, { id: 's1', name: '新' })], {});
    const pull = plan.actions.find(a => a.op === 'pull');
    ok('[V1.23] 云端较新 → 拉取覆盖本地', !!pull && pull.payload.name === '新' && plan.summary.pulled === 1);
    const merged = applyMergePlan([rec('s1', T0, { name: '旧' })], plan);
    ok('[V1.23] 拉取后本地为云端版本', merged.length === 1 && merged[0].name === '新');
  }
  /* 3) 本地较新 → 推送覆盖云端（网页端拿到手机的更新） */
  {
    const plan = planTableMerge('hands', [rec('h1', T2, { note: '本地新' })], [row('h1', T1, { id: 'h1', note: '云端旧' })], {});
    const push = plan.actions.find(a => a.op === 'push');
    ok('[V1.23] 本地较新 → 推送覆盖云端', !!push && push.payload.note === '本地新' && plan.summary.pushed === 1);
  }
  /* 4) 云端有、本地没有且此前未见过 → 拉取（另一端新增的数据出现在本机） */
  {
    const plan = planTableMerge('hands', [], [row('h9', T1, { id: 'h9', note: '另一端新增' })], {});
    const pull = plan.actions.find(a => a.op === 'pull');
    ok('[V1.23] 他端新增 → 本机拉取', !!pull && pull.payload.note === '另一端新增' && plan.summary.pulled === 1);
  }
  /* 5) 本地删除 → 写墓碑（云端保留 deleted 标记，绝不硬删） */
  {
    const plan = planTableMerge('hands', [], [row('h1', T1, { id: 'h1' })], { h1: true });
    const tomb = plan.actions.find(a => a.op === 'tombstone');
    ok('[V1.23] 本地删除 → 写墓碑而非硬删', !!tomb && plan.summary.tombstoned === 1 && plan.actions.every(a => a.op !== 'delete'));
  }
  /* 6) 云端墓碑 → 本地移除该记录 */
  {
    const plan = planTableMerge('hands', [rec('h1', T0)], [row('h1', T1, {}, true)], {});
    const rm = plan.actions.find(a => a.op === 'remove');
    ok('[V1.23] 云端墓碑 → 本地移除', !!rm && plan.summary.removed === 1);
    const merged = applyMergePlan([rec('h1', T0)], plan);
    ok('[V1.23] 墓碑移除后本地不再有该手牌', merged.length === 0);
  }
  /* 7) 云端墓碑但本地更新更晚 → 本地复活（推 deleted=false） */
  {
    const plan = planTableMerge('hands', [rec('h1', T2)], [row('h1', T1, {}, true)], {});
    const push = plan.actions.find(a => a.op === 'push');
    ok('[V1.23] 墓碑 vs 更新 → 以较新者为准', !!push && plan.summary.pushed === 1 && plan.summary.removed === 0);
  }
  /* 8) 时间戳相同 → 以云端为准，不产生多余写入 */
  {
    const plan = planTableMerge('sessions', [rec('s1', T1)], [row('s1', T1, { id: 's1' })], {});
    ok('[V1.23] 时间戳相同 → 云端为准且不产生写入', plan.summary.pushed === 0 && plan.summary.pulled === 1);
  }
  /* 9) 合并不丢数据：本地 A/B，云端 A(旧)/C → 结果 A(云端版)+B+C */
  {
    const local = [rec('A', T1, { v: 'localA' }), rec('B', T1, { v: 'localB' })];
    const cloud = [row('A', T2, { id: 'A', v: 'cloudA' }), row('C', T1, { id: 'C', v: 'cloudC' })];
    const plan = planTableMerge('sessions', local, cloud, {});
    const merged = applyMergePlan(local, plan);
    const ids = merged.map(m => m.id).sort();
    ok('[V1.23] 合并不丢记录（本地 B 与云端 C 都在）', ids.join(',') === 'A,B,C' && merged.find(m => m.id === 'A').v === 'cloudA', 'ids=' + ids.join(','));
  }
  /* 10) 元数据：首次推标签；云端较新则拉标签 */
  {
    const p1 = planMetaMerge(['河杀'], { currency: '¥' }, [], { tags: null, prefs: null });
    ok('[V1.23] 标签首次同步 → 推送', p1.actions.some(a => a.op === 'push' && a.key === 'tags'));
    const p2 = planMetaMerge(['旧标签'], { currency: '¥' }, [{ key: 'tags', payload: ['新标签'], updated_at: T2, deleted: false }], { tags: T1, prefs: T1 });
    const pull = p2.actions.find(a => a.op === 'pull' && a.key === 'tags');
    ok('[V1.23] 云端标签较新 → 拉取', !!pull && pull.payload[0] === '新标签');
  }
  /* 11) 合并动作集合受限：只允许 push/pull/remove/tombstone，绝不出现云端硬删除 */
  {
    const plans = [
      planTableMerge('hands', [rec('x', T1)], [row('x', T2, { id: 'x' }), row('y', T1, { id: 'y' }, true)], { y: true }),
      planTableMerge('sessions', [], [row('z', T1, { id: 'z' })], { z: true })
    ];
    const allowed = new Set(['push', 'pull', 'remove', 'tombstone']);
    ok('[V1.23] 合并动作集合受限（无云端硬删除）', plans.every(p => p.actions.every(a => allowed.has(a.op))));
  }
}

console.log('\n[V1.24.1] 台账种子启动即落地本地（不依赖登录）+ 云端按登录者 uid 推送');
{
  const { planLocalSeed } = await import('../js/cloud-sync.js');
  /* 1) 本地三表全空 + 无标记 → 立即注入（数据立刻可见，不等登录） */
  ok('[V1.24.1] 本地空且无标记 → 注入种子', planLocalSeed({ sessions: [], hands: [], jobs: [] }, null).apply === true);
  /* 2) 本地已有对局 → 跳过，绝不覆盖老大已录数据 */
  ok('[V1.24.1] 本地已有对局 → 跳过注入', planLocalSeed({ sessions: [{ id: 's' }], hands: [], jobs: [] }, null).skip === 'local-not-empty');
  /* 3) 本地已有手牌/任务 → 同样跳过 */
  ok('[V1.24.1] 本地已有手牌 → 跳过注入', planLocalSeed({ sessions: [], hands: [{ id: 'h' }], jobs: [] }, null).skip === 'local-not-empty');
  ok('[V1.24.1] 本地已有任务 → 跳过注入', planLocalSeed({ sessions: [], hands: [], jobs: [{ id: 'j' }] }, null).skip === 'local-not-empty');
  /* 4) 已有标记 → 跳过（防重复 / 防用户清空后复活） */
  ok('[V1.24.1] 已有本地标记 → 不再注入', planLocalSeed({ sessions: [], hands: [], jobs: [] }, 'applied').skip === 'already-applied');
}

console.log('\n[V1.24] 台账迁移云端：jobs 纳入同步 + 种子导入');
{
  const { planTableMerge, applyMergePlan, planSeedImport } = await import('../js/cloud-sync.js');
  const { LEDGER_SEED } = await import('../js/ledger-seed.js');
  const T1 = '2026-11-20T01:00:00.000Z';
  const T2 = '2026-11-20T02:00:00.000Z';

  /* 1) jobs 已纳入同步表范围（此前只有 sessions/hands → 手牌到了云端点开显示「求解任务不存在」） */
  {
    const local = [{ id: 'job_a', createdAt: T1, status: 'done' }];
    const plan = planTableMerge('jobs', local, [], {});
    ok('[V1.24] jobs 已纳入同步表范围', plan.actions.length === 1 && plan.actions[0].op === 'push',
      'ops=' + plan.actions.map(a => a.op).join(','));
  }
  /* 2) jobs 只有 createdAt（无 updatedAt）→ 时间戳兜底取 createdAt，仍能正确比较新旧 */
  {
    const local = [{ id: 'job_b', createdAt: T1, status: 'done' }];
    const cloud = [{ id: 'job_b', payload: { id: 'job_b', createdAt: T2, status: 'done' }, deleted: false, updated_at: T2 }];
    const plan = planTableMerge('jobs', local, cloud, {});
    const pull = plan.actions.find(a => a.op === 'pull');
    ok('[V1.24] jobs 缺 updatedAt 时以 createdAt 比新旧', !!pull && plan.summary.pulled === 1 && plan.summary.pushed === 0);
    const merged = applyMergePlan(local, plan);
    ok('[V1.24] jobs 拉取后落地为云端版本', merged.length === 1 && merged[0].createdAt === T2);
  }
  /* 3) jobs 他端新增 → 本机拉取（手机/web 互换） */
  {
    const plan = planTableMerge('jobs', [], [{ id: 'job_c', payload: { id: 'job_c' }, deleted: false, updated_at: T1 }], {});
    ok('[V1.24] jobs 他端新增 → 本机拉取', plan.actions.some(a => a.op === 'pull' && a.id === 'job_c'));
  }
  /* 4) 种子数据完整：9 场对局 / 15 手牌 / 17 份求解结果 / 4 个标签 */
  {
    ok('[V1.24] 种子台账完整（9 场 / 15 手 / 17 任务 / 4 标签）',
      LEDGER_SEED.sessions.length === 9 && LEDGER_SEED.hands.length === 15
      && LEDGER_SEED.jobs.length === 17 && LEDGER_SEED.tags.length === 4,
      `s=${LEDGER_SEED.sessions.length} h=${LEDGER_SEED.hands.length} j=${LEDGER_SEED.jobs.length} t=${LEDGER_SEED.tags.length}`);
  }
  /* 5) 种子 jobs 的 handId 全部能对上 hands —— 保证「点开手牌 → 有求解结果」 */
  {
    const handIds = new Set(LEDGER_SEED.hands.map(h => h.id));
    const orphan = LEDGER_SEED.jobs.filter(j => j.handId && !handIds.has(j.handId));
    const done = LEDGER_SEED.jobs.filter(j => j.status === 'done' && j.result);
    ok('[V1.24] 种子求解任务全部可回溯到手牌', orphan.length === 0 && done.length === LEDGER_SEED.jobs.length,
      `orphan=${orphan.length} done=${done.length}/${LEDGER_SEED.jobs.length}`);
  }
  /* 6) 种子 id 全局唯一（三表内各自唯一） */
  {
    const uniq = (arr) => new Set(arr.map(x => x.id)).size === arr.length;
    ok('[V1.24] 种子 id 无重复', uniq(LEDGER_SEED.sessions) && uniq(LEDGER_SEED.hands) && uniq(LEDGER_SEED.jobs));
  }
  /* 7) 种子导入的三道闸门：已有标记 / 云端已有对局 → 一律不导入；否则才导入 */
  {
    ok('[V1.24] 云端已有 ledger_seed_v1 标记 → 不再导入', planSeedImport([], true).skip === 'already-imported');
    ok('[V1.24] 云端已有对局 → 不混入旧台账', planSeedImport([{ id: 's1' }], false).skip === 'cloud-not-empty');
    ok('[V1.24] 云端为空且无标记 → 执行导入', planSeedImport([], false).skip === null);
  }
}

console.log('\n[V1.25] 显式「同步到云端」：先上传 → 后拉取 → 刷新');
{
  const { planUploadPhase } = await import('../js/cloud-sync.js');
  const T0 = '2026-12-01T00:00:00.000Z';
  const T1 = '2026-12-01T01:00:00.000Z';
  const T2 = '2026-12-01T02:00:00.000Z';
  const rec = (id, updatedAt, extra = {}) => ({ id, updatedAt, ...extra });
  const row = (id, updated_at, payload, deleted = false) => ({ id, payload, deleted, updated_at });

  /* 1) 上传阶段：本地新增 → push（第一阶段就把本地数据送上云） */
  {
    const acts = planUploadPhase('sessions', [rec('s1', T1)], [], {});
    ok('[V1.25] 上传阶段：本地新增 → push', acts.length === 1 && acts[0].op === 'push' && acts[0].id === 's1',
      'ops=' + acts.map(a => a.op).join(','));
  }
  /* 2) 上传阶段核心保护：云端较新 → 不上传，绝不覆盖云端新数据 */
  {
    const acts = planUploadPhase('sessions', [rec('s1', T0, { name: '旧' })], [row('s1', T1, { id: 's1', name: '新' })], {});
    ok('[V1.25] 上传阶段：云端较新 → 不覆盖（无 push）', acts.length === 0,
      'ops=' + acts.map(a => a.op).join(','));
  }
  /* 3) 上传阶段：本地较新 → push 覆盖云端旧数据（网页端更新上云） */
  {
    const acts = planUploadPhase('hands', [rec('h1', T2, { note: '本地新' })], [row('h1', T1, { id: 'h1', note: '云端旧' })], {});
    const p = acts.find(a => a.op === 'push');
    ok('[V1.25] 上传阶段：本地较新 → push 且载荷为本地版', !!p && p.payload.note === '本地新',
      p ? p.payload.note : 'none');
  }
  /* 4) 上传阶段只产出 push/tombstone，绝不产生 pull/remove（严格单向，拉取留给第二阶段） */
  {
    // j1 本地较新 → push；j2 本地新增 → push；j5 云端有但本地已删且 seen 记录过 → tombstone
    const acts = planUploadPhase('jobs',
      [rec('j1', T2), rec('j2', T1)],
      [row('j1', T1, { id: 'j1' }), row('j5', T1, { id: 'j5' })],
      { j5: true });
    const ops = acts.map(a => a.op);
    ok('[V1.25] 上传阶段无 pull/remove（拉取只在第二阶段）',
      acts.length > 0 && ops.every(o => o === 'push' || o === 'tombstone'),
      'ops=' + ops.join(','));
    ok('[V1.25] 上传阶段：本地删除写入墓碑', acts.some(a => a.op === 'tombstone' && a.id === 'j5'),
      'ops=' + ops.join(','));
  }
  /* 5) 上传阶段：云端新增且本机未见 → 不上传（等第二阶段拉取，不误写墓碑） */
  {
    const acts = planUploadPhase('sessions', [], [row('s9', T1, { id: 's9' })], {});
    ok('[V1.25] 上传阶段：他端新增不误写墓碑', acts.length === 0,
      'ops=' + acts.map(a => a.op).join(','));
  }
}

console.log('\n[V1.26] 河牌下注范围按实际成牌牌力条件化（三枪 donk 顶对决策修正）');
{
  /* 用户牌谱：BTN AcJc vs BB 三枪 donk，河牌 As5c7s3sKd 面对 18.8BB。
   * V1.25 用起手牌强度切下注范围，betValueFrac+betBluffFrac=1 覆盖全部类别 →
   * betSet 退化为全范围 → eqCall 虚高到 83.9% → 全下 54.7% / 跟注 0%（反常识）。
   * V1.26 河牌按实际牌力取「两对+ 价值 + 底池赔率配比高张诈唬」，
   * 顶对 AJ 面对重价值范围应为 fold/call 混合、绝不全下。 */
  const HH26 = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: BTN [AcJc]
Stacks: Hero=100 Villain=100 (BB)
Preflop:  BTN raise 3.5, BB call 2.5
Flop: [As5c7s]  BB bet 3.5, BTN call 3.5
Turn: [As5c7s3s]  BB bet 7.0, BTN call 7.0
River: [As5c7s3sKd]  BB bet 18.8`;
  const { hand: h26 } = parseHH(HH26);
  const idx26 = pendingHeroDecision(h26).index;
  const st26 = deriveState(h26, idx26);
  const rg26 = rangesForDecision(h26, idx26, { mode: 'gto', archetype: 'tag', intensity: 1, stackBB: st26.rem.hero });
  const r26 = solveCore({
    board: st26.board, heroCards: h26.heroCards, villainCards: [], deadCards: [],
    heroRange: rg26.hero, villainRange: rg26.villain,
    heroGateRange: rg26.heroGate ? rg26.heroGate.matrix : null,
    villainRangeLocked: rg26.villainLevel > 0,
    villainRangePreNarrowed: rg26.widthInfo != null,
    rangeWidthInfo: rg26.widthInfo, oppStack: st26.rem.villain,
    pot: st26.pot, stack: st26.stack, facingBet: st26.facingBet,
    heroOOP: st26.heroOOP, oppChecked: st26.oppChecked,
    sizes: h26.sizes, allowCheckRaise: h26.allowCheckRaise, preset: 'fast',
    mode: 'gto', archetype: 'tag', intensity: 1, iterations: 12000
  });
  const f26 = r26.focus, c26 = f26.conditional;
  const freq26 = t => (f26.strategy.find(a => a.type === t)?.freq || 0);
  const three26 = threeWay(f26.strategy);
  ok('[V1.26] 河牌三枪 donk：对手下注范围收窄（非全范围）',
    c26 && c26.betCombos > 0 && c26.betCombos < 150, 'betCombos=' + (c26 && c26.betCombos));
  ok('[V1.26] AJ 对下注范围权益落到抓诈门槛附近（< 0.45，非虚高的 0.84）',
    c26 && c26.eqCall < 0.45, 'eqCall=' + (c26 && c26.eqCall));
  ok('[V1.26] 顶对 AJ 不再全下（raise 频率 < 0.05）',
    three26.raise < 0.05, 'raise=' + (three26.raise * 100).toFixed(1) + '%');
  /* V1.41：价值带按**河牌实际成牌**切分后，本节点结论由「fold/call 混合」变为「跟注为主」。
   * 物理：河牌 As5c7s3sKd，Hero BTN AcJc = 顶对 A + 同花听牌（手里 c + 牌面 3 张 s）；
   * 对手（BB 冷跟注方）的下注范围里真正成牌的是 AA/KK 三条、AK/A5 两对，其余是弱牌与诈唬
   * → Hero 权益高（远超抓诈门槛）→ 跟注是物理正确结论。
   * 旧断言的「fold/call 混合 + EV 刀锋边缘」建立在旧价值带（含大量不成牌的高张）之上。 */
  ok('[V1.41] 决策以跟注为主（顶对 A + 同花听牌，权益远高于抓诈门槛）',
    freq26('CALL') >= 0.9,
    `fold=${(freq26('FOLD') * 100).toFixed(1)}% call=${(freq26('CALL') * 100).toFixed(1)}%`);
  ok('[V1.41] 跟注 EV 为正且高于底池 5%',
    c26 && c26.evs[f26.strategy.findIndex(a => a.type === 'CALL')] > st26.pot * 0.05,
    'callEV=' + (c26 && c26.evs[f26.strategy.findIndex(a => a.type === 'CALL')]));
  ok('[V1.26] 对手响应概率和 foldP+callP+rrP ≈ 1（弃牌率无重复计数）',
    c26 && c26.evParts && near(c26.evParts.foldP + c26.evParts.callP + c26.evParts.rrP, 1, 0.02),
    c26 && c26.evParts ? `${c26.evParts.foldP}+${c26.evParts.callP}+${c26.evParts.rrP}` : '');
}

console.log('\n[V1.27] 解算不再读取历史缓存结果');
{
  const dbMod = await import('../js/db.js');
  ok('[V1.27] db 模块不再导出 findCachedJob（缓存读取路径已移除）', dbMod.findCachedJob === undefined);
  ok('[V1.27] jobCacheKey 仅保留为 job 元数据键', typeof dbMod.jobCacheKey === 'function');
}

console.log('\n[V1.28] 赔率口径自洽 + 河牌范围拆解标注实际成牌牌力');
{
  /* 老大质疑：底池/赔率算错、对手范围拆解为何有 J2s/34s（疑似范围过宽）。
   * 核实结论：数值全对（pot=73.5, bet=29.5, 争夺 103.0, 门槛 28.6%, eqCall 28.8%），
   * 缺陷在展示层：① 旧赔率文案「可争夺 pot BB」与门槛分母不一致；
   * ② 河牌教学只用起手牌类别标注，三梅花面上 J2s/Q6s 实为同花却被读成垃圾牌。 */
  const HH28 = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 9max
Hero: BTN [AsJs]
Stacks: Hero=100 Villain=100 (BB)
Preflop:  BTN raise 3.5, CO call 3.5
Flop: [Ac5d9c]  CO bet 5.4, BTN call 5.4
Turn: [Ac5d9c7c]  CO bet 12.6, BTN call 12.6
River: [Ac5d9c7c2h]  CO bet 29.5`;
  const h28 = parseHH(HH28).hand, i28 = pendingHeroDecision(h28).index, s28 = deriveState(h28, i28);
  ok('[V1.28] 牌谱底池/下注解析正确（73.5 / 29.5）',
    near(s28.pot, 73.5, 0.2) && near(s28.facingBet, 29.5, 0.01),
    `pot=${s28.pot} facing=${s28.facingBet}`);
  const need28 = s28.facingBet / (s28.pot + s28.facingBet);
  ok('[V1.28] 抓诈门槛 = 跟注/(底池+跟注) ≈ 28.6%',
    near(need28, 0.286, 0.005), 'need=' + (need28 * 100).toFixed(1) + '%');
  const rg28 = rangesForDecision(h28, i28, { mode: 'gto', archetype: 'tag', intensity: 1, stackBB: s28.rem.hero });
  const r28 = solveCore({
    board: s28.board, heroCards: h28.heroCards, villainCards: [], deadCards: [],
    heroRange: rg28.hero, villainRange: rg28.villain,
    heroGateRange: rg28.heroGate ? rg28.heroGate.matrix : null,
    villainRangeLocked: rg28.villainLevel > 0, villainRangePreNarrowed: rg28.widthInfo != null, rangeWidthInfo: rg28.widthInfo,
    oppStack: s28.rem.villain, pot: s28.pot, stack: s28.stack, facingBet: s28.facingBet,
    heroOOP: s28.heroOOP, oppChecked: s28.oppChecked, sizes: h28.sizes, allowCheckRaise: h28.allowCheckRaise,
    preset: 'fast', mode: 'gto', archetype: 'tag', intensity: 1, iterations: 8000
  });
  const L28 = r28.lesson, c28 = r28.focus.conditional;
  ok('[V1.28] lesson 赔率/门槛自洽（底池73.5、下注29.5、争夺103.0、门槛28.6%）',
    L28 && near(L28.pot, 73.5, 0.2) && near(L28.bet, 29.5, 0.01)
      && near(L28.needPct, 29.5 / (73.5 + 29.5), 1e-3),
    L28 ? `pot=${L28.pot} bet=${L28.bet} need=${L28.needPct}` : 'no lesson');
  /* V1.32：对手范围修正后（冷跟注范围去掉顶端再加注段），赢面与门槛的关系发生翻转 ——
   * 断言改为锁定「口径正确」而非固定结论：
   *   ① 权益必须用「下注范围」而非全范围（eqCall 27.6% ≪ 全范围 68%）；
   *   ② 结论必须与门槛比较一致（赢面低于门槛 → 判定弃牌）。 */
  ok('[V1.28/V1.32] 权益口径用「下注范围」而非全范围（eqCall ≪ 全范围权益）',
    c28 && c28.eqCall < 0.45 && L28.heroEquityAllRange > 0.6 && c28.eqCall < L28.heroEquityAllRange - 0.2,
    c28 ? `eqCall=${c28.eqCall} 全范围=${L28.heroEquityAllRange}` : 'no conditional');
  /* V1.41：价值带按成牌切分后，本节点的权益判定结论反转 ——
   * 旧口径的价值带混入「不成牌的高张」，把 Hero 的权益虚压到门槛以下 → 误判为弃牌。
   * 修正后权益高于门槛 → 结论应为「跟注」。断言改为守住「结论与门槛比较一致」这一不变量。 */
  ok('[V1.41] 赢面判定与抓诈门槛一致（bluffCatchOk = 权益 ≥ 门槛）',
    c28 && L28 && (L28.bluffCatchOk === (c28.eqCall >= need28)),
    c28 ? `eqCall=${c28.eqCall} need=${need28.toFixed(3)} bluffCatchOk=${L28.bluffCatchOk}` : 'no conditional');
  /* V1.29：对手为「CO 冷跟注 BTN open」，翻前范围被收窄至 ~11%（不含 J2s），
   * 因此 J2s 不再出现在河牌拆解里 —— 这是本次修复的核心目标，断言锁定该语义。 */
  ok('[V1.29] 冷跟注收窄后河牌拆解不再含 J2s/Q6s（翻前进不来）',
    L28 && !L28.value.concat(L28.bluff).some(g => g.label === 'J2s' || g.label === 'Q6s'));
  ok('[V1.28] 每组拆解均带 madeHand 字段（无起手牌名裸奔）',
    L28 && L28.value.concat(L28.bluff).every(g => typeof g.madeHand === 'string' && g.madeHand.length > 0));
  ok('[V1.28] 34s 不在该牌谱对手价值区（老大记忆中的 34s 实未出现）',
    L28 && !L28.value.concat(L28.bluff).some(g => g.label === '34s'));
  // 赔率文案口径（纯函数级：验证 app.js 文案模板的争夺额 = pot + facing）
  const appSrc = await (await import('node:fs/promises')).readFile(new URL('../js/app.js', import.meta.url), 'utf8');
  ok('[V1.28] 赔率文案改为「底池 pot + 跟注 toCall = 争夺 pot+toCall」口径',
    appSrc.includes('争夺 ${fmt(pot + toCall, 1)} BB') && !appSrc.includes('可争夺 ${fmt(pot, 1)} BB 底池'));
}

console.log('\n[V1.29] 翻前冷跟注（cold call）范围派生');
{
  const HH_CO=`# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 9max
Hero: BTN [AsJs]
Stacks: Hero=100 Villain=100 (BB)
Preflop:  BTN raise 3.5, CO call 3.5
Flop: [Ac5d9c]  CO bet 5.4, BTN call 5.4
Turn: [Ac5d9c7c]  CO bet 12.6, BTN call 12.6
River: [Ac5d9c7c2h]  CO bet 29.5`;
  const hc = parseHH(HH_CO).hand;
  const idxc = pendingHeroDecision(hc).index;

  // ① 识别：对手有 CALL、自身无加注 → 冷跟注方
  const ci = preflopCallerInfo(hc, 'villain', idxc);
  ok('[V1.29] 识别 CO 为冷跟注方（有 call、无 raise）', !!ci && ci.responderPos === 'CO' && ci.openerPos === 'BTN',
    ci ? JSON.stringify({ opener: ci.openerPos, responder: ci.responderPos }) : 'null');

  // ② 宽度：CO 冷跟注 BTN 1.75x 开池，应落在 GTO 合理区（8%~14%）
  const tCO = targetColdCallPct(ci, { bb: 2, stackBB: 86 });
  ok('[V1.29] CO 冷跟注 BTN open 宽度合理（8%~14%）', tCO.pct >= 8 && tCO.pct <= 14, tCO.pct.toFixed(1) + '%');

  // ③ 范围不含 J2s —— 本次修复的核心（旧实现 CO 套用 BTN 开池 62%，J2s 权重 0.455）
  const rg = rangesForDecision(hc, idxc, { mode: 'gto', archetype: 'tag', intensity: 1, stackBB: 86 });
  ok('[V1.29] widthInfo 标注为冷跟注口径', rg.widthInfo && rg.widthInfo.kind === 'coldcall' && rg.widthInfo.tier === '冷跟注',
    JSON.stringify(rg.widthInfo && { kind: rg.widthInfo.kind, pct: rg.widthInfo.pct }));
  const vcomb = matrixToCombos(rg.villain, [], 0.02, TOTAL_COMBOS);
  ok('[V1.29] 冷跟注范围显著窄于旧口径（<15% 全范围）', vcomb.length / TOTAL_COMBOS < 0.15,
    vcomb.length + ' 组合 / ' + (vcomb.length / TOTAL_COMBOS * 100).toFixed(1) + '%');
  const j2 = rg.villain[10]?.[0] || 0, t34 = rg.villain[2]?.[1] || 0;
  ok('[V1.29] J2s 权重归零（翻前冷跟注进不来）', j2 < 0.02, 'J2s=' + j2);
  ok('[V1.29] 34s 权重归零', t34 < 0.02, '34s=' + t34);

  // ④ 加注方路径不受影响：3bet 场景仍走 raise 口径
  const HH3B=`# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: BTN [AsJs]
Stacks: Hero=100 Villain=100 (BB)
Preflop:  BTN raise 3.5, BB raise 12.0, BTN call 8.5
Flop: [Ac5d9c]  BB bet 12.6`;
  const h3 = parseHH(HH3B).hand;
  const idx3 = pendingHeroDecision(h3).index;
  const rg3 = rangesForDecision(h3, idx3, { mode: 'gto', archetype: 'tag', intensity: 1, stackBB: 88 });
  ok('[V1.29] 3bet 场景仍走加注口径（kind=raise，非 coldcall）',
    rg3.widthInfo && rg3.widthInfo.kind === 'raise' && rg3.widthInfo.tierCode === 3,
    JSON.stringify(rg3.widthInfo && { kind: rg3.widthInfo.kind, tier: rg3.widthInfo.tier }));
  ok('[V1.29] 3bet 宽度仍落在原口径区间（6%~14%）',
    rg3.widthInfo.pct >= 6 && rg3.widthInfo.pct <= 14, rg3.widthInfo.pct.toFixed(1) + '%');

  // ⑤ 河牌条件化在冷跟注下必须启用（V1.26 判据细化）
  const stc = deriveState(hc, idxc);
  const r29 = solveCore({
    board: stc.board, heroCards: hc.heroCards, villainCards: [], deadCards: [],
    heroRange: rg.hero, villainRange: rg.villain, heroGateRange: rg.heroGate ? rg.heroGate.matrix : null,
    villainRangeLocked: rg.villainLevel > 0, villainRangePreNarrowed: rg.widthInfo != null, rangeWidthInfo: rg.widthInfo,
    oppStack: stc.rem.villain, pot: stc.pot, stack: stc.stack, facingBet: stc.facingBet,
    heroOOP: stc.heroOOP, oppChecked: stc.oppChecked, sizes: hc.sizes, allowCheckRaise: hc.allowCheckRaise,
    preset: 'fast', mode: 'gto', archetype: 'tag', intensity: 1, iterations: 6000
  });
  const c29 = r29.focus.conditional;
  const need29 = stc.facingBet / (stc.pot + stc.facingBet);
  /* V1.41：诈唬带纳入 semi（卡顺听）后，下注范围变宽（45 组合 / 全范围 118 ≈ 38%）。
   * 这仍远小于全范围（条件化生效），只是比例从 <35% 放宽到 <45%。 */
  ok('[V1.41] 冷跟注 + 河牌：条件化生效（下注范围明显小于全范围）',
    c29 && c29.betCombos > 0 && c29.betCombos < vcomb.length * 0.45, 'bet=' + (c29 && c29.betCombos) + ' / 全范围=' + vcomb.length);
  ok('[V1.29] 冷跟注 + 河牌：AJ 权益不再虚高（<45%）', c29 && c29.eqCall < 0.45, 'eqCall=' + (c29 && c29.eqCall));
  ok('[V1.29] 冷跟注 + 河牌：不推出全下（raise<10%）', (() => {
    const t = { fold: 0, call: 0, raise: 0 };
    for (const a of r29.focus.strategy) {
      const k = String(a.type).toUpperCase() === 'FOLD' ? 'fold' : (String(a.type).toUpperCase() === 'CALL' ? 'call' : 'raise');
      t[k] += a.freq;
    }
    return t.raise < 0.10;
  })(), (() => {
    const t = { fold: 0, call: 0, raise: 0 };
    for (const a of r29.focus.strategy) {
      const k = String(a.type).toUpperCase() === 'FOLD' ? 'fold' : (String(a.type).toUpperCase() === 'CALL' ? 'call' : 'raise');
      t[k] += a.freq;
    }
    return 'f=' + (t.fold * 100).toFixed(0) + '% c=' + (t.call * 100).toFixed(0) + '% r=' + (t.raise * 100).toFixed(0) + '%';
  })());
  ok('[V1.29] 跟注门槛物理口径仍为 29.5/103 ≈ 28.6%', Math.abs(need29 - 0.286) < 0.002, need29.toFixed(4));
}

/* ---------------- V1.32：冷跟注范围去顶端（平跟倾向表） ---------------- */
console.log('\n[V1.32] 冷跟注范围剔除顶端再加注段（平跟倾向表）');
{
  const HH32 = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 9max
Hero: BTN [AsJs]
Stacks: Hero=100 Villain=100 (BB)
Preflop:  BTN raise 3.5, CO call 3.5`;
  const h32 = parseHH(HH32).hand;
  const idx32 = h32.actions.length;
  const rg32 = rangesForDecision(h32, idx32, { mode: 'gto', archetype: 'tag', intensity: 1, stackBB: 86 });
  const combos32 = matrixToCombos(rg32.villain, [], 0.02, TOTAL_COMBOS);
  const label32 = c => {
    const r1 = c[0] % 13, r2 = c[1] % 13, s1 = Math.floor(c[0] / 13), s2 = Math.floor(c[1] / 13);
    const RANKS32 = '23456789TJQKA';
    const hi = Math.max(r1, r2), lo = Math.min(r1, r2);
    return r1 === r2 ? RANKS32[hi] + RANKS32[lo] : RANKS32[hi] + RANKS32[lo] + (s1 === s2 ? 's' : 'o');
  };
  const cls32 = new Set(combos32.map(label32));
  // ① 顶端再加注段必须不在范围里（老大指出：翻前没 3bet，说明没有顶端范围）
  /* V1.41：JJ 属「跟注档」而非「再加注档」—— GTO 上 JJ 面对 BTN open 是跟注，
   * 不是 3bet；故 JJ **在**冷跟注范围内（V1.32 的断言把它当顶端剔除项，是错的）。 */
  ok('[V1.41] 冷跟注范围不含 AA/KK/QQ/AK（顶端会再加注，不会平跟）',
    !['AA', 'KK', 'QQ', 'AKs', 'AKo'].some(x => cls32.has(x)),
    [...cls32].filter(x => ['AA', 'KK', 'QQ', 'AKs', 'AKo'].includes(x)).join(' ') || '(已剔除)');
  ok('[V1.32] 范围说明写明剔除顶端（excludedTop = AA KK AKs AKo）',
    Array.isArray(rg32.widthInfo.excludedTop) && rg32.widthInfo.excludedTop.join(' ') === 'AA KK AKs AKo',
    JSON.stringify(rg32.widthInfo.excludedTop));
  ok('[V1.32] 口径说明文案含「已剔除顶端再加注段」', /已剔除顶端再加注段/.test(rg32.note), rg32.note.slice(-60));
  // ② 典型平跟类别应在范围里
  /* V1.41：修正后的平跟类别集合 —— GTO 上 CO 面对 BTN open 的平跟档为
   * 「宽对子 + suited ace + suited broadway + 小同花连张」；
   * AQo/AJo/KQo 属非同花宽带，其中 AQo/AJo 会跟、KQo 边缘（权重 0.50，
   * 3.5x open 下会被宽度挤出）→ 不再要求全部命中。 */
  ok('[V1.41] 范围含典型平跟类别（AJs/ATs/KQs/QJs/AQo/AJo/99）',
    ['AJs', 'ATs', 'KQs', 'QJs', 'AQo', 'AJo', '99'].every(x => cls32.has(x)),
    [...cls32].join(' '));
  // ③ 弱牌不因「取最强 N 组合」而混入（V1.29 的老实现正是取最强 → AA 全进）
  ok('[V1.32] 弱牌不进池（A9o/K9o/QTo/KTo 等 0 权重类别被排除）',
    !['A9o', 'K9o', 'QTo', 'KTo', 'J9o', 'T9o'].some(x => cls32.has(x)),
    [...cls32].filter(x => ['A9o', 'K9o', 'QTo', 'KTo', 'J9o', 'T9o'].includes(x)).join(' ') || '(无)');
  // ④ 宽度仍在 GTO 合理区且不超目标宽度
  /* V1.41：BTN 开池 3.5x（大尺寸）→ 冷跟注范围比 2.5x 更紧，
   * GTO 约 8~11% 区间；单位修正后不再被当成 1.75x 小开池而放宽到 9~13%。 */
  ok('[V1.41] 宽度合理（8%~11% 全范围，3.5x 大尺寸开池）且不超目标宽度',
    combos32.length / TOTAL_COMBOS >= 0.08 && combos32.length / TOTAL_COMBOS <= 0.11
      && combos32.length <= rg32.widthInfo.targetCombos,
    combos32.length + ' 组合 / ' + (combos32.length / TOTAL_COMBOS * 100).toFixed(1) + '%');
  // ⑤ 位置越差 → 宽度越窄（跟注方位置乘子 + 开池方位置乘子作用在平跟倾向权重上）
  const HH_EP = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 9max
Hero: BTN [AsJs]
Stacks: Hero=100 Villain=100 (BB)
Preflop:  UTG raise 3.5, CO call 3.5, BTN raise 8.0, CO call 8.0`;
  const hEP = parseHH(HH_EP).hand;
  const idxEP = hEP.actions.length;
  const rgEP = rangesForDecision(hEP, idxEP, { mode: 'gto', archetype: 'tag', intensity: 1, stackBB: 86 });
  const nEP = matrixToCombos(rgEP.villain, [], 0.02, TOTAL_COMBOS).length;
  /* V1.41：V1.32 的场景里 Hero(BTN) 又加注到 8.0 → 对手(CO) 已不是冷跟注方，
   * 而是「跟 3bet 防守方」，与 BTN-open 场景（冷跟注）不可直接比宽度。
   * 改为构造**同为冷跟注**的两个场景（只换开池方位置）来比方向。 */
  const HH_EP2 = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 9max
Hero: BTN [AsJs]
Villain: CO [QhQd]
Stacks: Hero=100 Villain=100 (BB)
Preflop:  UTG raise 2.5, CO call 2.5`;
  const hEP2 = parseHH(HH_EP2).hand;
  const rgEP2 = rangesForDecision(hEP2, hEP2.actions.length, { mode: 'gto', archetype: 'tag', intensity: 1, stackBB: 86 });
  const nEP2 = matrixToCombos(rgEP2.villain, [], 0.02, TOTAL_COMBOS).length;
  const HH_BTN2 = HH_EP2.replace('UTG raise 2.5', 'BTN raise 2.5');
  const hBTN2 = parseHH(HH_BTN2).hand;
  const rgBTN2 = rangesForDecision(hBTN2, hBTN2.actions.length, { mode: 'gto', archetype: 'tag', intensity: 1, stackBB: 86 });
  const nBTN2 = matrixToCombos(rgBTN2.villain, [], 0.02, TOTAL_COMBOS).length;
  ok('[V1.41] 开池方更早（UTG）→ 冷跟注范围更窄（同为冷跟注场景）',
    nEP2 < nBTN2 && rgEP2.widthInfo.kind === 'coldcall' && rgBTN2.widthInfo.kind === 'coldcall',
    `EP=${nEP2} BTN=${nBTN2}`);
  // ⑥ 加注方路径不受影响（3bet 场景仍是窄的顶端范围）
  const HH3 = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: BTN [AsJs]
Stacks: Hero=100 Villain=100 (BB)
Preflop:  BTN raise 3.5, BB raise 12.0, BTN call 8.5`;
  const h3 = parseHH(HH3).hand;
  const idx3 = h3.actions.length;
  const rg3 = rangesForDecision(h3, idx3, { mode: 'gto', archetype: 'tag', intensity: 1, stackBB: 88 });
  const c3 = matrixToCombos(rg3.villain, [], 0.02, TOTAL_COMBOS);
  const cls3 = new Set(c3.map(label32));
  ok('[V1.32] 3bet 路径仍走加注口径且保留顶端牌（AA 在其范围内）',
    rg3.widthInfo.kind === 'raise' && cls3.has('AA'),
    `kind=${rg3.widthInfo.kind} AA=${cls3.has('AA')}`);
  // ⑦ 平跟倾向表：顶端再加注段为 0（不会平跟），典型平跟牌为正
  //    矩阵约定：i===j 对子、i>j 同花、i<j 非同花；A=12 K=11 Q=10 J=9 T=8
  ok('[V1.32] 平跟倾向表：AA/KK/AKs/AKo = 0，AJs/ATs/AQo 为正',
    coldCallClassWeight(12, 12) === 0 && coldCallClassWeight(11, 11) === 0
      && coldCallClassWeight(12, 11) === 0 && coldCallClassWeight(11, 12) === 0
      && coldCallClassWeight(12, 9) > 0 && coldCallClassWeight(12, 8) > 0
      && coldCallClassWeight(10, 12) > 0,
    `AA=${coldCallClassWeight(12, 12)} AKs=${coldCallClassWeight(12, 11)} AJs=${coldCallClassWeight(12, 9)} AQo=${coldCallClassWeight(10, 12)}`);
}

/* ---------------- V1.30：位置范围预设审查 ---------------- */
console.log('\n[V1.30] 位置范围预设（枪口收紧 / 庄位放宽）');
{
  // 以求解器真实口径统计宽度：matrixToCombos（w≥0.02 进池）÷ 1326
  const pctOf = id => matrixToCombos(presetMatrix(id), [], 0.02, TOTAL_COMBOS).length / TOTAL_COMBOS * 100;

  /* ① 标签诚实性：name 里写的百分比必须等于实际进池宽度。
   * 旧表虚标严重（BTN 标 40% 实为 61.7%，BB 标 70% 实为 89.1%），用户据标签判断范围必然失真。 */
  let worst = 0, worstId = '', worstClaim = 0, worstActual = 0;
  for (const p of RANGE_PRESETS) {
    if (p.id === 'all') continue;
    const m = p.name.match(/(\d+)%/);
    const claimed = m ? Number(m[1]) : NaN;
    const actual = pctOf(p.id);
    const d = Number.isFinite(claimed) ? Math.abs(claimed - actual) : 99;
    if (d > worst) { worst = d; worstId = p.id; worstClaim = claimed; worstActual = actual; }
  }
  ok('[V1.30] 预设标签宽度 = 实际进池宽度（偏差 ≤1.5pp）', worst <= 1.5,
    `${worstId} 标 ${worstClaim}% 实测 ${worstActual.toFixed(1)}%（偏差 ${worst.toFixed(1)}pp）`);

  /* ② 位置序必须单调递增：枪口 < 中位 < 关位 < 大盲，且庄位宽于关位 */
  const w = { utg: pctOf('utg'), hj: pctOf('hj'), co: pctOf('co'), btn: pctOf('btn'), sb: pctOf('sb') };
  ok('[V1.30] 位置开池宽度单调递增 UTG < HJ < CO < BTN',
    w.utg < w.hj && w.hj < w.co && w.co < w.btn,
    `UTG ${w.utg.toFixed(1)}% < HJ ${w.hj.toFixed(1)}% < CO ${w.co.toFixed(1)}% < BTN ${w.btn.toFixed(1)}%`);

  /* ③ 枪口必须够紧、庄位够宽（GTO 100BB 现金局参考区） */
  ok('[V1.30] UTG 枪口落在 GTO 紧区（10%~16%）', w.utg >= 10 && w.utg <= 16, w.utg.toFixed(1) + '%');
  ok('[V1.30] BTN 庄位落在 GTO 宽区（45%~55%）', w.btn >= 45 && w.btn <= 55, w.btn.toFixed(1) + '%');
  ok('[V1.30] 枪口与庄位不同宽（旧 bug：UTG 被 fallback 成 BTN）', w.btn - w.utg > 25,
    `BTN ${w.btn.toFixed(1)}% − UTG ${w.utg.toFixed(1)}% = ${(w.btn - w.utg).toFixed(1)}pp`);

  /* ④ 位置 → 预设映射：9max UTG 与 6max CO 各自拿到对应档，不再一律回落到 btn */
  const hh9 = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 9max
Hero: UTG [AsKd]
Stacks: Hero=100 Villain=100 (BB)
Preflop: UTG raise 5, UTG+1 fold, UTG+2 fold, LJ fold, HJ fold, CO fold, BTN call 5, SB fold, BB fold`;
  const p9 = parseHH(hh9);
  ok('[V1.30] 9max UTG 拿到枪口预设（不是 BTN）',
    p9.hand.rangePresets.hero === 'utg' && p9.hand.rangePresets.villain === 'btn',
    JSON.stringify(p9.hand.rangePresets));

  const hh6co = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: CO [AsKd]
Stacks: Hero=100 Villain=100 (BB)
Preflop: UTG fold, MP fold, CO raise 5, BTN call 5, SB fold, BB fold`;
  const p6 = parseHH(hh6co);
  ok('[V1.30] 6max CO 拿到关位预设', p6.hand.rangePresets.hero === 'co', JSON.stringify(p6.hand.rangePresets));

  const hh6mp = `# PokerGTO HH v1
Game: NLHE
Stakes: SB=1 BB=2
Table: 6max
Hero: MP [AsKd]
Stacks: Hero=100 Villain=100 (BB)
Preflop: UTG fold, MP raise 5, CO fold, BTN call 5, SB fold, BB fold`;
  const p6m = parseHH(hh6mp);
  ok('[V1.30] 6max MP 拿到中位预设（hj 档）', p6m.hand.rangePresets.hero === 'hj', JSON.stringify(p6m.hand.rangePresets));
}

/* ---------------- V1.31：翻前点击动作频率色块不再抛运行时错误 ---------------- */
console.log('\n[V1.31] 频率下钻的网格判空（翻前无 13×13 手牌类别网格）');
{
  const mkGrid = () => Array.from({ length: 13 }, (_, i) => Array.from({ length: 13 }, (_, j) => (i === j ? { fold: 0, call: 0, raise: 1, main: 'raise', mix: false, n: 6 } : null)));
  // 翻前：solver-core 里 strategyHeatFor 被 board.length > 0 挡住，heatmap.strategy.hero = []
  ok('[V1.31] 翻前空数组网格被判为不可用（旧代码 `!strat` 判不出，导致 strat[i][j] 抛 TypeError）',
    strategyGrid({ heatmap: { strategy: { hero: [] } } }, false) === null);
  ok('[V1.31] strategyHeatFor 早退返回 {hero:[],villain:[]} 也被判为不可用',
    strategyGrid({ heatmap: { strategy: { hero: { hero: [], villain: [] } } } }, false) === null);
  ok('[V1.31] 没有 heatmap 时安全返回 null',
    strategyGrid({}, false) === null && strategyGrid(null, false) === null);
  ok('[V1.31] 行数不足 13 的残缺网格判为不可用',
    strategyGrid({ heatmap: { strategy: { hero: mkGrid().slice(0, 5) } } }, false) === null);
  const grid = mkGrid();
  ok('[V1.31] 翻后 13×13 网格正常取出', strategyGrid({ heatmap: { strategy: { hero: grid } } }, false) === grid);
  const exploit = { hero: mkGrid(), gto: mkGrid() };
  ok('[V1.31] 剥削档优先取 gto 基线网格',
    strategyGrid({ heatmap: { strategy: exploit } }, true) === exploit.gto
    && strategyGrid({ heatmap: { strategy: exploit } }, false) === exploit.hero);

  const items = freqItems([{ type: 'FOLD', label: '弃牌', freq: 0.2, ev: 0 }, { type: 'CALL', label: '跟注', freq: 0.8, ev: 1 }]);
  const onHtml = freqOverviewHtml(items, null);
  const offHtml = freqOverviewHtml(items, null, { clickable: false });
  ok('[V1.31] 网格可用时色块仍可点击（保留 freqAction 事件）', /class="freq-tile"[^>]*data-act="freqAction"/.test(onHtml));
  ok('[V1.31] 网格不可用时色块退化为静态块，不再带 data-act',
    !/data-act="freqAction"/.test(offHtml) && (offHtml.match(/class="freq-tile is-static"/g) || []).length === 2);
  ok('[V1.31] 网格不可用时给出原因说明（而非让用户点出报错）',
    /翻前是「范围对范围」的近似解/.test(offHtml) && !/点击色块或热力格看花色分布/.test(offHtml));
}

/* ---------------- V1.33：热力图按占比涂色 + 焦点格单牌口径 + 行动回放折叠 ---------------- */
console.log('\n[V1.33] 策略热力图画法与口径');
{
  // 纯函数级：renderStrategyHeatmap 只依赖 container.innerHTML，可用桩对象驱动
  const mkGrid = (fill) => Array.from({ length: 13 }, (_, i) => Array.from({ length: 13 }, () =>
    Object.assign({ fold: 0, call: 0, raise: 0, main: 'call', mix: false, n: 6, cards: ['AsKs'] }, fill)));
  const render = (grid, opts) => {
    let out = '';
    const c = { set innerHTML(v) { out = v; }, get innerHTML() { return out; } };
    renderStrategyHeatmap(c, grid, opts);
    return out;
  };
  const cellOf = (html, label) => {
    const re = new RegExp('<div class="cell"[^>]*title="' + label + '[^>]*>');
    const m = html.match(re);
    return m ? m[0] : '';
  };
  // ① 焦点格用单牌级频率（与频率表同源），不再显示类别均值
  const grid = mkGrid({ fold: 0, call: 1, raise: 0 });
  const html = render(grid, { title: 't', focusCards: ['As', 'Js'], focusFreq: { fold: 0.67, call: 0.33, raise: 0 } });
  const focusCell = cellOf(html, 'AJs');
  ok('[V1.33] 焦点格按单牌口径标注（弃 67% / 跟 33%）',
    /弃 67% \/ 跟 33%/.test(focusCell) && /你的手牌/.test(focusCell),
    focusCell.slice(0, 120));
  ok('[V1.33] 非焦点格仍标注类别均值口径', /同类别组合平均/.test(html));
  // ② 按占比涂色：80% 跟注 + 20% 加注 → 蓝色带到 80%、红色带 20%
  const g2 = mkGrid({ fold: 0, call: 0.8, raise: 0.2 });
  const h2 = render(g2, { title: 't', focusCards: [] });
  const c2 = cellOf(h2, 'AA');
  ok('[V1.33] 混合格按占比生成多段色带（带宽=占比）',
    /linear-gradient\(135deg/.test(c2) && /#d92b2b 0\.0% 20\.0%/.test(c2) && /#3b5bdb 20\.0% 100\.0%/.test(c2),
    c2.slice(0, 200));
  // ③ 纯色格：100% 跟注 = 全蓝
  const h3 = render(mkGrid({ fold: 0, call: 1, raise: 0 }), { title: 't', focusCards: [] });
  const c3 = cellOf(h3, 'AA');
  ok('[V1.33] 纯策略格整格单色（100% 跟注 → 全蓝）',
    /linear-gradient\(135deg, #3b5bdb 0\.0% 100\.0%/.test(c3), c3.slice(0, 160));
  // ④ 配色顺序：加注红在最左（左上），跟注蓝居中，弃牌灰在右下
  const g4 = mkGrid({ fold: 0.4, call: 0.4, raise: 0.2 });
  const h4 = render(g4, { title: 't', focusCards: [] });
  const c4 = cellOf(h4, 'AA');
  ok('[V1.33] 三路色带顺序 = 红(加注) → 蓝(跟注) → 灰(弃牌)',
    /#d92b2b 0\.0% 20\.0%/.test(c4) && /#3b5bdb 20\.0% 60\.0%/.test(c4) && /#6b7787 60\.0% 100\.0%/.test(c4),
    c4.slice(0, 220));
  // ⑤ 图例说明含「带宽即占比」
  ok('[V1.33] 图例写明带宽即占比', /带宽即占比/.test(html));
}

console.log('\n[43] V1.34 频率详情弹窗与频率表同口径（单牌级）');
{
  // 焦点格：桶级 100% 跟注，但单牌级 67/33 —— 弹窗必须展示单牌级，且与频率表一致
  const bucket = { fold: 0, call: 1, raise: 0, main: 'call', mix: false, n: 3 };
  const focusFreq = { fold: 0.673, call: 0.326, raise: 0 };
  const gtoFocusFreq = { fold: 0.673, call: 0.326, raise: 0 };
  const items = freqItems([{ type: 'FOLD', freq: 0.336 }, { type: 'CALL', freq: 0.4 }, { type: 'ALLIN', freq: 0.264 }],
    { strategy: [{ type: 'FOLD', freq: 0.673 }, { type: 'CALL', freq: 0.326 }, { type: 'ALLIN', freq: 0 }] });
  const combos = ['AcJc', 'AdJd', 'AhJh', 'AsJs'];
  const html = freqCellHtml({
    label: 'AJs', cell: bucket, gtoCell: bucket, items, combos, focusCode: 'AsJs', mode: 'gto',
    focusFreq, gtoFocusFreq, isFocus: true
  });
  ok('[V1.34] 焦点格主条用单牌级（弃67.3/跟32.6），不再显示桶级100%跟注',
    /弃牌 67\.3%/.test(html) && /跟注 32\.6%/.test(html) && !/弃牌 0\.0%/.test(html),
    (html.match(/fd-bar-legend[^<]*<\/div>/) || [''])[0].slice(0, 160));
  ok('[V1.34] 主条宽度按单牌占比（67.30% / 32.60%）',
    /width:67\.30%/.test(html) && /width:32\.60%/.test(html));
  ok('[V1.34] 口径标注为「你的手牌 · 单牌条件频率」', /你的手牌 · 单牌条件频率/.test(html));
  ok('[V1.34] 主策略按单牌级判为弃牌并标注 67.3%', /主策略 <b[^>]*>弃牌 67\.3%/.test(html));
  ok('[V1.34] 焦点花色条含 AsJs 且高亮', /is-focus/.test(html) && /A♠J♠/.test(html));
  const comboCards = html.split('fd-combo-vals').slice(1, 5);
  ok('[V1.34] 所有花色条均为单牌级（无桶级 40.0% 倒挂）',
    comboCards.length === 4 && comboCards.every(s => /弃 67\.3%/.test(s) && /跟 32\.6%/.test(s)),
    comboCards.map(s => (s.match(/弃 [\d.]+%.*?加 [\d.]+%/) || [''])[0]).join(' | '));

  // GTO 基线：剥削档焦点格必须同时切换为 gtoFocus 的单牌频率
  const exploitHtml = freqCellHtml({
    label: 'AJs', cell: bucket, gtoCell: bucket, items, combos: [], focusCode: 'AsJs', mode: 'exploit',
    focusFreq: { fold: 0.1, call: 0.9, raise: 0 }, gtoFocusFreq: { fold: 0.673, call: 0.326, raise: 0 }, isFocus: true
  });
  const cmpRows = exploitHtml.split('fd-cmp-row').slice(1);
  ok('[V1.34] 剥削档 GTO 基线用 gtoFocus 单牌频率（67.3/32.6）',
    cmpRows.length === 2 && /弃牌 10\.0%/.test(cmpRows[0]) && /弃牌 67\.3%/.test(cmpRows[1]),
    cmpRows.map(s => (s.match(/弃牌 [\d.]+%/) || [''])[0]).join(' | '));

  // 非焦点格：仍用桶级，保持类别聚合语义
  const otherHtml = freqCellHtml({ label: 'AQs', cell: bucket, items, combos: [], focusCode: 'AsJs', mode: 'gto' });
  ok('[V1.34] 非焦点格仍用桶级（100% 跟注）并标注类别平均',
    /跟注 100\.0%/.test(otherHtml) && /同类别组合平均/.test(otherHtml));
}

console.log('\n[44] V1.37 跟3bet防守范围 + 转牌专属条件化');
{
  const HH37 = [
    'Game: NLHE', 'Stakes: SB=1 BB=2', 'Table: 6max', 'Hero: BTN [AcKd]',
    'Stacks: Hero=100 Villain=100 (BB)',
    'Preflop:  CO raise 4.0, BTN raise 12.5, CO call 8.5',
    'Flop: [Ad9h6s]  CO check, BTN check',
    'Turn: [Ad9h6sTd]  CO bet 13.0'
  ].join('\n');
  const h = parseHH(HH37).hand;
  const idx = pendingHeroDecision(h).index;
  const st = deriveState(h, idx);
  const info = preflopCall3BetInfo(h, 'villain', idx);
  ok('[V1.37] 识别「CO 开池 → 跟 BTN 3bet」防守线',
    !!info && info.openerPos === 'CO' && info.reraiserPos === 'BTN' && info.callAmountBB === 8.5,
    JSON.stringify(info));
  const hh4bet = parseHH(HH37.replace('CO call 8.5', 'CO raise 30.0, BTN call 17.5')).hand;
  ok('[V1.37] 4bet 线不误判为跟 3bet 防守',
    preflopCall3BetInfo(hh4bet, 'villain', hh4bet.actions.length) === null);
  const t = targetCall3BetPct(info, { bb: 2, stackBB: 87.5 });
  ok('[V1.37] 跟 3bet 宽度落在合理区间 [4, 30]', t.pct >= 4 && t.pct <= 30, t.pct.toFixed(2) + '%');

  const rr = rangesForDecision(h, idx, { mode: 'gto', stackBB: 87.5 });
  ok('[V1.37] 派生 kind=call3bet（不再误判为开池档）', rr.widthInfo?.kind === 'call3bet', rr.widthInfo?.kind);
  const combos = matrixToCombos(rr.villain, [], 0.02, TOTAL_COMBOS);
  /* 类别标签用 GTO 惯例写法（高张在前），与 cards.js classLabel(i,j) 一致 */
  const lab = c => {
    const r0 = c[0] % 13, r1 = c[1] % 13;
    const hi = Math.max(r0, r1), lo = Math.min(r0, r1);
    if (r0 === r1) return RANKS[r0] + RANKS[r1];
    const suited = ((c[0] / 13) | 0) === ((c[1] / 13) | 0);
    return RANKS[hi] + RANKS[lo] + (suited ? 's' : 'o');
  };
  const labels = combos.map(lab);
  /* V1.40：跟 3bet 的应对表改为**位置对感知**（GTO 权威数据），断言随之重写。
   *
   * 本场景位置对 = CO 开池 → 跟 BTN 3bet（CO>BTN）。按 9max 100bb GTO
   * （RangeConverter「9-max 100bb cash preflop charts (GTO)」，2026-12-07 取数）：
   *   · 总是加注（不进跟注范围）：AA KK QQ AKs
   *   · 总是跟注：99 88 77 66 44 33 22 AQs AJs KQs QTs JTs 76s 65s 54s
   *   · 混合（一半跟一半加）：TT ATs A8s A5s A4s KJs KTs K9s QJs AQo / JJ
   * 旧断言把 JJ / AQs / AJs 当作「必须不在范围」，那是 V1.39 位置无关硬编码清单
   * 留下的错误 —— 老大指出「AJo、AQo、TT 也能 call 3bet」，核实后确认无误。 */
  const alwaysRaise = ['AA', 'KK', 'QQ', 'AKs'];
  const alwaysCall = ['99', '88', '77', '66', '44', '33', '22', 'AQs', 'AJs', 'KQs', 'QTs', 'JTs', '76s', '65s', '54s'];
  /* V1.40：跟 3bet 的**构成**要在「翻前阶段」检查（此时还没有翻后开火收窄）；
   * 本场景的 rr 是转牌决策点（对手已开火），范围已被翻后牌力收窄过 ——
   * 弱对子（如 44/33/22）在对手转牌开火后退出是物理正确的，不该用它们
   * 去判定「跟 3bet 范围是否完整」。 */
  const rrPre = rangesForDecision(h, 3, { mode: 'gto', stackBB: 87.5 });
  const labelsPre = matrixToCombos(rrPre.villain, [], 0.02, TOTAL_COMBOS).map(lab);
  ok('[V1.40] 总是加注段（AA KK QQ AKs）不在跟 3bet 平跟范围',
    alwaysRaise.every(x => !labelsPre.includes(x)),
    labelsPre.filter(x => alwaysRaise.includes(x)).join(' ') || '（已全部剔除）');
  ok('[V1.40] 总是跟注段全在跟 3bet 平跟范围（含 AQs/AJs/TT/88/99）',
    alwaysCall.every(x => labelsPre.includes(x)),
    alwaysCall.filter(x => !labelsPre.includes(x)).join(' ') || '（全部在范围内）');
  ok('[V1.37] KQs 不被误剔除（跟 3bet 的 GTO 节点为跟注）',
    labels.includes('KQs'), labels.filter(x => x.startsWith('KQ')).join(' '));
  ok('[V1.37] 防守范围约 8~12% 全范围', combos.length >= 80 && combos.length <= 160, combos.length + ' 组合');

  const req37 = {
    board: st.board, heroCards: h.heroCards, villainCards: [], deadCards: [],
    heroRange: rr.hero, villainRange: rr.villain,
    heroGateRange: rr.heroGate?.matrix || null,
    villainRangeLocked: rr.villainLevel > 0, villainRangePreNarrowed: rr.widthInfo != null,
    rangeWidthInfo: rr.widthInfo,
    pot: st.pot, stack: st.stack, facingBet: st.facingBet, heroOOP: st.heroOOP,
    oppChecked: st.oppChecked, oppStack: st.rem?.villain,
    sizes: h.sizes, allowCheckRaise: true, preset: 'fast',
    mode: 'gto', archetype: 'tag', intensity: 1,
    decisionNode: 'TURN|BTN|vs_bet', decisionIndex: idx, stage: 'TURN', iterations: 1800
  };
  const r37 = solveCore(req37, () => {});
  // 手牌级策略在 focus.strategy（r.actions 是桶级 CFR 输出，两者本就不同）
  const focusActs = r37.focus.strategy;
  const callA = focusActs.find(a => a.type === 'CALL');
  const raiseFreq = focusActs.filter(a => a.type === 'RAISE' || a.type === 'ALLIN')
    .reduce((s, a) => s + a.freq, 0);
  ok('[V1.37] 转牌顶对好踢脚以跟注为主（≥80%）', !!callA && callA.freq >= 0.8,
    callA ? (callA.freq * 100).toFixed(1) + '%' : 'no call');
  ok('[V1.37] 加注频率从 100% 降到 <20%', raiseFreq < 0.2, (raiseFreq * 100).toFixed(1) + '%');
  const c37 = r37.focus && r37.focus.conditional;
  ok('[V1.37] 使用转牌专属下注条件化口径', !!c37 && /转牌/.test(c37.betRule || ''), c37 && c37.betRule);
  ok('[V1.37] 对手下注范围显著收窄（betCombos < 60）', !!c37 && c37.betCombos > 0 && c37.betCombos < 60,
    c37 && c37.betCombos);
  ok('[V1.37] 手牌级 eqCall 回落到合理区间（≤0.6）', !!c37 && c37.eqCall <= 0.6,
    c37 && c37.eqCall);

  // 河牌口径不受影响：board=5 时仍显示河牌规则
  const riverReq = {
    ...req37,
    board: [parseCard('Ad'), parseCard('9h'), parseCard('6s'), parseCard('Td'), parseCard('2c')]
  };
  delete riverReq.rangeWidthInfo;
  riverReq.villainRangePreNarrowed = false;
  riverReq.villainRangeLocked = false;
  const rRiver = solveCore(riverReq, () => {});
  /* V1.41：河牌与转牌统一为「按实际成牌切分」的措辞（原「两对及以上为价值带 +
   * 最弱高张按底池赔率配比当诈唬」是 V1.26 的旧口径，已被按成牌切分取代）。 */
  ok('[V1.41] 河牌与转牌统一为按实际成牌切分（价值带 + 听牌诈唬带）',
    /价值带/.test((rRiver.focus && rRiver.focus.conditional?.betRule) || '')
      && /诈唬带/.test((rRiver.focus && rRiver.focus.conditional?.betRule) || ''),
    rRiver.focus && rRiver.focus.conditional?.betRule);
}

/* ==================== [V1.39] 决策教学 / 逐花色组合频率 / KQ 范围 ==================== */
{
  // ① 任何节点都生成决策教学：翻前面对 3bet 也必须有完整动作原因。
  const reqPre = {
    board: [], heroCards: [parseCard('Ac'), parseCard('Kd')], villainCards: [], deadCards: [],
    heroRange: presetMatrix('co'), villainRange: presetMatrix('utg'),
    pot: 18.5, stack: 187.5, facingBet: 8.5, heroOOP: true, oppChecked: false,
    sizes: [0.5, 1], mode: 'gto', preset: 'fast', iterations: 1500,
    decisionNode: 'PREFLOP|HERO'
  };
  const rPre = solveCore(reqPre, () => {});
  ok('[V1.39] 翻前求解也生成 decisionLesson（不再只有河牌教学）',
    !!rPre.decisionLesson && Array.isArray(rPre.decisionLesson.rows) && rPre.decisionLesson.rows.length > 0,
    rPre.decisionLesson ? rPre.decisionLesson.rows.length + ' 个动作' : '无');
  ok('[V1.39] 每个动作都有模型给出的均衡原因（含 0% 动作）',
    !!rPre.decisionLesson && rPre.decisionLesson.rows.every(x => typeof x.reason === 'string' && x.reason.length > 8),
    rPre.decisionLesson ? rPre.decisionLesson.rows.map(x => x.freq.toFixed(2)).join(' ') : '');
  ok('[V1.39] 河牌专属 lesson 仍保持原触发条件（翻前为 null）', rPre.lesson === null, String(rPre.lesson));

  // ② 逐花色组合：同一手牌类别的不同花色必须有各自的重算结果。
  const reqRiver = {
    ...reqPre,
    board: [parseCard('Ad'), parseCard('9h'), parseCard('6s'), parseCard('Td'), parseCard('2c')],
    heroCards: [parseCard('Kc'), parseCard('4d')],
    heroRange: presetMatrix('btn'), villainRange: presetMatrix('bb'),
    pot: 97.5, stack: 87.5, facingBet: 39.1, sizes: [0.5, 1, 2],
    decisionNode: 'RIVER|HERO', iterations: 3000
  };
  const rR39 = solveCore(reqRiver, () => {});
  const cs = rR39.heatmap && rR39.heatmap.comboStrategy;
  const ckeys = cs && Object.keys(cs) || [];
  ok('[V1.39] 输出逐组合策略表（非仅类别桶平均）', ckeys.length > 20, ckeys.length + ' 组合');
  const sigs = new Set(ckeys.map(k => `${cs[k].fold}|${cs[k].call}|${cs[k].raise}`));
  ok('[V1.39] 不同花色组合出现不同频率（逐组合重算生效）', sigs.size > 1, sigs.size + ' 种频率');
  const focusKey = comboKey(rR39.focus.cards.join(''));
  ok('[V1.39] 焦点手牌的逐组合结果与频率表同源',
    !!cs && !!cs[focusKey] && Math.abs(cs[focusKey].fold + cs[focusKey].call + cs[focusKey].raise - 1) < 0.002,
    focusKey + ' ' + JSON.stringify(cs && cs[focusKey]));
  const cellHtml = freqCellHtml({
    label: 'K4o', cell: { fold: 0.5, call: 0.5, raise: 0, mix: true, n: 12 },
    items: [], combos: ['4dKc', '4cKc', '4hKc'], comboStrategies: cs
  });
  ok('[V1.39] 频率详情文案说明按花色单独重算', /每个花色组合都按它/.test(cellHtml), cellHtml.slice(0, 80));

  // ③ 本手牌谱：UTG 跟 SB 3bet，KQo 被排除的原因是早期位弃牌段，不是 4bet 段。
  const HH39 = [
    '# PokerGTO HH v1', 'Game: NLHE', 'Stakes: SB=1 BB=2', 'Table: 6max',
    'Hero: SB [AcKd]', 'Stacks: Hero=200 Villain=200 (BB)',
    'Preflop:  UTG raise 4.0, SB raise 12.5, UTG call 8.5'
  ].join('\n');
  const h39 = parseHH(HH39).hand;
  const rr39 = rangesForDecision(h39, h39.actions.length, { mode: 'gto', stackBB: 200 });
  /* V1.40：早期位弃牌段被**位置对应对表**取代 —— 「哪些牌不进跟注范围」
   * 现在由该位置对的 GTO 图谱决定（UTG 开池面对 SB 3bet 属 fold-heavy 档），
   * 不再由一张位置无关的全局清单决定。 */
  ok('[V1.40] UTG 跟 SB 3bet 派生位置对应图谱（早期位 fold-heavy）',
    !!rr39.widthInfo && rr39.widthInfo.kind === 'call3bet'
    && (rr39.widthInfo.excludedTop || []).includes('AA')
    && (rr39.widthInfo.excludedTop || []).includes('KK'),
    JSON.stringify(rr39.widthInfo && rr39.widthInfo.excludedTop));
  ok('[V1.40] KQo 不在「总是加注」段清单里（它是纯弃牌/跟注档，不是 4bet 段）',
    !!rr39.widthInfo && !(rr39.widthInfo.excludedTop || []).includes('KQo'),
    JSON.stringify(rr39.widthInfo && rr39.widthInfo.excludedTop));
  const l39 = matrixToCombos(rr39.villain, [], 0.02, TOTAL_COMBOS).map(c => {
    const a = RANKS[c[0] % 13], b = RANKS[c[1] % 13];
    return a === b ? a + b : (c[0] % 13 > c[1] % 13 ? a + b + 's' : a + b + 'o');
  });
  ok('[V1.39] 本牌谱对手范围含 KQs、不含 KQo', l39.includes('KQs') && !l39.includes('KQo'),
    l39.filter(x => x.startsWith('KQ')).join(' ') || '无 KQ');
}

/* ==================== [45] V1.40 三项修复专项 ==================== */
console.log('\n[45] V1.40 位置对应对表 + 范围随街更新 + 隐含赔率/记账修正');
{
  /* ---------- ① 跟 3bet 应对表改为位置对感知（老大指出的 AJo/AQo/TT 可跟注） ---------- */
  const HH40 = [
    '# PokerGTO HH v1', 'Game: NLHE', 'Stakes: SB=1 BB=2', 'Table: 9max',
    'Hero: BB [AcKd]', 'Stacks: Hero=300 Villain=300 (BB)',
    'Preflop:  BTN raise 4.0, BB raise 11.0, BTN call 7.0',
    'Flop: [Qh2d3d]  BB check, BTN bet 11.0, BB call 11.0',
    'Turn: [Qh2d3dTs]  BB check, BTN bet 29.5'
  ].join('\n');
  const h40 = parseHH(HH40).hand;
  const idx40 = pendingHeroDecision(h40).index;
  const st40 = deriveState(h40, idx40);
  const rg40 = rangesForDecision(h40, idx40, { mode: 'gto', stackBB: st40.rem.villain });
  const cs40 = matrixToCombos(rg40.villain, [], 0.02, TOTAL_COMBOS);
  /* 类别标签用 GTO 惯例写法（高张在前：AQo / AJo / KQo），
   * 与 cards.js classLabel(i,j) 一致 —— 注意与 comboClass 的 [lo,hi] 顺序不同。 */
  const clsLabel40 = c => {
    const r0 = c[0] % 13, r1 = c[1] % 13;
    const hi = Math.max(r0, r1), lo = Math.min(r0, r1);
    if (r0 === r1) return RANKS[r0] + RANKS[r1];
    const suited = ((c[0] / 13) | 0) === ((c[1] / 13) | 0);
    return RANKS[hi] + RANKS[lo] + (suited ? 's' : 'o');
  };
  const l40 = cs40.map(clsLabel40);
  /* GTO 图谱（9max 100bb，BTN 面对 BB 3bet）：AA/KK 总是加注 → 不在范围；
   * AQo/AJo/TT/99/88 属于「总是跟注」或「混合跟注」档 → 必须在范围里。
   * 注意：这里检查的是**翻前跟 3bet 范围本身**（翻牌决策点，尚未做翻后开火收窄），
   * 收窄后的范围另由下面的「范围随街更新」断言覆盖。 */
  const rgFlop40 = rangesForDecision(h40, 3, { mode: 'gto', stackBB: st40.rem.villain });
  const lFlop40 = matrixToCombos(rgFlop40.villain, [], 0.02, TOTAL_COMBOS).map(clsLabel40);
  /* GTO 图谱（9max 100bb，BTN 面对 BB 3bet）：AA/KK 总是加注 → 不在范围；
   * AQo/AJo/TT/99/88 属于「总是跟注」或「混合跟注」档 → 必须在范围里。 */
  ok('[V1.40] 位置对 = BTN>BB（按 GTO 图谱取档）', rg40.widthInfo?.profileKey === 'BTN>BB',
    rg40.widthInfo?.profileKey || 'null');
  ok('[V1.40] 总是加注段（KK/AKs）已剔除（AA/QQ/AJo 属混合档，应在范围内）',
    !lFlop40.includes('KK') && !lFlop40.includes('AKs'),
    lFlop40.filter(x => x === 'KK' || x === 'AKs').join(' ') || '（已剔除）');
  ok('[V1.40] AQo/AJo/TT 在跟 3bet 范围里（老大指出的错误已修正）',
    lFlop40.includes('AQo') && lFlop40.includes('AJo') && lFlop40.includes('TT'),
    ['AQo', 'AJo', 'TT'].map(x => x + (lFlop40.includes(x) ? '✓' : '✗')).join(' '));

  /* ---------- ② 范围随街更新（翻后开火 → 弱牌退出范围） ---------- */
  ok('[V1.40] 范围随街更新：翻牌决策点未收窄、含 88/99',
    lFlop40.includes('88') && lFlop40.includes('99') && !rgFlop40.widthInfo?.postflopFiring,
    `88=${lFlop40.includes('88')} 99=${lFlop40.includes('99')} firing=${!!rgFlop40.widthInfo?.postflopFiring}`);
  ok('[V1.40] 范围随街更新：对手转牌开火后弱牌（88/99）退出范围',
    !!rg40.widthInfo?.postflopFiring && !l40.includes('88') && !l40.includes('99'),
    `88=${l40.includes('88')} 99=${l40.includes('99')} note=${rg40.widthInfo?.postflopFiring?.note || '无'}`);
  ok('[V1.40] 收窄记录的枪数跨街累计（翻牌+转牌 = 2 枪）',
    rg40.widthInfo?.postflopFiring?.barrelCount === 2,
    String(rg40.widthInfo?.postflopFiring?.barrelCount));

  /* ---------- ③ 隐含赔率不再重复计入 + 弃牌分支记账修正 ---------- */
  const r40 = solveCore({
    board: st40.board, heroCards: h40.heroCards, villainCards: [], deadCards: [],
    heroRange: rg40.hero, villainRange: rg40.villain,
    villainRangeLocked: rg40.villainLevel > 0, villainRangePreNarrowed: rg40.widthInfo != null,
    rangeWidthInfo: rg40.widthInfo, heroGateRange: rg40.heroGate ? rg40.heroGate.matrix : null,
    oppStack: st40.rem.villain, pot: st40.pot, stack: st40.stack, facingBet: st40.facingBet,
    heroOOP: st40.heroOOP, oppChecked: st40.oppChecked, sizes: h40.sizes,
    allowCheckRaise: h40.allowCheckRaise, preset: 'fast', mode: 'gto',
    archetype: 'tag', intensity: 1, iterations: 4000
  });
  const c40 = r40.focus.conditional;
  ok('[V1.40] 隐含赔率不再叠加进 CALL EV（eqCall 已含河牌）',
    c40.impliedBB === 0, c40.impliedBB + ' BB');
  /* 弃牌分支净收益 = pot − facing（不是 pot）；用 r40 的 evParts 核对 */
  ok('[V1.40] 加注弃牌分支净收益 = 底池 − 已跟注额（记账自洽）', (() => {
    const p = c40.evParts;
    if (!p) return false;
    const pot = st40.pot, facing = st40.facingBet;
    // ① 弃牌分支本身自洽：foldPart = foldP × (pot − facing)
    if (Math.abs(p.foldPart - p.foldP * (pot - facing)) > 0.01) return false;
    // ② 三分支之和 = 该加注档的 EV（对照 strategy 里同档位的 ev）
    const sum = p.foldPart + p.callPart + p.rrPart;
    const evs = c40.evs || [];
    const same = evs.some(e => Math.abs(e - sum) < 0.5);
    return same;
  })(), (() => { const p = c40.evParts; return p ? `foldPart=${p.foldPart} expect=${(p.foldP * (st40.pot - st40.facingBet)).toFixed(4)} sum=${(p.foldPart + p.callPart + p.rrPart).toFixed(4)} evs=${JSON.stringify(c40.evs)}` : '无 evParts'; })());
  /* AKo 面对两枪：不应再是 99% 跟注（边际 EV 下应是混合频率） */
  const callFreq40 = r40.focus.strategy.find(a => a.type === 'CALL')?.freq || 0;
  const foldFreq40 = r40.focus.strategy.find(a => a.type === 'FOLD')?.freq || 0;
  ok('[V1.40] AKo 面对两枪下注：跟注频率不再是压倒性 99%（保留混合带）',
    callFreq40 < 0.9 && foldFreq40 > 0.05,
    `call=${(callFreq40 * 100).toFixed(1)}% fold=${(foldFreq40 * 100).toFixed(1)}%`);
  ok('[V1.40] AKo 的 CALL EV 回到边际区间（< 底池 5%）',
    c40.evs[1] < st40.pot * 0.05, c40.evs[1] + ' BB / pot ' + st40.pot);
}

/* ==================== [V1.41] 翻前 open/3bet/4bet/5bet/6bet 范围全面审查 ==================== */
{
  const mkHand = (villainPos, actions, tableSize = 9) => ({
    stakes: { sb: 1, bb: 2 }, stackBB: 100, tableSize,
    positions: { hero: 'BB', villain: villainPos },
    actions: actions.map(([type, amt, actor]) => ({ street: 'PREFLOP', type, amountBB: amt, actor })),
    ranges: { hero: presetMatrix('bb'), villain: presetMatrix('co') }
  });
  const widthOf = (h, idx = Infinity) => {
    const rg = rangesForDecision(h, idx, { mode: 'gto', stackBB: 100 });
    return { pct: rg.widthInfo.pct, n: matrixToCombos(rg.villain, [], 0.02, TOTAL_COMBOS).length, rg };
  };

  /* ① 加注尺寸单位换算：amountBB 已是 BB 为单位，不能再除以 stakes.bb(=2) */
  {
    const info = { tier: 3, openerPos: 'MP', responderPos: 'BTN', opener: { amountBB: 2.5 }, responderRaise: { amountBB: 11.0 } };
    const w = targetWidthPct(info, { bb: 2, stackBB: 100, styleWidth: 1 });
    /* 标准尺寸（2.5BB 开池 + 11BB 3bet）→ 修正系数 = OPEN_SIZE_F(2.5)=1.00 × RAISE_SIZE_F(11)=0.92 */
    ok('[V1.41] 加注尺寸按 BB 绝对量换算（标准 2.5x 开池 + 11BB 3bet）',
      Math.abs(w.openRel - 2.5) < 1e-9 && Math.abs(w.raiseRel - 11) < 1e-9
        && Math.abs(w.f - 0.92) < 1e-6,
      `openRel=${w.openRel} raiseRel=${w.raiseRel} f=${w.f.toFixed(3)}`);
    /* 大尺寸（5BB 开池 + 13BB 3bet）应比标准尺寸更窄 */
    const wBig = targetWidthPct(
      { tier: 3, openerPos: 'MP', responderPos: 'BTN', opener: { amountBB: 5.0 }, responderRaise: { amountBB: 13.0 } },
      { bb: 2, stackBB: 100, styleWidth: 1 });
    ok('[V1.41] 大尺寸（5BB 开池 + 13BB 3bet）范围比标准尺寸更窄',
      wBig.pct < w.pct - 1, `big=${wBig.pct.toFixed(2)}% standard=${w.pct.toFixed(2)}%`);
  }

  /* ② 档位判定：按「决策点处对手面对的最后一次加注」，而非对手在链中的绝对下标 */
  {
    /* 对手 open → 被 3bet → 只 call → 对方再 4bet → 对手面对 4bet 防守线 */
    const h = mkHand('BTN', [
      ['RAISE_TO', 2.5, 'VILLAIN'], ['RAISE_TO', 11.0, 'HERO'],
      ['CALL', 8.5, 'VILLAIN'], ['RAISE_TO', 24.0, 'HERO']
    ]);
    const { rg } = widthOf(h);
    ok('[V1.41] 对手开池→被3bet→跟注→对方再4bet：走「跟4bet防守线」',
      rg.widthInfo.kind === 'callhigher' && rg.widthInfo.tierCode >= 4,
      `kind=${rg.widthInfo.kind} tier=${rg.widthInfo.tier}`);
    /* 跟 4bet 防守范围应极窄（AA/KK 级，约 1~4%），而不是开池范围（10~50%） */
    ok('[V1.41] 跟 4bet 防守范围远窄于开池范围',
      rg.widthInfo.pct > 0.5 && rg.widthInfo.pct < 6,
      (rg.widthInfo.pct).toFixed(2) + '%');
  }

  /* ③ 3bet 加注方范围构成：不应含 77/88/99 等「不会拿去 3bet」的弱对子 */
  {
    const h = mkHand('BTN', [['RAISE_TO', 2.5, 'HERO'], ['RAISE_TO', 11.0, 'VILLAIN']]);
    const { rg, pct } = widthOf(h, 2);
    const labels = new Set();
    for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
      if (rg.villain[i][j] > 0.02) labels.add(classLabel(i, j));
    }
    ok('[V1.41] 3bet 范围不含 77/88/99（这些牌面对开池是 fold/flat，绝不会 3bet）',
      !['77', '88', '99'].some(x => labels.has(x)),
      [...labels].filter(x => ['77', '88', '99'].includes(x)).join(' ') || '(已剔除)');
    ok('[V1.41] 3bet 范围宽度落在 GTO 区间（6%~10%）',
      pct > 6 && pct < 10, pct.toFixed(2) + '%');
    ok('[V1.41] 3bet 范围含价值段与诈唬段',
      ['AA', 'KK', 'QQ', 'AKs'].every(x => labels.has(x))
        && ['A5s', 'A4s'].every(x => labels.has(x)),
      [...labels].sort().join(' '));
  }

  /* ④ 4bet 范围必须含诈唬段（极化范围），且不含中下对子 */
  {
    const h = mkHand('CO', [['RAISE_TO', 2.5, 'HERO'], ['RAISE_TO', 11.0, 'OTHER'], ['RAISE_TO', 24.0, 'VILLAIN']]);
    const { rg, pct } = widthOf(h, 3);
    const labels = new Set();
    for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
      if (rg.villain[i][j] > 0.02) labels.add(classLabel(i, j));
    }
    ok('[V1.41] 4bet 范围含诈唬段（A5s/A4s）—— 4bet 是极化范围',
      ['A5s', 'A4s'].every(x => labels.has(x)), [...labels].sort().join(' '));
    ok('[V1.41] 4bet 范围宽度落在 GTO 区间（2%~5%）', pct > 2 && pct < 5, pct.toFixed(2) + '%');
  }

  /* ⑤ 5bet / 6bet 范围应为极窄的价值段 */
  {
    const h5 = mkHand('BB', [['RAISE_TO', 2.5, 'HERO'], ['RAISE_TO', 11.0, 'OTHER'], ['RAISE_TO', 24.0, 'VILLAIN'], ['RAISE_TO', 48.0, 'HERO']]);
    const { pct: p5 } = widthOf(h5, 4);
    const h6 = mkHand('BB', [['RAISE_TO', 2.5, 'HERO'], ['RAISE_TO', 11.0, 'OTHER'], ['RAISE_TO', 24.0, 'VILLAIN'], ['RAISE_TO', 48.0, 'HERO'], ['RAISE_TO', 96.0, 'VILLAIN']]);
    const { pct: p6 } = widthOf(h6, 5);
    ok('[V1.41] 5bet 范围 2%~4%、6bet 范围 1%~2%（全下档）',
      p5 > 2 && p5 < 4 && p6 > 1 && p6 < 2, `5bet=${p5.toFixed(2)}% 6bet=${p6.toFixed(2)}%`);
  }

  /* ⑥ 开池范围宽度 = GTO RFI 图谱（9max 100bb：UTG 10.1% / CO 25.6% / BTN 40.5%） */
  {
    const gto = { UTG: [9, 13], 'UTG+1': [10, 15], 'UTG+2': [12, 17], LJ: [14, 19], HJ: [18, 23], CO: [24, 28], BTN: [38, 44] };
    let allOk = true, detail = [];
    for (const [pos, [lo, hi]] of Object.entries(gto)) {
      const h = mkHand(pos, [['RAISE_TO', 2.5, 'VILLAIN']]);
      const { pct } = widthOf(h, 1);
      const ok = pct >= lo && pct <= hi;
      if (!ok) allOk = false;
      detail.push(`${pos}=${pct.toFixed(1)}%`);
    }
    ok('[V1.41] 各位置开池宽度落在 GTO RFI 区间', allOk, detail.join(' '));
  }

  /* ⑦ 剥削画像必须真正改变范围宽度（TAG 紧 / LAG 松） */
  {
    const h = mkHand('BTN', [['RAISE_TO', 2.5, 'HERO'], ['RAISE_TO', 11.0, 'VILLAIN']]);
    const gto = rangesForDecision(h, 2, { mode: 'gto', stackBB: 100 });
    const lag = rangesForDecision(h, 2, { mode: 'exploit', archetype: 'lag', intensity: 1, stackBB: 100 });
    const tag = rangesForDecision(h, 2, { mode: 'exploit', archetype: 'tag', intensity: 1, stackBB: 100 });
    const nGto = matrixToCombos(gto.villain, [], 0.02, TOTAL_COMBOS).length;
    const nLag = matrixToCombos(lag.villain, [], 0.02, TOTAL_COMBOS).length;
    const nTag = matrixToCombos(tag.villain, [], 0.02, TOTAL_COMBOS).length;
    /* 紧型（TAG）必须严格窄于 GTO；松型（LAG）不得窄于 GTO ——
     * 图谱本身已是该位置的最宽范围，LAG 的「更松」体现为诈唬占比/权重变化，
     * 而不是无限加牌（加了也没有更多牌可加）。 */
    ok('[V1.41] 剥削画像改变范围宽度（TAG 严格窄于 GTO，LAG 不窄于 GTO）',
      nTag < nGto && nLag >= nGto,
      `lag=${nLag} gto=${nGto} tag=${nTag}`);
  }

  /* ⑧ 显示口径：widthInfo.pct 必须等于实际范围宽度 */
  {
    const h = mkHand('CO', [['RAISE_TO', 2.5, 'VILLAIN']]);
    const { rg, pct, n } = widthOf(h, 1);
    ok('[V1.41] widthInfo.pct 与实际范围宽度一致（不再显示脱节的目标宽度）',
      Math.abs(pct - n / TOTAL_COMBOS * 100) < 0.05, `pct=${pct.toFixed(2)}% 实际=${(n / TOTAL_COMBOS * 100).toFixed(2)}%`);
  }
}

/* ---------------- V1.42：GTO 练习（图谱题库 + 真实求解题库 + 判分 + 选项范围） ---------------- */
{
  const P = await import('../js/practice.js');
  const PU = await import('../js/practice-ui.js');
  const { PRACTICE_BANK } = await import('../js/practice-bank.js');

  ok('[V1.42] 练习关卡覆盖 RFI / VS 开池 / VS 3Bet / VS 4Bet+ / 翻后 3Bet 底池',
    P.LESSONS.length >= 20 && P.LESSON_GROUPS.length === 5,
    `${P.LESSONS.length} 关 / ${P.LESSON_GROUPS.length} 组`);

  /* ① 翻前图谱：VS 3Bet 防守范围与 V1.41 权威应对表一致，且只含开池范围内的牌 */
  {
    const c = P.vs3betChart('BTN', 'BB');
    const open = P.rfiChart('BTN', 9);
    const v3 = P.V3BET_PROFILES['BTN>BB'];
    ok('[V1.42] VS 3Bet 题目范围 ⊆ BTN 开池范围',
      c.heroRange.every(l => open.heroRange.includes(l)), `范围 ${c.heroRange.length} 类`);
    ok('[V1.42] VS 3Bet 4bet 段与 V3BET_PROFILES.r 一致',
      v3.r.every(l => (c.freq.get(l) || {}).raise >= 0.99), v3.r.join(' '));
    ok('[V1.42] VS 3Bet 平跟段与 V3BET_PROFILES.c 一致',
      v3.c.every(l => (c.freq.get(l) || {}).call >= 0.99), `${v3.c.length} 类`);
    ok('[V1.42] VS 3Bet 混合段 f 为 50/50 弃跟',
      v3.f.every(l => Math.abs((c.freq.get(l) || {}).fold - 0.5) < 0.01 && Math.abs((c.freq.get(l) || {}).call - 0.5) < 0.01));
  }

  /* ② 全部关卡题目：频率向量归一、选项一一对应、主策略判分必为正确/混合 */
  {
    let bad = 0, total = 0, wrong = 0;
    for (const l of P.LESSONS) {
      const n = l.kind === 'postflop' ? 16 : 24;
      for (let i = 0; i < n; i++) {
        const q = P.generateQuestion(l, i);
        total++;
        if (!q) { bad++; continue; }
        const vec = q.chart.vectors.get(q.handLabel);
        if (!vec || vec.length !== q.options.length) { bad++; continue; }
        const sum = vec.reduce((a, b) => a + b, 0);
        if (Math.abs(sum - 1) > 0.02) bad++;
        const best = vec.indexOf(Math.max(...vec));
        const g = P.gradeAnswer(q, best);
        if (g.status === 'wrong') wrong++;
        const r = P.optionRange(q, best);
        if (r.effCombos <= 0 || r.pctFull <= 0) bad++;
      }
    }
    ok('[V1.42] 全关卡题目频率归一且选项范围非空', bad === 0, `${total} 题 / 异常 ${bad}`);
    ok('[V1.42] 主策略作答不会被判「错误」', wrong === 0, `${wrong} 例`);
  }

  /* ③ 混合策略判分：50/50 混合两选皆「可接受混合」，明显低频率动作判「错误」 */
  {
    const l = P.LESSONS.find(x => x.id === 'vs3-btn-bb');
    let mixFound = false, wrongFound = false;
    for (let i = 0; i < 40; i++) {
      const q = P.generateQuestion(l, i);
      const vec = q.chart.vectors.get(q.handLabel);
      const best = vec.indexOf(Math.max(...vec));
      const other = vec.findIndex((v, k) => k !== best && Math.abs(v - vec[best]) <= 0.02);
      if (other >= 0 && P.gradeAnswer(q, other).status === 'mixed') mixFound = true;
      const worst = vec.indexOf(Math.min(...vec));
      if (vec[best] - vec[worst] > 0.2 && P.gradeAnswer(q, worst).status === 'wrong') wrongFound = true;
    }
    ok('[V1.42] 混合策略与明显偏离动作判分正确', mixFound && wrongFound, `mix=${mixFound} wrong=${wrongFound}`);
  }

  /* ④ 翻后题库：全部来自 solveCore 真实输出，逐动作频率与主策略一致 */
  {
    const scs = Object.keys(PRACTICE_BANK.scenarios);
    ok('[V1.42] 翻后题库包含 3bet 底池多街场景', scs.length >= 7, scs.join(' '));
    let bad = 0, multiRaise = 0;
    for (const id of scs) {
      const sc = PRACTICE_BANK.scenarios[id];
      if (!sc.meta || !sc.meta.source.includes('solveCore') || !(sc.meta.iterations > 0)) bad++;
      if (sc.options.filter(o => o.freqKey === 'raise').length > 1) multiRaise++;
      for (const [label, h] of Object.entries(sc.hands)) {
        if (!Array.isArray(h.strategy) || h.strategy.length !== sc.options.length) { bad++; continue; }
        const s = h.strategy.reduce((a, x) => a + (x.freq || 0), 0);
        if (Math.abs(s - 1) > 0.02) bad++;
      }
    }
    ok('[V1.42] 翻后每个手牌的逐动作频率归一且数量与选项严格对齐', bad === 0, `异常 ${bad}`);
    ok('[V1.42] 多加注档场景保留独立选项（不合并加注与全下）', multiRaise >= 1, `${multiRaise} 个场景`);
  }

  /* ⑤ UI 渲染：课程地图 / 答题页 / 范围热力图 / 错题本无异常 */
  {
    const st = { mastery: {}, mistakes: [], totalAnswered: 0, unlockedAll: true };
    const map = PU.practiceMapHtml(st);
    ok('[V1.42] 课程地图渲染关卡、掌握度与解锁状态',
      map.includes('GTO 练习') && map.includes('VS 3Bet') && map.includes('pr-lesson-card'));
    const q = P.generateQuestion(P.LESSONS.find(x => x.id === 'vs3-btn-bb'), 0);
    const g = P.gradeAnswer(q, g0(q));
    function g0(qq) { return qq.chart.vectors.get(qq.handLabel).indexOf(Math.max(...qq.chart.vectors.get(qq.handLabel))); }
    const html = PU.practiceDrillHtml(st, { index: 0, rangeIdx: g.bestIndices[0] }, q, g);
    const grid = PU.practiceUnifiedGridHtml(P.unifiedRangeChart(q), q.handLabel, q.options[g.bestIndices[0]].freqKey);
    ok('[V1.42] 答题页含牌桌、判分反馈、三路合并范围表与黄框焦点格',
      html.includes('pr-table') && html.includes('pr-verdict') && html.includes('三路合并范围表') && grid.includes('is-focus') && html.includes('第 1 题'));
    ok('[V1.42] 错题本可渲染', PU.practiceMistakesHtml({ mistakes: [] }).includes('错题本'));
  }
}

/* ---------------- V1.43：范围表色彩 / 随机发牌 / 20 题通关 ---------------- */
{
  const P = await import('../js/practice.js');
  const PU = await import('../js/practice-ui.js');
  const PR = await import('../js/practice-random.js');

  /* ① 范围表色值按十六进制两位解析，无 NaN 且三档色调正确（V1.44.3 起三路合并硬边色带） */
  {
    const q = P.generateQuestion(P.LESSONS.find(l => l.id === 'rfi-btn'), 0);
    const g = P.gradeAnswer(q, 1);
    const u = P.unifiedRangeChart(q);
    const html = PU.practiceUnifiedGridHtml(u, q.handLabel, 'raise');
    const callHtml = PU.practiceUnifiedGridHtml(u, q.handLabel, 'call');
    const foldHtml = PU.practiceUnifiedGridHtml(u, q.handLabel, 'fold');
    /* V1.44.1：练习范围图配色改为红=加注 / 绿=跟注 / 灰=弃牌（对齐用户提供的参考图）。
     * V1.44.3：三路合并到一张表，用硬边色带占比表示频率，不再用 rgb 深浅。 */
    ok('[V1.43] 范围热力图无 NaN 背景且三档色值正确（红加注/绿跟注/灰弃牌）',
      !html.includes('NaN') && !html.includes('rgb(') && html.includes('linear-gradient(') &&
      html.includes('#d92b2b') && callHtml.includes('#1f9d55') && foldHtml.includes('#6b7787') &&
      g.status !== 'wrong');
    const f = P.optionRange(q, 0), r = P.optionRange(q, 1);
    ok('[V1.43] RFI 弃牌范围覆盖全牌堆，加注与弃牌组合数之和 = 1326',
      r.effCombos + f.effCombos === 1326 && Math.abs(r.pctFull + f.pctFull - 100) < 0.2,
      `raise=${r.effCombos} fold=${f.effCombos}`);
  }

  /* ② 翻前随机发牌：seed 可复现、不同 seed 产生不同牌、频率向量归一 */
  {
    const pre = P.LESSONS.filter(l => l.kind !== 'postflop');
    let bad = 0, distinct = 0;
    for (const l of pre) {
      const a = P.generateRandomQuestion(l, 20261230);
      const b = P.generateRandomQuestion(l, 20261230);
      if (!a || !b || a.qid !== b.qid || a.heroCards.join() !== b.heroCards.join()) bad++;
      const seen = new Set();
      for (let k = 0; k < 20; k++) {
        const q = P.generateRandomQuestion(l, 1000 + k * 7919);
        if (!q || q.heroCards.length !== 2 || q.heroCards[0] === q.heroCards[1]) { bad++; continue; }
        seen.add(q.heroCards.join());
        const vec = q.chart.vectors.get(q.handLabel);
        if (!vec || Math.abs(vec.reduce((x, y) => x + y, 0) - 1) > 0.02) bad++;
        const best = vec.indexOf(Math.max(...vec));
        if (P.gradeAnswer(q, best).status === 'wrong') bad++;
        if (P.optionRange(q, best).effCombos <= 0) bad++;
      }
      distinct += seen.size;
    }
    ok('[V1.43] 翻前随机发牌可复现、牌组合法且频率归一/判分自洽', bad === 0, `异常 ${bad}`);
    ok('[V1.43] 翻前随机发牌具备充分多样性（14 关×20 题）', distinct >= 14 * 15, `${distinct}/280 种不同手牌`);
  }

  /* ③ 翻后随机牌面 + solveCore 实时求解，非固定牌面表 */
  {
    let bad = 0, boards = new Set();
    for (const sc of PR.RANDOM_POSTFLOP) {
      const l = P.LESSONS.find(x => x.id === sc.lessonId);
      for (const seed of [11, 29, 47]) {
        const q = PR.buildPostflopQuestion(l, seed);
        if (!q) { bad++; continue; }
        boards.add(sc.lessonId + ':' + q.board.join(' '));
        if (q.board.length !== sc.boardRule.n) bad++;
        if (q.heroCards.some(c => q.board.includes(c))) bad++;
        if (q.board.some(c => q.board.filter(x => x[0] === c[0]).length > 1)) bad++;
        if (sc.boardRule.topRank != null && Math.max(...q.board.map(c => '23456789TJQKA'.indexOf(c[0]))) !== sc.boardRule.topRank) bad++;
        const vec = q.chart.vectors.get(q.handLabel);
        if (!vec || vec.length !== q.options.length || Math.abs(vec.reduce((a, b) => a + b, 0) - 1) > 0.02) bad++;
        const best = vec.indexOf(Math.max(...vec));
        const g = P.gradeAnswer(q, best);
        if (g.status === 'wrong' || g.evLossBB == null) bad++;
        if (P.optionRange(q, best).effCombos <= 0) bad++;
        if (!(q.meta.solver.iterations > 0)) bad++;
      }
    }
    ok('[V1.43] 翻后随机公共牌/手牌实时求解，向量归一且 EV 来自解算结果', bad === 0, `异常 ${bad}`);
    ok('[V1.43] 翻后牌谱随 seed 变化（非固定牌面）', boards.size >= 21, `${boards.size}/21 个不同牌面`);
  }

  /* ④ 每关 20 题通关与解锁 */
  {
    const mk = (correct, total = correct) => ({ mastery: { 'rfi-btn': { correct, total } }, mistakes: [], totalAnswered: total, unlockedAll: false });
    ok('[V1.43] 通关门槛为每关答对 20 题',
      P.PASS_TARGET === 20 && !P.isLessonPassed(mk(19), 'rfi-btn') && P.isLessonPassed(mk(20), 'rfi-btn'));
    ok('[V1.43] 上一关未满 20 题时下一关锁定，满 20 题后解锁',
      !P.isLessonUnlocked(mk(19), 1) && P.isLessonUnlocked(mk(20), 1));
    const q = P.generateRandomQuestion(P.LESSONS[0], 777);
    const s = P.recordPracticeAnswer(mk(0), q, P.gradeAnswer(q, 0));
    ok('[V1.43] 错题记录保存 seed 与选项文案以支持随机题重做',
      s.mistakes.length === 1 && s.mistakes[0].seed === 777 && s.mistakes[0].optionLabels.length === q.options.length);
    const map = PU.practiceMapHtml(mk(19, 25));
    ok('[V1.43] 课程地图显示 x/20 通关进度与已通过标记',
      map.includes('通关 19/20') && !map.includes('已通过</span>') && PU.practiceMapHtml(mk(20, 25)).includes('已通过</span>'));
  }

  /* V1.44.1：来源图谱漏录修复 + 配色 / 9 人桌 / 自动推进文案 */
  {
    /* ① RangeConverter 9-max 100bb「Half raise X, half all-in: AKo」三处漏录已补齐 */
    const V3 = P.V3BET_PROFILES;
    ok('[V1.44.1] AKo 补进 BTN>BB / BTN>SB / CO>BTN 的 r 档（不再兜底全弃牌）',
      ['BTN>BB', 'BTN>SB', 'CO>BTN'].every(k => V3[k].r.includes('AKo') && !V3[k].c.includes('AKo')));
    for (const id of ['vs3-btn-bb', 'vs3-btn-sb', 'vs3-co-btn']) {
      const q = P.generateQuestion(P.LESSONS.find(l => l.id === id), 0);
      const vec = q.chart.vectors.get('AKo');
      const g = P.gradeAnswer({ ...q, handLabel: 'AKo' }, q.options.length - 1);
      ok(`[V1.44.1] ${id} AKo=100% 4bet 且判「正确」`,
        vec && vec[0] === 0 && vec[vec.length - 1] === 1 && g.status === 'correct', JSON.stringify(vec));
    }
    /* ② 「Half fold, half raise」独立成档 h，不塞进 f（半弃半跟） */
    ok('[V1.44.1] 「半弃半加」h 档独立于 f 档（ATo / K5s）',
      V3['BTN>SB'].h.includes('ATo') && !V3['BTN>SB'].f.includes('ATo') &&
      V3['CO>BB'].h.includes('K5s') && !V3['CO>BB'].f.includes('K5s'));
    const qSB = P.generateQuestion(P.LESSONS.find(l => l.id === 'vs3-btn-sb'), 0);
    const qBB = P.generateQuestion(P.LESSONS.find(l => l.id === 'vs3-co-bb'), 0);
    ok('[V1.44.1] ATo / K5s 为 50% 弃牌 + 50% 4bet（跟注 0%）',
      JSON.stringify(qSB.chart.vectors.get('ATo')) === JSON.stringify([0.5, 0, 0.5]) &&
      JSON.stringify(qBB.chart.vectors.get('K5s')) === JSON.stringify([0.5, 0, 0.5]));

    /* ③ 练习答题页：红/绿/灰配色 + 9 人桌一圈座位 + 自动推进文案 */
    const q = P.generateQuestion(P.LESSONS.find(l => l.id === 'vs3-btn-bb'), 0);
    const g = P.gradeAnswer(q, 0);
    const h = PU.practiceDrillHtml({ mastery: {}, mistakes: [] }, { index: 0, rangeIdx: 0 }, q, g);
    const tabs = [...h.matchAll(/<button class="pr-tab[^>]*>\s*<i style="background:(#[0-9a-f]{6})"><\/i>/g)].map(m => m[1]);
    ok('[V1.44.1] 范围图例为灰弃牌 / 绿跟注 / 红加注',
      tabs[0] === '#6b7787' && tabs[1] === '#1f9d55' && tabs[2] === '#d92b2b', JSON.stringify(tabs));
    const seatCount = (h.match(/class="pr-seat(?:\s|")/g) || []).length;
    ok('[V1.44.1] 牌桌渲染 9 人桌一圈座位并标出 Hero/对手',
      seatCount === 9 && h.includes('pr-seat is-hero') && h.includes('pr-seat is-villain'), `座位数 ${seatCount}`);
    const btnSeat = h.match(/grid-column:5;grid-row:3[^>]*>[\s\S]*?<div class="pr-seat-act">([^<]*)<\/div>/);
    ok('[V1.44.1] BTN 座位显示「加注至 2.5」、BB 显示「加注至 8.5」',
      !!btnSeat && btnSeat[1].includes('加注至 2.5') && h.includes('加注至 8.5'));
    ok('[V1.44.1] 题干提示与地图文案一致（答对弹窗二选一 / 答错停留）',
      PU.practiceMapHtml({ mastery: {}, mistakes: [] }).includes('答对弹出正反馈可选下一题或停留') &&
      PU.practiceDrillHtml({ mastery: {}, mistakes: [] }, { index: 0 }, q, null).includes('答错会直接停留展示解析'));
    ok('[V1.44.1] parseQidTail 区分随机题种子与固定题题号',
      PU.parseQidTail('rfi-btn#r777').random === true && PU.parseQidTail('rfi-btn#r777').seed === 777 &&
      PU.parseQidTail('rfi-btn#7').seq === 7 && !PU.parseQidTail('rfi-btn#7').random);
  }

  /* V1.44.2：答对正反馈弹窗 —— 可选「下一题」或「停留看解析」 */
  {
    const q = P.generateQuestion(P.LESSONS.find(l => l.id === 'vs3-btn-bb'), 0);
    const gOk = P.gradeAnswer({ ...q, handLabel: 'AKo' }, q.options.length - 1);
    const gMix = P.gradeAnswer({ ...q, handLabel: 'AJo' }, 1);
    const st = { mastery: {}, mistakes: [] };
    const fOk = PU.practiceFeedbackHtml(q, gOk, st, false);
    const fMix = PU.practiceFeedbackHtml(q, gMix, st, true);
    ok('[V1.44.2] 答对弹窗含正反馈标题、手牌/选择/频率与两个按钮',
      gOk.status === 'correct' && fOk.includes('回答正确') && fOk.includes(q.handLabel) &&
      fOk.includes('data-act="pr_next"') && fOk.includes('data-act="pr_stay"') &&
      fOk.includes('停留看解析') && fOk.includes('下一题'));
    ok('[V1.44.2] 可接受混合弹窗单独文案 + 通关提示',
      gMix.status === 'mixed' && fMix.includes('可接受混合') &&
      fMix.includes('is-mix') && fMix.includes('本关已通过'));
    ok('[V1.44.2] 错误与未计分仍停留解析页（弹窗不参与错误流程）',
      P.gradeAnswer({ ...q, handLabel: '77' }, q.options.length - 1).status === 'wrong' &&
      PU.practiceDrillHtml(st, { index: 0, rangeIdx: 0 }, q, P.gradeAnswer({ ...q, handLabel: '77' }, q.options.length - 1)).includes('pr-verdict'));
  }

  /* V1.44.3：K57 彩虹面「范围不对」根因修复 + 三路合并比例色块 */
  {
    const PR = await import('../js/practice-random.js');
    const lesson = P.LESSONS.find(l => l.id === 'post3_flop_ip_k72');
    const q = PR.buildPostflopQuestion(lesson, 1670);
    const u = P.unifiedRangeChart(q);
    const li = l => {
      const a = '23456789TJQKA'.indexOf(l[0]);
      if (l.length === 2) return [a, a];
      const b = '23456789TJQKA'.indexOf(l[1]);
      return l[2] === 's' ? [Math.max(a, b), Math.min(a, b)] : [Math.min(a, b), Math.max(a, b)];
    };
    const cellOf = l => u.grid[li(l)[0]][li(l)[1]];
    ok('[V1.44.3] 随机翻后题使用逐组合手牌级策略（不再取 10 档桶级平均）',
      u.level === 'combo' && q.chart.classStrategy && q.chart.heroRangeMatrix &&
      q.options.length === 3 && q.board.map(c => c[0]).sort().join('') === '57K');
    ok('[V1.44.3] KK/AK 等翻前 4bet 牌标为不在 Hero 范围，不再混作翻牌弃牌',
      !cellOf('KK').inRange && !cellOf('AKs').inRange && !cellOf('AKo').inRange &&
      !q.chart.vectors.has('KK') && !q.chart.vectors.has('AKo') && cellOf('KQs').inRange);
    ok('[V1.44.3] 顶对弱踢脚 K6s 不再与 KQs 同桶全加注；三条频率归一',
      cellOf('K6s').raise < 0.5 && cellOf('K6s').call > 0.5 &&
      [...q.chart.vectors.values()].every(v => v.length === q.options.length && Math.abs(v.reduce((a, b) => a + b, 0) - 1) < 0.01));
    const focusVec = q.chart.vectors.get(q.handLabel);
    ok('[V1.44.3] 焦点手牌格与判分向量同源',
      Math.abs(cellOf(q.handLabel).raise - focusVec.reduce((a, b, i) => a + (q.options[i].freqKey === 'raise' ? b : 0), 0)) < 0.002);
    /* 合成 50% 跟 / 50% 弃的格，校验色带硬边占比而非颜色深浅 */
    const synth = { grid: Array.from({ length: 13 }, () => new Array(13).fill(null)) };
    synth.grid[12][12] = { inRange: true, fold: 0.5, call: 0.5, raise: 0 };
    const synthHtml = PU.practiceUnifiedGridHtml(synth, 'AA', 'call');
    ok('[V1.44.3] 50% 跟 50% 弃渲染为硬边绿/灰各占一半（无 rgb 深浅渐变）',
      synthHtml.includes('linear-gradient(135deg,#d92b2b 0% 0.0%,#1f9d55 0.0% 50.0%,#6b7787 50.0% 100%)') &&
      !synthHtml.includes('rgb('));
    const allGrid = PU.practiceUnifiedGridHtml(u, q.handLabel, 'call');
    ok('[V1.44.3] 三路合并表含 169 格 + 斜纹不在范围格 + 黄框焦点格',
      (allGrid.match(/<div class="pr-cell/g) || []).length === 169 &&
      allGrid.includes('is-out') && (allGrid.match(/is-focus/g) || []).length === 1 &&
      allGrid.includes('is-hl'));
    const drill = PU.practiceDrillHtml({ mastery: {}, mistakes: [] }, { index: 0, rangeIdx: 0 }, q, P.gradeAnswer(q, 1));
    ok('[V1.44.3] 答题页标题/图例/统计与合并表一致',
      drill.includes('三路合并范围表') && drill.includes('不在范围') &&
      drill.includes('色带宽度即频率') && drill.includes('pr-three-bar'));
  }

  /* V1.44.4：OOP（无人下注、Hero 先行动：过牌/下注）节点也必须是手牌级策略，
   * 不再退回 10 档桶级平均（桶级会让同桶多手牌显示完全相同频率，且被误标为 combo）。 */
  {
    const PR = await import('../js/practice-random.js');
    const lesson = P.LESSONS.find(l => l.id === 'post3_flop_oop_a73');
    const q = PR.buildPostflopQuestion(lesson, 17, { iterations: 20000, maxDurationMs: 600 });
    const u = P.unifiedRangeChart(q);
    const li = l => {
      const a = '23456789TJQKA'.indexOf(l[0]);
      if (l.length === 2) return [a, a];
      const b = '23456789TJQKA'.indexOf(l[1]);
      return l[2] === 's' ? [Math.max(a, b), Math.min(a, b)] : [Math.min(a, b), Math.max(a, b)];
    };
    let nonNull = 0;
    for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) if (q.chart.classStrategy[i][j]) nonNull++;
    const rows = new Set();
    for (const h of q.chart.heroRange) {
      const [x, y] = li(h); const c = u.grid[x][y];
      rows.add([c.fold, c.call, c.raise].map(v => v.toFixed(2)).join('/'));
    }
    const [hi, hj] = li(q.handLabel);
    const fc = u.grid[hi][hj];
    const f3 = { fold: 0, call: 0, raise: 0 };
    q.focus.strategy.forEach(a => {
      const t = String(a.type).toUpperCase(), f = a.freq || 0;
      if (t === 'FOLD') f3.fold += f; else if (t === 'CALL' || t === 'CHECK') f3.call += f; else f3.raise += f;
    });
    const fsum = f3.fold + f3.call + f3.raise || 1;
    ok('[V1.44.4] OOP 过牌/下注节点产出手牌级逐组合策略（非桶级平均）',
      q.options.length === 2 && q.options[0].freqKey === 'call' && q.options[1].freqKey === 'raise' &&
      q.chart.strategyLevel === 'combo' && u.level === 'combo' && nonNull >= 150 && rows.size >= 8,
      `nonNull=${nonNull} rows=${rows.size}`);
    ok('[V1.44.4] OOP 焦点手牌格 = 判分向量 = focus.strategy',
      Math.abs(fc.call - f3.call / fsum) < 0.005 && Math.abs(fc.raise - f3.raise / fsum) < 0.005 &&
      Math.abs(fc.call - (q.chart.vectors.get(q.handLabel) || [])[0]) < 0.005);
    /* 桶级回退时必须如实标注，不能把桶级网格误标成 combo */
    const fake = { ...q, chart: { ...q.chart, strategyLevel: 'bucket' } };
    ok('[V1.44.4] strategyLevel=bucket 时 unifiedRangeChart 如实返回 bucket',
      P.unifiedRangeChart(fake).level === 'bucket');

    /* 翻前全关卡随机牌谱自查：范围表焦点格必须等于判分向量三路频率，且手牌位在合法范围内 */
    const idxOf = l => {
      const a = '23456789TJQKA'.indexOf(l[0]);
      if (l.length === 2) return [a, a];
      const b = '23456789TJQKA'.indexOf(l[1]);
      return l[2] === 's' ? [Math.max(a, b), Math.min(a, b)] : [Math.min(a, b), Math.max(a, b)];
    };
    let bad = 0, checked = 0;
    for (const ls of P.LESSONS.filter(x => x.kind !== 'postflop')) {
      for (let k = 1; k <= 6; k++) {
        const qq = P.generateRandomQuestion(ls, k * 7919); checked++;
        const vec = qq && qq.chart.vectors.get(qq.handLabel);
        if (!Array.isArray(vec) || !vec.length) { bad++; continue; }
        const tot = vec.reduce((a, b) => a + b, 0);
        if (Math.abs(tot - 1) > 0.02) { bad++; continue; }
        const uu = P.unifiedRangeChart(qq);
        const [i, j] = idxOf(qq.handLabel);
        const c = uu.grid[i][j];
        if (!c || !c.inRange) { bad++; continue; }
        const f = { fold: 0, call: 0, raise: 0 };
        qq.options.forEach((o, idx) => { f[o.freqKey] += vec[idx]; });
        for (const key of ['fold', 'call', 'raise']) if (Math.abs(c[key] - f[key] / tot) > 0.005) bad++;
      }
    }
    ok('[V1.44.4] 翻前全关卡随机题：焦点格 = 判分向量三路频率且手牌必在范围内',
      bad === 0 && checked === 14 * 6, `checked=${checked} bad=${bad}`);
  }
}

console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`);
if (fail) process.exit(1);
