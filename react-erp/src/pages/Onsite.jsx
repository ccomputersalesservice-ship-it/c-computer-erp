/* Onsite Visit: customer na ghare/dukan par su kaam karyu + customer ni sign (aangli thi) */
import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, MenuItem, Paper, Stack, TextField, Typography, Chip } from '@mui/material';
import { api, rid, toast, work, inr, esc, LOGO, pickFile, shrinkImage, mob10 } from '../lib/core.js';
import { CopyBar, Cp, openDialog, confirmBox, ProductPicker, openScanner } from '../lib/ui.jsx';
import SerialBox from '../lib/SerialBox.jsx';
import { docPdfWa, invoiceHtml } from '../docs/invoice.jsx';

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
<h1>ONSITE SERVICE SLIP</h1><table>${row('Slip No.', e(o.id) + (o.jobSid ? ' &nbsp; (Job ' + e(o.jobSid) + ')' : ''))}${row('Date &amp; Time', dt(o.at))}${row('Customer', '<b>' + e(o.customer) + '</b>')}${row('Mobile', e(o.mobile))}${row('Address', e(o.address))}${row('Problem', e(o.problem))}${row('Work Done', e(o.work))}${o.amount > 0 ? row('Payment', '&#8377; ' + (+o.amount).toLocaleString('en-IN')) : ''}${row('Engineer', e(o.staff))}</table>
<div class="sg"><div><img src="${o.sign}" alt=""><b>Customer Signature</b><br>${e(o.customer)}<br>Signed: ${dt(o.at)}</div><div class="ok">&#10004; WORK COMPLETED</div></div>
<div class="ft">Thank you! &nbsp; C COMPUTER - The Computer House</div></div></body></html>`;
}
export const slipMsg = o => `Namaste ${o.customer}, C COMPUTER ni onsite service ${dt(o.at)} e puri thai chhe. Slip No. ${o.id}. PDF sathe mokli chhe. Aabhar! - C COMPUTER, 8160088439`;

/* where to go: the pasted Google Maps link, else a map search of the address */
const mapOf = r => /^https:\/\//i.test(r.map || '') ? r.map : r.address ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(r.address + (/surat/i.test(r.address) ? '' : ', Surat')) : '';
const gpsUrl = o => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(o.lat + ',' + o.lng);
const getGps = () => new Promise((ok, no) => { if (!navigator.geolocation) return no(new Error('no')); navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }), no, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 }); });

/* pasted text -> map link: a Google Maps link is taken out of the text; "21.22, 72.83" becomes a map link */
const mapIn = t => { const s = String(t || '').trim(), u = s.match(/https?:\/\/[^\s"'<>]+/), c = s.match(/^\(?\s*(-?\d{1,2}\.\d{3,})\s*[, ]\s*(-?\d{1,3}\.\d{3,})\s*\)?$/); return u ? u[0].replace(/^http:/, 'https:') : c ? 'https://www.google.com/maps/search/?api=1&query=' + c[1] + ',' + c[2] : s; };
const isMap = u => /^https:\/\/(maps\.app\.goo\.gl|goo\.gl|maps\.google\.[a-z.]+|(www\.)?google\.[a-z.]+\/maps)([\/?]|$)/i.test(u || '');   /* same rule as the server */
/* only a Google Maps link is sent as the link; any other text (e.g. "Katargam") is kept in the address, so the visit is never stopped by the location */
export const locFix = v => { const m = String(v.map || '').trim(), a = String(v.address || '').trim(); return isMap(m) ? { ...v, map: m, address: a } : { ...v, map: '', address: !m || a.toLowerCase().includes(m.toLowerCase()) ? a : a ? a + ', ' + m : m }; };
/* office: give the visit to a staff member (r = change a visit already given, job = from a Service job) */
function openAssign(staff, job, r) {
  const v = r ? { id: r.id, customer: r.customer, mobile: r.mobile, address: r.address, map: r.map, problem: r.problem, plan: String(r.plan || '').replace(' ', 'T'), staff: r.staff }
    : { jobId: job ? job.id : '', customer: job ? job.name : '', mobile: job ? String(job.phone).replace(/\D/g, '').slice(-10) : '', address: '', map: '', problem: job ? [job.device, job.issue].filter(Boolean).join(' - ') : '', plan: '', staff: '' }, _r = rid();
  const F = () => { const [, f] = useState(0); const set = (k, x) => { v[k] = x; f(n => n + 1); };
    return <Stack gap={1.4} sx={{ pt: .5 }}>
      {job && <Chip color="info" label={'Service job ' + job.sid} />}
      <TextField select label="Kone moklvo (staff) *" value={v.staff} onChange={e => set('staff', e.target.value)} fullWidth>{(staff || []).map(x => <MenuItem key={x} value={x}>{x}</MenuItem>)}</TextField>
      <TextField label="Customer naam *" value={v.customer} onChange={e => set('customer', e.target.value)} fullWidth />
      <TextField label="Mobile *" value={v.mobile} onChange={e => set('mobile', mob10(e.target.value))} fullWidth inputProps={{ inputMode: 'numeric' }} />
      <TextField label="Address / jagya" value={v.address} onChange={e => set('address', e.target.value)} fullWidth />
      <TextField label="📍 Location (jaruri nathi)" value={v.map} onChange={e => set('map', mapIn(e.target.value))} fullWidth helperText="Google Map ni link Paste karo, ke fakt jagya nu naam lakho (jem ke Katargam), ke khali rakho" InputProps={{ endAdornment: <Button size="small" variant="contained" sx={{ flexShrink: 0 }} onClick={async () => { try { const t = await navigator.clipboard.readText(); if (!t.trim()) return toast('Pehla location link copy karo', 'bad'); set('map', mapIn(t)); } catch (e) { toast('Box ma click kari Ctrl+V dabavo', 'bad'); } }}>📋 Paste</Button> }} />
      {isMap(v.map) && <Button size="small" variant="outlined" href={v.map} target="_blank" rel="noopener noreferrer" sx={{ alignSelf: 'flex-start' }}>📍 Location kholi ne juo</Button>}
      <TextField label="Su problem / su kaam karvanu *" value={v.problem} onChange={e => set('problem', e.target.value)} fullWidth multiline minRows={2} />
      <TextField type="datetime-local" label="Kyare javanu (jaruri nathi)" value={v.plan} onChange={e => set('plan', e.target.value)} fullWidth InputLabelProps={{ shrink: true }} />
    </Stack>; };
  openDialog(r ? '✏️ Onsite kaam badlo' : '📍 Navi Onsite Visit - staff ne aapo', () => <F />, { maxWidth: 'sm', sticky: true, actions: close => <><Button color="inherit" onClick={close}>Cancel</Button>
    {!r && <Button variant="outlined" color="success" onClick={() => { close(); openDone(null, job); }}>✍️ Hu j puru karu (sign)</Button>}
    <Button variant="contained" size="large" onClick={() => {
      if (!v.staff) return toast('Kone moklvo te staff pasand karo', 'bad');
      if (v.customer.trim().length < 2) return toast('Customer naam lakho', 'bad');
      if (v.mobile.length !== 10) return toast('Mobile 10 ank no lakho', 'bad');
      if (v.problem.trim().length < 2) return toast('Su kaam karvanu te lakho', 'bad');
      work(async () => { await api('onsite.assign', locFix(v), { rid: _r + (r ? Date.now() : '') }); toast('✅ ' + v.staff + ' ne kaam mokli didhu', 'ok'); close(); RELOAD(); });
    }}>{r ? 'Save' : '📤 ' + 'Staff ne moklo'}</Button></> });
}

/* ---------- photos: CPU / machine and customer ---------- */
const PH = [['CPU', '🖥️ CPU / machine photo'], ['Customer', '👤 Customer photo']];
const phRead = async f => ({ dataUrl: await shrinkImage(f, 1100, 0.72), thumbUrl: await shrinkImage(f, 150, 0.6) });
const phSend = (id, kind, x) => api('onsite.photo', { id, kind, ...x }, { rid: rid() });
function openBig(fid) { const B = () => { const [u, setU] = useState(null), [e, setE] = useState(''); useEffect(() => { api('onsite.photofull', { fid }).then(setU, x => setE(x.message)); }, []); return e ? <Typography>{e}</Typography> : u ? <img src={u} alt="" style={{ width: '100%', borderRadius: 10 }} /> : <Typography>Load thay chhe…</Typography>; }; openDialog('Photo', () => <B />, { maxWidth: 'sm' }); }
/* photos already saved + buttons to add more */
function Photos({ id, list, onAdd }) {
  const add = async k => { const f = await pickFile(isPhone()); if (!f) return; work(async () => { await phSend(id, k, await phRead(f)); toast('Photo save thayo ✓', 'ok'); onAdd && onAdd(); }); };
  return <Box><Stack direction="row" gap={1} flexWrap="wrap">{(list || []).map(p => <Box key={p.fid} onClick={() => openBig(p.fid)} sx={{ textAlign: 'center', cursor: 'pointer' }}><img src={p.thumb} alt="" style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 10, border: '1px solid #cbd5e1', display: 'block' }} /><Typography variant="caption">{p.kind}</Typography></Box>)}</Stack>
    <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: .6 }}>{PH.map(([k, t]) => <Button key={k} size="small" variant="outlined" onClick={() => add(k)}>＋ {t}</Button>)}</Stack></Box>;
}
function openPhotos(r) { const B = () => { const [o, setO] = useState(null), load = () => api('onsite.get', { id: r.id }, { fresh: true }).then(setO, e => toast(e.message, 'bad')); useEffect(() => { load(); }, []); return o ? <Photos id={r.id} list={o.photos} onAdd={load} /> : <Typography>Load thai rahyu chhe…</Typography>; }; openDialog('📷 Photo · ' + r.customer, () => <B />, { maxWidth: 'sm' }); }

/* ---------- bill of the visit: kind of work + lines ---------- */
const TY = [['WARRANTY', '🛡️ Warranty ma chhe'], ['SERVICE', '🔧 Only Service'], ['FORMAT', '💿 Format'], ['PARTS', '🧩 Parts nakhya'], ['REPL', '🔁 Replacement']], TN = { REPL: 'Replacement', WARRANTY: 'In Warranty', SERVICE: 'Service', FORMAT: 'Format', PARTS: 'Parts' };
const newBill = b => b ? { t: [...b.t], l: b.l.map(x => ({ ...x, a: x.a || '' })), pay: b.pay || '' } : { t: [], l: [], pay: '' };
const isWar = b => b.t.includes('WARRANTY'), billTot = b => isWar(b) ? 0 : b.l.filter(x => b.t.includes(x.k)).reduce((a, x) => a + (+x.a || 0), 0);
const billBad = b => { if (!b.t.length) return 'Su karyu te pasand karo: Warranty, Service, Format, Parts ke Replacement';
  for (const k of ['PARTS', 'REPL']) if (b.t.includes(k)) { const l = b.l.filter(x => x.k === k); if (!l.length) return k === 'REPL' ? 'Replacement ma kayo part aapyo te umero' : 'Kayo part nakhyo te umero'; if (l.some(x => !String(x.n).trim())) return 'Part nu naam lakho'; const w = l.find(x => x.free && !x.iid); if (w) return w.n + ': serial pasand karo'; }
  return billTot(b) > 0 && !b.pay ? 'Payment Cash, UPI ke Baki pasand karo' : ''; };
const isPart = k => k === 'PARTS' || k === 'REPL';
/* parts fitted / replaced: found by name, serial or camera scan; the serial comes from stock */
function PartLines({ b, k, up, amt }) {
  const ls = b.l.filter(x => x.k === k), taken = () => b.l.map(x => x.iid).filter(Boolean), add = o => { b.l.push({ k, n: '', s: '', o: '', a: '', ...o }); up(); };
  const pick = async (p, item) => {
    const id = item && item.itemId;
    if (id) {
      const sn = item.serial || id; if (taken().includes(id)) return toast(sn + ': aa serial pehla thi umerelo chhe', 'bad');
      if (item.status && item.status !== 'Available') return toast(sn + ': aa serial vaparai gayo chhe' + (item.orderId ? ' (' + item.orderId + ')' : ''), 'bad');
      add({ n: p.Name, pid: p.ProductID, iid: id, s: sn }); return toast('✅ ' + p.Name + ' · ' + sn, 'ok');
    }
    if (p.TrackingType === 'QTY') return add({ n: p.Name, pid: p.ProductID, qty: 1 });
    let fr = []; try { fr = ((await api('serial.free', { productId: p.ProductID }, { loader: false })) || []).filter(f => !taken().includes(f.itemId)); } catch (e) { return toast(e.message, 'bad'); }
    if (!fr.length) return toast(p.Name + ': stock ma ek pan serial nathi. "Haathe lakho" vapro.', 'bad');
    if (fr.length === 1) return add({ n: p.Name, pid: p.ProductID, iid: fr[0].itemId, s: fr[0].serial || fr[0].itemId });
    add({ n: p.Name, pid: p.ProductID, free: fr });
  };
  const byCode = async c => { try { const r = await api('scan', { code: String(c).trim() }, { loader: false }); if (!r || !r.product) return toast(c + ': ERP stock ma nathi. "Haathe lakho" thi nakho.', 'bad'); pick(r.product, r.item); } catch (e) { toast(e.message, 'bad'); } };
  /* a serial typed by hand that is in stock becomes a normal stock line */
  const link = async x => { const c = x.s.trim(); if (c.length < 4 || x.pid) return; try { const r = await api('scan', { code: c }, { loader: false }); if (r && r.kind === 'ITEM' && r.item && r.item.status === 'Available' && !taken().includes(r.item.itemId)) { Object.assign(x, { n: r.product.Name, pid: r.product.ProductID, iid: r.item.itemId, s: r.item.serial || r.item.itemId }); toast('✅ Aa serial stock ma malyo: ' + x.n, 'ok'); up(); } } catch (e) { } };
  return <Box sx={{ p: 1, borderRadius: 2, bgcolor: k === 'REPL' ? '#fff7ed' : '#f8fafc', border: '1px solid #e2e8f0' }}>
    <Typography fontWeight={800} fontSize={14} sx={{ mb: .8 }}>{k === 'REPL' ? '🔁 Replacement ma navo part' : '🧩 Nakhelo part'}</Typography>
    <Stack gap={1}>{ls.map((x, i) => <Stack key={i} gap={.8} sx={{ p: 1, borderRadius: 2, bgcolor: '#fff', border: '1px solid #e2e8f0' }}>
      <Stack direction="row" gap={1} alignItems="center">{x.pid ? <Typography sx={{ flex: 1, fontWeight: 800, fontSize: 14 }}>{x.n}</Typography> : <TextField size="small" label="Part nu naam *" value={x.n} onChange={e => { x.n = e.target.value; up(); }} fullWidth />}{amt(x)}<Button size="small" color="error" sx={{ minWidth: 0 }} onClick={() => { b.l = b.l.filter(y => y !== x); up(); }}>✕</Button></Stack>
      {x.free ? <SerialBox size="small" label={k === 'REPL' ? 'Navo serial (stock mathi) *' : 'Serial (stock mathi) *'} value={x.iid || ''} free={x.free} taken={taken().filter(t => t !== x.iid)} name={x.n} onPick={v => { const f = x.free.find(y => y.itemId === v); x.iid = v; x.s = f ? f.serial || f.itemId : ''; up(); }} />
        : x.pid ? <Typography variant="body2" sx={{ color: '#15803d', fontWeight: 700 }}>✅ Stock mathi{x.s ? ' · S/N ' + x.s : ' · 1 nang'}</Typography>
        : <TextField size="small" label={k === 'REPL' ? 'Navo serial' : 'Serial number'} value={x.s} onChange={e => { x.s = e.target.value.toUpperCase(); up(); }} onBlur={() => link(x)} fullWidth helperText="⚠ Stock mathi nathi lidhelo, office ne khabar jashe" />}
      {k === 'REPL' && <TextField size="small" label="Juno (kadhelo) serial" value={x.o || ''} onChange={e => { x.o = e.target.value.toUpperCase(); up(); }} fullWidth />}
    </Stack>)}</Stack>
    <Box sx={{ mt: 1 }}><ProductPicker placeholder="Part nu naam / serial lakho" onPick={pick} /></Box>
    <Stack direction="row" gap={1} sx={{ mt: .8 }}><Button size="small" variant="contained" onClick={() => openScanner(c => byCode(c), 'Part no serial scan karo')}>📷 Serial scan</Button><Button size="small" onClick={() => add({})}>Stock ma nathi? Haathe lakho</Button></Stack>
  </Box>;
}
function BillBox({ b }) {
  const [, f] = useState(0), up = () => f(n => n + 1), war = isWar(b), num = x => x.replace(/[^\d.]/g, '');
  const tog = k => { if (b.t.includes(k)) b.t = b.t.filter(x => x !== k); else { b.t.push(k); if (k !== 'WARRANTY' && !isPart(k) && !b.l.some(x => x.k === k)) b.l.push({ k, n: k === 'SERVICE' ? 'ONSITE SERVICE CHARGE' : 'FORMAT / WINDOWS INSTALLATION', s: '', a: '' }); } up(); };
  const amt = x => war ? <Typography sx={{ fontWeight: 800, color: '#15803d', whiteSpace: 'nowrap', width: 50, textAlign: 'right' }}>₹0</Typography> : <TextField size="small" label="₹" value={x.a} onChange={e => { x.a = num(e.target.value); up(); }} sx={{ width: 105, flexShrink: 0 }} inputProps={{ inputMode: 'decimal' }} />;
  return <Paper variant="outlined" sx={{ p: 1.3, borderRadius: 3 }}><Typography fontWeight={800} sx={{ mb: .8 }}>🧾 Bill: su karyu? * <small style={{ fontWeight: 500 }}>(1 thi vadhu pasand thay)</small></Typography>
    <Stack direction="row" gap={1} flexWrap="wrap">{TY.map(([k, t]) => <Button key={k} size="small" variant={b.t.includes(k) ? 'contained' : 'outlined'} color={k === 'WARRANTY' ? 'success' : 'primary'} onClick={() => tog(k)}>{b.t.includes(k) ? '✓ ' : ''}{t}</Button>)}</Stack>
    <Stack gap={1} sx={{ mt: 1.2 }}>{b.l.filter(x => b.t.includes(x.k) && !isPart(x.k)).map((x, i) => <Stack key={i} direction="row" gap={1} alignItems="center"><Typography sx={{ flex: 1, fontWeight: 700, fontSize: 14 }}>{x.k === 'SERVICE' ? '🔧 Service charge' : '💿 Format / Windows'}</Typography>{amt(x)}</Stack>)}
      {b.t.includes('PARTS') && <PartLines b={b} k="PARTS" up={up} amt={amt} />}{b.t.includes('REPL') && <PartLines b={b} k="REPL" up={up} amt={amt} />}</Stack>
    {b.t.length > 0 && <Typography sx={{ mt: 1, fontWeight: 800, fontSize: 17, color: war ? '#15803d' : '#1d4ed8' }}>{war ? '🛡️ IN WARRANTY · Bill ₹0' : 'Bill total: ' + inr(billTot(b))}</Typography>}
    {billTot(b) > 0 && <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ mt: 1 }}><b>Payment *</b>{['Cash', 'UPI', 'Baki'].map(k => <Button key={k} size="small" variant={b.pay === k ? 'contained' : 'outlined'} color={k === 'Baki' ? 'warning' : 'success'} onClick={() => { b.pay = k; up(); }}>{k}</Button>)}</Stack>}
  </Paper>;
}
/* what goes to the server */
const billOut = b => ({ t: b.t, pay: b.pay, l: b.l.map(({ free, qty, ...x }) => x) });
/* invoice of the visit in the shop's bill design, without GST. Signature only when the bill was not changed after the customer signed */
export function onsInvoice(o) {
  const b = o.bill, war = isWar(b), ls = b.l.length ? b.l : [{ n: 'ONSITE SERVICE', s: '', a: 0 }];
  return invoiceHtml({ orderId: o.id, date: String(o.at).slice(0, 10), customer: { name: o.customer, mobile: o.mobile, address: o.address }, note: b.pay ? 'Pay: ' + b.pay : '', warr: war, due: b.pay === 'Baki', sign: b.e ? '' : o.sign, signAt: b.e ? '' : dt(o.at),
    lines: ls.map((x, i) => ({ name: (x.k === 'REPL' ? 'REPLACEMENT: ' : '') + x.n, model: '', serial: x.s, qty: 1, unitPrice: war ? 0 : +x.a || 0, note: [x.o && 'Old S/N: ' + x.o, !i && 'Work: ' + String(o.work || '').replace(/\s+/g, ' ').slice(0, 110)].filter(Boolean).join(' | ') })) }, 0, b.pay || '');
}
export const billMsg = o => `Namaste ${o.customer}, C COMPUTER ni onsite service ${dt(o.at)} e puri thai chhe. Bill No. ${o.id}, ${isWar(o.bill) ? 'IN WARRANTY, Total ₹0' : 'Total ₹' + Math.round(billTot(o.bill))}. Bill PDF sathe mokli chhe. Aabhar! - C COMPUTER, 8160088439`;
function openBill(o, onDone) {
  const b = newBill(o.bill);
  openDialog('🧾 Bill · ' + o.customer, () => <BillBox b={b} />, { maxWidth: 'sm', sticky: true, actions: close => <><Button color="inherit" onClick={close}>Cancel</Button><Button variant="contained" onClick={() => { const e = billBad(b); if (e) return toast(e, 'bad'); work(async () => { await api('onsite.bill', { id: o.id, bill: billOut(b) }, { rid: rid() }); toast('Bill save thayu ✓', 'ok'); close(); onDone(); RELOAD(); }); }}>Save bill</Button></> });
}

/* staff at the customer's place: r = visit given by the office, job = Service job, none = new */
function openDone(r, job) {
  const v = r ? { id: r.id, customer: r.customer, mobile: r.mobile, address: r.address, problem: r.problem, work: '', amount: '' }
    : { jobId: job ? job.id : '', customer: job ? job.name : '', mobile: job ? String(job.phone).replace(/\D/g, '').slice(-10) : '', address: '', problem: job ? [job.device, job.issue].filter(Boolean).join(' - ') : '', work: '', amount: '' }, pad = {}, _r = rid(), sid = r ? r.jobSid : job ? job.sid : '', loc = { d: null }, phs = [], bill = newBill();
  const F = () => { const [, f] = useState(0), [g, setG] = useState(isPhone() ? 'wait' : 'off'); const set = (k, x) => { v[k] = x; f(n => n + 1); };
    const ask = () => { setG('wait'); getGps().then(x => { loc.d = x; setG('ok'); }, () => setG('no')); };
    useEffect(() => { if (isPhone()) ask(); }, []);
    return <Stack gap={1.4} sx={{ pt: .5 }}>
      {sid && <Chip color="info" label={'Service job ' + sid + ' · sign pachhi aa job pan Complete (Delivered) thashe'} sx={{ height: 'auto', py: .6, '& .MuiChip-label': { whiteSpace: 'normal' } }} />}
      {g !== 'off' && <Paper variant="outlined" sx={{ p: 1, borderRadius: 2, bgcolor: g === 'ok' ? '#f0fdf4' : '#fff7ed', display: 'flex', alignItems: 'center', gap: 1 }}><Typography sx={{ flex: 1, fontSize: 14, fontWeight: 700 }}>{g === 'ok' ? '📍 Location aavi gayu, Complete sathe office ma jashe' : g === 'wait' ? '📍 Location levay chhe… phone puchhe to Allow karo' : '📍 Location na malyu. Phone ma Location chalu kari Allow karo (vagar pan Complete thashe)'}</Typography>{g === 'no' && <Button size="small" onClick={ask}>Farithi</Button>}</Paper>}
      <TextField label="Customer naam *" value={v.customer} onChange={e => set('customer', e.target.value)} fullWidth />
      <TextField label="Mobile *" value={v.mobile} onChange={e => set('mobile', mob10(e.target.value))} fullWidth inputProps={{ inputMode: 'numeric' }} />
      <TextField label="Address / jagya" value={v.address} onChange={e => set('address', e.target.value)} fullWidth />
      <TextField label="Su problem hati" value={v.problem} onChange={e => set('problem', e.target.value)} fullWidth multiline minRows={2} />
      <TextField label="Customer ne tya su kaam karyu *" value={v.work} onChange={e => set('work', e.target.value)} fullWidth multiline minRows={3} />
      <BillBox b={bill} />
      <Box><Typography fontWeight={800}>📷 Photo (jaruri nathi)</Typography>
        <Stack direction="row" gap={1} flexWrap="wrap" sx={{ my: .6 }}>{phs.map((p, i) => <Box key={i} sx={{ position: 'relative', textAlign: 'center' }}><img src={p.thumbUrl} alt="" style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 10, border: '1px solid #cbd5e1', display: 'block' }} /><Typography variant="caption">{p.kind}</Typography><Button size="small" color="error" onClick={() => { phs.splice(i, 1); f(n => n + 1); }} sx={{ position: 'absolute', top: 0, right: 0, minWidth: 0, p: 0, width: 26, height: 26, bgcolor: '#fff' }}>✕</Button></Box>)}</Stack>
        <Stack direction="row" gap={1} flexWrap="wrap">{PH.map(([k, t]) => <Button key={k} size="small" variant="outlined" onClick={async () => { const x = await pickFile(isPhone()); if (!x) return; if (phs.length >= 8) return toast('Vadhu ma vadhu 8 photo', 'bad'); try { phs.push({ kind: k, ...(await phRead(x)) }); f(n => n + 1); } catch (e) { toast('Photo vanchi na shakayo', 'bad'); } }}>＋ {t}</Button>)}</Stack></Box>
      <Typography fontWeight={800}>✍️ Customer ni sign (aangli thi) <small style={{ fontWeight: 500 }}>· {dt(nowS())}</small></Typography>
      <SignPad pad={pad} />
    </Stack>; };
  openDialog('📍 Onsite Visit', () => <F />, { maxWidth: 'sm', sticky: true, actions: close => <><Button color="inherit" onClick={close}>Cancel</Button>
    <Button variant="contained" color="success" size="large" onClick={() => {
      if (v.customer.trim().length < 2) return toast('Customer naam lakho', 'bad');
      if (v.mobile.length !== 10) return toast('Mobile 10 ank no lakho', 'bad');
      if (v.work.trim().length < 2) return toast('Su kaam karyu te lakho', 'bad');
      const be = billBad(bill); if (be) return toast(be, 'bad');
      const sign = pad.get && pad.get(); if (!sign) return toast('Customer ni sign levi jaruri chhe', 'bad');
      work(async () => { const x = await api('onsite.save', { ...v, bill: billOut(bill), sign, ...(loc.d || {}) }, { rid: _r }); toast('✅ Complete thayu · ' + dt(x.at) + (x.jobDone ? ' · Job ' + x.jobSid + ' pan Complete' : ''), 'ok'); close(); RELOAD();
        let bad = 0; for (const p of phs) try { await phSend(x.id, p.kind, { dataUrl: p.dataUrl, thumbUrl: p.thumbUrl }); } catch (e) { bad++; }
        if (bad) toast(bad + ' photo save na thayo. Visit kholi ne farithi umero.', 'bad'); });
    }}>✅ Complete</Button></> });
}

/* a visit waiting to be done */
function PendCard({ r, d }) {
  const m = mapOf(r), late = r.plan && r.plan < nowS().replace('T', ' ');
  return <Paper sx={{ p: 1.4, borderRadius: 3, borderLeft: '5px solid ' + (late ? '#dc2626' : '#f59e0b') }}>
    <Stack direction="row" justifyContent="space-between" gap={1}><span><b>{r.customer}</b><Cp t={r.customer} what="Naam" /></span><Chip size="small" color="warning" label="⏳ Baki" /></Stack>
    <Typography variant="body2" sx={{ mt: .3 }}>{r.problem}</Typography>
    {r.address && <Typography variant="body2" color="text.secondary">🏠 {r.address}</Typography>}
    <Typography variant="caption" color="text.secondary">👤 {r.staff}{r.plan ? ' · 🕒 ' + dt(r.plan) : ''}{r.jobSid ? ' · ' + r.jobSid : ''}{r.by ? ' · aapyu: ' + r.by + ', ' + dt(r.asgAt) : ''}</Typography>
    <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: 1 }}>
      <Button size="small" variant="outlined" href={'tel:' + r.mobile}>📞 {r.mobile}</Button><Cp t={r.mobile} what="Mobile" />
      {m && <Button size="small" variant="outlined" href={m} target="_blank" rel="noopener noreferrer">📍 Rasto kholo</Button>}
      <Button size="small" variant="contained" color="success" onClick={() => openDone(r)}>✍️ Kaam puru karo</Button>
      <Button size="small" variant="outlined" onClick={() => openPhotos(r)}>📷 Photo</Button>
      {d.office && <Button size="small" onClick={() => openAssign(d.staff, null, r)}>✏️ Badlo</Button>}
      {d.office && <Button size="small" color="error" onClick={() => confirmBox('Aa onsite kaam cancel karvu? ' + r.customer).then(ok => { if (ok) work(async () => { await api('onsite.cancel', { id: r.id }, { rid: rid() }); toast('Cancel thayu', 'ok'); RELOAD(); }); })}>Cancel</Button>}
    </Stack>
  </Paper>;
}

function openView(r, office) {
  const cur = { o: null };
  const B = () => { const [o, setO] = useState(null);
    const load = () => api('onsite.get', { id: r.id }, { fresh: true }).then(x => { cur.o = x; setO(x); }, e => toast(e.message, 'bad'));
    useEffect(() => { load(); }, []);
    if (!o) return <Typography>Load thai rahyu chhe…</Typography>;
    return <Stack gap={1}>
      <Typography><b>{o.customer}</b> {o.mobile && '· ' + o.mobile} <Chip size="small" color="success" label="✅ Complete" /></Typography>
      <CopyBar name={o.customer} mobile={o.mobile} address={o.address} />
      {o.address && <Typography variant="body2">🏠 {o.address}</Typography>}
      {o.lat && <Button size="small" variant="outlined" href={gpsUrl(o)} target="_blank" rel="noopener noreferrer" sx={{ alignSelf: 'flex-start' }}>📍 Staff e kya thi puru karyu (Map){o.acc ? ' · ±' + o.acc + ' m' : ''}</Button>}
      {!o.lat && <Typography variant="caption" color="text.secondary">📍 Location nathi aavyu</Typography>}
      {o.by && <Typography variant="caption" color="text.secondary">Kaam aapyu: {o.by}, {dt(o.asgAt)}</Typography>}
      <Typography variant="body2" color="text.secondary">{dt(o.at)} · {o.staff} · {o.id}{o.jobSid ? ' · Job ' + o.jobSid : ''}</Typography>
      {o.problem && <Paper variant="outlined" sx={{ p: 1.2, borderRadius: 2 }}><b>Problem:</b> {o.problem}</Paper>}
      <Paper variant="outlined" sx={{ p: 1.2, borderRadius: 2 }}><b>Kaam karyu:</b> {o.work}</Paper>
      {o.bill ? <Paper variant="outlined" sx={{ p: 1.2, borderRadius: 2 }}><Stack direction="row" gap={.6} flexWrap="wrap" alignItems="center"><b>🧾 Bill:</b>{o.bill.t.map(k => <Chip key={k} size="small" color={k === 'WARRANTY' ? 'success' : 'default'} label={TN[k]} />)}</Stack>
        {o.bill.l.map((x, i) => <Typography key={i} variant="body2">{x.k === 'REPL' ? '🔁 ' : ''}{x.n}{x.s ? ' · S/N ' + x.s : ''}{x.o ? ' · Juno: ' + x.o : ''} · <b>{inr(x.a)}</b>{isPart(x.k) && (x.st ? <span style={{ color: '#15803d' }}> · ✅ stock mathi</span> : <span style={{ color: '#b45309', fontWeight: 700 }}> · ⚠ stock ma nathi</span>)}</Typography>)}<Typography fontWeight={800}>Total: {inr(billTot(o.bill))}{o.bill.pay ? ' · ' + o.bill.pay : ''}</Typography>{o.bill.e && <Typography variant="caption" color="text.secondary">Office e badlyu: {o.bill.e.by}, {dt(o.bill.e.at)} (etle bill par customer ni sign nahi aave)</Typography>}</Paper>
        : <>{o.amount > 0 && <Typography><b>Payment:</b> {inr(o.amount)}</Typography>}<Typography variant="body2" sx={{ color: '#b45309', fontWeight: 700 }}>🧾 Bill haju banavyu nathi{office ? '. "Bill banavo" dabavo.' : ''}</Typography></>}
      {office && <Button size="small" variant="outlined" sx={{ alignSelf: 'flex-start' }} onClick={() => openBill(o, load)}>{o.bill ? '✏️ Bill badlo' : '🧾 Bill banavo'}</Button>}
      <Typography fontWeight={800}>Customer ni sign · {dt(o.at)}</Typography>
      {o.sign && <img src={o.sign} alt="sign" style={{ width: '100%', maxWidth: 420, border: '1px solid #cbd5e1', borderRadius: 10 }} />}
      <Typography fontWeight={800}>📷 Photo</Typography><Photos id={o.id} list={o.photos} onAdd={load} />
      <Typography variant="body2" sx={{ fontWeight: 700, color: o.sentAt ? '#15803d' : '#b45309' }}>{o.sentAt ? '📲 PDF mokli didhi: ' + dt(o.sentAt) + ' · ' + o.sentBy : isPhone() || !office ? '📲 PDF office na PC thi customer ne jashe' : '📲 PDF haju mokalvani baki. "Bill mokalo" dabavo, WhatsApp ma mokli ne "Mokli didhi" dabavo.'}</Typography>
    </Stack>; };
  /* the PDF goes only from an office login on a computer (office WhatsApp Web), never from a phone */
  openDialog('Onsite · ' + r.id, () => <B />, { maxWidth: 'sm', actions: close => <><Button color="inherit" onClick={close}>Close</Button>
    {office && !isPhone() && <Button variant="contained" color="success" onClick={() => { const o = cur.o; if (!o) return; if (!o.bill) return toast('Pehla Bill banavo', 'bad'); work(() => docPdfWa(onsInvoice(o), o.customer + ' - Bill ' + o.id, o.mobile, billMsg(o), '')); }}>🧾 Bill mokalo</Button>}
    {office && !isPhone() && <Button variant="outlined" onClick={() => { const o = cur.o; if (!o) return; work(() => docPdfWa(slipHtml(o), o.customer + ' - Onsite ' + o.id, o.mobile, slipMsg(o), '')); }}>Slip mokalo</Button>}
    {office && !isPhone() && !r.sentAt && <Button variant="outlined" color="success" onClick={() => work(async () => { await api('onsite.sent', { id: r.id }, { rid: rid() }); toast('Mokli didhi ✓', 'ok'); close(); RELOAD(); })}>✓ Mokli didhi</Button>}</> });
}

export default function Onsite() {
  const [d, setD] = useState(null), [q, setQ] = useState(''), seq = useRef(0);
  const load = () => { const my = ++seq.current; return api('onsite.list', { q }, { loader: false }).then(x => { if (my === seq.current) setD(x || { rows: [] }); }, e => { if (my === seq.current) setD(o => o || { rows: [] }); toast(e.message, 'bad'); }); };
  RELOAD = load;
  useEffect(() => { const t = setTimeout(load, q ? 400 : 0); return () => clearTimeout(t); }, [q]);
  /* office PC with this page open: a visit signed outside shows up by itself (only while the page is visible) */
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) RELOAD(); }, 60000); return () => clearInterval(t); }, []);
  const all = d ? d.rows || [] : null, pend = (all || []).filter(r => r.status === 'Pending'), rows = all && all.filter(r => r.status !== 'Pending'), jobs = (d && d.jobs) || [], office = !!(d && d.office);
  return <Box sx={{ maxWidth: 720, mx: 'auto', pb: 4 }}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
      <Typography variant="h5" fontWeight={800}>📍 Onsite Visit</Typography>
      <Stack direction="row" gap={1} flexWrap="wrap" justifyContent="flex-end"><Button variant="contained" disabled={!d} onClick={() => office ? openAssign(d.staff) : openDone()}>＋ Navi Visit</Button></Stack>
    </Stack>
    {office && d.toSend > 0 && <Paper sx={{ p: 1.3, mb: 1.5, borderRadius: 3, bgcolor: '#fff7ed', border: '1px solid #fdba74', fontWeight: 700 }}>📲 {d.toSend} slip customer ne mokalvani baki{isPhone() ? ' (office na PC thi mokalo)' : ''}</Paper>}
    {pend.length > 0 && <Box sx={{ mb: 2 }}><Typography fontWeight={800} sx={{ mb: .8 }}>⏳ {office ? 'Staff pase baki' : 'Tamare javanu chhe'} ({pend.length})</Typography><Stack gap={1}>{pend.map(r => <PendCard key={r.id} r={r} d={d} />)}</Stack></Box>}
    {jobs.length > 0 && !q && <Box sx={{ mb: 2 }}><Typography fontWeight={800} sx={{ mb: .8 }}>Service na Onsite job, haju koi ne aapya nathi</Typography><Stack gap={1}>{jobs.map(j => <Paper key={j.id} onClick={() => office ? openAssign(d.staff, j) : openDone(null, j)} sx={{ p: 1.3, borderRadius: 3, cursor: 'pointer', borderLeft: '5px solid #f59e0b' }}><Stack direction="row" justifyContent="space-between"><b>{j.name}</b><Chip size="small" color="warning" label={j.sid} /></Stack><Typography variant="body2">{j.device} · {j.issue}</Typography></Paper>)}</Stack></Box>}
    <TextField size="small" fullWidth placeholder="Naam / Mobile / Address" value={q} onChange={e => setQ(e.target.value)} sx={{ mb: 1.5 }} />
    <Stack gap={1}>
      {rows === null ? <Typography color="text.secondary">Load thai rahyu chhe…</Typography> : rows.length === 0 ? <Paper sx={{ p: 2, textAlign: 'center', borderRadius: 3 }}>Haju koi puri thayeli visit nathi.</Paper>
        : rows.map(r => <Paper key={r.id} onClick={() => r.status === 'Cancelled' ? null : openView(r, office)} sx={{ p: 1.4, borderRadius: 3, cursor: 'pointer' }}>
          <Stack direction="row" justifyContent="space-between"><b>{r.customer}</b><Typography variant="body2" color="text.secondary">{dt(r.at)}</Typography></Stack>
          <Typography variant="body2" sx={{ mt: .3 }}>{String(r.work || r.problem || '').slice(0, 90)}</Typography>
          <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: .6 }}>{r.status === 'Cancelled' ? <Chip size="small" color="error" label="Cancelled" /> : <Chip size="small" color="success" label="✅ Complete" />}<Chip size="small" label={r.staff} />{r.bill && r.bill.t.includes('WARRANTY') && <Chip size="small" color="success" variant="outlined" label="🛡️ In Warranty" />}{r.jobSid && <Chip size="small" label={r.jobSid} />}{r.amount > 0 && <Chip size="small" label={inr(r.amount)} />}{r.lat && <Chip size="small" variant="outlined" label="📍 Location" />}{r.status !== 'Cancelled' && <Chip size="small" variant="outlined" color={r.sentAt ? 'success' : 'warning'} label={r.sentAt ? '📲 PDF mokli' : '📲 PDF baki'} />}</Stack>
        </Paper>)}
    </Stack>
  </Box>;
}
