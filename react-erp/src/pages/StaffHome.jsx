/* Staff Home: big counters, quick buttons and today's work (staff logins only) */
import React, { useEffect, useState } from 'react';
import { Box, Typography, Paper, Chip, Stack } from '@mui/material';
import { api, S, LOGO, LT } from '../lib/core.js';
import { go, navItems } from '../lib/nav.js';
import { NAV_ICON } from '../lib/icons.jsx';
import { scanJob, openJob } from './Service.jsx';

const TILE = ['#e0ecff', '#fff3d6', '#dcfce7', '#ede9fe'];
const todayStr = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const gw = () => { const h = new Date(Date.now() + 330 * 60000).getUTCHours(); return h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : 'Good Evening'; };

export default function StaffHome() {
  const [tasks, setTasks] = useState(null), [jobs, setJobs] = useState(null), [slip, setSlip] = useState(0), [ons, setOns] = useState(0);
  const um = navItems();   /* exactly the menus this login is allowed */
  const has = k => um.includes(k);
  useEffect(() => {
    if (has('onsite')) api('onsite.list', { lite: 1 }, { loader: false }).then(r => { setSlip((r && r.toSend) || 0); setOns((r && r.myPending) || 0); }, () => { });
    if (has('tasks')) api('tasks.list', {}, { loader: false }).then(r => setTasks((r && r.rows) || []), () => setTasks([]));
    if (has('service')) api('crm.jobs', { q: '', status: '', page: 1, size: 40 }, { loader: false }).then(r => setJobs(r || { rows: [], counts: {} }), () => setJobs({ rows: [], counts: {} }));
  }, []);
  const name = String((S.user && S.user.name) || '').trim().split(/\s+/)[0];
  const open = (tasks || []).filter(t => !t.done);
  const svcOpen = jobs ? ((jobs.counts && ((jobs.counts.Pending || 0) + (jobs.counts.Processing || 0))) || 0) : null;
  const svcReady = jobs && jobs.counts ? (jobs.counts.Ready || 0) : null;
  const tiles = [['tasks', '📋', 'My Tasks', tasks ? open.length : '…'], ['service', '🛠️', 'Service', svcOpen === null ? '…' : svcOpen], ['orders', '🛒', 'Orders', ''], ['stock', '📦', 'Stock', '']].filter(t => has(t[0]));
  const quick = [['onsite', '📍', 'Onsite Visit', () => go('onsite')], ['tasks', '📝', 'New Task', () => go('tasks')], ['service', '🔧', 'Service Entry', () => go('service')], ['orders', '🧾', 'Order Entry', () => go('orders')], ['stock', '📦', 'Check Stock', () => go('stock')], ['service', '📷', 'Scan QR', scanJob], ['customers', '👤', 'Customer', () => go('customers')], ['service', '🔄', 'Update Status', () => go('service')], ['tasks', '🗒️', 'Add Note', () => go('tasks')], ['greview', '⭐', 'Google Review', () => go('greview')]].filter(q => has(q[0]));
  const todo = [].concat(open.slice(0, 5).map(t => ({ k: 't' + t.id, ic: '📋', t: t.text, s: 'Task', c: '#2563eb', go: () => go('tasks') })), ((jobs && jobs.rows) || []).filter(j => j.status === 'Pending' || j.status === 'Processing').slice(0, 5).map(j => ({ k: 'j' + j.id, ic: '💻', t: (j.sid || '') + ' – ' + (j.device || j.brand || '') + (j.name ? ' · ' + j.name : ''), s: j.status === 'Pending' ? 'Pending' : 'In Process', c: j.status === 'Pending' ? '#d97706' : '#2563eb', go: () => openJob(j.id) })));
  return <Box sx={{ maxWidth: 560, mx: 'auto', pb: 4 }}>
    <Paper sx={{ p: 2, borderRadius: 4, background: 'linear-gradient(135deg,#0a2a6b,#0b57d0)', color: '#fff', display: 'flex', alignItems: 'center', gap: 1.5 }}>
      <Box component="img" src={LOGO} alt="" sx={{ width: 54, height: 54, borderRadius: '50%', bgcolor: '#fff', p: .5, objectFit: 'contain' }} />
      <Box sx={{ flex: 1 }}><Typography sx={{ opacity: .85, fontSize: 13 }}>{gw()}</Typography><Typography fontWeight={800} fontSize={22}>Hello, {name}! 👋</Typography><Typography sx={{ opacity: .85, fontSize: 13 }}>C COMPUTER · Staff</Typography></Box>
      <Chip label={new Date(Date.now() + 330 * 60000).toUTCString().slice(5, 11)} sx={{ bgcolor: 'rgba(255,255,255,.18)', color: '#fff', fontWeight: 700 }} />
    </Paper>
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(' + Math.max(2, Math.min(4, tiles.length)) + ',1fr)', gap: 1.2, mt: 1.5 }}>
      {tiles.map((t, i) => <Paper key={t[0]} onClick={() => go(t[0])} sx={{ p: 1.4, borderRadius: 3, textAlign: 'center', cursor: 'pointer', bgcolor: TILE[i % 4] }}><Typography fontSize={26}>{t[1]}</Typography><Typography fontWeight={800} fontSize={13}>{t[2]}</Typography>{t[3] !== '' && <Typography fontWeight={800} fontSize={22}>{t[3]}</Typography>}</Paper>)}
    </Box>
    {ons > 0 && <Paper onClick={() => go('onsite')} sx={{ mt: 1.5, p: 1.2, borderRadius: 3, bgcolor: '#fef2f2', border: '1px solid #fca5a5', cursor: 'pointer', fontWeight: 700 }}>📍 Tamare {ons} onsite javanu chhe</Paper>}
    {slip > 0 && <Paper onClick={() => go('onsite')} sx={{ mt: 1.5, p: 1.2, borderRadius: 3, bgcolor: '#fff7ed', border: '1px solid #fdba74', cursor: 'pointer', fontWeight: 700 }}>📲 {slip} onsite slip customer ne mokalvani baki</Paper>}
    {svcReady > 0 && has('service') && <Paper onClick={() => { go('service'); }} sx={{ mt: 1.5, p: 1.2, borderRadius: 3, bgcolor: '#f0fdf4', border: '1px solid #86efac', cursor: 'pointer', fontWeight: 700 }}>✅ {svcReady} service job Ready chhe - customer ne janavo</Paper>}
    <Paper sx={{ mt: 1.5, p: 1.5, borderRadius: 3 }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 1 }}>
        {quick.map((q, i) => <Box key={i} onClick={q[3]} sx={{ textAlign: 'center', cursor: 'pointer', p: .6, borderRadius: 2, '&:active': { bgcolor: '#eef2ff' } }}><Typography fontSize={26}>{q[1]}</Typography><Typography sx={{ fontSize: 12, fontWeight: 700, lineHeight: 1.2 }}>{q[2]}</Typography></Box>)}
      </Box>
    </Paper>
    <Typography fontWeight={800} fontSize={18} sx={{ mt: 2, mb: .8 }}>Badha Menu</Typography>
    <Paper sx={{ p: 1.5, borderRadius: 3 }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(76px,1fr))', gap: 1 }}>
        {um.filter(k => k !== 'shome').map(k => { const I = NAV_ICON[k]; return <Box key={k} data-menu={k} onClick={() => go(k)} sx={{ textAlign: 'center', cursor: 'pointer', p: .6, borderRadius: 2, '&:active': { bgcolor: '#eef2ff' } }}><Box sx={{ width: 42, height: 42, mx: 'auto', mb: .4, borderRadius: 2.5, display: 'grid', placeItems: 'center', bgcolor: '#e0ecff', color: '#0b57d0' }}>{I && <I fontSize="small" />}</Box><Typography sx={{ fontSize: 11.5, fontWeight: 700, lineHeight: 1.2 }}>{LT(k)}</Typography></Box>; })}
      </Box>
    </Paper>
    <Typography fontWeight={800} fontSize={18} sx={{ mt: 2, mb: .8 }}>Today's Work</Typography>
    <Stack gap={1}>
      {tasks === null && jobs === null ? <Typography color="text.secondary">Load thai rahyu chhe…</Typography> : todo.length === 0 ? <Paper sx={{ p: 2, borderRadius: 3, textAlign: 'center' }}>🎉 Aaj nu koi pending kam nathi</Paper> : todo.map(x => <Paper key={x.k} onClick={x.go} sx={{ p: 1.3, borderRadius: 3, display: 'flex', alignItems: 'center', gap: 1.2, cursor: 'pointer' }}><Typography fontSize={22}>{x.ic}</Typography><Typography sx={{ flex: 1, fontWeight: 600, fontSize: 14 }}>{x.t}</Typography><Chip size="small" label={x.s} sx={{ bgcolor: x.c, color: '#fff', fontWeight: 700 }} /></Paper>)}
    </Stack>
  </Box>;
}
