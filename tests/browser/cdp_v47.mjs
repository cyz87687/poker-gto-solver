/* cdp_v47.mjs —— V1.38 专项：手动设置的后手在牌谱导入后仍然生效
 *
 * 复现：先在向导第 1 步设「起始后手 300 BB」，再粘贴 HH（Stacks: Hero=100）。
 * 修复前：useParsed 用 parseHH 的全新 hand 覆盖 wizard.hand，300 被 100 覆盖，
 *        结果页后手只有 80.7 BB。
 * 修复后：显式编辑的配置项随导入回填，结果页后手 280.7 BB（300 − 已投入 19.3）。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4432, DP = 4532;
const profile = mkdtempSync(join(tmpdir(), 'poker_v47_'));
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=' + DP, '--user-data-dir=' + profile, '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run', '--disable-extensions', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e = '') => { if (c) { pass++; console.log('  PASS  ' + n + (e ? '  ' + e : '')); } else { fail++; console.log('  FAIL  ' + n + '  ' + e); } };

const HH = [
  '# PokerGTO HH v1', 'Game: NLHE', 'Stakes: SB=1 BB=2', 'Table: 6max',
  'Hero: BB [AdKd]', 'Stacks: Hero=100 Villain=100 (BB)',
  'Preflop:  CO raise 4.0, BB raise 11.5, CO call 7.5',
  'Flop: [Ac6c3s]  BB bet 7.8, CO call 7.8',
  'Turn: [Ac6c3sQh]  BB bet 26.2, CO call 26.2'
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
  for (let i = 0; i < 120; i++) { try { if ((await fetch(`${base}/index.html`)).ok) break; } catch {} await sleep(300); }

  /* A. 静态源码核查 */
  const appSrc = await fetch(`${base}/js/app.js?v=1.38.0`).then(r => r.text());
  ok('新增手动编辑记录与回填机制', /PRESERVE_ON_IMPORT/.test(appSrc) && /function applyManualEdits/.test(appSrc) && /saveManualEdits/.test(appSrc));
  ok('后手在保留清单内', /'stackBB', 'stackOverrideBB'/.test(appSrc));
  ok('导入后保留显式编辑', /const kept = applyManualEdits\(h, edits\)/.test(appSrc));
  ok('第 1 步字段文案已澄清为起始买入', /起始后手 \/ 买入 \(BB\)/.test(appSrc));

  const boot = async () => {
    await ev(`localStorage.clear()`);
    await send('Page.navigate', { url: `${base}/index.html?v=1.38.0#/new` });
    for (let i = 0; i < 150; i++) { if (await ev("document.readyState==='complete' && !!document.querySelector('#app')?.innerHTML.length")) break; await sleep(200); }
    await sleep(350);
  };
  const setStack = async v => {
    await ev(`document.querySelector('[data-act="wizStep"][data-v="1"]')?.click()`); await sleep(200);
    const r = await ev(`(()=>{const i=document.querySelector('input[data-bind="stackBB"]');if(!i)return 'no input';i.value='${v}';i.dispatchEvent(new Event('input',{bubbles:true}));return i.value;})()`);
    await ev(`document.querySelector('[data-act="wizStep"][data-v="2"]')?.click()`); await sleep(200);
    return r;
  };
  const readStack = async () => {
    await ev(`document.querySelector('[data-act="wizStep"][data-v="1"]')?.click()`); await sleep(200);
    const v = await ev(`document.querySelector('input[data-bind="stackBB"]')?.value`);
    await ev(`document.querySelector('[data-act="wizStep"][data-v="2"]')?.click()`); await sleep(200);
    return v;
  };
  const pasteImport = async () => {
    await ev(`document.querySelector('[data-act="wizTab"][data-v="paste"]')?.click()`); await sleep(200);
    await ev(`(()=>{const t=document.querySelector('#pasteText');t.value=${JSON.stringify(HH.join('\n'))};return 1;})()`);
    await ev(`document.querySelector('[data-act="parsePaste"]')?.click()`); await sleep(350);
  };
  const solve = async () => {
    await ev(`document.querySelector('[data-act="beginSolve"]')?.click()`);
    for (let i = 0; i < 200; i++) { if (await ev(`!!document.querySelector('#heatHero .cell')`)) break; await sleep(500); }
    return await ev(`document.querySelector('.page-head .sub')?.textContent.trim()||''`);
  };

  /* B. 先设 300，再导入牌谱（老大复现路径） */
  await boot();
  ok('第 1 步可设置起始后手 300', (await setStack(300)) === '300');
  await pasteImport();
  const preview = await ev(`document.querySelector('#app').innerText`);
  ok('解析预览提示将保留手动后手', /保留你设置的有效后手 300 BB/.test(preview) && /牌谱标注 100 BB/.test(preview));
  await ev(`document.querySelector('[data-act="useParsed"]')?.click()`); await sleep(350);
  ok('导入后向导仍显示 300 BB', (await readStack()) === '300');
  const wizardText = await ev(`document.querySelector('#app').innerText`);
  ok('导入后持续提示口径差异', /牌谱标注后手 100 BB/.test(wizardText) && /300 BB/.test(wizardText));
  const headA = await solve();
  ok('解算使用后手 280.7 BB（300 − 已投入 19.3）', /后手 280\.7 BB/.test(headA), headA);

  /* C. 先导入牌谱，再改 300（回归：原路径本已正常） */
  await boot();
  await pasteImport();
  await ev(`document.querySelector('[data-act="useParsed"]')?.click()`); await sleep(300);
  ok('仅导入牌谱时后手为 100 BB', (await readStack()) === '100');
  await setStack(300);
  const headB = await solve();
  ok('导入后改 300 同样生效', /后手 280\.7 BB/.test(headB), headB);

  /* D. 覆盖字段语义：直接填 300 作为解算后手 */
  await boot();
  await pasteImport();
  await ev(`document.querySelector('[data-act="useParsed"]')?.click()`); await sleep(300);
  await ev(`document.querySelector('[data-act="toggleParams"]')?.click()`); await sleep(250);
  const ov = await ev(`(()=>{const i=document.querySelector('input[data-bind="stackOverrideBB"]');if(!i)return 'no input';i.value='300';i.dispatchEvent(new Event('input',{bubbles:true}));return i.value;})()`);
  ok('有效后手覆盖可填 300', ov === '300');
  const headC = await solve();
  ok('覆盖字段直接按 300 BB 解算', /后手 300\.0 BB/.test(headC), headC);

  /* E. 刷新页面后手动设置仍保留 */
  await boot();
  await setStack(300);
  await send('Page.reload', { ignoreCache: true });
  for (let i = 0; i < 150; i++) { if (await ev("document.readyState==='complete' && !!document.querySelector('#app')?.innerHTML.length")) break; await sleep(200); }
  await sleep(350);
  ok('刷新后草稿仍为 300 BB', (await readStack()) === '300');
  await pasteImport();
  await ev(`document.querySelector('[data-act="useParsed"]')?.click()`); await sleep(300);
  ok('刷新后导入牌谱仍保留 300 BB', (await readStack()) === '300');

  ok('运行期间无 JS 异常', (await ev('(window.__errors||[]).length===0')) === true, JSON.stringify(await ev('window.__errors||[]')));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`);
  ws.close(); srv.kill(); chrome.kill();
  if (fail) process.exit(1);
}
main().catch(e => { console.error(e); srv.kill(); chrome.kill(); process.exit(1); });
