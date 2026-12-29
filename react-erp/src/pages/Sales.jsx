import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, MenuItem, Select, Stack, TextField, Typography, Card, CardContent, IconButton, Chip, Alert, Paper } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import SaveIcon from '@mui/icons-material/SaveAlt';
import { api, S, inr, nf, isAdmin, isAcct, seesPrice, LI, LT, rid, toast, work, dtm, shrinkImage, busy, TRK, STAT_KEY, mob10 } from '../lib/core.js';
import { PageHead, Skel, Pager, Thumb, DataTable, Stat, Grid, Pill, openDialog, openScanner, ProductPicker, Empty, confirmBox, Note } from '../lib/ui.jsx';
import { useList, useFilter, useDebounced } from '../lib/hooks.js';
import { go, refresh } from '../lib/nav.js';
import { pickFiles } from './Purchase.jsx';
import { hisabParse, hisabSplit } from '../lib/hisab.js';
import { piPdfPages } from '../docs/pdfparse.js';
import { openBrec } from './BuildRec.jsx';
import { printInvoice, invoiceHtml, docPdfWa, askGst, driveBill, markBill } from '../docs/invoice.jsx';

export const of_ = { q: '', status: '', page: 1 };
const ORD_ST = ['Pending', 'Reserved', 'Processing', 'Ready', 'Delivered', 'Cancelled', 'Returned'];
const FREE = {}, FREE_PART = {};
export async function freeItems(pid) { if (!FREE[pid]) FREE[pid] = await api('serial.free', { productId: pid }); return FREE[pid]; }

/* ---------- Hisab sale bill PDF -> ready order lines (shared by New Order upload and the many-PDF list). Nothing is saved here. ---------- */
async function hisabPrep(f) { return hisabPrepBill(hisabParse(await piPdfPages(f))); }
async function hisabPrepBill(bill) {
  if (!bill || !bill.lines || !bill.lines.length) throw new Error('Aa PDF mathi item vanchaya nahi. Hisab no bill PDF j nakho.');
  const { matchLines } = await import('./AiAgents.jsx');
  const rows = await matchLines(bill.lines);
  /* 29 Dec safe rules: only an exact serial fills a line; a nearly-same serial or a product guessed from the name is shown, never filled in */
  const out = [], miss = [], used = {}, approx = [];
  for (const r of rows) {
    const x = r.m.find(y => y.id === r.pick);
    const qtyProd = x && (x.track === 'QTY' || x.tr === 'QTY');
    if (!x || (r.byName && !qtyProd) || (r.byName && qtyProd && !r.sure)) {
      const g = x ? ' (kadach: ' + x.name + ')' : '';
      (r.near || []).forEach(z => approx.push('Bill: ' + z.code + ' → ERP ma najik nu: ' + (z.item.serial || z.item.itemId) + ' (' + (z.item.productName || '') + ') - alag piece hoy shake, jate tapaso'));
      miss.push(r.name + ' → ' + (r.serial ? 'bill na serial ' + r.serial + ' ERP stock ma nathi' : 'ERP ma pakku product malyu nahi') + g + ', jate pasand karo');
      continue;
    }
    const price = r.rate > 0 ? Math.round(r.rate * 100) / 100 : (x.price || '');
    const all = (r.items || []).filter(z => z.item && z.item.productId === x.id);
    all.filter(z => z.item.status && z.item.status !== 'Available' && z.item.orderId).forEach(z => { used[z.item.orderId] = (used[z.item.orderId] || 0) + 1; });
    const its = all.filter(z => !z.no && z.item.status === 'Available' && !out.some(l => l.itemId === z.item.itemId));
    if (qtyProd) { if ((x.avail || 0) < (r.qty || 1)) miss.push(x.name + ' → stock ma ' + (x.avail || 0) + ' j che'); out.push({ productId: x.id, name: x.name, tr: 'QTY', qty: r.qty || 1, price, itemId: '', guess: r.byName ? r.name : '' }); if (r.byName) approx.push('Naam thi lidhu: bill ma "' + r.name + '" → ERP ma ' + x.name + ' - jhadpi joi lejo'); continue; }
    its.forEach(z => out.push({ productId: x.id, name: x.name, tr: x.track || x.tr || 'SERIAL', qty: 1, price, itemId: z.item.itemId, near: '' }));
    (r.near || []).forEach(z => approx.push('Bill: ' + z.code + ' → ERP ma najik nu: ' + (z.item.serial || z.item.itemId) + ' - alag piece hoy shake, bharyu nathi'));
    const other = (r.items || []).filter(z => z.item && z.item.productId !== x.id);
    other.forEach(z => miss.push('Serial ' + z.code + ' ERP ma bija product (' + (z.item.productName || z.item.productId) + ') ma che, jate tapaso'));
    const left = (r.qty || 1) - its.length;
    if (left > 0) { const u = all.filter(z => z.item.status && z.item.status !== 'Available'); miss.push(x.name + ' → ' + (u.length ? 'serial ' + (u[0].item.serial || u[0].item.itemId) + ' pehla thi ' + u[0].item.status + ' che (vechai/reserve thai gayo)' : (r.serial ? left + ' serial ERP stock ma nathi' : 'serial malyo nahi, jate pasand karo'))); }
  }
  /* customer: only the exact 10-digit mobile picks an ERP customer, and then the ERP's own name/address are kept (bill text never overwrites them) */
  const bc = bill.customer || {}, mob = String(bc.mobile || '').replace(/\D/g, '').slice(-10);
  let cust = { id: null, name: (bc.name || '').trim(), mobile: mob, address: (bc.address || '').replace(/(^|,\s*)(Mo(b(ile)?)?|Ph(one)?|Item)\s*[:.]?\s*(?=,|$)/gi, '').replace(/^[,\s]+|[,\s]+$/g, '') }, custNew = false;
  if (/^[6-9]\d{9}$/.test(mob)) {
    try { const r = await api('cust.search', { q: mob }, { loader: false }); const one = (r || []).filter(y => String(y.mobile || '').replace(/\D/g, '').slice(-10) === mob); if (one.length >= 1) cust = { id: one[0].id, name: one[0].name, mobile: one[0].mobile, address: one[0].address || '' }; else custNew = true; } catch (e) { }
  }
  return { bill, lines: out, miss, cust, custNew, billName: (bc.name || '').trim(), approx, note: 'Hisab bill ' + (bill.invoiceNo || '') + (bill.date ? ' · ' + bill.date : ''), usedBy: Object.keys(used) };
}

/* many Hisab PDFs at once: kept here while the page is open (Sales list <-> New Order) */
export const HB = { bills: [], busy: false };
const hbSaved = () => { try { return JSON.parse(localStorage.getItem('ccHbSaved') || '{}'); } catch (e) { return {}; } };
const hbMark = (inv, oid) => { if (!inv) return; try { const m = hbSaved(); m[inv] = oid; localStorage.setItem('ccHbSaved', JSON.stringify(m)); } catch (e) { } };
const hbBasic = b => b.lines.reduce((a, l) => a + (+l.qty || 0) * (+l.price || 0), 0);
async function hbLoad(files, re) {
  const pdfs = files.filter(f => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name || ''));
  if (!pdfs.length) return toast('Hisab na bill PDF j pasand karo.', 'bad');
  HB.busy = true; re();
  const saved = hbSaved();
  const jobs = [];
  for (const f of pdfs) {
    try { const parts = hisabSplit(await piPdfPages(f, 400)); parts.forEach((pg, k) => jobs.push({ f, pg, k, n: parts.length })); if (!parts.length) jobs.push({ f, err: 'Aa PDF ma kai lakhan nathi' }); }
    catch (e) { jobs.push({ f, err: e.message || 'PDF kholayu nahi' }); }
  }
  for (const j of jobs) {
    const f = j.f, b = { file: f.name + (j.n > 1 ? ' (' + (j.k + 1) + '/' + j.n + ')' : ''), inv: '', status: 'wait' }; HB.bills.push(b); re();
    try {
      if (j.err) throw new Error(j.err);
      const bill = hisabParse(j.pg);
      if (!bill || !bill.lines || !bill.lines.length) throw new Error('Aa bill mathi item vanchaya nahi.');
      Object.assign(b, await hisabPrepBill(bill)); b.inv = b.bill.invoiceNo || b.file;
      if (HB.bills.some(o => o !== b && o.inv === b.inv)) { b.status = 'same'; b.why = 'Aa bill list ma be vaar chhe'; re(); continue; }
      /* already in the ERP? 1) saved from here before 2) its serial pieces already sit in an order 3) same customer with the same amount */
      let dup = saved[b.inv] || b.usedBy[0] || '';
      if (!dup && b.cust.name) { try { const r = await api('ord.list', { q: b.cust.mobile && b.cust.mobile.length >= 10 ? b.cust.mobile.slice(-10) : b.cust.name, page: 1, size: 30 }, { loader: false }); const t = hbBasic(b); const hit = (r.rows || []).find(o => o.status !== 'Cancelled' && t > 0 && Math.abs((+o.total || 0) - t) < 2); if (hit) dup = hit.orderId; } catch (e) { } }
      b.status = dup ? 'dup' : (b.miss.length || !b.lines.length) ? 'miss' : (b.approx.length || b.lines.some(l => l.near || l.guess)) ? 'near' : (String(b.cust.mobile || '').replace(/\D/g, '').length < 10 ? 'nomob' : 'ready');
      b.dup = dup;
    } catch (e) { b.status = 'err'; b.why = e.message || 'Error'; }
    re();
  }
  HB.busy = false; re();
}
/* same save as the New Order form (Reserved, Hisab bill number in the note) */
async function hbSaveOne(b) {
  const body = { customerId: b.cust.id && b.cust.name ? b.cust.id : undefined, customer: { name: b.cust.name, mobile: b.cust.mobile, address: b.cust.address }, status: 'Reserved', note: (b.note + (b.bill && b.bill.gst ? ' · GST 18' : '') + (b.bill && b.bill.customer && /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(b.bill.customer.gstin || '') ? ' · GSTIN: ' + b.bill.customer.gstin : '')).slice(0, 200), lines: b.lines.map(l => ({ productId: l.productId, qty: +l.qty, itemId: l.itemId || undefined, unitPrice: l.price === '' ? undefined : +l.price })) };
  const r = await api('ord.create', body, { rid: rid() });
  if (!isAdmin() && isAcct() && r && r.orderId && b.lines.some(l => +l.price > 0)) {
    try { const o = await api('ord.get', { id: r.orderId }, { loader: false }); await api('ord.price', { orderId: r.orderId, lines: (o.lines || []).map((x, i) => ({ lineId: x.lineId, unitPrice: +(b.lines[i] || {}).price || 0 })) }, { rid: rid() }); }
    catch (e) { b.why = 'Price save na thayo, order ma Save price thi nakho'; }
  }
  b.status = 'saved'; b.orderId = r.orderId; hbMark(b.inv, r.orderId); return r.orderId;
}
const HB_ST = { wait: ['Vanchu chhu…', 'default'], ready: ['✅ Taiyar', 'success'], miss: ['⚠ Kaik khute che, kholi ne juo', 'warning'], near: ['⚠ Shanka che, kholi ne juo', 'warning'], nomob: ['⚠ Mobile nathi, kholi ne nakho', 'warning'], dup: ['🔁 Pehla thi ERP ma lage che', 'info'], same: ['🔁 Be vaar', 'info'], err: ['❌ Vanchayu nahi', 'error'], saved: ['✔ Save thayu', 'success'] };
function HisabBatch({ re }) {
  if (!HB.bills.length) return null;
  const ready = HB.bills.filter(b => b.status === 'ready'), sp = seesPrice();
  const saveAll = async () => {
    if (!ready.length) return;
    if (!(await confirmBox(ready.length + ' taiyar bill ERP ma Save karva che? Darek bill Reserved order banshe ane stock hold thashe.\n\n' + ready.map(b => b.inv + ' · ' + b.cust.name + (sp ? ' · ' + inr(hbBasic(b)) : '')).join('\n')))) return;
    work(async () => { let n = 0; for (const b of ready) { try { await hbSaveOne(b); n++; } catch (e) { b.status = 'err'; b.why = 'Save na thayu: ' + (e.message || ''); } re(); } S.thumbs = {}; toast(n + ' bill Save thaya', n === ready.length ? 'ok' : 'bad'); refresh(); });
  };
  return <Paper variant="outlined" sx={{ p: 1.5, mb: 2, borderColor: '#16a34a' }}>
    <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 1 }}>
      <Typography fontWeight={800}>📄 Hisab na bill: {HB.bills.length} · Taiyar {ready.length} · Save {HB.bills.filter(b => b.status === 'saved').length}{HB.busy ? ' · vanchu chhu…' : ''}</Typography>
      <Stack direction="row" gap={1}>
        <Button variant="contained" color="success" disabled={!ready.length || HB.busy} onClick={saveAll}>Badha taiyar bill Save karo ({ready.length})</Button>
        <Button variant="outlined" disabled={HB.busy} onClick={() => { HB.bills = HB.bills.filter(b => b.status !== 'saved'); if (HB.bills.every(b => b.status === 'saved')) HB.bills = []; re(); }}>Save thayela kadho</Button>
        <Button color="inherit" disabled={HB.busy} onClick={() => { HB.bills = []; re(); }}>Yaadi band karo</Button>
      </Stack>
    </Stack>
    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>✅ Taiyar bill ma badha item serial thi akshar-akshar ERP stock sathe malya che ane customer mobile thi malyo che. ⚠ vala bill ma kaik shanka che: "Kholo" dabavi ne check kari ne Save karo. Najik nu serial ke naam thi andaj kyarey aapo aap bharatu nathi. Kai pan Save dabavya vagar ERP ma jatu nathi. Payment (Cash / UPI / Baki) pachhi order ma nakhi shakay.</Typography>
    <Stack gap={.8}>{HB.bills.map((b, i) => { const t = HB_ST[b.status] || HB_ST.err; return <Paper key={i} variant="outlined" sx={{ p: 1, display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
      <Box sx={{ flex: 1, minWidth: 200 }}>
        <b>{b.inv || b.file}</b>{b.bill && b.bill.date ? ' · ' + b.bill.date : ''}{b.cust && b.cust.name ? ' · ' + b.cust.name : ''}{b.cust && b.cust.mobile ? ' · ' + b.cust.mobile : ''}
        {b.lines && <Typography variant="caption" sx={{ display: 'block' }}>{b.lines.length} line ERP ma malya / {b.bill.lines.length} bill ma{sp ? ' · ' + inr(hbBasic(b)) + ' (GST vagar)' : ''}{b.lines.some(l => l.near) ? ' · ⚠ ' + b.lines.filter(l => l.near).length + ' serial thoda alag hata, kholi ne juo' : ''}</Typography>}
        {b.miss && b.miss.length > 0 && <Typography variant="caption" color="warning.main" sx={{ display: 'block' }}>{b.miss.join(' · ')}</Typography>}
        {b.approx && b.approx.length > 0 && <Typography variant="caption" color="warning.main" sx={{ display: 'block' }}>{b.approx.join(' · ')}</Typography>}
        {b.cust && b.lines && <Typography variant="caption" sx={{ display: 'block', color: b.cust.id ? '#15803d' : '#b45309' }}>{b.cust.id ? '✓ ERP no customer: ' + b.cust.name + (b.billName && b.billName.toLowerCase() !== String(b.cust.name || '').toLowerCase() ? ' (bill ma naam: ' + b.billName + ', ERP nu naam j rehse)' : '') : b.custNew ? '🆕 Navo customer banse: ' + b.cust.name + ' · ' + b.cust.mobile : '⚠ Bill ma mobile nathi, customer jate pasand karo'}</Typography>}
        {b.dup && b.status !== 'saved' && <Typography variant="caption" color="info.main" sx={{ display: 'block' }}>Aa bill kadach pehla thi {b.dup} ma nakhelu che. Bev vaar Save na karta.</Typography>}
        {b.why && <Typography variant="caption" color="error" sx={{ display: 'block' }}>{b.why}</Typography>}
      </Box>
      <Chip size="small" color={t[1]} label={b.status === 'saved' ? '✔ ' + b.orderId : t[0]} />
      {b.lines && b.status !== 'saved' && <Button size="small" variant="outlined" disabled={HB.busy} onClick={() => go('sales', { new: 1, hb: String(i) })}>Kholo</Button>}
      {b.status !== 'saved' && <IconButton size="small" title="Yaadi mathi kadho" disabled={HB.busy} onClick={() => { HB.bills.splice(i, 1); re(); }}><CloseIcon fontSize="small" /></IconButton>}
    </Paper>; })}</Stack>
  </Paper>;
}

export default function Sales({ params }) {
  if (params.new) return <OrderForm params={params} />;
  return <SalesList />;
}
/* Admin: delete straight from the list. Not cancelled yet -> cancel first (stock goes back), then remove from list. Record stays safe for audit. */
async function delOrder(o) {
  const c = o.status === 'Cancelled';
  if (!(await confirmBox(c ? `${o.orderId} (${o.customer}, ${inr(o.total)}) list mathi delete karvu? Record audit mate safe rahese.` : `${o.orderId} (${o.customer}, ${inr(o.total)}) pehla CANCEL thashe (stock pachho aavse), pachhi list mathi delete thashe. Karvu che?`))) return;
  work(async () => {
    /* the list can show an old status: ask the live status first, cancel only if it is really not cancelled yet */
    let live = o.status; try { const g = await api('ord.get', { id: o.orderId }, { loader: false }); if (g && g.status) live = g.status; } catch (e) { }
    if (live === 'Deleted') { toast(o.orderId + ' pehla thi delete che', 'ok'); S.thumbs = {}; refresh(); return; }
    if (live !== 'Cancelled') await api('ord.status', { orderId: o.orderId, status: 'Cancelled', note: 'Delete from list' }, { rid: rid() });
    await api('ord.delete', { orderId: o.orderId }, { rid: rid() });
    toast(o.orderId + ' delete thayo', 'ok'); S.thumbs = {}; refresh();
  });
}
/* search found no bill: show matching Build Records (read only) */
function BrecHits({ q }) {
  const [h, setH] = useState([]);
  useEffect(() => {
    let on = true; setH([]); const v = String(q || '').trim();
    if (v.replace(/\s+/g, '').length < 3) return;
    api('brec.find', { q: v }, { loader: false }).then(b => {
      if (!on || !Array.isArray(b)) return;
      const seen = {}; setH(b.filter(x => x.recId && !seen[x.recId] && (seen[x.recId] = 1)).slice(0, 10));
    }, () => { });
    return () => { on = false; };
  }, [q]);
  if (!h.length) return null;
  return <Alert severity="warning" sx={{ mb: 2 }}><b>Aa shodh thi Sales bill malyu nathi. Build Record ma chhe:</b>
    <Stack gap={.8} sx={{ mt: 1 }} alignItems="flex-start">{h.map(x => <Button key={x.recId} size="small" variant="outlined" color="inherit" onClick={() => work(() => openBrec(x.recId))}>{x.recId} · {x.customer || '-'}{x.mobile ? ' · ' + x.mobile : ''}{x.date ? ' · ' + String(x.date).slice(0, 10) : ''}{x.status === 'Cancelled' ? ' · Cancelled' : ''}</Button>)}</Stack></Alert>;
}
function SalesList() {
  const [, setHbN] = useState(0), reHb = () => setHbN(n => n + 1);
  const [f, set] = useFilter(of_);
  const [r] = useList('ord.list', f);
  const q = useDebounced(v => set('q', v));
  const goOne = useRef(false);
  useEffect(() => { if (goOne.current && r) { goOne.current = false; if (r.rows.length === 1) openOrder(r.rows[0].orderId); } }, [r]);
  const [marks, setMarks] = useState({});
  useEffect(() => { if (!r || !r.rows || !r.rows.length) return; let on = true; api('bill.marks', { ids: r.rows.map(o => o.orderId) }, { loader: false }).then(m => { if (on) setMarks(m || {}); }, () => { }); return () => { on = false; }; }, [r]);
  const allNames = (e, o) => { e.stopPropagation(); work(async () => { const d = await api('ord.get', { id: o.orderId }); openDialog(o.orderId + ' · badha product', () => <Stack gap={.8}>{(d.lines || []).map((l, i) => <Box key={l.lineId || i} sx={{ borderBottom: '1px solid #eee', pb: .6 }}><b>{l.name}</b>{l.model ? ' ' + l.model : ''} <small>× {l.qty}</small>{(l.serial || l.itemId) && <div><small>Serial: {l.serial || l.itemId}</small></div>}</Box>)}</Stack>, { maxWidth: 'sm' }); }); };
  return <Box>
    <PageHead title={LI('sales')}>{(isAdmin() || isAcct()) && <Button variant="contained" color="success" sx={{ mr: 1 }} disabled={HB.busy} onClick={async () => { const fs = await pickFiles(false); if (fs.length) hbLoad(fs, reHb); }}>📄 Hisab na badha bill (PDF) ek sathe</Button>}<Button variant="contained" startIcon={<AddIcon />} onClick={() => go('sales', { new: 1 })}>{LT('neworder')}</Button></PageHead>
    <HisabBatch re={reHb} />
    <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 2 }}>
      <TextField placeholder={`${LT('name')} / ${LT('mobile')} / Order / Serial`} defaultValue={f.q} onChange={e => q(e.target.value)} onKeyDown={e => { if (e.key !== 'Enter') return; e.preventDefault(); const v = e.target.value.trim(); goOne.current = true; if (v === String(f.q || '').trim()) { if (r && r.rows.length === 1) openOrder(r.rows[0].orderId); } else set('q', v); e.target.select(); }} sx={{ flex: 1, minWidth: 200, bgcolor: '#fff' }} />
      <Select value={f.status} displayEmpty onChange={e => set('status', e.target.value)} sx={{ minWidth: 150, bgcolor: '#fff' }}><MenuItem value="">{LT('all')}</MenuItem>{ORD_ST.map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}</Select>
    </Stack>
    {r && !r.rows.length && !f.status && <BrecHits q={f.q} />}
    {!r ? <Skel /> : <><DataTable rows={r.rows} empty="No orders found" onRow={o => openOrder(o.orderId)} cols={[
      { h: '', k: o => <Thumb id={o.productIds[0]} /> }, { h: 'Order ID', k: o => <><b>{o.orderId}</b><br /><small>{dtm(o.date, o.at)}</small></> },
      { h: LT('customers'), k: o => <>{o.customer}<br /><small>{o.mobile}</small></> }, { h: LT('products'), k: o => <>{o.first}{o.items > 1 && <Chip size="small" clickable label={'+' + (o.items - 1) + ' badha jovo'} onClick={e => allNames(e, o)} sx={{ ml: .8, fontWeight: 700 }} />}</> },
      { h: 'Payment', k: o => { const m = String(o.note || '').match(/Pay:\s*([^·|]+)/i), v = m ? m[1].trim() : ''; const chip = v ? <Chip size="small" color={/baki/i.test(v) ? 'warning' : 'success'} label={v} /> : <span style={{ color: '#aaa' }}>—</span>;
        return (isAdmin() || isAcct()) && o.status !== 'Deleted' ? <Box onClick={e => { e.stopPropagation(); payChange(o, v, refresh); }} sx={{ cursor: 'pointer', display: 'inline-block' }} title="Payment badlo">{chip} <small style={{ color: '#7c3aed' }}>✎</small></Box> : chip; } },
      { h: LT('total'), k: o => seesPrice() ? (o.pricePending ? <Chip size="small" color="warning" label="Price pending" /> : inr(o.total)) : (o.pricePending ? <Chip size="small" color="warning" label="Waiting for Accounts" /> : <Chip size="small" color="success" label="Priced" />), align: 'right' },
      { h: 'Bill', k: o => { const m = marks[o.orderId] || {}; return <Stack gap={.3} alignItems="flex-start"><Chip size="small" color={m.wa ? 'success' : 'default'} variant={m.wa ? 'filled' : 'outlined'} label={m.wa ? 'WhatsApp ✓' : 'WhatsApp ✗'} /><Chip size="small" color={m.print ? 'success' : 'default'} variant={m.print ? 'filled' : 'outlined'} label={m.print ? 'Print ✓' : 'Print ✗'} /></Stack>; } },
      { h: 'Entry by', k: o => o.staff }, { h: LT('status'), k: o => <Pill s={o.status} /> },
      ...(isAdmin() ? [{ h: '', k: o => <IconButton size="small" color="error" title="Delete" onClick={e => { e.stopPropagation(); delOrder(o); }}>🗑</IconButton> }] : [])]} /><Pager res={r} onPage={p => set('page', p)} /></>}
  </Box>;
}

/* ---------- new order ---------- */
function OrderForm({ params }) {
  const RID = useRef(rid());
  const [c, setC] = useState({ mobile: '', name: '', address: '', id: null }), [found, setFound] = useState(null);
  const cRef = useRef(c); cRef.current = c;
  const [lines, setLines] = useState([]), [st, setSt] = useState('Reserved'), [note, setNote] = useState(''), [pay, setPay] = useState(''), [gsel, setGsel] = useState(''), [cgst, setCgst] = useState(''), [, setN] = useState(0), [hb, setHb] = useState(null);
  const linesRef = useRef(lines); linesRef.current = lines;
  /* a new ERP version must not reload the page while a bill is half made */
  useEffect(() => { window.ccDirty = !!(lines.length || c.name || c.mobile); }, [lines, c.name, c.mobile]);
  useEffect(() => () => { window.ccDirty = false; }, []);
  useEffect(() => { Object.keys(FREE).forEach(k => delete FREE[k]); Object.keys(FREE_PART).forEach(k => delete FREE_PART[k]); }, []);
  /* whole PC: scan the Build Record barcode (CC-BRC-xxxxx) -> all parts with their serials come into the bill */
  const addBuild = async code => {
    try {
      busy(true);
      const b = await api('brec.get', { id: code }, { loader: false });
      const found = [], miss = [];
      for (const p of (b.parts || [])) {
        if (!p.serial) { miss.push((p.part || 'Part') + ' (serial nathi)'); continue; }
        let sc = null; try { sc = await api('scan', { code: p.serial }, { loader: false }); } catch (e) { }
        if (sc && sc.kind === 'ITEM' && sc.product && sc.item && sc.item.status === 'Available') found.push({ part: p.part, p: sc.product, item: sc.item });
        else miss.push((p.part || 'Part') + ' ' + p.serial + (sc && sc.item && sc.item.status && sc.item.status !== 'Available' ? ' (' + sc.item.status + ')' : ' (stock ma nathi)'));
      }
      busy(false);
      if (!found.length) return toast('Aa PC na koi part stock ma Available nathi malya' + (miss.length ? ': ' + miss.join(', ') : ''), 'bad');
      const st = { mode: 'one', total: '' };
      const Body = () => { const [, f] = React.useState(0); const re = () => f(x => x + 1); return <Box sx={{ minWidth: 280 }}>
        <p style={{ margin: '4px 0' }}><b>{b.title || b.recId}</b> · {found.length} part malya{miss.length ? ', ' + miss.length + ' nathi malya' : ''}</p>
        {miss.length > 0 && <Alert severity="warning" sx={{ my: 1 }}>Aa nathi aavya: {miss.join(' · ')}</Alert>}
        <Stack direction="row" gap={1} sx={{ my: 1.5 }}><Button variant={st.mode === 'one' ? 'contained' : 'outlined'} onClick={() => { st.mode = 'one'; re(); }}>PC no ek j price</Button><Button variant={st.mode === 'each' ? 'contained' : 'outlined'} onClick={() => { st.mode = 'each'; re(); }}>Har part no alag price</Button></Stack>
        {st.mode === 'one' ? <TextField autoFocus type="number" label="PC no total price ₹" defaultValue={st.total} onChange={e => { st.total = e.target.value; }} inputProps={{ inputMode: 'decimal' }} /> : <small>Part ma price pachhi bill ma darek line ma lakho.</small>}
      </Box>; };
      const d = openDialog('Poori PC bill ma', () => <Body />, { maxWidth: 'xs', sticky: true, actions: () => <><Button color="inherit" onClick={() => d.close()}>Cancel</Button><Button variant="contained" onClick={() => {
        const have = linesRef.current.map(l => l.itemId), add = found.filter(x => have.indexOf(x.item.itemId) < 0);
        if (st.mode === 'one' && !(+st.total > 0)) return toast('PC no price lakho', 'bad');
        d.close();
        add.forEach(x => { const pid = x.p.ProductID; if (!FREE[pid]) { FREE[pid] = [{ itemId: x.item.itemId, serial: x.item.serial || '', barcode: x.item.barcode || '' }]; FREE_PART[pid] = 1; } else if (!FREE[pid].some(f => f.itemId === x.item.itemId)) FREE[pid] = FREE[pid].concat([{ itemId: x.item.itemId, serial: x.item.serial || '', barcode: x.item.barcode || '' }]); });
        setLines(ls => ls.concat(add.map((x, i) => ({ productId: x.p.ProductID, name: x.p.Name, tr: x.p.TrackingType, qty: 1, price: st.mode === 'one' ? (i === 0 ? String(st.total) : '0') : '', itemId: x.item.itemId }))));
        if (!c.name && b.customer && b.customer.name) setC({ id: null, name: b.customer.name, mobile: b.customer.mobile || '', address: '' });
        setNote(n => n || 'PC ' + b.recId + (st.mode === 'one' ? ' (ek price)' : ''));
        toast(add.length + ' part bill ma umerya' + (miss.length ? '. ' + miss.length + ' jate umero' : ''), miss.length ? 'bad' : 'ok');
      }}>Bill ma umero</Button></> });
    } catch (e) { busy(false); toast(e.message || 'Build record nathi malyo', 'bad'); }
  };
  const addLine = async (p, item) => {
    const ls = linesRef.current;
    if (p.TrackingType === 'QTY') {
      const i = ls.findIndex(l => l.productId === p.ProductID);
      if (i >= 0) { setLines(ls.map((l, j) => j === i ? { ...l, qty: +l.qty + 1 } : l)); return; }
      setLines(ls.concat([{ productId: p.ProductID, name: p.Name, tr: 'QTY', qty: 1, price: p.SellPrice || '', itemId: '' }]));
    } else {
      const itemId = item ? item.itemId : '';
      if (itemId && ls.some(l => l.itemId === itemId)) return toast('This item is already added', 'bad');
      if (itemId) {
        /* scanned piece: show it at once, load the full serial list for the dropdown in the background */
        const pid = p.ProductID;
        if (!FREE[pid]) { FREE[pid] = [{ itemId, serial: item.serial || '', barcode: item.barcode || '' }]; FREE_PART[pid] = 1; }
        if (FREE_PART[pid]) api('serial.free', { productId: pid }, { loader: false }).then(r => { FREE[pid] = r; delete FREE_PART[pid]; setLines(l => l.slice()); }).catch(() => { });
      } else await freeItems(p.ProductID);
      setLines(linesRef.current.concat([{ productId: p.ProductID, name: p.Name, tr: p.TrackingType, qty: 1, price: p.SellPrice || '', itemId }]));
    }
  };
  useEffect(() => { if (params.productId) { const pid = params.productId, it = params.itemId; params.productId = ''; params.itemId = ''; api('prod.get', { id: pid }).then(p => addLine({ ProductID: p.ProductID, Name: p.Name, TrackingType: p.TrackingType, SellPrice: p.SellPrice }, it ? { itemId: it } : null)).catch(() => { }); } }, []);
  const mobSearch = useDebounced(async v => { const t = String(v || '').trim(), d = t.replace(/\D/g, ''), isNum = /^[\d\s+\-]+$/.test(t); if ((isNum ? d.length < 4 : t.length < 2)) return setFound(null); try { const r = await api('cust.search', { q: isNum ? d : t }, { loader: false }); setFound(r);
    /* full 10-digit mobile that belongs to exactly one old customer: fill name + address by itself */
    if (isNum && d.length >= 10 && r && r.length === 1 && String(r[0].mobile || '').replace(/\D/g, '').slice(-10) === d.slice(-10) && !cRef.current.id) { setC({ id: r[0].id, mobile: r[0].mobile, name: r[0].name, address: r[0].address || '' }); setFound(null); } } catch (e) { } });
  const [fixTot, setFixTot] = useState('');
  const upd = (i, k, v) => setLines(ls => ls.map((l, j) => j === i ? { ...l, [k]: v } : l));
  const photo = async i => {
    const l = lines[i]; const fs = await pickFiles(true); if (!fs.length) return;
    busy(true);
    try {
      const url = await shrinkImage(fs[0], 1600, 0.8);
      const r = await api('serial.photo', { dataUrl: url, productId: l.productId });
      if (r.matches.length) { upd(i, 'itemId', r.matches[0].itemId); toast('Serial found: ' + (r.matches[0].serial || r.matches[0].itemId), 'ok'); }
      else toast(r.tokens.length ? 'Not in stock. Photo shows: ' + r.tokens.join(', ') : 'Serial not found in the photo. Try a closer photo.', 'bad');
    } catch (e) { toast(e.message, 'bad'); } finally { busy(false); }
  };
  const scan = i => openScanner(code => { const l = linesRef.current[i], f = (FREE[l.productId] || []).find(x => x.serial.toUpperCase() === code.toUpperCase() || x.itemId.toUpperCase() === code.toUpperCase() || x.barcode === code); if (!f) return toast('This code is not an available item of this product', 'bad'); if (linesRef.current.some((x, j) => j !== i && x.itemId === f.itemId)) return toast('Already added', 'bad'); upd(i, 'itemId', f.itemId); }, LT('scanserial'));
  /* Hisab sale bill (PDF) -> customer + products + exact serial pieces filled in the form. Nothing is saved until Save is pressed. */
  const hisabBill = async () => {
    const fs = await pickFiles(false); const f = fs && fs[0]; if (!f) return;
    if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name || '')) return toast('Hisab no bill PDF j pasand karo.', 'bad');
    busy(true);
    try { await hbFill(await hisabPrep(f)); } catch (e) { toast(e.message || 'Error', 'bad'); } finally { busy(false); }
  };
  /* fill the form from a prepared Hisab bill (single upload, or "Kholo" from the many-PDF list) */
  const hbFill = async b => {
    for (const pid of Array.from(new Set(b.lines.filter(l => l.tr !== 'QTY').map(l => l.productId)))) { try { await freeItems(pid); } catch (e) { } }
    setHb({ inv: b.bill.invoiceNo || '', total: b.bill.lines.length, got: b.lines.length, miss: b.miss, approx: b.approx || [] });
    if (!b.lines.length) throw new Error('Koi item ERP stock sathe maltu avyu nahi. Upar nu kaaran juo.');
    setLines(b.lines.map(l => ({ ...l })));
    if (b.cust.name) setC({ ...b.cust });
    if (b.cust.mobile && !b.cust.id) mobSearch(String(b.cust.mobile));
    setNote(b.note);
    if (b.bill && b.bill.gst) setGsel('gst');
    if (b.bill && b.bill.customer && /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(b.bill.customer.gstin || '')) setCgst(b.bill.customer.gstin);
    toast(b.lines.length + ' item bharya' + (b.miss.length ? '. Aa nathi malya, jate umero: ' + b.miss.join(', ') : '. Badhu check karo ane Save karo.'), b.miss.length ? 'bad' : 'ok');
  };
  useEffect(() => { const b = params.hb !== undefined && params.hb !== '' ? HB.bills[+params.hb] : null; if (b && b.lines) hbFill(b).catch(e => toast(e.message || 'Error', 'bad')); }, []);
  const save = async (mode) => { let pw = null, gg, gp; const priv = isAdmin() || isAcct();
    if (mode === 'print') { try { pw = window.open('', '_blank'); } catch (e) { } }
    const stop = m => { try { if (pw) pw.close(); } catch (e) { } toast(m, 'bad'); };
    if (priv && !pay) return stop('Pehla Payment pasand karo: Cash / UPI / Baki');
    if (mode) { if (gsel === '') return stop('Pehla GST ke Without GST pasand karo'); gg = gsel === 'gst' ? 1 : 0; gp = pay === 'Baki' ? '' : pay; }
    return work(async () => {
    const body = { customerId: c.id && c.name ? c.id : undefined, customer: { name: c.name, mobile: c.mobile, address: c.address }, status: st, note: ((isAdmin() || isAcct()) && pay) ? (note ? note + ' · ' : '') + 'Pay: ' + pay + (gsel === 'gst' ? ' · GST 18' : '') + (/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(cgst) ? ' · GSTIN: ' + cgst : '') : note, lines: lines.map(l => ({ productId: l.productId, qty: +l.qty, itemId: l.itemId || undefined, unitPrice: l.price === '' ? undefined : +l.price })) };
    if (!lines.length) throw new Error('Add at least one product.');
    const r = await api('ord.create', body, { rid: RID.current }); RID.current = rid(); S.thumbs = {};
    { const hbb = params.hb !== undefined && params.hb !== '' ? HB.bills[+params.hb] : null; if (hbb && r && r.orderId) { hbb.status = 'saved'; hbb.orderId = r.orderId; hbMark(hbb.inv, r.orderId); } }
    let sm = '';
    if (!isAdmin() && isAcct() && r && r.orderId && lines.some(l => +l.price > 0)) {
      try { const o = await api('ord.get', { id: r.orderId }, { loader: false }); await api('ord.price', { orderId: r.orderId, lines: (o.lines || []).map((x, i) => ({ lineId: x.lineId, unitPrice: +(lines[i] || {}).price || 0 })) }, { rid: rid() }); }
      catch (e) { sm += ' (Price save na thayo: ' + (e.message || '') + ' - Order ma Save price thi nakho)'; }
    }
    const sl = lines.filter(l => l.tr === 'QTY' && String(l.ser || '').trim());
    if (sl.length && r && r.orderId) {
      try {
        const o = await api('ord.get', { id: r.orderId }, { loader: false }), taken = {};
        for (const l of sl) { const ln = (o.lines || []).find(x => x.productId === l.productId && !x.itemId && !taken[x.lineId]); if (ln) { taken[ln.lineId] = 1; await api('ord.lineserial', { orderId: r.orderId, lineId: ln.lineId, serial: String(l.ser).trim() }, { rid: rid() }); } }
      } catch (e) { sm = ' (Serial save na thayo: ' + (e.message || '') + ' - Order ma ✎ Serial thi nakho)'; }
    }
    const nl = lines.filter(l => l.tr === 'QTY' && String(l.note || '').trim());
    if (nl.length && r && r.orderId) {
      try {
        const o = await api('ord.get', { id: r.orderId }, { loader: false }), taken = {};
        for (const l of nl) { const ln = (o.lines || []).find(x => x.productId === l.productId && x.tracking === 'QTY' && !taken[x.lineId]); if (ln) { taken[ln.lineId] = 1; await api('ord.linenote', { orderId: r.orderId, lineId: ln.lineId, note: String(l.note).trim() }, { rid: rid() }); } }
      } catch (e) { sm += ' (Note save na thayi: ' + (e.message || '') + ' - Order ma ✎ Note thi nakho)'; }
    }
    try { if (/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(cgst) && c.name) { const mp = JSON.parse(localStorage.getItem('ccGstMap') || '{}'); mp[cgst] = { name: c.name, address: c.address || '' }; localStorage.setItem('ccGstMap', JSON.stringify(mp)); } } catch (er) { }
    toast('Order ' + r.orderId + ' saved' + sm, sm ? 'bad' : 'ok'); go('sales');
    if (mode && r && r.orderId) {
      try {
        const o = await addNotes(await api('ord.get', { id: r.orderId }, { loader: false }));
        driveBill(o, invoiceHtml(o, gg, gp));
        if (mode === 'print') { if (pw) { pw.document.open(); pw.document.write(invoiceHtml(o, gg, gp)); pw.document.close(); markBill(o.orderId, 'print'); } else printInvoice(o); }
        else await docPdfWa(invoiceHtml(o, gg, gp), ((o.customer || {}).name ? o.customer.name + ' - ' : '') + 'Invoice ' + o.orderId, (o.customer || {}).mobile, `Namaste ${(o.customer || {}).name || ''}, C COMPUTER thi tamaru bill (${o.orderId}) mokli chhe. Total ₹${Math.round(+o.total || 0)}. Aabhar! – C COMPUTER, 8160088439`, o.orderId);
      } catch (e) { try { if (pw) pw.close(); } catch (e2) { } toast('Order save thayo. Bill mate order kholi ne Print / WhatsApp dabavo', 'bad'); openOrder(r.orderId); }
    } else if (pw) { try { pw.close(); } catch (e) { } }
  }); };
  const tot = (isAdmin() || isAcct()) ? LT('total') + ': ' + inr(lines.reduce((a, l) => a + (+l.qty || 0) * (+l.price || 0), 0)) : 'Products: ' + lines.length + ' · Accounts will add the price';
  return <Box>
    <PageHead title={LI('neworder')}>{(isAdmin() || isAcct()) && <Button variant="contained" color="success" onClick={hisabBill} sx={{ mr: 1 }}>📄 Hisab bill upload (PDF)</Button>}<Button variant="outlined" onClick={() => go('sales')}>{LT('cancel')}</Button></PageHead>
    {hb && <Alert severity={hb.miss.length ? 'warning' : 'success'} sx={{ mb: 2 }} onClose={() => setHb(null)}><b>Hisab bill {hb.inv}: {hb.total} item vanchya, {hb.got} ERP ma malya.</b>{hb.miss.length > 0 && <><br /><b>Aa ERP ma nathi malya / serial nathi, jate umero ya Purchase ma nakho:</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{hb.miss.map((m, i) => <li key={i}>{m}</li>)}</ul></>}{hb.approx && hb.approx.length > 0 && <><br /><b>Shanka vala (najik nu serial bharyu nathi; naam thi lidhelu jate tapaso):</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{hb.approx.map((m, i) => <li key={i}>{m}</li>)}</ul></>}</Alert>}
    <Card><CardContent>
      <Typography variant="h6" fontWeight={800} sx={{ mb: 1 }}>{LI('customers')}</Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}>
        <TextField fullWidth label={LT('mobile') + ' *'} placeholder="10 digit mobile" inputProps={{ inputMode: 'numeric', maxLength: 16 }} value={c.mobile} onChange={e => { setC({ ...c, mobile: mob10(e.target.value) }); mobSearch(e.target.value); }} />
        <TextField fullWidth label={LT('name') + ' *'} value={c.name} onChange={e => { setC({ ...c, name: e.target.value }); if (!c.id) mobSearch(e.target.value); }} />
        <TextField fullWidth label={LT('address')} value={c.address} onChange={e => setC({ ...c, address: e.target.value })} />
      </Stack>
      {(isAdmin() || isAcct()) && <TextField sx={{ mt: 2, maxWidth: 360 }} fullWidth label="Customer GSTIN (jaruri nathi)" value={cgst} inputProps={{ maxLength: 15 }} onChange={e => { const v = e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, ''); setCgst(v); if (v.length === 15) { try { const m = JSON.parse(localStorage.getItem('ccGstMap') || '{}')[v]; if (m) { setC(x => ({ ...x, name: x.name || m.name || '', address: x.address || m.address || '' })); toast('Pehla thi save che: ' + (m.name || ''), 'ok'); } } catch (er) { } } }} error={!!cgst && cgst.length === 15 && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(cgst)} InputProps={{ endAdornment: <Button size="small" onClick={() => { try { navigator.clipboard.writeText(cgst); } catch (er) { } window.open('https://tallysolutions.com/business-tools-templates/gstin-verification-search/', '_blank'); }}>Naam/address shodho</Button> }} helperText={cgst && cgst.length < 15 ? '15 akshar joiye (' + cgst.length + ')' : (cgst ? (/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(cgst) ? '✓ barobar che · PAN ' + cgst.slice(2, 12) : 'GSTIN khotu lage che') : 'GST bill ma customer no GSTIN aave')} />}
      <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: 1 }}>{c.id ? <Chip color="success" label={'✓ ' + c.id} /> : found && found.map(x => <Button key={x.id} size="small" variant="outlined" onClick={() => { setC({ id: x.id, mobile: x.mobile, name: x.name, address: x.address || '' }); setFound(null); }}>{x.name} · {x.mobile}</Button>)}</Stack>
    </CardContent></Card>
    <Card sx={{ mt: 2 }}><CardContent>
      <Typography variant="h6" fontWeight={800} sx={{ mb: 1 }}>{LT('products')}</Typography>
      <ProductPicker placeholder="Search product or scan barcode / serial to add (poori PC: CC-BRC-…)" onPick={addLine} onBuild={addBuild} />
      <Box sx={{ mt: 2 }}>{lines.length ? lines.map((l, i) => { const used = lines.filter((x, j) => j !== i).map(x => x.itemId); return <Paper key={i} variant="outlined" sx={{ p: 1.5, mb: 1.2 }}>
        <Stack direction="row" gap={1.5} alignItems="center"><Thumb id={l.productId} /><Box sx={{ flex: 1 }}><b>{l.name}</b><br /><Chip size="small" label={TRK[l.tr]} /></Box><IconButton color="error" onClick={() => setLines(ls => ls.filter((x, j) => j !== i))}><CloseIcon /></IconButton></Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} sx={{ mt: 1.5 }} alignItems={{ sm: 'center' }}>
          {l.tr === 'QTY' ? <><TextField type="number" label={LT('qty')} inputProps={{ min: 1 }} value={l.qty} onChange={e => upd(i, 'qty', e.target.value)} />{(isAdmin() || isAcct()) && <TextField label="Serial number (hoy to)" value={l.ser || ''} onChange={e => upd(i, 'ser', e.target.value)} helperText="Stock ma ferfar nahi thay" sx={{ minWidth: 240 }} />}{(isAdmin() || isAcct()) && <TextField label="Note (shu kaam karyu)" value={l.note || ''} onChange={e => upd(i, 'note', e.target.value.slice(0, 200))} placeholder="jem ke: Windows install, RAM saaf" sx={{ minWidth: 300, flex: 1 }} />}</>
            : <><TextField select fullWidth label={`${LT('serialno')} / ${LT('itemid')}`} value={l.itemId} onChange={e => upd(i, 'itemId', e.target.value)}><MenuItem value="">-- choose --</MenuItem>{(FREE[l.productId] || []).filter(f => f.itemId === l.itemId || used.indexOf(f.itemId) < 0).map(f => <MenuItem key={f.itemId} value={f.itemId}>{(f.serial || f.itemId) + (f.serial ? ' (' + f.itemId + ')' : '')}</MenuItem>)}</TextField>
              <Stack direction="row" gap={1}><IconButton onClick={() => scan(i)}><QrCodeScannerIcon /></IconButton><Button size="small" variant="outlined" onClick={() => photo(i)}>Photo</Button></Stack></>}
          {(isAdmin() || isAcct()) && <TextField type="number" label={LT('price') + ' ₹'} inputProps={{ min: 0, step: 0.01, inputMode: 'decimal' }} value={l.price} onChange={e => upd(i, 'price', e.target.value)} />}
        </Stack>
      </Paper>; }) : <Empty>Search or scan a product to add it</Empty>}</Box>
      {(isAdmin() || isAcct()) && lines.length > 1 && <Paper variant="outlined" sx={{ p: 1.5, mt: 1, bgcolor: '#ecfdf5', borderColor: '#16a34a' }}>
        <b>🧮 Total fix karo - bhav auto vahenchay</b>
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} sx={{ mt: 1 }} alignItems={{ sm: 'center' }}>
          <TextField type="number" label="Customer ne Total ₹ (without GST)" value={fixTot} onChange={e => setFixTot(e.target.value)} inputProps={{ inputMode: 'decimal' }} />
          <Button variant="contained" color="success" onClick={() => {
            const T = Math.round(+fixTot || 0); if (!(T > 0)) return toast('Total ₹ lakho', 'bad');
            const w = lines.map(l => { const q = +l.qty || 1, p = +l.price || 0; return p > 0 ? p * q : 0; }), anyW = w.some(x => x > 0), W = anyW ? w : lines.map(l => (+l.qty || 1));
            const base = anyW ? w.map((x, i) => x > 0 ? x : (+lines[i].qty || 1) * (w.filter(y => y > 0).reduce((a, b) => a + b, 0) / w.filter(y => y > 0).length)) : W, sum = base.reduce((a, b) => a + b, 0);
            let amt = base.map(x => Math.round(T * x / sum)); amt[amt.length - 1] += T - amt.reduce((a, b) => a + b, 0);
            setLines(ls => ls.map((l, i) => { const q = +l.qty || 1; return { ...l, price: String(Math.round(amt[i] / q * 100) / 100) }; }));
            toast('Bhav vahenchai gaya. Dareke item no bhav check karo.', 'ok');
          }}>Bhav vahencho</Button>
          <small>Je item ma bhav hoy te pramane (pramana ma) vahenchay, bhav na hoy to barabar. Badha item no total barabar aa j thashe.</small>
        </Stack>
      </Paper>}
    </CardContent></Card>
    <Card sx={{ mt: 2 }}><CardContent><Stack gap={2}>
      {(isAdmin() || isAcct()) && <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ mb: 2 }}><b>Payment:</b>{['Cash', 'UPI', 'Baki'].map(p => <Button key={p} variant={pay === p ? 'contained' : 'outlined'} color={p === 'Baki' ? 'warning' : 'primary'} onClick={() => setPay(pay === p ? '' : p)}>{p}</Button>)}</Stack>}
      {(isAdmin() || isAcct()) && <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ mb: 2 }}><b>Bill:</b>{[['nogst', 'Without GST'], ['gst', 'GST Invoice']].map(([k, t]) => <Button key={k} variant={gsel === k ? 'contained' : 'outlined'} onClick={() => setGsel(gsel === k ? '' : k)}>{t}</Button>)}</Stack>}
      {(isAdmin() || isAcct()) && (() => { const sub = lines.reduce((a, l) => a + (+l.qty || 0) * (+l.price || 0), 0), g = Math.round(sub * 0.09 * 100) / 100, gt = Math.round(sub + 2 * g); return <Paper variant="outlined" sx={{ p: 1.5, mb: 2, bgcolor: '#f8fafc' }}>
        <Stack direction="row" justifyContent="space-between"><span>Without GST total</span><b>{inr(sub)}</b></Stack>
        {gsel === 'gst' ? <><Stack direction="row" justifyContent="space-between"><span>CGST 9%</span><b>{inr(g)}</b></Stack><Stack direction="row" justifyContent="space-between"><span>SGST 9%</span><b>{inr(g)}</b></Stack><Stack direction="row" justifyContent="space-between" sx={{ fontSize: 18, mt: .5 }}><b>GST sathe Grand Total</b><b>{inr(gt)}</b></Stack></> : <Stack direction="row" justifyContent="space-between" sx={{ color: '#666' }}><span>GST Invoice hoy to (+18%)</span><b>{inr(gt)}</b></Stack>}</Paper>; })()}
      <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}><TextField select fullWidth label={LT('status')} value={st} onChange={e => setSt(e.target.value)}><MenuItem value="Reserved">Reserved (hold stock now)</MenuItem><MenuItem value="Pending">Pending (no stock held yet)</MenuItem></TextField><TextField fullWidth label="Note" value={note} onChange={e => setNote(e.target.value)} /></Stack>
      <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}><Typography variant="h6" fontWeight={800}>{tot}</Typography><Stack direction="row" gap={1} flexWrap="wrap">{seesPrice() && <><Button variant="contained" size="large" sx={{ bgcolor: '#16a34a' }} onClick={() => save('wa')}>📲 Save + WhatsApp</Button><Button variant="contained" size="large" sx={{ bgcolor: '#0b1f4b', color: '#f5b800' }} onClick={() => save('print')}>🖨 Save + Print</Button></>}<Button variant="contained" color="success" size="large" startIcon={<SaveIcon />} onClick={() => save()}>{LT('save')}</Button></Stack></Stack>
    </Stack></CardContent></Card>
  </Box>;
}

/* ---------- open order: prices, invoice, status ---------- */
export async function openOrder(id) {
  let o; try { const [o1, m] = await Promise.all([api('ord.get', { id }, { loader: true }), api('ord.notes', { id }, { loader: false }).catch(() => null)]); o = o1; (o.lines || []).forEach(l => { l.note = (m && m[l.lineId]) || ''; }); } catch (e) { return toast(e.message, 'bad'); }
  const needAssign = o.status === 'Pending' && o.lines.some(l => l.tracking !== 'QTY' && !l.itemId);
  const free = {};
  if (needAssign) { for (const l of o.lines) if (l.tracking !== 'QTY' && !l.itemId) { try { free[l.productId] = await freeItems(l.productId); } catch (e) { free[l.productId] = []; } } }
  const v = { price: {}, assign: {}, qty: {} }; o.lines.forEach(l => { v.price[l.lineId] = l.unitPrice ? l.unitPrice : ''; v.qty[l.lineId] = l.qty; });
  const canQty = (isAdmin() || isAcct()) && ['Pending', 'Reserved', 'Processing', 'Ready'].includes(o.status);
  const _rid = rid();
  const after = close => { close(); S.thumbs = {}; if (S.route === 'sales' || S.route === 'dash') refresh(); };
  const setStatus = async (st, close) => {
    if (['Cancelled', 'Delivered', 'Returned'].includes(st) && !(await confirmBox(`${st}: ${o.orderId}?`))) return;
    work(async () => { await api('ord.status', { orderId: o.orderId, status: st, assign: v.assign, note: '' }, { rid: _rid + st }); toast(o.orderId + ' → ' + st, 'ok'); after(close); });
  };
  openDialog(<>{o.orderId} <Pill s={o.status} /></>, () => <OrderView o={o} v={v} needAssign={needAssign} free={free} canQty={canQty} />, {
    maxWidth: 'lg', actions: close => <>
      {seesPrice() && o.status !== 'Cancelled' && <>
        <Button variant="contained" sx={{ bgcolor: '#16a34a' }} onClick={async () => { const a = await askGst(); if (!a) return; work(() => { driveBill(o, invoiceHtml(o, a.g, a.pay)); return docPdfWa(invoiceHtml(o, a.g, a.pay), ((o.customer || {}).name ? o.customer.name + ' - ' : '') + 'Invoice ' + o.orderId, (o.customer || {}).mobile, `Namaste ${(o.customer || {}).name || ''}, C COMPUTER thi tamaru bill (${o.orderId}) mokli chhe. Total ₹${Math.round(+o.total || 0)}. Aabhar! – C COMPUTER, 8160088439`, o.orderId); }); }}>📲 WhatsApp PDF</Button>
        <Button variant="contained" sx={{ bgcolor: '#0b1f4b', color: '#f5b800' }} onClick={() => printInvoice(o)}>🖨 Print Invoice (A4)</Button>
      {canQty && <Button variant="contained" sx={{ bgcolor: '#7c3aed' }} onClick={() => { close(); editBill(o, () => { S.thumbs = {}; if (S.route === 'sales' || S.route === 'dash') refresh(); }); }}>✏️ Edit bill</Button>}
      {canQty && <Button variant="contained" color="warning" onClick={() => work(async () => { const lines = o.lines.filter(l => l.tracking === 'QTY' && +v.qty[l.lineId] !== +l.qty).map(l => ({ lineId: l.lineId, qty: +v.qty[l.lineId] })); if (!lines.length) return toast('Qty badli nathi', 'bad'); await api('ord.qty', { orderId: o.orderId, lines }, { rid: _rid + 'Q' + Date.now() }); toast('Qty saved', 'ok'); after(close); })}>✏️ Save qty</Button>}
        <Button variant="contained" color="success" startIcon={<SaveIcon />} onClick={() => work(async () => { const lines = o.lines.map(l => ({ lineId: l.lineId, unitPrice: v.price[l.lineId] === '' ? 0 : +v.price[l.lineId] })); await api('ord.price', { orderId: o.orderId, lines }, { rid: _rid + 'P' + Date.now() }); toast('Price saved', 'ok'); after(close); })}>Save price</Button>
      </>}
      {(isAcct() ? [] : o.next).length ? (isAcct() ? [] : o.next).map(s => <Button key={s} variant="contained" color={s === 'Cancelled' ? 'error' : s === 'Delivered' ? 'success' : 'inherit'} onClick={() => setStatus(s, close)}>{LI(STAT_KEY[s])}</Button>) : <Typography variant="body2" color="text.secondary">No further status change</Typography>}
      {isAdmin() && o.status === 'Cancelled' && <Button variant="contained" color="error" onClick={async () => { if (!(await confirmBox(`Delete ${o.orderId}? It will be removed from the Sales list. The record is kept safely for audit.`))) return; work(async () => { await api('ord.delete', { orderId: o.orderId }, { rid: rid() }); toast(o.orderId + ' deleted', 'ok'); after(close); }); }}>🗑 Delete order</Button>}
    </>
  });
}
/* ---------- edit an open bill: customer, products, qty, serial, price, add / remove ---------- */
function payChange(o, cur, done) {
  const m = openDialog('Payment badlo - ' + o.orderId, () => <Stack gap={1.2} sx={{ pt: 1 }}>
    <Typography>Haal: <b>{cur || 'nathi lakhyu'}</b></Typography>
    <Stack direction="row" gap={1}>{['Cash', 'UPI', 'Baki'].map(p => <Button key={p} fullWidth size="large" variant={cur === p ? 'contained' : 'outlined'} color={p === 'Baki' ? 'warning' : 'success'} onClick={() => work(async () => { await api('ord.pay', { orderId: o.orderId, pay: p }, { rid: rid() }); toast('Payment ' + p + ' thayu', 'ok'); m.close(); done && done(); })}>{p}</Button>)}</Stack>
    <Typography variant="caption" color="text.secondary">Fakt payment badlase. Stock, price ane customer ma kai ferfar nathi.</Typography>
  </Stack>, { maxWidth: 'xs' });
}
async function editBill(o, done) {
  const free = {};
  await Promise.all([...new Set(o.lines.filter(l => l.tracking !== 'QTY').map(l => l.productId))].map(async pid => { try { free[pid] = await api('serial.free', { productId: pid }, { loader: false }); } catch (e) { free[pid] = []; } }));
  const st = {
    cust: { name: (o.customer || {}).name || '', mobile: (o.customer || {}).mobile || '', address: (o.customer || {}).address || '' },
    lines: o.lines.map(l => ({ lineId: l.lineId, productId: l.productId, name: l.name, tracking: l.tracking, qty: l.qty, itemId: l.itemId || '', serial: l.serial || '', price: l.unitPrice ? l.unitPrice : '' })),
    removed: 0
  };
  const _rid = rid();
  const Body = () => {
    const [, setN] = useState(0), re = () => setN(n => n + 1);
    const tot = st.lines.reduce((a, l) => a + (+l.price || 0) * (l.tracking === 'QTY' ? (+l.qty || 0) : 1), 0);
    return <Stack gap={1.5} sx={{ pt: 1 }}>
      <Alert severity="info" sx={{ py: 0 }}>Bill badli shako chho. Stock <b>aapo aap</b> barobar thai jase (kadhelo maal pacho aavse, umerelo maal reserve thase).</Alert>
      <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.2}>
        <TextField size="small" fullWidth label="Customer name" value={st.cust.name} onChange={e => { st.cust.name = e.target.value; re(); }} />
        <TextField size="small" fullWidth label="Mobile" inputProps={{ inputMode: 'numeric', maxLength: 16 }} value={st.cust.mobile} onChange={e => { st.cust.mobile = mob10(e.target.value); re(); }} />
        <TextField size="small" fullWidth label="Address" value={st.cust.address} onChange={e => { st.cust.address = e.target.value; re(); }} />
      </Stack>
      {st.lines.map((l, i) => <Paper key={l.lineId || 'n' + i} variant="outlined" sx={{ p: 1.2 }}>
        <Stack direction="row" gap={1.2} alignItems="center">
          <Thumb id={l.productId} /><Box sx={{ flex: 1 }}><b>{l.name}</b>{!l.lineId && <Chip size="small" color="success" label="Navu" sx={{ ml: 1 }} />}</Box>
          <IconButton color="error" title="Kadhi nakho" onClick={() => { if (st.lines.length < 2) return toast('Bill ma ochha ma ochhu 1 product joiye', 'bad'); st.lines.splice(i, 1); re(); }}><CloseIcon /></IconButton>
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.2} sx={{ mt: 1 }}>
          {l.tracking === 'QTY'
            ? <TextField size="small" type="number" label="Qty" sx={{ width: 110 }} inputProps={{ min: 1, step: 1 }} value={l.qty} onChange={e => { l.qty = e.target.value; re(); }} />
            : <TextField select size="small" fullWidth label="Serial / Item" value={l.itemId} onChange={e => { l.itemId = e.target.value; re(); }}>
              {l.lineId && l.itemId && !(free[l.productId] || []).some(f => f.itemId === l.itemId) && <MenuItem value={l.itemId}>{(l.serial || l.itemId) + ' (haal)'}</MenuItem>}
              {!l.itemId && <MenuItem value="">-- choose --</MenuItem>}
              {(free[l.productId] || []).filter(f => f.itemId === l.itemId || !st.lines.some(x => x !== l && x.itemId === f.itemId)).map(f => <MenuItem key={f.itemId} value={f.itemId}>{(f.serial || f.itemId) + (f.serial ? ' (' + f.itemId + ')' : '')}</MenuItem>)}
            </TextField>}
          <TextField size="small" type="number" label="Price ₹" sx={{ width: 140 }} inputProps={{ min: 0, step: 0.01, inputMode: 'decimal' }} value={l.price} onChange={e => { l.price = e.target.value; re(); }} />
        </Stack>
      </Paper>)}
      <ProductPicker placeholder="+ Navo product umero (naam / barcode)" onPick={async p => {
        let fr = []; if (p.TrackingType !== 'QTY') { try { fr = await api('serial.free', { productId: p.ProductID }); } catch (e) { fr = []; } if (!fr.length) return toast('Aa product no koi serial free nathi', 'bad'); free[p.ProductID] = fr; }
        st.lines.push({ lineId: '', productId: p.ProductID, name: p.Name, tracking: p.TrackingType === 'QTY' ? 'QTY' : 'ITEM', qty: 1, itemId: '', serial: '', price: p.SellPrice || '' }); re();
      }} />
      <Typography align="right" variant="h6" fontWeight={800}>Total: {inr(tot)}</Typography>
    </Stack>;
  };
  const m = openDialog('✏️ Edit bill - ' + o.orderId, () => <Body />, { maxWidth: 'md', actions: () => <>
    <Button variant="outlined" color="inherit" onClick={() => m.close()}>Cancel</Button>
    <Button variant="contained" color="success" onClick={() => work(async () => {
      for (const l of st.lines) if (l.tracking !== 'QTY' && !l.itemId && o.status !== 'Pending') return toast(l.name + ': serial chuno', 'bad');
      const lines = st.lines.map(l => {
        const r = { unitPrice: l.price === '' ? 0 : +l.price };
        if (l.lineId) { r.lineId = l.lineId; if (l.tracking === 'QTY') r.qty = +l.qty; else if (l.itemId) r.itemId = l.itemId; }
        else { r.productId = l.productId; if (l.tracking === 'QTY') r.qty = +l.qty; else r.itemId = l.itemId; }
        return r;
      });
      await api('ord.edit', { orderId: o.orderId, customer: st.cust, lines }, { rid: _rid + Date.now() });
      toast('Bill badli gayu', 'ok'); m.close(); done && done();
    })}>Save bill</Button></> });
}

/* work note per bill line (what was done): stored in its own small sheet, printed on the invoice */
async function addNotes(o) { try { const m = await api('ord.notes', { id: o.orderId }, { loader: false }); (o.lines || []).forEach(l => { l.note = (m && m[l.lineId]) || ''; }); } catch (e) { } return o; }
function SoldNote({ o, l, can }) {
  const [v, setV] = useState(l.note || ''), [ed, setEd] = useState(false), [cur, setCur] = useState(l.note || '');
  if (!can) return cur ? <small style={{ color: '#374151' }}>📝 {cur}</small> : null;
  if (!ed) return <div>{cur ? <small style={{ color: '#374151' }}>📝 {cur} </small> : null}<Button size="small" onClick={() => setEd(true)} sx={{ minWidth: 0, p: .3 }}>✎ Note</Button></div>;
  return <Stack direction="row" gap={.5} alignItems="center" sx={{ mt: .5 }}><TextField size="small" autoFocus multiline maxRows={3} placeholder="Shu kaam karyu" value={v} onChange={e => setV(e.target.value.slice(0, 200))} sx={{ minWidth: 220 }} />
    <Button size="small" variant="contained" color="success" onClick={() => work(async () => { await api('ord.linenote', { orderId: o.orderId, lineId: l.lineId, note: v.trim() }, { rid: rid() }); l.note = v.trim(); setCur(v.trim()); setEd(false); toast('Note save thayi', 'ok'); })}>Save</Button>
    <Button size="small" color="inherit" onClick={() => { setV(cur); setEd(false); }}>X</Button></Stack>;
}
/* sold Quantity-only piece: write / change its serial on the bill line (stock does not change) */
function SoldSer({ o, l, can }) {
  const [v, setV] = useState(l.serial || ''), [ed, setEd] = useState(false), [cur, setCur] = useState(l.serial || '');
  if (!can) return cur || '-';
  if (!ed) return <>{cur || '-'} <Button size="small" onClick={() => setEd(true)} sx={{ minWidth: 0, p: .3 }}>✎ Serial</Button></>;
  return <Stack direction="row" gap={.5} alignItems="center"><TextField size="small" autoFocus placeholder={+l.qty > 1 ? 'Serial (comma thi alag)' : 'Serial number'} value={v} onChange={e => setV(e.target.value)} sx={{ minWidth: 190 }} />
    <Button size="small" variant="contained" color="success" onClick={() => work(async () => { const r = await api('ord.lineserial', { orderId: o.orderId, lineId: l.lineId, serial: v }, { rid: rid() }); l.serial = r.serial; setCur(r.serial); setV(r.serial); setEd(false); toast('Serial save thayo. Stock ma ferfar nathi.', 'ok'); })}>Save</Button>
    <Button size="small" color="inherit" onClick={() => { setV(cur); setEd(false); }}>X</Button></Stack>;
}
function OrderView({ o, v, needAssign, free, canQty }) {
  const [, setN] = useState(0);
  const curPay = ((String(o.note || '').match(/Pay:\s*([^·|]+)/i) || [])[1] || '').trim();
  const tot = o.lines.reduce((a, l) => a + (+v.price[l.lineId] || 0) * (+(canQty && l.tracking === 'QTY' ? v.qty[l.lineId] : l.qty) || 0), 0);
  return <>
    <Grid cols={4} sx={{ mb: 2 }}><Stat label={LT('customers')} value={<span style={{ fontSize: 15 }}>{o.customer.name}</span>} /><Stat label={LT('mobile')} value={<span style={{ fontSize: 15 }}>{o.customer.mobile}</span>} /><Stat label={LT('date')} value={<span style={{ fontSize: 15 }}>{dtm(o.date, o.at)}</span>} /><Stat label="Staff" value={<span style={{ fontSize: 15 }}>{o.staff}</span>} /></Grid>
    <DataTable rows={o.lines} cols={[{ h: '', k: l => <Thumb id={l.productId} /> }, { h: LT('products'), k: l => <><b>{l.name}</b><br /><small>{l.model}</small>{l.tracking === 'QTY' && <SoldNote o={o} l={l} can={(isAdmin() || isAcct()) && !['Cancelled', 'Deleted'].includes(o.status)} />}</> },
      { h: LT('serialno') + ' / ID', k: l => l.tracking === 'QTY' ? <SoldSer o={o} l={l} can={(isAdmin() || isAcct()) && !['Cancelled', 'Deleted'].includes(o.status)} /> : l.itemId ? <>{l.serial || l.itemId}<br /><small>{l.itemId}</small></> : needAssign ? <TextField select size="small" sx={{ minWidth: 160 }} value={v.assign[l.lineId] || ''} onChange={e => { v.assign[l.lineId] = e.target.value; setN(n => n + 1); }}><MenuItem value="">-- choose --</MenuItem>{(free[l.productId] || []).map(f => <MenuItem key={f.itemId} value={f.itemId}>{f.serial || f.itemId}</MenuItem>)}</TextField> : '-' },
      { h: LT('qty'), k: l => canQty && l.tracking === 'QTY' ? <TextField size="small" type="number" sx={{ width: 90 }} inputProps={{ min: 1, step: 1, inputMode: 'numeric', style: { textAlign: 'right' } }} value={v.qty[l.lineId]} onChange={e => { v.qty[l.lineId] = e.target.value; setN(n => n + 1); }} /> : nf(l.qty), align: 'right' }].concat(seesPrice() ? [{ h: LT('price') + ' ₹', k: l => <TextField size="small" type="number" sx={{ width: 120 }} inputProps={{ min: 0, step: 0.01, inputMode: 'decimal', style: { textAlign: 'right' } }} value={v.price[l.lineId]} placeholder={l.suggested ? String(l.suggested) : 'price'} onChange={e => { v.price[l.lineId] = e.target.value; setN(n => n + 1); }} />, align: 'right' }] : [])} />
    {seesPrice() ? <Typography align="right" variant="h6" fontWeight={800} sx={{ mt: 1 }}>{LT('total')}: {inr(tot)}</Typography> : <Alert severity="info" sx={{ mt: 1 }}>Price will be added by Accounts.</Alert>}
    {(isAdmin() || isAcct()) && o.status !== 'Deleted' && <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ mt: 1.5 }}><b>Payment:</b>{['Cash', 'UPI', 'Baki'].map(p => <Button key={p} variant={curPay === p ? 'contained' : 'outlined'} color={p === 'Baki' ? 'warning' : 'success'} onClick={() => work(async () => { const r = await api('ord.pay', { orderId: o.orderId, pay: p }, { rid: rid() }); o.note = r.note; setN(n => n + 1); toast('Payment ' + p + ' thayu', 'ok'); if (S.route === 'sales' || S.route === 'dash') refresh(); })}>{p}</Button>)}</Stack>}
    {o.note && <Note>{o.note}</Note>}
  </>;
}
