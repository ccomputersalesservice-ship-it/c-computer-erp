/* Tapas list (admin, read-only): Build Records without a Sale Bill, and Sold stock without any bill / Build Record */
import React, { useEffect, useState } from 'react';
import { Alert, Box, Chip, Typography } from '@mui/material';
import { api, dtm } from '../lib/core.js';
import { openDialog, Skel, DataTable } from '../lib/ui.jsx';

function Body({ openRec }) {
  const [r, setR] = useState(null), [err, setErr] = useState('');
  useEffect(() => { api('tapas.list', {}).then(setR, e => setErr(e.message || 'Error')); }, []);
  if (err) return <Alert severity="error">{err}</Alert>;
  if (!r) return <Skel />;
  return <Box>
    <Typography fontWeight={800} sx={{ mb: .5 }}>1) Build Record chhe pan Sale Bill nathi <Chip size="small" color={r.noBillN ? 'error' : 'success'} label={r.noBillN} /></Typography>
    <Typography variant="caption" color="text.secondary">Aa record ma kai serial no Sale Bill / stock-out nathi malyo. Record par dabavo to khuli jashe.</Typography>
    <DataTable rows={r.noBill} empty="✅ Badha Build Record ma bill chhe" onRow={x => openRec(x.recId)} cols={[{ h: 'ID', k: x => <b>{x.recId}</b> }, { h: 'Customer', k: x => <>{x.customer}{x.mobile && <><br /><small>{x.mobile}</small></>}</> }, { h: 'Parts', k: x => x.parts + (x.serials < x.parts ? ' (serial ' + x.serials + ')' : ''), align: 'right' }, { h: 'Staff / Time', k: x => <><b>{x.by}</b><br /><small>{dtm('', x.createdAt)}</small></> }, { h: 'Hisab', k: x => x.hisab === 'YES' ? '✅' : '❌' }]} />
    <Typography fontWeight={800} sx={{ mt: 3, mb: .5 }}>2) Stock sale thai gayo pan koi Bill / Build Record nathi <Chip size="small" color={r.noEntryN ? 'error' : 'success'} label={r.noEntryN} /></Typography>
    <Typography variant="caption" color="text.secondary">Aa serial stock ma "Sold" chhe pan koi Sale Bill ke Build Record sathe joDayela nathi.</Typography>
    <DataTable rows={r.noEntry} empty="✅ Koi nathi" cols={[{ h: 'Product', k: x => x.product }, { h: 'Serial', k: x => <b>{x.serial || x.itemId}</b> }, { h: 'Kyare', k: x => dtm('', x.at) }]} />
    {(r.noBillN > 200 || r.noEntryN > 200) && <Alert severity="info" sx={{ mt: 1 }}>Fakt pehla 200 batavyaa chhe.</Alert>}
  </Box>;
}
export function openTapas(openRec) { return openDialog('🔎 Tapas list', () => <Body openRec={openRec} />, { maxWidth: 'md' }); }
