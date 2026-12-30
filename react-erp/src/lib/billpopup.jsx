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
/* 30 Dec (owner's yes): red count on the Purchase menu = bills that came in the last 24 h and are not opened yet */
const NKEY = () => 'ccBillNew|' + ((S.user && S.user.loginId) || '');
const newGet = () => { try { return JSON.parse(localStorage.getItem(NKEY()) || '{}') || {}; } catch (e) { return {}; } };
const newPut = m => { try { localStorage.setItem(NKEY(), JSON.stringify(m)); } catch (e) { } window.ccBillNew = Object.keys(m).length; try { window.dispatchEvent(new Event('ccbillnew')); } catch (e) { } };
export const billNewCount = () => Object.keys(newGet()).length;
if (typeof window !== 'undefined') window.addEventListener('ccbillopen', e => { const m = newGet(); if (m[e.detail]) { delete m[e.detail]; newPut(m); } });
let lastAt = 0, retryT = 0;

async function check() {
  if (!S.user || !isAdmin() || document.hidden) return;
  if (Date.now() - lastAt < 50000) return; lastAt = Date.now();
  let r; try { r = await api('purimp.inbox', {}, { loader: false, fresh: true }); } catch (e) { return; }
  const mail = r.mail || [], seen = new Set(seenGet()), fresh = mail.filter(x => !seen.has(x.id));
  /* red count: keep only bills still waiting and less than 24 h old here */
  const m = newGet(), inbox = new Set(mail.map(x => x.id)), now = Date.now();
  Object.keys(m).forEach(id => { if (!inbox.has(id) || now - m[id] > 864e5) delete m[id]; });
  if (seen.size) fresh.forEach(x => { if (!m[x.id]) m[x.id] = now; });   /* very first run (nothing seen yet): old bills are not counted as new */
  newPut(m);
  if (!fresh.length) return;
  if (document.querySelector('[role=dialog]')) { clearTimeout(retryT); retryT = setTimeout(() => { lastAt = 0; check(); }, 60000); return; }   /* a box is open: try again in 1 minute, do not miss it */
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
    const t0 = setTimeout(check, 15000), t = setInterval(() => { lastAt = 0; check(); }, 5 * 60 * 1000);
    const back = () => { if (!document.hidden) check(); };
    document.addEventListener('visibilitychange', back); window.addEventListener('focus', back);
    return () => { clearTimeout(t0); clearInterval(t); clearTimeout(retryT); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
  }, []);
  return null;
}
