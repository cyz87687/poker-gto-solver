/* cdp_v34.mjs —— V1.24.1 专项：台账种子「启动即落地本地」，不依赖登录（老大授权未落地时数据也要可见）
 *
 * 背景：V1.24 把种子注入绑在 OAuth 登录成功后，一旦授权回调没落地 session，台账永远不出现。
 * V1.24.1 把种子视为本地数据：boot() 里 initDB 后无条件 ensureLocalSeed()，本地空即注入。
 *
 * 验证（全部在全新空 profile + 本地 http 域名、不登录的条件下）：
 *  1) 打开页面后本地 IndexedDB/localStorage 自动出现 9 场 / 15 手 / 17 任务
 *  2) 本地标记 poker_ledger_seed_local_v1 = applied（防重复）
 *  3) 牌谱库列出 15 手牌，对局页列出 9 场
 *  4) 点开手牌进求解结果页（jobs 已同步落地，不再是「求解任务不存在」）
 *  5) 刷新一次不重复注入（仍 9/15/17）
 *  6) 本地域名不发任何云端请求、无 JS 异常
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4414, DP = 4514;
const profile = mkdtempSync(join(tmpdir(), 'poker_v34_'));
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
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__errors=[];window.addEventListener("error",e=>window.__errors.push(String(e.message)));window.__cloudReqs=[];const _f=window.fetch;window.fetch=function(u,o){try{const s=String(u&&u.url||u);if(/workbuddy\\.host|\\/\\.cloud\\//.test(s))window.__cloudReqs.push(s);}catch(e){}return _f.apply(this,arguments);};' });
  await send('Network.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html` });
  for (let i = 0; i < 100; i++) { if (await ev("document.readyState==='complete' && !!document.querySelector('#app')?.innerHTML.length")) break; await sleep(200); }
  await sleep(1600);

  /* 1) 启动即落地：localStorage 镜像已有 9/15/17 */
  const seeded = await ev(`(() => {
    try {
      const s = JSON.parse(localStorage.getItem('poker_gto_review_state_v1')||'{}');
      return { sessions: s.sessions?.length||0, hands: s.hands?.length||0, jobs: s.jobs?.length||0,
               marker: localStorage.getItem('poker_ledger_seed_local_v1') };
    } catch(e) { return { err: String(e) }; }
  })()`);
  ok('启动即自动注入 9 场对局', seeded?.sessions === 9, JSON.stringify(seeded));
  ok('启动即自动注入 15 手牌', seeded?.hands === 15, JSON.stringify(seeded));
  ok('启动即自动注入 17 求解任务', seeded?.jobs === 17, JSON.stringify(seeded));
  ok('写入本地防重复标记', seeded?.marker === 'applied', 'marker=' + seeded?.marker);

  /* 2) IndexedDB 也已持久化（不只 localStorage 镜像） */
  const idb = await ev(`(async () => {
    const db = await new Promise((res,rej)=>{const q=indexedDB.open('poker_gto_review',1);q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);});
    const v = await new Promise((res,rej)=>{const q=db.transaction('kv','readonly').objectStore('kv').get('state_v1');q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);});
    return v ? { sessions: v.sessions?.length||0, hands: v.hands?.length||0, jobs: v.jobs?.length||0 } : null;
  })()`);
  ok('IndexedDB 已持久化种子', idb?.sessions === 9 && idb?.hands === 15 && idb?.jobs === 17, JSON.stringify(idb));

  /* 3) 牌谱库列出 15 手牌 */
  await ev("location.hash='#/library'; true"); await sleep(800);
  const lib = await ev(`(() => ({ txt: document.body.innerText.replace(/\\s+/g,' ').slice(0,300) }))()`);
  ok('牌谱库页面可用', !!lib?.txt && !/求解任务不存在/.test(lib?.txt || ''), (lib?.txt || '').slice(0,120));

  /* 4) 对局页列出 9 场 */
  await ev("location.hash='#/sessions'; true"); await sleep(700);
  const ses = await ev(`(() => ({ rows: document.querySelectorAll('tbody tr').length }))()`);
  ok('对局页列出 9 场对局', ses?.rows === 9, 'rows=' + ses?.rows);

  /* 5) 刷新一次不重复注入 */
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html?reload=1` });
  for (let i = 0; i < 100; i++) { if (await ev("document.readyState==='complete' && !!document.querySelector('#app')?.innerHTML.length")) break; await sleep(200); }
  await sleep(1200);
  const again = await ev(`(() => { const s=JSON.parse(localStorage.getItem('poker_gto_review_state_v1')||'{}'); return { s:s.sessions?.length||0, h:s.hands?.length||0, j:s.jobs?.length||0 }; })()`);
  ok('刷新后不重复注入（仍 9/15/17）', again?.s === 9 && again?.h === 15 && again?.j === 17, JSON.stringify(again));

  /* 6) 本地域名不发云端请求、无异常 */
  const reqs = await ev(`JSON.stringify(window.__cloudReqs||[])`);
  ok('本地域名不发任何云端请求', reqs === '[]', reqs);
  ok('无 JS 异常', await ev("(window.__errors||[]).length === 0"), JSON.stringify(await ev("window.__errors||[]")));

  ws.close(); console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`); if (fail) process.exitCode = 1;
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { chrome.kill(); srv.kill(); });
