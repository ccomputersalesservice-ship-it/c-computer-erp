/* Onsite Visit: customer na ghare/dukan par su kaam karyu + customer ni sign (aangli thi) */
import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, Paper, Stack, TextField, Typography, Chip } from '@mui/material';
import { api, rid, toast, work, inr } from '../lib/core.js';
import { openDialog } from '../lib/ui.jsx';

const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const dmy = d => { const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '-' + m[2] + '-' + m[1] : (d || '—'); };
let RELOAD = () => { };

function SignPad({ pad }) {
  const ref = useRef(null), st = useRef({ d: false, n: 0 });
  useEffect(() => {
    const c = ref.current, x = c.getContext('2d'); x.lineWidth = 2.5; x.lineCap = 'round'; x.strokeStyle = '#0a2a6b'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    pad.clear = () => { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); st.current.n = 0; };
    pad.get = () => st.current.n > 15 ? c.toDataURL('image/jpeg', 0.6) : '';
    const pos = e => { const r = c.getBoundingClientRect(), t = e.touches ? e.touches[0] : e; return [(t.clientX - r.left) * c.width / r.width, (t.clientY - r.top) * c.height / r.height]; };
    const dn = e => { e.preventDefault(); st.current.d = true; const [a, b] = pos(e); x.beginPath(); x.moveTo(a, b); };
    const mv = e => { if (!st.current.d) return; e.preventDefault(); const [a, b] = pos(e); x.lineTo(a, b); x.stroke(); st.current.n++; };
    const up = () => { st.current.d = false; };
    c.addEventListener('touchstart', dn, { passive: false }); c.addEventListener('touchmove', mv, { passive: false }); c.addEventListener('touchend', up);
    c.addEventListener('mousedown', dn); c.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
    return () => { window.removeEventListener('mouseup', up); };
  }, []);
  return <Box>
    <canvas ref={ref} width={600} height={240} style={{ width: '100%', height: 170, border: '2px dashed #0a2a6b', borderRadius: 12, touchAction: 'none', background: '#fff' }} />
    <Button size="small" onClick={() => pad.clear && pad.clear()}>🧹 Sign pachhi karo</Button>
  </Box>;
}

function openNew() {
  const v = { date: today(), customer: '', mobile: '', address: '', problem: '', work: '', amount: '' }, pad = {}, _r = rid();
  const F = () => { const [, f] = useState(0); const set = (k, x) => { v[k] = x; f(n => n + 1); };
    return <Stack gap={1.4} sx={{ pt: .5 }}>
      <TextField label="Customer naam *" value={v.customer} onChange={e => set('customer', e.target.value)} fullWidth />
      <TextField label="Mobile" value={v.mobile} onChange={e => set('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))} fullWidth inputProps={{ inputMode: 'numeric' }} />
      <TextField label="Address / jagya" value={v.address} onChange={e => set('address', e.target.value)} fullWidth />
      <TextField label="Su problem hati" value={v.problem} onChange={e => set('problem', e.target.value)} fullWidth multiline minRows={2} />
      <TextField label="Customer ne tya su kaam karyu *" value={v.work} onChange={e => set('work', e.target.value)} fullWidth multiline minRows={3} />
      <TextField label="Rakam ₹ (jo lidhi hoy to)" value={v.amount} onChange={e => set('amount', e.target.value.replace(/[^\d.]/g, ''))} fullWidth inputProps={{ inputMode: 'decimal' }} />
      <Typography fontWeight={800}>✍️ Customer ni sign (aangli thi)</Typography>
      <SignPad pad={pad} />
    </Stack>; };
  openDialog('📍 Navi Onsite Visit', () => <F />, { maxWidth: 'sm', actions: close => <><Button color="inherit" onClick={close}>Cancel</Button>
    <Button variant="contained" onClick={() => {
      if (v.customer.trim().length < 2) return toast('Customer naam lakho', 'bad');
      if (v.mobile && v.mobile.length !== 10) return toast('Mobile 10 ank no lakho', 'bad');
      if (v.work.trim().length < 2) return toast('Su kaam karyu te lakho', 'bad');
      const sign = pad.get && pad.get(); if (!sign) return toast('Customer ni sign levi jaruri chhe', 'bad');
      work(async () => { await api('onsite.save', { ...v, sign }, { rid: _r }); toast('Visit save thayi ✓', 'ok'); close(); RELOAD(); });
    }}>💾 Save</Button></> });
}

function openView(r) {
  const B = () => { const [o, setO] = useState(null);
    useEffect(() => { api('onsite.get', { id: r.id }, { fresh: true }).then(setO, e => toast(e.message, 'bad')); }, []);
    if (!o) return <Typography>Load thai rahyu chhe…</Typography>;
    return <Stack gap={1}>
      <Typography><b>{o.customer}</b> {o.mobile && '· ' + o.mobile}</Typography>
      {o.address && <Typography variant="body2">📍 {o.address}</Typography>}
      <Typography variant="body2" color="text.secondary">{dmy(o.date)} · {o.staff} · {o.id}</Typography>
      {o.problem && <Paper variant="outlined" sx={{ p: 1.2, borderRadius: 2 }}><b>Problem:</b> {o.problem}</Paper>}
      <Paper variant="outlined" sx={{ p: 1.2, borderRadius: 2 }}><b>Kaam karyu:</b> {o.work}</Paper>
      {o.amount > 0 && <Typography><b>Rakam:</b> {inr(o.amount)}</Typography>}
      <Typography fontWeight={800}>Customer ni sign</Typography>
      {o.sign ? <img src={o.sign} alt="sign" style={{ width: '100%', maxWidth: 420, border: '1px solid #cbd5e1', borderRadius: 10 }} /> : <Typography color="text.secondary">—</Typography>}
    </Stack>; };
  openDialog('Onsite · ' + r.id, () => <B />, { maxWidth: 'sm' });
}

export default function Onsite() {
  const [rows, setRows] = useState(null), [q, setQ] = useState('');
  const load = () => api('onsite.list', { q }, { loader: false }).then(x => setRows((x && x.rows) || []), e => { setRows([]); toast(e.message, 'bad'); });
  RELOAD = load;
  useEffect(() => { load(); }, [q]);
  return <Box sx={{ maxWidth: 720, mx: 'auto', pb: 4 }}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
      <Typography variant="h5" fontWeight={800}>📍 Onsite Visit</Typography>
      <Button variant="contained" onClick={openNew}>＋ Navi Visit</Button>
    </Stack>
    <TextField size="small" fullWidth placeholder="Naam / Mobile / Address" value={q} onChange={e => setQ(e.target.value)} sx={{ mb: 1.5 }} />
    <Stack gap={1}>
      {rows === null ? <Typography color="text.secondary">Load thai rahyu chhe…</Typography> : rows.length === 0 ? <Paper sx={{ p: 2, textAlign: 'center', borderRadius: 3 }}>Haju koi visit nathi. "＋ Navi Visit" dabavo.</Paper>
        : rows.map(r => <Paper key={r.id} onClick={() => openView(r)} sx={{ p: 1.4, borderRadius: 3, cursor: 'pointer' }}>
          <Stack direction="row" justifyContent="space-between"><b>{r.customer}</b><Typography variant="body2" color="text.secondary">{dmy(r.date)}</Typography></Stack>
          <Typography variant="body2" sx={{ mt: .3 }}>{String(r.work || '').slice(0, 90)}</Typography>
          <Stack direction="row" gap={1} sx={{ mt: .6 }}><Chip size="small" label={r.staff} />{r.hasSign && <Chip size="small" color="success" label="✍️ Sign" />}{r.amount > 0 && <Chip size="small" label={inr(r.amount)} />}</Stack>
        </Paper>)}
    </Stack>
  </Box>;
}
