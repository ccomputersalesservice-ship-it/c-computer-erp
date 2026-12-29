/* ===== Read a sales bill PDF that has real text (Hisab and similar), with no AI and no photo.
   hisabParse(pages) -> { invoiceNo, date, customer:{name,address,gstin}, gst, lines:[{name, qty, rate, gstPct, total, serials:[]}] }
   billMatch(lines, prods, serials) -> rows for the AI Sales screen (product pick + each serial found in stock).
   Pure functions: nothing is saved here. ===== */
const N = s => { const v = parseFloat(String(s || '').replace(/,/g, '')); return isFinite(v) ? v : 0; };
const HEAD = /^\s*(\d{1,3})\s+(.+?)\s+(\d+(?:\.\d+)?)\s*(pcs|pc|nos|no|units?|sets?|box|qty)\.?\s+(.*)$/i;
const STOP = /^(Total qty|Generated using|Page \d|Net Payable|Basic Amount|Bank detail|Terms and Conditions)/i;

export function hisabParse(pages) {
  const all = [].concat(...(pages || [])).map(s => String(s || ''));
  const out = { invoiceNo: '', date: '', customer: { name: '', address: '', gstin: '', mobile: '' }, gst: false, lines: [] };
  let cur = null, inTable = false, billTo = -1;
  const close = () => { if (cur) { finish(cur); out.lines.push(cur); } cur = null; };
  all.forEach((raw, i) => {
    const s = raw.trim(), left = s.split(/\s{2,}/)[0];
    let m;
    if (!out.invoiceNo && (m = s.match(/(?:Invoice\s*(?:No\.?|#)?|Number)\s*:?\s*([A-Z0-9][A-Z0-9\-\/]{1,20})\b/i)) && /\d/.test(m[1])) out.invoiceNo = m[1];
    if (!out.date && (m = s.match(/Date\s*:?\s*(\d{1,2}[\s\-\/][A-Za-z]{3,9}[\s\-\/]\d{4}|\d{1,2}[\-\/]\d{1,2}[\-\/]\d{2,4})/i))) out.date = m[1];
    if (billTo < 0 && (m = s.match(/Bill\s*To\s*:?\s*(.*)/i))) { billTo = i; const n0 = (m[1].split(/\s{2,}/)[0] || '').trim(); out.customer.name = /^(Invoice|Tax Invoice)?$/i.test(n0) ? '' : n0; return; }
    if (billTo >= 0 && !out.customer.name && !inTable && left && !/^(Invoice|Number|Date|GSTIN)\b/i.test(left)) { out.customer.name = left.trim(); billTo = i; return; }
    if (billTo >= 0 && !inTable && !out.customer.mobile && !/\b(Invoice|Date)\s*(No|Number)?\s*:/i.test(s)) {
      const nm = s.match(/(?:Mo(?:b(?:ile)?)?\.?(?:\s*No\.?)?|Ph(?:one)?|Contact|Cell)\s*[:\-.]?\s*(?:\+?91[\s-]?)?([6-9]\d{4}[\s-]?\d{5})\b/i) || (i - billTo <= 10 && s.replace(/GSTIN\s*:?\s*\w+/ig, '').match(/(?:^|[^\d])([6-9]\d{9})(?!\d)/));
      if (nm) out.customer.mobile = nm[1].replace(/\D/g, '');
    }
    if (billTo >= 0 && !inTable && !out.customer.gstin) {
      if ((m = s.match(/GSTIN\s*:?\s*([0-9]{2}[A-Z0-9]{13})/i))) { out.customer.gstin = m[1].toUpperCase(); return; }
      if (i - billTo <= 4 && left && !/^(Invoice|Number|Date|Mo|Mob|Mobile|Phone|Item)\b/i.test(left)) out.customer.address = (out.customer.address ? out.customer.address + ', ' : '') + left.replace(/,\s*$/, '');
    }
    if (/\bItem\b.*\bQty\b.*\bRate\b/i.test(s)) { inTable = true; return; }
    if (/\b[CS]GST\b|\bIGST\b|\(\s*(5|12|18|28)\s*%\s*\)/.test(s)) out.gst = true;
    if (STOP.test(s)) { close(); if (/^Total qty|^Net Payable|^Basic Amount/i.test(s)) inTable = false; return; }
    if (!inTable) return;
    if ((m = s.match(HEAD))) {
      const nums = (m[5].match(/[\d,]+\.\d+|\d[\d,]*/g) || []).map(N), pct = (m[5].match(/\((\d+(?:\.\d+)?)\s*%\)/) || [])[1];
      if (nums.length >= 3) {
        close();
        const vals = nums.filter((v, k) => !(pct && v === +pct && k > 0 && /\(/.test(m[5])));
        cur = { no: +m[1], name: m[2].trim(), qty: N(m[3]), rate: vals[0] || 0, disc: vals.length >= 5 ? vals[1] : 0, gstPct: pct ? +pct : 0, total: vals[vals.length - 1] || 0, more: [], serials: [] };
        return;
      }
    }
    if (cur && s) cur.more.push(s);
  });
  close();
  if (out.lines.some(l => l.gstPct > 0)) out.gst = true;
  return out;
}
/* one PDF can hold many Hisab bills (whole day download): split pages into bills.
   A page whose invoice number differs from the bill before starts a new bill; other pages join the bill before. */
export function hisabSplit(pages) {
  const out = []; let cur = null, inv = '';
  (pages || []).forEach(pg => {
    const lines = (pg || []).map(s => String(s || ''));
    let no = '';
    lines.some(s => { const m = s.match(/(?:Invoice\s*(?:No\.?|#)?|Number)\s*:?\s*([A-Z0-9][A-Z0-9\-\/]{1,20})\b/i); if (m && /\d/.test(m[1])) { no = m[1]; return true; } return false; });
    if (!cur || (no && no !== inv)) { cur = []; out.push(cur); inv = no; }
    else if (no) inv = no;
    cur.push(lines);
  });
  return out;
}
function finish(l) {
  /* lines before HSN / SN / warranty are the rest of the item name */
  const k = l.more.findIndex(x => /\bH?SN\s*:|\bS\/?N\s*[:.]|\bSERIAL|\bWARR|\bIMEI/i.test(x));
  const nm = k < 0 ? [] : l.more.slice(0, k);
  if (k < 0) l.more.slice(0, 2).forEach(x => { if (!/\d{6,}/.test(x)) nm.push(x); });
  l.name = [l.name].concat(nm).join(' ').replace(/\s+/g, ' ').trim();
  /* serial numbers can wrap in the middle: join the text without spaces, then split on commas */
  const det = (k < 0 ? '' : l.more.slice(k).join('\n'));
  const at = det.search(/(?:^|[^A-Z])(?:SN|S\/N|SERIAL(?:\s*NO)?|IMEI)\s*[:.]/i);
  if (at >= 0) {
    let t = det.slice(at).replace(/^[^:.]*[:.]/, '').replace(/\s+/g, '');
    t = t.split('|')[0];
    l.serials = t.split(/[,;]/).map(x => x.trim()).filter(x => x.length >= 4 && /\d/.test(x));
  }
  delete l.more;
}

/* serial compare: "/" and "I" are often typed for each other; O/0 and I/L/1 too */
export const serKey = s => String(s || '').toUpperCase().replace(/\//g, 'I').replace(/[^A-Z0-9]/g, '');
const loose = s => serKey(s).replace(/O/g, '0').replace(/[IL]/g, '1');
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) { const v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row.push(v); if (v < best) best = v; }
    if (best > max) return max + 1; prev = row;
  }
  return prev[b.length];
}
/** serials: [{itemId, serial, barcode, productId, status, orderId}] -> finder(code) -> {item, approx} | null */
export function serialFinder(serials) {
  const ex = {}, lo = {};
  const put = (m, k, it) => { if (!k) return; const o = m[k]; if (!o || (o.status !== 'Available' && it.status === 'Available')) m[k] = it; };
  serials.forEach(it => { [it.serial, it.barcode, it.itemId].forEach(v => { put(ex, serKey(v), it); put(lo, loose(v), it); }); });
  const avail = serials.filter(it => it.status === 'Available' && serKey(it.serial).length >= 8);
  return (code, exactOnly) => {
    const k = serKey(code); if (k.length < 4) return null;
    if (ex[k]) return { item: ex[k], approx: false };
    if (exactOnly) return null;
    if (lo[loose(code)]) return { item: lo[loose(code)], approx: true };
    if (k.length < 8) return null;
    const L = loose(code), max = k.length >= 18 ? 3 : k.length >= 12 ? 2 : 1; let hit = null, hd = max + 1, twice = false;
    avail.forEach(it => { const d = lev(L, loose(it.serial), max); if (d < hd) { hd = d; hit = it; twice = false; } else if (d === hd && hit && hit.productId !== it.productId) twice = true; });
    return hit && hd <= max && !twice ? { item: hit, approx: true } : null;
  };
}
/* product by name: model numbers count most */
const toks = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
const SKIP = new Set('CPU PCI MBD SMPS LED INCH THE AND WITH FOR GB TB DDR4 DDR5 PRO 1 2 3'.split(' '));
export function nameMatch(name, prods, info) {
  const t = Array.from(new Set(toks(name))).filter(x => !SKIP.has(x)), dig = t.filter(x => /\d/.test(x) && /[A-Z]/.test(x) || x.length >= 4 && /^\d+$/.test(x));
  const sc = prods.map(p => {
    const hayT = new Set(toks([p.name, p.brand, p.model].join(' '))), hayC = toks([p.name, p.model].join(' ')).join('');
    let s = 0, dg = 0;
    t.forEach(x => { const d = dig.indexOf(x) >= 0, hit = hayT.has(x) || (x.length >= 4 && hayC.indexOf(x) >= 0); if (hit) { s += d ? 3 : 1; if (d) dg++; } });
    return { p, s, dg, all: t.length > 0 && t.every(x => hayT.has(x) || (x.length >= 4 && hayC.indexOf(x) >= 0)) };
  }).filter(x => x.s >= 2 && (!dig.length || x.dg > 0));
  sc.sort((a, b) => b.s - a.s || (b.p.avail > 0) - (a.p.avail > 0) || b.p.avail - a.p.avail);
  const list = sc.slice(0, 5).map(x => x.p);
  if (!info) return list;
  /* sure = one product clearly fits: all model codes (or, with no code, every word of the bill name) and nobody ties with it */
  const full = sc.filter(x => dig.length ? x.dg === dig.length : x.all);
  return { list, sure: full.length === 1 && sc[0] === full[0] && (sc.length < 2 || sc[1].s < sc[0].s) };
}
/** lines from hisabParse (or the AI reader) -> rows: {name, qty, rate, serial, items:[{code, item, approx:false}], miss:[], near:[{code, item}], m:[prods], pick, byName, sure}
   29 Dec: only an EXACT serial is taken (same letters; only "/" = "I", spaces and dashes ignored). Shop serials of one box differ by the last 1-3 letters,
   so a "nearly same" serial is a DIFFERENT piece: it is only shown as near (for a person to check) and never filled in.
   Product: from the exact serials. With no exact serial, the name is only a guess (byName) and sure=false. */
export function billMatch(lines, prods, serials) {
  const find = serialFinder(serials || []), used = {};
  return lines.map(l => {
    const codes = l.serials || (l.serial ? String(l.serial).split(/[,;]\s*/) : []);
    const items = [], miss = [], near = [];
    codes.forEach(c => { const f = find(c, true); if (f && !used[f.item.itemId]) { used[f.item.itemId] = 1; items.push({ code: c, item: f.item, approx: false }); } else miss.push(c); });
    miss.forEach(c => { const f = find(c); if (f && f.approx) near.push({ code: c, item: f.item }); });
    const cnt = {}; items.forEach(x => { cnt[x.item.productId] = (cnt[x.item.productId] || 0) + 1; });
    const bySer = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).map(id => prods.find(p => p.id === id)).filter(Boolean);
    const byNm = nameMatch(l.name, prods, true);
    const m = bySer.concat(byNm.list.filter(p => !bySer.some(q => q.id === p.id))).slice(0, 6);
    const byName = !bySer.length;
    /* name alone is "sure" only when every model code of the bill name is in exactly one product */
    const sure = !byName || (!codes.length && byNm.sure);
    return { name: l.name, qty: Math.max(1, +l.qty || 1), rate: +l.rate || 0, serial: codes.join(', '), items, miss, near, m, pick: m[0] ? m[0].id : '', byName, sure };
  });
}
