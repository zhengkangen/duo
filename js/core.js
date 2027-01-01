'use strict';
/* 小A 核心：加密、本地库、GitHub 同步、发送队列、状态计算。界面在 app.js。
   数据：每次改动 = duo-data 里一个加密小文件 events/YYYY/MM/DD/<时间>-<设备>-<随机>.json；
   手机每几秒看一眼仓库最新提交，有变化就用 compare 接口拿新增的文件。 */

// ---------- 小工具 ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const b64e = u8 => { let s = ''; const a = new Uint8Array(u8); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const u8url = s => b64d(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4));
const rand = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = pw => pw.toLowerCase().replace(/[\s\-—_·.]/g, '');
const stamp = (t = Date.now()) => new Date(t).toISOString().replace(/[:.]/g, '-');

// ---------- 北京时间 ----------
const BJ_OFF = 8 * 3600e3;
const bj = (t = Date.now()) => { const d = new Date(t + BJ_OFF); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), hh: d.getUTCHours(), mm: d.getUTCMinutes(), wd: d.getUTCDay() }; };
const p2 = n => String(n).padStart(2, '0');
const ds = (y, m, d) => `${y}-${p2(m)}-${p2(d)}`;
const today = (t) => { const x = bj(t); return ds(x.y, x.m, x.d); };
const dayNum = s => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5);
const fromNum = n => { const d = new Date(n * 864e5); return ds(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); };
const addDays = (s, k) => fromNum(dayNum(s) + k);
const weekday = s => new Date(dayNum(s) * 864e5).getUTCDay();
const bjTime = (dateStr, hhmm = '09:00') => Date.UTC(+dateStr.slice(0, 4), +dateStr.slice(5, 7) - 1, +dateStr.slice(8, 10), +hhmm.slice(0, 2), +hhmm.slice(3, 5)) - BJ_OFF;
const WD = '日一二三四五六';
const dateLabel = s => `${+s.slice(5, 7)}月${+s.slice(8, 10)}日`;
const ago = t => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return '刚刚'; if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
  if (today(t) === today()) return `${Math.floor(s / 3600)} 小时前`;
  if (today(t) === addDays(today(), -1)) return '昨天';
  return dateLabel(today(t));
};
const clock = t => { const x = bj(t); return `${p2(x.hh)}:${p2(x.mm)}`; };
const whenLabel = t => today(t) === today() ? `今天 ${clock(t)}` : today(t) === addDays(today(), -1) ? `昨天 ${clock(t)}` : dateLabel(today(t));
const inDays = n => n === 0 ? '今天' : n === 1 ? '明天' : `${n} 天后`;

// ---------- 本地库（IndexedDB） ----------
const DB = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('duo', 1);
    r.onupgradeneeded = () => { for (const s of ['kv', 'events', 'blobs', 'outbox']) r.result.createObjectStore(s); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const run = async (store, mode, fn) => { const db = await open(); return new Promise((res, rej) => {
    const tx = db.transaction(store, mode), req = fn(tx.objectStore(store));
    tx.oncomplete = () => res(req && req.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); }); };
  return {
    get: (s, k) => run(s, 'readonly', o => o.get(k)), put: (s, k, v) => run(s, 'readwrite', o => o.put(v, k)),
    del: (s, k) => run(s, 'readwrite', o => o.delete(k)), all: s => run(s, 'readonly', o => o.getAll()),
    keys: s => run(s, 'readonly', o => o.getAllKeys()), clear: s => run(s, 'readwrite', o => o.clear()),
  };
})();

// ---------- 加密 ----------
const Crypto = {
  async pbkdf2(pw, salt, iter) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: typeof salt === 'string' ? b64d(salt) : salt, iterations: iter, hash: 'SHA-256' }, base, 256));
  },
  async hmac(raw, label) {
    const k = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(label)));
  },
  async encBytes(raw, u8) {
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']), iv = crypto.getRandomValues(new Uint8Array(12));
    return { iv: b64e(iv), ct: b64e(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, u8))) };
  },
  async decBytes(raw, box) {
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(box.iv) }, key, b64d(box.ct)));
  },
  enc: async (raw, obj) => Crypto.encBytes(raw, new TextEncoder().encode(JSON.stringify(obj))),
  dec: async (raw, box) => JSON.parse(new TextDecoder().decode(await Crypto.decBytes(raw, box))),
};

// ---------- 设置（localStorage） ----------
const STORE = 'duo1';
let S = null;
const saveS = () => localStorage.setItem(STORE, JSON.stringify(S));
function loadS() {
  try { S = JSON.parse(localStorage.getItem(STORE)); } catch (e) { S = null; }
  if (!S) {   // 从第 0 步测试页搬过来：同一个网址，同一份存储，不用重新输密码
    try { const o = JSON.parse(localStorage.getItem('duo0')); if (o && o.token) S = { token: o.token, repo: o.repo, vapid: o.vapid, dk: o.dk, dev: o.dev, name: o.name, migrated: true }; } catch (e) {}
    if (S) saveS();
  }
  return S;
}
let dataKey = null, privKey = null;
async function initKeys() {
  dataKey = b64d(S.dk);
  await DB.put('kv', 'dk', S.dk);   // 推送解密要用（service worker 读不到 localStorage）
  const pk = await DB.get('kv', 'pk'); privKey = pk ? b64d(pk) : null;
}

// ---------- GitHub ----------
const GH = {
  url: p => `https://api.github.com/repos/${S.repo}/${p}`,
  hdr: extra => Object.assign({ Authorization: 'Bearer ' + S.token, Accept: 'application/vnd.github+json' }, extra || {}),
  async get(p, extra) { return fetch(GH.url(p), { headers: GH.hdr(extra), cache: 'no-store' }); },
  async raw(path, ref) {
    const r = await GH.get(`contents/${path}${ref ? '?ref=' + ref : ''}`, { Accept: 'application/vnd.github.raw+json' });
    if (!r.ok) { const e = new Error('读取 ' + r.status); e.status = r.status; throw e; }
    return JSON.parse(await r.text());
  },
  async put(path, body, sha) {
    return fetch(GH.url(`contents/${path}`), { method: 'PUT', headers: GH.hdr({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ message: path.split('/').slice(0, 2).join('/'), content: b64e(new TextEncoder().encode(body)), ...(sha ? { sha } : {}) }) });
  },
  async sha(path) { const r = await GH.get(`contents/${path}`); return r.ok ? (await r.json()).sha : null; },
};

// ---------- 网络状态 ----------
const Net = { state: 'ok', msg: '', lastSync: 0, listeners: [] };
function setNet(state, msg) { if (Net.state !== state || Net.msg !== msg) { Net.state = state; Net.msg = msg || ''; Net.listeners.forEach(f => f()); } }

// ---------- 发送队列：先存本地，按顺序发；撞车（409）就等一下重发 ----------
const Outbox = {
  busy: false, count: 0,
  async add(path, obj, mode = 'create') {
    await DB.put('outbox', `${Date.now()}-${rand(4)}`, { path, body: JSON.stringify(obj), mode });
    Outbox.count = (await DB.keys('outbox')).length; Outbox.flush();
  },
  async flush() {
    if (Outbox.busy || !S) return; Outbox.busy = true;
    try {
      const ids = (await DB.keys('outbox')).sort();
      for (const id of ids) {
        const it = await DB.get('outbox', id); if (!it) continue;
        let done = false;
        for (let k = 1; k <= 6 && !done; k++) {
          const sha = it.mode === 'replace' ? await GH.sha(it.path) : undefined;
          const r = await GH.put(it.path, it.body, sha);
          if (r.ok) done = true;
          else if (r.status === 422 && it.mode === 'create') done = true;   // 文件已经在了（上次其实发成功了）
          else if (r.status === 409 || r.status === 422 || r.status >= 500) await sleep(700 * k + Math.random() * 800);
          else { setNet('bad', `写入失败 ${r.status}`); return; }
        }
        if (!done) { setNet('bad', '仓库忙，稍后重试'); return; }
        await DB.del('outbox', id);
      }
      setNet('ok');
    } catch (e) { setNet('offline', '网络不通，改动会在联网后自动发出'); }
    finally { Outbox.busy = false; Outbox.count = (await DB.keys('outbox')).length; Net.listeners.forEach(f => f()); }
  },
};

// ---------- 事件 ----------
const EV_RE = /^events\/\d{4}\/\d{2}\/\d{2}\/([^/]+)\.json$/;
let EVENTS = new Map();   // 事件名 → 事件（解不开的别人的悄悄记存 {skip:true}）
async function loadEvents() { EVENTS = new Map(); const ks = await DB.keys('events'), vs = await DB.all('events'); ks.forEach((k, i) => EVENTS.set(k, vs[i])); }
async function decodeBox(box) {
  if (box.k === 'p') return box.p === S.pid && privKey ? Crypto.dec(privKey, box) : { skip: true, p: box.p };
  return Crypto.dec(dataKey, box);
}
async function emit(type, data = {}, opts = {}) {
  const t = Date.now(), name = `${stamp(t)}-${S.dev}-${rand(3)}`;
  const ev = { type, t, by: S.pid, ...data };
  if (opts.private && !privKey) throw new Error('悄悄记还没设置');
  const box = opts.private ? { v: 1, k: 'p', p: S.pid, ...(await Crypto.enc(privKey, ev)) } : { v: 1, k: 'd', ...(await Crypto.enc(dataKey, ev)) };
  EVENTS.set(name, ev); await DB.put('events', name, ev);
  rebuild();
  const x = new Date(t);
  await Outbox.add(`events/${x.getUTCFullYear()}/${p2(x.getUTCMonth() + 1)}/${p2(x.getUTCDate())}/${name}.json`, box);
  if (opts.push) await pushTo(opts.push);
  return ev;
}
// 推送：内容用数据钥匙加密，只有两部手机解得开；GitHub 只看到发给谁、哪一类
async function pushTo({ to, kind, title, body, tag }) {
  const pids = to === 'other' ? [partnerId()].filter(Boolean) : to === 'both' ? Object.keys(ST.persons) : [to];
  if (!pids.length) return;
  const box = await Crypto.enc(dataKey, { title, body });
  await Outbox.add(`push/req/${stamp()}-${S.dev}-${rand(2)}.json`, { to: pids, kind, tag: tag || kind, box, from: S.dev, treq: Date.now() });
}

// ---------- 同步 ----------
const Sync = {
  etag: null, busy: false,
  async head() {
    const r = await GH.get('commits/main', Object.assign({ Accept: 'application/vnd.github.sha' }, Sync.etag ? { 'If-None-Match': Sync.etag } : {}));
    if (r.status === 304) return null;
    if (r.status === 409 || r.status === 404) return 'empty';
    if (!r.ok) throw new Error('head ' + r.status);
    Sync.etag = r.headers.get('ETag'); return (await r.text()).trim();
  },
  async changed(from, to) {
    if (from) {
      const r = await GH.get(`compare/${from}...${to}?per_page=100`);
      if (r.ok) { const j = await r.json(); if (j.files && j.files.length < 300 && (j.total_commits || 0) < 250) return j.files.filter(f => f.status !== 'removed').map(f => f.filename); }
    }
    const r = await GH.get(`git/trees/${to}?recursive=1`);   // 第一次或变化太多：拿全部文件列表
    if (!r.ok) throw new Error('tree ' + r.status);
    return (await r.json()).tree.filter(x => x.type === 'blob').map(x => x.path);
  },
  async pull(force) {
    if (Sync.busy || !S || !S.token) return false; Sync.busy = true;
    try {
      let h = await Sync.head();
      if (!h && !S.head) { Sync.etag = null; h = await Sync.head(); }   // 进度被清零时不能信 304
      if (h === 'empty' || (!force && (!h || h === S.head))) { Net.lastSync = Date.now(); return false; }
      const head = h || S.head; if (!head) return false;
      const paths = (await Sync.changed(S.head, head)).filter(p => EV_RE.test(p) && !EVENTS.has(p.match(EV_RE)[1]));
      let got = 0;
      for (let i = 0; i < paths.length; i += 6) {
        await Promise.all(paths.slice(i, i + 6).map(async p => {
          const name = p.match(EV_RE)[1];
          try { const ev = await decodeBox(await GH.raw(p, head)); EVENTS.set(name, ev); await DB.put('events', name, ev); got++; }
          catch (e) { if (e.status === 404) return; console.warn('event', p, e); }
        }));
      }
      S.head = head; saveS(); Net.lastSync = Date.now(); if (Net.state !== 'bad') setNet('ok');
      if (got) rebuild();
      return got > 0;
    } catch (e) { setNet('offline', '网络不通，显示的是上次同步的内容'); return false; }
    finally { Sync.busy = false; }
  },
};

// ---------- 状态 ----------
const DEFAULT_LISTS = [
  { lid: 'buy', name: '购物' }, { lid: 'go', name: '想去', memo: '去过了' }, { lid: 'eat', name: '想吃', memo: '吃过了' }, { lid: 'see', name: '想看', memo: '看过了' }];
let ST = null;
const partnerId = () => Object.keys(ST.persons).find(p => p !== S.pid) || null;
const nameOf = pid => pid === S.pid ? '你' : (ST.persons[pid] && ST.persons[pid].name) || 'TA';
const taName = () => { const p = partnerId(); return p ? nameOf(p) : 'TA'; };
function build() {
  const st = { persons: {}, cfg: {}, status: {}, lists: DEFAULT_LISTS.map(x => ({ ...x, def: true })), items: {}, pitems: {}, notes: {}, days: {},
    quiz: { ans: {}, judge: {}, custom: {}, cans: {}, cjudge: {} }, pokes: [], feed: [] };
  const evs = [...EVENTS.entries()].filter(([, e]) => e && !e.skip).sort((a, b) => a[1].t - b[1].t || (a[0] < b[0] ? -1 : 1));
  const L = lid => st.lists.find(l => l.lid === lid);
  for (const [name, e] of evs) {
    const feed = (text, extra) => st.feed.push({ t: e.t, by: e.by, text, ...extra });
    switch (e.type) {
      case 'person': st.persons[e.pid] = { name: e.name, t: e.t }; break;
      case 'cfg': st.cfg[e.key] = e.value; break;
      case 'status': st.status[e.by] = { text: e.text, t: e.t }; if (e.text) feed(`的状态：${e.text}`); break;
      case 'poke': st.pokes.push({ id: name, from: e.by, to: e.to, text: e.text, t: e.t }); break;
      case 'list.new': if (!L(e.lid)) st.lists.push({ lid: e.lid, name: e.name, memo: e.memo || '' }); break;
      case 'list.edit': { const l = L(e.lid); if (l) Object.assign(l, e.name ? { name: e.name } : {}, e.memo != null ? { memo: e.memo } : {}); break; }
      case 'list.remove': st.lists = st.lists.filter(l => l.lid !== e.lid || l.def); break;
      case 'list.add': st.items[e.id] = { id: e.id, lid: e.lid, text: e.text, by: e.by, t: e.t, on: false }; { const l = L(e.lid); feed(`往「${l ? l.name : '清单'}」加了：${e.text}`); } break;
      case 'list.tick': if (st.items[e.id]) { Object.assign(st.items[e.id], { on: e.on, tby: e.by, tt: e.t }); if (e.on) feed(`勾掉了「${st.items[e.id].text}」`); } break;
      case 'list.rename': if (st.items[e.id]) st.items[e.id].text = e.text; break;
      case 'list.del': delete st.items[e.id]; break;
      case 'plist.add': st.pitems[e.id] = { id: e.id, text: e.text, t: e.t, on: false }; break;
      case 'plist.tick': if (st.pitems[e.id]) st.pitems[e.id].on = e.on; break;
      case 'plist.rename': if (st.pitems[e.id]) st.pitems[e.id].text = e.text; break;
      case 'plist.del': delete st.pitems[e.id]; break;
      case 'note.add': st.notes[e.id] = { id: e.id, by: e.by, t: e.t, text: e.text || '', imgs: e.imgs || [], src: e.src || null }; feed(`记了一条${e.text ? '：' + e.text.slice(0, 14) : ''}`); break;
      case 'note.del': delete st.notes[e.id]; break;
      case 'day.set': { const isNew = !st.days[e.id]; st.days[e.id] = { ...e.day, id: e.id, by: e.by, t: e.t }; if (isNew) feed(`加了${({ count: '倒数', anniv: '纪念日', remind: '提醒' })[e.day.kind] || '日子'}：${e.day.title}`); break; }
      case 'day.del': delete st.days[e.id]; break;
      case 'quiz.ans': (st.quiz.ans[e.date] = st.quiz.ans[e.date] || {})[e.by] = { qid: e.qid, ans: e.ans, guess: e.guess, t: e.t }; feed('答了今天的默契题', { kind: 'quiz' }); break;
      case 'quiz.judge': (st.quiz.judge[e.date] = st.quiz.judge[e.date] || {})[e.by] = { ok: e.ok, t: e.t }; break;
      case 'quiz.custom': st.quiz.custom[e.cid] = { cid: e.cid, from: e.by, to: e.to, q: e.q, opts: e.opts || null, guess: e.guess, t: e.t }; feed('出了一道题', { kind: 'quiz' }); break;
      case 'quiz.cans': if (st.quiz.custom[e.cid]) Object.assign(st.quiz.custom[e.cid], { ans: e.ans, at: e.t }); break;
      case 'quiz.cjudge': if (st.quiz.custom[e.cid]) Object.assign(st.quiz.custom[e.cid], { ok: e.ok, jt: e.t }); break;
    }
  }
  return st;
}
const Hooks = { onState: [] };
function rebuild() { ST = build(); Hooks.onState.forEach(f => { try { f(); } catch (e) { console.error(e); } }); }

// ---------- 日子：哪天发生 ----------
function occursOn(day, s) {
  const y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10);
  const start = day.date || '1900-01-01';
  const mdMatch = (mm, dd) => mm === m && (dd === d || (mm === 2 && dd === 29 && d === 28 && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0))));
  switch (day.kind) {
    case 'count': return s === day.date;
    case 'anniv':
      if (day.lunar) { const l = Lunar.toLunar(y, m, d); if (!l || l.leap) return false; const x = Lunar.toSolar(l.y, day.lm, day.ld, false); return !!x && ds(x.y, x.m, x.d) === s; }
      return mdMatch(+day.date.slice(5, 7), +day.date.slice(8, 10));
    case 'remind':
      if (s < start) return false;
      switch (day.repeat || 'none') {
        case 'none': return s === start;
        case 'daily': return true;
        case 'weekly': return weekday(s) === weekday(start);
        case 'monthly': { const dd = +start.slice(8, 10), last = new Date(Date.UTC(y, m, 0)).getUTCDate(); return d === Math.min(dd, last); }
        case 'yearly': return mdMatch(+start.slice(5, 7), +start.slice(8, 10));
      }
  }
  return false;
}
function nextOcc(day, from = today(), span = 400) {
  for (let k = 0; k <= span; k++) { const s = addDays(from, k); if (occursOn(day, s)) return { date: s, n: k }; }
  return null;
}
function annivYears(day, s) {   // 第几年 / 几岁（知道起始年份时）
  if (day.noyear) return '';
  let n;
  if (day.lunar) { if (!day.ly) return ''; const l = Lunar.toLunar(+s.slice(0, 4), +s.slice(5, 7), +s.slice(8, 10)); n = l ? l.y - day.ly : 0; }
  else { if (!day.date) return ''; n = +s.slice(0, 4) - +day.date.slice(0, 4); }
  if (n <= 0) return '';
  return day.bday ? `${n} 岁` : `第 ${n} 年`;
}
function dayWho(day) { return !day.to || day.to === 'both' ? '两个人' : day.to === S.pid ? '只提醒你' : `只提醒${nameOf(day.to)}`; }
