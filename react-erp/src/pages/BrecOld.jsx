/* ===== Jooni bill / Warranty: paper bill ni vastu ne serial + warranty sathe save kare (Build Record ma, kind = OTHER). Navo backend nathi joito. ===== */
import React, { useState } from 'react';
import { Box, Button, MenuItem, Stack, TextField, Typography, Alert, IconButton, Paper } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import AddIcon from '@mui/icons-material/Add';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import { api, esc, rid, toast, work, barcodeSvg, todayStr, shrinkImage, pickFile } from '../lib/core.js';
import { openDialog, openScanner } from '../lib/ui.jsx';
import { refresh } from '../lib/nav.js';
import { makeOwnSerials } from './Purchase.jsx';
import { doPrint, PQ, SIZES, labelHtml } from './Print.jsx';

const dmy = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '-' + m[2] + '-' + m[1].slice(2) : String(s || ''); };
const addMonths = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 10); };

export const OWN_DESIGNS = { C: 'Design 1: motu naam + serial + lamba barcode (saaf)', 1: 'Design 2: Shop + naam + barcode + serial', 2: 'Design 3: Product naam moto + serial moto (barcode nano)', 3: 'Design 4: Serial bahu moto + barcode' };
export const ownDesign = () => { try { const v = localStorage.getItem('ccOwnDesignC'); return OWN_DESIGNS[v] ? v : 'C'; } catch (e) { return 'C'; } };
export function ownLabelHtml(r, design) {
  design = String(design || ownDesign());
  const size = SIZES[PQ.size] ? PQ.size : '50x25', [W, H] = SIZES[size], big = W >= 40, f = H >= 35 ? 1.3 : 1, pad = big ? 1 : 0.6;
  {
    if (design === 'C') return labelHtml({ name: r.name, serial: r.serial, barcode: r.serial, itemId: r.serial }, 'CLEAN', size);
    const bc = barcodeSvg(r.serial, { q: 3 }), k = Math.max(1, Math.floor((W - 1) * 8 / bc.modules)), w = bc.modules * k / 8;
    const wrap = inner => `<div class="lbl" style="width:${W}mm;height:${H}mm;padding:${pad}mm;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center">${inner}</div>`;
    const svg = h => bc.svg.replace('<svg ', `<svg width="${w}mm" height="${h}mm" `);
    if (design === '2') return wrap(`<div style="font:700 ${(big ? 8.5 : 5) * f}pt Arial;line-height:1.1;max-height:2.3em;overflow:hidden;text-align:center;width:100%">${esc(r.name)}</div><div style="font:700 ${(big ? 9.5 : 5.5) * f}pt Arial;line-height:1.1;margin:.8mm 0;letter-spacing:.3pt;white-space:nowrap">${esc(r.serial)}</div>${svg(big ? Math.min(6, H - 18) : 4)}`);
    if (design === '3') return wrap(`<div style="font:700 ${(big ? 11 : 6) * f}pt Arial;line-height:1.1;margin-bottom:1mm;letter-spacing:.3pt;white-space:nowrap">${esc(r.serial)}</div>${svg(big ? Math.min(10, H - 12) : 5)}`);
    const bh = big ? Math.min(9, H - 15) : 5;
    return wrap(`${big ? `<div style="font:700 ${7 * f}pt Arial;line-height:1">C COMPUTER</div><div style="font:${6 * f}pt Arial;line-height:1.1;height:2.2em;overflow:hidden;text-align:center">${esc(r.name)}</div>` : ''}${svg(bh)}<div style="font:700 ${big ? 7.5 * f : 4.5}pt Arial;line-height:1.1;margin-top:.5mm;letter-spacing:.2pt;white-space:nowrap">${esc(r.serial)}</div>`);
  }
}
export function printOwnStickers(rows, design) {
  const size = SIZES[PQ.size] ? PQ.size : '50x25';
  const html = rows.map(r => ownLabelHtml(r, design)).join('');
  doPrint(html, size);
}

export function openOldBill() {
  const v = { name: '', mobile: '', date: todayStr(), wm: '12', rows: [{ part: '', serial: '' }] };
  const Body = () => {
    const [, setN] = useState(0); const re = () => setN(n => n + 1);
    const set = (k, x) => { v[k] = x; re(); }, row = (i, k, x) => { v.rows[i][k] = x; re(); };
    const [busy, setBusy] = useState('');
    const readPhoto = async f => {
      if (!f) return;
      try {
        setBusy('AI bill vanche chhe...');
        const url = await shrinkImage(f, 1600, 0.8), r = await api('chal.scan', { images: [url] }, { loader: false }), x = r.fields;
        if (!x) { setBusy(''); return toast('AI key nathi ke bill vanchayu nahi. Hath thi lakho.', 'bad'); }
        const c = x.customer || {}, txt = [x.notes].concat((x.lines || []).map(l => l.desc)).join(' ');
        if (c.name) v.name = c.name; if (c.mobile) v.mobile = String(c.mobile).replace(/\D/g, '').slice(-10); if (/^\d{4}-\d{2}-\d{2}$/.test(x.billDate || '')) v.date = x.billDate;
        let m = txt.match(/(\d+)\s*(?:year|yr|varsh|વર્ષ)/i); if (m) v.wm = String(+m[1] * 12); else { m = txt.match(/(\d+)\s*(?:month|mahina|મહિના)/i); if (m) v.wm = String(+m[1]); }
        const ls = (x.lines || []).filter(l => l.desc && !/warranty|delivery|^\s*cash\s*$/i.test(l.desc));
        if (ls.length) v.rows = ls.map(l => ({ part: [l.desc, l.brand && !String(l.desc).toLowerCase().includes(String(l.brand).toLowerCase()) ? l.brand : '', l.model && !String(l.desc).toLowerCase().includes(String(l.model).toLowerCase()) ? l.model : ''].filter(Boolean).join(' ').slice(0, 40), serial: String(l.serial || '').toUpperCase().replace(/\s+/g, '') }));
        setBusy(''); re(); toast('Bill vanchayu. Naam, mobile, vastu check karo ane serial nakho.', 'ok');
      } catch (e) { setBusy(''); toast(e.message, 'bad'); }
    };
    return <Stack gap={1.5} sx={{ pt: 1 }}>
      <Alert severity="info">Bill nu photo pado, AI aapo-aap naam, mobile ane vastu bhari dese. Pachhi tame fakt serial nakho.</Alert>
      <Stack direction="row" gap={1}>
        <Button variant="contained" disabled={!!busy} onClick={async () => readPhoto(await pickFile(true))}>📷 Bill nu photo</Button>
        <Button variant="outlined" disabled={!!busy} component="label">🖼️ Gallery<input hidden type="file" accept="image/*" onChange={e => { const f = e.target.files[0]; e.target.value = ''; readPhoto(f); }} /></Button>
      </Stack>
      {busy && <Alert severity="warning">{busy}</Alert>}
      <TextField label="Customer nu naam" value={v.name} onChange={e => set('name', e.target.value)} fullWidth />
      <TextField label="Mobile number" value={v.mobile} inputProps={{ inputMode: 'numeric' }} onChange={e => set('mobile', e.target.value)} fullWidth />
      <Stack direction="row" gap={1}>
        <TextField label="Bill ni tarikh" type="date" InputLabelProps={{ shrink: true }} value={v.date} onChange={e => set('date', e.target.value)} fullWidth />
        <TextField select label="Warranty" value={v.wm} onChange={e => set('wm', e.target.value)} fullWidth>{[['0', 'Nathi'], ['3', '3 mahina'], ['6', '6 mahina'], ['12', '1 varsh'], ['24', '2 varsh'], ['36', '3 varsh']].map(([a, b]) => <MenuItem key={a} value={a}>{b}</MenuItem>)}</TextField>
      </Stack>
      {v.rows.map((r, i) => <Paper key={i} variant="outlined" sx={{ p: 1.2 }}>
        <Stack direction="row" gap={1} alignItems="center"><TextField label="Vastu nu naam (jemke Hammer mouse MC-200)" value={r.part} onChange={e => row(i, 'part', e.target.value)} fullWidth />{v.rows.length > 1 && <IconButton color="error" onClick={() => { v.rows.splice(i, 1); re(); }}><CloseIcon /></IconButton>}</Stack>
        <TextField label="Serial number" value={r.serial} onChange={e => row(i, 'serial', e.target.value)} fullWidth sx={{ mt: 1 }} />
        <Stack direction="row" gap={1} sx={{ mt: .8 }}>
          <Button size="small" variant="outlined" onClick={() => { const have = v.rows.map(x => x.serial).filter(Boolean); row(i, 'serial', makeOwnSerials(1, have)[0]); }}>🔢 Serial banavo</Button>
          <Button size="small" startIcon={<QrCodeScannerIcon />} onClick={() => openScanner(code => row(i, 'serial', code), 'Serial scan')}>Scan</Button>
        </Stack>
      </Paper>)}
      <Button startIcon={<AddIcon />} onClick={() => { v.rows.push({ part: '', serial: '' }); re(); }}>Biji vastu umero</Button>
    </Stack>;
  };
  openDialog('🧾 Jooni bill / Warranty', () => <Body />, {
    maxWidth: 'sm', actions: close => <><Button color="inherit" onClick={close}>Cancel</Button><Button variant="contained" onClick={() => work(async () => {
      const rows = v.rows.map(r => ({ part: r.part.trim(), serial: r.serial.trim().toUpperCase().replace(/\s+/g, '') })).filter(r => r.part || r.serial);
      if (v.name.trim().length < 2) throw new Error('Customer nu naam lakho.');
      if (!rows.length) throw new Error('Ek vastu nakho.');
      rows.forEach((r, i) => { if (!r.part) throw new Error('Vastu ' + (i + 1) + ' nu naam lakho.'); });
      const have = rows.map(r => r.serial).filter(Boolean), miss = rows.filter(r => !r.serial), gen = makeOwnSerials(miss.length, have); miss.forEach((r, i) => { r.serial = gen[i]; r.own = true; });
      const wm = +v.wm, note = 'Jooni bill ' + dmy(v.date) + (wm ? ' · Warranty ' + (wm >= 12 ? wm / 12 + ' varsh' : wm + ' mahina') + ' (' + dmy(addMonths(v.date, wm)) + ' sudhi)' : ' · Warranty nathi');
      const r = await api('brec.create', { kind: 'OTHER', title: rows.map(x => x.part).join(', ').slice(0, 80), customer: { name: v.name.trim(), mobile: v.mobile.trim() }, note, parts: rows.map(x => ({ part: x.part.slice(0, 40), serial: x.serial })) }, { rid: rid(), loader: true });
      close(); refresh();
      openDialog('✓ Save thayu ' + r.recId, () => <Typography>{rows.length} vastu save thai.{rows.some(x => x.own) ? ' Jema serial nahoto ena mate ERP e potano serial banavyo.' : ''} Sticker print karo ane vastu par chipkavo.</Typography>, { maxWidth: 'xs', actions: c2 => <><Button color="inherit" onClick={c2}>Pachhi</Button><Button variant="contained" onClick={() => { c2(); printOwnStickers(rows.map(x => ({ name: x.part, serial: x.serial }))); }}>🖨️ Sticker print</Button></> });
    })}>Save</Button></>
  });
}
