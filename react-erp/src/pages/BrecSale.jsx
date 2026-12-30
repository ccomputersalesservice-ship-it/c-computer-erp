/* Build Record -> Sales bill: match each recorded part to an ERP product and open Sales -> New Order directly (not the POS).
   Nothing is saved here. The owner enters prices and presses Save in the order form. */
import React, { useState } from 'react';
import { Alert, Button, Paper, Stack, Typography } from '@mui/material';
import { api, toast, inr, S } from '../lib/core.js';
import { openDialog, closeDialogs } from '../lib/ui.jsx';
import { go, refresh } from '../lib/nav.js';
import { openOrder, editBill } from './Sales.jsx';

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
const nm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/* record text is the same as an ERP product name -> that product (same name twice in ERP: the one that has stock) */
async function sameName(x) {
  const want = [x.spec, [x.brand, x.spec].filter(Boolean).join(' ')].map(nm).filter(t => t.length >= 4); if (!want.length) return null;
  const words = String(x.spec || '').replace(/[^\w.\- ]+/g, ' ').split(/\s+/).filter(t => t.length >= 2).slice(0, 4).join(' ');
  const hit = ((await quick(words)) || []).filter(p => want.includes(nm(p.Name)));
  return hit.sort((a, c) => (+c.available || 0) - (+a.available || 0))[0] || null;
}
const L0 = { loader: false }, DEAD = /Cancelled|Deleted|Returned/;
const label = x => [x.brand, x.spec].filter(Boolean).join(' ') || x.part;

/* Build Record parts -> bill lines. Reads only. Serial first, then same name, then a suggestion.
   A part whose serial is already on a bill is never put on a new bill. */
export async function brecLines(b, tick) {
  const parts = b.parts.filter(x => x.part !== 'Challan' && x.part !== 'Hisab Bill').map(x => Object.assign({}, x));
  const out = parts.map(() => null), done = [], miss = [], guess = []; let n = 0; const step = () => { n++; if (tick) tick(n, parts.length); };
  const aiRead = async x => { for (let t = 0; t < 3; t++) { try { return await api('brec.ai', { partId: x.partId }, L0); } catch (e) { const m = String(e && e.message || e); if (t === 2 || !/limit|503|429|busy|overload/i.test(m)) throw e; await new Promise(z => setTimeout(z, 4000 * (t + 1))); } } };
  const one = async (x, i) => {
    /* only a photo, nothing written: let AI read it first */
    if (!String(x.brand || '').trim() && !String(x.spec || '').trim() && !x.serial && x.partId && x.thumb) { try { const a = await aiRead(x); if (a) { x.brand = a.brand || ''; x.spec = [a.model, a.spec].filter(Boolean).join(' '); x.serial = a.serial || ''; x.ai = 1; } } catch (e) { } }
    const sn = String(x.serial || '').trim();
    if (sn) {
      const [sc, od] = await Promise.all([api('scan', { code: sn }, L0), api('ord.list', { q: sn, page: 1, size: 5 }, L0)]);
      const it = sc && sc.kind === 'ITEM' && sc.item, bill = ((od && od.rows) || []).find(o => !DEAD.test(o.status));
      if (it && it.status === 'Available') { out[i] = { productId: sc.product.ProductID, name: sc.product.Name, tr: sc.product.TrackingType, qty: 1, price: sc.product.SellPrice || '', itemId: it.itemId }; return; }
      if (it && it.orderId && it.status !== 'Returned') { done.push({ i, name: sc.product.Name, serial: sn, order: it.orderId }); return; }
      if (it) { miss.push(sc.product.Name + ' · SN ' + sn + ' → stock ma "' + it.status + '" chhe'); return; }
      if (bill) { done.push({ i, name: label(x), serial: sn, order: bill.orderId }); return; }
    }
    let p = await sameName(x), g = false; if (!p) { p = await suggest(x); g = !!p; }
    if (!p) { miss.push(label(x) + (sn ? ' · SN ' + sn : '') + ' → ERP ma product malyu nahi, jate umero'); return; }
    if (g || x.ai) guess.push(x.part + ': ' + label(x) + ' → ' + p.Name);
    if (p.TrackingType === 'QTY') { if (!(+p.available > 0)) miss.push(p.Name + ' → stock ma 0 chhe'); out[i] = { productId: p.ProductID, name: p.Name, tr: 'QTY', qty: 1, price: p.SellPrice || '', itemId: '', ser: sn, src: sn ? '' : 1 }; return; }
    miss.push(p.Name + (sn ? ' · SN ' + sn + ' → aa serial ERP stock ma nathi' : ' → record ma serial nathi') + ', niche serial pasand karo ke line kadhi nakho');
    out[i] = { productId: p.ProductID, name: p.Name, tr: p.TrackingType, qty: 1, price: p.SellPrice || '', itemId: '' };
  };
  const q = parts.map((x, i) => [x, i]); const errs = [];
  const worker = async () => { for (;;) { const t = q.shift(); if (!t) return; try { await one(t[0], t[1]); } catch (e) { errs.push(e); } step(); } };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (errs.length) throw new Error('ERP mathi badha part tapasi na shakaya: ' + (errs[0].message || '') + '. Farithi dabavo.');   /* a half check could bill a part twice */
  /* quantity parts without a serial: if the bill that already has the other parts also has this product, it is billed too */
  const ords = [...new Set(done.map(d => d.order))];
  if (ords.length && out.some(l => l && l.src)) for (const id of ords) { const o = await api('ord.get', { id }, L0), left = (o.lines || []).filter(l => !l.itemId && !l.serial); out.forEach((l, i) => { if (!l || !l.src) return; const k = left.findIndex(z => z.productId === l.productId); if (k >= 0) { left.splice(k, 1); done.push({ i, name: l.name, serial: '', order: id }); out[i] = null; } }); }
  /* same quantity product twice without serials = one line with qty 2 */
  const lines = []; out.filter(Boolean).forEach(l => { const s = l.src && lines.find(z => z.src && z.productId === l.productId); if (s) s.qty++; else lines.push(l); });
  lines.forEach(l => { delete l.src; }); done.sort((a, c) => a.i - c.i);
  return { rec: b.recId, customer: b.customer || {}, total: parts.length, lines, done, miss, guess };
}

const OPEN_ST = /^(Pending|Reserved|Processing|Ready)$/;
const same = (a, c) => { const x = nm(a), y = nm(c); return !x || !y || x === y || x.includes(y) || y.includes(x); };
const Ul = ({ a }) => <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{a.map((m, i) => <li key={i}>{m}</li>)}</ul>;
const doneTxt = x => x.name + (x.serial ? ' · SN ' + x.serial : '') + ' → ' + x.order;

/* Sales Entry button. Nothing is saved until the owner presses Save.
   no part billed -> new bill · every part billed -> that bill opens · some billed -> that bill's edit opens with the remaining parts added */
export async function openBrecSale(b) {
  let set = () => { }, stop = false;
  const Prog = () => { const [t, f] = useState('Shodhu chhu…'); set = f; return <Typography sx={{ py: 1 }}>{t}</Typography>; };
  const d = openDialog('Sales bill shodhu chhu · ' + b.recId, () => <Prog />, { maxWidth: 'xs', onClose: () => { stop = true; } });
  let r, ords; try {
    r = await brecLines(b, (n, t) => set(n + ' / ' + t + ' part joya'));
    ords = await Promise.all([...new Set(r.done.map(x => x.order))].map(id => api('ord.get', { id }, L0)));
  } catch (e) { if (!stop) { d.close(); toast(e.message, 'bad'); } return; }
  if (stop) return; d.close();
  const rec = (b.customer || {}).name || '', fresh = () => { closeDialogs(); go('sales', { new: 1, brecFill: r }); };
  const after = id => () => { if (S.route === 'sales' || S.route === 'dash') refresh(); openOrder(id); };
  const addTo = o => { closeDialogs(); return editBill(o, after(o.orderId), { lines: r.lines, info: <Alert severity="warning"><b>{b.recId}: baki {r.lines.length} part niche "Navu" lakhela chhe. Bhav nakhi ne Save bill dabavo.</b>
    {r.miss.length > 0 && <><br /><b>Aa jate joi lo:</b><Ul a={r.miss} /></>}{r.guess.length > 0 && <><br /><b>Andaaz thi lidha chhe, check karo:</b><Ul a={r.guess} /></>}
    <Button size="small" sx={{ mt: .5 }} onClick={fresh}>Aa bill ma nahi, alag navu bill banavo</Button></Alert> }); };
  if (!ords.length && r.lines.length) return fresh();
  if (ords.length === 1 && same(rec, (ords[0].customer || {}).name)) {
    const o = ords[0];
    if (r.lines.length && OPEN_ST.test(o.status)) return addTo(o);
    if (r.lines.length) { toast(o.orderId + ' "' + o.status + '" chhe, tema part umeray nahi. Baki part nu navu bill khulyu.', 'bad'); return fresh(); }
    if (!r.miss.length) { closeDialogs(); return openOrder(o.orderId); }
  }
  /* more than one bill, another customer's name, or something not found: ask */
  openDialog(b.recId + ' · kayu bill?', () => <Stack gap={1.2}>
    {r.done.length > 0 && <Alert severity="warning"><b>Aa part nu bill pehla thi baneli chhe:</b><Ul a={r.done.map(doneTxt)} /></Alert>}
    {r.lines.length > 0 && <Alert severity="info"><b>Baki part:</b><Ul a={r.lines.map(l => l.name + (l.qty > 1 ? ' x' + l.qty : ''))} /></Alert>}
    {r.miss.length > 0 && <Alert severity="info"><b>Aa jate joi lo:</b><Ul a={r.miss} /></Alert>}
    {ords.map(o => { const cn = (o.customer || {}).name || '-', can = r.lines.length > 0 && OPEN_ST.test(o.status); return <Paper key={o.orderId} variant="outlined" sx={{ p: 1.2 }}><b>{o.orderId}</b> · {cn} · {inr(o.total)} · {o.status}
      {!same(rec, cn) && <Typography variant="body2" color="error">Dhyan: record ma customer "{rec}" chhe, bill ma "{cn}".</Typography>}
      <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: 1 }}><Button variant="outlined" onClick={() => { closeDialogs(); openOrder(o.orderId); }}>🧾 Bill kholo</Button>{can && <Button variant="contained" onClick={() => addTo(o)}>Baki part aa bill ma umero</Button>}</Stack></Paper>; })}
    {r.lines.length > 0 && <Button variant="contained" color="success" onClick={fresh}>➕ Baki part nu navu bill</Button>}
  </Stack>, { maxWidth: 'sm' });
}
