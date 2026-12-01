/* cloud-sync.js —— 云端同步（WorkBuddy Cloud Service / supabase-js 兼容数据面）
 *
 * 目标：统计面板数据（对局 sessions + 手牌 hands + 标签 tags）存在云端，
 *      手机与网页读到同一份数据。
 *
 * 设计要点（数据保护优先，与 V1.x「不删数据」硬约束一致）：
 *  1. 本地 IndexedDB 是工作副本，云端是跨设备共享真源；同步只做「按 updatedAt 取新」的合并，
 *     绝不用一端的数据整体覆盖另一端。
 *  2. 删除不硬删：本地删掉的记录在云端写 deleted=true 墓碑；云端墓碑带回本地时只移除本地副本。
 *  3. 前端绝不手传 owner_id —— 由 DEFAULT auth.uid() 填充，RLS 强制 owner-only。
 *  4. publishableKey 强制精确 Origin 匹配：域名不在白名单时直接降级本地模式并明确提示，不发请求。
 *  5. 离线/未登录时全部功能照常（本地模式），云端只是同步层。
 */
import { state, commit } from './db.js?v=1.31.0';

/* publicConfig —— 来自 workbuddy_cloud_service action=activate 的返回值；
   若应用重建导致 endpoint/key 变化，需同步更新此处（并重新发布以对齐 Origin）。 */
export const CLOUD_CONFIG = {
  endpoint: 'https://poker-gto-review-74633.app.workbuddy.host',
  oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
  publishableKey: 'wbpk_bI4MPWgzoIo5ahBlTfhLVC_h5w2TlePK1EF3Ocatmz4eNjENAXz55fP',
  allowedOrigin: 'https://poker-gto-review-74633.app.workbuddy.host'
};

const META_KEY = 'poker_cloud_sync_state_v1';
/* V1.24：jobs 纳入同步范围。
   此前只同步 sessions/hands，导致手牌同步到云端后点开会显示「求解任务不存在或已被清理」——
   app.js 的 renderResult(id) 与 libOpen 都依赖 state().jobs。 */
const TABLES = {
  sessions: { table: 'poker_sessions', idCol: 'id' },
  hands: { table: 'poker_hands', idCol: 'id' },
  jobs: { table: 'poker_jobs', idCol: 'id' }
};
/* 台账种子导入标记（V1.24）：云端 meta 表里的一个 key，导入过一次即写入，标记在云端 → 全设备生效 */
const SEED_MARKER_KEY = 'ledger_seed_v1';

export const cloudState = {
  sdkReady: false,     // 云端 SDK 是否加载成功
  originOk: false,     // 当前域名是否在白名单（publishableKey 精确 Origin 匹配）
  available: false,    // 可用 = SDK 就绪 && Origin 匹配
  loggedIn: false,
  user: null,
  busy: false,
  lastSyncAt: null,
  lastError: '',
  lastSummary: null
};

let client = null;
let pushTimer = null;
let onDataChanged = null;

/* ---------------- 本地同步元数据（不进 IndexedDB，避免污染已录数据） ---------------- */
function readSyncMeta() {
  const empty = { seen: { sessions: {}, hands: {}, jobs: {} }, localUpdated: { tags: null, prefs: null } };
  try {
    const raw = localStorage.getItem(META_KEY);
    const o = raw ? JSON.parse(raw) : null;
    if (!o || typeof o !== 'object') return empty;
    return {
      seen: {
        sessions: (o.seen && o.seen.sessions) || {},
        hands: (o.seen && o.seen.hands) || {},
        jobs: (o.seen && o.seen.jobs) || {}
      },
      localUpdated: {
        tags: (o.localUpdated && o.localUpdated.tags) || null,
        prefs: (o.localUpdated && o.localUpdated.prefs) || null
      }
    };
  } catch (e) { return empty; }
}
function writeSyncMeta(meta) {
  try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) { /* 配额不足时忽略 */ }
}

/* ---------------- SDK ---------------- */
function sdkGlobal() {
  return (typeof window !== 'undefined' && window.WorkBuddyCloud) ? window.WorkBuddyCloud : null;
}
function waitForSdk(ms = 8000) {
  return new Promise(resolve => {
    const t0 = Date.now();
    const tick = () => {
      const g = sdkGlobal();
      if (g) return resolve(g);
      if (Date.now() - t0 > ms) return resolve(null);
      setTimeout(tick, 120);
    };
    tick();
  });
}

/* ---------------- 初始化 + 登录态恢复 ---------------- */
export async function initCloudSync(opts = {}) {
  onDataChanged = opts.onDataChanged || null;
  try {
    cloudState.originOk = (typeof location !== 'undefined') && location.origin === CLOUD_CONFIG.allowedOrigin;
  } catch (e) { cloudState.originOk = false; }

  // 域名不在白名单：密钥按 Origin 精确授权，发请求必被拒 —— 直接降级本地模式，不等待 SDK
  if (!cloudState.originOk) {
    const here = typeof location !== 'undefined' ? location.origin : '(未知域名)';
    cloudState.lastError = `当前域名 ${here} 不在云端白名单，云端同步不可用；请使用云端版域名 ${CLOUD_CONFIG.allowedOrigin}`;
    cloudState.sdkReady = !!sdkGlobal();
    return cloudState;
  }

  const g = await waitForSdk(opts.sdkTimeoutMs || 8000);
  cloudState.sdkReady = !!g;
  if (!g) {
    cloudState.lastError = '云端 SDK 未加载（离线或 CDN 不可达），当前为本地模式';
    return cloudState;
  }
  client = g.createWorkBuddyCloud({
    endpoint: CLOUD_CONFIG.endpoint,
    oauthRelayBaseUrl: CLOUD_CONFIG.oauthRelayBaseUrl,
    publishableKey: CLOUD_CONFIG.publishableKey
  });
  cloudState.available = true;

  try {
    const url = new URL(location.href);
    const hasCallback = url.searchParams.has('code') || url.searchParams.has('error');
    if (hasCallback) {
      const provider = url.searchParams.get('provider');
      if (provider === 'workbuddy' && typeof client.auth.handleWorkBuddyCallback === 'function') {
        const { data, error } = await client.auth.handleWorkBuddyCallback();
        if (error) {
          cloudState.lastError = error.message || '登录失败';
        } else if (data) {
          for (const k of ['code', 'state', 'provider']) url.searchParams.delete(k);
          history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
          cloudState.loggedIn = true;
          cloudState.user = data.user || null;
        }
      } else {
        cloudState.lastError = '授权回调缺少有效的登录方式，请重新登录。';
      }
    } else {
      const { data, error } = await client.auth.getSession();
      if (!error && data) {
        cloudState.loggedIn = true;
        cloudState.user = data.user || null;
      }
    }
  } catch (e) {
    cloudState.lastError = e && e.message ? e.message : String(e);
  }
  return cloudState;
}

/* ---------------- 登录 / 登出 ---------------- */
export async function cloudSignIn() {
  if (!client) return { error: cloudState.lastError || '云端 SDK 未就绪（当前为本地模式）' };
  try {
    const back = new URL(location.href);
    back.pathname = '/';
    back.hash = '';
    for (const k of ['code', 'state', 'provider']) back.searchParams.delete(k);
    const { data, error } = await client.auth.signInWithOAuth({ provider: 'workbuddy', redirectTo: back.toString() });
    if (error) return { error: error.message || '登录失败' };
    if (!data || !data.url) return { error: '未取得授权地址' };
    location.assign(data.url);
    return { ok: true };
  } catch (e) {
    return { error: e && e.message ? e.message : String(e) };
  }
}
export async function cloudSignOut() {
  if (!client) return { error: '云端 SDK 未就绪' };
  const { error } = await client.auth.signOut();
  cloudState.loggedIn = false;
  cloudState.user = null;
  cloudState.lastSyncAt = null;
  cloudState.lastSummary = null;
  return { error: error ? (error.message || '登出失败') : null };
}

/* ---------------- 数据面读写 ---------------- */
async function fetchCloudRows(table, idCol) {
  const { data, error } = await client.database.from(table).select(`${idCol}, payload, deleted, updated_at`);
  if (error) throw new Error(error.message || '云端读取失败');
  return Array.isArray(data) ? data : [];
}
async function writeCloudRow(table, id, row) {
  const payload = { payload: row.payload || {}, deleted: !!row.deleted, updated_at: row.updated_at };
  const upd = await client.database.from(table).update(payload).eq('id', id).select();
  if (!upd.error && Array.isArray(upd.data) && upd.data.length) return { ok: true };
  if (upd.error && upd.error.code !== '23505') return { ok: false, error: upd.error.message };
  const ins = await client.database.from(table).insert({ id, ...payload }).select();
  if (!ins.error) return { ok: true };
  if (ins.error.code === '23505') {
    const retry = await client.database.from(table).update(payload).eq('id', id).select();
    if (!retry.error && Array.isArray(retry.data) && retry.data.length) return { ok: true };
  }
  return { ok: false, error: ins.error.message || '写入失败' };
}
function tsOf(v) { const t = Date.parse(v || ''); return Number.isFinite(t) ? t : 0; }
function localStamp(rec) {
  return rec.updatedAt || rec.createdAt || new Date().toISOString();
}

/* ---------------- 单表合并（拉 + 推 + 墓碑） ----------------
 * planTableMerge 是纯函数：只根据「本地列表 / 云端行 / 已见过快照」算出动作计划，不碰网络与数据库。
 * 便于单元测试，也便于保证「取新不覆盖」的语义稳定。
 */
export function planTableMerge(kind, localList, cloudRows, seen) {
  const { idCol } = TABLES[kind];
  const cloudMap = new Map(cloudRows.map(r => [r[idCol], r]));
  const localMap = new Map(localList.map(r => [r.id, r]));
  const actions = [];
  const summary = { pulled: 0, pushed: 0, removed: 0, tombstoned: 0 };

  // 1) 云端有、本地没有 → 拉取；若是本地此前删掉的（seen 里见过）→ 写墓碑
  for (const [id, row] of cloudMap) {
    if (localMap.has(id)) continue;
    if (seen[id]) {
      actions.push({ op: 'tombstone', id, payload: {}, updated_at: new Date().toISOString() });
      summary.tombstoned++;
      continue;
    }
    if (row.deleted) continue;
    const payload = row.payload || {};
    if (!payload.id) payload.id = id;
    actions.push({ op: 'pull', id, payload, updated_at: row.updated_at });
    summary.pulled++;
  }

  // 2) 本地有 → 比对 updatedAt 取新
  for (const [id, rec] of localMap) {
    const row = cloudMap.get(id);
    const lts = localStamp(rec);
    if (!row) {
      actions.push({ op: 'push', id, payload: rec, updated_at: lts });
      summary.pushed++;
      continue;
    }
    const cts = tsOf(row.updated_at);
    const ltsMs = tsOf(lts);
    if (row.deleted) {
      if (cts >= ltsMs) {
        actions.push({ op: 'remove', id, payload: null, updated_at: row.updated_at });
        summary.removed++;
      } else {
        actions.push({ op: 'push', id, payload: rec, updated_at: lts });
        summary.pushed++;
      }
      continue;
    }
    if (ltsMs > cts) {
      actions.push({ op: 'push', id, payload: rec, updated_at: lts });
      summary.pushed++;
    } else {
      const payload = row.payload || {};
      if (!payload.id) payload.id = id;
      actions.push({ op: 'pull', id, payload, updated_at: row.updated_at });
      summary.pulled++;
    }
  }
  return { actions, summary };
}

/** 按计划落地本地：云端版本覆盖 / 补充本地，云端墓碑移除本地 */
export function applyMergePlan(localList, plan) {
  const byId = new Map(localList.map(r => [r.id, r]));
  for (const a of plan.actions) {
    if (a.op === 'pull') byId.set(a.id, a.payload);
    else if (a.op === 'remove') byId.delete(a.id);
  }
  return [...byId.values()];
}

async function syncTable(kind, localList) {
  const { table, idCol } = TABLES[kind];
  const rows = await fetchCloudRows(table, idCol);
  const meta = readSyncMeta();
  const seen = meta.seen[kind];

  const plan = planTableMerge(kind, localList, rows, seen);
  const errors = [];
  for (const a of plan.actions) {
    if (a.op === 'pull' || a.op === 'remove') continue;
    const r = await writeCloudRow(table, a.id, { payload: a.payload, deleted: a.op === 'tombstone', updated_at: a.updated_at });
    if (!r.ok) errors.push(`${a.id}: ${r.error}`);
  }

  for (const id of rows.map(r => r[idCol])) seen[id] = true;
  for (const rec of localList) seen[rec.id] = true;
  writeSyncMeta(meta);

  const items = applyMergePlan(localList, plan);
  return { items, ...plan.summary, errors };
}

/* ---------------- 元数据（标签 / 偏好） ---------------- */
/** 纯函数：按 localUpdated 时间戳决定「拉云端」还是「推本地」 */
export function planMetaMerge(localTags, localPrefs, metaRows, localUpdated) {
  const map = new Map(metaRows.map(r => [r.key, r]));
  const actions = [];
  const summary = { pushed: 0, pulled: 0 };
  const now = new Date().toISOString();

  const tagsRow = map.get('tags');
  if (!tagsRow) {
    actions.push({ op: 'push', key: 'tags', payload: localTags, updated_at: now });
    summary.pushed++;
  } else if (!localUpdated.tags || tsOf(tagsRow.updated_at) > tsOf(localUpdated.tags)) {
    if (Array.isArray(tagsRow.payload)) {
      actions.push({ op: 'pull', key: 'tags', payload: tagsRow.payload, updated_at: tagsRow.updated_at });
      summary.pulled++;
    }
  }

  const prefsRow = map.get('prefs');
  if (!prefsRow) {
    actions.push({ op: 'push', key: 'prefs', payload: localPrefs, updated_at: now });
    summary.pushed++;
  } else if (!localUpdated.prefs || tsOf(prefsRow.updated_at) > tsOf(localUpdated.prefs)) {
    const p = prefsRow.payload && typeof prefsRow.payload === 'object' ? prefsRow.payload : null;
    if (p && p.currency) {
      actions.push({ op: 'pull', key: 'prefs', payload: p, updated_at: prefsRow.updated_at });
      summary.pulled++;
    }
  }
  return { actions, summary };
}

async function syncMeta() {
  const rows = await fetchCloudRows('poker_meta', 'key');
  const meta = readSyncMeta();
  const localTags = state().tags.slice();
  const localPrefs = { currency: state().settings?.currency || '¥' };
  const plan = planMetaMerge(localTags, localPrefs, rows, meta.localUpdated);
  const out = { tags: null, prefs: null, pushed: 0, pulled: 0, errors: [] };

  for (const a of plan.actions) {
    if (a.op === 'pull') {
      if (a.key === 'tags') out.tags = a.payload; else out.prefs = a.payload;
      meta.localUpdated[a.key] = a.updated_at;
      out.pulled++;
      continue;
    }
    const payload = { payload: a.payload, updated_at: a.updated_at };
    let r = await client.database.from('poker_meta').insert({ key: a.key, ...payload }).select();
    if (r.error && r.error.code === '23505') {
      r = await client.database.from('poker_meta').update(payload).eq('key', a.key).select();
    }
    if (!r.error) {
      meta.localUpdated[a.key] = a.updated_at;
      out.pushed++;
    } else {
      out.errors.push(`${a.key}: ${r.error.message}`);
    }
  }
  writeSyncMeta(meta);
  return out;
}

/* ---------------- 台账种子导入（V1.24） ----------------
 * 背景：老大此前在本地版（https://cyz87687.github.io）浏览器 IndexedDB 里手工录的台账，
 *      与云端是两个 origin，云端拿不到。这批数据封装成 js/ledger-seed.js，
 *      云端版首次登录时用「登录者自己的会话」推上云端。
 *
 * 为什么不用硬编码 owner_id：owner_id 由服务端 auth.uid() 填充，前端不传。
 *      这样不管是谁登录，数据都落在该账号名下 —— 不存在「写错 owner 导致 RLS 看不见」的风险。
 *
 * 保护（与「不删数据」硬约束一致）：
 *  1. 只有「云端该账号尚无对局」且「云端无 ledger_seed_v1 标记」时才导入 —— 一次性。
 *  2. 导入后立刻在云端 meta 写标记；之后任何一端删除数据都不会被种子复活。
 *  3. 云端已有对局（用户自己在云端录过）→ 一律不导入，不混入旧台账。
 */
export function planSeedImport(cloudSessionRows, hasMarker) {
  if (hasMarker) return { skip: 'already-imported' };
  if (Array.isArray(cloudSessionRows) && cloudSessionRows.length) return { skip: 'cloud-not-empty' };
  return { skip: null };
}

/* V1.31.0：台账种子 = 本地数据，必须先无条件落地到本地，让数据「立刻可见」。
 * 旧版把种子注入绑在 OAuth 登录成功后，一旦授权回调没落地 session，台账就永远不出现。
 * 现在拆成两步：
 *   ① ensureLocalSeed() —— 启动时无条件把种子灌入本地（仅当本地三表全空且无本地标记），
 *      不依赖登录 / 云端 / 域名白名单；数据立刻可见。
 *   ② maybeImportLedgerSeed() —— 登录成功后把「本地已有的种子」推上云端，owner_id 由
 *      服务端按登录者 auth.uid() 自动填，绝不用内置管理员 uid（RLS 会隔离，写了也看不到）。
 */
/* 纯判定：是否注入本地种子。抽出来便于单测，且与 DOM 解耦。
 * marker 存在 → 跳过（避免重复注入 / 用户清空后复活）；
 * 本地三表任一非空 → 跳过（绝不覆盖老大已录数据）。 */
export function planLocalSeed(localState, marker) {
  if (marker) return { apply: false, skip: 'already-applied' };
  const s = localState || {};
  if ((s.sessions && s.sessions.length) || (s.hands && s.hands.length) || (s.jobs && s.jobs.length)) {
    return { apply: false, skip: 'local-not-empty' };
  }
  return { apply: true, skip: null };
}

export async function ensureLocalSeed() {
  const KEY = 'poker_ledger_seed_local_v1';
  try {
    const decision = planLocalSeed(state(), localStorage.getItem(KEY));
    if (!decision.apply) {
      if (decision.skip === 'local-not-empty') localStorage.setItem(KEY, 'skipped-nonempty');
      return { skipped: decision.skip };
    }
    // 动态导入种子模块（276KB），仅在本地为空时加载，不影响正常用户的首屏
    let seed;
    try { seed = (await import('./ledger-seed.js?v=1.31.0')).LEDGER_SEED; }
    catch (e) { return { skipped: 'seed-unavailable', error: e && e.message ? e.message : String(e) }; }
    if (!seed || !Array.isArray(seed.sessions) || !seed.sessions.length) return { skipped: 'seed-empty' };
    commit(st => {
      st.sessions = seed.sessions.slice();
      st.hands = seed.hands.slice();
      st.jobs = seed.jobs.slice();
      st.tags = Array.from(new Set([...(st.tags || []), ...(seed.tags || [])]));
      if (seed.settings && seed.settings.currency) st.settings.currency = seed.settings.currency;
    });
    localStorage.setItem(KEY, 'applied');
    return { imported: true, counts: { sessions: seed.sessions.length, hands: seed.hands.length, jobs: seed.jobs.length } };
  } catch (e) {
    return { skipped: 'error', error: e && e.message ? e.message : String(e) };
  }
}

async function maybeImportLedgerSeed() {
  if (!cloudState.available || !cloudState.loggedIn) return { skipped: 'not-ready' };

  let metaRows = [], sesRows = [];
  try {
    metaRows = await fetchCloudRows('poker_meta', 'key');
    sesRows = await fetchCloudRows('poker_sessions', 'id');
  } catch (e) {
    return { skipped: 'cloud-read-failed', error: e && e.message ? e.message : String(e) };
  }

  const hasMarker = metaRows.some(r => r.key === SEED_MARKER_KEY && !r.deleted);
  const plan = planSeedImport(sesRows, hasMarker);
  if (plan.skip) return { skipped: plan.skip };

  // 推的是「本地已有」的台账（ensureLocalSeed 已在启动时注入），而非重新 import 静态种子
  const s = state();
  const lists = { sessions: s.sessions, hands: s.hands, jobs: s.jobs };
  const counts = { sessions: 0, hands: 0, jobs: 0 };
  const errors = [];
  const pushAll = async (table, list, bucket) => {
    for (const rec of (list || [])) {
      if (!rec || !rec.id) continue;
      const r = await writeCloudRow(table, rec.id, { payload: rec, deleted: false, updated_at: localStamp(rec) });
      if (r.ok) counts[bucket]++;
      else errors.push(`${table}/${rec.id}: ${r.error}`);
    }
  };
  await pushAll('poker_sessions', lists.sessions, 'sessions');
  await pushAll('poker_hands', lists.hands, 'hands');
  await pushAll('poker_jobs', lists.jobs, 'jobs');

  // 写云端标记：一次性开关，全设备共享
  const now = new Date().toISOString();
  const mk = { payload: { at: now, source: 'local-indexeddb', counts }, updated_at: now };
  let mr = await client.database.from('poker_meta').insert({ key: SEED_MARKER_KEY, ...mk }).select();
  if (mr.error && mr.error.code === '23505') {
    mr = await client.database.from('poker_meta').update(mk).eq('key', SEED_MARKER_KEY).select();
  }
  if (mr.error) errors.push(`meta/${SEED_MARKER_KEY}: ${mr.error.message}`);

  return { imported: true, counts, errors };
}

/* ---------------- 对外主入口 ---------------- */
export async function syncNow(opts = {}) {
  if (!cloudState.available) return { error: cloudState.lastError || '云端同步不可用（当前域名或 SDK 未就绪）' };
  if (!cloudState.loggedIn) return { error: '尚未登录 WorkBuddy 账号' };
  if (cloudState.busy) return { error: '同步进行中，请稍候' };

  cloudState.busy = true;
  cloudState.lastError = '';
  try {
    const { data: session, error: sErr } = await client.auth.getSession();
    if (sErr || !session) {
      cloudState.loggedIn = false;
      cloudState.user = null;
      return { error: '登录状态已失效，请重新登录' };
    }
    cloudState.user = session.user || null;

    const seedRes = await maybeImportLedgerSeed();

    const ses = await syncTable('sessions', state().sessions);
    const han = await syncTable('hands', state().hands);
    const job = await syncTable('jobs', state().jobs);
    const met = await syncMeta();

    commit(s => {
      s.sessions = ses.items;
      s.hands = han.items;
      // jobs 不在此处截断：db.js 的 40 条上限是「新建任务时」的存储约束，
      // 同步层必须忠实反映云端，否则两台设备看到的任务数会不一致。
      s.jobs = job.items;
      if (met.tags && Array.isArray(met.tags)) s.tags = met.tags;
      if (met.prefs && met.prefs.currency) s.settings.currency = met.prefs.currency;
    });

    const summary = {
      at: new Date().toISOString(),
      sessions: ses, hands: han, jobs: job, meta: met, seed: seedRes,
      changed: ses.pulled + ses.pushed + ses.removed + han.pulled + han.pushed + han.removed
        + job.pulled + job.pushed + job.removed + met.pushed + met.pulled
    };
    cloudState.lastSyncAt = summary.at;
    cloudState.lastSummary = summary;
    const errs = [...(ses.errors || []), ...(han.errors || []), ...(job.errors || []), ...(met.errors || []), ...(seedRes.errors || [])];
    if (errs.length) cloudState.lastError = `部分记录同步失败：${errs.slice(0, 3).join('；')}`;

    if (summary.changed > 0 && onDataChanged) {
      try { onDataChanged(summary); } catch (e) { /* 渲染失败不影响同步结果 */ }
    }
    return { ok: true, summary };
  } catch (e) {
    cloudState.lastError = e && e.message ? e.message : String(e);
    return { error: cloudState.lastError };
  } finally {
    cloudState.busy = false;
  }
}

/* ---------------- V1.25：显式「同步到云端」按钮（先上传 → 后拉取 → 刷新） ----------------
 * 与 syncNow 的区别：syncNow 是单次合并（内部已含 push + pull，供自动同步使用）；
 * syncToCloud 把「上传本地」与「拉取云端并刷新」拆成两个显式阶段，供用户手动触发，
 * 确保本地数据先完整上云，再把云端最新（含他端更新）拉回本地并刷新页面展示。
 *
 * 数据保护（与「不删数据」硬约束一致）：
 *  · 阶段1 只执行 push / tombstone，且 push 仍走 planTableMerge 的「按 updatedAt 取新」——
 *    云端较新的记录不会被本地旧数据覆盖；本地删除以墓碑形式写入，云端不硬删。
 *  · 阶段2 复用 syncTable / syncMeta 的合并落地，云端墓碑才移除本地副本。
 *  · 全程前端不传 owner_id，RLS 仍 owner-only。
 */
/** 纯函数：上传阶段只生成 push / tombstone 动作；便于单测验证「不覆盖云端较新数据、不拉取」。 */
export function planUploadPhase(kind, localList, cloudRows, seen) {
  const { actions } = planTableMerge(kind, localList, cloudRows, seen);
  return actions.filter(a => a.op === 'push' || a.op === 'tombstone');
}

export async function syncToCloud(opts = {}) {
  if (!cloudState.available) return { error: cloudState.lastError || '云端同步不可用（当前域名或 SDK 未就绪）' };
  if (!cloudState.loggedIn) return { error: '尚未登录 WorkBuddy 账号' };
  if (cloudState.busy) return { error: '同步进行中，请稍候' };

  cloudState.busy = true;
  cloudState.lastError = '';
  try {
    const { data: session, error: sErr } = await client.auth.getSession();
    if (sErr || !session) {
      cloudState.loggedIn = false;
      cloudState.user = null;
      return { error: '登录状态已失效，请重新登录' };
    }
    cloudState.user = session.user || null;

    /* ---- 阶段 1：上传本地 → 云端（只 push / tombstone，不落地 pull） ---- */
    const uploaded = { sessions: 0, hands: 0, jobs: 0, errors: [] };
    for (const kind of ['sessions', 'hands', 'jobs']) {
      const { table, idCol } = TABLES[kind];
      const localList = (state()[kind] || []).slice();
      try {
        const rows = await fetchCloudRows(table, idCol);
        const meta = readSyncMeta();
        const actions = planUploadPhase(kind, localList, rows, meta.seen[kind]);
        for (const a of actions) {
          const r = await writeCloudRow(table, a.id, {
            payload: a.payload, deleted: a.op === 'tombstone', updated_at: a.updated_at
          });
          if (r.ok) uploaded[kind]++; else uploaded.errors.push(`${kind}/${a.id}: ${r.error}`);
        }
      } catch (e) {
        uploaded.errors.push(`${kind}: ${e && e.message ? e.message : String(e)}`);
      }
    }

    /* ---- 阶段 2：从云端拉取最新 → 落地本地（含他端更新与墓碑）---- */
    const ses = await syncTable('sessions', state().sessions);
    const han = await syncTable('hands', state().hands);
    const job = await syncTable('jobs', state().jobs);
    const met = await syncMeta();

    commit(s => {
      s.sessions = ses.items;
      s.hands = han.items;
      s.jobs = job.items;
      if (met.tags && Array.isArray(met.tags)) s.tags = met.tags;
      if (met.prefs && met.prefs.currency) s.settings.currency = met.prefs.currency;
    });

    const summary = {
      at: new Date().toISOString(), mode: 'upload-then-pull',
      uploaded,
      sessions: ses, hands: han, jobs: job, meta: met,
      changed: ses.pulled + ses.pushed + ses.removed + han.pulled + han.pushed + han.removed
        + job.pulled + job.pushed + job.removed + met.pushed + met.pulled
    };
    cloudState.lastSyncAt = summary.at;
    cloudState.lastSummary = summary;
    const errs = [...uploaded.errors, ...(ses.errors || []), ...(han.errors || []), ...(job.errors || []), ...(met.errors || [])];
    if (errs.length) cloudState.lastError = `部分记录同步失败：${errs.slice(0, 3).join('；')}`;

    /* ---- 阶段 3：刷新页面展示（本地数据和 UI 均已是云端最新）---- */
    if (opts.silent !== true && onDataChanged) {
      try { onDataChanged(summary); } catch (e) { /* 渲染失败不影响同步结果 */ }
    }
    return { ok: true, summary };
  } catch (e) {
    cloudState.lastError = e && e.message ? e.message : String(e);
    return { error: cloudState.lastError };
  } finally {
    cloudState.busy = false;
  }
}

/** 数据变更后延迟推送（防抖），避免连续操作打爆云端 */
export function scheduleCloudPush(delay = 1500) {
  if (!cloudState.available || !cloudState.loggedIn) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { pushTimer = null; syncNow({ silent: true }); }, delay);
}

/** 供 UI 展示的状态快照 */
export function cloudStatus() {
  return {
    ...cloudState,
    name: cloudState.user && cloudState.user.name ? cloudState.user.name : '',
    origin: typeof location !== 'undefined' ? location.origin : '',
    allowedOrigin: CLOUD_CONFIG.allowedOrigin
  };
}

/** 清理「已见过」快照 —— 用于「清理全部本地数据」等场景：
 *  清空后下一轮同步不会把云端记录误判为「本地已删除」而写墓碑，云端数据保持原样。 */
export function resetCloudSyncSeen() {
  const meta = readSyncMeta();
  meta.seen = { sessions: {}, hands: {}, jobs: {} };
  writeSyncMeta(meta);
}
