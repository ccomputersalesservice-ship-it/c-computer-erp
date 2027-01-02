/* 7 PM daily reminder inside the ERP (Admin + staff): which of today's entries are still pending. Read only, changes nothing. */
import React, { useEffect, useState } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { api, S, isAdmin, isAcct } from './core.js';
import { go } from './nav.js';
import { openDialog } from './ui.jsx';

const istNow = () => new Date(Date.now() + 5.5 * 3600 * 1000);          // India time, read with getUTC*
const istDay = d => d.toISOString().slice(0, 10);
const dayOf = s => { s = String(s || ''); if (/^\d{4}-\d{2}-\d{2}$/.test(s.slice(0, 10)) && !/T\d/.test(s)) return s.slice(0, 10); const t = Date.parse(s); return isNaN(t) ? s.slice(0, 10) : istDay(new Date(t + 5.5 * 3600 * 1000)); };
const OPEN = ['Pending', 'Reserved', 'Processing', 'Ready'];
export const ALERT_HOUR = 19;
function shouldShow() { try { if (localStorage.getItem('ccAlertTest') === '1') return true; } catch (e) { } return istNow().getUTCHours() >= ALERT_HOUR; }
const HIDE_K = () => 'ccDayAlertHide|' + ((S.user && S.user.loginId) || '');

export async function dayCounts() {
  const today = istDay(istNow()), out = { today, sales: 0, price: 0, open: 0, bills: null };
  const r = await api('ord.list', { page: 1, size: 50 }, { loader: false, fresh: true });
  (r.rows || []).forEach(o => {
    if (o.status === 'Cancelled' || o.status === 'Deleted') return;
    const tod = dayOf(o.date || o.at) === today;
    if (tod) out.sales++;
    if (o.pricePending) out.price++;
    if (tod && OPEN.includes(o.status)) out.open++;
  });
  out.hisab = 0; out.pfp = 0;   // staff: Build Records not yet entered in Hisab, and part-fits still waiting for a serial / purchase
  if (isAcct()) {   // only Medam / Nakul (ACCOUNTS), not Ustav
    try { const b = await api('brec.list', {}, { loader: false, fresh: true }); out.hisab = (b || []).filter(x => x.hisab !== 'YES' && x.status !== 'Cancelled').length; } catch (e) { }
    try { const b = await api('part.pending', {}, { loader: false, fresh: true }); out.pfp = (b && b.count) || 0; } catch (e) { }
  }
  if (isAdmin()) { try { const b = await api('purimp.inbox', {}, { loader: false, fresh: true }); out.bills = (b.mail || []).length + (b.pending || []).length; } catch (e) { } }
  return out;
}

export default function DayAlert() {
  const [c, setC] = useState(null), [, setT] = useState(0);
  useEffect(() => {
    let on = true;
    const run = () => { if (document.hidden) return; if (!S.user || !shouldShow()) { setT(n => n + 1); return; } dayCounts().then(x => { if (on) setC(x); }, () => { }); };
    const t0 = setTimeout(run, 20000); const t = setInterval(run, 15 * 60 * 1000);
    return () => { on = false; clearTimeout(t0); clearInterval(t); };
  }, []);
  useEffect(() => {
    if (!c || !isAcct() || !shouldShow() || !(c.hisab || c.pfp)) return;
    const k = 'ccPm7|' + ((S.user && S.user.loginId) || '') + '|' + c.today;
    try { if (localStorage.getItem(k) || document.querySelector('[role=dialog]')) return; localStorage.setItem(k, '1'); } catch (e) { }
    openDialog('⏰ Sanje 7 vagya - entry baki chhe', () => <Stack gap={1.2}>{c.hisab ? <Typography fontWeight={700}>📒 {c.hisab} Build Record ni Hisab entry baki chhe</Typography> : null}{c.pfp ? <Typography fontWeight={700}>🧾 {c.pfp} part ni Purchase / Serial entry baki chhe</Typography> : null}<Typography variant="body2">Din puro karta pehla Purchase entry ane Hisab entry puri karo.</Typography></Stack>, { maxWidth: 'xs', actions: close => <><Button onClick={() => { close(); go(c.hisab ? 'brec' : 'partfit'); }} variant="contained">Kholo</Button><Button color="inherit" onClick={close}>Pachhi</Button></> });
  }, [c]);
  if (!c || !shouldShow()) return null;
  try { if (Date.now() < +(sessionStorage.getItem(HIDE_K()) || 0)) return null; } catch (e) { }
  const hide = () => { try { sessionStorage.setItem(HIDE_K(), String(Date.now() + 30 * 60 * 1000)); } catch (e) { } setT(n => n + 1); };
  const rows = [];
  if (c.bills) rows.push(['🧾', c.bills + ' purchase bill (Gmail ma aavela) ni entry baki chhe', 'purchase']);
  if (c.hisab) rows.push(['📒', c.hisab + ' Build Record ni Hisab entry baki chhe', 'brec']);
  if (c.pfp) rows.push(['🧾', c.pfp + ' part ni Purchase / Serial entry baki chhe (Serial Pending)', 'partfit']);
  if (c.price) rows.push(['💰', c.price + ' sale ma bhav nakhvano baki chhe', 'sales']);
  if (c.open) rows.push(['📦', c.open + ' aaj na order haju "Delivered" nathi', 'sales']);
  const done = !rows.length;
  return <Box sx={{ mb: 2, p: { xs: 1.5, md: 2 }, borderRadius: 3, border: '2px solid ' + (done ? '#86efac' : '#ef4444'), bgcolor: done ? '#f0fdf4' : '#fef2f2' }}>
    <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1}>
      <Box sx={{ flex: 1 }}>
        <Typography fontWeight={900} sx={{ color: done ? '#15803d' : '#b91c1c', fontSize: { xs: 17, md: 19 } }}>{done ? '✅ Aaj ni ERP entry ma kai baki dekhatu nathi' : '⚠ Aaj ni entry baki chhe – din puro karta pehla puri karo'}</Typography>
        {rows.map((r, i) => <Stack key={i} direction="row" alignItems="center" gap={1} sx={{ mt: .8, flexWrap: 'wrap' }}><Typography sx={{ fontWeight: 700, color: '#7f1d1d' }}>{r[0]} {r[1]}</Typography><Button size="small" variant="contained" color="error" onClick={() => go(r[2], r[2] === 'partfit' ? { pend: 1 } : undefined)}>Kholo</Button></Stack>)}
        <Typography variant="body2" sx={{ mt: 1, color: '#374151' }}>Aaje ERP ma <b>{c.sales}</b> sale nondhayi. Paper chalan book sathe ek vaar sarkhavi lo – koi bill rahi gayu hoy to atyare j nakho.</Typography>
      </Box>
      <Button size="small" color="inherit" onClick={hide}>Pachhi</Button>
    </Stack>
  </Box>;
}
