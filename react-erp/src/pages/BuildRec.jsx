/* ================= Build Record: serial number or photo for every part sold (same logic as JS_BuildRec.html) ================= */
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { openBrecSale, brPriceGet, brPriceSet } from './BrecSale.jsx';
import { openBrecBill } from './BrecBill.jsx';
import { openTapas } from './Tapas.jsx';
import { openOldBill, printOwnStickers } from './BrecOld.jsx';
import { makeOwnSerials } from './Purchase.jsx';
import { Box, Button, Stack, TextField, Typography, Paper, Chip, Alert, IconButton, Checkbox, FormControlLabel, Autocomplete, Snackbar, CircularProgress, Table, TableBody, TableRow, TableCell, TableHead, TableContainer, Select, MenuItem } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import { aiFindProducts } from './AiAgents.jsx';
import { pdfToImageBlob } from '../docs/pdfparse.js';
import CameraAltIcon from '@mui/icons-material/CameraAlt';
import CloseIcon from '@mui/icons-material/Close';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import { api, S, isAdmin, isAcct, rid, toast, work, dtm, shrinkImage, shrinkPair, pickFile, debounce, mob10 } from '../lib/core.js';
import { PageHead, Skel, DataTable, openDialog, openScanner, promptBox, confirmBox, Loading, barcodeFromImage } from '../lib/ui.jsx';
import { serSrc, SerSrc, quickSerial } from '../lib/sersrc.jsx';
import { refresh } from '../lib/nav.js';


const BR_BASE = ['Dell', 'HP', 'Lenovo', 'Acer', 'Asus', 'MSI', 'Apple', 'Samsung', 'Zebronics', 'Logitech', 'Intel', 'AMD', 'Gigabyte', 'Cooler Master', 'Corsair', 'Western Digital', 'Seagate', 'Kingston', 'Crucial', 'EVM', 'Ant Esports', 'Frontech', 'i3 PC', 'i5 PC', 'i7 PC', 'Ryzen 5 PC', 'Ryzen 7 PC', 'Gaming PC', 'Office PC', 'Laptop', 'Desktop', 'Monitor', 'SSD', 'RAM', 'Graphics Card', 'Motherboard', 'SMPS', 'Cabinet'];
const brTitles = () => { let h = []; try { h = JSON.parse(localStorage.getItem('brecTitles') || '[]'); } catch (e) { } return Array.from(new Set(h.concat(BR_BASE))); };
const brRemember = t => { t = String(t || '').trim(); if (t.length < 2) return; try { let h = JSON.parse(localStorage.getItem('brecTitles') || '[]'); h = [t].concat(h.filter(x => x.toLowerCase() !== t.toLowerCase())).slice(0, 60); localStorage.setItem('brecTitles', JSON.stringify(h)); } catch (e) { } };

const BR_KINDS = [['SET', 'Complete Set', 'CPU + Monitor + Keyboard + Mouse'], ['CPU', 'CPU Only', 'Cabinet PC (without monitor)'], ['LAPTOP', 'Laptop', 'Laptop + Charger'], ['OTHER', 'Other / Part', 'Any one or more parts']];
const BR_BRANDS = {
  cpu: ['Intel', 'AMD'], mb: ['Gigabyte', 'Asus', 'MSI', 'ASRock', 'Biostar', 'Zebronics', 'Intel'], ram: ['Crucial', 'Kingston', 'Adata', 'Corsair', 'Samsung', 'Hynix', 'Transcend'],
  ssd: ['Crucial', 'Kingston', 'WD', 'Samsung', 'Adata', 'Transcend', 'Zebronics'], hdd: ['Seagate', 'WD', 'Toshiba'], cab: ['Zebronics', 'Ant Esports', 'Cooler Master', 'Circle', 'Frontech', 'Foxin'],
  smps: ['Zebronics', 'Corsair', 'Cooler Master', 'Ant Esports', 'Circle', 'Frontech'], fan: ['Intel', 'AMD', 'Cooler Master', 'Zebronics'], cable: [], kb: ['Logitech', 'HP', 'Dell', 'Lenovo', 'Zebronics', 'Frontech'],
  ms: ['Logitech', 'HP', 'Dell', 'Lenovo', 'Zebronics', 'Frontech'], mon: ['Dell', 'HP', 'Samsung', 'LG', 'Acer', 'Lenovo', 'BenQ', 'Zebronics', 'Philips'],
  lap: ['HP', 'Dell', 'Lenovo', 'Asus', 'Acer', 'MSI', 'Apple'], chg: ['HP', 'Dell', 'Lenovo', 'Asus', 'Acer'], oth: []
};
const BR_INCH = ['15', '17', '18.5', '19', '19.5', '20', '21.5', '22', '23.8', '24', '27', '32'];
const BR_CPU = [['Processor', 'cpu', 'i5 7th Gen'], ['Motherboard', 'mb', 'H110 / B450'], ['RAM', 'ram', '8GB DDR4'], ['SSD', 'ssd', '256GB'], ['Hard Disk', 'hdd', '1TB'], ['Cabinet', 'cab', ''], ['Power Supply (SMPS)', 'smps', '450W'], ['CPU Fan', 'fan', ''], ['Power Cable', 'cable', '']];
const BR_SET = BR_CPU.concat([['Keyboard', 'kb', ''], ['Mouse', 'ms', ''], ['Monitor', 'mon', '22']]);
const BR_LAP = [['Laptop', 'lap', 'i5 / 8GB / 256GB'], ['Charger', 'chg', '']];
const BR_LAPP = ['Body / Panel', 'Top Cover (A)', 'Screen Frame (B)', 'Palm Rest (C)', 'Bottom Base (D)', 'Battery', 'Display / Screen', 'Keyboard', 'Touchpad', 'Motherboard', 'RAM', 'SSD', 'Hard Disk', 'Hinge', 'Speaker', 'Webcam', 'WiFi Card', 'Cooling Fan', 'Charger Port'];
let UID = 0;
function brParts(kind) {
  const src = kind === 'SET' ? BR_SET : kind === 'CPU' ? BR_CPU : kind === 'LAPTOP' ? BR_LAP : [];
  return src.map(x => ({ id: ++UID, part: x[0], bk: x[1], ph: x[2], brand: '', spec: '', serial: '', dataUrl: '', thumb: '', skip: false }));
}
const kindName = k => (BR_KINDS.find(x => x[0] === k) || [])[1] || k;

/* ---------- background save chip (user can open any other page meanwhile) ---------- */
const chip = { v: null, subs: new Set() };
let lastSt = null;
const setChip = v => { chip.v = v; window.ccDirty = !!(v && v.st !== 'ok'); chip.subs.forEach(f => f()); };
export function BrChip() {
  const v = useSyncExternalStore(f => { chip.subs.add(f); return () => chip.subs.delete(f); }, () => chip.v);
  if (!v) return null;
  return <Paper elevation={10} sx={{ position: 'fixed', left: 16, bottom: 84, zIndex: 2500, p: 1.5, display: 'flex', alignItems: 'center', gap: 1, maxWidth: 520, bgcolor: v.st === 'ok' ? '#ecfdf5' : v.st === 'bad' ? '#fef2f2' : '#fff' }}>
    {v.st === 'run' && <CircularProgress size={18} />}<Typography variant="body2">{v.msg}</Typography>
    {v.open && <Button size="small" variant="contained" onClick={() => { setChip(null); openBrec(v.open); }}>Kholo</Button>}
    {v.edit && <Button size="small" variant="contained" color="warning" onClick={v.edit}>✏️ Sudharo (form kholo)</Button>}
    {v.retry && <Button size="small" variant="contained" onClick={v.retry}>Pachu try karo</Button>}
    {v.st !== 'run' && <IconButton size="small" onClick={() => setChip(null)}><CloseIcon fontSize="small" /></IconButton>}
  </Paper>;
}
function brBgSave(payload, id, action, label) {
  action = action || 'brec.create';
  const name = label || (payload.customer.name || '').trim() || 'Build Record';
  setChip({ st: 'run', msg: 'Saving: ' + name + ' ... (page bandh na karo)' });
  window.onbeforeunload = () => 'Save chalu che';
  api(action, payload, { rid: id, loader: false, offq: true }).then(r => {
    window.onbeforeunload = null;
    if (r.offline) { setChip({ st: 'ok', msg: '📴 Internet nathi. ' + name + ' aa PC par save thayu (' + r.recId + '). Internet aave tyare ERP ma chadhse.' }); return; }
    setChip({ st: 'ok', msg: (action === 'brec.add' ? 'Part add thayo successfully: ' : 'Build Record saved successfully: ') + name + ' (' + r.recId + ')', open: r.recId });
    if (S.route === 'brec') refresh();
    setTimeout(() => { if (chip.v && chip.v.st === 'ok') setChip(null); }, 20000);
  }).catch(e => {
    window.onbeforeunload = null;
    setChip({ st: 'bad', msg: 'Save na thayu: ' + (e.message || 'error'), retry: () => brBgSave(payload, id, action, label), edit: (action === 'brec.create' && lastSt) ? () => { setChip(null); brNew(lastSt); } : null });
  });
}

/* 29 Dec: show names with capital first letters ("raju bhai dabolo" -> "Raju Bhai Dabolo"); only for display, the saved name is not changed */
const nmCase = v => String(v || '').replace(/(^|[\s.(\/-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
export default function BuildRec() {
  const [q, setQ] = useState(''), [r, setR] = useState(null), [find, setFind] = useState(null), [n, setN] = useState(0), [hf, setHf] = useState(''), [lf, setLf] = useState(false);
  useEffect(() => { let on = true; setR(null); setLf(true); api('brec.list', { q }).then(x => { if (!on) return; setR(x); if (x.length && x[0].hisab === undefined) api('brec.list', { q }, { fresh: true }).then(y => { if (!on) return; setR(y); setLf(false); }, () => { if (on) setLf(false); }); else setLf(false); }, e => { setLf(false); toast(e.message, 'bad'); }); return () => { on = false; }; }, [q, n]);
  /* auto refresh: every 20 s while the tab is open + when he comes back to the tab (silent, no flicker) */
  useEffect(() => { let on = true; const go = () => { if (document.hidden) return; api('brec.list', { q }, { fresh: true }).then(y => { if (on) setR(y); }, () => {}); }; const t = setInterval(go, 90000); document.addEventListener('visibilitychange', go); return () => { on = false; clearInterval(t); document.removeEventListener('visibilitychange', go); }; }, [q]);
  const qd = useRef(debounce(setQ, 250)).current;
  const [src, setSrc] = useState(null);
  const sf = useRef(debounce(async v => { v = v.trim(); if (v.length < 3) { setSrc(null); return setFind(null); } serSrc(v).then(setSrc, () => setSrc(null)); try { setFind(await api('brec.find', { q: v })); } catch (e) { setFind({ err: e.message }); } }, 350)).current;
  return <Box>
    <PageHead title="Build Record">{isAdmin() && <Button variant="outlined" color="error" onClick={() => openTapas(openBrec)} sx={{ mr: 1 }}>🔎 Tapas list</Button>}<Button variant="outlined" onClick={openOldBill} sx={{ mr: 1 }}>🧾 Jooni bill / Warranty</Button><Button variant="contained" startIcon={<AddIcon />} onClick={brNew}>New Build Record</Button></PageHead>
    <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 2 }}><TextField placeholder="Customer / mobile / ID" onChange={e => qd(e.target.value)} sx={{ flex: 1, minWidth: 200, bgcolor: '#fff' }} /><TextField placeholder="Serial number thi shodho" onChange={e => sf(e.target.value)} sx={{ flex: 1, minWidth: 200, bgcolor: '#fff' }} /></Stack>
    {src && <SerSrc s={src} />}
    {find && (find.err ? <Alert severity="error">{find.err}</Alert> : find.length ? <Box sx={{ mb: 2 }}><DataTable rows={find} onRow={x => openBrec(x.recId)} cols={[{ h: 'Serial', k: x => <b>{x.serial}</b> }, { h: 'Part', k: x => x.part + (x.brand ? ' · ' + x.brand : '') }, { h: 'Customer', k: x => <>{nmCase(x.customer)}{x.mobile && <><br /><small>{x.mobile}</small></>}</> }, { h: 'Staff / Time', k: x => <><b>{x.by}</b><br /><small>{dtm('', x.date)}</small></> }, { h: 'Status', k: x => x.status === 'Active' ? <Chip size="small" color="success" label="Active" /> : <Chip size="small" label="Replaced" /> }]} /></Box> : <Alert severity="info" sx={{ mb: 2 }}>Aa serial malyo nahi.</Alert>)}
    {r && <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center" sx={{ mb: 1.5 }}>{[['', 'Badha'], ['NO', '❌ Hisab ma baki (' + (r.some(x => x.hisab === undefined) ? '…' : r.filter(x => x.hisab !== 'YES' && x.status !== 'Cancelled').length) + ')'], ['YES', '✅ Hisab ma thai gayu']].map(([v, l]) => <Chip key={v} label={l} color={hf === v ? 'primary' : 'default'} variant={hf === v ? 'filled' : 'outlined'} onClick={() => setHf(v)} />)}</Stack>}
    {!r ? <Skel /> : <DataTable rows={hf ? r.filter(x => hf === 'YES' ? x.hisab === 'YES' : x.hisab !== 'YES' && x.status !== 'Cancelled') : r} empty="Haju koi Build Record nathi" onRow={x => openBrec(x.recId)} cols={[{ h: 'ID', k: x => <><b>{x.recId}</b>{x.status === 'Cancelled' && <><br /><Chip size="small" label="Cancelled" /></>}</> }, { h: 'Customer', k: x => <>{nmCase(x.customer)}{x.mobile && <><br /><small>{x.mobile}</small></>}</> }, { h: 'Type', k: x => <>{kindName(x.kind)}{x.title && <><br /><small>{x.title}</small></>}</> }, { h: 'Parts', k: x => x.parts, align: 'right' }, { h: 'Staff / Time', k: x => <><b>{x.by}</b><br /><small>{dtm('', x.createdAt)}</small></> }, { h: 'Hisab Entry', k: x => <Box onClick={e => { e.stopPropagation(); if (x.hisab === undefined) return; brHisab(x, () => setN(v => v + 1)); }} sx={{ cursor: 'pointer' }}><Chip size="small" color={x.hisab === undefined ? 'default' : x.hisab === 'YES' ? 'success' : 'error'} label={x.hisab === undefined ? '…' : x.hisab === 'YES' ? '✅ Yes - thai gayu' : '❌ No - baki'} />{x.hisabNote && <><br /><small>{x.hisabNote}</small></>}</Box> }]} />}
  </Box>;
}

/* ---------- Hisab software ma entry thai gai? Yes / No + note ---------- */
function brHisab(x, after) {
  const v = { done: x.hisab === 'YES' ? 'YES' : 'NO', note: x.hisabNote || '' };
  openDialog('Hisab Entry: ' + x.recId + ' · ' + x.customer, () => <HisabBody v={v} rec={x.recId} />, { maxWidth: 'xs', actions: close => <><Button color="inherit" onClick={close}>Cancel</Button><Button variant="contained" onClick={() => work(async () => { if (v.done === 'NO' && !String(v.note || '').trim()) return toast('Kem baki chhe te karan lakho.', 'bad'); if (v.done === 'YES' && v.du) await api('brec.add', { id: x.recId, parts: [{ part: 'Hisab Bill', serial: '', dataUrl: v.du, thumbUrl: v.th }] }, { rid: rid(), loader: true }); await api('brec.hisab', { id: x.recId, done: v.done, note: v.done === 'YES' ? '' : String(v.note || '').trim() }, { rid: rid(), loader: true }); toast('Hisab entry: ' + (v.done === 'YES' ? 'Yes' : 'No') + ' save thayu', 'ok'); close(); after(); })}>Save</Button></> });
}
function StockPanel({ v, rec, f }) {
  return (v.sd ? <Alert severity="info">Aa record nu stock pehla j minus thai gayu chhe.</Alert> : <Paper variant="outlined" sx={{ p: 1.2 }}>
        <Typography fontWeight={800} variant="body2">📦 Stock minus karo (check karo, pachhi button dabavo)</Typography>
        <Stack gap={1} sx={{ mt: 1 }}>{v.sr.map((r, i) => { const x = r.m.find(y => y.id === r.pick); return <Box key={i} sx={{ borderBottom: '1px solid #eee', pb: 1 }}>
          <Typography variant="body2" fontWeight={700}>{r.name} × {r.qty}</Typography>
          {r.m.length ? <Select size="small" fullWidth value={r.pick} onChange={e => { r.pick = e.target.value; f(n => n + 1); }} displayEmpty><MenuItem value="">- minus na karo -</MenuItem>{r.m.map(y => <MenuItem key={y.id} value={y.id}>{y.name.slice(0, 40)} ({y.avail} stock)</MenuItem>)}</Select> : <Chip size="small" color="error" label="ERP ma nathi" />}
          {x && <Chip size="small" sx={{ mt: .5 }} color={x.avail >= r.qty ? 'success' : 'error'} label={x.avail >= r.qty ? 'Stock ma che (' + x.avail + ')' : 'Stock ochu (' + x.avail + ')'} />}
        </Box>; })}</Stack>
        <Button fullWidth color="warning" variant="contained" sx={{ mt: 1 }} onClick={() => work(async () => { const lines = v.sr.filter(r => r.pick).map(r => ({ productId: r.pick, qty: r.qty, serial: r.serial })); if (!lines.length) return toast('Koi item pasand nathi karyo.', 'bad'); await api('brec.stockout', { id: rec, lines }, { rid: rid(), loader: true }); v.sd = true; toast('Stock minus thai gayu ✅', 'ok'); f(n => n + 1); })}>Stock minus karo</Button>
      </Paper>);
}
function StockDlg({ rec }) {
  const [v] = useState({}), [, f] = useState(0), [err, setErr] = useState('');
  useEffect(() => { (async () => {
    try {
      const b = await api('brec.get', { id: rec }, { loader: false }), bl = (b.parts || []).filter(q => q.part === 'Hisab Bill' && q.hasPhoto).pop();
      if (!bl) return setErr('Pehla Hisab ma Yes karo ane bill (photo/PDF) upload karo.');
      const url = await api('brec.photo', { partId: bl.partId }, { loader: false });
      const sc = await api('chal.scan', { images: [url] }, { loader: false }), lines = ((sc.fields || {}).lines || []).filter(l => String(l.desc || l.model || '').trim());
      v.sd = (await api('brec.stockdone', { id: rec }, { loader: false })).done;
      const sr = [];
      for (const l of lines) {
        const name = [l.desc, l.brand, l.model].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
        let m = []; try { m = await aiFindProducts({ q: name.split(' ').slice(0, 4).join(' ') }); } catch (e) { m = []; }
        if (!m.length && l.model) { try { m = await aiFindProducts({ q: String(l.model) }); } catch (e) { m = []; } }
        sr.push({ name, qty: Math.max(1, +l.qty || 1), serial: l.serial || '', m: m.slice(0, 5), pick: m[0] ? m[0].id : '' });
      }
      v.sr = sr; if (!sr.length) setErr('Bill mathi item vanchaya nahi.'); f(n => n + 1);
    } catch (e) { setErr(e.message || 'Error'); }
  })(); }, []);
  if (err) return <Alert severity="warning">{err}</Alert>;
  if (!v.sr) return <Stack direction="row" gap={1} alignItems="center"><CircularProgress size={18} /><Typography variant="body2">Bill vanchi rahyo chhu... 10-30 second</Typography></Stack>;
  return <StockPanel v={v} rec={rec} f={f} />;
}
function brStock(x) { openDialog('Stock minus: ' + x.recId + ' · ' + x.customer, () => <StockDlg rec={x.recId} />, { maxWidth: 'sm' }); }
function brBill(x) {
  work(async () => {
    const b = await api('brec.get', { id: x.recId }, { loader: false }), bl = (b.parts || []).filter(q => q.part === 'Hisab Bill' && q.hasPhoto).pop();
    if (!bl) return toast('Aa record ma Hisab Bill upload nathi thayu.', 'bad');
    openDialog('Hisab Bill: ' + x.recId + ' · ' + x.customer, () => <FullPhoto partId={bl.partId} thumb={bl.thumb} />, { maxWidth: 'md' });
  });
}
function HisabBody({ v, rec }) {
  const [, f] = useState(0);
  const pick = async () => {
    let fl = await pickFile(false, 'image/*,application/pdf'); if (!fl) return;
    v.busy = true; v.cmp = null; f(n => n + 1);
    try {
      if (/pdf/i.test(fl.type) || /\.pdf$/i.test(fl.name || '')) fl = await pdfToImageBlob(fl);
      [v.du, v.th] = await shrinkPair(fl, 1600, 0.85, 240, 0.7);
      if (isAdmin()) {
        const [sc, b] = await Promise.all([api('chal.scan', { images: [v.du] }, { loader: false }), api('brec.get', { id: rec }, { loader: false })]);
        const lines = ((sc.fields || {}).lines || []).filter(l => String(l.desc || l.model || '').trim());
        const hay = JSON.stringify(lines).toLowerCase().replace(/[^a-z0-9]/g, '');
        const parts = (b.parts || []).filter(x => x.part !== 'Challan' && x.part !== 'Hisab Bill');
        const res = parts.map(x => { const sn = String(x.serial || '').toLowerCase().replace(/[^a-z0-9]/g, ''); let ok = !!sn && hay.indexOf(sn) >= 0; if (!ok) { const tk = [x.brand, x.spec].join(' ').toLowerCase().split(/[^a-z0-9]+/).filter(t => t.length >= 3); ok = tk.length > 0 && tk.filter(t => hay.indexOf(t) >= 0).length >= Math.min(2, tk.length); } return { n: x.part + (x.brand ? ' · ' + x.brand : ''), ok }; });
        v.cmp = { bill: lines.length, res };
        v.sd = (await api('brec.stockdone', { id: rec }, { loader: false })).done;
        const sr = [];
        for (const l of lines) {
          const name = [l.desc, l.brand, l.model].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
          let m = []; try { m = await aiFindProducts({ q: name.split(' ').slice(0, 4).join(' ') }); } catch (e) { m = []; }
          if (!m.length && l.model) { try { m = await aiFindProducts({ q: String(l.model) }); } catch (e) { m = []; } }
          sr.push({ name, qty: Math.max(1, +l.qty || 1), serial: l.serial || '', m: m.slice(0, 5), pick: m[0] ? m[0].id : '' });
        }
        v.sr = sr;
      }
    } catch (e) { toast(e.message || 'Photo vanchai nahi', 'bad'); }
    v.busy = false; f(n => n + 1);
  };
  return <Stack gap={1.5} sx={{ pt: 1 }}>
    <Alert severity="info">Aa sale Hisab software ma chadhi gai chhe ke nahi te lakho.</Alert>
    <Stack direction="row" gap={1}><Button fullWidth size="large" variant={v.done === 'YES' ? 'contained' : 'outlined'} color="success" onClick={() => { v.done = 'YES'; f(n => n + 1); }}>✅ Yes - entry thai gai</Button><Button fullWidth size="large" variant={v.done === 'NO' ? 'contained' : 'outlined'} color="error" onClick={() => { v.done = 'NO'; f(n => n + 1); }}>❌ No - baki chhe</Button></Stack>
    {v.done === 'NO' ? <TextField label="Kem baki chhe? (karan lakho) *" placeholder="example: bill no malyo nathi / aavta kal karish" multiline minRows={2} value={v.note} onChange={e => { v.note = e.target.value; f(n => n + 1); }} inputProps={{ maxLength: 200 }} /> : <>
      <Alert severity="success">Entry thai gai chhe. Bill / karan kai magvanu nathi, fakt <b>Save</b> dabavo.</Alert>
      {isAdmin() && <Button variant="outlined" color={v.du ? 'success' : 'primary'} startIcon={<CameraAltIcon />} disabled={v.busy} onClick={pick}>{v.busy ? 'Bill vanchi rahyo chhu...' : v.du ? '✅ Hisab Bill photo add thayo (fari lo)' : 'Hisab nu Sale Bill upload karo (photo ya PDF) - marji mujab'}</Button>}
      {isAdmin() && v.th && <Box component="img" src={v.th} sx={{ maxHeight: 90, borderRadius: 1, alignSelf: 'flex-start' }} />}
      {isAdmin() && v.sr && <StockPanel v={v} rec={rec} f={f} />}
      {isAdmin() && v.cmp && <Alert severity={v.cmp.res.every(r => r.ok) ? 'success' : 'warning'}>Bill ma {v.cmp.bill} item vanchya. Build Record ma {v.cmp.res.length} part: <b>{v.cmp.res.filter(r => r.ok).length} bill ma malya</b>{v.cmp.res.some(r => !r.ok) ? ', nathi malya: ' + v.cmp.res.filter(r => !r.ok).map(r => r.n).join(', ') : ' - badhu barobar chhe ✅'}</Alert>}
    </>}
  </Stack>;
}

/* ---------- new record ---------- */
function PartRow({ p, re }) {
  const set = (k, v) => { p[k] = v; re(); };
  const isMon = p.bk === 'mon';
  return <Paper variant="outlined" sx={{ p: 1.5, mb: 1, opacity: p.skip ? .45 : 1 }}>
    <Stack direction="row" justifyContent="space-between" alignItems="center"><b>{p.part}</b><FormControlLabel control={<Checkbox checked={p.skip} onChange={e => set('skip', e.target.checked)} />} label="Nathi" /></Stack>
    <Box sx={{ display: 'grid', gap: 1.2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: '1fr 1fr 1.3fr 1fr' }, alignItems: 'center' }}>
      <Autocomplete freeSolo options={BR_BRANDS[p.bk] || []} value={p.brand} onInputChange={(e, v) => set('brand', v)} renderInput={x => <TextField {...x} label="Brand" placeholder="Brand" />} />
      {isMon ? <Autocomplete freeSolo options={BR_INCH} value={p.spec} onInputChange={(e, v) => set('spec', v)} renderInput={x => <TextField {...x} label="Inch" placeholder={p.ph} />} /> : <TextField label="Spec / Model" placeholder={p.ph} value={p.spec} onChange={e => set('spec', e.target.value)} />}
      <Stack direction="row" gap={.5}><TextField fullWidth label="Serial No." placeholder="Serial (box par lakhelo)" autoComplete="off" inputProps={{ autoCapitalize: 'characters' }} value={p.serial} onChange={e => set('serial', e.target.value)} /><IconButton onClick={() => openScanner(c => set('serial', String(c).toUpperCase()), p.part + ' - Serial', async f => { await work(async () => { [p.dataUrl, p.thumb] = await shrinkPair(f, 1600, 0.85, 240, 0.7); re(); }); toast('Serial vanchayo nahi, photo save karyo', 'ok'); })}><QrCodeScannerIcon /></IconButton></Stack>
      <Stack direction="row" gap={1} alignItems="center">{p.thumb ? <img src={p.thumb} alt="" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8 }} /> : <span>-</span>}
        <Button size="small" variant="outlined" startIcon={<CameraAltIcon />} onClick={async () => { const f = await pickFile(true); if (f) work(async () => { [p.dataUrl, p.thumb] = await shrinkPair(f, 1600, 0.85, 240, 0.7); re(); if (!String(p.serial || '').trim()) { const c = await quickSerial(p.dataUrl); if (c) { p.serial = c; re(); toast('✅ Photo mathi serial: ' + c, 'ok'); return; } } toast('Photo li lidhi', 'ok'); }); }}>{p.thumb ? 'Fari' : 'Photo'}</Button>
        {p.thumb && <IconButton size="small" color="error" onClick={() => { p.dataUrl = ''; p.thumb = ''; re(); }}><CloseIcon fontSize="small" /></IconButton>}</Stack>
    </Box>
    
  </Paper>;
}
function NewRec({ st }) {
  const [, setN] = useState(0); const re = () => setN(n => n + 1); st.re = re;
  if (!st.kind) return <Box><Typography fontWeight={800} sx={{ mb: 1.5 }}>What did you sell?</Typography>
    <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4,1fr)' } }}>{BR_KINDS.map(k => <Button key={k[0]} variant="outlined" sx={{ flexDirection: 'column', py: 2, textTransform: 'none' }} onClick={() => { st.kind = k[0]; st.parts = brParts(k[0]); re(); }}><b>{k[1]}</b><small>{k[2]}</small></Button>)}</Box></Box>;
  const H = (k, v) => { st[k] = v; re(); };
  return <Stack gap={1.5}>
    <Alert severity="info"><b>{kindName(st.kind)}</b> &nbsp; <Button size="small" onClick={() => { st.kind = ''; re(); }}>badlo</Button></Alert>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5}><TextField fullWidth label="Customer nu naam *" value={st.cn} onChange={e => H('cn', e.target.value)} autoComplete="off" /><TextField fullWidth label="Mobile" inputProps={{ inputMode: 'numeric', maxLength: 16 }} value={st.cm} onChange={e => H('cm', mob10(e.target.value))} autoComplete="off" /></Stack>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5}><Autocomplete fullWidth freeSolo autoHighlight options={brTitles()} inputValue={st.ti || ''} onInputChange={(e, x) => H('ti', x)} onBlur={() => brRemember(st.ti)} renderInput={p => <TextField {...p} label="Brand / Title (example: Dell, i5 PC)" />} /><TextField fullWidth label="Note" value={st.no} onChange={e => H('no', e.target.value)} /></Stack>
    {st.kind !== 'OTHER' && <Box sx={{ p: 1.5, borderRadius: 2, border: '2px solid ' + (st.ch ? '#16a34a' : '#dc2626'), bgcolor: st.ch ? '#f0fdf4' : '#fef2f2' }}>
      <Stack direction="row" gap={1.5} alignItems="center" flexWrap="wrap">
        {st.ch ? <img src={st.cht} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8 }} /> : null}
        <Box sx={{ flex: 1, minWidth: 180 }}><Typography fontWeight={800}>📄 Amaru Challan no photo * {isAdmin() ? '(Admin ne jaruri nathi)' : '(jaruri)'}</Typography><Typography variant="caption">{st.ch ? 'Challan photo add thayo ✅' : (isAdmin() ? 'Admin: challan vagar pan Save thay.' : 'Challan photo vagar Save nahi thay.')}</Typography></Box>
        <Button variant="contained" color={st.ch ? 'success' : 'error'} startIcon={<CameraAltIcon />} onClick={async () => { const f = await pickFile(true); if (!f) return; await work(async () => { const [d, t] = await shrinkPair(f, 1800, 0.85, 240, 0.7); st.ch = d; st.cht = t; }); re(); }}>{st.ch ? 'Photo badlo' : 'Challan photo pado'}</Button>
      </Stack>
    </Box>}
    {st.parts.length ? st.parts.map(p => <PartRow key={p.id} p={p} re={re} />) : <Alert severity="info">Neeche "Photo thi part umero" (serial na hoy to) ke "+ Part umero" dabavo.</Alert>}
    {st.kind === 'LAPTOP' && <Box><Typography variant="caption" fontWeight={700}>Laptop na part (badlelo hoy to dabavo):</Typography>
      <Stack direction="row" gap={.75} flexWrap="wrap" sx={{ mt: .5 }}>{BR_LAPP.map(n => <Chip key={n} label={'+ ' + n} variant="outlined" onClick={() => { st.parts.push({ id: ++UID, part: n, bk: 'oth', ph: '', brand: '', spec: '', serial: '', dataUrl: '', thumb: '', skip: false }); re(); }} />)}</Stack></Box>}
    <Stack direction="row" gap={1} flexWrap="wrap"><Button variant="contained" startIcon={<CameraAltIcon />} onClick={async () => { const f = await pickFile(true); if (!f) return; const n = await promptBox('Part nu naam? (example: Cabinet, SMPS, UPS)', 'Cabinet'); if (!n || !n.trim()) return; const row = { id: ++UID, part: n.trim().slice(0, 40), bk: 'oth', ph: '', brand: '', spec: '', serial: '', dataUrl: '', thumb: '', skip: false }; if (f) await work(async () => { [row.dataUrl, row.thumb] = await shrinkPair(f, 1600, 0.85, 240, 0.7); row.serial = await quickSerial(row.dataUrl); }); st.parts.push(row); re(); if (row.serial) toast('✅ Photo mathi serial: ' + row.serial, 'ok'); }}>Photo thi part umero (serial na hoy to)</Button>
    <Button variant="outlined" onClick={async () => { const n = await promptBox('Part nu naam? (example: Webcam, UPS, Printer)', 'Part'); if (n && n.trim()) { st.parts.push({ id: ++UID, part: n.trim().slice(0, 40), bk: 'oth', ph: '', brand: '', spec: '', serial: '', dataUrl: '', thumb: '', skip: false }); re(); } }}>+ Part umero</Button></Stack>
  </Stack>;
}
function brNew(st0) {
  const st = st0 || { kind: '', parts: [], cn: '', cm: '', ti: '', no: '' };
  openDialog('New Build Record', () => <NewRec st={st} />, {
    maxWidth: 'lg', sticky: true, actions: close => <Button variant="contained" onClick={() => {
      if (!st.kind) return toast('First choose what you sold above (Complete Set / CPU Only / Other Part ...).', 'bad');
      if (String(st.cn || '').trim().length < 2) return toast('Customer nu naam lakho.', 'bad');
      if (!st.ch && st.kind !== 'OTHER' && !isAdmin()) return toast('Amaru Challan no photo jaruri chhe. Pehla challan no photo pado.', 'bad');
      const parts = st.parts.filter(x => !x.skip);
      if (!parts.length) return toast('Ek part to joiye. "+ Part umero" dabavi ne part nu naam lakho (example: Zebronics Cabinet), pachi serial ke photo nakho.', 'bad');
      if (!parts.some(x => String(x.serial || '').trim() || x.dataUrl)) return toast('Kam se kam ek part ma serial number ke photo nakho.', 'bad');
      const payload = { kind: st.kind, title: st.ti, note: st.no, customer: { name: st.cn, mobile: st.cm }, parts: parts.concat(st.ch ? [{ part: 'Challan', brand: '', spec: '', serial: '', dataUrl: st.ch, thumb: st.cht }] : []).map(x => ({ part: x.part, brand: x.brand, spec: x.spec, serial: x.serial, dataUrl: x.dataUrl || undefined, thumbUrl: x.dataUrl ? x.thumb : undefined })) };
      lastSt = st; close(); brBgSave(payload, rid());
    }}>Save</Button>
  });
}

/* ---------- open record ---------- */
const BR_PH = {};
function FullPhoto({ partId, thumb }) {
  const [src, setSrc] = useState(BR_PH[partId] || thumb || ''), [err, setErr] = useState(''), [done, setDone] = useState(!!BR_PH[partId]);
  useEffect(() => { if (BR_PH[partId]) return; api('brec.photo', { partId }).then(s => { BR_PH[partId] = s; setSrc(s); setDone(true); }, e => setErr(e.message)); }, []);
  /* turn the picture (view only, nothing is saved) */
  const rot = deg => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'), q = Math.abs(deg) % 180 === 90; c.width = q ? im.naturalHeight : im.naturalWidth; c.height = q ? im.naturalWidth : im.naturalHeight; const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.rotate(deg * Math.PI / 180); x.drawImage(im, -im.naturalWidth / 2, -im.naturalHeight / 2); try { setSrc(c.toDataURL('image/jpeg', .92)); } catch (e) { } }; im.src = src; };
  return <><img src={src} alt="" style={{ width: done ? 'auto' : '100%', maxWidth: '100%', display: 'block', margin: '0 auto', borderRadius: 8, filter: done ? '' : 'blur(2px)' }} />{done && <Box sx={{ textAlign: 'center', mt: 1 }}><Button size="small" variant="outlined" sx={{ mr: 1 }} onClick={() => rot(-90)}>↺ Dabe fervo</Button><Button size="small" variant="outlined" sx={{ mr: 1 }} onClick={() => rot(90)}>↻ Jamne fervo</Button><Button size="small" onClick={() => { const w = window.open(); if (w) w.document.write('<img src="' + src + '" style="max-width:none">'); }}>🔍 Moto joyo (navi tab)</Button></Box>}{!done && <Alert severity={err ? 'error' : 'info'}>{err || 'Poora photo load thay che...'}</Alert>}</>;
}
export async function openBrec(id) {
  const wait = openDialog(id, () => <Loading />, { maxWidth: 'lg' });
  let b; try { b = await api('brec.get', { id }); } catch (e) { wait.close(); return toast(e.message, 'bad'); }
  wait.close();
  const pp = {}; try { const pr = await api('part.pending', {}, { loader: false, fresh: true }); (pr.rows || []).filter(x => x.target === 'BREC' && x.targetId === b.recId).forEach(x => { pp[String(x.serial || '').toUpperCase().replace(/\s+/g, '')] = x; }); } catch (e) { }
  const ppOf = x => pp[String(x.serial || '').toUpperCase().replace(/\s+/g, '')], ppN = (b.parts || []).filter(x => x.status !== 'Replaced' && ppOf(x)).length;
  const sp = x => x.part === 'Monitor' && /^[\d.]+$/.test(x.spec) ? x.spec + ' inch' : x.spec;
  const dl = openDialog(b.recId + ' · ' + kindName(b.kind), () => <>
    <Alert severity="info"><b>{b.customer.name}</b>{b.customer.mobile ? ' · ' + b.customer.mobile : ''}<br /><small>Banavyu: <b>{b.by}</b> · {dtm('', b.createdAt)}{b.title ? ' · ' + b.title : ''}{b.note ? ' · ' + b.note : ''}</small></Alert>
    {ppN > 0 && <Alert severity="error" sx={{ mt: 1, fontWeight: 700 }}>⏳ Aa record ma {ppN} serial ni <b>Purchase pending</b> chhe. Purchase ma entry karo etle serial jodai jase.</Alert>}
    {b.status === 'Cancelled' ? <Alert severity="error" sx={{ mt: 1 }}><b>Aa record Cancel thayelo che.</b> Serial pachha free che. History sachvayeli che.</Alert>
      : <Stack direction="row" gap={1} flexWrap="wrap" sx={{ my: 1.5 }}><Button variant="contained" startIcon={<AddIcon />} onClick={() => brAdd(b, dl)}>Part add</Button>{(isAdmin() || isAcct()) && <Button variant="contained" color="success" onClick={() => openBrecSale(b)}>🧾 Sales Entry banavo (stock sathe - shop mate)</Button>}{(isAdmin() || isAcct()) && <Button variant="contained" sx={{ bgcolor: '#0b1f4b' }} onClick={() => openBrecBill(b)}>📄 Customer Bill (stock vagar)</Button>}{(isAdmin() || isAcct()) && <Button variant="outlined" color="secondary" onClick={() => brCust(b, dl)}>✎ Naam/Mobile badlo</Button>}{isAdmin() && <Button variant="outlined" onClick={() => brCancel(b, dl)}>Cancel Record</Button>}</Stack>}
    {isAdmin() && <Box sx={{ mb: 1.5 }}><Button variant="outlined" color="error" onClick={() => brDelete(b, dl)}>Delete Record</Button></Box>}
    {b.status !== 'Cancelled' && (isAdmin() || isAcct()) && b.parts.some(x => !x.serial && x.part !== 'Challan' && x.part !== 'Hisab Bill') && <Button variant="contained" sx={{ mb: 1, mr: 1 }} onClick={() => { const todo = b.parts.filter(x => !x.serial && x.part !== 'Challan' && x.part !== 'Hisab Bill'); work(async () => { if (!(await confirmBox(todo.length + ' part ne serial banavu ane sticker print karu?'))) return; const sns = makeOwnSerials(todo.length, []), out = []; for (let i = 0; i < todo.length; i++) { const x = todo[i]; await api('brec.change', { partId: x.partId, serial: sns[i], brand: x.brand, spec: x.spec, note: 'Own serial' }, { rid: rid(), loader: true }); out.push({ name: x.part + (x.brand ? ' ' + x.brand : ''), serial: sns[i] }); } printOwnStickers(out); dl.close(); refresh(); openBrec(b.recId); }); }}>🔢 Badha ne serial banavo + print ({b.parts.filter(x => !x.serial && x.part !== 'Challan' && x.part !== 'Hisab Bill').length})</Button>}
    {b.status !== 'Cancelled' && b.parts.some(x => !x.serial && x.thumb) && <Button variant="contained" color="success" sx={{ mb: 1 }} onClick={() => brReadSerials(b, b.parts.filter(x => !x.serial && x.thumb), dl)}>🔍 Badha ni photo thi serial vancho ({b.parts.filter(x => !x.serial && x.thumb).length})</Button>}
    {b.status !== 'Cancelled' && b.parts.some(x => x.serial && x.thumb) && <Button variant="outlined" color="success" sx={{ mb: 1, ml: 1 }} onClick={() => brReadSerials(b, b.parts.filter(x => x.serial && x.thumb), dl)}>🔁 Jooni serial pharithi vancho ({b.parts.filter(x => x.serial && x.thumb).length})</Button>}
    <TableContainer component={Paper} variant="outlined"><Table size="small"><TableHead><TableRow><TableCell><b>Part</b></TableCell><TableCell><b>Serial</b></TableCell><TableCell><b>Photo</b></TableCell></TableRow></TableHead>
      <TableBody>{b.parts.map(x => <TableRow key={x.partId}><TableCell><b>{x.part}</b>{x.brand && <><br /><small>{x.brand}</small></>}{ppOf(x) && <><br /><Chip size="small" color="error" label="⏳ Purchase pending" sx={{ mt: .5, fontWeight: 700 }} /></>}{sp(x) && <><br /><small>{sp(x)}</small></>}{x.changedFrom && <><br /><small style={{ color: '#b45309' }}>Badlayu: {x.by} · {dtm('', x.at)}</small></>}{(isAdmin() || isAcct()) && b.status !== 'Cancelled' && <><br /><TextField size="small" type="number" label="Price ₹" defaultValue={brPriceGet(x.partId)} onChange={e => brPriceSet(x.partId, e.target.value)} inputProps={{ inputMode: 'decimal' }} sx={{ mt: .8, width: 130 }} /></>}
        {b.status !== 'Cancelled' && <><br /><Button size="small" variant="outlined" sx={{ mt: .5 }} onClick={() => brChange(b, x, dl)}>Badlo</Button>{isAdmin() && <Button size="small" variant="outlined" color="error" sx={{ mt: .5, ml: .5 }} onClick={() => brPartDel(b, x, dl)}>🗑 Kadhi nakho</Button>}</>}</TableCell>
        <TableCell>{x.serial ? <><b>{x.serial}</b><br /><Button size="small" variant="outlined" sx={{ mt: .5 }} onClick={() => printOwnStickers([{ name: x.part + (x.brand ? ' ' + x.brand : ''), serial: x.serial }])}>🖨️ Sticker print</Button>{b.status !== 'Cancelled' && <><br /><Button size="small" variant="outlined" color="warning" sx={{ mt: .5 }} onClick={() => brSerialEdit(b, x, dl)}>✎ Serial sudharo</Button>{b.status !== 'Cancelled' && (isAdmin() || isAcct()) && <><br /><Button size="small" variant="outlined" color="secondary" sx={{ mt: .5 }} onClick={() => brPaste(b, x, dl)}>📋 Screenshot paste karo</Button></>}{x.thumb && <><br /><Button size="small" variant="contained" color="success" sx={{ mt: .5 }} onClick={() => brReadSerials(b, [x], dl)}>🔍 Photo thi pharithi vancho</Button></>}</>}</> : <><small>Serial nathi</small>{b.status !== 'Cancelled' && (isAdmin() || isAcct()) && <><br /><Button size="small" variant="outlined" color="secondary" sx={{ mt: .5 }} onClick={() => brPaste(b, x, dl)}>📋 Screenshot paste karo</Button></>}{b.status !== 'Cancelled' && <><br /><Button size="small" variant="outlined" color="warning" sx={{ mt: .5 }} onClick={() => brSerialEdit(b, x, dl)}>✍️ Serial hath thi lakho</Button></>}{b.status !== 'Cancelled' && x.thumb && <><br /><Button size="small" variant="contained" color="success" sx={{ mt: .5 }} onClick={() => brReadSerials(b, [x], dl)}>🔍 Photo thi serial vancho</Button></>}{b.status !== 'Cancelled' && <><br /><Button size="small" variant="contained" sx={{ mt: .5 }} onClick={() => work(async () => { const sn = makeOwnSerials(1, [])[0]; await api('brec.change', { partId: x.partId, serial: sn, brand: x.brand, spec: x.spec, note: 'Own serial' }, { rid: rid(), loader: true }); printOwnStickers([{ name: x.part + (x.brand ? ' ' + x.brand : ''), serial: sn }]); dl.close(); refresh(); openBrec(b.recId); })}>🔢 Serial banavo + print</Button></>}</>}</TableCell>
        <TableCell><Stack direction="row" gap={1} alignItems="center">{x.thumb ? <img src={x.thumb} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, cursor: 'pointer' }} onClick={() => openDialog('Photo', () => <FullPhoto partId={x.partId} thumb={x.thumb} />, { maxWidth: 'lg' })} /> : <small>Photo nathi</small>}
          {b.status !== 'Cancelled' && <Button size="small" variant="outlined" startIcon={<CameraAltIcon />} onClick={() => brSetPhoto(b, x, dl)}>{x.thumb ? 'Photo badlo' : 'Photo umero'}</Button>}</Stack></TableCell></TableRow>)}</TableBody></Table></TableContainer>
    {b.history.length > 0 && <><Typography fontWeight={800} sx={{ mt: 2, mb: 1 }}>Juna (badlayela) part</Typography><DataTable rows={b.history} cols={[{ h: 'Part', k: x => x.part }, { h: 'Serial', k: x => x.serial || '-' }, { h: 'Photo', k: x => x.thumb ? <img src={x.thumb} alt="" title="Juno photo - click karo" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, cursor: 'pointer' }} onClick={() => openDialog('Juno photo: ' + x.part, () => <FullPhoto partId={x.partId} thumb={x.thumb} />, { maxWidth: 'lg' })} /> : '-' }, { h: 'When', k: x => <small>{dtm('', x.at)}<br />{x.by}</small> }]} /></>}
  </>, { maxWidth: 'lg' });
  /* auto: parts that have a photo but no serial are read once per record per session; the owner still confirms before anything is saved */
  const todo = b.parts.filter(x => !x.serial && x.thumb);
  if (false && (isAdmin() || isAcct()) && b.status !== 'Cancelled' && todo.length && !BR_AUTO.has(b.recId)) {   /* 30 Dec (owner): no auto box on open; serial is read when the photo is taken, old records use the button */ BR_AUTO.add(b.recId); try { localStorage.setItem('ccBrAuto', JSON.stringify([...BR_AUTO].slice(-400))); } catch (e) { } setTimeout(() => brReadSerials(b, todo, dl), 400); }
}
const BR_AUTO = new Set((() => { try { return JSON.parse(localStorage.getItem('ccBrAuto') || '[]'); } catch (e) { return []; } })());
/* add / change only the photo of a part (serial stays same). Old photo stays safe in Drive. */
async function brSetPhoto(b, x, parent) {
  const f = await pickFile(true); if (!f) return;
  await work(async () => {
    const [du, th] = await shrinkPair(f, 1600, 0.85, 240, 0.7);
    await api('brec.setphoto', { partId: x.partId, dataUrl: du, thumbUrl: th }, { rid: rid(), loader: true });
    delete BR_PH[x.partId]; toast('Photo save thayo ✓', 'ok'); parent.close(); openBrec(b.recId);
  });
}
function PhotoPick({ v, onSerial }) {
  const [, setN] = useState(0);
  return <Stack direction="row" gap={1} alignItems="center">{v.th ? <img src={v.th} alt="" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8 }} /> : <span>-</span>}
    <Button variant="outlined" startIcon={<CameraAltIcon />} onClick={async () => { const f = await pickFile(true); if (f) work(async () => { [v.du, v.th] = await shrinkPair(f, 1600, 0.85, 240, 0.7); setN(n => n + 1); if (!String(v.serial || '').trim()) { const c = await quickSerial(v.du); if (c) { v.serial = c; toast('✅ Photo mathi serial: ' + c, 'ok'); if (onSerial) onSerial(c); } } }); }}>Photo</Button></Stack>;
}
/* "Kharid: 12 Dec 2026 · ₹1,200" (the server sends the price to the owner only) */
const buyTxt = (p, short) => { const m = String(p.buyDate || '').match(/^(\d{4})-(\d\d)-(\d\d)/); if (!m) return ''; return (short ? '' : 'Kharid: ') + (+m[3]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1] + ' ' + m[1] + (isAdmin() && p.buyPrice !== undefined ? ' · ' + (+p.buyPrice > 0 ? '₹' + Number(p.buyPrice).toLocaleString('en-IN') : 'bhav nathi') : ''); };
function SerialField({ v, k, label, search, onHit }) {
  const [, setN] = useState(0), [rows, setRows] = useState([]), [free, setFree] = useState(null), tx = useRef(''), af = useRef(null);
  /* product known -> its brand and name go in the boxes too (remembered, so a changed serial does not keep the old product's name) */
  const fillName = (p, code) => {
    const part0 = v.part, nm = String(p.Name || ''); if (!v.part) v.part = p.Category || p.Name;
    v.brand = p.Brand || ''; v.spec = p.Model || (p.Brand && nm.toLowerCase().startsWith(String(p.Brand).toLowerCase()) ? nm.slice(String(p.Brand).length).trim() : nm) || nm;
    af.current = { code: String(code || '').trim().toUpperCase(), brand: v.brand, spec: v.spec, part: part0 ? null : v.part };
  };
  /* name typed here (not a serial): show matching products; pick one and its free serial(s) fill in */
  useEffect(() => {
    if (!search) return;
    const t = String(v[k] || '').trim(); if (t === tx.current) return;
    if (t.length < 3) { setRows([]); return; }
    let on = true; const h = setTimeout(() => { api('prod.quick', { q: t, buy: 1 }, { loader: false }).then(r => on && setRows((r || []).slice(0, 15))).catch(() => { }); }, 450);
    return () => { on = false; clearTimeout(h); };
  }, [v[k]]);
  /* serial typed/scanned here: if the system knows it, fill part / brand / spec by itself */
  useEffect(() => {
    if (!onHit) return;
    const t = String(v[k] || '').trim().toUpperCase(), a = af.current;
    if (a && a.code && a.code !== t) { if (v.brand === a.brand && v.spec === a.spec) { v.brand = ''; v.spec = ''; if (a.part && v.part === a.part) v.part = ''; onHit(null); } af.current = null; }
    if (t.length < 4 || /\s/.test(t) || !/\d/.test(t)) return;
    let on = true; const h = setTimeout(() => { api('scan', { code: t }, { loader: false }).then(r => {
      if (!on || !r || r.kind === 'UNKNOWN' || !r.product) return;
      if (t.length < 6 && !(r.kind === 'ITEM' && r.item && String(r.item.serial || '').toUpperCase() === t)) return;   /* short text: only an exact serial counts */
      const p = r.product; fillName(p, t);
      tx.current = v[k]; setRows([]); onHit(p); toast('✅ ' + p.Name, 'ok');
    }).catch(() => { }); }, 500);
    return () => { on = false; clearTimeout(h); };
  }, [v[k]]);
  const pick = async p => {
    setRows([]); const id = p.ProductID;
    try {
      const r = (await api('serial.free', { productId: id, buy: 1 }, { loader: false })) || [];
      r.sort((a, c) => (a.buyDate || '9999') < (c.buyDate || '9999') ? -1 : (a.buyDate || '9999') > (c.buyDate || '9999') ? 1 : 0);   /* oldest piece first */
      /* the typed product name must not stay in the serial box: serial comes in, or the box is empty */
      if (r.length === 1) { v[k] = String(r[0].serial || r[0].itemId); tx.current = v[k]; fillName(p, v[k]); setFree(null); toast('✅ ' + p.Name + ' — serial ane naam bharyu', 'ok'); }
      else { v[k] = ''; tx.current = ''; fillName(p, ''); if (r.length > 1) setFree({ name: p.Name, list: r, p }); else { setFree(null); toast(p.Name + ' no free serial stock ma nathi. Naam bharyu chhe, serial jate lakho.', 'bad'); } }
      if (onHit) onHit(p);
    } catch (e) { toast('Serial malya nahi', 'bad'); }
    setN(n => n + 1);
  };
  return <Stack gap={.6}><Stack direction="row" gap={.5}><TextField fullWidth label={label} autoComplete="off" inputProps={{ autoCapitalize: 'characters' }} value={v[k]} onChange={e => { v[k] = e.target.value; setN(n => n + 1); }} /><IconButton onClick={() => openScanner(c => { v[k] = String(c).toUpperCase(); setN(n => n + 1); }, 'Serial')}><QrCodeScannerIcon /></IconButton></Stack>
    {search && rows.length > 0 && <Paper variant="outlined" sx={{ maxHeight: 300, overflow: 'auto' }}>{rows.map(p => <Box key={p.ProductID} onClick={() => pick(p)} sx={{ px: 1.2, py: .8, cursor: 'pointer', borderBottom: '1px solid #eee', '&:hover': { bgcolor: '#f1f5f9' } }}><Typography variant="body2" sx={{ fontWeight: 700 }}>{p.Name}</Typography><Typography variant="caption" sx={{ display: 'block', color: +p.available > 0 ? '#15803d' : '#b91c1c', fontWeight: 600 }}>{+p.available > 0 ? '🟢' : '🔴'} Stock: {+p.available || 0}<span style={{ color: '#475569' }}> · {buyTxt(p) || 'Kharid entry nathi'}</span></Typography></Box>)}</Paper>}
    {search && free && <Box><Typography variant="caption" sx={{ fontWeight: 700 }}>{free.name}: serial tap karo (juno piece pehla)</Typography><Stack direction="row" gap={.6} flexWrap="wrap">{free.list.slice(0, 30).map(x => <Chip key={x.itemId} clickable color="primary" variant="outlined" label={(x.serial || x.itemId) + (x.buyDate ? ' · ' + buyTxt(x, 1) : '')} onClick={() => { v[k] = String(x.serial || x.itemId); tx.current = v[k]; if (free.p) fillName(free.p, v[k]); setFree(null); setN(n => n + 1); if (onHit) onHit(free.p); }} />)}</Stack></Box>}</Stack>;
}
/* read the manufacturer serial (barcode) from the saved part photos and fill it in; old state stays in history */
async function brReadSerials(b, parts, parent) {
  const found = [], miss = [], P = { n: 0, t: parts.length, name: 'Photo laavu chhu…' }, subs = new Set(), closeRef = {};
  const tick = o => { Object.assign(P, o); subs.forEach(f => f({ ...P })); };
  openDialog('Photo thi serial vanchu chhu…', close => { closeRef.c = close; const Body = () => { const [p, setP] = useState({ ...P }); useEffect(() => { subs.add(setP); return () => subs.delete(setP); }, []); return <Stack gap={1.2} alignItems="center" sx={{ py: 2 }}><Loading /><b>{p.n} / {p.t} part vanchya</b><small>{p.name}</small><small style={{ color: '#64748b' }}>Je serial male te have thi bharase. Raah na jovi hoy to Bandh karo.</small></Stack>; }; return <Body />; }, { maxWidth: 'xs', sticky: true, actions: close => <Button color="inherit" onClick={() => { closeRef.stop = true; close(); }}>Bandh karo</Button> });
  /* all photos are fetched together, then read one by one (each part max 15 s) */
  /* 3 photos are fetched at a time (9+ together timed out), each is read fast first; only misses get the slow deep search */
  const getPic0 = x => api('brec.photo', { partId: x.partId }, { loader: false }).catch(() => null), getPic = x => Promise.race([getPic0(x), new Promise(r => setTimeout(() => r(null), 20000))]);   /* 30 Dec: one slow photo never blocks the box */
  const cap = (pr, ms) => Promise.race([pr, new Promise(r => setTimeout(() => r(''), ms))]);
  const clean = c => String(c || '').trim().toUpperCase().replace(/\s+/g, ''), okc = c => c && c.length >= 4 && !/^HTTPS?:/.test(c);
  const pics = new Array(parts.length), pend = {}; let nxt = 0, done = 0;
  const start = () => { while (nxt < parts.length && Object.keys(pend).length < 3) { const j = nxt++; pend[j] = getPic(parts[j]).then(du => { pics[j] = du; delete pend[j]; }); } };
  start();
  const left = []; let same = 0;
  for (let i = 0; i < parts.length; i++) {
    if (closeRef.stop) break;
    const x = parts[i]; while (pics[i] === undefined) { start(); await Promise.race(Object.values(pend)); }
    tick({ n: done, name: x.part }); const du = pics[i];
    if (!du) { miss.push(x.part); done++; start(); continue; }
    let code = ''; try { code = clean(await cap(barcodeFromImage(du, true), 4000)); } catch (e) { }
    if (okc(code) && code !== clean(x.serial)) found.push({ x, code, du }); else if (okc(code)) { same++; } else left.push({ x, du });
    done++; start();
  }
  for (const L of left) {
    if (closeRef.stop) break;
    tick({ n: parts.length - left.length + left.indexOf(L), name: L.x.part + ' (fari tapaso)' });
    let code = ''; try { code = clean(await cap(barcodeFromImage(L.du), 6000)); } catch (e) { }
    if (okc(code) && code !== clean(L.x.serial)) found.push({ x: L.x, code, du: L.du }); else if (okc(code)) same++; else miss.push(L.x.part);
  }
  tick({ n: parts.length, name: 'Puru thayu' }); try { if (!closeRef.stop) closeRef.c && closeRef.c(); } catch (e) { }
  if (closeRef.stop && !found.length) return;
  if (!found.length && same) return toast('Photo ma je serial che te j pehla thi lakhelo che (' + same + ' part) — kai badalvanu nathi.', 'ok');
  if (!found.length) return toast('Photo ma barcode vanchay nahi (' + miss.join(', ') + '). ✎ Serial thi hath thi lakho.', 'bad');
  const sel = {}; found.forEach(f => { sel[f.x.partId] = true; });
  const saveAll = close => work(async () => { let n = 0; for (const f of found) if (sel[f.x.partId]) { await api('brec.change', { partId: f.x.partId, serial: f.code, brand: f.x.brand, spec: f.x.spec, note: 'Photo thi serial', dataUrl: f.du, thumbUrl: f.x.thumb }, { rid: rid(), loader: true }); n++; } toast(n + ' serial save thaya ✓', 'ok'); close(); parent.close(); openBrec(b.recId); });
  openDialog('Photo thi malya serial', close => { const Body = () => { const [, bump] = useState(0); return <Stack gap={1}>
    {found.map(f => <FormControlLabel key={f.x.partId} control={<Checkbox checked={!!sel[f.x.partId]} onChange={e => { sel[f.x.partId] = e.target.checked; bump(n => n + 1); }} />} label={<span><b>{f.x.part}</b>{f.x.serial ? <small style={{ color: '#b45309' }}> (juno: {f.x.serial})</small> : null}: <b style={{ color: '#15803d' }}>{f.code}</b></span>} />)}
    {miss.length > 0 && <Alert severity="warning">Aa ma barcode na malyo (hath thi lakho): {miss.join(', ')}</Alert>}
    <Button variant="contained" onClick={() => saveAll(close)}>✓ Serial save karo</Button></Stack>; }; return <Body />; }, { maxWidth: 'sm', sticky: true, actions: close => <><Button color="inherit" onClick={close}>Cancel</Button><Button variant="contained" color="success" onClick={() => saveAll(close)}>✓ Serial save karo</Button></> });
}
/* quick serial correction: same part, new serial. The old serial stays in history; the photo is carried over. */
async function brSerialEdit(b, part, parent) {
  const n = await promptBox('Serial sudharo · juno: ' + (part.serial || '-'), 'Sacho serial no.', part.serial || '');
  if (n === null || n === undefined) return;
  const serial = String(n).trim().toUpperCase().replace(/\s+/g, '');
  if (!serial) return toast('Serial lakho', 'bad');
  if (serial === String(part.serial || '').toUpperCase()) return toast('Serial same che', 'bad');
  work(async () => {
    let du, th; if (part.thumb) { try { du = await api('brec.photo', { partId: part.partId }, { loader: false }); th = part.thumb; } catch (e) { du = undefined; } }
    await api('brec.change', { partId: part.partId, serial, brand: part.brand, spec: part.spec, note: 'Serial sudharyo', dataUrl: du || undefined, thumbUrl: du ? th : undefined }, { rid: rid(), loader: true });
    toast('Serial sudharyo: ' + serial, 'ok'); parent.close(); openBrec(b.recId);
  });
}
function brChange(b, part, parent) {
  const v = { serial: '', brand: part.brand, spec: part.spec, note: '', du: '', th: '' };
  const Body = () => { const [, tk] = useState(0); return <Stack gap={1.5} sx={{ pt: 1 }}>
    <Alert severity="info">Juno serial: <b>{part.serial || 'photo'}</b> (history ma rahse)</Alert>
    <SerialField v={v} k="serial" label="Navo Serial No." />
    <Stack direction="row" gap={1.5}><TextField fullWidth label="Brand" defaultValue={v.brand} onChange={e => { v.brand = e.target.value; }} /><TextField fullWidth label="Spec" defaultValue={v.spec} onChange={e => { v.spec = e.target.value; }} /></Stack>
    <Box><Typography variant="subtitle2">Photo</Typography><PhotoPick v={v} onSerial={() => tk(n => n + 1)} /></Box>
    <TextField label="Karan (note)" placeholder="example: kharab thayu" onChange={e => { v.note = e.target.value; }} />
  </Stack>; };
  openDialog('Badlo: ' + part.part, () => <Body />, {
    maxWidth: 'sm', sticky: true, actions: close => <Button variant="contained" onClick={() => work(async () => {
      const serial = v.serial.trim(); if (!serial && !v.du) throw new Error('Navo serial ke photo nakho.');
      await api('brec.change', { partId: part.partId, serial, brand: v.brand, spec: v.spec, note: v.note, dataUrl: v.du || undefined, thumbUrl: v.du ? v.th : undefined }, { rid: rid(), loader: true });
      toast('Part badlayo', 'ok'); close(); parent.close(); openBrec(b.recId);
    })}>Save</Button>
  });
}
function brAdd(b, parent) {
  const v = { part: '', serial: '', brand: '', spec: '', du: '', th: '' };
  const names = [...new Set(BR_SET.map(x => x[0]).concat(['Charger', 'Other']))];
  const Body = () => { const [, tk] = useState(0); return <Stack gap={1.5} sx={{ pt: 1 }}>
    <Alert severity="info">Navo part add thase. Juna parts ne kai nahi thay. Serial lakho to part, brand ane naam jate aavi jashe.</Alert>
    <Autocomplete freeSolo options={names} inputValue={v.part} onInputChange={(e, x) => { v.part = x; tk(n => n + 1); }} renderInput={x => <TextField {...x} label="Part" placeholder="example: Mouse" />} />
    <SerialField v={v} k="serial" label="Serial No. (ke product nu naam lakho)" search onHit={() => tk(n => n + 1)} />
    <Stack direction="row" gap={1.5}><TextField fullWidth label="Brand" value={v.brand} onChange={e => { v.brand = e.target.value; tk(n => n + 1); }} /><TextField fullWidth label="Spec / inch" value={v.spec} onChange={e => { v.spec = e.target.value; tk(n => n + 1); }} /></Stack>
    <Box><Typography variant="subtitle2">Photo (jo serial na hoy)</Typography><PhotoPick v={v} onSerial={() => tk(n => n + 1)} /></Box>
  </Stack>; };
  openDialog('Part add: ' + b.recId, () => <Body />, {
    maxWidth: 'sm', sticky: true, actions: close => <Button variant="contained" onClick={() => {
      const part = v.part.trim(), serial = v.serial.trim();
      if (!part) return toast('Part nu naam lakho.', 'bad');
      const payload = { id: b.recId, parts: [{ part, serial, brand: v.brand, spec: v.spec, dataUrl: v.du || undefined, thumbUrl: v.du ? v.th : undefined }] };
      close(); parent.close(); brBgSave(payload, rid(), 'brec.add', b.recId + ' · ' + part);
    }}>Save</Button>
  });
}
function brCust(b, parent) {
  const v = { n: (b.customer || {}).name || '', m: (b.customer || {}).mobile || '' };
  openDialog('Naam/Mobile badlo: ' + b.recId, () => <Stack gap={1.5}><Alert severity="info">Juno: <b>{v.n || '-'}</b>{v.m ? ' · ' + v.m : ''}. Juni vigat record ni Note ma ane history ma saachvase.</Alert>
    <TextField label="Customer nu naam *" defaultValue={v.n} onChange={e => { v.n = e.target.value; }} autoFocus />
    <TextField label="Mobile (10 aankda)" defaultValue={v.m} inputProps={{ inputMode: 'numeric' }} onChange={e => { v.m = e.target.value; }} /></Stack>, {
    maxWidth: 'sm', sticky: true, actions: close => <Button variant="contained" onClick={() => work(async () => {
      const n = v.n.trim(), m = String(v.m || '').replace(/\D/g, '').slice(-10);
      if (n.length < 2) throw new Error('Customer nu naam lakho.');
      if (m && m.length !== 10) throw new Error('Mobile 10 aankda no lakho.');
      const r = await api('brec.cust', { id: b.recId, name: n, mobile: m }, { rid: rid(), loader: true });
      toast(r && r.same ? 'Kai badlav nathi' : 'Naam/Mobile badlai gayu', 'ok'); close(); parent.close(); if (S.route === 'brec') refresh(); openBrec(b.recId);
    })}>Save</Button>
  });
}
function brCancel(b, parent) {
  let reason = '';
  openDialog('Cancel Record: ' + b.recId, () => <Stack gap={1.5}><Alert severity="error">Record delete nathi thatu. Cancelled thase, history rahese ane tena serial pachha free thai jashe.</Alert><TextField label="Karan (jaruri)" placeholder="example: duplicate save thayu" onChange={e => { reason = e.target.value; }} /></Stack>, {
    maxWidth: 'sm', sticky: true, actions: close => <Button variant="contained" onClick={() => work(async () => {
      if (reason.trim().length < 2) throw new Error('Karan lakho.');
      await api('brec.cancel', { id: b.recId, reason: reason.trim() }, { rid: rid(), loader: true });
      toast('Record cancel thayo', 'ok'); close(); parent.close(); if (S.route === 'brec') refresh(); openBrec(b.recId);
    })}>Cancel Record</Button>
  });
}
function brDelete(b, parent) {
  let reason = '';
  openDialog('Delete Record: ' + b.recId, () => <Stack gap={1.5}><Alert severity="error"><b>{b.recId} ({b.customer.name})</b> list ma thi hati jashe ane tena serial free thai jashe. Sheet ma data surakshit rahese (Deleted lakhine).</Alert><TextField label="Karan (optional)" placeholder="example: duplicate" onChange={e => { reason = e.target.value; }} /></Stack>, {
    maxWidth: 'sm', sticky: true, actions: close => <Button variant="contained" color="error" onClick={() => work(async () => {
      await api('brec.delete', { id: b.recId, reason: reason.trim() }, { rid: rid(), loader: true });
      toast('Record delete thayo', 'ok'); close(); parent.close(); if (S.route === 'brec') refresh();
    })}>Haa, Delete karo</Button>
  });
}

function brPartDel(b, part, parent) {
  let reason = '';
  openDialog('Part kadhi nakho: ' + part.part, () => <Stack gap={1.5} sx={{ pt: 1 }}><Alert severity="error"><b>{part.part}{part.serial ? ' (' + part.serial + ')' : ''}</b> list ma thi hati jashe ane serial free thai jashe. Sheet ma data surakshit rahese (Deleted lakhine).</Alert><TextField label="Karan (optional)" placeholder="example: bhul thi add thayu" onChange={e => { reason = e.target.value; }} /></Stack>, {
    maxWidth: 'sm', sticky: true, actions: close => <Button variant="contained" color="error" onClick={() => work(async () => {
      await api('brec.partdel', { partId: part.partId, reason: reason.trim() }, { rid: rid(), loader: true });
      toast('Part kadhi nakhyo', 'ok'); close(); parent.close(); openBrec(b.recId);
    })}>Haa, Kadhi nakho</Button>
  });
}

/* paste a screenshot / copied photo (Ctrl+C on any image) -> AI reads the serial -> owner checks the number -> saved as the part serial */
async function brPaste(b, part, parent) {
  let blob = null;
  try { const items = await navigator.clipboard.read(); for (const it of items) { const t = it.types.find(x => x.startsWith('image/')); if (t) { blob = await it.getType(t); break; } } } catch (e) { return toast('Clipboard vanchay tevo nathi. Chrome ma Allow karo, pachhi pharithi try karo.', 'bad'); }
  if (!blob) return toast('Clipboard ma photo nathi. Pehla screenshot / photo copy karo (Ctrl+C), pachhi aa button dabavo.', 'bad');
  let serial = '';
  await work(async () => {
    const du = await shrinkImage(new File([blob], 'paste.jpg', { type: blob.type }), 1600, 0.8);
    let code = ''; try { code = String(await barcodeFromImage(du, true) || '').trim().toUpperCase().replace(/\s+/g, ''); } catch (e) { }
    if (!(code.length >= 4 && !/^HTTPS?:/.test(code))) { const r = await api('rpl.ai', { dataUrl: du }, { loader: true }); code = String(r && r.serial || '').trim().toUpperCase(); }
    serial = code;
  });
  const n = await promptBox('Serial check karo · ' + part.part, serial ? 'Photo mathi malyo. Sacho hoy to OK' : 'Serial vanchay nahi. Hath thi lakho', serial);
  if (n === null || n === undefined) return;
  const sn = String(n).trim().toUpperCase().replace(/\s+/g, '');
  if (!sn) return toast('Serial lakho', 'bad');
  if (sn === String(part.serial || '').toUpperCase()) return toast('Serial same che', 'bad');
  work(async () => {
    let du, th; if (part.thumb) { try { du = await api('brec.photo', { partId: part.partId }, { loader: false }); th = part.thumb; } catch (e) { du = undefined; } }
    await api('brec.change', { partId: part.partId, serial: sn, brand: part.brand, spec: part.spec, note: 'Screenshot thi serial', dataUrl: du || undefined, thumbUrl: du ? th : undefined }, { rid: rid(), loader: true });
    toast('Serial save thayo: ' + sn, 'ok'); parent.close(); openBrec(b.recId);
  });
}
