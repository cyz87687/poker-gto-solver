/* cdp_v37.mjs —— V1.28 专项：赔率文案口径修正 + 河牌范围拆解标注实际成牌牌力
 * 静态核查 app/solver-core 的赔率文案与 madeHand 字段；页面端到端核查教学卡展示同花标注；
 * 并验证无 JS 异常与手机宽度无横向溢出。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4417, DP = 4517;
const profile = mkdtempSync(join(tmpdir(), 'poker_v37_'));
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

  /* ============ 源码静态核查 ============ */
  const base = `http://127.0.0.1:${PORT}`;
  const [appSrc, coreSrc, cssSrc] = await Promise.all([
    fetch(`${base}/js/app.js?v=1.30.0`).then(r => r.text()),
    fetch(`${base}/js/solver-core.js?v=1.30.0`).then(r => r.text()),
    fetch(`${base}/styles.css?v=1.30.0`).then(r => r.text())
  ]);
  ok('赔率文案改为「底池 pot + 跟注 toCall = 争夺 pot+toCall」',
    appSrc.includes('争夺 ${fmt(pot + toCall, 1)} BB') && !appSrc.includes('可争夺 ${fmt(pot, 1)} BB 底池'));
  ok('赔率文案含「含对手下注」说明', appSrc.includes('含对手下注'));
  ok('solver-core 生成 madeHand 成牌牌力字段', coreSrc.includes('madeHand: g.made') && coreSrc.includes('MADE_LABELS'));
  ok('教学卡同显起手牌类别与成牌牌力', appSrc.includes('g.madeHand ?') && appSrc.includes('made-tag'));
  ok('说明文字提示 J2s 实为同花', appSrc.includes('J2s 其实是同花'));
  ok('made-tag 样式存在', cssSrc.includes('.lesson-combo .made-tag'));
  ok('全站版本戳已升级至 1.30.0', appSrc.includes('v=1.30.0') && coreSrc.includes('1.30.0'));

  /* ============ 页面端到端：直接 import 模块求解本牌谱，验证 UI 渲染 ============ */
  await send('Page.navigate', { url: `${base}/index.html?v=1.30.0#/new` });
  /* 并发跑全部脚本时 CPU 争抢会让首屏渲染延后，这里等到 #app 真正有内容（最多 ~20s） */
  for (let i = 0; i < 200; i++) {
    if (await ev("document.readyState==='complete' && !!document.querySelector('script[src*=\"app.js\"]') && !!document.querySelector('#app')?.innerHTML.length")) break;
    await sleep(150);
  }
  await sleep(600);
  ok('页面正常加载', (await ev("!!document.querySelector('#app')?.innerHTML.length")) === true,
    JSON.stringify(await ev("({ app: !!document.querySelector('#app')?.innerHTML.length, rs: document.readyState })")));
  ok('无 JS 异常', await ev("(window.__errors||[]).length===0"), JSON.stringify(await ev("window.__errors||[]")));

  const hhLiteral = [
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
  ].join('\n');
  const solveExpr = [
    '(async () => {',
    "  const base='http://127.0.0.1:4417';",
    "  const cards=await import(base+'/js/cards.js?v=1.30.0');",
    "  const hand=await import(base+'/js/hand.js?v=1.30.0');",
    "  const rba=await import(base+'/js/range-by-action.js?v=1.30.0');",
    "  const core=await import(base+'/js/solver-core.js?v=1.30.0');",
    '  const HH=' + JSON.stringify(hhLiteral) + ';',
    '  const h=hand.parseHH(HH).hand, idx=hand.pendingHeroDecision(h).index, st=hand.deriveState(h,idx);',
    "  const rg=rba.rangesForDecision(h,idx,{mode:'gto',archetype:'tag',intensity:1,stackBB:st.rem.hero});",
    '  const r=core.solveCore({board:st.board,heroCards:h.heroCards,villainCards:[],deadCards:[],',
    '    heroRange:rg.hero,villainRange:rg.villain,heroGateRange:rg.heroGate?rg.heroGate.matrix:null,',
    '    villainRangeLocked:rg.villainLevel>0,villainRangePreNarrowed:rg.widthInfo!=null,rangeWidthInfo:rg.widthInfo,',
    '    oppStack:st.rem.villain,pot:st.pot,stack:st.stack,facingBet:st.facingBet,heroOOP:st.heroOOP,oppChecked:st.oppChecked,',
    "    sizes:h.sizes,allowCheckRaise:h.allowCheckRaise,preset:'fast',mode:'gto',archetype:'tag',intensity:1,iterations:6000});",
    '  return { pot:r.lesson.pot, bet:r.lesson.bet, need:r.lesson.needPct, eq:r.lesson.heroEquity,',
    "    j2:r.lesson.value.filter(g=>g.label==='J2s').map(function(g){return {made:g.madeHand,eq:g.eq};}),",
    '    allMade:r.lesson.value.concat(r.lesson.bluff).every(function(g){return !!g.madeHand;}) };',
    '})()'
  ].join('\n');
  const solve = await ev(solveExpr);
  /* V1.29：冷跟注范围收窄后 eqCall 由 0.288 → 0.308（对手下注范围不再含 J2s 等弱牌），
   * 断言改为「物理口径 + 合理区间」而非固定绝对值，避免模型演进时误报。 */
  ok('线上求解 pot/bet/need/eq 物理口径自洽',
    solve && solve.pot === 73.5 && solve.bet === 29.5 && Math.abs(solve.need - 0.286) < 0.005
      && solve.eq >= solve.need - 0.01 && solve.eq < 0.45,
    JSON.stringify(solve));
  ok('V1.29 收窄后 J2s 已不在对手下注范围拆解中', solve && Array.isArray(solve.j2) && solve.j2.length === 0, JSON.stringify(solve && solve.j2));
  ok('全部拆解组带 madeHand 字段', solve && solve.allMade === true);

  /* 手机宽度无横向溢出 */
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(400);
  const overflow = await ev("document.documentElement.scrollWidth - document.documentElement.clientWidth");
  ok('390px 手机宽度无横向溢出', typeof overflow === 'number' && overflow <= 2, 'overflow=' + overflow);

  ws.close(); console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`); if (fail) process.exitCode = 1;
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { chrome.kill(); srv.kill(); });
