import React, { useEffect, useState } from 'react';
import { Box, Button, MenuItem, Stack, TextField, Tab, Tabs, Chip, Checkbox, FormControlLabel } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import { api, S, LI, LT, rid, toast, work } from '../lib/core.js';
import { PageHead, Skel, DataTable, openDialog, confirmBox } from '../lib/ui.jsx';

export default function Users({ params }) {
  const [tab, setTab] = useState(params.tab || 'users'), [r, setR] = useState(null), [lq, setLq] = useState(params.lq || ''), [n, setN] = useState(0);
  const reload = () => setN(x => x + 1);
  useEffect(() => { let on = true; setR(null); (tab === 'users' ? api('users.list', {}) : api('log.list', { q: lq })).then(x => { if (on) { setR(x); if (tab === 'users') S.ulist = x; } }, e => toast(e.message, 'bad')); return () => { on = false; }; }, [tab, lq, n]);
  return <Box>
    <PageHead title={LI('users')}>{tab === 'users' && <Button variant="contained" startIcon={<AddIcon />} onClick={() => userForm(null, reload)}>{LT('add')}</Button>}</PageHead>
    <Tabs value={tab} onChange={(e, v) => { params.tab = v; setTab(v); }} sx={{ mb: 2 }}><Tab value="users" label={LI('users')} /><Tab value="log" label="Audit Log" /></Tabs>
    {tab === 'log' && <TextField placeholder="Search log" defaultValue={lq} onKeyDown={e => { if (e.key === 'Enter') { params.lq = e.target.value; setLq(e.target.value); } }} onBlur={e => { params.lq = e.target.value; setLq(e.target.value); }} sx={{ mb: 2, bgcolor: '#fff', width: '100%', maxWidth: 420 }} />}
    {!r ? <Skel /> : tab === 'users'
      ? <DataTable rows={r} onRow={u => userForm(u, reload)} cols={[{ h: 'Login ID', k: u => <b>{u.loginId}</b> }, { h: LT('name'), k: u => u.name }, { h: 'Role', k: u => u.role === 'ADMIN' ? <Chip size="small" color="secondary" label="Admin" /> : u.role === 'ACCOUNTS' ? <Chip size="small" color="warning" label="Accounts" /> : <Chip size="small" color="info" label="Sales Staff" /> }, { h: 'Last login', k: u => u.lastLogin || '-' }, { h: LT('status'), k: u => u.active ? <Chip size="small" color="success" label={LT('active')} /> : <Chip size="small" color="error" label="Off" /> }]} />
      : <DataTable rows={r.rows} cols={[{ h: LT('date'), k: l => l.dt, nw: true }, { h: 'User', k: l => l.user }, { h: 'Action', k: l => <Chip size="small" label={l.action} /> }, { h: 'Ref', k: l => l.id }, { h: 'Details', k: l => l.details }]} />}
  </Box>;
}
const DAYS = ['Som', 'Mangal', 'Budh', 'Guru', 'Shukra', 'Shani', 'Ravi'];
function UserForm({ u, v }) {
  const [, setN] = useState(0); const set = (k, x) => { v[k] = x; setN(n => n + 1); };
  return <Stack gap={2} sx={{ pt: 1 }}>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}><TextField fullWidth label="Login ID *" value={v.loginId} inputProps={{ autoCapitalize: 'off' }} onChange={e => set('loginId', e.target.value)} /><TextField fullWidth label={LT('name') + ' *'} value={v.name} onChange={e => set('name', e.target.value)} /></Stack>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}><TextField select fullWidth label="Role" value={v.role} onChange={e => set('role', e.target.value)}><MenuItem value="STAFF">Sales Staff (no prices)</MenuItem><MenuItem value="ACCOUNTS">Accounts (adds prices)</MenuItem><MenuItem value="ADMIN">Admin / Owner</MenuItem></TextField>
      <TextField fullWidth type="password" label={u ? 'New PIN (leave blank to keep)' : 'PIN (4-8 digits) *'} inputProps={{ inputMode: 'numeric', maxLength: 8, autoComplete: 'new-password' }} value={v.pin} onChange={e => set('pin', e.target.value)} /></Stack>
    {u && <Button variant="outlined" size="small" onClick={() => work(async () => { if (!await confirmBox('Aa user no Google Authenticator reset karvo? Te next login par fari setup karse.')) return; await api('sec.reset2fa', { uid: u.id }, { rid: rid() }); toast('2FA reset thayu ✓', 'ok'); })}>🔐 2FA reset (phone badlyo / khovayo)</Button>}
    {u && <Button variant="outlined" size="small" color="error" onClick={async () => { let l; try { l = await api('pk.list', { uid: u.id }, { loader: true }); } catch (e) { return toast(e.message, 'bad'); } if (!l.length) return toast('Aa user nu Face / Fingerprint login koi phone ma chalu nathi', 'ok'); if (!await confirmBox('Chalu chhe: ' + l.map(x => x.n + ' (' + String(x.at).slice(0, 10) + ')').join(', ') + '. Badha mathi band karvu? PIN login chalu rahese.')) return; work(async () => { await api('pk.del', { uid: u.id }); toast('Face / Fingerprint login band thayu', 'ok'); }); }}>🔓 Face / Fingerprint band karo (phone khovayo)</Button>}
    {u && <FormControlLabel control={<Checkbox checked={v.active} onChange={e => set('active', e.target.checked)} />} label={'Login enabled'} />}
    {u && u.role !== 'ADMIN' && <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: '#f8fafc', border: '1px solid #e5e7eb' }}>
      <b>Office time</b> <small style={{ color: '#6b7280' }}>(aa time bahar login nahi thay. Khali rakho to koi limit nahi)</small>
      <Box sx={{ mt: 1, mb: .5 }}><b>Raja no divas</b> <small style={{ color: '#6b7280' }}>(lal divase login aakho divas band)</small>
        <Stack direction="row" gap={.8} flexWrap="wrap" sx={{ mt: .8 }}>{DAYS.map((n, i) => { const d = i + 1, on = v.off.includes(d); return <Chip key={d} label={(on ? '🔴 ' : '') + n} color={on ? 'error' : 'default'} variant={on ? 'filled' : 'outlined'} onClick={() => set('off', on ? v.off.filter(x => x !== d) : v.off.concat([d]))} />; })}</Stack></Box>
      <Stack direction="row" gap={1} alignItems="center" sx={{ mt: 1 }} flexWrap="wrap"><TextField type="time" value={v.hs} onChange={e => set('hs', e.target.value)} /> thi <TextField type="time" value={v.he} onChange={e => set('he', e.target.value)} />
        <Button variant="outlined" size="small" onClick={() => work(async () => { await api('users.hours.save', { uid: u.id, extraMinutes: 60 }); v.xl = 60; set('xl', 60); toast('+1 kalak access aapyo', 'ok'); })}>+1 hour access</Button></Stack>
      {v.xl > 0 && <small style={{ color: '#047857' }}>Extra access chalu chhe (~{v.xl} min baki)</small>}
    </Box>}
  </Stack>;
}
async function userForm(u, reload) {
  let hh = {}; if (u && u.role !== 'ADMIN') { try { hh = (await api('users.hours', {}, { loader: true }))[u.id] || {}; } catch (e) { } }
  const v = { loginId: u ? u.loginId : '', name: u ? u.name : '', role: u ? u.role : 'STAFF', pin: '', active: u ? !!u.active : true, hs: hh.s || '', he: hh.e || '', xl: hh.xLeft || 0, off: hh.d || [7] }, _rid = rid();
  openDialog(u ? u.name : 'New user', () => <UserForm u={u} v={v} />, {
    maxWidth: 'sm', actions: close => <Button variant="contained" onClick={() => work(async () => { await api('users.save', { id: u ? u.id : undefined, loginId: v.loginId, name: v.name, role: v.role, pin: v.pin, active: u ? v.active : true }, { rid: _rid }); if (u && u.role !== 'ADMIN') await api('users.hours.save', { uid: u.id, start: v.hs, end: v.he, off: v.off }); toast('Saved', 'ok'); close(); reload(); })}>{LT('save')}</Button>
  });
}
