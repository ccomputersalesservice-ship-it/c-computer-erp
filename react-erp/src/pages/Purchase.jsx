import { SerialHits } from './Serial.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { Autocomplete, Box, Button, MenuItem, Select, Stack, TextField, Typography, Card, CardContent, IconButton, Chip, Alert, Paper } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import CameraAltIcon from '@mui/icons-material/CameraAlt';
import ImageIcon from '@mui/icons-material/ImageOutlined';
import PrintIcon from '@mui/icons-material/PrintOutlined';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import SaveIcon from '@mui/icons-material/SaveAlt';
import { api, S, inr, nf, isAdmin, isAcct, LI, LT, rid, toast, work, dtm, todayStr, shrinkImage, busy, pickFile, trkByCat } from '../lib/core.js';
import { uploadPhoto, PhotoWidget } from './Products.jsx';
import { printItemsNow } from './Print.jsx';
import { SortBy, confirmBox, PageHead, Skel, Pager, Thumb, DataTable, Stat, Grid, Pill, openDialog, openScanner, ProductPicker, Empty, promptBox } from '../lib/ui.jsx';
import { useList, useFilter, useDebounced } from '../lib/hooks.js';
import { go, refresh } from '../lib/nav.js';
import { findDupBill, dupText } from '../lib/dupbill.js';
import { PurImportButtons } from './PurImport.jsx';
import { supaSelect } from '../lib/supa.js';
import { startDraft, useDraft, cancelDraft, DraftNote, DraftBar } from '../lib/draft.jsx';

export const lineTrkNote = t => t === 'SERIAL' ? 'Serial number needed for each piece' : t === 'ITEMID' ? 'Each piece gets its own Item ID' : 'Quantity only';
// line total shown under the discount boxes (GST 18% = SGST 9 + CGST 9)
const lineSum = (l, gst) => { const amt = (+l.qr || +l.qo || 0) * (+l.price || 0); if (gst === 'extra') return 'Amount ' + inr2(amt) + ' + GST 18% ' + inr2(amt * 0.18) + ' = Net ' + inr2(amt * 1.18); if (gst === 'included') return 'Net ' + inr2(amt) + ' (GST sathe)'; if (gst === 'without') return 'Net ' + inr2(amt) + ' (GST vagar)'; return 'Amount ' + inr2(amt); };
const inr2 = n => '₹' + (+n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const splitSerials = v => String(v || '').split(/[\n,;]+/).map(s => s.trim().replace(/[.:]+$/, '')).filter(Boolean);
/* Own serial numbers for pieces that have none: CC + date + 5 random letters/digits (no confusing 0/O/1/I) */
const SER_CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function makeOwnSerials(n, existing) {
  const d = new Date(), pre = 'CC' + String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-';
  const have = new Set((existing || []).map(x => x.toUpperCase())), out = [];
  while (out.length < n) { let t = ''; for (let i = 0; i < 5; i++) t += SER_CH[Math.floor(Math.random() * SER_CH.length)]; const sn = pre + t; if (!have.has(sn)) { have.add(sn); out.push(sn); } }
  return out;
}
const purGone = new Set();
export const purf = { q: '', status: '', page: 1, sort: 'date' };

const canEditProd = () => isAdmin() || isAcct() || /nakul/i.test((S.user && S.user.name) || '');
function EditProd({ pid, name0, photos, onName }) {
  const [nm, setNm] = useState(name0);
  return <Stack gap={2}>
    <Stack direction="row" gap={1}><TextField fullWidth label="Product name" value={nm} onChange={e => setNm(e.target.value)} />
      <Button variant="contained" onClick={() => work(async () => { const r = await api('prod.rename', { productId: pid, name: nm }, { rid: rid() }); S.thumbs = {}; onName(r.name); toast('Name saved', 'ok'); })}>Save</Button></Stack>
    <PhotoWidget pid={pid} photos={photos} name={nm} />
  </Stack>;
}
async function openEditProd(l, setLines, direct) {
  const pr = await api('prod.get', { id: l.productId }, { loader: true });
  openDialog('Name / Photo', () => <EditProd pid={l.productId} name0={pr.Name} photos={pr.photos || []} onName={n => direct ? setLines(() => n) : setLines(ls => ls.map(x => x.productId === l.productId ? { ...x, name: n } : x))} />, { maxWidth: 'sm' });
}

let VMAP = null;
const vendCol = v => {
  v = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!VMAP) { try { VMAP = JSON.parse(localStorage.getItem('ccVendCols') || '{}'); } catch (e) { VMAP = {}; } }
  if (VMAP[v] === undefined) { VMAP[v] = Object.keys(VMAP).length; try { localStorage.setItem('ccVendCols', JSON.stringify(VMAP)); } catch (e) { } }
  const h = Math.round((VMAP[v] * 137.508 + 200) % 360);   // golden-angle steps: every vendor gets a different hue
  return ['hsl(' + h + ',85%,91%)', 'hsl(' + h + ',85%,84%)', 'hsl(' + h + ',75%,28%)'];
};
export default function Purchase({ params }) {
  if (params.new) return <PurchaseForm key={params.k || 'new'} params={params} />;
  return <PurchaseList />;
}
function PurchaseList() {
  const [f, set] = useFilter(purf);
  const [r] = useList('pur.list', f);
  const q = useDebounced(v => set('q', v));
  const a = isAdmin() || isAcct();
  return <Box>
    <PageHead title={LI('purchase')}>
      {isAdmin() && <PurImportButtons />}
      <Button variant="contained" startIcon={<AddIcon />} onClick={() => go('purchase', { new: 1 })}>{LT('newpurchase')}</Button>
    </PageHead>
    <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 2 }}>
      <TextField placeholder={`${LT('vendor')} / ${LT('billno')}`} defaultValue={f.q} onChange={e => q(e.target.value)} sx={{ flex: 1, minWidth: 200, bgcolor: '#fff' }} />
      <Select value={f.status} displayEmpty onChange={e => set('status', e.target.value)} sx={{ minWidth: 150, bgcolor: '#fff' }}><MenuItem value="">{LT('all')}</MenuItem>{['Ordered', 'Partial', 'Received'].map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}</Select>
      <SortBy v={f.sort} on={v => set('sort', v)} />
    </Stack>
    <DraftBar kind="pur" what="purchase" route="purchase" />
    <SerialHits q={f.q} />
    {!r ? <Skel /> : <><DataTable rows={r.rows.filter(x => !purGone.has(x.purchaseId))} rowSx={p => ({ bgcolor: vendCol(p.vendor)[0], '&:hover': { bgcolor: vendCol(p.vendor)[1] } })} empty="No purchases yet" onRow={p => openPurchase(p.purchaseId)} cols={[{ h: 'ID', k: p => p.purchaseId }, { h: LT('vendor'), k: p => <b style={{ color: vendCol(p.vendor)[2] }}>{p.vendor}</b> }, { h: LT('billno'), k: p => p.billNo }, { h: 'Vendor Bill Date', k: p => dtm(p.date), nw: true }, { h: 'Upload Date', k: p => dtm('', p.at), nw: true }, { h: 'Entry by', k: p => <Chip size="small" variant="outlined" label={p.by || '-'} /> }, { h: LT('qty'), k: p => `${p.qtyReceived}/${p.qtyOrdered}`, align: 'right' }].concat(a ? [{ h: LT('total'), k: p => p.billTotal ? <b>{inr(p.billTotal)}</b> : p.gstAuto ? <span title="Price + 18% GST (andaaz)">{inr(p.gstAuto)} <small style={{ color: '#b45309' }}>+18%</small></span> : inr(p.amount), align: 'right' }] : []).concat([{ h: LT('status'), k: p => <Pill s={p.status} /> }]).concat(a ? [{ h: '', k: p => <Button size="small" color="error" onClick={e => { e.stopPropagation(); delPurchase(p); }}>🗑 Delete</Button> }] : [])} />{a && (() => { const rs = r.rows.filter(x => !purGone.has(x.purchaseId)), t = rs.reduce((s2, x) => s2 + (+x.billTotal || +x.gstAuto || +x.amount || 0), 0); return <Paper variant="outlined" sx={{ mt: 1, p: 1.2, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, bgcolor: '#0b1f4b', color: '#fff' }}><span>Aa page na {rs.length} bill{r.total ? ' (kul ' + r.total + ' ma thi)' : ''}</span><b>Total: {inr(t)}</b></Paper>; })()}<Pager res={r} onPage={p => set('page', p)} /></>}
  </Box>;
}

/* ---------- new purchase ---------- */
function pickFiles(camera) {
  return new Promise(res => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*,application/pdf,.pdf';
    if (camera) i.setAttribute('capture', 'environment'); else i.multiple = true;
    i.onchange = () => res(Array.from(i.files || [])); i.click();
  });
}
export { pickFiles };
function readBillFile(f) {
  if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) return new Promise((resolve, reject) => {
    if (f.size > 5000000) return reject(new Error(f.name + ': PDF is bigger than 5 MB. Take a photo of the bill instead.'));
    const fr = new FileReader(); fr.onerror = () => reject(new Error('Could not read ' + f.name)); fr.onload = () => resolve(String(fr.result).replace(/^data:[^;]*;/, 'data:application/pdf;')); fr.readAsDataURL(f);
  });
  return shrinkImage(f, 1600, 0.8);
}
const CAT_GUESS = [[/monitor|led\b/i, 'Monitor'], [/\bssd\b/i, 'SSD'], [/\bram\b|ddr/i, 'RAM'], [/\bhdd\b|hard disk/i, 'HDD'], [/laptop|notebook/i, 'Laptop'], [/mouse/i, 'Mouse'], [/keyboard|\bkb\b/i, 'Keyboard'], [/printer|toner|cartridge/i, 'Printer'], [/cctv|dvr|nvr|camera/i, 'CCTV'], [/cable|lan|router|switch|wifi|wi-fi/i, 'Networking'], [/cabinet|desktop|\bpc\b/i, 'Desktop']];

function PurchaseForm({ params }) {
  const a = isAdmin() || isAcct();
  const PF = useRef(null);
  if (!PF.current) { const dr = startDraft('pur', params, params.serial || params.productId); PF.current = { dr, rid: (dr.v && dr.v.rid) || rid(), preSerial: params.serial || '' }; params.serial = ''; }
  const D0 = PF.current.dr.v || {};
  const [head, setHead] = useState({ vendor: '', billNo: '', note: '', gst: '', bt: '', vmob: '', pay: '', paid: '', ...(D0.head || {}), date: (D0.head && D0.head.date) || todayStr() });
  const [lines, setLines] = useState(D0.lines || []), [bills, setBills] = useState([]), [pending, setPending] = useState(D0.pending || []), [msg, setMsg] = useState(null);
  const [dup, setDup] = useState(null);
  /* half-made purchase: comes back as it was (bill photos are too big to keep, they are picked again) */
  const empty = !(lines.length || pending.length || head.vendor || head.billNo || head.bt || head.note);
  const draft = useDraft('pur', PF.current.dr, () => empty ? null : { rid: PF.current.rid, head: { ...head, date: head.date === todayStr() ? '' : head.date }, lines, pending, nb: Math.max(bills.length, D0.nb || 0) }, [head, lines, pending, bills.length], () => (head.vendor || 'Vendor vagar') + (head.billNo ? ' · ' + head.billNo : '') + ', ' + lines.length + ' product');
  useEffect(() => { window.ccDirty = !!(lines.length || head.billNo || head.vendor); }, [lines, head.billNo, head.vendor]);
  useEffect(() => () => { window.ccDirty = false; }, []);
  useEffect(() => { let on = true; const t = setTimeout(async () => { const d = await findDupBill(head.vendor, head.billNo); if (on) setDup(d); }, 500); return () => { on = false; clearTimeout(t); }; }, [head.billNo, head.vendor]);
  const linesRef = useRef(lines); linesRef.current = lines;
  /* vendor mobile auto-fill: remembers the last mobile used with this vendor (read-only lookup, nothing is changed) */
  const vmobRef = useRef(head.vmob); vmobRef.current = head.vmob;
  useEffect(() => {
    const v = String(head.vendor || '').trim().toUpperCase();
    if (v.length < 3 || head.vmob) return;
    let on = true;
    const t = setTimeout(async () => {
      try {
        let m = {}; try { m = JSON.parse(localStorage.getItem('ccVendMob') || '{}'); } catch (e) { }
        let n = m[v] || '';
        if (!n) {
          const r = await api('pur.list', { q: v, page: 1, size: 8 }, { loader: false });
          const hit = (r.rows || []).filter(x => String(x.vendor || '').trim().toUpperCase() === v);
          for (let i = 0; i < hit.length && !n; i++) {
            const d = await api('pur.get', { id: hit[i].purchaseId }, { loader: false });
            n = ((String((d && d.note) || (d && d.purchase && d.purchase.note) || '').match(/\[VMOB:\s*(\d+)\]/)) || [])[1] || '';
          }
          if (n) { m[v] = n; try { localStorage.setItem('ccVendMob', JSON.stringify(m)); } catch (e) { } }
        }
        if (on && n && !vmobRef.current) { setHead(h => (h.vmob ? h : { ...h, vmob: n })); toast('Vendor no mobile number bharayo: ' + n, 'ok'); }
      } catch (e) { }
    }, 700);
    return () => { on = false; clearTimeout(t); };
  }, [head.vendor]);
  const addLine = (p, item, ex0) => {
    const ex = linesRef.current.find(l => l.productId === p.ProductID);
    if (ex && p.TrackingType === 'SERIAL' && item) return toast('Scan the NEW serial number, not an item already in stock', 'bad');
    if (ex) return toast('Product already in list', '');
    const l = { productId: p.ProductID, name: p.Name, name0: p.Name, tr: p.TrackingType, qo: (ex0 && ex0.qty) || 1, qr: (ex0 && ex0.qty) || 1, price: (ex0 && ex0.price) || '', ser: (ex0 && ex0.ser && p.TrackingType !== 'QTY') ? ex0.ser : (PF.current.preSerial && p.TrackingType === 'SERIAL' ? PF.current.preSerial : '') }; PF.current.preSerial = '';
    setLines(x => x.concat([l]));
  };
  useEffect(() => { if (params.productId) { const id = params.productId; params.productId = ''; api('prod.get', { id }).then(p => addLine({ ProductID: p.ProductID, Name: p.Name, TrackingType: p.TrackingType, Category: p.Category })).catch(() => { }); } }, []);
  const updLine = (i, k, v) => setLines(ls => ls.map((l, j) => { if (j !== i) return l; const n = { ...l, [k]: v }; if (k === 'price') { n.rate = ''; n.disc = ''; } if (k === 'qo' && +n.qr > +n.qo) n.qr = n.qo; return n; }));
  // discount: Rate - Disc% = price per piece (only the final price is saved)
  const discLine = (i, k, v) => setLines(ls => ls.map((l, j) => { if (j !== i) return l; const n = { ...l, [k]: v }; const d = Math.min(100, Math.max(0, +n.disc || 0)); if (+n.rate > 0) n.price = String(Math.round(+n.rate * (100 - d) + Number.EPSILON) / 100); else if (k === 'rate') n.price = ''; return n; }));
  const scanBills = async files => {
    const room = 6 - bills.length; let bl = bills.slice();
    if (files.length > room) { toast('Maximum 6 bill files', 'bad'); files = files.slice(0, Math.max(room, 0)); }
    let add = 0, ok = 0, info = ''; const fail = [], h = { ...head }, nl = linesRef.current.slice(), np = pending.slice();
    for (let k = 0; k < files.length; k++) {
      const f = files[k];
      setMsg({ sev: 'info', t: `Reading bill ${k + 1} of ${files.length}... (10-20 seconds each)` });
      let url; try { url = await readBillFile(f); } catch (e) { fail.push(e.message); continue; }
      bl = bl.concat([{ name: f.name || ('bill ' + (bl.length + 1)), dataUrl: url, pdf: /^data:application\/pdf/.test(url) }]); setBills(bl);
      try {
        const r = await api('pur.scan', { dataUrl: url });
        ok++;
        if (r.vendor && !h.vendor) h.vendor = r.vendor;
        if (r.billNo && !h.billNo) h.billNo = r.billNo;
        if (r.date && ok === 1) h.date = r.date;
        r.lines.forEach(l => { if (nl.find(x => x.productId === l.productId)) return; nl.push({ productId: l.productId, name: l.name, name0: l.name, tr: l.tracking, qo: l.qty, qr: l.qty, price: l.price, ser: (l.serials || []).join('\n') }); add++; });
        r.pending.forEach(u => np.push(u));
        info = `Vendor: ${h.vendor || '?'} · Bill no: ${h.billNo || '?'}`;
      } catch (e) { fail.push((f.name || 'file') + ': ' + (e.message || 'could not read')); }
    }
    setHead(h); setLines(nl); setPending(np);
    setMsg({ sev: 'info', t: <><b>{ok} bill file(s) read.</b> {info} · {add} product(s) added.<br />Please CHECK name, qty and price of every line before Save.{fail.length > 0 && <><br /><span style={{ color: '#b91c1c' }}>{fail.map((x, i) => <span key={i}>{x}<br /></span>)}</span></>}{np.length > 0 && <><br /><b>{np.length} bill item(s) need your choice</b> (not found exactly in your product list) - see below.</>}</> });
  };
  const pushPending = (i, prod) => {
    const p = pending[i];
    if (linesRef.current.find(x => x.productId === prod.ProductID)) toast('Product already in list', '');
    else setLines(ls => ls.concat([{ productId: prod.ProductID, name: prod.Name, name0: prod.Name, tr: prod.TrackingType, qo: p.qty, qr: p.qty, price: p.price, ser: prod.TrackingType !== 'QTY' ? p.serials.join('\n') : '' }]));
    setPending(ps => ps.filter((x, j) => j !== i));
  };
  const newManual = () => {
    const cats = S.boot.categories, v = { n: '', c: cats.includes('Other') ? 'Other' : cats[0], t: trkByCat(cats.includes('Other') ? 'Other' : cats[0]) };
    openDialog('Navu product', () => <NewManualBody v={v} />, {
      maxWidth: 'sm', actions: close => <><Button color="inherit" onClick={close}>Cancel</Button><Button variant="contained" onClick={() => work(async () => {
        if (!String(v.n || '').trim()) return toast('Product nu naam lakho', 'bad');
        const r = await api('prod.quickadd', { name: v.n.trim(), category: v.c, trackingType: v.t }, { rid: rid() });
        if (v.file) { try { await uploadPhoto(r.id, v.file); } catch (e) { toast('Product banyu, photo save na thayo: ' + e.message, 'bad'); } }
        close(); const pr = await api('prod.get', { id: r.id }); if (v.gst) H('gst', v.gst); addLine(pr, null, { price: v.price, qty: v.qty }); toast('Product banyu ane list ma umeryu', 'ok');
      })}>Banavo & add karo</Button></>
    });
  };
  const newFromBill = i => {
    const p = pending[i], cats = S.boot.categories;
    let cat = (CAT_GUESS.find(g => g[0].test(p.text)) || [])[1]; if (!cats.includes(cat)) cat = cats.includes('Other') ? 'Other' : cats[0];
    const tr = p.serials.length ? 'SERIAL' : (['Monitor', 'Laptop', 'Desktop', 'Printer'].includes(cat) ? 'SERIAL' : (['SSD', 'RAM', 'HDD'].includes(cat) ? 'ITEMID' : 'QTY'));
    const v = { n: p.text, c: cat, t: tr };
    openDialog('New product from bill', () => <NewFromBill v={v} />, {
      maxWidth: 'sm', actions: close => <><Button color="inherit" onClick={close}>Cancel</Button><Button variant="contained" onClick={() => work(async () => {
        const r = await api('prod.save', { name: v.n, category: v.c, trackingType: v.t, reorderLevel: 0, sellPrice: 0, costPrice: p.price === '' ? undefined : p.price, description: 'Created from bill' });
        if (v.file) { try { await uploadPhoto(r.id, v.file); } catch (e) { toast('Product banyu, photo save na thayo: ' + e.message, 'bad'); } } close(); const pr = await api('prod.get', { id: r.id }); pushPending(i, pr); toast('Product created', 'ok');
      })}>Create & add</Button></>
    });
  };
  const save = () => work(async () => {
    const lack = lines.filter(l => l.tr === 'ITEMID' && +l.qr > 0 && splitSerials(l.ser).length !== +l.qr);
    if (lack.length) {
      const msg = lack.map(l => (l.name || l.name0 || 'Product') + ': ' + splitSerials(l.ser).length + ' / ' + l.qr + ' serial').join(', ');
      if (!isAdmin()) throw new Error('Serial puri nakho (jetli quantity etla serial scan karo): ' + msg + '. Serial na hoy to Admin ne kaho.');
      if (!(await confirmBox('Aa product ma serial puri nathi (' + msg + '). Admin tarike serial vagar save karvu che? ERP potanu Item ID banavse.'))) return;
    }
    /* Tabakko 3: same vendor bill twice = blocked; bill total must match the lines */
    { const dd = dup || await findDupBill(head.vendor, head.billNo); if (dd) throw new Error(dupText(dd)); }
    { const bt = +head.bt || 0, sum = lines.reduce((x, l) => x + (+l.qr || +l.qo || 0) * (+l.price || 0), 0), ex = head.gst === 'extra' ? sum * 1.18 : sum;
      if (bt > 0 && Math.abs(ex - bt) > Math.max(5, bt * 0.005)) {
        const msg = 'Bill total ₹' + Math.round(bt) + ' ane list no total ₹' + Math.round(ex) + ' mel khata nathi (farak ₹' + Math.round(Math.abs(ex - bt)) + '). Bhav / qty / GST pharithi check karo.';
        if (!isAdmin()) throw new Error(msg);
        if (!(await confirmBox(msg + ' Chhata save karvu che?'))) return;
      } }
    /* 29 Dec: price per piece much higher than this product's last purchase (e.g. bill total typed as piece price: B250G 11,250 instead of 3,750) -> ask */
    { const big = []; for (const l of lines) { const pr = +l.price || 0, q = +l.qr || +l.qo || 0; if (!l.productId || pr <= 0) continue; let last = null; try { const r = await supaSelect('erp_purchase_items', { select: 'purchaseprice', filter: { productid: 'eq.' + l.productId, purchaseprice: 'gt.1' }, order: '_row.desc', limit: 1 }); last = r.rows[0] ? +r.rows[0].purchaseprice : null; } catch (e) { } if (last && pr >= last * 2) big.push((l.name || l.name0 || 'Product') + ': ₹' + Math.round(pr) + ' dar piece, chhelli kharidi ₹' + Math.round(last) + (q > 1 && Math.abs(pr / q - last) <= last * 0.25 ? ' (aa ' + q + ' nang nu total laage chhe)' : '')); }
      if (big.length && !(await confirmBox('Bhav ma moto farak: ' + big.join(' | ') + '. Piece ni kimmat barabar chhe? Total lakhyu hoy to pachha jai ne dar piece ni kimmat lakho.'))) return; }
    const body = { vendor: head.vendor, billNo: head.billNo, date: head.date, note: [head.note, head.gst ? '[GST: price ma ' + head.gst + ']' : '', +head.bt > 0 ? '[BILLTOTAL: ' + (+head.bt) + ']' : '', String(head.vmob || '').replace(/\D/g, '').length >= 10 ? '[VMOB: ' + String(head.vmob).replace(/\D/g, '').slice(-10) + ']' : '', head.pay ? '[PAY: ' + head.pay + (head.pay !== 'Baki' && +head.paid > 0 ? ' ' + (+head.paid) : '') + ']' : ''].filter(Boolean).join(' '), bills: bills.map(b => ({ dataUrl: b.dataUrl })), lines: lines.map(l => ({ productId: l.productId, qtyOrdered: +l.qo, qtyReceived: +l.qr, price: +l.price, serials: splitSerials(l.ser) })) };
    for (const l of lines) if (l.name0 && String(l.name || '').trim().length >= 3 && String(l.name).trim() !== l.name0) { try { await api('prod.rename', { productId: l.productId, name: String(l.name).trim() }, { rid: rid(), offq: true }); S.thumbs = {}; } catch (e) { } }
    const r = await api('pur.create', body, { rid: PF.current.rid, offq: true });
    PF.current.rid = rid(); draft.finish();
    try { const vm = String(head.vmob || '').replace(/\D/g, '').slice(-10), vk = String(head.vendor || '').trim().toUpperCase(); if (vm.length === 10 && vk) { const m = JSON.parse(localStorage.getItem('ccVendMob') || '{}'); m[vk] = vm; localStorage.setItem('ccVendMob', JSON.stringify(m)); } } catch (e) { }
    if (r.offline) { toast('📴 Internet nathi. Purchase aa PC par save thayu (' + r.purchaseId + '). Internet aave tyare ERP ma chadhse. Tya sudhi stock ma nahi dekhay, ane Item ID/sticker pachhi male.', 'ok'); go('purchase'); return; }
    openDialog('✓ ' + LT('newpurchase') + ' ' + r.purchaseId, () => <><Alert severity="info">Status: <Pill s={r.status} /> · {r.items.length} item(s) registered</Alert>{r.items.length > 0 && <DataTable rows={r.items} cols={[{ h: LT('itemid'), k: i => i.itemId }, { h: LT('serialno'), k: i => i.serial || '-' }, { h: LT('products'), k: i => i.productName }]} />}</>, {
      maxWidth: 'sm', sticky: true, onClose: () => go('purchase'), actions: close => <>{r.items.length > 0 && <Button variant="contained" startIcon={<PrintIcon />} onClick={() => { close(); setTimeout(() => work(() => printItemsNow(r.items.map(i => i.itemId))), 0); }}>{LT('printsticker')}</Button>}<Button onClick={close}>OK</Button></>
    });
  });
  const tot = a ? 'Total received: ' + inr(lines.reduce((s, l) => s + (+l.qr || 0) * (+l.price || 0), 0)) : 'Total pieces received: ' + lines.reduce((s, l) => s + (+l.qr || 0), 0);
  const H = (k, v) => setHead(h => ({ ...h, [k]: v }));
  return <Box>
    <PageHead title={LI('newpurchase')}><Button variant="outlined" onClick={() => cancelDraft(draft, empty, 'purchase', 'purchase')}>{LT('cancel')}</Button></PageHead>
    <DraftNote dr={PF.current.dr} what="purchase" route="purchase" extra={D0.nb ? 'Bill no photo / PDF farithi pasand karo, te sachvato nathi.' : ''} />
    <Card><CardContent><Stack gap={2}>
      <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}><VendorBox value={head.vendor} onChange={v => H('vendor', v)} /><TextField fullWidth label={LT('billno') + ' *'} value={head.billNo} onChange={e => H('billNo', e.target.value)} /><TextField fullWidth type="date" label={LT('date')} InputLabelProps={{ shrink: true }} value={head.date} onChange={e => H('date', e.target.value)} /></Stack>
      <TextField fullWidth label="Vendor mobile number (marji)" type="tel" inputProps={{ maxLength: 12, inputMode: 'numeric' }} value={head.vmob} onChange={e => H('vmob', e.target.value.replace(/[^\d]/g, ''))} sx={{ mt: 2 }} />
      <Typography variant="subtitle2">Bill - photo or PDF (you can choose many together)</Typography>
      <Stack direction="row" gap={1} flexWrap="wrap">
        <Button variant="contained" size="large" startIcon={<ImageIcon />} onClick={async () => { const fs = await pickFiles(false); if (fs.length) work(() => scanBills(fs)); }}>Choose bill files (photo / PDF) - auto fill</Button>
        <Button variant="outlined" startIcon={<CameraAltIcon />} onClick={async () => { const fs = await pickFiles(true); if (fs.length) work(() => scanBills(fs)); }}>Camera</Button>
      </Stack>
      <Stack direction="row" gap={1} flexWrap="wrap">{bills.map((b, i) => <Chip key={i} label={(b.pdf ? '📄 ' : '🖼️ ') + b.name} onDelete={() => setBills(bills.filter((x, j) => j !== i))} />)}</Stack>
      {dup && <Alert severity="error" sx={{ fontWeight: 700 }}>{dupText(dup)}</Alert>}
      {msg && <Alert severity={msg.sev}>{msg.t}</Alert>}
      {pending.map((p, i) => <PendingCard key={i} p={p} onUse={async pid => { if (!pid) return toast('Choose a product from the list first', 'bad'); try { const pr = await api('prod.get', { id: pid }, { loader: true }); pushPending(i, pr); } catch (e) { toast(e.message, 'bad'); } }} onNew={() => newFromBill(i)} onSkip={() => setPending(ps => ps.filter((x, j) => j !== i))} />)}
      {!a && <Typography variant="caption" color="text.secondary">Bill is private. Only Admin can open it.</Typography>}
    </Stack></CardContent></Card>
    <Card sx={{ mt: 2 }}><CardContent>
      <Typography variant="h6" fontWeight={800} sx={{ mb: 1 }}>{LT('products')}</Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} alignItems={{ sm: 'center' }}><ProductPicker placeholder="Search product or scan barcode to add" onPick={addLine} /><Button variant="contained" color="secondary" onClick={() => openMultiPick(linesRef.current.map(l => l.productId), sel => sel.forEach(x => addLine(x.p, null, { qty: x.qty, price: x.price, ser: x.ser })))}>☑ Ghana product ek sathe</Button>{canEditProd() && <Button variant="outlined" onClick={() => newManual()}>➕ Navu product (photo sathe)</Button>}</Stack>
      <Box sx={{ mt: 2 }}>{lines.length ? lines.map((l, i) => <Paper key={l.productId} variant="outlined" sx={{ p: 1.5, mb: 1.2 }}>
        <Stack direction="row" gap={1.5} alignItems="center"><Thumb id={l.productId} /><Box sx={{ flex: 1 }}><b>{l.name}</b><br /><Chip size="small" label={lineTrkNote(l.tr)} /></Box>{canEditProd() && <Button size="small" onClick={() => work(() => openEditProd(l, setLines))}>✏️ Name / Photo</Button>}<IconButton color="error" onClick={() => setLines(ls => ls.filter((x, j) => j !== i))}><CloseIcon /></IconButton></Stack>
        <TextField fullWidth sx={{ mt: 1.5 }} label="Product nu naam" value={l.name || ''} onChange={e => updLine(i, 'name', e.target.value)} />
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} sx={{ mt: 1.5 }}>
          <TextField fullWidth type="number" label="Qty ordered" inputProps={{ min: 1 }} value={l.qo} onChange={e => updLine(i, 'qo', e.target.value)} />
          <TextField fullWidth type="number" label="Qty received now" inputProps={{ min: 0 }} value={l.qr} onChange={e => updLine(i, 'qr', e.target.value)} />
          <TextField fullWidth type="number" label={LT('price') + ' ₹ (per piece) *'} inputProps={{ min: 0, step: 0.01, inputMode: 'decimal' }} value={l.price} onChange={e => updLine(i, 'price', e.target.value)} />
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} sx={{ mt: 1.5 }} alignItems={{ sm: 'center' }}>
          <TextField fullWidth type="number" label="Rate ₹ (discount pehla)" inputProps={{ min: 0, step: 0.01, inputMode: 'decimal' }} value={l.rate || ''} onChange={e => discLine(i, 'rate', e.target.value)} />
          <TextField fullWidth type="number" label="Discount %" inputProps={{ min: 0, max: 100, step: 0.01, inputMode: 'decimal' }} value={l.disc || ''} onChange={e => discLine(i, 'disc', e.target.value)} />
          <Typography variant="body2" sx={{ width: '100%' }}>{+l.price > 0 ? lineSum(l, head.gst) : ''}</Typography>
        </Stack>
        {l.tr === 'QTY' && <Button size="small" variant="outlined" sx={{ mt: 1.5 }} onClick={() => work(async () => {
          await api('stock.trkitem', { productId: l.productId }, { rid: rid() });
          setLines(ls => ls.map((x, j) => j === i ? { ...x, tr: 'ITEMID', ser: makeOwnSerials(+x.qr || 1, []).join('\n') } : x)); toast('Have darek piece ne potano serial malse.', 'ok');
        })}>🔢 Darek piece ne serial apo</Button>}
        {l.tr === 'QTY' && <TextField fullWidth multiline minRows={2} sx={{ mt: 1.5 }} label="Serial numbers (darek piece no alag, one per line)" placeholder="Serial lakho ane bahar click karo. Product darek piece ne serial vadu thai jashe." helperText="Serial lakhi ne bahar click karo. Tamara serial jem lakhya tem j aa bill ma save thase." value={l.ser || ''} onChange={e => updLine(i, 'ser', e.target.value.toUpperCase())} onBlur={async () => { if (!splitSerials(l.ser).length || l.trkAsked) return; updLine(i, 'trkAsked', true); /* 30 Dec (owner): typed serials stay exactly as typed; ask only when old stock pieces will get an ERP number */ const nSer = splitSerials(l.ser).length; let oldN = 0; try { const sc = await api('scan', { code: l.productId }, { loader: false }); oldN = Math.max(0, Math.floor(+((sc && sc.product && sc.product.stock && sc.product.stock.available) || 0))); } catch (e) { oldN = -1; } if (oldN !== 0 && !(await confirmBox('Tamara ' + nSer + ' serial aa bill ma jem lakhya tem j save thase.\n\n' + (oldN > 0 ? 'Stock ma pehla na ' + oldN + ' piece (serial vagar) ne ERP potano number aapshe.' : 'Stock ma pehla na piece hoy to temne ERP potano number aapshe.') + ' Haa?'))) { toast('Product jem chhe tem rahyu (Quantity only)', 'ok'); updLine(i, 'trkAsked', false); return; } work(async () => {
          await api('stock.trkitem', { productId: l.productId }, { rid: rid() });
          setLines(ls => ls.map((x, j) => j === i ? { ...x, tr: 'ITEMID', qr: Math.max(+x.qr || 0, splitSerials(x.ser).length), qo: Math.max(+x.qo || 0, splitSerials(x.ser).length) } : x)); toast('Thai gayu. Tamara serial jem lakhya tem j save thase.', 'ok');
        }); }} />}
        {l.tr !== 'QTY' && <Box sx={{ mt: 1.5 }}>
          <TextField fullWidth multiline minRows={2} label={<>{l.tr === 'SERIAL' ? 'Serial numbers (one per line)' : 'Manufacturer serials (optional, one per line)'} — {splitSerials(l.ser).length} / {l.qr}</>} placeholder="Scan or type one serial per line" value={l.ser} onChange={e => updLine(i, 'ser', e.target.value)} />
          <Button size="small" variant="outlined" sx={{ mt: .5, mr: 1 }} onClick={() => { const have = splitSerials(l.ser), need = Math.max(0, (+l.qr || 0) - have.length); if (!need) return toast('Serial pehla thi puri chhe.', 'ok'); updLine(i, 'ser', have.concat(makeOwnSerials(need, have)).join('\n')); toast(need + ' serial banavya. Save pachhi sticker print karo.', 'ok'); }}>🔢 Serial banavo</Button>
          <Button size="small" startIcon={<QrCodeScannerIcon />} sx={{ mt: .5 }} onClick={() => openScanner(code => setLines(ls => ls.map((x, j) => j === i ? { ...x, ser: (x.ser ? x.ser.trim() + '\n' : '') + code } : x)), LT('scanserial'))}>{LT('scan')}</Button>
        </Box>}
      </Paper>) : <Empty>Search or scan a product to add it</Empty>}</Box>
    </CardContent></Card>
    <Card sx={{ mt: 2 }}><CardContent><Stack gap={2}>
      <TextField select label="Price ma GST included che?" value={head.gst} onChange={e => H('gst', e.target.value)}><MenuItem value="">- pasand karo -</MenuItem><MenuItem value="included">Yes - GST included</MenuItem><MenuItem value="extra">No - GST alag (extra)</MenuItem><MenuItem value="without">Without GST (GST vagar nu bill)</MenuItem></TextField>
      <TextField label={head.gst === 'without' ? 'Bill no total (GST vagar) ₹' : 'Bill no total (GST sathe) ₹'} value={head.bt} onChange={e => H('bt', e.target.value.replace(/[^0-9.]/g, ''))} inputProps={{ inputMode: 'decimal' }} helperText="Vendor bill ma chhelle je total chhe te (list ma Total ma dekhase)" />
      <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}><TextField select fullWidth label="Payment (vendor ne)" value={head.pay} onChange={e => H('pay', e.target.value)} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}><option value="">— pasand karo —</option><option value="Baki">Baki (haju aapvana)</option><option value="Cash">Cash aapyu</option><option value="UPI">UPI / Bank aapyu</option></TextField>{head.pay && head.pay !== 'Baki' && <TextField fullWidth type="number" label="Ketla ₹ aapya" value={head.paid} onChange={e => H('paid', e.target.value)} />}</Stack>
      <TextField label="Note" value={head.note} onChange={e => H('note', e.target.value)} />
      {!a && <Alert severity="info">🔒 You type the purchase price once. After saving, only Admin can see it.</Alert>}
      <Box sx={{ position: 'sticky', bottom: 0, zIndex: 20, bgcolor: lines.length ? '#fff7ed' : 'transparent', border: lines.length ? '2px solid #f97316' : 'none', borderRadius: 2, p: lines.length ? 1.5 : 0, boxShadow: lines.length ? 6 : 0 }}>
        {lines.length > 0 && <Typography sx={{ fontWeight: 800, color: '#c2410c', mb: .5 }}>⚠ Haju SAVE nathi thayu! Niche green Save dabavo, to j purchase list ma aavse.</Typography>}
        <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}><b>{tot}</b><Button variant="contained" color="success" size="large" sx={{ fontSize: 18, px: 5, py: 1.3, fontWeight: 800 }} startIcon={<SaveIcon />} onClick={save}>{LT('save')}</Button></Stack>
      </Box>
    </Stack></CardContent></Card>
  </Box>;
}
function PendingCard({ p, onUse, onNew, onSkip }) {
  const [sel, setSel] = useState('');
  return <Paper variant="outlined" sx={{ p: 1.5, border: '2px solid #f59e0b' }}>
    <div><b>Bill says:</b> {p.text}</div><small>Qty {p.qty}{p.price !== '' ? ' · Price ₹' + p.price + ' per piece' : ''}{p.serials.length ? ' · Serial: ' + p.serials.join(', ') : ''}</small>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} sx={{ mt: 1 }} alignItems={{ sm: 'center' }}>
      <TextField select fullWidth label="Same as which product in your list?" value={sel} onChange={e => setSel(e.target.value)}><MenuItem value="">- choose -</MenuItem>{p.cands.map(c => <MenuItem key={c.productId} value={c.productId}>{c.name}</MenuItem>)}</TextField>
      <Button variant="contained" onClick={() => onUse(sel)} sx={{ whiteSpace: 'nowrap' }}>Use this product</Button><Button variant="outlined" onClick={onNew} sx={{ whiteSpace: 'nowrap' }}>Create new product</Button><Button onClick={onSkip}>Skip</Button>
    </Stack>
    <Typography variant="caption" color="text.secondary">Not in the list? Search the product in the search box below, or press Create new product.</Typography>
  </Paper>;
}
function NewManualBody({ v }) {
  const [, setN] = useState(0);
  return <><NewFromBill v={v} /><Stack direction="row" gap={2} sx={{ mt: 2 }}>
    <TextField fullWidth type="number" label="Purchase price (kharid bhav)" value={v.price} onChange={e => { v.price = e.target.value; setN(n => n + 1); }} />
    <TextField fullWidth type="number" label="Qty" inputProps={{ min: 1 }} value={v.qty} onChange={e => { v.qty = e.target.value; setN(n => n + 1); }} /></Stack>
    <TextField select fullWidth sx={{ mt: 2 }} label="Price ma GST included che?" value={v.gst || ''} onChange={e => { v.gst = e.target.value; setN(n => n + 1); }}><MenuItem value="">- pasand karo -</MenuItem><MenuItem value="included">Yes - GST included</MenuItem><MenuItem value="extra">No - GST alag (extra)</MenuItem><MenuItem value="without">Without GST (GST vagar nu bill)</MenuItem></TextField></>;
}
function NewFromBill({ v }) {
  const [, setN] = useState(0); const set = (k, x) => { v[k] = x; setN(n => n + 1); };
  return <Stack gap={2} sx={{ pt: 1 }}><TextField label="Name *" value={v.n} onChange={e => set('n', e.target.value)} />
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}><TextField select fullWidth label="Category" value={v.c} onChange={e => { set('c', e.target.value); if (!v._tt) set('t', trkByCat(e.target.value)); }}>{S.boot.categories.map(c => <MenuItem key={c} value={c}>{c}</MenuItem>)}</TextField>
      <TextField select fullWidth label="Tracking" value={v.t} onChange={e => { v._tt = 1; set('t', e.target.value); }}><MenuItem value="SERIAL">Manufacturer serial number</MenuItem><MenuItem value="ITEMID">Internal Item ID</MenuItem><MenuItem value="QTY">Quantity only</MenuItem></TextField></Stack>
    <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap"><Button variant="outlined" startIcon={<CameraAltIcon />} onClick={async () => { const f = await pickFile(true); if (f) set('file', f); }}>Camera</Button><Button variant="outlined" startIcon={<ImageIcon />} onClick={async () => { const f = await pickFile(false); if (f) set('file', f); }}>Gallery</Button><Button variant="outlined" href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(v.n || '')}`} target="ccgimg" rel="noopener">🔍 Google</Button><Button variant="outlined" onClick={async () => { try { for (const it of await navigator.clipboard.read()) { const ty = it.types.find(x => /^image\//.test(x)); if (ty) return set('file', new File([await it.getType(ty)], 'p.png', { type: ty })); } toast('Copy karelu photo nathi. Google ma photo par right-click → Copy image.', 'bad'); } catch (e) { toast('Niche na dotted box ma click kari Ctrl+V karo', 'bad'); } }}>📋 Paste</Button>
      {v.file && <><img src={URL.createObjectURL(v.file)} alt="" style={{ height: 56, borderRadius: 8, border: '1px solid #e5e7eb' }} /> <small>✓ Photo taiyar</small></>}</Stack>
    <div contentEditable suppressContentEditableWarning tabIndex={0} onInput={e => { e.currentTarget.innerText = ''; }} onPaste={ev => { const it = [...((ev.clipboardData || {}).items || [])].find(x => /^image\//.test(x.type)); if (it) { ev.preventDefault(); set('file', it.getAsFile()); } }} style={{ border: '2px dashed #f59e0b', borderRadius: 8, padding: 10, textAlign: 'center', fontSize: 13, color: '#92400e', outline: 'none' }}>📋 Ahi click karo, pachi Ctrl+V dabavo - Google no Copy karelo photo aavi jase</div></Stack>;
}

/* ---------- open purchase: details, view bill, receive remaining goods ---------- */
async function delPurchase(p, after) {
  if (!(await confirmBox(p.purchaseId + ' (' + p.vendor + ' / ' + p.billNo + ') DELETE karvu? Aa bill no stock pachho ghatshe. Jo maal vechai gayo hase to delete nahi thay.'))) return;
  work(async () => { await api('pur.delete', { id: p.purchaseId }, { rid: rid() }); toast('Purchase delete thayu', 'ok'); purGone.add(p.purchaseId); if (after) after(); if (S.route === 'purchase') refresh(); });
}
function editPurchase(p, closeParent) {
  const gm = String(p.note || '').match(/\[GST:[^\]]*(included|extra|alag|without)[^\]]*\]/i);
  const v = { vendor: p.vendor, billNo: p.billNo, date: String(p.date || '').slice(0, 10), note: String(p.note || '').replace(/\[GST:[^\]]*\]/g, '').replace(/\[BILLTOTAL:[^\]]*\]/g, '').replace(/\[VMOB:[^\]]*\]/g, '').replace(/\[PAY:[^\]]*\]/g, '').trim(), payTag: (String(p.note || '').match(/\[PAY:[^\]]*\]/) || [''])[0], vmob: (String(p.note || '').match(/\[VMOB:\s*(\d+)\]/) || [])[1] || '', gst: gm ? (/included/i.test(gm[0]) ? 'included' : /without/i.test(gm[0]) ? 'without' : 'extra') : '', bt: (String(p.note || '').match(/\[BILLTOTAL:\s*([0-9.]+)\]/) || [])[1] || '', bills: [], ln: p.lines.map(l => ({ lineId: l.lineId, pid: l.productId, name: l.name, name0: l.name, price: '', p0: l.price, qr: l.qtyReceived, qo: l.qtyOrdered, tr: l.tracking })), add: [] };
  const adm = isAdmin() || isAcct(), isAd = isAdmin();
  /* serials saved earlier in the Note as [SERIAL name: a, b, c] -> back into the boxes (and out of the Note text, Save writes them again) */
  v.note = v.note.replace(/\s*\[SERIAL ([^:\]]*):\s*([^\]]*)\]/g, (m0, nm, sr) => { const l = v.ln.find(q => q.tr === 'QTY' && !q.ser0 && String(q.name0 || '').slice(0, 28) === nm.trim()); if (!l) return m0; l.ser0 = l.serOld = sr.split(/[\s,;]+/).filter(Boolean).join(', ').toUpperCase(); return ''; }).trim();
  /* mail/PDF import: the bill's serials were read at import time but Quantity-only products do not keep them. Show them here (read only, nothing saved until he presses Save). */
  const im = isAdmin() && String(p.note || '').match(/Imported\s+(CC-PIM-\d+)/);
  if (im) api('purimp.get', { id: im[1] }, { loader: false }).then(x => { const src = (x.lines || []).filter(q => String(q.serial || '').trim()), used = {}; v.ln.forEach(l => { if (l.tr !== 'QTY' || String(l.ser0 || '').trim()) return; const k = src.findIndex((q, j) => !used[j] && q.productId === l.pid); if (k < 0) return; used[k] = 1; l.ser0 = String(src[k].serial).split(/[\s,;]+/).filter(Boolean).join(', ').toUpperCase(); }); if (v._re) v._re(); }).catch(() => { });
  const pickAdd = pr => { const all = v.ln.map(l => l.pid).concat(v.add.map(x => x.p.ProductID)); if (all.includes(pr.ProductID)) return toast('Product already in list', ''); v.add.push({ p: pr, qty: 1, price: '', ser: '' }); };
  const Body = () => { const [, setN] = useState(0); const re = () => setN(n => n + 1); v._re = re; const set = (k, x) => { v[k] = x; re(); }; const setL = (i, k, x) => { v.ln[i][k] = x; re(); };
    const addBills = async fs => { for (const f of fs) { if (p.hasBill ? false : false) break; try { const url = await readBillFile(f); v.bills.push({ name: f.name || 'bill', dataUrl: url, pdf: /^data:application\/pdf/.test(url) }); } catch (e) { toast(e.message, 'bad'); } } re(); };
    const tot = adm ? 'Naya product total: ' + inr(v.add.reduce((s2, x) => s2 + (+x.qty || 0) * (+x.price || 0), 0)) : 'Naya product: ' + v.add.length;
    return <Stack gap={2} sx={{ pt: 1 }}>
      <Card variant="outlined"><CardContent><Stack gap={2}>
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}><TextField fullWidth label="Vendor *" value={v.vendor} onChange={e => set('vendor', e.target.value)} /><TextField fullWidth label="Bill No. *" value={v.billNo} onChange={e => set('billNo', e.target.value)} /><TextField fullWidth type="date" label="Date" InputLabelProps={{ shrink: true }} value={v.date} onChange={e => set('date', e.target.value)} /></Stack>
        <TextField fullWidth label="Vendor mobile number (marji)" type="tel" inputProps={{ maxLength: 12 }} value={v.vmob || ''} onChange={e => set('vmob', e.target.value.replace(/[^\d]/g, ''))} />
        <Typography variant="subtitle2">Bill - photo or PDF (junu bill rahese, navu add thase)</Typography>
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button variant="contained" startIcon={<ImageIcon />} onClick={async () => { const fs = await pickFiles(false); if (fs.length) work(() => addBills(fs)); }}>Choose bill files (photo / PDF)</Button>
          <Button variant="outlined" startIcon={<CameraAltIcon />} onClick={async () => { const fs = await pickFiles(true); if (fs.length) work(() => addBills(fs)); }}>Camera</Button>
          {adm && p.hasBill && <Button variant="outlined" color="inherit" onClick={() => viewBill(p.purchaseId)}>👁 Junu bill jovo</Button>}
        </Stack>
        <Stack direction="row" gap={1} flexWrap="wrap">{v.bills.map((b, i) => <Chip key={i} label={(b.pdf ? '📄 ' : '🖼️ ') + b.name} onDelete={() => { v.bills.splice(i, 1); re(); }} />)}</Stack>
      </Stack></CardContent></Card>
      <Card variant="outlined"><CardContent>
        <Typography variant="h6" fontWeight={800} sx={{ mb: 1 }}>Products</Typography>
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} alignItems={{ sm: 'center' }}><ProductPicker placeholder="Search product or scan barcode to add" onPick={pr => { pickAdd(pr); re(); }} />
          <Button variant="contained" color="secondary" onClick={() => openMultiPick(v.ln.map(l => l.pid).concat(v.add.map(x => x.p.ProductID)), sel => { sel.forEach(x => v.add.push({ p: x.p, qty: x.qty, price: x.price, ser: x.ser || '' })); re(); })}>☑ Ghana product ek sathe</Button></Stack>
        <Box sx={{ mt: 2 }}>
          {v.ln.map((l, i) => <Paper key={l.lineId} variant="outlined" sx={{ p: 1.5, mb: 1.2 }}>
            <Stack direction="row" gap={1.5} alignItems="center"><Thumb id={l.pid} /><Box sx={{ flex: 1 }}><b>{l.name0}</b><br /><Chip size="small" label={lineTrkNote(l.tr)} /></Box>{l.tr === 'QTY' && !(p.items || []).some(it => it.productId === l.pid) && <Button size="small" variant="contained" color="warning" onClick={() => serializeLine(l.pid, l.name0, () => { })}>🔢 Serial + Sticker banavo</Button>}{l.tr === 'QTY' && !(p.items || []).some(it => it.productId === l.pid) && <Button size="small" variant="contained" color="success" onClick={() => billSerials(l.pid, l.name0, () => { })}>✍️ Bill na serial nakho</Button>}<Button size="small" variant="outlined" onClick={() => work(() => openEditProd({ productId: l.pid }, fn => { l.name = fn(l.name); l.name0 = l.name; re(); }, true))}>📷 Photo / 🔍 Google</Button></Stack>
            <TextField fullWidth sx={{ mt: 1.5 }} label="Product nu naam" value={l.name} onChange={e => setL(i, 'name', e.target.value)} />
            {l.tr === 'QTY' && !(p.items || []).some(it => it.productId === l.pid) && (() => { const arr = String(l.ser0 || '').split(/\s*,\s*/), n = Math.max(+l.qr || 1, arr.length); return <Box sx={{ mt: 1.5 }}>{Array.from({ length: n }, (_, k) => <TextField key={k} fullWidth size="small" sx={{ mb: 1 }} label={'Serial ' + (k + 1) + ' / ' + n} value={arr[k] || ''} onChange={e => { const a2 = Array.from({ length: n }, (_, q) => arr[q] || ''); a2[k] = e.target.value.replace(/,/g, ' ').trim().toUpperCase(); setL(i, 'ser0', a2.filter(Boolean).join(', ')); }} />)}<Typography variant="caption" color="text.secondary">Aa serial aa bill ma sachvase. Piece vechai gayo hoy to Sales bill ma pan jase. Stock ma ferfar nahi thay.</Typography></Box>; })()}
            {(() => { const sr = (p.items || []).filter(it => it.productId === l.pid); return sr.length ? <Typography variant="caption" sx={{ display: 'block', mt: 1, fontWeight: 700 }}>Serial: {sr.map((it, k) => <span key={it.itemId}>{k ? ' · ' : ''}{it.serial ? it.serial : <span title={it.itemId} style={{ color: '#94a3b8', fontWeight: 600 }}>serial nathi</span>}{isAdmin() && <IconButton size="small" title="Serial badlo (Admin)" onClick={async () => { const ns = await promptBox('Serial badlo (Admin)', 'Navo serial number', it.serial || ''); if (!ns || !ns.trim()) return; try { const r = await api('serial.edit', { itemId: it.itemId, serial: ns.trim() }, { rid: rid(), loader: true, offq: true }); if (r.offline) { toast('📴 Internet nathi. Serial badlav aa PC par save thayo, internet aave tyare ERP ma chadhse.', 'ok'); return; } it.serial = r.serial; toast('Serial badlayo: ' + r.serial, 'ok'); re(); } catch (e) { toast(e.message, 'bad'); } }}>✏️</IconButton>}{isAdmin() && it.serial && <IconButton size="small" color="error" title="Serial delete (Admin)" onClick={async () => { if (!(await confirmBox('Serial delete karvo? ' + it.serial + '\n\nPiece, ItemID ane stock same rahese. Juno serial audit log ma safe rahese.'))) return; try { await api('serial.clear', { itemId: it.itemId }, { rid: rid(), loader: true }); it.serial = ''; toast('Serial delete thayo ✓', 'ok'); re(); } catch (e) { toast(e.message, 'bad'); } }}>✕</IconButton>}</span>)}</Typography> : null; })()}
            <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} sx={{ mt: 1.5 }}>
              <TextField fullWidth disabled label="Qty ordered" value={l.qo} /><TextField fullWidth disabled label="Qty received now" value={l.qr} />
              <TextField fullWidth type="number" label={adm ? 'NAVO Price ₹ (hal: ' + l.p0 + ') — badalvo hoy to lakho' : 'Navo price ₹ (khali = badlavu nahi)'} inputProps={{ min: 0, step: 0.01, inputMode: 'decimal' }} value={l.price} onChange={e => setL(i, 'price', e.target.value)} /></Stack>
          </Paper>)}
          {v.add.map((x, i) => <Paper key={x.p.ProductID} variant="outlined" sx={{ p: 1.5, mb: 1.2, borderColor: '#16a34a' }}>
            <Stack direction="row" gap={1.5} alignItems="center"><Thumb id={x.p.ProductID} /><Box sx={{ flex: 1 }}><b>{x.p.Name}</b><br /><Chip size="small" color="success" label={'NAVU · ' + lineTrkNote(x.p.TrackingType)} /></Box><Button size="small" variant="outlined" onClick={() => work(() => openEditProd({ productId: x.p.ProductID }, () => { }, true))}>📷 Photo / 🔍 Google</Button><IconButton color="error" onClick={() => { v.add.splice(i, 1); re(); }}><CloseIcon /></IconButton></Stack>
            <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} sx={{ mt: 1.5 }}>
              <TextField fullWidth type="number" label="Qty (received)" inputProps={{ min: 1 }} value={x.qty} onChange={e => { x.qty = Math.max(1, +e.target.value || 1); re(); }} />
              <TextField fullWidth type="number" label="Price ₹ (per piece) *" inputProps={{ min: 0, step: 0.01, inputMode: 'decimal' }} value={x.price} onChange={e => { x.price = e.target.value; re(); }} /></Stack>
            {x.p.TrackingType !== 'QTY' && <TextField fullWidth multiline minRows={2} sx={{ mt: 1.5 }} label={x.p.TrackingType === 'SERIAL' ? 'Serial numbers (one per line) — ' + splitSerials(x.ser).length + ' / ' + x.qty : 'Manufacturer serials (optional, one per line)'} value={x.ser} onChange={e => { x.ser = e.target.value; re(); }} />}
          </Paper>)}
        </Box>
        <Typography variant="caption" color="text.secondary">Junu qty badlatu nathi (stock safe). Navi product upar thi add karo.</Typography>
      </CardContent></Card>
      <Card variant="outlined"><CardContent><Stack gap={2}>
        <TextField select label="Price ma GST included che?" value={v.gst} onChange={e => set('gst', e.target.value)}><MenuItem value="">- pasand karo -</MenuItem><MenuItem value="included">Yes - GST included</MenuItem><MenuItem value="extra">No - GST alag (extra)</MenuItem><MenuItem value="without">Without GST (GST vagar nu bill)</MenuItem></TextField>
        <TextField label={v.gst === 'without' ? 'Bill no total (GST vagar) ₹' : 'Bill no total (GST sathe) ₹'} value={v.bt} onChange={e => set('bt', e.target.value.replace(/[^0-9.]/g, ''))} inputProps={{ inputMode: 'decimal' }} />
        <TextField label="Note" value={v.note} onChange={e => set('note', e.target.value)} />
        <Typography fontWeight={800}>{tot}{v.add.length > 0 && ' — Save dabavta aa ' + v.add.length + ' product stock ma aavi jase.'}</Typography>
      </Stack></CardContent></Card>
      {adm && (() => { const ex = v.ln.reduce((a2, l) => a2 + (+l.qo || 0) * (+(l.price !== '' ? l.price : l.p0) || 0), 0), nw = v.add.reduce((a2, x) => a2 + (+x.qty || 0) * (+x.price || 0), 0); return <Paper elevation={6} sx={{ position: 'sticky', bottom: 0, zIndex: 3, p: 1.2, bgcolor: '#0b1f4b', color: '#fff', display: 'flex', gap: 3, flexWrap: 'wrap', alignItems: 'center' }}><b>Products total: {inr(ex + nw)}</b><span>(junu {inr(ex)}{nw ? ' + navu ' + inr(nw) : ''}, GST pehla)</span>{v.bt ? <b style={{ marginLeft: 'auto' }}>Bill total: {inr(+v.bt)}</b> : null}</Paper>; })()}
    </Stack>; };
  openDialog('Bill edit: ' + p.purchaseId, () => <Body />, { maxWidth: 'lg', actions: close => <><Button color="inherit" onClick={close}>Cancel</Button><Button variant="contained" color="success" size="large" sx={{ fontWeight: 800, px: 4 }} startIcon={<SaveIcon />} onClick={() => work(async () => {
    /* serial typed for a Quantity-only product that is already sold: offer to write it on the sold bill line (stock unchanged); else keep it in the note */
    /* the serial is ALWAYS kept in this purchase note too, so it shows again when the bill is opened. Only newly typed serials go to a sold bill line:
       what was already saved here (or a corrected serial) is never put on another bill by a second Save. */
    const att = [], keep = [], used = {}, toks = x => String(x || '').toUpperCase().split(/[\s,;]+/).filter(Boolean);
    for (const l of v.ln.filter(l => String(l.ser0 || '').trim())) {
      const ser = String(l.ser0).trim().toUpperCase().replace(/\s+/g, ' '), old = toks(l.serOld), now = toks(ser); let hit = null;
      const fresh = old.every(x => now.includes(x)) ? ser.split(/\s*,\s*/).filter(x => x && !old.includes(x)) : [];
      if (fresh.length) try { const rows = (await api('ord.soldlines', { productId: l.pid }, { loader: false })) || []; hit = rows.filter(r => r.qty - r.have >= fresh.length && !used[r.lineId])[0] || null; if (hit) used[hit.lineId] = 1; } catch (e) { hit = null; }
      const tag = '[SERIAL ' + String(l.name0 || l.name).slice(0, 28) + ': ' + ser + ']';
      if (hit) att.push({ r: hit, ser: fresh.join(', '), name: l.name0 || l.name, tag }); keep.push(tag);
    }
    const mkNote = ks => [v.note, ...ks, v.gst ? '[GST: price ma ' + v.gst + ']' : '', +v.bt > 0 ? '[BILLTOTAL: ' + (+v.bt) + ']' : '', String(v.vmob || '').length >= 10 ? '[VMOB: ' + String(v.vmob).slice(-10) + ']' : '', v.payTag || ''].filter(Boolean).join(' ');
    let note = mkNote(keep);
    if (note.length > 200 && att.length) { note = mkNote(keep.filter(t => !att.some(a => a.tag === t))); if (note.length <= 200) toast('Note ma jagya nathi, etle vechayela piece na serial fakt Sales bill ma sachvase.', ''); } /* no room: old behaviour */
    if (note.length > 200) throw new Error('Note ghanu lambu che (' + note.length + '/200 akshar). Juni Note ma thi kaik kadhi nakho.');
    let offE = false; const oq = r0 => { if (r0 && r0.offline) offE = true; return r0; };
    oq(await api('pur.edit', { id: p.purchaseId, vendor: v.vendor, billNo: v.billNo, date: v.date, note, bills: v.bills.map(b => ({ dataUrl: b.dataUrl })), lines: v.ln.filter(l => +l.price > 0).map(l => ({ lineId: l.lineId, price: +l.price })) }, { rid: rid(), offq: true }));
    for (const a of att) { try { await api('ord.lineserial', { orderId: a.r.orderId, lineId: a.r.lineId, serial: (a.r.serial ? a.r.serial + ', ' : '') + a.ser }, { rid: rid() }); toast(a.name + ' no serial Sales bill ' + a.r.orderId + ' ma auto aavi gayo', 'ok'); } catch (e) { toast(a.name + ': Purchase bill ma serial sachvayu, pan Sales bill ma na gayu. ' + e.message, 'bad'); } }
    if (v.add.length) {
      for (const x of v.add) if (!(+x.price > 0)) throw new Error(x.p.Name + ': purchase price lakho.');
      const ra = oq(await api('pur.addlines', { id: p.purchaseId, lines: v.add.map(x => ({ productId: x.p.ProductID, qty: +x.qty, price: +x.price, serials: splitSerials(x.ser) })) }, { rid: rid(), offq: true }));
      if (ra.items && ra.items.length) { toast(ra.items.length + ' navi item stock ma umeri', 'ok'); setTimeout(() => openDialog('Sticker print karo?', () => <Typography>{ra.items.length} navi piece ne serial malya:<br />{ra.items.map(i => (i.productName || '') + ' - ' + (i.serial || i.itemId)).join(', ')}</Typography>, { maxWidth: 'xs', actions: c2 => <><Button variant="contained" startIcon={<PrintIcon />} onClick={() => { c2(); work(() => printItemsNow(ra.items.map(i => i.itemId))); }}>{LT('printsticker')}</Button><Button onClick={c2}>{LT('close')}</Button></> }), 500); }
    }
    for (const l of v.ln) if (l.name.trim() && l.name.trim() !== l.name0) { oq(await api('prod.rename', { productId: l.pid, name: l.name.trim() }, { rid: rid(), offq: true })); S.thumbs = {}; }
    if (offE) { toast('📴 Internet nathi. Bill nu badlav aa PC par save thayu, internet aave tyare ERP ma chadhse.', 'ok'); close(); closeParent(); return; }
    toast('Bill badlayu', 'ok'); close(); closeParent(); if (S.route === 'purchase') refresh(); setTimeout(() => openPurchase(p.purchaseId), 300);
  })}>Save</Button></> });
}
async function serializeLine(pid, name, close) {
  if (!(await confirmBox(name + ': darek piece ne potano serial ane sticker male. Stock na badha piece ne lagu padse (stock badlato nathi). Karvu che?'))) return;
  await work(async () => {
    const r = await api('stock.serialize', { productId: pid }, { rid: rid(), loader: true });
    toast(r.items.length + ' serial banya', 'ok'); close(); if (S.route === 'purchase') refresh();
    openDialog('Sticker print karo?', () => <Typography>{name}: {r.items.length} piece ne serial malya.</Typography>, { maxWidth: 'xs', actions: c2 => <><Button color="inherit" onClick={c2}>Pachhi</Button><Button variant="contained" startIcon={<PrintIcon />} onClick={() => { c2(); work(() => printItemsNow(r.items.map(i => i.itemId))); }}>Print Sticker</Button></> });
  });
}
function BillSerialBody({ st }) {
  const [, setN] = useState(0); const re = () => setN(n => n + 1);
  return <Stack gap={1.2} sx={{ pt: 1 }}>
    <Alert severity="info">Supplier na bill ma je serial number lakhela che te lakho. Stock ma <b>{st.count}</b> piece che, etle {st.count} serial joie.</Alert>
    {st.v.map((s, i) => <Stack key={i} direction="row" gap={.5}><TextField fullWidth autoComplete="off" label={'Serial ' + (i + 1)} inputProps={{ autoCapitalize: 'characters' }} value={s} onChange={e => { st.v[i] = e.target.value.toUpperCase(); re(); }} /><IconButton onClick={() => openScanner(c => { st.v[i] = String(c).toUpperCase(); re(); })}><QrCodeScannerIcon /></IconButton></Stack>)}
  </Stack>;
}
export async function billSerials(pid, name, close, done) {
  let info; try { info = await api('stock.serialize', { productId: pid, check: true }, { loader: true }); } catch (e) { return toast(e.message, 'bad'); }
  const st = { count: info.count, v: Array(info.count).fill('') };
  openDialog('Bill na serial · ' + name, () => <BillSerialBody st={st} />, { maxWidth: 'sm', actions: c2 => <><Button color="inherit" onClick={c2}>Cancel</Button><Button variant="contained" color="success" onClick={() => work(async () => {
    const list = st.v.map(x => x.trim()).filter(Boolean);
    if (list.length !== st.count) throw new Error(st.count + ' serial lakho (tame ' + list.length + ' lakhya).');
    if (!(await confirmBox(name + ': ' + st.count + ' serial stock ma lagase. Product Item-ID type thase. Stock ni ginti badlase nahi. Barabar che?'))) return;
    const r = await api('stock.serialize', { productId: pid, serials: list }, { rid: rid(), loader: true });
    toast(r.items.length + ' serial lagi gaya', 'ok'); c2(); close(); if (done) done(r.items); if (S.route === 'purchase') refresh();
  })}>Save serial</Button></> });
}
export async function openPurchase(id) {
  let p; try { p = await api('pur.get', { id }, { loader: true }); } catch (e) { return toast(e.message, 'bad'); }
  const a = isAdmin() || isAcct(), pend = p.lines.filter(l => l.qtyReceived < l.qtyOrdered);
  const rec = {}; pend.forEach(l => { rec[l.lineId] = { qty: 0, ser: '' }; });
  const _rid = rid();
  openDialog(p.purchaseId + ' · ' + p.vendor, close => <PurView p={p} a={a} pend={pend} rec={rec} close={close} />, {
    maxWidth: 'lg', actions: close => <>
      {(a || isAcct() || /nakul/i.test((S.user && S.user.name) || '')) && <Button onClick={() => editPurchase(p, close)}>✏️ Edit</Button>}
      {(isAdmin() || isAcct()) && <Button color="error" onClick={() => delPurchase(p, close)}>🗑 Delete</Button>}
      {(isAdmin() || isAcct()) && p.hasBill && <Button onClick={() => viewBill(p.purchaseId)}>View bill</Button>}
      {p.items.length > 0 && <Button startIcon={<PrintIcon />} onClick={() => { close(); work(() => printItemsNow(p.items.map(i => i.itemId))); }}>{LT('printsticker')}</Button>}
      {pend.length > 0 && <Button variant="contained" color="success" onClick={() => work(async () => {
        const lines = pend.map(l => ({ lineId: l.lineId, qty: +rec[l.lineId].qty, serials: l.tracking !== 'QTY' ? splitSerials(rec[l.lineId].ser) : [] })).filter(l => l.qty > 0);
        if (!lines.length) throw new Error('Enter quantity to receive.');
        const lack2 = pend.filter(l => l.tracking === 'ITEMID' && +rec[l.lineId].qty > 0 && splitSerials(rec[l.lineId].ser).length !== +rec[l.lineId].qty);
        if (lack2.length) {
          const m2 = lack2.map(l => l.name + ': ' + splitSerials(rec[l.lineId].ser).length + ' / ' + rec[l.lineId].qty + ' serial').join(', ');
          if (!isAdmin()) throw new Error('Serial puri nakho (jetli quantity etla serial scan karo): ' + m2 + '. Serial na hoy to Admin ne kaho.');
          if (!(await confirmBox('Serial puri nathi (' + m2 + '). Admin tarike serial vagar receive karvu che?'))) return;
        }
        const r = await api('pur.receive', { purchaseId: p.purchaseId, lines }, { rid: _rid }); toast('Goods received', 'ok'); close(); if (S.route === 'purchase') refresh();
        if (r.items.length) openDialog('Print stickers?', () => <Typography>{r.items.length} new item(s) registered.</Typography>, { maxWidth: 'xs', actions: c2 => <><Button variant="contained" startIcon={<PrintIcon />} onClick={() => { c2(); work(() => printItemsNow(r.items.map(i => i.itemId))); }}>{LT('printsticker')}</Button><Button onClick={c2}>{LT('close')}</Button></> });
      })}>Receive goods</Button>}
    </>
  });
}
function PurView({ p, a, pend, rec, close }) {
  const [, setN] = useState(0);
  return <>
    <Grid cols={4} sx={{ mb: 2 }}><Stat label={LT('billno')} value={<span style={{ fontSize: 15 }}>{p.billNo}</span>} /><Stat label={LT('date')} value={<span style={{ fontSize: 15 }}>{dtm(p.date, p.at)}</span>} /><Stat label={LT('status')} value={<Pill s={p.status} />} />{a ? <Stat label={LT('total')} value={<span style={{ fontSize: 15 }}>{inr(p.total)}</span>} /> : <Stat label="By" value={<span style={{ fontSize: 15 }}>{p.by}</span>} />}</Grid>
    {(() => { const m = (String(p.note || '').match(/\[VMOB:\s*(\d+)\]/) || [])[1]; return m && <Alert severity="info" sx={{ mb: 1.5 }}>Vendor mobile: <b>{m}</b> &nbsp; <a href={'tel:+91' + m}>📞 Call</a> &nbsp; <a href={'https://wa.me/91' + m} target="_blank" rel="noreferrer">💬 WhatsApp</a></Alert>; })()}
    {(() => { const m = (String(p.note || '').match(/\[PAY:\s*([^\]]*)\]/) || [])[1]; return m && <Alert severity={/^Baki/i.test(m) ? 'warning' : 'success'} sx={{ mb: 1.5 }}>Payment: <b>{m}</b></Alert>; })()}
    <DataTable rows={p.lines} cols={[{ h: LT('products'), k: l => l.name }, { h: LT('qty'), k: l => `${l.qtyReceived}/${l.qtyOrdered}`, align: 'right' }].concat(a ? [{ h: LT('price'), k: l => inr(l.price), align: 'right' }] : [])} />
    {canEditProd() && p.lines.filter(l => l.tracking === 'QTY' && l.qtyReceived > 0 && !(p.items || []).some(it => it.productId === l.productId) && !String(p.note || '').includes('[SERIAL ' + String(l.name).slice(0, 28) + ':')).map(l => <Alert key={l.lineId} severity="warning" sx={{ mt: 1.5 }} action={<Button size="small" variant="contained" onClick={() => serializeLine(l.productId, l.name, close)}>🔢 Serial + Sticker banavo</Button>}><b>{l.name}</b>: aa product ma sticker / serial nathi.</Alert>)}
    {(() => { const rs = [...String(p.note || '').matchAll(/\[SERIAL ([^:\]]*):\s*([^\]]*)\]/g)]; return rs.length > 0 && <Paper variant="outlined" sx={{ p: 1.5, mt: 1.5, borderColor: '#16a34a' }}><Typography variant="subtitle2" fontWeight={800}>Bill na serial (Note ma sachvela)</Typography>{rs.map((m, k) => <Box key={k} sx={{ mt: 0.5 }}><b>{m[1]}</b>{m[2].split(/\s*,\s*/).filter(Boolean).map((x, q) => <Box key={q} sx={{ pl: 1 }}>{q + 1}. {x}</Box>)}</Box>)}</Paper>; })()}
    {p.items.length > 0 && <><Typography variant="h6" fontWeight={800} sx={{ my: 1.5 }}>{LI('items')}</Typography><DataTable rows={p.items} cols={[{ h: LT('itemid'), k: i => i.itemId }, { h: 'Product', k: i => i.productName }, { h: LT('serialno'), k: i => i.serial || '-' }, { h: LT('status'), k: i => <Pill s={i.status} /> }]} /></>}
    {pend.length > 0 && <><Typography variant="h6" fontWeight={800} sx={{ my: 1.5 }}>Receive remaining goods</Typography>
      {pend.map(l => <Paper key={l.lineId} variant="outlined" sx={{ p: 1.5, mb: 1 }}><b>{l.name}</b> <small>(pending {l.qtyOrdered - l.qtyReceived})</small>
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} sx={{ mt: 1 }}><TextField type="number" label="Receive now" inputProps={{ min: 0, max: l.qtyOrdered - l.qtyReceived }} value={rec[l.lineId].qty} onChange={e => { rec[l.lineId].qty = e.target.value; setN(n => n + 1); }} />
          {l.tracking !== 'QTY' && <TextField fullWidth multiline minRows={2} label="Serials (one per line)" value={rec[l.lineId].ser} onChange={e => { rec[l.lineId].ser = e.target.value; setN(n => n + 1); }} />}</Stack></Paper>)}</>}
  </>;
}
export async function viewBill(id) {
  let us; try { us = await api('pur.bill', { id }, { loader: true }); } catch (e) { return toast(e.message, 'bad'); }
  if (!us || !us.length) return toast('Aa purchase ma bill photo/PDF nathi', 'bad');
  openDialog('Bill', () => <>{us.map((u, i) => /^data:application\/pdf/.test(u) ? <Box key={i}><Button variant="contained" href={u} download="bill.pdf" target="_blank" sx={{ mb: 1 }}>📄 Open / download PDF bill</Button><iframe title="bill" src={u} style={{ width: '100%', height: '60vh', border: 0 }} /></Box> : <img key={i} src={u} alt="" style={{ width: '100%', marginBottom: 10 }} />)}</>);
}

/* ---------- choose many products at once for one purchase ---------- */
function MultiPickBody({ have, onDone, close }) {
  const [q, setQ] = useState(''), [rows, setRows] = useState([]), [sel, setSel] = useState({}), seq = useRef(0), [load, setLoad] = useState(false);
  const [qd, setQd] = useState(''), [allp, setAllp] = useState(null);
  useEffect(() => { let on = true; api('prod.all', {}, { loader: false }).then(r => { if (on) setAllp(((r && r.rows) || (Array.isArray(r) ? r : [])).filter(x => x && x.ProductID)); }).catch(() => { if (on) setAllp([]); }); return () => { on = false; }; }, []);
  const shown = qd.trim().length >= 2 ? rows : (allp || []).slice(0, 300);
  useEffect(() => { const t = setTimeout(() => setQd(q), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => { const my = ++seq.current; if (qd.trim().length < 2) { setRows([]); return; } setLoad(true); const tm = setTimeout(() => { if (my === seq.current) setLoad(false); }, 15000); api('prod.quick', { q: qd.trim() }, { loader: false }).then(r => { clearTimeout(tm); if (my === seq.current) { setRows(r || []); setLoad(false); } }, () => { clearTimeout(tm); setLoad(false); }); }, [qd]);
  const tog = p => setSel(s => { const n = { ...s }; if (n[p.ProductID]) delete n[p.ProductID]; else n[p.ProductID] = { p, qty: 1, price: '' }; return n; });
  const upd = (id, k, v) => setSel(s => ({ ...s, [id]: { ...s[id], [k]: v } }));
  const list = Object.values(sel);
  const cats = (S.boot && S.boot.categories) || ['Other'];
  const [nw, setNw] = useState(null);
  const makeNew = () => work(async () => {
    const name = String(nw.n || '').trim(); if (name.length < 3) throw new Error('Product nu naam lakho (3 akshar thi vadhu).');
    const r = await api('prod.quickadd', { name, category: nw.c, trackingType: nw.t }, { rid: rid() });
    const p = { ProductID: r.id, Name: name, Category: nw.c, TrackingType: nw.t, Brand: '', Model: '' };
    setSel(s0 => ({ ...s0, [p.ProductID]: { p, qty: 1, price: '' } })); setNw(null); setQ(''); toast('Navu product banyu ane tick thayu ✓', 'ok');
  });
  return <Stack gap={1.5}>
    <TextField autoFocus size="small" placeholder="Badha product niche chhe - shodhva 2 akshar lakho, ek pachhi ek ghana tick karo" value={q} onChange={e => setQ(e.target.value)} />
    <Box sx={{ maxHeight: 260, overflow: 'auto', border: '1px solid #e5e7eb', borderRadius: 2 }}>
      {(load || (allp === null && q.trim().length < 2)) && <Typography sx={{ p: 1 }} variant="body2">Shodhu chhu...</Typography>}
      {!load && q.trim().length >= 2 && !rows.length && <Typography sx={{ p: 1 }} variant="body2">Koi product nathi malyu</Typography>}
      {shown.map(p => { const inList = have.includes(p.ProductID); return <Box key={p.ProductID} onClick={() => !inList && tog(p)} sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1, cursor: inList ? 'default' : 'pointer', opacity: inList ? .5 : 1, borderBottom: '1px solid #f1f5f9', bgcolor: sel[p.ProductID] ? '#e0f2fe' : 'transparent' }}>
        <input type="checkbox" readOnly checked={!!sel[p.ProductID] || inList} disabled={inList} style={{ width: 18, height: 18 }} />
        <Box sx={{ flex: 1 }}><b>{p.Name}</b><Typography variant="caption" display="block" color="text.secondary">{p.Category} · {p.Brand} {p.Model}{inList ? ' · already list ma' : ''}</Typography></Box>
      </Box>; })}
    </Box>
    {!nw ? <Button variant="outlined" color="success" onClick={() => setNw({ n: q.trim(), c: cats.includes('Other') ? 'Other' : cats[0], t: trkByCat(cats.includes('Other') ? 'Other' : cats[0]) })}>➕ List ma nathi? Navu product banavo</Button> :
      <Paper variant="outlined" sx={{ p: 1.5, borderColor: '#16a34a' }}><Stack gap={1}>
        <Typography fontWeight={800}>➕ Navu product</Typography>
        <TextField size="small" label="Product nu naam *" value={nw.n} onChange={e => setNw({ ...nw, n: e.target.value })} />
        <Stack direction="row" gap={1}>
          <Select size="small" value={nw.c} onChange={e => setNw({ ...nw, c: e.target.value })} sx={{ flex: 1 }}>{cats.map(c => <MenuItem key={c} value={c}>{c}</MenuItem>)}</Select>
          <Select size="small" value={nw.t} onChange={e => setNw({ ...nw, t: e.target.value })} sx={{ flex: 1 }}><MenuItem value="QTY">Qty (serial vagar)</MenuItem><MenuItem value="SERIAL">Serial number vadu</MenuItem><MenuItem value="ITEMID">Item ID (sticker)</MenuItem></Select>
        </Stack>
        <Stack direction="row" gap={1}><Button variant="contained" color="success" onClick={makeNew}>Banavo ane tick karo</Button><Button onClick={() => setNw(null)}>Cancel</Button></Stack>
      </Stack></Paper>}
    {list.length > 0 && <Box><Typography fontWeight={800} sx={{ mb: .5 }}>Pasand karela: {list.length}</Typography>
      {list.map(x => <Box key={x.p.ProductID}><Stack direction="row" gap={1} alignItems="center" sx={{ mb: .8 }}>
        <Typography sx={{ flex: 1, fontSize: 14 }}>{x.p.Name}</Typography>
        <TextField size="small" type="number" label="Qty" value={x.qty} onChange={e => upd(x.p.ProductID, 'qty', Math.max(1, +e.target.value || 1))} sx={{ width: 80 }} />
        {(isAdmin() || isAcct()) && <TextField size="small" type="number" label="Price" value={x.price} onChange={e => upd(x.p.ProductID, 'price', e.target.value)} sx={{ width: 110 }} />}
        <IconButton size="small" onClick={() => tog(x.p)}><CloseIcon fontSize="small" /></IconButton>
      </Stack>
      {x.p.TrackingType !== 'QTY' && <TextField size="small" fullWidth multiline minRows={2} sx={{ mb: 1.2 }} label={(x.p.TrackingType === 'SERIAL' ? 'Serial numbers' : 'Manufacturer serials (optional)') + ' — ek line ma ek · ' + splitSerials(x.ser).length + ' / ' + x.qty} value={x.ser || ''} onChange={e => upd(x.p.ProductID, 'ser', e.target.value)} InputProps={{ endAdornment: <IconButton size="small" title="Scan" onClick={() => openScanner(code => upd(x.p.ProductID, 'ser', ((x.ser || '').trim() ? x.ser.trim() + '\n' : '') + code), LT('scanserial'))}><QrCodeScannerIcon fontSize="small" /></IconButton> }} />}
      </Box>)}</Box>}
    <Button variant="contained" size="large" disabled={!list.length} onClick={() => { onDone(list); close(); toast(list.length + ' product list ma umeraya', 'ok'); }}>✓ {list.length} product purchase ma umero</Button>
  </Stack>;
}
function openMultiPick(have, onDone) { openDialog('☑ Ghana product ek sathe', close => <MultiPickBody have={have} onDone={onDone} close={close} />, { maxWidth: 'sm' }); }

/* ---------- vendor name: suggestions from earlier purchases (kept on this device, refreshed in background) ---------- */
let VEND_MEM = null;
async function loadVendors() {
  if (VEND_MEM) return VEND_MEM;
  let c = []; try { c = JSON.parse(localStorage.getItem('ccVendors') || '[]'); } catch (e) { }
  VEND_MEM = c;
  (async () => {
    const seen = {}; c.forEach(v => { seen[v.toUpperCase()] = v; });
    try {
      for (let pg = 1; pg <= 8; pg++) {
        const r = await api('pur.list', { page: pg, size: 50 }, { loader: false });
        (r.rows || []).forEach(x => { const v = String(x.vendor || '').trim(); if (v && !seen[v.toUpperCase()]) seen[v.toUpperCase()] = v; });
        if (pg * 50 >= r.total) break;
      }
      VEND_MEM = Object.values(seen).sort((a, b) => a.localeCompare(b));
      try { localStorage.setItem('ccVendors', JSON.stringify(VEND_MEM)); } catch (e) { }
    } catch (e) { }
  })();
  return VEND_MEM;
}
function VendorBox({ value, onChange }) {
  const [opts, setOpts] = useState(VEND_MEM || []);
  useEffect(() => { loadVendors().then(setOpts); const t = setTimeout(() => setOpts(VEND_MEM || []), 4000); return () => clearTimeout(t); }, []);
  return <Autocomplete freeSolo fullWidth options={opts} value={value} inputValue={value}
    onInputChange={(e, v) => onChange(v || '')} onChange={(e, v) => onChange(v || '')}
    filterOptions={(o, st) => { const q = st.inputValue.trim().toUpperCase(); if (!q) return o.slice(0, 30); return o.filter(x => x.toUpperCase().includes(q)).slice(0, 30); }}
    onOpen={() => setOpts(VEND_MEM || opts)}
    renderInput={pp => <TextField {...pp} label={LT('vendor') + ' *'} autoComplete="off" />} />;
}
