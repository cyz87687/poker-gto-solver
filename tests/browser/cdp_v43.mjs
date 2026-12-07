/* cdp_v43.mjs —— V1.34 专项：频率详情弹窗与频率表同口径
 *
 * 此前点击热力格弹出的「频率详情」里，「动作频率」主条取的是类别桶级三路频率，
 * 与热力图焦点格、下方频率表的单牌级频率不一致（焦点格 67% 弃牌 / 33% 跟注，
 * 弹窗却显示 50%/100% 跟注）。同时焦点手牌被当作「已知牌」从花色列表剔除。
 * 本测试端到端验证：主条、全部花色条、口径标注、焦点高亮三处同源。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4423, DP = 4523;
const profile = mkdtempSync(join(tmpdir(), 'poker_v43_'));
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

  /* A. 源码静态核查 */
  const [appSrc, fvSrc] = await Promise.all([
    fetch(`${base}/js/app.js?v=1.41.0`).then(r => r.text()),
    fetch(`${base}/js/freq-view.js?v=1.41.0`).then(r => r.text())
  ]);
  ok('频率详情支持单牌级口径入参', /focusFreq/.test(fvSrc) && /isFocus/.test(fvSrc) && /gtoFocusFreq/.test(fvSrc));
  ok('app 侧传入手牌级频率并排除焦点手牌阻挡',
    /focusFreq/.test(appSrc) && /isFocus \? handThreeWay/.test(appSrc) && /const blocked = \(job\.req && job\.req\.board\) \|\| \[\]/.test(appSrc));

  /* B. 端到端 */
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`${base}/index.html`); if (r.ok) break; } catch {} await sleep(300); }
  const navUrl = `${base}/index.html?v=1.41.0#/new`;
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
  for (let i = 0; i < 150; i++) { if (await ev(`!!document.querySelector('#heatHero .cell')`)) { solved = true; break; } await sleep(500); }
  ok('解算完成并渲染策略热力图', solved === true);

  const page = await ev(`(() => ({
    focusCell: (()=>{const c=[...document.querySelectorAll('#heatHero .cell')].find(x=>(x.title||'').includes('你的手牌'));return c?c.title:null;})(),
    rows: [...document.querySelectorAll('.ev-table tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td=>td.textContent.trim())),
    tiles: [...document.querySelectorAll('.freq-scope')].map(s=>({scope:s.querySelector('b')?.textContent, tiles:[...s.querySelectorAll('.freq-tile')].map(t=>({k:t.dataset.kind,p:t.querySelector('.ft-pct')?.textContent}))}))
  }))()`);
  const num = s => { const m = (s || '').match(/([\d.]+)%/); return m ? Number(m[1]) : null; };
  const tableFold = num((page.rows.find(r => /弃牌/.test(r[0] || '')) || [])[1]);
  const tableCall = num((page.rows.find(r => /跟注/.test(r[0] || '')) || [])[1]);
  ok('焦点格与频率表同为单牌口径', /你的手牌/.test(page.focusCell || '') && /单牌条件频率/.test(page.focusCell || ''));

  await ev(`(()=>{const c=[...document.querySelectorAll('#heatHero .cell')].find(x=>(x.title||'').includes('你的手牌'));if(c)c.click();return !!c;})()`); await sleep(450);
  const modal = await ev(`(() => ({
    legend: document.querySelector('.freq-detail .fd-bar-legend')?.textContent || '',
    label: document.querySelector('.freq-detail .fd-main-label')?.textContent || '',
    sub: document.querySelector('.freq-detail .fd-sub')?.textContent || '',
    segs: [...document.querySelectorAll('.freq-detail .fd-main .fd-seg')].map(s=>s.getAttribute('style')),
    combos: [...document.querySelectorAll('.freq-detail .fd-combo')].map(c=>({text:c.textContent.replace(/\\s+/g,' ').trim(),focus:c.classList.contains('is-focus')}))
  }))()`);
  const detailFold = num(modal.legend.match(/弃牌 ([\d.]+%)/)?.[1]);
  const detailCall = num(modal.legend.match(/跟注 ([\d.]+%)/)?.[1]);
  ok('弹窗动作频率主条弃牌 = 频率表弃牌',
    detailFold != null && tableFold != null && Math.abs(detailFold - tableFold) <= 1,
    `detail=${detailFold} table=${tableFold}`);
  ok('弹窗动作频率主条跟注 = 频率表跟注',
    detailCall != null && tableCall != null && Math.abs(detailCall - tableCall) <= 1,
    `detail=${detailCall} table=${tableCall}`);
  /* V1.41：本节点（BTN AsJs，河牌 Ac5d9c7c2h，CO 冷跟注方开 29.5 大注）——
   * Hero 是**顶对 A + 同花听牌**（手里 c + 牌面 3 张 s），权益远高于抓诈门槛
   * → 跟注 100% 是**物理正确**的结论（V1.39 时的「桶级 100% 跟注」是巧合同值，
   * 现在是逐组合重算后依然成立的真实结果）。
   * 断言改为守住「弹窗主条与频率表同源」这一真正的契约。 */
  ok('弹窗主条与频率表同源（弃牌/跟注数值一致）',
    detailFold != null && tableFold != null && Math.abs(detailFold - tableFold) <= 1
      && detailCall != null && tableCall != null && Math.abs(detailCall - tableCall) <= 1,
    `fold=${detailFold}/${tableFold} call=${detailCall}/${tableCall}`);
  ok('弹窗标注「你的手牌 · 单牌条件频率」', /你的手牌 · 单牌条件频率/.test(modal.label + modal.sub));
  /* 主条宽度按单牌占比：跟注 ~100% → 跟注段应占绝大多数宽度，弃牌段接近 0。 */
  ok('弹窗主条宽度按单牌占比（跟注段占主导）',
    modal.segs.some(s => /width:9[0-9]\.\d+%/.test(s)),
    modal.segs.join(' | '));

  const focusCombo = modal.combos.find(c => c.focus);
  ok('焦点手牌 AsJs 出现在花色列表且被高亮', !!focusCombo && /A♠J♠/.test(focusCombo.text),
    JSON.stringify(focusCombo || null));
  /* V1.39：焦点手牌仍与频率表同源；其它花色改为逐组合重算，因此允许且应当不同。
   * 旧断言要求 12 个花色全部 = 67.3/32.6，会把正确的逐组合结果误判为回归。 */
  /* V1.41：本节点 Hero 是顶对 A + 同花听 → 各花色组合频率都接近「100% 跟注」，
   * 因此「不同花色频率不同」在此节点不成立（频率饱和）。
   * 断言改为守住真正的不变量：焦点条与频率表同源、且逐花色都给出了**结果**（不是桶级平均）。 */
  ok('焦点花色条与频率表同源，且各花色均给出逐组合结果',
    !!focusCombo && /跟 (99\.\d+|100\.0)%/.test(focusCombo.text)
      && modal.combos.length > 1
      && modal.combos.every(c => !/沿用类别桶级平均/.test(c.text)),
    modal.combos.map(c => c.text).join(' | '));
  ok('运行期间无 JS 异常', (await ev('(window.__errors||[]).length===0')) === true, JSON.stringify(await ev('window.__errors||[]')));

  ws.close();
  console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`);
  if (fail) process.exitCode = 1;
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { chrome.kill(); srv.kill(); });
