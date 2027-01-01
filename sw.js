/* C COMPUTER ERP: opens the saved copy of the app instantly, and refreshes it in the background for next time. Only the app page is saved; data always comes live. */
const CK = 'cc-erp-shell-v1';
self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CK).map(k => caches.delete(k))))
  // Drop the saved page once, in case an older version saved the shop page in its place.
  .then(() => caches.open(CK)).then(c => c.delete(new URL('./', self.registration.scope).href))
  .then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || r.mode !== 'navigate') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;
  // The public shop website lives in /shop/ and must never be answered with the ERP page.
  const shop = new URL('shop/', self.registration.scope).pathname;
  const review = new URL('review/', self.registration.scope).pathname;
  if (u.pathname.startsWith(shop) || u.pathname.startsWith(review)) return;   // 31 Dec: the customer review page is separate too
  // 1 Jan 2027: only the ERP page itself is saved and answered from the saved copy; any other address (version.txt, a picture...) goes straight to the site.
  const root = new URL('./', self.registration.scope).pathname;
  if (u.pathname !== root && u.pathname !== root + 'index.html') return;
  const key = new Request(new URL('./', self.registration.scope).href);
  e.respondWith((async () => {
    const c = await caches.open(CK), hit = await c.match(key);
    const net = fetch(r, { cache: 'no-store' }).then(res => { if (res && res.ok && /html/.test(res.headers.get('content-type') || '')) c.put(key, res.clone()); return res; });
    // Never open a saved shop page as the ERP (older versions could save one by mistake).
    const hp = hit ? new URL(hit.url || key.url).pathname : '';
    if (hit && !hp.startsWith(shop) && !hp.startsWith(review)) { e.waitUntil(net.catch(() => { })); return hit; }
    return net;
  })());
});
/* tap on a notification: open / focus the ERP */
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.length ? l[0].focus() : self.clients.openWindow('./')));
});
/* real push from the server (works with the ERP closed) */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { }
  e.waitUntil(self.registration.showNotification(d.t || 'C COMPUTER ERP', { body: d.b || 'Navi notification', icon: 'icon-192.png', tag: 'cc-task', renotify: true }));
});
