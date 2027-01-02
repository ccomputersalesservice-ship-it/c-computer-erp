/* Part Lagavyo: scan serial -> pick Service job / Build Record / Walk-in -> Done. */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, IconButton, LinearProgress, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import { api, rid, toast, work, shrinkImage, pickFile, debounce, mob10, S, isAdmin } from '../lib/core.js';
import { openBrec } from './BuildRec.jsx';
import { go } from '../lib/nav.js';
import { openDialog, confirmBox, PageHead, Skel, ProductPicker, openScanner, barcodeFromImage, Thumb, openBigPhoto } from '../lib/ui.jsx';

const KINDS = [['SERVICE', '🛠 Service job'], ['BREC', '🖥 Build Record'], ['WALKIN', '🛒 Walk-in']];
/* fitted part: product photo, and the photo taken while fitting. A click opens it big */
export const PartPic = ({ p }) => !p.pid && !p.ph ? null : <Box component="span" sx={{ float: 'left', display: 'flex', gap: .6, alignItems: 'center', mr: 1.2 }}>{p.pid && <Thumb id={p.pid} zoom={p.product || 'Photo'} />}
  {p.ph && <Button size="small" variant="outlined" sx={{ minWidth: 0, px: 1 }} title="Part lagavti vakhat ni photo" onClick={e => { e.stopPropagation(); openBigPhoto(p.product + (p.serial ? ' · ' + p.serial : ''), '', () => api('part.photo', { id: p.id }, { loader: false })); }}>📷</Button>}</Box>;
const F0 = () => ({ kind: '', pick: null, q: '', rows: null, name: '', mobile: '', code: '', photoMode: false, prod: null, photo: '', thumb: '', months: 12, note: '', price: '', pname: '', items: [], free: null });
const KLAB = { SERVICE: 'Service job', BREC: 'Build Record', WALKIN: 'Walk-in' };
/* Staff: message copy thay ane fixed group sidho khule (fakat Paste + Send). Admin: group athva koi pan jagya e moki shake. */
const GROUP_LINK = 'https://chat.whatsapp.com/LRyjj5swRgN4dfajlenwYu';
const shareGroup = text => {
  try { navigator.clipboard.writeText(text).then(() => toast('✅ Message copy thayo. Group ma Paste karo ane Send dabavo', 'ok')).catch(() => toast('Copy na thayu. Message haath thi copy karo', 'bad')); } catch (e) { }
  window.open(GROUP_LINK, '_blank');
};
const shareAny = async text => {
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
};
const shareSmart = text => {
  if (!isAdmin()) return shareGroup(text);
  const d = openDialog('📲 Kya moklo?', () => <Box sx={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{text}</Box>, { maxWidth: 'xs', actions: () => <Stack direction="row" gap={1} flexWrap="wrap"><Button onClick={() => d.close()}>Pachi</Button><Button variant="outlined" onClick={() => { shareAny(text); d.close(); }}>Biji jagya</Button><Button variant="contained" color="success" onClick={() => { shareGroup(text); d.close(); }}>📲 Staff Group</Button></Stack> });
};
/* group message: customer / job, mobile, part + serial, date. No shop name, no heading, no staff name. */
const partMsg = (mobile, target, rows) => (target ? target + '\n' : '') + (mobile ? 'Mobile: ' + mobile + '\n' : '') + '\n' + rows.map((r, i) => (rows.length > 1 ? (i + 1) + '. ' : '') + r.name + '\n   Serial: ' + (r.serial || 'PENDING (serial baki)')).join('\n') + '\n\nDate: ' + new Date().toLocaleDateString('en-GB').replace(/\//g, '-');
const dtShort = s => String(s || '').slice(0, 16).replace('T', ' ');

export default function PartFit() {
  const [f, setF] = useState(() => { try { const d = JSON.parse(sessionStorage.getItem('ccPartDraft') || 'null'); if (d && d.kind !== undefined) return { ...F0(), ...d, rows: null, free: null }; } catch (e) { } return F0(); }), [pend, setPend] = useState(null), [list, setList] = useState(null), [busy, setBusy] = useState(false), [prog, setProg] = useState(0);
  const set = o => setF(x => ({ ...x, ...o }));
  useEffect(() => {
    const dirty = !!(f.items.length || f.photo || f.code.trim() || f.prod);
    window.ccDirty = dirty;
    try { if (dirty || f.pick) sessionStorage.setItem('ccPartDraft', JSON.stringify({ ...f, rows: null, free: null })); else sessionStorage.removeItem('ccPartDraft'); } catch (e) { }
  }, [f]);
  useEffect(() => () => { window.ccDirty = false; }, []);
  const kindRef = useRef(''); kindRef.current = f.kind;
  const load = () => { api('part.pending', {}, { loader: false, fresh: true }).then(setPend).catch(() => { }); api('part.list', {}, { loader: false, fresh: true }).then(setList).catch(() => { }); };
  useEffect(load, []);
  /* parts already saved (here or by another staff) must not stay in the unsaved list */
  useEffect(() => {
    if (!list || !list.length) return;
    const done = new Set(list.filter(p => p.serial).map(p => String(p.serial).toLowerCase()));
    setF(x => { const keep = x.items.filter(i => !i.code || !done.has(i.code.toLowerCase())); if (keep.length === x.items.length) return x; setTimeout(() => toast('✅ ' + (x.items.length - keep.length) + ' part pehla thi save thai gayela hata, list mathi kadhi nakhya', 'ok'), 0); return { ...x, items: keep }; });
  }, [list]);
  useEffect(() => {
    if (f.kind !== 'SERVICE' && f.kind !== 'BREC') return;
    let on = true; const t = setTimeout(() => {
      const a = f.kind === 'SERVICE' ? api('crm.jobs', { q: f.q, size: 8 }, { loader: false }).then(r => (r.rows || []).map(j => ({ id: j.sid, label: j.sid + ' · ' + j.name + ' · ' + j.device, name: j.name, mobile: j.phone })))
        : api('brec.list', { q: f.q }, { loader: false }).then(r => r.slice(0, 8).map(x => ({ id: x.recId, label: x.recId + ' · ' + (x.customer || x.title || ''), name: x.customer, mobile: x.mobile })));
      a.then(r => on && set({ rows: r })).catch(() => { });
    }, 250);
    return () => { on = false; clearTimeout(t); };
  }, [f.kind, f.q]);
  const useFile = async file => { if (!file) return; const [img, th] = await Promise.all([shrinkImage(file, 1400, .8), shrinkImage(file, 160, .6)]);
    const code = await barcodeFromImage(img);
    if (!code) {
      /* barcode too small/blurry: read the printed serial text instead (free Google text reader), the staff only has to check it */
      let tok = ''; try { const r = await api('serial.photo', { dataUrl: img, productId: '' }, { rid: rid() }); const t = (r.tokens || []).filter(x => x.replace(/[^A-Z0-9]/g, '').length >= 8 && !/^[A-Z]-?\d{2}-/.test(x)); tok = t.filter(x => !/^(https?:|www\.)/i.test(x)).sort((a, b) => (/^[A-Z]{2,3}\d{6}-[A-Z0-9]{4,6}$/i.test(b) ? 1 : 0) - (/^[A-Z]{2,3}\d{6}-[A-Z0-9]{4,6}$/i.test(a) ? 1 : 0) || b.length - a.length)[0] || ''; } catch (e) { tok = ''; }
      set({ photo: img, thumb: th, code: tok || f.code });
      if (tok) toast('📖 Photo ma lakhelo serial vanchyo: ' + tok + ' — barabar chhe ke check karo, pachhi ➕ dabavo.', 'ok');
      else toast('Photo mathi serial vanchayo nahi. Nazik thi saaf photo lo ke serial haathe lakho, pachhi ➕ dabavo.', 'bad');
      return;
    }
    if (kindRef.current === 'WALKIN') { setF(x => ({ ...x, photo: img, thumb: th, code: x.code.trim() ? x.code : code })); toast('✅ Photo mathi serial vanchayo: ' + code + ' · bhaav lakho, pachhi ➕ dabavo', 'ok'); return; }
    let pname = ''; try { const r = await api('scan', { code }, { loader: false }); pname = r && r.product ? r.product.Name : 'Stock ma nathi (navo serial)'; } catch (e) { }
    let dup = false;
    setF(x => { if (x.items.some(i => i.code.toLowerCase() === code.toLowerCase())) { dup = true; return x; } return { ...x, items: [...x.items, { code, prod: null, photo: img, thumb: th, months: x.months, note: '', price: '', pname }], code: '', prod: null, photo: '', thumb: '', pname: '' }; });
    setTimeout(() => toast(dup ? 'Aa serial list ma pehla thi j che: ' + code : '✅ List ma umeryu: ' + code + (pname ? ' · ' + pname : ''), dup ? 'bad' : 'ok'), 0); };
  useEffect(() => { const onP = e => { const it = [...((e.clipboardData || {}).items || [])].find(x => /^image\//.test(x.type)); if (it) { e.preventDefault(); useFile(it.getAsFile()); } }; document.addEventListener('paste', onP); return () => document.removeEventListener('paste', onP); }, []);
  const pasteBtn = async () => { try { for (const it of await navigator.clipboard.read()) { const ty = it.types.find(x => /^image\//.test(x)); if (ty) { await useFile(new File([await it.getType(ty)], 'paste.png', { type: ty })); return; } } toast('Clipboard ma photo nathi. Pehla screenshot copy karo.', 'bad'); } catch (e) { toast('Paste na thayu. Ctrl+V dabavo.', 'bad'); } };
  const takePhoto = async () => { const file = await pickFile(true); await useFile(file); };
  const shotBtn = async () => { try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) { toast('Aa device ma Screenshot option nathi. Upload ke Paste vaapro.', 'bad'); return; }
    const st = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }); const v = document.createElement('video'); v.srcObject = st; v.muted = true; await v.play(); await new Promise(r => setTimeout(r, 600));
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); st.getTracks().forEach(t => t.stop());
    const blob = await new Promise(r => c.toBlob(r, 'image/png')); await useFile(new File([blob], 'screen.png', { type: 'image/png' }));
  } catch (e) { toast('Screenshot lidho nahi. Upload ke Paste vaapro.', 'bad'); } };
  const uploadPhoto = async () => { const files = await pickFile(false, 'image/*', true); for (const file of (files || [])) { await useFile(file); await new Promise(r => setTimeout(r, 80)); } };
  useEffect(() => {
    const c = f.code.trim(); if (c.length < 4) { if (f.pname) set({ pname: '' }); return; }
    let on = true; const t = setTimeout(() => { api('scan', { code: c }, { loader: false }).then(r => on && set({ pname: r && r.product ? r.product.Name : 'Stock ma nathi (navo serial)' })).catch(() => { }); }, 400);
    return () => { on = false; clearTimeout(t); };
  }, [f.code]);
  useEffect(() => {
    if (!f.prod) { if (f.free) set({ free: null }); return; }
    let on = true; set({ free: null });
    api('serial.free', { productId: f.prod.ProductID }, { loader: false }).then(r => {
      if (!on) return; r = r || [];
      setF(x => (x.prod && x.prod.ProductID === f.prod.ProductID) ? { ...x, free: r, code: (r.length === 1 && !x.code.trim()) ? (r[0].serial || r[0].itemId) : x.code } : x);
    }).catch(() => on && set({ free: [] }));
    return () => { on = false; };
  }, [f.prod]);
  const targetOk = f.kind && (f.kind === 'WALKIN' || f.pick);
  const curOk = !!((f.photo || (f.code.trim().length >= 3 && f.pname && !/nathi/.test(f.pname))) && (f.code.trim().length >= 3 || f.prod) && (f.kind !== 'WALKIN' || +f.price > 0)); /* photo optional when the scanned serial is a known stock item */
  const mk = () => ({ code: f.code.trim(), prod: f.prod, photo: f.photo, thumb: f.thumb, months: f.months, note: f.note, price: f.price, pname: f.code.trim() ? f.pname : (f.prod ? f.prod.Name : '') });
  const addItem = () => {
    const c = f.code.trim(); if (c && f.items.some(i => i.code.toLowerCase() === c.toLowerCase())) { toast('Aa serial list ma pehla thi j che.', 'bad'); return; }
    setF(x => ({ ...x, items: [...x.items, mk()], code: '', prod: null, photo: '', thumb: '', note: '', price: '', pname: '' }));
  };
  const ready = targetOk && (f.items.length > 0 || curOk);
  const multiSerial = () => { const box = { v: '' };
    const Body = () => { const [, b] = useState(0); return <Stack gap={1.5} sx={{ pt: 1 }}><Typography variant="body2">Badha serial ek sathe nakho (ek line ma ek serial, ke space / comma thi alag). Stock ma hoy te serial photo vagar j list ma jase.</Typography><TextField autoFocus multiline minRows={6} fullWidth label="Serial numbers" value={box.v} onChange={e => { box.v = e.target.value; b(n => n + 1); }} /></Stack>; };
    openDialog('📝 Ghana serial ek sathe', () => <Body />, { maxWidth: 'sm', actions: close => <><Button color="inherit" onClick={close}>Cancel</Button><Button variant="contained" onClick={() => work(async () => {
      const codes = [...new Set(String(box.v).split(/[\s,;]+/).map(x => x.trim()).filter(x => x.length >= 4))]; if (!codes.length) return toast('Serial lakho', 'bad');
      const have = new Set(f.items.map(i => i.code.toLowerCase())), add = [], noStock = [], dup = [];
      for (const c of codes) { if (have.has(c.toLowerCase())) { dup.push(c); continue; } let nm = '', pid = ''; try { const r = await api('scan', { code: c }, { loader: false }); if (r && r.product) { nm = r.product.Name; pid = r.product.ProductID; } } catch (e) { } if (nm) add.push({ code: c, prod: null, photo: '', thumb: '', months: f.months, note: f.note, price: '', pname: nm, pid }); else noStock.push(c); }
      if (add.length) setF(x => ({ ...x, items: [...x.items, ...add] }));
      close(); toast('✅ ' + add.length + ' serial list ma umerya' + (dup.length ? ' · ' + dup.length + ' pehla thi hata' : '') + (noStock.length ? ' · ' + noStock.length + ' stock ma nathi (photo sathe ek-ek karine nakho): ' + noStock.join(', ') : ''), noStock.length ? 'bad' : 'ok');
    })}>➕ List ma umero</Button></> }); };
  const done = async () => {
    if (busy) return; setBusy(true);
    const all = [...f.items, ...(curOk ? [mk()] : [])], left = []; let ppAsk = null; let ok = 0, pendN = 0, offN = 0, msg = ''; const fitted = [], tgtTxt = f.kind === 'WALKIN' ? 'Walk-in' + (f.name ? ' · ' + f.name : '') : (f.pick ? (KLAB[f.kind] || '') + ': ' + f.pick.label : '');
    setProg(0.0001);
    for (const it of all) {
      try {
        const body = { target: f.kind, targetId: f.pick ? f.pick.id : '', custName: f.kind === 'WALKIN' ? f.name : (f.pick && f.pick.name) || '', custMobile: f.kind === 'WALKIN' ? f.mobile : (f.pick && f.pick.mobile) || '', months: it.months, note: it.note, price: f.kind === 'WALKIN' ? +it.price || 0 : undefined };
        if (it.code) body.code = it.code; else body.productId = it.prod.ProductID;
        body.photo = it.photo; body.thumb = it.thumb;
        let r;
        try { r = await api('part.fit', body, { rid: rid(), offq: true }); }
        catch (e1) {
          if (!(f.kind === 'BREC' && it.code && /stock ma nathi/i.test(e1.message || ''))) throw e1;
          if (ppAsk === null) ppAsk = await confirmBox('Aa serial stock ma nathi. Purchase entry baki che?\n\nHa dabavso to part Build Record ma lagi jase, "Purchase Pending" task banse ane Purchase entry thay tyare serial aapoaap jodai jase.');
          if (!ppAsk) throw e1;
          r = await api('part.fit', { ...body, purchasePending: true }, { rid: rid() });
        }
        if (r.offline) offN++; else if (r.status === 'Done') ok++; else pendN++;
        if (!r.offline) fitted.push({ name: it.pname || (it.prod && it.prod.Name) || 'Part', serial: r.status === 'Done' || it.code ? (it.code || '') : '' });
        setProg(ok + pendN + left.length + 0.5);
      } catch (e) { left.push(it); msg = e.message; }
    }
    if (left.length) { setF(x => ({ ...x, items: left, code: '', prod: null, photo: '', thumb: '', note: '', price: '', pname: '' })); toast((ok + pendN ? ok + pendN + ' part thaya. ' : '') + left.length + ' baki: ' + msg, 'bad'); }
    else if (offN && !ok && !pendN) { toast('📴 Internet nathi. ' + offN + ' part aa PC par save thaya, internet aave tyare Build Record ma lagi jase.', 'ok'); setF(F0()); }
    else { toast('✅ ' + ok + ' part lagavya' + (pendN ? ' · ⏳ ' + pendN + ' Pending (Serial / Purchase)' : '') + ' · Biju part lagavo to niche nakho, job te j che', ok ? 'ok' : 'bad'); setF(x => ({ ...F0(), kind: x.kind, pick: x.pick, name: x.name, mobile: x.mobile }));
      if (fitted.length) { const txt = partMsg(f.kind === 'WALKIN' ? f.mobile : (f.pick && f.pick.mobile) || '', tgtTxt, fitted); const dd = openDialog('📲 WhatsApp group ma moklo?', () => <Box sx={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{txt}</Box>, { maxWidth: 'xs', actions: () => <Stack direction="row" gap={1}><Button onClick={() => dd.close()}>Pachi</Button><Button variant="contained" color="success" onClick={() => { dd.close(); shareSmart(txt); }}>📲 Group ma moklo</Button></Stack> }); } }
    load(); setBusy(false); setProg(0);
  };
  /* owner: change warranty / note, and for Service parts the job. Stock is not touched. */
  const editPart = p => {
    const v = { months: String(p.months === undefined || p.months === null ? '' : p.months), note: p.note || '', job: '', jobName: '', jobMobile: '', q: '', ns: '' };
    const Body = () => { const [, f] = useState(0), re = () => f(x => x + 1), [sug, setSug] = useState([]);
      const run = useRef(debounce(async q => { try { const r = await api('crm.jobs', { q, size: 6 }, { loader: false }); setSug((r.rows || []).map(j => ({ id: j.sid, label: j.sid + ' · ' + j.name + ' · ' + (j.device || ''), name: j.name, mobile: j.phone }))); } catch (e) { setSug([]); } }, 300)).current;
      return <Stack gap={1.5} sx={{ minWidth: 280, pt: .5 }}>
        <Typography variant="body2"><b>{p.product}</b><br />{p.serial} → {p.target} {p.targetId} {p.cust}</Typography>
        <TextField size="small" type="number" label="Warranty (mahina)" value={v.months} onChange={e => { v.months = e.target.value; re(); }} />
        <TextField size="small" label="Note" value={v.note} onChange={e => { v.note = e.target.value; re(); }} />
        {p.target === 'SERVICE' && <>
          <TextField size="small" label="Khotu item hatu? Sacha item no serial lakho / scan karo" value={v.ns} onChange={e => { v.ns = e.target.value.trim(); re(); }} InputProps={{ endAdornment: <IconButton size="small" onClick={() => openScanner(code => { v.ns = String(code || '').trim(); re(); })}><QrCodeScannerIcon fontSize="small" /></IconButton> }} />
          {v.ns && <Alert severity="warning">Juno item ({p.serial}) stock ma pacho jase, ane {v.ns} aa job par jase.</Alert>}
          <TextField size="small" label={v.job ? 'Navi job: ' + v.job + ' · ' + v.jobName : 'Biji job par karvu hoy to shodho (naam / mobile / job no.)'} value={v.q} onChange={e => { v.q = e.target.value; re(); if (e.target.value.trim().length >= 2) run(e.target.value.trim()); else setSug([]); }} />
          {sug.map(j => <Button key={j.id} size="small" variant="outlined" sx={{ justifyContent: 'flex-start', textAlign: 'left' }} onClick={() => { v.job = j.id; v.jobName = j.name; v.jobMobile = j.mobile || ''; v.q = ''; setSug([]); re(); }}>{j.label}</Button>)}
          {v.job && <Alert severity="warning">Part {p.targetId} thi {v.job} par jase. Stock ma farak nahi padse.</Alert>}
        </>}
      </Stack>; };
    const d = openDialog('✎ Part edit', () => <Body />, { maxWidth: 'xs', actions: c => <><Button color="inherit" onClick={c}>Cancel</Button><Button variant="contained" onClick={() => work(async () => {
      const b = { id: p.id, months: v.months, note: v.note }; if (v.job) { b.newJob = v.job; b.custName = v.jobName; b.custMobile = v.jobMobile; } if (v.ns) b.newSerial = v.ns;
      await api('part.edit', b, { rid: rid(), loader: true }); toast('Edit thayu ✓', 'ok'); c(); load();
    })}>Save</Button></> });
  };
  /* Sales entry for one fitted Service part: serial is filled, stock is not taken again */
  const salesFrom = p => work(async () => {
    const sc = await api('scan', { code: p.serial }, { loader: false });
    if (!(sc && sc.kind === 'ITEM' && sc.product && sc.item)) throw new Error('Serial ERP ma malyo nahi: ' + p.serial);
    go('sales', { new: 1, svcFill: { job: p.targetId, customer: { name: p.cust, mobile: p.mobile || '' }, lines: [{ productId: sc.product.ProductID, name: sc.product.Name, tr: sc.product.TrackingType, itemId: sc.item.itemId, serial: sc.item.serial || p.serial, barcode: sc.item.barcode || '' }] } });
  });
  /* admin: part fitted by mistake -> item goes back to stock, row stays as Deleted */
  const delPart = async p => { if (!(await confirmBox('Delete karu? ' + p.product + ' ' + (p.serial || '') + ' (' + p.targetId + '). Item stock ma pacho jase.'))) return; work(async () => { await api('part.delete', { id: p.id }, { rid: rid(), loader: true }); toast('Delete thayu ✓ (item stock ma pacho)', 'ok'); load(); }); };
  const opn = p => { if (p.target === 'BREC' && p.targetId) openBrec(p.targetId); };
  /* owner, 2 Jan 2027: the red strip opens the pending list at once (rows are the same as in the red box below) */
  const pendRows = close => pend.rows.map(p => <Stack key={p.id} direction="row" alignItems="center" gap={1} onClick={() => opn(p)} sx={{ py: .8, borderTop: '1px solid #eee', cursor: p.target === 'BREC' ? 'pointer' : 'default' }}><Box sx={{ flex: 1 }}><b>{p.product}</b>{p.overdue && ' 🔴'}<br /><Typography variant="caption">{p.target} {p.targetId} {p.cust} · {p.staff} · {dtShort(p.date)}</Typography></Box>
        <Button size="small" variant="contained" onClick={e => { e.stopPropagation(); close && close(); finish(p); }}>Serial nakho</Button></Stack>);
  const openPend = () => pend && openDialog('⏳ Serial Pending (' + pend.count + ')', close => <Box>{pendRows(close)}</Box>, { maxWidth: 'sm' });
  const auto = useRef(!!(S.params && S.params.pend));
  useEffect(() => { if (auto.current && pend) { auto.current = false; if (S.params) delete S.params.pend; if (pend.rows.length) openPend(); } }, [pend]);
  const finish = p => { const code = window.prompt('Serial nakho: ' + p.product); if (!code) return; work(async () => { await api('part.serial', { id: p.id, code: code.trim() }, { rid: rid() }); toast('✅ Serial jodai gayo', 'ok'); load(); }); };
  return <Box>
    <PageHead title="🔧 Part Lagavyo" />
    {pend && pend.overdue > 0 && <Alert severity="error" onClick={openPend} sx={{ mb: 1.5, fontWeight: 700, cursor: 'pointer', alignItems: 'center', '&:hover': { bgcolor: '#fecaca' } }} action={<Button size="small" color="error" variant="contained">Kholo</Button>}>⚠ {pend.overdue} Serial Pending aajna divas pehla nu baki chhe — puru karva ahi dabavo.</Alert>}
    <Paper variant="outlined" sx={{ p: 2, mb: 2 }}><Stack gap={1.6}>
      <Typography fontWeight={800}>1. Kya lagavyo?</Typography>
      <Stack direction="row" gap={1} flexWrap="wrap">{KINDS.map(([k, l]) => <Button key={k} variant={f.kind === k ? 'contained' : 'outlined'} onClick={() => set({ kind: k, pick: null, q: '', rows: null })}>{l}</Button>)}</Stack>
      {(f.kind === 'SERVICE' || f.kind === 'BREC') && <>
        {f.pick ? <Alert severity="success" action={<Button size="small" onClick={() => set({ pick: null })}>Badlo</Button>}>{f.pick.label}</Alert> : <>
          <TextField size="small" label={f.kind === 'SERVICE' ? 'Service job shodho (naam / mobile / job no.)' : 'Build Record shodho (naam / mobile / no.)'} value={f.q} inputProps={{ autoComplete: 'off', name: 'pf-search' }} onChange={e => set({ q: e.target.value })} />
          {!f.rows ? <Skel /> : !f.rows.length ? <><Alert severity="warning">Aa naam no koi record malyo nahi. Naam nu fakat ek shabd lakho (jem ke GK ke FASHION) ke box khali karo, to chhella records dekhashe.</Alert>{f.kind === 'BREC' && f.q.trim().length >= 2 && <Stack gap={1}><TextField size="small" label="Customer mobile (optional)" value={f.mobile} inputProps={{ autoComplete: 'off' }} onChange={e => set({ mobile: e.target.value })} /><Button variant="contained" color="success" onClick={() => work(async () => { const nm = f.q.trim(), r = await api('brec.create', { kind: 'OTHER', empty: true, customer: { name: nm, mobile: f.mobile.trim() }, parts: [] }, { rid: rid() }); toast('✅ Build Record banyu: ' + r.recId, 'ok'); set({ pick: { id: r.recId, label: r.recId + ' · ' + nm, name: nm, mobile: f.mobile.trim() }, rows: null }); })}>➕ "{f.q.trim()}" mate navo Build Record (Biju / Part) banavo</Button></Stack>}</> : <>{f.rows.map(r => <Button key={r.id} variant="outlined" sx={{ justifyContent: 'flex-start', textTransform: 'none' }} onClick={() => set({ pick: r })}>{r.label}</Button>)}{f.kind === 'BREC' && f.q.trim().length >= 2 && <Stack gap={1}><TextField size="small" label="Customer mobile (optional)" value={f.mobile} inputProps={{ autoComplete: 'off' }} onChange={e => set({ mobile: e.target.value })} /><Button variant="contained" color="success" onClick={() => work(async () => { const nm = f.q.trim(), r = await api('brec.create', { kind: 'OTHER', empty: true, customer: { name: nm, mobile: f.mobile.trim() }, parts: [] }, { rid: rid() }); toast('✅ Build Record banyu: ' + r.recId, 'ok'); set({ pick: { id: r.recId, label: r.recId + ' · ' + nm, name: nm, mobile: f.mobile.trim() }, rows: null }); })}>➕ "{f.q.trim()}" mate bija system / navo order mate NAVO Build Record banavo</Button></Stack>}</>}</>}
      </>}
      {f.kind === 'WALKIN' && <Stack direction={{ xs: 'column', sm: 'row' }} gap={1}><TextField size="small" fullWidth label="Customer naam (optional)" value={f.name} onChange={e => set({ name: e.target.value })} /><TextField size="small" fullWidth label="Mobile (optional)" value={f.mobile} inputProps={{ inputMode: 'numeric', maxLength: 16 }} onChange={e => set({ mobile: mob10(e.target.value).replace(/\D/g, '') })} /></Stack>}
      {f.kind === 'WALKIN' && <TextField size="small" label="Vechan bhaav ₹ *" type="number" value={f.price} inputProps={{ min: 1 }} onChange={e => set({ price: e.target.value })} />}
      {f.items.length > 0 && <Box sx={{ overflowX: 'auto' }}><Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: .5 }}><Typography fontWeight={800}>🧾 Part ni list ({f.items.length})</Typography><Button size="small" color="error" onClick={() => { if (window.confirm('List ni badhi adhuri entry kadhi nakhu? (Save thayeli entry ne kai nahi thay)')) setF(x => ({ ...x, items: [], code: '', prod: null, photo: '', thumb: '', pname: '' })); }}>🗑 Badhu saaf karo</Button></Stack>
        <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', '& td,& th': { border: '1px solid #e5e7eb', p: .8, fontSize: 13, textAlign: 'left' } }}>
          <thead><tr><th>#</th><th>Photo</th><th>Serial number</th><th>Product naam</th>{f.kind === 'WALKIN' && <th>₹</th>}<th></th></tr></thead>
          <tbody>{f.items.map((it, i) => <tr key={i}><td>{i + 1}</td><td>{(it.thumb || it.photo) ? <Box component="img" src={it.thumb || it.photo} alt="" title="Moti photo jova dabavo" onClick={() => openBigPhoto(it.pname || it.code || 'Photo', it.thumb || it.photo, () => it.photo)} sx={{ height: 40, borderRadius: .5, cursor: 'zoom-in' }} /> : (it.pid ? <Thumb id={it.pid} size={40} zoom={it.pname || 'Photo'} /> : null)}</td><td>{it.code || '⏳ pending'}</td><td>{it.pname || '-'}</td>{f.kind === 'WALKIN' && <td>{it.price}</td>}<td><Button size="small" color="error" onClick={() => setF(x => ({ ...x, items: x.items.filter((_, j) => j !== i) }))}>✕</Button></td></tr>)}</tbody></Box></Box>}
      <Typography fontWeight={800} sx={{ mt: 1 }}>{f.items.length ? '➕ Biju part: serial number lakho ke scan karo' : '2. Serial number lakho ke scan karo'}</Typography>
      <Stack direction="row" gap={1} alignItems="center"><TextField fullWidth size="small" label="Serial number (gun thi scan karo)" value={f.code} onChange={e => set({ code: e.target.value })} onKeyDown={e => { if (e.key !== 'Enter') return; e.preventDefault(); const c = f.code.trim(); if (c.length < 4) return; api('scan', { code: c }, { loader: false }).then(r => { const nm = r && r.product ? r.product.Name : 'Stock ma nathi (navo serial)'; const known = !/nathi/.test(nm), pid = r && r.product ? r.product.ProductID : ''; set({ pname: nm });
          if (known || f.photo) {
            if (f.kind === 'WALKIN' && !(+f.price > 0)) { toast('📦 ' + nm + ' — pehla vechan bhaav ₹ lakho, pachhi pharithi scan karo', 'bad'); return; }
            if (f.items.some(i => i.code.toLowerCase() === c.toLowerCase())) { toast('Aa serial list ma pehla thi j che.', 'bad'); return; }
            setF(x => ({ ...x, items: [...x.items, { code: c, prod: null, photo: x.photo, thumb: x.thumb, months: x.months, note: x.note, price: x.price, pname: nm, pid }], code: '', prod: null, photo: '', thumb: '', pname: '' }));
            toast('✅ List ma umeryu: ' + nm, 'ok');
          } else toast('📦 ' + nm + ' — stock ma nathi, part no photo lo', 'ok'); }).catch(() => { }); }} />
        <IconButton color="primary" onClick={() => openScanner(c => set({ code: c }), 'Serial scan')}><QrCodeScannerIcon /></IconButton></Stack>
      {f.code.trim().length >= 4 && f.pname && <Typography variant="body2" sx={{ fontWeight: 700, color: /nathi/.test(f.pname) ? 'warning.main' : 'success.main' }}>📦 {f.pname}</Typography>}
      <Typography fontWeight={800}>3. Serial / part no photo</Typography>
      <Stack direction="row" gap={1}><Button fullWidth variant="outlined" onClick={takePhoto}>{f.photo ? '📷 Photo badlo (levayo ✓)' : '📷 Serial / part no photo lo *'}</Button><Button variant="outlined" onClick={shotBtn} sx={{ whiteSpace: 'nowrap' }}>🖥 Screenshot</Button><Button variant="outlined" onClick={uploadPhoto} sx={{ whiteSpace: 'nowrap' }}>🖼 Upload</Button><Button variant="outlined" onClick={pasteBtn} sx={{ whiteSpace: 'nowrap' }}>📋 Paste</Button></Stack>
      {f.photo && <Box component="img" src={f.thumb || f.photo} alt="" title="Moti photo jova dabavo" onClick={() => openBigPhoto(f.pname || f.code || 'Photo', f.thumb || f.photo, () => f.photo)} sx={{ cursor: 'zoom-in', height: 70, borderRadius: 1, border: '1px solid #e5e7eb', alignSelf: 'flex-start' }} />}
      {(!f.code.trim() || /nathi/.test(f.pname || '')) && <>{!f.code.trim() && <Alert severity="warning">Serial nathi? Product pasand karo ane photo lo. Tamara naam par "Serial Pending" task banshe, aaje j serial nakhvo padse.</Alert>}
        <ProductPicker placeholder="Product shodho (serial na hoy to j)" seed={f.code.trim() ? f.code : ''} onPick={p => set({ prod: p, code: '' })} />{f.prod && <Chip label={f.prod.Name} onDelete={() => set({ prod: null, free: null })} />}
        {f.prod && f.free && f.free.length > 1 && <Box><Typography variant="body2" sx={{ fontWeight: 700, mb: .5 }}>Stock ma {f.free.length} serial free che. Je part lagavyo te serial tap karo:</Typography><Stack direction="row" gap={.8} flexWrap="wrap">{f.free.slice(0, 40).map(s => <Chip key={s.itemId} clickable color="primary" variant="outlined" label={s.serial || s.itemId} onClick={() => set({ code: s.serial || s.itemId })} />)}</Stack></Box>}
        {f.prod && f.free && f.free.length === 0 && <Alert severity="info">Aa product no koi free serial stock ma nathi. DONE karsho to "Serial Pending" banshe.</Alert>}</>}
      <Button variant="outlined" disabled={f.kind === 'WALKIN'} onClick={multiSerial} sx={{ fontWeight: 800 }}>📝 Ghana serial ek sathe nakho (stock na)</Button>
      <Button variant="outlined" color="primary" disabled={!curOk} onClick={addItem} sx={{ fontWeight: 800 }}>➕ Aa part list ma umero (biju part lagavva)</Button>
      <Stack direction="row" gap={1}><TextField select size="small" label="Warranty" value={f.months} onChange={e => set({ months: +e.target.value })} sx={{ minWidth: 140 }}>{[0, 3, 6, 12, 24, 36].map(m => <MenuItem key={m} value={m}>{m ? m + ' mahina' : 'Warranty nathi'}</MenuItem>)}</TextField>
        <TextField size="small" fullWidth label="Note (optional)" value={f.note} onChange={e => set({ note: e.target.value })} /></Stack>
      {!ready && f.kind && <Alert severity="info">DONE chalu karva: {[(f.kind !== 'WALKIN' && !f.pick) && 'upar record pasand karo', (f.kind === 'WALKIN' && !(+f.price > 0) && f.items.length === 0) && 'vechan bhaav lakho', !(f.code.trim().length >= 3 || f.prod || f.items.length) && 'serial number lakho (ke product pasand karo)', !f.photo && !f.items.length && !(f.code.trim().length >= 3 && f.pname && !/nathi/.test(f.pname)) && 'photo lo'].filter(Boolean).join(' · ')}</Alert>}
      <Button variant="contained" color="success" size="large" disabled={!ready || busy} onClick={done} sx={{ fontWeight: 800 }} startIcon={busy ? <CircularProgress size={20} color="inherit" /> : null}>{busy ? '⏳ Part lagavi rahyo chhu... ' + Math.min(Math.floor(prog), f.items.length + (curOk ? 1 : 0)) + '/' + (f.items.length + (curOk ? 1 : 0)) + ' (screen band na karo)' : '✅ DONE — ' + (f.items.length + (curOk ? 1 : 0) > 1 ? (f.items.length + (curOk ? 1 : 0)) + ' part lagavya' : 'Part lagavyo')}</Button>
      {busy && <LinearProgress sx={{ height: 8, borderRadius: 4 }} />}
      {f.kind === 'BREC' && <Typography variant="caption" color="text.secondary">Build Record ma part ni nondh thase. Stock minus Hisab step ma j thase (double minus na thay etle).</Typography>}
    </Stack></Paper>
    {pend && pend.rows.length > 0 && <Paper variant="outlined" sx={{ p: 2, mb: 2, borderColor: '#dc2626' }}><Typography fontWeight={800} color="error" sx={{ mb: 1 }}>⏳ Serial Pending ({pend.count})</Typography>
      {pendRows()}</Paper>}
    <Typography fontWeight={800} sx={{ mb: 1 }}>Chhella lagavela part</Typography>
    {!list ? <Skel /> : !list.length ? <Typography color="text.secondary">Haju kai nathi.</Typography> : list.filter(p => p.status !== 'Deleted').slice(0, 30).map(p => <Paper key={p.id} variant="outlined" onClick={() => opn(p)} sx={{ p: 1.2, mb: .8, cursor: p.target === 'BREC' ? 'pointer' : 'default' }}>
      <PartPic p={p} /><b>{p.product}</b> <Chip size="small" label={p.status} color={p.status === 'Done' ? 'success' : 'error'} /><br /><Typography variant="caption">{p.serial || 'serial pending'} → {p.target} {p.targetId} {p.cust} · {p.until ? 'warranty ' + p.until : 'warranty nathi'} · {p.staff} · {dtShort(p.date)}</Typography>
      {p.status === 'Done' && <Button size="small" sx={{ ml: 1 }} onClick={e => { e.stopPropagation(); editPart(p); }}>✎ Edit</Button>}{isAdmin() && p.target === 'SERVICE' && <Button size="small" color="error" sx={{ ml: 1 }} onClick={e => { e.stopPropagation(); delPart(p); }}>🗑 Delete</Button>}{p.status === 'Done' && p.target === 'SERVICE' && p.serial && <Button size="small" color="success" sx={{ ml: 1 }} onClick={e => { e.stopPropagation(); salesFrom(p); }}>🧾 Sales entry</Button>}<Button size="small" sx={{ ml: 1 }} onClick={e => { e.stopPropagation(); shareSmart(partMsg(p.mobile, (p.target || '') + ' ' + (p.targetId || '') + ' ' + (p.cust || ''), [{ name: p.product, serial: p.serial }])); }}>📲 Group</Button></Paper>)}
  </Box>;
}
