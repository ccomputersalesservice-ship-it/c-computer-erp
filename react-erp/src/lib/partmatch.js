/* Build Record part text -> ERP product. Pure text rules (testable, no network). */
const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const CAT = { 'power cable': /power ?(cable|cord)|\bcable\b/i, ssd: /\bssd\b/i, ram: /\bram\b|\bddr\d?\b|memory/i, 'hard disk': /\bhdd\b|hard ?disk(?!.*case)/i, hdd: /\bhdd\b|hard ?disk/i, 'cpu fan': /fan|cooler/i, fan: /fan|cooler/i, 'power supply': /smps|power ?supply|\bpsu\b/i, smps: /smps|power ?supply|\bpsu\b/i, processor: /processor|\bcpu\b|intel|ryzen/i, cabinet: /cabinet|\bcase\b/i, motherboard: /mother ?board|\bmbd?\b/i, 'mother board': /mother ?board|\bmbd?\b/i, keyboard: /keyboard/i, mouse: /mouse/i, monitor: /monitor|\blcd\b|\bled\b/i, graphics: /graphic|gpu|\bgt\b|rtx/i };
const LOOSE = /fan|cooler|power|smps|psu|cable/i;
const BAD = /mother ?board|\bmbd?\b|cabinet|\bcase\b|enclosure|caddy|adapter|cable|cover|bag/i;
export const partKey = x => { const part = String(x.part || '').toLowerCase().replace(/\(.*?\)/g, '').trim(); return CAT[part] ? part : Object.keys(CAT).filter(k => part.includes(k))[0] || ''; };

/* CPU number -> generation: i3-3240 = 3, i5-8400 = 8, i5-14400 = 14, i5-1135G7 = 11 */
export function cpuOf(s) {
  const m = String(s || '').match(/\bi([3579])[\s-]*(\d{4,5})([a-z]{0,2}\d?)\b/i);
  if (!m) { const g = String(s || '').match(/\bi([3579])\b[^\d]{0,12}(\d{1,2})\s*(st|nd|rd|th|gen)/i); return g ? { i: g[1], no: '', gen: +g[2] } : null; }
  const n = m[2]; return { i: m[1], no: n, gen: n.length === 5 ? +n.slice(0, 2) : /^1[0-4]/.test(n) && m[3] ? +n.slice(0, 2) : +n[0] };
}
const chipOf = s => { const m = String(s || '').toUpperCase().match(/(?:^|[^A-Z])(?:LPM)?([HBZAXQ])\s?(\d{2,3})(?!\d)/); return m ? m[1] + m[2] : ''; };

/* model names printed on the box -> the name used in the ERP. PWX-450 = POWERX, LPMH61 = LAPCARE H61. A serial typed in the name box is taken out as a serial. */
export function cleanPart(x0) {
  const x = Object.assign({}, x0, { brand: String(x0.brand || '').trim(), spec: String(x0.spec || '').trim(), serial: String(x0.serial || '').trim() }), k = partKey(x);
  if (!x.serial) { const t = x.spec.split(/[\s,]+/).find(w => /^[A-Z0-9]{14,}$/i.test(w) && /[A-Z]/i.test(w) && (w.match(/\d/g) || []).length >= 4); if (t) { x.serial = t; x.spec = x.spec.split(t).join(' ').replace(/\s+/g, ' ').trim(); x.snFromName = 1; } }
  const all = x.brand + ' ' + x.spec;
  if (/smps|power supply/.test(k) && /\bPWX|\bpower ?x\b/i.test(all)) { x.brand = 'POWERX'; x.alias = /power ?x/i; }
  if (/mother/.test(k) && /\bLPMH?/i.test(all)) { x.brand = 'LAPCARE'; x.alias = /lapcare/i; }
  return x;
}
export function okFor(x, p) {
  const n = (p.Name || '') + ' ' + (p.Brand || '') + ' ' + (p.Model || ''), k = partKey(x), rx = CAT[k], sp = String(x.spec || '');
  if (!rx || !rx.test(n)) return false;
  if (x.alias && !x.alias.test(n)) return false;
  const pc = k === 'power cable', mb = /mother/.test(k);
  if (!pc && k !== 'cabinet' && !mb && BAD.test(n)) return false;
  if (pc && /hdmi|vga|lan|usb|sata|display|dp\b|audio/i.test(n)) return false;
  const wt = sp.match(/\b(\d{3,4})\s*w\b/i); if (wt && !new RegExp('\\b[a-z]?' + wt[1] + '\\s*w', 'i').test(n)) return false;
  const cap = sp.match(/\d+\s*(gb|tb)/i); if (cap && !new RegExp('(^|\\D)' + cap[0].replace(/\s+/, '').replace(/(\d)(?=[a-z])/i, '$1\\s*'), 'i').test(n)) return false;
  const ci = sp.match(/\bi([3579])\b/i); if (ci && !new RegExp('\\bi' + ci[1] + '\\b', 'i').test(n)) return false;
  if (k === 'processor') {
    if (/\b(ram|ssd|hdd|laptop)\b/i.test(n)) return false;                     /* a whole used PC, not a CPU */
    const c = cpuOf(sp), pn = cpuOf(n), mm = (sp.match(/\b\d{4,5}[A-Z]{0,2}\b/gi) || []).filter(t => !/^(19|20)\d\d$/.test(t));
    if (c) { if (!pn || pn.i !== c.i || pn.gen !== c.gen || (pn.no && c.no && pn.no !== c.no)) return false; }
    else if (mm.length && !mm.some(t => new RegExp('\\b' + t + '\\b', 'i').test(n))) return false;
  }
  if (mb) { const a = chipOf(sp), b = chipOf(n); if (a && b !== a) return false; }
  if (k === 'ssd') { const nv = /nvme|m\.?2/i, st = /\bsata\b/i; if ((nv.test(sp) && st.test(n)) || (st.test(sp) && nv.test(n))) return false; }
  if (k === 'ram' && !x.laptop && /laptop/i.test(n) && !/laptop|so-?dimm/i.test(sp)) return false;
  const dd = sp.match(/ddr[\s-]*(\d)/i); if (dd && /ddr[\s-]*\d/i.test(n) && !new RegExp('ddr[\\s-]*' + dd[1], 'i').test(n)) return false;
  if (k === 'keyboard' && !x.laptop && /laptop/i.test(n) && !/laptop/i.test(sp)) return false;
  if (/smps|power supply/.test(k) && /cctv|\bch\b|\bac\b/i.test(n) && !/cctv|\bch\b/i.test(sp)) return false;
  if (k === 'monitor') { const q = sp.match(/^\s*(\d{2})(?:\.\d)?\s*$|(\d{2})(?:\.\d)?\s*(?:inch|")/i); if (q && !new RegExp('(^|\\D)' + (q[1] || q[2]) + '(\\.\\d)?\\s*(inch|"|-|$|\\s)', 'i').test(n)) return false; }
  if (x.brand && !LOOSE.test(k)) { const w = x.brand.split(/\s+/)[0].replace(/[^\w]/g, ''); if (w && !(k === 'processor' && /^intel$/i.test(w)) && !new RegExp(esc(w), 'i').test(n)) return false; }
  return true;
}
/* what to search in the ERP for this part */
export function queriesOf(x) {
  if (!x.spec && !x.alias) return [];                /* only a brand ("Intel") says nothing: no guess */
  const k = partKey(x), pn = String(x.part || '').replace(/\(.*?\)/g, '').trim(), loose = LOOSE.test(k), c = k === 'processor' && cpuOf(x.spec), chip = /mother/.test(k) && chipOf(x.spec);
  const two = [x.brand, x.spec].join(' ').split(/\s+/).filter(t => t.length >= 2).slice(0, 2).join(' ');
  return [...new Set([two, [x.brand, x.part].join(' ').trim(), c ? 'i' + c.i + ' ' + c.gen : '', c ? c.no : '', k === 'ram' && /ddr/i.test(x.spec) ? (x.brand + ' ddr' + (x.spec.match(/ddr[\s-]*(\d)/i) || ['', ''])[1]).trim() : '', chip ? (x.brand + ' ' + chip).trim() : '', chip, x.alias ? x.brand : '', loose ? (/supply|smps|psu/i.test(pn) ? 'smps' : pn) : ''].filter(Boolean))];
}
const words = s => String(s || '').toLowerCase().replace(/(\d)\s+(gb|tb|w)\b/g, '$1$2').split(/[^a-z0-9]+/).filter(t => t.length >= 2);
/* best product: most words in common, then the one that has stock */
export function bestOf(x, list) {
  const cpu = partKey(x) === 'processor', t = new Set(words([x.brand, x.spec, x.part].join(' '))), seen = {};
  return list.filter(p => p && !seen[p.ProductID] && (seen[p.ProductID] = 1) && okFor(x, p)).map((p, i) => ({ p, i, s: words(p.Name).filter(w => t.has(w)).length, a: +p.available > 0 ? 1 : 0 })).sort((a, b) => (cpu ? b.a - a.a : 0) || b.s - a.s || b.a - a.a || a.i - b.i).map(z => z.p)[0] || null;
}
/* serial compare: capital / space / dash do not matter; canon() also treats O=0 and I=1, the usual reading mistakes */
export const plain = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const canon = s => plain(s).replace(/O/g, '0').replace(/I/g, '1');
