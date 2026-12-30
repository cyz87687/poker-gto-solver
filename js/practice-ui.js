/* practice-ui.js —— GTO 练习界面渲染（纯 HTML 生成，无 DOM 副作用）
 * 视觉语言对齐参考图：关卡地图（掌握度 / 训练价值 / 错题本 / 解锁）、
 * 深色牌桌作答、即时对错反馈、每个选择对应的 13×13 手牌范围。
 */
import { RANKS, SUIT_SYM, SUITS, classLabel, isRed } from './cards.js?v=1.43.0';
import { LESSONS, LESSON_GROUPS, masteryOf, isLessonUnlocked, isLessonPassed, optionRange, PASS_TARGET } from './practice.js?v=1.43.0';

const escv = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = v => (Number(v) * 100).toFixed(0) + '%';
const pct1 = v => (Number(v) * 100).toFixed(1) + '%';

const TONE = {
  fold: { solid: '#6b7787', name: '弃牌范围', desc: '选择「弃牌」时对应的手牌类别与频率' },
  call: { solid: '#3b5bdb', name: '继续 / 跟注范围', desc: '选择「跟注 / 过牌」时对应的手牌类别与频率' },
  raise: { solid: '#d92b2b', name: '加注 / 下注范围', desc: '选择「加注 / 下注」时对应的手牌类别与频率' }
};

function cardHtml(code) {
  const s = String(code || '');
  const r = s[0], suit = s[1];
  const sym = SUIT_SYM[SUITS.indexOf(suit)] || suit;
  const red = isRed((SUITS.indexOf(suit)) * 13 + RANKS.indexOf(r));
  return `<span class="pr-card ${red ? 'red' : ''}">${escv(r)}<small>${escv(sym)}</small></span>`;
}

/** 13×13 选项范围热力图：颜色深浅 = 该动作频率；黄框 = 当前手牌类别 */
export function practiceRangeGridHtml(range, focusLabel, toneKey) {
  const tone = TONE[toneKey] || TONE.raise;
  const base = toneKey === 'fold' ? [244, 246, 249] : toneKey === 'call' ? [235, 241, 255] : [255, 238, 238];
  // V1.43：十六进制色值必须按两位一组解析；旧版 \\d+ 对 #d92b2b 只截出 ["92","2"] 导致 NaN 背景
  const hex = tone.solid.replace('#', '');
  const solid = [0, 2, 4].map(k => parseInt(hex.slice(k, k + 2), 16));
  let html = `<div class="pr-range-grid">`;
  html += '<div class="pr-hdr"></div>';
  for (let j = 12; j >= 0; j--) html += `<div class="pr-hdr">${RANKS[j]}</div>`;
  for (let i = 12; i >= 0; i--) {
    html += `<div class="pr-hdr">${RANKS[i]}</div>`;
    for (let j = 12; j >= 0; j--) {
      const v = (range.matrix && range.matrix[i] && range.matrix[i][j]) || 0;
      const label = classLabel(i, j);
      const focus = label === focusLabel;
      const rgb = v > 0 ? base.map((b, k) => Math.round(b + (solid[k] - b) * v)) : [241, 243, 247];
      const light = v > 0.52;
      html += `<div class="pr-cell${focus ? ' is-focus' : ''}${v > 0 ? '' : ' is-empty'}"
        style="background:rgb(${rgb.join(',')});color:${light ? '#fff' : '#243044'}"
        title="${escv(label)} · ${tone.name} ${pct1(v)}">${escv(label)}</div>`;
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
  return `<div class="page-head"><div><h1>GTO 练习</h1><p class="sub">像做题一样练翻前 3bet 与翻后 3bet 底池 · 每关随机发牌，答完即判对错并展示范围</p></div>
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
  <div class="pr-note">通关规则：每个场景累计答对（含可接受混合）<b>${PASS_TARGET} 道题</b>才算通过并解锁下一关；每道题的牌谱随机生成，翻后牌面由本仓库求解器实时求解。混合策略下与最高频动作差 ≤2pp 的选择判为「可接受混合」。</div>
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

/** 简约牌桌（对齐参考图：深色台面 + 座位 + 底池 + 手牌 + 公共牌 + 行动摘要） */
function practiceTableHtml(q) {
  const h = q.hand;
  const heroPos = h.positions.hero, villPos = h.positions.villain;
  const last = (h.actions || []).slice(-4).map(a => {
    const noun = { FOLD: '弃牌', CHECK: '过牌', CALL: '跟注', BET: '下注', RAISE_TO: '加注至', ALLIN: '全下' }[a.type] || a.type;
    return `${a.actor} ${noun}${a.amountBB != null ? ' ' + Number(a.amountBB).toFixed(1) : ''}`;
  }).join(' · ');
  const pot = q.meta && q.meta.pot != null ? q.meta.pot : null;
  return `<div class="pr-table">
    <div class="pr-table-top"><span>${h.tableSize}max · 100bb · 常规桌</span><span>底池 <b>${pot == null ? '—' : Number(pot).toFixed(1) + ' BB'}</b></span></div>
    <div class="pr-felt">
      <div class="pr-seat pr-seat-villain"><span>${escv(villPos)} · 对手</span><b>100 BB</b></div>
      <div class="pr-board">${q.board.length ? q.board.map(cardHtml).join('') : '<span class="pr-preflop">翻前 · 发牌阶段</span>'}</div>
      <div class="pr-seat pr-seat-hero"><span>${escv(heroPos)} · Hero</span><b>100 BB</b></div>
    </div>
    <div class="pr-hero-cards">${q.heroCards.map(cardHtml).join('')}<span class="pr-hand-cls">${escv(q.handLabel)}</span></div>
    <div class="pr-action-log">${escv(last || '无人行动')}</div>
  </div>`;
}

/** 答题页 */
export function practiceDrillHtml(state, ui, q, grade) {
  if (!q) return `<div class="card"><h2>题目不可用</h2><p class="small muted">请返回课程地图重新选择关卡。</p><button class="btn" data-act="pr_map">返回地图</button></div>`;
  const m = masteryOf(state, q.lessonId);
  const ranges = q.options.map((_, i) => optionRange(q, i));
  const activeIdx = (ui.rangeIdx != null && ranges[ui.rangeIdx]) ? ui.rangeIdx : (grade ? grade.bestIndices[0] : 0);
  const shownRange = ranges[activeIdx];
  const activeTone = q.options[activeIdx].freqKey;
  const freqOf = i => (grade ? grade.freqs[i] : null);

  const verdict = grade ? ({
    correct: { cls: 'ok', icon: '✓', text: '正确' },
    mixed: { cls: 'mix', icon: '◐', text: '可接受混合' },
    wrong: { cls: 'bad', icon: '✕', text: '错误' }
  }[grade.status]) : null;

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
    <div class="pr-range-hd"><div><h2>不同选择代表的范围</h2><p class="small muted">${escv(TONE[activeTone].desc)} · 黄框为本题手牌 ${escv(q.handLabel)}</p></div></div>
    <div class="pr-tabs">${rangeTabs}</div>
    <div class="pr-range-body">
      <div class="pr-grid-wrap">${practiceRangeGridHtml(shownRange, q.handLabel, activeTone)}</div>
      <div class="pr-range-info">
        <div class="pr-stat"><span>等效组合数</span><b>${shownRange.effCombos}</b></div>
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
  </div>` : `<div class="pr-tip">提示：先自己判断，再点选动作。答题后会给出对错、GTO 频率与每个选择对应的手牌范围。</div>`}`;
}

/** 错题本 */
export function practiceMistakesHtml(state) {
  const list = state.mistakes || [];
  return `<div class="page-head"><div><h1>错题本</h1><p class="sub">仅记录判为「错误」的题目；答对或混合可接受后自动移出</p></div>
    <button class="btn sm ghost" data-act="pr_map">← 返回地图</button></div>
  ${list.length ? `<div class="pr-mistake-list">${list.map(x => {
    const l = LESSONS.find(z => z.id === x.lessonId);
    const seq = Number(String(x.qid || '').split('#')[1]) || 0;
    const names = Array.isArray(x.optionLabels) && x.optionLabels.length ? x.optionLabels : [];
    const nameOf = i => names[i] || ({ 0: '弃牌 / 过牌', 1: '跟注 / 加注', 2: '加注' }[i] || String(i));
    const corr = (x.correct || []).map(nameOf).join(' 或 ');
    const seedAttr = x.seed != null ? ` data-seed="${escv(x.seed)}"` : '';
    const boardTxt = (x.board || []).length ? ` · 牌面 ${x.board.join(' ')}` : '';
    return `<button class="pr-mistake" data-act="pr_replay" data-lesson="${escv(x.lessonId)}" data-seq="${seq}"${seedAttr}>
      <div class="pr-mk-top"><b>${escv(l ? l.title : x.lessonTitle)}</b><span class="tiny muted">${x.seed != null ? '随机题' : '第 ' + (seq + 1) + ' 题'}</span></div>
      <div class="pr-mk-cards">${(x.heroCards || []).map(cardHtml).join('')} <span class="pr-hand-cls">${escv(x.handLabel)}</span></div>
      <div class="pr-mk-txt">你的选择：<b class="pr-wrong">${escv(nameOf(x.chosen))}</b> · 应选：<b>${escv(corr)}</b>${escv(boardTxt)}</div>
      <div class="pr-mk-go">重做本题 →</div>
    </button>`;
  }).join('')}</div>` : '<div class="card"><p class="small muted">暂无错题。去课程地图开始练习吧。</p></div>'}`;
}
