/* cdp_v32.mjs —— V1.23 专项：云端同步面板（统计面板手机/网页同源）真实 UI 验证
 * 本地 127.0.0.1 域名不在云端白名单 → 应降级为「本地模式」并给出明确说明，不得发起云端请求。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4412, DP = 4512;
const profile = mkdtempSync(join(tmpdir(), 'poker_v32_'));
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

  /* ============ 统计页：云端同步卡片 ============ */
  const panel = await ev(`(() => {
    const el = document.querySelector('#cloudPanel');
    if (!el) return null;
    const badge = el.querySelector('.cloud-badge');
    return {
      title: el.querySelector('h2')?.textContent.trim() || '',
      badge: badge ? badge.textContent.trim() : '',
      text: el.textContent.replace(/\\s+/g, ' ').trim(),
      hasCloudDomain: /poker-gto-review-74633\\.app\\.workbuddy\\.host/.test(el.textContent),
      hasLocalOrigin: /127\\.0\\.0\\.1/.test(el.textContent),
      loginBtn: !!el.querySelector('[data-act=cloudLogin]')
    };
  })()`);
  ok('统计页出现「云端同步」卡片', !!panel, panel ? panel.title : 'no #cloudPanel');
  ok('卡片标题为「云端同步」', !!panel && panel.title === '云端同步', panel ? panel.title : '');
  ok('非白名单域名降级为「本地模式」徽标', !!panel && panel.badge === '本地模式', panel ? panel.badge : '');
  ok('提示当前域名不在白名单', !!panel && panel.hasLocalOrigin, panel ? panel.text.slice(0, 110) : '');
  ok('提示云端版域名', !!panel && panel.hasCloudDomain, panel ? panel.text.slice(0, 160) : '');
  ok('未登录时不显示登录按钮（白名单外不发请求）', !!panel && panel.loginBtn === false);

  /* ============ 备份页同样有云端卡片 ============ */
  await ev("location.hash='#/backup'; true"); await sleep(600);
  const bp = await ev(`(() => { const el=document.querySelector('#cloudPanel'); return el ? { title: el.querySelector('h2')?.textContent.trim()||'', badge: el.querySelector('.cloud-badge')?.textContent.trim()||'' } : null; })()`);
  ok('备份页也出现云端同步卡片', !!bp && bp.title === '云端同步', bp ? bp.title : 'no #cloudPanel');
  ok('备份页徽标为「本地模式」', !!bp && bp.badge === '本地模式', bp ? bp.badge : '');

  /* ============ 统计指标仍然可用（云端改造不影响本地统计） ============ */
  await ev("location.hash='#/stats'; true"); await sleep(600);
  const st = await ev(`(() => ({ kpis: document.querySelectorAll('.kpi').length, hasCurve: !!document.querySelector('#statCurve') }))()`);
  ok('统计面板 12 项 KPI 仍在', st.kpis >= 12, 'kpis=' + st.kpis);
  ok('统计曲线画布仍在', st.hasCurve === true);

  /* ============ 未产生指向云端数据面的请求 ============ */
  const reqs = await ev(`JSON.stringify(window.__cloudReqs||[])`);
  ok('未向云端数据面发起请求（域名外降级）', reqs === '[]', reqs);

  /* ============ 移动端适配 ============ */
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }); await sleep(350);
  const m = await ev(`(() => { const ov = document.documentElement.scrollWidth - document.documentElement.clientWidth; const b = document.querySelector('.cloud-badge'); const r = b ? b.getBoundingClientRect() : null; return { ov, w: r ? Math.round(r.width) : 0, h: r ? Math.round(r.height) : 0, txt: b ? b.textContent.trim() : '' }; })()`);
  ok('手机 390px 无横向溢出', m.ov <= 2, 'overflow=' + m.ov);
  ok('手机端云端徽标仍可见', m.w > 0 && m.h > 0 && m.txt === '本地模式', `${m.w}x${m.h} ${m.txt}`);

  ok('无 JS 异常', await ev("(window.__errors||[]).length === 0"), JSON.stringify(await ev("window.__errors||[]")));

  ws.close(); console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`); if (fail) process.exitCode = 1;
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { chrome.kill(); srv.kill(); });
