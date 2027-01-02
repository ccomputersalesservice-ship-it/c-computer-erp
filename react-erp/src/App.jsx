import OfflineBar from './lib/offbar.jsx';
import { startJobWatch } from './lib/jobwatch.js';
import DayAlert from './lib/dayalert.jsx';
import BillPopup, { billNewCount } from './lib/billpopup.jsx';
import React, { Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  AppBar, Avatar, Box, BottomNavigation, BottomNavigationAction, Button, ClickAwayListener, Drawer, IconButton, InputAdornment, List, ListItemButton,
  ListItemIcon, ListItemText, ListSubheader, Paper, Popper, Stack, TextField, ToggleButton, ToggleButtonGroup, Toolbar, Typography, useMediaQuery, Fab, Alert, Checkbox, FormControlLabel, Link, CircularProgress, LinearProgress
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import SearchIcon from '@mui/icons-material/Search';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import LockIcon from '@mui/icons-material/LockOutlined';
import LogoutIcon from '@mui/icons-material/Logout';
import PersonIcon from '@mui/icons-material/PersonOutline';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import { S, store, api, ui, toast, busy, swrClear, APIC, isAdmin, isAcct, LI, LT, LANGS, LOGO, ASSET_BASE, greetWord, debounce, work, CRM_URL, remote, lastWriteAt, offInit } from './lib/core.js';
import { OFF } from './lib/offline.js';
import { pkCan, pkMine, pkWord, pkStart, pkAdd, pkChal, pkLogin, pkDrop, pkForget, isPhone } from './lib/passkey.js';
import { UiHost, openDialog, Loading } from './lib/ui.jsx';
import { serSrc, SerSrc } from './lib/sersrc.jsx';
import { supaOn } from './lib/supa.js';
import { NotifBell } from './pages/WorkTasks.jsx';
import { homeRoute, navStore, navItems, userMenus, go, back, setCrmBlocked, ROUTE_KEYS } from './lib/nav.js';
import { NAV_ICON } from './lib/icons.jsx';
import { PAGES } from './pages/index.js';
import { openProduct } from './pages/Products.jsx';
import { openCustomer } from './pages/Customers.jsx';
import { openOrder } from './pages/Sales.jsx';
import { openItem } from './pages/Serial.jsx';
import { openAssistant } from './pages/Assistant.jsx';
import { MadadFab } from './pages/Madad.jsx';
import { BrChip } from './pages/BuildRec.jsx';

const LGT = {
  en: { sub: 'Login to access your business dashboard.', id: 'Login ID / Username', pin: 'PIN / Password', rem: 'Remember Me', fg: 'Forgot Password?', go: 'Login', fgm: 'To reset your PIN, ask the Admin (Yogesh). Admin can set a new PIN in Users & Roles.' },
  gu: { sub: 'તમારા બિઝનેસ ડેશબોર્ડ માટે લોગિન કરો.', id: 'લોગિન ID / યુઝરનેમ', pin: 'PIN / પાસવર્ડ', rem: 'મને યાદ રાખો', fg: 'પાસવર્ડ ભૂલી ગયા?', go: 'લોગિન', fgm: 'PIN બદલવા માટે એડમિન (યોગેશ) ને કહો. એડમિન Users & Roles માં નવો PIN મૂકી શકે છે.' },
  hi: { sub: 'अपने बिज़नेस डैशबोर्ड के लिए लॉगिन करें।', id: 'लॉगिन ID / यूज़रनेम', pin: 'PIN / पासवर्ड', rem: 'मुझे याद रखें', fg: 'पासवर्ड भूल गए?', go: 'लॉगिन', fgm: 'PIN बदलने के लिए एडमिन (योगेश) से कहें। एडमिन Users & Roles में नया PIN सेट कर सकते हैं।' }
};
const LBG = ['login1.jpg?v=1', 'login2.jpg?v=1', 'login3.jpg?v=1', 'login4.jpg?v=1', 'login5.jpg?v=1'].map(x => ASSET_BASE + x);

/* ---------------- login ---------------- */
function Login({ msg, onIn }) {
  const [ll, setLl] = useState(store.lget('lgl') || (S.lang === 'gu' ? 'gu' : 'en'));
  const T = LGT[ll] || LGT.en, remId = store.lget('rem_id') || '';
  const [step, setStep] = useState(null), [code, setCode] = useState(''), [capKey, setCapKey] = useState(''), capBox = useRef(null), capTok = useRef(''), capId = useRef(null);
  const [id, setId] = useState(remId), [pin, setPin] = useState(''), [show, setShow] = useState(false), [rem, setRem] = useState(!!remId), [bg, setBg] = useState(0), [wait, setWait] = useState(false);
  const bgs = window.innerWidth <= 820 ? [LBG[0]] : LBG;
  useEffect(() => { if (bgs.length < 2) return; const t = setInterval(() => { if (!document.hidden) setBg(i => (i + 1) % bgs.length); }, 5000); return () => clearInterval(t); }, []);
  useEffect(() => { remote.run(null, 'sec.cfg', {}).then(r => { if (r && r.ok && r.data.cap) setCapKey(r.data.cap); }, () => { }); }, []);
  useEffect(() => {
    if (!capKey || step) return;
    const draw = () => { if (capBox.current && window.grecaptcha && window.grecaptcha.render && capId.current === null) { capBox.current.innerHTML = ''; capId.current = window.grecaptcha.render(capBox.current, { sitekey: capKey, callback: t => { capTok.current = t; }, 'expired-callback': () => { capTok.current = ''; } }); } };
    if (window.grecaptcha && window.grecaptcha.render) draw(); else { window.__ccCap = () => draw(); const sc = document.createElement('script'); sc.src = 'https://www.google.com/recaptcha/api.js?onload=__ccCap&render=explicit'; sc.async = true; document.head.appendChild(sc); }
  }, [capKey, step]);
  const enter = d => { S.token = d.token; S.user = d.user; store.lset('uname', d.user.name || d.user.loginId || ''); store.set('tok', S.token); store.lset('tok2', JSON.stringify({ t: S.token, at: Date.now(), seen: Date.now() })); onIn(); };
  const [face, setFace] = useState(false);
  useEffect(() => { if (pkMine().length) pkCan().then(ok => { if (ok) { setFace(true); pkChal().catch(() => { }); } }); }, []);
  const faceIn = async () => {
    if (wait) return;
    try {
      const a = await pkLogin(); setWait(true); const r = await a.send();
      if (!r || !r.ok) { if (r && /band chhe\. PIN/.test(r.error || '')) { pkDrop(a.id); setFace(pkMine().length > 0); } throw new Error((r && r.error) || 'Login na thayu. PIN thi karo.'); }
      enter(r.data);
    } catch (e) { toast(/fetch|network/i.test(e.message || '') ? 'Net nathi chaltu. Internet joi ne fari karo.' : e.message, 'bad'); } finally { setWait(false); }
  };
  const submit = async e => {
    e.preventDefault(); if (wait) return; setWait(true);
    try {
      const once = () => fetchLogin(id, pin, step ? code : '', capTok.current), again = ms => new Promise(z => setTimeout(z, ms)).then(once);
      const r = await (step || capTok.current ? once() : once().catch(() => again(1500)).catch(() => again(4000)));   // broken connection: try login again by itself
      if (r && r.ok && r.data && r.data.need2fa) { setStep(r.data); setCode(''); return; }
      if (!r || !r.ok) { if (!step) setPin(''); setCode(''); capId.current = null; capTok.current = ''; toast((r && r.error) || 'Login failed', 'bad'); return; }
      store.lset('rem_id', rem ? id.trim() : '');
      enter(r.data);
    } catch (er) { toast('Net nathi chaltu. Internet joi ne fari Login karo.', 'bad'); }
    finally { setWait(false); }
  };
  if (wait) return <Splash name={id || remId} text="Login thai rahyu che… Please wait" />;
  return <Box sx={{ minHeight: '100vh', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: { xs: 'center', md: 'flex-end' }, p: { xs: 2, md: 8 }, overflow: 'hidden' }}>
    {bgs.map((b, i) => <Box key={b} sx={{ position: 'absolute', inset: 0, backgroundImage: `url(${b})`, backgroundSize: 'cover', backgroundPosition: 'center', opacity: i === bg ? 1 : 0, transition: 'opacity 1.2s' }} />)}
    <Box sx={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg,rgba(0,0,0,.25),rgba(0,0,0,.05))' }} />
    <Paper component="form" onSubmit={submit} elevation={12} sx={{ position: 'relative', width: '100%', maxWidth: 400, p: 4, borderRadius: 5, bgcolor: 'rgba(255,255,255,.92)', backdropFilter: 'blur(8px)' }}>
      <Box sx={{ textAlign: 'center' }}><img src={LOGO} alt="C COMPUTER" style={{ height: 64 }} /></Box>
      <Typography align="center" sx={{ mt: 1 }}><Box component="span" sx={{ bgcolor: 'primary.main', color: '#fff', px: 1.5, py: .3, borderRadius: 9, fontSize: 11, fontWeight: 800, letterSpacing: 1 }}>ERP LOGIN</Box></Typography>
      <Typography variant="h5" align="center" fontWeight={900} sx={{ mt: 1 }}>Welcome Back!</Typography>
      <Typography variant="body2" align="center" color="text.secondary" sx={{ mb: 2 }}>{T.sub}</Typography>
      {msg && <Alert severity="warning" sx={{ mb: 1 }}>{msg}</Alert>}
      {face && !step && <><Button fullWidth type="button" size="large" variant="contained" color="success" onClick={faceIn} sx={{ py: 1.6, borderRadius: 9, fontWeight: 800, fontSize: 17 }}>🔓 {pkWord()} thi login</Button><Typography variant="caption" display="block" align="center" color="text.secondary" sx={{ my: 1 }}>{pkMine().map(x => x.name).join(', ')} · athva PIN thi login karo</Typography></>}
      <TextField fullWidth required margin="dense" placeholder={T.id} value={id} onChange={e => setId(e.target.value)} autoComplete="username" autoFocus={!pkMine().length} InputProps={{ startAdornment: <InputAdornment position="start"><PersonIcon /></InputAdornment> }} />
      <TextField fullWidth required margin="dense" placeholder={T.pin} value={pin} onChange={e => setPin(e.target.value)} type={show ? 'text' : 'password'} autoComplete="current-password" inputProps={{ inputMode: 'numeric', maxLength: 8 }}
        InputProps={{ startAdornment: <InputAdornment position="start"><LockIcon /></InputAdornment>, endAdornment: <IconButton onClick={() => setShow(!show)} aria-label="Show / hide PIN">{show ? <VisibilityOffIcon /> : <VisibilityIcon />}</IconButton> }} />
      {capKey && !step && <Box ref={capBox} sx={{ my: 1, display: 'flex', justifyContent: 'center' }} />}
      {step && <Box sx={{ mt: 1, p: 1.5, borderRadius: 2, bgcolor: '#eef2fb' }}>
        {step.need2fa === 'setup' ? <>
          <Typography fontWeight={800} sx={{ fontSize: 14 }}>Suraksha mate Google Authenticator setup (ek var)</Typography>
          <Typography variant="body2" sx={{ mt: .5 }}>1. Phone ma <b>Google Authenticator</b> app kholo → <b>+</b> → <b>Enter a setup key</b>.<br />2. Account: C COMPUTER · Key niche ni lakho (time based):</Typography>
          <Typography sx={{ fontFamily: 'monospace', fontSize: 20, fontWeight: 900, letterSpacing: 2, my: .8, wordBreak: 'break-all', userSelect: 'all' }}>{String(step.secret).replace(/(.{4})/g, '$1 ').trim()}</Typography>
          <Typography variant="body2"><Link href={step.uri}>Phone par 1 tap ma Authenticator ma umero</Link><br />3. App je 6 ank no code batave te niche lakho.</Typography>
        </> : <Typography fontWeight={800} sx={{ fontSize: 14 }}>Google Authenticator no 6 ank no code lakho</Typography>}
        <TextField fullWidth required margin="dense" autoFocus placeholder="6 ank no code" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputProps={{ inputMode: 'numeric', maxLength: 6, autoComplete: 'one-time-code' }} />
        <Link component="button" type="button" variant="body2" onClick={() => { setStep(null); setCode(''); setPin(''); capId.current = null; }}>← Pachha</Link>
      </Box>}
      <Stack direction="row" justifyContent="space-between" alignItems="center"><FormControlLabel control={<Checkbox checked={rem} onChange={e => setRem(e.target.checked)} size="small" />} label={<Typography variant="body2">{T.rem}</Typography>} />
        <Link component="button" type="button" variant="body2" onClick={() => openDialog('Forgot Password?', () => <Typography>{T.fgm}</Typography>, { maxWidth: 'xs' })}>{T.fg}</Link></Stack>
      <Button fullWidth type="submit" size="large" variant="contained" disabled={wait} endIcon={wait ? <CircularProgress size={18} color="inherit" /> : <ArrowForwardIcon />} sx={{ mt: 1, py: 1.4, borderRadius: 9, fontWeight: 800 }}>{wait ? 'Please wait…' : T.go}</Button>
      <ToggleButtonGroup exclusive size="small" value={ll} onChange={(e, v) => { if (!v) return; store.lset('lgl', v); if (v !== 'hi') { S.lang = v; store.lset('lang', v); } setLl(v); }} sx={{ mt: 2, display: 'flex', justifyContent: 'center' }}>
        <ToggleButton value="en">EN</ToggleButton><ToggleButton value="gu">ગુજરાતી</ToggleButton><ToggleButton value="hi">हिंदी</ToggleButton></ToggleButtonGroup>
      <Typography variant="caption" display="block" align="center" color="text.secondary" sx={{ mt: 2 }}>Sales | Service | Accessories<br />Katargam, Surat</Typography>
    </Paper>
  </Box>;
}
const devId = () => { let d = store.lget('dev'); if (!d) { d = Math.random().toString(36).slice(2) + Date.now().toString(36); store.lset('dev', d); } return d; };
function fetchLogin(loginId, pin, code, cap) { return remote.run(null, 'login', { loginId, pin, code: code || undefined, cap: cap || undefined, dev: devId() }); }

/* ---------------- splash ---------------- */
function Splash({ name, text }) {
  const f = String(name || store.lget('uname') || '').trim().split(/\s+/)[0].toUpperCase();
  return <Box sx={{ position: 'fixed', inset: 0, background: 'linear-gradient(160deg,#ffffff,#ecfdf5)', zIndex: 5000, display: 'grid', placeItems: 'center', textAlign: 'center', p: 3 }}>
    <Box sx={{ width: 'min(320px,80vw)' }}>
      <img src={LOGO} alt="C COMPUTER" style={{ height: 84, maxWidth: '100%' }} />
      {f ? <Typography variant="h5" fontWeight={900} sx={{ mt: 2 }}>{greetWord()}, {f}!</Typography> : null}
      <LinearProgress sx={{ mt: 3, height: 6, borderRadius: 9 }} />
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>{text || 'Loading your data… Please wait'}</Typography>
    </Box>
  </Box>;
}

/* ---------------- global search ---------------- */
/* 30 Dec (owner): the server search is closed to the accounts login (Mansi) on the live server, so search there gave nothing.
   When the server search fails, search here with calls every login may use: product list, serial scan and customer search. */
let GS_PROD = null, GS_AT = 0;
async function gsProducts() { if (GS_PROD && Date.now() - GS_AT < 5 * 60000) return GS_PROD; const r = await api('prod.all', {}, { loader: false }); GS_PROD = (r && r.rows) || (Array.isArray(r) ? r : []); GS_AT = Date.now(); return GS_PROD; }
async function gsFallback(v) {
  const out = { products: [], customers: [], orders: [], items: [], local: true }, words = v.toLowerCase().split(/\s+/).filter(Boolean);
  const [pl, sc, cs] = await Promise.all([gsProducts().catch(() => []), api('scan', { code: v }, { loader: false }).catch(() => null), api('cust.search', { q: v }, { loader: false }).catch(() => null)]);
  if (sc && sc.kind === 'ITEM' && sc.item) out.items.push({ id: sc.item.itemId, name: sc.item.serial || sc.item.itemId, sub: (sc.item.productName || '') + ' · ' + (sc.item.status || '') });
  if (sc && sc.kind === 'PRODUCT' && sc.product) out.products.push({ id: sc.product.ProductID, name: sc.product.Name, sub: (sc.product.Category || '') + ' · Stock ' + ((sc.product.stock || {}).available || 0) });
  (pl || []).forEach(x => { if (out.products.length >= 8 || out.products.some(y => y.id === x.ProductID)) return; const h = [x.Name, x.Model, x.Brand, x.SKU, x.Category, x.ProductID, x.Barcode].join(' ').toLowerCase(); if (words.every(w => h.includes(w))) out.products.push({ id: x.ProductID, name: x.Name, sub: (x.Category || '') + ' · Stock ' + ((x.stock || {}).available || 0) }); });
  const cl = Array.isArray(cs) ? cs : (cs && cs.rows) || []; cl.slice(0, 5).forEach(c => out.customers.push({ id: c.id, name: c.name, sub: c.mobile || '' }));
  return out;
}
function GlobalSearch() {
  const [q, setQ] = useState(''), [r, setR] = useState(null), anchor = useRef(null), last = useRef('');
  const run = useRef(debounce(async v => {
    if (v.length < 2) { setR(null); return; }
    try {
      const pq = v.replace(/^\s*(bill|purchase)\s*(no\.?|number)?\s*/i, '').trim();
      const [x, b, pu] = await Promise.all([api('search', { q: v }, { loader: false }).catch(() => gsFallback(v)), v.length >= 3 ? api('brec.find', { q: v }, { loader: false }).catch(() => []) : Promise.resolve([]), (pq.length >= 3 && (isAdmin() || isAcct())) ? api('pur.list', { q: pq, size: 8 }, { loader: false }).catch(() => null) : Promise.resolve(null)]);
      /* 30 Dec (owner): serial typed -> show where it came from; not in ERP -> say so and show serials that start the same way */
      const serLike = v.length >= 6 && /\d/.test(v) && !/\s/.test(v);
      let src = null, near = [];
      if (serLike) {
        src = await serSrc(v).catch(() => null);
        if (!src && !(x.items || []).length && !(Array.isArray(b) && b.length)) { const pre = v.slice(0, Math.max(8, v.length - 4)); const y = x.local ? null : await api('search', { q: pre }, { loader: false }).catch(() => null); near = ((y && y.items) || []).filter(i => String(i.name).toUpperCase() !== v.toUpperCase()); }
      }
      x.src = src; x.notSer = serLike && !src && !(x.items || []).length && !(Array.isArray(b) && b.length) ? v : ''; x.near = near;
      if (last.current === v) setR({ ...x, purs: pu && pu.rows ? pu.rows.map(y => ({ id: y.purchaseId, name: (y.vendor || '') + ' · Bill ' + (y.billNo || '—'), sub: y.purchaseId + ' · ' + String(y.date || '').slice(0, 10) + ' · ' + y.status })) : [], brec: Array.isArray(b) ? b.map(y => ({ id: y.recId, name: y.serial + ' · ' + y.part + (y.brand ? ' ' + y.brand : ''), sub: y.recId + ' · ' + (y.customer || '') + (y.mobile ? ' · ' + y.mobile : '') })) : [] });
    } catch (e) { setR(null); }
  }, 250)).current;
  const close = () => { setQ(''); setR(null); };
  const grp = (t, arr, fn) => arr && arr.length ? [<ListSubheader key={t}>{t}</ListSubheader>].concat(arr.map(x => <ListItemButton key={t + x.id} onClick={() => { close(); fn(x.id); }}><ListItemText primary={x.name} secondary={x.sub} /></ListItemButton>)) : [];
  return <ClickAwayListener onClickAway={() => setR(null)}><Box ref={anchor} sx={{ flex: 1, maxWidth: 520 }}>
    <TextField size="small" fullWidth value={q} placeholder={LT('search')} autoComplete="off" sx={{ bgcolor: '#fff', borderRadius: 1 }}
      InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }}
      onChange={e => { const v = e.target.value; setQ(v); last.current = v.trim(); run(v.trim()); }} onKeyDown={async e => {
        if (e.key === 'Escape') return close();
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const v = q.trim(); if (v.length < 4) return;
        const x = await api('search', { q: v }, { loader: false }).catch(() => gsFallback(v)).catch(() => null); if (!x) return;
        const items = x.items || [], exact = items.find(i => String(i.name).toLowerCase() === v.toLowerCase() || String(i.id).toLowerCase() === v.toLowerCase());
        const hit = exact || (items.length === 1 && !(x.products || []).length ? items[0] : null);
        if (hit) { close(); last.current = ''; go('serial'); openItem(hit.id); }
      }} />
    <Popper open={!!r} anchorEl={anchor.current} placement="bottom-start" style={{ zIndex: 1500, width: anchor.current ? anchor.current.offsetWidth : 320 }}>
      <Paper elevation={8} sx={{ maxHeight: 420, overflow: 'auto' }}><List dense>
        {r && [].concat(grp(LT('products'), r.products, id => { go('products'); openProduct(id); }), grp(LT('customers'), r.customers, id => { go('customers'); openCustomer(id); }), grp(LT('orders'), r.orders, id => { go('sales'); openOrder(id); }), grp('Purchase Bill', r.purs, id => { go('purchase'); import('./pages/Purchase.jsx').then(m => m.openPurchase(id)); }), grp('Serial / Item', r.items, id => { go('serial'); openItem(id); }), grp('Build Record (serial not in stock)', r.brec, id => { go('brec'); import('./pages/BuildRec.jsx').then(m => m.openBrec(id)); }))}
        {r && r.src && <Box sx={{ px: 1, pt: 1 }}><SerSrc s={r.src} /></Box>}
        {r && r.notSer && <Box sx={{ px: 1, pt: 1 }}><Alert severity="warning"><b>{r.notSer}</b> aa serial ERP ma nathi.{(r.near || []).length ? ' Najik na serial niche chhe, kadach ochho / khoto lakhayo hoy.' : ''}</Alert></Box>}
        {r && r.notSer && grp('Najik na serial', r.near, id => { go('serial'); openItem(id); })}
        {r && !r.notSer && !(r.products.length + r.customers.length + r.orders.length + r.items.length + (r.brec || []).length + (r.purs || []).length) && <Box sx={{ px: 1, py: 1 }}><Alert severity="warning"><b>{q.trim()}</b>: aa naam / serial no product ERP ma nathi, etle stock ma nathi.</Alert></Box>}
      </List></Paper>
    </Popper>
  </Box></ClickAwayListener>;
}

/* ---------------- user menu: change PIN, logout ---------------- */
function PinForm({ close }) {
  const [a, setA] = useState(''), [b, setB] = useState(''), [c, setC] = useState('');
  return <Stack gap={1.5} sx={{ pt: 1 }}>
    <TextField label="Current PIN" type="password" value={a} onChange={e => setA(e.target.value)} inputProps={{ inputMode: 'numeric', maxLength: 8 }} />
    <TextField label="New PIN (4-8 digits)" type="password" value={b} onChange={e => setB(e.target.value)} inputProps={{ inputMode: 'numeric', maxLength: 8 }} />
    <TextField label="Repeat new PIN" type="password" value={c} onChange={e => setC(e.target.value)} inputProps={{ inputMode: 'numeric', maxLength: 8 }} />
    <Button variant="contained" onClick={() => work(async () => { if (b !== c) throw new Error('New PIN and repeat PIN are not the same'); await api('changePin', { oldPin: a, newPin: b }); toast('PIN changed', 'ok'); close(); })}>{LT('save')}</Button>
  </Stack>;
}
function FaceForm({ close }) {
  const on = pkMine().some(x => x.uid === S.user.id), [s, setS] = useState(null), [can, setCan] = useState(null);
  useEffect(() => { pkCan().then(ok => { setCan(ok); if (ok && !on) pkStart().then(setS, e => toast(e.message, 'bad')); }); }, []);
  if (can === null) return <Typography>Tapasu chhu…</Typography>;
  if (!can) return <Alert severity="warning">Aa phone / PC ma {pkWord()} chalu nathi. Pehla phone ni Settings ma Face ID / Fingerprint chalu karo, pachhi ahi aavo.</Alert>;
  return <Stack gap={1.5}>
    <Typography>{on ? <>✅ Aa phone ma <b>{pkWord()}</b> login chalu chhe.</> : <>Ek vaar chalu karo, pachhi PIN lakhva ni jarur nahi. Login page par button dabavo ane <b>{pkWord()}</b> thi khuli jase.</>}</Typography>
    {!on && !isPhone() && <Alert severity="warning">Aa PC biju koi pan vaparta hoy to chalu na karo. Je aa PC kholi shake te tamara naam thi login kari shakse.</Alert>}
    {!on && <Button size="large" variant="contained" color="success" disabled={!s} onClick={async () => { try { await pkAdd(s); toast('✅ ' + pkWord() + ' login chalu thayu', 'ok'); close(); } catch (e) { toast(e.message, 'bad'); setS(null); pkStart().then(setS, () => { }); } }}>{s ? '🔓 ' + pkWord() + ' chalu karo' : 'Taiyar thay chhe…'}</Button>}
    {on && <Button variant="outlined" color="error" onClick={() => work(async () => { await api('pk.del', {}); pkForget(S.user.id); toast('Tamara badha phone mathi band thayu', 'ok'); close(); })}>Badha phone mathi band karo</Button>}
  </Stack>;
}
const openFace = () => openDialog('🔓 ' + pkWord() + ' thi login', close => <FaceForm close={close} />, { maxWidth: 'xs' });
/* phones only, once per user: offer it after a PIN login */
function offerFace() {
  const k = 'ccPkNo_' + (S.user && S.user.id); if (!S.user || !isPhone() || store.lget(k) || pkMine().some(x => x.uid === S.user.id)) return;
  pkCan().then(ok => { if (!ok || !S.user) return; store.lset(k, '1'); openFace(); });
}
function userMenu(logout) {
  const d = openDialog(S.user.name || S.user.loginId, () => <Stack gap={2}><Button fullWidth variant="contained" color="success" size="large" onClick={() => { d.close(); openFace(); }}>🔓 {pkWord()} thi login</Button><Stack direction="row" gap={2}>
    <Button fullWidth variant="outlined" size="large" startIcon={<LockIcon />} onClick={() => { d.close(); openDialog(LI('changepin'), close => <PinForm close={close} />, { maxWidth: 'xs' }); }}>{LI('changepin')}</Button>
    <Button fullWidth variant="outlined" color="error" size="large" startIcon={<LogoutIcon />} onClick={() => { d.close(); logout(false); }}>{LI('logout')}</Button>
  </Stack></Stack>, { maxWidth: 'xs' });
}
function moreSheet() {
  const d = openDialog(LT('more'), () => <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 1 }}>
    {navItems().filter(k => !['dash', 'products', 'stock'].includes(k)).map(k => { const I = NAV_ICON[k]; return <Button key={k} variant="outlined" sx={{ flexDirection: 'column', py: 1.5, gap: .5, textTransform: 'none' }} onClick={() => { d.close(); go(k); }}>{I && <I />}<Typography variant="caption" fontWeight={700}>{LI(k)}</Typography></Button>; })}
  </Box>, { maxWidth: 'sm' });
}

/* 30 Dec: red count of new Gmail bills on the Purchase menu (Admin) */
function BillBadge() {
  const [n, setN] = useState(() => (isAdmin() ? billNewCount() : 0));
  useEffect(() => { const f = () => setN(isAdmin() ? billNewCount() : 0); window.addEventListener('ccbillnew', f); return () => window.removeEventListener('ccbillnew', f); }, []);
  if (!n) return null;
  return <Box component="span" sx={{ ml: 1, px: .8, py: .1, borderRadius: 99, bgcolor: '#ef4444', color: '#fff', fontSize: 11, fontWeight: 700 }}>📧 {n} navu bill</Box>;
}
/* ---------------- shell ---------------- */
function Shell({ logout, rerender }) {
  useEffect(() => { startJobWatch(); }, []);
  const nav = useSyncExternalStore(navStore.sub, navStore.get);
  const wide = useMediaQuery('(min-width:900px)');
  const [open, setOpen] = useState(false);
  const items = navItems(), a = isAdmin(), nm = S.user.name || S.user.loginId;
  const Page = PAGES[nav.route] || PAGES.dash;
  const W = 240;
  const side = <Box sx={{ width: W, height: '100%', display: 'flex', flexDirection: 'column', bgcolor: '#fff' }}>
    <Box sx={{ p: 2, textAlign: 'center' }}><img src={LOGO} alt="C COMPUTER" style={{ height: 52, maxWidth: '100%' }} /></Box>
    <List dense sx={{ flex: 1, overflow: 'auto', px: 1 }}>{items.map(k => { const I = NAV_ICON[k]; const on = nav.route === k || (k === 'quotes' && nav.route === 'quote'); return <ListItemButton key={k} selected={on} onClick={() => { setOpen(false); go(k); }} sx={{ borderRadius: 2, mb: .3, '&.Mui-selected': { bgcolor: 'primary.50', color: 'primary.main', fontWeight: 800 } }}>
      <ListItemIcon sx={{ minWidth: 36, color: on ? 'primary.main' : 'inherit' }}>{I && <I fontSize="small" />}</ListItemIcon><ListItemText primary={<>{LI(k)}{(k === 'aisales' || k === 'aipur' || k === 'orders' || k === 'lickeys' || k === 'worktasks') && <Box component="span" sx={{ ml: 1, px: .8, py: .1, borderRadius: 99, bgcolor: '#ef4444', color: '#fff', fontSize: 11, fontWeight: 700 }}>New</Box>}{k === 'purchase' && <BillBadge />}</>} primaryTypographyProps={{ fontWeight: on ? 800 : 500, fontSize: 14 }} /></ListItemButton>; })}</List>
    <Typography variant="caption" color="text.secondary" sx={{ p: 1.5 }}>C COMPUTER ERP · {a ? 'Admin' : 'Staff'} · React</Typography>
  </Box>;
  return <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: '#f6f7fb' }}>
    {wide ? <Drawer variant="permanent" sx={{ width: W, flexShrink: 0, '& .MuiDrawer-paper': { width: W, borderRight: '1px solid #eceef3' } }}>{side}</Drawer>
      : <Drawer open={open} onClose={() => setOpen(false)}>{side}</Drawer>}
    <Box sx={{ flex: 1, minWidth: 0, pb: wide ? 2 : 9 }}>
      <OfflineBar />
      <AppBar position="sticky" color="inherit" elevation={0} sx={{ borderBottom: '1px solid #eceef3', bgcolor: '#fff' }}>
        <Toolbar sx={{ gap: 1 }}>
          {!wide && <IconButton onClick={() => setOpen(true)}><MenuIcon /></IconButton>}
          <Button variant="outlined" size="small" startIcon={<ArrowBackIcon />} onClick={() => back()} sx={{ flexShrink: 0, fontWeight: 800, borderRadius: 2, px: wide ? 1.5 : .8, minWidth: 0 }}>{wide ? 'Pachha' : ''}</Button>
          <GlobalSearch />
          <NotifBell />
          <IconButton title={LT('scan')} onClick={() => go('scan')}><QrCodeScannerIcon /></IconButton>
          {wide && <ToggleButtonGroup exclusive size="small" value={S.lang} onChange={(e, v) => { if (!v) return; S.lang = v; store.lset('lang', v); rerender(); }}>{Object.keys(LANGS).map(k => <ToggleButton key={k} value={k}>{LANGS[k]}</ToggleButton>)}</ToggleButtonGroup>}
          <Stack direction="row" alignItems="center" gap={1} sx={{ cursor: 'pointer' }} onClick={() => userMenu(logout)}>
            <Avatar sx={{ bgcolor: 'primary.main', width: 34, height: 34 }}>{nm.charAt(0).toUpperCase()}</Avatar>
            {wide && <Box sx={{ lineHeight: 1.1 }}><Typography variant="body2" fontWeight={800}>{nm}</Typography><Typography variant="caption" color="text.secondary">{a ? 'Admin' : 'Staff'}</Typography></Box>}
          </Stack>
        </Toolbar>
      </AppBar>
      <Box component="main" sx={{ p: { xs: 1.5, md: 3 }, maxWidth: nav.route === 'pos' ? 'none' : 1400, mx: 'auto' }}>
        {nav.route !== 'pos' && <DayAlert />}<BillPopup /><Suspense fallback={<Loading />}><PageBoundary key={nav.n}><Page params={nav.params} /></PageBoundary></Suspense>
      </Box>
    </Box>
    <BrChip />
    {nav.route !== 'pos' && <MadadFab wide={wide} />}
    {isAdmin() && nav.route !== 'pos' && <Fab color="primary" title="AI Assistant" onClick={openAssistant} sx={{ position: 'fixed', right: 18, bottom: wide ? 18 : 74, fontSize: 24 }}>🤖</Fab>}
    {!wide && !userMenus() && <Paper elevation={8} sx={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 1200 }}>
      <BottomNavigation showLabels value={nav.route === 'quote' ? 'quotes' : nav.route} onChange={(e, v) => v === 'more' ? moreSheet() : go(v)}>
        <BottomNavigationAction value="quotes" label="Quotation" icon={React.createElement(NAV_ICON.quotes)} />
        {(a || /^(NAKUL|MANSI)/.test((S.user.name || '').toUpperCase())) && <BottomNavigationAction value="cash" label="Cash" icon={React.createElement(NAV_ICON.cash)} />}
        <BottomNavigationAction value="more" label={LT('more')} icon={<MoreHorizIcon />} />
      </BottomNavigation>
    </Paper>}
  </Box>;
}
class PageBoundary extends React.Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  render() { return this.state.err ? <Alert severity="error">{String(this.state.err.message || this.state.err)}</Alert> : this.props.children; }
}

/* ---------------- app ---------------- */
export default function App() {
  const [mode, setMode] = useState('boot'), [msg, setMsg] = useState(''), [, setN] = useState(0);
  const logout = auto => {
    APIC.clear(); swrClear();
    const t = S.token; S.stack = []; store.del('tok'); store.del('route'); store.lset('tok2', ''); store.lset('boot2', ''); try { localStorage.removeItem('ccJwt'); } catch (e) { }
    if (t && !auto) api('logout', {}).catch(() => { });
    S.token = null; S.user = null; S.boot = null;
    setMsg(auto ? 'Session ended. Please login again.' : ''); setMode('login');
  };
  ui.onLogout = logout;
  const start = async () => {
    offInit();
    let cb = null; try { cb = JSON.parse(store.lget('boot2') || 'null'); } catch (e) { }
    if (cb && cb.t === S.token && cb.b && cb.b.user) {   /* opened before: show the app at once, refresh the settings quietly */
      S.boot = cb.b; S.user = cb.b.user; S.lang = store.lget('lang') || S.boot.lang || 'both';
      const r0 = store.get('route'); go(r0 && ROUTE_KEYS.includes(r0) ? r0 : homeRoute(), {}, true);
      setMode('in'); idleReset(); prefetchLists();
      api('bootstrap', {}).then(b => { S.boot = b; S.user = b.user; try { store.lset('boot2', JSON.stringify({ t: S.token, b })); } catch (e) { } setN(n => n + 1); }).catch(() => { });
      return;
    }
    setMode('splash');
    try {
      S.boot = await api('bootstrap', {}); try { store.lset('boot2', JSON.stringify({ t: S.token, b: S.boot })); } catch (e) { }
      S.user = S.boot.user; S.lang = store.lget('lang') || S.boot.lang || 'both';
      const r = store.get('route'); go(r && ROUTE_KEYS.includes(r) ? r : homeRoute(), {}, true);
      setTimeout(() => setMode('in'), 600); idleReset(); prefetchLists(); setTimeout(offerFace, 2500);
    } catch (e) { setMsg(e.message); setMode('login'); }
  };
  /* auto logout after 3 hours idle; login also survives a tab reload */
  const idleT = useRef(null), idleW = useRef(0);
  const idleReset = () => {
    clearTimeout(idleT.current);
    if (!S.token) return;
    idleT.current = setTimeout(() => { if (OFF.on) idleReset(); else logout(true); }, 3 * 60 * 60 * 1000);
    const n = Date.now(); if (n - idleW.current > 20000) { idleW.current = n; try { const o = JSON.parse(store.lget('tok2') || 'null'); if (o && o.t === S.token) { o.seen = n; store.lset('tok2', JSON.stringify(o)); } } catch (e) { } }
  };
  useEffect(() => {
    ['click', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, idleReset, { passive: true }));
    setCrmBlocked(() => openDialog('CRM', () => <Stack gap={1}><Typography>Tap the button to open CRM.</Typography><Button variant="contained" href={CRM_URL} target="_blank" rel="noopener">Open CRM</Button></Stack>, { maxWidth: 'xs' }));
    S.lang = store.lget('lang') || 'both';
    let t = store.get('tok');
    if (!t) { try { const o = JSON.parse(store.lget('tok2') || 'null'); if (o && o.t && ((typeof navigator !== 'undefined' && navigator.onLine === false && Date.now() - o.at < 20 * 3600 * 1000) || (Date.now() - o.seen < 3 * 3600 * 1000 && Date.now() - o.at < 6 * 3600 * 1000))) { t = o.t; store.set('tok', t); } else if (o) store.lset('tok2', ''); } catch (e) { } }
    if (t) { S.token = t; start(); } else setMode('login');
  }, []);
  return <>
    {mode === 'login' && <Login msg={msg} onIn={start} />}
    {(mode === 'splash' || mode === 'boot') && <Splash name={S.user && S.user.name} />}
    {mode === 'in' && S.user && <Shell logout={logout} rerender={() => setN(n => n + 1)} />}
    <UiHost />
  </>;
}
/* After login, quietly load the main lists in the background so pages open instantly. */
function prefetchLists() {
  const q = [['prod.list', { q: '', category: '', status: 'all', low: false, page: 1, size: 24 }], ['stock.list', { q: '', category: '', low: false, page: 1, tab: 'stock', mtype: '', mq: '', mpage: 1 }], ['cust.list', { q: '', page: 1 }], ['ord.list', { q: '', status: '', page: 1, sort: 'date' }], ['quote.list', { q: '', status: '', page: 1 }], ['brec.list', { q: '' }]];
  if (isAcct()) return;
  /* lists that the pages read from the fast database need no slow Apps Script pre-load (it only made the page you opened wait in the queue) */
  setTimeout(() => { const q2 = supaOn() ? q.filter(x => x[0] === 'quote.list') : q; let i = 0; const next = () => { if (i >= q2.length || !S.user) return; if (Date.now() - lastWriteAt() < 120000) return; const x = q2[i++]; api(x[0], x[1]).catch(() => { }).then(() => setTimeout(next, 150)); }; next(); }, 12000);
}
