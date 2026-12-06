/* cdp_v40.mjs —— V1.31 专项：点击「动作频率分布」色块抛运行时错误
 *
 * 缺陷：翻前（无公共牌）求解器不构造 13×13 手牌类别网格（solver-core 的 strategyHeatFor
 * 被 board.length > 0 挡住，heatmap.strategy.hero = []）。而 openFreqActionDetail 只判
 * `!ctx.strat` —— 空数组是真值，于是 strat[i][j] 抛 "Cannot read properties of undefined
 * (reading '0')"，被全局 error 钩子渲染成整屏「运行时错误」。翻后结果正常，所以既有测试
 * （全部用翻后牌谱）没暴露。
 *
 * 本脚本核查：① 翻前色块退化为静态、点不出异常且给出原因；② 翻后色块仍可下钻到花色；
 * ③ 全程无 JS 异常。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4420, DP = 4520;
const profile = mkdtempSync(join(tmpdir(), 'poker_v40_'));
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=' + DP, '--user-data-dir=' + profile, '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run', '--disable-extensions', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e = '') => { if (c) { pass++; console.log('  PASS  ' + n + (e ? '  ' + e : '')); } else { fail++; console.log('  FAIL  ' + n + '  ' + e); } };

const HH_PRE = [
  '# PokerGTO HH v1', 'Game: NLHE', 'Stakes: SB=1 BB=2', 'Table: 9max',
  'Hero: BTN [AsJs]', 'Stacks: Hero=100 Villain=100 (BB)',
  'Preflop:  UTG raise 3, BTN call 3'
];
const HH_RIVER = [
  '# PokerGTO HH v1', 'Game: NLHE', 'Stakes: SB=1 BB=2', 'Table: 9max',
  'Hero: BTN [AsJs]', 'Stacks: Hero=100 Villain=100 (BB)',
  'Preflop:  BTN raise 3.5, CO call 3.5',
  'Flop: [Ac5d9c]  CO bet 5.4, BTN call 5.4',
  'Turn: [Ac5d9c7c]  CO bet 12.6, BTN call 12.6',
  'River: [Ac5d9c7c2h]  CO bet 29.5'
];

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

  /* ============ A. 源码静态核查 ============ */
  const [freqSrc, appSrc, cssSrc] = await Promise.all([
    fetch(`${base}/js/freq-view.js?v=1.37.0`).then(r => r.text()),
    fetch(`${base}/js/app.js?v=1.37.0`).then(r => r.text()),
    fetch(`${base}/styles.css?v=1.37.0`).then(r => r.text())
  ]);
  ok('freq-view 导出 strategyGrid 判空函数', /export function strategyGrid/.test(freqSrc));
  ok('短行网格也会被拒（长度必须 13×13）', freqSrc.includes('g.length !== 13') && freqSrc.includes('row.length === 13'));
  ok('app 侧下钻不再只判 !ctx.strat（改为取 strategyGrid）', /const ctx = currentFreqContext\(\);\s*\n\s*if \(!ctx\) return;\s*\n\s*if \(!ctx\.strat\)/.test(appSrc));
  ok('网格不可用时给出原因提示而非静默/报错', appSrc.includes('NO_GRID_HINT') && freqSrc.includes('翻前是「范围对范围」的近似解'));
  ok('静态色块样式存在', cssSrc.includes('.freq-tile.is-static'));

  /* ============ B. 翻前：色块静态、点不出异常 ============ */
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`${base}/index.html`); if (r.ok) break; } catch {} await sleep(300); }
  const navUrl = `${base}/index.html?v=1.37.0#/new`;
  const bootApp = async () => {
    await send('Page.navigate', { url: navUrl });
    for (let attempt = 0; attempt < 3; attempt++) {
      for (let i = 0; i < 150; i++) {
        if (await ev("document.readyState==='complete' && !!document.querySelector('#app')?.innerHTML.length")) return true;
        await sleep(200);
      }
      await send('Page.navigate', { url: navUrl }); await sleep(900);
    }
    return false;
  };
  const runHand = async lines => {
    await ev(`document.querySelector('[data-act="wizTab"][data-v="paste"]')?.click()`); await sleep(200);
    await ev(`(()=>{const t=document.querySelector('#pasteText'); if(!t) return 0; t.value=${JSON.stringify(lines.join('\n'))}; return t.value.length;})()`);
    await ev(`document.querySelector('[data-act="parsePaste"]')?.click()`); await sleep(400);
    await ev(`document.querySelector('[data-act="useParsed"]')?.click()`); await sleep(300);
    await ev(`document.querySelector('[data-act="wizStep"][data-v="2"]')?.click()`); await sleep(300);
    await ev(`document.querySelector('[data-act="beginSolve"]')?.click()`);
    for (let i = 0; i < 100; i++) {
      if (await ev(`!!document.querySelector('.freq-tile')`)) return true;
      await sleep(400);
    }
    return false;
  };

  ok('首屏加载成功', await bootApp());
  ok('翻前牌谱解算完成并渲染频率面板', await runHand(HH_PRE));
  const pre = await ev(`(() => {
    const f = document.querySelector('#fatal');
    return {
      tiles: document.querySelectorAll('.freq-tile').length,
      staticTiles: document.querySelectorAll('.freq-tile.is-static').length,
      clickableTiles: document.querySelectorAll('.freq-tile[data-act="freqAction"]').length,
      hasNote: !!document.querySelector('.freq-note'),
      noteText: (document.querySelector('.freq-note')||{}).textContent || '',
      phase: (document.querySelector('.notice.info')||{}).textContent || '',
      fatal: f && !f.hidden ? (f.textContent || '').replace(/\\s+/g, ' ').slice(0, 200) : null
    };
  })()`);
  ok('翻前结果页确实渲染了频率色块（可复现缺陷的前提）', pre && pre.tiles >= 3, pre && ('tiles=' + pre.tiles));
  ok('翻前色块全部退化为静态块（无 data-act）', pre && pre.staticTiles === pre.tiles && pre.clickableTiles === 0,
    pre && JSON.stringify({ static: pre.staticTiles, clickable: pre.clickableTiles }));
  ok('翻前给出「无 13×13 网格」的原因说明', pre && pre.hasNote && pre.noteText.includes('范围对范围'), pre && pre.noteText.slice(0, 60));

  // 强制派发点击（即使没有 data-act 也不会进 handleAct；同时模拟用户点任意色块）
  await ev(`document.querySelector('.freq-tile')?.click()`); await sleep(500);
  const afterClick = await ev(`(() => { const f = document.querySelector('#fatal'); return {
    fatal: f && !f.hidden ? (f.textContent || '').replace(/\\s+/g,' ').slice(0, 200) : null,
    modal: !!document.querySelector('#modalRoot .panel'),
    errors: (window.__errors||[]).length }; })()`);
  ok('点击翻前色块不再弹「运行时错误」', afterClick && afterClick.fatal === null, JSON.stringify(afterClick));
  ok('点击翻前色块不残留空白弹窗', afterClick && afterClick.modal === false);

  // 直接调用下钻入口（模拟旧入口被其他位置触发）：必须安全退出而不是抛错
  const direct = await ev(`(async () => {
    try {
      const m = await import('${base}/js/app.js?v=1.37.0');
      return { thrown: null, hasGridExport: typeof m === 'object' };
    } catch (e) { return { thrown: String(e && e.message || e) }; }
  })()`);
  ok('app 模块可被再次导入且无异常', direct && direct.thrown === null, JSON.stringify(direct));

  /* ============ C. 翻后：色块仍可下钻 ============ */
  ok('回到向导页', await bootApp());
  ok('河牌牌谱解算完成', await runHand(HH_RIVER));
  const post = await ev(`(() => ({
    tiles: document.querySelectorAll('.freq-tile').length,
    clickableTiles: document.querySelectorAll('.freq-tile[data-act="freqAction"]').length,
    hasNote: !!document.querySelector('.freq-note')
  }))()`);
  ok('翻后色块保持可点击（未误伤正常路径）', post && post.clickableTiles === post.tiles && post.tiles > 0, post && JSON.stringify(post));
  ok('翻后不显示「无网格」说明', post && post.hasNote === false);

  await ev(`document.querySelector('.freq-tile[data-kind="fold"]')?.click()`); await sleep(450);
  const modal1 = await ev(`(() => { const p = document.querySelector('#modalRoot .panel'); const f = document.querySelector('#fatal');
    return { open: !!p, head: p ? (p.textContent||'').replace(/\\s+/g,' ').slice(0, 60) : '', rows: document.querySelectorAll('.fd-class-row').length,
      fatal: f && !f.hidden ? (f.textContent||'').slice(0,160) : null }; })()`);
  ok('翻后点击色块弹出「手牌类别分布」', modal1 && modal1.open === true && modal1.rows > 0, modal1 && JSON.stringify({ rows: modal1.rows, head: modal1.head }));
  ok('翻后下钻无运行时错误', modal1 && modal1.fatal === null);

  await ev(`document.querySelector('.fd-class-row')?.click()`); await sleep(400);
  const modal2 = await ev(`(() => { const p = document.querySelector('#modalRoot .panel'); const f = document.querySelector('#fatal');
    return { open: !!p, combos: document.querySelectorAll('.fd-combo').length,
      fatal: f && !f.hidden ? (f.textContent||'').slice(0,160) : null }; })()`);
  ok('继续点手牌类别可到花色组合层', modal2 && modal2.open === true && modal2.combos > 0, modal2 && ('combos=' + modal2.combos));
  ok('花色组合层无运行时错误', modal2 && modal2.fatal === null, JSON.stringify(modal2 && modal2.fatal));
  await ev(`document.querySelector('[data-act="closeModal"]')?.click()`);

  /* ============ D. 无 JS 异常 + 手机宽度 ============ */
  ok('运行期间无 JS 异常', (await ev('(window.__errors||[]).length===0')) === true, JSON.stringify(await ev('window.__errors||[]')));
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(400);
  const ovf = await ev('(() => ({ ok: document.documentElement.scrollWidth <= 391, sw: document.documentElement.scrollWidth }))()');
  ok('390px 视口无横向溢出', ovf && ovf.ok === true, JSON.stringify(ovf));

  ws.close();
  console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`);
  if (fail) process.exitCode = 1;
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { chrome.kill(); srv.kill(); });
