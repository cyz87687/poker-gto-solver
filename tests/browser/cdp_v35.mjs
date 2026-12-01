/* cdp_v35.mjs —— V1.25 专项：「同步到云端」按钮在本地/非白名单域名下的降级展示
 * 本地 127.0.0.1 域名不在云端白名单 → 按钮应可见但禁用、不得发起云端请求；
 * 同时验证原有统计 / 牌谱 / 云端面板功能不受影响。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4415, DP = 4515;
const profile = mkdtempSync(join(tmpdir(), 'poker_v35_'));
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
  await send('Network.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html#/stats` });
  for (let i = 0; i < 80; i++) { if (await ev("document.readyState==='complete' && !!document.querySelector('#app')?.innerHTML.length")) break; await sleep(200); }
  await sleep(900);

  /* ============ 统计页：同步到云端按钮可见但禁用 ============ */
  const panel = await ev(`(() => {
    const el = document.querySelector('#cloudPanel');
    if (!el) return null;
    const btns = [...el.querySelectorAll('button')].map(b => ({
      txt: b.textContent.trim(), disabled: !!b.disabled, act: b.getAttribute('data-act') || ''
    }));
    const syncBtn = btns.find(b => b.txt === '同步到云端');
    return {
      title: el.querySelector('h2')?.textContent.trim() || '',
      badge: el.querySelector('.cloud-badge')?.textContent.trim() || '',
      btns, syncBtn: syncBtn || null
    };
  })()`);
  ok('统计页云端面板仍在', !!panel && panel.title === '云端同步', panel ? panel.title : 'no panel');
  ok('徽标仍为「本地模式」（现有功能未受影响）', !!panel && panel.badge === '本地模式', panel ? panel.badge : '');
  ok('「同步到云端」按钮可见', !!(panel && panel.syncBtn), panel ? JSON.stringify(panel.btns) : 'no btns');
  ok('非白名单域名下按钮为禁用态', !!(panel && panel.syncBtn && panel.syncBtn.disabled === true), panel && panel.syncBtn ? JSON.stringify(panel.syncBtn) : 'none');
  ok('禁用态按钮无 data-act（不会误触发同步）', !!(panel && panel.syncBtn && panel.syncBtn.act === ''), panel && panel.syncBtn ? panel.syncBtn.act : 'none');

  /* ============ 备份页同样可见 ============ */
  await ev("location.hash='#/backup'; true"); await sleep(600);
  const bp = await ev(`(() => { const el=document.querySelector('#cloudPanel'); if(!el) return null;
    const b=[...el.querySelectorAll('button')].find(x=>x.textContent.trim()==='同步到云端');
    return { title: el.querySelector('h2')?.textContent.trim()||'', btn: b ? {disabled:!!b.disabled} : null }; })()`);
  ok('备份页也有云端面板', !!bp && bp.title === '云端同步', bp ? bp.title : 'none');
  ok('备份页「同步到云端」按钮可见且禁用', !!(bp && bp.btn && bp.btn.disabled), bp ? JSON.stringify(bp.btn) : 'none');

  /* ============ 点选按钮不产生云端请求 ============ */
  await ev(`(() => { const el=document.querySelector('#cloudPanel'); const b=[...el.querySelectorAll('button')].find(x=>x.textContent.trim()==='同步到云端'); if(b) b.click(); return true; })()`);
  await sleep(400);
  const reqs = await ev(`JSON.stringify(window.__cloudReqs||[])`);
  ok('点击禁用按钮未发起云端请求', reqs === '[]', reqs);

  /* ============ 原有统计 / 牌谱功能完好 ============ */
  await ev("location.hash='#/stats'; true"); await sleep(600);
  const st = await ev(`(() => ({ kpis: document.querySelectorAll('.kpi').length, hasCurve: !!document.querySelector('#statCurve') }))()`);
  ok('统计面板 12 项 KPI 仍在', st.kpis >= 12, 'kpis=' + st.kpis);
  ok('统计曲线画布仍在', st.hasCurve === true);
  await ev("location.hash='#/lib'; true"); await sleep(600);
  const lib = await ev(`document.body.textContent.includes('牌谱库')`);
  ok('牌谱库页面仍可用', lib === true);

  /* ============ 手机适配 ============ */
  await ev("location.hash='#/stats'; true"); await sleep(500);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await sleep(350);
  const m = await ev(`(() => { const ov = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const b = [...document.querySelectorAll('#cloudPanel button')].find(x=>x.textContent.trim()==='同步到云端');
    const r = b ? b.getBoundingClientRect() : null; return { ov, w: r ? Math.round(r.width) : 0 }; })()`);
  ok('手机 390px 无横向溢出', m.ov <= 2, 'overflow=' + m.ov);
  ok('手机端「同步到云端」按钮仍可见', m.w > 0, 'w=' + m.w);
  ok('无 JS 异常', await ev("(window.__errors||[]).length === 0"), JSON.stringify(await ev("window.__errors||[]")));

  ws.close(); console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`); if (fail) process.exitCode = 1;
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { chrome.kill(); srv.kill(); });
