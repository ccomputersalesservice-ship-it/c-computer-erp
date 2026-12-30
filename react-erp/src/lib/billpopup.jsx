/* When a new supplier bill comes in Gmail: show a small popup ("aaje aa bill aavyu"). Nothing is entered by itself -
   the bill opens only when the owner presses Kholo, and he Approves it himself. Admin only (Gmail bills are Admin only). */
import React, { useEffect } from 'react';
import { Button, Paper, Stack, Typography, Chip } from '@mui/material';
import { api, S, isAdmin } from './core.js';
import { openDialog } from './ui.jsx';

const KEY = () => 'ccBillSeen|' + ((S.user && S.user.loginId) || '');
const seenGet = () => { try { return JSON.parse(localStorage.getItem(KEY()) || '[]') || []; } catch (e) { return []; } };
const seenAdd = ids => { try { localStorage.setItem(KEY(), JSON.stringify(seenGet().concat(ids).slice(-400))); } catch (e) { } };
const who = f => String(f || '').replace(/<.*?>/g, '').replace(/"/g, '').trim() || String(f || '');

async function check() {
  if (!S.user || !isAdmin() || document.hidden) return;
  let r; try { r = await api('purimp.inbox', {}, { loader: false, fresh: true }); } catch (e) { return; }
  const seen = new Set(seenGet()), fresh = (r.mail || []).filter(x => !seen.has(x.id));
  if (!fresh.length || document.querySelector('[role=dialog]')) return;
  const ids = fresh.map(x => x.id);
  const open = async (x, close) => { seenAdd(ids); close(); const m = await import('../pages/PurImport.jsx'); m.openMailBill(x.id, x.from); };
  openDialog('📧 Gmail ma ' + fresh.length + ' navu bill aavyu', close => <Stack gap={1}>
    <Typography variant="body2">Entry aapo-aap nathi thati. Bill kholo, tapaso, pachhi j Approve karo.</Typography>
    {fresh.slice(0, 8).map(x => <Paper key={x.id} variant="outlined" sx={{ p: 1.2 }}>
      <b>{who(x.from)}</b> <Chip size="small" label={x.date} sx={{ ml: .5 }} /><br /><small>{x.subject || '(no subject)'} · 📄 {x.file}</small>
      <Stack direction="row" justifyContent="flex-end"><Button size="small" variant="contained" color="success" onClick={() => open(x, close)}>Kholo</Button></Stack></Paper>)}
    {fresh.length > 8 && <small>... ane {fresh.length - 8} bija: Purchase → 📧 Gmail bills ma jovo.</small>}
  </Stack>, { maxWidth: 'sm', onClose: () => seenAdd(ids), actions: close => <Button onClick={() => { seenAdd(ids); close(); }}>Pachhi jois</Button> });
}

export default function BillPopup() {
  useEffect(() => {
    const t0 = setTimeout(check, 15000), t = setInterval(check, 15 * 60 * 1000);
    return () => { clearTimeout(t0); clearInterval(t); };
  }, []);
  return null;
}
