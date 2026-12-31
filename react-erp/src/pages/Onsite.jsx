/* Onsite Visit: customer na ghare/dukan par su kaam karyu + customer ni sign (aangli thi) */
import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, Paper, Stack, TextField, Typography, Chip } from '@mui/material';
import { api, rid, toast, work, inr, esc, LOGO } from '../lib/core.js';
import { openDialog } from '../lib/ui.jsx';
import { docPdfWa } from '../docs/invoice.jsx';

/* '2026-12-31 20:05' -> '31-12-2026, 8:05 PM' */
const dt = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/); if (!m) return dmy(s); const h = +m[4]; return m[3] + '-' + m[2] + '-' + m[1] + ', ' + (h % 12 || 12) + ':' + m[5] + (h < 12 ? ' AM' : ' PM'); };
const nowS = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 16);
const isPhone = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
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

/* Signed slip for the customer. No GST, no GSTIN on purpose. */
export function slipHtml(o) {
  const e = x => esc(String(x || '')).replace(/\n/g, '<br>'), row = (a, b) => b ? `<tr><th>${a}</th><td>${b}</td></tr>` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#0b1f4b;background:#fff}.pg{width:794px;padding:36px 40px;background:#fff}
.hd{display:flex;align-items:center;gap:20px;border-bottom:4px solid #0b1f4b;padding-bottom:16px}.hd img{height:74px;max-width:230px;object-fit:contain}.hd b{font-size:22px}.hd div{font-size:13px;line-height:1.5}
h1{font-size:22px;letter-spacing:2px;background:#0b1f4b;color:#fff;padding:9px 16px;margin:20px 0 14px;border-radius:6px}table{width:100%;border-collapse:collapse;font-size:15px}th,td{border:1px solid #cbd5e1;padding:10px 12px;text-align:left;vertical-align:top;line-height:1.45;word-break:break-word}th{width:190px;background:#f1f5f9}
.sg{display:flex;justify-content:space-between;align-items:flex-end;margin-top:28px;gap:24px;font-size:14px;line-height:1.6}.sg img{width:320px;border:1px solid #cbd5e1;border-radius:8px;display:block;margin-bottom:6px}.ok{color:#15803d;font-weight:800;font-size:17px}.ft{margin-top:26px;border-top:2px solid #0b1f4b;padding-top:10px;text-align:center;font-size:13px}</style></head><body><div class="pg">
<div class="hd"><img src="${LOGO}" alt=""><div><b>C COMPUTER</b><br>C-5, Laxmi Nagar Society, Katargam, Surat 395004<br>Mobile / WhatsApp: 81600 88439</div></div>
<h1>ONSITE SERVICE SLIP</h1><table>${row('Slip No.', e(o.id) + (o.jobSid ? ' &nbsp; (Job ' + e(o.jobSid) + ')' : ''))}${row('Date &amp; Time', dt(o.at))}${row('Customer', '<b>' + e(o.customer) + '</b>')}${row('Mobile', e(o.mobile))}${row('Address', e(o.address))}${row('Problem', e(o.problem))}${row('Work Done', e(o.work))}${o.amount > 0 ? row('Amount', '&#8377; ' + (+o.amount).toLocaleString('en-IN')) : ''}${row('Engineer', e(o.staff))}</table>
<div class="sg"><div><img src="${o.sign}" alt=""><b>Customer Signature</b><br>${e(o.customer)}<br>Signed: ${dt(o.at)}</div><div class="ok">&#10004; WORK COMPLETED</div></div>
<div class="ft">Thank you! &nbsp; C COMPUTER - The Computer House</div></div></body></html>`;
}
export const slipMsg = o => `Namaste ${o.customer}, C COMPUTER ni onsite service ${dt(o.at)} e puri thai chhe. Slip No. ${o.id}. PDF sathe mokli chhe. Aabhar! - C COMPUTER, 8160088439`;

function openNew(job) {
  const v = { jobId: job ? job.id : '', customer: job ? job.name : '', mobile: job ? String(job.phone).replace(/\D/g, '').slice(-10) : '', address: '', problem: job ? [job.device, job.issue].filter(Boolean).join(' - ') : '', work: '', amount: '' }, pad = {}, _r = rid();
  const F = () => { const [, f] = useState(0); const set = (k, x) => { v[k] = x; f(n => n + 1); };
    return <Stack gap={1.4} sx={{ pt: .5 }}>
      {job && <Chip color="info" label={'Service job ' + job.sid + ' · sign pachhi aa job pan Complete (Delivered) thashe'} sx={{ height: 'auto', py: .6, '& .MuiChip-label': { whiteSpace: 'normal' } }} />}
      <TextField label="Customer naam *" value={v.customer} onChange={e => set('customer', e.target.value)} fullWidth />
      <TextField label="Mobile *" value={v.mobile} onChange={e => set('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))} fullWidth inputProps={{ inputMode: 'numeric' }} />
      <TextField label="Address / jagya" value={v.address} onChange={e => set('address', e.target.value)} fullWidth />
      <TextField label="Su problem hati" value={v.problem} onChange={e => set('problem', e.target.value)} fullWidth multiline minRows={2} />
      <TextField label="Customer ne tya su kaam karyu *" value={v.work} onChange={e => set('work', e.target.value)} fullWidth multiline minRows={3} />
      <TextField label="Rakam ₹ (jo lidhi hoy to)" value={v.amount} onChange={e => set('amount', e.target.value.replace(/[^\d.]/g, ''))} fullWidth inputProps={{ inputMode: 'decimal' }} />
      <Typography fontWeight={800}>✍️ Customer ni sign (aangli thi) <small style={{ fontWeight: 500 }}>· {dt(nowS())}</small></Typography>
      <SignPad pad={pad} />
    </Stack>; };
  openDialog('📍 Onsite Visit', () => <F />, { maxWidth: 'sm', sticky: true, actions: close => <><Button color="inherit" onClick={close}>Cancel</Button>
    <Button variant="contained" color="success" size="large" onClick={() => {
      if (v.customer.trim().length < 2) return toast('Customer naam lakho', 'bad');
      if (v.mobile.length !== 10) return toast('Mobile 10 ank no lakho', 'bad');
      if (v.work.trim().length < 2) return toast('Su kaam karyu te lakho', 'bad');
      const sign = pad.get && pad.get(); if (!sign) return toast('Customer ni sign levi jaruri chhe', 'bad');
      work(async () => { const r = await api('onsite.save', { ...v, sign }, { rid: _r }); toast('✅ Complete thayu · ' + dt(r.at) + (r.jobDone ? ' · Job ' + r.jobSid + ' pan Complete' : ''), 'ok'); close(); RELOAD(); });
    }}>✅ Complete</Button></> });
}

function openView(r, office) {
  const cur = { o: null };
  const B = () => { const [o, setO] = useState(null);
    useEffect(() => { api('onsite.get', { id: r.id }, { fresh: true }).then(x => { cur.o = x; setO(x); }, e => toast(e.message, 'bad')); }, []);
    if (!o) return <Typography>Load thai rahyu chhe…</Typography>;
    return <Stack gap={1}>
      <Typography><b>{o.customer}</b> {o.mobile && '· ' + o.mobile} <Chip size="small" color="success" label="✅ Complete" /></Typography>
      {o.address && <Typography variant="body2">📍 {o.address}</Typography>}
      <Typography variant="body2" color="text.secondary">{dt(o.at)} · {o.staff} · {o.id}{o.jobSid ? ' · Job ' + o.jobSid : ''}</Typography>
      {o.problem && <Paper variant="outlined" sx={{ p: 1.2, borderRadius: 2 }}><b>Problem:</b> {o.problem}</Paper>}
      <Paper variant="outlined" sx={{ p: 1.2, borderRadius: 2 }}><b>Kaam karyu:</b> {o.work}</Paper>
      {o.amount > 0 && <Typography><b>Rakam:</b> {inr(o.amount)}</Typography>}
      <Typography fontWeight={800}>Customer ni sign · {dt(o.at)}</Typography>
      {o.sign && <img src={o.sign} alt="sign" style={{ width: '100%', maxWidth: 420, border: '1px solid #cbd5e1', borderRadius: 10 }} />}
      <Typography variant="body2" sx={{ fontWeight: 700, color: o.sentAt ? '#15803d' : '#b45309' }}>{o.sentAt ? '📲 PDF mokli didhi: ' + dt(o.sentAt) + ' · ' + o.sentBy : isPhone() || !office ? '📲 PDF office na PC thi customer ne jashe' : '📲 PDF haju mokalvani baki. "PDF mokalo" dabavo, WhatsApp ma mokli ne "Mokli didhi" dabavo.'}</Typography>
    </Stack>; };
  /* the PDF goes only from an office login on a computer (office WhatsApp Web), never from a phone */
  openDialog('Onsite · ' + r.id, () => <B />, { maxWidth: 'sm', actions: close => <><Button color="inherit" onClick={close}>Close</Button>
    {office && !isPhone() && <Button variant="contained" color="success" onClick={() => { const o = cur.o; if (!o) return; work(() => docPdfWa(slipHtml(o), o.customer + ' - Onsite ' + o.id, o.mobile, slipMsg(o), '')); }}>📲 PDF mokalo</Button>}
    {office && !isPhone() && !r.sentAt && <Button variant="outlined" color="success" onClick={() => work(async () => { await api('onsite.sent', { id: r.id }, { rid: rid() }); toast('Mokli didhi ✓', 'ok'); close(); RELOAD(); })}>✓ Mokli didhi</Button>}</> });
}

export default function Onsite() {
  const [d, setD] = useState(null), [q, setQ] = useState(''), seq = useRef(0);
  const load = () => { const my = ++seq.current; return api('onsite.list', { q }, { loader: false }).then(x => { if (my === seq.current) setD(x || { rows: [] }); }, e => { if (my === seq.current) setD(o => o || { rows: [] }); toast(e.message, 'bad'); }); };
  RELOAD = load;
  useEffect(() => { const t = setTimeout(load, q ? 400 : 0); return () => clearTimeout(t); }, [q]);
  /* office PC with this page open: a visit signed outside shows up by itself (only while the page is visible) */
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) RELOAD(); }, 60000); return () => clearInterval(t); }, []);
  const rows = d ? d.rows || [] : null, jobs = (d && d.jobs) || [], office = !!(d && d.office);
  return <Box sx={{ maxWidth: 720, mx: 'auto', pb: 4 }}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
      <Typography variant="h5" fontWeight={800}>📍 Onsite Visit</Typography>
      <Button variant="contained" onClick={() => openNew()}>＋ Navi Visit</Button>
    </Stack>
    {office && d.toSend > 0 && <Paper sx={{ p: 1.3, mb: 1.5, borderRadius: 3, bgcolor: '#fff7ed', border: '1px solid #fdba74', fontWeight: 700 }}>📲 {d.toSend} slip customer ne mokalvani baki{isPhone() ? ' (office na PC thi mokalo)' : ''}</Paper>}
    {jobs.length > 0 && !q && <Box sx={{ mb: 2 }}><Typography fontWeight={800} sx={{ mb: .8 }}>Baki Onsite job (dabavo etle vigat bharai jashe)</Typography><Stack gap={1}>{jobs.map(j => <Paper key={j.id} onClick={() => openNew(j)} sx={{ p: 1.3, borderRadius: 3, cursor: 'pointer', borderLeft: '5px solid #f59e0b' }}><Stack direction="row" justifyContent="space-between"><b>{j.name}</b><Chip size="small" color="warning" label={j.sid} /></Stack><Typography variant="body2">{j.device} · {j.issue}</Typography></Paper>)}</Stack></Box>}
    <TextField size="small" fullWidth placeholder="Naam / Mobile / Address" value={q} onChange={e => setQ(e.target.value)} sx={{ mb: 1.5 }} />
    <Stack gap={1}>
      {rows === null ? <Typography color="text.secondary">Load thai rahyu chhe…</Typography> : rows.length === 0 ? <Paper sx={{ p: 2, textAlign: 'center', borderRadius: 3 }}>Koi visit nathi. "＋ Navi Visit" dabavo.</Paper>
        : rows.map(r => <Paper key={r.id} onClick={() => openView(r, office)} sx={{ p: 1.4, borderRadius: 3, cursor: 'pointer' }}>
          <Stack direction="row" justifyContent="space-between"><b>{r.customer}</b><Typography variant="body2" color="text.secondary">{dt(r.at)}</Typography></Stack>
          <Typography variant="body2" sx={{ mt: .3 }}>{String(r.work || '').slice(0, 90)}</Typography>
          <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: .6 }}><Chip size="small" color="success" label="✅ Complete" /><Chip size="small" label={r.staff} />{r.jobSid && <Chip size="small" label={r.jobSid} />}{r.amount > 0 && <Chip size="small" label={inr(r.amount)} />}<Chip size="small" variant="outlined" color={r.sentAt ? 'success' : 'warning'} label={r.sentAt ? '📲 PDF mokli' : '📲 PDF baki'} /></Stack>
        </Paper>)}
    </Stack>
  </Box>;
}
