/* ===== Purchase Invoice Import (PDF -> review -> approve). Admin only. Same steps as the live ERP. ===== */
import React, { useEffect, useRef, useState } from 'react';
import { Badge, LinearProgress, Box, Button, Checkbox, FormControlLabel, MenuItem, Paper, Stack, TextField, Typography, Alert, Chip, Autocomplete } from '@mui/material';
import { api, S, inr, isAdmin, isAcct, LT, rid, toast, work, pickFile, debounce, loadThumbs, shrinkImage, trkByCat } from '../lib/core.js';
import { openDialog, promptBox, confirmBox, Skel, Note, openScanner } from '../lib/ui.jsx';
import { refresh, go } from '../lib/nav.js';
import { findDupBill, dupText } from '../lib/dupbill.js';
import { supaSelect, serialFindDb } from '../lib/supa.js';
import { rank, dupGroups, nz as pmNz } from '../lib/prodmatch.js';
import { uploadPhoto } from './Products.jsx';
import { printItemsNow } from './Print.jsx';
import { makeOwnSerials, splitSerials as piSplit } from './Purchase.jsx';
import { pdfToImageBlob, piParsePages, piParseLines, piOcrLines, piPdfPages, piSha, piDataUrl, piVendorSave, setPiHint } from '../docs/pdfparse.js';

const badge = { n: 0, subs: new Set() };
export async function piBadge() { try { const r = await api('purimp.inbox', {}, { loader: false }); badge.n = r.pending.length; badge.subs.forEach(f => f(badge.n)); } catch (e) { } }

export function PurImportButtons() {
  const [n, setN] = useState(badge.n);
  useEffect(() => { try { const v = (localStorage.getItem('ccPiOpen') || '').split('|'); localStorage.removeItem('ccPiOpen'); if (v[0] && Date.now() - +v[1] < 15000) piOpenPending(v[0]).catch(() => { }); } catch (e) { } }, []);
  useEffect(() => { badge.subs.add(setN); piBadge(); return () => badge.subs.delete(setN); }, []);
  return <>
    <Button variant="outlined" onClick={mailBills}>📧 Gmail bills</Button>
    <Badge badgeContent={n} color="error"><Button variant="outlined" onClick={pendingBills}>📋 Pending bills</Button></Badge>
    <Button variant="contained" color="success" onClick={openImport}>📄 Import bill (PDF / photo)</Button>
    {isAdmin() && <Button variant="outlined" color="warning" onClick={dupProducts}>🔍 Duplicate product</Button>}
  </>;
}

/* shows elapsed seconds + an estimated % so the owner knows how long to wait (estimate only: finishes when the work really ends) */
function ReadProgress() {
  const [t, setT] = useState(0);
  useEffect(() => { const st = Date.now(), id = setInterval(() => setT((Date.now() - st) / 1000), 300); return () => clearInterval(id); }, []);
  const pct = Math.min(95, Math.round(100 * (1 - Math.exp(-t / 22))));
  return <Box><LinearProgress variant="determinate" value={pct} sx={{ height: 8, borderRadius: 4 }} /><Typography variant="caption" color="text.secondary">Lagbhag {pct}% · {Math.floor(t)} second thaya · Photo/AI bill ma 20–40 second lage chhe, band na karo.</Typography></Box>;
}
/* ---------- choose a PDF ---------- */
export function openImport() {
  let file = null, setMsg = () => { };
  const Body = () => { const [m, sm] = useState(''); setMsg = sm; return <Stack gap={2}><Alert severity="info">Choose the vendor bill (PDF or photo). I will read it and show it to you. Nothing goes to stock until you press Approve.</Alert><input type="file" accept="application/pdf,image/*" onChange={e => { file = e.target.files[0]; }} /><Button size="small" variant="outlined" onClick={async () => { const c = await pickFile(true); if (c) { file = c; sm('📷 ' + (c.name || 'photo') + ' taiyar'); } }}>📷 Camera</Button>{m && <Chip label={m} />}{m && !/^📷/.test(m) && <ReadProgress />}</Stack>; };
  openDialog('Import bill (PDF / photo)', () => <Body />, {
    maxWidth: 'sm', actions: close => <><Button color="inherit" onClick={close}>Cancel</Button><Button variant="contained" onClick={() => work(async () => {
      const f = file; if (!f) throw new Error('Choose a PDF file first.');
      const photoFlow = async f => {
        setMsg('Photo vanchu chhu...');
        const url = await shrinkImage(f, 1600, 0.8), hash = await piSha(f);
        setMsg('AI bill vanche chhe...');
        let r0 = null; try { r0 = await api('pur.scan', { dataUrl: url }); } catch (e) { r0 = null; }
        if (r0 && r0.engine === 'gemini' && ((r0.lines || []).length || (r0.pending || []).length)) {
          const r = r0;
          const lines = (r.lines || []).map(l => ({ desc: l.name, hsn: '', gst: '', qty: l.qty, rate: l.price, amount: Math.round(l.qty * l.price * 100) / 100, serialCand: [], _ser: (l.serials || []).join('\n'), productId: l.productId, pname: l.name, _tried: 1 }))
            .concat((r.pending || []).map(u => ({ desc: u.text, hsn: '', gst: '', qty: u.qty, rate: u.price, amount: Math.round(u.qty * u.price * 100) / 100, serialCand: [], _ser: (u.serials || []).join('\n'), productId: '' })));
          const d = { vendor: r.vendor || '', gstin: '', invoiceNo: r.billNo || '', invoiceDate: r.date || '', terms: '', orderNo: '', subtotal: 0, sgst: 0, cgst: 0, igst: 0, grandTotal: 0, copies: 1, warnings: ['AI e bill vancyu - vendor, bill no, date, qty, price check karo.'], lines };
          close(); return piReview({ drafts: [d], i: 0, hash, url, name: f.name || 'bill.jpg' });
        }
        setMsg('Photo vanchu chhu (pehli vaar 20-30 sec lage)...');
        const big = await shrinkImage(f, 2400, 0.9), ol = await piOcrLines(big);
        if (ol.length > 5) {
          const d0 = piParseLines(ol);
          if (d0.lines.length) { d0.warnings = ['Photo bill chhe - vendor, bill no, date, qty, price badhu barabar check karo.'].concat((d0.warnings || []).filter(w => !/Item table not found/i.test(w))); d0.copies = 1; close(); return piReview({ drafts: [d0], i: 0, hash, url, name: f.name || 'bill.jpg' }); }
        }
        setMsg('Server thi vanchu chhu...');
        const r = await Promise.race([api('pur.scan', { dataUrl: url }), new Promise((_, no) => setTimeout(() => no(new Error('AI 70 second ma jawab na aapyo (Google AI vyast chhe). Thodi vaar pachi pharithi try karo athva PDF no text vali bill vapro.')), 70000))]);
        const lines = (r.lines || []).map(l => ({ desc: l.name, hsn: '', gst: '', qty: l.qty, rate: l.price, amount: Math.round(l.qty * l.price * 100) / 100, serialCand: [], _ser: (l.serials || []).join('\n'), productId: l.productId, pname: l.name, _tried: 1 }))
          .concat((r.pending || []).map(u => ({ desc: u.text, hsn: '', gst: '', qty: u.qty, rate: u.price, amount: Math.round(u.qty * u.price * 100) / 100, serialCand: [], _ser: (u.serials || []).join('\n'), productId: '' })));
        if (!lines.length) throw new Error('Photo mathi item vanchaya nahi. Saaf, sidhu photo lo athva PDF vapro.');
        const d = { vendor: r.vendor || '', gstin: '', invoiceNo: r.billNo || '', invoiceDate: r.date || '', terms: '', orderNo: '', subtotal: 0, sgst: 0, cgst: 0, igst: 0, grandTotal: 0, copies: 1, warnings: ['Photo bill chhe - badhi vigat (name, qty, price, bill no, date) barabar check karo.'], lines };
        close(); return piReview({ drafts: [d], i: 0, hash, url, name: f.name || 'bill.jpg' });
      };
      if (/^image\//.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name)) return photoFlow(f);
      if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) throw new Error('Aa PDF ke photo nathi.');
      if (f.size > 5000000) throw new Error('PDF is too big (max 5 MB).');
      setMsg('Reading PDF...');
      const pages = await piPdfPages(f), drafts = piParsePages(pages).filter(d => d.lines.length);
      if (!drafts.length) { setMsg('PDF ma text nathi, AI photo tarike vanche chhe...'); const ib = await pdfToImageBlob(f); ib.name = (f.name || 'bill').replace(/\.pdf$/i, '') + '.jpg'; return photoFlow(ib); }
      const hash = await piSha(f), url = await piDataUrl(f);
      close(); piReview({ drafts, i: 0, hash, url, name: f.name });
    })}>Read bill</Button></>
  });
}

/* ---------- review one invoice ---------- */
function piReview(PI) {
  const d = PI.drafts[PI.i];
  d.lines.forEach(l => { l._ser = String(l._ser !== undefined ? l._ser : (l.serial || '')).toUpperCase(); if (l.productId && / \((suggested - confirm|chhelle bill mujab|andaj - tapaso)\)$/.test(String(l.pname || ''))) l.sugg = 1; });
  const st = { recv: true, red: false, redraw: () => { }, save: null };
  const saveDraft = async quiet => {
    /* 29 Dec: wait for a save still running (so the first save's new id is used), then send a NEW request id each time. The old code reused one id for 10 min, so the server answered from memory and later changes were not saved. */
    if (PI._sv) { try { await PI._sv; } catch (e) { } }
    piVendorSave(d.gstin, d.vendor);
    const body = { id: PI.id, vendor: d.vendor, gstin: d.gstin, invoiceNo: d.invoiceNo, invoiceDate: d.invoiceDate, terms: d.terms, subtotal: d.subtotal, tax: d.sgst + d.cgst + d.igst, grandTotal: d.grandTotal, copies: d.copies, fileHash: PI.hash || undefined, warnings: d.warnings, lines: d.lines.map(l => ({ desc: l.desc, hsn: l.hsn, gst: l.gst, qty: l.qty, rate: l.rate, amount: l.amount, serial: l._ser, productId: l.productId })) };
    if (!PI.id) { if (PI.i > 0 && PI.firstId) body.sameFileAs = PI.firstId; else if (PI.mailId) body.mailId = PI.mailId; else { body.pdf = PI.url; body.fileName = PI.name; } }
    const sv = api('purimp.save', body, { rid: rid(), loader: false }); PI._sv = sv; let r; try { r = await sv; } finally { if (PI._sv === sv) PI._sv = null; } PI.id = r.id; try { localStorage.setItem('ccPiOpen', PI.id + '|' + Date.now()); } catch (e) { } if (PI.i === 0) PI.firstId = r.id; if (!quiet) toast('Saved for later', 'ok'); return r.id;
  };
  st.save = saveDraft;
  openDialog('Check bill before saving' + (PI.drafts.length > 1 ? ` (${PI.i + 1}/${PI.drafts.length})` : ''), () => <Review d={d} st={st} PI={PI} />, {
    maxWidth: 'lg', actions: close => <>
      <Button color="error" variant="contained" onClick={async () => { const r = await promptBox('Reason for rejecting?', 'Reason'); if (!r) return; st.save = null; work(async () => {
        /* 30 Dec: Reject no longer saves the bill first (that was a second slow server call). One call only: */
        if (PI._sv) { try { await Promise.race([PI._sv, new Promise(z => setTimeout(z, 8000))]); } catch (e) { } }   // a running auto-save may give the bill its id
        if (PI.id) await api('purimp.reject', { id: PI.id, reason: r });          // saved before (Save for later / auto-save): mark it Rejected
        else if (PI.mailId) await api('purimp.mailignore', { id: PI.mailId });   // never saved, came from Gmail: take it off the Gmail list
        toast('Rejected', 'ok'); try { localStorage.removeItem('ccPiOpen'); } catch (e) { } close(); piBadge(); if (S.route === 'purchase') refresh();
      }).finally(() => { if (!st.save) st.save = saveDraft; }); }}>Reject</Button>
      <Button onClick={() => work(async () => { await saveDraft(false); try { localStorage.removeItem('ccPiOpen'); } catch (e) { } close(); piBadge(); })}>Save for later</Button>
      <Button variant="contained" color="success" onClick={() => work(async () => {
        const need = d.lines.filter(l => !l.productId), unsure = d.lines.filter(l => l.productId && l.sugg);
        const si = serIssues(d);
        if (si.length) { st.red = true; st.redraw(); throw new Error('Serial ma bhul: ' + si.slice(0, 3).join(' | ') + (si.length > 3 ? ' ...' : '')); }
        if (d.lines.some(l => serList(l).length) && !st.serOk) throw new Error('Pehla niche "Serial bill sathe match karyu" ma tick karo.');
        if (need.length) { st.red = true; st.redraw(); throw new Error('Choose a product (Choose or + New) for the red lines (' + need.length + ' left).'); }
        if (unsure.length) { st.red = true; st.redraw(); throw new Error('Laal line ma product andaj thi aavyu che. "✓ Haa, aa j product" ke "Change" dabavo (' + unsure.length + ' baki).'); }
        { const dd = await findDupBill(d.vendor, d.invoiceNo); if (dd) throw new Error(dupText(dd)); }
        /* duplicate purchase guard: a serial of this bill is already in the ERP -> this goods was already taken in purchase */
        { const hs = (await Promise.all(d.lines.map(piSerHits))).flat();
          if (hs.length) { d.lines.forEach(l => { const mine = hs.filter(h => serList(l).includes(h.c)); if (mine.length) l.serHit = mine.map(x => x.c + ' → ' + (x.it.purchaseId ? x.it.purchaseId + ', ' : '') + (x.it.status || 'ERP ma pehla thi')).join(' | '); }); st.red = true; st.redraw();
            throw new Error('Duplicate purchase nahi thay: ' + hs.length + ' serial ERP ma pehla thi chhe (' + hs.slice(0, 3).map(x => x.c + (x.it.purchaseId ? ' ' + x.it.purchaseId : '')).join(', ') + (hs.length > 3 ? ' ...' : '') + '). Aa maal pehla thi purchase ma lidhelu lage chhe. Jo kharekhar navu maal hoy to Purchase ma e serial tapaso.'); } }
        { const gt = +d.grandTotal || 0, sub = +d.subtotal || 0, tx = (+d.sgst || 0) + (+d.cgst || 0) + (+d.igst || 0), sum = d.lines.reduce((x, l) => x + (+l.qty || 0) * (+l.rate || 0), 0), tol = Math.max(5, gt * 0.005);
          if (gt > 0 && ![Math.abs(sum - gt), Math.abs(sum - sub), Math.abs(sum + tx - gt), Math.abs(sum * 1.18 - gt)].some(x => x <= tol)) {
            const msg = 'Bill Grand Total ₹' + Math.round(gt) + ' ane lines no total ₹' + Math.round(sum) + ' mel khata nathi. Bhav / qty pharithi check karo.';
            if (!(await confirmBox(msg + ' Chhata approve karvu che?'))) return;
          } }
        const id = await saveDraft(true);
        piMapSave(d);
        const r = await api('purimp.approve', { id, receiveNow: st.recv, lines: d.lines.map(l => ({ productId: l.productId, qty: l.qty, rate: l.rate, serials: String(l._ser || '').toUpperCase().split(/[\s,;]+/).filter(Boolean) })) }, { rid: PI.rid || (PI.rid = rid()) });
        toast('Saved as ' + r.purchaseId, 'ok'); try { localStorage.removeItem('ccPiOpen'); } catch (e) { } close(); piBadge();
        const cont = () => { if (PI.i + 1 < PI.drafts.length) { PI.i++; PI.id = null; PI.rid = null; piReview(PI); } else if (S.route === 'purchase') refresh(); };
        const its = (r.items || []).map(i => i.itemId).filter(Boolean);
        if (!its.length) return cont();
        openDialog('✓ ' + r.purchaseId, () => <Typography>{its.length} item(s) ma serial / ID banya. Have sticker print karo?</Typography>, { maxWidth: 'xs', onClose: cont, actions: c2 => <><Button onClick={() => { c2(); }}>Pachhi</Button><Button variant="contained" onClick={() => { c2(); work(() => printItemsNow(its)); }}>🖨 Sticker print karo</Button></> });
      })}>Approve &amp; add to stock</Button>
    </>
  });
}
function BillPanel({ PI }) {
  const [u, setU] = useState(null), [pdf, setPdf] = useState(false), [err, setErr] = useState('');
  useEffect(() => { let on = true, obj = ''; (async () => { try {
    let blob; if (PI.url) blob = await (await fetch(PI.url)).blob(); else { const url = await api('purimp.pdf', PI.id ? { impId: PI.id } : { mailId: PI.mailId }, { loader: false }); blob = await (await fetch(url)).blob(); }
    const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer()); if (!on) return; setPdf(String.fromCharCode(...head) === '%PDF-'); obj = URL.createObjectURL(blob); setU(obj);
  } catch (e) { if (on) setErr('Bill dekhadi nathi shakyo.'); } })(); return () => { on = false; if (obj) URL.revokeObjectURL(obj); }; }, []);
  if (err) return <Alert severity="warning">{err}</Alert>;
  if (!u) return <Alert severity="info">Bill load thay chhe…</Alert>;
  const view = h => pdf ? <iframe title="bill" src={u} style={{ width: '100%', height: h, border: '1px solid #cbd5e1', borderRadius: 8 }} /> : <Box sx={{ height: h, overflow: 'auto', border: '1px solid #cbd5e1', borderRadius: 2, bgcolor: '#f8fafc' }}><img src={u} alt="bill" style={{ width: '100%', display: 'block' }} /></Box>;
  return <Paper variant="outlined" sx={{ p: 1, borderColor: '#2563eb' }}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: .5 }}><b>👁 Vendor bill (aa jota jota serial barabar check karo)</b><Button size="small" variant="outlined" onClick={() => openDialog('Vendor bill', () => view('80vh'), { maxWidth: 'lg', actions: c => <Button onClick={c}>Close</Button> })}>🔍 Moto jovo</Button></Stack>
    {view('45vh')}
  </Paper>;
}
function Review({ d, st, PI }) {
  const [, setN] = useState(0); const re = () => setN(n => n + 1); st.redraw = re;
  useEffect(() => { let last = '', busy = false; const t = setInterval(async () => { if (busy || !st.save) return; const k = JSON.stringify([d.vendor, d.invoiceNo, d.invoiceDate, d.lines.map(l => [l.desc, l.qty, l.rate, l.productId, l._ser])]); if (k === last) { try { const v = localStorage.getItem('ccPiOpen'); if (v) localStorage.setItem('ccPiOpen', v.split('|')[0] + '|' + Date.now()); } catch (e) { } return; } busy = true; try { await st.save(true); last = k; } catch (e) { } busy = false; }, 5000); return () => clearInterval(t); }, []);
  useEffect(() => { d.lines.forEach((l, i) => { if (!l.productId && !l._tried) { l._tried = 1; piSuggest(d, i, re); } }); }, []);
  /* a bill reopened from "Saved for later" keeps only the product code: show the product's real name instead of CC-PRD-... */
  useEffect(() => { d.lines.forEach(l => { if (l.productId && /^CC-PRD-\d+$/i.test(String(l.pname || '').trim())) piProdName(l.productId).then(nm => { if (nm && l.productId && /^CC-PRD-\d+$/i.test(String(l.pname || '').trim())) { l.pname = nm.n; l.pcat = l.pcat || nm.c; re(); } }); }); }, []);
  const nSugg = d.lines.filter(l => l.productId && l.sugg).length;
  const [dup, setDup] = useState(null);
  useEffect(() => { let on = true; const t = setTimeout(async () => { const x = await findDupBill(d.vendor, d.invoiceNo); if (on) setDup(x); }, 400); return () => { on = false; clearTimeout(t); }; }, [d.invoiceNo, d.vendor]);
  const H = (k, v) => { d[k] = v; re(); };
  return <Stack gap={1.5}>
    {PI && (PI.url || PI.id || PI.mailId) && <BillPanel PI={PI} />}
    {d.copies > 1 && <Alert severity="info">This invoice came {d.copies} times in the PDF (Original + Transporter copy). Counted only once.</Alert>}
    {dup && <Alert severity="error" sx={{ fontWeight: 700 }}>{dupText(dup)}</Alert>}
    {d.warnings.map((w, i) => <Alert key={i} severity={/^(Photo bill|Aa bill no format)/.test(w) ? "warning" : "error"}>⚠ {w}</Alert>)}
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}><TextField fullWidth label="Vendor *" value={d.vendor} onChange={e => H('vendor', e.target.value)} /><TextField fullWidth label="Invoice No *" value={d.invoiceNo} onChange={e => H('invoiceNo', e.target.value)} /><TextField fullWidth type="date" label="Date *" InputLabelProps={{ shrink: true }} value={d.invoiceDate} onChange={e => H('invoiceDate', e.target.value)} /></Stack>
    <Chip sx={{ height: 'auto', '& .MuiChip-label': { whiteSpace: 'normal', py: .5 } }} label={<>Vendor GSTIN: {d.gstin || '-'} · Terms: {d.terms || '-'} · Order: {d.orderNo || '-'} · Grand Total: {d.grandTotal ? inr(d.grandTotal) : '-'} <i>(Previous Balance is NOT counted)</i></>} />
    {nSugg > 0 && <Alert severity="warning" action={<Button variant="contained" color="success" onClick={() => { d.lines.forEach(l => { if (l.productId && l.sugg) { l.sugg = 0; l.pname = String(l.pname || '').replace(PI_TAG, ''); } }); st.red = false; re(); }}>✓ Badha barabar</Button>}>{nSugg} line ma product jovanu baaki chhe. Niche naam joi lo, badha saacha hoy to "✓ Badha barabar" dabavo.</Alert>}
    {d.lines.map((l, i) => <LineCard key={i} l={l} red={st.red && (!l.productId || l.sugg)} re={re} />)}
    {serIssues(d).map((w, i) => <Alert key={'s' + i} severity="error" sx={{ fontWeight: 700 }}>🔑 {w}</Alert>)}
    <FormControlLabel sx={{ bgcolor: '#fef3c7', borderRadius: 2, pr: 1 }} control={<Checkbox color="warning" onChange={e => { st.serOk = e.target.checked; }} />} label={<b>Me badha serial number bill sathe akshar-akshar match karya chhe</b>} />
    <FormControlLabel control={<Checkbox defaultChecked onChange={e => { st.recv = e.target.checked; }} />} label="Goods are in my shop now (add to stock)" />
  </Stack>;
}
const PI_TAG = / \((suggested - confirm|chhelle bill mujab|pehla tame jodelu|serial thi malyu|andaj - tapaso)\)$/;
const serList = l => String(l._ser || '').toUpperCase().split(/[\s,;]+/).filter(Boolean);
function serIssues(d) {
  const out = [], seen = {};
  d.lines.forEach((l, i) => {
    const a = serList(l), nm = l.pname || l.desc;
    if (!a.length) return;
    if (a.length !== +l.qty) out.push(`${nm}: Qty ${l.qty} chhe pan serial ${a.length} chhe`);
    a.forEach(x => {
      if (x.length < 6) out.push(`${nm}: "${x}" bahu nano chhe`);
      if (/[^A-Z0-9\-\/]/.test(x)) out.push(`${nm}: "${x}" ma kharab akshar chhe`);
      if (seen[x] !== undefined) out.push(`Serial "${x}" be var chhe`); seen[x] = i;
    });
  });
  return out;
}
function LineCard({ l, red, re }) {
  const set = (k, v) => { l[k] = v; re(); };
  const phSave = async f => { if (!f) return; if (!l.productId) { l._pend = f; l._pendU = URL.createObjectURL(f); toast('Photo taiyar - product choose karo etle save thase', 'ok'); return re(); } try { toast('Photo save thay chhe...'); await uploadPhoto(l.productId, f); l._ph = 1; l._old = 0; l._upU = URL.createObjectURL(f); re(); } catch (e) { toast(e.message, 'bad'); } };
  const paste = async cb => { try { for (const it of await navigator.clipboard.read()) { const ty = it.types.find(x => /^image\//.test(x)); if (ty) return cb(new File([await it.getType(ty)], 'p.png', { type: ty })); } toast('Copy karelu photo nathi. Google ma photo par right-click → Copy image.', 'bad'); } catch (e) { toast('Paste mate "Allow" aapo', 'bad'); } };
  useEffect(() => { if (l.productId && l._pend && !l._ph) { const f = l._pend; l._pend = null; l._pendU = ''; (async () => { try { await uploadPhoto(l.productId, f); l._ph = 1; l._upU = URL.createObjectURL(f); } catch (e) { toast(e.message, 'bad'); } re(); })(); return; } if (!l.productId || l._chk === l.productId) return; l._chk = l.productId; loadThumbs([l.productId]).then(() => { if (S.thumbs[l.productId]) { if (!l._ph) { l._ph = 1; l._old = 1; } } re(); }, () => { }); }, [l.productId, l._pend]);
  const noPh = l.productId && !l._ph;
  useEffect(() => { if (!l.productId || l._lpFor === l.productId) return; l._lpFor = l.productId; l._lp = null; lastBuyPrice(l.productId).then(x => { if (l._lpFor === l.productId) { l._lp = x; re(); } }, () => { }); }, [l.productId]);
  const lp = l.productId && l._lp && l._lp.price > 0 && +l.rate > 0 ? l._lp : null, diff = lp ? (+l.rate - lp.price) / lp.price : 0;
  const onPaste = ev => { const it = [...((ev.clipboardData || {}).items || [])].find(x => /^image\//.test(x.type)); if (it) { ev.preventDefault(); phSave(it.getAsFile()); } else if (ev.target && ev.target.dataset && ev.target.dataset.pz) toast('Clipboard ma photo nathi. Google ma photo par right-click → Copy image karo.', 'bad'); };
  return <Paper variant="outlined" onPaste={onPaste} sx={{ p: 1.5, border: red ? '2px solid #dc2626' : (noPh ? '2px solid #f59e0b' : undefined) }}>
    <b>{l.productId ? String(l.pname || l.desc).replace(PI_TAG, '') : l.desc}</b>{l.productId && l.pcat && <Chip size="small" color="primary" variant="outlined" label={l.pcat} sx={{ ml: 1 }} />}{l.productId && <small style={{ color: '#6b7280' }}> &nbsp;(bill ma: {l.desc})</small>}<br /><Chip size="small" label={`HSN ${l.hsn || '-'} · GST ${l.gst ? l.gst + '%' : '-'}`} />
    {lp && Math.abs(diff) >= 0.1 && <Alert severity="warning" sx={{ mt: 1, fontWeight: 700 }}>⚠ Bhav ma moto farak: chhelli vaar {inr(lp.price)} ma lidhu hatu ({lp.id}), aa bill ma {inr(+l.rate)} - {Math.round(Math.abs(diff) * 100)}% {diff > 0 ? 'vadhare' : 'ochhu'}. Bill barabar chhe ke nahi jovo.</Alert>}
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} sx={{ mt: 1 }}><TextField type="number" label="Qty" value={l.qty} onChange={e => set('qty', +e.target.value || 0)} /><TextField type="number" label="Price each (without GST)" inputProps={{ step: 0.01 }} value={l.rate} onChange={e => set('rate', +e.target.value || 0)} /></Stack>
    <Stack direction="row" alignItems="center" gap={1} sx={{ mt: 1 }}><Typography sx={{ flex: 1 }}>Product in my stock *: {l.productId ? (l.sugg ? <span style={{ color: '#b45309' }}>⚠ <b>{String(l.pname || l.productId).replace(PI_TAG, '')}</b> (andaj che, tapaso)</span> : <>✓ <b>{l.pname || l.productId}</b></>) : <i>not chosen</i>}{l.productId ? <PiStock pid={l.productId} /> : null}</Typography>
      {l.productId && (isAdmin() || isAcct() || /nakul/i.test((S.user && S.user.name) || '')) && <Button size="small" variant="outlined" onClick={async () => { const cur = String(l.pname || '').replace(PI_TAG, ''); const nm = await promptBox('Product nu navu naam', 'Name', cur); if (!nm || nm.trim() === cur) return; work(async () => { const r = await api('prod.rename', { productId: l.productId, name: nm }, { rid: rid() }); l.pname = r.name; toast('Naam badlayu', 'ok'); re(); }); }}>✏️ Name</Button>}
      {l.productId && l.sugg ? <Button size="small" variant="contained" color="success" onClick={() => { l.sugg = 0; l.pname = String(l.pname || '').replace(PI_TAG, ''); re(); }}>✓ Haa, aa j product</Button> : null}<Button size="small" variant="contained" onClick={() => piPick(l, re)}>{l.productId ? 'Change' : 'Choose'}</Button><Button size="small" variant="outlined" onClick={() => piNew(l, re)}>+ New</Button></Stack>
    <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ my: 1, p: noPh || !l.productId ? 1 : 0, borderRadius: 1, bgcolor: noPh || !l.productId ? '#fffbeb' : undefined }}><small style={{ flex: 1, fontWeight: noPh ? 700 : 400 }}>{l._ph ? (l._old ? '✅ Aa product ma photo chhe' : '✅ Photo umeryo') : l._pend ? '✅ Photo taiyar (product choose karo etle save)' : '📷 Photo nathi - photo umero:'}{(l._pendU || l._upU || (l.productId && S.thumbs[l.productId])) && <img src={l._pendU || l._upU || S.thumbs[l.productId]} alt="" onClick={ev => window.open(ev.currentTarget.src, '_blank')} style={{ height: 72, width: 72, objectFit: 'contain', marginLeft: 8, borderRadius: 8, border: '1px solid #e5e7eb', background: '#fff', verticalAlign: 'middle', cursor: 'zoom-in' }} />}</small>
      <Button size="small" onClick={async () => phSave(await pickFile(true))}>📷 Camera</Button><Button size="small" onClick={async () => phSave(await pickFile(false))}>🖼 Gallery</Button>
      <Button size="small" href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(l.desc)}`} target="ccgimg" rel="noopener">🔍 Google</Button><Button size="small" onClick={() => paste(phSave)}>📋 Paste</Button>
      <Box data-pz="1" tabIndex={0} contentEditable suppressContentEditableWarning onInput={e => { e.currentTarget.innerText = ''; }} sx={{ flexBasis: '100%', border: '2px dashed #f59e0b', borderRadius: 1, p: 1, textAlign: 'center', fontSize: 13, color: '#92400e', cursor: 'text', outline: 'none', '&:focus': { bgcolor: '#fef3c7', borderColor: '#d97706' } }}>📋 Ahi click karo, pachi Ctrl+V (mobile: lamba dabavi Paste) dabavo - photo aapo-aap aavi jase</Box></Stack>
    {l.serHit && <Alert severity="error" sx={{ mt: 1, fontWeight: 700 }}>⛔ Aa serial ERP ma pehla thi chhe - aa maal pehla thi purchase ma lidhelu lage chhe, Approve nahi thay: {l.serHit}</Alert>}
    <Button size="small" sx={{ mt: 1, mr: 1 }} onClick={() => { const have = piSplit(l._ser), need = Math.max(0, Math.floor(+l.qty || 0) - have.length); if (!need) return toast('Serial pehla thi puri chhe.', 'ok'); set('_ser', have.concat(makeOwnSerials(need, have)).join('\n')); toast(need + ' serial banavya. Save pachhi sticker print karo.', 'ok'); }}>🔢 Serial banavo (potana)</Button>
    <Button size="small" sx={{ mt: 1 }} onClick={() => openScanner(c => { const cur = String(l._ser || '').trim(); set('_ser', (cur ? cur + '\n' : '') + c); toast('Serial umeryo: ' + c, 'ok'); }, 'Scan serial / barcode')}>📷 Serial scan karo</Button>
    <TextField fullWidth multiline minRows={2} color="warning" focused sx={{ mt: 1, '& textarea': { fontFamily: 'monospace', fontWeight: 700, fontSize: 16, letterSpacing: 1 }, bgcolor: '#fffbeb' }} helperText={`Serial: ${serList(l).length} / Qty ${l.qty}  ·  bill sathe akshar-akshar match karo (0 ane O, 1 ane I dhyan thi)`} label={<>🔑 SERIAL NUMBERS (one per line){l.serialCand && l.serialCand.length ? <span style={{ color: '#b45309' }}> ⚠ read from bill - please confirm</span> : null}</>} value={l._ser} onChange={e => set('_ser', e.target.value.toUpperCase())} inputProps={{ style: { textTransform: 'uppercase' } }} />
  </Paper>;
}
/* last purchase price of this product (without GST), for the "big price difference" warning. Read only. */
const LPC = {};
async function lastBuyPrice(pid) {
  if (LPC[pid] !== undefined) return LPC[pid];
  const r = await supaSelect('erp_purchase_items', { select: 'purchaseid,purchaseprice', filter: { productid: 'eq.' + pid, purchaseprice: 'gt.0' }, order: '_row.desc', limit: 1 });
  const x = r.rows[0]; return (LPC[pid] = x ? { id: x.purchaseid, price: +x.purchaseprice || 0 } : null);
}
/* suggest only when every model code of the bill line (B760M, 14700F...) is in the product name/model: H610M must not match B760M */
function piModelOk(desc, p) {
  const have = String((p.Name || '') + ' ' + (p.Model || '')).toUpperCase().replace(/[^A-Z0-9]/g, ' ');
  return String(desc).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(t => /\d/.test(t) && /[A-Z]/.test(t) && !/^\d+(GB|TB|MB|W|MM|M|MTR|TH|ND|RD|ST|PCS|NOS)$/.test(t)).every(t => (' ' + have + ' ').includes(' ' + t + ' ') || have.replace(/ /g, '').includes(t));
}
/* remember: this supplier's bill item name -> the stock product the owner chose (this browser only). Used next time as a suggestion. */
const PMK = 'ccPiMap', pmKey = (d, desc) => String(d.gstin || d.vendor || '').toUpperCase().replace(/[^A-Z0-9]/g, '') + '|' + String(desc || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function piMapGet() { try { return JSON.parse(localStorage.getItem(PMK) || '{}') || {}; } catch (e) { return {}; } }
function piMapSave(d) { try { const m = piMapGet(); d.lines.forEach(l => { if (l.productId && l.desc) m[pmKey(d, l.desc)] = { id: l.productId, n: String(l.pname || l.productId).replace(PI_TAG, ''), c: l.pcat || '' }; }); localStorage.setItem(PMK, JSON.stringify(m)); } catch (e) { } }
/* Name link learned from bills the owner already approved (saved on the server, so it works on every PC / phone).
   Same vendor + same bill name -> the product he chose that time. Read only. */
let PI_LINKS = null, PI_LINKS_AT = 0;
async function piLinks() {
  if (PI_LINKS && Date.now() - PI_LINKS_AT < 120000) return PI_LINKS;
  const m = {};
  try {
    for (let off = 0; off < 5000; off += 1000) {
      const r = await supaSelect('erp_purimp', { select: 'vendor,vendorgstin,linesjson', filter: { status: 'eq.Approved' }, limit: 1000, offset: off, order: '_row' });
      (r.rows || []).forEach(x => {
        let ls = []; try { ls = JSON.parse(x.linesjson || '[]'); } catch (e) { }
        ls.forEach(l => { if (!l.productId || !l.desc) return; const dk = pmNz(l.desc); [x.vendorgstin, x.vendor].forEach(v => { if (pmNz(v)) m[pmNz(v) + '|' + dk] = l.productId; }); (m['*|' + dk] = m['*|' + dk] || {})[l.productId] = 1; });
      });
      if ((r.rows || []).length < 1000) break;
    }
  } catch (e) { }
  PI_LINKS = m; PI_LINKS_AT = Date.now(); return m;
}
async function piProdName(pid) {
  try { const r = await supaSelect('erp_product_master', { select: 'productid,name,category', filter: { productid: 'eq.' + pid }, limit: 1 }); const x = (r.rows || [])[0]; if (x && x.name) return { n: x.name, c: x.category || '' }; } catch (e) { }
  try { const r = await api('scan', { code: pid }, { loader: false }); const x = r && r.product; if (x && x.Name) return { n: x.Name, c: x.Category || '' }; } catch (e) { }   // fallback: the ERP server itself
  return null;
}
/* every bill serial that is already in the ERP (a purchase of it was already taken) */
async function piSerHits(l) {
  const codes = serList(l).filter(x => x.length >= 6).slice(0, 60), hit = [];
  await Promise.all(codes.map(async c => { try { const r = await api('scan', { code: c }, { loader: false }); if (r && r.kind === 'ITEM' && r.item && r.item.productId) hit.push({ c, it: r.item }); } catch (e) { } }));
  return hit;
}
async function piSuggest(d, i, re) {   // fills a suggestion only; nothing is saved until the owner presses Approve
  const l = d.lines[i];
  /* 1) serial already in ERP -> that serial's product, whatever the bill calls it (and a warning: this piece was bought before) */
  try {
    const its = await piSerHits(l);
    if (its.length) {
      const cnt = {}; its.forEach(x => { cnt[x.it.productId] = (cnt[x.it.productId] || 0) + 1; });
      const pid = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0], first = its.find(x => x.it.productId === pid).it;
      l.productId = pid; l.pname = (first.productName || pid) + ' (serial thi malyu)'; l.pcat = l.pcat || ''; l.sugg = 0;
      l.serHit = its.map(x => x.c + ' → ' + (x.it.purchaseId ? x.it.purchaseId + ', ' : '') + (x.it.status || 'ERP ma pehla thi')).join(' | ');
      re(); return;
    }
  } catch (e) { }
  /* 2) the owner joined this same bill name from this same vendor before -> same product (shown green, he can still Change) */
  try {
    const L = await piLinks(), dk = pmNz(l.desc), pid = L[pmNz(d.gstin) + '|' + dk] || L[pmNz(d.vendor) + '|' + dk];
    if (pid) { const nm = await piProdName(pid); if (nm) { l.productId = pid; l.pname = nm.n + ' (pehla tame jodelu)'; l.pcat = nm.c; l.sugg = 0; re(); return; } }
    const any = L['*|' + dk] && Object.keys(L['*|' + dk]);
    if (any && any.length === 1) { const nm = await piProdName(any[0]); if (nm) { l.productId = any[0]; l.pname = nm.n + ' (andaj - tapaso)'; l.pcat = nm.c; l.sugg = 1; re(); return; } }
  } catch (e) { }
  /* 3) this browser's memory, then the closest product by model code: always a guess to confirm */
  const mm = piMapGet()[pmKey(d, l.desc)];
  if (mm && mm.id) { l.productId = mm.id; l.pname = mm.n + ' (chhelle bill mujab)'; l.pcat = mm.c; l.sugg = 1; re(); return; }
  try {
    const cand = await piCands(l.desc), r = rank(l.desc, cand);
    if (r[0] && r[0].sure) { const p = r[0].p; l.productId = p.ProductID; l.pname = p.Name + ' (andaj - tapaso)'; l.pcat = p.Category || ''; l.sugg = 1; re(); }
  } catch (e) { }
}
/* product candidates for a bill name: search by each model code and the first words, joined */
async function piCands(desc) {
  const t = String(desc || '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(x => x.length > 1 && !/^(NOS|PCS)$/.test(x));
  const codes = t.filter(x => /\d/.test(x) && /[A-Z]/.test(x)), qs = [...codes.slice(0, 3), t.slice(0, 3).join(' '), t.slice(0, 2).join(' '), t.slice(1, 3).join(' ')].filter(Boolean);
  const all = {}; await Promise.all([...new Set(qs)].map(async q => { try { (await api('prod.quick', { q }, { loader: false }) || []).forEach(p => { all[p.ProductID] = p; }); } catch (e) { } }));
  return Object.values(all);
}
function PickBody({ l, onPick }) {
  const [q, setQ] = useState(l.desc.split(' ').slice(0, 2).join(' ')), [r, setR] = useState(null);
  const run = useRef(debounce(async v => {
    try {
      const qs = String(v || '').replace(/[^A-Za-z0-9 .+\-]/g, ' ').trim().split(/\s+/).filter(Boolean); let x = [];
      const tries = []; for (let n = qs.length; n >= 1; n--) tries.push(qs.slice(0, n).join(' ')); qs.slice(1).forEach(w => { if (w.length > 1) tries.push(w); });
      for (const t of tries) { x = await api('prod.quick', { q: t }, { loader: false }); if (x.length) break; }
      setR(x);
    } catch (e) { setR([]); }
  }, 250)).current;
  useEffect(() => { piCands(l.desc).then(c => { if (c.length) setR(c); else run(q); }, () => run(q)); }, []);
  const rk = r ? rank(l.desc, r) : [];
  return <Stack gap={1}><TextField autoFocus placeholder="Search product" value={q} onChange={e => { setQ(e.target.value); run(e.target.value); }} />
    <small style={{ color: '#6b7280' }}>Bill ma: <b>{l.desc}</b> · ⭐ = bill sathe sauthi najik</small>
    {r === null ? <Skel /> : rk.length ? rk.map(({ p, near }) => <Paper key={p.ProductID} variant="outlined" sx={{ p: 1.2, cursor: 'pointer', borderColor: near ? '#16a34a' : undefined, borderWidth: near ? 2 : 1 }} onClick={() => onPick(p)}>{near && <Chip size="small" color="success" label="⭐ najik" sx={{ mr: 1 }} />}<b>{p.Name}</b>{p.Model && <b style={{ color: '#4b5563' }}> · {p.Model}</b>}<br /><Chip size="small" label={`${p.Brand || ''} ${p.Category} · ${p.TrackingType}`} /></Paper>) : <i>Product nathi malyu. Search ma ek j shabd lakho (jem ke Speaker) athva "+ New" vapro.</i>}</Stack>;
}
function piPick(l, re) {
  const dl = openDialog('Choose product', () => <PickBody l={l} onPick={p => { l.productId = p.ProductID; l.pname = p.Name; l.pcat = p.Category || ''; l.sugg = 0; dl.close(); re(); }} />, { maxWidth: 'sm' });
}
const BR = ['HP', 'Dell', 'Lenovo', 'Acer', 'ASUS', 'Apple', 'MSI', 'LG', 'Samsung', 'Zebronics', 'Logitech', 'Intel', 'AMD', 'Gigabyte', 'Crucial', 'Kingston', 'WD', 'Seagate', 'Consistent', 'EVM', 'TP-Link', 'D-Link', 'Epson', 'Canon', 'Brother', 'Frontech', 'Ant Esports', 'Cosmic Byte', 'iBall', 'Portronics', 'Lapcare', 'Hikvision', 'CP Plus', 'Quantum'];
function NewBody({ v }) {
  const [, setN] = useState(0); const set = (k, x) => { v[k] = x; setN(n => n + 1); };
  const setPh = f => { if (!f) return; v.phf = f; v.phu = URL.createObjectURL(f); setN(n => n + 1); };
  return <Stack gap={2} sx={{ pt: 1 }} onPaste={ev => { const it = [...((ev.clipboardData || {}).items || [])].find(x => /^image\//.test(x.type)); if (it) { ev.preventDefault(); setPh(it.getAsFile()); } }}>
    <TextField label="Name *" value={v.n} onChange={e => set('n', e.target.value)} />
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}><Autocomplete freeSolo fullWidth options={BR} value={v.b} onInputChange={(e, x) => set('b', x)} renderInput={p => <TextField {...p} label="Brand" />} /><TextField fullWidth label="Model (alag model alag product)" placeholder="e.g. TRANSFORMER, K20" value={v.m} onChange={e => set('m', e.target.value)} /></Stack>
    <Box><Typography variant="subtitle2">Photo (saathe j umero)</Typography><Stack direction="row" gap={1} flexWrap="wrap" alignItems="center">
      <Button size="small" variant="outlined" onClick={async () => setPh(await pickFile(true))}>📷 Camera</Button><Button size="small" variant="outlined" onClick={async () => setPh(await pickFile(false))}>🖼 Gallery</Button>
      <Button size="small" variant="outlined" href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(v.desc)}`} target="ccgimg" rel="noopener">🔍 Google</Button>
      <Button size="small" variant="outlined" onClick={async () => { try { for (const it of await navigator.clipboard.read()) { const ty = it.types.find(x => /^image\//.test(x)); if (ty) return setPh(new File([await it.getType(ty)], 'p.png', { type: ty })); } toast('Copy karelu photo nathi.', 'bad'); } catch (e) { toast('Paste mate "Allow" aapo', 'bad'); } }}>📋 Paste</Button>
      {v.phu && <><img src={v.phu} alt="" style={{ height: 48, borderRadius: 8, border: '1px solid #e5e7eb' }} /> ✅</>}</Stack></Box>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}><TextField select fullWidth label="Category" value={v.c} onChange={e => { set('c', e.target.value); if (!v._tt) set('t', trkByCat(e.target.value)); }}>{S.boot.categories.map(c => <MenuItem key={c} value={c}>{c}</MenuItem>)}</TextField>
      <TextField select fullWidth label="Tracking" value={v.t} onChange={e => { v._tt = 1; set('t', e.target.value); }}><MenuItem value="SERIAL">Serial number</MenuItem><MenuItem value="ITEMID">Item ID (serial optional)</MenuItem><MenuItem value="QTY">Quantity only</MenuItem></TextField></Stack>
  </Stack>;
}
function piNew(l, re) {
  const dtok = l.desc.split(/\s+/), gb = BR.find(b => dtok.some(t => t.toLowerCase() === b.toLowerCase())) || '', gm = (dtok.filter(t => /\d/.test(t) && /[A-Za-z]/.test(t) && !/^\d+(GB|TB|MB|W|MM|M|MTR)$/i.test(t)).join(' ') || '');
  const v = { n: l.desc.slice(0, 120), b: gb, m: gm, c: S.boot.categories[0], t: trkByCat(S.boot.categories[0]), desc: l.desc, phf: l._pend || null, phu: l._pendU || '' };
  openDialog('New product from bill', () => <NewBody v={v} />, {
    maxWidth: 'sm', actions: close => <><Button color="inherit" onClick={close}>Cancel</Button><Button variant="contained" onClick={() => work(async () => {
      /* before making a new product: is the same thing already in stock under another name? */
      if (!v._dupOk) {
        const look = [v.n, v.b, v.m].filter(Boolean).join(' '), cand = await piCands(look + ' ' + l.desc);
        const sim = rank(look, cand).filter(x => x.score >= 3 && (x.codesHit > 0 || (x.codes === 0 && x.wordsHit >= 2))).slice(0, 4);
        if (sim.length) {
          const pick = await piAskSame(sim.map(x => x.p), l.desc);
          if (pick === undefined) return;
          if (pick) { l.productId = pick.ProductID; l.pname = pick.Name; l.pcat = pick.Category || ''; l.sugg = 0; close(); re(); toast('Navu product na banavyu - juna "' + pick.Name + '" sathe jodyu', 'ok'); return; }
          v._dupOk = 1;
        }
      }
      const r = await api('prod.save', { name: v.n, brand: v.b, model: v.m, category: v.c, trackingType: v.t, reorderLevel: 0, sellPrice: 0, costPrice: l.rate });
      if (v.phf === l._pend) { l._pend = null; l._pendU = ''; }
      l.productId = r.id; l.pname = v.n; l.pcat = v.c || ''; l.sugg = 0;
      if (v.phf) { try { await uploadPhoto(r.id, v.phf); l._ph = 1; } catch (er) { toast('Product banyo, pan photo na chadyo: ' + er.message, 'bad'); } }
      close(); re();
    })}>Create</Button></>
  });
}

/* "+ New" safety: show the look-alike products first. Returns the product to use, null = make new anyway, undefined = cancel */
function piAskSame(list, desc) {
  return new Promise(res => {
    let done = false; const fin = v => { if (done) return; done = true; dl.close(); res(v); };
    const dl = openDialog('Aavu product pehla thi chhe - e j chhe?', () => <Stack gap={1}>
      <Alert severity="warning">Bill ma: <b>{desc}</b>. Navu product banavta pehla jovo: niche nu koi e j hoy to tena par dabavo, etle stock ek j jagya e rahe (duplicate na bane).</Alert>
      {list.map(p => <Paper key={p.ProductID} variant="outlined" sx={{ p: 1.2, cursor: 'pointer' }} onClick={() => fin(p)}><b>{p.Name}</b>{p.Model && <b style={{ color: '#4b5563' }}> · {p.Model}</b>}<br /><Chip size="small" label={`${p.Brand || ''} ${p.Category || ''} · ${p.TrackingType || ''}`} /> <Button size="small" variant="contained" sx={{ ml: 1 }}>Aa j chhe</Button></Paper>)}
    </Stack>, { maxWidth: 'sm', onClose: () => { if (!done) { done = true; res(undefined); } }, actions: () => <><Button color="inherit" onClick={() => fin(undefined)}>Cancel</Button><Button color="warning" variant="outlined" onClick={() => fin(null)}>Na, aa navu j product chhe</Button></> });
  });
}

/* ---------- bills from Gmail + saved-for-later ---------- */
function MailBody({ close }) {
  const [r, setR] = useState(null), [err, setErr] = useState('');
  const draw = () => api('purimp.inbox', {}, { loader: false }).then(setR, e => setErr(e.message));
  useEffect(() => { draw(); }, []);
  MailBody.reload = draw;
  if (err) return /Gmail is not allowed/i.test(err) ? <Alert severity="warning">ERP ne haju Gmail vanchvani permission nathi. Ek vaar Google ma "Allow" karvu padse - Claude ne puchho, steps aapse. Tyan sudhi bill PDF download kari "📄 Import bill" thi umero.</Alert> : <Alert severity="error">{err}</Alert>;
  if (!r) return <Skel />;
  return <Stack gap={1}>
    <Alert severity="info">Mail is checked by itself every 1 hour. Only PDF bills are taken. No mail is changed or deleted.</Alert>
    {r.pending.length > 0 && <><Typography variant="h6" fontWeight={800}>Saved for later</Typography>{r.pending.map(x => <Paper key={x.id} variant="outlined" sx={{ p: 1.5 }}><b>{x.vendor}</b> · {x.invoiceNo}<br /><Chip size="small" label={`${x.date || '-'} · ${x.total ? inr(x.total) : ''}`} /><Box sx={{ textAlign: 'right' }}><Button size="small" variant="contained" onClick={() => work(async () => { await piOpenPending(x.id); close(); })}>Open</Button></Box></Paper>)}</>}
    <Typography variant="h6" fontWeight={800}>⏳ Baaki - Gmail na nava bill ({r.mail.length})</Typography>
    {r.mail.length ? r.mail.map(x => <Paper key={x.id} variant="outlined" sx={{ p: 1.5 }}><b>{x.subject || '(no subject)'}</b><br /><Chip size="small" label={`${x.from} · ${x.date}`} /><br /><small>📄 {x.file}</small>
      <Stack direction="row" justifyContent="flex-end" gap={1} sx={{ mt: 1 }}><Button size="small" onClick={() => work(async () => { await api('purimp.mailignore', { id: x.id }); draw(); piBadge(); })}>Not a bill</Button>
        <Button size="small" variant="contained" color="success" onClick={() => work(async () => { setPiHint({ from: x.from }); try { await piFromServer({ mailId: x.id }); } finally { setPiHint({}); } close(); })}>Open bill</Button></Stack></Paper>) : <i>No new bill in mail.</i>}
    <PiDone />
  </Stack>;
}

/* bills already entered from Gmail (read only), newest first */
function PiDone() {
  const [r, setR] = useState(null);
  useEffect(() => { supaSelect('erp_purimp', { select: 'impid,vendor,invoiceno,invoicedate,purchaseid,status,approvedat', filter: { status: 'eq.Approved' }, order: '_row.desc', limit: 15 }).then(x => setR(x.rows || []), () => setR([])); }, []);
  if (!r || !r.length) return null;
  return <><Typography variant="h6" fontWeight={800} sx={{ mt: 1 }}>✓ Entry thai gayu (chhella {r.length})</Typography>
    {r.map(x => <Paper key={x.impid} variant="outlined" sx={{ p: 1, bgcolor: '#f0fdf4' }}>✓ <b>{x.vendor}</b> · {x.invoiceno} <Chip size="small" color="success" variant="outlined" label={(x.purchaseid || '') + (x.invoicedate ? ' · ' + x.invoicedate : '')} /></Paper>)}</>;
}

/* products that look like the same item under two names - only a list for the owner; nothing is changed or merged */
async function allOf(table, select) { let out = [], off = 0; for (;;) { const r = await supaSelect(table, { select, limit: 1000, offset: off, order: '_row' }); out = out.concat(r.rows || []); if ((r.rows || []).length < 1000) break; off += 1000; } return out; }
function DupBody() {
  const [g, setG] = useState(null), [err, setErr] = useState('');
  useEffect(() => { (async () => {
    const [pm, st] = await Promise.all([allOf('erp_product_master', 'productid,name,model,brand,category,active'), allOf('erp_stock_register', 'productid,available,physical').catch(() => [])]);
    const sm = {}; st.forEach(x => { sm[x.productid] = x; });
    setG(dupGroups(pm.map(x => ({ ProductID: x.productid, Name: x.name, Model: x.model, Brand: x.brand, Category: x.category, Active: x.active, st: sm[x.productid] }))));
  })().catch(e => setErr(e.message)); }, []);
  if (err) return <Alert severity="error">{err}</Alert>;
  if (!g) return <Skel />;
  if (!g.length) return <i>Duplicate jeva product nathi malya.</i>;
  return <Stack gap={1}><Alert severity="info">Aa {g.length} jutha ma product nu naam juda chhe pan model ke shabdo sarkha chhe. Kai badlayu nathi. Kayo rakhvo te tame nakki karo; pachhi bill ma hamesha e j product choose karo.</Alert>
    {g.map(x => <Paper key={x.key} variant="outlined" sx={{ p: 1.2 }}>{x.items.map(p => <div key={p.ProductID}>• <b>{p.Name}</b> <small style={{ color: '#6b7280' }}>{p.ProductID} · stock {p.st ? (+p.st.available || 0) : 0}</small></div>)}</Paper>)}</Stack>;
}
export function dupProducts() { openDialog('Duplicate jeva product (faqt jovanu)', () => <DupBody />, { maxWidth: 'md', actions: close => <Button onClick={close}>Close</Button> }); }

/* ---------- saved-for-later bills ---------- */
function PendBody({ close }) {
  const [r, setR] = useState(null), [err, setErr] = useState('');
  const draw = () => api('purimp.inbox', {}, { loader: false }).then(x => { setR(x); piBadge(); }, e => setErr(e.message));
  useEffect(() => { draw(); }, []);
  if (err) return <Alert severity="error">{err}</Alert>;
  if (!r) return <Skel />;
  if (!r.pending.length) return <i>Koi pending bill nathi.</i>;
  return <Stack gap={1}>{r.pending.map(x => <Paper key={x.id} variant="outlined" sx={{ p: 1.5 }}>
    <b>{x.vendor}</b> · {x.invoiceNo}<br /><Chip size="small" label={`${x.date || '-'} · ${x.total ? inr(x.total) : ''}`} />
    <PendCheck x={x} onDone={draw} />
    <Stack direction="row" justifyContent="flex-end" gap={1} sx={{ mt: 1 }}>
      <Button size="small" color="error" onClick={() => work(async () => { if (!(await confirmBox('Aa bill delete karvu? (' + x.vendor + ' ' + x.invoiceNo + ')'))) return; await api('purimp.reject', { id: x.id, reason: 'Pending list mathi delete karyu' }); toast('Delete thayu', 'ok'); await draw(); })}>🗑 Delete</Button>
      <Button size="small" variant="outlined" onClick={() => work(async () => { await piReread(x.id, x.invoiceNo); close(); })}>🔄 Fari vancho</Button>
      <Button size="small" variant="contained" onClick={() => work(async () => { close(); await piOpenPending(x.id); })}>Open</Button></Stack></Paper>)}</Stack>;
}
/* Was this pending bill already taken in Purchase by hand? Same vendor + bill number, or a serial of the bill already in the ERP.
   Only shows it; the owner decides (one tap Reject). Nothing is removed by itself. */
function PendCheck({ x, onDone }) {
  const [c, setC] = useState(null);
  useEffect(() => { let on = true; (async () => {
    const bill = await findDupBill(x.vendor, x.invoiceNo);
    let sers = [];
    try { const r = await supaSelect('erp_purimp', { select: 'linesjson', filter: { impid: 'eq.' + x.id }, limit: 1 }); const ls = JSON.parse(((r.rows || [])[0] || {}).linesjson || '[]'); ls.forEach(l => String(l.serial || '').toUpperCase().split(/[\s,;]+/).filter(z => z.length >= 6).forEach(z => sers.push(z))); } catch (e) { }
    const hits = (await Promise.all(sers.slice(0, 30).map(async z => { try { const h = await serialFindDb(z); return h ? { z, h } : null; } catch (e) { return null; } }))).filter(Boolean);
    if (on) setC({ bill, hits, n: sers.length });
  })(); return () => { on = false; }; }, [x.id]);
  if (!c) return <div><small style={{ color: '#6b7280' }}>Purchase ma pehla thi chhe ke nahi te tapasu chhu...</small></div>;
  if (!c.bill && !c.hits.length) return <div><Chip size="small" color="success" variant="outlined" label={'✓ Navu bill - purchase ma nathi' + (c.n ? ' (serial pan navi)' : '')} sx={{ mt: .5 }} /></div>;
  const why = c.bill ? 'Aa bill number purchase ma pehla thi chhe: ' + c.bill.id + (c.bill.date ? ' · ' + c.bill.date : '') : c.hits.length + ' serial ERP ma pehla thi chhe (' + c.hits.slice(0, 2).map(h => h.z + (h.h.status ? ' ' + h.h.status : '')).join(', ') + ')';
  return <Alert severity="error" sx={{ mt: 1, fontWeight: 700 }} action={<Button size="small" color="error" variant="contained" onClick={() => work(async () => { if (!(await confirmBox('Aa bill ni purchase pehla thi thai gayi chhe. Pending mathi kadhi nakhu (Reject)? Purchase ma kai nahi badlay.'))) return; await api('purimp.reject', { id: x.id, reason: 'Purchase pehla thi: ' + (c.bill ? c.bill.id : 'serial ERP ma') }); toast('Pending mathi kadhyu', 'ok'); onDone && onDone(); })}>Reject</Button>}>⛔ Purchase pehla thi thai gayi: {why}</Alert>;
}
export function pendingBills() { openDialog('Pending bills (Save for later)', close => <PendBody close={close} />, { maxWidth: 'sm', actions: close => <Button onClick={close}>Close</Button> }); }
export function mailBills() {
  openDialog('Bills from mail', close => <MailBody close={close} />, {
    maxWidth: 'md', actions: close => <><Button onClick={close}>Close</Button><Button variant="contained" onClick={() => work(async () => { const r = await api('purimp.mailcheck', {}); toast(r.added ? r.added + ' new bill(s) found' : 'No new bill', 'ok'); if (MailBody.reload) await MailBody.reload(); piBadge(); })}>🔄 Check mail now</Button></>
  });
}
/* open one Gmail bill from the new-bill popup */
/* 30 Dec (owner's yes): how many of this product are already in the shop, shown beside the chosen product (read only) */
const PI_STK = {};
function piStock(pid) { if (!PI_STK[pid]) PI_STK[pid] = api('scan', { code: pid }, { loader: false }).then(r => (r && r.product && r.product.stock) || null).catch(() => { delete PI_STK[pid]; return null; }); return PI_STK[pid]; }
function PiStock({ pid }) {
  const [s, setS] = useState(null);
  useEffect(() => { let on = true; setS(null); piStock(pid).then(x => on && setS(x)); return () => { on = false; }; }, [pid]);
  if (!s) return null;
  const free = Math.floor(+s.available || 0), res = Math.floor(+s.reserved || 0);
  return <Chip component="span" size="small" color={free > 0 ? 'info' : 'default'} sx={{ ml: 1, fontWeight: 700 }} label={'📦 Agal stock ma: ' + free + (res ? ' (+' + res + ' bill ma)' : '')} />;
}
export function openMailBill(id, from) { return work(async () => { setPiHint({ from }); try { await piFromServer({ mailId: id }); } finally { setPiHint({}); } }); }
async function piFromServer(q) {
  if (q && q.mailId) { try { window.dispatchEvent(new CustomEvent('ccbillopen', { detail: q.mailId })); } catch (e) { } }   /* 30 Dec: opened bill leaves the red count */
  const url = await api('purimp.pdf', q, { loader: true }), blob = await (await fetch(url)).blob();
  const pages = await piPdfPages(blob), drafts = piParsePages(pages).filter(d => d.lines.length || d.invoiceNo);
  if (!drafts.length) throw new Error('Could not read text from this PDF (maybe a scanned photo). Use "New purchase" for this bill.');
  piReview({ drafts, i: 0, hash: await piSha(blob), mailId: q.mailId, name: 'mail.pdf' });
}
/* read the saved PDF of a pending bill again with the latest reader (same pending entry is updated, nothing new is made) */
async function piReread(id, inv) {
  const url = await api('purimp.pdf', { impId: id }, { loader: true }), blob = await (await fetch(url)).blob();
  const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer()), isPdf = String.fromCharCode(...head) === '%PDF-';
  if (!isPdf) {   /* the saved bill is a photo, not a PDF: read it with the photo reader */
    const typ = head[0] === 0x89 ? 'image/png' : 'image/jpeg', f = new File([blob], 'bill.' + (typ === 'image/png' ? 'png' : 'jpg'), { type: typ });
    const r = await api('pur.scan', { dataUrl: await shrinkImage(f, 1600, 0.8) }, { loader: true });
    const lines = (r.lines || []).map(l => ({ desc: l.name, hsn: '', gst: '', qty: l.qty, rate: l.price, amount: Math.round(l.qty * l.price * 100) / 100, serialCand: [], _ser: (l.serials || []).join('\n'), productId: l.productId, pname: l.name, _tried: 1 }))
      .concat((r.pending || []).map(u => ({ desc: u.text, hsn: '', gst: '', qty: u.qty, rate: u.price, amount: Math.round(u.qty * u.price * 100) / 100, serialCand: [], _ser: (u.serials || []).join('\n'), productId: '' })));
    if (!lines.length) throw new Error('Aa bill photo che ane AI vanchi na shakyu. "Open" dabavi hath thi sudharo.');
    return piReview({ drafts: [{ vendor: r.vendor || '', gstin: '', invoiceNo: r.billNo || inv || '', invoiceDate: r.date || '', terms: '', orderNo: '', subtotal: 0, sgst: 0, cgst: 0, igst: 0, grandTotal: 0, copies: 1, lines, warnings: ['Photo bill chhe - badhi vigat check karo.'] }], i: 0, id, firstId: id, hash: '' });
  }
  const all = piParsePages(await piPdfPages(blob)).filter(d => d.lines.length || d.invoiceNo);
  const nz = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const d = all.find(z => nz(z.invoiceNo) === nz(inv)) || all[0];
  if (!d) throw new Error('Aa PDF mathi lakhan vanchai nathi. "Open" kari hath thi sudharo.');
  piReview({ drafts: [d], i: 0, id, firstId: id, hash: '' });
}
export async function piOpenPending(id) {
  const x = await api('purimp.get', { id }, { loader: true });
  const d = { vendor: x.vendor, gstin: x.gstin, invoiceNo: x.invoiceNo, invoiceDate: x.date, terms: x.terms, orderNo: '', subtotal: x.subtotal, sgst: x.tax, cgst: 0, igst: 0, grandTotal: x.grandTotal, copies: x.copies || 1, warnings: x.note ? [x.note] : [],
    lines: x.lines.map(l => ({ desc: l.desc, hsn: l.hsn, gst: l.gst, qty: l.qty, rate: l.rate, amount: l.amount, _ser: l.serial, serialCand: [], productId: l.productId, pname: l.productId, _tried: !!l.productId, sugg: l.productId ? 1 : 0 })) };
  piReview({ drafts: [d], i: 0, id, firstId: id, hash: '' });
}
