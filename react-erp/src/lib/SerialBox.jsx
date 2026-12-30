import React, { useState } from 'react';
import { Autocomplete, TextField } from '@mui/material';
import { api, toast } from './core.js';
import { plain, canon } from './partmatch.js';

const lab = f => (f.serial || f.itemId) + (f.serial ? ' (' + f.itemId + ')' : '');
const keysOf = f => [f.serial, f.itemId, f.barcode].map(plain).filter(Boolean);
/* exact serial / item id / barcode; else the one serial that differs only by O-0 or I-1 */
export function findSerial(list, code) {
  const c = plain(code); if (!c) return null;
  const e = list.find(f => keysOf(f).includes(c)); if (e) return { f: e };
  const z = list.filter(f => f.serial && canon(f.serial) === canon(c)); return z.length === 1 && c.length >= 6 ? { f: z[0], fixed: true } : null;
}
async function whyNot(code, name, taken) {
  if (taken) return code + ': aa serial aa bill ma pehla thi chhe';
  let r = null; try { r = await api('scan', { code: String(code).trim() }, { loader: false }); } catch (e) { return code + ': tapasi na shakayu (' + e.message + ')'; }
  if (!r || r.kind !== 'ITEM' || !r.item) return code + ': aa serial ERP stock ma nathi';
  const it = r.item, pn = (r.product || {}).Name || '';
  if (it.status === 'Available') return pn && pn !== name ? code + ': aa serial "' + pn + '" no chhe, "' + name + '" no nathi' : code + ': aa serial atyare pasand thai shaktu nathi';
  return code + ': ' + (it.orderId ? it.orderId + ' ma pehla thi ' + it.status + ' chhe' : 'status "' + it.status + '" chhe');
}
/* Serial picker for a bill line. Paste / scan / type; a full serial selects itself, a part of it filters the list.
   free = available items of the product · taken = item ids on other lines · onMany(list) = several serials pasted together */
export default function SerialBox({ value, free, taken = [], name, label, size, current, onPick, onMany }) {
  const [txt, setTxt] = useState(''), [open, setOpen] = useState(false), [err, setErr] = useState('');
  const opts = (current && !free.some(f => f.itemId === current.itemId) ? [current] : []).concat(free).filter(f => f.itemId === value || !taken.includes(f.itemId));
  const sel = opts.find(f => f.itemId === value) || null;
  const pick = (f, fixed) => { setErr(''); setOpen(false); setTxt(lab(f)); onPick(f.itemId); if (fixed) toast('Serial ma O ane 0 (ke I ane 1) no farak hato. Stock vala serial lidho: ' + f.serial, 'ok'); };
  const bad = async code => { setErr('Tapasu chhu…'); setErr(await whyNot(code, name, free.some(f => taken.includes(f.itemId) && (keysOf(f).includes(plain(code)))))); };
  const take = raw => {
    const t = String(raw || '').trim(); if (!t) return;
    const one = findSerial(opts, t); if (one) return pick(one.f, one.fixed);
    let many = t.split(/[\r\n,;\t]+/).map(s => s.trim()).filter(Boolean); if (many.length < 2) many = t.split(/\s+/);
    if (many.length > 1 && many.every(s => plain(s).length >= 4) && onMany) {
      const ok = [], no = []; many.forEach(s => { const h = findSerial(opts.filter(f => !ok.includes(f)), s); if (h) ok.push(h.f); else no.push(s); });
      if (ok.length) { const left = onMany(ok.map(f => f.itemId)) || 0; setTxt(lab(ok[0])); setOpen(false); setErr(no.length ? 'Aa na malya: ' + no.slice(0, 5).join(', ') : ''); toast((ok.length - left) + ' serial bharaya' + (left ? ', ' + left + ' mate khali line nathi' : ''), left ? 'bad' : 'ok'); return; }
      return setErr('Paste karela ' + many.length + ' mathi ek pan serial aa product na stock ma nathi');
    }
    const p = plain(t), hit = opts.filter(f => keysOf(f).some(k => k.includes(p)));
    setTxt(t);
    if (hit.length === 1 && p.length >= 3) return pick(hit[0]);
    if (hit.length > 1) { setOpen(true); return setErr(hit.length + ' serial male chhe, vadhare akshar lakho ke list mathi pasand karo'); }
    bad(t);
  };
  return <Autocomplete fullWidth size={size} options={opts} value={sel} open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)}
    inputValue={txt} getOptionLabel={lab} isOptionEqualToValue={(a, b) => a.itemId === b.itemId} noOptionsText="Aa akshar no serial list ma nathi"
    filterOptions={(l, s) => { const p = plain(s.inputValue); if (!p || (sel && s.inputValue === lab(sel))) return l; return l.filter(f => keysOf(f).some(k => k.includes(p))); }}
    onChange={(e, f) => { if (f) pick(f); else { setErr(''); onPick(''); } }}
    onInputChange={(e, v, why) => {
      if (why === 'reset') { setTxt(sel || v ? v : ''); return; }
      setTxt(v); setErr(''); if (why === 'clear') return; setOpen(true);
      /* full serial typed: select it, unless a longer serial starts with the same letters */
      const c = plain(v), m = c.length >= 4 && opts.filter(f => plain(f.serial).startsWith(c)); if (m && m.length === 1 && plain(m[0].serial) === c) pick(m[0]);
    }}
    onBlur={() => { if (!sel || txt === lab(sel)) return; setTxt(lab(sel)); if (err) setErr(err.replace(/ \(juno serial rahyo\)$/, '') + ' (juno serial rahyo)'); }}
    renderInput={p => <TextField {...p} label={label} placeholder="Serial paste karo ke lakho" error={!!err} helperText={err || undefined}
      onPaste={e => { const t = e.clipboardData && e.clipboardData.getData('text'); if (!t || !t.trim()) return; e.preventDefault(); take(t); }}
      onKeyDown={e => { if (e.key !== 'Enter') return; const el = e.target; if (el.getAttribute && el.getAttribute('aria-activedescendant')) return; e.preventDefault(); e.stopPropagation(); if (sel && txt === lab(sel)) return; take(txt); }} />} />;
}
