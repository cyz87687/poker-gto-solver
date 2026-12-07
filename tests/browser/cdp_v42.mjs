/* cdp_v42.mjs —— V1.33 专项：行动回放折叠 + 热力图按占比涂色 + 热力图与频率表口径一致
 *
 * ① 行动回放与决策点：默认收起，标题行显示当前节点，点击可展开/收起。
 * ② 热力图画法：底色按三路频率占比切分（斜分：左上红=加注、中蓝=跟注、右下灰=弃牌），
 *    带宽 = 占比（80% 跟注即蓝色占 8 成）。
 * ③ 口径一致：热力图「你的手牌」那一格改用单牌级频率，必须与下方频率表数字一致
 *    （此前格子显示类别均值 99.9% 跟注、频率表显示 32.6% 跟注，自相矛盾）。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4422, DP = 4522;
const profile = mkdtempSync(join(tmpdir(), 'poker_v42_'));
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=' + DP, '--user-data-dir=' + profile, '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run', '--disable-extensions', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e = '') => { if (c) { pass++; console.log('  PASS  ' + n + (e ? '  ' + e : '')); } else { fail++; console.log('  FAIL  ' + n + '  ' + e); } };

const HH = [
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
  const [appSrc, chartSrc] = await Promise.all([
    fetch(`${base}/js/app.js?v=1.39.0`).then(r => r.text()),
    fetch(`${base}/js/charts.js?v=1.39.0`).then(r => r.text())
  ]);
  ok('行动回放改为可折叠结构（details/summary）', /replay-fold/.test(appSrc) && /<details class="replay-fold">/.test(appSrc));
  ok('热力图支持单牌口径（focusFreq）', /focusFreq/.test(chartSrc) && /focusFreq/.test(appSrc));
  ok('热力图色带按占比生成（stratFill + linear-gradient 百分比）', /function stratFill/.test(chartSrc) && /linear-gradient\(135deg/.test(chartSrc));
  ok('图例写明「带宽即占比」', /带宽即占比/.test(chartSrc));

  /* ============ B. 端到端 ============ */
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`${base}/index.html`); if (r.ok) break; } catch {} await sleep(300); }
  const navUrl = `${base}/index.html?v=1.39.0#/new`;
  await send('Page.navigate', { url: navUrl });
  let booted = false;
  for (let attempt = 0; attempt < 3 && !booted; attempt++) {
    for (let i = 0; i < 150; i++) {
      if (await ev("document.readyState==='complete' && !!document.querySelector('#app')?.innerHTML.length")) { booted = true; break; }
      await sleep(200);
    }
    if (!booted) { await send('Page.navigate', { url: navUrl }); await sleep(900); }
  }
  ok('首屏加载成功', booted === true);
  await ev(`document.querySelector('[data-act="wizTab"][data-v="paste"]')?.click()`); await sleep(250);
  await ev(`(()=>{const t=document.querySelector('#pasteText');if(!t)return 0;t.value=${JSON.stringify(HH.join('\n'))};return t.value.length;})()`);
  await ev(`document.querySelector('[data-act="parsePaste"]')?.click()`); await sleep(450);
  await ev(`document.querySelector('[data-act="useParsed"]')?.click()`); await sleep(350);
  await ev(`document.querySelector('[data-act="wizStep"][data-v="2"]')?.click()`); await sleep(350);
  await ev(`document.querySelector('[data-act="beginSolve"]')?.click()`);
  let solved = false;
  for (let i = 0; i < 120; i++) { if (await ev(`!!document.querySelector('#heatHero .cell')`)) { solved = true; break; } await sleep(500); }
  ok('解算完成并渲染策略热力图', solved === true);

  /* ① 行动回放折叠 */
  const fold = await ev(`(() => {
    const d = document.querySelector('.replay-fold');
    if (!d) return null;
    return {
      open: d.open,
      summary: (d.querySelector('summary')||{}).textContent?.replace(/\\s+/g,' ').trim() || '',
      items: d.querySelectorAll('.action-item').length
    };
  })()`);
  ok('行动回放默认收起', fold && fold.open === false, JSON.stringify(fold && { open: fold.open }));
  ok('收起时标题行仍显示当前节点', fold && /当前：/.test(fold.summary), fold && fold.summary.slice(0, 60));
  await ev(`document.querySelector('.replay-fold > summary')?.click()`); await sleep(350);
  const opened = await ev(`(() => { const d = document.querySelector('.replay-fold'); return { open: d.open, items: d.querySelectorAll('.action-item').length }; })()`);
  ok('点击标题可展开行动回放', opened && opened.open === true && opened.items > 0, JSON.stringify(opened));
  await ev(`document.querySelector('.replay-fold > summary')?.click()`); await sleep(300);
  const reclosed = await ev(`document.querySelector('.replay-fold').open`);
  ok('再次点击可收起', reclosed === false);

  /* ② 热力图涂色：占比色带 + 三色顺序 */
  const heat = await ev(`(() => {
    const cells = [...document.querySelectorAll('#heatHero .cell')];
    const grads = cells.filter(c => (c.getAttribute('style')||'').includes('linear-gradient'));
    const solid = cells.filter(c => !(c.getAttribute('style')||'').includes('linear-gradient'));
    const pctBands = grads.filter(c => /\\d+\\.\\d% \\d+\\.\\d%/.test(c.getAttribute('style')||''));
    const hasRed = pctBands.some(c => /#d92b2b/.test(c.getAttribute('style')));
    const hasBlue = pctBands.some(c => /#3b5bdb/.test(c.getAttribute('style')));
    const hasGray = pctBands.some(c => /#6b7787/.test(c.getAttribute('style')));
    return { total: cells.length, grads: grads.length, pctBands: pctBands.length, hasRed, hasBlue, hasGray,
      legend: (document.querySelector('.strat-legend')||{}).textContent || '' };
  })()`);
  ok('热力图格子按占比生成多段色带', heat && heat.pctBands > 0, heat && ('bands=' + heat.pctBands + '/' + heat.total));
  ok('三色齐全（红=加注 / 蓝=跟注 / 灰=弃牌）', heat && heat.hasRed && heat.hasBlue && heat.hasGray,
    heat && JSON.stringify({ red: heat.hasRed, blue: heat.hasBlue, gray: heat.hasGray }));
  ok('图例说明带宽即占比', heat && /带宽即占比/.test(heat.legend), heat && heat.legend.slice(-80));

  /* ③ 焦点格与频率表口径一致 */
  const consist = await ev(`(() => {
    const cell = [...document.querySelectorAll('#heatHero .cell')].find(c => c.title && c.title.includes('你的手牌'));
    if (!cell) return null;
    const m = cell.title.match(/弃 (\\d+)% \\/ 跟 (\\d+)% \\/ 加 (\\d+)%/);
    const rows = [...document.querySelectorAll('.ev-table tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent.trim()));
    const foldRow = rows.find(r => /弃牌/.test(r[0] || ''));
    const callRow = rows.find(r => /跟注/.test(r[0] || ''));
    const num = s => { const mm = (s||'').match(/([\\d.]+)%/); return mm ? Number(mm[1]) : null; };
    return { cell: m ? { fold: m[1], call: m[2], raise: m[3] } : null,
      tableFold: foldRow ? num(foldRow[1]) : null, tableCall: callRow ? num(callRow[1]) : null,
      scope: cell.title.includes('单牌条件频率') };
  })()`);
  ok('焦点格标注为单牌口径', consist && consist.scope === true);
  ok('焦点格弃牌频率 = 频率表弃牌频率',
    consist && consist.cell && consist.tableFold != null && Math.abs(Number(consist.cell.fold) - consist.tableFold) <= 1,
    consist && JSON.stringify(consist));
  ok('焦点格跟注频率 = 频率表跟注频率',
    consist && consist.cell && consist.tableCall != null && Math.abs(Number(consist.cell.call) - consist.tableCall) <= 1,
    consist && JSON.stringify({ cell: consist.cell, tableCall: consist.tableCall }));

  /* ============ C. 无 JS 异常 + 手机宽度 ============ */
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
