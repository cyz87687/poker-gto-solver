/* cdp_v50.mjs —— V1.43 专项：范围表色彩 / 随机牌谱 / 每关 20 题通关 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4435, DP = 4535;
const profile = mkdtempSync(join(tmpdir(), 'poker_v50_'));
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
  const waitFor = async (expr, times = 80) => { for (let i = 0; i < times; i++) { if (await ev(expr)) return true; await sleep(200); } return false; };
  await send('Page.enable'); await send('Runtime.enable');
  const base = `http://127.0.0.1:${PORT}`;
  for (let i = 0; i < 120; i++) { try { if ((await fetch(`${base}/index.html?v=1.44.4`)).ok) break; } catch {} await sleep(300); }
  await send('Page.navigate', { url: `${base}/index.html?v=1.44.4#/practice` });
  await waitFor("!!document.querySelector('.pr-summary')", 100);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__errors=[];window.addEventListener("error",e=>window.__errors.push(String(e.message)));window.addEventListener("unhandledrejection",e=>window.__errors.push("rej:"+String(e.reason)));' });

  /* A. 19/20 关卡锁定 + 通关显示（写入 localStorage 后真正 reload，避免内存态残留） */
  await ev(`localStorage.setItem('poker_practice_state_v1', JSON.stringify({mastery:{'rfi-btn':{correct:19,total:25}},mistakes:[],totalAnswered:25,unlockedAll:false}))`);
  await send('Page.reload', { ignoreCache: true });
  await waitFor("document.readyState==='complete' && !!document.querySelector('.pr-summary')");
  await sleep(300);
  const m19 = await ev(`({
    txt: [...document.querySelectorAll('.pr-lesson-card')].slice(0,2).map(x=>x.textContent.replace(/\\s+/g,' ')),
    locked: document.querySelectorAll('.pr-lesson-card.is-locked').length
  })`);
  ok('19/20 时显示通关进度且下一关仍锁定',
    m19.txt[0].includes('通关 19/20') && !m19.txt[0].includes('已通过') && m19.locked === 20, JSON.stringify(m19));

  /* B. 三路合并范围表：V1.44.3 起用硬边色带占比表示频率，不再用颜色深浅 */
  await ev("document.querySelector('[data-act=pr_open][data-id=rfi-btn]')?.click(); true"); await sleep(250);
  const cards = await ev(`[...document.querySelectorAll('.pr-opt .pr-opt-label')].map(x=>x.textContent)`);
  ok('BTN 开池随机发牌且含弃牌/加注两档', cards.length === 2 && cards[1].includes('加注'), cards.join(' / '));
  await ev("document.querySelectorAll('.pr-opt')[1]?.click(); true"); await sleep(250);
  await ev("document.querySelectorAll('.pr-tab')[1]?.click(); true"); await sleep(150);
  const grid = await ev(`({
    focusBg: getComputedStyle(document.querySelector('.pr-cell.is-focus')).backgroundImage,
    labelColor: getComputedStyle(document.querySelector('.pr-cell.is-focus .pr-cell-label')).color,
    colored: [...document.querySelectorAll('.pr-cell:not(.is-out)')].length,
    hl: document.querySelectorAll('.pr-cell.is-hl').length,
    bad: (document.querySelector('.pr-range-grid')?.innerHTML||'').includes('NaN')
  })`);
  ok('范围表色带生效（无 NaN、焦点格硬边红/绿/灰、高亮格真实存在）',
    !grid.bad && grid.focusBg.includes('linear-gradient') && grid.focusBg.includes('rgb(217, 43, 43)') &&
    grid.focusBg.includes('rgb(31, 157, 85)') && grid.focusBg.includes('rgb(107, 119, 135)') &&
    grid.labelColor === 'rgb(36, 48, 68)' && grid.colored >= 60 && grid.hl >= 1,
    JSON.stringify(grid));
  const beforeHtml = await ev("document.querySelector('.pr-range-grid')?.innerHTML||''");
  await ev("document.querySelectorAll('.pr-tab')[0]?.click(); true"); await sleep(200);
  const foldState = await ev(`({
    bg: getComputedStyle(document.querySelector('.pr-cell.is-focus')).backgroundImage,
    hl: document.querySelectorAll('.pr-cell.is-hl').length,
    html: document.querySelector('.pr-range-grid')?.innerHTML||''
  })`);
  ok('切换弃牌档后高亮格集合随动作切换且焦点格仍为硬边色带',
    foldState.bg.includes('linear-gradient') && foldState.hl >= 1 && foldState.html !== beforeHtml,
    JSON.stringify({ bg: foldState.bg, hl: foldState.hl, changed: foldState.html !== beforeHtml }));

  /* C. 确保本题答对，使 19→20，解锁下一关并标记「已通过」 */
  if ((await ev("document.querySelector('.pr-verdict')?.textContent||''")).includes('错误')) {
    await ev("document.querySelector('[data-act=pr_retry]')?.click(); true"); await sleep(120);
    await ev("document.querySelectorAll('.pr-opt')[0]?.click(); true"); await sleep(200);
  }
  await ev("document.querySelector('[data-act=pr_map]')?.click(); true"); await sleep(200);
  const m20 = await ev(`({
    txt: [...document.querySelectorAll('.pr-lesson-card')].slice(0,2).map(x=>x.textContent.replace(/\\s+/g,' ')),
    locked: document.querySelectorAll('.pr-lesson-card.is-locked').length
  })`);
  ok('答对达到 20 题后本关「已通过」且下一关解锁',
    m20.txt[0].includes('通关 20/20') && m20.txt[0].includes('已通过') && m20.locked === 19, JSON.stringify(m20));

  /* D. 翻前随机发牌：连续 6 题不重复同一手牌（花色级） */
  await ev("document.querySelector('[data-act=pr_open][data-id=rfi-btn]')?.click(); true"); await sleep(200);
  const hands = [];
  for (let k = 0; k < 6; k++) {
    hands.push(await ev(`[...document.querySelectorAll('.pr-hero-cards .pr-card')].map(x=>x.textContent).join('')`));
    await ev("document.querySelectorAll('.pr-opt')[1]?.click(); true"); await sleep(120);
    await ev("document.querySelector('[data-act=pr_next]')?.click(); true"); await sleep(150);
  }
  ok('翻前每道题随机发牌（含随机花色）', new Set(hands).size >= 5, hands.join(' / '));

  /* E. 翻后随机牌面：连续两题公共牌不同、下注尺度随底池动态生成 */
  await ev("document.querySelector('[data-act=pr_map]')?.click(); true"); await sleep(150);
  await ev("document.querySelector('[data-act=pr_unlock]')?.click(); true"); await sleep(150);
  await ev("document.querySelector('[data-act=pr_open][data-id=post3_flop_ip_k72]')?.click(); true");
  await waitFor("document.querySelectorAll('.pr-board .pr-card').length === 3 && document.querySelectorAll('.pr-opt').length >= 2", 80);
  const board1 = await ev(`[...document.querySelectorAll('.pr-board .pr-card')].map(x=>x.textContent).join(' ')`);
  const opts1 = await ev(`[...document.querySelectorAll('.pr-opt .pr-opt-label')].map(x=>x.textContent).join(' / ')`);
  await ev("document.querySelector('[data-act=pr_map]')?.click(); true"); await sleep(150);
  await ev("document.querySelector('[data-act=pr_open][data-id=post3_flop_ip_k72]')?.click(); true");
  await waitFor("document.querySelectorAll('.pr-board .pr-card').length === 3 && document.querySelectorAll('.pr-opt').length >= 2", 80);
  const board2 = await ev(`[...document.querySelectorAll('.pr-board .pr-card')].map(x=>x.textContent).join(' ')`);
  ok('翻后同一场景两次进入随机生成不同公共牌', board1 !== board2, `${board1} vs ${board2}`);
  ok('翻后下注尺度按具体 BB 展示', /\d+\.\d+ BB/.test(opts1), opts1);

  const errs = await ev("window.__errors||[]");
  ok('V1.43 全流程无运行时错误', errs.length === 0, JSON.stringify(errs));
}

main().then(() => {
  console.log(`\ncdp_v50：${pass} 通过 / ${fail} 失败`);
  srv.kill(); chrome.kill();
  if (fail) process.exitCode = 1;
}).catch(e => { console.error(e); srv.kill(); chrome.kill(); process.exitCode = 1; });
