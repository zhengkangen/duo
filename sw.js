// 小A 第 0 步测试。页面本身先走网络（方便更新），断网时用缓存；cfg.json、ping.txt 不缓存。
const CACHE = 'duo-t1';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== 'duo-log').map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || /\/(cfg\.json|ping\.txt)$/.test(url.pathname)) return;
  const key = req.mode === 'navigate' ? './index.html' : req;
  e.respondWith(fetch(req).then(async res => {
    if (res.ok && res.type === 'basic') { const c = await caches.open(CACHE); await c.put(key, res.clone()); }
    return res;
  }).catch(() => caches.match(key, { ignoreSearch: true, cacheName: CACHE }).then(hit =>
    hit || new Response('离线，且还没有缓存过这个页面。', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }))));
});

// 推送：显示通知，并把收到的时间记下来（页面「测试结果」里读）
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  const trecv = Date.now();
  const took = d.treq ? `（从点按到收到 ${((trecv - d.treq) / 1000).toFixed(0)} 秒）` : '';
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || '小A', { body: (d.body || '有新消息') + took, tag: d.tag || 'duo', icon: 'icon-192.png', data: { url: './' } }),
    caches.open('duo-log').then(async c => {
      const k = new URL('pushlog', self.registration.scope), old = await c.match(k);
      const arr = old ? await old.json() : [];
      arr.push({ kind: d.kind, treq: d.treq, tsent: d.tsent, trecv });
      await c.put(k, new Response(JSON.stringify(arr.slice(-50)), { headers: { 'Content-Type': 'application/json' } }));
    }).catch(() => {})
  ]));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if ('focus' in c) return c.focus();
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || './');
  }));
});
