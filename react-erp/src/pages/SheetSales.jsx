/* Staff Sheet sales (read only): shows one day's CUSTOMER SALES from the monthly STAFF SHEET inside the ERP. Admin only. */
import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import { api, inr, todayStr } from '../lib/core.js';
import { PageHead, Skel, DataTable, Stat, Grid } from '../lib/ui.jsx';

export default function SheetSales() {
  const [d, setD] = useState(todayStr()), [r, setR] = useState(null), [err, setErr] = useState(''), [view, setView] = useState('list');
  const load = (fresh) => { setR(null); setErr(''); api('sheet.sales', { date: d }, { loader: false, fresh: !!fresh }).then(setR, e => setErr(e.message)); };
  useEffect(() => { load(); }, [d]);
  const t = { bill: 0, cash: 0, idbi: 0, hdfc: 0, bal: 0 }; (r ? r.rows : []).forEach(x => Object.keys(t).forEach(k => { t[k] += +x[k] || 0; }));
  const shift = n => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); setD(x.toISOString().slice(0, 10)); };
  return <Box>
    <PageHead title="📒 Staff Sheet Sales" sub="DECEMBER STAFF SHEET jeva mahina na sheet ni CUSTOMER SALES - ERP ma joo (fakt vanchvanu)" />
    <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ mb: 2 }}>
      <Button variant="outlined" onClick={() => shift(-1)}>◀ Gaya divas</Button>
      <TextField type="date" size="small" label="Date pasand karo" InputLabelProps={{ shrink: true }} value={d} onChange={e => e.target.value && setD(e.target.value)} sx={{ bgcolor: '#fff' }} />
      <Button variant="outlined" onClick={() => shift(1)}>Aagal ▶</Button>
      <Button onClick={() => setD(todayStr())}>Aaje</Button>
      <Button onClick={() => load(true)}>🔄 Refresh</Button>
      {r && r.url && <Button variant="contained" href={r.url} target="_blank" rel="noopener">Sheet kholo ↗</Button>}
    </Stack>
    <Stack direction="row" gap={1} sx={{ mb: 1.5 }}>
      <Button variant={view === 'list' ? 'contained' : 'outlined'} onClick={() => setView('list')}>📋 Sale list</Button>
      <Button variant={view === 'sheet' ? 'contained' : 'outlined'} onClick={() => setView('sheet')}>📗 Aakhi sheet</Button>
    </Stack>
    {view === 'sheet' && r && r.url ? <Box sx={{ border: '1px solid #e5e7eb', borderRadius: 2, overflow: 'hidden', bgcolor: '#fff' }}>
      <iframe title="staff sheet" src={r.url.replace('/edit#', '/edit?rm=minimal#')} style={{ width: '100%', height: 'calc(100vh - 230px)', minHeight: 520, border: 0 }} />
      <Typography variant="caption" sx={{ p: 1, display: 'block' }}>Sheet na dekhay to upar "Sheet kholo ↗" dabavo. Ahiya lakhelu sidhu tamari Google Sheet ma save thay che.</Typography>
    </Box> :
    err ? <Alert severity="error">{err}</Alert> : !r ? <Skel /> : <>
      <Grid cols={5} sx={{ mb: 2 }}>
        <Stat label="Bill Amount" value={inr(t.bill)} /><Stat label="Cash" value={inr(t.cash)} /><Stat label="IDBI Bank" value={inr(t.idbi)} /><Stat label="HDFC Bank" value={inr(t.hdfc)} /><Stat label="Balance (baki)" value={inr(t.bal)} />
      </Grid>
      <DataTable rows={r.rows} empty="Aa divas ni sheet ma koi sale nathi" cols={[
        { h: 'Customer Name', k: x => <><b>{x.cust || '-'}</b>{x.mob ? <><br /><small>{x.mob}</small></> : null}{x.prod ? <><br /><small style={{ color: '#64748b' }}>{x.prod}</small></> : null}</> },
        { h: 'Date', k: () => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }), nw: true },
        { h: 'Amount', k: x => <b>{inr(x.bill)}</b>, align: 'right' },
        { h: 'Aavya', k: x => inr((+x.cash || 0) + (+x.idbi || 0) + (+x.hdfc || 0)), align: 'right' },
        { h: 'Baki', k: x => x.bal ? <Typography component="span" color="error" fontWeight={800}>{inr(x.bal)}</Typography> : '-', align: 'right' },
        { h: 'Staff', k: x => <small>{x.staff} {x.time}</small> }]} />
    </>}
  </Box>;
}
