/* cdp_v36.mjs —— V1.27 专项：解算不再读取历史缓存 + 三选一停止条件文案
 * 静态核查 app/db/solver-core 的缓存读取路径已移除；页面端到端核查结果页按新口径展示；
 * 并验证无 JS 异常与手机宽度无横向溢出。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4416, DP = 4516;
const profile = mkdtempSync(join(tmpdir(), 'poker_v36_'));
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

  /* ============ 源码静态核查：缓存读取路径已移除 ============ */
  const base = `http://127.0.0.1:${PORT}`;
  const [appSrc, dbSrc, coreSrc] = await Promise.all([
    fetch(`${base}/js/app.js?v=1.39.0`).then(r => r.text()),
    fetch(`${base}/js/db.js?v=1.39.0`).then(r => r.text()),
    fetch(`${base}/js/solver-core.js?v=1.39.0`).then(r => r.text())
  ]);
  ok('app.js 不再引用 findCachedJob', !appSrc.includes('findCachedJob'));
  ok('app.js 不再有「命中求解缓存」跳转', !appSrc.includes('命中求解缓存'));
  ok('app.js 明确标注每次完整重算', appSrc.includes('不再读取/复用历史求解缓存'));
  ok('db.js 不再导出缓存读取函数', !dbSrc.includes('findCachedJob'));
  ok('solver-core.js 含统一停止上限与触发原因', coreSrc.includes('STOP_LIMITS') && coreSrc.includes('stopReason'));
  ok('全站版本戳已升级至 1.39.0', appSrc.includes('v=1.39.0') && dbSrc.includes('v=1.39.0') && coreSrc.includes('1.39.0'));

  /* ============ 页面端到端 ============ */
  await send('Page.navigate', { url: `${base}/index.html?v=1.39.0#/new` });
  for (let i = 0; i < 100; i++) { if (await ev("document.readyState==='complete' && !!document.querySelector('#app')?.innerHTML.length")) break; await sleep(200); }
  await sleep(1000);
  ok('页面正常加载', await ev("!!document.querySelector('#app')?.innerHTML.length"));
  ok('新向导不再显示旧「收敛目标」文案', await ev("!document.querySelector('#app').innerText.includes('收敛目标（停止指标）')"));
  ok('求解器模块无 JS 异常', await ev("(window.__errors||[]).length===0"), JSON.stringify(await ev("window.__errors||[]")));

  /* 启动种子落地后，取一个已完成 job 打开结果页 */
  let jobId = null;
  for (let i = 0; i < 60; i++) {
    jobId = await ev(`(async () => { const m = await import('${base}/js/db.js?v=1.39.0'); const js = m.state().jobs || []; return js.length ? js[js.length - 1].id : null; })()`);
    if (jobId) break;
    await sleep(200);
  }
  ok('本地已有可打开的历史求解任务', !!jobId, String(jobId));
  if (jobId) {
    await send('Page.navigate', { url: `${base}/index.html?v=1.39.0#/result/${jobId}` });
    for (let i = 0; i < 80; i++) { if (await ev("document.querySelector('.conv-status')")) break; await sleep(200); }
    await sleep(500);
    const res = await ev(`(() => { const txt=document.querySelector('#app').innerText; return {
      hasStop: txt.includes('停止条件'), oldText: txt.includes('尚未达到目标；迭代已到预算上限'),
      hasCap: txt.includes('10,000,000'), hasMbb: txt.includes('1 mbb'), hasSec: txt.includes('5 秒')
    }; })()`);
    ok('结果页展示「停止条件」而非「迭代预算」', res && res.hasStop === true, JSON.stringify(res));
    ok('结果页不再出现旧「尚未达标；预算上限」文案', res && res.oldText === false);
    ok('结果页列出 1000 万 / 1 mbb / 5 秒', res && res.hasCap && res.hasMbb && res.hasSec, JSON.stringify(res));
  }

  /* 手机宽度无横向溢出 */
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(500);
  ok('390px 宽度无横向溢出', await ev("document.documentElement.scrollWidth <= window.innerWidth + 2"),
    await ev("document.documentElement.scrollWidth + '/' + window.innerWidth"));

  ws.close(); console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`); if (fail) process.exitCode = 1;
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { srv.kill(); chrome.kill(); });
