/* Build Record -> Sales entry: match each recorded part to an ERP product, enter the price, then open the POS with everything filled.
   Nothing is saved here. The owner presses Save in the POS (its own serial / stock / mobile checks apply). */
import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, Chip, Paper, Stack, TextField, Typography } from '@mui/material';
import { api, toast, inr } from '../lib/core.js';
import { openDialog, ProductPicker } from '../lib/ui.jsx';
import { go } from '../lib/nav.js';
import { POS } from './POS.jsx';
import { freeItems } from './Sales.jsx';

const ptoks = x => [x.brand, x.spec].join(' ').split(/\s+/).filter(t => t.length >= 2).slice(0, 2).join(' ');
const CAT = { 'power cable': /power ?(cable|cord)|\bcable\b/i, ssd: /\bssd\b/i, ram: /\bram\b|\bddr\d?\b|memory/i, 'hard disk': /\bhdd\b|hard ?disk(?!.*case)/i, hdd: /\bhdd\b|hard ?disk/i, 'cpu fan': /fan|cooler/i, fan: /fan|cooler/i, 'power supply': /smps|power ?supply|\bpsu\b/i, smps: /smps|power ?supply|\bpsu\b/i, processor: /processor|\bcpu\b|intel|ryzen/i, cabinet: /cabinet|\bcase\b/i, motherboard: /mother ?board/i, 'mother board': /mother ?board/i, keyboard: /keyboard/i, mouse: /mouse/i, monitor: /monitor|\blcd\b|\bled\b/i, graphics: /graphic|gpu|\bgt\b|rtx/i };
const LOOSE = /fan|cooler|power|smps|psu|cable/i;
const BAD = /mother ?board|cabinet|\bcase\b|enclosure|caddy|adapter|cable|cover|bag/i;
function okFor(x, p) {
  const n = (p.Name || '') + ' ' + (p.Brand || '') + ' ' + (p.Model || '');
  const part = String(x.part || '').toLowerCase().replace(/\(.*?\)/g, '').trim();
  const rx = CAT[part] || Object.keys(CAT).filter(k => part.includes(k)).map(k => CAT[k])[0];
  if (!rx || !rx.test(n)) return false;
  if (rx !== CAT['power cable'] && !(rx === CAT.cabinet || rx === CAT.motherboard) && BAD.test(n) && !new RegExp(part.split(/\s+/)[0], 'i').test(n.replace(BAD, ''))) return false;
  if (rx !== CAT['power cable'] && !(rx === CAT.cabinet || rx === CAT.motherboard) && BAD.test(n)) return false;
  if (rx === CAT['power cable'] && /hdmi|vga|lan|usb|sata|display|dp\b|audio/i.test(n)) return false;
  const wt = String(x.spec || '').match(/\b(\d{3,4})\s*w\b/i); if (wt && !new RegExp('\\b' + wt[1] + '\\s*w', 'i').test(n)) return false;
  const cap = String(x.spec || '').match(/\d+\s*(gb|tb)/i);
  if (cap && !new RegExp(cap[0].replace(/\s+/, '\\s*'), 'i').test(n)) return false;
  const ci = String(x.spec || '').match(/\bi([3579])\b/i); if (ci && !new RegExp('\\bi' + ci[1] + '\\b', 'i').test(n)) return false;
  if (rx === CAT.processor) { const mm = (String(x.spec || '').match(/\b\d{4,5}[A-Z]{0,2}\b/gi) || []).filter(t => !/^(19|20)\d\d$/.test(t)); if (mm.length && !mm.some(t => new RegExp('\\b' + t + '\\b', 'i').test(n))) return false; } /* CPU model number (8400 / 14400) must be in the product name too */
  const dd = String(x.spec || '').match(/ddr\s*(\d)/i); if (dd && /ddr\s*\d/i.test(n) && !new RegExp('ddr\\s*-?' + dd[1], 'i').test(n)) return false;
  if (x.brand && !LOOSE.test(part) && !new RegExp(x.brand.split(/\s+/)[0].replace(/[^\w]/g, ''), 'i').test(n)) return false;
  return true;
}
const QC = {};
const quick = q => { const k = q.toLowerCase(); const c = QC[k]; if (c && Date.now() - c.at < 120000) return c.p; const pr = api('prod.quick', { q }, { loader: false }).catch(() => null); QC[k] = { at: Date.now(), p: pr }; return pr; };
async function suggest(x) {
  if (!String(x.brand || '').trim() && !String(x.spec || '').trim()) return null; // only photo, no text: ERP cannot read photos, so do not guess
  /* both searches go together (not one after the other) and same words are asked only once */
  const pn = String(x.part || '').replace(/\(.*?\)/g, '').trim(), loose = /fan|cooler|power|smps|psu|cable/i.test(pn);
  const qs = [...new Set([ptoks(x), [x.brand, x.part].join(' ').trim(), loose ? (/supply|smps|psu/i.test(pn) ? 'smps' : pn) : ''].filter(Boolean))];
  const res = await Promise.all(qs.map(q => quick(q)));
  for (const r of res) { const f = (r || []).filter(p => okFor(x, p)); if (f.length) return f[0]; }
  return null;
}
const lineOf = p => ({ id: p.ProductID, name: p.Name, brand: p.Brand, model: p.Model, track: p.TrackingType, avail: p.available, price: +p.SellPrice || 0 });

export function openBrecSale(b) {
  const rows = b.parts.filter(x => x.part !== 'Challan' && x.part !== 'Hisab Bill').map(x => ({ x, prod: null, price: '', guess: false, loading: true }));
  let rerender = () => { };
  const Body = () => {
    const [, setN] = useState(0); rerender = () => setN(n => n + 1);
    useEffect(() => {
      let dead = false; const wait = ms => new Promise(z => setTimeout(z, ms));
      const aiRead = async r => { for (let t = 0; t < 3; t++) { try { return await api('brec.ai', { partId: r.x.partId }, { loader: false }); } catch (e) { const m = String(e && e.message || e); if (t === 2 || !/limit|503|429|busy|overload/i.test(m)) throw e; await wait(4000 * (t + 1)); } } };
      const done = r => { r.loading = false; rerender(); };
      const find = async r => { const s = await suggest(r.x); if (dead) return; if (s && !r.prod) { r.prod = lineOf(s); r.price = r.prod.price || ''; r.guess = true; } done(r); };
      const needAi = r => !String(r.x.brand || '').trim() && !String(r.x.spec || '').trim() && r.x.partId && r.x.thumb;
      /* parts with written brand/spec: search all at the same time (fast) */
      rows.filter(r => !needAi(r)).forEach(r => { find(r); });
      /* parts with only a photo: AI reads them two at a time, then search */
      const q = rows.filter(needAi);
      const worker = async () => { for (;;) { const r = q.shift(); if (!r || dead) return;
        try { const a = await aiRead(r); if (a && (a.brand || a.spec || a.model)) { r.x = Object.assign({}, r.x, { brand: a.brand || '', spec: [a.model, a.spec].filter(Boolean).join(' '), serial: r.x.serial || a.serial || '' }); r.ai = true; } else { r.aiMsg = 'AI ne photo ma kai vanchay tevu na malyu'; } } catch (e) { r.aiMsg = 'AI error: ' + (e && e.message || e); }
        rerender(); find(r); } };
      worker(); worker();
      return () => { dead = true; };
    }, []);
    return <Stack gap={1.2}>
      <Alert severity="info">Darek part mate ERP no product pasand karo ane bhav nakho. <b>Pila "check karo"</b> vala mane suggestion tarike male chhe, barabar che ke nahi te jovo. Pachhi POS ma tame Save dabavso.</Alert>
      {rows.map((r, i) => <Paper key={r.x.partId} variant="outlined" sx={{ p: 1.2, borderColor: r.prod ? (r.guess ? '#f59e0b' : '#86efac') : '#e5e7eb' }}>
        <Stack direction="row" gap={1} alignItems="center">{r.x.thumb && <img src={r.x.thumb} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, flexShrink: 0 }} />}<Typography fontWeight={800}>{r.x.part}{r.x.brand ? ' · ' + r.x.brand : ''}{r.x.spec ? ' · ' + r.x.spec : ''}{r.x.serial ? ' · SN ' + r.x.serial : ''}</Typography></Stack>
        {r.loading && r.x.thumb && !r.x.brand && !r.x.spec && <Typography variant="caption" color="text.secondary">AI photo vanchi rahyu chhe...</Typography>}{r.aiMsg && <Typography variant="caption" color="error">{r.aiMsg}</Typography>}
        {r.prod ? <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ my: .8 }}>
          <Chip color={r.guess ? 'warning' : 'success'} label={(r.guess ? 'check karo: ' : '') + r.prod.name} />
          <Chip size="small" label={(r.prod.avail > 0 ? r.prod.avail + ' stock' : '0 stock')} color={r.prod.avail > 0 ? 'success' : 'error'} />
          <Button size="small" onClick={() => { r.prod = null; r.guess = false; rerender(); }}>Badlo</Button></Stack>
          : r.loading ? <Typography variant="caption">Shodhu chhu…</Typography> : <Box sx={{ my: .8 }}><ProductPicker placeholder="Product shodho…" onPick={p => { r.prod = lineOf(p); r.price = r.prod.price || ''; r.guess = false; rerender(); }} /></Box>}
        {r.prod && <TextField size="small" label="Bhav ₹" type="number" value={r.price} onChange={e => { r.price = e.target.value; rerender(); }} sx={{ width: 150 }} />}
      </Paper>)}
    </Stack>;
  };
  const dl = openDialog('Sales Entry · ' + b.recId, () => <Body />, {
    maxWidth: 'md', actions: close => <><Button color="inherit" onClick={close}>Cancel</Button><Button variant="contained" onClick={async () => {
      const ok = rows.filter(r => r.prod); if (!ok.length) return toast('Koi product pasand nathi karyo', 'bad');
      const miss = ok.filter(r => !(+r.price > 0)); if (miss.length) return toast('Bhav nakho: ' + miss[0].x.part, 'bad');
      POS.cart = [];
      for (const r of ok) {
        const l = Object.assign({ item: '', serial: '', qty: 1, disc: 0, cost: undefined }, r.prod, { price: +r.price });
        POS.price[l.id] = Object.assign({}, POS.price[l.id] || {}, { productId: l.id, sellPrice: +r.price });
        if (l.track !== 'QTY' && r.x.serial) {
          try { const f = (await freeItems(l.id)).find(y => String(y.serial).toUpperCase() === String(r.x.serial).toUpperCase()); if (f) { l.item = f.itemId; l.serial = f.serial; POS.free[l.id] = await freeItems(l.id); } else l.typed = r.x.serial; } catch (e) { l.typed = r.x.serial; }
        }
        POS.cart.push(l);
      }
      POS.cust = b.customer && b.customer.name ? { name: b.customer.name, mobile: b.customer.mobile || '', address: '', id: b.customer.id || undefined } : null;
      POS.step = 'cart'; close(); go('pos'); toast('POS ma ' + POS.cart.length + ' item aavya. Check karo ane Save karo.');
    }}>POS ma moklo →</Button></>
  });
  return dl;
}
