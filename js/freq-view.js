/* freq-view.js —— V1.19 图形化频率展示（纯函数 / 无 DOM / 无副作用）
 * 设计目标：把求解结果里的频率按「宽度即数值」可视化，并支持点击下钻到花色组合。
 * 颜色沿用现有策略热力图口径：弃牌灰蓝、跟注蓝、加注红（红=进攻，与 A 股涨色同源）。 */
import { RANKS, SUITS, SUIT_SYM } from './cards.js?v=1.41.0';

export const FREQ_COLORS = {
  fold:  { solid: '#6b7787', soft: '#e8ecf3', fg: '#5a6678', letter: 'F', name: '弃牌' },
  call:  { solid: '#3b5bdb', soft: '#cfe0fb', fg: '#1c4ea8', letter: 'C', name: '跟注' },
  raise: { solid: '#d92b2b', soft: '#f6d4d4', fg: '#b3261e', letter: 'R', name: '加注' }
};

const escv = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = v => (Number(v) * 100).toFixed(1) + '%';
const clamp01 = v => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0; };

/** 动作类型归到三条主色：FOLD→弃，CALL/CHECK→跟，BET/RAISE/ALLIN→加 */
export function actionKind(a) {
  const t = String((a && a.type) || '').toUpperCase();
  if (t === 'FOLD') return 'fold';
  if (t === 'CALL' || t === 'CHECK') return 'call';
  return 'raise';
}

/** 动作数组 → 频率展示项。focus 存在时附带「你的手牌」条件频率。 */
export function freqItems(actions, focus) {
  return (actions || []).map((a, i) => {
    const f = focus && focus.strategy && focus.strategy[i];
    return {
      i, type: a.type, label: a.label || a.type, sizeBB: a.sizeBB, ev: a.ev,
      kind: actionKind(a), freq: clamp01(a.freq),
      focusFreq: f ? clamp01(f.freq) : null
    };
  });
}

/** 手牌类别索引 → 该类别全部合法的花色组合（去掉被公共牌/已知牌阻挡的）。
 * 索引约定与 cards.js::comboClassIndices 一致：i===j 对子，i>j 同花，i<j 非同花。 */
export function comboCodesForClass(i, j, blocked = []) {
  const block = new Set((blocked || []).filter(Boolean).map(x => String(x).slice(0, 3)));
  const out = [], hi = RANKS[i], lo = RANKS[j];
  const add = (a, b) => { if (!block.has(a) && !block.has(b)) out.push(a + b); };
  if (i === j) {
    for (let s1 = 0; s1 < 4; s1++) for (let s2 = s1 + 1; s2 < 4; s2++) add(hi + SUITS[s1], hi + SUITS[s2]);
  } else if (i > j) {
    for (let s = 0; s < 4; s++) add(hi + SUITS[s], lo + SUITS[s]);
  } else {
    for (let s1 = 0; s1 < 4; s1++) for (let s2 = 0; s2 < 4; s2++) if (s1 !== s2) add(lo + SUITS[s1], hi + SUITS[s2]);
  }
  return out;
}
/** 组合码归一：忽略两张牌的先后顺序，便于与 focus.cards 比对 */
export function comboKey(code) { return String(code || '').match(/[2-9TJQKA][cdhs]/g)?.sort().join('') || ''; }
function comboLabel(code) {
  return String(code || '').replace(/([2-9TJQKA])([cdhs])/g, (_, r, s) => r + SUIT_SYM[s]);
}

/** V1.31 取出「可用的 13×13 手牌类别策略网格」；取不到返回 null。
 * 背景：翻前（无公共牌）求解器不构造 strategyHeatFor，heatmap.strategy.hero 是空数组；
 * 该对象里的 hero/gto 也可能因节点缺失退回 {hero:[],villain:[]}。
 * 旧代码只用 `!strat` 判空，空数组是真值 → 后续 strat[i][j] 抛 TypeError（用户可见「运行时错误」）。 */
export function strategyGrid(r, useGto) {
  const sm = r && r.heatmap && r.heatmap.strategy;
  if (!sm) return null;
  const g = useGto && sm.gto ? sm.gto : sm.hero;
  if (!Array.isArray(g) || g.length !== 13) return null;
  if (!g.every(row => Array.isArray(row) && row.length === 13)) return null;
  return g;
}

/** 动作项 → 三路频率（弃 / 跟 / 加） */
export function threeWay(items) {
  const o = { fold: 0, call: 0, raise: 0 };
  (items || []).forEach(it => { o[it.kind] += it.freq; });
  return o;
}
function threeWayFromCell(cell) {
  return { fold: clamp01(cell && cell.fold), call: clamp01(cell && cell.call), raise: clamp01(cell && cell.raise) };
}

/* ---------- 频率条（宽度 = 数值） ---------- */
function barSegments(parts, opts = {}) {
  const small = opts.small ? ' fd-bar-sm' : '';
  return `<div class="fd-bar${small}">` + parts.map(p => {
    const w = Math.max(0, Math.min(100, p.freq * 100));
    const c = FREQ_COLORS[p.kind];
    const showText = w >= (opts.small ? 22 : 13);
    return `<div class="fd-seg" style="width:${w.toFixed(2)}%;background:${c.solid}" title="${escv(p.label)} ${pct(p.freq)}">${showText ? `<span>${escv(p.label)}</span><b>${pct(p.freq)}</b>` : ''}</div>`;
  }).join('') + '</div>';
}

function barLegend(parts) {
  return `<div class="fd-bar-legend">` + parts.map(p => `<span><i style="background:${FREQ_COLORS[p.kind].solid}"></i>${escv(p.label)} <b>${pct(p.freq)}</b></span>`).join('') + '</div>';
}

function miniBar(three) {
  return `<div class="fd-mini">` + ['fold', 'call', 'raise'].map(k =>
    `<i style="width:${(three[k] * 100).toFixed(2)}%;background:${FREQ_COLORS[k].solid}" title="${FREQ_COLORS[k].name} ${pct(three[k])}"></i>`).join('') + '</div>';
}

function scopeBlock(label, items, hint, clickable = true) {
  const valid = items.filter(x => x.freq > 0);
  const ranked = valid.slice().sort((a, b) => b.freq - a.freq);
  const hi = ranked[0], lo = ranked[ranked.length - 1];
  const tiles = items.map(it => {
    const c = FREQ_COLORS[it.kind];
    const badge = hi && it === hi ? '<em class="ft-badge hi">最高</em>' : (lo && it === lo && it !== hi ? '<em class="ft-badge lo">最低</em>' : '');
    const tip = clickable
      ? `${escv(it.label)}：${pct(it.freq)}｜点击查看使用该动作的手牌类别`
      : `${escv(it.label)}：${pct(it.freq)}｜翻前近似解不提供手牌类别拆解`;
    // V1.31：网格不可用时渲染为静态块（不带 data-act），避免点出运行时错误
    const tag = clickable ? 'button' : 'div';
    const attrs = clickable ? `data-act="freqAction" data-v="${it.kind}"` : 'aria-disabled="true"';
    return `<${tag} class="freq-tile${clickable ? '' : ' is-static'}" ${attrs} data-kind="${it.kind}" style="--tile:${c.solid}" title="${tip}">
      <span class="ft-label">${escv(it.label)}</span><b class="ft-pct">${pct(it.freq)}</b>${badge}</${tag}>`;
  }).join('');
  const gap = hi && lo ? ((hi.freq - lo.freq) * 100).toFixed(1) : '0.0';
  return `<div class="freq-scope"><b>${escv(label)}</b><div class="freq-tiles">${tiles}</div></div>
    ${barSegments(ranked.map(it => ({ kind: it.kind, label: it.label, freq: it.freq })))}
    <div class="freq-summary">${hint ? escv(hint) + ' · ' : ''}最高 <b>${hi ? escv(hi.label) + ' ' + pct(hi.freq) : '—'}</b>${lo && lo !== hi ? ` · 最低非零 <b>${escv(lo.label)} ${pct(lo.freq)}</b> · 高低差 <b>${gap}pp</b>` : ''}</div>`;
}

/** 结果页顶部：全范围 / 你的手牌 两行频率总览
 * opts.clickable=false 时色块不可下钻（翻前无 13×13 手牌类别网格），并给出原因说明。 */
export function freqOverviewHtml(itemsRange, focusItems, opts = {}) {
  if (!itemsRange || !itemsRange.length) return '';
  const clickable = opts.clickable !== false;
  const scopes = [scopeBlock('全范围', itemsRange, '宽度=频率', clickable)];
  if (focusItems && focusItems.length) {
    scopes.push(scopeBlock('你的手牌', focusItems.map(it => ({ ...it, freq: it.focusFreq == null ? it.freq : it.focusFreq })), '手牌级条件频率', clickable));
  }
  const hint = clickable
    ? '色块宽度 = 频率 · 红=加注 / 蓝=跟注 / 灰=弃牌 · 点击色块或热力格看花色分布'
    : '色块宽度 = 频率 · 红=加注 / 蓝=跟注 / 灰=弃牌';
  const note = clickable ? '' : '<div class="freq-note">翻前是「范围对范围」的近似解，只给出各动作在牌力档位上的占比，没有 13×13 手牌类别网格 —— 所以这里的色块不能点开看花色组合。翻后（翻牌 / 转牌 / 河牌）的结果页可以点击下钻。</div>';
  return `<div class="freq-panel"><div class="freq-hd"><b>动作频率分布</b><span class="tiny muted">${hint}</span></div>${scopes.join('<div class="freq-divider"></div>')}${note}</div>`;
}

/* ---------- 点击下钻：手牌类别 → 花色组合 ---------- */
/** 点击 13×13 热力格后的详情：主频率条 + 每个花色组合的小频率条
 * V1.34：焦点格（你的手牌所在格）的主条、GTO 基线、花色条统一用**单牌级**条件频率，
 * 与频率表 / 热力图焦点格同源；非焦点格仍用类别桶级平均。此前主条恒取桶级，出现
 * 「热力图 67% 弃牌、频率表 67%，弹窗主条却写 50%/100% 跟注」的自相矛盾。 */
export function freqCellHtml(opts = {}) {
  const {
    label = '', cell, gtoCell, items, combos = [], focusCode = '', mode = 'gto', note = '',
    focusFreq = null, gtoFocusFreq = null, isFocus = false, comboStrategies = null
  } = opts;
  const single = isFocus && focusFreq ? focusFreq : null;
  const three = single || threeWayFromCell(cell);
  const topKind = ['fold', 'call', 'raise'].reduce((a, k) => (three[k] > three[a] ? k : a), 'fold');
  const main = FREQ_COLORS[topKind] || FREQ_COLORS.fold;
  const scope = single ? '你的手牌 · 单牌条件频率（与下方频率表一致）' : `同类别组合平均（${cell && cell.n ? cell.n : 0} 个组合）`;
  const pure = single ? Math.max(three.fold, three.call, three.raise) >= 0.9 : !!(cell && cell.mix === false);
  const parts = [['fold', '弃牌', three.fold], ['call', '跟注', three.call], ['raise', '加注', three.raise]].map(([kind, label2, freq]) => ({ kind, label: label2, freq }));
  // GTO 基线同样随口径切换：焦点格用 gtoFocus 的单牌频率，非焦点格用桶级 gtoCell
  const gtoThree = gtoCell ? (single && gtoFocusFreq ? gtoFocusFreq : threeWayFromCell(gtoCell)) : null;
  const gtoParts = gtoThree ? [['fold', '弃牌', gtoThree.fold], ['call', '跟注', gtoThree.call], ['raise', '加注', gtoThree.raise]].map(([kind, label2, freq]) => ({ kind, label: label2, freq })) : null;
  const focusKey = comboKey(focusCode);
  const bucketThree = threeWayFromCell(cell);
  /* V1.34：焦点花色条此前取 threeWay(items)，而 items.freq 是**全范围**频率，
   * 于是出现「同格其它花色 67/33、自己那张 34/40/26」的倒挂。
   * 统一改取 focusFreq 字段（手牌级条件频率），无该字段才回落到桶级。 */
  const focusThreeFromItems = items && items.length ? items.reduce((o, it) => {
    const k = it.kind;
    if (k === 'fold' || k === 'call' || k === 'raise') o[k] += clamp01(it.focusFreq == null ? it.freq : it.focusFreq);
    return o;
  }, { fold: 0, call: 0, raise: 0 }) : null;
  const comboCards = combos.map(code => {
    const key = comboKey(code);
    const comboIsFocus = focusKey && key === focusKey;
    /* V1.39：优先用逐组合重算结果。只有没有该组合（旧结果 / 翻前 / 被阻挡）时才回退桶级平均。 */
    const perCombo = comboStrategies && comboStrategies[key] ? comboStrategies[key] : null;
    /* V1.34 兼容：焦点格里只要某组合没有逐组合结果，就仍按焦点手牌级频率显示，
     * 避免旧结果回退到桶级 100% 跟注造成倒挂；有逐组合结果时按各自组合显示。 */
    const t = (single && (comboIsFocus || !perCombo)) ? three : (perCombo
      ? { fold: clamp01(perCombo.fold), call: clamp01(perCombo.call), raise: clamp01(perCombo.raise) }
      : (comboIsFocus && focusThreeFromItems ? focusThreeFromItems : bucketThree));
    const detail = perCombo && Array.isArray(perCombo.actions)
      ? perCombo.actions.map(a => `${escv(a.label || a.type)} ${pct(a.freq)}`).join('｜')
      : '';
    return `<div class="fd-combo${comboIsFocus ? ' is-focus' : ''}${perCombo ? ' is-solved' : ''}" title="${escv(detail || '该组合沿用类别桶级平均')}">
      <div class="fd-combo-hd"><span class="fd-cards">${comboLabel(code)}</span>${comboIsFocus ? '<em class="fd-tag">你的手牌</em>' : ''}</div>
      ${miniBar(t)}
      <div class="fd-combo-vals"><span>弃 ${pct(t.fold)}</span><span>跟 ${pct(t.call)}</span><span>加 ${pct(t.raise)}</span></div>
    </div>`;
  }).join('') || '<div class="empty tiny">该类别的花色组合均被公共牌阻挡</div>';
  const defaultNote = single
    ? '这一格是你的手牌所在的类别格：上方主条与「你的手牌」花色条按单牌级条件频率统计，与下方频率表完全一致；每个花色组合都按它在这张牌面上的实际成牌、阻挡与对手响应单独重算。'
    : (comboStrategies
      ? '每个花色组合都按它在这张牌面上的实际成牌、阻挡与对手响应单独重算；悬停可看该组合的逐动作频率。被公共牌阻挡的组合不会列出。'
      : '该结果没有逐组合数据：同一种手牌类别的不同花色沿用类别桶级平均；被公共牌阻挡的组合不会列出。重新求解后可按花色单独解算。');
  return `<div class="freq-detail">
    <div class="fd-hd"><div><div class="fd-title">${escv(label)} <span class="tiny muted">频率详情</span></div>
      <div class="fd-sub">${escv(mode === 'exploit' ? '剥削路线' : 'GTO 均衡')} · ${escv(scope)} · 主策略 <b style="color:${main.fg}">${escv(main.name)} ${pct(three[topKind])}</b>${pure ? '（纯策略）' : '（混合）'}</div></div>
      <button class="btn sm" data-act="closeModal">关闭</button></div>
    <div class="fd-main"><div class="fd-main-label">动作频率 · ${escv(label)} <span class="tiny muted">${escv(scope)}</span></div>${barSegments(parts)}${barLegend(parts)}</div>
    ${gtoParts ? `<div class="fd-compare"><div class="fd-cmp-row"><b>剥削路线</b>${barSegments(parts, { small: true })}</div><div class="fd-cmp-row"><b>GTO 基线</b>${barSegments(gtoParts, { small: true })}</div></div>` : ''}
    <div class="fd-combos-title">花色组合 <span class="tiny muted">${combos.length} 种 · 蓝框=你的手牌</span></div>
    <div class="fd-combos">${comboCards}</div>
    <div class="fd-note">${escv(note || defaultNote)}</div>
  </div>`;
}

/** 点击频率色块后的详情：按该动作频率排序的手牌类别清单，可继续点进花色详情 */
export function freqActionHtml(opts = {}) {
  const { kind = 'raise', rows = [], title = '' } = opts;
  const c = FREQ_COLORS[kind] || FREQ_COLORS.raise;
  const list = rows.map(r => `<button class="fd-class-row" data-act="freqCell" data-i="${r.i}" data-j="${r.j}" title="点击查看 ${escv(r.label)} 的花色组合频率">
      <span class="fd-class-name">${escv(r.label)}</span>${miniBar(threeWayFromCell(r.cell))}
      <b>${pct(r.freq)}</b></button>`).join('') || '<div class="empty tiny">该动作在当前策略中没有手牌类别使用</div>';
  return `<div class="freq-detail">
    <div class="fd-hd"><div><div class="fd-title"><span style="color:${c.fg}">${escv(c.name)}</span> <span class="tiny muted">手牌类别分布</span></div>
      <div class="fd-sub">${escv(title)} · 按该动作频率从高到低 · 共 ${rows.length} 类</div></div>
      <button class="btn sm" data-act="closeModal">关闭</button></div>
    <div class="fd-class-list">${list}</div>
    <div class="fd-note">点击任一手牌类别，查看它的完整花色组合与三路频率。</div>
  </div>`;
}
