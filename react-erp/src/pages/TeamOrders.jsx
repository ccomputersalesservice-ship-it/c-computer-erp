/* ===== Team Orders / PC Build Orders: orders given to staff (assigned, target date, status, PC build parts with serials) ===== */
import React, { useEffect, useMemo, useState } from 'react';
import { Box, Button, Chip, MenuItem, Paper, Select, Stack, TextField, Typography, IconButton } from '@mui/material';
import { api, apiFast, rid, toast, work, S, isAdmin, esc, shrinkImage, pickFile, mob10 } from '../lib/core.js';
import { openDialog, confirmBox } from '../lib/ui.jsx';
import { piOcrLines } from '../docs/pdfparse.js';

const NAVY = '#0a2a6b', ST = {
  'Pending': { bg: '#dbeafe', fg: '#1d4ed8', ic: '⏳' }, 'In Progress': { bg: '#fef3c7', fg: '#b45309', ic: '⚙' },
  'Completed': { bg: '#dcfce7', fg: '#15803d', ic: '✔' }, 'Cancelled': { bg: '#fee2e2', fg: '#b91c1c', ic: '✖' }
};
const PARTS = ['CPU', 'Motherboard', 'RAM', 'GPU', 'SSD', 'HDD', 'SMPS', 'Cabinet'];
const dmy = d => { if (!d) return '—'; const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return d; return m[3] + '-' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1] + '-' + m[1]; };
const today = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); };
const wa = o => 'https://wa.me/91' + String(o.mobile || '').replace(/\D/g, '').slice(-10) + '?text=' + encodeURIComponent('Namaste ' + o.customer + ', tamaro order ' + o.id + ' (' + o.type + ') ni status: ' + o.status + (o.targetDate ? '. Target: ' + dmy(o.targetDate) : '') + '. - C COMPUTER');
const meOf = () => String((S.user && S.user.name) || '').trim();
let RELOAD = () => { };
/* serial photo of a part: choose/take photo -> shrink -> kept in the form until Save, then uploaded */
const serialFromLines = lines => {
  const toks = [], re = /[A-Z0-9][A-Z0-9\-\/]{6,}/g;
  lines.forEach(L => { const u = String(L).toUpperCase(), lab = /S\/?N\b|SERIAL|SR\.?\s*NO/.test(u); let m; re.lastIndex = 0; while ((m = re.exec(u))) { const t = m[0].replace(/[-\/]+$/, ''); if (t.length < 7 || !/\d/.test(t) || /^\d{1,2}[\/-]/.test(t)) continue; toks.push({ t, sc: (lab ? 50 : 0) + (/[A-Z]/.test(t) && /\d/.test(t) ? 20 : 0) + Math.min(t.length, 20) }); } });
  toks.sort((x, y) => y.sc - x.sc); return toks.length ? toks[0].t : '';
};
const addPh = async (cfg, i, bump) => { try { const f = await pickFile(true, 'image/*'); if (!f) return; const [full, thumb] = [await shrinkImage(f, 1100, 0.72), await shrinkImage(f, 150, 0.6)]; cfg[i].ph = { full, thumb }; bump(n => n + 1);
    if (!String(cfg[i].s || '').trim()) { toast('Photo ma thi serial vanchi rahyo chhu… (thodi second)', 'ok'); const t0 = cfg[i]; shrinkImage(f, 2200, 0.9).then(big => piOcrLines(big)).then(L => { const sr = serialFromLines(L); if (sr && !String(t0.s || '').trim()) { t0.s = sr; bump(n => n + 1); toast('Serial vanchyo: ' + sr + ' — barabar chhe ke check karo', 'ok'); } else if (!sr) toast('Photo ma serial vanchay nahi. Hathe lakho.', 'bad'); }).catch(() => { }); } } catch (e) { toast(e.message || 'Photo na aavyo', 'bad'); } };
const showTp = tpid => work(async () => { const u = await api('tor.photo.full', { tpid }); openDialog('Serial photo', () => <img src={u} alt="" style={{ width: '100%', borderRadius: 10 }} />, { maxWidth: 'sm' }); });
const upPhotos = async (id, cfg) => { for (let i = 0; i < cfg.length; i++) { const p = cfg[i].ph; if (p) await api('tor.photo.add', { id, part: i, partName: cfg[i].c, dataUrl: p.full, thumbUrl: p.thumb }, { rid: rid() }); } };
const Pill = ({ s }) => { const c = ST[s] || ST.Pending; return <Box component="span" sx={{ display: 'inline-block', px: 1.2, py: .3, borderRadius: 5, fontWeight: 800, fontSize: 12.5, bgcolor: c.bg, color: c.fg, whiteSpace: 'nowrap' }}>{c.ic} {s}</Box>; };

function OrderForm({ v, meta }) {
  const [, bump] = useState(0), set = (k, x) => { v[k] = x; bump(n => n + 1); };
  const cfg = v.config;
  useEffect(() => { if (v.id && !v.photos) api('tor.photos', { id: v.id }, { fresh: true }).then(r => { v.photos = {}; (r || []).forEach(x => { v.photos[x.part] = x.thumb; }); bump(n => n + 1); }, () => { }); }, []);
  const setRow = (i, k, x) => { cfg[i][k] = x; bump(n => n + 1); };
  return <Stack gap={1.5} sx={{ pt: .5 }}>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5}>
      <TextField fullWidth label="Customer naam *" value={v.customer} onChange={e => set('customer', e.target.value)} />
      <TextField fullWidth label="Mobile *" inputProps={{ inputMode: 'numeric', maxLength: 16 }} value={v.mobile} onChange={e => set('mobile', mob10(e.target.value).replace(/\D/g, ''))} />
    </Stack>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5}>
      <TextField select fullWidth label="Order type *" value={v.type} onChange={e => set('type', e.target.value)}>{meta.types.map(t => <MenuItem key={t} value={t}>{t}</MenuItem>)}</TextField>
      <TextField select fullWidth label="Konne soupyo (Assigned To) *" value={v.assigned} onChange={e => set('assigned', e.target.value)}>{[ANY, ...meta.staff].map(t => <MenuItem key={t} value={t}>{t === ANY ? '🙋 KOI PAN STAFF (jene karvu hoy te le)' : t}</MenuItem>)}</TextField>
    </Stack>
    <TextField fullWidth multiline minRows={4} label="Order details / configuration *" placeholder={'CPU : Intel Core i7 12700F\nRAM : 32GB DDR4\nSSD : 1TB NVMe'} value={v.details} onChange={e => set('details', e.target.value)} />
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5}>
      <TextField fullWidth type="date" label="Order date" InputLabelProps={{ shrink: true }} value={v.orderDate} onChange={e => set('orderDate', e.target.value)} />
      <TextField fullWidth type="date" label="Target date" InputLabelProps={{ shrink: true }} value={v.targetDate} onChange={e => set('targetDate', e.target.value)} />
      <TextField select fullWidth label="Status" value={v.status} onChange={e => set('status', e.target.value)}>{meta.statuses.map(t => <MenuItem key={t} value={t}>{ST[t].ic} {t}</MenuItem>)}</TextField>
    </Stack>
    <TextField fullWidth label="Serial No. (PC / Product)" value={v.serial} onChange={e => set('serial', e.target.value)} />
    {<Box sx={{ border: '1px solid #d3dcee', borderRadius: 2, p: 1.2 }}>
      <Typography fontWeight={800} sx={{ color: NAVY, mb: 1 }}>{v.type === 'PC Build' ? 'PC Build parts ane serial' : 'Item ane serial (jetla joiye teta umero)'}</Typography>
      {cfg.map((r, i) => <Stack key={i} direction="row" gap={1} sx={{ mb: 1 }}>
        <TextField size="small" label="Part" sx={{ width: 120 }} value={r.c} onChange={e => setRow(i, 'c', e.target.value)} />
        <TextField size="small" label="Model / details" sx={{ flex: 1 }} value={r.m} onChange={e => setRow(i, 'm', e.target.value)} />
        <TextField size="small" label="Qty" type="number" inputProps={{ min: 1, max: 999 }} sx={{ width: 72 }} value={r.q === undefined || r.q === '' ? 1 : r.q} onChange={e => setRow(i, 'q', e.target.value)} />
        <TextField size="small" label="Serial" sx={{ width: 150 }} value={r.s} onChange={e => setRow(i, 's', e.target.value)} />
        <Box onClick={() => addPh(cfg, i, bump)} title="Serial no photo" sx={{ width: 40, height: 40, borderRadius: 1.5, border: '1px solid #d3dcee', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden', bgcolor: '#f8fafc' }}>
          {(r.ph || (v.photos || {})[i]) ? <img src={(r.ph || {}).thumb || (v.photos || {})[i]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: 20 }}>📷</span>}</Box>
        <IconButton size="small" color="error" onClick={() => { if (v.photos && v.id) return toast('Photo vala order ma part delete na karo (photo mix thai jase)', 'bad'); cfg.splice(i, 1); bump(n => n + 1); }}>✕</IconButton>
      </Stack>)}
      <Button size="small" variant="outlined" onClick={() => { cfg.push({ c: '', m: '', q: 1, s: '' }); bump(n => n + 1); }}>+ Part / Item umero</Button>
    </Box>}
    <TextField fullWidth multiline minRows={2} label="Notes" value={v.notes} onChange={e => set('notes', e.target.value)} />
  </Stack>;
}

const ANY = 'KOI PAN STAFF';
function openForm(o, meta) {
  const v = o ? { id: o.id, customer: o.customer, mobile: o.mobile, type: o.type, assigned: o.assigned, details: o.details, orderDate: o.orderDate || today(), targetDate: o.targetDate, status: o.status, serial: o.serial, notes: o.notes, config: o.config.map(x => ({ ...x })) }
    : { id: '', customer: '', mobile: '', type: 'PC Build', assigned: meta.staff.find(x => x === meOf()) || meta.staff[0] || '', details: '', orderDate: today(), targetDate: '', status: 'Pending', serial: '', notes: '', config: PARTS.map(c => ({ c, m: '', q: 1, s: '' })) };
  const _r = rid();
  openDialog(o ? 'Order fer-far · ' + o.id : 'Navo Order', () => <OrderForm v={v} meta={meta} />, {
    maxWidth: 'md', actions: close => <><Button color="inherit" onClick={close}>Cancel</Button>
      <Button variant="contained" onClick={() => {
        if (!v.customer.trim()) return toast('Customer naam lakho', 'bad');
        if (v.mobile && v.mobile.length !== 10) return toast('Mobile 10 ank no lakho', 'bad');
        if (!v.assigned) return toast('Konne soupyo te pasand karo', 'bad');
        work(async () => { const { config, ...rest } = v, r = await api('tor.save', { ...rest, config: config.map(({ ph, ...x }) => x) }, { rid: _r }); let pe = ''; try { await upPhotos(r.id || v.id, config); } catch (e) { pe = ' (photo upload na thayo: ' + e.message + ')'; } toast('Order save thayo ✓' + pe, pe ? 'bad' : 'ok'); close(); RELOAD(); });
      }}>💾 Save Order</Button></>
  });
}

function openView(o, meta) {
  const adm = isAdmin();
  const Body = () => {
    const [st, setSt] = useState(o.status), [tab, setTab] = useState(0);
    const cfg = (o.config || []).filter(c => c.c || c.m || c.s);
    const [ph, setPh] = useState({});
    useEffect(() => { api('tor.photos', { id: o.id }, { fresh: true }).then(r => { const m = {}; (r || []).forEach(x => { m[x.part] = x; }); setPh(m); }, () => { }); }, []);
    const chg = s => work(async () => { await api('tor.status', { id: o.id, status: s }, { rid: rid() }); o.status = s; setSt(s); toast('Status badlayo ✓', 'ok'); RELOAD(); });
    return <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1} sx={{ mb: 1.5 }}>
        <Box><Typography variant="h6" fontWeight={800}>{o.id} · {o.type}</Typography>
          <Typography variant="body2">Customer: <b>{o.customer}</b>{o.mobile ? ' · ' + o.mobile : ''}</Typography>
          <Typography variant="body2">Soupyu: <b>{o.assigned || '—'}</b> · Order {dmy(o.orderDate)} · Target {dmy(o.targetDate)}</Typography></Box>
        <Pill s={st} />
      </Stack>
      {o.assigned === ANY && st !== 'Completed' && st !== 'Cancelled' && <Button fullWidth variant="contained" color="success" size="large" sx={{ mb: 1.5, fontWeight: 800 }} onClick={() => work(async () => { await api('tor.save', { id: o.id, customer: o.customer, mobile: o.mobile, type: o.type, details: o.details, assigned: meOf(), orderDate: o.orderDate, targetDate: o.targetDate, status: 'In Progress', serial: o.serial, notes: o.notes, config: (o.config || []).map(({ ph, ...c }) => c) }, { rid: rid() }); o.assigned = meOf(); o.status = 'In Progress'; setSt('In Progress'); toast('✅ Aa order have tamara naam par chhe', 'ok'); RELOAD(); })}>🙋 Hu karu chhu (aa order maro)</Button>}
      <Stack direction="row" gap={.8} flexWrap="wrap" sx={{ mb: 1.5 }}>{meta.statuses.map(s => <Chip key={s} clickable label={ST[s].ic + ' ' + s} onClick={() => st !== s && chg(s)} sx={{ fontWeight: 700, bgcolor: st === s ? ST[s].bg : '#f1f5f9', color: st === s ? ST[s].fg : '#334155', border: st === s ? '1px solid ' + ST[s].fg : '1px solid transparent' }} />)}</Stack>
      <Stack direction="row" gap={1} sx={{ mb: 1 }}>{['Details / Build', 'Notes'].map((t, i) => <Button key={t} size="small" variant={tab === i ? 'contained' : 'outlined'} onClick={() => setTab(i)}>{t}</Button>)}</Stack>
      {tab === 0 && <>
        {o.details && <Paper variant="outlined" sx={{ p: 1.2, mb: 1.5, whiteSpace: 'pre-wrap', bgcolor: '#f8fafc' }}>{o.details}</Paper>}
        {o.serial && <Typography variant="body2" sx={{ mb: 1 }}>Serial (PC / Product): <b>{o.serial}</b></Typography>}
        {cfg.length > 0 && <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', '& td,& th': { border: '1px solid #d3dcee', p: '6px 8px', fontSize: 13, textAlign: 'left' }, '& th': { background: NAVY, color: '#fff' } }}>
          <thead><tr><th>Component</th><th>Model / Details</th><th>Qty</th><th>Serial Number</th><th>Photo</th></tr></thead>
          <tbody>{(o.config || []).map((c, i) => ({ c, i })).filter(({ c }) => c.c || c.m || c.s).map(({ c, i }) => <tr key={i}><td><b>{c.c}</b></td><td>{c.m}</td><td>{c.q || 1}</td><td>{c.s || '—'}</td><td>{ph[i] ? <img src={ph[i].thumb} alt="" onClick={() => showTp(ph[i].tpid)} style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 6, cursor: 'pointer' }} /> : '—'}</td></tr>)}</tbody></Box>}
      </>}
      {tab === 1 && <Paper variant="outlined" sx={{ p: 1.2, whiteSpace: 'pre-wrap', minHeight: 60 }}>{o.notes || 'Koi notes nathi.'}</Paper>}
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>Banavyu: {o.by} · {o.at}</Typography>
    </Box>;
  };
  openDialog(o.customer, () => <Body />, {
    maxWidth: 'sm', actions: close => <>
      {o.mobile && <Button variant="outlined" color="success" href={wa(o)} target="_blank" rel="noopener">💬 WhatsApp</Button>}
      <Button variant="outlined" onClick={() => { close(); openForm(o, meta); }}>✏ Edit</Button>
      {adm && <Button variant="outlined" color="error" onClick={() => confirmBox('Aa order delete karvo? ' + o.id).then(ok => { if (ok) work(async () => { await api('tor.del', { id: o.id }, { rid: rid() }); close(); toast('Order delete thayo'); RELOAD(); }); })}>🗑 Delete</Button>}
      <Button color="inherit" onClick={close}>Close</Button></>
  });
}

export default function TeamOrders() {
  const [data, setData] = useState(null), [n, setN] = useState(0), [flt, setFlt] = useState('All'), [q, setQ] = useState(''), [tv, setTv] = useState('');
  RELOAD = () => setN(x => x + 1);
  useEffect(() => { apiFast('tor.list', {}, setData, { fresh: true, loader: !data }).then(() => { }, e => { setData({ rows: [], staff: [], types: [], statuses: [] }); toast(e.message, 'bad'); }); }, [n]);
  const meta = useMemo(() => data ? { staff: data.staff, types: data.types, statuses: data.statuses } : { staff: [], types: ['PC Build'], statuses: ['Pending'] }, [data]);
  const rows = (data && data.rows) || [], me = meOf().toLowerCase();
  const mine = r => me && (String(r.assigned || '').toLowerCase() === me || r.assigned === ANY);
  const cnt = s => rows.filter(r => r.status === s).length;
  const list = rows.filter(r => {
    if (flt === 'My Orders' && !mine(r)) return false;
    if (flt === 'PC Build' && r.type !== 'PC Build') return false;
    if (['Pending', 'In Progress', 'Completed'].includes(flt) && r.status !== flt) return false;
    if (q.trim()) { const t = q.trim().toLowerCase(); if (!(r.id + ' ' + r.customer + ' ' + r.mobile + ' ' + r.details).toLowerCase().includes(t)) return false; }
    return true;
  });
  const tvName = tv || (data && data.staff.find(x => x.toLowerCase() === me)) || (data && data.staff[0]) || '';
  const tvRows = rows.filter(r => r.assigned === tvName);
  const tvc = s => tvRows.filter(r => r.status === s).length;
  const cards = [['Total Orders', rows.length, '#dbeafe', '#1d4ed8', 'All'], ['Completed', cnt('Completed'), '#dcfce7', '#15803d', 'Completed'], ['In Progress', cnt('In Progress'), '#fef3c7', '#b45309', 'In Progress'], ['Pending', cnt('Pending'), '#fee2e2', '#b91c1c', 'Pending'], ['PC Build', rows.filter(r => r.type === 'PC Build').length, '#ede9fe', '#6d28d9', 'PC Build']];
  return <Box>
    <Stack direction="row" alignItems="center" sx={{ mb: 1.5, px: 2, py: 1.2, borderRadius: 3, color: '#fff', background: 'linear-gradient(100deg,#050f2a,#0a2a6b)' }}>
      <Typography variant="h6" fontWeight={800} sx={{ flex: 1 }}>👥 Team Orders / PC Build Orders</Typography>
      <Button variant="contained" sx={{ bgcolor: '#1d6bf3', fontWeight: 800 }} onClick={() => openForm(null, meta)} disabled={!data}>+ New Order</Button>
    </Stack>
    <Box sx={{ display: 'grid', gap: 1.2, gridTemplateColumns: { xs: 'repeat(2,1fr)', md: 'repeat(5,1fr)' }, mb: 1.5 }}>
      {cards.map(([t, v, bg, fg, f]) => <Paper key={t} onClick={() => setFlt(f)} sx={{ p: 1.5, textAlign: 'center', cursor: 'pointer', bgcolor: bg, borderRadius: 3, border: flt === f ? '2px solid ' + fg : '2px solid transparent' }}><Typography variant="body2" fontWeight={700} sx={{ color: '#334155' }}>{t}</Typography><Typography variant="h4" fontWeight={900} sx={{ color: fg }}>{v}</Typography></Paper>)}
    </Box>
    <Stack direction={{ xs: 'column', md: 'row' }} gap={1} sx={{ mb: 1.5 }} alignItems={{ md: 'center' }}>
      <Stack direction="row" gap={.8} flexWrap="wrap" sx={{ flex: 1 }}>{['All', 'My Orders', 'PC Build', 'Pending', 'In Progress', 'Completed'].map(f => <Chip key={f} clickable label={f} onClick={() => setFlt(f)} sx={{ fontWeight: 800, px: .5, bgcolor: flt === f ? '#1d6bf3' : '#eef2fb', color: flt === f ? '#fff' : '#0b1b3f' }} />)}</Stack>
      <TextField size="small" placeholder="🔍 Order no. / naam / mobile" value={q} onChange={e => setQ(e.target.value)} sx={{ minWidth: 240 }} />
    </Stack>
    {!data ? <Typography color="text.secondary">Load thay chhe…</Typography> : list.length === 0 ? <Paper sx={{ p: 3, textAlign: 'center' }} variant="outlined"><Typography color="text.secondary">Koi order nathi. "+ New Order" dabavo.</Typography></Paper> :
      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'auto' }}>
        <Box component="table" sx={{ width: '100%', minWidth: 900, borderCollapse: 'collapse', '& th': { background: NAVY, color: '#fff', p: '9px 10px', fontSize: 13, textAlign: 'left', whiteSpace: 'nowrap' }, '& td': { p: '8px 10px', fontSize: 13.5, borderBottom: '1px solid #e5eaf5', verticalAlign: 'middle' }, '& tbody tr:hover': { bgcolor: '#f5f8ff' } }}>
          <thead><tr><th>#</th><th>Order No.</th><th>Customer</th><th>Mobile</th><th>Order Details</th><th>Assigned To</th><th>Order Date</th><th>Target</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>{list.map((r, i) => <tr key={r.id}>
            <td>{i + 1}</td><td><b>{r.id}</b></td><td>{r.customer}</td><td>{r.mobile}</td>
            <td style={{ maxWidth: 260 }}><b>{r.type}</b>{r.details ? ' – ' : ''}<span style={{ color: '#475569' }}>{String(r.details || '').split('\n').slice(0, 2).join(' / ').slice(0, 70)}</span></td>
            <td><b>{r.assigned || '—'}</b></td><td>{dmy(r.orderDate)}</td><td>{dmy(r.targetDate)}</td><td><Pill s={r.status} /></td>
            <td style={{ whiteSpace: 'nowrap' }}><IconButton size="small" onClick={() => openView(r, meta)} title="Jovo">👁</IconButton><IconButton size="small" onClick={() => openForm(r, meta)} title="Edit">✏️</IconButton>{r.mobile && <IconButton size="small" component="a" href={wa(r)} target="_blank" rel="noopener" title="WhatsApp">💬</IconButton>}</td>
          </tr>)}</tbody></Box>
      </Paper>}
    {data && data.staff.length > 0 && <Paper variant="outlined" sx={{ mt: 2, borderRadius: 3, overflow: 'hidden' }}>
      <Stack direction="row" alignItems="center" sx={{ px: 2, py: 1, color: '#fff', background: 'linear-gradient(100deg,#050f2a,#0a2a6b)' }}><Typography fontWeight={800} sx={{ flex: 1 }}>👥 Team View – {tvName} na Orders</Typography>
        <Select size="small" value={tvName} onChange={e => setTv(e.target.value)} sx={{ bgcolor: '#fff', minWidth: 130 }}>{data.staff.map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}</Select></Stack>
      <Box sx={{ p: 1.5 }}>
        <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: 'repeat(4,1fr)', mb: 1.5 }}>{[['Total', tvRows.length, '#dbeafe', '#1d4ed8'], ['In Progress', tvc('In Progress'), '#fef3c7', '#b45309'], ['Pending', tvc('Pending'), '#fee2e2', '#b91c1c'], ['Completed', tvc('Completed'), '#dcfce7', '#15803d']].map(([t, v, bg, fg]) => <Box key={t} sx={{ p: 1, textAlign: 'center', borderRadius: 2, bgcolor: bg }}><Typography variant="caption" fontWeight={700}>{t}</Typography><Typography variant="h5" fontWeight={900} sx={{ color: fg }}>{v}</Typography></Box>)}</Box>
        <Stack gap={1}>{tvRows.filter(r => r.status !== 'Completed' && r.status !== 'Cancelled').slice(0, 8).map(r => <Paper key={r.id} variant="outlined" onClick={() => openView(r, meta)} sx={{ p: 1.2, display: 'flex', alignItems: 'center', gap: 1.5, cursor: 'pointer', borderRadius: 2 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}><Typography fontWeight={800}>{r.id} – {r.type}</Typography><Typography variant="body2" color="text.secondary">{r.customer}{r.mobile ? ' | ' + r.mobile : ''}</Typography><Typography variant="caption">📅 Target: {dmy(r.targetDate)}</Typography></Box>
          <Pill s={r.status} /></Paper>)}
          {tvRows.filter(r => r.status !== 'Completed' && r.status !== 'Cancelled').length === 0 && <Typography color="text.secondary" variant="body2">Koi chalu order nathi.</Typography>}</Stack>
      </Box></Paper>}
  </Box>;
}
