/* ================= POS – photo based quick order (same logic as the live ERP JS_POS.html) ================= */
import { useHd } from '../lib/hdphoto.js';
import { offlineBillHtml, printHtml } from '../lib/offbill.js';
import { supaOn, prodListDb, serialFindDb, serialAllDb } from '../lib/supa.js';
import { kvGet, kvPut } from '../lib/offline.js';
import { serKey } from '../lib/hisab.js';
import React, { useEffect, useRef, useState } from 'react';
import { ThemeProvider, createTheme } from '@mui/material';
import { Box, Button, Checkbox, FormControlLabel, IconButton, MenuItem, Paper, Select, Stack, TextField, Typography, Chip, Tabs, Tab, useMediaQuery, Divider, Alert } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import { LOGO, api, S, inr, nf, isAdmin, rid, toast, work, store, debounce, sleep, loadThumbs, mob10 } from '../lib/core.js';
import { Skel, Thumb, openDialog, openScanner, Empty, confirmBox, promptBox } from '../lib/ui.jsx';
import { go } from '../lib/nav.js';
import { openOrder } from './Sales.jsx';
import { DOCS, invoiceHtml, printInvoice, docPdfWa } from '../docs/invoice.jsx';

export const POS = { free: {}, cat: 'all', q: '', brand: '', stock: '', sort: 'pop', view: 'grid', prods: null, price: {}, cart: [], cust: null, pay: 'Cash', disc: 0, gst: false, mode: 'walkin', fav: {}, loading: false, step: 'shop' };
try { POS.fav = JSON.parse(store.lget('pos_fav') || '{}'); } catch (e) { }
const POS_CATS = [['Laptop', '💻'], ['Desktop', '🖥'], ['Processor', '⚙'], ['Motherboard', '🔌'], ['RAM', '🧩'], ['SSD', '💾'], ['Monitor', '🖵'], ['Printer', '🖨'], ['Keyboard', '⌨'], ['Accessor', '🎧'], ['Network', '📡'], ['CCTV', '📹']];
const posIcon = c => { const k = POS_CATS.find(x => String(c).toLowerCase().includes(x[0].toLowerCase())); return k ? k[1] : '📦'; };
const POS_PK = () => 'ccswr|' + ((S.user && S.user.loginId) || '') + '|posprice';
async function posLoad() {
  if (POS.prods || POS.loading) return; POS.loading = true;
  try { Object.assign(POS.price, JSON.parse(localStorage.getItem(POS_PK()) || '{}').p || {}); } catch (e) { }
  try {
    let viaDb = null;
    if (supaOn() && localStorage.getItem('ccDbPos') !== '0') { try { const d1 = await prodListDb({ page: 1, size: 50, status: 'active' }), dn = Math.min(Math.ceil(d1.total / 50), 40), dr = []; for (let pg = 2; pg <= dn; pg++) dr.push(prodListDb({ page: pg, size: 50, status: 'active' })); viaDb = (d1.rows || []).concat(...(await Promise.all(dr)).map(r => (r && r.rows) || [])); } catch (e) { viaDb = null; } }
    if (viaDb && !viaDb.length) viaDb = null;
    if (viaDb) { POS.prods = viaDb; viaDb.forEach(x => { POS.price[x.ProductID] = Object.assign({}, POS.price[x.ProductID] || {}, { productId: x.ProductID, sellPrice: +x.SellPrice || 0 }); }); } else {
      let one = null; try { one = await api('prod.all', {}); } catch (e) { one = null; }   /* one call for everything; old page-by-page way stays as fallback */
      if (one && one.rows && one.rows.length) POS.prods = one.rows; else {
      const r1 = await api('prod.list', { page: 1, size: 50, status: 'active' }), n = Math.min(Math.ceil(r1.total / 50), 40), rest = [];
      for (let pg = 2; pg <= n; pg++) rest.push(api('prod.list', { page: pg, size: 50, status: 'active' }));
      POS.prods = (r1.rows || []).concat(...(await Promise.all(rest)).map(r => (r && r.rows) || []));
      }
    }
    DOCS.prods = POS.prods;
  } catch (e) { POS.loading = false; throw e; }
  POS.loading = false;
}
async function posPrices(ids, fresh) {
  const need = ids.filter(i => fresh || POS.price[i] === undefined); if (!need.length) return false;
  const parts = []; for (let i = 0; i < need.length; i += 40) parts.push(api('quote.prod', { ids: need.slice(i, i + 40) }, { loader: false }).then(r => r.forEach(x => { POS.price[x.productId] = x; }), () => { }));
  await Promise.all(parts);
  need.forEach(i => { if (POS.price[i] === undefined) POS.price[i] = null; });
  try { localStorage.setItem(POS_PK(), JSON.stringify({ t: Date.now(), p: POS.price })); } catch (e) { }
  return true;
}
const posAvail = p => p.stock ? p.stock.available : 0;
const posPriceOf = p => { const r = POS.price[p.ProductID]; return r ? r.sellPrice : (p.SellPrice != null ? +p.SellPrice : 0); };
function posFiltered() {
  const q = POS.q.trim().toLowerCase(), toks = q.split(/\s+/).filter(Boolean);
  let l = (POS.prods || []).filter(p => {
    if (!toks.length && POS.cat !== 'all' && (p.Category || 'Other') !== POS.cat) return false;
    if (POS.brand && p.Brand !== POS.brand) return false;
    if (POS.stock === 'in' && posAvail(p) <= 0) return false; if (POS.stock === 'out' && posAvail(p) > 0) return false; if (POS.stock === 'fav' && !POS.fav[p.ProductID]) return false;
    if (toks.length) { const h = [p.Name, p.Brand, p.Model, p.SKU, p.Barcode, p.Description].join(' ').toLowerCase(); if (!toks.every(t => h.includes(t))) return false; }
    return true;
  });
  if (POS.sort === 'lo') l.sort((a, b) => posPriceOf(a) - posPriceOf(b)); else if (POS.sort === 'hi') l.sort((a, b) => posPriceOf(b) - posPriceOf(a)); else if (POS.sort === 'name') l.sort((a, b) => a.Name < b.Name ? -1 : 1); else l.sort((a, b) => posAvail(b) - posAvail(a) || (a.Name < b.Name ? -1 : 1));
  { const hi = l.filter(p => posAvail(p) > 0), lo = l.filter(p => posAvail(p) <= 0); l = hi.concat(lo); }
  return l;
}
function posTotals() {
  let gross = 0, ld = 0; POS.cart.forEach(l => { gross += l.qty * l.price; ld += Math.min(+l.disc || 0, l.qty * l.price); });
  const after = gross - ld, od = Math.min(Math.max(+POS.disc || 0, 0), after), taxable = after - od, gst = POS.gst ? Math.round(taxable * 0.18 * 100) / 100 : 0;
  return { gross, ld, od, taxable, gst, total: Math.round(taxable + gst), count: POS.cart.reduce((a, l) => a + l.qty, 0) };
}
function posHeld() { try { return JSON.parse(store.lget('pos_hold') || '[]'); } catch (e) { return []; } }
function posDescSerials(pid) {
  const p = (POS.prods || []).find(x => x.ProductID === pid); if (!p) return [];
  const m = String(p.Description || '').match(/serials?[^:]*:\s*([^|]+)/i); if (!m) return [];
  return [...new Set(m[1].split(/[\s,;\/]+/).map(x => x.trim().toUpperCase()).filter(x => x.length >= 5 && /\d/.test(x) && /^[A-Z0-9\-]+$/.test(x)))];
}

/* ---------- fast sales entry: scan anything, sets, mistake checks ---------- */
/* big red box that the staff cannot miss */
function posWarn(title, msg) { const d = openDialog(<span style={{ color: '#b91c1c' }}>⚠ {title}</span>, () => <Typography sx={{ fontSize: 17, fontWeight: 600, whiteSpace: 'pre-line' }}>{msg}</Typography>, { maxWidth: 'xs', sticky: true, actions: () => <Button variant="contained" color="error" onClick={() => d.close()}>OK, samjayu</Button> }); }
const ST_GU = { Sold: 'pehla j VECHAYELO chhe', Reserved: 'bija order ma RAKHAYELO chhe', Damaged: 'DAMAGED tarike nondhayelo chhe', Returned: 'vendor ne PARAT gayelo chhe', InBuild: 'ek Build ma vaprayelo chhe' };
function posItemBad(it) {
  const sn = it.serial || it.itemId;
  posWarn('Aa piece vechi shakay nahi', 'Serial ' + sn + ' ' + (ST_GU[it.status] || ('hamna "' + it.status + '" chhe')) + (it.orderId ? '\nOrder: ' + it.orderId : '') + '.\n\nSerial pharithi tapaso, athva bijo piece scan karo.');
}
/* kharid bhav (Admin only) – needed for the "price below purchase" check */
function posCost(l, re) {
  if (!isAdmin() || l.cost !== undefined) return;
  const pr = POS.price[l.id]; if (pr && pr.cost !== undefined) { l.cost = pr.cost; return; }
  posPrices([l.id], true).then(() => { const x = POS.price[l.id]; l.cost = x ? x.cost : 0; re(); }, () => { });
}
/* one scanned serial / sticker: fill an empty line of the same product, else add a new line */
function posAddItem(it, A) {
  const sn = it.serial || it.itemId;
  if (POS.cart.some(l => l.item === it.itemId)) { posWarn('Aa serial cart ma pehla thi chhe', 'Serial ' + sn + ' aa bill ma pehla j umerelo chhe. Be vaar scan thai gayu hashe.'); return false; }
  if (it.status && it.status !== 'Available') { posItemBad(it); return false; }
  const p = POS.prods.find(x => x.ProductID === it.productId);
  if (!p) { posWarn('Product malyu nahi', 'Serial ' + sn + ' nu product POS ma nathi (product band hoy shake). Products ma jai ne tapaso.'); return false; }
  if (p.TrackingType === 'QTY') { A.add(p.ProductID); toast('➕ ' + p.Name, 'ok'); return true; }
  const l0 = POS.cart.find(l => l.id === p.ProductID && !l.item);
  if (l0) { l0.item = it.itemId; l0.serial = it.serial || ''; l0.typed = ''; }
  else { const l = { id: p.ProductID, item: it.itemId, serial: it.serial || '', name: p.Name, brand: p.Brand, model: p.Model, qty: 1, price: posPriceOf(p), disc: 0, track: p.TrackingType, av: posAvail(p), cost: (POS.price[p.ProductID] || {}).cost }; POS.cart.push(l); posCost(l, A.re); }
  toast('✅ ' + p.Name + ' · ' + sn, 'ok'); A.re(); return true;
}
/* find a serial / sticker code: database first (fast), else the live sheet */
async function posFindItem(code) {
  let it = null; try { it = await serialFindDb(code); } catch (e) { it = null; }
  if (it) return { item: it };
  try { const r = await api('scan', { code }, { loader: false }); if (r.kind === 'ITEM' && r.item) return { item: r.item }; if (r.kind === 'PRODUCT' && r.product) return { pid: r.product.ProductID }; } catch (e) { }
  return null;
}
/* ---------- serial list kept on this phone / PC, so a scan shows the piece at once, also with no internet ---------- */
const SC = { rows: null, map: null, at: 0, busy: false };
function scIndex(rows) {
  const m = {};
  rows.forEach(r => [r.serial, r.barcode, r.itemId].forEach(v => { const k = serKey(v); if (k && (!m[k] || (m[k].status !== 'Available' && r.status === 'Available'))) m[k] = r; }));
  return m;
}
async function scLoad(force) {
  if (!SC.rows) { const v = await kvGet('pos_serials'); if (v && v.rows) { SC.rows = v.rows; SC.at = v.at || 0; SC.map = scIndex(v.rows); } }
  if (SC.busy || (!force && Date.now() - SC.at < 5 * 60 * 1000) || navigator.onLine === false || !supaOn()) return;
  SC.busy = true;
  try {
    const rows = (await serialAllDb()).map(r => ({ itemId: r.itemId, serial: r.serial || '', barcode: r.barcode || '', productId: r.productId, status: r.status, orderId: r.orderId || '' }));
    if (rows.length) { SC.rows = rows; SC.map = scIndex(rows); SC.at = Date.now(); kvPut('pos_serials', { at: SC.at, rows }); }
  } catch (e) { } finally { SC.busy = false; }
}
function scFind(code) {
  if (!SC.map) return null;
  const c = String(code || '').trim(), C = c.toUpperCase();
  let m = C.match(/^CC-ITM-(\d+)$/); if (m) return SC.map[serKey('CC-ITM-' + String(+m[1]).padStart(5, '0'))] || null;
  if (/^90\d{8}$/.test(c)) { const r = SC.map[serKey('CC-ITM-' + String(+c.slice(2)).padStart(5, '0'))]; if (r) return r; }
  return SC.map[serKey(c)] || null;
}
function scMark(ids, status, orderId) {
  if (!SC.rows || !ids.length) return;
  SC.rows.forEach(r => { if (ids.indexOf(r.itemId) >= 0) { r.status = status; if (orderId) r.orderId = orderId; } });
  SC.map = scIndex(SC.rows); kvPut('pos_serials', { at: SC.at, rows: SC.rows });
}
/* one scanned / typed code -> what it is (product barcode, a stock piece, or nothing) */
async function posResolve(code0) {
  const code = String(code0 || '').trim(), c = code.toLowerCase();
  const prodOf = id => POS.prods.find(p => p.ProductID === id) || null;
  const hit = POS.prods.find(p => [p.Barcode, p.SKU].some(x => x && String(x).toLowerCase() === c));
  if (hit) return { code, kind: 'prod', prod: hit };
  const loc = scFind(code);
  if (loc) return { code, kind: 'item', it: loc, prod: prodOf(loc.productId), local: true };
  if (navigator.onLine === false) return { code, kind: 'none', off: true };
  const f = await posFindItem(code);
  if (f && f.item) return { code, kind: 'item', it: f.item, prod: prodOf(f.item.productId) };
  if (f && f.pid && prodOf(f.pid)) return { code, kind: 'prod', prod: prodOf(f.pid) };
  return { code, kind: 'none' };
}
function posRowOk(r) {
  if (r.kind === 'prod') return { ok: true };
  if (r.kind === 'none') return { ok: false, why: r.off ? 'Internet nathi ane aa serial aa phone/PC ni yaadi ma nathi.' : 'ERP ma aa serial ke barcode nathi. Purchase ma chadavyo chhe ke nahi te tapaso.' };
  if (!r.prod) return { ok: false, why: 'Aa piece nu product POS ma nathi (product band hoy shake).' };
  if (POS.cart.some(l => l.item === r.it.itemId)) return { ok: false, why: 'Aa serial yaadi ma pehla thi chhe.' };
  if (r.it.status && r.it.status !== 'Available') return { ok: false, why: (ST_GU[r.it.status] || ('Status: ' + r.it.status)) + (r.it.orderId ? ' (' + r.it.orderId + ')' : '') };
  return { ok: true };
}
/* the scan check screen: serial shown big, staff press OK, only then it goes in the list */
export const SCANDLG = { cur: null };
function ScanOK({ codes, A, close, cam }) {
  const [rows, setRows] = useState(codes.map(code => ({ code, wait: true }))), [typed, setTyped] = useState('');
  const look = async list => {
    setRows(list.map(code => ({ code, wait: true })));
    const out = await Promise.all(list.map(x => posResolve(x).catch(() => ({ code: x, kind: 'none' }))));
    setRows(out);
    /* a piece found in the phone/PC copy is checked again live, when there is internet */
    out.forEach((r, i) => { if (r.local && navigator.onLine !== false) posFindItem(r.code).then(f => { if (f && f.item && f.item.itemId === r.it.itemId && f.item.status !== r.it.status) { setRows(rs => rs.map((x, j) => j === i ? { ...x, it: f.item, live: true } : x)); scMark([f.item.itemId], f.item.status, f.item.orderId); } }).catch(() => { }); });
  };
  useEffect(() => { look(codes); }, []);
  const chk = rows.map(r => r.wait ? { ok: false, wait: true } : posRowOk(r)), good = rows.filter((r, i) => chk[i].ok), busy = chk.some(x => x.wait);
  const ok = () => {
    if (busy) return;
    good.forEach(r => { if (r.kind === 'prod') A.add(r.prod.ProductID); else posAddItem(r.it, A); });
    close(); if (cam && good.length) setTimeout(() => posCam(A), 300);
  };
  const again = () => { close(); if (cam || window.matchMedia('(pointer:coarse)').matches) posCam(A); else toast('Have fari scan karo'); };
  SCANDLG.cur = { ok, busy };
  useEffect(() => () => { if (SCANDLG.cur && SCANDLG.cur.ok === ok) SCANDLG.cur = null; });
  const one = rows.length === 1;
  return <Box>
    <Stack gap={1.2}>{rows.map((r, i) => { const c = chk[i], p = r.prod; return <Paper key={i} variant="outlined" sx={{ p: one ? 2 : 1.2, borderWidth: 2, borderColor: c.wait ? LN : c.ok ? '#16a34a' : '#dc2626', bgcolor: c.wait ? '#fff' : c.ok ? '#f0fdf4' : '#fef2f2' }}>
      <Typography sx={{ fontFamily: 'monospace', fontWeight: 900, fontSize: one ? { xs: 30, md: 40 } : 22, letterSpacing: 1, wordBreak: 'break-all', lineHeight: 1.15 }}>{(r.it && r.it.serial) || r.code}</Typography>
      {r.it && r.it.serial && serKey(r.it.serial) !== serKey(r.code) && <Typography variant="caption" sx={{ display: 'block' }}>Scan karelu: {r.code}</Typography>}
      {c.wait ? <Typography sx={{ mt: .5 }}>Shodhu chhu…</Typography> : <>
        {p && <Typography sx={{ fontWeight: 800, fontSize: one ? 20 : 16, mt: .5 }}>{p.Name}</Typography>}
        {p && <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: .6 }}>
          <Chip label={'Kimmat ' + inr(posPriceOf(p))} sx={{ fontWeight: 800, fontSize: one ? 16 : 13 }} />
          <Chip color={posAvail(p) > 0 ? 'success' : 'error'} label={'Stock ' + posAvail(p)} sx={{ fontWeight: 800, fontSize: one ? 16 : 13 }} />
          {r.local && !r.live && navigator.onLine === false && <Chip size="small" label="📴 Phone/PC ni yaadi mathi" />}
        </Stack>}
        <Typography sx={{ mt: .6, fontWeight: 700, color: c.ok ? '#15803d' : '#b91c1c' }}>{c.ok ? '✅ Barabar, OK dabavo' : '❌ ' + c.why}</Typography>
      </>}
    </Paper>; })}</Stack>
    <Stack direction="row" gap={1} sx={{ mt: 1.5 }}>
      <TextField fullWidth size="small" value={typed} onChange={e => setTyped(e.target.value)} placeholder="Serial haathe lakho (ek ke vadhare, comma thi)"
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const l = typed.split(/[,\n;]+/).map(x => x.trim()).filter(Boolean); if (l.length) { setTyped(''); look(l); } } }} />
      <Button variant="outlined" onClick={() => { const l = typed.split(/[,\n;]+/).map(x => x.trim()).filter(Boolean); if (l.length) { setTyped(''); look(l); } }}>Shodho</Button>
    </Stack>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} sx={{ mt: 1.5 }}>
      <Button autoFocus fullWidth size="large" variant="contained" disabled={busy || !good.length} onClick={ok} sx={{ background: GRN, fontWeight: 900, fontSize: 18, minHeight: 54 }}>✅ OK, yaadi ma umero{good.length > 1 ? ' (' + good.length + ')' : ''}</Button>
      <Button fullWidth size="large" variant="outlined" onClick={again} sx={{ fontWeight: 800, minHeight: 54 }}>🔄 Fari scan</Button>
      <Button size="large" color="inherit" onClick={close} sx={{ minHeight: 54 }}>Rad karo</Button>
    </Stack>
    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Gun hoy to Enter = OK. Bijo piece scan karo to aa OK thai ne biju khulshe.</Typography>
  </Box>;
}
function posScanOK(codes, A, cam) { return openDialog('Scan tapaso', close => <ScanOK codes={codes} A={A} close={close} cam={cam} />, { maxWidth: 'sm', sticky: true }); }
function posCam(A) { return openScanner(code => posScanOK([code], A, true), 'Barcode / Serial scan'); }
/* scanner gun / camera / typed code: show the check screen first */
async function posScanCode(code0, A) {
  const code = String(code0 || '').trim(); if (!code) return false;
  posScanOK([code], A, false); return true;
}
/* saved sets (full PC set etc.) – kept in this browser */
function posSets() { try { return JSON.parse(localStorage.getItem('pos_sets') || '[]'); } catch (e) { return []; } }
function posSetsSave(l) { try { localStorage.setItem('pos_sets', JSON.stringify(l)); } catch (e) { } }
function posSetAdd(st, A) {
  let miss = 0;
  st.lines.forEach(x => { const p = POS.prods.find(y => y.ProductID === x.id); if (!p) { miss++; return; } for (let k = 0; k < (p.TrackingType === 'QTY' ? 1 : x.qty); k++) { if (p.TrackingType === 'QTY') { const ex = POS.cart.find(l => l.id === p.ProductID); if (ex) { ex.qty += x.qty; continue; } } const l = { id: p.ProductID, item: '', serial: '', name: p.Name, brand: p.Brand, model: p.Model, qty: p.TrackingType === 'QTY' ? x.qty : 1, price: posPriceOf(p), disc: 0, track: p.TrackingType, av: posAvail(p), cost: (POS.price[p.ProductID] || {}).cost }; POS.cart.push(l); posCost(l, A.re); } });
  toast(st.name + ': ' + (st.lines.length - miss) + ' item umerya' + (miss ? ' · ' + miss + ' product have nathi' : '') + '. Have serial scan karo.', miss ? 'bad' : 'ok'); A.re();
}
function posSetsDialog(A) {
  const d = openDialog('📦 Taiyar Set (Full PC vagere)', () => <SetsBox A={A} close={() => d.close()} />, { maxWidth: 'sm' });
}
function SetsBox({ A, close }) {
  const [l, setL] = useState(posSets());
  const saveCur = async () => {
    if (!POS.cart.length) return toast('Pehla cart ma product umero, pachhi set save karo', 'bad');
    const n = await promptBox('Set nu naam', 'Jem ke: i5 12th Full PC'); if (!n || !n.trim()) return;
    const by = {}; POS.cart.forEach(x => { by[x.id] = (by[x.id] || 0) + x.qty; });
    const nl = l.filter(x => x.name.toLowerCase() !== n.trim().toLowerCase()).concat([{ name: n.trim(), lines: Object.keys(by).map(id => ({ id, qty: by[id] })) }]);
    posSetsSave(nl); setL(nl); toast('Set "' + n.trim() + '" save thayo', 'ok');
  };
  const del = async i => { if (!(await confirmBox('Set "' + l[i].name + '" kadhi nakhvo?'))) return; const nl = l.filter((x, j) => j !== i); posSetsSave(nl); setL(nl); };
  return <Stack gap={1}>
    {l.length ? l.map((x, i) => <Paper key={i} variant="outlined" sx={{ p: 1.2, display: 'flex', alignItems: 'center', gap: 1 }}>
      <Box sx={{ flex: 1, minWidth: 0 }}><b>{x.name}</b><br /><small>{x.lines.map(y => { const p = POS.prods.find(z => z.ProductID === y.id); return (p ? p.Name.split(' ').slice(0, 3).join(' ') : '?') + (y.qty > 1 ? ' x' + y.qty : ''); }).join(', ')}</small></Box>
      <Button variant="contained" onClick={() => { posSetAdd(x, A); close(); }}>Umero</Button><IconButton size="small" onClick={() => del(i)}><CloseIcon fontSize="small" /></IconButton></Paper>)
      : <Typography color="text.secondary">Haju koi set nathi. Cart ma ek vaar full PC na badha parts umero, pachhi niche "Aa cart ne set banavo" dabavo.</Typography>}
    <Button variant="outlined" onClick={saveCur}>💾 Aa cart ne set banavo ({POS.cart.length} item)</Button>
    <Typography variant="caption" color="text.secondary">Set aa computer/phone na browser ma save rahe chhe. Serial number set ma nathi rakhta, dar vakhte scan karvana.</Typography>
  </Stack>;
}
/* checks just before saving: bill twice, price below purchase, price 0 */
const posSig = (c, t) => [String(c.mobile || '').replace(/\D/g, '').slice(-10), Math.round(t.total), POS.cart.map(l => l.id + ':' + (l.item || '') + ':' + l.qty).sort().join('|')].join('#');
async function posChecks(c, t) {
  const warn = [];
  try { const last = JSON.parse(localStorage.getItem('pos_last') || 'null'); if (last && last.sig === posSig(c, t) && Date.now() - last.at < 30 * 60 * 1000) warn.push('Aa j bill (same customer, same maal, same total) ' + Math.max(1, Math.round((Date.now() - last.at) / 60000)) + ' minute pehla ' + last.id + ' ma save thayu chhe. Be vaar entry to nathi thati ne?'); } catch (e) { }
  if (isAdmin()) {
    POS.cart.forEach(l => { const net = l.price - (+l.disc || 0) / (l.qty || 1); if (!(+l.price)) warn.push(l.name + ': bhav ₹0 chhe.'); else if (+l.cost > 0 && net < +l.cost) warn.push(l.name + ': vechan ' + inr(net) + ' chhe, kharid ' + inr(l.cost) + ' karta OCHHU (nuksan).'); });
  }
  if (!warn.length) return true;
  return confirmBox(<span>⚠ Save karta pehla jovo:<br />{warn.map((w, i) => <span key={i} style={{ display: 'block', fontSize: 15, fontWeight: 600, marginTop: 8 }}>• {w}</span>)}<span style={{ display: 'block', marginTop: 10, fontSize: 14 }}>Barabar hoy to OK dabavo.</span></span>);
}

const OR = '#15803d';
const POS_THEME = createTheme({ palette: { primary: { main: '#15803d', contrastText: '#fff' }, success: { main: '#15803d' } }, shape: { borderRadius: 12 }, typography: { fontFamily: '"Segoe UI", Roboto, Arial, sans-serif', button: { textTransform: 'none', fontWeight: 700 } }, components: { MuiTextField: { defaultProps: { size: 'small' } }, MuiSelect: { defaultProps: { size: 'small' } }, MuiButton: { styleOverrides: { root: { borderRadius: 10 } } } } });
export default function POSPage() { return <ThemeProvider theme={POS_THEME}><POSInner /></ThemeProvider>; }
function POSInner() {
  const [, setN] = useState(0), [err, setErr] = useState(''), [ready, setReady] = useState(!!POS.prods);
  const re = () => setN(n => n + 1);
  const wide = useMediaQuery('(min-width:1000px)');
  useEffect(() => { if (!POS.prods) posLoad().then(() => setReady(true), e => setErr(e.message)); }, []);
  useEffect(() => { scLoad(); const t = setInterval(() => scLoad(), 5 * 60 * 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!ready) return; const ids = posFiltered().slice(0, 60).map(p => p.ProductID); if (!POS._pf) { POS._pf = 1; posPrices(ids, true).then(c => c && re()); } else posPrices(ids).then(c => c && re()); });
  useEffect(() => { // free serial lists for tracked lines
    const need = [...new Set(POS.cart.filter(l => l.track !== 'QTY' && !POS.free[l.id]).map(l => l.id))]; if (!need.length) return;
    (async () => { for (const pid of need) { try { POS.free[pid] = await api('serial.free', { productId: pid }, { loader: false }); } catch (e) { POS.free[pid] = []; } } re(); })();
  });
  const Aref = useRef(null);
  useEffect(() => { // scanner gun works even when no box is selected (fast keys + Enter)
    let buf = '', last = 0;
    const kd = e => {
      const t = e.target, tag = (t && t.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) { buf = ''; return; }
      const dlg = document.querySelectorAll('.MuiDialog-root').length;
      if (dlg && !(dlg === 1 && SCANDLG.cur)) { buf = ''; return; }
      const now = Date.now(); if (now - last > 80) buf = ''; last = now;
      if (e.key === 'Enter') {
        const code = buf; buf = '';
        if (code.length >= 4 && Aref.current) {
          e.preventDefault(); e.stopPropagation();
          if (dlg && SCANDLG.cur) { const go2 = n => { const c = SCANDLG.cur; if (c && c.busy && n < 30) return setTimeout(() => go2(n + 1), 100); if (c) c.ok(); setTimeout(() => posScanCode(code, Aref.current), 250); }; go2(0); }
          else posScanCode(code, Aref.current);
        }
        return;
      }
      if (e.key && e.key.length === 1) buf += e.key;
    };
    window.addEventListener('keydown', kd, true); return () => window.removeEventListener('keydown', kd, true);
  }, []);
  if (err) return <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => { setErr(''); POS.prods = null; POS.loading = false; posLoad().then(() => setReady(true), e => setErr(e.message)); }}>Fari try karo</Button>}>Product list aavi nahi ({err}). "Fari try karo" dabavo.</Alert>;
  if (!ready) return <><Typography variant="h5" fontWeight={800} sx={{ mb: 2 }}>POS – Quick Order</Typography><Skel /></>;
  const A = { re, add: pid => posAdd(pid, re), newOrder: () => { Object.assign(POS, { free: {}, cart: [], disc: 0, cust: null, pay: 'Cash', paid: undefined, gst: false, step: 'shop' }); re(); } };
  Aref.current = A;
  const showCart = wide || POS.step === 'cart';
  const t = posTotals();
  return <Box sx={{ bgcolor: CR, m: { xs: -1.5, md: -3 }, p: wide ? 'clamp(8px,min(1.4vw,2vh),24px)' : 1.5, ...(wide ? { height: 'calc(100vh - 64px)', display: 'flex', flexDirection: 'column', overflow: 'hidden' } : { minHeight: '100vh' }) }}>
    <TopBar A={A} />
    <Box sx={{ display: 'grid', gap: 'clamp(10px,1.4vw,20px)', gridTemplateColumns: wide ? 'minmax(0,1fr) clamp(300px,27vw,400px)' : 'minmax(0,1fr)', alignItems: wide ? 'stretch' : 'start', ...(wide ? { flex: 1, minHeight: 0 } : {}) }}>
      {(wide || POS.step !== 'cart') && <Center A={A} wide={wide} />}
      {showCart && <Cart A={A} wide={wide} />}
    </Box>
    {!wide && POS.step !== 'cart' && <Paper elevation={10} onClick={() => { POS.step = 'cart'; re(); window.scrollTo(0, 0); }} sx={{ position: 'fixed', left: 12, right: 12, bottom: 72, p: 1.6, borderRadius: 99, bgcolor: OR, color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 1100, cursor: 'pointer', px: 2.5 }}>
      <span>🛒 {t.count} item{t.count === 1 ? '' : 's'}</span><b>{inr(t.total)}</b><span>Checkout ›</span></Paper>}
  </Box>;
}
const CR = '#e9eef7', LN = '#d3dcee', DK = '#0b1b3f';
const GRN = 'linear-gradient(135deg,#15803d,#16a34a)', NAVY = 'linear-gradient(100deg,#050f2a 0%,#0a2a6b 65%,#0b57d0 100%)';
const pill = on => ({ borderRadius: 99, textTransform: 'none', fontWeight: 700, px: 2, background: on ? GRN : '#fff', color: on ? '#fff' : DK, border: '1px solid ' + (on ? OR : LN), boxShadow: 'none', '&:hover': { bgcolor: on ? OR : '#f9fafb', boxShadow: 'none' } });
function TopBar({ A }) {
  const h = posHeld(), today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const openHeld = i => { const hh = posHeld(), x = hh[i]; if (!x) return; if (POS.cart.length) hh.push({ at: Date.now(), cart: POS.cart, cust: POS.cust, disc: POS.disc, gst: POS.gst, mode: POS.mode, pay: POS.pay }); Object.assign(POS, { cart: x.cart, cust: x.cust, disc: x.disc, gst: x.gst, mode: x.mode, pay: x.pay }); hh.splice(i, 1); store.lset('pos_hold', JSON.stringify(hh.slice(0, 10))); A.re(); };
  const delHeld = i => { const hh = posHeld(); hh.splice(i, 1); store.lset('pos_hold', JSON.stringify(hh)); A.re(); };
  return <Stack direction="row" gap={1.5} flexWrap="wrap" alignItems="center" justifyContent="space-between" sx={{ mb: 'clamp(8px,1.6vh,18px)', flex: 'none', background: NAVY, borderRadius: '18px', px: 2, py: 1.2, boxShadow: '0 6px 20px rgba(5,15,42,.25)' }}>
    <Stack direction="row" alignItems="center" gap={2}>
      <Box sx={{ bgcolor: '#fff', borderRadius: '12px', px: 1.2, py: .5, display: 'flex', alignItems: 'center' }}><img src={LOGO} alt="C COMPUTER" style={{ height: 'clamp(30px,4vh,44px)' }} /></Box>
      <Box sx={{ width: 2, alignSelf: 'stretch', bgcolor: 'rgba(255,255,255,.25)' }} />
      <Box><Typography fontWeight={900} sx={{ color: '#fff', lineHeight: 1.1, fontSize: 'clamp(19px,1.7vw,26px)' }}>⚡ Quick <span style={{ color: '#38bdf8' }}>Order</span></Typography><Typography sx={{ color: '#dbeafe', fontWeight: 600, fontSize: 'clamp(12px,1vw,15px)' }}>📅 {today}</Typography></Box>
    </Stack>
    <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center">
      {h.map((x, i) => <Chip key={i} sx={{ bgcolor: '#fff', fontWeight: 700, height: 40, borderRadius: 99 }} label={`${x.cust ? x.cust.name : 'Held ' + (i + 1)} · ${x.cart.length}`} onClick={() => openHeld(i)} onDelete={() => delHeld(i)} />)}
      <Button sx={{ bgcolor: '#fff', color: DK, borderRadius: 99, fontWeight: 800, px: 2.5, height: 44, '&:hover': { bgcolor: '#f1f5f9' } }} onClick={() => posHold(A)}>⏸ Hold</Button>
      <Button sx={{ background: GRN, color: '#fff', borderRadius: 99, fontWeight: 800, px: 2.5, height: 44, boxShadow: '0 4px 14px rgba(22,163,74,.5)', '&:hover': { background: GRN } }} onClick={A.newOrder}>＋ New Order</Button>
    </Stack>
  </Stack>;
}
/* big category tiles (Available / Need re-stock), like the reference design */
function CatTiles({ A, onPick }) {
  const cats = {}, inS = {}; POS.prods.forEach(p => { const c = p.Category || 'Other'; cats[c] = (cats[c] || 0) + 1; if (posAvail(p) > 0) inS[c] = (inS[c] || 0) + 1; });
  const all = [['all', 'All Products', POS.prods.length, POS.prods.filter(p => posAvail(p) > 0).length]].concat(Object.keys(cats).sort().map(c => [c, c, cats[c], inS[c] || 0]));
  return <Box sx={{ display: 'flex', gap: 1.5, overflowX: 'auto', pb: .8, mb: 'clamp(6px,1.4vh,12px)', scrollSnapType: 'x mandatory', '&::-webkit-scrollbar': { height: 6 }, '&::-webkit-scrollbar-thumb': { bgcolor: LN, borderRadius: 9 } }}>
    {all.map(([k, label, n, av]) => { const on = POS.q.trim() ? k === 'all' : POS.cat === k, low = av === 0; return <Box key={k} onClick={() => { POS.cat = k; POS.q = ''; onPick(); A.re(); }}
      sx={{ flex: '0 0 auto', width: { xs: 140, md: 'clamp(128px,11vw,190px)' }, height: { xs: 100, md: 'clamp(66px,min(7.6vw,13vh),128px)' }, p: 1.2, borderRadius: '22px', cursor: 'pointer', position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'flex-start', scrollSnapAlign: 'start', background: on ? 'linear-gradient(135deg,#0f3d26,#15803d)' : '#fff', color: on ? '#fff' : DK, border: '2px solid ' + (on ? '#22c55e' : LN), boxShadow: on ? '0 0 0 3px rgba(34,197,94,.25)' : 'none', transition: 'all .15s', '&:hover': { transform: 'translateY(-2px)', boxShadow: '0 6px 18px rgba(0,0,0,.10)' } }}>
      <Box component="span" sx={{ display: 'inline-block', fontSize: 10.5, fontWeight: 700, px: 1, py: .2, borderRadius: 99, position: 'relative', whiteSpace: 'nowrap', border: 0, bgcolor: low ? '#ef4444' : '#16a34a', color: '#fff' }}>{low ? 'Need re-stock' : 'Available'}</Box>
      <Box sx={{ position: 'absolute', right: -6, bottom: -14, fontSize: { xs: 58, md: 72 }, opacity: on ? .35 : .18, filter: 'grayscale(.3)', lineHeight: 1 }}>{k === 'all' ? '🛍' : posIcon(k)}</Box>
      <Box sx={{ position: 'relative', minWidth: 0, maxWidth: '100%' }}><Typography fontWeight={800} noWrap sx={{ fontSize: { xs: 16, md: 'clamp(14px,min(1.3vw,2.6vh),21px)' }, lineHeight: 1.15 }}>{label}</Typography><Typography variant="caption" sx={{ opacity: .85, lineHeight: 1.2, display: 'block' }}>{n} items</Typography></Box>
    </Box>; })}
  </Box>;
}
function Center({ A, wide }) {
  const brands = Array.from(new Set(POS.prods.map(p => p.Brand).filter(Boolean))).sort();
  const [q, setQ0] = useState(POS.q), qRef = useRef(POS.q);
  const setQ = v => { qRef.current = v; setQ0(v); };
  const deb = useRef(debounce(() => { POS.q = qRef.current; A.re(); }, 150)).current;
  const l = posFiltered(), shown = l.slice(0, 60);
  const sel = { bgcolor: '#fff', borderRadius: 99, height: 'clamp(34px,5vh,40px)', fontSize: 14, fontWeight: 600, '& fieldset': { borderColor: LN } };
  const scan = () => posCam(A);
  return <Box sx={wide ? { display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%' } : undefined}>
    <Box sx={{ flex: 'none' }}>
    <TextField fullWidth placeholder="Naam / model shodho, athva Barcode / Serial scan karo" value={q} onChange={e => { setQ(e.target.value); deb(e.target.value); }}
      onKeyDown={ev => { if (ev.key !== 'Enter') return; const code = String(qRef.current || '').trim(); if (!code) return; const isCode = !/\s/.test(code) && code.length >= 4 && /\d/.test(code); POS.q = code; const one = posFiltered(); if (!isCode && one.length !== 1) { A.re(); return; } setQ(''); POS.q = ''; A.re(); if (!isCode) return A.add(one[0].ProductID); posScanCode(code, A); }}
      InputProps={{ startAdornment: <Box component="span" sx={{ mr: 1, fontSize: 20 }}>🔍</Box>, endAdornment: <IconButton onClick={scan} title="Scan" sx={{ color: OR }}><QrCodeScannerIcon /></IconButton> }}
      sx={{ mb: 'clamp(6px,1.4vh,16px)', '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 99, height: { xs: 50, md: 'clamp(40px,min(3.6vw,7vh),58px)' }, fontSize: { xs: 16, md: 'clamp(14px,1.1vw,17px)' }, px: 1.5 }, '& fieldset': { borderColor: OR + '66' } }} />
    <CatTiles A={A} onPick={() => setQ('')} />
    <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 'clamp(8px,1.8vh,16px)' }}>
      <Select size="small" value={POS.brand} displayEmpty onChange={e => { POS.brand = e.target.value; A.re(); }} sx={{ ...sel, minWidth: 130 }}><MenuItem value="">All Brands</MenuItem>{brands.map(b => <MenuItem key={b} value={b}>{b}</MenuItem>)}</Select>
      <Select size="small" value={POS.stock} displayEmpty onChange={e => { POS.stock = e.target.value; A.re(); }} sx={{ ...sel, minWidth: 130 }}><MenuItem value="">All Stock</MenuItem><MenuItem value="in">In stock</MenuItem><MenuItem value="out">Out of stock</MenuItem><MenuItem value="fav">♥ Favourites</MenuItem></Select>
      <Select size="small" value={POS.sort} onChange={e => { POS.sort = e.target.value; A.re(); }} sx={{ ...sel, minWidth: 150 }}><MenuItem value="pop">Sort: Popular</MenuItem><MenuItem value="lo">Price low→high</MenuItem><MenuItem value="hi">Price high→low</MenuItem><MenuItem value="name">Name A–Z</MenuItem></Select>
      <Button sx={{ ...pill(false), height: 'clamp(34px,5vh,40px)' }} onClick={() => { POS.view = POS.view === 'grid' ? 'list' : 'grid'; A.re(); }}>{POS.view === 'grid' ? '☰ List' : '▦ Grid'}</Button>
      <Typography variant="caption" sx={{ alignSelf: 'center', ml: 'auto', color: '#6b7280' }}>{l.length} products</Typography>
    </Stack>
    </Box>
    <Box sx={wide ? { flex: 1, minHeight: 0, overflowY: 'auto', pr: .5, pb: 2, mr: -.5 } : { pb: 10 }}>
    {shown.length ? <Box sx={{ display: 'grid', gap: 'clamp(10px,1vw,16px)', gridTemplateColumns: POS.view === 'list' ? 'minmax(0,1fr)' : { xs: 'repeat(2,minmax(0,1fr))', sm: 'repeat(auto-fill,minmax(clamp(150px,11.5vw,200px),1fr))' } }}>
      {shown.map(p => <PosCard key={p.ProductID} p={p} A={A} list={POS.view === 'list'} />)}
    </Box> : <Empty>No product found</Empty>}
    {l.length > shown.length && <Empty>Showing 60 of {l.length}. Search or choose a category to narrow down.</Empty>}
    </Box>
  </Box>;
}
/* product photo without a grey box (photo floats on the white card) */
function Photo({ id, h }) {
  const [u, setU] = useState(S.thumbs[id] || '');
  useEffect(() => { let on = true; if (S.thumbs[id] !== undefined) { setU(S.thumbs[id]); return; } loadThumbs([id]).then(t => { if (on) setU(t[id] || ''); }, () => { }); return () => { on = false; }; }, [id]);
  const [hr, hu] = useHd(id, u);
  return <Box ref={hr} sx={{ height: h, width: '100%', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '14px' }}>{u ? <img src={hu} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block', mixBlendMode: 'multiply' }} /> : <Box sx={{ width: h * .8, height: h * .8, borderRadius: 99, bgcolor: CR, display: 'grid', placeItems: 'center', fontSize: h > 80 ? 44 : 26, opacity: .6 }}>{posIcon((POS.prods.find(x => x.ProductID === id) || {}).Category || '')}</Box>}</Box>;
}
function PosCard({ p, A, list }) {
  const big = useMediaQuery('(min-width:1500px)');
  const av = posAvail(p), pr = posPriceOf(p), spec = [p.Brand, p.Model].filter(Boolean).join(' · ');
  const n = POS.cart.filter(x => x.id === p.ProductID).reduce((a, x) => a + x.qty, 0), first = POS.cart.findIndex(x => x.id === p.ProductID), last = POS.cart.map(x => x.id).lastIndexOf(p.ProductID);
  const fav = !!POS.fav[p.ProductID];
  const plus = <IconButton onClick={() => n ? posQty(first, 1, A) : A.add(p.ProductID)} sx={{ width: { xs: 42, md: 'clamp(38px,3vw,48px)' }, height: { xs: 42, md: 'clamp(38px,3vw,48px)' }, flex: 'none', fontSize: 24, fontWeight: 300, bgcolor: OR, color: '#fff', border: 0, boxShadow: '0 3px 10px rgba(22,163,74,.4)', '&:hover': { bgcolor: '#166534' } }}>+</IconButton>;
  return <Paper elevation={0} sx={{ p: 'clamp(10px,1vw,14px)', position: 'relative', display: 'flex', flexDirection: list ? 'row' : 'column', alignItems: list ? 'center' : 'stretch', gap: list ? 1.5 : .5, borderRadius: '22px', border: '1.5px solid ' + (n ? OR : LN), bgcolor: '#fff', height: '100%', minWidth: 0, transition: 'all .15s', '&:hover': { boxShadow: '0 8px 22px rgba(0,0,0,.07)' } }}>
    <IconButton size="small" onClick={() => { POS.fav[p.ProductID] = !fav; if (fav) delete POS.fav[p.ProductID]; store.lset('pos_fav', JSON.stringify(POS.fav)); A.re(); }} sx={{ position: 'absolute', top: 8, left: 8, zIndex: 1, color: fav ? OR : '#cbd5e1', fontSize: 18 }}>{fav ? '♥' : '♡'}</IconButton>
    {n > 0 && <Box sx={{ position: 'absolute', top: 10, right: 10, zIndex: 1, minWidth: 26, height: 26, px: .6, borderRadius: 99, bgcolor: '#e5e7eb', color: OR, fontWeight: 800, fontSize: 13, display: 'grid', placeItems: 'center' }}>{n}</Box>}
    <Box sx={{ width: list ? 70 : '100%', flex: 'none', pt: list ? 0 : 1.5 }}><Photo id={p.ProductID} h={list ? 56 : big ? 120 : 92} /></Box>
    <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
      <Typography fontWeight={800} title={p.Name} sx={{ fontSize: { xs: 14, md: 'clamp(13px,1vw,15px)' }, color: DK, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', minHeight: list ? 0 : 38, lineHeight: 1.25, mt: list ? 0 : 1 }}>{p.Name}</Typography>
      {spec && <Typography variant="caption" sx={{ color: '#9ca3af', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{spec}</Typography>}
      <Stack direction="row" justifyContent="space-between" alignItems="flex-end" gap={.5} sx={{ mt: 'auto', pt: 1 }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography noWrap sx={{ fontSize: 16, fontWeight: 700, color: pr ? '#15803d' : '#dc2626' }}>{pr ? inr(pr) : <span style={{ fontSize: 12 }}>Price not set</span>}</Typography>
          <Typography variant="caption" sx={{ fontWeight: 700, color: av > 0 ? (av <= 3 ? '#d97706' : '#16a34a') : '#dc2626' }}>{av > 0 ? '● Stock ' + nf(av) : '● Out of stock'}</Typography>
        </Box>
        <Stack direction="row" gap={.6} alignItems="center">{n > 0 && <IconButton onClick={() => posQty(last, -1, A)} sx={{ width: 34, height: 34, border: '1.5px solid ' + LN, color: DK }}>−</IconButton>}{plus}</Stack>
      </Stack>
    </Box>
  </Paper>;
}
function posAdd(pid, re) {
  const p = POS.prods.find(x => x.ProductID === pid); if (!p) return; const ex = POS.cart.find(l => l.id === pid);
  const pr = posPriceOf(p), isQty = p.TrackingType === 'QTY';
  if (ex && isQty) ex.qty++;
  else if (ex && POS.cart.filter(l => l.id === pid).length >= posAvail(p)) return toast('Stock ma aatla j nang chhe', 'bad');
  else { const l = { id: pid, item: '', serial: '', name: p.Name, brand: p.Brand, model: p.Model, qty: 1, price: pr, disc: 0, track: p.TrackingType, av: posAvail(p), cost: (POS.price[pid] || {}).cost }; POS.cart.push(l); posCost(l, re); }
  if (posAvail(p) <= 0) toast(p.Name + ' is out of stock. Order will wait for stock.', 'bad');
  re();
}
function posQty(i, d, A) { const l = POS.cart[i]; if (!l) return; if (l.track !== 'QTY' && d > 0) return A.add(l.id); if (l.qty + d < 1) POS.cart.splice(i, 1); else l.qty = l.qty + d; A.re(); }

function Cart({ A, wide }) {
  const t = posTotals(), pays = ['Cash', 'UPI HDFC', 'UPI IDBI', 'Card', 'Bank Transfer', 'Credit / Udhar', 'Split'];
  const H = ({ children }) => <Typography sx={{ fontSize: 13, color: '#6b7280', fontWeight: 600, mt: 2, mb: .8 }}>{children}</Typography>;
  return <Paper elevation={0} sx={{ p: 'clamp(12px,1.3vw,20px)', borderRadius: '26px', border: '1px solid ' + LN, bgcolor: '#fff', ...(wide ? { height: '100%', overflowY: 'auto', minHeight: 0 } : {}) }}>
    <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1} sx={{ background: NAVY, borderRadius: '14px', px: 1.5, py: 1.1, color: '#fff' }}>
      {!wide ? <IconButton onClick={() => { POS.step = 'shop'; A.re(); }} sx={{ border: '1px solid rgba(255,255,255,.4)', color: '#fff' }}>‹</IconButton> : <Box sx={{ fontSize: 22 }}>🛒</Box>}
      <Box sx={{ flex: 1, ml: 1 }}><Typography fontWeight={900} sx={{ color: '#fff', fontSize: 19 }}>{POS.mode === 'quote' ? 'Quotation' : POS.mode === 'order' ? 'Order' : 'Walk-in Sale'}</Typography></Box><Typography sx={{ fontWeight: 800 }}>{t.count} item{t.count === 1 ? '' : 's'}</Typography>
    </Stack>
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', bgcolor: CR, borderRadius: 99, p: .5, mt: 2 }}>
      {[['walkin', 'Walk-in'], ['order', 'Order'], ['quote', 'Quotation']].map(([k, lab]) => <Button key={k} onClick={() => { POS.mode = k; A.re(); }} sx={{ borderRadius: 99, textTransform: 'none', fontWeight: 700, py: 1, background: POS.mode === k ? GRN : 'transparent', color: POS.mode === k ? '#fff' : DK, boxShadow: POS.mode === k ? '0 3px 10px rgba(22,163,74,.4)' : 'none', '&:hover': { background: POS.mode === k ? GRN : '#dde5f3' } }}>{lab}</Button>)}
    </Box>
    <H>Customer</H>
    <CustBox A={A} />
    <Stack direction="row" justifyContent="space-between" alignItems="center"><H>Order list</H><Stack direction="row" gap={.5}><Button size="small" sx={{ textTransform: 'none', mt: 1, fontWeight: 800 }} onClick={() => posSetsDialog(A)}>📦 Set</Button>{POS.cart.length > 0 && <Button size="small" color="error" sx={{ textTransform: 'none', mt: 1 }} onClick={() => { POS.cart = []; POS.disc = 0; A.re(); }}>🗑 Clear</Button>}</Stack></Stack>
    <Box sx={{ border: '1px solid ' + LN, borderRadius: '18px', px: 1.2, overflow: 'auto' }}>{POS.cart.length ? POS.cart.map((l, i) => <CartLine key={i} l={l} i={i} A={A} />) : <Box sx={{ py: 4, textAlign: 'center', color: '#9ca3af' }}><Box sx={{ fontSize: 36 }}>🛒</Box>Cart is empty. Tap + on a product.</Box>}</Box>
    <H>Payment Details</H>
    <Stack gap={.7}>
      <Row a="Subtotal" b={inr(t.gross)} /><Row a="Item discount" b={inr(t.ld)} />
      <Stack direction="row" justifyContent="space-between" alignItems="center"><span>Overall discount ₹</span><TextField size="small" sx={{ width: 110, '& .MuiOutlinedInput-root': { borderRadius: 99 } }} inputProps={{ inputMode: 'decimal', style: { textAlign: 'right' } }} value={POS.disc || 0} onChange={e => { POS.disc = +e.target.value || 0; A.re(); }} /></Stack>
      <FormControlLabel control={<Checkbox checked={POS.gst} onChange={e => { POS.gst = e.target.checked; A.re(); }} sx={{ color: OR, '&.Mui-checked': { color: OR } }} />} label="GST 18% umero" />
      {POS.gst && <><Row a="CGST (9%)" b={inr(t.gst / 2)} /><Row a="SGST (9%)" b={inr(t.gst / 2)} /></>}
      <Box sx={{ borderTop: '1.5px dashed ' + LN, pt: 1.2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><Typography fontWeight={700}>Total {POS.gst ? '(incl. GST)' : ''}</Typography><Typography sx={{ fontSize: 26, fontWeight: 900, color: OR }}>{inr(t.total)}</Typography></Box>
    </Stack>
    <H>Payment method</H>
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 1 }}>{pays.map(x => <Button key={x} size="small" onClick={() => { POS.pay = x; A.re(); }} sx={{ ...pill(POS.pay === x), px: 1, py: .8, fontSize: 13 }}>{x}</Button>)}</Box>
    {t.total > 0 && POS.pay !== 'Credit / Udhar' && (() => { const pd = POS.paid === undefined || POS.paid === '' ? t.total : Math.min(+POS.paid || 0, t.total), bk = Math.max(0, Math.round((t.total - pd) * 100) / 100); return <Box sx={{ mt: 1.5, p: 1.2, borderRadius: 2, bgcolor: bk ? '#fff7ed' : '#f9fafb', border: '1px solid ' + (bk ? '#fdba74' : '#e5e7eb') }}>
      <Stack direction="row" gap={1} alignItems="center"><TextField size="small" label={'Customer e aapya ₹ (' + POS.pay + ')'} inputProps={{ inputMode: 'decimal' }} value={POS.paid === undefined ? '' : POS.paid} placeholder={String(t.total)} onChange={e => { POS.paid = e.target.value.replace(/[^\d.]/g, ''); A.re(); }} sx={{ flex: 1, bgcolor: '#fff' }} /><Button size="small" onClick={() => { POS.paid = undefined; A.re(); }}>Pura</Button></Stack>
      <Typography sx={{ mt: .8, fontWeight: 800, color: bk ? '#c2410c' : '#15803d' }}>{bk ? 'Baki (udhar): ' + inr(bk) : 'Pura paisa aavi gaya ✅'}</Typography></Box>; })()}
    <Stack gap={1} sx={{ mt: 2 }}>
      <Button size="large" variant="contained" sx={{ bgcolor: OR, borderRadius: 99, py: 1.5, fontWeight: 800, textTransform: 'none', fontSize: 16, boxShadow: 'none' }} onClick={() => posSave(POS.mode === 'walkin' ? 'walkin' : 'order', A)}>{POS.mode === 'walkin' ? 'Save Walk-in Sale' : 'Save Order'} · {inr(t.total)}</Button>
      <Button size="large" variant="contained" sx={{ bgcolor: DK, borderRadius: 99, py: 1.3, fontWeight: 700, textTransform: 'none', boxShadow: 'none' }} onClick={() => posSave('invoice', A)}>🧾 Generate Invoice</Button>
      <Stack direction="row" gap={1}><Button fullWidth sx={pill(false)} onClick={() => posSave('quote', A)}>Save as Quotation</Button><Button fullWidth sx={pill(false)} onClick={() => posHold(A)}>Hold Order</Button></Stack>
    </Stack>
  </Paper>;
}
const Row = ({ a, b }) => <Stack direction="row" justifyContent="space-between"><span>{a}</span><b>{b}</b></Stack>;
function CartLine({ l, i, A }) {
  const [typed, setTyped] = useState(l.typed || l.serial || '');
  useEffect(() => { setTyped(l.typed || l.serial || ''); }, [l.typed, l.serial]);
  const free = (POS.free[l.id] || []).filter(x => x.itemId === l.item || !POS.cart.some(o => o.item === x.itemId));
  const desc = l.track === 'QTY' && !l.typed ? posDescSerials(l.id).filter(x => !POS.cart.some(o => o.typed === x)) : [];
  const showType = l.track !== 'QTY' || l.typed || l._sopen || posDescSerials(l.id).length;
  const onType = () => {
    const v = typed.trim(), V = v.toUpperCase(), f = (POS.free[l.id] || []).find(y => [y.serial, y.barcode, y.itemId].some(z => z && String(z).toUpperCase() === V));
    if (f && POS.cart.some(o => o !== l && o.item === f.itemId)) { toast('Aa serial pehla umeryo chhe', 'bad'); setTyped(''); return; }
    if (f) { l.item = f.itemId; l.serial = f.serial; l.typed = ''; A.re(); return; }
    if (!v) { l.typed = ''; A.re(); return; }
    if (v === (l.serial || '') || v === l.typed) return;
    posFindItem(v).then(g => {
      const it = g && g.item;
      if (it && it.status && it.status !== 'Available') { setTyped(''); return posItemBad(it); }
      if (it && it.productId !== l.id) { setTyped(''); const p = POS.prods.find(x => x.ProductID === it.productId); return posWarn('Biju product', 'Serial ' + v + ' "' + (p ? p.Name : it.productId) + '" nu chhe, "' + l.name + '" nu nathi.'); }
      if (it && l.track !== 'QTY') { if (POS.cart.some(o => o !== l && o.item === it.itemId)) { setTyped(''); return toast('Aa serial pehla umeryo chhe', 'bad'); } l.item = it.itemId; l.serial = it.serial || ''; l.typed = ''; A.re(); return; }
      l.typed = v; if (l.track !== 'QTY') { l.item = ''; toast('Aa serial stock list ma nathi – order ma note tarike lakhase.', ''); } A.re();
    });
  };
  const scan = () => openScanner(code => {
    const c = String(code).trim().toUpperCase(), f = (POS.free[l.id] || []).find(x => [x.serial, x.barcode, x.itemId].some(v => v && String(v).toUpperCase() === c));
    if (!f) { posFindItem(code).then(g => { const it = g && g.item; if (it && it.status && it.status !== 'Available') return posItemBad(it); toast('Aa serial aa product na stock ma nathi: ' + code, 'bad'); }); return; }
    if (POS.cart.some(o => o !== l && o.item === f.itemId)) return toast('Aa serial pehla umeryo chhe', 'bad');
    l.item = f.itemId; l.serial = f.serial; A.re();
  }, 'Serial scan karo');
  return <Stack direction="row" gap={1.2} sx={{ py: 1.2, borderBottom: '1px dashed ' + LN }}>
    <Box sx={{ width: 64, height: 64, flex: 'none', borderRadius: '14px', bgcolor: CR, p: .6 }}><Photo id={l.id} h={52} /></Box>
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <Stack direction="row" justifyContent="space-between" gap={1}><Typography variant="body2" fontWeight={800} sx={{ color: DK }}>{l.name}</Typography><Button size="small" sx={{ minWidth: 0, p: 0 }} onClick={() => { l._ed = !l._ed; A.re(); }}>✏ Edit</Button></Stack>
      <Stack direction="row" justifyContent="space-between"><Typography variant="caption" color="text.secondary">{inr(l.price)} <b style={{ color: OR }}>x{l.qty}</b>{l.disc ? ' · Disc ' + inr(l.disc) : ''}{l.model ? ' · ' + l.model : ''}</Typography><b>{inr(l.qty * l.price - (+l.disc || 0))}</b></Stack>
      {showType ? <TextField fullWidth size="small" sx={{ mt: .5 }} placeholder={l.track === 'QTY' ? '✍ Serial (hoy to j lakho)' : '✍ Serial number lakho'} value={typed} onChange={e => setTyped(e.target.value)} onBlur={onType} onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); }} autoComplete="off" />
        : <Button size="small" sx={{ p: 0, mt: .5 }} onClick={() => { l._sopen = 1; A.re(); }}>+ Serial umero (hoy to)</Button>}
      {desc.length > 0 && <Stack direction="row" gap={.5} flexWrap="wrap" sx={{ mt: .5 }} alignItems="center"><small>Stock na serial:</small>{desc.slice(0, 12).map(x => <Chip key={x} size="small" label={x} onClick={() => { l.typed = x; A.re(); }} />)}</Stack>}
      {l.track !== 'QTY' && <Stack direction="row" gap={1} sx={{ mt: .5 }}><TextField select fullWidth size="small" value={l.item} onChange={e => { const f = (POS.free[l.id] || []).find(y => y.itemId === e.target.value); l.item = e.target.value; l.serial = f ? f.serial : ''; A.re(); }} SelectProps={{ displayEmpty: true }}>
        <MenuItem value="">{l.track === 'SERIAL' ? '⚠ Serial pasand karo' : 'Serial (optional)'}</MenuItem>{free.map(x => <MenuItem key={x.itemId} value={x.itemId}>{x.serial || x.itemId}</MenuItem>)}</TextField><IconButton onClick={scan}>📷</IconButton></Stack>}
      {isAdmin() && +l.cost > 0 && +l.price > 0 && (l.price - (+l.disc || 0) / (l.qty || 1)) < +l.cost && <Typography variant="caption" sx={{ display: 'block', color: '#b91c1c', fontWeight: 800 }}>⚠ Kharid {inr(l.cost)} karta ochho bhav</Typography>}
      {(l._ed || !(+l.price)) && <Stack direction="row" gap={1} alignItems="center" sx={{ mt: 1 }}>
        <Stack direction="row" alignItems="center" sx={{ border: '1px solid #e5e7eb', borderRadius: 9 }}><IconButton size="small" onClick={() => posQty(i, -1, A)}>−</IconButton><b>{l.qty}</b><IconButton size="small" onClick={() => posQty(i, 1, A)}>+</IconButton></Stack>
        <TextField size="small" label={+l.price ? 'Price' : 'Price lakho ₹'} autoFocus={!(+l.price)} color={+l.price ? undefined : 'warning'} inputProps={{ inputMode: 'decimal' }} value={l._pt !== undefined ? l._pt : (l.price || '')} onChange={e => { l._pt = e.target.value; l.price = +e.target.value || 0; A.re(); }} />
        <TextField size="small" label="Disc ₹" inputProps={{ inputMode: 'decimal' }} value={l.disc || 0} onChange={e => { l.disc = +e.target.value || 0; A.re(); }} />
      </Stack>}
    </Box>
    <IconButton size="small" onClick={() => { POS.cart.splice(i, 1); A.re(); }}><CloseIcon fontSize="small" /></IconButton>
  </Stack>;
}
/* customer: type 10-digit mobile -> old customer fills in by itself, else enter new name */
const seqR = { n: 0 };
function CustBox({ A }) {
  const c = POS.cust;
  const [mo, setMo] = useState(c ? String(c.mobile || '').replace(/\D/g, '').slice(-10) : ''), [busyS, setBusyS] = useState(false);
  useEffect(() => { setMo(POS.cust ? String(POS.cust.mobile || '').replace(/\D/g, '').slice(-10) : ''); }, [POS.cust]);
  const [nr, setNr] = useState(null);
  const nameRun = useRef(debounce(async v => { if (v.trim().length < 2) return setNr(null); try { setNr(await api('cust.search', { q: v.trim() })); } catch (e) { } }, 250)).current;
  const onMob = async v => {
    if (/[a-zA-Z઀-૿]/.test(v)) { setMo(v); nameRun(v); return; }
    setNr(null);
    const m = v.replace(/\D/g, '').slice(0, 10); setMo(m);
    if (m.length < 10) { if (POS.cust && String(POS.cust.mobile || '').slice(-10) !== m) { POS.cust = null; A.re(); } return; }
    const my = ++seqR.n; setBusyS(true);
    let r = []; try { r = await api('cust.search', { q: m }); } catch (e) { }
    if (my !== seqR.n) return; setBusyS(false);
    const x = (r || []).find(y => String(y.mobile || y.Mobile || '').replace(/\D/g, '').slice(-10) === m);
    POS.cust = x ? { name: x.name || x.Name, mobile: m, address: x.address || x.Address || '', id: x.id || x.CustomerID } : { name: '', mobile: m, address: '', _new: true };
    A.re(); if (x) toast('Customer: ' + POS.cust.name, 'ok');
  };
  return <Box>
    <Stack direction="row" gap={1}><TextField fullWidth id="posmob" placeholder="📱 Mobile number athva naam lakho" inputProps={{ maxLength: 40, style: { fontSize: 16 } }} value={mo} onChange={e => onMob(e.target.value)} autoComplete="off" sx={{ '& fieldset': { borderColor: '#d1d5db' } }} /><Button variant="outlined" onClick={() => posCustDialog(A)} title="Naam thi shodho">🔍</Button></Stack>
    {nr && nr.length > 0 && !c && <Paper variant="outlined" sx={{ mt: .5, maxHeight: 220, overflow: 'auto' }}>{nr.slice(0, 8).map((x, i) => <Stack key={i} direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 1.2, py: .8, cursor: 'pointer', borderBottom: '1px solid #eee', '&:hover': { bgcolor: '#f3f4f6' } }} onClick={() => { POS.cust = { name: x.name || x.Name, mobile: String(x.mobile || x.Mobile || '').replace(/\D/g, '').slice(-10), address: x.address || x.Address || '', id: x.id || x.CustomerID }; setNr(null); setMo(POS.cust.mobile); A.re(); }}><b>{x.name || x.Name}</b><small>{x.mobile || x.Mobile || ''}</small></Stack>)}</Paper>}
    {nr && nr.length === 0 && !c && /[a-zA-Z઀-૿]/.test(mo) && <Paper variant="outlined" sx={{ mt: .5, p: 1, bgcolor: '#f3f4f6' }}><Typography variant="caption" sx={{ fontWeight: 700 }}>🆕 Navo customer: {mo.trim()}</Typography>
      <TextField fullWidth size="small" autoFocus placeholder="Mobile number lakho (10 ank)" inputProps={{ inputMode: 'numeric', maxLength: 16 }} sx={{ mt: .5, bgcolor: '#fff' }} onChange={async e => { const m = mob10(e.target.value).replace(/\D/g, '').slice(0, 10); e.target.value = m; if (m.length < 10) return; let L = []; try { L = await api('cust.search', { q: m }); } catch (er) { } const x = (L || []).find(y => String(y.mobile || y.Mobile || '').replace(/\D/g, '').slice(-10) === m); POS.cust = x ? { name: x.name || x.Name, mobile: m, address: x.address || x.Address || '', id: x.id || x.CustomerID } : { name: mo.trim(), mobile: m, address: '', _new: true }; setNr(null); setMo(m); A.re(); }} /></Paper>}
    <Box sx={{ mt: 1 }}>{busyS ? <small>⏳ Shodhe chhe…</small> : !c ? <Typography variant="caption" color="text.secondary">10 ank lakho – juno customer hashe to naam aapo-aap aavi jashe</Typography>
      : c._new ? <Paper variant="outlined" sx={{ p: 1, bgcolor: '#f3f4f6', borderColor: '#d1d5db' }}><Typography variant="caption" sx={{ color: '#15803d', fontWeight: 700 }}>🆕 Navo customer</Typography>
        <TextField fullWidth size="small" id="posnn" placeholder="Customer naam *" defaultValue={c.name} onChange={e => { c.name = e.target.value.trim(); }} sx={{ my: .5, bgcolor: '#fff' }} autoFocus />
        <TextField fullWidth size="small" placeholder="Address (optional)" defaultValue={c.address} onChange={e => { c.address = e.target.value.trim(); }} sx={{ bgcolor: '#fff' }} /></Paper>
        : <Paper variant="outlined" sx={{ p: 1, bgcolor: '#ecfdf5', borderColor: '#86efac', color: '#065f46', display: 'flex', justifyContent: 'space-between' }}><span>✅ <b>{c.name}</b>{c.address ? <small> · {c.address}</small> : null}</span><IconButton size="small" onClick={() => { POS.cust = null; setMo(''); A.re(); }}><CloseIcon fontSize="small" /></IconButton></Paper>}</Box>
  </Box>;
}
function CustSearch({ onUse }) {
  const [q, setQ] = useState(''), [r, setR] = useState(null), [nw, setNw] = useState({ n: '', m: '', a: '', id: '' }), [old, setOld] = useState(false);
  const run = useRef(debounce(async v => { if (v.trim().length < 2) return setR(null); try { setR(await api('cust.search', { q: v.trim() })); } catch (e) { } }, 250)).current;
  const onM = async v => {
    const m = v.replace(/\D/g, '').slice(0, 10); setNw(o => ({ ...o, m, id: m.length < 10 ? '' : o.id })); setOld(false);
    if (m.length < 10) return;
    let L = []; try { L = await api('cust.search', { q: m }); } catch (e) { }
    const x = (L || []).find(y => String(y.mobile || y.Mobile || '').replace(/\D/g, '').slice(-10) === m);
    if (x) { setOld(true); setNw(o => o.m === m ? { n: x.name || x.Name || '', m, a: x.address || x.Address || '', id: x.id || x.CustomerID || '' } : o); }
  };
  const go = () => { const n = nw.n.trim(), m = nw.m.replace(/\D/g, ''); if (m.length !== 10) return toast('10 ank no mobile lakho', 'bad'); if (!n) return toast('Customer naam lakho', 'bad'); onUse({ name: n, mobile: m, address: nw.a.trim(), id: nw.id || undefined }); };
  return <Stack gap={1.5}>
    <b>Customer (seedhu ahi j lakho)</b>
    <TextField autoFocus fullWidth label="Mobile * (10 ank)" inputProps={{ inputMode: 'numeric', maxLength: 16 }} value={nw.m} onChange={e => onM(mob10(e.target.value))} helperText={old ? '✅ Juno customer - naam aapo-aap aavi gayu' : ''} />
    <TextField fullWidth label="Name *" value={nw.n} onChange={e => setNw({ ...nw, n: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') go(); }} />
    <TextField label="Address" value={nw.a} onChange={e => setNw({ ...nw, a: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') go(); }} />
    <Button variant="contained" onClick={go}>Use this customer</Button>
    <b style={{ marginTop: 8 }}>Naam thi shodho (jaruri hoy to)</b>
    <TextField placeholder="Search existing customer by name / mobile" value={q} onChange={e => { setQ(e.target.value); run(e.target.value); }} />
    {r && (r.length ? r.slice(0, 8).map((c, i) => <Stack key={i} direction="row" justifyContent="space-between" alignItems="center" sx={{ py: .5, borderBottom: '1px solid #eee' }}><span><b>{c.name || c.Name}</b><br /><small>{c.mobile || c.Mobile || ''}</small></span><Button size="small" variant="contained" onClick={() => onUse({ name: c.name || c.Name, mobile: c.mobile || c.Mobile, address: c.address || c.Address || '', id: c.id || c.CustomerID })}>Use</Button></Stack>) : <small>No customer found</small>)}
  </Stack>;
}
function posCustDialog(A) { const d = openDialog('Customer', () => <CustSearch onUse={c => { POS.cust = c; d.close(); A.re(); }} />, { maxWidth: 'sm' }); }
function posHold(A) {
  if (!POS.cart.length) return toast('Cart is empty', 'bad');
  const h = posHeld(); h.unshift({ at: Date.now(), cart: POS.cart, cust: POS.cust, disc: POS.disc, gst: POS.gst, mode: POS.mode, pay: POS.pay }); store.lset('pos_hold', JSON.stringify(h.slice(0, 10)));
  A.newOrder(); toast('Order held. Open "Held orders" to continue.');
}
/* after one button: bill ready -> Print / WhatsApp / open / next bill */
function posBillDone(id, o, warn) {
  const cu = (o && o.customer) || {};
  const d = openDialog('✅ Bill taiyar', () => <Box>
    <Typography sx={{ fontSize: 26, fontWeight: 900 }}>{id}</Typography>
    <Typography sx={{ fontWeight: 700 }}>{cu.name || ''}{cu.mobile ? ' · ' + cu.mobile : ''}</Typography>
    {o && o.total !== undefined && <Typography sx={{ fontSize: 22, fontWeight: 900, mt: .5 }}>{inr(o.total)}</Typography>}
    {o && <Typography variant="body2" sx={{ mt: .3 }}>Status: {o.status}</Typography>}
    {warn && <Alert severity="warning" sx={{ mt: 1 }}>{warn}</Alert>}
    {!o && <Alert severity="info" sx={{ mt: 1 }}>Bill save thayu. Print / WhatsApp mate "Bill kholo" dabavo.</Alert>}
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} sx={{ mt: 2 }}>
      <Button fullWidth size="large" variant="contained" disabled={!o} onClick={() => printInvoice(o)} sx={{ minHeight: 52, fontWeight: 800 }}>🖨 Print</Button>
      <Button fullWidth size="large" variant="contained" color="success" disabled={!o} onClick={() => docPdfWa(invoiceHtml(o), (cu.name ? cu.name + ' - ' : '') + 'Invoice ' + id, cu.mobile, `Namaste ${cu.name || ''}, C COMPUTER thi tamaru bill (${id}) mokli chhe. Total ₹${Math.round(+o.total || 0)}. Aabhar! – C COMPUTER, 8160088439`).catch(e => toast(e.message || 'WhatsApp na thayu', 'bad'))} sx={{ minHeight: 52, fontWeight: 800 }}>📲 WhatsApp</Button>
    </Stack>
    <Stack direction="row" gap={1} sx={{ mt: 1 }}>
      <Button fullWidth variant="outlined" onClick={() => { d.close(); go('sales'); setTimeout(() => openOrder(id), 600); }}>📄 Bill kholo</Button>
      <Button fullWidth variant="outlined" onClick={() => d.close()}>➕ Navo bill</Button>
    </Stack>
  </Box>, { maxWidth: 'xs', sticky: true });
  toast('Bill ' + id + ' save thayu', warn ? 'bad' : 'ok');
}
function posSave(k, A) {
  return (async () => {
  /* mistake checks first (the loading screen would cover this question) */
  if (k !== 'quote' && POS.cart.length && POS.cust && POS.cust.name && !(await posChecks(POS.cust, posTotals()))) return;
  /* 29 Dec: urgent sale is never blocked. Typed serial not in stock, or Quantity item with no stock -> bill is saved as Pending + "Purchase Pending" task, sale goes ahead (asked here, before the loading screen) */
  const shortL = (k === 'walkin' || k === 'invoice') ? POS.cart.filter(l => (l.track === 'SERIAL' && !l.item && l.typed) || (l.track === 'QTY' && (+l.av || 0) < (+l.qty || 0))) : [];
  if (shortL.length && POS.cust && POS.cust.name && !(await confirmBox(shortL.map(l => l.name + (l.typed ? ' (serial ' + l.typed + ')' : ' x' + l.qty)).join(', ') + ' stock ma nathi.\n\nBill Pending ma save thashe ane "Purchase Pending" task banshe. Maal aave pachhi bill Delivered karjo.\n\nAagad vadhvu?'))) return;
  return work(async () => {
    if (!POS.cart.length) return toast('Cart is empty', 'bad'); const t = posTotals(), c = POS.cust;
    if (c && c._new && !c.name) { const n = document.getElementById('posnn'); if (n) n.focus(); return toast('Navo customer chhe – naam lakho', 'bad'); }
    if (!c || !c.name) { posCustDialog(A); return toast('Select or add a customer first', 'bad'); }
    if (k === 'quote') {
      const body = { name: c.name, mobile: c.mobile, address: c.address || '', customerId: c.id || '', gst: POS.gst, gstRate: 18, date: new Date().toISOString().slice(0, 10), billDisc: t.od, note: 'POS', lines: POS.cart.map(l => ({ kind: 'Product', part: '', productId: l.id, name: l.name, brand: l.brand, model: l.model, spec: '', qty: l.qty, unitPrice: l.price, lineDisc: l.disc || 0, cost: isAdmin() ? l.cost : undefined })) };
      const r = await api('quote.save', body, { rid: rid(), loader: true, offq: true });
      if (r.offline) { toast('📴 Internet nathi. Quotation aa PC par save thai (' + r.id + '). Print/PDF internet aave pachhi thase.'); A.newOrder(); return; }
      toast('Quotation ' + r.id + ' saved'); A.newOrder(); go('quote', { id: r.id }); return;
    }
    if (!/^\d{10}$/.test(String(c.mobile || '').replace(/\D/g, '').slice(-10))) { posCustDialog(A); return toast('Mobile number (10 digits) is needed for an order', 'bad'); }
    const miss = POS.cart.filter(l => l.track === 'SERIAL' && !l.item);
    const missPick = miss.filter(l => !l.typed);
    if (missPick.length && (k === 'walkin' || k === 'invoice')) throw new Error('"' + missPick[0].name + '": serial pasand karo athva lakho.');
    const ppTxt = shortL.length ? 'Purchase Pending: ' + shortL.map(l => l.name + (l.typed ? ' serial ' + l.typed : ' x' + l.qty)).join(', ') : '';
    const sig = posSig(c, t);
    const payPd = POS.pay === 'Credit / Udhar' ? 0 : (POS.paid === undefined || POS.paid === '' ? t.total : Math.min(+POS.paid || 0, t.total)), payBk = Math.max(0, Math.round((t.total - payPd) * 100) / 100);
    const allSer = POS.cart.every(l => l.track === 'QTY' || l.item) && !shortL.length;
    const body = { status: allSer ? 'Reserved' : 'Pending', customerId: c.id || undefined, customer: { name: c.name, mobile: c.mobile, address: c.address || '' }, note: ('POS ' + (k === 'walkin' ? 'walk-in' : k) + ' · Pay: ' + POS.pay + (payBk > 0 ? ' · Aavya ' + payPd + ' · BAKI ' + payBk : '') + (t.od ? ' · Disc ' + t.od : '') + (POS.gst ? ' · GST 18%' : '') + (POS.cart.some(l => l.typed) ? ' · SN: ' + POS.cart.filter(l => l.typed).map(l => l.name.split(' ').slice(0, 3).join(' ') + ' ' + l.typed).join(', ') : '')).slice(0, 200), lines: POS.cart.map(l => ({ productId: l.id, qty: l.qty, unitPrice: l.price, itemId: l.item || undefined })), sheet: (k === 'walkin' || k === 'invoice') ? { bill: t.total, paid: payPd, pay: POS.pay } : undefined };
    const snap = { lines: POS.cart.map(l => ({ name: l.name, serial: l.serial || l.typed || '', qty: l.qty, price: l.price, disc: l.disc })), totals: t, cust: { name: c.name, mobile: c.mobile, address: c.address || '' }, pay: POS.pay, paid: payPd, baki: payBk };
    /* one id per bill: if the first Save is slow and Save is pressed again for the same bill, the server returns the first bill (no double bill) */
    if (!POS._rid || POS._ridSig !== sig) { POS._rid = rid(); POS._ridSig = sig; }
    const r = await api('ord.create', body, { rid: POS._rid, loader: true });
    POS._rid = null; POS._ridSig = null;
    const ids = POS.cart.map(l => l.item).filter(Boolean);
    if (r.offline) {   /* no internet: bill is kept on this PC, temporary bill is printed */
      scMark(ids, 'Reserved', r.orderId);
      toast('📴 Internet nathi. Bill aa PC par save thayu (' + r.orderId + '). Internet aave tyare ERP ma chadhi jase.');
      A.newOrder();
      try { printHtml(offlineBillHtml(Object.assign({ no: r.orderId, date: new Date().toLocaleDateString('en-IN') }, snap))); } catch (e) { }
      return;
    }
    try { localStorage.setItem('pos_last', JSON.stringify({ sig, at: Date.now(), id: r.orderId })); } catch (e) { }
    if (ppTxt) { try { await api('tasks.save', { text: ppTxt + ' (bill ' + r.orderId + ')', customer: (c.name || '') + (c.mobile ? ' ' + c.mobile : ''), date: new Date().toISOString().slice(0, 10) }, { rid: rid(), loader: false }); } catch (e) { toast('Bill thayu, pan Purchase Pending task na banyu: ' + (e.message || ''), 'bad'); } }
    /* walk-in: the customer takes the goods now, so the bill is marked Delivered (pieces go out of stock as sold) */
    let warn = '';
    if (k === 'walkin' && body.status === 'Reserved') { try { await api('ord.status', { orderId: r.orderId, status: 'Delivered', note: 'POS walk-in' }, { rid: rid(), loader: false }); scMark(ids, 'Sold', r.orderId); } catch (e) { warn = 'Bill Reserved rahyu, Delivered na thayu: ' + (e.message || ''); scMark(ids, 'Reserved', r.orderId); } }
    else scMark(ids, body.status === 'Reserved' ? 'Reserved' : 'Available', r.orderId);
    A.newOrder();
    let o = null; try { o = await api('ord.get', { id: r.orderId }, { loader: false }); } catch (e) { o = null; }
    posBillDone(r.orderId, o, warn);
  });
  })();
}
