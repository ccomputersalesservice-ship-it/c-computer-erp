/* ===== License Keys (29 Dec: logged-in staff can see; add/edit/delete admin only): customer-wise software licenses, keys, expiry, PC details ===== */
import React, { useEffect, useMemo, useState } from 'react';
import { Box, Button, Checkbox, FormControlLabel, IconButton, MenuItem, Paper, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { api, apiFast, rid, toast, work, esc, csvDownload, shrinkImage, pickFile, isAdmin } from '../lib/core.js';
import { openDialog, confirmBox } from '../lib/ui.jsx';

const NAVY = '#0a2a6b', PER = 10, LPK = ['PC Photo', 'Activation Photo'];
const SC = { Active: ['#dcfce7', '#15803d'], Expiring: ['#fef3c7', '#b45309'], Expired: ['#fee2e2', '#b91c1c'], Inactive: ['#e2e8f0', '#475569'] };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dmy = d => { const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '-' + MON[+m[2] - 1] + '-' + m[1] : '—'; };
const ymd = d => { const z = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); };
const stOf = r => {
  if (r.status === 'Inactive') return 'Inactive';
  if (r.noExpiry || !r.expiry) return 'Active';
  const t = ymd(new Date()), l = ymd(new Date(Date.now() + 30 * 864e5));
  return r.expiry < t ? 'Expired' : r.expiry <= l ? 'Expiring' : 'Active';
};
const Pill = ({ s }) => { const c = SC[s]; return <Box component="span" sx={{ px: 1.3, py: .3, borderRadius: 1.5, fontWeight: 800, fontSize: 12.5, bgcolor: c[0], color: c[1], whiteSpace: 'nowrap' }}>{s}</Box>; };
const short = k => !k ? '—' : k.length > 16 ? k.slice(0, 16) + '…' : k;
const waUrl = (mo, t) => 'https://wa.me/91' + String(mo).replace(/\D/g, '').slice(-10) + '?text=' + encodeURIComponent(t);
let RELOAD = () => { };

function Form({ v }) {
  const [, b] = useState(0), set = (k, x) => { v[k] = x; b(n => n + 1); };
  const [old, setOld] = useState(null);
  useEffect(() => { if (v.id) api('lic.photos', { id: v.id }, { fresh: true }).then(r => setOld(r.rows || []), () => setOld([])); }, []);
  const T = (k, label, extra) => <TextField fullWidth size="small" label={label} value={v[k]} onChange={e => set(k, e.target.value)} {...extra} />;
  return <Stack gap={1.5} sx={{ pt: .5 }}>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5}>{T('customer', 'Customer naam *')}{T('mobile', 'Mobile *', { inputProps: { inputMode: 'numeric', maxLength: 16 }, onChange: e => set('mobile', mob10(e.target.value).replace(/\D/g, '')) })}</Stack>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5}>{T('software', 'Software *', { placeholder: 'Windows 11 Pro, MS Office 2021…' })}{T('version', 'Version')}{T('ltype', 'License type', { placeholder: 'Retail / OEM / Lifetime' })}</Stack>
    {T('key', 'License key')}
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5}>{T('purchase', 'Purchase date', { type: 'date', InputLabelProps: { shrink: true } })}{T('activation', 'Activation date', { type: 'date', InputLabelProps: { shrink: true } })}{!v.noExpiry && T('expiry', 'Expiry date', { type: 'date', InputLabelProps: { shrink: true } })}</Stack>
    <FormControlLabel control={<Checkbox checked={v.noExpiry} onChange={e => set('noExpiry', e.target.checked)} />} label="Lifetime (expiry nathi)" />
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5}>{T('pc', 'PC / Device name')}{T('serial', 'PC Serial number')}{T('sys', 'System type', { placeholder: 'Desktop PC / Laptop' })}</Stack>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5}>{T('amount', 'Amount ₹', { inputProps: { inputMode: 'decimal' } })}<TextField select fullWidth size="small" label="Status" value={v.status} onChange={e => set('status', e.target.value)}><MenuItem value="Active">Active</MenuItem><MenuItem value="Inactive">Inactive</MenuItem></TextField></Stack>
    <TextField fullWidth multiline minRows={2} size="small" label="Notes" value={v.notes} onChange={e => set('notes', e.target.value)} />
    {LPK.map(kind => { const list = (v.pend = v.pend || {})[kind] = v.pend[kind] || [];
      const addF = f => { if (f) { list.push({ f, u: URL.createObjectURL(f) }); b(n => n + 1); } };
      const onPaste = e => { const it = Array.from((e.clipboardData || {}).items || []).find(i => i.type.startsWith('image/')); if (it) { e.preventDefault(); addF(it.getAsFile()); } };
      return <Box key={kind} tabIndex={0} onPaste={onPaste} sx={{ p: 1, border: '1px dashed #9db4e8', borderRadius: 2, outline: 'none', '&:focus': { borderColor: '#0a2a6b', bgcolor: '#f1f6ff' } }}>
        <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap"><Typography fontWeight={800} sx={{ flex: 1, minWidth: 140 }}>{kind === 'PC Photo' ? '🖥 PC Photo' : '✅ Activation Photo'}</Typography>
          <Button size="small" variant="outlined" onClick={async () => addF(await pickFile(true))}>📷 Camera</Button><Button size="small" variant="contained" onClick={async () => addF(await pickFile(false))}>🖼 Gallery</Button></Stack>
        {(old || []).filter(x => x.kind === kind).length > 0 && <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: .8 }}>{old.filter(x => x.kind === kind).map(x => <Box key={x.pid} sx={{ textAlign: 'center', width: 96 }}><Box component="img" src={x.thumb} alt="" onClick={() => openDialog(kind + ' · ' + x.at, () => <BigLic pid={x.pid} />, { maxWidth: 'sm' })} sx={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 2, border: '1px solid #cbd5e1', cursor: 'pointer' }} /><Typography sx={{ fontSize: 10.5, lineHeight: 1.2 }} color="text.secondary">{String(x.at || '').replace('T', ' ')}</Typography></Box>)}</Stack>}
        <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: .8 }}>{list.map((x, i) => <Box key={i} sx={{ position: 'relative' }}><Box component="img" src={x.u} alt="" sx={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 2, border: '1px solid #cbd5e1' }} /><Box onClick={() => { list.splice(i, 1); b(n => n + 1); }} sx={{ position: 'absolute', top: -6, right: -6, bgcolor: '#dc2626', color: '#fff', borderRadius: '50%', width: 20, height: 20, textAlign: 'center', fontSize: 13, lineHeight: '20px', cursor: 'pointer' }}>✕</Box></Box>)}
          {!list.length && <Typography variant="caption" color="text.secondary">Ahi click karo ane Ctrl+V (paste) karo, athva Camera/Gallery dabavo.{v.id ? ' Junu photo "Photos" tab ma dekhase.' : ''}</Typography>}</Stack>
      </Box>; })}
  </Stack>;
}
function openForm(r, pre) {
  const v = r ? { id: r.id, customer: r.customer, mobile: r.mobile, software: r.software, version: r.version, ltype: r.ltype, key: r.key, purchase: r.purchase, activation: r.activation, expiry: r.expiry, noExpiry: r.noExpiry, pc: r.pc, serial: r.serial, sys: r.sys, amount: r.amount || '', status: r.status, notes: r.notes }
    : Object.assign({ id: '', customer: '', mobile: '', software: '', version: '', ltype: '', key: '', purchase: ymd(new Date()), activation: '', expiry: '', noExpiry: false, pc: '', serial: '', sys: '', amount: '', status: 'Active', notes: '' }, pre || {});
  const _r = rid();
  openDialog(r ? 'License fer-far · ' + r.id : 'Navi License Key', () => <Form v={v} />, {
    maxWidth: 'md', actions: close => <><Button color="inherit" onClick={close}>Cancel</Button><Button variant="contained" onClick={() => {
      if (v.customer.trim().length < 2) return toast('Customer naam lakho', 'bad');
      if (v.mobile.length !== 10) return toast('Mobile 10 ank no lakho', 'bad');
      if (v.software.trim().length < 2) return toast('Software nu naam lakho', 'bad');
      work(async () => {
        const { pend, ...body } = v; const r2 = await api('lic.save', body, { rid: _r }); const lid = (r2 && r2.id) || v.id; let np = 0;
        for (const kind of LPK) for (const x of ((pend || {})[kind] || [])) { const full = await shrinkImage(x.f, 1100, 0.72), thumb = await shrinkImage(x.f, 150, 0.6); await api('lic.photo.add', { id: lid, kind, dataUrl: full, thumbUrl: thumb }, { rid: rid() }); np++; }
        toast('License save thayu ✓' + (np ? ' · ' + np + ' photo' : ''), 'ok'); close(); RELOAD(); });
    }}>💾 Save</Button></>
  });
}
function openView(r) {
  openDialog(r.software + ' · ' + r.customer, () => <Box>
    <Stack gap={.6}>{[['License No.', r.id], ['Customer', r.customer + ' · ' + r.mobile], ['Software', r.software + (r.version ? ' ' + r.version : '')], ['Type', r.ltype || '—'], ['License key', r.key || '—'], ['Purchase', dmy(r.purchase)], ['Activation', dmy(r.activation)], ['Expiry', r.noExpiry ? 'Lifetime' : dmy(r.expiry)], ['PC / Device', r.pc || '—'], ['PC Serial', r.serial || '—'], ['System', r.sys || '—'], ['Amount', r.amount ? '₹' + r.amount : '—'], ['Notes', r.notes || '—']].map(([a, b]) => <Stack key={a} direction="row" gap={1}><Typography sx={{ width: 110, color: '#64748b', fontSize: 13.5 }}>{a}</Typography><Typography sx={{ fontWeight: 700, fontSize: 13.5, wordBreak: 'break-all' }}>{b}</Typography></Stack>)}</Stack>
    <Box sx={{ mt: 1 }}><Pill s={stOf(r)} /></Box></Box>, { maxWidth: 'xs', actions: close => <><Button color="inherit" onClick={close}>Close</Button></> });
}
function printCust(name, mobile, list) {
  const w = window.open('', '_blank'); if (!w) return toast('Popup allow karo', 'bad');
  w.document.write('<html><head><title>License</title><style>body{font-family:Arial;padding:24px}h2{margin:0}table{border-collapse:collapse;width:100%;margin-top:14px}td,th{border:1px solid #999;padding:6px 8px;font-size:13px;text-align:left}th{background:#0a2a6b;color:#fff}</style></head><body><h2>C COMPUTER – Software License Card</h2><p><b>' + esc(name) + '</b> · ' + esc(mobile) + '</p><table><tr><th>#</th><th>Software</th><th>License Key</th><th>Purchase</th><th>Expiry</th><th>Status</th></tr>' + list.map((r, i) => '<tr><td>' + (i + 1) + '</td><td>' + esc(r.software + (r.version ? ' ' + r.version : '')) + '</td><td>' + esc(r.key) + '</td><td>' + dmy(r.purchase) + '</td><td>' + (r.noExpiry ? 'Lifetime' : dmy(r.expiry)) + '</td><td>' + stOf(r) + '</td></tr>').join('') + '</table><p style="margin-top:20px;font-size:12px">C-5, Business Fair, Laxmi Nagar Society, Katargam, Surat · 8160088439</p></body></html>');
  w.document.close(); setTimeout(() => w.print(), 300);
}

/* PC photo + Activation photo for one license record (stored in a new sheet; Drive file; admin only) */
function LicPhotos({ id }) {
  const [rows, setRows] = useState(null), [n, setN] = useState(0);
  useEffect(() => { setRows(null); api('lic.photos', { id }, { fresh: true }).then(r => setRows(r.rows), e => { setRows([]); toast(e.message, 'bad'); }); }, [id, n]);
  const add = async (kind, f) => {
    if (!f) return;
    await work(async () => {
      const full = await shrinkImage(f, 1100, 0.72), thumb = await shrinkImage(f, 150, 0.6);
      const r = await api('lic.photo.add', { id, kind, dataUrl: full, thumbUrl: thumb }, { rid: rid() });
      toast(r.duplicate ? 'Aa photo pehla thi chhe' : 'Photo save thayo'); setN(x => x + 1);
    });
  };
  const pick = (kind, cam) => async () => add(kind, await pickFile(cam));
  const view = x => openDialog(x.kind, () => <BigLic pid={x.pid} />, { maxWidth: 'sm', actions: close => <Button color="error" onClick={() => confirmBox('Aa photo delete karvo?').then(ok => { if (ok) work(async () => { await api('lic.photo.del', { pid: x.pid }, { rid: rid() }); toast('Delete thayu'); close(); setN(v => v + 1); }); })}>🗑 Delete</Button> });
  const onPaste = kind => e => { const it = Array.from((e.clipboardData || {}).items || []).find(i => i.type.startsWith('image/')); if (it) { e.preventDefault(); add(kind, it.getAsFile()); } };
  return <Stack gap={1.5}>{LPK.map(kind => <Box key={kind} tabIndex={0} onPaste={onPaste(kind)} sx={{ p: 1, border: '1px dashed #9db4e8', borderRadius: 2, outline: 'none' }}>
    <Stack direction="row" alignItems="center" gap={1} sx={{ mb: .8 }}><Typography fontWeight={800} sx={{ flex: 1 }}>{kind === 'PC Photo' ? '🖥 PC Photo' : '✅ Activation Photo'}</Typography>
      <Button size="small" variant="outlined" onClick={pick(kind, true)}>📷 Camera</Button><Button size="small" variant="contained" onClick={pick(kind, false)}>🖼 Gallery</Button></Stack>
    <Stack direction="row" gap={1} flexWrap="wrap">{!rows ? <Typography variant="caption">Load thay chhe…</Typography> : rows.filter(x => x.kind === kind).map(x => <Box key={x.pid} sx={{ textAlign: 'center', width: 96 }}><Box onClick={() => view(x)} component="img" src={x.thumb} alt="" sx={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 2, border: '1px solid #cbd5e1', cursor: 'pointer' }} /><Typography sx={{ fontSize: 10.5, lineHeight: 1.2 }} color="text.secondary">{String(x.at || '').replace('T', ' ')}</Typography></Box>)}
      {rows && !rows.some(x => x.kind === kind) && <Typography variant="caption" color="text.secondary">Photo nathi. Camera/Gallery dabavo, athva ahi click kari Ctrl+V (paste) karo.</Typography>}</Stack>
  </Box>)}</Stack>;
}
function BigLic({ pid }) {
  const [u, setU] = useState(null), [err, setErr] = useState('');
  useEffect(() => { api('lic.photo.full', { pid }).then(setU, e => setErr(e.message)); }, [pid]);
  return err ? <Typography>{err}</Typography> : u ? <img src={u} alt="" style={{ width: '100%', borderRadius: 10 }} /> : <Typography>Load thay chhe…</Typography>;
}

export default function Licenses() {
  const [rows, setRows] = useState(null), [n, setN] = useState(0), [q, setQ] = useState(''), [sw, setSw] = useState(''), [st, setSt] = useState(''), [pg, setPg] = useState(1), [sel, setSel] = useState(''), [tab, setTab] = useState(0);
  RELOAD = () => setN(x => x + 1);
  useEffect(() => { apiFast('lic.list', {}, r => setRows(r.rows), { fresh: true, loader: !rows }).then(() => { }, e => { setRows([]); toast(e.message, 'bad'); }); }, [n]);
  const all = rows || [];
  const sws = useMemo(() => [...new Set(all.map(r => r.software))].sort(), [all]);
  const stat = { cust: new Set(all.map(r => r.mobile)).size, total: all.length, act: all.filter(r => stOf(r) === 'Active').length, exp30: all.filter(r => stOf(r) === 'Expiring').length, exp: all.filter(r => stOf(r) === 'Expired').length };
  const list = all.filter(r => (!sw || r.software === sw) && (!st || stOf(r) === st) && (!q.trim() || (r.customer + ' ' + r.mobile + ' ' + r.key + ' ' + r.software + ' ' + r.id + ' ' + r.serial).toLowerCase().includes(q.trim().toLowerCase())));
  const pages = Math.max(1, Math.ceil(list.length / PER)), cur = Math.min(pg, pages), page = list.slice((cur - 1) * PER, cur * PER);
  const cur1 = all.find(r => r.id === sel) || list[0];
  const custRows = cur1 ? all.filter(r => r.mobile === cur1.mobile) : [];
  const del = r => confirmBox('Aa license delete karvu? ' + r.software + ' · ' + r.customer).then(ok => { if (ok) work(async () => { await api('lic.del', { id: r.id }, { rid: rid() }); toast('Delete thayu'); RELOAD(); }); });
  const cards = [['Total Customers', stat.cust, '#dbeafe', '#1d4ed8', ''], ['Total License', stat.total, '#dcfce7', '#15803d', ''], ['Activated', stat.act, '#d1fae5', '#047857', 'Active'], ['Expiring (30 Days)', stat.exp30, '#fce7f3', '#be185d', 'Expiring'], ['Expired', stat.exp, '#fee2e2', '#b91c1c', 'Expired']];
  return <Box>
    <Stack direction="row" alignItems="center" sx={{ mb: 1.5, px: 2, py: 1.3, borderRadius: 3, color: '#fff', background: 'linear-gradient(100deg,#050f2a,#0a2a6b)' }}>
      <Box sx={{ flex: 1 }}><Typography variant="h6" fontWeight={800}>🔑 License Keys</Typography><Typography variant="caption">Customer Wise License • PC Details • Activation Proof</Typography></Box>
      {isAdmin() && <Button variant="contained" sx={{ bgcolor: '#1d6bf3', fontWeight: 800 }} onClick={() => openForm()} disabled={!rows}>+ Add License Key</Button>}
    </Stack>
    <Box sx={{ display: 'grid', gap: 1.2, gridTemplateColumns: { xs: 'repeat(2,1fr)', md: 'repeat(5,1fr)' }, mb: 1.5 }}>
      {cards.map(([t, v, bg, fg, f]) => <Paper key={t} onClick={() => { setSt(f); setPg(1); }} sx={{ p: 1.5, textAlign: 'center', cursor: 'pointer', bgcolor: bg, borderRadius: 3, border: st === f && f ? '2px solid ' + fg : '2px solid transparent' }}><Typography variant="body2" fontWeight={700} sx={{ color: '#334155' }}>{t}</Typography><Typography variant="h4" fontWeight={900} sx={{ color: fg }}>{v}</Typography></Paper>)}
    </Box>
    <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', lg: '1.7fr 1fr' }, alignItems: 'start' }}>
      <Paper variant="outlined" sx={{ borderRadius: 3, p: 1.5, minWidth: 0 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} sx={{ mb: 1.5 }}>
          <TextField size="small" sx={{ flex: 1 }} placeholder="🔍 Customer / Mobile / Key / Serial" value={q} onChange={e => { setQ(e.target.value); setPg(1); }} />
          <TextField select size="small" sx={{ minWidth: 150 }} value={sw} onChange={e => { setSw(e.target.value); setPg(1); }} SelectProps={{ displayEmpty: true }}><MenuItem value="">All Software</MenuItem>{sws.map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}</TextField>
          <TextField select size="small" sx={{ minWidth: 130 }} value={st} onChange={e => { setSt(e.target.value); setPg(1); }} SelectProps={{ displayEmpty: true }}><MenuItem value="">All Status</MenuItem>{Object.keys(SC).map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}</TextField>
        </Stack>
        {!rows ? <Typography color="text.secondary">Load thay chhe…</Typography> : list.length === 0 ? <Typography color="text.secondary" sx={{ p: 2, textAlign: 'center' }}>Koi license nathi. "+ Add License Key" dabavo.</Typography> :
          <Box sx={{ overflowX: 'auto' }}><Box component="table" sx={{ width: '100%', minWidth: 720, borderCollapse: 'collapse', '& th': { background: NAVY, color: '#fff', p: '9px 8px', fontSize: 13, textAlign: 'left', whiteSpace: 'nowrap' }, '& td': { p: '8px', fontSize: 13.5, borderBottom: '1px solid #e5eaf5' }, '& tbody tr': { cursor: 'pointer' }, '& tbody tr:hover': { bgcolor: '#f5f8ff' } }}>
            <thead><tr><th>#</th><th>Customer</th><th>Mobile</th><th>Software</th><th>License Key</th><th>Expiry</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>{page.map((r, i) => <tr key={r.id} onClick={() => { setSel(r.id); setTab(0); }} style={cur1 && cur1.id === r.id ? { background: '#eaf1ff' } : undefined}>
              <td>{(cur - 1) * PER + i + 1}</td><td><b style={{ color: '#1d4ed8' }}>{r.customer}</b></td><td><b>{r.mobile}</b></td><td><b>{r.software}</b></td><td style={{ fontFamily: 'monospace', fontSize: 12.5 }}>{short(r.key)}</td><td>{r.noExpiry ? 'Lifetime' : dmy(r.expiry)}</td><td><Pill s={stOf(r)} /></td>
              <td style={{ whiteSpace: 'nowrap' }} onClick={e => e.stopPropagation()}><IconButton size="small" onClick={() => openView(r)}>👁</IconButton>{isAdmin() && <><IconButton size="small" onClick={() => openForm(r)}>✏️</IconButton><IconButton size="small" onClick={() => del(r)}>🗑</IconButton></>}</td></tr>)}</tbody></Box></Box>}
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: 1.5 }}><Typography variant="body2">Showing {list.length ? (cur - 1) * PER + 1 : 0} to {Math.min(cur * PER, list.length)} of {list.length} records</Typography>
          <Stack direction="row" gap={.5}><Button size="small" disabled={cur <= 1} onClick={() => setPg(cur - 1)}>«</Button><Typography sx={{ alignSelf: 'center', fontWeight: 800 }}>{cur} / {pages}</Typography><Button size="small" disabled={cur >= pages} onClick={() => setPg(cur + 1)}>»</Button></Stack></Stack>
      </Paper>
      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
        <Box sx={{ px: 2, py: 1.2, color: '#fff', background: 'linear-gradient(100deg,#050f2a,#0a2a6b)' }}><Typography fontWeight={800}>👤 Customer License Details</Typography></Box>
        {!cur1 ? <Typography color="text.secondary" sx={{ p: 2 }}>Koi customer pasand nathi.</Typography> : <Box sx={{ p: 1.5 }}>
          <Stack direction="row" gap={2} sx={{ mb: 1 }}><Box sx={{ flex: 1 }}><Typography variant="caption" color="text.secondary">Customer Name</Typography><Typography fontWeight={800}>{cur1.customer}</Typography></Box><Box><Typography variant="caption" color="text.secondary">Mobile No.</Typography><Typography fontWeight={800}>{cur1.mobile}</Typography></Box></Stack>
          <Stack direction="row" gap={2} flexWrap="wrap" sx={{ mb: 1 }}>{[['PC / Device', cur1.pc], ['Serial Number', cur1.serial], ['System Type', cur1.sys]].map(([a, b]) => <Box key={a} sx={{ flex: '1 1 90px' }}><Typography variant="caption" color="text.secondary">{a}</Typography><Typography fontWeight={700} sx={{ fontSize: 13.5 }}>{b || '—'}</Typography></Box>)}</Stack>
          <Tabs value={tab} onChange={(e, x) => setTab(x)} variant="fullWidth" sx={{ mb: 1 }}><Tab label={'License Keys (' + custRows.length + ')'} sx={{ fontWeight: 800, fontSize: 12.5 }} /><Tab label="PC Details" sx={{ fontWeight: 800, fontSize: 12.5 }} /><Tab label="Photos" sx={{ fontWeight: 800, fontSize: 12.5 }} /></Tabs>
          {tab === 0 && <Box><Stack direction="row" alignItems="center" sx={{ mb: .5 }}><Typography fontWeight={800} sx={{ flex: 1 }}>License Key Records ({custRows.length})</Typography>{isAdmin() && <Button size="small" variant="contained" onClick={() => openForm(null, { customer: cur1.customer, mobile: cur1.mobile, pc: cur1.pc, serial: cur1.serial, sys: cur1.sys })}>+ Add Key</Button>}</Stack>
            {custRows.map((r, i) => <Stack key={r.id} direction="row" gap={1} alignItems="center" onClick={() => openView(r)} sx={{ py: .8, borderBottom: '1px solid #e5eaf5', cursor: 'pointer' }}><Typography sx={{ width: 18 }}>{i + 1}</Typography><Box sx={{ flex: 1, minWidth: 0 }}><Typography fontWeight={700} sx={{ fontSize: 13.5 }}>{r.software}</Typography><Typography sx={{ fontFamily: 'monospace', fontSize: 12, wordBreak: 'break-all' }}>{r.key || '—'}</Typography></Box><Box sx={{ textAlign: 'right' }}><Typography sx={{ fontSize: 12 }}>{r.noExpiry ? 'Lifetime' : dmy(r.expiry)}</Typography><Pill s={stOf(r)} /></Box></Stack>)}</Box>}
          {tab === 1 && <Stack gap={.5}>{[['PC / Device', cur1.pc], ['Serial', cur1.serial], ['System', cur1.sys], ['Notes', cur1.notes]].map(([a, b]) => <Typography key={a} sx={{ fontSize: 13.5 }}><b>{a}:</b> {b || '—'}</Typography>)}</Stack>}
          {tab === 2 && <LicPhotos id={cur1.id} />}
          <Stack direction="row" gap={1} sx={{ mt: 1.5 }}>
            <Button fullWidth variant="contained" onClick={() => printCust(cur1.customer, cur1.mobile, custRows)}>🖨 Print</Button>
            <Button fullWidth variant="contained" color="success" component="a" target="_blank" rel="noopener" href={waUrl(cur1.mobile, 'Namaste ' + cur1.customer + ', tamari license details:\n' + custRows.map(r => '• ' + r.software + ': ' + (r.key || '—') + ' (' + (r.noExpiry ? 'Lifetime' : dmy(r.expiry)) + ')').join('\n') + '\n- C COMPUTER')}>💬 WhatsApp</Button>
            <Button fullWidth variant="outlined" onClick={() => csvDownload('licenses-' + cur1.mobile + '.csv', ['Customer', 'Mobile', 'Software', 'Key', 'Purchase', 'Expiry', 'Status'], custRows.map(r => [r.customer, r.mobile, r.software, r.key, r.purchase, r.noExpiry ? 'Lifetime' : r.expiry, stOf(r)]))}>⬇ Download</Button>
          </Stack></Box>}
      </Paper>
    </Box>
  </Box>;
}
