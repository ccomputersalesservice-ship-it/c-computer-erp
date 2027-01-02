/* Baki List (udhar): customer-wise pending payment from Sales orders whose payment is "Baki". Read only, nothing is saved. */
import React, { useEffect, useState } from 'react';
import { Box, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import { api, inr, dtm } from '../lib/core.js';
import { Cp, PageHead, Skel, DataTable, openDialog } from '../lib/ui.jsx';
import { openOrder } from './Sales.jsx';

/* 29 Dec: also POS "Credit / Udhar" bills and part-paid bills ("· BAKI 1500"); amount = the BAKI part when the note has it, else the bill total */
const bakiAmt = o => { const m = String(o.note || '').match(/BAKI\s+([\d.]+)/); return m ? +m[1] : (+o.total || 0); };
const isBaki = o => { const nt = String(o.note || ''), m = nt.match(/Pay:\s*([^·|]+)/i); return !['Cancelled', 'Deleted', 'Returned'].includes(o.status) && ((!!m && /baki|udhar|credit/i.test(m[1])) || /BAKI\s+[\d.]+/.test(nt)); };
const days = d => { const t = new Date(String(d).slice(0, 10)); return isNaN(t) ? 0 : Math.max(0, Math.floor((Date.now() - t.getTime()) / 864e5)); };
async function loadAll() {
  const rows = [];
  for (let p = 1; p <= 40; p++) {
    const r = await api('ord.list', { page: p, size: 50 }, { loader: false });
    (r.rows || []).forEach(x => rows.push(x));
    if (!r.rows || r.rows.length < 50 || rows.length >= r.total) break;
  }
  return rows;
}
const wa = c => {
  const mob = String(c.mobile || '').replace(/\D/g, '').slice(-10);
  const t = 'Namaste ' + (c.name || '') + ', C COMPUTER (Katargam, Surat) taraf thi yaad apavtu hatu ke tamaru ' + inr(c.total) + ' baki chhe. Kripa kari ne jaldi payment karsho. Aabhar 🙏';
  window.open('https://wa.me/' + (mob.length === 10 ? '91' + mob : '') + '?text=' + encodeURIComponent(t), '_blank');
};
function openCust(c, again) {
  openDialog(c.name + ' · baki ' + inr(c.total), () => <Stack gap={1} sx={{ pt: 1 }}>
    <DataTable rows={c.orders} empty="-" onRow={o => openOrder(o.orderId)} cols={[
      { h: 'Order', k: o => <><b>{o.orderId}</b><br /><small>{dtm(o.date, o.at)}</small></> },
      { h: 'Product', k: o => <>{o.first}{o.items > 1 ? ' +' + (o.items - 1) : ''}</> },
      { h: 'Divas', k: o => days(o.date) },
      { h: 'Baki ₹', k: o => <b>{inr(bakiAmt(o))}</b> }]} />
  </Stack>, { maxWidth: 'sm', actions: close => <><Button color="inherit" onClick={close}>Band</Button><Button variant="contained" color="success" onClick={() => wa(c)}>💬 WhatsApp yaad</Button></> });
}
export default function Baki() {
  const [rows, setRows] = useState(null), [err, setErr] = useState('');
  useEffect(() => { let on = true; loadAll().then(r => { if (on) setRows(r); }, e => { if (on) setErr(e.message || 'Error'); }); return () => { on = false; }; }, []);
  if (err) return <Typography color="error">{err}</Typography>;
  if (!rows) return <Skel />;
  const map = {};
  rows.filter(isBaki).forEach(o => { const k = String(o.mobile || o.customer || '?'); const c = map[k] = map[k] || { name: o.customer || o.mobile, mobile: o.mobile, total: 0, orders: [], old: 0 }; c.total += bakiAmt(o); c.orders.push(o); c.old = Math.max(c.old, days(o.date)); });
  const list = Object.values(map).sort((a, b) => b.total - a.total);
  const all = list.reduce((s, c) => s + c.total, 0), n = list.reduce((s, c) => s + c.orders.length, 0);
  return <Box>
    <PageHead title="Baki List (Udhar)" />
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} sx={{ mb: 2 }}>
      <Paper sx={{ p: 2, flex: 1, bgcolor: '#fff7ed', border: '1px solid #fdba74' }}><Typography variant="caption">Kul baki</Typography><Typography variant="h4" fontWeight={900} color="#c2410c">{inr(all)}</Typography></Paper>
      <Paper sx={{ p: 2, flex: 1 }}><Typography variant="caption">Customer / Bill</Typography><Typography variant="h4" fontWeight={900}>{list.length} / {n}</Typography></Paper>
    </Stack>
    <Typography variant="caption" sx={{ display: 'block', mb: 1 }}>Aadhi payment vala bill ma fakt BAKI rakam ganay chhe; bija bill ma pura bill no Total. Staff na bill ma kimmat na nakhi hoy to ₹0 dekhashe.</Typography>
    <DataTable rows={list} empty="Koi baki nathi 🎉" onRow={c => openCust(c)} cols={[
      { h: 'Customer', k: c => <><b>{c.name}</b><Cp t={c.name} what="Naam" /><br /><small>{c.mobile}</small><Cp t={c.mobile} what="Mobile" /></> },
      { h: 'Bill', k: c => c.orders.length },
      { h: 'Sauthi junu', k: c => <Chip size="small" color={c.old > 30 ? 'error' : c.old > 7 ? 'warning' : 'default'} label={c.old + ' divas'} /> },
      { h: 'Baki ₹', k: c => <b style={{ color: '#c2410c' }}>{inr(c.total)}</b> },
      { h: '', k: c => <Button size="small" variant="contained" color="success" onClick={e => { e.stopPropagation(); wa(c); }}>💬 WhatsApp</Button> }]} />
  </Box>;
}
