/* Purchase PDF bill reader - same parser as the live ERP (JS_PurImport.html). Never invents data. */
import { qLoadJs, ASSET_BASE } from '../lib/core.js';
const PI_NUM = /\d[\d,]*\.\d{1,2}/g;
export const piN = s => { const v = parseFloat(String(s || '').replace(/,/g, '')); return isFinite(v) ? v : 0; };
export const piNorm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const PI_MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function piDate(s) {
  const mn = String(s || '').match(/(\d{1,2})[-\/. ]([A-Za-z]{3})[a-z]*[-\/., ]+(\d{2,4})/);
  if (mn && PI_MON[mn[2].toLowerCase()]) { let y = +mn[3]; if (y < 100) y += 2000; return y + '-' + String(PI_MON[mn[2].toLowerCase()]).padStart(2, '0') + '-' + String(+mn[1]).padStart(2, '0'); }
  const m = String(s || '').match(/(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/); if (!m) return '';
  let y = +m[3]; if (y < 100) y += 2000; const mo = +m[2], d = +m[1];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}
const piQtyUnit = t => {   // Tally prints the unit after the rate too ('3 PCS 26,000.00 PCS 78,000.00'): pick the qty where qty x a rate on the row = the amount
  const re = /(?<![\d,.])(\d+(?:\.\d+)?)\s*(Nos|No|Pcs|Pc|Unit|Units|Set|Sets|Pkt|Box|Mtr|Mtrs|Meter|Kg|Ltr|Pair|Roll|Rolls|Bdl|Ea|Each)\b/gi; let m; const all = [];
  while ((m = re.exec(t))) all.push(m);
  if (!all.length) return null;
  const dec = (t.match(PI_NUM) || []).map(piN), amt = dec.length ? dec[dec.length - 1] : 0;
  if (amt) { const ok = all.find(q => { const n = piN(q[1]); return n > 0 && dec.slice(0, -1).some(r => Math.abs(n * r - amt) <= Math.max(1, amt * 0.012)); }); if (ok) return ok; }
  const whole = all.filter(q => !/[.,]\d*$/.test(q[1]) || /\.0+$/.test(q[1]));
  return whole.length ? whole[whole.length - 1] : all[all.length - 1];
};
const PI_GST = ['0.25', '3', '5', '12', '18', '28'];
const PI_SKIP_VENDOR = /^(irn\b|ack\b|e-?invoice|tax\s*invoice|invoice|original|duplicate|triplicate|bill of supply|gstin|e-?way|page|\(?(original|duplicate)|cash|credit)/i;
/** lines: array of text lines of ONE invoice page. Returns a draft. Never invents data. */
export function piParseLines(lines) {
  const L = lines.map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean), T = L.join('\n'), warn = [];
  const o = { vendor: '', gstin: '', invoiceNo: '', invoiceDate: '', terms: '', orderNo: '', subtotal: 0, sgst: 0, cgst: 0, igst: 0, grandTotal: 0, lines: [], warnings: warn };
  // invoice no / date / order no / terms
  const DATE_RE = '(\\d{1,2}[-\\/.]\\d{1,2}[-\\/.]\\d{2,4}|\\d{1,2}[- ][A-Za-z]{3}[a-z]*[-, ]+\\d{2,4})', LBL = /^(dated?|delivery|dispatch|mode|terms|buyer|reference|other|invoice|date|no)\.?$/i;
  let m = T.match(/(?:Invoice|Bill|Inv|Tax\s*Invoice)\s*(?:No|Number|#)\.?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\/\-\._]{2,30})/i); if (m && !LBL.test(m[1])) o.invoiceNo = m[1];
  if (!o.invoiceDate) { const bi = L.findIndex(t => /\bBill\s*Date\s*:?\s*$/i.test(t) || /\bBill\s*Date\s*:?\s*(?!\d)/i.test(t) && !new RegExp(DATE_RE, 'i').test(t.replace(/.*Bill\s*Date\s*:?/i, ''))); if (bi >= 0) for (let k = bi; k <= bi + 3 && k < L.length; k++) { const t2 = L[k].replace(new RegExp('Due\\s*Dates?\\s*[:\\-]?\\s*' + DATE_RE, 'gi'), ' '), dm = t2.match(new RegExp(DATE_RE, 'i')); if (dm && piDate(dm[1])) { o.invoiceDate = piDate(dm[1]); break; } } }   // label 'Bill Date :' and the value is printed on a later row (ignore the Due Date)
  if (!o.invoiceDate) { m = T.replace(new RegExp('Due\\s*Dates?\\s*[:\\-]?\\s*' + DATE_RE, 'gi'), ' ').match(new RegExp('(?:Invoice\\s*|Bill\\s*)?Dated?\\s*[:\\-]?\\s*' + DATE_RE, 'i')); if (m) o.invoiceDate = piDate(m[1]); }
  // Tally style: labels on one row ("Invoice No.  Dated"), values on the next row ("KSIT/5841/26-27  25-Nov-26")
  if (!o.invoiceNo || !o.invoiceDate) {
    const hi2 = L.findIndex(t => /Invoice\s*(No|Number)\.?\s+Dated?\b/i.test(t));
    if (hi2 >= 0 && L[hi2 + 1]) { const nx = [L[hi2 + 1], L[hi2 + 2] || ''].find(x => new RegExp(DATE_RE, 'i').test(x) && /\d{3}/.test(x)) || L[hi2 + 1]; if (!o.invoiceDate) { const dre = new RegExp(DATE_RE, 'gi'); let dm; while ((dm = dre.exec(nx))) { const v = piDate(dm[1]); if (v) { o.invoiceDate = v; break; } } } const nm = nx.match(/(?:^|\s)([A-Z0-9][A-Z0-9\/\-\._]{2,30})(?=\s+\d{1,2}[- ][A-Za-z]{3}|\s+\d{1,2}[-\/.]\d{1,2}[-\/.]\d{2,4}|\s*$)/i); if (nm && !o.invoiceNo && !LBL.test(nm[1])) o.invoiceNo = nm[1]; }
  }
  if (!o.invoiceDate) { const dm = T.match(new RegExp('\\bdt\\.?\\s*' + DATE_RE, 'i')); if (dm) o.invoiceDate = piDate(dm[1]); }
  m = T.match(/(?:Order|PO|P\.O\.)\s*(?:No|Number)\.?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\/\-]{2,25})/i); if (m && !LBL.test(m[1])) o.orderNo = m[1];
  m = T.match(/(?:Terms|Payment Terms)\s*[:\-]?\s*(\d+\s*Days?)/i) || T.match(/Terms of Payment[^\n]*\n[^\n]*?\b(\d+\s*Days?)\b/i); if (m) o.terms = m[1];
  // vendor GSTIN: first GSTIN that is not right after a buyer-type label
  const gre = /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g; let gm;
  const OWN = /BEMPC0588L/;
  while ((gm = gre.exec(T))) { if (OWN.test(gm[0])) continue; const before = T.slice(Math.max(0, gm.index - 60), gm.index); if (!/(bill\s*to|buyer|consignee|ship\s*to|party|customer|recipient|sold\s*to)[^]*$/i.test(before) || o.gstin === '') { if (!/(bill\s*to|buyer|consignee|ship\s*to|sold\s*to)[^]*$/i.test(before)) { o.gstin = gm[0]; break; } } }
  // vendor name: 1) "For XYZ" signature  2) "certified that XYZ has supplied"  3) name saved earlier for this GSTIN  4) mail sender  5) top line
  const me = /C\s*COMPUTER/i, clean = v => String(v || '').replace(/[|"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  let vf = (T.match(/^For\s+(?!your\b)(?:M\/s\.?\s*)?([A-Z][A-Za-z0-9 &.,'()\-]{2,60}?)(?:\s+Authori[sz]ed.*)?$/mi) || [])[1];
  if (vf && /^your\b/i.test(vf)) vf = '';   // 'For your IT Solution' is a tagline, not the seller
  if (!vf) { const fr = T.match(/(?:^|\s)FOR\s+([A-Z][A-Z0-9&.\-]*(?: [A-Z][A-Z0-9&.\-]*){0,4})\s*$/m); if (fr && !me.test(fr[1]) && !/^(YOUR|THE|ALL|ANY)\b/.test(fr[1])) vf = fr[1].replace(/^(\w)(\w*)/, (x, f, r) => f + r.toLowerCase()).replace(/\b(Pvt|Ltd)\b/gi, w => w); }   // 'FOR REMEDY' next to the signature
  if (vf && me.test(vf)) vf = (T.match(/^For\s+(?!.*C\s*COMPUTER)(?:M\/s\.?\s*)?([A-Z][A-Za-z0-9 &.,'()\-]{2,60}?)(?:\s+Authori[sz]ed.*)?$/mi) || [])[1];
  if (!vf) { const c = T.match(/certified that\s+(.{3,60}?)\s+has supplied/i); if (c && !me.test(c[1])) vf = c[1]; }
  if (!vf && o.gstin) { vf = piVendorMap()[o.gstin]; if (vf && /\bCIN\b|PAN\s*No|GSTIN|^\W*$/i.test(vf)) vf = ''; }
  if (!vf && PI_HINT.from) { const f = clean(String(PI_HINT.from).replace(/<.*>/, '')); if (f.length > 3 && !/@|gmail|account|noreply|^sales$|^tax invoice$/i.test(f)) vf = f.replace(/^Account\s+\w+\s+/i, ''); }
  if (!vf) for (let i = 0; i < Math.min(L.length, 8); i++) { const t = clean(L[i]).replace(/\s+(CIN|PAN|GSTIN|Date|Voucher|Invoice|Original)\b.*$/i, '').trim(); if (t.length >= 6 && t.length <= 60 && /\b(PVT|LTD|LIMITED|LLP|TRADERS|ENTERPRISES?|INFOTECH|INFOWARE|SYSTEMS?|SOLUTIONS?|COMPUTERS?|TECHNOLOGIES|ELECTRONICS)\b/i.test(t) && !me.test(t) && !/head\s*office|bill\s*to|ship\s*to/i.test(t)) { vf = t; break; } }
  if (!vf) for (let i = 0; i < Math.min(L.length, 12); i++) { const t = clean(L[i]).replace(/\s+(Invoice\s*(No|Number)\.?|Dated?|Delivery Note|Mode\/Terms.*|Voucher No.*)(\s+(Dated?|Delivery Note.*))?$/i, '').trim(); if (PI_SKIP_VENDOR.test(t) || /\bCIN\b|PAN\s*No|GSTIN|head\s*office/i.test(t) || /invoice|voucher|shree|shri|jay |jai |namah|ganesh|printed on|user\s*:/i.test(t) || /^[\d\W]+$/.test(t) || /^[0-9a-f]{16,}/i.test(t) || t.length < 4) continue; vf = t.replace(/\s*\(.*$/, ''); break; }
  o.vendor = clean(vf);
  // Earth Syscom style (ERP, not Tally): '1 CODE NAME HSN NOS qty rate total disc taxable cgst% amt sgst% amt igst% amt tax', serials in a separate 'Item Code  Serial No.' table
  const ER = /^(\d{1,3})\s+([A-Z0-9][A-Z0-9\-\/]{3,20})\s+(.+?)\s+(\d{6,8})\s+([A-Za-z]{2,5})\s+(\d+(?:\.\d+)?)\s+([\d,]+\.\d\d)\s+([\d,]+\.\d\d)\s+([\d,]+\.\d\d)\s+([\d,]+\.\d\d)\s+(\d{1,2}(?:\.\d+)?)\s+([\d,]+\.\d\d)\s+(\d{1,2}(?:\.\d+)?)\s+([\d,]+\.\d\d)\s+(\d{1,2}(?:\.\d+)?)\s+([\d,]+\.\d\d)/;
  let ET = null;
  if (L.some(t => ER.test(t))) {
    ET = { c: 0, s: 0, i: 0, sub: 0 }; let cur = null;
    L.forEach(t => {
      const m = t.match(ER);
      if (m) { const qty = piN(m[6]), tax = piN(m[10]); cur = { sr: m[1], code: m[2], desc: (m[2] + ' ' + m[3]).replace(/[^\x20-\x7E]/g, ' '), hsn: m[4], gst: String(piN(m[11]) + piN(m[13]) + piN(m[15])), qty, rate: qty ? Math.round(tax / qty * 100) / 100 : 0, listRate: piN(m[7]), amount: tax, serialCand: [], productId: '', has: true }; o.lines.push(cur); ET.c += piN(m[12]); ET.s += piN(m[14]); ET.i += piN(m[16]); ET.sub += tax; return; }
      if (!cur) return;
      if (/^(cdc|total|round|invoice value|no\.|remarks|terms|discount)/i.test(t) || /\d[\d,]*\.\d\d/.test(t)) { cur = null; return; }
      if (/[A-Za-z]{2}/.test(t)) cur.desc += ' ' + t.replace(/[^\x20-\x7E]/g, ' ');
    });
    const si = L.findIndex(t => /Item\s*Code\s+Serial\s*No/i.test(t));
    if (si >= 0) for (let i = si + 1; i < L.length; i++) {
      const t = L[i]; if (/^(remarks|terms|for\s|customer)/i.test(t)) break;
      const m = t.match(/^(\d{1,3})\s+([A-Z0-9][A-Z0-9\-\/]{3,20})\s+(.+)$/); if (!m) continue;
      const ln = o.lines.find(l => l.code === m[2]) || o.lines.find(l => l.sr === m[1]); if (!ln) continue;
      m[3].split(/[\s,;]+/).filter(x => /^[A-Z0-9][A-Z0-9\-\/]{4,24}$/i.test(x) && /\d/.test(x)).forEach(x => ln.serialCand.push(x));
    }
    o.lines.forEach(l => { delete l.code; });
  }
  // find table
  let hi = L.findIndex(t => /(description|particulars|item|product\s*name)/i.test(t) && /(qty|quantity)/i.test(t));
  if (hi < 0) hi = L.findIndex(t => /(description|particulars)/i.test(t));
  let end = L.findIndex((t, i) => i > hi && (/^(sub\s*total|total\b|grand\s*total|amount in words|amount chargeable|taxable|add\s*:|less\s*:|(c|s|i)gst\b|output\s*(c|s|i)gst|round\s*off|continued to page|subject to|this is a computer)/i.test(t) || /^[\d,]+\.\d\d$/.test(t)));
  if (o.lines.length) { }
  else if (hi < 0) warn.push('Item table not found - please add the items by hand.');
  else {
    if (end < 0) end = L.length;
    let cur = null;
    const flush = () => { if (cur) { if (cur.has) o.lines.push(cur); cur = null; } };
    const SER = /^[A-Z0-9][A-Z0-9\-\/]{7,24}$/i;
    const fill = (c, t) => {   // numbers of one item line: HSN, GST %, qty, rate, amount (+ a serial printed after the amount)
      const qm = piQtyUnit(t);   // LAST qty+unit on the row (a name like '1.5 MTR CAT-6' must not be read as the quantity)
      const hl = (t.match(/\b(\d{4,8})\b/g) || []).filter(h => h !== c.sr), hs = hl.find(h => h.length >= 6) || hl[0] || '';
      if (hs && !c.hsn) c.hsn = hs;
      const g = (t.match(/(\d{1,2}(?:\.\d+)?)\s*%/g) || []).map(x => String(parseFloat(x))).find(x => PI_GST.includes(x)); if (g) c.gst = g;
      const dec = (t.match(PI_NUM) || []).map(piN), qty = piN(qm[1]), amount = dec.length ? dec[dec.length - 1] : 0;
      let pre = t.slice(0, Math.min(...[hs ? t.indexOf(hs) : 1e9, t.indexOf(qm[0]), (t.search(/\d{1,2}(?:\.\d+)?\s*%/) + 1 || 1e9) - 1].filter(x => x >= 0)));
      if (c.desc === '' || c.has === false) { pre = pre.replace(/^\d{1,3}\s+/, c.desc === '' ? '' : '$&'); }
      if (/[A-Za-z]/.test(pre)) c.desc = (c.desc + ' ' + pre).trim();
      const lastNum = (t.match(PI_NUM) || []).pop(), tail = lastNum ? t.slice(t.lastIndexOf(lastNum) + lastNum.length).trim().split(/\s+/) : [];
      tail.forEach(x => { if (SER.test(x) && /\d/.test(x)) c.serialCand.push(x); });
      c.qty = qty; c.amount = amount; c.listRate = dec.length > 1 ? dec[0] : 0; c.rate = qty ? Math.round(amount / qty * 100) / 100 : c.listRate; c.has = true;
    };
    for (let i = hi + 1; i < end; i++) {
      const t = L[i], sr = t.match(/^(\d{1,3})\.?\s+(?=[A-Za-z0-9])(.*)$/), hasQ = (() => { const q = piQtyUnit(t); return !!q && /\d[\d,]*\.\d{1,2}/.test(t.replace(q[0], ' ')); })();   // qty+unit AND money on the row
      const next = o.lines.length + (cur && cur.has ? 1 : 0) + 1;
      if (sr && +sr[1] === next && /[A-Za-z]{2}/.test(sr[2]) && !(cur && !cur.has)) {
        flush(); cur = { sr: sr[1], desc: '', hsn: '', gst: '', qty: 0, rate: 0, amount: 0, serialCand: [], productId: '', has: false };
        if (hasQ) fill(cur, sr[2]); else cur.desc = sr[2].replace(/\s+\d{4,8}\s*$/, m => { cur.hsn = m.trim(); return ''; }).trim();
      } else if (cur && !cur.has && hasQ) fill(cur, t);
      else if (cur && cur.has && (t.match(/\b\d{4}[A-Z0-9]{6,10}\b/g) || []).filter(x => /[A-Z]/.test(x)).length >= 1 && !/\s\d{1,3}(,\d{3})*\.\d\d\s*$/.test('') && (t.match(/\b\d{4}[A-Z0-9]{6,10}\b/g) || []).filter(x => /[A-Z]/.test(x)).length * 12 >= t.replace(/\s/g, '').length * 0.5) { (t.match(/\b\d{4}[A-Z0-9]{6,10}\b/g) || []).filter(x => /[A-Z]/.test(x)).forEach(x => { if (!cur.serialCand.includes(x)) cur.serialCand.push(x); }); }
      else if (cur) {
        const stk = t.split(/[\s,;]+/).filter(Boolean);
        if (cur.has && /^[A-Z0-9][\w\-\/ ]{1,30}:\s*[A-Z0-9][A-Z0-9\-\/]{5,24}$/i.test(t) && /\d/.test(t.split(':').pop())) cur.serialCand.push(t.split(':').pop().trim());
        else if (stk.length >= 1 && cur.has && stk.every(x => SER.test(x) && /\d/.test(x) && /[A-Z]/i.test(x)) && /,/.test(t + ',')) stk.forEach(x => cur.serialCand.push(x));
        else if (SER.test(t) && /\d/.test(t) && !/\s/.test(t)) cur.serialCand.push(t);
        else if (cur.has && Math.round(cur.qty) === 1 && !cur.serialCand.length && /^[A-Z0-9][A-Z0-9\-\/]{3,20}(\s*[, ]\s*[A-Z0-9\-\/]{3,20}){1,2}$/.test(t) && /[A-Z]/.test(t) && /\d/.test(t)) cur.serialCand.push(t.replace(/\s*,\s*|\s+/g, ' '));
        else if (t.split(' ').length >= 2 && t.split(' ').every(x => SER.test(x) && /\d/.test(x) && /[A-Z]/i.test(x))) t.split(' ').forEach(x => cur.serialCand.push(x));
        else if (/^(round\s*off|roundoff|rounding)/i.test(t)) { }
        else if (cur.has && /^\d{3,7}$/.test(t) && cur.serialCand.length < Math.max(1, Math.round(cur.qty))) cur.serialCand.push(t);
        else if (!cur.has && !/^(previous|outstanding|page|continued)/i.test(t)) cur.desc += ' ' + t;
        else if (cur.has && /^[A-Za-z]/.test(t) && !/^(previous|outstanding|page|continued|sub|total|sgst|cgst|igst|round)/i.test(t)) cur.desc += ' ' + t;
      }
    }
    flush();
  }
  // Remedy style: 'No Particulars HSN Qty Rate Disc Amt SGST CGST Net' with NO unit word:  '1  Lenovo LED ...  85285200  1  7189.00  1.00  7117.11  9.00  9.00  8398.19'
  if (!o.lines.length) {
    const RM = /^(\d{1,3})\s+(.+?)\s+(\d{6,8})\s+(\d+(?:\.\d+)?)\s+([\d,]+\.\d\d)\s+(\d+(?:\.\d+)?)\s+([\d,]+\.\d\d)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+([\d,]+\.\d\d)$/;
    let cur = null;
    for (let i = 0; i < L.length; i++) {
      const t = L[i], m = t.match(RM);
      if (m) { const qty = piN(m[4]), tx = piN(m[7]); if (cur) o.lines.push(cur); cur = { sr: m[1], desc: m[2], hsn: m[3], gst: String(piN(m[8]) + piN(m[9])), qty, rate: qty ? Math.round(tx / qty * 100) / 100 : piN(m[5]), amount: tx, listRate: piN(m[5]), serialCand: [], productId: '', has: true }; continue; }
      if (!cur) continue;
      if (/^(tax\s*summary|total|round|net\s*amount|rs\.?\s*in\s*words|amount)/i.test(t) || /[\d,]+\.\d\d/.test(t)) { o.lines.push(cur); cur = null; continue; }
      if (/\s/.test(t) || !/^[A-Z0-9]+$/.test(t)) cur.desc += ' ' + t;   // wrapped name; a single long code (1S67DD...) is the item code, not part of the name
    }
    if (cur) o.lines.push(cur);
  }
  // generic fallback for unknown bill layouts: any row with words + a quantity/unit + money amounts
  if (!o.lines.length) {
    const BAD = /^(sub\s*total|total|grand|amount|taxable|sgst|cgst|igst|gst|tax|round|bank|a\/c|ifsc|branch|gstin|pan|state|phone|ph\b|mob|email|e-mail|terms|declaration|for\b|authori|signature|invoice|date|dated|buyer|consignee|ship|bill to|place|vehicle|transport|e-way|irn|ack|page|hsn|sr\b|sl\b|s\.no|no\.|description|particulars|previous|outstanding)/i;
    let n = 0, lastL = null;
    L.forEach(t => {
      if (lastL && !BAD.test(t)) { const sk = (t.match(/\b\d{4}[A-Z0-9]{6,10}\b/g) || []).filter(x => /[A-Z]/.test(x)); if (sk.length && !/\d+\s*(Nos|Pcs)\b/i.test(t)) { sk.forEach(x => { if (!lastL.serialCand.includes(x)) lastL.serialCand.push(x); }); return; } }
      if (BAD.test(t)) return;
      const dec = (t.match(PI_NUM) || []).map(piN), qm = t.match(/(\d+(?:\.\d+)?)\s*(Nos|No|Pcs|Pc|Unit|Units|Set|Sets|Pkt|Box|Mtr|Mtrs|Meter|Kg|Ltr|Pair|Roll|Rolls|Bdl|Ea|Each)\b/i);
      if (dec.length < 1 || !qm || !/[A-Za-z]{3}/.test(t)) return;
      const qty = piN(qm[1]); if (!qty) return;
      const amount = dec[dec.length - 1]; if (!amount) return;
      const cut = Math.min(...[t.indexOf(qm[0]), (t.search(/\d{1,2}(?:\.\d+)?\s*%/) + 1 || 1e9) - 1, (t.search(/\s\d{4,8}\s/) + 1 || 1e9) - 1].filter(x => x > 0));
      const desc = t.slice(0, cut).replace(/^\d{1,3}\.?\s+(?=[A-Za-z])/, '').replace(/\s+/g, ' ').trim();
      if (!/[A-Za-z]{3}/.test(desc)) return;
      const hs = (t.match(/\b(\d{4,8})\b/g) || [])[0] || '', g = (t.match(/(\d{1,2}(?:\.\d+)?)\s*%/) || [])[1] || '';
      lastL = { sr: String(++n), desc, hsn: hs, gst: g, qty, rate: Math.round(amount / qty * 100) / 100, amount, serialCand: [], productId: '', has: true }; o.lines.push(lastL);
    });
    if (o.lines.length) { const ix = warn.indexOf('Item table not found - please add the items by hand.'); if (ix >= 0) warn.splice(ix, 1); warn.push('Aa bill no format alag chhe - items andaje vanchya chhe. Badhu barabar check karo.'); }
  }
  // layout with no unit word (Qty 3.00 Rate 1500.00 Amount 4500.00): row = "1 NAME HSN qty rate amount ..." and qty x rate = amount
  if (!o.lines.length) {
    const RW = /^(\d{1,3})\.?\s+([A-Za-z].*?)\s+(\d{4,8})\s+(\d+(?:\.\d+)?)\s+(\d[\d,]*\.\d\d)\s+(\d[\d,]*\.\d\d)\b/;
    let cur2 = null;
    for (let i = 0; i < L.length; i++) {
      const t = L[i], m2 = t.match(RW);
      if (m2 && Math.abs(piN(m2[4]) * piN(m2[5]) - piN(m2[6])) <= 1 && piN(m2[4]) > 0) {
        cur2 = { sr: m2[1], desc: m2[2].trim(), hsn: m2[3], gst: '', qty: piN(m2[4]), rate: piN(m2[5]), amount: piN(m2[6]), listRate: piN(m2[5]), serialCand: [], productId: '', has: true }; o.lines.push(cur2); continue;
      }
      if (cur2) {
        if (/^(total|sub\s*total|grand|bank|round)/i.test(t)) { cur2 = null; continue; }
        t.split(/[\s,;]+/).map(x => x.replace(/\.+$/, '')).filter(x => /^[A-Z0-9][A-Z0-9\-\/]{5,24}$/i.test(x) && /\d/.test(x) && /[A-Za-z]/.test(x)).forEach(x => cur2.serialCand.push(x));
      }
    }
    if (o.lines.length) { const ix = warn.indexOf('Item table not found - please add the items by hand.'); if (ix >= 0) warn.splice(ix, 1); }
  }
  // totals (never use Previous Balance / Outstanding)
  const last = re => { const x = L.find(t => re.test(t) && /\d/.test(t) && !/(previous|outstanding|balance)/i.test(t)); if (!x) return 0; const d = x.match(PI_NUM); return d ? piN(d[d.length - 1]) : (piN((x.match(/\d[\d,]*/g) || []).pop())); };
  o.subtotal = last(/^sub\s*total/i); o.sgst = last(/\bSGST\b/i); o.cgst = last(/\bCGST\b/i); o.igst = last(/\bIGST\b/i);
  o.grandTotal = last(/(grand\s*total|net\s*amount|total\s*amount|invoice\s*total|final\s*amount)/i);
  if (!o.grandTotal) { const gm2 = T.match(/Grand\s*Total\s*[:\-]*\s*(\d[\d,]*\.\d\d)/i); if (gm2) o.grandTotal = piN(gm2[1]); }
  const dl = L.find(t => /discount/i.test(t) && /\(-\)\s*[\d,]+\.\d\d/.test(t)), disc = dl ? piN(dl.match(/\(-\)\s*([\d,]+\.\d\d)/)[1]) : 0;
  if (disc && o.subtotal && o.grandTotal && Math.abs(o.subtotal - disc + o.sgst + o.cgst + o.igst - o.grandTotal) <= 2 && o.lines.length) {
    const f = (o.subtotal - disc) / o.subtotal;
    o.lines.forEach(l => { l.amount = Math.round(l.amount * f * 100) / 100; l.rate = l.qty ? Math.round(l.amount / l.qty * 100) / 100 : l.rate; });
    o.subtotal = Math.round((o.subtotal - disc) * 100) / 100; o.discount = disc;
    warn.push('Bill par ' + disc.toFixed(2) + ' discount chhe - item na bhav discount pachhi na mukya chhe.');
  }
  if (ET) { if (!o.cgst && !o.sgst && !o.igst) { o.cgst = Math.round(ET.c * 100) / 100; o.sgst = Math.round(ET.s * 100) / 100; o.igst = Math.round(ET.i * 100) / 100; } if (!o.subtotal) o.subtotal = Math.round(ET.sub * 100) / 100; }
  o.lines.forEach(l => { l.serialCand = (l.serialCand || []).map(x => String(x).replace(/[.,;:]+$/, '')); });
  const sum = o.lines.reduce((a, l) => a + l.amount, 0);
  if (!o.subtotal && sum) { const sl = L.find(t => /^[\d,]+\.\d{1,2}$/.test(t) && Math.abs(piN(t) - sum) <= 1); if (sl) o.subtotal = piN(sl); }
  if (!o.subtotal && sum && o.grandTotal && Math.abs(sum + o.sgst + o.cgst + o.igst - o.grandTotal) <= 2) o.subtotal = Math.round(sum * 100) / 100;
  if (!o.grandTotal) { const gi = L.findIndex(t => /^total\b/i.test(t) && /\b(pcs|nos|no|unit|units|set|sets)\b/i.test(t)), gl = gi >= 0 ? L[gi].replace(/(?<![\d,.])\d+(?:\.\d+)?\s*(Nos|No|Pcs|Pc|Unit|Units|Set|Sets)\b/gi, ' ') : ''; let gn = gl.match(PI_NUM) || []; if (!gn.length && gi >= 0 && /^\W{0,3}\s*[\d,]+\.\d\d$/.test(L[gi + 1] || '')) gn = L[gi + 1].match(PI_NUM); if (gn.length) o.grandTotal = piN(gn[gn.length - 1]); }
  if (!o.grandTotal && o.subtotal && (o.sgst + o.cgst + o.igst)) o.grandTotal = Math.round((o.subtotal + o.sgst + o.cgst + o.igst) * 100) / 100;
  if (!o.subtotal && sum && o.grandTotal && Math.abs(sum + o.sgst + o.cgst + o.igst - o.grandTotal) <= 2) o.subtotal = Math.round(sum * 100) / 100;
  if (!o.invoiceNo) warn.push('Invoice number not found - please type it.');
  if (!o.invoiceDate) warn.push('Invoice date not found - please set it.');
  if (!o.lines.length) warn.push('No item lines were read.');
  if (o.subtotal && o.lines.length && Math.abs(sum - o.subtotal) > 1) warn.push('Item total (' + sum.toFixed(2) + ') does not match Sub Total (' + o.subtotal.toFixed(2) + '). Check the lines.');
  if (o.grandTotal && o.subtotal && Math.abs(o.subtotal + o.sgst + o.cgst + o.igst - o.grandTotal) > 2) warn.push('Sub Total + tax does not match Grand Total. Check the bill.');
  o.lines.forEach(l => {   // serials printed inside the description as a comma list: move them to the serial box
    const m = l.desc.match(/(?:^|\s)((?:[A-Z0-9][A-Z0-9\-\/]{7,24})(?:\s*,\s*[A-Z0-9][A-Z0-9\-\/]{7,24})+)\s*,?\s*$/i);
    if (m) { const toks = m[1].split(/\s*,\s*/).filter(x => /\d/.test(x)); if (toks.length >= 2) { l.serialCand = l.serialCand.concat(toks); l.desc = l.desc.slice(0, l.desc.lastIndexOf(m[1])).trim(); } }
  });
  o.lines.forEach(l => { l.desc = l.desc.replace(/\s+/g, ' ').trim(); if (l.serialCand.length) l.serial = l.serialCand.join('\n'); });
  const gr = o.subtotal ? Math.round((o.sgst + o.cgst + o.igst) / o.subtotal * 100) : 0;
  if ([5, 12, 18, 28].includes(gr)) o.lines.forEach(l => { if (!l.gst) l.gst = String(gr); });
  return o;
}
export let PI_HINT = {};
export function setPiHint(h) { PI_HINT = h || {}; }
export function piVendorMap() { try { return JSON.parse(localStorage.getItem('ccPiVendors') || '{}'); } catch (e) { return {}; } }
export function piVendorSave(g, v) { if (!g || !v || /\bCIN\b|PAN\s*No|GSTIN/i.test(v)) return; try { const m = piVendorMap(); m[g] = v; localStorage.setItem('ccPiVendors', JSON.stringify(m)); } catch (e) { } }
/** pages: array of line-arrays. Same invoice number on several pages (Original / Transporter copy) = ONE invoice. */
export function piParsePages(pages) {
  // Tally prints a long bill on 2+ pages: page 1 ends 'continued to page number 2', page 2 says '(Page 2)' and holds the tax + total.
  // Join those into ONE page first, so the items, CGST/SGST and the total are read together.
  const HDR = t => /(description|particulars|item|product\s*name)/i.test(t) && /(qty|quantity)/i.test(t);
  const joined = [];
  pages.forEach(pl => {
    const prev = joined[joined.length - 1], top = pl.slice(0, 4).join(' ');
    const cont = prev && (/\(\s*Page\s*[2-9]\d*\s*\)/i.test(top) || prev.some(t => /continued to page/i.test(t))) && !/\(\s*Page\s*1\s*\)/i.test(top);
    if (!cont) { joined.push(pl.slice()); return; }
    const ci = prev.findIndex(t => /continued to page/i.test(t)), head = ci >= 0 ? prev.slice(0, ci) : prev;
    let hi = pl.findIndex(HDR); if (hi < 0) hi = 0; else { hi++; if (/^no\.?$/i.test(String(pl[hi] || '').trim())) hi++; }
    joined[joined.length - 1] = head.concat(pl.slice(hi));
  });
  const out = [], seen = {};
  joined.forEach(pl => {
    const d = piParseLines(pl), k = piNorm(d.invoiceNo) || ('P' + out.length);
    if (seen[k]) { seen[k].copies++; return; }
    d.copies = 1; seen[k] = d; out.push(d);
  });
  return out;
}
/* pdf.js is served from our own site first (fast, no CDN needed); CDN only as a fallback */
const PDFJS_OWN = ASSET_BASE + 'pdfjs/';
export async function pdfLib() {
  if (!window.pdfjsLib) await qLoadJs([PDFJS_OWN + 'pdf.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js']);
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_OWN + 'pdf.worker.min.js';
}
async function pdfOpen(file) {
  const data = new Uint8Array(await file.arrayBuffer());
  const t = new Promise((_, no) => setTimeout(() => no(new Error('PDF vanchvama bov var lage chhe. Net check karo athva photo upload karo.')), 25000));
  return Promise.race([window.pdfjsLib.getDocument({ data }).promise, t]);
}
export async function piPdfPages(file, maxPages) {
  await pdfLib();
  const pdf = await pdfOpen(file), pages = [];
  for (let n = 1; n <= Math.min(pdf.numPages, maxPages || 12); n++) {
    const tc = await (await pdf.getPage(n)).getTextContent(), rows = [];
    tc.items.forEach(it => { if (!it.str || !it.str.trim()) return; const y = it.transform[5], x = it.transform[4]; let r = rows.find(q => Math.abs(q.y - y) < 3); if (!r) { r = { y, it: [] }; rows.push(r); } r.it.push({ x, w: it.width || 0, s: it.str }); });
    rows.sort((a, b) => b.y - a.y);
    pages.push(rows.map(r => { r.it.sort((a, b) => a.x - b.x); let s = '', px = null; r.it.forEach(i => { s += (px !== null && i.x - px > 6 ? '  ' : (px !== null ? ' ' : '')) + i.s; px = i.x + i.w; }); return s; }));
  }
  return pages;
}
/** PDF (first page by default) -> one stacked JPEG Blob, so a PDF bill can be read / saved like a photo. */
export async function pdfToImageBlob(file, maxPages, width) {
  maxPages = maxPages || 1; width = width || 1300;
  await pdfLib();
  const pdf = await pdfOpen(file), cs = [];
  for (let n = 1; n <= Math.min(pdf.numPages, maxPages); n++) {
    const pg = await pdf.getPage(n), v0 = pg.getViewport({ scale: 1 }), v = pg.getViewport({ scale: width / v0.width }), c = document.createElement('canvas');
    c.width = Math.round(v.width); c.height = Math.round(v.height); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: g, viewport: v }).promise; cs.push(c);
  }
  const out = document.createElement('canvas'); out.width = cs[0].width; out.height = cs.reduce((a, c) => a + c.height, 0);
  const og = out.getContext('2d'); let y = 0; cs.forEach(c => { og.drawImage(c, 0, y); y += c.height; });
  return await new Promise(r => out.toBlob(r, 'image/jpeg', 0.85));
}
export async function piSha(file) { try { const h = await crypto.subtle.digest('SHA-256', await file.arrayBuffer()); return Array.from(new Uint8Array(h)).map(b => b.toString(16).padStart(2, '0')).join(''); } catch (e) { return ''; } }
export const piDataUrl = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });


/** Free in-browser OCR (Tesseract.js) -> text rows for piParseLines. Returns [] on any failure. */
export async function piOcrLines(dataUrl) {
  try {
    if (!window.Tesseract) await qLoadJs(['https://cdn.jsdelivr.net/npm/tesseract.js@4.1.4/dist/tesseract.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/tesseract.js/4.1.4/tesseract.min.js']);
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = dataUrl; });
    const sc = Math.min(2.2, 2400 / Math.max(img.width, 1)), c = document.createElement('canvas');
    c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
    const g = c.getContext('2d'); g.filter = 'grayscale(1) contrast(1.35)'; g.drawImage(img, 0, 0, c.width, c.height);
    const r = await window.Tesseract.recognize(c, 'eng', { tessedit_pageseg_mode: 6 });
    const out = [];
    (r.data.lines || []).forEach(L => {
      const ws = (L.words || []).filter(w => w.text && w.text.trim()); if (!ws.length) return;
      const h = Math.max(8, (L.bbox.y1 - L.bbox.y0)); let s = '', px = null;
      ws.forEach(w => { s += (px !== null ? (w.bbox.x0 - px > h * 1.1 ? '  ' : ' ') : '') + w.text; px = w.bbox.x1; });
      if (s.trim()) out.push(s.trim());
    });
    if (!out.length && r.data.text) return r.data.text.split(/\n+/).map(x => x.trim()).filter(Boolean);
    return out;
  } catch (e) { return []; }
}
