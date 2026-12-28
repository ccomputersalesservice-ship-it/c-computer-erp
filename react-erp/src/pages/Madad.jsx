/* Madad (help) button, Problem Inbox and "Function joiye che" list. Uses only the new sheets PROBLEMS and FEATURE_REQS. */
import React, { useEffect, useState } from 'react';
import { Box, Button, Chip, Fab, MenuItem, Paper, Stack, Tab, Tabs, TextField, Typography, Alert } from '@mui/material';
import { api, S, toast, work, isAdmin, shrinkImage, LT } from '../lib/core.js';
import { openDialog } from '../lib/ui.jsx';
import { PageHead } from '../lib/ui.jsx';

/* turn on for staff after the owner approves */
export const MADAD_FOR_STAFF = false;
export const madadVisible = () => isAdmin() || MADAD_FOR_STAFF;

const KINDS = ['Bill / Sales', 'Serial / Scan', 'Print', 'WhatsApp', 'Purchase', 'Service job', 'Stock', 'Udhar / Cash', 'Login', 'Bijo'];

/* short step-by-step guides in simple Roman Gujarati (big text). key = route name or 'all' */
const GUIDES = [
  { k: 'sales', t: 'Bill banavvu (Sales)', s: ['Sales ma "New Order" dabavo.', 'Customer no mobile number lakho. Juno customer hoy to naam jate aavi jashe.', 'Vastu search karo ke serial scan karo. Dareke vastu no bhav check karo.', 'Ek ja customer ne ghana item hoy to "Total fix karo" ma total lakho, bhav jate vahenchai jashe.', 'Payment kevi rite aavyu (Cash / UPI / Baki) pasand karo.', 'Niche Save dabavo. Pachhi Print athva WhatsApp PDF dabavo.'] },
  { k: 'serial', t: 'Serial scan', s: ['Scan nu button dabavo ane camera serial par rakho.', 'Scan na thay to serial hath thi lakho (CAPITAL ma j thashe).', 'Moto dekhaya serial barabar chhe ke nahi akshar-akshar check karo.', 'Serial stock ma na hoy to pan vechan na atkavo. "Purchase Pending" jate banshe.'] },
  { k: 'purchase', t: 'Purchase entry', s: ['Purchase ma vendor nu bill select karo ke mail na bill ma thi kholo.', 'Upar bill dekhashe. Vastu, jaththo, bhav, serial bill sathe match karo.', 'Serial ni ginti jaththa jetli j hovi joiye.', '"Serial bill sathe match karya" ma tick karo ane Save dabavo.'] },
  { k: 'service', t: 'Service job', s: ['Service ma navo job banavo. Customer, device, kharabi lakho.', 'Kaam thay tyare status Processing → Ready karo.', 'Customer ne bill aapo tyare Delivered karo.'] },
  { k: 'print', t: 'Print / Sticker', s: ['Print Stickers ma vastu pasand karo.', 'Printer "LP46" pasand karo ane Print dabavo.', 'Print na nikle to printer chalu chhe ke jovo ane fari print karo.'] },
  { k: 'cash', t: 'Udhar / Cash entry', s: ['Cash Book ma navi entry karo.', 'Udhar hoy to customer pasand karo ane baki rakam lakho.', 'Bhul thay to delete nathi karvu, Admin ne kaho.'] },
  { k: 'all', t: 'Kai samjay nahi to', s: ['Niche "Problem nondho" ma lakho ane photo mukvo.', 'Tame biju kaam chalu rakho, Yogesh bhai ne problem dekhashe.'] }
];

function curScreen() { return LT(S.route) || S.route; }

function Guide() {
  const first = GUIDES.find(g => g.k === S.route);
  const list = first ? [first].concat(GUIDES.filter(g => g !== first)) : GUIDES;
  return <Stack gap={1.5}>
    {first && <Alert severity="info" sx={{ fontSize: 16 }}>Aa screen mate guide upar chhe.</Alert>}
    {list.map(g => <Paper key={g.k} variant="outlined" sx={{ p: 1.5 }}>
      <Typography fontWeight={800} sx={{ fontSize: 18, mb: .5 }}>{g.t}</Typography>
      <ol style={{ margin: 0, paddingLeft: 22, fontSize: 17, lineHeight: 1.7 }}>{g.s.map((x, i) => <li key={i}>{x}</li>)}</ol>
    </Paper>)}
  </Stack>;
}

function ProblemForm({ onDone }) {
  const [kind, setKind] = useState(KINDS[0]), [text, setText] = useState(''), [ph, setPh] = useState(null), [mine, setMine] = useState([]);
  const load = () => api('prb.mine', {}, { loader: false }).then(r => setMine(r.rows || []), () => { });
  useEffect(() => { load(); }, []);
  const pick = async e => { const f = e.target.files && e.target.files[0]; if (!f) return; try { setPh(await shrinkImage(f, 1400, 0.7)); } catch (x) { toast(x.message, 'bad'); } };
  const send = () => work(async () => {
    if (text.trim().length < 3) return toast('Problem lakho.', 'bad');
    const r = await api('prb.add', { screen: curScreen(), kind, text: text.trim(), b64: ph ? String(ph).split(',')[1] : '' });
    toast(r.repeat > 1 ? `Nondhai gayu. Aa problem aa mahine ${r.repeat} var aavi chhe.` : 'Nondhai gayu. Tame biju kaam chalu rakho.', 'ok');
    setText(''); setPh(null); load(); if (onDone) onDone();
  });
  return <Stack gap={1.5}>
    <Alert severity="info" sx={{ fontSize: 16 }}>Screen: <b>{curScreen()}</b>. Tame biju kaam chalu rakho, Yogesh bhai ne problem dekhashe.</Alert>
    <TextField select label="Kai vastu ni problem?" value={kind} onChange={e => setKind(e.target.value)}>{KINDS.map(k => <MenuItem key={k} value={k}>{k}</MenuItem>)}</TextField>
    <TextField multiline minRows={4} label="Shu karva gaya, shu thayu?" value={text} onChange={e => setText(e.target.value)} InputProps={{ sx: { fontSize: 18 } }} />
    <Stack direction="row" gap={1} alignItems="center"><Button variant="outlined" component="label">📷 Photo / Screenshot<input hidden type="file" accept="image/*" onChange={pick} /></Button>{ph && <img src={ph} alt="" style={{ height: 70, borderRadius: 6 }} />}</Stack>
    <Button variant="contained" size="large" onClick={send} sx={{ fontSize: 18, py: 1.4 }}>Problem nondho</Button>
    {mine.length > 0 && <><Typography fontWeight={800}>Tamari chhelli problem</Typography>{mine.slice(0, 8).map(m => <Paper key={m.id} variant="outlined" sx={{ p: 1 }}><Chip size="small" color={m.status === 'Fixed' ? 'success' : m.status === 'Seen' ? 'warning' : 'default'} label={m.status} /> <small>{m.date} · {m.kind}</small><div>{m.text}</div>{m.note && <div style={{ color: '#047857' }}>Jawab: {m.note}</div>}</Paper>)}</>}
  </Stack>;
}

function FuncForm() {
  const [what, setWhat] = useState(''), [why, setWhy] = useState(''), [fq, setFq] = useState('');
  const send = () => work(async () => {
    if (what.trim().length < 3) return toast('Shu joiye che te lakho.', 'bad');
    await api('frq.add', { what: what.trim(), why: why.trim(), freq: fq.trim() });
    toast('Mang nondhai gai. Yogesh bhai priority nakki karshe.', 'ok'); setWhat(''); setWhy(''); setFq('');
  });
  return <Stack gap={1.5}>
    <TextField multiline minRows={3} label="Shu joiye che?" value={what} onChange={e => setWhat(e.target.value)} InputProps={{ sx: { fontSize: 18 } }} />
    <TextField multiline minRows={2} label="Kem joiye che?" value={why} onChange={e => setWhy(e.target.value)} />
    <TextField label="Roj ketli var kaam pade che?" value={fq} onChange={e => setFq(e.target.value)} />
    <Button variant="contained" size="large" onClick={send} sx={{ fontSize: 18, py: 1.4 }}>Mang nondho</Button>
  </Stack>;
}

function MadadBody({ close }) {
  const [tab, setTab] = useState(0);
  return <Box>
    <Tabs value={tab} onChange={(e, v) => setTab(v)} variant="fullWidth" sx={{ mb: 2 }}><Tab label="📖 Guide" /><Tab label="⚠ Problem" /><Tab label="➕ Function joiye" /></Tabs>
    {tab === 0 && <Guide />}{tab === 1 && <ProblemForm />}{tab === 2 && <FuncForm />}
  </Box>;
}
export function openMadad() { openDialog('Madad / Problem Che', close => <MadadBody close={close} />, { maxWidth: 'sm', actions: close => <Button onClick={close}>Close</Button> }); }

export function MadadFab({ wide }) {
  if (!madadVisible()) return null;
  return <Fab variant="extended" color="warning" title="Madad" onClick={openMadad} sx={{ position: 'fixed', right: 86, bottom: wide ? 18 : 74, fontWeight: 800 }}>❓ Madad</Fab>;
}

/* ---------- Admin page: Problem Inbox + function requests + prompt for Claude ---------- */
const PRIO = ['New', 'High', 'Medium', 'Low', 'Later'];
const RULES = `DATA SAFETY: pehla full backup lo ane mane confirm karo. Juno data delete/overwrite/duplicate karvo nahi. Pehla ane pachhi record count sarkhavo. Mara approval vagar kai live karvu nahi. Test entry "TEST" lakhi ne karo. Pehla fakt plan + data par asar apo, hu "ha, chalu karo" kahu pachhi j code ma ferfar karo. Junu kaam bagde evu function nahi. Bhasha: saral Roman Gujarati.`;
export default function Problems() {
  const [tab, setTab] = useState(0), [pr, setPr] = useState([]), [rq, setRq] = useState([]);
  const load = () => { api('prb.list', {}, { loader: false }).then(r => setPr(r.rows || []), () => { }); api('frq.list', {}, { loader: false }).then(r => setRq(r.rows || []), () => { }); };
  useEffect(load, []);
  const st = (id, status) => work(async () => { await api('prb.status', { id, status }); load(); });
  const note = async id => { const n = window.prompt('Staff ne jawab / note (te dekhashe):'); if (n === null) return; await work(async () => { await api('prb.status', { id, status: 'Seen', note: n }); load(); }); };
  const set = (id, o) => work(async () => { await api('frq.set', Object.assign({ id }, o)); load(); });
  const prompt = () => {
    const pick = rq.filter(r => (r.priority === 'High' || r.priority === 'Medium') && r.status !== 'Done' && r.status !== 'No');
    const txt = `Hu Yogesh, C Computer. Maru ERP: https://ccomputersalesservice-ship-it.github.io/c-computer-erp/\n\nNIYAM:\n${RULES}\n\nNAVA FUNCTION JOIYE CHE (priority pramane):\n` + (pick.length ? pick.map((r, i) => `${i + 1}. [${r.priority}] ${r.what}${r.why ? ' — kem: ' + r.why : ''}${r.freq ? ' — roj: ' + r.freq : ''} (mangyu: ${r.user}, ${r.date})`).join('\n') : '(haju koi High/Medium mang nathi)') + '\n\nPehla plan + backup report apo.';
    navigator.clipboard.writeText(txt).then(() => toast('Prompt copy thayo. Claude ma paste karo.', 'ok'), () => openDialog('Claude mate prompt', () => <TextField multiline fullWidth minRows={12} defaultValue={txt} />, { maxWidth: 'md', actions: c => <Button onClick={c}>Close</Button> }));
  };
  return <Box>
    <PageHead title="Problem Inbox / Function joiye" />
    <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 2 }}><Tab label={`Problem (${pr.filter(p => p.status === 'Open').length} navi)`} /><Tab label={`Function joiye (${rq.filter(r => r.status === 'New').length} navi)`} /></Tabs>
    {tab === 0 && <Stack gap={1}>{!pr.length && <Alert severity="success">Haju koi problem nathi.</Alert>}{pr.map(p => <Paper key={p.id} variant="outlined" sx={{ p: 1.5, borderColor: p.status === 'Open' ? '#f59e0b' : undefined }}>
      <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap"><Chip size="small" color={p.status === 'Fixed' ? 'success' : p.status === 'Seen' ? 'warning' : 'error'} label={p.status} /><b>{p.kind}</b><small>{p.screen} · {p.user} · {p.date}</small>{p.monthCount > 1 && <Chip size="small" color="error" variant="outlined" label={`Aa mahine ${p.monthCount} var`} />}</Stack>
      <div style={{ margin: '6px 0' }}>{p.text}</div>{p.photo && <a href={p.photo} target="_blank" rel="noreferrer">📷 Photo jovo</a>}{p.note && <div style={{ color: '#047857' }}>Note: {p.note}</div>}
      <Stack direction="row" gap={1} sx={{ mt: 1 }}><Button size="small" onClick={() => st(p.id, 'Seen')}>Joyu</Button><Button size="small" color="success" onClick={() => st(p.id, 'Fixed')}>Ukel thayo</Button><Button size="small" onClick={() => note(p.id)}>Jawab lakho</Button></Stack></Paper>)}</Stack>}
    {tab === 1 && <Stack gap={1}><Button variant="contained" onClick={prompt}>📋 Claude mate prompt banavo (High + Medium)</Button>{!rq.length && <Alert severity="info">Haju koi mang nathi.</Alert>}{rq.map(r => <Paper key={r.id} variant="outlined" sx={{ p: 1.5 }}>
      <b>{r.what}</b><div style={{ color: '#475569' }}>{r.why}{r.freq ? ' · roj: ' + r.freq : ''}</div><small>{r.user} · {r.date}</small>
      <Stack direction="row" gap={1} sx={{ mt: 1 }} flexWrap="wrap"><TextField select size="small" label="Priority" value={r.priority} onChange={e => set(r.id, { priority: e.target.value })} sx={{ minWidth: 120 }}>{PRIO.map(x => <MenuItem key={x} value={x}>{x}</MenuItem>)}</TextField><TextField select size="small" label="Status" value={r.status} onChange={e => set(r.id, { status: e.target.value })} sx={{ minWidth: 120 }}>{['New', 'Planned', 'Done', 'No'].map(x => <MenuItem key={x} value={x}>{x}</MenuItem>)}</TextField></Stack></Paper>)}</Stack>}
  </Box>;
}
