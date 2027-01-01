'use strict';
/* 小A 界面。数据和同步在 core.js。 */
const VER = 'v1.0';
let QB = null, PERM = null;           // 默契题库 + 固定顺序
let TAB = 'home', LIST = 'buy', showDone = false, showPast = false;
const MAX_IMGS = 9;
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const getJ = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
const setJ = (k, v) => localStorage.setItem(k, JSON.stringify(v));
let toastT; function toast(m) { const el = $('#toast'); el.textContent = m; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 3000); }
const ICON = {
  plus: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  cam: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  lock: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  gear: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  more: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
};
const POKES = ['想你了', '到家了', '在忙', '晚安'];
const STATUSES = ['上班中', '开会中', '加班中', '回家路上', '到家了', '在健身', '出去玩', '睡了'];
const KINDS = [['poke', '戳一戳'], ['quiz', '默契题'], ['list', '清单有新东西'], ['note', '一起记有新的'], ['remind', '提醒和日子']];

// ---------- 弹出面板 ----------
function sheet(html, { onMount, cls } = {}) {
  closeSheet();
  const m = document.createElement('div'); m.className = 'modal on'; m.id = 'sheet';
  m.innerHTML = `<div class="pane ${cls || ''}">${html}</div>`;
  m.addEventListener('click', e => { if (e.target === m) closeSheet(); });
  document.body.appendChild(m); document.body.classList.add('noscroll');
  if (onMount) onMount(m.firstElementChild);
  return m.firstElementChild;
}
function closeSheet() { const m = $('#sheet'); if (m) m.remove(); document.body.classList.remove('noscroll'); }

// ---------- 启动 ----------
async function boot() {
  applyTheme(getJ('duo1theme', 'A'));
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (!standalone()) $('#notStandalone').classList.remove('hidden');
  loadS();
  if (!S || !S.token) return showSetup();
  await start();
}
async function start() {
  $('#setup').classList.add('hidden');
  await initKeys(); await loadEvents(); rebuild();
  fetch('content/questions.json').then(r => r.json()).then(j => { QB = j.questions; PERM = shuffle(QB.map((_, i) => i), 20270101); render(); }).catch(() => {});
  if (!S.head || !S.pid) await Sync.pull(true);
  if (!S.pid && !(await ensurePerson())) return;
  $('#app').classList.remove('hidden'); $('#tabs').classList.remove('hidden');
  render(); hydrateHero();
  Outbox.flush(); refreshSub(); updateSchedule();
  setInterval(() => { if (document.visibilityState === 'visible') Sync.pull(); }, 8000);
  setInterval(() => Outbox.flush(), 30000);
  setInterval(() => { if (TAB === 'home') render(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { Sync.pull(); Outbox.flush(); render(); } });
  addEventListener('online', () => { Outbox.flush(); Sync.pull(); });
}
function shuffle(a, seed) { let s = seed >>> 0; const r = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------- 第一次设置 ----------
async function loadCfg() { return (await fetch('cfg.json?' + Date.now(), { cache: 'no-store' })).json(); }
function showSetup() {
  $('#setup').classList.remove('hidden');
  loadCfg().then(c => { if (!c.tok) $('#tkBox').classList.remove('hidden'); }).catch(() => {});
  $('#go').onclick = async () => {
    const pw = $('#pw').value, nm = $('#nm').value.trim(), msg = $('#setupMsg');
    if (!pw) { msg.textContent = '要填密码。'; return; }
    $('#go').disabled = true; msg.textContent = '正在解锁…';
    try {
      const cfg = await loadCfg();
      const m = await Crypto.pbkdf2(norm(pw), cfg.salt, cfg.iter), ck = await Crypto.hmac(m, 'duo-cfg-v1');
      try { await Crypto.dec(ck, cfg.chk); } catch (e) { throw new Error('密码不对，再检查一下。'); }
      if (!cfg.tok) throw new Error('网页还没配置好，先完成第一次设置。');
      const tok = (await Crypto.dec(ck, cfg.tok)).token;
      S = { token: tok, repo: cfg.repo, vapid: cfg.vapid, dk: b64e(await Crypto.hmac(m, 'duo-data-v1')), dev: rand(6), name: nm };
      saveS(); await start();
    } catch (e) { msg.textContent = e.message || String(e); $('#go').disabled = false; }
  };
}
// 这台手机是谁：已有人里选一个，或者新建
async function ensurePerson() {
  const ps = Object.entries(ST.persons);
  const hit = S.name && ps.find(([, p]) => p.name === S.name);
  if (hit) { S.pid = hit[0]; saveS(); return true; }
  if (ps.length < 2 && S.name) return newPerson(S.name);   // 两个人还没齐、名字又没重：直接当新人
  return new Promise(res => {
    $('#who').classList.remove('hidden');
    $('#whoList').innerHTML = ps.map(([pid, p]) => `<button class="btn wide" data-pid="${pid}">我是 ${esc(p.name)}</button>`).join('');
    $('#whoNew').classList.toggle('hidden', ps.length >= 2);
    $('#whoList').onclick = e => { const b = e.target.closest('[data-pid]'); if (!b) return; S.pid = b.dataset.pid; S.name = ST.persons[S.pid].name; saveS(); $('#who').classList.add('hidden'); res(true); start(); };
    $('#whoGo').onclick = async () => { const n = $('#whoName').value.trim(); if (!n) return; $('#who').classList.add('hidden'); res(await newPerson(n)); start(); };
  });
}
async function newPerson(name) {
  S.pid = 'p' + rand(6); S.name = name; saveS();
  await emit('person', { pid: S.pid, name });
  return true;
}

// ---------- 风格 ----------
function applyTheme(t) { document.documentElement.className = t; setJ('duo1theme', t); }
async function hydrateHero() {
  const b = await DB.get('blobs', 'hero'); const h = $('.hero');
  if (h) { h.style.backgroundImage = b ? `url(${URL.createObjectURL(b)})` : ''; h.classList.toggle('has', !!b); }
}

// ---------- 总渲染 ----------
function render() {
  if (!ST || !S || !S.pid) return;
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === TAB));
  $$('.screen').forEach(s => s.classList.toggle('on', s.id === 's-' + TAB));
  ({ home: renderHome, list: renderList, note: renderNotes, days: renderDays })[TAB]();
  const n = $('#netbar');
  n.classList.toggle('hidden', Net.state === 'ok' && !Outbox.count);
  n.textContent = Net.state !== 'ok' ? Net.msg : Outbox.count ? `正在发送 ${Outbox.count} 项…` : '';
}
Hooks.onState.push(() => { render(); updateSchedule(); });
Net.listeners.push(() => { const n = $('#netbar'); if (!n || !S || !S.pid) return; n.classList.toggle('hidden', Net.state === 'ok' && !Outbox.count);
  n.textContent = Net.state !== 'ok' ? Net.msg : Outbox.count ? `正在发送 ${Outbox.count} 项…` : ''; });

// ---------- 首页 ----------
function upcoming(limit) {
  const out = [];
  for (const d of Object.values(ST.days)) { if (d.kind === 'remind') continue; const o = nextOcc(d); if (o && o.n <= 60) out.push({ d, ...o }); }
  return out.sort((a, b) => a.n - b.n).slice(0, limit);
}
function todos() {
  const acks = getJ('duo1ack', {}), me = S.pid, pa = partnerId(), out = [], td = today();
  for (const p of ST.pokes) if (p.to === me && Date.now() - p.t < 12 * 3600e3 && !acks['poke:' + p.id])
    out.push({ key: 'poke:' + p.id, t: p.t, text: `${esc(nameOf(p.from))}：${esc(p.text)}`, sub: ago(p.t), btn: '回一个', act: 'poke-reply' });
  const a = ST.quiz.ans[td] || {};
  if (pa && a[pa] && !a[me]) out.push({ key: 'q:' + td, text: `${esc(taName())}答了今天的默契题，等你`, btn: '去答', act: 'quiz' });
  if (a[me] && a[pa] && QB && !qOpts(a[me].qid) && !(ST.quiz.judge[td] || {})[me]) out.push({ key: 'qj:' + td, text: `看看${esc(taName())}猜得对不对`, btn: '去看', act: 'quiz' });
  for (const c of Object.values(ST.quiz.custom)) {
    if (c.to === me && c.ans == null) out.push({ key: 'c:' + c.cid, text: `${esc(nameOf(c.from))}给你出了一道题`, btn: '去答', act: 'custom-open', arg: c.cid });
    else if (c.to === me && c.ans != null && !c.opts && c.ok == null) out.push({ key: 'cj:' + c.cid, text: `看看${esc(nameOf(c.from))}猜得对不对`, btn: '去看', act: 'custom-open', arg: c.cid });
  }
  for (const d of Object.values(ST.days)) {
    if (!occursOn(d, td)) continue;
    if (d.kind === 'remind') { if (d.to && d.to !== 'both' && d.to !== me) continue; if (acks['d:' + d.id + td]) continue;
      out.push({ key: 'd:' + d.id + td, text: `${d.time ? '今天 ' + d.time + ' ' : '今天'}提醒：${esc(d.title)}`, btn: '知道了', act: 'ack', ghost: true }); }
    else out.push({ key: 'dd:' + d.id, text: `今天是${esc(d.title)}${d.kind === 'anniv' && annivYears(d, td) ? '（' + annivYears(d, td) + '）' : ''}` });
  }
  return out;
}
function renderHome() {
  const el = $('#s-home'), td = today(), x = bj(), me = S.pid, pa = partnerId();
  const since = ST.cfg.since, n = since ? dayNum(td) - dayNum(since) + 1 : null;
  const chips = upcoming(2).map(u => `<span class="chip">${esc(u.d.title)} · ${u.n === 0 ? '今天' : u.n + ' 天'}</span>`).join('');
  const daysHtml = n ? `<div class="days">在一起第 <b>${n.toLocaleString()}</b> 天</div>` : `<div class="days sm"><button class="link" data-act="settings">设置在一起的日期 ›</button></div>`;
  const heroDays = n ? `<div class="days"><small>在一起</small><b>${n.toLocaleString()}</b><em>天</em></div>` : `<div class="days"><small>在一起的日期还没设</small></div>`;
  const T = todos();
  const st = pa && ST.status[pa], mine = ST.status[me];
  const ta = esc(taName());
  el.innerHTML = `
    <div class="hero"><button class="iconbtn gear-c" data-act="settings" aria-label="设置">${ICON.gear}</button><div class="ph">在设置里选一张合照（只存在这台手机上）</div>
      <div class="ov"><div class="date">${x.m}月${x.d}日 周${WD[x.wd]}</div>${heroDays}<div class="chips">${chips}</div></div></div>
    <div class="sheet-top">
      <div class="home-top"><div class="toprow"><div class="date">${x.m}月${x.d}日 周${WD[x.wd]}</div><button class="iconbtn" data-act="settings" aria-label="设置">${ICON.gear}</button></div>
        ${daysHtml}<div class="chips">${chips}</div></div>
      ${T.length ? `<div class="card"><h3>要你处理</h3><ul class="todo">${T.map(t => `<li><span class="k">${t.text}${t.sub ? `<small>${t.sub}</small>` : ''}</span>${t.btn ? `<button class="btn sm${t.ghost ? ' ghost' : ''}" data-act="${t.act}" data-key="${t.key}" data-arg="${t.arg || ''}">${t.btn}</button>` : ''}</li>`).join('')}</ul></div>` : ''}
      <div class="card">
        <h3>${pa ? ta + ' 现在' : '等 TA 加入'}</h3>
        ${pa ? `<div class="status"><b>${st && st.text ? esc(st.text) : '没设状态'}</b>${st && st.text ? `<span>${ago(st.t)}设的</span>` : ''}</div>
        <div class="pokes">${POKES.map(p => `<button data-act="poke" data-text="${p}">${p}</button>`).join('')}</div>` : `<p class="hint2">把网址和密码发给 TA，TA 从主屏幕图标打开、输入密码就能加入。</p>`}
        <div class="mine">我的状态<button class="pill" data-act="status">${mine && mine.text ? esc(mine.text) : '设一个'}</button>${pa ? `<button class="link" data-act="poke-custom">写一句给${ta}</button>` : ''}</div>
      </div>
      ${quizCard()}
      ${feedCard()}
    </div>`;
  hydrateHero();
}
function feedCard() {
  const items = ST.feed.filter(f => f.by !== S.pid || f.kind === 'quiz').slice(-3).reverse();
  if (!items.length) return '';
  return `<div class="card"><h3>最近</h3><ul class="feed">${items.map(f => `<li><span class="dot"></span><span class="ft">${esc(nameOf(f.by))}${esc(f.text)}</span><span class="t">${ago(f.t)}</span></li>`).join('')}</ul></div>`;
}

// ---------- 默契题 ----------
const qById = id => QB && QB.find(q => q.id === id);
const qOpts = id => { const q = qById(id); return q && q.opts; };
function todayQ() { if (!QB) return null; const N = QB.length, i = ((dayNum(today()) - dayNum('2027-01-01')) % N + N) % N; return QB[PERM[i]]; }
function hitOf(date, guesser) {   // guesser 猜对了吗：true / false / null（还没判）
  const a = ST.quiz.ans[date] || {}, other = Object.keys(a).find(p => p !== guesser);
  if (!other || !a[guesser]) return null;
  const q = qById(a[guesser].qid);
  if (q && q.opts) return a[guesser].guess === a[other].ans;
  const j = (ST.quiz.judge[date] || {})[other]; return j ? j.ok : null;
}
function monthStats() {
  const ym = today().slice(0, 7), r = {};
  for (const pid of Object.keys(ST.persons)) r[pid] = [0, 0];
  for (const [date, a] of Object.entries(ST.quiz.ans)) {
    if (!date.startsWith(ym) || Object.keys(a).length < 2) continue;
    for (const pid of Object.keys(a)) { const h = hitOf(date, pid); if (h == null || !r[pid]) continue; r[pid][1]++; if (h) r[pid][0]++; }
  }
  return r;
}
function quizCard() {
  const q = todayQ(); if (!q) return '';
  const td = today(), a = ST.quiz.ans[td] || {}, me = S.pid, pa = partnerId(), ta = esc(taName());
  const mine = a[me], theirs = pa && a[pa];
  let row;
  if (!mine) row = `<span>${theirs ? ta + ' 已经答了' : '先答你自己的，再猜' + ta + '会怎么答'}</span><button class="btn" data-act="quiz">去答</button>`;
  else if (!theirs) row = `<span>你：答了也猜了 · ${ta}：还没答</span>${pa ? `<button class="btn" data-act="quiz-nudge">提醒${ta}</button>` : ''}`;
  else row = `<span>揭晓了</span><button class="btn" data-act="quiz">看答案</button>`;
  const ms = monthStats(), mine0 = ms[me] || [0, 0], their0 = pa && ms[pa] || [0, 0];
  return `<div class="card"><h3>今天的默契题</h3><div class="q">${esc(q.q)}</div><div class="qrow">${row}</div>
    <div class="qfoot">${mine0[1] || their0[1] ? `本月猜中：你 ${mine0[0]}/${mine0[1]}${pa ? ` · ${ta} ${their0[0]}/${their0[1]}` : ''} · ` : ''}${pa ? `<a data-act="custom-new">给${ta}出一道题</a>` : ''}</div></div>`;
}
function choiceHtml(name, opts, val) {
  return opts ? `<div class="opts" data-name="${name}">${opts.map(o => `<button class="opt${val === o ? ' on' : ''}" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`
    : `<input type="text" class="in" data-name="${name}" maxlength="40" placeholder="一句话" value="${esc(val || '')}">`;
}
function readChoice(root, name) {
  const g = root.querySelector(`[data-name="${name}"]`); if (!g) return '';
  if (g.tagName === 'INPUT') return g.value.trim();
  const b = g.querySelector('.opt.on'); return b ? b.dataset.v : '';
}
function bindOpts(root) { root.addEventListener('click', e => { const b = e.target.closest('.opt'); if (!b) return; b.parentElement.querySelectorAll('.opt').forEach(x => x.classList.toggle('on', x === b)); }); }
function openQuiz() {
  const q = todayQ(); if (!q) return;
  const td = today(), a = ST.quiz.ans[td] || {}, me = S.pid, pa = partnerId(), ta = esc(taName());
  if (a[me] && pa && a[pa]) return openReveal(td);
  if (a[me]) { sheet(`<h4>${esc(q.q)}</h4><p>你答了「${esc(a[me].ans)}」，猜${ta}是「${esc(a[me].guess)}」。等${ta}答完一起揭晓。</p><button class="btn wide" data-act="close">好</button>`); return; }
  sheet(`<h4>${esc(q.q)}</h4><p class="cat">${esc(q.cat)}</p>
    <label>你的答案</label>${choiceHtml('ans', q.opts)}
    <label>猜猜${ta}会怎么答</label>${choiceHtml('guess', q.opts)}
    <button class="btn wide" id="qGo">交卷</button>`, { onMount: p => {
      bindOpts(p);
      p.querySelector('#qGo').onclick = async () => {
        const ans = readChoice(p, 'ans'), guess = readChoice(p, 'guess');
        if (!ans || !guess) { toast('两个都要填'); return; }
        const both = pa && a[pa];
        await emit('quiz.ans', { date: td, qid: q.id, ans, guess }, { push: pa && { to: 'other', kind: 'quiz', title: '默契题', body: both ? '今天的默契题揭晓了，来看看谁猜中了' : `${S.name || '对方'}答了今天的默契题，等你来猜` } });
        closeSheet(); if (both) openReveal(td); else toast('交卷了，等' + taName() + '答完一起揭晓');
      };
    } });
}
function openReveal(date) {
  const a = ST.quiz.ans[date], me = S.pid, pa = partnerId(), q = qById(a[me].qid), ta = esc(taName());
  const mark = h => h == null ? '<span class="tag">待判</span>' : h ? '<span class="tag ok">猜中</span>' : '<span class="tag">没猜中</span>';
  const needJudge = !q.opts && !(ST.quiz.judge[date] || {})[me];
  sheet(`<h4>${esc(q.q)}</h4>
    <div class="rv"><div class="who">你的答案</div><div class="a">${esc(a[me].ans)}</div><div class="g">${ta}猜：${esc(a[pa].guess)} ${mark(hitOf(date, pa))}</div></div>
    <div class="rv"><div class="who">${ta}的答案</div><div class="a">${esc(a[pa].ans)}</div><div class="g">你猜：${esc(a[me].guess)} ${mark(hitOf(date, me))}</div></div>
    ${needJudge ? `<p>${ta}猜你「${esc(a[pa].guess)}」，算猜中吗？</p><div class="row2"><button class="btn" data-j="1">算猜中</button><button class="btn ghost" data-j="0">没猜中</button></div>` : '<button class="btn wide" data-act="close">好</button>'}`,
  { onMount: p => p.addEventListener('click', async e => { const b = e.target.closest('[data-j]'); if (!b) return;
      await emit('quiz.judge', { date, ok: b.dataset.j === '1' }); closeSheet(); openReveal(date); }) });
}
function openCustomNew() {
  const ta = esc(taName());
  sheet(`<h4>给${ta}出一道题</h4><label>题目</label><input class="in" id="cq" maxlength="40" placeholder="比如：我最喜欢的零食是？">
    <label>选项（可不填，不填就是问答题）</label><div class="optin">${[1, 2, 3, 4].map(i => `<input class="in" data-o maxlength="10" placeholder="选项 ${i}">`).join('')}</div>
    <label>你猜${ta}会怎么答</label><input class="in" id="cg" maxlength="40" placeholder="有选项就填其中一个">
    <button class="btn wide" id="cGo">发给${ta}</button>`, { onMount: p => {
      p.querySelector('#cGo').onclick = async () => {
        const qq = p.querySelector('#cq').value.trim(), opts = $$('[data-o]', p).map(i => i.value.trim()).filter(Boolean), g = p.querySelector('#cg').value.trim();
        if (!qq || !g) { toast('题目和你的猜测都要填'); return; }
        if (opts.length === 1) { toast('选项至少两个，或者都不填'); return; }
        if (opts.length && !opts.includes(g)) { toast('你的猜测要是选项之一'); return; }
        await emit('quiz.custom', { cid: 'c' + rand(8), to: partnerId(), q: qq, opts: opts.length ? opts : null, guess: g }, { push: { to: 'other', kind: 'quiz', title: '默契题', body: `${S.name || '对方'}给你出了一道题` } });
        closeSheet(); toast('发出去了');
      };
    } });
}
function openCustom(cid) {
  const c = ST.quiz.custom[cid]; if (!c) return; const from = esc(nameOf(c.from));
  if (c.to === S.pid && c.ans == null) {
    sheet(`<h4>${esc(c.q)}</h4><p>${from}出的题，猜了你会怎么答。</p><label>你的答案</label>${choiceHtml('ans', c.opts)}<button class="btn wide" id="aGo">交卷</button>`, { onMount: p => {
      bindOpts(p); p.querySelector('#aGo').onclick = async () => { const ans = readChoice(p, 'ans'); if (!ans) { toast('先答一下'); return; }
        await emit('quiz.cans', { cid, ans }, { push: { to: 'other', kind: 'quiz', title: '默契题', body: `${S.name || '对方'}答了你出的题` } }); closeSheet(); openCustom(cid); };
    } });
    return;
  }
  const hit = c.opts ? c.guess === c.ans : c.ok;
  const judge = c.to === S.pid && !c.opts && c.ok == null;
  sheet(`<h4>${esc(c.q)}</h4><div class="rv"><div class="who">${esc(nameOf(c.to))}的答案</div><div class="a">${c.ans == null ? '还没答' : esc(c.ans)}</div>
    <div class="g">${esc(nameOf(c.from))}猜：${esc(c.guess)} ${c.ans == null ? '' : hit == null ? '<span class="tag">待判</span>' : hit ? '<span class="tag ok">猜中</span>' : '<span class="tag">没猜中</span>'}</div></div>
    ${judge ? `<p>算猜中吗？</p><div class="row2"><button class="btn" data-j="1">算猜中</button><button class="btn ghost" data-j="0">没猜中</button></div>` : '<button class="btn wide" data-act="close">好</button>'}`,
  { onMount: p => p.addEventListener('click', async e => { const b = e.target.closest('[data-j]'); if (!b) return; await emit('quiz.cjudge', { cid, ok: b.dataset.j === '1' }); closeSheet(); openCustom(cid); }) });
}

// ---------- 清单 ----------
function renderList() {
  const el = $('#s-list');
  if (!el.dataset.built) {
    el.innerHTML = `<div class="title">清单</div><div class="chipsbar" id="lists"></div>
      <div id="privNote"></div>
      <form class="add" id="addForm"><span class="addicon">${ICON.plus}</span><input id="addIn" maxlength="60" autocomplete="off" placeholder="添加"><button class="btn sm" id="addBtn">加</button></form>
      <div id="listBody"></div>`;
    el.dataset.built = 1;
    $('#addForm').onsubmit = async e => { e.preventDefault(); const v = $('#addIn').value.trim(); if (!v) return; $('#addIn').value = ''; await addItem(v); };
  }
  const priv = LIST === '_priv';
  $('#lists').innerHTML = ST.lists.map(l => `<button class="${LIST === l.lid ? 'on' : ''}" data-act="list-chip" data-arg="${l.lid}">${esc(l.name)}</button>`).join('')
    + `<button class="${priv ? 'on' : ''}" data-act="list-chip" data-arg="_priv">${ICON.lock}悄悄记</button><button data-act="list-new">＋ 新清单</button>`;
  if (!priv && !ST.lists.find(l => l.lid === LIST)) LIST = 'buy';
  const l = ST.lists.find(x => x.lid === LIST);
  $('#addIn').placeholder = priv ? '悄悄记一笔' : `添加到${l.name}`;
  $('#privNote').innerHTML = priv ? `<div class="private">${ICON.lock}只有你看得到，${esc(taName())}的 App 里不会出现。</div>` : '';
  $('#addForm').classList.toggle('hidden', priv && !privKey);
  const body = $('#listBody');
  if (priv && !privKey) { body.innerHTML = privSetupHtml(); return; }
  const items = priv ? Object.values(ST.pitems) : Object.values(ST.items).filter(i => i.lid === LIST);
  const todo = items.filter(i => !i.on).sort((a, b) => b.t - a.t), done = items.filter(i => i.on).sort((a, b) => (b.tt || b.t) - (a.tt || a.t));
  const li = i => `<li class="${i.on ? 'done' : ''}"><span class="box" data-act="item-tick" data-arg="${i.id}"></span><span class="it" data-act="item-menu" data-arg="${i.id}">${esc(i.text)}</span>
    <span class="who">${priv ? dateLabel(today(i.t)) : i.on ? (l && l.memo && i.tby ? `${esc(nameOf(i.tby))} · ${esc(l.memo)}` : `${esc(nameOf(i.tby))}勾的`) : `${esc(nameOf(i.by))} · ${ago(i.t)}`}</span></li>`;
  body.innerHTML = `<div class="list">${todo.length ? `<ul class="items">${todo.map(li).join('')}</ul>` : `<p class="empty">${priv ? '还没有悄悄记的东西。' : '清单是空的。'}</p>`}
    ${done.length ? `<button class="fold" data-act="fold">已完成的（${done.length}）${showDone ? '收起' : ''}</button>${showDone ? `<ul class="items">${done.map(li).join('')}</ul>` : ''}` : ''}</div>
    ${!priv && l && !l.def ? `<button class="link manage" data-act="list-manage">管理这个清单</button>` : ''}
    ${!priv && l && l.memo ? `<p class="hint2">勾掉时会问一句"要不要记一下"，拍张照、写一句就进了「一起记」。</p>` : ''}`;
}
async function addItem(text) {
  if (LIST === '_priv') return emit('plist.add', { id: 'i' + rand(8), text }, { private: true });
  const l = ST.lists.find(x => x.lid === LIST);
  await emit('list.add', { id: 'i' + rand(8), lid: LIST, text }, { push: { to: 'other', kind: 'list', title: l.name, body: `${S.name || '对方'}往「${l.name}」加了：${text}` } });
}
async function tickItem(id) {
  if (LIST === '_priv') { const i = ST.pitems[id]; return i && emit('plist.tick', { id, on: !i.on }, { private: true }); }
  const i = ST.items[id]; if (!i) return; const on = !i.on;
  await emit('list.tick', { id, on });
  const l = ST.lists.find(x => x.lid === i.lid);
  if (on && l && l.memo) sheet(`<h4>「${esc(i.text)}」${esc(l.memo)}！</h4><p>要不要记一下？拍张照、写一句就行，会放进「一起记」。</p>
    <div class="row2"><button class="btn" data-act="note-new" data-arg="photo" data-src='${esc(JSON.stringify({ kind: 'check', list: l.name, memo: l.memo, item: i.text }))}'>拍照 / 选照片</button>
    <button class="btn ghost" data-act="note-new" data-src='${esc(JSON.stringify({ kind: 'check', list: l.name, memo: l.memo, item: i.text }))}'>只写一句</button></div>
    <button class="skip" data-act="close">先不记</button>`);
}
function itemMenu(id) {
  const priv = LIST === '_priv', i = priv ? ST.pitems[id] : ST.items[id]; if (!i) return;
  sheet(`<h4>${esc(i.text)}</h4><label>改成</label><input class="in" id="rn" maxlength="60" value="${esc(i.text)}">
    <div class="row2"><button class="btn" id="rnGo">保存</button><button class="btn ghost danger" id="rmGo">删除</button></div>`, { onMount: p => {
      p.querySelector('#rnGo').onclick = async () => { const v = p.querySelector('#rn').value.trim(); if (v && v !== i.text) await emit(priv ? 'plist.rename' : 'list.rename', { id, text: v }, { private: priv }); closeSheet(); };
      p.querySelector('#rmGo').onclick = async () => { await emit(priv ? 'plist.del' : 'list.del', { id }, { private: priv }); closeSheet(); };
    } });
}
function newList() {
  sheet(`<h4>新清单</h4><label>名字</label><input class="in" id="ln" maxlength="8" placeholder="比如：要修的">
    <label class="ck"><input type="checkbox" id="lm"> 勾掉时问"要不要记一下"</label><button class="btn wide" id="lGo">建好</button>`, { onMount: p => {
      p.querySelector('#lGo').onclick = async () => { const n = p.querySelector('#ln').value.trim(); if (!n) return; const lid = 'l' + rand(6);
        await emit('list.new', { lid, name: n, memo: p.querySelector('#lm').checked ? '做过了' : '' }); LIST = lid; closeSheet(); render(); };
    } });
}
function manageList() {
  const l = ST.lists.find(x => x.lid === LIST); if (!l || l.def) return;
  sheet(`<h4>管理「${esc(l.name)}」</h4><label>名字</label><input class="in" id="ln" maxlength="8" value="${esc(l.name)}">
    <label class="ck"><input type="checkbox" id="lm" ${l.memo ? 'checked' : ''}> 勾掉时问"要不要记一下"</label>
    <div class="row2"><button class="btn" id="lGo">保存</button><button class="btn ghost danger" id="lRm">删掉清单</button></div>`, { onMount: p => {
      p.querySelector('#lGo').onclick = async () => { await emit('list.edit', { lid: l.lid, name: p.querySelector('#ln').value.trim() || l.name, memo: p.querySelector('#lm').checked ? (l.memo || '做过了') : '' }); closeSheet(); };
      p.querySelector('#lRm').onclick = async () => { if (!confirm(`删掉「${l.name}」？里面的东西也看不到了。`)) return; await emit('list.remove', { lid: l.lid }); LIST = 'buy'; closeSheet(); render(); };
    } });
}
// 悄悄记：各自手机上的单独钥匙；用 6 位数字备份密码加密后存一份在仓库，换手机时恢复
function privSetupHtml() {
  return `<div class="card"><h3>悄悄记</h3><p class="hint2" style="margin:0 0 10px">第一次用要设一个 6 位数字的备份密码：换手机或清了数据时，用它把悄悄记找回来。${esc(taName())}和 Claude 都不知道这个密码。</p>
    <input class="in" id="pin" inputmode="numeric" maxlength="6" placeholder="6 位数字"><button class="btn wide" data-act="priv-go">好了</button></div>`;
}
async function privGo() {
  const pin = $('#pin').value.trim(); if (!/^\d{6}$/.test(pin)) { toast('要 6 位数字'); return; }
  const path = `keys/${S.pid}.json`;
  // 先同步到最新提交，再按这个提交读备份（刚写入的文件按分支名读可能几秒内读不到）。读不到且不是 404 → 停下，绝不当成"没设过"
  await Sync.pull(true);
  let remote = null;
  for (let k = 0; k < 3 && !remote; k++) {
    const r = await GH.get(`contents/${path}${S.head ? '?ref=' + S.head : ''}`, { Accept: 'application/vnd.github.raw+json' }).catch(() => null);
    if (r && r.ok) { remote = JSON.parse(await r.text()); break; }
    if (!r || r.status !== 404) { toast('网络不通，稍后再试'); return; }
    await sleep(1500);
  }
  const mineBefore = [...EVENTS.values()].some(e => e && e.skip && e.p === S.pid);
  if (!remote && mineBefore) { toast('以前设过悄悄记，但暂时读不到备份，稍后再试'); return; }
  if (remote) {   // 以前设过：用备份密码解开
    try { const raw = await Crypto.pbkdf2(pin, remote.salt, remote.iter); const pk = (await Crypto.dec(raw, remote)).pk; privKey = b64d(pk); await DB.put('kv', 'pk', pk); }
    catch (e) { toast('备份密码不对'); return; }
    await Sync.pull(true); await refetchPrivate(); toast('悄悄记找回来了');
  } else {
    const pk = crypto.getRandomValues(new Uint8Array(32)), salt = b64e(crypto.getRandomValues(new Uint8Array(16))), iter = 600000;
    const box = await Crypto.enc(await Crypto.pbkdf2(pin, salt, iter), { pk: b64e(pk) });
    await Outbox.add(path, { v: 1, salt, iter, ...box }, 'replace');
    privKey = pk; await DB.put('kv', 'pk', b64e(pk)); toast('设好了');
  }
  render();
}
async function refetchPrivate() {   // 以前解不开的自己的悄悄记，现在重新解
  for (const [name, ev] of EVENTS) if (ev && ev.skip) { EVENTS.delete(name); await DB.del('events', name); }
  S.head = null; Sync.etag = null; saveS(); await Sync.pull(true);
}

// ---------- 一起记 ----------
function timeline() {
  const out = Object.values(ST.notes).map(n => ({ t: n.t, kind: 'note', n }));
  for (const [date, a] of Object.entries(ST.quiz.ans)) { const ps = Object.keys(a); if (ps.length >= 2) out.push({ t: Math.max(...ps.map(p => a[p].t)), kind: 'quiz', date }); }
  for (const c of Object.values(ST.quiz.custom)) if (c.ans != null) out.push({ t: c.at, kind: 'custom', c });
  return out.sort((a, b) => b.t - a.t);
}
function renderNotes() {
  const el = $('#s-note'), me = S.pid, pa = partnerId();
  const items = timeline();
  el.innerHTML = `<div class="title">一起记</div>
    <div class="compose"><button class="pick" data-act="note-new" data-arg="photo">${ICON.cam}选照片</button><button class="line" data-act="note-new">一句话就够，不写也行</button></div>
    ${items.length ? '' : '<p class="empty">还没有记录。拍张照、写一句，或者勾掉一项「想去」「想吃」都会出现在这里。</p>'}
    ${items.slice(0, 80).map(it => {
      if (it.kind === 'note') { const n = it.n, s = n.src;
        return `<div class="entry"><div class="hd"><span>${esc(nameOf(n.by))}${s && s.kind === 'check' ? `<span class="tag">${esc(s.list)} · ${esc(s.memo)}</span>` : ''}</span><span>${whenLabel(n.t)}${n.by === me ? `<button class="iconbtn sm" data-act="note-menu" data-arg="${n.id}">${ICON.more}</button>` : ''}</span></div>
          ${s && s.kind === 'check' ? `<p class="src">${esc(s.item)}</p>` : ''}${n.text ? `<p>${esc(n.text)}</p>` : ''}
          ${n.imgs.length ? `<div class="pics n${Math.min(n.imgs.length, 3)}">${n.imgs.map(im => `<img data-img="${im.id}" data-act="img-view" data-arg="${im.id}" alt="">`).join('')}</div>` : ''}</div>`; }
      if (it.kind === 'quiz') { const a = ST.quiz.ans[it.date], q = qById(a[me] ? a[me].qid : Object.values(a)[0].qid);
        const hm = h => h == null ? '' : h ? '猜中了' : '没猜中';
        return `<div class="entry"><div class="hd"><span>默契题<span class="tag">揭晓</span></span><span>${dateLabel(it.date)}</span></div><p>${esc(q ? q.q : '')}</p>
          <p class="ans">你：${esc(a[me] ? a[me].ans : '')}　${esc(taName())}：${esc(pa && a[pa] ? a[pa].ans : '')}<br>你${hm(hitOf(it.date, me)) || '待判'} · ${esc(taName())}${hm(hitOf(it.date, pa)) || '待判'}</p></div>`; }
      const c = it.c, hit = c.opts ? c.guess === c.ans : c.ok;
      return `<div class="entry" data-act="custom-open" data-arg="${c.cid}"><div class="hd"><span>${esc(nameOf(c.from))}出的题<span class="tag">揭晓</span></span><span>${whenLabel(c.at)}</span></div><p>${esc(c.q)}</p>
        <p class="ans">${esc(nameOf(c.to))}：${esc(c.ans)} · ${esc(nameOf(c.from))}猜「${esc(c.guess)}」${hit == null ? '' : hit ? '，猜中了' : '，没猜中'}</p></div>`;
    }).join('')}`;
  hydrateImgs(el);
}
const imgCache = new Map();
async function imgURL(key) {
  if (imgCache.has(key)) return imgCache.get(key);
  let blob = await DB.get('blobs', key);
  if (!blob) { const box = await GH.raw(`images/${key}.json`); blob = new Blob([await Crypto.decBytes(dataKey, box)], { type: 'image/jpeg' }); await DB.put('blobs', key, blob); }
  const u = URL.createObjectURL(blob); imgCache.set(key, u); return u;
}
async function hydrateImgs(root) {
  for (const img of $$('img[data-img]', root)) { if (img.src) continue; try { img.src = await imgURL(img.dataset.img + '-t'); } catch (e) { img.classList.add('broken'); } }
}
function loadImgEl(file) { return new Promise((res, rej) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('读不了这张图')); im.src = u; }); }
async function shrink(im, max, q) {
  const s = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.round(im.naturalWidth * s), h = Math.round(im.naturalHeight * s);
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, 0, 0, w, h);
  return { blob: await new Promise(r => c.toBlob(r, 'image/jpeg', q)), w, h };
}
function openComposer(src, wantPhoto) {
  const files = [];
  const srcObj = src ? JSON.parse(src) : null;
  const p = sheet(`<h4>${srcObj ? `「${esc(srcObj.item)}」${esc(srcObj.memo)}` : '记一下'}</h4>
    <div class="thumbs" id="th"></div><input type="file" id="fi" accept="image/*" multiple hidden>
    <button class="btn ghost wide" id="addPic">${ICON.cam} 加照片</button>
    <textarea class="in" id="nt" rows="2" maxlength="300" placeholder="一句话就够，不写也行"></textarea>
    <button class="btn wide" id="nGo">记下来</button>`, { cls: 'tall' });
  const fi = p.querySelector('#fi'), th = p.querySelector('#th');
  const draw = () => { th.innerHTML = files.map((f, i) => `<div class="tb"><img src="${f.url}"><button data-i="${i}">×</button></div>`).join(''); };
  th.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { files.splice(+b.dataset.i, 1); draw(); } });
  p.querySelector('#addPic').onclick = () => fi.click();
  fi.onchange = () => { for (const f of fi.files) if (files.length < MAX_IMGS) files.push({ f, url: URL.createObjectURL(f) }); fi.value = ''; draw(); };
  if (wantPhoto) setTimeout(() => fi.click(), 50);
  p.querySelector('#nGo').onclick = async () => {
    const text = p.querySelector('#nt').value.trim();
    if (!text && !files.length && !srcObj) { toast('写一句或者加张照片'); return; }
    const btn = p.querySelector('#nGo'); btn.disabled = true; btn.textContent = files.length ? '正在处理照片…' : '正在记…';
    try {
      const imgs = [];
      for (const { f } of files) {
        const im = await loadImgEl(f), id = 'm' + rand(10);
        const full = await shrink(im, 1600, 0.82), thumb = await shrink(im, 480, 0.72);
        for (const [key, b] of [[id, full.blob], [id + '-t', thumb.blob]]) {
          const u8 = new Uint8Array(await b.arrayBuffer());
          await DB.put('blobs', key, b);
          await Outbox.add(`images/${key}.json`, { v: 1, k: 'd', ...(await Crypto.encBytes(dataKey, u8)) });
        }
        imgs.push({ id, w: full.w, h: full.h });
      }
      await emit('note.add', { id: 'n' + rand(8), text, imgs, src: srcObj }, { push: { to: 'other', kind: 'note', title: '一起记', body: `${S.name || '对方'}记了一条${text ? '：' + text.slice(0, 30) : imgs.length ? '（' + imgs.length + ' 张照片）' : ''}` } });
      closeSheet(); if (TAB !== 'note' && !srcObj) { TAB = 'note'; render(); } toast('记下了');
    } catch (e) { btn.disabled = false; btn.textContent = '记下来'; toast(e.message || '没记上'); }
  };
}
async function viewImg(id) {
  const m = document.createElement('div'); m.className = 'viewer'; m.innerHTML = '<div class="spin">加载中…</div>'; m.onclick = () => m.remove(); document.body.appendChild(m);
  try { const u = await imgURL(id); m.innerHTML = `<img src="${u}" alt="">`; } catch (e) { m.innerHTML = '<div class="spin">这张图还没传上来，稍后再看</div>'; }
}
function noteMenu(id) {
  sheet(`<h4>这条记录</h4><button class="btn ghost danger wide" id="dGo">删除</button><button class="skip" data-act="close">取消</button>`, { onMount: p => {
    p.querySelector('#dGo').onclick = async () => { await emit('note.del', { id }); closeSheet(); };
  } });
}

// ---------- 日子 ----------
function renderDays() {
  const el = $('#s-days'), td = today();
  const rows = Object.values(ST.days).map(d => ({ d, o: nextOcc(d) }));
  const sec = (kind, title) => {
    let list = rows.filter(r => r.d.kind === kind);
    const past = kind === 'count' ? list.filter(r => !r.o) : [];
    list = list.filter(r => r.o).sort((a, b) => a.o.n - b.o.n);
    if (!list.length && !past.length) return '';
    const row = r => { const d = r.d, o = r.o;
      const sub = d.kind === 'anniv' ? `${d.lunar ? Lunar.label(d.lm, d.ld, false) + ' · 今年是 ' + dateLabel(o.date) : dateLabel(o.date)}${annivYears(d, o.date) ? ' · ' + annivYears(d, o.date) : ''}`
        : d.kind === 'remind' ? `${({ none: dateLabel(o.date), daily: '每天', weekly: '每周' + WD[weekday(d.date)], monthly: '每月 ' + +d.date.slice(8, 10) + ' 号', yearly: '每年 ' + dateLabel(d.date) })[d.repeat || 'none']} ${d.time || ''} · ${dayWho(d)}`
        : `${dateLabel(d.date)} 周${WD[weekday(d.date)]}`;
      return `<div class="day" data-act="day-edit" data-arg="${d.id}"><div class="n">${o ? (o.n === 0 ? '<b class="today">今天</b>' : `<b>${o.n}</b><span>天后</span>`) : `<b class="past">${dayNum(td) - dayNum(d.date)}</b><span>天前</span>`}</div>
        <div class="tx">${esc(d.title)}${d.lunar ? '<span class="tag">农历</span>' : ''}<small>${sub}</small></div></div>`; };
    return `<div class="sec">${title}</div><div class="list">${list.map(row).join('')}${past.length ? `<button class="fold" data-act="fold-past">已过的（${past.length}）${showPast ? '收起' : ''}</button>${showPast ? past.map(row).join('') : ''}` : ''}</div>`;
  };
  const body = sec('count', '倒数') + sec('anniv', '纪念日') + sec('remind', '提醒');
  el.innerHTML = `<div class="title">日子</div>${body || '<p class="empty">还没有日子。生日、纪念日、要一起盼的事、要提醒的事，都可以加在这里。</p>'}
    <button class="add" data-act="day-new">${ICON.plus}加倒数、纪念日或提醒</button>
    <p class="hint2">提醒现在由 GitHub 每小时发一次，会在整点附近到；MBP 接手后精确到分钟。</p>`;
}
function openDay(id) {
  const d = id ? ST.days[id] : { kind: 'anniv', title: '', date: today(), time: '09:00', repeat: 'none', to: 'both' };
  if (!d) return;
  const ta = esc(taName()), pa = partnerId();
  const lm = d.lm || 1, ld = d.ld || 1;
  const p = sheet(`<h4>${id ? '改一下' : '加一个日子'}</h4>
    <div class="seg" id="dk">${[['count', '倒数'], ['anniv', '纪念日'], ['remind', '提醒']].map(([k, n]) => `<button data-k="${k}" class="${d.kind === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <label>名字</label><input class="in" id="dt" maxlength="20" value="${esc(d.title)}" placeholder="比如：去日本 / TA 的生日 / 交房租">
    <div data-show="anniv"><div class="seg sm" id="cal"><button data-c="solar" class="${d.lunar ? '' : 'on'}">公历</button><button data-c="lunar" class="${d.lunar ? 'on' : ''}">农历</button></div></div>
    <div data-show="count remind solar"><label id="dlab">日期</label><input class="in" type="date" id="dd" value="${esc(d.date || today())}"></div>
    <div data-show="lunar"><label>农历日期</label><div class="row2"><select class="in" id="lm">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${lm === i + 1 ? 'selected' : ''}>${Lunar.label(i + 1, 1, false).slice(0, -2)}</option>`).join('')}</select>
      <select class="in" id="ld">${Array.from({ length: 30 }, (_, i) => `<option value="${i + 1}" ${ld === i + 1 ? 'selected' : ''}>${Lunar.label(1, i + 1, false).slice(2)}</option>`).join('')}</select></div>
      <label>哪一年（农历年，可不填）</label><input class="in" id="ly" inputmode="numeric" maxlength="4" value="${esc(d.ly || '')}" placeholder="比如 1996"></div>
    <div data-show="anniv"><label class="ck"><input type="checkbox" id="bd" ${d.bday ? 'checked' : ''}> 这是生日（显示几岁）</label>
      <label class="ck" data-show="solar"><input type="checkbox" id="ny" ${d.noyear ? 'checked' : ''}> 不记得是哪一年</label></div>
    <div data-show="remind"><div class="row2"><div><label>时间</label><input class="in" type="time" id="tm" value="${esc(d.time || '09:00')}"></div>
      <div><label>重复</label><select class="in" id="rp">${[['none', '不重复'], ['daily', '每天'], ['weekly', '每周'], ['monthly', '每月'], ['yearly', '每年']].map(([k, n]) => `<option value="${k}" ${(d.repeat || 'none') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
      <label>提醒谁</label><select class="in" id="to"><option value="both">两个人</option><option value="${S.pid}" ${d.to === S.pid ? 'selected' : ''}>只提醒我</option>${pa ? `<option value="${pa}" ${d.to === pa ? 'selected' : ''}>只提醒${ta}</option>` : ''}</select></div>
    <div class="row2"><button class="btn" id="dGo">保存</button>${id ? '<button class="btn ghost danger" id="dRm">删除</button>' : '<button class="btn ghost" data-act="close">取消</button>'}</div>`, { cls: 'tall' });
  let kind = d.kind, cal = d.lunar ? 'lunar' : 'solar';
  const sync = () => { $$('[data-show]', p).forEach(x => { const w = x.dataset.show.split(' '); x.classList.toggle('hidden', !w.some(k => k === kind || (kind === 'anniv' && k === cal))); });
    $$('[data-show="count remind solar"]', p).forEach(x => x.classList.toggle('hidden', kind === 'anniv' && cal === 'lunar'));
    p.querySelector('#dlab').textContent = kind === 'remind' ? '从哪天开始' : '日期'; };
  p.querySelector('#dk').onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; kind = b.dataset.k; $$('#dk button', p).forEach(x => x.classList.toggle('on', x === b)); sync(); };
  p.querySelector('#cal').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; cal = b.dataset.c; $$('#cal button', p).forEach(x => x.classList.toggle('on', x === b)); sync(); };
  sync();
  p.querySelector('#dGo').onclick = async () => {
    const title = p.querySelector('#dt').value.trim(); if (!title) { toast('起个名字'); return; }
    const day = { kind, title };
    if (kind === 'anniv' && cal === 'lunar') Object.assign(day, { lunar: true, lm: +p.querySelector('#lm').value, ld: +p.querySelector('#ld').value, ly: +p.querySelector('#ly').value || null, bday: p.querySelector('#bd').checked });
    else { day.date = p.querySelector('#dd').value; if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date)) { toast('选个日期'); return; } }
    if (kind === 'anniv' && cal === 'solar') Object.assign(day, { bday: p.querySelector('#bd').checked, noyear: p.querySelector('#ny').checked });
    if (kind === 'remind') Object.assign(day, { time: p.querySelector('#tm').value || '09:00', repeat: p.querySelector('#rp').value, to: p.querySelector('#to').value });
    await emit('day.set', { id: id || 'd' + rand(8), day }, id ? {} : { push: { to: 'other', kind: 'remind', title: '日子', body: `${S.name || '对方'}加了${({ count: '倒数', anniv: '纪念日', remind: '提醒' })[kind]}：${title}` } });
    closeSheet(); toast('存好了');
  };
  if (id) p.querySelector('#dRm').onclick = async () => { await emit('day.del', { id }); closeSheet(); };
}
// 接下来 30 天要发的提醒，写进 push/sched.json（内容加密），GitHub 每小时发到点的
let schedBusy = false, schedAgain = false;
async function updateSchedule(force) {
  if (!ST || !S || !S.pid) return;
  if (schedBusy) { schedAgain = true; return; }   // 正在写：写完再按最新状态算一遍
  schedBusy = true;
  try {
    const from = today(), all = Object.keys(ST.persons), entries = [];
    for (const d of Object.values(ST.days)) {
      for (let k = 0; k <= 37; k++) {
        const s = addDays(from, k); if (!occursOn(d, s)) continue;
        const to = d.kind === 'remind' && d.to && d.to !== 'both' ? [d.to] : all;
        const yrs = d.kind === 'anniv' ? annivYears(d, s) : '';
        const slots = d.kind === 'remind' ? [[s, d.time || '09:00', `提醒：${d.title}`]]
          : d.kind === 'anniv' ? [[addDays(s, -7), '09:00', `7 天后是${d.title}`], [addDays(s, -1), '09:00', `明天是${d.title}`], [s, '09:00', `今天是${d.title}${yrs ? '（' + yrs + '）' : ''}`]]
          : [[addDays(s, -1), '09:00', `明天：${d.title}`], [s, '09:00', `今天：${d.title}`]];
        for (const [day, hm, body] of slots) { const at = bjTime(day, hm); if (at < Date.now() - 60e3 || day > addDays(from, 30)) continue; entries.push({ id: `${d.id}-${day}-${hm}`, at, to, body }); }
      }
    }
    entries.sort((a, b) => a.at - b.at);
    const sig = JSON.stringify(entries.map(e => [e.id, e.at, e.to, e.body])), last = getJ('duo1sched', {});
    if (!force && last.sig === sig && Date.now() - (last.t || 0) < 3 * 864e5) return;
    const items = [];
    for (const e of entries) items.push({ id: e.id, at: e.at, to: e.to, kind: 'remind', box: await Crypto.enc(dataKey, { title: '小A', body: e.body }) });
    await Outbox.add('push/sched.json', { v: 1, by: S.dev, at: Date.now(), items }, 'replace');
    setJ('duo1sched', { sig, t: Date.now() });
  } finally { schedBusy = false; if (schedAgain) { schedAgain = false; updateSchedule(); } }
}

// ---------- 状态、戳一下 ----------
function openStatus() {
  const cur = ST.status[S.pid];
  sheet(`<h4>我的状态</h4><p>会一直显示在${esc(taName())}的首页，直到你改掉。</p>
    <div class="opts wrap">${STATUSES.map(s => `<button class="opt${cur && cur.text === s ? ' on' : ''}" data-s="${s}">${s}</button>`).join('')}</div>
    <label>或者自己写</label><input class="in" id="sc" maxlength="12" placeholder="比如：在排队买奶茶">
    <div class="row2"><button class="btn" id="sGo">用这个</button><button class="btn ghost" id="sClr">清掉状态</button></div>`, { onMount: p => {
      p.querySelector('.opts').onclick = async e => { const b = e.target.closest('[data-s]'); if (!b) return; await emit('status', { text: b.dataset.s }); closeSheet(); };
      p.querySelector('#sGo').onclick = async () => { const v = p.querySelector('#sc').value.trim(); if (!v) return; await emit('status', { text: v }); closeSheet(); };
      p.querySelector('#sClr').onclick = async () => { await emit('status', { text: '' }); closeSheet(); };
    } });
}
async function poke(text) {
  const pa = partnerId(); if (!pa) return;
  await emit('poke', { to: pa, text }, { push: { to: 'other', kind: 'poke', title: S.name || '小A', body: text } });
  toast(`戳了${taName()}：${text}`);
}
function pokeCustom(title) {
  sheet(`<h4>${title || '写一句给' + esc(taName())}</h4><div class="opts wrap">${POKES.map(p => `<button class="opt" data-s="${p}">${p}</button>`).join('')}</div>
    <input class="in" id="pc" maxlength="30" placeholder="自己写一句"><button class="btn wide" id="pGo">发出去</button>`, { onMount: p => {
      p.querySelector('.opts').onclick = async e => { const b = e.target.closest('[data-s]'); if (!b) return; closeSheet(); await poke(b.dataset.s); };
      p.querySelector('#pGo').onclick = async () => { const v = p.querySelector('#pc').value.trim(); if (!v) return; closeSheet(); await poke(v); };
    } });
}

// ---------- 推送 ----------
const pushOK = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
async function saveSub(sub) {
  await Outbox.add(`push/subs/${S.dev}.json`, { dev: S.dev, pid: S.pid, name: S.name, sub: sub.toJSON(), mute: getJ('duo1mute', []), at: Date.now() }, 'replace');
  S.subPid = S.pid; S.subAt = Date.now(); saveS();
}
async function pushOn() {
  if (!pushOK()) { toast(standalone() ? '这台手机不支持网页推送' : '要从主屏幕图标打开才能开通知'); return; }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast(perm === 'denied' ? '通知被拒绝了：去 设置 → 通知 → 小A 打开' : '没开启'); return; }
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8url(S.vapid) });
  await saveSub(sub); toast('通知开好了');
}
async function refreshSub() {   // 测试页登记的没有 pid；每 20 天重登一次，防止苹果那边换了地址
  try { if (!pushOK() || Notification.permission !== 'granted') return;
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (!sub) return;
    if (S.subPid !== S.pid || Date.now() - (S.subAt || 0) > 20 * 864e5) await saveSub(sub); } catch (e) {}
}

// ---------- 设置 ----------
function openSettings() {
  const theme = getJ('duo1theme', 'A'), mute = getJ('duo1mute', []);
  const perm = pushOK() ? Notification.permission : 'none';
  const p = sheet(`<h4>设置</h4>
    <div class="set"><label>我的称呼</label><div class="row2"><input class="in" id="myName" maxlength="8" value="${esc(ST.persons[S.pid] ? ST.persons[S.pid].name : S.name)}"><button class="btn ghost" id="nameGo">改</button></div></div>
    <div class="set"><label>在一起的日期</label><div class="row2"><input class="in" type="date" id="since" value="${esc(ST.cfg.since || '')}"><button class="btn ghost" id="sinceGo">保存</button></div></div>
    <div class="set"><label>风格</label><div class="seg" id="th">${[['A', '原生'], ['B', '手账'], ['C', '合照']].map(([k, n]) => `<button data-t="${k}" class="${theme === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div id="heroBox" class="${theme === 'C' ? '' : 'hidden'}"><input type="file" id="heroIn" accept="image/*" hidden><button class="btn ghost wide" id="heroGo">选首页合照（只存在这台手机上）</button></div></div>
    <div class="set"><label>通知</label>${perm === 'granted' ? `<p class="hint2" style="margin:0 0 6px">已开启。想收哪些：</p>
      ${KINDS.map(([k, n]) => `<label class="ck"><input type="checkbox" data-mute="${k}" ${mute.includes(k) ? '' : 'checked'}> ${n}</label>`).join('')}`
      : `<button class="btn wide" id="pushGo">开启通知</button><p class="hint2">${perm === 'denied' ? '之前被拒绝了：去 iPhone 设置 → 通知 → 小A 打开。' : perm === 'none' ? '要从主屏幕的图标打开才能开通知。' : ''}</p>`}</div>
    <div class="set"><label>同步</label><p class="hint2" style="margin:0">${Net.lastSync ? '上次同步 ' + clock(Net.lastSync) : '还没同步'}${Outbox.count ? ` · 待发送 ${Outbox.count} 项` : ''}${Net.state !== 'ok' ? ' · ' + esc(Net.msg) : ''}</p></div>
    <p class="foot">小A ${VER} · <a href="#" id="reset">退出登录</a></p>`, { cls: 'tall' });
  p.querySelector('#nameGo').onclick = async () => { const v = p.querySelector('#myName').value.trim(); if (!v) return; await emit('person', { pid: S.pid, name: v }); S.name = v; saveS(); const reg = pushOK() && Notification.permission === 'granted' && await navigator.serviceWorker.ready; const sub = reg && await reg.pushManager.getSubscription(); if (sub) await saveSub(sub); toast('改好了'); };
  p.querySelector('#sinceGo').onclick = async () => { const v = p.querySelector('#since').value; if (!v) return; await emit('cfg', { key: 'since', value: v }); toast('存好了'); };
  p.querySelector('#th').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; applyTheme(b.dataset.t); $$('#th button', p).forEach(x => x.classList.toggle('on', x === b)); p.querySelector('#heroBox').classList.toggle('hidden', b.dataset.t !== 'C'); render(); };
  p.querySelector('#heroGo').onclick = () => p.querySelector('#heroIn').click();
  p.querySelector('#heroIn').onchange = async e => { const f = e.target.files[0]; if (!f) return; const im = await loadImgEl(f), { blob } = await shrink(im, 1600, 0.85); await DB.put('blobs', 'hero', blob); hydrateHero(); toast('换好了'); };
  const pg = p.querySelector('#pushGo'); if (pg) pg.onclick = async () => { await pushOn(); closeSheet(); openSettings(); };
  $$('[data-mute]', p).forEach(cb => cb.onchange = async () => { const m = $$('[data-mute]', p).filter(x => !x.checked).map(x => x.dataset.mute); setJ('duo1mute', m);
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (sub) await saveSub(sub); });
  p.querySelector('#reset').onclick = async e => { e.preventDefault(); if (!confirm('退出后要重新输入密码。确定？')) return;
    for (const k of ['duo1', 'duo0', 'duo1sched']) localStorage.removeItem(k); for (const s of ['events', 'outbox', 'kv']) await DB.clear(s); location.reload(); };
}

// ---------- 点按 ----------
const ACT = {
  close: closeSheet, settings: openSettings, status: openStatus,
  poke: a => poke(a.dataset.text), 'poke-custom': () => pokeCustom(), 'poke-reply': a => { ackKey(a.dataset.key); pokeCustom('回一个'); },
  ack: a => ackKey(a.dataset.key),
  quiz: openQuiz, 'quiz-nudge': () => poke('快来答今天的默契题'), 'custom-new': openCustomNew, 'custom-open': a => openCustom(a.dataset.arg),
  'list-chip': a => { LIST = a.dataset.arg; showDone = false; render(); }, 'list-new': newList, 'list-manage': manageList,
  'item-tick': a => tickItem(a.dataset.arg), 'item-menu': a => itemMenu(a.dataset.arg), fold: () => { showDone = !showDone; render(); },
  'priv-go': privGo,
  'note-new': a => { closeSheet(); openComposer(a.dataset.src, a.dataset.arg === 'photo'); }, 'note-menu': a => noteMenu(a.dataset.arg), 'img-view': a => viewImg(a.dataset.arg),
  'day-new': () => openDay(null), 'day-edit': a => openDay(a.dataset.arg), 'fold-past': () => { showPast = !showPast; render(); },
};
function ackKey(k) { const a = getJ('duo1ack', {}); a[k] = Date.now(); for (const [x, t] of Object.entries(a)) if (Date.now() - t > 40 * 864e5) delete a[x]; setJ('duo1ack', a); render(); }
document.addEventListener('click', e => {
  const t = e.target.closest('#tabs button'); if (t) { TAB = t.dataset.tab; scrollTo(0, 0); render(); return; }
  const a = e.target.closest('[data-act]'); if (!a) return;
  const f = ACT[a.dataset.act]; if (f) { e.preventDefault(); Promise.resolve(f(a, e)).catch(err => toast(err.message || String(err))); }
});
boot();
