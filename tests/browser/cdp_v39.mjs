/* cdp_v39.mjs —— V1.30 专项：河牌教学卡口语化 + 位置范围预设审查
 *
 * ① 教学卡文案：旧版把 MDF / 极化度 / 跨街衰减 堆在一起，读起来像论文摘要。
 *    新版结构 = 结论条（跟/弃 + 赢面对回本线）→ ① 先算这笔账 → ② 为什么不能见注就弃
 *    → ③ 他手里都是什么牌 → ④ 换个对手怎么调。本脚本核查渲染结果与口径一致性。
 * ② 位置范围：旧 presetMatrix 只覆盖 BB/SB/BTN，UTG/MP/HJ/CO 全部 fallback 到 btn，
 *    于是枪口位拿到庄位 61.7% 的范围，且标签写「BTN 开池 40%」→ 标签与实测差 22pp。
 *    本脚本核查位置档存在、宽度单调、标签诚实。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4419, DP = 4519;
const profile = mkdtempSync(join(tmpdir(), 'poker_v39_'));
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

  /* ============ A. 源码静态核查：教学文案结构 ============ */
  const [appSrc, cssSrc] = await Promise.all([
    fetch(`${base}/js/app.js?v=1.34.0`).then(r => r.text()),
    fetch(`${base}/styles.css?v=1.34.0`).then(r => r.text())
  ]);
  ok('教学卡含结论条容器', appSrc.includes('lesson-verdict') && appSrc.includes('v-word'));
  ok('教学卡四段白话小标题齐全', ['先算这笔账', '为什么不能见注就弃', '手里都是什么牌', '换个对手怎么调']
    .every(s => appSrc.includes(s)));
  ok('旧术语式公式已移除（不再有 MDF = 底池 / (底池 + 下注) 的裸公式）',
    !appSrc.includes('MDF = 底池 / (底池 + 下注)'));
  ok('保留成牌牌力标注（made-tag 未丢）', appSrc.includes('g.madeHand ?') && appSrc.includes('made-tag'));
  ok('结论条样式存在', cssSrc.includes('.lesson-verdict') && cssSrc.includes('.v-word'));
  ok('底池口径写明「已包含对手下注」', appSrc.includes('已经包含'));
  ok('旧版重复表述已删除（不再同时说「对手下注 X，你要跟 X」）',
    !appSrc.includes('对手下注 <b>${fmt(L.bet, 1)}</b> BB，你要跟'));

  /* ============ B. 页面端到端：渲染教学卡 ============ */
  // 并发跑全量时 python http.server 与多个 Chrome 抢 CPU，首屏可能被拖后数十秒；
  // 先等本地服务真能返回页面，再导航，并对「DOM 就绪但 #app 为空」做重载重试。
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`${base}/index.html`); if (r.ok) break; } catch {} await sleep(300); }
  const navUrl = `${base}/index.html?v=1.34.0#/new`;
  await send('Page.navigate', { url: navUrl });
  let booted = false;
  for (let attempt = 0; attempt < 3 && !booted; attempt++) {
    for (let i = 0; i < 150; i++) {
      if (await ev("document.readyState==='complete' && !!document.querySelector('#app')?.innerHTML.length")) { booted = true; break; }
      await sleep(200);
    }
    if (!booted) { await send('Page.navigate', { url: navUrl }); await sleep(900); }
  }
  const boot = await ev(`(() => ({ hasApp: !!document.querySelector('#app')?.innerHTML.length, ver: (document.querySelector('script[src*="app.js"]')?.src || '').match(/v=[\\d.]+/)?.[0] || '' }))()`);
  ok('页面正常加载且引用 V1.34.0', boot && boot.hasApp === true && boot.ver === 'v=1.34.0', JSON.stringify(boot));

  /* B1. 位置范围预设：10 档、宽度单调、标签诚实 */
  const presetInfo = await ev(`(async () => {
    const cards = await import('${base}/js/cards.js?v=1.34.0');
    const pct = id => cards.matrixToCombos(cards.presetMatrix(id), [], 0.02, 1326).length / 1326 * 100;
    return {
      ids: cards.RANGE_PRESETS.map(p => p.id),
      names: cards.RANGE_PRESETS.map(p => p.name),
      w: { utg: pct('utg'), hj: pct('hj'), co: pct('co'), btn: pct('btn'), sb: pct('sb') }
    };
  })()`);
  ok('范围预设含位置档 utg/hj/co/btn/sb', presetInfo && ['utg', 'hj', 'co', 'btn', 'sb'].every(k => presetInfo.ids.includes(k)),
    JSON.stringify(presetInfo && presetInfo.ids));
  ok('位置宽度单调 UTG < HJ < CO < BTN', presetInfo && presetInfo.w.utg < presetInfo.w.hj && presetInfo.w.hj < presetInfo.w.co && presetInfo.w.co < presetInfo.w.btn,
    presetInfo && Object.entries(presetInfo.w).map(([k, v]) => k + ' ' + v.toFixed(1) + '%').join(' / '));
  ok('标签百分比与实测宽度一致（≤1.5pp）', (() => {
    if (!presetInfo) return false;
    return presetInfo.ids.every((id, i) => {
      if (id === 'all') return true;
      const m = presetInfo.names[i].match(/(\d+)%/);
      if (!m) return false;
      const w = presetInfo.w[id];
      if (w == null) return true;   // 风格档未在 w 里统计
      return Math.abs(Number(m[1]) - w) <= 1.5;
    });
  })(), presetInfo && presetInfo.names.join(' | '));

  /* B2. 走完整流程：粘贴 → 解析 → 解算 → 结果页 */
  const hhLines = [
    '# PokerGTO HH v1', 'Game: NLHE', 'Stakes: SB=1 BB=2', 'Table: 9max',
    'Hero: BTN [AsJs]', 'Stacks: Hero=100 Villain=100 (BB)',
    'Preflop:  BTN raise 3.5, CO call 3.5',
    'Flop: [Ac5d9c]  CO bet 5.4, BTN call 5.4',
    'Turn: [Ac5d9c7c]  CO bet 12.6, BTN call 12.6',
    'River: [Ac5d9c7c2h]  CO bet 29.5'
  ];
  await ev(`document.querySelector('[data-act="wizTab"][data-v="paste"]')?.click()`);
  await sleep(200);
  await ev(`(() => { const t = document.querySelector('#pasteText'); if (!t) return 0; t.value = ${JSON.stringify(hhLines.join('\n'))}; return t.value.length; })()`);
  await ev(`document.querySelector('[data-act="parsePaste"]')?.click()`);
  await sleep(400);
  const parsedOk = await ev(`(document.querySelector('.notice.info')||{}).textContent||''`);
  ok('牌谱解析成功', typeof parsedOk === 'string' && parsedOk.includes('解析成功'), String(parsedOk).slice(0, 60));
  await ev(`document.querySelector('[data-act="useParsed"]')?.click()`);
  await sleep(300);
  await ev(`document.querySelector('[data-act="wizStep"][data-v="2"]')?.click()`);
  await sleep(300);
  await ev(`document.querySelector('[data-act="beginSolve"]')?.click()`);
  let hasLesson = false;
  for (let i = 0; i < 90; i++) {
    if (await ev(`!!document.querySelector('.river-lesson')`)) { hasLesson = true; break; }
    await sleep(400);
  }
  ok('解算完成并渲染河牌教学卡', hasLesson === true);

  if (hasLesson) {
    const card = await ev(`(() => {
      const el = document.querySelector('.river-lesson');
      const v = el.querySelector('.lesson-verdict');
      return {
        word: v ? (v.querySelector('.v-word')||{}).textContent || '' : '',
        why: v ? (v.querySelector('.v-why')||{}).textContent || '' : '',
        cls: v ? v.className : '',
        secs: [...el.querySelectorAll('.lesson-sec > b')].map(b => b.textContent),
        text: el.textContent.replace(/\\s+/g, ' ').slice(0, 1400),
        valTags: [...el.querySelectorAll('.lesson-tag.val')].map(x => x.textContent),
        blufTags: [...el.querySelectorAll('.lesson-tag.bluf')].map(x => x.textContent),
        made: el.querySelectorAll('.made-tag').length
      };
    })()`);
    ok('结论条渲染出推荐动作（跟注/弃牌/加注…）', card && /跟注|弃牌|加注|全下|下注|过牌/.test(card.word), card && card.word);
    /* V1.32：对手范围修正后本手结论由「跟注」翻转为「弃牌」（赢面 27.6% < 门槛 28.6%），
     * 故依据文案两种口径都可能出现（不亏 / 亏），这里只锁定「给出赢面与回本线的对比」。 */
    ok('结论条给出「赢面 vs 回本线」依据',
      card && (card.why.includes('回本') || card.why.includes('不亏') || card.why.includes('是亏的')),
      card && card.why.slice(0, 90));
    ok('四段小标题按新结构排列', card && card.secs.length >= 4
      && card.secs[0].includes('先算这笔账') && card.secs[1].includes('为什么不能见注就弃')
      && card.secs[2].includes('手里都是什么牌') && card.secs[3].includes('换个对手怎么调'),
      card && JSON.stringify(card.secs));
    ok('范围拆解用「真货 / 假货」表述', card && card.valTags.some(s => s.includes('真货')) && card.blufTags.some(s => s.includes('假货')),
      card && JSON.stringify([card.valTags, card.blufTags]));
    ok('教学卡仍标注实际成牌牌力（made-tag 渲染数 > 0）', card && card.made > 0, card && ('made-tag=' + card.made));
    ok('文案不再出现「极化度 / 跨街衰减 / 最小防守频率 = 公式」等行话堆叠',
      card && !card.text.includes('极化度') && !card.text.includes('跨街衰减'));
    ok('底池口径写明「已经包含」他刚下的注', card && card.text.includes('已经包含'));
  }

  /* ============ C. 无 JS 异常 + 手机宽度 ============ */
  ok('运行期间无 JS 异常', (await ev('(window.__errors||[]).length===0')) === true, JSON.stringify(await ev('window.__errors||[]')));
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(400);
  const ovf = await ev('(() => ({ ok: document.documentElement.scrollWidth <= 391, sw: document.documentElement.scrollWidth }))()');
  ok('390px 视口无横向溢出', ovf && ovf.ok === true, JSON.stringify(ovf));
  await send('Emulation.clearDeviceMetricsOverride');

  ws.close();
  console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`);
  if (fail) process.exitCode = 1;
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { chrome.kill(); srv.kill(); });
