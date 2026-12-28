/* Product History (admin only, read-only): what came in (vendor, rate) and what was sold (customer, rate). */
import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import { api, inr, isAdmin } from '../lib/core.js';
import { openDialog, Skel } from '../lib/ui.jsx';
import { viewBill } from './Purchase.jsx';
import { openOrder } from './Sales.jsx';

function Body({ id }) {
  const [d, setD] = useState(null), [err, setErr] = useState('');
  useEffect(() => { api('prod.history', { productId: id }, { loader: false }).then(setD, e => setErr(e.message || 'Error')); }, [id]);
  if (err) return <Alert severity="error">{err}</Alert>;
  if (!d) return <Skel />;
  const s = d.sum, k = d.stock;
  return <Stack gap={1.5}>
    <Paper variant="outlined" sx={{ p: 1.5, bgcolor: '#f0f9ff' }}>
      <Typography fontWeight={800} sx={{ fontSize: 18 }}>{d.product.name} {d.product.model || ''}</Typography>
      <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: 1 }}>
        <Chip color="primary" label={`Aavyo: ${s.inQty}`} />
        <Chip color="warning" label={`Vechayo: ${s.outQty}`} />
        <Chip color="success" label={`Stock ma: ${k.available}`} />
      </Stack>
      <Typography sx={{ mt: 1 }}>Saravaro purchase bhav: <b>{inr(s.avgBuy)}</b> · Saravaro vechan bhav: <b>{inr(s.avgSell)}</b></Typography>
      {s.outQty > 0 && s.inQty > 0 && <Typography>Ek nag par naflo: <b style={{ color: s.profitPerUnit >= 0 ? '#047857' : '#b91c1c' }}>{inr(s.profitPerUnit)}</b> · Vechela par kul naflo: <b>{inr(s.soldProfit)}</b></Typography>}
    </Paper>
    <Typography fontWeight={800} sx={{ fontSize: 17 }}>📒 Stock movement (stock kyare, kone vadharyo / ghatadyo) — {(d.moves || []).length}</Typography>
    {!(d.moves || []).length && <Alert severity="info">Aa product no koi stock movement nathi. Stock junu opening stock chhe, sidho sheet ma lakhelo.</Alert>}
    {(d.moves || []).slice(0, 40).map((m, i) => { const fn = m.from !== '' && m.from != null && m.to !== '' && m.to != null && isFinite(+m.from) && isFinite(+m.to); const dl = fn ? (+m.to) - (+m.from) : m.qty; return <Paper key={i} variant="outlined" sx={{ p: 1 }}>
      <Stack direction="row" justifyContent="space-between" gap={1}><b>{m.type}</b><b style={{ color: dl >= 0 ? '#047857' : '#b91c1c' }}>{dl > 0 ? '+' : ''}{dl}{fn ? ' (' + m.from + ' → ' + m.to + ')' : ''}</b></Stack>
      <small>{m.at} {m.by ? '· ' + m.by : ''} {m.ref ? '· ' + m.ref : ''} {m.serial ? '· Serial ' + m.serial : ''} {m.note ? '· ' + m.note : ''}</small>
    </Paper>; })}
    <Typography fontWeight={800} sx={{ fontSize: 17 }}>📥 Kya thi aavyo (Purchase) — {d.buys.length}</Typography>
    {!d.buys.length && <Alert severity="info">Haju koi purchase nathi.</Alert>}
    {d.buys.map((b, i) => <Paper key={i} variant="outlined" onClick={() => viewBill(b.id)} sx={{ p: 1, cursor: 'pointer', '&:hover': { bgcolor: '#f1f5f9' } }}>
      <Stack direction="row" justifyContent="space-between" gap={1}><b>{b.vendor || '—'}</b><b>{inr(b.rate)}</b></Stack>
      <small>👆 Bill jovo · {b.date} · Bill {b.billNo || '—'} · Qty {b.qty}{b.ordered && b.ordered !== b.qty ? ' (order ' + b.ordered + ')' : ''} · {b.status}</small>
    </Paper>)}
    <Typography fontWeight={800} sx={{ fontSize: 17, mt: 1 }}>📤 Konne vechyo (Sales) — {d.sells.length}</Typography>
    {!d.sells.length && <Alert severity="info">Haju koi vechan nathi.</Alert>}
    {d.sells.map((b, i) => <Paper key={i} variant="outlined" onClick={() => openOrder(b.orderId)} sx={{ p: 1, cursor: 'pointer', '&:hover': { bgcolor: '#f1f5f9' } }}>
      <Stack direction="row" justifyContent="space-between" gap={1}><b>{b.customer || '—'}{b.mobile ? ' · ' + b.mobile : ''}</b><b>{inr(b.rate)}</b></Stack>
      <small>👆 Bill kholo · {b.date} · {b.orderId} · Qty {b.qty}{b.serial ? ' · Serial ' + b.serial : ''} · {b.status}</small>
    </Paper>)}
  </Stack>;
}

export function openProdHistory(id, name) {
  if (!isAdmin()) return;
  openDialog('📜 History: ' + (name || ''), () => <Body id={id} />, { maxWidth: 'sm' });
}
