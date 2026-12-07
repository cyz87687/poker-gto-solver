/* cdp_v46.mjs —— V1.37 专项：跟3bet防守范围 + 转牌专属条件化
 *
 * 复现老大提供的牌谱：BTN AcKd / Ad9h6sTd / CO 开池→跟 3bet→转牌下注 13。
 * 修复前：对手范围误用开池 28%（含 AA/KK/QQ/AK），转牌下注范围按起手牌强度切分，
 *        结果页输出「加注 100%（65BB 档 74.8%）」。
 * 修复后：对手范围 = 跟 3bet 8.7%（剔除顶端 4bet 段），转牌按实际成牌条件化，
 *        结果页应为「跟注为主、加注低频」。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4426, DP = 4526;
const profile = mkdtempSync(join(tmpdir(), 'poker_v46_'));
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=' + DP, '--user-data-dir=' + profile, '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run', '--disable-extensions', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e = '') => { if (c) { pass++; console.log('  PASS  ' + n + (e ? '  ' + e : '')); } else { fail++; console.log('  FAIL  ' + n + '  ' + e); } };

const HH = [
  '# PokerGTO HH v1', 'Game: NLHE', 'Stakes: SB=1 BB=2', 'Table: 6max',
  'Hero: BTN [AcKd]', 'Stacks: Hero=100 Villain=100 (BB)',
  'Preflop:  CO raise 4.0, BTN raise 12.5, CO call 8.5',
  'Flop: [Ad9h6s]  CO check, BTN check',
  'Turn: [Ad9h6sTd]  CO bet 13.0'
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
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`${base}/index.html`); if (r.ok) break; } catch {} await sleep(300); }

  /* A. 源码静态核查 */
  const [raSrc, scSrc] = await Promise.all([
    fetch(`${base}/js/range-by-action.js?v=1.40.0`).then(r => r.text()),
    fetch(`${base}/js/solver-core.js?v=1.40.0`).then(r => r.text())
  ]);
  ok('范围层新增跟3bet防守线识别', /export function preflopCall3BetInfo/.test(raSrc) && /export function buildCall3BetRangeMatrix/.test(raSrc));
  ok('派生优先级：call3bet 先于纯开池档', raSrc.indexOf('buildCall3BetRangeMatrix(hand, decisionIndex, sizeOpts)') < raSrc.indexOf('buildPreflopRangeMatrix(hand, decisionIndex, sizeOpts)'));
  /* V1.40：跟3bet 的剔除清单改为**位置对感知的 GTO 图谱**（V3BET_PROFILES），
   *   不再是位置无关的全局硬编码清单。 */
  ok('跟3bet 应对表改为位置对感知（V3BET_PROFILES / v3betProfile）',
    /V3BET_PROFILES/.test(raSrc) && /function v3betProfile/.test(raSrc)
    && !/const CALL3BET_4BET_SEG/.test(raSrc));
  ok('求解器新增转牌专属条件化', /function turnBetProfile/.test(scSrc) && /function turnComboBetClass/.test(scSrc));
  ok('防守范围不被 narrowedByRaise 误跳过', /isDefensive = widthKind === 'coldcall' \|\| widthKind === 'call3bet'/.test(scSrc));
  ok('河牌口径仍保留', /riverFullRange = board\.length >= 5/.test(scSrc));

  /* B. 端到端 */
  const navUrl = `${base}/index.html?v=1.40.0#/new`;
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
  const parsed = await ev(`document.querySelector('#app')?.innerText||''`);
  ok('牌谱解析成功（AcKd / Ad9h6sTd）', /AcKd/.test(parsed) && /Ad 9h 6s Td/.test(parsed));
  await ev(`document.querySelector('[data-act="useParsed"]')?.click()`); await sleep(350);
  await ev(`document.querySelector('[data-act="wizStep"][data-v="2"]')?.click()`); await sleep(400);
  await ev(`document.querySelector('[data-act="beginSolve"]')?.click()`);
  let solved = false;
  for (let i = 0; i < 180; i++) { if (await ev(`!!document.querySelector('#heatHero .cell')`)) { solved = true; break; } await sleep(500); }
  ok('解算完成并渲染热力图', solved === true);

  const result = await ev(`(() => ({
    rows: [...document.querySelectorAll('.ev-table tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td=>td.textContent.trim())),
    range: document.querySelector('.rl-box')?.innerText || '',
    focusCell: (()=>{const c=[...document.querySelectorAll('#heatHero .cell')].find(x=>(x.title||'').includes('你的手牌'));return c?c.title:null;})(),
    verdict: document.querySelector('.verdict-brief')?.innerText || ''
  }))()`);
  const num = s => { const m = (s || '').match(/([\d.]+)%/); return m ? Number(m[1]) : null; };
  const callRow = result.rows.find(r => /跟注/.test(r[0] || ''));
  const raiseRows = result.rows.filter(r => /加注|全下/.test(r[0] || ''));
  const callPct = num((callRow || [])[1]);
  const raisePct = raiseRows.reduce((s, r) => s + (num(r[1]) || 0), 0);
  /* V1.40：隐含赔率不再重复计入 + 弃牌分支记账修正后，加注 EV 下降，
   *   频率从「100% 加注」变为跟注为主、加注保留少量混合档。 */
  ok('结果页跟注为高频动作（≥80%）', callPct != null && callPct >= 80, `call=${callPct}%`);
  ok('结果页加注不再是 100%（<20%）', raisePct < 20, `raise=${raisePct.toFixed(1)}%`);
  ok('对手范围标注为「跟3bet」', /跟3bet/.test(result.range), result.range.slice(0, 90));
  ok('对手范围宽约 7%（GTO 图谱 + 翻后开火收窄）', /7\.[0-9]%/.test(result.range), (result.range.match(/\d+\.\d%/g) || []).slice(0, 3).join(' '));
  ok('已剔除「总是加注」段并列出具体牌（位置对口径）', /已剔除|总是加注/.test(result.range) && /KK|AKs/.test(result.range));
  ok('焦点格与频率表同口径', /你的手牌/.test(result.focusCell || '') && /单牌条件频率/.test(result.focusCell || ''), (result.focusCell || '').slice(0, 130));
  ok('运行期间无 JS 异常', (await ev('(window.__errors||[]).length===0')) === true, JSON.stringify(await ev('window.__errors||[]')));

  console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`);
  ws.close(); srv.kill(); chrome.kill();
  if (fail) process.exit(1);
}
main().catch(e => { console.error(e); srv.kill(); chrome.kill(); process.exit(1); });
