/* C COMPUTER ERP: opens the saved copy of the app instantly, and refreshes it in the background for next time. Only the app page is saved; data always comes live. */
const CK = 'cc-erp-shell-v1';
self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CK).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || r.mode !== 'navigate') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;
  const key = new Request(new URL('./', self.registration.scope).href);
  e.respondWith((async () => {
    const c = await caches.open(CK), hit = await c.match(key);
    const net = fetch(r, { cache: 'no-store' }).then(res => { if (res && res.ok) c.put(key, res.clone()); return res; });
    if (hit) { e.waitUntil(net.catch(() => { })); return hit; }
    return net;
  })());
});
