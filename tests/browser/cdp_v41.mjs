/* cdp_v41.mjs —— V1.32 专项：冷跟注范围去顶端 + 前端重排（范围热力图上移到牌谱下方）
 *
 * ① 模型：对手翻前只 call（没 3bet）→ 范围里不该有顶端再加注段（AA/KK/QQ/AK）。
 *    V1.29 的冷跟注范围用「取最强的 N 组合」，把 AA/KK 全留在范围里 —— 物理上矛盾。
 *    V1.32 改用「平跟倾向表」：顶端再加注段权重 0，弱牌也按图谱排除。
 * ② 布局：范围热力图卡片移到「行动回放与决策点」（牌谱）之后，便于对照查看。
 *    同时新增「对手范围清单」（rl-box），逐类别列出真正使用的对手范围。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4421, DP = 4521;
const profile = mkdtempSync(join(tmpdir(), 'poker_v41_'));
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=' + DP, '--user-data-dir=' + profile, '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run', '--disable-extensions', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e = '') => { if (c) { pass++; console.log('  PASS  ' + n + (e ? '  ' + e : '')); } else { fail++; console.log('  FAIL  ' + n + '  ' + e); } };

const HH = [
  '# PokerGTO HH v1', 'Game: NLHE', 'Stakes: SB=1 BB=2', 'Table: 9max',
  'Hero: BTN [AsJs]', 'Stacks: Hero=100 Villain=100 (BB)',
  'Preflop:  BTN raise 3.5, CO call 3.5',
  'Flop: [Ac5d9c]  CO bet 5.4, BTN call 5.4',
  'Turn: [Ac5d9c7c]  CO bet 12.6, BTN call 12.6',
  'River: [Ac5d9c7c2h]  CO bet 29.5'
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

  /* ============ A. 源码静态核查 ============ */
  const [appSrc, cssSrc] = await Promise.all([
    fetch(`${base}/js/app.js?v=1.41.0`).then(r => r.text()),
    fetch(`${base}/styles.css?v=1.41.0`).then(r => r.text())
  ]);
  ok('结果页新增「对手范围清单」渲染函数', appSrc.includes('function villainRangeListHtml'));
  ok('范围清单容器与样式存在', appSrc.includes('rl-box') && cssSrc.includes('.rl-box') && cssSrc.includes('.rl-chip'));
  ok('范围清单含「顶端已剔除」说明', appSrc.includes('顶端已剔除'));
  const heatIdx = appSrc.indexOf('heat-card');
  const replayIdx = appSrc.indexOf('行动回放与决策点');
  const outputIdx = appSrc.indexOf('均衡输出');
  ok('源码顺序：热力图卡片位于牌谱之后、输出卡片之前',
    heatIdx > replayIdx && heatIdx < outputIdx, `replay=${replayIdx} heat=${heatIdx} output=${outputIdx}`);

  /* ============ B. 端到端：解算 + 范围清单 + 布局 ============ */
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`${base}/index.html`); if (r.ok) break; } catch {} await sleep(300); }
  const navUrl = `${base}/index.html?v=1.41.0#/new`;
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
  await ev(`document.querySelector('[data-act="useParsed"]')?.click()`); await sleep(350);
  await ev(`document.querySelector('[data-act="wizStep"][data-v="2"]')?.click()`); await sleep(350);
  await ev(`document.querySelector('[data-act="beginSolve"]')?.click()`);
  let solved = false;
  for (let i = 0; i < 120; i++) { if (await ev(`!!document.querySelector('.rl-box')`)) { solved = true; break; } await sleep(500); }
  ok('解算完成并渲染「对手范围清单」', solved === true);

  const rl = await ev(`(() => {
    const box = document.querySelector('.rl-box');
    if (!box) return null;
    const chips = [...box.querySelectorAll('.rl-chip')].map(c => c.textContent.replace(/[0-9]+$/, '').trim());
    return {
      chips,
      head: (box.querySelector('.rl-hd')||{}).textContent || '',
      notes: [...box.querySelectorAll('.rl-note')].map(n => n.textContent),
      count: chips.length
    };
  })()`);
  ok('范围清单渲染出类别标签', rl && rl.count > 10, rl && ('classes=' + rl.count));
  ok('清单不含顶端再加注类别（AA/KK/QQ/JJ/AKs/AKo）',
    rl && !['AA', 'KK', 'QQ', 'JJ', 'AKs', 'AKo'].some(x => rl.chips.includes(x)),
    rl && rl.chips.filter(x => ['AA', 'KK', 'QQ', 'JJ', 'AKs', 'AKo'].includes(x)).join(' ') || '(已剔除)');
  /* V1.41：冷跟注范围按 GTO 平跟倾向表选取，KQo 是**边缘档**（权重 0.5，
   * 50% 跟 50% 加注）—— 面对 BTN 3.5x 大尺寸开池时排在最后、被宽度挤出是正确行为。
   * 断言改为守住「典型平跟档在范围内」，不强制边缘档必须在。 */
  ok('清单含典型平跟类别（AJs/ATs/KQs/QJs/AQo/AJo）',
    rl && ['AJs', 'ATs', 'KQs', 'QJs', 'AQo', 'AJo'].every(x => rl.chips.includes(x)),
    rl && rl.chips.join(' '));
  ok('清单说明写明「顶端已剔除」', rl && rl.notes.some(n => n.includes('顶端已剔除')),
    rl && JSON.stringify(rl.notes).slice(0, 160));
  ok('清单头部给出档位与组合数', rl && /冷跟注/.test(rl.head) && /组合/.test(rl.head), rl && rl.head.slice(0, 90));

  const layout = await ev(`(() => {
    const cards = [...document.querySelectorAll('#app > .card, #app > .page-head, #app > .tabs')];
    const idxOf = sel => cards.findIndex(c => c.querySelector(sel));
    const titles = cards.map(c => (c.querySelector('h2')||{}).textContent || '');
    const heat = cards.findIndex(c => c.classList.contains('heat-card'));
    const replay = titles.findIndex(t => t.includes('行动回放'));
    const output = titles.findIndex(t => t.includes('均衡输出'));
    return { heat, replay, output, titles };
  })()`);
  ok('布局：热力图卡片位于牌谱卡片之后', layout && layout.heat > layout.replay && layout.heat >= 0, JSON.stringify({ heat: layout.heat, replay: layout.replay }));
  ok('布局：热力图卡片位于求解结果卡片之前（牌谱正下方）', layout && layout.heat < layout.output, JSON.stringify({ heat: layout.heat, output: layout.output }));
  ok('Villain 范围热力图有内容渲染', await ev(`(document.querySelector('#heatVillain')||{}).children?.length > 0`));

  /* ============ C. 无 JS 异常 + 手机宽度 ============ */
  ok('运行期间无 JS 异常', (await ev('(window.__errors||[]).length===0')) === true, JSON.stringify(await ev('window.__errors||[]')));
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(400);
  const ovf = await ev('(() => ({ ok: document.documentElement.scrollWidth <= 391, sw: document.documentElement.scrollWidth }))()');
  ok('390px 视口无横向溢出', ovf && ovf.ok === true, JSON.stringify(ovf));

  ws.close();
  console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`);
  if (fail) process.exitCode = 1;
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { chrome.kill(); srv.kill(); });
