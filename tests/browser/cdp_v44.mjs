/* cdp_v44.mjs —— V1.35 专项：公共牌前置门槛 + 牌桌/决策面板一体化
 *
 * 覆盖：
 *  1) 翻牌 3 / 转牌 4 / 河牌 5 张未选齐时，行动卡片整块替换为门槛提示，且无法录入动作；
 *  2) 选齐后自动解锁，实时预览不会拿短牌面求解；
 *  3) 牌桌与决策面板在同一视野（桌面并排 / 窄屏堆叠），DOM 结构保持单一决策面板。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4424, DP = 4524;
const profile = mkdtempSync(join(tmpdir(), 'poker_v44_'));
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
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
  await ev(`document.querySelector('[data-act="wizStep"][data-v="2"]')?.click()`); await sleep(450);

  const snap = () => ev(`(() => ({
    stage: document.querySelector('.stage.on b')?.textContent.trim() || '',
    gate: document.querySelector('.board-gate .bg-sub')?.textContent.replace(/\\s+/g,' ').trim() || '',
    gateBtn: document.querySelector('.board-gate [data-act=pickBoardNext]')?.textContent.trim() || '',
    cards: !!document.querySelector('#decisionCards'),
    quick: document.querySelectorAll('[data-act=quickAction]').length,
    nav: [...document.querySelectorAll('.stage')].map(s=>({t:s.querySelector('b')?.textContent.trim(),locked:s.classList.contains('board-locked'),sub:s.querySelector('span')?.textContent.trim()})),
    toast: document.querySelector('#toast')?.textContent || ''
  }))()`);
  const pick = async c => {
    await ev(`document.querySelector('.board-gate [data-act=pickBoardNext]')?.click()`); await sleep(200);
    await ev(`document.querySelector('.card-picker [data-c="${c}"]')?.click()`); await sleep(350);
  };

  /* A. 翻前：无需公共牌，行动卡正常 */
  let s = await snap();
  ok('翻前无门槛拦截', s.gate === '' && s.cards === true, JSON.stringify(s));
  ok('牌桌与决策面板一体化容器存在', await ev(`!!document.querySelector('.play-surface .play-table .felt') && document.querySelectorAll('.decision-panel').length===1`));

  /* B. 翻牌：0 张公共牌 → 锁定；选齐 3 张 → 解锁 */
  await ev(`document.querySelector('[data-act=setStreet][data-v=FLOP]')?.click()`); await sleep(350);
  s = await snap();
  ok('翻牌 0 张公共牌时行动区被门槛替代', /需要 3 张/.test(s.gate) && /已选 0 张/.test(s.gate) && s.cards === false && s.quick === 0, JSON.stringify(s));
  ok('翻牌阶段导航标注「先选牌」', s.nav.some(x => /翻牌/.test(x.t) && x.locked && /先选牌/.test(x.sub)), JSON.stringify(s.nav));
  ok('门槛给出直接选牌入口', /选择第 1 张公共牌/.test(s.gateBtn), s.gateBtn);

  // 伪造一次 quickAction，验证事件层也不会写入行动
  await ev(`(()=>{const b=document.createElement('button');b.dataset.act='quickAction';b.dataset.v='CHECK';b.id='fakeQuick';document.body.appendChild(b);b.click();return true;})()`); await sleep(200);
  s = await snap();
  ok('公共牌未选齐时 quickAction 入口被拦截', /请先选齐 3 张公共牌/.test(s.toast), s.toast);
  await ev(`document.querySelector('#fakeQuick')?.remove()`);

  await pick(0); await pick(13); await pick(26);
  s = await snap();
  ok('翻牌选齐 3 张后自动解锁', s.gate === '' && s.cards === true && s.quick > 0, JSON.stringify(s));
  ok('翻牌导航不再锁定', s.nav.find(x => /翻牌/.test(x.t))?.locked === false, JSON.stringify(s.nav));

  /* C. 转牌：3 张公共牌不足以决策，选第 4 张才解锁 */
  await ev(`document.querySelector('[data-act=advanceStage]')?.click()`); await sleep(350);
  s = await snap();
  ok('转牌阶段 3 张牌仍锁定（不得用翻牌牌面决策）', /需要 4 张/.test(s.gate) && /已选 3 张/.test(s.gate) && s.cards === false, JSON.stringify(s));
  await pick(39);
  s = await snap();
  ok('转牌选齐 4 张后解锁', s.gate === '' && s.cards === true, JSON.stringify(s));

  /* D. 河牌：4 张牌锁定，选第 5 张解锁 */
  await ev(`document.querySelector('[data-act=advanceStage]')?.click()`); await sleep(350);
  s = await snap();
  ok('河牌阶段 4 张牌仍锁定', /需要 5 张/.test(s.gate) && /已选 4 张/.test(s.gate) && s.cards === false, JSON.stringify(s));
  await pick(1);
  s = await snap();
  ok('河牌选齐 5 张后解锁', s.gate === '' && s.cards === true, JSON.stringify(s));
  const liveMsg = await ev(`document.querySelector('#liveBodyWrap')?.textContent || ''`);
  ok('锁定期不会用短牌面输出策略频率', !/正在计算实时策略/.test(liveMsg) && !/频率/.test(liveMsg), liveMsg);

  /* E. 布局：桌面并排，窄屏堆叠 */
  const desktop = await ev(`(()=>{const a=document.querySelector('.play-table')?.getBoundingClientRect(),b=document.querySelector('.play-side')?.getBoundingClientRect();return a&&b?{tableRight:a.right,sideLeft:b.left,sameRow:Math.abs(a.top-b.top)<120}:null;})()`);
  ok('桌面牌桌与决策面板左右并排', desktop && desktop.sideLeft > desktop.tableRight - 2 && desktop.sameRow, JSON.stringify(desktop));
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(400);
  const mobile = await ev(`(()=>{const a=document.querySelector('.play-table')?.getBoundingClientRect(),b=document.querySelector('.play-side')?.getBoundingClientRect();return a&&b?{tableBottom:a.bottom,sideTop:b.top,cols:getComputedStyle(document.querySelector('.play-surface')).gridTemplateColumns}:null;})()`);
  ok('窄屏牌桌与决策面板上下堆叠', mobile && mobile.sideTop >= mobile.tableBottom - 4, JSON.stringify(mobile));
  ok('窄屏无横向溢出', await ev(`document.documentElement.scrollWidth <= window.innerWidth + 2`));
  ok('运行期间无 JS 异常', (await ev('(window.__errors||[]).length===0')) === true, JSON.stringify(await ev('window.__errors||[]')));

  console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`);
  ws.close(); srv.kill(); chrome.kill();
  if (fail) process.exit(1);
}
main().catch(e => { console.error(e); srv.kill(); chrome.kill(); process.exit(1); });
