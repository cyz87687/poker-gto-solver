/* practice-ui.js —— GTO 练习界面渲染（纯 HTML 生成，无 DOM 副作用）
 * 视觉语言对齐参考图：关卡地图（掌握度 / 训练价值 / 错题本 / 解锁）、
 * 深色牌桌作答、即时对错反馈、每个选择对应的 13×13 手牌范围。
 */
import { RANKS, SUIT_SYM, SUITS, classLabel, isRed } from './cards.js?v=1.44.4';
import { LESSONS, LESSON_GROUPS, masteryOf, isLessonUnlocked, isLessonPassed, optionRange, unifiedRangeChart, PASS_TARGET } from './practice.js?v=1.44.4';
import { classCombos } from './preflop-ranges.js?v=1.44.4';

const escv = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = v => (Number(v) * 100).toFixed(0) + '%';
const pct1 = v => (Number(v) * 100).toFixed(1) + '%';

/* V1.44.1：与参考图配色对齐 —— 红=加注 / 绿=跟注 / 灰=弃牌
 * （旧版跟注为蓝色 #3b5bdb，与用户提供的 GTO 范围图视觉不一致） */
const TONE = {
  fold: { solid: '#6b7787', name: '弃牌范围', desc: '选择「弃牌」时对应的手牌类别与频率' },
  call: { solid: '#1f9d55', name: '继续 / 跟注范围', desc: '选择「跟注 / 过牌」时对应的手牌类别与频率' },
  raise: { solid: '#d92b2b', name: '加注 / 下注范围', desc: '选择「加注 / 下注」时对应的手牌类别与频率' }
};

function cardHtml(code) {
  const s = String(code || '');
  const r = s[0], suit = s[1];
  /* V1.44 修正：SUIT_SYM 在 cards.js 里是**对象** {c:'♣',d:'♦',h:'♥',s:'♠'}，不是数组。
   * 旧实现 SUIT_SYM[SUITS.indexOf(suit)] 用数字下标取值恒为 undefined，回退到 `|| suit`
   * → 全站练习页牌面渲染成字母（Q<small>c</small>），没有任何 ♠♥♦♣ 符号。 */
  const sym = SUIT_SYM[suit] || suit;
  const red = isRed((SUITS.indexOf(suit)) * 13 + RANKS.indexOf(r));
  return `<span class="pr-card ${red ? 'red' : ''}">${escv(r)}<small>${escv(sym)}</small></span>`;
}

/** V1.44.3：三路合并 13×13 范围表 —— 弃/跟/加 在同一张表里。
 *  每格背景由三段**硬边色带**组成，带宽 = 对应动作频率（绝不用颜色深浅表示频率）：
 *    左上红=加注 → 中间绿=跟注 → 右下灰=弃牌
 *  不在 Hero 翻前范围的类别用浅灰斜纹（与「弃牌」严格区分）；黄框 = 本题手牌。
 *  highlightKind 仅用细描边标出当前选中动作频率 >0 的格，不改变底色占比。 */
export function practiceUnifiedGridHtml(u, focusLabel, highlightKind) {
  const C = { raise: TONE.raise.solid, call: TONE.call.solid, fold: TONE.fold.solid };
  let html = `<div class="pr-range-grid" data-hl="${escv(highlightKind || '')}">`;
  html += '<div class="pr-hdr"></div>';
  for (let j = 12; j >= 0; j--) html += `<div class="pr-hdr">${RANKS[j]}</div>`;
  for (let i = 12; i >= 0; i--) {
    html += `<div class="pr-hdr">${RANKS[i]}</div>`;
    for (let j = 12; j >= 0; j--) {
      const label = classLabel(i, j);
      const c = u.grid[i][j];
      const focus = label === focusLabel;
      if (!c) {
        html += `<div class="pr-cell is-out${focus ? ' is-focus' : ''}" title="${escv(label)} · 无该类别策略数据"><span class="pr-cell-label">${escv(label)}</span></div>`;
        continue;
      }
      /* 细描边标出「该动作 ≥50%」的格，仅作选中动作的视觉定位，不改变底色占比 */
      const hl = highlightKind && c[highlightKind] >= 0.5;
      if (!c.inRange) {
        html += `<div class="pr-cell is-out${focus ? ' is-focus' : ''}"
          title="${escv(label)} · 不在本题 Hero 翻前范围（未进入该决策节点）"><span class="pr-cell-label">${escv(label)}</span></div>`;
      } else {
        const rEnd = Math.max(0, Math.min(100, c.raise * 100));
        const cEnd = Math.min(100, rEnd + Math.max(0, Math.min(100 - rEnd, c.call * 100)));
        const bg = `linear-gradient(135deg,${C.raise} 0% ${rEnd.toFixed(1)}%,${C.call} ${rEnd.toFixed(1)}% ${cEnd.toFixed(1)}%,${C.fold} ${cEnd.toFixed(1)}% 100%)`;
        const tip = `${label} · 加注 ${pct(c.raise)} / 跟注 ${pct(c.call)} / 弃牌 ${pct(c.fold)}`;
        html += `<div class="pr-cell${focus ? ' is-focus' : ''}${hl ? ' is-hl' : ''}"
          style="background:${bg}" title="${escv(tip)}"><span class="pr-cell-label">${escv(label)}</span></div>`;
      }
    }
  }
  return html + '</div>';
}

/** 通关进度条：5 格，每格 4 道通过题（累计 20 道即通关） */
function masteryBar(m) {
  const filled = Math.min(5, Math.floor(Math.max(0, m.correct || 0) / (PASS_TARGET / 5)));
  return `<div class="pr-bar">${[0, 1, 2, 3, 4].map(k => `<i class="${k < filled ? 'on' : ''}"></i>`).join('')}</div>`;
}

/** 课程地图 */
export function practiceMapHtml(state) {
  const total = LESSONS.reduce((a, l) => { const m = masteryOf(state, l.id); return { correct: a.correct + m.correct, total: a.total + m.total }; }, { correct: 0, total: 0 });
  const overall = total.total ? Math.round(total.correct / total.total * 100) : null;
  const passed = LESSONS.filter(l => isLessonPassed(state, l.id)).length;
  const mistakes = (state.mistakes || []).length;
  const groups = LESSON_GROUPS.map(g => {
    const items = LESSONS.map((l, idx) => ({ l, idx })).filter(x => x.l.group === g);
    if (!items.length) return '';
    return `<h3 class="pr-group-title">${escv(g)} <span class="tiny muted">${items.length} 关</span></h3>
      <div class="pr-lesson-list">${items.map(({ l, idx }) => {
        const m = masteryOf(state, l.id);
        const unlocked = isLessonUnlocked(state, idx);
        const wrong = (state.mistakes || []).filter(x => x.lessonId === l.id).length;
        return `<button class="pr-lesson-card${unlocked ? '' : ' is-locked'}" data-act="pr_open" data-id="${escv(l.id)}" ${unlocked ? '' : 'disabled'}>
          <div class="pr-lc-main">
            <div class="pr-lc-title">${escv(l.title)} ${m.passed ? '<span class="pr-perfect">已通过</span>' : ''}</div>
            <div class="pr-lc-sub">${escv(l.subtitle)}</div>
            <div class="pr-mastery">通关 ${Math.min(m.correct, PASS_TARGET)}/${PASS_TARGET} ${masteryBar(m)} <b>${m.pct == null ? '--' : m.pct + '%'}</b></div>
            <div class="pr-lc-foot"><span>训练价值：<b>${escv(l.weight)}</b></span><span>错题本：<b class="${wrong ? 'pr-wrong' : ''}">${wrong || '0'}</b></span></div>
          </div>
          <div class="pr-lc-side">${unlocked ? '<span class="pr-arrow">›</span>' : '<span class="pr-lock">🔒</span>'}</div>
        </button>`;
      }).join('')}</div>`;
  }).join('');
  return `<div class="page-head"><div><h1>GTO 练习</h1><p class="sub">像做题一样练翻前 3bet 与翻后 3bet 底池 · 每关随机发牌，答对弹出正反馈可选下一题或停留，答错停留看解析</p></div>
    <div class="row" style="gap:6px">
      <button class="btn sm" data-act="pr_mistakes">错题本 ${mistakes ? `<b class="pr-wrong">${mistakes}</b>` : ''}</button>
      <button class="btn sm" data-act="pr_unlock">${state.unlockedAll ? '已解锁全部' : '解锁全部关卡'}</button>
    </div></div>
  <div class="pr-summary">
    <div><span>累计答对</span><b>${total.correct}</b></div>
    <div><span>已通过关卡</span><b>${passed}/${LESSONS.length}</b></div>
    <div><span>错题数</span><b class="${mistakes ? 'pr-wrong' : ''}">${mistakes}</b></div>
    <div><span>总正确率</span><b>${overall == null ? '--' : overall + '%'}</b></div>
  </div>
  <div class="pr-note">通关规则：每个场景累计答对（含可接受混合）<b>${PASS_TARGET} 道题</b>才算通过并解锁下一关；每道题的牌谱随机生成，翻后牌面由本仓库求解器实时求解。混合策略下与最高频动作差 ≤2pp 的选择判为「可接受混合」。答对或可接受混合弹出正反馈，可选「下一题」或「停留看解析」；答错直接停留展示解析与范围。</div>
  ${groups}`;
}

/** 翻后随机牌面求解中的占位 */
export function practiceLoadingHtml(lesson) {
  return `<div class="page-head"><div><h1>${escv(lesson ? lesson.title : 'GTO 练习')}</h1><p class="sub">随机牌面生成中</p></div>
    <button class="btn sm ghost" data-act="pr_map">← 课程地图</button></div>
  <div class="card" style="text-align:center;padding:36px 16px">
    <div style="font-size:22px;font-weight:700;margin-bottom:8px">正在随机发牌并求解 GTO 策略…</div>
    <div class="small muted">本题公共牌、Hero 手牌与下注尺度均随机生成，频率与 EV 由本仓库求解器实时计算</div>
  </div>`;
}

/** 9 人桌环形座位布局（顺时针：UTG→UTG+1→UTG+2→HJ→BTN→BB→SB→CO→LJ） */
const RING_POS = [
  { pos: 'UTG', c: 2, r: 1 }, { pos: 'UTG+1', c: 3, r: 1 }, { pos: 'UTG+2', c: 4, r: 1 },
  { pos: 'LJ', c: 1, r: 2 },                                 { pos: 'HJ', c: 5, r: 2 },
  { pos: 'CO', c: 1, r: 3 },                                 { pos: 'BTN', c: 5, r: 3 },
  { pos: 'SB', c: 2, r: 4 },                                 { pos: 'BB', c: 4, r: 4 }
];
const ACT_NOUN = { FOLD: '弃牌', CHECK: '过牌', CALL: '跟注', BET: '下注', RAISE_TO: '加注至', ALLIN: '全下' };

/** 逐条重放行动，还原桌面一圈每人的本街最近动作、累计投入与剩余后手
 *  口径与 hand.js::deriveState 一致（含盲注、换街清零街内投入、RAISE_TO 为总投入）。 */
function tableSeats(q) {
  const h = q.hand;
  const stackBB = Number(h.stackBB) || 100;
  const sb = Number(h.stakes && h.stakes.sb) || 1;
  const bb = Number(h.stakes && h.stakes.bb) || 2;
  const seats = {};
  for (const { pos } of RING_POS) seats[pos] = { invested: 0, streetInvest: 0, last: '', folded: false };
  if (seats.SB) { seats.SB.invested = sb; seats.SB.streetInvest = sb; seats.SB.last = `盲注 ${sb}`; }
  if (seats.BB) { seats.BB.invested = bb; seats.BB.streetInvest = bb; seats.BB.last = `盲注 ${bb}`; }
  let street = 'PREFLOP', toCall = 1;
  for (const a of (h.actions || [])) {
    if (a.street && a.street !== street) {
      street = a.street; toCall = 0;
      for (const s of Object.values(seats)) { s.streetInvest = 0; s.last = ''; }
    }
    const e = seats[a.actor];
    if (!e) continue;
    const cur = e.streetInvest;
    const amt = a.amountBB == null ? null : Number(a.amountBB);
    let pay = 0;
    if (a.type === 'CALL') pay = amt != null ? amt : toCall;
    else if (a.type === 'BET') pay = amt || 0;
    else if (a.type === 'RAISE_TO') pay = amt != null ? Math.max(0, amt - cur) : toCall;
    else if (a.type === 'ALLIN') pay = amt != null ? Math.max(0, amt - cur) : Math.max(0, toCall);
    pay = Math.max(0, Math.min(pay, stackBB - e.invested));
    e.invested += pay; e.streetInvest += pay;
    e.folded = a.type === 'FOLD';
    e.last = (ACT_NOUN[a.type] || a.type) + (a.amountBB != null ? ' ' + Number(a.amountBB).toFixed(1) : '');
    if (a.type === 'BET' || a.type === 'RAISE_TO' || a.type === 'ALLIN') {
      const highest = Math.max(0, ...Object.values(seats).filter(s => s !== e).map(s => s.streetInvest));
      toCall = Math.max(0, e.streetInvest - highest);
    } else if (a.type === 'CALL') toCall = 0;
  }
  return { seats, stackBB };
}

/** 牌桌（V1.44.1：9 人桌一圈座位 + 底池 + 手牌 + 公共牌 + 行动摘要） */
function practiceTableHtml(q) {
  const h = q.hand;
  const heroPos = h.positions.hero, villPos = h.positions.villain;
  const { seats, stackBB } = tableSeats(q);
  const last = (h.actions || []).slice(-4).map(a =>
    `${a.actor} ${ACT_NOUN[a.type] || a.type}${a.amountBB != null ? ' ' + Number(a.amountBB).toFixed(1) : ''}`
  ).join(' · ');
  const pot = q.meta && q.meta.pot != null ? q.meta.pot : null;
  const seatHtml = ({ pos, c, r }) => {
    const e = seats[pos] || { invested: 0, last: '', folded: false };
    const isHero = pos === heroPos, isVill = pos === villPos;
    const role = isHero ? '<span class="pr-seat-role">Hero</span>' : isVill ? '<span class="pr-seat-role is-vill">对手</span>' : '';
    return `<div class="pr-seat${isHero ? ' is-hero' : isVill ? ' is-villain' : ''}${e.folded ? ' is-folded' : ''}"
      style="grid-column:${c};grid-row:${r}" title="${escv(pos)}${isHero ? ' · Hero' : isVill ? ' · 对手' : ''}｜${escv(e.last || '未行动')}｜投入 ${e.invested.toFixed(1)} BB">
      <div class="pr-seat-top"><b>${escv(pos)}</b>${role}<span class="pr-seat-stack">${(stackBB - e.invested).toFixed(1)}</span></div>
      <div class="pr-seat-act">${escv(e.last || '未行动')}</div>
    </div>`;
  };
  return `<div class="pr-table">
    <div class="pr-table-top"><span>${h.tableSize}max · 100bb · 常规桌 <span class="pr-seat-legend">座位数字 = 剩余后手 BB</span></span><span>底池 <b>${pot == null ? '—' : Number(pot).toFixed(1) + ' BB'}</b></span></div>
    <div class="pr-felt">
      <div class="pr-ring">${RING_POS.map(seatHtml).join('')}
        <div class="pr-ring-center"><div class="pr-board">${q.board.length ? q.board.map(cardHtml).join('') : '<span class="pr-preflop">翻前 · 发牌阶段</span>'}</div></div>
      </div>
    </div>
    <div class="pr-hero-cards">${q.heroCards.map(cardHtml).join('')}<span class="pr-hand-cls">${escv(q.handLabel)}</span></div>
    <div class="pr-action-log">${escv(last || '无人行动')}</div>
  </div>${solverConvergenceHtml(q)}`;
}

/** V1.44（P1-11）：如实标注本题求解的收敛程度。
 *  旧实现完全不展示可剥削度 —— 河牌题在 5 万次迭代下可剥削度 134~182 mbb（目标 <1 mbb），
 *  用户却看到「GTO 主策略」并据此学习。现按分级提示：未收敛 / 近似收敛时明确告知策略仅供参考。 */
function solverConvergenceHtml(q) {
  const s = q && q.meta && q.meta.solver;
  if (!s || s.exploitabilityMbb == null) return '';
  const conv = s.convergence || { level: 'ok', text: '—' };
  const mbb = Number(s.exploitabilityMbb);
  const mbbText = mbb > 0 ? mbb.toFixed(1) : '≈0';
  const target = s.targetMbb != null ? s.targetMbb : 1;
  const hint = conv.level === 'bad'
    ? '本题策略尚未收敛到 GTO 精度，频率与判分仅供参考，请结合范围图理解思路而非记忆具体百分比。'
    : conv.level === 'warn'
      ? '本题为近似收敛（受近似模型精度限制），主策略方向可信，边界手牌的具体频率可能有偏差。'
      : '本题策略已收敛到可用精度。';
  return `<div class="pr-conv is-${conv.level}">
    <b>求解精度：${escv(conv.text)}</b>
    <span>可剥削度 ${escv(mbbText)} mbb/hand（目标 &lt; ${escv(target)}）· 迭代 ${Number(s.iterations || 0).toLocaleString('en-US')} 次 · ${escv(String(s.durationMs || 0))} ms</span>
    <span class="pr-conv-hint">${escv(hint)}</span>
  </div>`;
}

/** 答题页 */
export function practiceDrillHtml(state, ui, q, grade) {
  if (!q) return `<div class="card"><h2>题目不可用</h2><p class="small muted">请返回课程地图重新选择关卡。</p><button class="btn" data-act="pr_map">返回地图</button></div>`;
  const m = masteryOf(state, q.lessonId);
  const ranges = q.options.map((_, i) => optionRange(q, i));
  /* V1.44：grade 可能是 `invalid`（向量缺失 / 全零 / 选项越界），此时 bestIndices 为空数组，
   * 旧实现 `ranges[grade.bestIndices[0]]` = ranges[undefined] = undefined → shownRange 崩、
   * `q.options[undefined].freqKey` 抛 TypeError。统一做下标兜底。 */
  const bestIdx = grade && Array.isArray(grade.bestIndices) && grade.bestIndices.length ? grade.bestIndices[0] : 0;
  const activeIdx = (ui.rangeIdx != null && ranges[ui.rangeIdx]) ? ui.rangeIdx : bestIdx;
  const shownRange = ranges[activeIdx] || ranges[0];
  const freqOf = i => (grade && grade.freqs ? grade.freqs[i] : null);

  const verdict = grade ? ({
    correct: { cls: 'ok', icon: '✓', text: '正确' },
    mixed: { cls: 'mix', icon: '◐', text: '可接受混合' },
    wrong: { cls: 'bad', icon: '✕', text: '错误' },
    invalid: { cls: 'mix', icon: '!', text: '未计分' }
  }[grade.status] || { cls: 'mix', icon: '!', text: '未计分' }) : null;

  const optionCards = q.options.map((opt, i) => {
    const f = freqOf(i);
    const chosen = grade && grade.chosenIndex === i;
    const best = grade && grade.bestIndices.includes(i);
    return `<button class="pr-opt${chosen ? ' is-chosen' : ''}${grade && best ? ' is-best' : ''}" data-act="pr_answer" data-v="${i}" ${grade ? 'disabled' : ''}>
      <span class="pr-opt-label">${escv(opt.label)}</span>
      <span class="pr-opt-freq">${grade ? pct(f) : '点击作答'}</span>
      ${grade ? `<span class="pr-opt-bar"><i style="width:${Math.min(100, (f || 0) * 100).toFixed(1)}%"></i></span>` : ''}
    </button>`;
  }).join('');

  const rangeTabs = q.options.map((opt, i) =>
    `<button class="pr-tab${activeIdx === i ? ' on' : ''}" data-act="pr_range" data-v="${i}">
      <i style="background:${TONE[opt.freqKey].solid}"></i>${escv(opt.label)}
    </button>`).join('');

  const always = shownRange.always.slice(0, 40).map(x => `<span class="pr-chip">${escv(x)}</span>`).join('');
  const mixed = shownRange.mixed.slice(0, 24).map(x => `<span class="pr-chip is-mix">${escv(x.label)} ${pct(x.weight)}</span>`).join('');
  const uni = unifiedRangeChart(q);
  const activeToneKey = (q.options[activeIdx] || q.options[0]).freqKey;
  const rangeThree = (() => {
    const o = { fold: 0, call: 0, raise: 0 };
    for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
      const c = uni.grid[i][j];
      if (!c.inRange) continue;
      const k = classCombos(classLabel(i, j));
      o.fold += c.fold * k; o.call += c.call * k; o.raise += c.raise * k;
    }
    const s = o.fold + o.call + o.raise || 1;
    return { fold: o.fold / s, call: o.call / s, raise: o.raise / s };
  })();

  return `<div class="pr-head-row">
    <button class="btn sm ghost" data-act="pr_map">← 课程地图</button>
    <div class="pr-head-title"><b>${escv(q.lessonTitle)}</b><span class="tiny muted">第 ${(ui.index || 0) + 1} 题 · 本关通过 ${Math.min(m.correct, PASS_TARGET)}/${PASS_TARGET} · 正确率 ${m.pct == null ? '--' : m.pct + '%'}${m.passed ? ' · 已通过' : ''}</span></div>
    <button class="btn sm" data-act="pr_mistakes">错题本</button>
  </div>
  ${practiceTableHtml(q)}
  <div class="card pr-answer-card">
    <div class="pr-q-title">轮到 Hero 行动，你会怎么打？</div>
    <div class="pr-opts">${optionCards}</div>
    ${grade ? `<div class="pr-verdict ${verdict.cls}">
      <div class="pr-v-hd"><b>${verdict.icon} ${verdict.text}</b><span>你的选择：${escv(grade.chosenLabel)}（${pct(grade.chosenFreq)}）</span></div>
      <p>${escv(grade.explanation)}</p>
      ${grade.evLossBB != null ? `<div class="pr-ev">手牌级 EV 损失：<b>${grade.evLossBB.toFixed(2)} BB</b> · 对对手下注范围权益 ${pct1(grade.eqVsVillainRange)}</div>` : ''}
    </div>` : ''}
  </div>
  ${grade ? `<div class="card pr-range-card">
    <div class="pr-range-hd"><div><h2>三路合并范围表</h2><p class="small muted">每格内各色占比 = 该手牌的 GTO 动作频率（红加注 / 绿跟注 / 灰弃牌，色带宽度即频率，无深浅渐变）· 斜纹 = 不在本题 Hero 翻前范围 · 黄框 = 本题手牌 ${escv(q.handLabel)}</p></div></div>
    <div class="pr-legend">
      <span><i style="background:${TONE.raise.solid}"></i>加注</span>
      <span><i style="background:${TONE.call.solid}"></i>跟注</span>
      <span><i style="background:${TONE.fold.solid}"></i>弃牌</span>
      <span><i class="is-out"></i>不在范围</span>
      <span class="pr-legend-note">策略口径：${uni.level === 'combo' ? '逐花色组合手牌级（与频率详情同源）' : '类别级频率表'} · 悬停格可看三路精确百分比 · 细黑框 = 当前选中动作 ≥50% 的格</span>
    </div>
    <div class="pr-tabs"><span class="pr-tabs-lbl">右侧清单按动作查看：</span>${rangeTabs}</div>
    <div class="pr-range-body">
      <div class="pr-grid-wrap">${practiceUnifiedGridHtml(uni, q.handLabel, activeToneKey)}</div>
      <div class="pr-range-info">
        <div class="pr-lbl" style="margin-top:0">本题 Hero 范围三路总频率（按组合加权）</div>
        <div class="pr-three-bar">
          <i style="width:${(rangeThree.raise * 100).toFixed(1)}%;background:${TONE.raise.solid}" title="加注 ${pct(rangeThree.raise)}"></i>
          <i style="width:${(rangeThree.call * 100).toFixed(1)}%;background:${TONE.call.solid}" title="跟注 ${pct(rangeThree.call)}"></i>
          <i style="width:${(rangeThree.fold * 100).toFixed(1)}%;background:${TONE.fold.solid}" title="弃牌 ${pct(rangeThree.fold)}"></i>
        </div>
        <div class="pr-three-legend">加 ${pct(rangeThree.raise)} · 跟 ${pct(rangeThree.call)} · 弃 ${pct(rangeThree.fold)}</div>
        <div class="pr-stat"><span>等效组合数（当前动作）</span><b>${shownRange.effCombos}</b></div>
        <div class="pr-stat"><span>占全范围</span><b>${Number(shownRange.pctFull).toFixed(1)}%</b></div>
        <div class="pr-stat"><span>占进入该节点的 Hero 范围</span><b>${Number(shownRange.pctHeroRange).toFixed(1)}%</b></div>
        <div class="pr-lbl">总是使用该动作（≥90%）</div><div class="pr-chips">${always || '<span class="tiny muted">无</span>'}</div>
        <div class="pr-lbl">混合使用该动作（&lt;90%）</div><div class="pr-chips">${mixed || '<span class="tiny muted">无</span>'}</div>
        <div class="pr-src">来源：${escv(q.source)}</div>
      </div>
    </div>
  </div>
  <div class="row" style="gap:8px;flex-wrap:wrap">
    <button class="btn primary" data-act="pr_next">练习下一手 →</button>
    <button class="btn" data-act="pr_retry">重看本题</button>
    <button class="btn ghost" data-act="pr_map">返回关卡</button>
  </div>` : `<div class="pr-tip">提示：先自己判断，再点选动作。答对或可接受混合会弹出正反馈，可选「下一题」或「停留看解析」；答错会直接停留展示解析、GTO 频率与每个选择对应的手牌范围。</div>`}`;
}

/** V1.44.2：答对 / 可接受混合的正反馈弹窗
 *  由 app.js 的 pr_answer 判分后通过 openModal 弹出，提供「下一题」与「停留看解析」二选一。
 *  错误与未计分不弹窗，直接停留在解析页（保持原有学习路径）。
 */
export function practiceFeedbackHtml(q, grade, state, justPassed) {
  const m = masteryOf(state, q.lessonId);
  const isMixed = grade.status === 'mixed';
  const tone = isMixed ? 'mix' : 'ok';
  const icon = isMixed ? '◐' : '✓';
  const title = isMixed ? '可接受混合' : '回答正确';
  const lead = isMixed
    ? '这个选择虽非最高频，但落在 GTO 可接受的混合区间内，同样是正确的打法。'
    : '这个选择是本题的 GTO 主策略，保持这个判断。';
  const bestNote = grade.bestLabel && grade.bestLabel !== grade.chosenLabel
    ? `<div class="pr-fb-best">本题主策略：<b>${escv(grade.bestLabel)}</b>（${pct1(grade.bestFreq)}）；你的选择与最高频动作差 ≤2pp，判为等价。</div>`
    : '';
  const passNote = justPassed
    ? `<div class="pr-fb-pass">本关已通过（${PASS_TARGET}/${PASS_TARGET}），下一关已解锁</div>`
    : '';
  return `<div class="pr-fb is-${tone}">
    <div class="pr-fb-hd"><span class="pr-fb-icon">${icon}</span><div><h2>${title}</h2><p>${escv(lead)}</p></div></div>
    <div class="pr-fb-stats">
      <div><span>手牌</span><b>${escv(q.handLabel)}</b></div>
      <div><span>你的选择</span><b>${escv(grade.chosenLabel)}</b></div>
      <div><span>GTO 频率</span><b>${pct1(grade.chosenFreq)}</b></div>
    </div>
    ${bestNote}${passNote}
    <div class="pr-fb-prog">本关进度 ${Math.min(m.correct, PASS_TARGET)}/${PASS_TARGET} · 正确率 ${m.pct == null ? '--' : m.pct + '%'}</div>
    <div class="row pr-fb-acts">
      <button class="btn primary" data-act="pr_next">下一题 →</button>
      <button class="btn" data-act="pr_stay">停留看解析</button>
    </div>
  </div>`;
}

/** 解析 qid 尾部 → { random, seed, seq }
 *
 *  V1.44（P2）修正：qid 有两种形态，尾部语义完全不同 ——
 *   · 固定题 `${lessonId}#${idx}`  → idx 是关卡内题号（0,1,2…）
 *   · 随机题 `${lessonId}#r${seed}` → seed 是 32 位无符号种子
 *  旧实现 `Number(String(qid).split('#')[1]) || 0` 把两种尾部一起丢给 Number：
 *  `Number('r777')` = NaN → `|| 0` → **随机题恒得 seq=0**。当错题条目的 `seed` 字段缺失时
 *  （V1.42 的错题记录根本没存 seed，见 git 7b090d6:js/practice.js:562），
 *  app.js 的 `p.replaySeed == null && p.replaySeq != null` 判成固定题 →
 *  点「重做本题」拿到的是 `generateQuestion(lesson, 0)`，**与错题本里记的手牌/牌面完全无关**。
 *
 *  现规则：尾部带 `r` 前缀 = 随机题，seed 从 qid 直接还原（不依赖 seed 字段是否丢失）；
 *  纯数字 = 固定题，seq 从 qid 还原。
 */
export function parseQidTail(qid) {
  const tail = String(qid == null ? '' : qid).split('#')[1];
  if (tail == null || tail === '') return { random: false, seed: null, seq: 0 };
  if (/^r\d+$/.test(tail)) return { random: true, seed: Number(tail.slice(1)) >>> 0, seq: 0 };
  if (/^\d+$/.test(tail)) return { random: false, seed: null, seq: Number(tail) };
  /* 未知形态：按固定题 seq=0 兜底（与旧行为一致），但不再静默把随机题当固定题 */
  return { random: false, seed: null, seq: 0 };
}

/** 错题本 */
export function practiceMistakesHtml(state) {
  const list = state.mistakes || [];
  return `<div class="page-head"><div><h1>错题本</h1><p class="sub">仅记录判为「错误」的题目；答对或混合可接受后自动移出</p></div>
    <button class="btn sm ghost" data-act="pr_map">← 返回地图</button></div>
  ${list.length ? `<div class="pr-mistake-list">${list.map(x => {
    const l = LESSONS.find(z => z.id === x.lessonId);
    /* V1.44：seed 优先取记录字段（兼容旧数据），缺失或非法时从 qid 尾部还原 */
    const t = parseQidTail(x.qid);
    const stored = x.seed != null && x.seed !== '' && Number.isFinite(Number(x.seed)) ? Number(x.seed) : null;
    const seed = stored != null ? stored : t.seed;
    const isRandom = seed != null || t.random;
    const seq = t.seq;
    const names = Array.isArray(x.optionLabels) && x.optionLabels.length ? x.optionLabels : [];
    const nameOf = i => names[i] || ({ 0: '弃牌 / 过牌', 1: '跟注 / 加注', 2: '加注' }[i] || String(i));
    const corr = (x.correct || []).map(nameOf).join(' 或 ');
    /* 随机题只传 data-seed（传 data-seq 会被 app.js 的固定题分支抢走）；固定题只传 data-seq */
    const replayAttr = isRandom
      ? ` data-seed="${escv(seed)}"`
      : ` data-seq="${seq}"`;
    const boardTxt = (x.board || []).length ? ` · 牌面 ${x.board.join(' ')}` : '';
    return `<button class="pr-mistake" data-act="pr_replay" data-lesson="${escv(x.lessonId)}"${replayAttr}>
      <div class="pr-mk-top"><b>${escv(l ? l.title : x.lessonTitle)}</b><span class="tiny muted">${isRandom ? '随机题' : '第 ' + (seq + 1) + ' 题'}</span></div>
      <div class="pr-mk-cards">${(x.heroCards || []).map(cardHtml).join('')} <span class="pr-hand-cls">${escv(x.handLabel)}</span></div>
      <div class="pr-mk-txt">你的选择：<b class="pr-wrong">${escv(nameOf(x.chosen))}</b> · 应选：<b>${escv(corr)}</b>${escv(boardTxt)}</div>
      <div class="pr-mk-go">重做本题 →</div>
    </button>`;
  }).join('')}</div>` : '<div class="card"><p class="small muted">暂无错题。去课程地图开始练习吧。</p></div>'}`;
}
