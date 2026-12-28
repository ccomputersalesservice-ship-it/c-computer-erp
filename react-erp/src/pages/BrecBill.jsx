/* Build Record -> Customer bill (WITHOUT stock).
   AI reads each part photo (brand / model / serial), the owner checks the lines, then an A4 bill opens to print / PDF.
   Nothing is saved and stock is not touched. The shop (stock) bill is the separate "Sales Entry banavo" -> POS flow. */
import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, Stack, TextField, Typography, Paper } from '@mui/material';
import { api, toast, isAdmin } from '../lib/core.js';
import { openDialog, barcodeFromImage } from '../lib/ui.jsx';
import { printInvoice } from '../docs/invoice.jsx';
import { openBrecSale } from './BrecSale.jsx';

const SKIP = /^(challan|hisab bill)$/i;
/* brand guessed from the part / model words (used when the photo is missing or AI gave no brand) */
const BRANDS = [[/\bevm\b/i, 'EVM'], [/zebr\w*/i, 'Zebronics'], [/\bintel\b/i, 'Intel'], [/\bamd\b|\bryzen\b/i, 'AMD'], [/gigabyte/i, 'Gigabyte'], [/\basus\b/i, 'Asus'], [/\bmsi\b/i, 'MSI'], [/asrock/i, 'ASRock'], [/biostar/i, 'Biostar'], [/crucial/i, 'Crucial'], [/kingston/i, 'Kingston'], [/adata/i, 'Adata'], [/corsair/i, 'Corsair'], [/samsung/i, 'Samsung'], [/hynix/i, 'Hynix'], [/transcend/i, 'Transcend'], [/\bwd\b|western ?digital/i, 'WD'], [/seagate/i, 'Seagate'], [/toshiba/i, 'Toshiba'], [/cooler ?master/i, 'Cooler Master'], [/ant ?esports/i, 'Ant Esports'], [/\bcircle\b/i, 'Circle'], [/frontech/i, 'Frontech'], [/foxin/i, 'Foxin'], [/logitech/i, 'Logitech'], [/\bhp\b/i, 'HP'], [/\bdell\b/i, 'Dell'], [/lenovo/i, 'Lenovo'], [/\bacer\b/i, 'Acer'], [/\blg\b/i, 'LG'], [/benq/i, 'BenQ'], [/philips/i, 'Philips'], [/apple/i, 'Apple'], [/u-?port|ultraport/i, 'UPORT'], [/lapcare/i, 'Lapcare'], [/irvine/i, 'IRVINE']];
const guessBrand = (...t) => { const x = t.filter(Boolean).join(' '); for (const [re, n] of BRANDS) if (re.test(x)) return n; return ''; };
const wait = ms => new Promise(z => setTimeout(z, ms));
async function aiRead(partId) {
  for (let t = 0; t < 3; t++) {
    try { return await api('brec.ai', { partId }, { loader: false }); }
    catch (e) { const m = String(e && e.message || e); if (t === 2 || !/limit|503|429|busy|overload/i.test(m)) throw e; await wait(4000 * (t + 1)); }
  }
}

/* guess how much of the total each part should take (by part type); the owner can still edit every price */
const WT = [[/ryzen|core i\d|\bi[3579]\b|processor|\bcpu\b(?!\s*fan)|intel|pentium|celeron/i, 30], [/rtx|gtx|graphic|gpu|radeon/i, 30], [/mother|board|\b[hbazx]\d{2,3}m?\b|\bpro h\d/i, 18], [/ssd|nvme|m\.?2/i, 9], [/hdd|hard ?disk/i, 8], [/ram|ddr\d|\d+ ?gb.*mhz/i, 8], [/smps|psu|power ?supply|\d{3} ?w\b|pwx/i, 5], [/cabinet|case|dapper/i, 5], [/fan|cooler/i, 2], [/cable|wire/i, 1], [/keyboard|mouse|combo/i, 3]];
const wOf = r => { const t = [r.part, r.brand, r.model].join(' '); for (const [re, w] of WT) if (re.test(t)) return w; return 3; };
function splitTotal(rows, total) {
  const T = Math.round(+total || 0); if (T <= 0 || !rows.length) return;
  const ws = rows.map(wOf), sw = ws.reduce((a, x) => a + x, 0); let used = 0, big = 0;
  rows.forEach((r, i) => { const p = Math.round(T * ws[i] / sw); r.price = String(p); used += p; if (ws[i] > ws[big]) big = i; });
  rows[big].price = String(+rows[big].price + (T - used));
}
async function showPhoto(r) {
  let src = r.thumb;
  if (r.photoId) { try { src = (await api('brec.photo', { partId: r.photoId }, { loader: true })) || src; } catch (e) { toast('Moti photo na khuli, nani batavu chhu', 'bad'); } }
  openDialog(r.part + (r.serial ? ' · ' + r.serial : ''), () => <Box sx={{ textAlign: 'center' }}><img src={src} alt="" style={{ maxWidth: '100%', maxHeight: '75vh', borderRadius: 8 }} /></Box>, { maxWidth: 'md', actions: close => <Button onClick={close}>Bandh</Button> });
}
export function openBrecBill(b) {
  /* one line per active part; if a part has no photo, use the photo of its old (replaced) part with the same name */
  const rows = b.parts.filter(x => !SKIP.test(String(x.part || '').trim())).map(x => {
    const old = !x.thumb ? (b.history || []).filter(h => h.part === x.part && h.thumb).pop() : null;
    return { part: x.part, brand: x.brand || guessBrand(x.part, x.spec), model: x.spec || '', serial: String(x.serial || '').toUpperCase(), price: '', photoId: x.thumb ? x.partId : old ? old.partId : '', thumb: x.thumb || (old && old.thumb) || '', state: 'wait', msg: '' };
  });
  let rerender = () => { }, total = '';
  const Body = () => {
    const [, setN] = useState(0); rerender = () => setN(n => n + 1);
    useEffect(() => {
      let dead = false;
      const q = rows.filter(r => r.photoId);
      rows.filter(r => !r.photoId).forEach(r => { r.state = 'done'; r.msg = 'Photo nathi - hath thi lakho'; });
      const worker = async () => {
        for (;;) {
          const r = q.shift(); if (!r || dead) return;
          r.state = 'read'; rerender();
          try {
            const a = await aiRead(r.photoId);
            if (a) { if (a.brand) r.brand = a.brand; const m = [a.model, a.spec].filter(Boolean).join(' '); if (m) r.model = m; if (a.serial && !r.serial) r.serial = a.serial; }
            if (!a || !(a.brand || a.model || a.serial)) r.msg = 'AI ne photo ma kai vanchayu nahi';
            else if (!a.serial && !r.serial) r.msg = 'Serial na vanchayo - check karo';
          } catch (e) { r.msg = 'AI error: ' + (e && e.message || e); }
          /* AI did not give a serial: read the barcode / our CC sticker straight from the full photo */
          if (!r.serial && !dead) {
            r.state = 'read'; r.msg = ''; rerender();
            try { const full = await api('brec.photo', { partId: r.photoId }, { loader: false }); const code = await barcodeFromImage(full); if (code) { r.serial = code.toUpperCase(); r.msg = ''; } else r.msg = 'Serial na vanchayo - check karo'; } catch (e) { r.msg = 'Serial na vanchayo - check karo'; }
          }
          if (!r.brand) r.brand = guessBrand(r.part, r.model);
          r.state = 'done'; rerender();
        }
      };
      worker(); worker();
      return () => { dead = true; };
    }, []);
    const busyN = rows.filter(r => r.state !== 'done').length;
    return <Stack gap={1.2}>
      <Alert severity="info"><b>Customer nu bill (stock vagar).</b> AI photo vanchi ne brand, model ane serial bhare che. Khotu hoy to ahiya j sudharo. Aa bill thi <b>stock ochho nathi thato</b> ane kai save nathi thatu. Stock valu (shop nu) bill mate niche **Stock sathe Bill** button dabavo.</Alert>
      <Paper variant="outlined" sx={{ p: 1.2, borderColor: '#2563eb' }}><Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
        <TextField size="small" label="Customer nu Total Bill ₹" type="number" value={total} onChange={e => { total = e.target.value; rerender(); }} sx={{ width: 200 }} />
        <Button variant="contained" disabled={!(+total > 0)} onClick={() => { splitTotal(rows, total); rerender(); }}>⚖ Auto bhav bhago</Button>
        <Typography variant="caption" color="text.secondary">Total lakho, button dabavo. Darek part no bhav potanu bhari aape. Bhav ma ferfar karvo hoy to nichey badlo.{rows.some(r => +r.price) ? ' Atyar no sarvalo: ₹' + rows.reduce((a, r) => a + (+r.price || 0), 0) : ''}</Typography></Stack></Paper>
      {busyN > 0 && <Alert severity="warning">AI photo vanche che… {rows.length - busyN}/{rows.length}</Alert>}
      {rows.map((r, i) => <Paper key={i} variant="outlined" sx={{ p: 1.2, borderColor: r.msg ? '#f59e0b' : '#e5e7eb' }}>
        <Stack direction="row" gap={1.2} alignItems="flex-start">
          {r.thumb ? <img src={r.thumb} alt="" title="Moti photo jova dabavo" onClick={() => showPhoto(r)} style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, flexShrink: 0, cursor: 'zoom-in' }} /> : <Box sx={{ width: 56 }} />}
          <Box sx={{ flex: 1 }}>
            <Typography fontWeight={800}>{r.part} {r.state === 'read' && <small style={{ color: '#64748b' }}>· AI vanche che…</small>}</Typography>
            {r.msg && <Typography variant="caption" color="warning.main">{r.msg}</Typography>}
            <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: .7 }}>
              <TextField size="small" label="Brand" value={r.brand} onChange={e => { r.brand = e.target.value; rerender(); }} sx={{ width: 150 }} />
              <TextField size="small" label="Model / Spec" value={r.model} onChange={e => { r.model = e.target.value; rerender(); }} sx={{ flex: 1, minWidth: 200 }} />
              <TextField size="small" label="Serial No." value={r.serial} onChange={e => { r.serial = e.target.value.toUpperCase(); rerender(); }} sx={{ width: 220 }} />
              <TextField size="small" label="Bhav ₹ (marji)" type="number" value={r.price} onChange={e => { r.price = e.target.value; rerender(); }} sx={{ width: 130 }} />
            </Stack>
          </Box>
        </Stack>
      </Paper>)}
    </Stack>;
  };
  openDialog('Customer Bill (stock vagar) · ' + b.recId, () => <Body />, {
    maxWidth: 'md', actions: close => <><Button color="inherit" onClick={close}>Bandh</Button>
      {isAdmin() && <Button variant="contained" color="success" onClick={() => { close(); openBrecSale(b); }}>🧾 Stock sathe Bill (shop mate)</Button>}
      <Button variant="contained" onClick={() => {
        if (+total > 0 && !rows.some(r => +r.price)) splitTotal(rows, total);
        const lines = rows.map(r => ({ name: [r.part, r.brand, r.model].filter(Boolean).join(' · '), serial: r.serial.trim(), qty: 1, unitPrice: +r.price || 0 }));
        if (!lines.length) return toast('Koi part nathi', 'bad');
        const d = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
        printInvoice({ orderId: b.recId, date: d, customer: { name: (b.customer && b.customer.name) || '', mobile: (b.customer && b.customer.mobile) || '' }, note: '', lines });
      }}>🖨 Bill kholo (Print / PDF)</Button></>
  });
}
