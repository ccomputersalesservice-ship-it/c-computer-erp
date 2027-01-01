/* ================= Cash Book (same data and rules as the live ERP JS_Cash.html) ================= */
import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, MenuItem, Paper, Stack, TextField, Typography, Chip, Alert, Card, CardContent } from '@mui/material';
import { api, apiFast, isAcct, inr, nf, esc, rid, toast, work, dtm, debounce } from '../lib/core.js';
import { PageHead, Skel, DataTable, openDialog, confirmBox } from '../lib/ui.jsx';

/* one id per entry: pressing Save again for the SAME entry (slow server) does not save it twice */
const CASH_RID = {};
const ridFor = (k, o) => { const key = k + JSON.stringify(o); return CASH_RID[key] || (CASH_RID[key] = rid()); };
const ridDone = (k, o) => { delete CASH_RID[k + JSON.stringify(o)]; };

export const CB = { month: new Date().toISOString().slice(0, 7), q: '', type: '', mode: '', by: '', range: 'all', cat: '', from: '', to: '', view: 'hist', data: null, sort: 'entry' };
/* last entry number the owner has already seen (to mark new staff entries as NAVI) */
let SEEN = 0; try { SEEN = +localStorage.getItem('ccCashSeen') || 0; } catch (e) { }
const CB_CATS_ALL = ['Office', 'Personal', 'Family', 'Vendor', 'Saving', 'Salary', 'Rent', 'Electricity', 'Rapido', 'Other'];
/* Accounts staff cannot pick Personal/Family/Saving, but can write the owner's personal kharcho as "Yogesh Bhai" (saved as Personal) */
const YB = 'Yogesh Bhai (Personal)';
const catsOut = () => isAcct() ? CB_CATS_ALL.filter(c => !['Personal', 'Family', 'Saving'].includes(c)).concat([YB]) : CB_CATS_ALL;
const CB_CATS_IN = ['Sale', 'Customer Payment', 'Collection', 'Other'];
const cbDay = o => new Date(Date.now() + 330 * 60000 + o * 864e5).toISOString().slice(0, 10);
const cbT12 = t => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); if (!m) return t || ''; let h = +m[1]; const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + m[2] + ' ' + ap; };
function cbRange() {
  const r = CB.range, t = cbDay(0);
  if (r === 'today') return { from: t, to: t };
  if (r === 'yday') return { from: cbDay(-1), to: cbDay(-1) };
  if (r === 'week') return { from: cbDay(-6), to: t };
  if (r === 'month') return { from: t.slice(0, 7) + '-01', to: t.slice(0, 7) + '-31' };
  if (r === 'custom') return { from: CB.from, to: CB.to };
  return {};
}
/* Accounts staff: Personal / Family / Saving entries are hidden everywhere (and removed from totals). */
const HID = ['Personal', 'Family', 'Saving'];
function hideAcct(d) {
  const hid = d.rows.filter(r => HID.includes(r.cat)), sg = r => (r.type === 'in' ? r.amount : -r.amount);
  d.rows = d.rows.filter(r => !HID.includes(r.cat));
  const b = Object.assign({}, d.balances); hid.forEach(r => { if (b[r.mode] !== undefined) b[r.mode] -= sg(r); });
  d.balances = b; d.total = Object.keys(b).reduce((t, k) => t + (+b[k] || 0), 0);
  const sm = Object.assign({}, d.sum); hid.filter(r => String(r.date).slice(0, 7) === d.month).forEach(r => { if (r.type === 'in') sm.IN -= r.amount; else sm.OUT -= r.amount; });
  d.sum = sm;
}
/* All filtering is done here in the browser, so every button reacts instantly. */
function cbCalc(d) {
  const rg = cbRange(), all = d.rows;
  const inRange = r => (!rg.from || r.date >= rg.from) && (!rg.to || r.date <= rg.to);
  const scope = all.filter(r => inRange(r) && (!CB.mode || r.mode === CB.mode));
  const view = { in: 0, out: 0 }; scope.forEach(r => { if (r.type === 'in') view.in += r.amount; else view.out += r.amount; }); view.bal = view.in - view.out;
  const q = CB.q.trim().toLowerCase();
  const five = ['Office', 'Personal', 'Family', 'Vendor', 'Saving'], cm = r => !CB.cat || (r.type === 'out' && (CB.cat === '_other' ? !five.includes(r.cat) && r.cat !== 'Transfer' && r.cat !== 'Opening Balance' : r.cat === CB.cat));
  const rows = scope.filter(r => cm(r) && (!CB.type || r.type === CB.type) && (!CB.by || r.by === CB.by) && (!q || (r.party + ' ' + r.note + ' ' + r.cat + ' ' + r.amount).toLowerCase().includes(q)));
  if (CB.cat) { view.in = 0; view.out = 0; rows.forEach(r => { if (r.type === 'in') view.in += r.amount; else view.out += r.amount; }); view.bal = view.in - view.out; }
  const dm = {};
  rows.forEach(r => { if (r.cat === 'Transfer' || r.cat === 'Opening Balance') return; const x = dm[r.date] = dm[r.date] || { date: r.date, in: 0, out: 0 }; if (r.type === 'in') x.in += r.amount; else x.out += r.amount; });
  const days = Object.keys(dm).sort().reverse().map(k => dm[k]);
  let showBal = false; const bm = {};
  if (CB.mode && !q && !CB.type && !CB.by) {
    showBal = true; let b = d.balances[CB.mode] || 0;
    all.forEach(r => { if (r.mode !== CB.mode) return; bm[r.id] = b; b -= r.type === 'in' ? r.amount : -r.amount; });
  }
  if (CB.sort === 'entry') rows.sort((a, b) => (+b.n || 0) - (+a.n || 0));
  return { view, days, rows: rows.map(r => Object.assign({}, r, showBal ? { bal: bm[r.id] } : {})), count: rows.length };
}

const BY_COLS = [['#2563eb', '#fff'], ['#9333ea', '#fff'], ['#ea580c', '#fff'], ['#0d9488', '#fff'], ['#db2777', '#fff'], ['#ca8a04', '#fff']];
const byCol = n => { n = String(n || '').toUpperCase(); const k = { MANSI: 1, NAKUL: 0, USTAV: 3 }; const f = n.split(' ')[0]; if (f in k) return BY_COLS[k[f]]; if (n.startsWith('YOGESH')) return ['#e11d48', '#fff']; let h = 0; for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) % 997; return BY_COLS[h % BY_COLS.length]; };
export default function Cash() {
  const [, setN] = useState(0), [month, setMonth] = useState(CB.month), [k, setK] = useState(0);
  const re = () => setN(n => n + 1);
  const seq = useRef(0), sumRef = useRef(null);
  const load = async () => { const my = ++seq.current; try { await apiFast('cash.list', { month: CB.month }, d => { if (my !== seq.current) return; if (isAcct()) hideAcct(d); CB.data = d; re(); }); } catch (e) { toast(e.message, 'bad'); } };
  useEffect(() => { CB.data = null; re(); load(); }, [month, k]);
  /* auto refresh every minute so staff entries show without pressing anything */
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 120000); return () => clearInterval(t); }, [month]);
  /* after the owner has seen the list for a while, remember the newest entry number */
  useEffect(() => { const d = CB.data; if (!d || isAcct()) return; const mx = Math.max(0, ...d.rows.map(r => +r.n || 0)); if (!SEEN) { SEEN = mx; try { localStorage.setItem('ccCashSeen', mx); } catch (e) { } return; } const t = setTimeout(() => { try { localStorage.setItem('ccCashSeen', mx); } catch (e) { } }, 15000); return () => clearTimeout(t); }, [CB.data]);
  const d = CB.data, noTot = isAcct();
  if (!d) return <><PageHead title="Cash Book" /><Skel /></>;
  const vm = cbCalc(d), s = d.sum, ac = d.accts, over = s.Personal > d.personalLimit;
  const setCat = (c, t) => { const m = CB.month; Object.assign(CB, { cat: c || '', type: t || '', mode: '', q: '', by: '', view: 'hist', range: 'custom', from: m + '-01', to: m + '-31' }); re(); setTimeout(() => sumRef.current && sumRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };
  const acct = m => { Object.assign(CB, { cat: '', mode: m || '', type: '', q: '', by: '', view: 'hist' }); re(); };
  const G = (a, b) => `linear-gradient(135deg, ${a}, ${b})`;
  const Box1 = ({ label, v, sub, on, onClick, vcol, bg, fg, icon, border, big }) => <Paper onClick={onClick} elevation={0} sx={{ p: big ? 1.8 : 1.5, cursor: 'pointer', borderRadius: 3, background: bg || '#fff', color: fg || 'inherit', border: border ? '1.5px solid ' + border : 'none', boxShadow: '0 4px 12px rgba(15,23,42,.12)', outline: on ? '3px solid #111827' : 'none', outlineOffset: 1, display: 'flex', alignItems: 'center', gap: 1.5, minHeight: 74, transition: 'transform .1s', '&:active': { transform: 'scale(.98)' } }}>
    {icon ? <Box sx={{ width: 46, height: 46, borderRadius: '50%', flex: 'none', display: 'grid', placeItems: 'center', fontSize: 24, bgcolor: fg === '#fff' ? 'rgba(255,255,255,.22)' : '#fff', boxShadow: '0 2px 6px rgba(0,0,0,.12)' }}>{icon}</Box> : null}
    <Box sx={{ minWidth: 0 }}><Typography variant="caption" fontWeight={700} sx={{ display: 'block', lineHeight: 1.2, opacity: fg === '#fff' ? .95 : .8 }}>{label}</Typography><Typography variant="h5" fontWeight={900} sx={{ color: vcol || 'inherit', lineHeight: 1.25 }}>{v}{sub ? <span style={{ fontSize: '.7em' }}>{sub}</span> : null}</Typography></Box></Paper>;
  const ACC = { Cash: ['💵', G('#fff7d6', '#fde68a'), '#f5d56b'], HDFC: ['🏦', G('#e0f2fe', '#bae6fd'), '#93c5fd'], IDBI: ['🏛️', G('#ede9fe', '#ddd6fe'), '#c4b5fd'], Wallet: ['👛', G('#fce7f3', '#fbcfe8'), '#f9a8d4'], Saving: ['💰', G('#dcfce7', '#bbf7d0'), '#86efac'] };
  const g5 = { display: 'grid', gap: 1.2, gridTemplateColumns: { xs: 'repeat(2,1fr)', md: 'repeat(5,1fr)' }, mb: 1.5 };
  return <Box>
    {/* Accounts staff (Medam, Nakul): no month boxes, no account balances, no totals (owner, 1 Jan 2027) */}
    {noTot ? <PageHead title="Cash Book" /> : <>
    <PageHead title="Cash Book"><TextField type="month" value={d.month} onChange={e => { CB.month = e.target.value || CB.month; setMonth(CB.month); }} sx={{ bgcolor: '#fff' }} /><Button variant="outlined" onClick={() => { CB.month = new Date().toISOString().slice(0, 7); setMonth(CB.month); }}>Current Month</Button></PageHead>
    <Box sx={g5}>{[['Office', s.Office, G('#2563eb', '#1d4ed8'), '', '🏢'], ['Personal', s.Personal, over ? G('#ef4444', '#b91c1c') : G('#fb923c', '#ea580c'), ` / ${inr(d.personalLimit)}`, '👤'], ['Family', s.Family, G('#8b5cf6', '#6d28d9'), '', '👨‍👩‍👧'], ['Vendor', s.Vendor, G('#22d3ee', '#0891b2'), '', '🚚'], ['Saving', s.Saving, G('#22c55e', '#15803d'), '', '🐷']].filter(x => !(isAcct() && HID.includes(x[0]))).map(x => <Box1 key={x[0]} label={x[0] + ' - Selected Month'} v={inr(x[1])} bg={x[2]} fg="#fff" icon={x[4]} sub={x[3]} on={CB.cat === x[0]} onClick={() => setCat(x[0])} />)}</Box>
    <Box sx={{ ...g5, gridTemplateColumns: { xs: '1fr', md: 'repeat(3,1fr)' } }}>
      <Box1 label="Bija kharcha (Salary, Rent, Light, Other...)" icon="🪙" bg={G('#f5f3ff', '#ede9fe')} border="#c4b5fd" v={inr(s.Other)} on={CB.cat === '_other'} onClick={() => setCat('_other')} />
      <Box1 label="Kul OUT - Selected Month" icon="⬇️" bg={G('#fee2e2', '#fecaca')} border="#fca5a5" v={inr(s.OUT)} vcol="#dc2626" on={!CB.cat && CB.type === 'out'} onClick={() => setCat('', 'out')} />
      <Box1 label="Kul IN - Selected Month" icon="⬆️" bg={G('#dcfce7', '#bbf7d0')} border="#86efac" v={inr(s.IN)} vcol="#15803d" on={!CB.cat && CB.type === 'in'} onClick={() => setCat('', 'in')} />
    </Box>
    <Box sx={{ ...g5, gridTemplateColumns: { xs: 'repeat(2,1fr)', md: `repeat(${ac.length + 1},1fr)` } }}><Box1 label="TOTAL (badhu jovo)" icon="📊" bg={G('#1e3a8a', '#4c1d95')} fg="#fff" v={inr(d.total)} on={!CB.mode} onClick={() => acct('')} />{ac.map(a => <Box1 key={a} label={a} icon={(ACC[a] || ['🏦'])[0]} bg={(ACC[a] || [0, G('#f1f5f9', '#e2e8f0')])[1]} border={(ACC[a] || [0, 0, '#cbd5e1'])[2]} vcol={d.balances[a] < 0 ? '#dc2626' : undefined} v={inr(d.balances[a])} on={CB.mode === a} onClick={() => acct(a)} />)}</Box>
    </>}
    <EntryForm ac={ac} onSaved={load} />
    <TransferForm ac={ac} onSaved={load} />
    <Card sx={{ mb: 1.5 }}><CardContent>
      <Stack direction="row" justifyContent="space-between" flexWrap="wrap" gap={1} alignItems="center"><b>Tarikh pramane jovo</b>
        <Stack direction="row" gap={1} alignItems="center"><TextField type="date" value={CB.from} onChange={e => { CB.from = e.target.value; CB.range = 'custom'; CB.view = 'hist'; re(); }} /> thi <TextField type="date" value={CB.to} onChange={e => { CB.to = e.target.value; CB.range = 'custom'; CB.view = 'hist'; re(); }} /> sudhi</Stack></Stack>
      <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: 1 }}>{[['today', 'Aaje'], ['yday', 'Kaal'], ['week', 'Aa week'], ['month', 'Aa mahino'], ['all', 'Badha divas']].map(x => <Chip key={x[0]} label={x[1]} color={CB.range === x[0] && CB.view === 'hist' ? 'primary' : 'default'} onClick={() => { Object.assign(CB, { cat: '', range: x[0], view: 'hist', from: '', to: '' }); re(); }} />)}
        {!noTot && <Chip label="Roj na total" color={CB.view === 'days' ? 'primary' : 'default'} onClick={() => { CB.view = CB.view === 'days' ? 'hist' : 'days'; re(); }} />}</Stack>
    </CardContent></Card>
    {!noTot && <Paper ref={sumRef} sx={{ p: 1.5, mb: 1.5 }}><b>{CB.mode ? CB.mode : 'Badhi'} ni noondh{CB.cat ? ' - ' + (CB.cat === '_other' ? 'Bija kharcha' : CB.cat) : ''}</b> — IN <b style={{ color: '#15803d' }}>{inr(vm.view.in)}</b> | OUT <b style={{ color: '#d92d20' }}>{inr(vm.view.out)}</b> | Balance <b>{inr(vm.view.bal)}</b> {(CB.mode || CB.cat) && <Chip size="small" label="Badhu jovo" onClick={() => acct('')} />}</Paper>}
    {CB.view === 'days' ? <><Typography variant="h6" fontWeight={800} sx={{ mb: 1 }}>Roj na total</Typography><DataTable rows={vm.days} empty="No entries" cols={[{ h: 'Date', k: r => dtm(r.date) }, { h: 'IN', k: r => <span style={{ color: '#15803d' }}>{inr(r.in)}</span>, align: 'right' }, { h: 'OUT', k: r => <span style={{ color: '#d92d20' }}>{inr(r.out)}</span>, align: 'right' }]} /></>
      : <History d={d} vm={vm} ac={ac} re={re} load={load} />}
  </Box>;
}
function History({ d, vm, ac, re, load }) {
  const [q, setQ] = useState(CB.q);
  const deb = useRef(debounce(v => { CB.q = v; re(); }, 200)).current;
  const sel = (k, opts, ph) => <TextField select size="small" value={CB[k]} onChange={e => { CB[k] = e.target.value; re(); }} SelectProps={{ displayEmpty: true }} sx={{ minWidth: 130, bgcolor: '#fff' }}><MenuItem value="">{ph}</MenuItem>{opts.map(o => <MenuItem key={o[0]} value={o[0]}>{o[1]}</MenuItem>)}</TextField>;
  const hasBal = !isAcct() && vm.rows.some(r => r.bal !== undefined);
  return <>
    <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 1 }}>
      <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap"><Typography variant="h6" fontWeight={800}>Complete History <small>({nf(vm.count)})</small></Typography>
        <Chip clickable color={CB.sort === 'entry' ? 'primary' : 'default'} label="🆕 Navi entry upar" onClick={() => { CB.sort = 'entry'; re(); }} />
        <Chip clickable color={CB.sort === 'date' ? 'primary' : 'default'} label="📅 Tarikh pramane" onClick={() => { CB.sort = 'date'; re(); }} /></Stack>
      <Stack direction="row" gap={1} flexWrap="wrap"><TextField size="small" placeholder="Search..." value={q} onChange={e => { setQ(e.target.value); deb(e.target.value); }} sx={{ bgcolor: '#fff' }} />
        {sel('type', [['in', 'IN'], ['out', 'OUT']], 'All Type')}{sel('mode', ac.map(a => [a, a]), 'All Accounts')}{sel('by', d.by.map(a => [a, a]), 'All Entry By')}</Stack>
    </Stack>
    <DataTable rows={vm.rows} empty="No entries" rowSx={r => ({ bgcolor: r.type === 'in' ? '#dcfce7' : '#fee2e2', '&:hover': { bgcolor: r.type === 'in' ? '#bbf7d0' : '#fecaca' } })} cols={[{ h: 'Date', k: r => <>{r.date}{!isAcct() && SEEN && +r.n > SEEN ? <Chip size="small" label="NAVI" sx={{ ml: .7, height: 18, fontSize: 10, fontWeight: 900, bgcolor: '#f59e0b', color: '#fff' }} /> : null}<br /><small>{cbT12(r.time)}</small></>, nw: true }, { h: 'Category', k: r => r.cat }, { h: 'Party', k: r => <>{r.party}{r.note && <><br /><small>{r.note}</small></>}</> }, { h: 'Account', k: r => r.mode },
      { h: 'In', k: r => r.type === 'in' ? <b style={{ color: '#15803d' }}>{inr(r.amount)}</b> : '' }, { h: 'Out', k: r => r.type === 'out' ? <b style={{ color: '#d92d20' }}>{inr(r.amount)}</b> : '' },
      ...(hasBal ? [{ h: 'Balance', k: r => r.bal === undefined ? '' : inr(r.bal) }] : []), { h: 'By', k: r => { const c = byCol(r.by); return <Chip size="small" label={r.by} sx={{ bgcolor: c[0], color: c[1], fontWeight: 800, fontSize: 11 }} />; } },
      ...((d.admin || isAcct()) ? [{ h: '', k: r => <Stack direction="row" gap={.5}><Button size="small" variant="outlined" onClick={() => cbEdit(r, ac, load)}>Edit</Button>{!isAcct() && <Button size="small" variant="outlined" color="error" onClick={() => cbDel(r, load)}>Delete</Button>}</Stack> }] : [])]} />
  </>;
}
function EntryForm({ ac, onSaved }) {
  const [v, setV] = useState({ type: 'in', cat: CB_CATS_IN[0], party: '', note: '', amount: '', mode: CB.mode || 'Cash', date: cbDay(0) });
  const cats = v.type === 'in' ? CB_CATS_IN : catsOut();
  const S_ = (k, x) => setV(o => ({ ...o, [k]: x }));
  return <Card sx={{ mb: 1.5, bgcolor: v.type === 'in' ? '#dcfce7' : '#fee2e2', border: '2px solid ' + (v.type === 'in' ? '#16a34a' : '#dc2626'), transition: 'background-color .2s' }}><CardContent><Stack direction={{ xs: 'column', md: 'row' }} gap={1} flexWrap="wrap">
    <TextField select value={v.type} onChange={e => setV(o => ({ ...o, type: e.target.value, cat: (e.target.value === 'in' ? CB_CATS_IN : catsOut())[0] }))}><MenuItem value="in">Money IN</MenuItem><MenuItem value="out">Money OUT</MenuItem></TextField>
    <TextField select value={cats.includes(v.cat) ? v.cat : cats[0]} onChange={e => S_('cat', e.target.value)}>{cats.map(c => <MenuItem key={c} value={c}>{c}</MenuItem>)}</TextField>
    <TextField placeholder="Party / customer" value={v.party} onChange={e => S_('party', e.target.value)} />
    <TextField placeholder="Karan (reason)" value={v.note} onChange={e => S_('note', e.target.value)} />
    <TextField type="number" placeholder="Amount" inputProps={{ inputMode: 'decimal' }} value={v.amount} onChange={e => S_('amount', e.target.value)} />
    <TextField select value={v.mode} onChange={e => S_('mode', e.target.value)}>{ac.map(a => <MenuItem key={a} value={a}>{a}</MenuItem>)}</TextField>
    <TextField type="date" value={v.date} onChange={e => S_('date', e.target.value)} />
    <Button variant="contained" onClick={() => work(async () => { const c0 = cats.includes(v.cat) ? v.cat : cats[0], yb = c0 === YB; const cb = { type: v.type, cat: yb ? 'Personal' : c0, party: yb ? ('Yogesh Bhai' + (v.party ? ' - ' + v.party : '')) : v.party, note: v.note, amount: v.amount, mode: v.mode, date: v.date }; const cr = await api('cash.add', { ...cb, _rid: ridFor('add', cb) }, { offq: true }); ridDone('add', cb); setV(o => ({ ...o, party: '', note: '', amount: '' })); if (cr && cr.offline) { toast('📴 Internet nathi. Entry aa PC par save thai, internet aave tyare ERP ma chadhse. (Balance hamna juno dekhase)'); return; } toast(yb ? 'Yogesh Bhai ni entry save thai ✓ (Admin ne dekhase)' : 'Saved'); await onSaved(); })}>Add Entry</Button>
  </Stack></CardContent></Card>;
}
function TransferForm({ ac, onSaved }) {
  const [v, setV] = useState({ from: 'Cash', to: 'HDFC', amount: '', note: '', date: cbDay(0) });
  const S_ = (k, x) => setV(o => ({ ...o, [k]: x }));
  return <Card sx={{ mb: 1.5, bgcolor: '#e5e7eb', border: '2px solid #9ca3af' }}><CardContent><b>Transfer between accounts</b><Stack direction={{ xs: 'column', md: 'row' }} gap={1} sx={{ mt: 1 }}>
    <TextField select value={v.from} onChange={e => S_('from', e.target.value)}>{ac.map(a => <MenuItem key={a} value={a}>{a}</MenuItem>)}</TextField>
    <TextField select value={v.to} onChange={e => S_('to', e.target.value)}>{ac.map(a => <MenuItem key={a} value={a}>{a}</MenuItem>)}</TextField>
    <TextField type="number" placeholder="Amount" inputProps={{ inputMode: 'decimal' }} value={v.amount} onChange={e => S_('amount', e.target.value)} />
    <TextField placeholder="Note" value={v.note} onChange={e => S_('note', e.target.value)} />
    <TextField type="date" value={v.date} onChange={e => S_('date', e.target.value)} />
    <Button variant="contained" sx={{ bgcolor: '#6b7280' }} onClick={() => work(async () => { const tb = { from: v.from, to: v.to, amount: v.amount, note: v.note, date: v.date }; await api('cash.transfer', { ...tb, _rid: ridFor('tr', tb) }); ridDone('tr', tb); setV(o => ({ ...o, amount: '', note: '' })); toast('Transfer saved'); await onSaved(); })}>Transfer</Button>
  </Stack></CardContent></Card>;
}
function EditBody({ r, v, ac }) {
  const [, setN] = useState(0); const set = (k, x) => { v[k] = x; setN(n => n + 1); };
  const out = v.type === 'out', cats = out ? catsOut() : CB_CATS_IN, isT = r.cat === 'Transfer' || r.cat === 'Opening Balance';
  const catList = cats.includes(v.cat) ? cats : cats.concat([v.cat]);
  return <Stack gap={1.5} sx={{ pt: 1 }}>
    <TextField select label="Type" value={v.type} onChange={e => set('type', e.target.value)}><MenuItem value="in">Money IN</MenuItem><MenuItem value="out">Money OUT</MenuItem></TextField>
    {!isT && <TextField select label="Category" value={v.cat} onChange={e => set('cat', e.target.value)}>{catList.map(c => <MenuItem key={c} value={c}>{c}</MenuItem>)}</TextField>}
    <TextField label="Party / Customer" value={v.party} onChange={e => set('party', e.target.value)} />
    <TextField label="Reason / note" value={v.note} onChange={e => set('note', e.target.value)} />
    <TextField type="number" label="Amount" inputProps={{ inputMode: 'decimal' }} value={v.amount} onChange={e => set('amount', e.target.value)} />
    <TextField select label="Account" value={v.mode} onChange={e => set('mode', e.target.value)}>{ac.map(a => <MenuItem key={a} value={a}>{a}</MenuItem>)}</TextField>
    <TextField type="date" label="Date" InputLabelProps={{ shrink: true }} value={v.date} onChange={e => set('date', e.target.value)} />
    {r.cat === 'Transfer' && <Alert severity="warning">Transfer has 2 lines (OUT and IN). Change both lines.</Alert>}
  </Stack>;
}
function cbEdit(r, ac, load) {
  const v = { type: r.type, cat: r.cat, party: r.party, note: r.note, amount: r.amount, mode: r.mode, date: r.date };
  openDialog('Edit entry', () => <EditBody r={r} v={v} ac={ac} />, { maxWidth: 'sm', actions: close => <Button variant="contained" onClick={() => work(async () => { await api('cash.edit', { _rid: rid(), id: r.id, type: v.type, cat: v.cat, party: v.party, note: v.note, amount: v.amount, mode: v.mode, date: v.date }); close(); toast('Updated'); load(); })}>Save</Button> });
}
function cbDel(r, load) {
  return work(async () => {
    if (!(await confirmBox(`Delete ${r.type.toUpperCase()} ${inr(r.amount)} (${r.party || r.cat})?${r.cat === 'Transfer' ? ' Delete the other transfer line too.' : ''}`))) return;
    await api('cash.del', { _rid: rid(), id: r.id }); toast('Deleted'); load();
  });
}
