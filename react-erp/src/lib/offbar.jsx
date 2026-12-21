import React, { useSyncExternalStore } from 'react';
import { Alert, Button, Stack, Typography, Box } from '@mui/material';
import { OFF, offSub, offVer, retryFailed, syncQueue, probeNow } from './offline.js';
import { openDialog } from './ui.jsx';
import { offSyncNow } from './core.js';

const dt = t => new Date(t).toLocaleString('en-IN', { hour12: true });
function openList() {
  openDialog('Offline bill', () => {
    const L = OFF.list;
    return <Stack gap={1}>
      {!L.length && <Typography color="text.secondary">Koi bill baki nathi.</Typography>}
      {L.map(q => <Alert key={q.id} severity={q.status === 'fail' ? 'error' : 'info'}>
        <b>{q.no}</b> · {q.label} · {dt(q.at)}<br />
        {q.status === 'fail' ? 'ERP e swikari nahi: ' + q.err + ' (bill delete nathi thayu, aa PC par surakshit chhe)' : 'ERP ma chadhva ni rah ma'}
      </Alert>)}
      {OFF.synced.length > 0 && <><Typography variant="subtitle2" sx={{ mt: 1 }}>ERP ma chadhi gaya (chhella)</Typography>
        {OFF.synced.slice(0, 10).map((x, i) => <Typography key={i} variant="body2">{x.no} → <b>{x.id}</b> · {x.label}</Typography>)}</>}
    </Stack>;
  }, { maxWidth: 'sm', actions: close => <>
    {OFF.failed > 0 && <Button onClick={() => { retryFailed().then(() => offSyncNow()); }}>Fari try karo</Button>}
    <Button onClick={() => { probeNow().then(() => offSyncNow()); }}>Abhi sync karo</Button>
    <Button variant="contained" onClick={close}>Band</Button></> });
}
export default function OfflineBar() {
  useSyncExternalStore(offSub, offVer);
  if (!OFF.on && !OFF.waiting && !OFF.failed) return null;
  const sev = OFF.failed ? 'error' : OFF.on ? 'warning' : 'info';
  return <Box sx={{ position: 'sticky', top: 0, zIndex: 1300 }}><Alert severity={sev} sx={{ borderRadius: 0 }} action={<Button color="inherit" size="small" onClick={openList}>Joi lo</Button>}>
    {OFF.on && <b>📴 Internet nathi – Offline mode. {OFF.why ? '(' + OFF.why + ') ' : ''}</b>}
    {OFF.on && 'Stock, product, customer joi shakay; bill banavso to aa PC par save thase ane temporary bill print thase. '}
    {OFF.waiting > 0 && <span>⏳ ERP ma chadhva baki: <b>{OFF.waiting}</b> bill. </span>}
    {OFF.failed > 0 && <span>⚠️ <b>{OFF.failed}</b> bill ERP e swikari nahi – "Joi lo" dabavo.</span>}
  </Alert></Box>;
}
