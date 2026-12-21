/* OFFLINE mode (PC at the shop, no internet).
   - Every list the app reads is also saved on this PC (IndexedDB). With no internet the saved copy is shown.
   - A POS bill made with no internet is kept on this PC ("Sync baki") and sent to the ERP by itself when internet is back.
   - Nothing is ever deleted or overwritten: a bill that the server refuses stays in the list with the reason. */

const DB = 'cc-offline-v1';
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') return rej(new Error('no idb'));
    const q = indexedDB.open(DB, 1);
    q.onupgradeneeded = () => { const d = q.result; d.createObjectStore('kv'); d.createObjectStore('q', { keyPath: 'id' }); };
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
  dbp.catch(() => { dbp = null; });
  return dbp;
}
function tx(store, mode, fn) {
  return db().then(d => new Promise((res, rej) => {
    const t = d.transaction(store, mode), s = t.objectStore(store); let out; const r = fn(s);
    if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }));
}
export const kvGet = k => tx('kv', 'readonly', s => s.get(k)).catch(() => undefined);
export const kvPut = (k, v) => tx('kv', 'readwrite', s => s.put(v, k)).catch(() => { });
const qAll = () => tx('q', 'readonly', s => s.getAll()).then(x => x || []).catch(() => []);
const qPut = r => tx('q', 'readwrite', s => s.put(r));
const qDel = id => tx('q', 'readwrite', s => s.delete(id)).catch(() => { });

/* ---------- state ---------- */
export const OFF = { on: false, waiting: 0, failed: 0, list: [], synced: [], used: new Set(), warm: '', why: '' };
const subs = new Set();
export const offSub = f => { subs.add(f); return () => subs.delete(f); };
const notify = () => subs.forEach(f => { try { f(); } catch (e) { } });
let ver = 0; export const offVer = () => ver;
async function refresh() {
  const L = (await qAll()).sort((a, b) => a.at - b.at);
  OFF.list = L; OFF.waiting = L.filter(x => x.status !== 'fail').length; OFF.failed = L.filter(x => x.status === 'fail').length;
  ver++; notify();
}
function setOn(v) { if (OFF.on !== v) { OFF.on = v; ver++; notify(); } }

/* which reads are saved on this PC for offline use */
export const OFF_READ = /^(brec\.get|brec\.list|stock\.list|stock\.moves|prod\.list|prod\.all|prod\.get|cust\.list|cust\.search|ord\.list|ord\.get|pur\.list|pur\.get|serial\.list|serial\.item|serial\.free|quote\.list|quote\.get|quote\.dash|quote\.prod|scan|cash\.list|crm\.jobs|crm\.job|rep\.[a-z]+|dash|dash\.ops|aud\.list|print\.history|bootstrap)$/;
/* writes that may be kept for later */
export const OFF_QUEUE = /^(ord\.create)$/;

const keyOf = (user, action, payload) => 'r|' + user + '|' + action + '|' + JSON.stringify(payload || {});
const norm = s => String(s == null ? '' : s).toLowerCase();

/* save a successful read */
export function saveRead(user, action, payload, data) {
  if (!OFF_READ.test(action) || !user) return;
  try {
    kvPut(keyOf(user, action, payload), { t: Date.now(), d: data });
    if (action === 'quote.prod' && Array.isArray(data)) data.forEach(x => x && x.productId && kvPut('qp|' + user + '|' + x.productId, x));
  } catch (e) { }
}

/* answer a read with no internet */
export async function offlineRead(user, action, payload) {
  payload = payload || {};
  const hit = await kvGet(keyOf(user, action, payload));
  let d = hit ? hit.d : undefined;
  if (action === 'serial.free') {
    if (d === undefined) { const w = await kvGet('free|' + user + '|' + (payload.productId || '')); if (w) d = w.d; }
    if (Array.isArray(d)) d = d.filter(x => !OFF.used.has(x.itemId));
  } else if (action === 'quote.prod') {
    if (d === undefined) { const o = []; for (const id of (payload.ids || [])) { const r = await kvGet('qp|' + user + '|' + id); if (r) o.push(r); } if (o.length) d = o; }
  } else if (action === 'cust.search') {
    if (d === undefined) {
      const l = await kvGet('custall|' + user), q = norm(payload.q), dg = q.replace(/\D/g, '');
      if (l && l.d) d = l.d.filter(c => (dg.length >= 3 && String(c.mobile || '').indexOf(dg) >= 0) || norm(c.name).indexOf(q) >= 0).slice(0, 10);
    }
  } else if (action === 'scan') {
    if (d === undefined) {
      const l = await kvGet('items|' + user), c = norm(payload.code);
      const it = l && l.d && l.d.find(x => [x.itemId, x.serial, x.barcode].some(v => v && norm(v) === c));
      if (it && !OFF.used.has(it.itemId)) d = { kind: 'ITEM', code: payload.code, product: null, item: it };
    }
  }
  if (d === undefined) return { miss: true };
  return { data: d, t: hit ? hit.t : 0 };
}

/* ---------- internet check ---------- */
let probeUrl = '', onBack = null, probing = null;
let fails = 0;
export function offAlive() { fails = 0; OFF.why = ''; if (OFF.on) { setOn(false); try { onBack && onBack(); } catch (e) { } } }
export function probeNow(force) {
  if (probing) return probing;
  probing = (async () => {
    let ok = false;
    try {
      const ac = typeof AbortController !== 'undefined' ? new AbortController() : null, tm = setTimeout(() => ac && ac.abort(), 12000);
      /* any answer from the server (even an error page) proves the internet works */
      await fetch(probeUrl + (probeUrl.indexOf('?') < 0 ? '?' : '&') + 'p=' + Date.now(), { cache: 'no-store', signal: ac ? ac.signal : undefined });
      clearTimeout(tm); ok = true;
    } catch (e) { ok = false; OFF.why = String((e && e.name) || e).slice(0, 40); }
    if (ok) { fails = 0; OFF.why = ''; } else fails++;
    const was = OFF.on;
    if (ok) setOn(false); else if (force || fails >= 2) setOn(true);
    if (ok && (was || OFF.waiting)) { try { onBack && onBack(); } catch (e) { } }
    return ok;
  })();
  probing.then(() => { probing = null; }, () => { probing = null; });
  return probing;
}
export function offStart(url, backFn) {
  probeUrl = url; onBack = backFn;
  window.addEventListener('online', () => probeNow());
  window.addEventListener('offline', () => probeNow());
  setInterval(() => probeNow(), 15000);
  kvGet('used').then(u => { if (Array.isArray(u)) u.forEach(x => OFF.used.add(x)); });
  kvGet('synced').then(s => { if (Array.isArray(s)) { OFF.synced = s; notify(); } });
  refresh();
}

/* ---------- bill queue ---------- */
let seqLock = Promise.resolve();
export function queueBill(user, action, payload, rid, label) {
  const run = async () => {
    const s = ((await kvGet('seq')) || 0) + 1; await kvPut('seq', s);
    const rec = { id: rid, no: 'OFFLINE-' + s, action, payload: JSON.parse(JSON.stringify(payload)), at: Date.now(), status: 'wait', err: '', user, label: label || '' };
    delete rec.payload._rid;
    await qPut(rec);
    (payload.lines || []).forEach(l => { if (l.itemId) OFF.used.add(l.itemId); });
    await kvPut('used', Array.from(OFF.used));
    await refresh();
    return rec;
  };
  const p = seqLock.then(run); seqLock = p.catch(() => { });
  return p;
}
export async function retryFailed() { const L = await qAll(); for (const q of L) if (q.status === 'fail') { q.status = 'wait'; q.err = ''; await qPut(q); } await refresh(); }

let syncing = false;
/* run(action, payload) -> raw server answer {ok,...}; throws on network problem */
export async function syncQueue(run, done) {
  if (syncing) return; syncing = true; let n = 0;
  try {
    const L = (await qAll()).filter(x => x.status !== 'fail').sort((a, b) => a.at - b.at);
    for (const q of L) {
      let r;
      try { r = await run(q.action, Object.assign({}, q.payload, { _rid: q.id })); } catch (e) { break; }
      if (r && r.ok) {
        n++;
        const id = r.data && (r.data.orderId || r.data.id || r.data.sid || r.data.recId || r.data.purchaseId);
        OFF.synced = [{ no: q.no, id: id || '', label: q.label, at: Date.now() }].concat(OFF.synced).slice(0, 30);
        await kvPut('synced', OFF.synced);
        (q.payload.lines || []).forEach(l => { if (l.itemId) OFF.used.delete(l.itemId); });
        await kvPut('used', Array.from(OFF.used));
        await qDel(q.id);
      } else if (r && r.code === 'AUTH') { break; }
      else if (r && /busy/i.test(r.error || '')) { break; }
      else { q.status = 'fail'; q.err = (r && r.error) || 'Server e na padi'; await qPut(q); }
    }
  } finally { syncing = false; await refresh(); }
  if (n && done) { try { done(n); } catch (e) { } }
}

/* ---------- get ready for offline (runs quietly while internet is on) ---------- */
let warming = false;
export async function warmUp(user, api) {
  if (warming || OFF.on || !user) return; warming = true;
  const step = async f => { try { await f(); } catch (e) { } };   /* one step failing (no permission for this role) must not stop the others */
  let np = 0, ni = 0, nc = 0;
  try {
    OFF.warm = 'Offline taiyari chalu…'; notify();
    await step(async () => {
      const all = await api('prod.all', {}, { loader: false });
      const rows = (all && all.rows) || []; np = rows.length;
      const ids = rows.filter(p => p.stock && p.stock.available > 0).map(p => p.ProductID);
      for (let i = 0; i < ids.length; i += 40) { await step(() => api('quote.prod', { ids: ids.slice(i, i + 40) }, { loader: false })); }
    });
    await step(async () => {
      const items = [];
      for (let pg = 1; pg <= 30; pg++) {
        const r = await api('serial.list', { status: 'Available', page: pg, size: 100 }, { loader: false });
        (r.rows || []).forEach(x => items.push(x));
        if (!r.rows || r.rows.length < 100 || items.length >= (r.total || 0)) break;
      }
      const by = {}; items.forEach(x => { (by[x.productId] = by[x.productId] || []).push({ itemId: x.itemId, serial: x.serial, barcode: x.barcode }); });
      for (const pid of Object.keys(by)) await kvPut('free|' + user + '|' + pid, { t: Date.now(), d: by[pid] });
      await kvPut('items|' + user, { t: Date.now(), d: items }); ni = items.length;
    });
    await step(async () => {
      const cust = [];
      for (let pg = 1; pg <= 40; pg++) {
        const r = await api('cust.list', { page: pg, size: 100 }, { loader: false });
        (r.rows || []).forEach(x => cust.push(x));
        if (!r.rows || r.rows.length < 100 || cust.length >= (r.total || 0)) break;
      }
      await kvPut('custall|' + user, { t: Date.now(), d: cust }); nc = cust.length;
    });
    await kvPut('warm|' + user, Date.now());
    OFF.warm = 'Offline taiyar: ' + np + ' product, ' + ni + ' serial, ' + nc + ' customer';
  } catch (e) { OFF.warm = ''; }
  warming = false; notify();
}
export const warmAt = user => kvGet('warm|' + user);
