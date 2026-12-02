/**
 * ChallanScan.gs - AI Challan Book scanner. ADMIN only.
 * chal.scan reads bill photos (Gemini if a key is saved, else free Drive OCR text) and SAVES NOTHING.
 * chal.save runs only after the owner confirms: normal sales order (stock out), cash book entry for money received,
 * udhar (CRM Dues) for the pending amount, bill photos to the Bills folder, and one CHALLAN row linking it all.
 * The Gemini key lives only in Script Properties (never in the website code, never sent back to the browser).
 */
var CHAL_PROMPT = 'You read photos of an Indian computer shop sales challan / bill (often handwritten, may mix Gujarati, Hindi and English). ' +
  'Return ONLY JSON: {"billNo":"","billDate":"YYYY-MM-DD","customer":{"name":"","mobile":"","address":""},' +
  '"lines":[{"desc":"","brand":"","model":"","serial":"","qty":0,"rate":0,"discount":0,"gstPct":0,"amount":0}],' +
  '"taxable":0,"cgst":0,"sgst":0,"igst":0,"grandTotal":0,"paymentMode":"","paid":0,"pending":0,"notes":"","unclear":[]}. ' +
  'Rules: copy what is written, never guess. If a value is missing write "" or 0. If you are not sure of a value, still write your best reading ' +
  'but add its path to "unclear" (examples: "billNo", "customer.mobile", "lines.0.rate", "grandTotal"). Read handwritten digits very carefully. ' +
  'Mobile = 10 digits. Dates on Indian bills are day-month-year. paymentMode is one of Cash, UPI, Card, Bank, Credit or "".';

function Ai_keySave_(ctx, p) {
  var k = str_(p.key);
  must_(/^[A-Za-z0-9_.\-]{30,160}$/.test(k), 'This does not look like a Gemini key.');
  PropertiesService.getScriptProperties().setProperty('GEMINI_KEY', k);
  audit_(ctx, 'AI_KEY_SAVED', 'SETTINGS', '', 'Gemini key saved');
  return { set: true };
}
function Ai_keyStatus_(ctx, p) { return { set: !!PropertiesService.getScriptProperties().getProperty('GEMINI_KEY') }; }

function chalImgs_(p) {
  var imgs = (p.images || []).filter(Boolean);
  must_(imgs.length >= 1 && imgs.length <= 4, 'Add 1 to 4 bill photos.');
  return imgs.map(function (u) { var b = billParts_(str_(u)); must_(b.mime !== 'application/pdf', 'Use a photo of the bill.'); return b; });
}
function gemList_(key) {
  var sp = PropertiesService.getScriptProperties(), c = sp.getProperty('GEMINI_MODELS');
  if (c) { try { var l = JSON.parse(c); if (l.length) return l; } catch (e) {} }
  var r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { muteHttpExceptions: true, headers: { 'x-goog-api-key': key } });
  must_(r.getResponseCode() === 200, 'Gemini model list nathi mali (' + r.getResponseCode() + ').');
  var arr = [];
  (JSON.parse(r.getContentText()).models || []).forEach(function (x) {
    var n = String(x.name || '').replace('models/', ''), mm = n.match(/^gemini-(\d+(?:\.\d+)?)-flash(-lite)?$/);
    if (mm && (x.supportedGenerationMethods || []).indexOf('generateContent') >= 0) arr.push({ n: n, v: +mm[1], lite: mm[2] ? 1 : 0 });
  });
  arr.sort(function (p, q) { return q.v - p.v || p.lite - q.lite; });
  var names = arr.map(function (x) { return x.n; });
  must_(names.length, 'Gemini flash model nathi mal yu.');
  sp.setProperty('GEMINI_MODELS', JSON.stringify(names)); return names;
}
function chalGemini_(key, imgs, prompt, fast) {
  var pr = prompt || CHAL_PROMPT, ck = '';
  try {
    var raw = pr + imgs.map(function (b) { return b.b64; }).join('|');
    ck = 'gm' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw)).slice(0, 40);
    var hit = CacheService.getScriptCache().get(ck); if (hit) return JSON.parse(hit);
  } catch (e) { ck = ''; }
  var parts = [{ text: pr }];
  imgs.forEach(function (b) { parts.push({ inline_data: { mime_type: b.mime, data: b.b64 } }); });
  var opt = {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': key },
    payload: JSON.stringify({ contents: [{ parts: parts }], generationConfig: { temperature: 0, responseMimeType: 'application/json' } })
  };
  var names = gemList_(key).slice(), r = null, code = 0, i, tried = 0;
  if (fast) names.sort(function (p, q) { return (/lite/.test(q) ? 1 : 0) - (/lite/.test(p) ? 1 : 0); });
  var opt0 = opt, gc = { temperature: 0, responseMimeType: 'application/json', thinkingConfig: { thinkingBudget: 0 } };
  opt = { method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': key }, payload: JSON.stringify({ contents: [{ parts: parts }], generationConfig: gc }) };
  var t0 = Date.now();
  for (i = 0; i < names.length && tried < 4 && (tried === 0 || Date.now() - t0 < 45000); i++) {
    tried++;
    r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + names[i] + ':generateContent', opt); code = r.getResponseCode();
    if ((code === 500 || code === 503) && Date.now() - t0 < 30000) { Utilities.sleep(2500); r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + names[i] + ':generateContent', opt); code = r.getResponseCode(); }
    if (code === 400) { r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + names[i] + ':generateContent', opt0); code = r.getResponseCode(); }
    if (code === 200) break;
  }
  must_(code !== 429, 'AI ni aaj ni free limit puri thai. Thodi var pachhi try karo.');
  must_(code === 200, 'AI could not read the bill (' + code + '). Try a clearer photo.');
  var j = JSON.parse(r.getContentText()), t = '';
  try { t = j.candidates[0].content.parts.map(function (x) { return x.text || ''; }).join(''); } catch (e) { t = ''; }
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  var out = null; try { out = JSON.parse(t); } catch (e) { out = null; } must_(out, 'AI answer was not clear. Try again or fill by hand.');
  if (ck) { try { CacheService.getScriptCache().put(ck, JSON.stringify(out), 21600); } catch (e) {} }
  return out;
}
function chalKey_(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

function Chal_scan_(ctx, p) {
  var imgs = chalImgs_(p), key = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY'), out = { engine: '', fields: null, text: '' };
  if (key) { out.engine = 'gemini'; out.fields = chalGemini_(key, imgs); }
  else { out.engine = 'ocr'; out.text = imgs.map(function (b) { return ocrText_(b.mime, b.b64); }).join('\n----\n').slice(0, 20000); }
  var f = out.fields || {}, bk = chalKey_(f.billNo);
  if (bk) all_('CHALLAN').forEach(function (x) { if (chalKey_(x.BillNo) === bk) out.duplicate = x.ChalID + ' (' + x.BillDate + ')'; });
  var mob = normMobile_(f.customer && f.customer.mobile);
  if (validMobile_(mob)) all_('CUSTOMERS').forEach(function (c) { if (c.Mobile === mob) out.customer = custOut_(c); });
  return out;
}

function Chal_save_(ctx, p) {
  var billNo = str_(p.billNo).slice(0, 40), date = str_(p.billDate), c = p.customer || {};
  must_(billNo, 'Enter bill number.');
  must_(validDate_(date), 'Enter bill date.');
  var bk = chalKey_(billNo);
  all_('CHALLAN').forEach(function (x) { must_(chalKey_(x.BillNo) !== bk, 'Bill ' + billNo + ' was already saved (' + x.ChalID + ').'); });
  var lines = (p.lines || []).map(function (l, i) {
    var o = { desc: str_(l.desc).slice(0, 200), productId: str_(l.productId), itemId: str_(l.itemId), qty: num_(l.qty), rate: num_(l.rate), disc: num_(l.disc), gst: num_(l.gst), amount: num_(l.amount) };
    must_(o.desc || o.productId, 'Line ' + (i + 1) + ': write the product.');
    must_(o.qty > 0 && o.rate >= 0 && o.amount >= 0, 'Line ' + (i + 1) + ': check qty / rate.');
    return o;
  });
  must_(lines.length >= 1 && lines.length <= 40, 'Add 1 to 40 lines.');
  var total = num_(p.grandTotal), paid = num_(p.paid), mode = str_(p.payMode);
  must_(total > 0 && total < 100000000, 'Enter grand total.');
  must_(paid >= 0 && paid <= total, 'Paid amount cannot be more than the total.');
  if (paid > 0) must_(CASH_ACCTS.indexOf(mode) >= 0, 'Choose where the money came (Cash / HDFC / IDBI ...).');
  var pending = Math.round((total - paid) * 100) / 100;
  var cust = custUpsert_(ctx, { name: str_(c.name), mobile: c.mobile, address: c.address });
  var stock = lines.filter(function (l) { return l.productId; }), orderId = '';
  if (stock.length) {
    var r = Ord_create_(ctx, { customerId: cust.CustomerID, status: 'Reserved', note: 'Challan ' + billNo,
      lines: stock.map(function (l) { return { productId: l.productId, qty: l.qty, itemId: l.itemId, unitPrice: Math.round((l.amount / l.qty) * 100) / 100 }; }) });
    orderId = r.orderId;
    Ord_status_(ctx, { orderId: orderId, status: 'Delivered' });
    var o = idx_('SALES_ORDERS', 'OrderID')[orderId]; o.OrderDate = date; save_('SALES_ORDERS', o);
  }
  var fids = [];
  if ((p.images || []).length) {
    var folder = DriveApp.getFolderById(prop_('BILLS_FOLDER'));
    chalImgs_(p).forEach(function (b, i) { fids.push(folder.createFile(Utilities.newBlob(Utilities.base64Decode(b.b64), b.mime, 'challan_' + bk + '_' + (i + 1) + b.ext)).getId()); });
  }
  if (paid > 0) cashAppend_([cashRow_(ctx, 'in', 'Sale', cust.Name, paid, mode, 'Challan ' + billNo, date)]);
  if (pending > 0) chalDue_(ctx, cust, pending, billNo);
  var id = nextId_('CHL');
  add_('CHALLAN', { ChalID: id, BillNo: billNo, BillDate: date, OrderID: orderId, CustomerID: cust.CustomerID, CustName: cust.Name, Mobile: cust.Mobile,
    Total: total, Tax: num_(p.cgst) + num_(p.sgst) + num_(p.igst), Paid: paid, Pending: pending, PayMode: paid > 0 ? mode : '', FileIDs: fids.join(','),
    LinesJson: JSON.stringify(lines).slice(0, 40000), Note: str_(p.notes).slice(0, 300), CreatedBy: ctx.name, CreatedAt: now_() });
  audit_(ctx, 'CHALLAN_SAVED', 'CHALLAN', id, billNo + ' / ' + cust.Name + ' / ' + total);
  return { id: id, orderId: orderId, pending: pending };
}
/** udhar: adds to the customer's open row in the CRM "Dues" tab (same format the old CRM uses), or adds a new row. */
function chalDue_(ctx, cust, amt, billNo) {
  var sh = SpreadsheetApp.openById(CRM_SHEET_ID).getSheetByName('Dues'); must_(sh, 'Dues sheet not found in CRM sheet.');
  var v = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), sh.getLastColumn()).getValues(), h = v[0].map(String), col = function (k) { return h.indexOf(k); };
  var hit = -1, maxc = 0;
  for (var i = 1; i < v.length; i++) {
    var m = String(v[i][col('cid')]).match(/^CUST-(\d+)$/); if (m) maxc = Math.max(maxc, +m[1]);
    var del = String(v[i][col('deleted')] || '');
    if (hit < 0 && String(v[i][col('phone')]).replace(/\D/g, '').slice(-10) === cust.Mobile && String(v[i][col('status')]) !== 'Paid' && !(del && del !== '0')) hit = i;
  }
  if (hit > 0) {
    var row = v[hit]; row[col('bill')] = num_(row[col('bill')]) + amt;
    sh.getRange(hit + 1, 1, 1, h.length).setValues([row]);
  } else {
    var o = { id: Utilities.getUuid(), cid: 'CUST-' + ('000' + (maxc + 1)).slice(-4), name: cust.Name, phone: cust.Mobile, address: cust.Address || '', bill: amt, received: 0,
      fu_next: '', fu_note: 'Challan ' + billNo, fu_promise: 0, status: 'Pending', priority: 'Normal', by: ctx.name, deleted: '' };
    sh.getRange(sh.getLastRow() + 1, 1, 1, h.length).setValues([h.map(function (k) { return o[k] === undefined ? '' : o[k]; })]);
  }
}
function Chal_list_(ctx, p) {
  return all_('CHALLAN').slice().reverse().slice(0, 100).map(function (x) {
    return { id: x.ChalID, billNo: x.BillNo, date: x.BillDate, name: x.CustName, mobile: x.Mobile, total: x.Total, paid: x.Paid, pending: x.Pending, orderId: x.OrderID, files: x.FileIDs ? x.FileIDs.split(',').length : 0 };
  });
}
function Chal_photo_(ctx, p) {
  var x = idx_('CHALLAN', 'ChalID')[str_(p.id)]; must_(x && x.FileIDs, 'No photo saved.');
  return x.FileIDs.split(',').map(function (id) { var b = DriveApp.getFileById(id).getBlob(); return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()); });
}
