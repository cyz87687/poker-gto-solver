/* cdp_v45.mjs —— V1.36 专项：P0/P1 交互审查落地
 *
 * 覆盖 13 项改造：
 *  P0-1 窄屏吸底栏不再遮挡字段；P0-2 云端面板仅备份页一处且脱敏；P0-3 结果页结论前置；
 *  P1-4 阶段导航分组；P1-5 单主按钮；P1-6 解算口径说明；P1-7 部署说明折叠；
 *  P1-8 覆盖导入二次确认 + 行内菜单；P1-9 统计空数据折叠；P1-10 对局未绑定引导；
 *  P1-11 牌桌空位高亮；P1-12 解释文本折叠；P1-13 决策点/校验折叠。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url)), PORT = 4425, DP = 4525;
const profile = mkdtempSync(join(tmpdir(), 'poker_v45_'));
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
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`${base}/index.html`); if (r.ok) break; } catch {} await sleep(300); }
  const navUrl = `${base}/index.html?v=1.38.0#/new`;

  /* ============ A. 源码静态核查 ============ */
  const [appSrc, cssSrc] = await Promise.all([
    fetch(`${base}/js/app.js?v=1.38.0`).then(r => r.text()),
    fetch(`${base}/styles.css?v=1.38.0`).then(r => r.text())
  ]);
  ok('结论前置卡函数存在且在 tabs 之后插入', appSrc.includes('function verdictBriefHtml') && /verdictBriefHtml\(shown\)/.test(appSrc));
  ok('云端面板不再展示 st.origin 内网地址', appSrc.includes('当前环境不支持云端同步') && !/当前访问域名 <span class="mono">\$\{esc\(st\.origin\)/.test(appSrc));
  ok('统计页不再渲染云端面板', (() => { const a = appSrc.indexOf('function renderStats'), b = appSrc.indexOf('function dimTable'); const seg = appSrc.slice(a, b); return a > 0 && b > a && !seg.includes('cloudPanelHtml()'); })());
  ok('覆盖导入有二次确认', appSrc.includes("confirmDialog('确认覆盖本地数据'") && /mode === 'overwrite'\) confirmDialog/.test(appSrc));
  ok('牌谱库行内按钮收进 ⋯ 菜单', appSrc.includes('class="row-menu"') && cssSrc.includes('.row-menu-body'));
  ok('牌桌空位高亮与提示存在', appSrc.includes('need-pick') && appSrc.includes('felt-board-hint') && cssSrc.includes('@keyframes slotPulse'));
  ok('阶段分组标签两处', (appSrc.match(/class="group-label"/g) || []).length >= 2);
  ok('解释文本/教学/热力图均可折叠', /<details class="live-why">/.test(appSrc) && appSrc.includes('id="lessonDetail"') && appSrc.includes('class="res-details" open'));
  ok('窄屏吸底栏取消 sticky', /@media\(max-width:900px\)/.test(cssSrc) && /\.wiz-foot\{position:static/.test(cssSrc));
  ok('决策点与状态校验合并折叠', appSrc.includes('<b>决策点与状态校验</b>') && appSrc.includes('class="fold-body"'));
  ok('统计空数据与对局未绑定引导', appSrc.includes('数据不足：尚未绑定手牌') && appSrc.includes('去绑定'));
  ok('部署说明默认折叠', appSrc.includes('<b>关于本站与部署说明</b>'));

  /* ============ B. 页面端到端 ============ */
  let booted = false;
  for (let attempt = 0; attempt < 3 && !booted; attempt++) {
    await send('Page.navigate', { url: navUrl });
    for (let i = 0; i < 150; i++) {
      if (await ev("document.readyState==='complete' && !!document.querySelector('#app')?.innerHTML.length")) { booted = true; break; }
      await sleep(200);
    }
    if (!booted) await sleep(900);
  }
  ok('页面正常加载且引用 V1.38.0', booted === true && (await ev(`(document.querySelector('script[src*="app.js"]')?.src||'').includes('v=1.38.0')`)) === true);

  /* B1. 统计页：云端面板去重 + 空数据折叠 */
  await ev(`location.hash='#/stats'; true`); await sleep(700);
  ok('统计页不再出现云端面板', (await ev(`!document.querySelector('#cloudPanel')`)) === true);
  ok('统计 KPI 仍在', (await ev(`document.querySelectorAll('.kpi').length`)) >= 12);
  ok('空数据模块折叠或有明确空状态', await ev(`!!document.querySelector('.fold-card') || document.body.textContent.includes('数据不足：尚未绑定手牌')`));

  /* B2. 备份页：脱敏 + 危险操作 + 部署说明 */
  await ev(`location.hash='#/backup'; true`); await sleep(600);
  const bk = await ev(`(() => {
    const el = document.querySelector('#cloudPanel');
    const ov = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '导入并覆盖');
    const dep = [...document.querySelectorAll('details')].find(d => d.textContent.includes('关于本站与部署说明'));
    return {
      cloud: !!el,
      txt: el ? el.textContent.replace(/\\s+/g,' ').trim() : '',
      danger: !!(ov && ov.classList.contains('danger')),
      depFold: !!(dep && !dep.open)
    };
  })()`);
  ok('备份页保留云端面板', bk.cloud === true);
  ok('云端面板不含 127.0.0.1', !/127\.0\.0\.1/.test(bk.txt), bk.txt.slice(0, 100));
  ok('云端面板给出云端版地址', /poker-gto-review-74633\.app\.workbuddy\.host/.test(bk.txt));
  ok('覆盖导入按钮为危险色', bk.danger === true);
  ok('部署说明默认收起', bk.depFold === true);

  /* B3. 对局页未绑定引导 + 牌谱库行内菜单 */
  await ev(`location.hash='#/sessions'; true`); await sleep(600);
  ok('对局页手牌列显示「未绑定」并给出去绑定', await ev(`document.body.textContent.includes('未绑定') && !!document.querySelector('[data-act="go"][data-v^="session/"]')`));
  await ev(`location.hash='#/library'; true`); await sleep(600);
  ok('牌谱库操作收进 ⋯ 菜单', await ev(`document.querySelectorAll('.row-menu').length > 0 && document.querySelectorAll('.row-menu-body [data-act=libDel]').length > 0`));

  /* B4. 向导：分组 / 空位高亮 / 窄屏吸底栏 */
  await ev(`location.hash='#/new'; true`); await sleep(600);
  await ev(`document.querySelector('[data-act="wizStep"][data-v="2"]')?.click()`); await sleep(500);
  // 空牌位提示只在翻后阶段出现（翻前无需公共牌），先切到翻牌
  await ev(`document.querySelector('[data-act="setStreet"][data-v="FLOP"]')?.click()`); await sleep(450);
  const wiz = await ev(`(() => ({
    groups: document.querySelectorAll('.group-label').length,
    needPick: document.querySelectorAll('.felt-slot.need-pick').length,
    hint: document.querySelector('.felt-board-hint')?.textContent || '',
    singles: [...document.querySelectorAll('.wiz-foot .btn.primary')].length,
    calcNote: document.body.textContent.includes('正式重算并归档')
  }))()`);
  ok('行动页拆成「发牌进度 / 推进设置」两组', wiz.groups >= 2, JSON.stringify(wiz));
  ok('牌桌下一张空位呼吸高亮', wiz.needPick === 1, JSON.stringify(wiz));
  ok('牌桌内直接提示还差几张', /还差/.test(wiz.hint) && /高亮牌位/.test(wiz.hint), wiz.hint);
  ok('底部仅一个主按钮', wiz.singles === 1, 'primary=' + wiz.singles);
  ok('写明正式解算与实时预览的区别', wiz.calcNote === true);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(400);
  ok('窄屏吸底栏不再 sticky', await ev(`getComputedStyle(document.querySelector('.wiz-foot')).position === 'static'`));
  ok('窄屏无横向溢出', await ev(`document.documentElement.scrollWidth <= window.innerWidth + 2`));
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await sleep(350);

  /* B5. 结果页：结论前置 + 折叠容器 + 一键展开 */
  await ev(`document.querySelector('[data-act="wizTab"][data-v="paste"]')?.click()`); await sleep(250);
  await ev(`(()=>{const t=document.querySelector('#pasteText');if(!t)return 0;t.value=${JSON.stringify(HH.join('\n'))};t.dispatchEvent(new Event('input',{bubbles:true}));return t.value.length;})()`);
  await ev(`document.querySelector('[data-act="parsePaste"]')?.click()`); await sleep(450);
  await ev(`document.querySelector('[data-act="useParsed"]')?.click()`); await sleep(400);
  await ev(`document.querySelector('[data-act="beginSolve"]')?.click()`);
  let done = false;
  for (let i = 0; i < 180; i++) {
    if (await ev(`!!document.querySelector('.verdict-card')`)) { done = true; break; }
    await sleep(300);
  }
  ok('解算完成并渲染前置结论卡', done === true);
  if (done) {
    const v = await ev(`(() => {
      const cards = [...document.querySelectorAll('#app > .card, #app > .page-head, #app > .tabs')];
      const vi = cards.findIndex(c => c.classList.contains('verdict-card'));
      const ri = cards.findIndex(c => c.querySelector('.replay-fold'));
      const hi = cards.findIndex(c => c.classList.contains('heat-card'));
      const lesson = document.querySelector('#lessonDetail');
      const heat = document.querySelector('.heat-card details');
      const word = document.querySelector('.verdict-card .v-word')?.textContent.trim() || '';
      const word2 = document.querySelector('.river-lesson .v-word')?.textContent.trim() || '';
      return { vi, ri, hi, lessonOpen: lesson ? lesson.open : null, heatOpen: heat ? heat.open : null, word, word2 };
    })()`);
    ok('结论卡位于行动回放之前', v.vi >= 0 && v.ri >= 0 && v.vi < v.ri, JSON.stringify(v));
    ok('结论卡仍位于热力图之前', v.vi < v.hi, JSON.stringify(v));
    ok('教学卡默认收起、热力图默认展开', v.lessonOpen === false && v.heatOpen === true, JSON.stringify(v));
    ok('前置结论与教学卡结论同源', v.word && v.word === v.word2, JSON.stringify(v));
    await ev(`document.querySelector('[data-act="openLesson"]')?.click()`); await sleep(300);
    ok('点「展开完整拆解」可打开教学卡', (await ev(`document.querySelector('#lessonDetail')?.open`)) === true);
  }
  ok('运行期间无 JS 异常', (await ev('(window.__errors||[]).length===0')) === true, JSON.stringify(await ev('window.__errors||[]')));

  console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`);
  ws.close(); srv.kill(); chrome.kill();
  if (fail) process.exit(1);
}
main().catch(e => { console.error(e); srv.kill(); chrome.kill(); process.exit(1); });
