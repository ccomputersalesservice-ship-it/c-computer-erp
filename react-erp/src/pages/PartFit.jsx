/* Part Lagavyo: scan serial -> pick Service job / Build Record / Walk-in -> Done. */
import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, Chip, IconButton, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import { api, rid, toast, work, shrinkImage, pickFile, debounce } from '../lib/core.js';
import { PageHead, Skel, ProductPicker, openScanner, barcodeFromImage } from '../lib/ui.jsx';

const KINDS = [['SERVICE', '🛠 Service job'], ['BREC', '🖥 Build Record'], ['WALKIN', '🛒 Walk-in']];
const F0 = () => ({ kind: '', pick: null, q: '', rows: null, name: '', mobile: '', code: '', photoMode: false, prod: null, photo: '', thumb: '', months: 12, note: '', price: '' });
const dtShort = s => String(s || '').slice(0, 16).replace('T', ' ');

export default function PartFit() {
  const [f, setF] = useState(F0), [pend, setPend] = useState(null), [list, setList] = useState(null), [busy, setBusy] = useState(false);
  const set = o => setF(x => ({ ...x, ...o }));
  const load = () => { api('part.pending', {}, { loader: false, fresh: true }).then(setPend).catch(() => { }); api('part.list', {}, { loader: false, fresh: true }).then(setList).catch(() => { }); };
  useEffect(load, []);
  useEffect(() => {
    if (f.kind !== 'SERVICE' && f.kind !== 'BREC') return;
    let on = true; const t = setTimeout(() => {
      const a = f.kind === 'SERVICE' ? api('crm.jobs', { q: f.q, size: 8 }, { loader: false }).then(r => (r.rows || []).map(j => ({ id: j.sid, label: j.sid + ' · ' + j.name + ' · ' + j.device, name: j.name, mobile: j.phone })))
        : api('brec.list', { q: f.q }, { loader: false }).then(r => r.slice(0, 8).map(x => ({ id: x.recId, label: x.recId + ' · ' + (x.customer || x.title || ''), name: x.customer, mobile: x.mobile })));
      a.then(r => on && set({ rows: r })).catch(() => { });
    }, 250);
    return () => { on = false; clearTimeout(t); };
  }, [f.kind, f.q]);
  const useFile = async file => { if (!file) return; const [img, th] = await Promise.all([shrinkImage(file, 1400, .8), shrinkImage(file, 160, .6)]); set({ photo: img, thumb: th });
    const code = await barcodeFromImage(img);
    if (code) { setF(x => x.code.trim() ? x : { ...x, code }); toast('✅ Photo mathi serial vanchayo: ' + code, 'ok'); } else toast('Photo mathi barcode vanchayo nahi. Serial haathe lakho.', 'bad'); };
  useEffect(() => { const onP = e => { const it = [...((e.clipboardData || {}).items || [])].find(x => /^image\//.test(x.type)); if (it) { e.preventDefault(); useFile(it.getAsFile()); } }; document.addEventListener('paste', onP); return () => document.removeEventListener('paste', onP); }, []);
  const pasteBtn = async () => { try { for (const it of await navigator.clipboard.read()) { const ty = it.types.find(x => /^image\//.test(x)); if (ty) { await useFile(new File([await it.getType(ty)], 'paste.png', { type: ty })); return; } } toast('Clipboard ma photo nathi. Pehla screenshot copy karo.', 'bad'); } catch (e) { toast('Paste na thayu. Ctrl+V dabavo.', 'bad'); } };
  const takePhoto = async () => { const file = await pickFile(true); await useFile(file); };
  const shotBtn = async () => { try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) { toast('Aa device ma Screenshot option nathi. Upload ke Paste vaapro.', 'bad'); return; }
    const st = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }); const v = document.createElement('video'); v.srcObject = st; v.muted = true; await v.play(); await new Promise(r => setTimeout(r, 600));
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); st.getTracks().forEach(t => t.stop());
    const blob = await new Promise(r => c.toBlob(r, 'image/png')); await useFile(new File([blob], 'screen.png', { type: 'image/png' }));
  } catch (e) { toast('Screenshot lidho nahi. Upload ke Paste vaapro.', 'bad'); } };
  const uploadPhoto = async () => { const file = await pickFile(false); await useFile(file); };
  const ready = f.kind && (f.kind === 'WALKIN' ? +f.price > 0 : f.pick) && f.photo && (f.code.trim().length >= 3 || f.prod);
  const done = async () => {
    if (busy) return; setBusy(true);
    try {
      const body = { target: f.kind, targetId: f.pick ? f.pick.id : '', custName: f.kind === 'WALKIN' ? f.name : (f.pick && f.pick.name) || '', custMobile: f.kind === 'WALKIN' ? f.mobile : (f.pick && f.pick.mobile) || '', months: f.months, note: f.note, price: f.kind === 'WALKIN' ? +f.price || 0 : undefined };
      if (f.code.trim()) body.code = f.code.trim(); else body.productId = f.prod.ProductID;
      if (f.photo) { body.photo = f.photo; body.thumb = f.thumb; }
      const r = await api('part.fit', body, { rid: rid() });
      toast(r.status === 'Done' ? '✅ Part lagavyo' + (r.until ? ' · warranty ' + r.until + ' sudhi' : '') : '⏳ Serial Pending banyu — aaje j serial nakho', r.status === 'Done' ? 'ok' : 'bad');
      setF(F0()); load();
    } catch (e) { toast(e.message, 'bad'); } finally { setBusy(false); }
  };
  const finish = p => { const code = window.prompt('Serial nakho: ' + p.product); if (!code) return; work(async () => { await api('part.serial', { id: p.id, code: code.trim() }, { rid: rid() }); toast('✅ Serial jodai gayo', 'ok'); load(); }); };
  return <Box>
    <PageHead title="🔧 Part Lagavyo" />
    {pend && pend.overdue > 0 && <Alert severity="error" sx={{ mb: 1.5, fontWeight: 700 }}>⚠ {pend.overdue} Serial Pending aajna divas pehla nu baki chhe — pehla puru karo.</Alert>}
    <Paper variant="outlined" sx={{ p: 2, mb: 2 }}><Stack gap={1.6}>
      <Typography fontWeight={800}>1. Kya lagavyo?</Typography>
      <Stack direction="row" gap={1} flexWrap="wrap">{KINDS.map(([k, l]) => <Button key={k} variant={f.kind === k ? 'contained' : 'outlined'} onClick={() => set({ kind: k, pick: null, q: '', rows: null })}>{l}</Button>)}</Stack>
      {(f.kind === 'SERVICE' || f.kind === 'BREC') && <>
        {f.pick ? <Alert severity="success" action={<Button size="small" onClick={() => set({ pick: null })}>Badlo</Button>}>{f.pick.label}</Alert> : <>
          <TextField size="small" label={f.kind === 'SERVICE' ? 'Service job shodho (naam / mobile / job no.)' : 'Build Record shodho (naam / mobile / no.)'} value={f.q} onChange={e => set({ q: e.target.value })} />
          {!f.rows ? <Skel /> : f.rows.map(r => <Button key={r.id} variant="outlined" sx={{ justifyContent: 'flex-start', textTransform: 'none' }} onClick={() => set({ pick: r })}>{r.label}</Button>)}</>}
      </>}
      {f.kind === 'WALKIN' && <Stack direction={{ xs: 'column', sm: 'row' }} gap={1}><TextField size="small" fullWidth label="Customer naam (optional)" value={f.name} onChange={e => set({ name: e.target.value })} /><TextField size="small" fullWidth label="Mobile (optional)" value={f.mobile} inputProps={{ inputMode: 'numeric', maxLength: 10 }} onChange={e => set({ mobile: e.target.value.replace(/\D/g, '') })} /></Stack>}
      {f.kind === 'WALKIN' && <TextField size="small" label="Vechan bhaav ₹ *" type="number" value={f.price} inputProps={{ min: 1 }} onChange={e => set({ price: e.target.value })} />}
      <Typography fontWeight={800} sx={{ mt: 1 }}>2. Serial number lakho ke scan karo</Typography>
      <Stack direction="row" gap={1} alignItems="center"><TextField fullWidth size="small" label="Serial number" value={f.code} onChange={e => set({ code: e.target.value })} />
        <IconButton color="primary" onClick={() => openScanner(c => set({ code: c }), 'Serial scan')}><QrCodeScannerIcon /></IconButton></Stack>
      <Typography fontWeight={800}>3. Serial / part no photo</Typography>
      <Stack direction="row" gap={1}><Button fullWidth variant="outlined" onClick={takePhoto}>{f.photo ? '📷 Photo badlo (levayo ✓)' : '📷 Serial / part no photo lo *'}</Button><Button variant="outlined" onClick={shotBtn} sx={{ whiteSpace: 'nowrap' }}>🖥 Screenshot</Button><Button variant="outlined" onClick={uploadPhoto} sx={{ whiteSpace: 'nowrap' }}>🖼 Upload</Button><Button variant="outlined" onClick={pasteBtn} sx={{ whiteSpace: 'nowrap' }}>📋 Paste</Button></Stack>
      {f.photo && <Box component="img" src={f.thumb || f.photo} alt="" sx={{ height: 70, borderRadius: 1, border: '1px solid #e5e7eb', alignSelf: 'flex-start' }} />}
      {!f.code.trim() && <><Alert severity="warning">Serial nathi? Product pasand karo ane photo lo. Tamara naam par "Serial Pending" task banshe, aaje j serial nakhvo padse.</Alert>
        <ProductPicker placeholder="Product shodho (serial na hoy to j)" onPick={p => set({ prod: p })} />{f.prod && <Chip label={f.prod.Name} onDelete={() => set({ prod: null })} />}</>}
      <Stack direction="row" gap={1}><TextField select size="small" label="Warranty" value={f.months} onChange={e => set({ months: +e.target.value })} sx={{ minWidth: 140 }}>{[0, 3, 6, 12, 24, 36].map(m => <MenuItem key={m} value={m}>{m ? m + ' mahina' : 'Warranty nathi'}</MenuItem>)}</TextField>
        <TextField size="small" fullWidth label="Note (optional)" value={f.note} onChange={e => set({ note: e.target.value })} /></Stack>
      {!ready && f.kind && <Alert severity="info">DONE chalu karva: {[(f.kind !== 'WALKIN' && !f.pick) && 'upar record pasand karo', (f.kind === 'WALKIN' && !(+f.price > 0)) && 'vechan bhaav lakho', !(f.code.trim().length >= 3 || f.prod) && 'serial number lakho (ke product pasand karo)', !f.photo && 'photo lo'].filter(Boolean).join(' · ')}</Alert>}
      <Button variant="contained" color="success" size="large" disabled={!ready || busy} onClick={done} sx={{ fontWeight: 800 }}>✅ DONE — Part lagavyo</Button>
      {f.kind === 'BREC' && <Typography variant="caption" color="text.secondary">Build Record ma part ni nondh thase. Stock minus Hisab step ma j thase (double minus na thay etle).</Typography>}
    </Stack></Paper>
    {pend && pend.rows.length > 0 && <Paper variant="outlined" sx={{ p: 2, mb: 2, borderColor: '#dc2626' }}><Typography fontWeight={800} color="error" sx={{ mb: 1 }}>⏳ Serial Pending ({pend.count})</Typography>
      {pend.rows.map(p => <Stack key={p.id} direction="row" alignItems="center" gap={1} sx={{ py: .8, borderTop: '1px solid #eee' }}><Box sx={{ flex: 1 }}><b>{p.product}</b>{p.overdue && ' 🔴'}<br /><Typography variant="caption">{p.target} {p.targetId} {p.cust} · {p.staff} · {dtShort(p.date)}</Typography></Box>
        <Button size="small" variant="contained" onClick={() => finish(p)}>Serial nakho</Button></Stack>)}</Paper>}
    <Typography fontWeight={800} sx={{ mb: 1 }}>Chhella lagavela part</Typography>
    {!list ? <Skel /> : !list.length ? <Typography color="text.secondary">Haju kai nathi.</Typography> : list.slice(0, 30).map(p => <Paper key={p.id} variant="outlined" sx={{ p: 1.2, mb: .8 }}>
      <b>{p.product}</b> <Chip size="small" label={p.status} color={p.status === 'Done' ? 'success' : 'error'} /><br /><Typography variant="caption">{p.serial || 'serial pending'} → {p.target} {p.targetId} {p.cust} · {p.until ? 'warranty ' + p.until : 'warranty nathi'} · {p.staff} · {dtShort(p.date)}</Typography></Paper>)}
  </Box>;
}
