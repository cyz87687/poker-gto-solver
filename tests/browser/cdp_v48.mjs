/* cdp_v48.mjs —— V1.39 专项：通用决策教学（含 0% 动作原因）+ 逐花色组合重算 + KQo 范围口径 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4433, DP = 4533;
const profile = mkdtempSync(join(tmpdir(), 'poker_v48_'));
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=' + DP, '--user-data-dir=' + profile, '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run', '--disable-extensions', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e = '') => { if (c) { pass++; console.log('  PASS  ' + n + (e ? '  ' + e : '')); } else { fail++; console.log('  FAIL  ' + n + '  ' + e); } };

const HH_RIVER = [
  '# PokerGTO HH v1', 'Game: NLHE', 'Stakes: SB=1 BB=2', 'Table: 6max',
  'Hero: BTN [Kc4d]', 'Stacks: Hero=100 Villain=100 (BB)',
  'Preflop:  BTN raise 2.7, BB raise 8.8, BTN call 6.1',
  'Flop: [Kh7s2c]  BB bet 8.8, BTN raise 20.4, BB call 11.6',
  'Turn: [Kh7s2cTs]  BB check, BTN check',
  'River: [Kh7s2cTsAc]  BB bet 39.1'
].join('\n');
const HH_FLOP = [
  '# PokerGTO HH v1', 'Game: NLHE', 'Stakes: SB=1 BB=2', 'Table: 6max',
  'Hero: BTN [Kc4d]', 'Stacks: Hero=100 Villain=100 (BB)',
  'Preflop:  BTN raise 2.7, BB raise 8.8, BTN call 6.1',
  'Flop: [Kh7s2c]  BB bet 8.8'
].join('\n');
/* V1.40：逐花色频率的验证改用**同花结构牌面**（2d3d7dTs）。
   * 原因：原牌面（Kh7s2cTsAc）里 K4o 的 12 个花色组合**成牌完全相同**
   *   （都是顶对 K + 弱踢脚 4，牌面无 4、无同花差异）→ 权益相同 → 频率必然相同，
   *   「不同花色频率不同」在该场景不成立（这是物理正确的，不是缺陷）。
   * 换成 2d3d7dTs 后：Kd4d 与牌面成同花（cat=5），其余花色只是普通高牌 ——
   *   花色差异真实存在，才能验证「按花色单独重算」确实生效。 */
const HH_FLUSH = [
  '# PokerGTO HH v1', 'Game: NLHE', 'Stakes: SB=1 BB=2', 'Table: 6max',
  'Hero: BTN [Kc4d]', 'Stacks: Hero=100 Villain=100 (BB)',
  'Preflop:  BTN raise 2.7, BB raise 8.8, BTN call 6.1',
  'Flop: [2d3d7d]  BB bet 8.8, BTN raise 20.4, BB call 11.6',
  'Turn: [2d3d7dTs]  BB check, BTN check',
  'River: [2d3d7dTsAc]  BB bet 39.1'
].join('\n');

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
  for (let i = 0; i < 120; i++) { try { if ((await fetch(`${base}/index.html?v=1.41.0`)).ok) break; } catch {} await sleep(300); }

  /* A. 静态源码核查 */
  const appSrc = await fetch(`${base}/js/app.js?v=1.41.0`).then(r => r.text());
  const solverSrc = await fetch(`${base}/js/solver-core.js?v=1.41.0`).then(r => r.text());
  const rangeSrc = await fetch(`${base}/js/range-by-action.js?v=1.41.0`).then(r => r.text());
  ok('教学函数已通用化', /function decisionLessonHtml/.test(appSrc) && !/仅在河牌面对下注时提供决策教学/.test(appSrc));
  ok('教学含动作级原因区块', appSrc.includes('lesson-action-sec') && appSrc.includes('为什么均衡这样选'));
  ok('求解器输出 decisionLesson 与 comboStrategy', /buildDecisionLesson/.test(solverSrc) && /buildComboStrategies/.test(solverSrc) && solverSrc.includes('comboStrategyGto'));
  ok('跟3bet 应对表改为位置对感知（V1.40）', rangeSrc.includes('V3BET_PROFILES') && rangeSrc.includes('v3betProfile') && !rangeSrc.includes('const CALL3BET_4BET_SEG'));

  const boot = async () => {
    await ev(`localStorage.clear()`);
    await send('Page.navigate', { url: `${base}/index.html?v=1.41.0#/new` });
    for (let i = 0; i < 200; i++) { if (await ev("document.readyState==='complete' && !!document.querySelector('#app')?.innerHTML.length")) break; await sleep(200); }
    await sleep(350);
  };
  const solveHH = async (hh) => {
    await boot();
    await ev("document.querySelector('[data-act=wizTab][data-v=paste]')?.click(); true"); await sleep(200);
    await ev(`(() => { const t=document.querySelector('#pasteText'); if(t){t.value=${JSON.stringify(hh)};t.dispatchEvent(new Event('input',{bubbles:true}));} return !!t; })()`);
    await ev("document.querySelector('[data-act=parsePaste]')?.click(); true"); await sleep(400);
    await ev("document.querySelector('[data-act=useParsed]')?.click(); true"); await sleep(500);
    await ev("document.querySelector('[data-act=beginSolve]')?.click(); true");
    for (let i = 0; i < 240; i++) { if (await ev("!!document.querySelector('.decision-lesson') && !!document.querySelector('#heatHero .strat-grid')")) break; await sleep(400); }
    return await ev(`({
      title: document.querySelector('.lesson-hd')?.textContent||'',
      secs: [...document.querySelectorAll('.lesson-sec > b')].map(x=>x.textContent.trim()),
      secTexts: [...document.querySelectorAll('.lesson-sec')].map(x=>x.textContent.replace(/\\s+/g,' ').trim()),
      actions: [...document.querySelectorAll('.lesson-action')].map(x=>({label:x.querySelector('.la-hd b')?.textContent||'', freq:x.querySelector('.la-hd span')?.textContent||'', reason:x.querySelector('.la-reason')?.textContent||'', zero:x.classList.contains('is-zero')})),
      zeroReasons: [...document.querySelectorAll('.lesson-action.is-zero .la-reason')].map(x=>x.textContent.trim())
    })`);
  };

  /* B. 河牌场景：教学仍完整，且新增第 ⑤ 段解释 0% 动作 */
  const dRiver = await solveHH(HH_RIVER);
  ok('河牌求解生成决策教学', /决策教学/.test(dRiver.title), dRiver.title);
  ok('教学五段齐全（含均衡原因）', dRiver.secs.length >= 5 && /为什么均衡这样选/.test(dRiver.secs[4] || ''), JSON.stringify(dRiver.secs));
  ok('动作原因逐条渲染', dRiver.actions.length >= 2 && dRiver.actions.every(x => x.reason.length > 8), JSON.stringify(dRiver.actions.map(x => x.label + ':' + x.freq)));
  ok('0% 动作给出模型解释而非空白', dRiver.zeroReasons.length >= 1 && dRiver.zeroReasons.every(x => /EV|均衡|收益|覆盖/.test(x)), JSON.stringify(dRiver.zeroReasons).slice(0, 200));

  /* C. 频率详情：同一种手牌类别的不同花色不再共用桶级平均
   *    用同花结构牌面（2d3d7dTs）—— Kd4d 成同花、其余花色为普通高牌，
   *    花色差异真实存在，「不同花色频率不同」才成立。 */
  await solveHH(HH_FLUSH);
  await ev(`document.querySelector('#lessonDetail')?.open && (document.querySelector('#lessonDetail').open=false); true`);
  /* V1.40：验证「按花色单独重算」用**同花类别 K4s** ——
   *   牌面 2d3d7dTsAc 下 Kd4d 补成方块同花（cat=5），其余花色只是普通高牌，
   *   花色差异真实存在 → 频率必须不同。
   *   （K4o 非同花类别内部成牌完全相同，频率一致才是物理正确的） */
  await ev(`(()=>{const c=[...document.querySelectorAll('#heatHero .strat-grid .cell')].find(x=>x.textContent.trim()==='K4s');if(c){c.click();return true;}return false;})()`);
  await sleep(400);
  const fd = await ev(`({
    title: document.querySelector('.fd-title')?.textContent||'',
    note: document.querySelector('.fd-note')?.textContent||'',
    combos: [...document.querySelectorAll('.fd-combo')].map(x=>({
      cls:x.className,
      vals:[...x.querySelectorAll('.fd-combo-vals span')].map(s=>s.textContent.trim()).join(' '),
      title:x.getAttribute('title')||''
    }))
  })`);
  ok('频率详情按 K4s 类别打开（同花类别，花色差异真实存在）', /K4s/.test(fd.title), fd.title);
  ok('详情文案说明逐花色重算', /每个花色组合都按它/.test(fd.note), fd.note.slice(0, 120));
  const sigs = new Set(fd.combos.map(x => x.vals));
  ok('不同花色组合频率不同（非类别桶平均）', fd.combos.length >= 4 && sigs.size > 1, `${fd.combos.length} 组合 / ${sigs.size} 种频率`);
  ok('逐组合结果带动作级明细 tooltip', fd.combos.some(x => /弃牌|跟注|加注|全下/.test(x.title)), fd.combos[0] && fd.combos[0].title);

  /* D. 翻牌场景：尚未到河牌也能生成教学 */
  const dFlop = await solveHH(HH_FLOP);
  ok('翻牌求解也生成决策教学', /决策教学/.test(dFlop.title) && !/仅河牌/.test(dFlop.title), dFlop.title);
  ok('翻牌教学的 ⑤ 段解释 0% 动作', dFlop.secs.length >= 5 && dFlop.zeroReasons.some(x => /EV|收益|覆盖/.test(x)), JSON.stringify(dFlop.secs));
  ok('翻牌教学按实际下注给出 MDF（不是河牌专属文案）', dFlop.secTexts.some(x => /MDF/.test(x) && /最低防守频率/.test(x)), JSON.stringify(dFlop.secTexts).slice(0, 240));

  ok('运行期间无 JS 异常', (await ev('(window.__errors||[]).length===0')) === true, JSON.stringify(await ev('window.__errors||[]')));
  console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`);
  ws.close(); srv.kill(); chrome.kill();
  if (fail) process.exit(1);
}
main().catch(e => { console.error(e); srv.kill(); chrome.kill(); process.exit(1); });
