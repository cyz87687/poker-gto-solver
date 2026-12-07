/* cdp_v38.mjs —— V1.29 专项：翻前冷跟注（cold call）范围派生
 * 背景：老大指出「CO 冷跟注 BTN open，河牌下注范围里怎么会有 J2s，翻前能进来吗？」
 * 根因：旧实现只对加注方派生范围；对手只是 CALL 时 tier=null → 直接用位置预设，
 *       而 posPreset 只映射 BB/SB/BTN，CO 被 fallback 到 'btn'（开池 62%，826 组合），
 *       J2s 权重 0.455 → 河牌下注范围出现 J2s。
 * 本脚本核查：冷跟注派生生效、范围收窄至 ~11%、J2s 权重归零、河牌条件化仍启用、
 *            决策不推出全下、结果页范围口径标注「冷跟注」、无 JS 异常、手机宽度无溢出。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4418, DP = 4518;
const profile = mkdtempSync(join(tmpdir(), 'poker_v38_'));
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=' + DP, '--user-data-dir=' + profile, '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run', '--disable-extensions', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e = '') => { if (c) { pass++; console.log('  PASS  ' + n + (e ? '  ' + e : '')); } else { fail++; console.log('  FAIL  ' + n + '  ' + e); } };

async function main() {
  let t; for (let i = 0; i < 60; i++) { try { t = await (await fetch(`http://127.0.0.1:${DP}/json/list`)).json(); if (t.some(x => x.type === 'page')) break; } catch {} await sleep(200); }
  const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const p = new Map();
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && p.has(m.id)) { p.get(m.id)(m); p.delete(m.id); } });
  const send = (method, params = {}) => new Promise(r => { const n = ++id; p.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async x => { const m = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return m.result?.exceptionDetails ? { __err: m.result.exceptionDetails.text } : m.result?.result?.value; };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__errors=[];window.addEventListener("error",e=>window.__errors.push(String(e.message)));' });

  const base = `http://127.0.0.1:${PORT}`;

  /* ============ 源码静态核查 ============ */
  const [rbaSrc] = await Promise.all([
    fetch(`${base}/js/range-by-action.js?v=1.41.0`).then(r => r.text())
  ]);
  ok('range-by-action 导出冷跟注识别函数', rbaSrc.includes('export function preflopCallerInfo'));
  ok('range-by-action 导出冷跟注宽度函数', rbaSrc.includes('export function targetColdCallPct'));
  ok('冷跟注宽度锚点与位置乘子存在', rbaSrc.includes('COLDCALL_ANCHOR_PCT') && rbaSrc.includes('F_COLDCALL_POS'));
  ok('rangesForDecision 接入冷跟注分支', rbaSrc.includes('buildColdCallRangeMatrix') && rbaSrc.includes("kind === 'coldcall'"));

  /* ============ 页面端到端 ============ */
  await send('Page.navigate', { url: `${base}/index.html?v=1.41.0#/new` });
  for (let i = 0; i < 100; i++) { if (await ev("document.readyState==='complete' && !!document.querySelector('#app')?.innerHTML.length")) break; await sleep(200); }
  const boot = await ev(`(() => ({ hasApp: !!document.querySelector('#app')?.innerHTML.length, ver: (document.querySelector('script[src*="app.js"]')?.src || '').match(/v=[\\d.]+/)?.[0] || '' }))()`);
  ok('页面正常加载且引用 V1.41.0', boot && boot.hasApp === true && boot.ver === 'v=1.41.0', JSON.stringify(boot));

  const hhLines = [
    '# PokerGTO HH v1',
    'Game: NLHE',
    'Stakes: SB=1 BB=2',
    'Table: 9max',
    'Hero: BTN [AsJs]',
    'Stacks: Hero=100 Villain=100 (BB)',
    'Preflop:  BTN raise 3.5, CO call 3.5',
    'Flop: [Ac5d9c]  CO bet 5.4, BTN call 5.4',
    'Turn: [Ac5d9c7c]  CO bet 12.6, BTN call 12.6',
    'River: [Ac5d9c7c2h]  CO bet 29.5'
  ];
  const hhLit = JSON.stringify(hhLines.join('\n'));
  const expr = [
    '(async () => {',
    "  const base='" + base + "';",
    "  const hand=await import(base+'/js/hand.js?v=1.41.0');",
    "  const rba=await import(base+'/js/range-by-action.js?v=1.41.0');",
    "  const cards=await import(base+'/js/cards.js?v=1.41.0');",
    "  const core=await import(base+'/js/solver-core.js?v=1.41.0');",
    '  const HH=' + hhLit + ';',
    '  const h=hand.parseHH(HH).hand, idx=hand.pendingHeroDecision(h).index, st=hand.deriveState(h,idx);',
    "  const ci=rba.preflopCallerInfo(h,'villain',idx);",
    "  const rg=rba.rangesForDecision(h,idx,{mode:'gto',archetype:'tag',intensity:1,stackBB:st.rem.hero});",
    '  const combos=cards.matrixToCombos(rg.villain,[],0.02,1326).length;',
    '  const j2=(rg.villain[10]&&rg.villain[10][0])||0;',
    '  const t34=(rg.villain[2]&&rg.villain[2][1])||0;',
    '  const r=core.solveCore({board:st.board,heroCards:h.heroCards,villainCards:[],deadCards:[],',
    '    heroRange:rg.hero,villainRange:rg.villain,heroGateRange:rg.heroGate?rg.heroGate.matrix:null,',
    '    villainRangeLocked:rg.villainLevel>0,villainRangePreNarrowed:rg.widthInfo!=null,rangeWidthInfo:rg.widthInfo,',
    '    oppStack:st.rem.villain,pot:st.pot,stack:st.stack,facingBet:st.facingBet,heroOOP:st.heroOOP,oppChecked:st.oppChecked,',
    "    sizes:h.sizes,allowCheckRaise:h.allowCheckRaise,preset:'fast',mode:'gto',archetype:'tag',intensity:1,iterations:6000});",
    '  const tf={fold:0,call:0,raise:0};',
    '  for(const a of r.focus.strategy){const k=String(a.type).toUpperCase()===\"FOLD\"?\"fold\":(String(a.type).toUpperCase()===\"CALL\"?\"call\":\"raise\");tf[k]+=a.freq;}',
    '  return {kind:rg.widthInfo&&rg.widthInfo.kind,pct:rg.widthInfo&&rg.widthInfo.pct,note:rg.note,combos,j2,t34,',
    '    eqCall:r.focus.conditional&&r.focus.conditional.eqCall,betCombos:r.focus.conditional&&r.focus.conditional.betCombos,',
    '    need:st.facingBet/(st.pot+st.facingBet),tf,hasCi:!!ci};',
    '})()'
  ].join('\n');
  const r = await ev(expr);
  ok('端到端求解返回有效结果', !!(r && r.eqCall != null), JSON.stringify(r && { err: r.__err, eqCall: r.eqCall }));
  ok('识别为冷跟注口径（kind=coldcall）', r && r.kind === 'coldcall' && r.pct > 8 && r.pct < 15, JSON.stringify(r && { kind: r.kind, pct: r.pct }));
  ok('冷跟注范围收窄至 <15% 全范围', r && r.combos / 1326 < 0.15, r && (r.combos + ' 组合 / ' + (r.combos / 1326 * 100).toFixed(1) + '%'));
  ok('J2s 权重归零（翻进不来）', r && r.j2 < 0.02, 'J2s=' + (r && r.j2));
  ok('34s 权重归零', r && r.t34 < 0.02, '34s=' + (r && r.t34));
  ok('范围口径文案标注「冷跟注」', r && typeof r.note === 'string' && r.note.includes('冷跟注'), r && r.note);
  /* V1.41：诈唬带纳入 semi（卡顺听）后，下注范围变宽（45/118 ≈ 38%），
   * 仍显著小于全范围 —— 条件化依然生效。 */
  ok('河牌条件化仍启用（下注范围明显小于全范围）', r && r.betCombos > 0 && r.betCombos < r.combos * 0.45, r && ('bet=' + r.betCombos + ' / 全范围=' + r.combos));
  ok('AJ 权益不再虚高（<45%）', r && r.eqCall < 0.45, 'eqCall=' + (r && r.eqCall));
  ok('不推出全下（raise<10%）', r && r.tf.raise < 0.10, r && ('f=' + (r.tf.fold * 100).toFixed(0) + '% c=' + (r.tf.call * 100).toFixed(0) + '% r=' + (r.tf.raise * 100).toFixed(0) + '%'));
  ok('抓诈门槛物理口径 29.5/103≈28.6%', r && Math.abs(r.need - 0.286) < 0.002, r && r.need.toFixed(4));

  /* ============ 无 JS 异常 + 手机宽度 ============ */
  ok('运行期间无 JS 异常', (await ev('(window.__errors||[]).length===0')) === true, JSON.stringify(await ev('window.__errors||[]')));
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(400);
  const ovf = await ev('(() => ({ ok: document.documentElement.scrollWidth <= 391, sw: document.documentElement.scrollWidth }))()');
  ok('390px 视口无横向溢出', ovf && ovf.ok === true, JSON.stringify(ovf));
  await send('Emulation.clearDeviceMetricsOverride');

  ws.close();
  console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`);
  if (fail) process.exitCode = 1;
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { chrome.kill(); srv.kill(); });
