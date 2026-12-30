/* Half-made Sales bill / Purchase: kept on this PC (per login) until it is saved or removed. Nothing goes to the server and no stock is held. */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Stack } from '@mui/material';
import { S, isAdmin, isAcct, rid, dtm } from './core.js';
import { go } from './nav.js';
import { confirmBox } from './ui.jsx';

const MAX = 8, DAYS = 30;
const on = () => isAdmin() || isAcct();
const key = kind => 'ccDraft|' + kind + '|' + ((S.user && S.user.loginId) || '');
export function drafts(kind) {
  if (!on()) return [];
  try { const a = JSON.parse(localStorage.getItem(key(kind)) || '[]'); return (Array.isArray(a) ? a : []).filter(d => d && d.id && d.v && Date.now() - d.at < DAYS * 864e5).sort((x, y) => y.at - x.at); } catch (e) { return []; }
}
const put = (kind, list) => { try { if (list.length) localStorage.setItem(key(kind), JSON.stringify(list.slice(0, MAX))); else localStorage.removeItem(key(kind)); return true; } catch (e) { return false; } };
export const dropDraft = (kind, id) => put(kind, drafts(kind).filter(d => d.id !== id));

/* which draft this form works on: the asked one, else the latest; a form opened with ready data starts its own */
export function startDraft(kind, params, ready) {
  const all = drafts(kind), d = ready || params.fresh ? null : params.draft ? all.find(x => x.id === params.draft) : all[0];
  return d ? { id: d.id, at: d.at, v: d.v, back: true } : { id: 'd' + rid(), v: null, back: false };
}
/* keeps the draft in step with the form. snap() returns the plain data, or null when the form is empty. */
export function useDraft(kind, dr, snap, deps, label) {
  const ref = useRef(); ref.current = { snap, label }; const done = useRef(false), uid = useRef((S.user && S.user.loginId) || '');
  const flush = useRef(() => {
    if (done.current || !on() || ((S.user && S.user.loginId) || '') !== uid.current) return;
    let v = null; try { v = ref.current.snap(); } catch (e) { return; }
    const rest = drafts(kind).filter(d => d.id !== dr.id); put(kind, v ? [{ id: dr.id, at: Date.now(), label: ref.current.label(), v }].concat(rest) : rest);
  });
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; if (dr.back) return; } const t = setTimeout(flush.current, 250); return () => clearTimeout(t); }, deps);
  useEffect(() => { const h = () => flush.current(); window.addEventListener('pagehide', h); return () => { window.removeEventListener('pagehide', h); flush.current(); }; }, []);
  return { finish: () => { done.current = true; dropDraft(kind, dr.id); } };
}
export async function cancelDraft(d, empty, what, route) {
  if (!empty && !(await confirmBox('Aa adhuru ' + what + ' kadhi nakhvu chhe? Lakhelu badhu jashe. Rakhvu hoy to Cancel na karo, sidha bija page par jao.'))) return;
  d.finish(); go(route);
}
const when = at => { const x = new Date(at), p = n => String(n).padStart(2, '0'); return dtm(x.getFullYear() + '-' + p(x.getMonth() + 1) + '-' + p(x.getDate()), '2000-01-01 ' + p(x.getHours()) + ':' + p(x.getMinutes())); };
export function DraftNote({ dr, what, route, late = [], extra }) {
  const [hide, setHide] = useState(false); if (!dr.back || hide) return null;
  return <Alert severity={late.length ? 'warning' : 'info'} sx={{ mb: 2 }} onClose={() => setHide(true)}><b>📝 Tamaru adhuru {what} pachu aavyu ({when(dr.at)}). Haju Save nathi thayu.</b>
    {extra ? <><br />{extra}</> : null}
    {late.length > 0 && <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{late.map((m, i) => <li key={i}>{m}</li>)}</ul>}
    <br /><Button size="small" variant="outlined" sx={{ mt: .5 }} onClick={() => go(route, { new: 1, fresh: 1, k: Date.now() })}>➕ Navu khali {what} (aa pan sachvase)</Button></Alert>;
}
/* on the Sales / Purchase list */
export function DraftBar({ kind, what, route }) {
  const [l, setL] = useState(() => drafts(kind)); if (!l.length) return null;
  return <Stack gap={1} sx={{ mb: 2 }}>{l.map(d => <Alert key={d.id} severity="warning" icon={false} sx={{ alignItems: 'center' }} action={<Stack direction="row" gap={1}>
    <Button size="small" variant="contained" onClick={() => go(route, { new: 1, draft: d.id, k: d.id })}>Chalu rakho</Button>
    <Button size="small" color="error" onClick={async () => { if (await confirmBox('Aa adhuru ' + what + ' kadhi nakhvu chhe? ' + d.label)) { dropDraft(kind, d.id); setL(drafts(kind)); } }}>Kadhi nakho</Button></Stack>}>
    <b>📝 Adhuru {what}: {d.label}</b> · {when(d.at)}</Alert>)}</Stack>;
}
