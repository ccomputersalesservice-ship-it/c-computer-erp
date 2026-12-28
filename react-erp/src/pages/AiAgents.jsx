/* ===== AI Sales Agent + AI Purchase Agent (Admin only).
   Reuses the existing ERP: product search (prod.list), the POS cart + its own checks, the bill importer (pur.scan + duplicate check)
   and purchase list. Nothing is saved from here: the owner presses Save on the existing screens. No API keys in this file. ===== */
import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, Chip, IconButton, MenuItem, Paper, Select, Stack, TextField, Typography, Alert, LinearProgress } from '@mui/material';
import { api, S, inr, isAdmin, toast, shrinkImage } from '../lib/core.js';
import { go } from '../lib/nav.js';
import { POS } from './POS.jsx';
import { openImport } from './PurImport.jsx';
import { openPurchase } from './Purchase.jsx';
import { hisabParse, billMatch } from '../lib/hisab.js';
import { supaOn, prodAllDb, serialAllDb } from '../lib/supa.js';
import { piPdfPages } from '../docs/pdfparse.js';

/* ---------- small helpers ---------- */
const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
const getLang = () => { try { return localStorage.getItem('ccAiLang') || 'gu-IN'; } catch (e) { return 'gu-IN'; } };
const STOP = new Set('bill banav banavo bana batavo batav show quotation quote sudhi sudhina under upto below max ni nu no na mate for of the rs inr price ma che joiye aapo apo kar karo invoice ne customer mane lakho kholo entry purchase vendor aaje lidhela malni mal'.split(' '));
export function aiParseSales(text) {
  const t = String(text || '');
  const nums = [...t.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|હજાર|hajar|hazar)?/gi)].map(x => ({ raw: x[0].trim(), v: parseFloat(x[1].replace(/,/g, '')) * (x[2] ? 1000 : 1) }));
  const hasBudget = /સુધી|sudhi|under|below|upto|up to|max|ni andar|budget/i.test(t), b = hasBudget ? nums.find(n => n.v >= 1000) : null, max = b ? b.v : 0;
  const intent = /quotation|quote|કોટેશન|ક્વોટેશન/i.test(t) ? 'quote' : /bill|બિલ|invoice/i.test(t) ? 'bill' : 'find';
  const q = t.replace(/₹/g, ' ').split(/\s+/).filter(x => /[A-Za-z0-9]/.test(x) && !STOP.has(x.toLowerCase()) && !(max && /^\d[\d,]*(?:\.\d+)?k?$/i.test(x) && parseFloat(x.replace(/,/g, '')) * (/k$/i.test(x) ? 1000 : 1) === max)).join(' ').trim();
  return { q, max, intent };
}
export async function aiFindProducts(p) {
  const r = await api('prod.list', { q: p.q, page: 1, size: 50, status: 'active' }, { loader: false });
  let rows = (r.rows || []).map(x => ({ id: x.ProductID, name: x.Name, brand: x.Brand, model: x.Model, price: +x.SellPrice || 0, avail: x.stock ? x.stock.available : 0, track: x.TrackingType, raw: x }));
  if (p.max) rows = rows.filter(x => x.price > 0 && x.price <= p.max);
  rows.sort((a, b) => (b.avail > 0) - (a.avail > 0) || b.price - a.price);
  return rows.slice(0, 15);
}
/* bill lines -> ERP product + the exact stock piece for every serial (whole lists from the database, one read) */
export async function matchLines(lines) {
  let prods = null, sers = [], rows = null;
  try { if (supaOn()) { [prods, sers] = await Promise.all([prodAllDb(), serialAllDb()]); if (prods && prods.length) { rows = billMatch(lines, prods, sers); if (!rows.some(r => r.pick) || rows.some(r => r.miss.length)) rows = null; } } } catch (e) { rows = null; }
  if (rows) return rows;
  const pm = {};
  /* whole serial list (every status) so a serial still matches when the name differs or a letter is mistyped */
  const sf = pg => api('serial.list', { page: pg, size: 100 }, { loader: false });
  let sers2 = [];
  try { const r1 = await sf(1), n = Math.min(30, Math.ceil((r1.total || 0) / 100)); const rest = await Promise.all(Array.from({ length: Math.max(0, n - 1) }, (_, i) => sf(i + 2))); sers2 = [r1].concat(rest).flatMap(r => r.rows || []); } catch (e) { sers2 = []; }
  const pname = {}; sers2.forEach(it => { pname[it.productId] = it.productName; });
  await Promise.all(lines.map(async l => {
    const nm = String(l.name || ''), qs = [nm.split(/\s+/).slice(0, 4).join(' '), nm.split(/\s+/).slice(0, 2).join(' ')].concat((nm.toUpperCase().match(/[A-Z]*\d[A-Z0-9\-]{2,}/g) || []).slice(0, 2));
    for (const q of qs) { try { (await aiFindProducts({ q })).forEach(p => { pm[p.id] = p; }); } catch (e) { } }
  }));
  /* products that the serials point to, even if the bill's name is different */
  const first = billMatch(lines, Object.values(pm), sers2), need = {};
  first.forEach(r => r.items.forEach(x => { if (!pm[x.item.productId]) need[x.item.productId] = pname[x.item.productId] || ''; }));
  await Promise.all(Object.keys(need).map(async pid => { try { (await aiFindProducts({ q: need[pid] })).forEach(p => { if (p.id === pid) pm[p.id] = p; }); } catch (e) { } }));
  return billMatch(lines, Object.values(pm), sers2);
}
function addToPos(x) {
  const ex = POS.cart.find(l => l.id === x.id);
  if (ex) ex.qty += 1; else POS.cart.push({ id: x.id, item: '', serial: '', name: x.name, brand: x.brand, model: x.model, qty: 1, price: x.price, disc: 0, track: x.track, av: x.avail, cost: undefined });
  POS.price[x.id] = Object.assign({}, POS.price[x.id] || {}, { productId: x.id, sellPrice: x.price });
}

function useVoice(onText) {
  const [on, setOn] = useState(false), ref = useRef(null);
  const start = () => {
    const R = SR(); if (!R) return toast('Aa browser ma bolvanu nathi. Chrome vapro.', 'bad');
    if (on && ref.current) { try { ref.current.stop(); } catch (e) { } return; }
    const rec = new R(); rec.lang = getLang(); rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = e => { const t = e.results[0][0].transcript; onText(t); };
    rec.onend = () => setOn(false); rec.onerror = () => { setOn(false); toast('Awaz samjai nahi, fari bolo.', 'bad'); };
    ref.current = rec; setOn(true); try { rec.start(); } catch (e) { setOn(false); }
  };
  return [on, start];
}
const LangSel = () => { const [l, setL] = useState(getLang()); return <Select size="small" value={l} onChange={e => { setL(e.target.value); try { localStorage.setItem('ccAiLang', e.target.value); } catch (x) { } }} sx={{ bgcolor: '#fff', height: 36, fontSize: 13 }}><MenuItem value="gu-IN">ગુજરાતી</MenuItem><MenuItem value="hi-IN">हिन्दी</MenuItem><MenuItem value="en-IN">English</MenuItem></Select>; };

/* ---------- illustrations (own drawings) ---------- */
const Laptop = () => <svg viewBox="0 0 180 120" width="100%" height="100%" aria-hidden><rect x="30" y="8" width="120" height="78" rx="6" fill="#1e293b" /><rect x="36" y="14" width="108" height="66" rx="3" fill="#2563eb" /><circle cx="90" cy="47" r="18" fill="#60a5fa" opacity=".6" /><path d="M10 92h160l-12 14H22z" fill="#cbd5e1" /><rect x="70" y="92" width="40" height="4" rx="2" fill="#94a3b8" /></svg>;
const Invoice = () => <svg viewBox="0 0 150 130" width="100%" height="100%" aria-hidden><g transform="rotate(-8 75 65)"><rect x="25" y="10" width="95" height="115" rx="6" fill="#fff" /><text x="34" y="32" fontSize="13" fontWeight="800" fill="#4c1d95">INVOICE</text>{[44, 54, 64, 74, 84].map(y => <rect key={y} x="34" y={y} width={y % 20 ? 70 : 54} height="4" rx="2" fill="#c4b5fd" />)}<rect x="82" y="92" width="28" height="26" rx="3" fill="#312e81" /></g></svg>;

/* ---------- the two big panels on the Dashboard ---------- */
function Panel({ kind }) {
  const sales = kind === 'sales', route = sales ? 'aisales' : 'aipur';
  const bg = sales ? 'linear-gradient(135deg,#0b3a8f 0%,#1d6fe0 60%,#0b4fc0 100%)' : 'linear-gradient(135deg,#3b0f8c 0%,#6d28d9 60%,#4c1d95 100%)';
  const btn = [[sales ? 'Voice / બોલીને' : 'Voice / બોલીને', 'voice', '🎤'], [sales ? 'Photo Upload' : 'Bill Photo / PDF', 'photo', '🖼'], ['Chat / લખીને', 'chat', '💬']];
  const ex = sales ? ['Dell 5420 નું બિલ બનાવ', '₹25,000 સુધીના Laptop બતાવો', 'ગ્રાહકનું Quotation બનાવો'] : ['Supplier Bill Upload કરો', 'આજે લીધેલા માલની Entry કરો', 'XYZ Vendor નું Purchase બતાવો'];
  return <Box sx={{ background: bg, borderRadius: '16px', p: { xs: 1.5, md: 2 }, color: '#fff', boxShadow: '0 6px 18px rgba(30,41,120,.25)', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
    <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }}>
      <Box sx={{ width: { xs: 72, md: 130 }, height: { xs: 56, md: 90 }, flex: 'none' }}>{sales ? <Laptop /> : <Invoice />}</Box>
      <Box sx={{ minWidth: 0 }}>
        <Stack direction="row" alignItems="center" gap={1}><Box sx={{ bgcolor: sales ? '#3b82f6' : '#8b5cf6', borderRadius: '10px', px: 1, py: .3, fontWeight: 800, fontSize: 15, border: '2px solid #fff3' }}>AI</Box><Typography fontWeight={800} fontSize={{ xs: 19, md: 24 }}>{sales ? 'AI Sales Agent' : 'AI Purchase Agent'}</Typography></Stack>
        <Typography fontSize={13} sx={{ opacity: .95 }}>{sales ? 'Customer Need → Product Suggestion → Quotation → Sales Bill' : 'Vendor Bill Scan → Item Extract → Purchase Entry'}</Typography>
      </Box>
    </Box>
    <Stack direction="row" gap={1} flexWrap="wrap" justifyContent="center">
      {btn.map(b => <Button key={b[1]} onClick={() => go(route, { mode: b[1] })} sx={{ bgcolor: '#fff', color: '#1e293b', textTransform: 'none', fontWeight: 700, borderRadius: '12px', px: 1.5, minHeight: 44, flex: { xs: '1 1 30%', sm: '0 1 auto' }, '&:hover': { bgcolor: '#eef2ff' } }}>{b[2]}&nbsp;{b[0]}</Button>)}
    </Stack>
    <Button onClick={() => go(route, { mode: 'chat' })} sx={{ alignSelf: 'center', bgcolor: sales ? '#2f7cf0' : '#7c4dff', color: '#fff', textTransform: 'none', fontWeight: 800, fontSize: 17, borderRadius: '12px', px: 4, minHeight: 46, border: '1px solid #fff4', '&:hover': { bgcolor: sales ? '#1f6be0' : '#6a3de8' } }}>{sales ? 'Start Sales with AI' : 'Start Purchase with AI'} &nbsp;→</Button>
    <Box sx={{ bgcolor: '#fff', color: '#1e293b', borderRadius: '12px', p: 1.2 }}>
      <Typography fontSize={13} fontWeight={800} sx={{ mb: .8 }}>✨ ટૂંકા ઉદાહરણ (Examples)</Typography>
      <Stack direction="row" gap={.8} flexWrap="wrap">{ex.map(e => <Chip key={e} label={e} onClick={() => go(route, { mode: 'chat', q: e })} sx={{ bgcolor: sales ? '#e8f0fe' : '#f1ebff', fontWeight: 600, fontSize: 12.5 }} />)}</Stack>
    </Box>
  </Box>;
}
export function AiPanels() {
  if (!isAdmin()) return null;
  return <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}><Panel kind="sales" /><Panel kind="purchase" /></Box>;
}

/* ---------- shared chat shell ---------- */
function Shell({ title, sub, params, onAsk, onPhoto, children, hint }) {
  const [q, setQ] = useState(params.q || ''), [busy, setBusy] = useState(false), [mic, micStart] = useVoice(t => { setQ(t); run(t); }), fileRef = useRef(null);
  const run = async v => { v = String(v == null ? q : v).trim(); if (!v) return; setBusy(true); try { await onAsk(v); } catch (e) { toast(e.message || 'Error', 'bad'); } setBusy(false); };
  useEffect(() => { if (params.q) run(params.q); if (params.mode === 'voice') setTimeout(micStart, 400); if (params.mode === 'photo' && fileRef.current) setTimeout(() => fileRef.current && fileRef.current.click(), 400); }, []);
  return <Box>
    <Typography variant="h5" fontWeight={800} sx={{ mb: .5 }}>{title}</Typography>
    <Typography color="text.secondary" sx={{ mb: 1.5 }}>{sub}</Typography>
    <Paper sx={{ p: 1.5, mb: 2 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} gap={1}>
        <TextField fullWidth size="small" value={q} placeholder={hint} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') run(); }} />
        <Stack direction="row" gap={1} alignItems="center">
          <LangSel />
          <Button variant={mic ? 'contained' : 'outlined'} color={mic ? 'error' : 'primary'} onClick={micStart} sx={{ minHeight: 40, minWidth: 48 }}>{mic ? '⏺ Sambhdu chhu…' : '🎤'}</Button>
          <Button variant="outlined" onClick={() => fileRef.current && fileRef.current.click()} sx={{ minHeight: 40 }}>🖼</Button>
          <Button variant="contained" disabled={busy} onClick={() => run()} sx={{ minHeight: 40 }}>{busy ? '…' : 'Go'}</Button>
        </Stack>
        <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) onPhoto(f); }} />
      </Stack>
    </Paper>
    {children}
  </Box>;
}

/* what happened to each serial of a bill line: found in stock, nearly the same, already sold, or not in the ERP */
function SerialInfo({ r, onChange }) {
  const codes = r.serial ? r.serial.split(/,\s*/).filter(Boolean) : []; if (!codes.length || !r.items) return null;
  const pp = r.m.find(y => y.id === r.pick); if (pp && pp.track === 'QTY') return null; /* this product keeps no serials in the ERP */
  const ok = r.items.filter(z => z.item.status === 'Available' && z.item.productId === r.pick && !z.no), near = r.items.filter(z => z.approx && z.item.status === 'Available'),
    sold = r.items.filter(z => z.item.status !== 'Available'), other = r.items.filter(z => z.item.status === 'Available' && z.item.productId !== r.pick);
  return <Box sx={{ mt: .3 }}>
    <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: ok.length === codes.length ? '#15803d' : '#b45309' }}>🔎 {ok.length} / {codes.length} serial stock ma malya{r.miss && r.miss.length ? ' · ' + r.miss.length + ' serial ERP ma nathi (purchase entry baki hashe)' : ''}</Typography>
    {near.map((z, k) => <Chip key={'n' + k} size="small" color={z.no ? 'default' : 'warning'} sx={{ mt: .3, mr: .5, height: 'auto', '& .MuiChip-label': { whiteSpace: 'normal', py: .2 } }} onClick={() => { z.no = !z.no; onChange(); }}
      label={(z.no ? '✖ Nahi umeru: ' : '⚠ Thodo alag, barabar? ') + 'bill ' + z.code + ' = stock ' + z.item.serial + (z.no ? '' : ' (khotu hoy to dabavo)')} />)}
    {sold.map((z, k) => <Typography key={'s' + k} variant="caption" color="error" sx={{ display: 'block' }}>❌ {z.code}: aa piece pehla thi {z.item.status}{z.item.orderId ? ' (' + z.item.orderId + ')' : ''}</Typography>)}
    {other.map((z, k) => <Typography key={'o' + k} variant="caption" color="error" sx={{ display: 'block' }}>❌ {z.code}: stock ma biju product chhe, pasand karelu nahi</Typography>)}
  </Box>;
}

/* ---------- AI Sales Agent page ---------- */
export function AiSalesPage({ params }) {
  const [res, setRes] = useState(null), [cart, setCart] = useState(POS.cart.length), [info, setInfo] = useState(null);
  const ask = async v => {
    const p = aiParseSales(v); setInfo(p);
    if (!p.q && !p.max) { setRes([]); return; }
    setRes(await aiFindProducts({ q: p.q || (p.max ? 'laptop' : ''), max: p.max }));
  };
  const [scan, setScan] = useState(null), [scanBusy, setScanBusy] = useState(false), [pct, setPct] = useState(0), [stage, setStage] = useState('');
  const tick = useRef(0), [secs, setSecs] = useState(0);
  useEffect(() => { if (!scanBusy) return; setSecs(0); const t = setInterval(() => setSecs(v => v + 1), 1000); return () => clearInterval(t); }, [scanBusy]);
  const goTo = (to, ms) => { clearInterval(tick.current); tick.current = setInterval(() => setPct(v => v >= to ? v : Math.min(to, v + Math.max(0.3, (to - v) / (ms / 400)))), 400); };
  useEffect(() => () => clearInterval(tick.current), []);
  const add = (x, n) => { for (let i = 0; i < (n || 1); i++) addToPos(x); setCart(POS.cart.length); toast(x.name + ' added'); };
  const photo = async f => {
    const t0 = Date.now(), secs0 = () => Math.max(1, Math.round((Date.now() - t0) / 1000));
    setScanBusy(true); setScan(null); setPct(2); setStage('File taiyar karu chhu');
    if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name || '')) {
      /* Bill PDF from Hisab or other billing software has real text: read it directly, no AI (a few seconds) */
      setStage('PDF vanchu chhu'); goTo(40, 2000);
      let bill = null; try { bill = hisabParse(await piPdfPages(f)); } catch (e) { bill = null; }
      if (bill && bill.lines.length) {
        setPct(45); setStage('Items ane serial stock ma shodhu chhu'); goTo(95, 4000);
        try { const rows = await matchLines(bill.lines); setScan({ cust: bill.customer, rows, bill, src: 'pdf', secs: secs0() }); }
        catch (e) { toast(e.message || 'Error', 'bad'); }
        clearInterval(tick.current); setPct(100); setScanBusy(false); return;
      }
      /* scanned PDF (no text): turn its first 2 pages into one picture in the browser, then read it like a photo */
      setStage('PDF ne photo ma badlu chhu'); goTo(20, 4000);
      try { const { pdfToImageBlob } = await import('../docs/pdfparse.js'); const b = await pdfToImageBlob(f, 2, 1300); f = new File([b], 'bill.jpg', { type: 'image/jpeg' }); }
      catch (e) { setScanBusy(false); return toast('PDF khulyo nahi: ' + (e.message || '') + ' Screenshot lai ne try karo.', 'bad'); }
    }
    try {
      let url; try { url = await shrinkImage(f, 1400, 0.75); } catch (e) { setScanBusy(false); return toast('Aa photo type (HEIC?) khulto nathi. Phone camera ma "Most compatible / JPG" rakho athva screenshot lo.', 'bad'); }
      setPct(v => Math.max(v, 22)); setStage('AI bill vanche che'); goTo(85, 20000);
      const r = await api('chal.scan', { images: [url] }, { loader: false }), fl = r.fields || {};
      clearInterval(tick.current); setPct(85); setStage('Items stock ma shodhu chhu');
      const lines = (fl.lines || []).filter(l => String(l.desc || l.model || '').trim());
      if (!lines.length) { setScanBusy(false); return toast('Photo mathi item vanchaya nahi. Saaf, sidhu photo lo.', 'bad'); }
      goTo(98, 4000);
      const rows = await matchLines(lines.map(l => ({ name: [l.desc, l.brand, l.model].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim(), qty: +l.qty || 1, rate: +l.rate || 0, serial: String(l.serial || '') })));
      setScan({ cust: (fl.customer || {}), rows, src: 'photo', secs: secs0() });
    } catch (e) { toast(e.message || 'Error', 'bad'); }
    clearInterval(tick.current); setPct(100); setScanBusy(false);
  };
  const addAll = async () => {
    let n = 0, pcs = 0;
    const line = (x, price, it, qty) => ({ id: x.id, item: it ? it.itemId : '', serial: it ? it.serial || '' : '', name: x.name, brand: x.brand, model: x.model, qty: qty || 1, price, disc: 0, track: x.track, av: x.avail, cost: undefined });
    scan.rows.forEach(r => {
      const x = r.m.find(y => y.id === r.pick); if (!x) return;
      const price = r.rate > 0 ? Math.round(r.rate * 100) / 100 : x.price;
      POS.price[x.id] = Object.assign({}, POS.price[x.id] || {}, { productId: x.id, sellPrice: price });
      const its = (r.items || []).filter(z => !z.no && z.item.status === 'Available' && z.item.productId === x.id && !POS.cart.some(l => l.item === z.item.itemId));
      its.forEach(z => POS.cart.push(line(x, price, z.item)));
      const left = Math.min(r.qty - its.length, Math.max(0, x.avail - its.length));
      if (left > 0) POS.cart.push(line(x, price, null, left));
      if (its.length || left > 0) { n++; pcs += its.length + left; }
    });
    if (scan.bill && scan.bill.gst) POS.gst = true;
    const c = scan.cust || {};
    if (c.name) {
      let hit = null; try { const r = await api('cust.search', { q: c.name }, { loader: false }); const l = Array.isArray(r) ? r : (r.rows || r.list || []); hit = l.find(y => String(y.name || y.Name || '').trim().toLowerCase() === c.name.trim().toLowerCase()) || null; } catch (e) { hit = null; }
      POS.cust = hit ? { name: hit.name || hit.Name, mobile: String(hit.mobile || hit.Mobile || ''), address: hit.address || hit.Address || c.address || '', id: hit.id || hit.CustomerID } : { name: c.name, mobile: String(c.mobile || ''), address: c.address || '' };
    }
    setCart(POS.cart.length);
    toast(n + ' item (' + pcs + ' piece) POS ma add thaya' + (POS.cust && !POS.cust.mobile ? '. Customer no mobile POS ma nakho.' : ''), n ? 'ok' : 'bad');
    if (n) go('pos');
  };
  return <Shell title="AI Sales Agent" sub="Customer Need → Product Suggestion → Quotation → Sales Bill" params={params} onAsk={ask}
    hint="Jem ke: Dell 5420 nu bill banav · ₹25,000 sudhina Laptop · tamari bhasha ma bolo" onPhoto={photo}>
    {!scan && <Alert severity="success" icon={false} sx={{ mb: 1, alignItems: 'center', '& .MuiAlert-message': { width: '100%' } }}>
      <Stack direction="row" gap={1} alignItems="center" justifyContent="space-between" flexWrap="wrap">
        <span><b>⚡ Sauthi jaldi sale entry:</b> POS kholo, gun thi darek piece no serial scan karo, customer no mobile nakho, Save. Photo ni jarur nathi.</span>
        <Button variant="contained" color="success" onClick={() => go('pos')} sx={{ minHeight: 40, textTransform: 'none', fontWeight: 800 }}>🛒 POS kholo</Button>
      </Stack>
    </Alert>}
    {scanBusy && <Alert severity="info" icon={false} sx={{ mb: 1, '& .MuiAlert-message': { width: '100%' } }}>
      <Stack direction="row" justifyContent="space-between" sx={{ mb: .5 }}><b>📷 {stage}... ({secs} sec)</b><span><b>{Math.round(pct)}% thayu</b> · {100 - Math.round(pct)}% baki</span></Stack>
      <LinearProgress variant="determinate" value={pct} sx={{ height: 10, borderRadius: 5 }} />
      <Typography variant="caption" sx={{ display: 'block', mt: .5 }}>Photo vanchvanu kaam free AI Google na server par kare chhe, etle 15-30 second lage. Dukan ma saame vechta maal mate POS ma gun thi scan karo, e tarat thay chhe.</Typography>
    </Alert>}
    {scan && <Paper sx={{ p: 1.5, mb: 2, border: '2px solid #16a34a' }}>
      <Typography fontWeight={800} sx={{ mb: .5 }}>{scan.src === 'pdf' ? '📄 PDF mathi sidhu vanchyu, AI vagar' : '📷 Photo mathi vanchyu'}{scan.secs ? ' (' + scan.secs + ' sec)' : ''}{scan.bill && scan.bill.invoiceNo ? ' · Bill ' + scan.bill.invoiceNo + (scan.bill.date ? ', ' + scan.bill.date : '') : ''}{scan.cust && scan.cust.name ? ' · Customer: ' + scan.cust.name + (scan.cust.mobile ? ' · ' + scan.cust.mobile : '') : ''}</Typography>
      {scan.bill && <Typography variant="body2" sx={{ mb: .5 }}>{scan.bill.lines.length} item, {scan.bill.lines.reduce((a, l) => a + (+l.qty || 0), 0)} piece · Bill total {inr(scan.bill.lines.reduce((a, l) => a + (+l.total || 0), 0))}{scan.bill.gst ? ' (GST sathe)' : ''}{scan.bill.customer && scan.bill.customer.gstin ? ' · GSTIN ' + scan.bill.customer.gstin : ''}</Typography>}
      <Typography variant="caption" color="text.secondary">Darek item nu ERP product barabar chhe ke nahi te check karo. Khotu hoy to dropdown ma biju pasand karo.</Typography>
      <Stack gap={1} sx={{ mt: 1 }}>{scan.rows.map((r, i) => { const x = r.m.find(y => y.id === r.pick); return <Paper key={i} variant="outlined" sx={{ p: 1, display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
        <Box sx={{ flex: 1, minWidth: 160 }}><Typography fontWeight={700} variant="body2">{r.name} × {r.qty}{r.rate > 0 ? ' · ' + inr(r.rate) + ' darek' : ''}</Typography>{r.serial && <Typography variant="caption" sx={{ display: 'block' }}>Serial: {r.serial}</Typography>}<SerialInfo r={r} onChange={() => setScan({ ...scan })} /></Box>
        {r.m.length ? <Select size="small" value={r.pick} onChange={e => { r.pick = e.target.value; setScan({ ...scan }); }} sx={{ minWidth: 220, maxWidth: 320 }}>{r.m.map(y => <MenuItem key={y.id} value={y.id}>{y.name.slice(0, 40)} ({y.avail} stock)</MenuItem>)}</Select> : <Chip size="small" color="error" label="ERP ma nathi" />}
        {x && <Chip size="small" color={x.avail >= r.qty ? 'success' : 'error'} label={x.avail >= r.qty ? '✅ Stock ma che (' + x.avail + ')' : '❌ Stock ma nathi - magvo padse'} />}
      </Paper>; })}</Stack>
      <Button variant="contained" sx={{ mt: 1.5 }} onClick={addAll}>Badha stock vala item POS ma add karo →</Button>
    </Paper>}
    {info && info.intent !== 'find' && <Alert severity="info" sx={{ mb: 1 }}>{info.intent === 'bill' ? 'Bill mate' : 'Quotation mate'} product pasand karo → niche "POS ma kholo". Customer, serial ane Save tya thi (tame Approve karo tyare j save thase).</Alert>}
    {res && !res.length && <Alert severity="warning">Koi product nathi malyu. Biju naam lakho.</Alert>}
    {res && res.length > 0 && <Stack gap={1}>{res.map(x => <Paper key={x.id} sx={{ p: 1.2, display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
      <Box sx={{ flex: 1, minWidth: 180 }}><Typography fontWeight={700}>{x.name}</Typography><Typography variant="caption" color="text.secondary">{[x.brand, x.model].filter(Boolean).join(' · ')}</Typography></Box>
      <Typography fontWeight={800}>{x.price ? inr(x.price) : 'Bhav nathi'}</Typography>
      <Chip size="small" color={x.avail > 0 ? 'success' : 'error'} label={x.avail > 0 ? x.avail + ' Stock' : '0 Stock'} />
      <Button variant="contained" size="small" disabled={x.avail <= 0} onClick={() => add(x)} sx={{ minHeight: 36 }}>+ Add</Button>
    </Paper>)}</Stack>}
    {cart > 0 && <Paper sx={{ p: 1.5, mt: 2, position: 'sticky', bottom: 8, display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', border: '2px solid #2563eb' }}>
      <Typography fontWeight={700} sx={{ flex: 1 }}>🛒 {cart} item taiyar. Customer, serial ane Save/Approve POS screen par thase.</Typography>
      <Button variant="contained" onClick={() => go('pos')}>POS ma kholo (Bill / Quotation) →</Button>
    </Paper>}
  </Shell>;
}

/* ---------- AI Purchase Agent page ---------- */
export function AiPurPage({ params }) {
  const [rows, setRows] = useState(null), [note, setNote] = useState('');
  const ask = async v => {
    setNote('');
    if (/upload|scan|bill|photo|pdf|બિલ/i.test(v) && !/show|batavo|બતાવો/i.test(v)) { setNote('Bill upload dialog khulyo chhe.'); openImport(); return; }
    if (/entry|aaje|આજે|નવી|navi|new/i.test(v) && !/show|batavo|બતાવો/i.test(v)) { setNote('Purchase screen kholu chhu. Maal, rate ane serial tya bharo; Save tame karso.'); go('purchase'); return; }
    const q = String(v).split(/\s+/).filter(x => /[A-Za-z0-9]/.test(x) && !STOP.has(x.toLowerCase())).join(' ');
    const r = await api('pur.list', { q, page: 1, size: 20 }, { loader: false }); setRows(r.rows || []);
    if (!(r.rows || []).length) setNote('Aa naam nu koi purchase nathi malyu.');
  };
  return <Shell title="AI Purchase Agent" sub="Vendor Bill Scan → Item Extract → Purchase Entry" params={params} onAsk={ask}
    hint="Jem ke: XYZ vendor nu purchase batavo · supplier bill upload karo · aaje lidhela malni entry" onPhoto={() => openImport()}>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} sx={{ mb: 2 }}>
      <Button variant="contained" onClick={() => openImport()} sx={{ minHeight: 44 }}>🧾 Bill Photo / PDF upload</Button>
      <Button variant="outlined" onClick={() => go('purchase')} sx={{ minHeight: 44 }}>＋ Navi Purchase Entry</Button>
    </Stack>
    <Alert severity="info" sx={{ mb: 2 }}>Bill vanchaya pachhi tamne preview ane duplicate-bill chetavani dekhase. Stock ma fakta tame "Approve" dabavo tyare j jase.</Alert>
    {note && <Alert severity="success" sx={{ mb: 1 }}>{note}</Alert>}
    {rows && rows.length > 0 && <Stack gap={1}>{rows.map(r => <Paper key={r.purchaseId} onClick={() => openPurchase(r.purchaseId)} sx={{ p: 1.2, cursor: 'pointer', display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
      <Box sx={{ flex: 1, minWidth: 160 }}><Typography fontWeight={700}>{r.vendor}</Typography><Typography variant="caption" color="text.secondary">Bill {r.billNo} · {r.date} · {r.purchaseId}</Typography></Box>
      <Typography fontWeight={800}>{r.amount != null ? inr(r.amount) : ''}</Typography><Chip size="small" label={r.status} />
    </Paper>)}</Stack>}
  </Shell>;
}
