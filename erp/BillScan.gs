/**
 * BillScan.gs - reads a photo of a supplier bill (free Google Drive OCR) and PRE-FILLS the purchase form.
 * Nothing is saved here. The person always checks and presses Save.
 * Price privacy: prices found on the bill are returned only to the person who uploaded that same bill (they typed/see them anyway).
 */

function billParts_(u) {
  var m = String(u || '').match(/^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+\/=]+)$/);
  must_(m, 'Bill must be a photo (JPG/PNG) or a PDF.');
  must_(m[2].length < 7000000, 'Bill file is too big (max about 5 MB). Take a photo instead.');
  return { mime: m[1], b64: m[2], ext: m[1] === 'application/pdf' ? '.pdf' : (m[1] === 'image/png' ? '.png' : '.jpg') };
}

function Scan_bill_(ctx, p) {
  var bp = billParts_(str_(p.dataUrl));
  var vendors = {};
  all_('PURCHASES').forEach(function (h) { vendors[h.Vendor] = 1; });
  var prods = products_().filter(function (x) { return x.Active === 'YES'; }), key = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY'), pre = null, why = '';
  if (key) { try { pre = purGemini_(key, bp); } catch (er) { pre = null; why = String(er && er.message || er).slice(0, 120); } }
  if (pre) { var rg = billParse_('', prods, Object.keys(vendors), pre); rg.engine = 'gemini'; rg.rawText = ''; return rg; }
  var text = ocrText_(bp.mime, bp.b64);
  must_(text && text.replace(/\s/g, '').length > 20, 'Could not read the bill. Take a clearer, straight photo with good light.');
  var res = billParse_(text, prods, Object.keys(vendors));
  res.rawText = text.slice(0, 3000); res.engine = 'ocr'; res.aiNote = why;
  return res;
}
var PUR_PROMPT = 'You read a photo of an Indian purchase invoice (a vendor bill to a computer shop). Return ONLY JSON: ' +
  '{"vendor":"","billNo":"","date":"YYYY-MM-DD","items":[{"desc":"","qty":0,"rate":0,"serials":[]}],"grandTotal":0}. ' +
  'vendor = the SELLER company name at the top of the bill (not the buyer / bill-to). billNo = invoice number exactly as printed. ' +
  'rate = price per unit WITHOUT GST (if the bill shows both a rate including tax and a rate before tax, use the one before tax, which equals amount divided by qty). ' +
  'serials = serial numbers printed under the item. Do NOT list tax lines (CGST/SGST/IGST), Total rows, bank details or balances as items. ' +
  'Never guess; use "" or 0 when missing. Dates are day-month-year.';
function purGemini_(key, bp) {
  var o = chalGemini_(key, [bp], PUR_PROMPT, true), items = [];
  (o.items || []).forEach(function (x) {
    var d = String(x.desc || '').replace(/^\s*\d{1,2}\s*[|.)]\s*/, '').trim(), q = +x.qty, r = +x.rate;
    if (!d || /^\W*(sub\s*)?total\b/i.test(d) || !(q > 0) || !(r >= 0)) return;
    var ser = (x.serials || []).map(function (s) { return String(s).trim(); }).filter(function (s) { return s.length >= 4; });
    items.push({ desc: d.slice(0, 150), qty: q, price: r, serials: ser });
  });
  must_(items.length, 'AI could not find items.');
  var dt = /^\d{4}-\d{2}-\d{2}$/.test(String(o.date || '')) ? o.date : '';
  return { vendor: String(o.vendor || '').slice(0, 80), billNo: String(o.billNo || '').slice(0, 40), date: dt, items: items };
}

// Drive converts an image to a Google Doc with OCR. We read the text and delete the temporary Doc.
function ocrText_(mime, b64) {
  var token = ScriptApp.getOAuthToken(), boundary = 'ccb' + Date.now();
  var meta = JSON.stringify({ name: 'ocr_tmp_' + Date.now(), mimeType: 'application/vnd.google-apps.document' });
  var head = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta + '\r\n--' + boundary + '\r\nContent-Type: ' + mime + '\r\n\r\n';
  var tail = '\r\n--' + boundary + '--';
  var bytes = Utilities.newBlob(head).getBytes().concat(Utilities.base64Decode(b64)).concat(Utilities.newBlob(tail).getBytes());
  var r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&ocrLanguage=en&fields=id', {
    method: 'post', contentType: 'multipart/related; boundary=' + boundary, payload: bytes,
    headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true
  });
  must_(r.getResponseCode() === 200, 'Bill reading failed (' + r.getResponseCode() + '). Fill the bill manually.');
  var id = JSON.parse(r.getContentText()).id, text = '';
  try {
    var e = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '/export?mimeType=text/plain', { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
    if (e.getResponseCode() === 200) text = e.getContentText();
  } finally {
    try { UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id, { method: 'delete', headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true }); } catch (x) {}
  }
  return text.replace(/\r/g, '');
}

// ---------- pure parsing (unit-testable) ----------
var BS_SKIP = /closing\s*bal|opening\s*bal|previous\s*bal|outstanding|balance\s*:|\bbank\b|a\/c\s*no|ifsc|rtgs|grand\s*total|\btotal\s*:|amount in words|rupees|\bcgst\b|\bsgst\b|\bigst\b|round\s*off|terms\s*&|e\.?&\.?o\.?e/i;
var BS_MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

function bsTokens_(s) {
  return String(s).toLowerCase().replace(/\b(ddr|gddr|lpddr)[\s\-]*(\d)\b/g, '$1$2').replace(/[^a-z0-9]+/g, ' ').split(' ').filter(function (t) { return t.length >= 2; });
}
function bsDate_(text) {
  var m, now = new Date(), maxT = now.getTime() + 86400000 * 2, minT = now.getTime() - 86400000 * 800;
  var re = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/g, cand = [];
  while ((m = re.exec(text))) cand.push([+m[1], +m[2], +m[3]]);
  var re2 = /\b(\d{1,2})[ \-]([A-Za-z]{3})[a-z]*[ ,\-]+(\d{2,4})\b/g;
  while ((m = re2.exec(text))) { var mo = BS_MON[m[2].toLowerCase()]; if (mo) cand.push([+m[1], mo, +m[3]]); }
  for (var i = 0; i < cand.length; i++) {
    var d = cand[i][0], mo2 = cand[i][1], y = cand[i][2];
    if (y < 100) y += 2000;
    if (mo2 < 1 || mo2 > 12 || d < 1 || d > 31) continue;
    var t = Date.UTC(y, mo2 - 1, d);
    if (t > maxT || t < minT) continue;
    return y + '-' + ('0' + mo2).slice(-2) + '-' + ('0' + d).slice(-2);
  }
  return '';
}
function bsBillNo_(text) {
  var res = [/(?:invoice|inv|bill|voucher)\s*(?:no|number|num|#)\s*[.:\-#]*\s*([A-Za-z0-9][A-Za-z0-9\/\-]{1,24})/i, /(?:invoice|bill)\s*[:#]\s*([A-Za-z0-9][A-Za-z0-9\/\-]{1,24})/i];
  for (var i = 0; i < res.length; i++) { var m = res[i].exec(text); if (m && /\d/.test(m[1])) return m[1]; }
  var f = /\b[A-Z]{1,5}[\/\-]\d{2,6}(?:[\/\-]\d{1,8})+\b/.exec(text.split('\n').slice(0, 40).join('\n'));   // S/2627/1905 when label and value are in separate columns
  return f ? f[0] : '';
}
function bsVendor_(text, known) {
  var low = text.toLowerCase();
  for (var i = 0; i < known.length; i++) if (known[i] && known[i].length >= 3 && low.indexOf(known[i].toLowerCase()) >= 0) return known[i];
  var lines = text.split('\n').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 12);
  for (var j = 0; j < lines.length; j++) {
    var l = lines[j];
    if ((l.match(/[A-Za-z]/g) || []).length < 4) continue;
    if (/invoice|tax|gstin|gst no|original|duplicate|triplicate|bill of|cash memo|page|phone|mobile|email|www\.|c computer|computer sales|katargam|laxmi nagar/i.test(l)) continue;
    return l.replace(/[^A-Za-z0-9&.,'()\- ]/g, '').trim().slice(0, 80);
  }
  return '';
}
function bsNums_(s, skipTokens) {
  var out = [], re = /\d[\d,]*(?:\.\d+)?/g, m;
  while ((m = re.exec(s))) {
    var raw = m[0], v = parseFloat(raw.replace(/,/g, ''));
    if (isNaN(v)) continue;
    var after = s.charAt(m.index + raw.length);
    var before = m.index > 0 ? s.charAt(m.index - 1) : ' ';
    if (after === '%' || /[A-Za-z]/.test(before) || /[A-Za-z]/.test(after)) continue;       // 18%, 4GB, 1TB, M2
    if (skipTokens && skipTokens.indexOf(raw) >= 0) continue;
    if (/^\d{6,}$/.test(raw)) continue;                                                       // HSN / long codes
    out.push({ v: v, dec: raw.indexOf('.') >= 0 });
  }
  return out;
}
function bsDice_(desc, pname) {
  var dt = bsTokens_(desc), pt = bsTokens_(pname);
  if (!dt.length || !pt.length) return { score: 0, cover: 0, ok: false };
  var ds = {}, hit = 0;
  dt.forEach(function (t) { ds[t] = 1; });
  var missingModel = false;
  pt.forEach(function (t) { if (ds[t]) hit++; else if (/\d/.test(t) && t.length >= 3) missingModel = true; });   // 2150 vs 2400, 256gb vs 512gb
  var cover = hit / pt.length, score = 2 * hit / (pt.length + dt.length);
  return { score: score, cover: cover, hit: hit, ok: !missingModel && hit >= Math.min(2, pt.length) && cover >= 0.8 && score >= 0.5 };
}
// best product for a bill description + up to 3 other suggestions
function bsMatch_(desc, ptoks) {
  var best = null, bs = -1, cands = [];
  ptoks.forEach(function (x) {
    var d = bsDice_(desc, x.p.Name);
    if (d.score >= 0.3) cands.push({ productId: x.p.ProductID, name: x.p.Name, tracking: x.p.TrackingType, score: Math.round(d.score * 100) });
    if (d.ok && d.score > bs) { best = x.p; bs = d.score; }
  });
  cands.sort(function (a, b) { return b.score - a.score; });
  return { best: best, score: bs, cands: cands.slice(0, 3) };
}
function bsSerial_(l) {
  var t = l.trim();
  return /^[A-Za-z0-9\-\/]{8,24}$/.test(t) && /[A-Za-z]/.test(t) && (t.match(/\d/g) || []).length >= 4 && !/^(GSTIN|INV|OME)/i.test(t) && !/^\d+$/.test(t);
}
// Tally-style invoices: the table comes out of OCR as separate blocks (names, then quantities, then amounts)
function bsTable_(lines) {
  var items = [], exp = 1;
  for (var i = 0; i < lines.length; i++) {
    var m = /^(\d{1,2})\s+([A-Za-z0-9].{5,})$/.exec(lines[i]);
    if (m && +m[1] === exp && /[A-Za-z]{3,}/.test(m[2]) && !/^\d+\s*(nos|pcs|pc)\b/i.test(lines[i])) { items.push({ line: i, desc: m[2].trim() }); exp++; }
  }
  if (!items.length) return null;
  var N = items.length, last = items[N - 1].line;
  items.forEach(function (it, k) {
    var end = k + 1 < N ? items[k + 1].line : Math.min(lines.length, it.line + 5), ser = [];
    for (var j = it.line + 1; j < end; j++) {
      if (k + 1 === N && (/\d\.\d\d/.test(lines[j]) || /\bnos\b/i.test(lines[j]))) break;
      if (bsSerial_(lines[j])) ser.push(lines[j].trim());
    }
    it.serials = ser;
  });
  var after = lines.slice(last + 1).join(' '), qty = [], re = /(\d+(?:\.\d+)?)\s*(?:nos|pcs|pc|units?|sets?)\b/gi, m2;
  while ((m2 = re.exec(after)) && qty.length < N) qty.push(+m2[1]);
  var decs = [], re2 = /\d[\d,]*\.\d{2}\b/g, m3, body = lines.slice(items[0].line).join(' ');
  while ((m3 = re2.exec(body))) decs.push(parseFloat(m3[0].replace(/,/g, '')));
  var amts = null;
  for (var k2 = 0; k2 + N < decs.length && !amts; k2++) {
    var sum = 0; for (var q = 0; q < N; q++) sum += decs[k2 + q];
    if (Math.abs(sum - decs[k2 + N]) < 0.06 && (N > 1 || decs[k2] > 0)) amts = decs.slice(k2, k2 + N);
  }
  if (!amts && N === 1) { for (var z = 0; z < decs.length && !amts; z++) if (decs.indexOf(decs[z], z + 1) > 0) amts = [decs[z]]; }
  items.forEach(function (it, k) {
    it.qty = qty[k] || 1;
    it.amount = amts ? amts[k] : '';
    it.price = amts && it.qty ? Math.round(amts[k] / it.qty * 100) / 100 : '';
  });
  return items;
}
// rows where every field is on one line
function bsRows_(lines) {
  var out = [];
  lines.forEach(function (l, i) {
    var hsn = /\b\d{4,8}\b/.test(l), unit = /\d\s*(nos|pcs|pc)\b/i.test(l), decs = (l.match(/\d[\d,]*\.\d{2}\b/g) || []).length;
    if (BS_SKIP.test(l)) return;                                                            // closing balance, bank, totals, tax lines
    if (!(l.length > 12 && /[A-Za-z]{3,}/.test(l) && ((hsn && decs >= 1) || (unit && decs >= 1) || decs >= 2))) return;
    var cut = l.search(/\s\d{4,8}\b|\s\d+(?:\.\d+)?\s*(?:nos|pcs|pc)\b|\s\d[\d,]*\.\d{2}\b/);
    var desc = (cut > 3 ? l.slice(0, cut) : l).replace(/^\d{1,2}[.)\s]+(?=[A-Za-z])/, '').trim();
    var ctx = l, j = i + 1;
    var rest = l.slice(cut > 3 ? cut : 0);
    var nums = bsNums_(rest, []), decN0 = 0, decN = nums.filter(function (n) { return n.dec; }), ints = nums.filter(function (n) { return !n.dec && n.v >= 1 && n.v <= 9999; });
    var um = /(\d+(?:\.\d+)?)\s*(?:nos|pcs|pc)\b/i.exec(rest);
    var qty = um ? +um[1] : (ints.length ? ints[0].v : 1), price = '';
    var hm = /(?:^|\s)(\d{4,8})\s+(\d+(?:\.\d+)?)\s+(\d[\d,]*\.\d+)\s+(\d[\d,]*\.\d+)/.exec(rest), hq = hm ? +hm[2] : 0, hr = hm ? parseFloat(hm[3].replace(/,/g, '')) : 0, ha = hm ? parseFloat(hm[4].replace(/,/g, '')) : 0;
    if (hm && hq > 0 && Math.abs(hq * hr - ha) < 1.5) { qty = hq; price = hr; decN = []; }     // Tally: HSN  Qty  Rate  Amount
    if (decN.length) {
      var amount = decN[decN.length - 1].v;
      price = decN.length > 1 && qty ? Math.round(amount / qty * 100) / 100 : decN[0].v;
      if (decN.length === 1) price = decN[0].v;
    }
    out.push({ line: i, desc: desc, qty: qty, price: price, serials: [] });
  });
  // serial numbers sit on the lines under each item (comma separated), until the next item or the totals
  out.forEach(function (it, k) {
    var end = k + 1 < out.length ? out[k + 1].line : Math.min(lines.length, it.line + 6);
    for (var j = it.line + 1; j < end; j++) {
      if (BS_SKIP.test(lines[j]) || /\d[\d,]*\.\d{2}\b/.test(lines[j])) break;
      lines[j].split(/[,;\s]+/).forEach(function (t) { if (bsSerial_(t) && it.serials.indexOf(t) < 0) it.serials.push(t); });
    }
  });
  return out;
}
// Tally rows: description, HSN, Qty, Rate, Amount on one line (Qty x Rate = Amount). Serials sit on the lines under the row.
function bsHsn_(lines) {
  var out = [], re = /^(?:\d{1,2}\s+)?(.*?[A-Za-z].*?)\s+(\d{4,8})\s+(\d+(?:\.\d+)?)\s+(\d[\d,]*\.\d+)\s+(\d[\d,]*\.\d+)/;
  lines.forEach(function (l, i) {
    if (BS_SKIP.test(l)) return;
    var m = re.exec(l); if (!m) return;
    var q = +m[3], r = parseFloat(m[4].replace(/,/g, '')), a = parseFloat(m[5].replace(/,/g, ''));
    if (!(q > 0) || Math.abs(q * r - a) > 1.5) return;
    out.push({ line: i, desc: m[1].trim(), qty: q, price: r, serials: [] });
  });
  out.forEach(function (it, k) {
    var end = k + 1 < out.length ? out[k + 1].line : Math.min(lines.length, it.line + 6);
    for (var j = it.line + 1; j < end; j++) {
      if (BS_SKIP.test(lines[j]) || /\d[\d,]*\.\d{2}\b/.test(lines[j])) break;
      lines[j].split(/[,;\s]+/).forEach(function (t) { if (bsSerial_(t) && it.serials.indexOf(t) < 0) it.serials.push(t); });
    }
  });
  return out.length ? out : null;
}
function billParse_(text, products, knownVendors, pre) {
  var lines = text.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
  var ptoks = products.map(function (p) { return { p: p }; });
  var items = pre ? pre.items : (bsHsn_(lines) || bsTable_(lines) || bsRows_(lines));
  var found = [], pending = [], used = {}, ms = items.map(function (it) { return bsMatch_(it.desc, ptoks); }), order = ms.map(function (m, i) { return i; });
  order.sort(function (x, y) { return ms[y].score - ms[x].score; });          // the closest bill line gets the product first
  var owner = {};
  order.forEach(function (i) { var b = ms[i].best; if (b && !used[b.ProductID]) { used[b.ProductID] = 1; owner[i] = b; } });
  items.forEach(function (it, i) {
    var mm = ms[i], b = owner[i];
    if (b) {
      var ser = (b.TrackingType !== 'QTY' && it.serials.length) ? it.serials : [];
      found.push({ productId: b.ProductID, name: b.Name, tracking: b.TrackingType, qty: ser.length || it.qty, price: it.price, serials: ser, billText: it.desc, score: Math.round(mm.score * 100) });
    } else {
      pending.push({ text: it.desc, qty: it.qty, price: it.price, serials: it.serials, cands: mm.cands });
    }
  });
  if (pre) { var vlow = String(pre.vendor || '').toLowerCase(), vk = ''; (knownVendors || []).forEach(function (k) { if (!vk && k && k.length >= 3 && (vlow.indexOf(k.toLowerCase()) >= 0 || k.toLowerCase().indexOf(vlow) >= 0) && vlow.length >= 3) vk = k; }); return { vendor: vk || pre.vendor, billNo: pre.billNo, date: pre.date, lines: found, pending: pending.slice(0, 20) }; }
  return { vendor: bsVendor_(text, knownVendors || []), billNo: bsBillNo_(text), date: bsDate_(text), lines: found, pending: pending.slice(0, 20) };
}

// Read a serial number from a photo of the product sticker and match it to serials that are in stock.
function Serial_photo_(ctx, p) {
  var bp = billParts_(str_(p.dataUrl));
  must_(bp.mime !== 'application/pdf', 'Send a photo of the serial sticker.');
  var text = ocrText_(bp.mime, bp.b64) || '';
  must_(text.replace(/\s/g, '').length > 3, 'Could not read the photo. Take a close, clear photo of the serial sticker.');
  var up = text.toUpperCase(), norm = up.replace(/[^A-Z0-9]/g, '');
  var free = Serial_free_(ctx, { productId: p.productId });
  var matches = free.filter(function (f) { var s = String(f.serial || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return s.length >= 4 && norm.indexOf(s) >= 0; });
  var seen = {}, tokens = [];
  (up.match(/[A-Z0-9][A-Z0-9\-]{5,23}/g) || []).forEach(function (t) { if (/[0-9]/.test(t) && /[A-Z]/.test(t) && !seen[t]) { seen[t] = 1; tokens.push(t); } });
  return { matches: matches, tokens: tokens.slice(0, 6) };
}
