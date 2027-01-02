// 小A service worker：页面文件先走网络（方便更新），断网用缓存；推送内容在这里用数据钥匙解密。
const CACHE = 'duo-v1.0.2';
const ASSETS = ['./', './index.html', './css/app.css?v=1.0', './js/lunar.js?v=1.0', './js/core.js?v=1.0', './js/app.js?v=1.0',
  './content/questions.json', './manifest.webmanifest', './icon-180.png?v=3', './icon-192.png?v=3', './icon-512.png?v=3'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(ASSETS.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || /\/(cfg\.json|ping\.txt)$/.test(url.pathname)) return;
  const key = req.mode === 'navigate' ? './index.html' : req;
  e.respondWith(fetch(req).then(async res => {
    if (res.ok && res.type === 'basic') { const c = await caches.open(CACHE); await c.put(key, res.clone()); }
    return res;
  }).catch(() => caches.match(key, { cacheName: CACHE }).then(hit => hit || caches.match(key, { ignoreSearch: true, cacheName: CACHE })).then(hit =>
    hit || new Response('离线，且还没有缓存过这个页面。', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }))));
});

// ---------- 推送 ----------
function dataKey() {
  return new Promise(res => {
    const r = indexedDB.open('duo', 1);
    r.onupgradeneeded = () => { for (const s of ['kv', 'events', 'blobs', 'outbox']) r.result.createObjectStore(s); };
    r.onsuccess = () => { try { const g = r.result.transaction('kv').objectStore('kv').get('dk'); g.onsuccess = () => res(g.result || null); g.onerror = () => res(null); } catch (e) { res(null); } };
    r.onerror = () => res(null);
  });
}
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function decrypt(box) {
  const dk = await dataKey(); if (!dk || !box) return null;
  const key = await crypto.subtle.importKey('raw', b64d(dk), 'AES-GCM', false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(box.iv) }, key, b64d(box.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) {}
    let msg = null; try { msg = d.box ? await decrypt(d.box) : (d.title ? d : null); } catch (x) {}
    const title = (msg && msg.title) || '小A', body = (msg && msg.body) || '有一条新消息，点开看';
    await self.registration.showNotification(title, { body, tag: d.tag || d.kind || 'duo', icon: 'icon-192.png?v=3', badge: 'icon-192.png?v=3', data: { url: './' } });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if ('focus' in c) return c.focus();
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || './');
  }));
});
