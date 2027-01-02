import { SerialHits } from './Serial.jsx';
import React, { useEffect, useState } from 'react';
import { Box, Button, Checkbox, FormControlLabel, MenuItem, Select, Stack, Tab, Tabs, TextField, Typography, Chip, Alert } from '@mui/material';
import PrintIcon from '@mui/icons-material/PrintOutlined';
import { api, S, nf, isAdmin, isAcct, LI, LT, rid, toast, work, TRK, csvDownload, lastWriteAt, trkByCat } from '../lib/core.js';
import { PageHead, Skel, Pager, Thumb, DataTable, Stat, Grid, openDialog, Loading, promptBox, confirmBox } from '../lib/ui.jsx';
import { useList, useFilter, useDebounced } from '../lib/hooks.js';
import { go, refresh } from '../lib/nav.js';
import { catItems, PhotoWidget } from './Products.jsx';
import { printItemsNow } from './Print.jsx';
import { printOwnStickers, OWN_DESIGNS, ownDesign, ownLabelHtml } from './BrecOld.jsx';

export const sf = { q: '', category: '', low: false, page: 1, tab: 'stock', mtype: '', mq: '', mpage: 1 };
const MOVE_TYPES = ['PURCHASE_IN', 'OPENING_IN', 'RESERVE', 'RELEASE', 'DELIVER', 'RETURN_IN', 'INSPECT_OK', 'INSPECT_DAMAGED', 'DAMAGE', 'WRITE_OFF', 'BUILD_USE', 'BUILD_RELEASE', 'BUILD_SOLD', 'ADJUST_PLUS', 'ADJUST_MINUS', 'HISAB_OUT'];

export default function Stock() {
  const [tab, setTab] = useState(sf.tab);
  return <Box>
    <PageHead title={LI('stock')}>{(isAdmin() || /nakul/i.test((S.user && S.user.name) || '')) && <><Button variant="outlined" onClick={hisabSync}>📥 Hisab Excel</Button> <Button variant="outlined" sx={{ ml: 1 }} onClick={serialAll}>🔢 Badha ek sathe serial</Button> {isAdmin() && <Button variant="outlined" color="warning" sx={{ ml: 1 }} onClick={serialCleanup}>🧹 Serial Cleanup</Button>}</>}</PageHead>
    <Tabs value={tab} onChange={(e, v) => { sf.tab = v; setTab(v); }} sx={{ mb: 2 }}><Tab value="stock" label={LI('stock')} /><Tab value="moves" label={LI('moves')} /></Tabs>
    {tab === 'stock' ? <StockTab /> : <MovesTab />}
  </Box>;
}
/* Whole stock list is loaded ONCE (kept ~60 s, refreshed in background), then search / category / low-stock filter instantly in the browser. */
const STK = { at: 0, w: -1, rows: null, p: null };
/* open instantly: last stock list saved on this device is shown at once, fresh list replaces it in the background */
try { const c = JSON.parse(localStorage.getItem('ccStk') || 'null'); if (c && c.rows) { STK.rows = c.rows; STK.w = lastWriteAt(); STK.at = 0; } } catch (e) { }
/* available serial numbers per product (for the Serial No. column) */
const SER = { map: null, p: null, at: 0 };
try { const c = JSON.parse(localStorage.getItem('ccStkSer') || 'null'); if (c) SER.map = c; } catch (e) { }
function serLoad() {
  if (SER.p || (SER.map && Date.now() - SER.at < 60000)) return SER.p || Promise.resolve(SER.map);
  const f = pg => api('serial.list', { status: 'Available', page: pg, size: 100 }, { loader: false });
  SER.p = (async () => {
    const r1 = await f(1), n = Math.min(30, Math.ceil(r1.total / 100));
    const rest = await Promise.all(Array.from({ length: Math.max(0, n - 1) }, (_, i) => f(i + 2)));
    const m = {}; [r1].concat(rest).forEach(r => (r.rows || []).forEach(it => { (m[it.productId] = m[it.productId] || []).push(it.serial || it.itemId); }));
    SER.map = m; SER.at = Date.now(); try { localStorage.setItem('ccStkSer', JSON.stringify(m)); } catch (e) { }
    return m;
  })().finally(() => { SER.p = null; });
  return SER.p;
}
function SerCell({ x }) {
  const l = (SER.map && SER.map[x.ProductID]) || [];
  if (!l.length) return null;
  return <Box onClick={e => { e.stopPropagation(); openDialog(x.Name + ' · ' + l.length + ' serial (available)', () => <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: .8 }}>{l.map(sn => <Chip key={sn} label={sn} sx={{ fontFamily: 'monospace', fontWeight: 700 }} />)}</Box>, { maxWidth: 'sm' }); }} sx={{ display: 'flex', flexWrap: 'wrap', gap: .5, maxWidth: 280, cursor: 'pointer' }}>
    {l.slice(0, 3).map(sn => <Chip key={sn} size="small" label={sn} sx={{ fontFamily: 'monospace', fontSize: 11 }} />)}
    {l.length > 3 && <Chip size="small" color="primary" label={'+' + (l.length - 3) + ' vadhu'} />}
  </Box>;
}
function stkLoad(force) {
  const fresh = STK.rows && STK.w === lastWriteAt() && Date.now() - STK.at < 60000;
  if (fresh && !force) return Promise.resolve(STK.rows);
  if (STK.p) return STK.p;
  const f = pg => api('stock.list', { q: '', category: '', low: false, page: pg, size: 100 }, { loader: false });
  STK.p = (async () => { const w = lastWriteAt(); const r1 = await f(1); const n = Math.min(8, Math.ceil(r1.total / 100)); const rest = await Promise.all(Array.from({ length: Math.max(0, n - 1) }, (_, i) => f(i + 2))); let rows = r1.rows; rest.forEach(x => { rows = rows.concat(x.rows); }); STK.rows = rows; STK.at = Date.now(); try { localStorage.setItem('ccStk', JSON.stringify({ rows })); } catch (e) { } STK.w = w; return rows; })().finally(() => { STK.p = null; });
  return STK.p;
}
function stkFilter(rows, f) {
  const toks = String(f.q || '').toLowerCase().split(/\s+/).filter(Boolean), size = f.all ? 1e6 : 30, page = Math.max(+f.page || 1, 1);
  const out = rows.filter(x => {
    if (f.category && x.Category !== f.category) return false;
    if (f.low && !(x.ReorderLevel > 0 && x.stock.available <= x.ReorderLevel)) return false;
    if (toks.length) { const h = (x.Name + ' ' + x.Category + ' ' + (x.Brand || '') + ' ' + (x.Model || '') + ' ' + x.ProductID).toLowerCase(); if (!toks.every(t => h.includes(t))) return false; }
    return true;
  });
  const tot = { physical: 0, available: 0, reserved: 0, sold: 0, returned: 0, damaged: 0 };
  out.forEach(x => Object.keys(tot).forEach(k => { tot[k] += +x.stock[k] || 0; }));
  return { total: out.length, page, size, totals: tot, rows: out.slice((page - 1) * size, page * size) };
}
function useStockLocal(f) {
  const [, setN] = useState(0);
  const key = JSON.stringify(f);
  useEffect(() => {
    let on = true;
    const stale = !STK.rows || STK.w !== lastWriteAt() || Date.now() - STK.at >= 60000;
    if (stale) stkLoad().then(() => { if (on) setN(x => x + 1); }).catch(e => { if (on) toast(e.message, 'bad'); });
    return () => { on = false; };
  }, [key]);
  useEffect(() => { let on = true; serLoad().then(() => { if (on) setN(x => x + 1); }).catch(() => { }); return () => { on = false; }; }, []);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden && STK.rows && Date.now() - STK.at >= 180000) stkLoad().then(() => setN(x => x + 1)).catch(() => { }); }, 60000); return () => clearInterval(t); }, []);
  return [STK.rows && STK.w === lastWriteAt() ? stkFilter(STK.rows, f) : null];
}
function StockValueCard() {
  const [c, setC] = useState(S.dash && S.dash.cards ? S.dash.cards : null), [show, setShow] = useState(false);
  useEffect(() => { let on = true; api('dash', { period: 'month' }, { loader: false }).then(x => { if (on && x && x.cards) { S.dash = x; setC(x.cards); } }).catch(() => { }); return () => { on = false; }; }, []);
  const inr = v => '₹' + Math.round(+v || 0).toLocaleString('en-IN');
  return <Box sx={{ mb: 2, p: 2, bgcolor: '#fff', borderRadius: 3, border: '1px solid #e5e7eb', display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
    <Box sx={{ flex: 1, minWidth: 200 }}><Typography variant="caption" color="text.secondary">💰 Total Stock Value (kharid bhav pramane)</Typography>
      <Typography variant="h4" fontWeight={800}>{!c ? '…' : show ? inr(c.stockValue) : '₹ ••••••'}</Typography></Box>
    {c && <Box><Typography variant="caption">{nf(c.stockUnits)} nang · {nf(c.products)} product</Typography>{c.noCost ? <Typography variant="caption" display="block" sx={{ color: '#b45309' }}>{nf(c.noCost)} product ma kharid bhav nathi (ginti ma nathi)</Typography> : null}</Box>}
    <Button variant="contained" size="small" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</Button>
  </Box>;
}
function StockTab() {
  const [f, set] = useFilter(sf);
  const [r] = useStockLocal(f);
  if (r && !r.totals) r.totals = { physical: 0, available: 0, reserved: 0, damaged: 0 };
  const q = useDebounced(v => set('q', v));
  return <>
    <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 2 }}>
      <TextField placeholder={LT('search')} defaultValue={f.q} onChange={e => q(e.target.value)} sx={{ flex: 1, minWidth: 200, bgcolor: '#fff' }} />
      <Select value={f.category} displayEmpty onChange={e => set('category', e.target.value)} sx={{ minWidth: 150, bgcolor: '#fff' }}>{catItems(true)}</Select>
      <FormControlLabel control={<Checkbox checked={f.low} onChange={e => set('low', e.target.checked)} />} label={LT('lowstock')} />
      <Button variant="outlined" onClick={() => work(async () => { const sm = await serLoad(); const all = STK.rows ? stkFilter(STK.rows, { ...f, all: true, page: 1 }).rows : []; if (!all.length) return toast('Stock load thay che, thodi vaar pachhi try karo', 'bad'); csvDownload('stock-' + new Date().toISOString().slice(0, 10) + '.csv', ['Product', 'Category', 'Brand', 'Model', 'Physical', 'Available', 'Reserved', 'Sold', 'Returned', 'Damaged', 'Serial Numbers (Available)'], all.map(x => [x.Name, x.Category, x.Brand || '', x.Model || '', x.stock.physical, x.stock.available, x.stock.reserved, x.stock.sold, x.stock.returned, x.stock.damaged, ((sm || {})[x.ProductID] || []).join(', ')])); toast('Stock Excel download thay gayu (' + all.length + ' product, serial sathe)'); })}>📤 Stock Excel</Button>
    </Stack>
    <SerialHits q={f.q} />
    {isAdmin() && <StockValueCard />}
    {!r ? <Skel /> : <>
      <Grid cols={4} sx={{ mb: 2 }}>{[['physical', r.totals.physical], ['available', r.totals.available], ['reserved', r.totals.reserved], ['damaged', r.totals.damaged]].map(x => <Stat key={x[0]} label={LI(x[0])} value={nf(x[1])} />)}</Grid>
      <DataTable rows={r.rows} onRow={x => stockDetail(x.ProductID)} cols={[
        { h: '', k: x => <Thumb id={x.ProductID} zoom={x.Name || 'Photo'} /> }, { h: LT('products'), k: x => <><b>{x.Name}</b><br /><small>{x.Category}</small></> },
        { h: LT('physical'), k: x => nf(x.stock.physical), align: 'right' },
        { h: LT('available'), k: x => <Chip size="small" color={x.ReorderLevel > 0 && x.stock.available <= x.ReorderLevel ? 'error' : 'success'} label={nf(x.stock.available)} />, align: 'right' },
        { h: LT('reserved'), k: x => nf(x.stock.reserved), align: 'right' }, { h: LT('sold'), k: x => nf(x.stock.sold), align: 'right' }, { h: LT('returned'), k: x => nf(x.stock.returned), align: 'right' }, { h: LT('damaged'), k: x => nf(x.stock.damaged), align: 'right' }, { h: 'Serial No.', k: x => <SerCell x={x} /> }].concat(isAdmin() ? [{ h: '', k: x => x.stock.physical <= 0 && x.stock.reserved <= 0 ? <Button size="small" color="error" onClick={e => { e.stopPropagation(); hideProd(x); }}>🗑 Delete</Button> : null }] : []).concat((isAdmin() || isAcct() || /nakul/i.test((S.user && S.user.name) || '')) ? [{ h: 'Serial', k: x => x.TrackingType === 'QTY' && x.stock.available > 0 ? <Button size="small" variant="outlined" color="warning" onClick={e => { e.stopPropagation(); stockSerialize(x, () => refresh()); }}>🔢 Serial banavo</Button> : null }] : [])} />
      <Pager res={r} onPage={p => set('page', p)} />
    </>}
  </>;
}
/* 30 Dec (owner's yes): purchase rows also show the supplier bill date, name and bill number (read only) */
const PUR_HEAD = {};
const dmy3 = d => { const m = String(d || '').match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? m[3] + '-' + m[2] + '-' + m[1] : (d || ''); };
function PurRef({ id }) {
  const [h, setH] = useState(null);
  useEffect(() => { let on = true; if (!PUR_HEAD[id]) PUR_HEAD[id] = api('pur.get', { id }, { loader: false }).then(x => ({ date: x.date, vendor: x.vendor, billNo: x.billNo })).catch(() => { delete PUR_HEAD[id]; return null; }); PUR_HEAD[id].then(x => on && setH(x)); return () => { on = false; }; }, [id]);
  return <>{id}{h && <><br /><small style={{ color: '#0f766e', fontWeight: 700 }}>Purchase date: {dmy3(h.date) || '-'}</small><br /><small>{h.vendor || ''}{h.billNo ? ' · Bill ' + h.billNo : ''}</small></>}</>;
}
export const movesCols = [{ h: LT('date'), k: m => m.dt.slice(0, 16), nw: true }, { h: LT('products'), k: m => <>{m.product}{m.serial ? <><br /><small>{m.serial}</small></> : m.itemId ? <><br /><small>{m.itemId}</small></> : null}</> }, { h: 'Type', k: m => <Chip size="small" label={m.type} /> }, { h: LT('qty'), k: m => nf(m.qty), align: 'right' }, { h: 'Prev → New', k: m => `${m.prev} → ${m.next}`, align: 'right' }, { h: 'Ref', k: m => /^CC-PUR-\d+$/.test(String(m.ref || '')) ? <PurRef id={m.ref} /> : m.ref }, { h: 'Entry by', k: m => m.staff }];
function MovesTab() {
  const [f, , setMany] = useFilter(sf);
  const [r] = useList('stock.moves', { q: f.mq, type: f.mtype, page: f.mpage });
  const q = useDebounced(v => setMany({ mq: v, mpage: 1 }));
  return <>
    <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 2 }}>
      <TextField placeholder="Product / Serial / Order / Staff" defaultValue={f.mq} onChange={e => q(e.target.value)} sx={{ flex: 1, minWidth: 200, bgcolor: '#fff' }} />
      <Select value={f.mtype} displayEmpty onChange={e => setMany({ mtype: e.target.value, mpage: 1 })} sx={{ minWidth: 180, bgcolor: '#fff' }}><MenuItem value="">{LT('all')}</MenuItem>{MOVE_TYPES.map(t => <MenuItem key={t} value={t}>{t}</MenuItem>)}</Select>
    </Stack>
    {!r ? <Skel /> : <><DataTable rows={r.rows} cols={movesCols} empty="No movements yet" /><Pager res={r} onPage={p => setMany({ mpage: p })} /></>}
  </>;
}
export async function stockDetail(id) {
  let p, mv;
  try { [p, mv] = await Promise.all([api('prod.get', { id }, { loader: true }), api('stock.moves', { productId: id, size: 15 }, { loader: false })]); } catch (e) { return toast(e.message, 'bad'); }
  const s = p.stock;
  const dl = openDialog(p.Name, () => <>
    <Grid cols={3} sx={{ mb: 2 }}>{[['physical', s.physical], ['available', s.available], ['reserved', s.reserved], ['sold', s.sold], ['returned', s.returned], ['damaged', s.damaged]].map(x => <Stat key={x[0]} label={LI(x[0])} value={nf(x[1])} />)}</Grid>
    <Alert severity="info">{TRK[p.TrackingType]} · {LT('reorder')}: {p.ReorderLevel}{s.returned ? <> · <b>{s.returned} returned item(s) waiting for inspection</b></> : null}</Alert>
    <Typography variant="h6" fontWeight={800} sx={{ my: 1.5 }}>📷 Photo</Typography>
    <PhotoWidget pid={id} photos={p.photos || []} name={[p.Brand, p.Name].filter(Boolean).join(' ')} />
    <Typography variant="h6" fontWeight={800} sx={{ my: 1.5 }}>{LI('moves')}</Typography>
    <DataTable rows={mv.rows} cols={movesCols} empty="No movements yet" />
  </>, {
    maxWidth: 'lg', actions: close => <>
      <Button onClick={() => stockAdjust(p, 'stock.damage', 'Mark damaged', close)}>{LT('damaged')} −</Button>
      {isAdmin() && s.returned > 0 && <Button onClick={() => stockAdjust(p, 'stock.inspect', 'Inspect returned', close)}>Inspect returned</Button>}
      {isAdmin() && s.damaged > 0 && <Button onClick={() => stockAdjust(p, 'stock.writeoff', 'Write off damaged', close)}>Write off damaged</Button>}
      {(isAdmin() || isAcct() || /nakul/i.test((S.user && S.user.name) || '')) && <Button onClick={async () => { const nm = await promptBox('Product nu navu naam', 'Name', p.Name); if (!nm || nm.trim() === p.Name) return; work(async () => { await api('prod.rename', { productId: id, name: nm }, { rid: rid() }); toast('Naam badlayu', 'ok'); close(); refresh(); setTimeout(() => stockDetail(id), 300); }); }}>✏️ Name</Button>}
      {(isAdmin() || isAcct() || /nakul/i.test((S.user && S.user.name) || '')) && <Button color="warning" onClick={() => stockSerialize(p, close)}>🔢 Serial banavo</Button>}
      <Button onClick={() => { close(); S.sq = { productId: id }; go('serial'); }}>{LI('serial')}</Button>
      <Button startIcon={<PrintIcon />} onClick={() => { const staff = isAdmin() || isAcct() || /nakul/i.test((S.user && S.user.name) || ''); if (staff && p.TrackingType === 'QTY' && s.available > 0) { work(async () => { const L = await api('serial.list', { productId: id, status: 'Available', size: 100 }, { loader: true }); const ids = (L.rows || []).map(i => i.itemId); if (ids.length) { close(); printItemsNow(ids); } else stockSerialize(p, close); }); return; } if (staff && p.TrackingType !== 'QTY') { work(async () => { const r = await api('serial.list', { productId: id, status: 'Available', size: 100 }, { loader: true }); const ids = (r.rows || []).map(x => x.itemId); if (!ids.length) return toast('Print karva jevu serial nathi', 'bad'); close(); await printItemsNow(ids); }); return; } close(); go('print', { productIds: [id] }); }}>{(isAdmin() || isAcct() || /nakul/i.test((S.user && S.user.name) || '')) ? 'Serial sticker print' : 'Print'}</Button>
    </>
  });
}
function serialAll() {
  openDialog('Badha product na serial ek sathe', () => {
    const [st, setSt] = useState({ load: true });
    useEffect(() => { erpAllStock().then(rows => { const c = rows.filter(x => x.TrackingType === 'QTY' && x.stock && x.stock.available >= 1 && x.stock.available <= 300); setSt({ c, pieces: c.reduce((a, x) => a + x.stock.available, 0) }); }).catch(e => setSt({ err: e.message })); }, []);
    if (st.load) return <Typography>Tapas chale chhe...</Typography>;
    if (st.err) return <Alert severity="error">{st.err}</Alert>;
    return <Stack gap={1.5}>
      <Alert severity="info"><b>{st.c.length} product</b> ma serial nathi (kul <b>{st.pieces} piece</b>). Badha ne ek sathe potano serial male chhe. Stock ni sankhya badlati nathi.</Alert>
      <Alert severity="warning">Ek var thai gaya pachhi pachhu na thay. Je product ma pending order / return / damaged hoy te chhodi didhel batavse.</Alert>
      <Box sx={{ maxHeight: 180, overflow: 'auto', fontSize: 13 }}>{st.c.map(x => <div key={x.ProductID}>{x.Name} - {x.stock.available}</div>)}</Box>
    </Stack>;
  }, { maxWidth: 'sm', actions: close => <>
    <Button color="inherit" onClick={close}>Cancel</Button>
    <Button variant="contained" color="warning" onClick={() => work(async () => {
      const rows = await erpAllStock(), ids = rows.filter(x => x.TrackingType === 'QTY' && x.stock && x.stock.available >= 1 && x.stock.available <= 300).map(x => x.ProductID);
      if (!ids.length) return toast('Koi product baki nathi.', 'ok');
      const done = [], fail = [];
      for (let i = 0; i < ids.length; i += 10) {
        const r = await api('stock.serializemany', { productIds: ids.slice(i, i + 10) }, { rid: rid(), loader: true });
        r.done.forEach(d => done.push(d)); r.fail.forEach(f => fail.push(f));
      }
      close(); S.thumbs = {};
      const items = done.reduce((a, d) => a.concat(d.items.map(x => ({ name: d.name, serial: x.serial }))), []);
      openDialog('✓ ' + done.length + ' product na ' + items.length + ' serial bani gaya', () => <Stack gap={1}>
        {fail.length > 0 && <Alert severity="warning">{fail.length} product chhodi didha (pending order/return/damaged): {fail.slice(0, 8).map(f => f.name).join(', ')}{fail.length > 8 ? '...' : ''}</Alert>}
        <Typography variant="body2">Sticker 4-4 ni batch ma print thase (printer atke nahi).</Typography>
      </Stack>, { maxWidth: 'xs', actions: c2 => <><Button color="inherit" onClick={c2}>Close</Button><Button variant="contained" startIcon={<PrintIcon />} onClick={() => printOwnStickers(items)}>Sticker print ({items.length})</Button></> });
    })}>Haa, badha na serial banavo</Button>
  </> });
}
/* Serial Cleanup: products with stock but no serial, split in (a) really need serial, (b) quantity-only is fine. Nothing changes until the owner taps a button per product. */
function serialCleanup() {
  const st = { rows: null };
  openDialog('🧹 Serial Cleanup', () => <CleanupBody st={st} />, { maxWidth: 'md' });
}
function CleanupBody({ st }) {
  const [, setN] = useState(0), re = () => setN(n => n + 1), [tab, setTab] = useState('a');
  useEffect(() => { erpAllStock().then(r => { st.rows = r.filter(p => p.TrackingType === 'QTY' && ((p.stock && p.stock.physical) || 0) > 0); re(); }).catch(e => toast(e.message, 'bad')); }, []);
  if (!st.rows) return <Skel />;
  const need = p => trkByCat(p.Category) !== 'QTY';
  const A = st.rows.filter(need), B = st.rows.filter(p => !need(p)), L = tab === 'a' ? A : B;
  return <Stack gap={1.2} sx={{ pt: 1 }}>
    <Alert severity="info">Stock chhe pan serial nathi: <b>{st.rows.length}</b> product. Aapoaap kai badlatu nathi. Darek product mate tame j button dabavo.</Alert>
    <Stack direction="row" gap={1}><Button variant={tab === 'a' ? 'contained' : 'outlined'} onClick={() => setTab('a')}>(a) Serial joiye ({A.length})</Button><Button variant={tab === 'b' ? 'contained' : 'outlined'} onClick={() => setTab('b')}>(b) Quantity only chale ({B.length})</Button></Stack>
    {tab === 'b' && <Typography variant="body2" color="text.secondary">Aa badha (cable, mouse vagere) Quantity only j chale. Kai karvanu nathi. Koi ma serial joiye to "Serial banavo" dabavo.</Typography>}
    <Box sx={{ maxHeight: 420, overflow: 'auto', border: '1px solid #e5e7eb', borderRadius: 1 }}>{L.length ? L.map(p => <Stack key={p.ProductID} direction="row" alignItems="center" gap={1} sx={{ p: 1, borderBottom: '1px solid #f1f5f9' }}>
      <Box sx={{ flex: 1 }}><b>{p.Name}</b><br /><Typography variant="caption">{p.Category} · stock {nf(p.stock.available)}{p.stock.reserved ? ' · reserved ' + nf(p.stock.reserved) : ''}</Typography></Box>
      <Button size="small" variant="outlined" color="warning" onClick={() => stockSerialize(p, () => { st.rows = null; re(); erpAllStock().then(r => { st.rows = r.filter(q => q.TrackingType === 'QTY' && ((q.stock && q.stock.physical) || 0) > 0); re(); }); })}>🔢 Serial banavo</Button></Stack>) : <Typography sx={{ p: 2 }}>Kai nathi ✓</Typography>}</Box>
  </Stack>;
}
export function stockSerialize(p, closeParent) {
  const qty = p.TrackingType === 'QTY';
  openDialog('Serial banavo: ' + p.Name, () => <Stack gap={1.5}>
    <Alert severity="info">{qty ? <>Aa product ma serial nathi. <b>{p.stock.available} piece</b> ne darek ne potano serial (vastu no prakar + tarikh + 5 akshar) male chhe ane product "Item ID" type thai jay chhe. Stock ni sankhya badlati nathi.</> : <>Jena piece ma serial nathi tene potano serial male chhe. Stock ni sankhya badlati nathi.</>}</Alert>
    <Alert severity="warning">Ek var thai gaya pachhi pachhu na thay. Pehla check karo ke stock barabar chhe.</Alert>
    <Typography variant="body2"><b>Sticker aavu dekhase</b> (example serial). </Typography>
    <Stack direction="row" gap={1} sx={{ flexWrap: 'wrap' }}>{['C'].map(k => <Box key={k} sx={{ textAlign: 'center' }}><Box sx={{ border: '1px solid #999', display: 'inline-block', bgcolor: '#fff', color: '#000', zoom: 1.6 }} dangerouslySetInnerHTML={{ __html: ownLabelHtml({ name: p.Name, serial: 'ABC261202-AB3KD' }, k) }} /></Box>)}</Stack>
  </Stack>, { maxWidth: 'xs', actions: close => <>
    <Button color="inherit" onClick={close}>Cancel</Button>
    <Button variant="contained" color="warning" onClick={() => work(async () => {
      let r;
      try { r = await api('stock.serialize', { productId: p.ProductID }, { rid: rid(), loader: true }); }
      catch (e) {
        if (!/pehla thi/i.test(e.message || '')) throw e;
        /* serials already exist for this product -> just print them, do not show an error */
        const L = await api('serial.list', { productId: p.ProductID, status: 'Available', size: 100 }, { loader: true });
        const ids = (L.rows || []).map(i => i.itemId);
        if (!ids.length) throw new Error('Aa product na serial pehla thi bani gaya che, pan Available piece nathi.');
        close(); closeParent(); toast('Serial pehla thi bani gaya che. Sticker print kari rahyo chu.', 'ok');
        return printItemsNow(ids);
      }
      close(); closeParent(); S.thumbs = {}; refresh();
      openDialog('✓ ' + r.items.length + ' serial bani gaya: ' + r.name, () => <Stack gap={1}>
        <Alert severity="success">Have darek piece ne potano serial chhe. Sticker print karo ane piece par chipkavo.</Alert>
        <Box sx={{ maxHeight: 260, overflow: 'auto', fontFamily: 'monospace', fontSize: 13 }}>{r.items.map(x => <div key={x.itemId}>{x.serial}</div>)}</Box>
        <Stack direction="row" gap={1} sx={{ flexWrap: 'wrap' }}>{['C'].map(k => <Box key={k} sx={{ textAlign: 'center' }}><Box sx={{ border: '1px solid #999', display: 'inline-block', bgcolor: '#fff', color: '#000', zoom: 1.6 }} dangerouslySetInnerHTML={{ __html: ownLabelHtml({ name: r.name, serial: r.items[0].serial }, k) }} /></Box>)}</Stack>
      </Stack>, { maxWidth: 'xs', actions: c2 => <><Button color="inherit" onClick={c2}>Close</Button><Button variant="contained" startIcon={<PrintIcon />} onClick={() => printOwnStickers(r.items.map(x => ({ name: r.name, serial: x.serial })))}>Sticker print ({r.items.length})</Button></> });
    })}>Haa, serial banavo</Button>
  </> });
}
async function stockAdjust(p, action, title, closeParent) {
  let items = null;
  if (p.TrackingType !== 'QTY') {
    const st = action === 'stock.damage' ? 'Available' : action === 'stock.inspect' ? 'Returned' : 'Damaged';
    try { const r = await api('serial.list', { productId: p.ProductID, status: st, size: 100 }, { loader: true }); items = r.rows; } catch (e) { return toast(e.message, 'bad'); }
    if (!items.length) return toast('No items in status ' + st, 'bad');
  }
  const insp = action === 'stock.inspect';
  const v = { item: items ? items[0].itemId : '', qty: 1, res: 'OK', note: '' }, _rid = rid();
  openDialog(title, () => <AdjForm v={v} items={items} insp={insp} />, {
    maxWidth: 'xs', actions: close => <Button variant="contained" onClick={() => work(async () => {
      await api(action, { productId: p.ProductID, itemId: items ? v.item : undefined, qty: items ? 1 : v.qty, result: insp ? v.res : undefined, note: v.note }, { rid: _rid });
      toast('Done', 'ok'); close(); closeParent(); S.thumbs = {}; refresh();
    })}>{LT('save')}</Button>
  });
}
function AdjForm({ v, items, insp }) {
  const [, setN] = useState(0); const set = (k, x) => { v[k] = x; setN(n => n + 1); };
  return <Stack gap={2} sx={{ pt: 1 }}>
    {items ? <TextField select label="Item" value={v.item} onChange={e => set('item', e.target.value)}>{items.map(i => <MenuItem key={i.itemId} value={i.itemId}>{(i.serial || i.itemId) + ' (' + i.itemId + ')'}</MenuItem>)}</TextField>
      : <TextField label={LT('qty')} type="number" inputProps={{ min: 1 }} value={v.qty} onChange={e => set('qty', e.target.value)} />}
    {insp && <TextField select label="Result" value={v.res} onChange={e => set('res', e.target.value)}><MenuItem value="OK">OK - make Available</MenuItem><MenuItem value="DAMAGED">Damaged</MenuItem></TextField>}
    <TextField label="Reason / Note" value={v.note} onChange={e => set('note', e.target.value)} />
  </Stack>;
}

/* products in stock that have no serial number (admin): make own serials + stickers */
export function NoSerial() {
  const [rows, setRows] = useState(null), [n, setN] = useState(0);
  useEffect(() => { let on = true; (async () => { try { let all = []; for (let pg = 1; pg <= 5; pg++) { const r = await api('stock.list', { q: '', category: '', low: false, page: pg, size: 100 }); all = all.concat(r.rows); if (all.length >= r.total) break; } if (on) setRows(all.filter(x => x.TrackingType === 'QTY' && x.stock && x.stock.available > 0)); } catch (e) { if (on) setRows([]); } })(); return () => { on = false; }; }, [n]);
  if (!rows || !rows.length) return null;
  return <Box sx={{ mb: 1.5, p: 1.5, borderRadius: 2, border: '1px solid #f59e0b', bgcolor: '#fffbeb' }}>
    <Typography fontWeight={800} sx={{ mb: .5 }}>🔢 Serial vagar na product ({rows.length})</Typography>
    <Typography variant="caption">Stock ma chhe pan serial nathi. "Serial banavo" dabavo to darek piece ne potano serial male ane sticker print thay.</Typography>
    <Box sx={{ maxHeight: 220, overflow: 'auto', mt: 1 }}>{rows.map(p => <Stack key={p.ProductID} direction="row" alignItems="center" gap={1} sx={{ py: .5, borderBottom: '1px solid #fde68a' }}>
      <Box sx={{ flex: 1, minWidth: 0 }}><b>{p.Name}</b> <small>· {p.stock.available} piece</small></Box>
      <Button size="small" variant="outlined" color="warning" onClick={() => stockSerialize(p, () => setN(x => x + 1))}>Serial banavo</Button>
    </Stack>)}</Box>
  </Box>;
}


/* ---------- Hisab software stock Excel: compare + sync ONLY stock quantity (admin). Photos / product data never change ---------- */
const hn = x => String(x || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
async function erpAllStock() { const f = pg => api('stock.list', { q: '', category: '', low: false, page: pg, size: 100 }, { loader: false }); const r1 = await f(1); const pages = Math.min(8, Math.ceil(r1.total / 100)); const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => f(i + 2))); return rest.reduce((a, r) => a.concat(r.rows), r1.rows); }
function loadXlsx() { return window.XLSX ? Promise.resolve(window.XLSX) : new Promise((ok, no) => { const e = document.createElement('script'); e.src = 'xlsx.full.min.js'; e.onload = () => ok(window.XLSX); e.onerror = () => { const e2 = document.createElement('script'); e2.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'; e2.onload = () => ok(window.XLSX); e2.onerror = () => no(new Error('Excel reader load na thayu - internet check karo.')); document.head.appendChild(e2); }; document.head.appendChild(e); }); }
async function readHisab(file) {
  const X = await loadXlsx(); const wb = X.read(await file.arrayBuffer(), { type: 'array' });
  const rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
  const hi = rows.findIndex(r => r.some(c => /^item$/i.test(String(c).trim())) && r.some(c => /^qty$/i.test(String(c).trim())));
  if (hi < 0) throw new Error('Aa Hisab stock report nathi lagti (Item / Qty column nathi malya).');
  const h = rows[hi].map(c => String(c).trim().toLowerCase()), ci = h.indexOf('item'), qi = h.indexOf('qty'), m = {};
  rows.slice(hi + 1).forEach(r => { const nm = String(r[ci] || '').trim(); if (!nm) return; const k = hn(nm); (m[k] = m[k] || { name: nm, qty: 0 }).qty += parseFloat(String(r[qi]).replace(/,/g, '')) || 0; });
  return m;
}
function hisabSync() {
  const st = { rows: null, busy: false, ex: [], only: [], skip: {}, pend: null };
  openDialog('📥 Hisab stock Excel', () => <HisabBody st={st} />, { maxWidth: 'md' });
}
const ALK = 'hisabAlias';
const getAl = () => { try { return JSON.parse(localStorage.getItem(ALK) || '{}') || {}; } catch (e) { return {}; } };
const setAl = (k, pid) => { try { const a = getAl(); a[k] = pid; localStorage.setItem(ALK, JSON.stringify(a)); } catch (e) { } };
const bg = s => { s = hn(s).replace(/ /g, ''); const m = {}; for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m[g] = (m[g] || 0) + 1; } return { m, n: Math.max(0, s.length - 1) }; };
const dice = (a, b) => { if (!a.n || !b.n) return 0; let c = 0; Object.keys(a.m).forEach(g => { if (b.m[g]) c += Math.min(a.m[g], b.m[g]); }); return 2 * c / (a.n + b.n); };
function MatchBody({ st }) {
  const [, setN] = useState(0), re = () => setN(n => n + 1);
  const items = (st.only || []).filter(x => !st.mskip[hn(x.name)] && !/CASH ON HAND|PC SERVICE|REPAIR|REPRING|GRAND TOTAL/i.test(x.name));
  const cands = (st.unm || []).map(p => ({ p, g: bg(p.Name) }));
  const rows = items.map(x => { const g = bg(x.name); let best = null, sc = 0; cands.forEach(c => { const d = dice(g, c.g); if (d > sc) { sc = d; best = c.p; } }); return { x, best, sc }; }).filter(r => r.best && r.sc >= 0.55).sort((a, b) => b.sc - a.sc).slice(0, 60);
  const yes = r => { setAl(hn(r.x.name), r.best.ProductID); st.build(); st.re(); re(); };
  const no = r => { st.mskip[hn(r.x.name)] = 1; re(); };
  return <Stack gap={1} sx={{ pt: 1 }}>
    <Alert severity="info">Hisab no naam ane ERP no naam ek j vastu hoy to <b>Same che</b> dabavo. Alag hoy to <b>Alag che</b>. Fakt naam joday che, stock ke product kai nathi badlatu.</Alert>
    {rows.length ? rows.map(r => <Box key={hn(r.x.name)} sx={{ p: 1.2, border: '1px solid #e5e7eb', borderRadius: 2 }}>
      <Typography variant="caption" color="text.secondary">Hisab ma ({Math.floor(r.x.qty)} nang)</Typography><Typography fontWeight={700}>{r.x.name}</Typography>
      <Typography variant="caption" color="text.secondary">ERP ma (stock {Math.floor((r.best.stock && r.best.stock.available) || 0)})</Typography><Typography fontWeight={700}>{r.best.Name}</Typography>
      <Stack direction="row" gap={1} sx={{ mt: 1 }}><Button size="small" variant="contained" color="success" onClick={() => yes(r)}>✅ Same che</Button><Button size="small" variant="outlined" color="inherit" onClick={() => no(r)}>❌ Alag che</Button></Stack></Box>) : <Typography>Have vadhu malta naam nathi. ✓</Typography>}
  </Stack>;
}
function HisabBody({ st }) {
  const [, setN] = useState(0), re = () => setN(n => n + 1), [msg, setMsg] = useState('');
  st.re = re; st.mskip = st.mskip || {};
  st.build = () => {
    const al = getAl(), rev = {}; Object.keys(al).forEach(k => { rev[al[k]] = k; });
    const used = {}, diff = [], same = [], ex = [], unm = [];
    st.erp.forEach(p => { let k = hn(p.Name), h = st.hm[k]; if (!h && rev[p.ProductID] && st.hm[rev[p.ProductID]]) { k = rev[p.ProductID]; h = st.hm[k]; } const have = Math.floor((p.stock && p.stock.available) || 0); if (!h) { unm.push(p); if (have > 0) ex.push({ p, have }); return; } used[k] = 1; const want = Math.max(0, Math.floor(h.qty)); (want === have ? same : diff).push({ p, have, want, raw: h.qty, qty: p.TrackingType === 'QTY' }); });
    st.only = Object.keys(st.hm).filter(k => !used[k]).map(k => st.hm[k]); st.rows = diff; st.same = same.length; st.ex = ex; st.unm = unm;
  };
  const pick = async e => {
    const f = e.target.files[0]; if (!f) return; setMsg('Vanchi rahyo chhu...'); st.rows = null; re();
    try {
      st.hm = await readHisab(f); st.erp = await erpAllStock(); st.mskip = {}; st.build(); setMsg('');
    } catch (er) { setMsg(er.message || String(er)); }
    re();
  };
  const ok = st.rows ? st.rows.filter(x => x.qty && !st.skip[x.p.ProductID]) : [];
  const adm = isAdmin();
  const loadPend = () => { if (adm) api('stock.synclist', { status: 'Pending' }, { loader: false }).then(r => { st.pend = r; re(); }).catch(() => { }); };
  useEffect(() => { loadPend(); }, []);
  const sendReq = () => work(async () => { const r = await api('stock.syncreq', { rows: ok.map(x => ({ productId: x.p.ProductID, name: x.p.Name, from: x.have, qty: x.want })) }, { rid: rid() }); toast('Admin ne approval mate moklyu (' + r.count + ' product)', 'ok'); st.rows = null; st.ex = []; st.only = []; re(); setMsg('Thai gayu: ' + r.count + ' product Admin ne approval mate moklya. Admin approve karse tyare j stock badlase.'); });
  const decide = (q, yes) => work(async () => { const r = await api('stock.syncdo', { id: q.id, approve: yes }, { rid: rid() }); toast(yes ? r.changed + ' product nu stock barabar thayu' : 'Reject karyu', 'ok'); S.thumbs = {}; refresh(); loadPend(); });
  const newOnes = (st.only || []).filter(x => x.qty > 0 && !/CASH ON HAND|PC SERVICE|REPAIR|REPRING|GRAND TOTAL/i.test(x.name));
  const makeNew = () => work(async () => {
    const r = await api('stock.bulknew', { rows: newOnes.map(x => ({ name: x.name.trim(), qty: Math.floor(x.qty) })) }, { rid: rid() });
    S.thumbs = {}; refresh(); st.rows = null; st.only = []; st.ex = []; re();
    setMsg('Thai gayu: ' + r.made + ' navu product Hisab na naam sathe bani gayu ane stock bhariyu.' + (r.fail.length ? ' Na thayu: ' + r.fail.join('; ') : '') + ' Have Excel pharithi upload karo.');
  });
  const exQty = (st.ex || []).filter(x => x.have > 0);
  const zeroEx = () => { if (!window.confirm('Hisab ma nathi tevi ' + exQty.length + ' vastu no ERP stock 0 thase (navi kharidi Hisab ma baki hoy to te pan 0 thase):\n' + exQty.slice(0, 25).map(x => '• ' + x.p.Name + ' (' + x.have + ')').join('\n') + (exQty.length > 25 ? '\n... ane ' + (exQty.length - 25) + ' bija' : '') + '\nPakku?')) return; work(async () => { const r = await api('stock.sync', { rows: exQty.map(x => ({ productId: x.p.ProductID, qty: 0 })) }, { rid: rid() }); toast(r.length + ' product no stock 0 karyo', 'ok'); S.thumbs = {}; refresh(); st.rows = null; st.ex = []; st.only = []; re(); setMsg('Thai gayu: ' + r.length + ' product no stock 0 karyo. Excel farithi select karo.'); }); };
  const doAll = () => {
    /* 1) names that are almost identical (95%+) are joined by themselves; 2) Hisab minus rows are left alone */
    let joined = 0;
    { const cands = (st.unm || []).map(p => ({ p, g: bg(p.Name) })), taken = {}; (st.only || []).filter(x => !/CASH ON HAND|PC SERVICE|REPAIR|REPRING|GRAND TOTAL/i.test(x.name)).forEach(x => { const g = bg(x.name); let best = null, sc = 0; cands.forEach(c => { if (taken[c.p.ProductID]) return; const d = dice(g, c.g); if (d > sc) { sc = d; best = c.p; } }); if (best && sc >= 0.95) { taken[best.ProductID] = 1; setAl(hn(x.name), best.ProductID); joined++; } }); }
    if (joined) st.build();
    /* 29 Dec: one button only ADDS (new products, stock up). It never lowers or zeroes stock, because Hisab can be behind ERP (new purchases not yet in Hisab). Lowering stays on the separate buttons below, with the list shown. */
    const oAll = (st.rows || []).filter(x => x.qty && !st.skip[x.p.ProductID] && !(x.raw < 0)), o2 = oAll.filter(x => x.want > x.have), down = oAll.length - o2.length, n2 = (st.only || []).filter(x => x.qty > 0 && !/CASH ON HAND|PC SERVICE|REPAIR|REPRING|GRAND TOTAL/i.test(x.name)), e2 = [], ex0 = (st.ex || []).filter(x => x.have > 0).length;
    if (!window.confirm('Aaje savar no auto backup (2:57) taiyar chhe. ERP ma fakt umerishu:\n• ' + joined + ' naam jate joday\n• ' + n2.length + ' navu product\n• ' + o2.length + ' ma stock vadharvo (Hisab ma vadhare chhe)\n\nStock ghatadvo / 0 karvo AA BUTTON THI NAHI THAY:\n• ' + down + ' product ma Hisab ma ochhu\n• ' + ex0 + ' product Hisab ma nathi\nTe niche alag button thi, yaadi joi ne karo (navi kharidi Hisab ma baki hoy shake).\nPakku?')) { re(); return; }
    work(async () => {
      let made = 0, fail = [];
      if (n2.length) { const r = await api('stock.bulknew', { rows: n2.map(x => ({ name: x.name.trim(), qty: Math.floor(x.qty) })) }, { rid: rid() }); made = r.made; fail = r.fail; }
      const rows = o2.map(x => ({ productId: x.p.ProductID, qty: x.want })).concat(e2.map(x => ({ productId: x.p.ProductID, qty: 0 })));
      let ch = 0; if (rows.length) { const r = await api('stock.sync', { rows }, { rid: rid() }); ch = r.length; }
      S.thumbs = {}; refresh(); st.rows = null; st.ex = []; st.only = []; re();
      setMsg('Thai gayu: ' + joined + ' naam joday, ' + made + ' navu product, ' + ch + ' product nu stock Hisab jevu karyu.' + (fail.length ? ' Na thayu: ' + fail.join('; ') : '') + ' Pharithi Excel select karo to farak jova male.');
    });
  };
  const apply = () => work(async () => { const r = await api('stock.sync', { rows: ok.map(x => ({ productId: x.p.ProductID, qty: x.want })) }, { rid: rid() }); toast(r.length + ' product nu stock barabar thayu', 'ok'); st.rows = null; st.ex = []; st.only = []; S.thumbs = {}; refresh(); re(); setMsg('Thai gayu: ' + r.length + ' product nu stock Hisab jevu karyu. Photo / bija data ne kai nathi thayu.'); });
  return <Stack gap={1.5} sx={{ pt: 1 }}>
    <Alert severity="info">Hisab software ni stock report (Excel) select karo. Fakt <b>stock quantity</b> j barabar thase. Photo, price, naam kai nahi badlay. Pehla fer-far dekhase.{isAdmin() ? ' Tame dabavso tyare j thase.' : ' Tame Admin ne moklso, Admin approve karse tyare j stock badlase.'}</Alert>
    {adm && st.pend && st.pend.length > 0 && <Box sx={{ p: 1.5, borderRadius: 2, border: '1px solid #f59e0b', bgcolor: '#fffbeb' }}>
      <Typography fontWeight={800}>⏳ Approval baki ({st.pend.length})</Typography>
      {st.pend.map(q => <Box key={q.id} sx={{ mt: 1, pt: 1, borderTop: '1px solid #fde68a' }}>
        <Typography variant="body2"><b>{q.by}</b> · {String(q.at).slice(0, 16)} · {q.rows.length} product</Typography>
        <Box sx={{ maxHeight: 160, overflow: 'auto', fontSize: 13 }}>{q.rows.map(x => <div key={x.productId}>{x.name}: {x.from} → <b>{x.qty}</b></div>)}</Box>
        <Stack direction="row" gap={1} sx={{ mt: .5 }}><Button size="small" variant="contained" color="success" onClick={() => decide(q, true)}>✅ Approve (stock badlo)</Button><Button size="small" color="inherit" onClick={() => decide(q, false)}>Reject</Button></Stack>
      </Box>)}
    </Box>}
    <Button variant="contained" component="label">📂 Excel file select karo<input hidden type="file" accept=".xlsx,.xls" onChange={pick} /></Button>
    {msg && <Alert severity={/Thai gayu/.test(msg) ? 'success' : /^Vanchi/.test(msg) ? 'info' : 'error'}>{msg}</Alert>}
    {st.rows && <>
      {adm && (newOnes.length > 0 || ok.length > 0 || exQty.length > 0) && <Button variant="contained" size="large" color="success" onClick={doAll}>✅ HISAB MATHI UMERO (naam + navu + stock vadharo)</Button>}
      <Typography><b>{st.same}</b> product ma stock barabar j chhe. <b>{st.rows.length}</b> ma farak chhe.</Typography>
      {st.rows.length > 0 && <Box sx={{ maxHeight: 320, overflow: 'auto', border: '1px solid #e5e7eb', borderRadius: 1 }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}><thead><tr style={{ textAlign: 'left', background: '#f3f4f6' }}><th style={{ padding: 6 }}>Product</th><th>ERP</th><th>Hisab</th><th></th></tr></thead><tbody>{st.rows.map(x => <tr key={x.p.ProductID} style={{ borderTop: '1px solid #eee' }}><td style={{ padding: 6 }}>{x.p.Name}</td><td>{x.have}</td><td><b>{x.want}</b>{x.raw < 0 ? ' (Hisab ma minus)' : ''}</td><td>{x.qty ? <Checkbox size="small" checked={!st.skip[x.p.ProductID]} onChange={e => { st.skip[x.p.ProductID] = !e.target.checked; re(); }} /> : <small>serial valu - jate</small>}</td></tr>)}</tbody></table></Box>}
      {ok.length > 0 && (adm ? <Button variant="contained" color="success" onClick={apply}>✅ {ok.length} product nu stock barabar karo</Button> : <Button variant="contained" color="warning" onClick={sendReq}>📤 {ok.length} product Admin ne approval mate moklo</Button>)}
      {st.only.length > 0 && <Alert severity="warning">Hisab ma chhe pan ERP ma product nathi ({st.only.length}): {st.only.slice(0, 15).map(x => x.name).join(', ')}{st.only.length > 15 ? ' ...' : ''}</Alert>}
      {st.only.length > 0 && st.unm && st.unm.length > 0 && <Button variant="contained" onClick={() => openDialog('🔗 Naam match karo', () => <MatchBody st={st} />, { maxWidth: 'sm' })}>🔗 Naam match karo (pehla aa karo)</Button>}
      {adm && newOnes.length > 0 && <Button variant="contained" color="warning" onClick={makeNew}>➕ {newOnes.length} navu product Hisab na naam sathe banavo (stock sathe)</Button>}
      {st.ex.length > 0 && <Alert severity="warning">ERP ma stock chhe pan Hisab ma nathi ({st.ex.length}): {st.ex.slice(0, 15).map(x => x.p.Name).join(', ')}{st.ex.length > 15 ? ' ...' : ''}</Alert>}
      {adm && exQty.length > 0 && <Button variant="contained" color="error" onClick={zeroEx}>🧹 Hisab ma nathi te {exQty.length} product no ERP stock 0 karo</Button>}
    </>}
  </Stack>;
}

/* Admin: remove a duplicate product that has no stock (it is only hidden; can be turned back on in Products) */
function hideProd(x) {
  confirmBox('"' + x.Name + '" list mathi kadhvu? (Stock 0 che. Juni entry ane bill safe raheshe, Products ma thi fari chalu kari shakay.)').then(ok => {
    if (!ok) return;
    work(async () => { await api('prod.hide', { id: x.ProductID }, { rid: rid() }); if (STK.rows) STK.rows = STK.rows.filter(r => r.ProductID !== x.ProductID); try { localStorage.removeItem('ccStk'); } catch (e) { } toast('Product kadhi nakhyu ✓', 'ok'); refresh(); });
  });
}
