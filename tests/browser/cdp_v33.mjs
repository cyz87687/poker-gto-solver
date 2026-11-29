/* cdp_v33.mjs —— V1.24 专项：台账迁移云端（jobs 纳入同步 + 台账种子）真实 UI 验证
 *
 * 1) js/ledger-seed.js 可被动态 import，条数与源数据一致（9 场 / 15 手 / 17 任务 / 4 标签）
 * 2) 种子灌入本地后，牌谱库能列出 15 手牌、统计页显示 9 场对局（数据形状与现有 UI 完全兼容）
 * 3) 关键缺口回归：点开手牌能进「求解结果页」而不是「新建复盘」页
 *    —— 此前 V1.23 只同步 sessions/hands，jobs 不到云端，点开会显示「求解任务不存在或已被清理」
 * 4) 本地 127.0.0.1 不在云端白名单 → 不得发起任何云端请求
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4413, DP = 4513;
const profile = mkdtempSync(join(tmpdir(), 'poker_v33_'));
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
  for (let i = 0; i < 80; i++) { if (await ev("document.readyState==='complete' && !!document.querySelector('#app')?.innerHTML.length")) break; await sleep(200); }
  await sleep(800);

  /* ============ 1) 种子模块可动态加载，条数正确 ============ */
  const seedInfo = await ev(`(async () => {
    try {
      const m = await import('/js/ledger-seed.js');
      const s = m.LEDGER_SEED;
      const handIds = new Set(s.hands.map(h => h.id));
      return {
        ok: true,
        sessions: s.sessions.length, hands: s.hands.length, jobs: s.jobs.length, tags: s.tags.length,
        orphanJobs: s.jobs.filter(j => j.handId && !handIds.has(j.handId)).length,
        doneJobs: s.jobs.filter(j => j.status === 'done' && j.result).length,
        withResult: s.jobs.filter(j => j.result && j.result.decisionNode).length
      };
    } catch (e) { return { ok: false, err: String(e) }; }
  })()`);
  ok('台账种子模块可动态加载', !!seedInfo?.ok, seedInfo?.err || '');
  ok('种子条数正确（9 场 / 15 手 / 17 任务 / 4 标签）',
    seedInfo?.sessions === 9 && seedInfo?.hands === 15 && seedInfo?.jobs === 17 && seedInfo?.tags === 4,
    `s=${seedInfo?.sessions} h=${seedInfo?.hands} j=${seedInfo?.jobs} t=${seedInfo?.tags}`);
  ok('种子任务全部完成且可回溯到手牌',
    seedInfo?.orphanJobs === 0 && seedInfo?.doneJobs === 17,
    `orphan=${seedInfo?.orphanJobs} done=${seedInfo?.doneJobs}`);

  /* ============ 2) 把种子灌入本地（IndexedDB + localStorage 镜像），模拟导入后的状态 ============ */
  const seeded = await ev(`(async () => {
    try {
      const { LEDGER_SEED } = await import('/js/ledger-seed.js');
      const st = {
        version: 1,
        settings: { period: '30d', currency: '¥', solvePreset: 'fast', lastBackupAt: null },
        sessions: LEDGER_SEED.sessions, hands: LEDGER_SEED.hands, jobs: LEDGER_SEED.jobs,
        ranges: LEDGER_SEED.ranges, tags: LEDGER_SEED.tags, draft: null,
        updatedAt: new Date().toISOString()
      };
      localStorage.setItem('poker_gto_review_state_v1', JSON.stringify(st));
      const db = await new Promise((res, rej) => { const q = indexedDB.open('poker_gto_review', 1); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
      await new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(st, 'state_v1'); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
      return { ok: true };
    } catch (e) { return { ok: false, err: String(e) }; }
  })()`);
  ok('种子可写入本地存储', !!seeded?.ok, seeded?.err || '');

  /* 重新加载，让应用从存储读取种子（必须换 URL：只改 hash 不会触发重载，应用仍读内存态） */
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html?reload=1#/library` });
  for (let i = 0; i < 80; i++) { if (await ev("document.readyState==='complete' && !!document.querySelector('#app')?.innerHTML.length")) break; await sleep(200); }
  await sleep(900);

  /* ============ 3) 牌谱库列出 15 手牌 ============ */
  const lib = await ev(`(() => {
    const rows = document.querySelectorAll('tbody tr');
    return { rows: rows.length, openBtns: document.querySelectorAll('[data-act=libOpen]').length, title: document.querySelector('h1')?.textContent.trim() || '' };
  })()`);
  ok('牌谱库列出 15 手牌', lib?.rows === 15, 'rows=' + lib?.rows);
  ok('牌谱库每行有「打开」按钮', lib?.openBtns === 15, 'btns=' + lib?.openBtns);

  /* ============ 4) 关键缺口：点开手牌 → 进求解结果页（不是新建复盘页） ============ */
  await ev(`(() => { const b = document.querySelector('[data-act=libOpen]'); if (b) b.click(); return !!b; })()`);
  await sleep(1200);
  const opened = await ev(`(() => ({
    hash: location.hash,
    isResult: /^#\\/result\\//.test(location.hash),
    isNew: /^#\\/new/.test(location.hash),
    title: document.querySelector('h1')?.textContent.trim() || '',
    hasMissing: /求解任务不存在|已被清理/.test(document.body.innerText),
    bodyHead: document.body.innerText.replace(/\\s+/g,' ').slice(0, 220)
  }))()`);
  ok('点开手牌进入「求解结果页」而非新建页', opened?.isResult === true && opened?.isNew === false,
    `hash=${opened?.hash}`);
  ok('结果页不出现「求解任务不存在或已被清理」', opened?.hasMissing === false, opened?.bodyHead?.slice(0, 120) || '');

  /* ============ 5) 统计页显示 9 场对局 / 15 手牌 ============ */
  await ev("location.hash='#/stats'; true"); await sleep(900);
  /* 默认时间窗是「30 天」，台账跨 9/6~11/14 —— 必须切到「全部」才是 9 场 */
  await ev(`(() => { const b = document.querySelector('[data-act=setPeriod][data-v=all]'); if (b) b.click(); return !!b; })()`);
  await sleep(700);
  const st = await ev(`(() => {
    const txt = document.body.innerText.replace(/\\s+/g,' ');
    const kpis = [...document.querySelectorAll('.kpi')].map(k => k.innerText.replace(/\\s+/g,' ').trim());
    return { txt: txt.slice(0, 600), kpis, kpiCount: kpis.length, kpiBlob: kpis.join(' | ') };
  })()`);
  ok('统计面板 12 项 KPI 仍在', st?.kpiCount >= 12, 'kpis=' + st?.kpiCount);
  ok('统计页显示 9 场对局', /总场次\s*9/.test(st?.kpiBlob || ''), (st?.kpiBlob || '').slice(0, 200));
  ok('统计页显示 15 手牌', /手牌样本\s*n?\s*15/.test(st?.kpiBlob || ''), (st?.kpiBlob || '').slice(0, 200));

  /* ============ 6) 对局页列出 9 场对局 ============ */
  await ev("location.hash='#/sessions'; true"); await sleep(800);
  const ses = await ev(`(() => ({ rows: document.querySelectorAll('tbody tr').length, txt: document.body.innerText.replace(/\\s+/g,' ').slice(0,200) }))()`);
  ok('对局页列出 9 场对局', ses?.rows === 9, 'rows=' + ses?.rows);

  /* ============ 7) 本地模式不得发起云端请求 ============ */
  const reqs = await ev(`JSON.stringify(window.__cloudReqs||[])`);
  ok('本地模式未向云端发起任何请求', reqs === '[]', reqs);

  /* ============ 8) 移动端适配 ============ */
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await ev("location.hash='#/library'; true"); await sleep(700);
  const m = await ev(`(() => { const ov = document.documentElement.scrollWidth - document.documentElement.clientWidth; return { ov }; })()`);
  ok('手机 390px 无横向溢出', m?.ov <= 2, 'overflow=' + m?.ov);

  ok('无 JS 异常', await ev("(window.__errors||[]).length === 0"), JSON.stringify(await ev("window.__errors||[]")));

  ws.close(); console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`); if (fail) process.exitCode = 1;
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { chrome.kill(); srv.kill(); });
