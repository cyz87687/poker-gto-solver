/* cdp_v49.mjs —— V1.42 专项：GTO 练习（课程地图 / 作答判分 / 选项范围 / 错题本） */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4434, DP = 4534;
const profile = mkdtempSync(join(tmpdir(), 'poker_v49_'));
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
  for (let i = 0; i < 120; i++) { try { if ((await fetch(`${base}/index.html?v=1.42.0`)).ok) break; } catch {} await sleep(300); }

  /* A. 静态源码核查 */
  const idx = await fetch(`${base}/index.html?v=1.42.0`).then(r => r.text());
  const practiceSrc = await fetch(`${base}/js/practice.js?v=1.42.0`).then(r => r.text());
  const bankSrc = await fetch(`${base}/js/practice-bank.js?v=1.42.0`).then(r => r.text());
  ok('导航新增 GTO 练习入口且版本戳为 1.42.0', idx.includes('data-route="practice"') && idx.includes('?v=1.42.0'));
  ok('题库由 solveCore 真实求解产出（非编造）', bankSrc.includes('solveCore') && bankSrc.includes('p3_flop_ip_k72') && bankSrc.includes('raiseSplit'));
  ok('判分遵循混合策略与逐动作频率', practiceSrc.includes('gradeAnswer') && practiceSrc.includes('optionRange') && practiceSrc.includes('bestIndices'));

  /* B. 课程地图 */
  await ev(`localStorage.clear()`);
  await send('Page.navigate', { url: `${base}/index.html?v=1.42.0#/practice` });
  for (let i = 0; i < 200; i++) { if (await ev("document.readyState==='complete' && !!document.querySelector('.pr-summary')")) break; await sleep(200); }
  await sleep(350);
  const map = await ev(`({
    title: document.querySelector('h1')?.textContent||'',
    lessons: document.querySelectorAll('.pr-lesson-card').length,
    locked: document.querySelectorAll('.pr-lesson-card.is-locked').length,
    groups: [...document.querySelectorAll('.pr-group-title')].map(x=>x.textContent.trim()),
    has3bet: [...document.querySelectorAll('.pr-lesson-card')].some(x=>x.textContent.includes('VS 3Bet')),
    hasPost: [...document.querySelectorAll('.pr-lesson-card')].some(x=>x.textContent.includes('3bet 底池'))
  })`);
  ok('课程地图正常渲染（21 关 / 5 组）', map.title === 'GTO 练习' && map.lessons === 21 && map.groups.length === 5, JSON.stringify(map));
  ok('默认按掌握度解锁（有锁定关卡）', map.locked > 0 && map.locked < map.lessons, `锁定 ${map.locked}`);
  ok('包含 VS 3Bet 与翻后 3Bet 底池关卡', map.groups.some(g => g.includes('VS 3Bet')) && map.hasPost);

  await ev("document.querySelector('[data-act=pr_unlock]')?.click(); true"); await sleep(250);
  const unlocked = await ev("document.querySelectorAll('.pr-lesson-card.is-locked').length");
  ok('「解锁全部关卡」生效', unlocked === 0, `剩余锁定 ${unlocked}`);

  /* C. 翻前 VS 3Bet 答题 */
  await ev("document.querySelector('[data-act=pr_open][data-id=vs3-btn-bb]')?.click(); true"); await sleep(300);
  const before = await ev(`({
    table: !!document.querySelector('.pr-felt'),
    cards: document.querySelectorAll('.pr-hero-cards .pr-card').length,
    opts: document.querySelectorAll('.pr-opt').length,
    verdict: !!document.querySelector('.pr-verdict'),
    cls: document.querySelector('.pr-hand-cls')?.textContent||''
  })`);
  ok('翻前 VS 3Bet 牌桌与手牌正常显示', before.table && before.cards === 2 && before.opts === 3 && !before.verdict, JSON.stringify(before));
  /* 第 1 题 T6s：主策略弃牌 100%，点最后一个选项（4bet）必错 */
  await ev("document.querySelectorAll('.pr-opt')[2]?.click(); true"); await sleep(250);
  const graded = await ev(`({
    verdict: document.querySelector('.pr-verdict')?.className||'',
    txt: document.querySelector('.pr-verdict')?.textContent||'',
    tabs: document.querySelectorAll('.pr-tab').length,
    cells: document.querySelectorAll('.pr-cell').length,
    focus: document.querySelectorAll('.pr-cell.is-focus').length,
    stats: document.querySelectorAll('.pr-stat').length
  })`);
  ok('答错判为「错误」并给出解释', graded.verdict.includes('bad') && graded.txt.includes('错误') && graded.txt.includes('依据'), graded.txt.slice(0, 90));
  ok('展示每个选项对应的 13×13 范围与黄框焦点格',
    graded.tabs === 3 && graded.cells === 169 && graded.focus === 1 && graded.stats >= 3,
    `tabs=${graded.tabs} cells=${graded.cells} focus=${graded.focus}`);
  const stats = await ev(`[...document.querySelectorAll('.pr-stat b')].map(x=>x.textContent.trim())`);
  const potText = await ev("document.querySelector('.pr-table-top')?.textContent||''");
  const pcts = stats.filter(x => x.endsWith('%'));
  ok('范围占比口径为百分数（≤100%）且牌桌显示底池',
    stats.length === 3 && pcts.length === 2 && pcts.every(x => parseFloat(x) <= 100) && /底池\s*\d/.test(potText),
    `${stats.join(' / ')} · ${potText.trim()}`);

  const firstGrid = await ev("document.querySelector('.pr-range-grid')?.innerHTML||''");
  await ev("document.querySelectorAll('.pr-tab')[2]?.click(); true"); await sleep(200);
  const secondGrid = await ev("document.querySelector('.pr-range-grid')?.innerHTML||''");
  ok('切换选项可查看不同选择代表的范围', firstGrid !== secondGrid);

  await ev("document.querySelector('[data-act=pr_next]')?.click(); true"); await sleep(250);
  const next = await ev(`({ verdict: !!document.querySelector('.pr-verdict'), cls: document.querySelector('.pr-hand-cls')?.textContent||'' })`);
  ok('「练习下一手」进入新题且反馈清空', !next.verdict && next.cls && next.cls !== before.cls, JSON.stringify(next));

  /* D. 翻后 3Bet 底池答题 */
  await ev("document.querySelector('[data-act=pr_map]')?.click(); true"); await sleep(200);
  await ev("document.querySelector('[data-act=pr_open][data-id=post3_flop_ip_k72]')?.click(); true"); await sleep(300);
  const post = await ev(`({
    board: document.querySelectorAll('.pr-board .pr-card').length,
    opts: document.querySelectorAll('.pr-opt').length,
    cards: document.querySelectorAll('.pr-hero-cards .pr-card').length
  })`);
  ok('翻后 3Bet 底池题显示 3 张公共牌与具体选项', post.board === 3 && post.opts === 3 && post.cards === 2, JSON.stringify(post));
  await ev("document.querySelectorAll('.pr-opt')[0]?.click(); true"); await sleep(250);
  const postGrade = await ev(`({
    txt: document.querySelector('.pr-verdict')?.textContent||'',
    ev: document.querySelector('.pr-ev')?.textContent||'',
    tabs: document.querySelectorAll('.pr-tab').length
  })`);
  ok('翻后作答给出手牌级 EV 与结论', postGrade.txt.includes('依据') && postGrade.ev.includes('EV 损失'), postGrade.ev.slice(0, 80));

  /* E. 错题本 */
  await ev("document.querySelector('[data-act=pr_mistakes]')?.click(); true"); await sleep(250);
  const mk = await ev(`({
    title: document.querySelector('h1')?.textContent||'',
    rows: document.querySelectorAll('.pr-mistake').length,
    txt: document.querySelector('.pr-mistake')?.textContent||''
  })`);
  ok('错题本记录错误题目并可重做', mk.title === '错题本' && mk.rows >= 1 && mk.txt.includes('重做本题'), JSON.stringify(mk));
  await ev("document.querySelector('[data-act=pr_replay]')?.click(); true"); await sleep(250);
  ok('错题重做跳回对应关卡', await ev("!!document.querySelector('.pr-felt') && !!document.querySelector('.pr-opt')"));

  const errs = await ev("window.__errors||[]");
  ok('练习全流程无运行时错误', errs.length === 0, JSON.stringify(errs));
}

main().then(() => {
  console.log(`\ncdp_v49：${pass} 通过 / ${fail} 失败`);
  srv.kill(); chrome.kill();
  if (fail) process.exitCode = 1;
}).catch(e => { console.error(e); srv.kill(); chrome.kill(); process.exitCode = 1; });
