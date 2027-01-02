import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, MenuItem, Select, Stack, TextField, Typography, Card, CardContent, IconButton, Chip, Alert, Paper } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import SaveIcon from '@mui/icons-material/SaveAlt';
import { api, S, inr, nf, isAdmin, isAcct, seesPrice, LI, LT, rid, toast, work, dtm, shrinkImage, busy, TRK, STAT_KEY, mob10, todayStr } from '../lib/core.js';
import { CopyBar, Cp, gstinOf, SortBy, PageHead, Skel, Pager, Thumb, DataTable, Stat, Grid, Pill, openDialog, openScanner, ProductPicker, Empty, confirmBox, Note } from '../lib/ui.jsx';
import { useList, useFilter, useDebounced } from '../lib/hooks.js';
import { go, refresh } from '../lib/nav.js';
import { pickFiles, billSerials } from './Purchase.jsx';
import { hisabParse } from '../lib/hisab.js';
import { piPdfPages } from '../docs/pdfparse.js';
import { openBrec } from './BuildRec.jsx';
import SerialBox from '../lib/SerialBox.jsx';
import { startDraft, useDraft, cancelDraft, DraftNote, DraftBar } from '../lib/draft.jsx';
import { gstOf, gstCalc } from '../lib/gst.js';
import { WARR, splitNote, joinNote, nameWarr, lastWarr, keepWarr } from '../lib/warr.js';
import { loadHsn, printInvoice, invoiceHtml, docPdfWa, askGst, driveBill, markBill } from '../docs/invoice.jsx';

export const of_ = { q: '', status: '', page: 1, sort: 'date' };
const ORD_ST = ['Pending', 'Reserved', 'Processing', 'Ready', 'Delivered', 'Cancelled', 'Returned'];
const FREE = {}, FREE_PART = {};
/* oldest available piece that is not on another line of the bill */
const nextFree = (pid, lines) => (FREE[pid] || []).find(f => f.serial && !lines.some(l => l.itemId === f.itemId)) || null;
const AutoNote = ({ n }) => <Alert severity="warning" sx={{ mt: 1, py: 0 }}>Serial <b>aapo aap</b> aavyu chhe{n > 1 ? ' (stock ma ' + n + ' piece chhe)' : ''}. Box par nu serial milavi lo. Alag hoy to serial par click kari ne badlo.</Alert>;
export async function freeItems(pid) { if (!FREE[pid]) FREE[pid] = await api('serial.free', { productId: pid }); return FREE[pid]; }

export default function Sales({ params }) {
  if (params.new) return <OrderForm key={params.k || 'new'} params={params} />;
  return <SalesList />;
}
/* Admin: delete straight from the list. Not cancelled yet -> cancel first (stock goes back), then remove from list. Record stays safe for audit. */
async function delOrder(o) {
  const c = o.status === 'Cancelled';
  if (!(await confirmBox(c ? `${o.orderId} (${o.customer}, ${inr(o.total)}) list mathi delete karvu? Record audit mate safe rahese.` : (o.status === 'Delivered' ? `${o.orderId} (${o.customer}, ${inr(o.total)}) list mathi delete thashe. Service job nu bill hoy to stock ma kai farak nahi padse (part job par j rahese). Karvu che?` : `${o.orderId} (${o.customer}, ${inr(o.total)}) pehla CANCEL thashe (stock pachho aavse), pachhi list mathi delete thashe. Karvu che?`)))) return;
  work(async () => {
    /* the list can show an old status: ask the live status first, cancel only if it is really not cancelled yet */
    let live = o.status; try { const g = await api('ord.get', { id: o.orderId }, { loader: false }); if (g && g.status) live = g.status; } catch (e) { }
    if (live === 'Deleted') { toast(o.orderId + ' pehla thi delete che', 'ok'); S.thumbs = {}; refresh(); return; }
    if (live !== 'Cancelled' && live !== 'Delivered') await api('ord.status', { orderId: o.orderId, status: 'Cancelled', note: 'Delete from list' }, { rid: rid() });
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
/* 30 Dec (owner's yes): goods already given -> mark many Reserved/Ready bills Delivered in one go.
   Same server step as opening each bill and pressing Delivered (stock out, serial Sold). A fresh backup runs first. Nothing deleted. */
async function openBills() {
  const out = [];
  for (const st of ['Reserved', 'Processing', 'Ready']) {
    for (let pg = 1; pg <= 10; pg++) {
      const r = await api('ord.list', { status: st, size: 50, page: pg }, { loader: false });
      const rows = (r && r.rows) || []; out.push(...rows);
      if (rows.length < 50) break;
    }
  }
  out.sort((a, b) => a.orderId < b.orderId ? -1 : 1);
  return out;
}
function bulkDelivered() {
  work(async () => {
    const rows = await openBills();
    if (!rows.length) { toast('Koi Reserved / Ready bill nathi', 'ok'); return; }
    openDialog('Badha Delivered (' + rows.length + ' bill)', close => <BulkDel rows={rows} close={close} />, { maxWidth: 'sm' });
  });
}
function BulkDel({ rows, close }) {
  const [tick, setTick] = useState(() => Object.fromEntries(rows.map(o => [o.orderId, true])));
  const [run, setRun] = useState(null);
  const sel = rows.filter(o => tick[o.orderId]);
  const go2 = async () => {
    if (!sel.length || run) return;
    if (!(await confirmBox(sel.length + ' bill Delivered thase. Maal customer ne aapi didho chhe? Pehla backup thase.'))) return;
    setRun({ step: 'Backup thay chhe…', ok: [], bad: [] });
    let b;
    try { b = await api('backup.run', {}); } catch (e) { setRun(null); toast('Backup nathi thayu, kai badlyu nathi: ' + (e && e.message || e), 'bad'); return; }
    const ok = [], bad = [];
    for (let i = 0; i < sel.length; i++) {
      const o = sel[i];
      setRun({ step: 'Backup: ' + (b && b.name || 'ok') + ' · ' + (i + 1) + '/' + sel.length + ' ' + o.orderId, ok: [...ok], bad: [...bad] });
      try { await api('ord.status', { orderId: o.orderId, status: 'Delivered', note: 'Badha Delivered (maal aapi didho)' }, { rid: 'bulkdel-' + o.orderId, loader: false }); ok.push(o.orderId); }
      catch (e) { bad.push(o.orderId + ': ' + (e && e.message || e)); }
    }
    setRun({ step: 'Puru. Backup: ' + (b && b.name || 'ok'), ok, bad, done: true });
    toast(ok.length + ' bill Delivered', 'ok'); refresh();
  };
  if (run) return <Stack gap={1.2}>
    <Typography>{run.step}</Typography>
    <Alert severity="success">✓ Delivered: {run.ok.length}</Alert>
    {run.bad.length > 0 && <Alert severity="error"><b>Aa bill nathi thaya:</b>{run.bad.map(x => <div key={x}>{x}</div>)}</Alert>}
    {run.done && <Button variant="contained" onClick={close}>Bandh karo</Button>}
  </Stack>;
  return <Stack gap={1}>
    <Note>Je bill no maal customer ne aapi didho chhe te tick rakho. Dabavta pehla backup thase, pachhi stock mathi maal ochho thase.</Note>
    <Stack direction="row" gap={1}><Button size="small" onClick={() => setTick(Object.fromEntries(rows.map(o => [o.orderId, true])))}>Badha tick</Button><Button size="small" onClick={() => setTick({})}>Badha untick</Button></Stack>
    <Box sx={{ maxHeight: 380, overflow: 'auto', border: '1px solid #eee', borderRadius: 1 }}>{rows.map(o => <Box key={o.orderId} onClick={() => setTick(t => ({ ...t, [o.orderId]: !t[o.orderId] }))} sx={{ display: 'flex', gap: 1, alignItems: 'center', p: .8, borderBottom: '1px solid #f2f2f2', cursor: 'pointer', bgcolor: tick[o.orderId] ? '#f0fdf4' : '#fff' }}>
      <input type="checkbox" readOnly checked={!!tick[o.orderId]} />
      <Box sx={{ flex: 1 }}><b>{o.orderId}</b> · {o.date} · <Pill s={o.status} /><br /><small>{o.customer}{o.mobile ? ' · ' + o.mobile : ''} · {o.first}{o.items > 1 ? ' +' + (o.items - 1) : ''}</small></Box>
    </Box>)}</Box>
    <Button variant="contained" color="success" disabled={!sel.length} onClick={go2}>✓ {sel.length} bill Delivered karo</Button>
  </Stack>;
}
/* one-click print: GST / Without GST and payment are taken from the bill itself; asked only when the bill does not say */
async function printBill(o, full) {
  const g = gstOf(o.note);
  if (full && g === null) { await printInvoice(o); return true; }
  let g2 = g, w = null, pay = null;
  if (g === null) { const a = await askGst(true); if (!a) return false; g2 = a.g; w = a.win; pay = a.pay; } else try { w = window.open('', '_blank'); } catch (e) { }   /* opened inside the click, so the browser does not block it */
  if (!w) { toast('Popup block thayu. Browser ma popups allow karo', 'bad'); return false; }
  try {
    if (!full) { w.document.write('<p style="font:18px Arial;padding:30px">Bill khule chhe…</p>'); o = await addNotes(await api('ord.get', { id: o.orderId }, { loader: true })); }
    await loadHsn();
    const h = invoiceHtml(o, g2, pay);
    w.document.open(); w.document.write(h); w.document.close();
    driveBill(o, h); markBill(o.orderId, 'print'); return true;
  } catch (e) { try { w.close(); } catch (x) { } toast(e.message, 'bad'); return false; }
}
/* list: amount the customer pays (GST bills with 18%) and which kind of bill it is */
function GstTotal({ o }) {
  const g = gstOf(o.note);
  if (g === 1) return <><b>{inr(gstCalc(o.total, o.note, 1).grand)}</b><br /><Chip size="small" label="GST 18%" sx={{ bgcolor: '#1d4ed8', color: '#fff', fontWeight: 700, my: .3 }} /><br /><small style={{ color: '#64748b' }}>GST vagar {inr(o.total)}</small></>;
  return <>{inr(o.total)}<br /><Chip size="small" variant="outlined" label={g === 0 ? 'Without GST' : 'GST lakhyu nathi'} sx={{ mt: .3 }} /></>;
}
function SalesList() {
  const [f, set] = useFilter(of_);
  const [r] = useList('ord.list', f);
  const q = useDebounced(v => set('q', v));
  const goOne = useRef(false);
  useEffect(() => { if (goOne.current && r) { goOne.current = false; if (r.rows.length === 1) openOrder(r.rows[0].orderId); } }, [r]);
  const [marks, setMarks] = useState({});
  useEffect(() => { if (!r || !r.rows || !r.rows.length) return; let on = true; api('bill.marks', { ids: r.rows.map(o => o.orderId) }, { loader: false }).then(m => { if (on) setMarks(m || {}); }, () => { }); return () => { on = false; }; }, [r]);
  const allNames = (e, o) => { e.stopPropagation(); work(async () => { const d = await api('ord.get', { id: o.orderId }); openDialog(o.orderId + ' · badha product', () => <Stack gap={.8}>{(d.lines || []).map((l, i) => <Box key={l.lineId || i} sx={{ borderBottom: '1px solid #eee', pb: .6 }}><b>{l.name}</b>{l.model ? ' ' + l.model : ''} <small>× {l.qty}</small>{(l.serial || l.itemId) && <div><small>Serial: {l.serial || l.itemId}</small></div>}</Box>)}</Stack>, { maxWidth: 'sm' }); }); };
  return <Box>
    <PageHead title={LI('sales')}>{isAdmin() && <Button variant="outlined" color="success" onClick={() => bulkDelivered()}>✓ Badha Delivered</Button>}<Button variant="contained" startIcon={<AddIcon />} onClick={() => go('sales', { new: 1 })}>{LT('neworder')}</Button></PageHead>
    <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 2 }}>
      <TextField placeholder={`${LT('name')} / ${LT('mobile')} / Order / Serial`} defaultValue={f.q} onChange={e => q(e.target.value)} onKeyDown={e => { if (e.key !== 'Enter') return; e.preventDefault(); const v = e.target.value.trim(); goOne.current = true; if (v === String(f.q || '').trim()) { if (r && r.rows.length === 1) openOrder(r.rows[0].orderId); } else set('q', v); e.target.select(); }} sx={{ flex: 1, minWidth: 200, bgcolor: '#fff' }} />
      <Select value={f.status} displayEmpty onChange={e => set('status', e.target.value)} sx={{ minWidth: 150, bgcolor: '#fff' }}><MenuItem value="">{LT('all')}</MenuItem>{ORD_ST.map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}</Select>
      <SortBy v={f.sort} on={v => set('sort', v)} />
      {isAdmin() && <Button variant="contained" color="success" onClick={() => bulkDelivered()} sx={{ fontWeight: 800 }}>✓ Badha Delivered</Button>}
    </Stack>
    <DraftBar kind="sale" what="bill" route="sales" />
    {r && !r.rows.length && !f.status && <BrecHits q={f.q} />}
    {!r ? <Skel /> : <><DataTable rows={r.rows} empty="No orders found" onRow={o => openOrder(o.orderId)} cols={[
      { h: '', k: o => <OrderPic o={o} /> }, { h: 'Order ID', k: o => <><b>{o.orderId}</b><br /><small>{dtm(o.date, o.at)}</small></> },
      { h: LT('customers'), k: o => <>{o.customer}<Cp t={o.customer} what="Naam" /><br /><small>{o.mobile}</small><Cp t={o.mobile} what="Mobile" />{gstinOf(o.note) && <><br /><small>GST: {gstinOf(o.note)}</small><Cp t={gstinOf(o.note)} what="GST" /></>}</> }, { h: LT('products'), k: o => <>{o.first}{o.items > 1 && <Chip size="small" clickable label={'+' + (o.items - 1) + ' badha jovo'} onClick={e => allNames(e, o)} sx={{ ml: .8, fontWeight: 700 }} />}</> },
      { h: 'Payment', k: o => { const m = String(o.note || '').match(/Pay:\s*([^·|]+)/i), v = m ? m[1].trim() : ''; const chip = v ? <Chip size="small" color={/baki/i.test(v) ? 'warning' : 'success'} label={v} /> : <span style={{ color: '#aaa' }}>—</span>;
        return (isAdmin() || isAcct()) && o.status !== 'Deleted' ? <Box onClick={e => { e.stopPropagation(); payChange(o, v, refresh); }} sx={{ cursor: 'pointer', display: 'inline-block' }} title="Payment badlo">{chip} <small style={{ color: '#7c3aed' }}>✎</small></Box> : chip; } },
      { h: LT('total'), k: o => seesPrice() ? (o.pricePending ? <Chip size="small" color="warning" label="Price pending" /> : <GstTotal o={o} />) : (o.pricePending ? <Chip size="small" color="warning" label="Waiting for Accounts" /> : <Chip size="small" color="success" label="Priced" />), align: 'right' },
      ...(seesPrice() ? [{ h: 'Bill', k: o => o.pricePending || ['Cancelled', 'Deleted'].includes(o.status) ? '—' : <Button size="small" variant={(marks[o.orderId] || {}).print ? 'contained' : 'outlined'} color={(marks[o.orderId] || {}).print ? 'success' : 'primary'} title="Bill print karo" onClick={e => { e.stopPropagation(); printBill(o).then(k => { if (k) setMarks(x => ({ ...x, [o.orderId]: { ...(x[o.orderId] || {}), print: 1 } })); }); }} sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>🖨 Print{(marks[o.orderId] || {}).print ? ' ✓' : ''}</Button> }] : []),
      { h: 'Entry by', k: o => o.staff }, { h: LT('status'), k: o => <Pill s={o.status} /> },
      ...(isAdmin() ? [{ h: '', k: o => <IconButton size="small" color="error" title="Delete" onClick={e => { e.stopPropagation(); delOrder(o); }}>🗑</IconButton> }] : [])]} /><Pager res={r} onPage={p => set('page', p)} /></>}
  </Box>;
}

/* ---------- new order ---------- */
function OrderForm({ params }) {
  /* half-made bill: comes back as it was after visiting another page */
  const DR = useRef(null); if (!DR.current) DR.current = startDraft('sale', params, params.brecFill || params.svcFill || params.productId);
  const D0 = DR.current.v || {}, [late, setLate] = useState([]);
  const RID = useRef(D0.rid || rid()), SVC = useRef(D0.svcJob || '');   // service job whose fitted parts are billed here (stock already taken at fitting)
  const [c, setC] = useState(D0.c || { mobile: '', name: '', address: '', id: null }), [found, setFound] = useState(null);
  const cRef = useRef(c); cRef.current = c;
  const [bdate, setBdate] = useState(D0.bdate || todayStr()), [paid, setPaid] = useState(D0.paid || ''), [pmode, setPmode] = useState(D0.pmode || 'Cash');   // bill date (today unless changed) + part payment
  const [lines, setLines] = useState(D0.lines || []), [st, setSt] = useState(D0.st || 'Reserved'), [note, setNote] = useState(D0.note || ''), [pay, setPay] = useState(D0.pay || ''), [gsel, setGsel] = useState(D0.gsel || ''), [cgst, setCgst] = useState(D0.cgst || ''), [, setN] = useState(0), [hb, setHb] = useState(null), [bf, setBf] = useState(D0.bf || null);
  const linesRef = useRef(lines); linesRef.current = lines;
  /* a new ERP version must not reload the page while a bill is half made */
  useEffect(() => { window.ccDirty = !!(lines.length || c.name || c.mobile); }, [lines, c.name, c.mobile]);
  useEffect(() => () => { window.ccDirty = false; }, []);
  useEffect(() => { Object.keys(FREE).forEach(k => delete FREE[k]); Object.keys(FREE_PART).forEach(k => delete FREE_PART[k]); }, []);
  /* restored bill: load the present stock, so new serials are in the list and a serial sold meanwhile is not kept */
  useEffect(() => {
    const ls = D0.lines || [], pids = [...new Set(ls.filter(l => l.tr !== 'QTY').map(l => l.productId))]; if (!pids.length) return;
    let on = true; Promise.all(pids.map(pid => freeItems(pid).then(() => pid, () => null))).then(ok => {
      if (!on) return; const gone = [];
      setLines(cur => cur.map(l => { if (!l.itemId || l.tr === 'QTY' || !ok.includes(l.productId) || (FREE[l.productId] || []).some(f => f.itemId === l.itemId)) return { ...l }; const m = l.name + ': serial ' + (l.sn || l.itemId) + ' have stock ma nathi (vechai gayo hase). Bijo pasand karo.'; if (!gone.includes(m)) gone.push(m); return { ...l, itemId: '', sn: '' }; }));
      setTimeout(() => { if (on) setLate(gone); }, 0);
    });
    return () => { on = false; };
  }, []);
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
        /* this product came with an automatic serial a moment ago: the scanned piece is the real one, so it takes that line */
        const au = ls.findIndex(l => l.productId === pid && l.auto); if (au >= 0) { setLines(ls.map((l, j) => j === au ? { ...l, itemId, auto: false } : l)); return; }
        if (FREE_PART[pid]) api('serial.free', { productId: pid }, { loader: false }).then(r => { FREE[pid] = r; delete FREE_PART[pid]; setLines(l => l.slice()); }).catch(() => { });
      } else { FREE[p.ProductID] = await api('serial.free', { productId: p.ProductID }, { fresh: true }); delete FREE_PART[p.ProductID]; }   /* always fresh: a serial sold a minute ago must not come by itself */
      const first = itemId ? null : nextFree(p.ProductID, linesRef.current);   /* owner, 2 Jan 2027: the serial comes by itself (oldest piece in stock) */
      if (!itemId && !first) toast(p.Name + ': stock ma serial nathi', 'bad');
      setLines(linesRef.current.concat([{ productId: p.ProductID, name: p.Name, tr: p.TrackingType, qty: 1, price: p.SellPrice || '', itemId: itemId || (first ? first.itemId : ''), auto: !!first }]));
    }
  };
  useEffect(() => { if (params.productId) { const pid = params.productId, it = params.itemId; params.productId = ''; params.itemId = ''; api('prod.get', { id: pid }).then(p => addLine({ ProductID: p.ProductID, Name: p.Name, TrackingType: p.TrackingType, SellPrice: p.SellPrice }, it ? { itemId: it } : null)).catch(() => { }); } }, []);
  const mobSearch = useDebounced(async v => { const t = String(v || '').trim(), d = t.replace(/\D/g, ''), isNum = /^[\d\s+\-]+$/.test(t); if ((isNum ? d.length < 4 : t.length < 2)) return setFound(null); try { const r = await api('cust.search', { q: isNum ? d : t }, { loader: false }); setFound(r);
    /* full 10-digit mobile that belongs to exactly one old customer: fill name + address by itself */
    if (isNum && d.length >= 10 && r && r.length === 1 && String(r[0].mobile || '').replace(/\D/g, '').slice(-10) === d.slice(-10) && !cRef.current.id) { setC({ id: r[0].id, mobile: r[0].mobile, name: r[0].name, address: r[0].address || '' }); setFound(null); } } catch (e) { } });
  /* opened from a Build Record: customer, products and exact serials are filled; prices and Save are left to the person */
  useEffect(() => {
    const f = params.brecFill; if (!f) return; params.brecFill = null;
    (async () => {
      busy(true);
      try {
        await Promise.all([...new Set(f.lines.filter(l => l.tr !== 'QTY').map(l => l.productId))].map(pid => freeItems(pid)));
        const late = [], ok = f.lines.filter(l => { const gone = l.itemId && !(FREE[l.productId] || []).some(x => x.itemId === l.itemId); if (gone) late.push(l.name + ' → serial hamna j vechai gayo'); return !gone; });
        setLines(ok); setBf({ ...f, miss: f.miss.concat(late) });
        const k = f.customer || {}; if (k.name) { setC({ id: null, name: k.name, mobile: mob10(k.mobile || ''), address: '' }); mobSearch(k.mobile || k.name); }
        setNote('PC ' + f.rec);
      } catch (e) { toast(e.message, 'bad'); } finally { busy(false); }
    })();
  }, []);
  /* opened from a Service job: customer + the parts fitted to that job (already out of stock) are filled; price and Save are left to the person */
  useEffect(() => {
    const f = params.svcFill; if (!f) return; params.svcFill = null; SVC.current = f.job || '';
    f.lines.forEach(l => { FREE[l.productId] = (FREE[l.productId] || []).filter(x => x.itemId !== l.itemId).concat([{ itemId: l.itemId, serial: l.serial || '', barcode: l.barcode || '' }]); });
    setLines(f.lines.map(l => ({ productId: l.productId, name: l.name, tr: l.tr, qty: 1, price: l.price || '', itemId: l.itemId })));
    if (f.priceNote) setBf({ rec: f.job || f.ref, total: f.lines.length, done: [], miss: [], guess: [f.priceNote], svc: 1 });
    const k = f.customer || {}; if (k.name) { setC({ id: null, name: k.name, mobile: mob10(k.mobile || ''), address: '' }); mobSearch(k.mobile || k.name); }
    setNote(f.job ? 'Service job ' + f.job : (f.ref ? 'Service ' + f.ref : ''));
  }, []);
  const [fixTot, setFixTot] = useState(D0.fixTot || '');
  const empty = !(lines.length || c.name || c.mobile || note);
  const draft = useDraft('sale', DR.current, () => empty ? null : { rid: RID.current, c, bdate: bdate !== todayStr() ? bdate : '', paid, pmode, lines: lines.map(l => { const f = l.itemId && (FREE[l.productId] || []).find(x => x.itemId === l.itemId); return f ? { ...l, sn: f.serial || '' } : l; }), st, note, pay, gsel, cgst, fixTot, bf, svcJob: SVC.current },
    [c, lines, bdate, paid, pmode, st, note, pay, gsel, cgst, fixTot, bf], () => (c.name || c.mobile || 'Naam vagar') + ', ' + lines.length + ' product');
  const upd = (i, k, v) => setLines(ls => ls.map((l, j) => j === i ? { ...l, [k]: v, ...(k === 'itemId' ? { auto: false } : {}) } : l));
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
    try {
      const bill = hisabParse(await piPdfPages(f));
      if (!bill || !bill.lines || !bill.lines.length) throw new Error('Aa PDF mathi item vanchaya nahi. Hisab no bill PDF j nakho.');
      const { matchLines } = await import('./AiAgents.jsx');
      const rows = await matchLines(bill.lines);
      const out = []; const miss = [];
      for (const r of rows) {
        const x = r.m.find(y => y.id === r.pick);
        if (!x) { miss.push(r.name + ' → ERP ma aa product malyu nahi'); continue; }
        const price = r.rate > 0 ? Math.round(r.rate * 100) / 100 : (x.price || '');
        const all = (r.items || []).filter(z => z.item && z.item.productId === x.id);
        const its = all.filter(z => !z.no && z.item.status === 'Available' && !out.some(l => l.itemId === z.item.itemId));
        if (x.track === 'QTY' || x.tr === 'QTY') { if ((x.avail || 0) < (r.qty || 1)) miss.push(x.name + ' → stock ma ' + (x.avail || 0) + ' j che'); out.push({ productId: x.id, name: x.name, tr: 'QTY', qty: r.qty || 1, price, itemId: '' }); continue; }
        its.forEach(z => out.push({ productId: x.id, name: x.name, tr: x.track || x.tr || 'SERIAL', qty: 1, price, itemId: z.item.itemId }));
        const left = (r.qty || 1) - its.length;
        if (left > 0) { const used = all.filter(z => z.item.status && z.item.status !== 'Available'); miss.push(x.name + ' → ' + (used.length ? 'serial ' + (used[0].item.serial || used[0].item.itemId) + ' pehla thi ' + used[0].item.status + ' che (vechai/reserve thai gayo)' : (r.serial ? 'serial ' + r.serial + ' stock ma nathi' : 'serial malyo nahi, jate pasand karo'))); }
        await freeItems(x.id);
      }
      setHb({ inv: bill.invoiceNo || '', total: bill.lines.length, got: out.length, miss, approx: rows.flatMap(r => (r.items || []).filter(z => z.approx).map(z => 'Bill: ' + z.code + ' → ERP: ' + (z.item.serial || z.item.itemId))) });
      if (!out.length) throw new Error('Koi item ERP stock sathe maltu avyu nahi. Upar nu kaaran juo.');
      setLines(out);
      const bc = bill.customer || {};
      if (bc.name) setC({ id: null, name: bc.name, mobile: String(bc.mobile || ''), address: bc.address || '' });
      if (bc.mobile) mobSearch(String(bc.mobile));
      setNote('Hisab bill ' + (bill.invoiceNo || '') + (bill.date ? ' · ' + bill.date : ''));
      const hd = toYmd(bill.date); if (okDate(hd)) setBdate(hd); else if (bill.date) miss.push('Bill ni date (' + bill.date + ') jate pasand karo, atyare aaj ni date chhe');
      toast(out.length + ' item bharya' + (miss.length ? '. Aa nathi malya, jate umero: ' + miss.join(', ') : '. Badhu check karo ane Save karo.'), miss.length ? 'bad' : 'ok');
    } catch (e) { toast(e.message || 'Error', 'bad'); } finally { busy(false); }
  };
  const save = async (mode) => { let pw = null, gg, gp; const priv = isAdmin() || isAcct();
    if (mode === 'print') { try { pw = window.open('', '_blank'); } catch (e) { } }
    const stop = m => { try { if (pw) pw.close(); } catch (e) { } toast(m, 'bad'); };
    if (priv && !pay) return stop('Pehla Payment pasand karo: Cash / UPI / Baki');
    const billTot = (() => { const sub = lines.reduce((a, l) => a + (+l.qty || 0) * (+l.price || 0), 0), g = Math.round(sub * 0.09 * 100) / 100; return gsel === 'gst' ? Math.round(sub + 2 * g) : Math.round(sub); })();
    const pAmt = Math.round(+paid || 0), bAmt = billTot - pAmt;
    if (priv && pay === 'Part' && !(pAmt > 0)) return stop('Thoda payment: atyare ketla aavya te lakho');
    if (priv && pay === 'Part' && !(bAmt > 0)) return stop('Aavya te rakam bill na total (' + billTot + ') thi ochhi hovi joie. Puri aavi hoy to Cash / UPI dabavo.');
    if (bdate && bdate > todayStr()) return stop('Aagal ni (future) date na chale');
    const payTxt = pay === 'Part' ? pmode + ' ' + pAmt + ' · BAKI ' + bAmt : pay;
    if (mode) { if (gsel === '') return stop('Pehla GST ke Without GST pasand karo'); gg = gsel === 'gst' ? 1 : 0; gp = pay === 'Baki' ? '' : pay === 'Part' ? '' : pay; }
    return work(async () => {
    const body = { customerId: c.id && c.name ? c.id : undefined, customer: { name: c.name, mobile: c.mobile, address: c.address }, status: SVC.current ? 'Delivered' : st, svcJob: SVC.current || undefined, date: bdate && bdate !== todayStr() ? bdate : undefined, note: ((isAdmin() || isAcct()) && pay) ? (note ? note + ' · ' : '') + 'Pay: ' + payTxt + (gsel === 'gst' ? ' · GST 18' : '') + (/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(cgst) ? ' · GSTIN: ' + cgst : '') : note, lines: lines.map(l => ({ productId: l.productId, qty: +l.qty, itemId: l.itemId || undefined, unitPrice: l.price === '' ? undefined : +l.price })) };
    if (!lines.length) throw new Error('Add at least one product.');
    const r = await api('ord.create', body, { rid: RID.current }); RID.current = rid(); S.thumbs = {}; draft.finish();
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
    const wOf = l => l.warr == null ? lastWarr(l.productId) : l.warr, nOf = l => joinNote(wOf(l), l.tr === 'QTY' ? l.note : ''), nl = (isAdmin() || isAcct()) ? lines.filter(nOf) : [];
    lines.forEach(l => { if (l.warr != null) keepWarr(l.productId, l.warr); });
    if (nl.length && r && r.orderId) {
      try {
        const o = await api('ord.get', { id: r.orderId }, { loader: false }), taken = {};
        for (const l of nl) { const ln = (o.lines || []).find(x => x.productId === l.productId && (l.tr === 'QTY' || !l.itemId || x.itemId === l.itemId) && !taken[x.lineId]); if (ln) { taken[ln.lineId] = 1; await api('ord.linenote', { orderId: r.orderId, lineId: ln.lineId, note: nOf(l) }, { rid: rid() }); } }
      } catch (e) { sm += ' (Warranty / note save na thayi: ' + (e.message || '') + ' - Order kholi ne nakho)'; }
    }
    try { if (/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(cgst) && c.name) { const mp = JSON.parse(localStorage.getItem('ccGstMap') || '{}'); mp[cgst] = { name: c.name, address: c.address || '' }; localStorage.setItem('ccGstMap', JSON.stringify(mp)); } } catch (er) { }
    toast('Order ' + r.orderId + ' saved' + sm, sm ? 'bad' : 'ok'); go('sales');
    if (mode && r && r.orderId) {
      try {
        const o = await addNotes(await api('ord.get', { id: r.orderId }, { loader: false }));
        driveBill(o, invoiceHtml(o, gg, gp));
        if (mode === 'print') { if (pw) { pw.document.open(); pw.document.write(invoiceHtml(o, gg, gp)); pw.document.close(); markBill(o.orderId, 'print'); } else printInvoice(o); }
        else await docPdfWa(invoiceHtml(o, gg, gp), ((o.customer || {}).name ? o.customer.name + ' - ' : '') + 'Invoice ' + o.orderId, (o.customer || {}).mobile, `Namaste ${(o.customer || {}).name || ''}, C COMPUTER thi tamaru bill (${o.orderId}) mokli chhe. Total ₹${gstCalc(o.total, o.note, gg).grand}. Aabhar! – C COMPUTER, 8160088439`, o.orderId);
      } catch (e) { try { if (pw) pw.close(); } catch (e2) { } toast('Order save thayo. Bill mate order kholi ne Print / WhatsApp dabavo', 'bad'); openOrder(r.orderId); }
    } else if (pw) { try { pw.close(); } catch (e) { } }
  }); };
  /* total typed by the owner is spread over the lines (also done by itself when he leaves the box) */
  const applyTot = v => {
    const T = Math.round(+v || 0); if (!(T > 0)) return toast('Total ₹ lakho', 'bad');
    const w = lines.map(l => { const q = +l.qty || 1, p = +l.price || 0; return p > 0 ? p * q : 0; }), anyW = w.some(x => x > 0), W = anyW ? w : lines.map(l => (+l.qty || 1));
    const base = anyW ? w.map((x, i) => x > 0 ? x : (+lines[i].qty || 1) * (w.filter(y => y > 0).reduce((a, b) => a + b, 0) / w.filter(y => y > 0).length)) : W, sum = base.reduce((a, b) => a + b, 0);
    let amt = base.map(x => Math.round(T * x / sum)); amt[amt.length - 1] += T - amt.reduce((a, b) => a + b, 0);
    setLines(ls => ls.map((l, i) => { const q = +l.qty || 1; return { ...l, price: String(Math.round(amt[i] / q * 100) / 100) }; }));
    toast('Bhav vahenchai gaya. Dareke item no bhav check karo.', 'ok');
  };
  const tot = (isAdmin() || isAcct()) ? LT('total') + ': ' + inr(lines.reduce((a, l) => a + (+l.qty || 0) * (+l.price || 0), 0)) : 'Products: ' + lines.length + ' · Accounts will add the price';
  return <Box>
    <PageHead title={LI('neworder')}>{(isAdmin() || isAcct()) && <Button variant="contained" color="success" onClick={hisabBill} sx={{ mr: 1 }}>📄 Hisab bill upload (PDF)</Button>}<Button variant="outlined" onClick={() => cancelDraft(draft, empty, 'bill', 'sales')}>{LT('cancel')}</Button></PageHead>
    <DraftNote dr={DR.current} what="bill" route="sales" late={late} />
    {bf && <Alert severity={bf.done.length || bf.miss.length || bf.guess.length ? 'warning' : 'success'} sx={{ mb: 2 }} onClose={() => setBf(null)}><b>{bf.svc ? 'Service ' + bf.rec + ': ' + lines.length + ' part bill ma aavya. Price check karo ane Save karo.' : 'Build Record ' + bf.rec + ': ' + bf.total + ' mathi ' + lines.length + ' line bill ma aavi. Bhav nakhi ne Save karo.'}</b>
      {bf.done.length > 0 && <><br /><b>Aa part nu bill pehla thi baneli chhe, etle farithi nathi umerya:</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{bf.done.map((x, i) => <li key={i}>{x.name}{x.serial ? ' · SN ' + x.serial : ''} → <a style={{ textDecoration: 'underline', cursor: 'pointer', fontWeight: 700 }} onClick={() => openOrder(x.order)}>{x.order}</a></li>)}</ul></>}
      {bf.miss.length > 0 && <><br /><b>Aa jate joi lo:</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{bf.miss.map((m, i) => <li key={i}>{m}</li>)}</ul></>}
      {bf.guess.length > 0 && <><br /><b>Aa product andaaz thi lidha chhe, barabar chhe ke nahi te check karo:</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{bf.guess.map((m, i) => <li key={i}>{m}</li>)}</ul></>}</Alert>}
    {hb && <Alert severity={hb.miss.length ? 'warning' : 'success'} sx={{ mb: 2 }} onClose={() => setHb(null)}><b>Hisab bill {hb.inv}: {hb.total} item vanchya, {hb.got} ERP ma malya.</b>{hb.miss.length > 0 && <><br /><b>Aa ERP ma nathi malya / serial nathi, jate umero ya Purchase ma nakho:</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{hb.miss.map((m, i) => <li key={i}>{m}</li>)}</ul></>}{hb.approx && hb.approx.length > 0 && <><br /><b>Serial najik nu malyu (naam alag hoy to pan serial thi lidhu), jhadpi joi lejo:</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{hb.approx.map((m, i) => <li key={i}>{m}</li>)}</ul></>}</Alert>}
    <Card><CardContent>
      <Typography variant="h6" fontWeight={800} sx={{ mb: 1 }}>{LI('customers')}</Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}>
        <TextField fullWidth label={LT('mobile') + ' *'} placeholder="10 digit mobile" inputProps={{ inputMode: 'numeric', maxLength: 16 }} value={c.mobile} onChange={e => { setC({ ...c, mobile: mob10(e.target.value) }); mobSearch(e.target.value); }} />
        <TextField fullWidth label={LT('name') + ' *'} value={c.name} onChange={e => { setC({ ...c, name: e.target.value }); if (!c.id) mobSearch(e.target.value); }} />
        <TextField fullWidth label={LT('address')} value={c.address} onChange={e => setC({ ...c, address: e.target.value })} />
      </Stack>
      {(isAdmin() || isAcct()) && <TextField sx={{ mt: 2, maxWidth: 360 }} fullWidth label="Customer GSTIN (jaruri nathi)" value={cgst} onChange={e => { const v = e.target.value.toUpperCase().replace(/^\s*GSTIN\b/, '').replace(/[^0-9A-Z]/g, '').slice(0, 15); setCgst(v); if (v.length === 15) { try { const m = JSON.parse(localStorage.getItem('ccGstMap') || '{}')[v]; if (m) { setC(x => ({ ...x, name: x.name || m.name || '', address: x.address || m.address || '' })); toast('Pehla thi save che: ' + (m.name || ''), 'ok'); } } catch (er) { } } }} error={!!cgst && cgst.length === 15 && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(cgst)} InputProps={{ endAdornment: <Button size="small" onClick={() => { try { navigator.clipboard.writeText(cgst); } catch (er) { } window.open('https://tallysolutions.com/business-tools-templates/gstin-verification-search/', '_blank'); }}>Naam/address shodho</Button> }} helperText={cgst && cgst.length < 15 ? '15 akshar joiye (' + cgst.length + ')' : (cgst ? (/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(cgst) ? '✓ barobar che · PAN ' + cgst.slice(2, 12) : 'GSTIN khotu lage che') : 'GST bill ma customer no GSTIN aave')} />}
      <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: 1 }}>{c.id ? <Chip color="success" label={'✓ ' + c.id} /> : found && found.map(x => <Button key={x.id} size="small" variant="outlined" onClick={() => { setC({ id: x.id, mobile: x.mobile, name: x.name, address: x.address || '' }); setFound(null); }}>{x.name} · {x.mobile}</Button>)}</Stack>
    </CardContent></Card>
    <Card sx={{ mt: 2 }}><CardContent>
      <Typography variant="h6" fontWeight={800} sx={{ mb: 1 }}>{LT('products')}</Typography>
      <ProductPicker placeholder="Search product or scan barcode / serial to add (poori PC: CC-BRC-…)" onPick={addLine} onBuild={addBuild} />
      <Box sx={{ mt: 2 }}>{lines.length ? lines.map((l, i) => { const used = lines.filter((x, j) => j !== i).map(x => x.itemId); return <Paper key={i} variant="outlined" sx={{ p: 1.5, mb: 1.2 }}>
        <Stack direction="row" gap={1.5} alignItems="center"><Thumb id={l.productId} zoom={l.name || 'Photo'} /><Box sx={{ flex: 1 }}><b>{l.name}</b><br /><Chip size="small" label={TRK[l.tr]} /></Box><IconButton color="error" onClick={() => setLines(ls => ls.filter((x, j) => j !== i))}><CloseIcon /></IconButton></Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} sx={{ mt: 1.5 }} alignItems={{ sm: 'center' }}>
          {l.tr === 'QTY' ? <><TextField type="number" label={LT('qty')} inputProps={{ min: 1 }} value={l.qty} onChange={e => upd(i, 'qty', e.target.value)} />{(isAdmin() || isAcct()) && <TextField label="Serial number (hoy to)" value={l.ser || ''} onChange={e => upd(i, 'ser', e.target.value)} helperText="Stock ma ferfar nahi thay" sx={{ minWidth: 240 }} />}{(isAdmin() || isAcct()) && !l.ser && <Button size="small" variant="outlined" onClick={() => billSerials(l.productId, l.name, () => { }, its => { delete FREE[l.productId]; freeItems(l.productId).catch(() => { }).then(() => setLines(ls => ls.map((x, j) => { if (j !== i || x.productId !== l.productId) return x; const f = nextFree(x.productId, ls); return { ...x, tr: 'ITEMID', qty: 1, itemId: f ? f.itemId : '', auto: !!f }; }))); })}>🔢 Aa product na serial stock ma nakho</Button>}{(isAdmin() || isAcct()) && <TextField label="Note (shu kaam karyu)" value={l.note || ''} onChange={e => upd(i, 'note', e.target.value.slice(0, 200))} placeholder="jem ke: Windows install, RAM saaf" sx={{ minWidth: 300, flex: 1 }} />}</>
            : <><SerialBox label={`${LT('serialno')} / ${LT('itemid')}`} name={l.name} value={l.itemId} free={FREE[l.productId] || []} current={!FREE[l.productId] && l.itemId ? { itemId: l.itemId, serial: l.sn || '' } : null} taken={used.filter(Boolean)} onPick={v => upd(i, 'itemId', v)} onMany={ids => { const q = ids.slice(), nl = linesRef.current.map((x, j) => (x.productId === l.productId && x.tr !== 'QTY' && (j === i || (j > i && !x.itemId)) && q.length) ? { ...x, itemId: q.shift() } : x); setLines(nl); return q.length; }} />
              <Stack direction="row" gap={1}><IconButton onClick={() => scan(i)}><QrCodeScannerIcon /></IconButton><Button size="small" variant="outlined" onClick={() => photo(i)}>Photo</Button></Stack></>}
          {(isAdmin() || isAcct()) && <TextField type="number" label={LT('price') + ' ₹'} inputProps={{ min: 0, step: 0.01, inputMode: 'decimal' }} value={l.price} onChange={e => upd(i, 'price', e.target.value)} />}
          {(isAdmin() || isAcct()) && <WarrSel value={l.warr == null ? lastWarr(l.productId) : l.warr} auto={nameWarr(l.name)} onChange={v => upd(i, 'warr', v)} />}
        </Stack>
        {l.auto && l.itemId && <AutoNote n={(FREE[l.productId] || []).length} />}
      </Paper>; }) : <Empty>Search or scan a product to add it</Empty>}</Box>
      {(isAdmin() || isAcct()) && lines.length > 1 && <Paper variant="outlined" sx={{ p: 1.5, mt: 1, bgcolor: '#ecfdf5', borderColor: '#16a34a' }}>
        <b>🧮 Total fix karo - bhav auto vahenchay</b>
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} sx={{ mt: 1 }} alignItems={{ sm: 'center' }}>
          <TextField type="number" label="Customer ne Total ₹ (without GST)" value={fixTot} onChange={e => setFixTot(e.target.value)} onBlur={e => { if (+e.target.value > 0) applyTot(e.target.value); }} inputProps={{ inputMode: 'decimal' }} />
          <Button variant="contained" color="success" onClick={() => applyTot(fixTot)}>Bhav vahencho</Button>
          <small>Je item ma bhav hoy te pramane (pramana ma) vahenchay, bhav na hoy to barabar. Badha item no total barabar aa j thashe.</small>
        </Stack>
      </Paper>}
    </CardContent></Card>
    <Card sx={{ mt: 2 }}><CardContent><Stack gap={2}>
      {(isAdmin() || isAcct()) && <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ mb: 2 }}><b>Payment:</b>{['Cash', 'UPI', 'Baki', 'Part'].map(p => <Button key={p} variant={pay === p ? 'contained' : 'outlined'} color={p === 'Baki' || p === 'Part' ? 'warning' : 'primary'} onClick={() => setPay(pay === p ? '' : p)}>{p === 'Part' ? 'Thoda aavya (baki udhar)' : p}</Button>)}</Stack>}
      {(isAdmin() || isAcct()) && pay === 'Part' && (() => { const sub = lines.reduce((a, l) => a + (+l.qty || 0) * (+l.price || 0), 0), g = Math.round(sub * 0.09 * 100) / 100, bt = gsel === 'gst' ? Math.round(sub + 2 * g) : Math.round(sub), b = bt - Math.round(+paid || 0); return <Paper variant="outlined" sx={{ p: 1.5, mb: 2, bgcolor: '#fff7ed' }}><Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} alignItems={{ sm: 'center' }}>
        <TextField label="Atyare aavya ₹" type="number" value={paid} onChange={e => setPaid(e.target.value)} inputProps={{ inputMode: 'numeric', min: 0 }} sx={{ minWidth: 160 }} />
        <Stack direction="row" gap={1}>{['Cash', 'UPI'].map(m => <Button key={m} size="small" variant={pmode === m ? 'contained' : 'outlined'} onClick={() => setPmode(m)}>{m}</Button>)}</Stack>
        <Typography fontWeight={800} color={b > 0 ? '#b45309' : 'error'}>Bill {inr(bt)} · Baki (udhar) {inr(Math.max(0, b))}</Typography></Stack>
        <Typography variant="caption" color="text.secondary">Baki rakam "Baki List (Udhar)" ma aa customer na naam par dekhase.</Typography></Paper>; })()}
      {(isAdmin() || isAcct()) && <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ mb: 2 }}><b>Bill:</b>{[['nogst', 'Without GST'], ['gst', 'GST Invoice']].map(([k, t]) => <Button key={k} variant={gsel === k ? 'contained' : 'outlined'} onClick={() => setGsel(gsel === k ? '' : k)}>{t}</Button>)}</Stack>}
      {(isAdmin() || isAcct()) && (() => { const sub = lines.reduce((a, l) => a + (+l.qty || 0) * (+l.price || 0), 0), g = Math.round(sub * 0.09 * 100) / 100, gt = Math.round(sub + 2 * g); return <Paper variant="outlined" sx={{ p: 1.5, mb: 2, bgcolor: '#f8fafc' }}>
        <Stack direction="row" justifyContent="space-between"><span>Without GST total</span><b>{inr(sub)}</b></Stack>
        {gsel === 'gst' ? <><Stack direction="row" justifyContent="space-between"><span>CGST 9%</span><b>{inr(g)}</b></Stack><Stack direction="row" justifyContent="space-between"><span>SGST 9%</span><b>{inr(g)}</b></Stack><Stack direction="row" justifyContent="space-between" sx={{ fontSize: 18, mt: .5 }}><b>GST sathe Grand Total</b><b>{inr(gt)}</b></Stack></> : <Stack direction="row" justifyContent="space-between" sx={{ color: '#666' }}><span>GST Invoice hoy to (+18%)</span><b>{inr(gt)}</b></Stack>}</Paper>; })()}
      <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}><TextField type="date" label="Bill ni date" value={bdate} onChange={e => setBdate(e.target.value || todayStr())} InputLabelProps={{ shrink: true }} inputProps={{ max: todayStr() }} helperText={bdate !== todayStr() ? 'Juni date thi bill banse' : 'Aaj ni date'} sx={{ minWidth: 180 }} /><TextField select fullWidth label={LT('status')} value={st} onChange={e => setSt(e.target.value)}><MenuItem value="Reserved">Reserved (hold stock now)</MenuItem><MenuItem value="Pending">Pending (no stock held yet)</MenuItem></TextField><TextField fullWidth label="Note" value={note} onChange={e => setNote(e.target.value)} /></Stack>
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
        <Button variant="contained" sx={{ bgcolor: '#0b1f4b', color: '#f5b800' }} onClick={() => printBill(o, true)}>🖨 Print Invoice (A4)</Button>
      {(isAdmin() || isAcct()) && !['Cancelled', 'Deleted'].includes(o.status) && <Button variant="outlined" onClick={() => dateChange(o, () => { close(); S.thumbs = {}; if (S.route === 'sales' || S.route === 'dash') refresh(); openOrder(o.orderId); })}>📅 Date badlo</Button>}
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
/* "26 Dec 2026" / "26-12-2026" / "26/12/26" -> 2026-12-26 ('' when it is not a clear date) */
export function toYmd(s) {
  let m = String(s || '').match(/(\d{1,2})[\s\-\/]([A-Za-z]{3})[A-Za-z]*[\s\-\/](\d{4})/), d, mo, y;
  if (m) { d = +m[1]; mo = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[2].toLowerCase()) + 1; y = +m[3]; }
  else { m = String(s || '').match(/(\d{1,2})[\-\/](\d{1,2})[\-\/](\d{4}|\d{2})(?!\d)/); if (!m) return ''; d = +m[1]; mo = +m[2]; y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; }
  if (mo < 1 || mo > 12 || d < 1 || d > new Date(y, mo, 0).getDate()) return '';
  return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}
const minDate = () => { const x = new Date(); x.setDate(x.getDate() - 89); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const okDate = d => !!d && d <= todayStr() && d >= minDate();
/* saved bill: change only its date */
function dateChange(o, done) {
  const cur = String(o.date || '').slice(0, 10), hm = String(o.note || '').match(/Hisab bill [^·]*·\s*([^·|]+)/), hd = hm ? toYmd(hm[1]) : '', st = { d: okDate(hd) && hd !== cur ? hd : cur };
  const Body = () => { const [, f] = useState(0); return <Stack gap={1.5} sx={{ pt: 1 }}>
    <Typography>Haal ni date: <b>{dtm(cur)}</b></Typography>
    {hd && hd !== cur && <Alert severity="info" sx={{ py: 0 }}>Hisab bill ma date <b>{dtm(hd)}</b> chhe.</Alert>}
    <TextField type="date" label="Navi date" value={st.d} onChange={e => { st.d = e.target.value; f(n => n + 1); }} InputLabelProps={{ shrink: true }} inputProps={{ max: todayStr(), min: minDate() }} />
    <Typography variant="caption" color="text.secondary">Aa vechan Dashboard ane report ma navi date na divas ma ganase. Stock, bhav, serial ane payment ma kai ferfar nathi.</Typography></Stack>; };
  const m = openDialog('📅 Date badlo - ' + o.orderId, () => <Body />, { maxWidth: 'xs', actions: () => <><Button color="inherit" onClick={() => m.close()}>Cancel</Button><Button variant="contained" color="success" onClick={() => {
    if (!st.d || st.d === cur) return toast('Navi date pasand karo', 'bad');
    if (st.d > todayStr()) return toast('Aagal ni (future) date na chale', 'bad'); if (st.d < minDate()) return toast('90 divas thi juni date na chale', 'bad');
    work(async () => { await api('ord.date', { orderId: o.orderId, date: st.d }, { rid: rid() }); toast('Bill ni date ' + dtm(st.d) + ' thai', 'ok'); m.close(); done && done(); });
  }}>Save</Button></> });
}
function payChange(o, cur, done) {
  const m = openDialog('Payment badlo - ' + o.orderId, () => <Stack gap={1.2} sx={{ pt: 1 }}>
    <Typography>Haal: <b>{cur || 'nathi lakhyu'}</b></Typography>
    <Stack direction="row" gap={1}>{['Cash', 'UPI', 'Baki'].map(p => <Button key={p} fullWidth size="large" variant={cur === p ? 'contained' : 'outlined'} color={p === 'Baki' ? 'warning' : 'success'} onClick={() => work(async () => { await api('ord.pay', { orderId: o.orderId, pay: p }, { rid: rid() }); toast('Payment ' + p + ' thayu', 'ok'); m.close(); done && done(); })}>{p}</Button>)}</Stack>
    <Typography variant="caption" color="text.secondary">Fakt payment badlase. Stock, price ane customer ma kai ferfar nathi.</Typography>
  </Stack>, { maxWidth: 'xs' });
}
/* add = { lines, info }: parts of a Build Record that are not on this bill yet; they come in as new lines, saved only by "Save bill" */
export async function editBill(o, done, add) {
  const free = {}, plus = (add && add.lines) || [];
  await Promise.all([...new Set(o.lines.map(l => l).concat(plus.map(l => ({ tracking: l.tr, productId: l.productId }))).filter(l => l.tracking !== 'QTY').map(l => l.productId))].map(async pid => { try { free[pid] = await api('serial.free', { productId: pid }, { loader: false }); } catch (e) { free[pid] = []; } }));
  const st = {
    cust: { name: (o.customer || {}).name || '', mobile: (o.customer || {}).mobile || '', address: (o.customer || {}).address || '' },
    lines: o.lines.map(l => ({ lineId: l.lineId, productId: l.productId, name: l.name, tracking: l.tracking, qty: l.qty, itemId: l.itemId || '', itemId0: l.itemId || '', serial: l.serial || '', price: l.unitPrice ? l.unitPrice : '' })),
    removed: 0
  };
  plus.forEach(l => st.lines.push({ lineId: '', productId: l.productId, name: l.name, tracking: l.tr === 'QTY' ? 'QTY' : 'ITEM', qty: l.qty || 1, itemId: l.itemId && (free[l.productId] || []).some(f => f.itemId === l.itemId) ? l.itemId : '', serial: '', ser: l.ser || '', price: l.price || '', rec: 1 }));
  const _rid = rid();
  const Body = () => {
    const [, setN] = useState(0), re = () => setN(n => n + 1);
    const tot = st.lines.reduce((a, l) => a + (+l.price || 0) * (l.tracking === 'QTY' ? (+l.qty || 0) : 1), 0);
    return <Stack gap={1.5} sx={{ pt: 1 }}>
      {add && add.info}
      <Alert severity="info" sx={{ py: 0 }}>Bill badli shako chho. Stock <b>aapo aap</b> barobar thai jase (kadhelo maal pacho aavse, umerelo maal reserve thase).</Alert>
      <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.2}>
        <TextField size="small" fullWidth label="Customer name" value={st.cust.name} onChange={e => { st.cust.name = e.target.value; re(); }} />
        <TextField size="small" fullWidth label="Mobile" inputProps={{ inputMode: 'numeric', maxLength: 16 }} value={st.cust.mobile} onChange={e => { st.cust.mobile = mob10(e.target.value); re(); }} />
        <TextField size="small" fullWidth label="Address" value={st.cust.address} onChange={e => { st.cust.address = e.target.value; re(); }} />
      </Stack>
      {st.lines.map((l, i) => <Paper key={l.lineId || 'n' + i} variant="outlined" sx={{ p: 1.2 }}>
        <Stack direction="row" gap={1.2} alignItems="center">
          <Thumb id={l.productId} zoom={l.name || 'Photo'} /><Box sx={{ flex: 1 }}><b>{l.name}</b>{!l.lineId && <Chip size="small" color="success" label="Navu" sx={{ ml: 1 }} />}</Box>
          <IconButton color="error" title="Kadhi nakho" onClick={() => { if (st.lines.length < 2) return toast('Bill ma ochha ma ochhu 1 product joiye', 'bad'); st.lines.splice(i, 1); re(); }}><CloseIcon /></IconButton>
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.2} sx={{ mt: 1 }}>
          {l.tracking === 'QTY'
            ? <TextField size="small" type="number" label="Qty" sx={{ width: 110 }} inputProps={{ min: 1, step: 1 }} value={l.qty} onChange={e => { l.qty = e.target.value; re(); }} />
            : <SerialBox size="small" label="Serial / Item" name={l.name} value={l.itemId} free={free[l.productId] || []} current={l.lineId && l.itemId0 ? { itemId: l.itemId0, serial: l.serial } : null} taken={st.lines.filter(x => x !== l && x.itemId).map(x => x.itemId)} onPick={v => { l.itemId = v; l.auto = false; re(); }} onMany={ids => { const q = ids.slice(); st.lines.forEach((x, j) => { if (q.length && x.productId === l.productId && x.tracking !== 'QTY' && (x === l || (j > i && !x.itemId))) x.itemId = q.shift(); }); re(); return q.length; }} />}
          {l.rec && l.tracking === 'QTY' && <TextField size="small" label="Serial number (hoy to)" value={l.ser} onChange={e => { l.ser = e.target.value; re(); }} />}
          <TextField size="small" type="number" label="Price ₹" error={!!l.rec && l.price === ''} sx={{ width: 140 }} inputProps={{ min: 0, step: 0.01, inputMode: 'decimal' }} value={l.price} onChange={e => { l.price = e.target.value; re(); }} />
        </Stack>
        {l.auto && l.itemId && <AutoNote n={(free[l.productId] || []).length} />}
      </Paper>)}
      <ProductPicker placeholder="+ Navo product umero (naam / barcode)" onPick={async (p, item) => {
        let fr = []; if (p.TrackingType !== 'QTY') { try { fr = await api('serial.free', { productId: p.ProductID }); } catch (e) { fr = []; } if (!fr.length) return toast('Aa product no koi serial free nathi', 'bad'); free[p.ProductID] = fr; }
        /* a serial was scanned / clicked: that exact piece is selected; an empty "Navu" line of the same product is filled first */
        const id = p.TrackingType !== 'QTY' && item && item.itemId ? item.itemId : '';
        if (id) {
          const sn = item.serial || id;
          if (st.lines.some(l => l.itemId === id)) return toast(sn + ': aa serial aa bill ma pehla thi chhe', 'bad');
          if (!fr.some(f => f.itemId === id)) return toast(sn + ': aa serial stock ma free nathi' + (item.orderId ? ' (' + item.orderId + ')' : ''), 'bad');
          const e = st.lines.find(l => !l.lineId && l.productId === p.ProductID && l.tracking !== 'QTY' && !l.itemId);
          const e2 = e || st.lines.find(l => !l.lineId && l.productId === p.ProductID && l.auto);
          if (e2) { e2.itemId = id; e2.auto = false; return re(); }
        }
        const fst = !id && p.TrackingType !== 'QTY' ? fr.find(f => f.serial && !st.lines.some(l => l.itemId === f.itemId)) : null;
        st.lines.push({ lineId: '', productId: p.ProductID, name: p.Name, tracking: p.TrackingType === 'QTY' ? 'QTY' : 'ITEM', qty: 1, itemId: id || (fst ? fst.itemId : ''), auto: !!fst, serial: '', price: p.SellPrice || '' }); re();
      }} />
      <Typography align="right" variant="h6" fontWeight={800}>Total: {inr(tot)}</Typography>
    </Stack>;
  };
  const m = openDialog('✏️ Edit bill - ' + o.orderId, () => <Body />, { maxWidth: 'md', actions: () => <>
    <Button variant="outlined" color="inherit" onClick={() => m.close()}>Cancel</Button>
    <Button variant="contained" color="success" onClick={() => work(async () => {
      for (const l of st.lines) if (l.tracking !== 'QTY' && !l.itemId && o.status !== 'Pending') return toast(l.name + ': serial chuno', 'bad');
      const np = st.lines.find(l => l.rec && l.price === ''); if (np) return toast('Bhav nakho: ' + np.name, 'bad');
      const lines = st.lines.map(l => {
        const r = { unitPrice: l.price === '' ? 0 : +l.price };
        if (l.lineId) { r.lineId = l.lineId; if (l.tracking === 'QTY') r.qty = +l.qty; else if (l.itemId) r.itemId = l.itemId; }
        else { r.productId = l.productId; if (l.tracking === 'QTY') r.qty = +l.qty; else r.itemId = l.itemId; }
        return r;
      });
      await api('ord.edit', { orderId: o.orderId, customer: st.cust, lines }, { rid: _rid + Date.now() });
      /* serial of a quantity product is written on its new line (stock does not change) */
      let sm = ''; const sl = st.lines.filter(l => l.rec && l.tracking === 'QTY' && String(l.ser || '').trim());
      if (sl.length) try { const had = new Set(o.lines.map(l => l.lineId)), z = await api('ord.get', { id: o.orderId }, { loader: false }), used = {}; for (const l of sl) { const ln = (z.lines || []).find(x => !had.has(x.lineId) && x.productId === l.productId && !x.itemId && !used[x.lineId]); if (ln) { used[ln.lineId] = 1; await api('ord.lineserial', { orderId: o.orderId, lineId: ln.lineId, serial: String(l.ser).trim() }, { rid: rid() }); } } } catch (e) { sm = ' (Serial save na thayo: ' + e.message + ' - bill ma ✎ Serial thi nakho)'; }
      toast('Bill badli gayu' + sm, sm ? 'bad' : 'ok'); m.close(); done && done();
    })}>Save bill</Button></> });
}

/* Sales list photo (owner, 2 Jan 2027): one product = its photo; a set = up to 4 photos in one square + how many more. Click = all items of the bill with photos */
function OrderPic({ o }) {
  const ids = [...new Set((o.productIds || []).filter(Boolean))], more = (o.items || 0) - Math.min(4, ids.length);
  if (ids.length < 2) return <Thumb id={ids[0]} zoom={o.first || 'Photo'} />;
  const two = ids.length === 2, S0 = 72, t = (S0 - 3) / 2;
  return <Box title="Badhi vastu na photo jova dabavo" onClick={e => { e.stopPropagation(); setPics(o); }} sx={{ position: 'relative', width: S0, height: two ? t : S0, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '3px', cursor: 'zoom-in', borderRadius: 1.5, overflow: 'hidden', flex: 'none', '& > .MuiBox-root': { borderRadius: 0 } }}>
    {ids.slice(0, 4).map(id => <Thumb key={id} id={id} size={t} />)}
    {more > 0 && <span style={{ position: 'absolute', right: 0, bottom: 0, background: '#0b2a66', color: '#fff', fontWeight: 800, fontSize: 12, lineHeight: 1, padding: '4px 6px', borderRadius: '8px 0 8px 0' }}>+{more}</span>}
  </Box>;
}
function SetBody({ id }) {
  const [o, setO] = useState(null), [err, setErr] = useState('');
  useEffect(() => { let on = true; api('ord.get', { id }, { loader: false }).then(x => { if (on) setO(x); }, e => { if (on) setErr(e.message); }); return () => { on = false; }; }, []);
  if (err) return <Alert severity="error">{err}</Alert>; if (!o) return <Skel />;
  return <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 1.5 }}>{(o.lines || []).map(l => <Paper key={l.lineId} variant="outlined" sx={{ p: 1, textAlign: 'center' }}>
    <Box sx={{ display: 'grid', placeItems: 'center' }}><Thumb id={l.productId} size={120} zoom={l.name || 'Photo'} /></Box><b style={{ fontSize: 13 }}>{l.name}</b>{l.serial && <><br /><small>{l.serial}</small></>}{+l.qty > 1 && <><br /><small>{l.qty} nang</small></>}</Paper>)}</Box>;
}
const setPics = o => openDialog('🖼 ' + o.orderId + ' · ' + (o.customer || ''), () => <SetBody id={o.orderId} />, { maxWidth: 'md', actions: close => <><Button color="inherit" onClick={close}>Bandh karo</Button><Button variant="contained" onClick={() => { close(); openOrder(o.orderId); }}>Order kholo</Button></> });

/* work note per bill line (what was done): stored in its own small sheet, printed on the invoice */
async function addNotes(o) { const h = loadHsn(); try { const m = await api('ord.notes', { id: o.orderId }, { loader: false }); (o.lines || []).forEach(l => { l.note = (m && m[l.lineId]) || ''; }); } catch (e) { } await h; return o; }
/* warranty of one bill line; printed in the Warranty column of the bill */
function WarrSel({ value, auto, onChange }) {
  const L = value && !WARR.includes(value) ? [value].concat(WARR) : WARR;
  return <TextField select size="small" label="Warranty" value={value || ''} onChange={e => onChange(e.target.value)} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }} sx={{ minWidth: 130 }}><option value="">{auto ? auto + ' (naam mathi)' : 'Pasand karo'}</option>{L.map(x => <option key={x} value={x}>{x === 'No' ? 'Warranty nathi' : x}</option>)}</TextField>;
}
function SoldWarr({ o, l, can }) {
  const [w, setW] = useState(splitNote(l.note).w), au = nameWarr(l.name);
  if (!can) return w || au ? <small>Warranty: {w || au}</small> : null;
  return <Box sx={{ mt: .8 }}><WarrSel value={w} auto={au} onChange={v => work(async () => { const n = joinNote(v, splitNote(l.note).t); await api('ord.linenote', { orderId: o.orderId, lineId: l.lineId, note: n }, { rid: rid() }); l.note = n; setW(v); keepWarr(l.productId, v); toast('Warranty save thayi', 'ok'); })} /></Box>;
}
function SoldNote({ o, l, can }) {
  const t0 = splitNote(l.note).t, [v, setV] = useState(t0), [ed, setEd] = useState(false), [cur, setCur] = useState(t0);
  if (!can) return cur ? <small style={{ color: '#374151' }}>📝 {cur}</small> : null;
  if (!ed) return <div>{cur ? <small style={{ color: '#374151' }}>📝 {cur} </small> : null}<Button size="small" onClick={() => setEd(true)} sx={{ minWidth: 0, p: .3 }}>✎ Note</Button></div>;
  return <Stack direction="row" gap={.5} alignItems="center" sx={{ mt: .5 }}><TextField size="small" autoFocus multiline maxRows={3} placeholder="Shu kaam karyu" value={v} onChange={e => setV(e.target.value.slice(0, 200))} sx={{ minWidth: 220 }} />
    <Button size="small" variant="contained" color="success" onClick={() => work(async () => { await api('ord.linenote', { orderId: o.orderId, lineId: l.lineId, note: joinNote(splitNote(l.note).w, v) }, { rid: rid() }); l.note = joinNote(splitNote(l.note).w, v); setCur(v.trim()); setEd(false); toast('Note save thayi', 'ok'); })}>Save</Button>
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
    {gstinOf(o.note) && <Typography variant="body2">GST number: <b>{gstinOf(o.note)}</b></Typography>}
    <CopyBar name={o.customer.name} mobile={o.customer.mobile} gst={gstinOf(o.note)} address={o.customer.address} />
    <DataTable rows={o.lines} cols={[{ h: '', k: l => <Thumb id={l.productId} zoom={l.name || 'Photo'} /> }, { h: LT('products'), k: l => <><b>{l.name}</b><br /><small>{l.model}</small>{l.tracking === 'QTY' && <SoldNote o={o} l={l} can={(isAdmin() || isAcct()) && !['Cancelled', 'Deleted'].includes(o.status)} />}<SoldWarr o={o} l={l} can={(isAdmin() || isAcct()) && !['Cancelled', 'Deleted'].includes(o.status)} /></> },
      { h: LT('serialno') + ' / ID', k: l => l.tracking === 'QTY' ? <SoldSer o={o} l={l} can={(isAdmin() || isAcct()) && !['Cancelled', 'Deleted'].includes(o.status)} /> : l.itemId ? <>{l.serial || l.itemId}<br /><small>{l.itemId}</small></> : needAssign ? <TextField select size="small" sx={{ minWidth: 160 }} value={v.assign[l.lineId] || ''} onChange={e => { v.assign[l.lineId] = e.target.value; setN(n => n + 1); }}><MenuItem value="">-- choose --</MenuItem>{(free[l.productId] || []).map(f => <MenuItem key={f.itemId} value={f.itemId}>{f.serial || f.itemId}</MenuItem>)}</TextField> : '-' },
      { h: LT('qty'), k: l => canQty && l.tracking === 'QTY' ? <TextField size="small" type="number" sx={{ width: 90 }} inputProps={{ min: 1, step: 1, inputMode: 'numeric', style: { textAlign: 'right' } }} value={v.qty[l.lineId]} onChange={e => { v.qty[l.lineId] = e.target.value; setN(n => n + 1); }} /> : nf(l.qty), align: 'right' }].concat(seesPrice() ? [{ h: LT('price') + ' ₹', k: l => <TextField size="small" type="number" sx={{ width: 120 }} inputProps={{ min: 0, step: 0.01, inputMode: 'decimal', style: { textAlign: 'right' } }} value={v.price[l.lineId]} placeholder={l.suggested ? String(l.suggested) : 'price'} onChange={e => { v.price[l.lineId] = e.target.value; setN(n => n + 1); }} />, align: 'right' }] : [])} />
    {seesPrice() ? (gstOf(o.note) === 1 ? (() => { const g = gstCalc(tot, o.note, 1); return <Stack alignItems="flex-end" sx={{ mt: 1 }}>
      <Typography>GST vagar: <b>{inr(tot)}</b></Typography>{g.disc > 0 && <Typography>Discount: <b>- {inr(g.disc)}</b></Typography>}
      <Typography>CGST 9%: <b>{inr(g.half)}</b></Typography><Typography>SGST 9%: <b>{inr(g.half)}</b></Typography>
      <Typography variant="h6" fontWeight={800} sx={{ color: '#1d4ed8' }}>GST sathe Total: {inr(g.grand)}</Typography></Stack>; })()
      : <Typography align="right" variant="h6" fontWeight={800} sx={{ mt: 1 }}>{LT('total')}{gstOf(o.note) === 0 ? ' (Without GST)' : ''}: {inr(tot)}</Typography>) : <Alert severity="info" sx={{ mt: 1 }}>Price will be added by Accounts.</Alert>}
    {(isAdmin() || isAcct()) && o.status !== 'Deleted' && <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ mt: 1.5 }}><b>Payment:</b>{['Cash', 'UPI', 'Baki'].map(p => <Button key={p} variant={curPay === p ? 'contained' : 'outlined'} color={p === 'Baki' ? 'warning' : 'success'} onClick={() => work(async () => { const r = await api('ord.pay', { orderId: o.orderId, pay: p }, { rid: rid() }); o.note = r.note; setN(n => n + 1); toast('Payment ' + p + ' thayu', 'ok'); if (S.route === 'sales' || S.route === 'dash') refresh(); })}>{p}</Button>)}</Stack>}
    {o.note && <Note>{o.note}</Note>}
  </>;
}
