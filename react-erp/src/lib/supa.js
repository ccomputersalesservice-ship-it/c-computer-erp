/* Supabase read client (test only - the live app still reads Google Sheets). No library, plain fetch. */
import { api, S, isAdmin, lastWriteAt, dbHook, DBW } from './core.js';
const VIEW = { erp_product_master: 'erp_v_product_master', erp_stock_register: 'erp_v_stock_register', erp_product_photos: 'erp_v_product_photos', erp_replace: 'erp_v_replace', erp_builds: 'erp_v_builds', erp_build_components: 'erp_v_build_components', erp_brec_main: 'erp_v_brec_main', erp_brec_parts: 'erp_v_brec_parts', erp_customers: 'erp_v_customers_lite', erp_serial_register: 'erp_v_serial_register', erp_sales_orders: 'erp_v_sales_orders_lite' };
export const SUPA_URL = 'https://feqjjixmxdtkfcfhzmln.supabase.co';
export const SUPA_KEY = 'sb_publishable_QQgMo3Knk2UUtiDVxhXx_w_pgOhE4OT';
let jwt = null, jwtAt = 0;
let tokP = null;
/* several lists start together: they all wait for ONE key request (was one slow server call each) */
function token() { if (jwt && Date.now() - jwtAt < 40 * 60 * 1000) return Promise.resolve(jwt); return tokP || (tokP = token0().finally(() => { tokP = null; })); }
async function token0() {
  if (jwt && Date.now() - jwtAt < 40 * 60 * 1000) return jwt;
  try {   /* reuse the key saved by the last page load (saves one slow server call at every start) */
    const o = JSON.parse(localStorage.getItem('ccJwt') || 'null');
    if (o && o.u && o.u === S.token && o.t && Date.now() - o.at < 30 * 60 * 1000) { jwt = o.t; jwtAt = o.at; return jwt; }
  } catch (e) { }
  /* staff whose role is not allowed a DB key: remember the "no" for 6 hours, so pages go straight to the sheet (no slow failed call each time) */
  try { const d = JSON.parse(localStorage.getItem('ccJwtNo') || 'null'); if (d && d.u === S.token && Date.now() - d.at < 6 * 3600 * 1000) throw new Error('DB off for this user'); } catch (e) { if (e.message === 'DB off for this user') throw e; }
  let r;
  try { r = await api('supa.token', {}, { loader: false, fresh: true }); }
  catch (e) { if (!isAdmin() && !e.net && !/^Something went wrong|busy|internet/i.test(e.message || '')) /* only a real "no", not a broken connection (that made staff slow for 6 hours) */ try { localStorage.setItem('ccJwtNo', JSON.stringify({ u: S.token, at: Date.now() })); } catch (x) { } throw e; }
  if (!r || !r.token) { if (!isAdmin()) try { localStorage.setItem('ccJwtNo', JSON.stringify({ u: S.token, at: Date.now() })); } catch (x) { } throw new Error('DB off for this user'); }
  jwt = r.token; jwtAt = Date.now(); try { localStorage.setItem('ccJwt', JSON.stringify({ t: jwt, u: S.token, at: jwtAt })); } catch (e) { }
  return jwt;
}
/** select('erp_product_master', {select:'name,category', limit:50, order:'name', filter:{active:'eq.YES'}}) */
export async function supaSelect(table, o) {
  o = o || {}; const q = [];
  q.push('select=' + encodeURIComponent(o.select || '*'));
  if (o.limit) q.push('limit=' + o.limit);
  if (o.offset) q.push('offset=' + o.offset);
  if (o.order) q.push('order=' + encodeURIComponent(o.order));
  Object.keys(o.filter || {}).forEach(k => q.push(encodeURIComponent(k) + '=' + encodeURIComponent(o.filter[k])));
  const tk = await token(), ac = typeof AbortController !== 'undefined' ? new AbortController() : null, tm = ac ? setTimeout(() => ac.abort(), 12000) : 0;   /* hanging database: give up after 12 s, the caller then uses the Google Sheet */
  let r; try { r = await fetch(SUPA_URL + '/rest/v1/' + table + '?' + q.join('&'), { headers: { apikey: SUPA_KEY, Authorization: 'Bearer ' + tk, Prefer: 'count=exact' }, signal: ac ? ac.signal : undefined }); } finally { clearTimeout(tm); }
  if (!r.ok) throw new Error('Database: ' + (await r.text()).slice(0, 160));
  const total = +((r.headers.get('content-range') || '').split('/')[1] || 0);
  return { rows: await r.json(), total };
}

/* ---------- Products list from the database (same result shape as Apps Script prod.list) ---------- */
const mem = {};
async function allRows(table0, select) {
  const table = isAdmin() ? table0 : (VIEW[table0] || table0);
  const m = mem[table]; if (m && Date.now() - m.at < 30000) return m.rows;
  let rows = [], off = 0;
  for (;;) { const r = await supaSelect(table, { select, limit: 1000, offset: off, order: '_row' }); rows = rows.concat(r.rows); if (r.rows.length < 1000) break; off += 1000; }
  mem[table] = { at: Date.now(), rows }; return rows;
}
export function supaClearCache() { Object.keys(mem).forEach(k => delete mem[k]); }
const nn = v => { const x = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isNaN(x) ? 0 : x; };
export const DB_DEFAULT = true; /* one-click rollback: set false and redeploy; per-browser override: localStorage ccDb 0/1 */
export const supaOn = () => { if (DBW.pending > 0 || Date.now() - DBW.badAt < 120000) return false; /* just saved something here: read live Sheets for 2 min so new data shows at once */ try { const v = localStorage.getItem('ccDb'); return v === '1' ? true : v === '0' ? false : DB_DEFAULT; } catch (e) { return DB_DEFAULT; } };
export async function prodListDb(p) {
  const q = String(p.q || '').trim().toLowerCase(), cat = p.category || '', st = p.status || 'active', low = !!p.low;
  const size = Math.min(Math.max(+p.size || 20, 5), 50), page = Math.max(+p.page || 1, 1);
  const [pm, sr, ph] = await Promise.all([
    allRows('erp_product_master', 'productid,name,category,brand,model,sku,barcode,description,reorderlevel,trackingtype,active,sellprice,createdat'),
    allRows('erp_stock_register', 'productid,physical,available,reserved,sold,returned,damaged'),
    allRows('erp_product_photos', 'productid,fileid')
  ]);
  if (!pm.length) throw new Error('DB empty');   // database copy not ready / paused: callers fall back to the Google Sheet
  const sm = {}; sr.forEach(s => { sm[s.productid] = s; });
  const pc = {}; ph.forEach(x => { if (x.fileid) pc[x.productid] = (pc[x.productid] || 0) + 1; });
  const toks = q.split(/\s+/).filter(Boolean);
  let rows = pm.filter(x => {
    if (!x.productid) return false;
    if (st === 'active' && x.active !== 'YES') return false;
    if (st === 'inactive' && x.active === 'YES') return false;
    if (cat && x.category !== cat) return false;
    if (toks.length) { const hay = [x.productid, x.name, x.category, x.brand, x.model, x.sku, x.barcode].join(' ').toLowerCase(); if (!toks.every(t => hay.indexOf(t) >= 0)) return false; }
    if (low) { const s = sm[x.productid]; if (!(nn(x.reorderlevel) > 0 && nn(s && s.available) <= nn(x.reorderlevel))) return false; }
    return true;
  });
  const inS = x => (nn((sm[x.productid] || {}).available) > 0 ? 0 : 1);
  rows.sort((a, b) => inS(a) - inS(b) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const total = rows.length;
  const out = rows.slice((page - 1) * size, page * size).map(x => {
    const s = sm[x.productid] || {};
    return { ProductID: x.productid, Name: x.name, Category: x.category, Brand: x.brand, Model: x.model, SKU: x.sku, Barcode: x.barcode, Description: x.description, ReorderLevel: nn(x.reorderlevel), TrackingType: x.trackingtype, Active: x.active, SellPrice: nn(x.sellprice), CreatedAt: x.createdat, stock: { physical: nn(s.physical), available: nn(s.available), reserved: nn(s.reserved), sold: nn(s.sold), returned: nn(s.returned), damaged: nn(s.damaged) }, photos: pc[x.productid] || 0 };
  });
  const totals = { physical: 0, available: 0, reserved: 0, damaged: 0 };
  rows.forEach(x => { const s = sm[x.productid]; if (s) { totals.physical += nn(s.physical); totals.available += nn(s.available); totals.reserved += nn(s.reserved); totals.damaged += nn(s.damaged); } });
  return { rows: out, total, totals, page, size };
}

/* ---------- Purchase list from the database (Admin only; same result shape as Apps Script pur.list) ---------- */
/* bill date, newest first (owner, 1 Jan 2027); same date: newest entry first */
const dateCmp = (a, b) => { const x = String(a || ''), y = String(b || ''); return x === y ? 0 : x < y ? 1 : -1; };
export async function purListDb(p) {
  const q = String(p.q || '').trim().toLowerCase(), st = String(p.status || '');
  const size = Math.min(Math.max(+p.size || 20, 5), 50), page = Math.max(+p.page || 1, 1);
  const [ph, pi, im] = await Promise.all([
    allRows('erp_purchases', 'purchaseid,vendor,billno,purchasedate,createdat,status,createdby,billfileid,note'),
    allRows('erp_purchase_items', 'purchaseid,qtyordered,qtyreceived,purchaseprice'),
    allRows('erp_purimp', 'purchaseid,grandtotal').catch(() => [])
  ]);
  const by = {}; pi.forEach(l => { (by[l.purchaseid] = by[l.purchaseid] || []).push(l); });
  const gt = {}; im.forEach(x => { if (x.purchaseid && nn(x.grandtotal) > 0) gt[x.purchaseid] = nn(x.grandtotal); });
  const toks = q.split(/\s+/).filter(Boolean);
  const rows = ph.filter(h => {
    if (!h.purchaseid || h.status === 'Deleted') return false;
    if (st && h.status !== st) return false;
    if (toks.length) { const hay = (h.purchaseid + ' ' + h.vendor + ' ' + h.billno).toLowerCase(); if (!toks.every(t => hay.indexOf(t) >= 0)) return false; }
    return true;
  });
  rows.sort((a, b) => (p.sort === 'date' ? dateCmp(a.purchasedate, b.purchasedate) : 0) || (a.purchaseid < b.purchaseid ? 1 : -1));
  return {
    total: rows.length, page, size,
    rows: rows.slice((page - 1) * size, page * size).map(h => {
      const ls = by[h.purchaseid] || []; let o = 0, r = 0, amt = 0;
      ls.forEach(l => { o += nn(l.qtyordered); r += nn(l.qtyreceived); amt += nn(l.qtyreceived) * nn(l.purchaseprice); });
      /* same rule as the server pur.list: typed bill total first, else GST-extra bills show price + 18% (estimate) */
      const nt = String(h.note || ''), bm = nt.match(/\[BILLTOTAL:\s*([0-9.]+)\]/), billTotal = bm ? parseFloat(bm[1]) : undefined;
      const gstAuto = /\[GST:[^\]]*(extra|alag)/i.test(nt) && !gt[h.purchaseid] && !billTotal ? Math.round(amt * 1.18) : undefined;
      return { purchaseId: h.purchaseid, vendor: h.vendor, billNo: h.billno, date: h.purchasedate, at: h.createdat || '', status: h.status, lines: ls.length, qtyOrdered: o, qtyReceived: r, by: h.createdby, hasBill: !!h.billfileid, amount: gt[h.purchaseid] || amt, billTotal, gstAuto };
    })
  };
}

/* ---------- Sales list from the database (Admin only; same result shape as Apps Script ord.list) ---------- */
export async function ordListDb(p) {
  const q = String(p.q || '').trim().toLowerCase(), st = String(p.status || ''), cid = String(p.customerId || '');
  const size = Math.min(Math.max(+p.size || 20, 5), 50), page = Math.max(+p.page || 1, 1);
  const [oh, ol, cu, pm] = await Promise.all([
    allRows('erp_sales_orders', 'orderid,orderdate,createdat,updatedat,status,customerid,total,staffname,note'),
    allRows('erp_sales_items', 'orderid,itemid,mfrserial,productid'),
    allRows('erp_customers', 'customerid,name,mobile'),
    allRows('erp_product_master', 'productid,name,model')
  ]);
  const lines = {}; ol.forEach(l => { (lines[l.orderid] = lines[l.orderid] || []).push(l); });
  const cust = {}; cu.forEach(c => { cust[c.customerid] = c; });
  const prod = {}; pm.forEach(x => { prod[x.productid] = x; });
  const toks = q.split(/\s+/).filter(Boolean);
  const rows = oh.filter(o => {
    if (!o.orderid) return false;
    if (st && o.status !== st) return false;
    if (!st && o.status === 'Deleted') return false;
    if (cid && o.customerid !== cid) return false;
    if (toks.length) {
      const c = cust[o.customerid] || {}, hay = [o.orderid, c.name, c.mobile];
      (lines[o.orderid] || []).forEach(l => { const pr = prod[l.productid]; hay.push(l.itemid, l.mfrserial, pr ? pr.name + ' ' + pr.model : ''); });
      const h = hay.join(' ').toLowerCase(); if (!toks.every(t => h.indexOf(t) >= 0)) return false;
    }
    return true;
  });
  rows.sort((a, b) => (p.sort === 'date' ? dateCmp(a.orderdate, b.orderdate) : 0) || (a.orderid < b.orderid ? 1 : -1));
  return {
    total: rows.length, page, size,
    rows: rows.slice((page - 1) * size, page * size).map(o => {
      const c = cust[o.customerid] || {}, ls = lines[o.orderid] || [], f = ls[0] ? prod[ls[0].productid] : null;
      return { orderId: o.orderid, date: o.orderdate, at: o.createdat || o.updatedat || '', status: o.status, total: nn(o.total), pricePending: nn(o.total) === 0 && o.status !== 'Cancelled', staff: o.staffname, note: o.note || '', customer: c.name || '', mobile: c.mobile || '', items: ls.length, first: f ? f.name : '', productIds: [...new Set(ls.map(l => l.productid).filter(Boolean))].slice(0, 4) };
    })
  };
}


/* ---------- Replacement / Build / Build Record lists (same shapes as Apps Script rpl.list, build.list, brec.list) ---------- */
export async function rplListDb(p) {
  const q = String(p.q || '').trim().toLowerCase();
  const rows = await allRows('erp_replace', 'repid,date,custname,mobile,product,sizegb,brand,billno,oldserial,newserial,status,company,fileids,note,log,createdby');
  return rows.slice().reverse().filter(x => !q || [x.custname, x.mobile, x.billno, x.oldserial, x.newserial, x.repid].join(' ').toLowerCase().indexOf(q) >= 0).slice(0, 200).map(x => ({
    id: x.repid, date: x.date, name: x.custname, mobile: x.mobile, product: x.product, size: x.sizegb, brand: x.brand, billNo: x.billno,
    oldSerial: x.oldserial, newSerial: x.newserial, status: x.status, company: x.company, note: x.note,
    log: (() => { try { return JSON.parse(x.log || '[]'); } catch (e) { return []; } })(), photos: x.fileids ? x.fileids.split(',').length : 0, by: x.createdby }));
}
export async function buildListDb(p) {
  const q = String(p.q || '').trim().toLowerCase(), st = String(p.status || '');
  const [bs, bc, cu] = await Promise.all([allRows('erp_builds', 'buildid,name,customerid,status,createdby,createdat'), allRows('erp_build_components', 'buildid,status'), allRows('erp_customers', 'customerid,name,mobile')]);
  const cnt = {}; bc.forEach(c => { if (c.status === 'Active') cnt[c.buildid] = (cnt[c.buildid] || 0) + 1; });
  const cust = {}; cu.forEach(c => { cust[c.customerid] = c; });
  return bs.filter(b => { if (st && b.status !== st) return false; const c = cust[b.customerid] || {}; return !q || [b.buildid, b.name, c.name || '', c.mobile || ''].join(' ').toLowerCase().indexOf(q) >= 0; })
    .sort((a, b) => a.buildid < b.buildid ? 1 : -1).slice(0, 100).map(b => { const c = cust[b.customerid] || {}; return { buildId: b.buildid, name: b.name, status: b.status, customer: c.name || '', mobile: c.mobile || '', components: cnt[b.buildid] || 0, createdAt: b.createdat, by: b.createdby }; });
}
export async function brecListDb(p) {
  const q = String(p.q || '').trim().toLowerCase();
  const [mm, pp] = await Promise.all([allRows('erp_brec_main', 'recid,kind,title,brand,custname,custmobile,status,createdby,createdat'), allRows('erp_brec_parts', 'recid,status')]);
  const cnt = {}; pp.forEach(x => { if (x.status !== 'Replaced') cnt[x.recid] = (cnt[x.recid] || 0) + 1; });
  return mm.filter(r => r.status !== 'Deleted' && (!q || [r.recid, r.title, r.brand, r.custname, r.custmobile].join(' ').toLowerCase().indexOf(q) >= 0))
    .sort((a, b) => a.recid < b.recid ? 1 : -1).slice(0, 100).map(r => ({ recId: r.recid, kind: r.kind, title: r.title, customer: r.custname, mobile: r.custmobile, parts: cnt[r.recid] || 0, status: r.status, createdAt: r.createdat, by: r.createdby }));
}
export async function serialListDb(p) {
  const q = String(p.q || '').trim().toLowerCase(), st = String(p.status || ''), pid = String(p.productId || '');
  const size = Math.min(Math.max(+p.size || 25, 5), 100), page = Math.max(+p.page || 1, 1);
  const [sr, pm] = await Promise.all([allRows('erp_serial_register', 'itemid,mfrserial,barcode,productid,status,purchaseid,orderid,buildid,createdat'), allRows('erp_product_master', 'productid,name,model')]);
  const prod = {}; pm.forEach(x => { prod[x.productid] = x; });
  const toks = q.split(/\s+/).filter(Boolean);
  const rows = sr.filter(it => {
    if (!it.itemid) return false;
    if (it.status === 'Deleted' && st !== 'Deleted') return false;
    if (st && it.status !== st) return false;
    if (pid && it.productid !== pid) return false;
    if (toks.length) { const pr = prod[it.productid]; const hay = [it.itemid, it.mfrserial, it.barcode, it.orderid, pr ? pr.name + ' ' + pr.model : ''].join(' ').toLowerCase(); if (!toks.every(t => hay.indexOf(t) >= 0)) return false; }
    return true;
  });
  rows.sort((a, b) => a.itemid < b.itemid ? 1 : -1);
  return { rows: rows.slice((page - 1) * size, page * size).map(it => { const p0 = prod[it.productid] || {}; return { itemId: it.itemid, serial: it.mfrserial, barcode: it.barcode, productId: it.productid, productName: p0.name || '', model: p0.model || '', status: it.status, purchaseId: it.purchaseid, orderId: it.orderid, buildId: it.buildid, createdAt: it.createdat }; }), total: rows.length, page, size };
}
export async function custListDb(p) {
  const q = String(p.q || '').trim().toLowerCase();
  const size = Math.min(Math.max(+p.size || 25, 5), 100), page = Math.max(+p.page || 1, 1);
  const [cu, so] = await Promise.all([allRows('erp_customers', 'customerid,name,mobile,address,createdat'), allRows('erp_sales_orders', 'orderid,customerid')]);
  const counts = {}; so.forEach(o => { counts[o.customerid] = (counts[o.customerid] || 0) + 1; });
  const rows = cu.filter(c => c.customerid && (!q || [c.name, c.mobile, c.customerid].join(' ').toLowerCase().indexOf(q) >= 0));
  rows.sort((a, b) => a.customerid < b.customerid ? 1 : -1);
  return { total: rows.length, page, size, rows: rows.slice((page - 1) * size, page * size).map(c => ({ id: c.customerid, name: c.name, mobile: c.mobile, address: c.address, createdAt: c.createdat, orders: counts[c.customerid] || 0 })) };
}
export async function thumbsDb(p) {
  if (p.photoIds && p.photoIds.length) throw new Error('sheets');
  const ids = Array.from(new Set((p.ids || []).slice(0, 60).map(String).filter(Boolean)));
  if (!ids.length) return {};
  const r = await supaSelect(isAdmin() ? 'erp_product_photos' : 'erp_v_product_photos', { select: 'productid,sortno,thumb', limit: 1000, filter: { productid: 'in.(' + ids.map(i => '"' + i.replace(/"/g, '') + '"').join(',') + ')' } });
  const first = {};
  r.rows.forEach(x => { const f = first[x.productid]; if (!f || nn(x.sortno) < nn(f.sortno)) first[x.productid] = x; });
  const out = {};
  Object.keys(first).forEach(k => { if (!first[k].thumb) throw new Error('sheets'); out[k] = first[k].thumb; });
  return out;
}

/* ---------- open one order from the database (Admin only; same shape as Apps Script ord.get) ---------- */
const ORDER_FLOW = { Pending: ['Reserved', 'Cancelled'], Reserved: ['Processing', 'Ready', 'Delivered', 'Cancelled'], Processing: ['Ready', 'Delivered', 'Cancelled'], Ready: ['Delivered', 'Cancelled'], Delivered: ['Returned'], Cancelled: [], Returned: [] };
export async function ordGetDb(p) {
  if (!isAdmin()) throw new Error('sheets');
  const id = String(p.id || '');
  const [oh, ol, cu, pm] = await Promise.all([
    allRows('erp_sales_orders', 'orderid,orderdate,createdat,updatedat,status,customerid,total,staffname,note'),
    allRows('erp_sales_items', 'lineid,orderid,productid,qty,itemid,mfrserial,unitprice'),
    allRows('erp_customers', 'customerid,name,mobile,address,createdat'),
    allRows('erp_product_master', 'productid,name,model,trackingtype,sellprice')
  ]);
  const o = oh.find(x => x.orderid === id); if (!o) throw new Error('sheets');
  const c = cu.find(x => x.customerid === o.customerid), prod = {}; pm.forEach(x => { prod[x.productid] = x; });
  const lines = ol.filter(l => l.orderid === id).map(l => { const pr = prod[l.productid] || {}; return { lineId: l.lineid, productId: l.productid, name: pr.name || '', model: pr.model || '', tracking: pr.trackingtype, qty: nn(l.qty), itemId: l.itemid, serial: l.mfrserial, unitPrice: nn(l.unitprice), suggested: nn(pr.sellprice) }; });
  const total = nn(o.total);
  return { orderId: o.orderid, date: o.orderdate, at: o.createdat || o.updatedat || '', status: o.status, total, pricePending: total === 0 && o.status !== 'Cancelled', staff: o.staffname, note: o.note, customer: c ? { id: c.customerid, name: c.name, mobile: c.mobile, address: c.address, createdAt: c.createdat } : { id: '', name: '', mobile: '', address: '', createdAt: '' }, lines, next: (ORDER_FLOW[o.status] || []).slice() };
}
const DBL = { 'ord.get': ['ccDbOg', ordGetDb], 'photo.thumbs': ['ccDbTh', thumbsDb], 'cust.list': ['ccDbCust', custListDb], 'serial.list': ['ccDbSer', serialListDb], 'rpl.list': ['ccDbRpl', rplListDb], 'build.list': ['ccDbBld', buildListDb], 'brec.list': ['ccDbBrec', brecListDb] };   /* brec.list now comes from Apps Script (Hisab Yes/No + note live in the sheet, not in the DB copy) */
dbHook.fn = (action, payload) => {
  const d = DBL[action]; if (!d || !supaOn()) return null;
  try { const v = localStorage.getItem(d[0]); if (v !== '1' && v !== null) return null; if (v === null && (!DBL_DEFAULT_ON || DBL_TEST[d[0]])) return null; } catch (e) { return null; }
  return d[1](payload);
};
let DBL_DEFAULT_ON = true; const DBL_TEST = { ccDbOg: 1 }; /* Sheets-vs-DB check passed */

/* ---------- Sales entry helpers (read only) ---------- */
/* Find one serial / sticker / item code in the database. Returns the same shape as Apps Script itemOut_, or null (then ask Apps Script). */
export async function serialFindDb(code) {
  if (!supaOn()) return null;
  const c = String(code || '').trim(); if (!c || !/^[A-Za-z0-9\-_\/.]+$/.test(c)) return null;
  const C = c.toUpperCase(), Q = v => '"' + v + '"', ors = ['mfrserial.eq.' + Q(c), 'mfrserial.eq.' + Q(C), 'barcode.eq.' + Q(c), 'itemid.eq.' + Q(C)];
  { const m = C.match(/^CC-ITM-(\d+)$/); if (m) ors.push('itemid.eq.' + Q('CC-ITM-' + String(+m[1]).padStart(5, '0'))); }
  if (/^90\d{8}$/.test(c)) ors.push('itemid.eq.' + Q('CC-ITM-' + String(+c.slice(2)).padStart(5, '0')));
  const r = await supaSelect(isAdmin() ? 'erp_serial_register' : VIEW.erp_serial_register, { select: 'itemid,mfrserial,barcode,productid,status,orderid,buildid', limit: 5, filter: { or: '(' + ors.join(',') + ')' } });
  const rows = (r.rows || []).filter(x => x.itemid && x.status !== 'Deleted');
  if (!rows.length) return null;
  const it = rows.find(x => x.status === 'Available') || rows[0];
  return { itemId: it.itemid, serial: it.mfrserial, barcode: it.barcode, productId: it.productid, status: it.status, orderId: it.orderid, buildId: it.buildid };
}
/* Customer by mobile / name from the database (fast). Empty result -> caller asks Apps Script. */
export async function custSearchDb(q0) {
  if (!supaOn()) throw new Error('sheets');
  const q = String(q0 || '').trim().toLowerCase(), d = q.replace(/\D/g, ''); if (q.length < 2) return [];
  const cu = await allRows('erp_customers', 'customerid,name,mobile,address,createdat');
  const out = [];
  for (let i = 0; i < cu.length && out.length < 10; i++) { const c = cu[i]; if (!c.customerid) continue; if ((d.length >= 3 && String(c.mobile || '').indexOf(d) >= 0) || String(c.name || '').toLowerCase().indexOf(q) >= 0) out.push({ id: c.customerid, name: c.name, mobile: c.mobile, address: c.address || '', createdAt: c.createdat }); }
  if (!out.length) throw new Error('sheets');
  return out;
}
DBL['cust.search'] = ['ccDbCs', custSearchDb];

/* ---------- whole product list and whole serial list, for reading a full sales bill at once ---------- */
export async function prodAllDb() {
  const [pm, sr] = await Promise.all([allRows('erp_product_master', 'productid,name,brand,model,sku,barcode,trackingtype,active,sellprice'), allRows('erp_stock_register', 'productid,available')]);
  const sm = {}; sr.forEach(s => { sm[s.productid] = s; });
  return pm.filter(x => x.productid && x.active === 'YES').map(x => ({ id: x.productid, name: x.name, brand: x.brand, model: x.model, price: +x.sellprice || 0, avail: sm[x.productid] ? +sm[x.productid].available || 0 : 0, track: x.trackingtype }));
}
export async function serialAllDb() {
  const rows = await allRows('erp_serial_register', 'itemid,mfrserial,barcode,productid,status,orderid,buildid');
  return rows.filter(x => x.itemid && x.status !== 'Deleted').map(it => ({ itemId: it.itemid, serial: it.mfrserial, barcode: it.barcode, productId: it.productid, status: it.status, orderId: it.orderid, buildId: it.buildid }));
}
