/* ===== Task / Work Assign: admin gives work to staff; staff see only their own; notifications stored in the database ===== */
import React, { useEffect, useMemo, useState } from 'react';
import { Box, Button, Checkbox, Chip, FormControlLabel, IconButton, MenuItem, Paper, Popover, Stack, Tab, Tabs, TextField, Typography, Badge } from '@mui/material';
import NotificationsIcon from '@mui/icons-material/NotificationsNone';
import { api, apiFast, S, rid, toast, work, isAdmin, shrinkImage, pickFile } from '../lib/core.js';
import { openDialog, confirmBox } from '../lib/ui.jsx';
import { go } from '../lib/nav.js';

const NAVY = '#0a2a6b';
const PC = { Low: ['#e2e8f0', '#475569'], Medium: ['#dbeafe', '#1d4ed8'], High: ['#fef3c7', '#b45309'], Urgent: ['#fee2e2', '#b91c1c'] };
/* task colour: Completed = green, Cancelled = grey, baki (pending) = red */
const TCOL = r => r.status === 'Completed' ? { bgcolor: '#ecfdf3', borderColor: '#86efac', borderLeft: '6px solid #16a34a', c: '#16a34a' } : r.status === 'Cancelled' ? { bgcolor: '#f8fafc', borderLeft: '6px solid #94a3b8', c: '#94a3b8' } : { bgcolor: '#fef2f2', borderColor: '#fca5a5', borderLeft: '6px solid #dc2626', c: '#dc2626' };
const SC = { Assigned: ['#ede9fe', '#6d28d9'], Accepted: ['#dbeafe', '#1d4ed8'], 'In Progress': ['#fef3c7', '#b45309'], 'On Hold': ['#e2e8f0', '#475569'], Completed: ['#dcfce7', '#15803d'], Cancelled: ['#f1f5f9', '#64748b'], Overdue: ['#fee2e2', '#b91c1c'] };
const Pill = ({ s, map }) => { const c = (map || SC)[s] || ['#eee', '#333']; return <Box component="span" sx={{ px: 1.2, py: .25, borderRadius: 1.5, fontWeight: 800, fontSize: 12, bgcolor: c[0], color: c[1], whiteSpace: 'nowrap' }}>{s}</Box>; };
const ymd = d => { const z = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); };
const fdt = d => d ? d.replace('T', ' ').slice(0, 16) : '—';
let RELOAD = () => { };
const eff = r => r.overdue ? 'Overdue' : r.status;

/* ---------- notification bell + login popup (used in the top bar) ---------- */
function ccNotify(title, body) {
  try { const A = window.AudioContext || window.webkitAudioContext; if (A) { const c = new A(), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; o.connect(g); g.connect(c.destination); g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(0.25, c.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.5); o.start(); o.stop(c.currentTime + 0.55); } } catch (e) { }
  try { toast('🔔 ' + body, 'ok'); } catch (e) { }
  try {
    if (window.Notification && Notification.permission === 'granted') {
      const opt = { body, tag: 'cc-notes', icon: 'icon-192.png', renotify: true };
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) navigator.serviceWorker.getRegistration().then(r => { if (r && r.showNotification) r.showNotification(title, opt); else new Notification(title, opt); }).catch(() => { try { new Notification(title, opt); } catch (e) { } });
      else new Notification(title, opt);
    }
  } catch (e) { }
}
/* ---------- real phone push (works with the ERP closed): subscribe this phone, saved in Supabase table erp_push_subs ---------- */
const PUSH_URL = 'https://feqjjixmxdtkfcfhzmln.supabase.co/functions/v1/erp-push';
const b64u = v => { const p = '='.repeat((4 - v.length % 4) % 4), r = atob((v + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); };
const pushOk = () => !!(window.Notification && 'serviceWorker' in navigator && 'PushManager' in window);
async function pushSubscribe(ask) {
  if (!pushOk()) throw new Error('Aa phone/browser ma push nathi chalatu. ERP ne Home Screen ma add karine icon thi kholo.');
  if (Notification.permission === 'default' && ask) await Notification.requestPermission();
  if (Notification.permission !== 'granted') throw new Error('Notification Allow nathi karyu.');
  const reg = await navigator.serviceWorker.ready;
  const k = await (await fetch(PUSH_URL + '?a=key')).json();
  let sub = await reg.pushManager.getSubscription();
  if (sub) { try { const cur = btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); if (cur !== k.key) { await sub.unsubscribe(); sub = null; } } catch (e) { } }   /* old phone address made with a different key: renew it */
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(k.key) });
  const r = await (await fetch(PUSH_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ a: 'sub', user: (S.user && (S.user.role === 'ADMIN' ? 'admin' : S.user.name)) || '', sub: sub.toJSON() }) })).json();
  if (!r.ok) throw new Error('Save na thayu');
  try { localStorage.setItem('ccPushOn', '1'); } catch (e) { }
}
export function PushButton() {
  const [on, setOn] = useState(() => { try { return localStorage.getItem('ccPushOn') === '1'; } catch (e) { return false; } });
  useEffect(() => { if (on) pushSubscribe(false).catch(() => { }); }, []);   /* quietly refresh the saved phone address */
  if (!pushOk()) return null;
  return <Box sx={{ p: 1.2, borderTop: '1px solid #e2e8f0' }}>{on ? <Typography variant="caption" color="success.main" sx={{ fontWeight: 700 }}>✅ Aa phone ma notification chalu chhe</Typography> : <Button fullWidth size="small" variant="contained" color="success" onClick={async () => { try { await pushSubscribe(true); setOn(true); toast('Notification chalu thayu ✓', 'ok'); } catch (e) { toast(e.message || 'Na thayu', 'bad'); } }}>🔔 Notification chalu karo</Button>}</Box>;
}
export function NotifBell() {
  const [d, setD] = useState({ unread: 0, rows: [] }), [an, setAn] = useState(null);
  const load = () => api('wt.notes', {}, { fresh: true, loader: false }).then(setD, () => { });
  useEffect(() => {
    const first = setTimeout(() => api('wt.notes', {}, { fresh: true, loader: false }).then(r => {
      setD(r);
      let seen = ''; try { seen = sessionStorage.getItem('ccWtLogin') || ''; } catch (e) { }
      const fresh = r.rows.filter(x => !x.read);
      if (!seen && fresh.length) {
        try { sessionStorage.setItem('ccWtLogin', '1'); } catch (e) { }
        openDialog('🔔 Tamara navi notification (' + fresh.length + ')', () => <Stack gap={1}>{fresh.slice(0, 8).map(x => <Paper key={x.id} variant="outlined" sx={{ p: 1 }}><Typography sx={{ fontWeight: 700 }}>{x.text}</Typography><Typography variant="caption" color="text.secondary">{x.at}</Typography></Paper>)}</Stack>,
          { maxWidth: 'xs', actions: close => <><Button onClick={() => { api('wt.read', { all: true }).then(() => load()); close(); }}>Vanchyu</Button><Button variant="contained" onClick={() => { close(); go(fresh.some(x => !/^CC-ONS-/.test(x.tid || '')) ? 'worktasks' : 'onsite'); }}>Kholo</Button></> });
      } else try { sessionStorage.setItem('ccWtLogin', '1'); } catch (e) { }
    }, () => { }), 25000);   /* wait so the first screen loads first */
    /* every minute: new task / Serial Pending -> sound + phone/PC system notification (works while the ERP is open, also in the background) */
    let prevU = null, prevP = null, lastP = 0;
    const watch = async () => {
      if (document.hidden) return;   /* 29 Dec: no background checks while the ERP window is not in front, so open screens load faster */
      try {
        const r = await api('wt.notes', {}, { fresh: true, loader: false }); setD(r);
        let pc = null; if (Date.now() - lastP >= 5 * 60000) { lastP = Date.now(); try { const q = await api('part.pending', {}, { fresh: true, loader: false }); pc = q && typeof q.count === 'number' ? q.count : null; } catch (e) { } }   /* 29 Dec: Serial Pending count every 5 min (it is a heavy server call) */
        const msgs = [];
        if (prevU !== null && r.unread > prevU) { const x = (r.rows || []).find(y => !y.read); msgs.push(x ? x.text : 'Navi notification'); }
        if (prevP !== null && pc !== null && pc > prevP) msgs.push('Navo Serial Pending: ' + (pc - prevP));
        prevU = r.unread; if (pc !== null) prevP = pc;
        if (msgs.length) ccNotify('C COMPUTER', msgs.join(' · '));
      } catch (e) { }
    };
    const t = setInterval(watch, 3 * 60000); watch();   /* 29 Dec: every 3 min (was every minute) */
    document.addEventListener('visibilitychange', () => { if (!document.hidden) watch(); });
    return () => { clearTimeout(first); clearInterval(t); };
  }, []);
  const mark = () => api('wt.read', { all: true }).then(load, () => { });
  return <>
    <IconButton title="Notifications" onClick={e => setAn(e.currentTarget)}><Badge color="error" badgeContent={d.unread} max={99}><NotificationsIcon /></Badge></IconButton>
    <Popover open={!!an} anchorEl={an} onClose={() => setAn(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
      <Box sx={{ width: 330, maxWidth: '92vw' }}>
        <Stack direction="row" alignItems="center" sx={{ px: 1.5, py: 1, bgcolor: NAVY, color: '#fff' }}><Typography fontWeight={800} sx={{ flex: 1 }}>🔔 Notifications</Typography><Button size="small" sx={{ color: '#fff' }} onClick={mark}>Badhu vanchyu</Button></Stack>
        <Box sx={{ maxHeight: 360, overflow: 'auto' }}>{!d.rows.length ? <Typography sx={{ p: 2 }} color="text.secondary">Koi notification nathi.</Typography> : d.rows.map(x => <Box key={x.id} onClick={() => { setAn(null); go(/^CC-ONS-/.test(x.tid || '') ? 'onsite' : 'worktasks'); }} sx={{ px: 1.5, py: 1, borderBottom: '1px solid #eef1f7', cursor: 'pointer', bgcolor: x.read ? '#fff' : '#eff6ff' }}><Typography sx={{ fontSize: 13.5, fontWeight: x.read ? 500 : 800 }}>{x.text}</Typography><Typography variant="caption" color="text.secondary">{x.at}</Typography></Box>)}</Box>
      <PushButton /></Box></Popover></>;
}

/* ---------- photos of one task ---------- */
function BigImg({ fid }) {
  const [u, setU] = useState(null), [err, setErr] = useState('');
  useEffect(() => { api('wt.photo.full', { fid }).then(setU, e => setErr(e.message)); }, [fid]);
  return err ? <Typography>{err}</Typography> : u ? <img src={u} alt="" style={{ width: '100%', borderRadius: 10 }} /> : <Typography>Load thay chhe…</Typography>;
}
async function upPhoto(id, kind, file) {
  const full = await shrinkImage(file, 1100, 0.72), thumb = await shrinkImage(file, 150, 0.6);
  return api('wt.photo.add', { id, kind, dataUrl: full, thumbUrl: thumb }, { rid: rid() });
}

/* ---------- task details (both roles) ---------- */
function TaskView({ id, adm, close }) {
  const [d, setD] = useState(null), [n, setN] = useState(0), [rm, setRm] = useState('');
  useEffect(() => { api('wt.detail', { id }, { fresh: true }).then(setD, e => toast(e.message, 'bad')); }, [id, n]);
  if (!d) return <Typography>Load thay chhe…</Typography>;
  const t = d.task, fin = t.status === 'Completed' || t.status === 'Cancelled', mine = adm || t.staff === S.user.name;
  const st = (status) => work(async () => { await api('wt.status', { id, status, remark: rm }, { rid: rid() }); toast('Task update thayu ✓', 'ok'); setRm(''); setN(x => x + 1); RELOAD(); });
  const addPh = (kind, cam) => async () => { const f = await pickFile(cam); if (!f) return; work(async () => { const r = await upPhoto(id, kind, f); toast(r.duplicate ? 'Aa photo pehla thi chhe' : 'Photo save thayo'); setN(x => x + 1); }); };
  const sendRm = () => work(async () => { await api('wt.comment', { id, text: rm }, { rid: rid() }); setRm(''); setN(x => x + 1); });
  const ph = kind => d.files.filter(f => f.kind === kind);
  const strip = (kind, title) => <Box><Typography fontWeight={800} sx={{ fontSize: 13.5 }}>{title}</Typography><Stack direction="row" gap={1} flexWrap="wrap" sx={{ my: .5 }}>{ph(kind).map(f => <Box key={f.fid} component="img" src={f.thumb} alt="" onClick={() => openDialog(title, () => <BigImg fid={f.fid} />, { maxWidth: 'sm' })} sx={{ width: 80, height: 80, objectFit: 'cover', borderRadius: 2, border: '1px solid #cbd5e1', cursor: 'pointer' }} />)}{!ph(kind).length && <Typography variant="caption" color="text.secondary">Photo nathi</Typography>}</Stack>
    {mine && !fin && (kind === 'Done' || adm) && <Stack direction="row" gap={1}><Button size="small" variant="outlined" onClick={addPh(kind, true)}>📷 Camera</Button><Button size="small" variant="contained" onClick={addPh(kind, false)}>🖼 Gallery</Button></Stack>}</Box>;
  return <Stack gap={1.3}>
    <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap"><Pill s={t.prio} map={PC} /><Pill s={eff(t)} /><Typography variant="body2">👤 <b>{t.staff}</b></Typography><Typography variant="body2">· Due: <b>{fdt(t.due)}</b></Typography></Stack>
    <Typography sx={{ whiteSpace: 'pre-wrap' }}>{t.detail || '—'}</Typography>
    <Typography variant="caption" color="text.secondary">{t.cat} · Aapyu: {t.by} {t.at}{t.acc ? ' · Accepted ' + t.acc : ''}{t.start ? ' · Started ' + t.start : ''}{t.done ? ' · Done ' + t.done : ''}</Typography>
    {strip('Assign', '📎 Task ni photo')}
    {strip('Done', '✅ Complete / progress photo')}
    <Typography fontWeight={800}>Remarks</Typography>
    {d.comments.length ? d.comments.map((c, i) => <Box key={i} sx={{ borderLeft: '3px solid #cbd5e1', px: 1.2 }}><small>{c.at} · {c.by}</small><br />{c.text}</Box>) : <Typography variant="caption" color="text.secondary">Koi remark nathi</Typography>}
    {mine && <TextField size="small" label="Remark / progress lakho" value={rm} onChange={e => setRm(e.target.value)} multiline />}
    {mine && !fin && <Stack direction="row" gap={1} flexWrap="wrap">
      {rm.trim() && <Button variant="outlined" onClick={sendRm}>💬 Remark moklo</Button>}
      {!adm && t.status === 'Assigned' && <Button variant="contained" onClick={() => st('Accepted')}>✔ Accept</Button>}
      {!adm && (t.status === 'Assigned' || t.status === 'Accepted' || t.status === 'On Hold') && <Button variant="contained" color="warning" onClick={() => st('In Progress')}>▶ Start</Button>}
      {!adm && t.status === 'In Progress' && <Button variant="outlined" onClick={() => st('On Hold')}>⏸ Hold</Button>}
      <Button variant="contained" color="success" onClick={() => st('Completed')}>✅ Complete{adm ? ' (Admin)' : ''}</Button>
    </Stack>}
  </Stack>;
}
const openTask = (r, adm) => openDialog(r.title, close => <TaskView id={r.id} adm={adm} close={close} />, { maxWidth: 'sm', actions: close => <Button onClick={close}>Close</Button> });

/* ---------- create / edit (admin) ---------- */
function TaskForm({ v, meta }) {
  const [, bump] = useState(0), set = (k, x) => { v[k] = x; bump(n => n + 1); };
  const tog = s => { v.staff = v.staff.includes(s) ? v.staff.filter(x => x !== s) : v.staff.concat([s]); bump(n => n + 1); };
  return <Stack gap={1.5} sx={{ pt: .5 }}>
    <TextField label="Task title *" value={v.title} onChange={e => set('title', e.target.value)} fullWidth />
    <TextField label="Description" value={v.detail} onChange={e => set('detail', e.target.value)} multiline minRows={3} fullWidth />
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5}>
      <TextField select fullWidth label="Category" value={v.cat} onChange={e => set('cat', e.target.value)}>{meta.cats.map(x => <MenuItem key={x} value={x}>{x}</MenuItem>)}</TextField>
      <TextField select fullWidth label="Priority" value={v.prio} onChange={e => set('prio', e.target.value)}>{meta.prios.map(x => <MenuItem key={x} value={x}>{x}</MenuItem>)}</TextField>
      <TextField fullWidth type="datetime-local" label="Due date & time" InputLabelProps={{ shrink: true }} value={v.due} onChange={e => set('due', e.target.value)} />
    </Stack>
    {!v.id ? <Box><Typography fontWeight={800} sx={{ mb: .5 }}>Konne aapvo * (ek ke vadhu)</Typography><Stack direction="row" gap={1} flexWrap="wrap">{meta.staff.map(s => <Chip key={s} label={s} clickable color={v.staff.includes(s) ? 'primary' : 'default'} variant={v.staff.includes(s) ? 'filled' : 'outlined'} onClick={() => tog(s)} />)}</Stack></Box> : <Typography variant="body2">👤 {v.staffName} (badalva mate 🔁 Reassign vapro)</Typography>}
    <FormControlLabel control={<Checkbox checked={v.notify} onChange={e => set('notify', e.target.checked)} />} label="Staff ne notification moklo" />
    {!v.id && <Box><Typography fontWeight={800}>Photo / attachment (jaruri hoy to)</Typography><Stack direction="row" gap={1} alignItems="center" flexWrap="wrap"><Button size="small" variant="outlined" onClick={async () => { const fs = await pickFile(false, 'image/*', true); if (fs && fs.length) { v.files = v.files.concat(fs).slice(0, 6); bump(n => n + 1); } }}>🖼 Photo umero</Button>{v.files.map((f, i) => <Chip key={i} size="small" label={f.name.slice(0, 18)} onDelete={() => { v.files = v.files.filter((_, j) => j !== i); bump(n => n + 1); }} />)}</Stack></Box>}
  </Stack>;
}
function taskForm(meta, r) {
  const v = r ? { id: r.id, title: r.title, detail: r.detail, cat: r.cat, prio: r.prio, due: (r.due || '').replace(' ', 'T'), staff: [], staffName: r.staff, notify: r.notify, files: [] }
    : { id: '', title: '', detail: '', cat: 'General', prio: 'Medium', due: '', staff: [], notify: true, files: [] };
  const _r = rid();
  openDialog(r ? 'Task fer-far · ' + r.id : '➕ Navu Task', () => <TaskForm v={v} meta={meta} />, {
    maxWidth: 'sm', actions: close => <><Button color="inherit" onClick={close}>Cancel</Button><Button variant="contained" onClick={() => {
      if (v.title.trim().length < 2) return toast('Task nu title lakho', 'bad');
      if (!v.id && !v.staff.length) return toast('Konne aapvo te pasand karo', 'bad');
      work(async () => {
        const res = await api('wt.save', { id: v.id, title: v.title, detail: v.detail, cat: v.cat, prio: v.prio, due: v.due.replace('T', ' '), staff: v.staff, notify: v.notify }, { rid: _r });
        for (const id of (res.ids || [])) for (const f of v.files) { try { await upPhoto(id, 'Assign', f); } catch (e) { toast('Photo na gayo: ' + e.message, 'bad'); } }
        toast(r ? 'Task save thayu ✓' : 'Task apayu ✓ (' + (res.ids || []).length + ' staff ne)', 'ok'); close(); RELOAD();
      });
    }}>Save</Button></>
  });
}
function ReassignBody({ v, meta, r }) {
  const [, b] = useState(0);
  return <TextField select fullWidth label="Navo staff" value={v.to} onChange={e => { v.to = e.target.value; b(n => n + 1); }}>{meta.staff.filter(s => s !== r.staff).map(x => <MenuItem key={x} value={x}>{x}</MenuItem>)}</TextField>;
}
function reassign(meta, r) {
  const v = { to: '' };
  openDialog('🔁 Reassign · ' + r.title, () => <ReassignBody v={v} meta={meta} r={r} />,
    { maxWidth: 'xs', actions: close => <><Button onClick={close}>Cancel</Button><Button variant="contained" onClick={() => { if (!v.to) return toast('Staff pasand karo', 'bad'); work(async () => { await api('wt.reassign', { id: r.id, staff: v.to }, { rid: rid() }); toast('Reassign thayu ✓', 'ok'); close(); RELOAD(); }); }}>Reassign</Button></> });
}

/* ---------- page ---------- */
export default function WorkTasks() {
  const adm = isAdmin();
  const [d, setD] = useState(null), [n, setN] = useState(0), [f, setF] = useState('Pending'), [q, setQ] = useState(''), [tab, setTab] = useState(0), [rep, setRep] = useState(null), [sf, setSf] = useState('');
  RELOAD = () => setN(x => x + 1);
  /* Purchase Pending tasks finish by themselves once the serial is in stock: the server checks this when the pending list is read */
  useEffect(() => { let on = true; api('part.pending', {}, { loader: false, fresh: true }).then(() => { if (on) apiFast('wt.list', {}, setD, { fresh: true, loader: false }).catch(() => { }); }, () => { }); return () => { on = false; }; }, []);
  useEffect(() => { apiFast('wt.list', {}, setD, { fresh: true, loader: !d }).then(() => { }, e => { setD({ rows: [], cats: [], prios: [], staff: [] }); toast(e.message, 'bad'); }); }, [n]);
  useEffect(() => { if (adm && tab === 1) api('wt.report', {}, { fresh: true }).then(r => setRep(r.rows), e => toast(e.message, 'bad')); }, [tab, n]);
  const rows = (d && d.rows) || [], today = ymd(new Date());
  const cnt = { total: rows.length, pend: rows.filter(r => r.status === 'Assigned' || r.status === 'Accepted').length, prog: rows.filter(r => r.status === 'In Progress').length, done: rows.filter(r => r.status === 'Completed').length, over: rows.filter(r => r.overdue).length };
  const FL = ['All', 'Today', 'Upcoming', 'Pending', 'In Progress', 'Completed', 'Overdue'];
  const pass = r => f === 'All' ? true : f === 'Today' ? (r.due || '').slice(0, 10) === today && r.status !== 'Cancelled' : f === 'Upcoming' ? (r.due || '').slice(0, 10) > today && !['Completed', 'Cancelled'].includes(r.status) : f === 'Pending' ? ['Assigned', 'Accepted', 'On Hold'].includes(r.status) : f === 'In Progress' ? r.status === 'In Progress' : f === 'Completed' ? r.status === 'Completed' : r.overdue;
  const list = rows.filter(r => pass(r) && (!sf || r.staff === sf) && (!q.trim() || (r.title + ' ' + r.staff + ' ' + r.id).toLowerCase().includes(q.trim().toLowerCase())));
  const cards = [['Total Assigned', cnt.total, '#dbeafe', '#1d4ed8', 'All'], ['Pending', cnt.pend, '#ede9fe', '#6d28d9', 'Pending'], ['In Progress', cnt.prog, '#fef3c7', '#b45309', 'In Progress'], ['Completed', cnt.done, '#dcfce7', '#15803d', 'Completed'], ['Overdue', cnt.over, '#fee2e2', '#b91c1c', 'Overdue']];
  const act = (r, st) => work(async () => { await api('wt.status', { id: r.id, status: st }, { rid: rid() }); toast('Update thayu ✓', 'ok'); RELOAD(); });
  return <Box>
    <Stack direction="row" alignItems="center" sx={{ mb: 1.5, px: 2, py: 1.3, borderRadius: 3, color: '#fff', background: 'linear-gradient(100deg,#050f2a,#0a2a6b)' }}>
      <Box sx={{ flex: 1 }}><Typography variant="h6" fontWeight={800}>📋 Task / Work Assign</Typography><Typography variant="caption">{adm ? 'Staff ne kaam aapo ane progress joo' : 'Tamara kaam (My Tasks)'}</Typography></Box>
      {adm && <Button variant="contained" sx={{ bgcolor: '#1d6bf3', fontWeight: 800 }} disabled={!d} onClick={() => taskForm(d, null)}>+ Navu Task</Button>}
    </Stack>
    <Box sx={{ display: 'grid', gap: 1.2, gridTemplateColumns: { xs: 'repeat(2,1fr)', md: 'repeat(5,1fr)' }, mb: 1.5 }}>
      {cards.map(([t, v, bg, fg, k]) => <Paper key={t} onClick={() => { setF(k); setTab(0); }} sx={{ p: 1.5, textAlign: 'center', cursor: 'pointer', bgcolor: bg, borderRadius: 3, border: f === k ? '2px solid ' + fg : '2px solid transparent' }}><Typography variant="body2" fontWeight={800}>{t}</Typography><Typography variant="h4" fontWeight={900} sx={{ color: fg }}>{v}</Typography></Paper>)}
    </Box>
    {adm && <Tabs value={tab} onChange={(e, x) => setTab(x)} sx={{ mb: 1 }}><Tab label="Badha Task" sx={{ fontWeight: 800 }} /><Tab label="Staff Report" sx={{ fontWeight: 800 }} /></Tabs>}
    {adm && tab === 1 ? <Paper variant="outlined" sx={{ borderRadius: 3, overflowX: 'auto' }}>{!rep ? <Typography sx={{ p: 2 }}>Load thay chhe…</Typography> : !rep.length ? <Typography sx={{ p: 2 }} color="text.secondary">Haju koi task nathi.</Typography> :
      <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', '& th': { background: NAVY, color: '#fff', p: '9px 8px', fontSize: 13, textAlign: 'left' }, '& td': { p: '8px', borderBottom: '1px solid #e5eaf5', fontSize: 13.5 } }}><thead><tr><th>Staff</th><th>Total</th><th>Completed</th><th>In Progress</th><th>Pending</th><th>Overdue</th><th>Time par</th><th>Cancelled</th></tr></thead>
        <tbody>{rep.map(x => <tr key={x.staff}><td><b>{x.staff}</b></td><td>{x.total}</td><td style={{ color: '#15803d', fontWeight: 800 }}>{x.done}</td><td>{x.prog}</td><td>{x.pending}</td><td style={{ color: x.overdue ? '#b91c1c' : undefined, fontWeight: 800 }}>{x.overdue}</td><td>{x.done ? Math.round(100 * x.onTime / x.done) + '%' : '—'}</td><td>{x.cancelled}</td></tr>)}</tbody></Box>}</Paper> : <>
      <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} sx={{ mb: 1 }}>
        <TextField size="small" sx={{ flex: 1 }} placeholder="🔍 Task / staff / ID" value={q} onChange={e => setQ(e.target.value)} />
        {adm && d && d.staff && <TextField select size="small" sx={{ minWidth: 150 }} value={sf} onChange={e => setSf(e.target.value)} SelectProps={{ displayEmpty: true }}><MenuItem value="">All Staff</MenuItem>{d.staff.map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}</TextField>}
      </Stack>
      <Stack direction="row" gap={.7} flexWrap="wrap" sx={{ mb: 1.2 }}>{FL.map(x => <Chip key={x} label={x} clickable color={f === x ? 'primary' : 'default'} onClick={() => setF(x)} />)}</Stack>
      {!d ? <Typography>Load thay chhe…</Typography> : !list.length ? <Typography color="text.secondary" sx={{ p: 2, textAlign: 'center' }}>Koi task nathi.</Typography> :
        adm ? <Paper variant="outlined" sx={{ borderRadius: 3, overflowX: 'auto' }}><Box component="table" sx={{ width: '100%', minWidth: 820, borderCollapse: 'collapse', '& th': { background: NAVY, color: '#fff', p: '9px 8px', fontSize: 13, textAlign: 'left', whiteSpace: 'nowrap' }, '& td': { p: '8px', borderBottom: '1px solid #e5eaf5', fontSize: 13.5, verticalAlign: 'middle' }, '& tbody tr:hover': { background: '#f4f7ff' } }}>
          <thead><tr><th>Task ID</th><th>Task Title</th><th>Assigned Staff</th><th>Priority</th><th>Created</th><th>Due</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>{list.map(r => <tr key={r.id} style={{ background: TCOL(r).bgcolor, boxShadow: 'inset 5px 0 0 ' + TCOL(r).c }}><td style={{ fontSize: 12 }}>{r.id}</td><td><b>{r.title}</b></td><td>{r.staff}</td><td><Pill s={r.prio} map={PC} /></td><td>{(r.at || '').slice(0, 10)}</td><td style={{ color: r.overdue ? '#b91c1c' : undefined, fontWeight: r.overdue ? 800 : 400 }}>{fdt(r.due)}</td><td><Pill s={eff(r)} /></td>
            <td style={{ whiteSpace: 'nowrap' }}><IconButton size="small" title="View / Track" onClick={() => openTask(r, true)}>👁</IconButton><IconButton size="small" title="Edit" onClick={() => taskForm(d, r)}>✏️</IconButton><IconButton size="small" title="Reassign" onClick={() => reassign(d, r)}>🔁</IconButton>
              <IconButton size="small" title="Complete (puru karyu)" disabled={r.status === 'Cancelled' || r.status === 'Completed'} onClick={() => act(r, 'Completed')}>✅</IconButton>
              <IconButton size="small" title="Cancel" disabled={r.status === 'Cancelled' || r.status === 'Completed'} onClick={() => confirmBox('Task cancel karvu? ' + r.title).then(ok => { if (ok) work(async () => { await api('wt.cancel', { id: r.id }, { rid: rid() }); toast('Cancel thayu'); RELOAD(); }); })}>🚫</IconButton>
              <IconButton size="small" title="Delete" onClick={() => confirmBox('Task delete karvu? ' + r.title).then(ok => { if (ok) work(async () => { await api('wt.del', { id: r.id }, { rid: rid() }); toast('Delete thayu'); RELOAD(); }); })}>🗑</IconButton></td></tr>)}</tbody></Box></Paper>
          : <Stack gap={1}>{list.map(r => <Paper key={r.id} variant="outlined" sx={{ p: 1.4, borderRadius: 3, ...TCOL(r) }}>
            <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ mb: .5 }}><Typography fontWeight={800} sx={{ flex: 1, minWidth: 140 }}>{r.title}</Typography><Pill s={r.prio} map={PC} /><Pill s={eff(r)} /></Stack>
            {r.detail && <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', mb: .5 }}>{r.detail.length > 140 ? r.detail.slice(0, 140) + '…' : r.detail}</Typography>}
            <Typography variant="caption" color="text.secondary">Due: <b style={{ color: r.overdue ? '#b91c1c' : undefined }}>{fdt(r.due)}</b> · {r.cat} · {r.by}</Typography>
            <Stack direction="row" gap={1} sx={{ mt: 1 }} flexWrap="wrap"><Button size="small" variant="outlined" onClick={() => openTask(r, false)}>👁 Kholo</Button>
              {r.status === 'Assigned' && <Button size="small" variant="contained" onClick={() => act(r, 'Accepted')}>✔ Accept</Button>}
              {['Assigned', 'Accepted', 'On Hold'].includes(r.status) && <Button size="small" variant="contained" color="warning" onClick={() => act(r, 'In Progress')}>▶ Start</Button>}
              {r.status === 'In Progress' && <Button size="small" variant="contained" color="success" onClick={() => openTask(r, false)}>✅ Complete</Button>}</Stack></Paper>)}</Stack>}
    </>}
  </Box>;
}
