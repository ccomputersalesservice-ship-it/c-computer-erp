/**
 * PurImport.gs - AI/PDF Purchase Invoice Import. ADMIN only (it holds purchase prices).
 * Nothing touches stock until purimp.approve. Approve reuses Pur_create_ (same checks as a hand-typed purchase).
 * Only ADDS rows. Never edits or deletes existing stock/purchases.
 */
function purimpKey_(vendor, invNo) { return String(vendor || '').toUpperCase().replace(/[^A-Z0-9]/g, '') + '|' + String(invNo || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

function purimpClean_(p) {
  var lines = p.lines || [];
  must_(lines.length >= 1 && lines.length <= 50, 'Bill must have 1 to 50 item lines.');
  return lines.map(function (l) {
    return { desc: str_(l.desc).slice(0, 200), hsn: str_(l.hsn).slice(0, 12), gst: str_(l.gst).slice(0, 6), qty: Math.floor(num_(l.qty)), rate: num_(l.rate), amount: num_(l.amount), serial: str_(l.serial).slice(0, 600), productId: str_(l.productId) };
  });
}

function PurImp_save_(ctx, p) {
  var vendor = str_(p.vendor), inv = str_(p.invoiceNo), date = str_(p.invoiceDate);
  must_(vendor && vendor.length <= 80, 'Enter vendor name.');
  must_(inv && inv.length <= 40, 'Enter invoice number.');
  must_(!date || validDate_(date), 'Invoice date is not valid.');
  var lines = purimpClean_(p), key = purimpKey_(vendor, inv), hash = str_(p.fileHash).slice(0, 80), rows = all_('PURIMP');
  var row = p.id ? idx_('PURIMP', 'ImpID')[str_(p.id)] : null;
  if (p.id) { must_(row, 'Import not found.'); must_(row.Status === 'Pending', 'This import is already ' + row.Status + '.'); }
  var pmapD = idx_('PURCHASES', 'PurchaseID');
  rows.forEach(function (x) {
    if (row && x.ImpID === row.ImpID) return;
    if (x.Status === 'Rejected') return;
    if (x.PurchaseID && pmapD[x.PurchaseID] && pmapD[x.PurchaseID].Status === 'Deleted') return;   // its purchase was deleted: bill can be imported again
    must_(purimpKey_(x.Vendor, x.InvoiceNo) !== key, 'This invoice was already imported (' + x.ImpID + ', ' + x.Status + ').');
    must_(!(hash && x.FileHash === hash && !p.sameFileAs && !(row && row.FileHash === hash)), 'This same PDF was already imported (' + x.ImpID + ').');
  });
  all_('PURCHASES').forEach(function (x) { if (x.Status === 'Deleted') return; must_(purimpKey_(x.Vendor, x.BillNo) !== key, 'This vendor + bill number is already in Purchase (' + x.PurchaseID + ').'); });
  var json = JSON.stringify(lines); must_(json.length < 40000, 'Too much data.');
  var vals = { Vendor: vendor, VendorGSTIN: str_(p.gstin).slice(0, 20), InvoiceNo: inv, InvoiceDate: date, Terms: str_(p.terms).slice(0, 30), Subtotal: num_(p.subtotal), Tax: num_(p.tax), GrandTotal: num_(p.grandTotal), Copies: Math.floor(num_(p.copies)) || 1, FileHash: hash, LinesJson: json, Note: (p.warnings || []).slice(0, 5).map(str_).join(' | ').slice(0, 400) };
  if (row && !vals.FileHash) vals.FileHash = row.FileHash;
  if (row) { Object.keys(vals).forEach(function (k) { row[k] = vals[k]; }); save_('PURIMP', row); return { id: row.ImpID }; }
  var fileId = '', mail = null;
  if (p.mailId) {
    mail = idx_('PURIMP_MAIL', 'MailID')[str_(p.mailId)]; must_(mail && mail.Status === 'New', 'This mail bill was already used.');
    fileId = mail.FileID;
  } else if (p.sameFileAs) {
    var o = idx_('PURIMP', 'ImpID')[str_(p.sameFileAs)]; must_(o, 'Import not found.'); fileId = o.FileID;
  } else if (p.pdf) {
    var bp = billParts_(str_(p.pdf)); must_(bp.mime === 'application/pdf', 'Bill must be a PDF.');
    var f = DriveApp.getFolderById(prop_('BILLS_FOLDER')).createFile(Utilities.newBlob(Utilities.base64Decode(bp.b64), bp.mime, 'import_' + Date.now() + '.pdf'));
    fileId = f.getId();
  }
  var id = nextId_('PIM');
  vals.ImpID = id; vals.Status = 'Pending'; vals.FileID = fileId; vals.CreatedBy = ctx.name; vals.CreatedAt = now_();
  add_('PURIMP', vals);
  if (mail) { mail.Status = 'Done'; mail.ImpID = id; save_('PURIMP_MAIL', mail); }
  audit_(ctx, 'PURIMP_CREATED', 'PURIMP', id, vendor + ' / ' + inv);
  return { id: id };
}

function PurImp_list_(ctx, p) {
  var st = str_(p.status);
  return all_('PURIMP').filter(function (x) { return !st || x.Status === st; }).reverse().slice(0, 100).map(function (x) {
    return { id: x.ImpID, vendor: x.Vendor, invoiceNo: x.InvoiceNo, date: x.InvoiceDate, total: x.GrandTotal, status: x.Status, purchaseId: x.PurchaseID, createdAt: x.CreatedAt };
  });
}

function PurImp_get_(ctx, p) {
  var x = idx_('PURIMP', 'ImpID')[str_(p.id)]; must_(x, 'Import not found.');
  return { id: x.ImpID, vendor: x.Vendor, gstin: x.VendorGSTIN, invoiceNo: x.InvoiceNo, date: x.InvoiceDate, terms: x.Terms, subtotal: x.Subtotal, tax: x.Tax, grandTotal: x.GrandTotal, status: x.Status, purchaseId: x.PurchaseID, copies: x.Copies, note: x.Note, lines: JSON.parse(x.LinesJson || '[]') };
}

function PurImp_approve_(ctx, p) {
  var x = idx_('PURIMP', 'ImpID')[str_(p.id)]; must_(x, 'Import not found.');
  must_(x.Status === 'Pending', 'This import is already ' + x.Status + '.');
  var src = JSON.parse(x.LinesJson || '[]'), ins = p.lines || [];
  must_(ins.length === src.length, 'Lines do not match the saved bill. Save again.');
  var receive = p.receiveNow !== false;
  var lines = ins.map(function (l, i) {
    var q = Math.floor(num_(l.qty)); must_(q >= 1, 'Line ' + (i + 1) + ': quantity must be 1 or more.');
    return { productId: str_(l.productId), qtyOrdered: q, qtyReceived: receive ? q : 0, price: num_(l.rate), serials: receive ? (l.serials || []).map(str_) : [] };
  });
  var r = Pur_create_(ctx, { vendor: x.Vendor, billNo: x.InvoiceNo, date: x.InvoiceDate || today_(), note: 'Imported ' + x.ImpID, billFileId: x.FileID, lines: lines });
  x.Status = 'Approved'; x.ApprovedBy = ctx.name; x.ApprovedAt = now_(); x.PurchaseID = r.purchaseId; save_('PURIMP', x);
  audit_(ctx, 'PURIMP_APPROVED', 'PURIMP', x.ImpID, r.purchaseId);
  return { purchaseId: r.purchaseId, status: r.status, items: r.items };
}

function PurImp_reject_(ctx, p) {
  var x = idx_('PURIMP', 'ImpID')[str_(p.id)]; must_(x, 'Import not found.');
  must_(x.Status === 'Pending', 'This import is already ' + x.Status + '.');
  must_(str_(p.reason).length >= 2, 'Write a reason.');
  x.Status = 'Rejected'; x.Note = ('REJECTED: ' + str_(p.reason)).slice(0, 400); save_('PURIMP', x);
  audit_(ctx, 'PURIMP_REJECTED', 'PURIMP', x.ImpID, str_(p.reason));
  return { id: x.ImpID };
}

/* ---------- Gmail -> ERP: bill PDFs from mail (READ ONLY: never sends, deletes or changes any mail) ---------- */
function mailApi_(path) {
  var r = UrlFetchApp.fetch('https://gmail.googleapis.com/gmail/v1/users/me/' + path, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  must_(r.getResponseCode() === 200, 'Gmail is not allowed yet (code ' + r.getResponseCode() + '): ' + String(r.getContentText()).replace(/\s+/g, ' ').slice(0, 160));
  return JSON.parse(r.getContentText());
}
function sha256hex_(bytes) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes).map(function (x) { return ('0' + (x & 0xff).toString(16)).slice(-2); }).join(''); }
function mailPdfParts_(part, out) {
  if (!part) return out;
  if (part.filename && /\.pdf$/i.test(part.filename) && part.body && part.body.attachmentId) out.push({ name: part.filename, att: part.body.attachmentId, size: num_(part.body.size) });
  (part.parts || []).forEach(function (q) { mailPdfParts_(q, out); });
  return out;
}
function PurImp_mailFetch_() {
  // Step 1 - NO lock: read Gmail and save the PDFs to Drive (slow part). Other staff can keep saving meanwhile.
  var rows = all_('PURIMP_MAIL'), seen = {}, hashes = {}, got = [], first = !rows.length;
  rows.forEach(function (x) { seen[x.MsgID + '|' + x.FileName] = 1; if (x.FileHash) hashes[x.FileHash] = 1; });
  all_('PURIMP').forEach(function (x) { if (x.FileHash) hashes[x.FileHash] = 1; });
  var q = 'has:attachment filename:pdf -from:me -in:sent newer_than:' + (first ? '7d' : '3d');   // 29 Dec: skip mails the owner sent himself
  var list = mailApi_('messages?maxResults=25&q=' + encodeURIComponent(q)).messages || [], folder = null;
  for (var i = 0; i < list.length && got.length < 10; i++) {
    var msg = mailApi_('messages/' + list[i].id + '?format=full'), hd = {};
    ((msg.payload || {}).headers || []).forEach(function (h) { hd[String(h.name).toLowerCase()] = h.value; });
    var pdfs = mailPdfParts_(msg.payload, []);
    for (var k = 0; k < pdfs.length && got.length < 10; k++) {
      var a = pdfs[k];
      if (seen[msg.id + '|' + a.name] || a.size > 5000000) continue;
      var bytes = Utilities.base64DecodeWebSafe(mailApi_('messages/' + msg.id + '/attachments/' + a.att).data), h = sha256hex_(bytes);
      seen[msg.id + '|' + a.name] = 1;
      if (hashes[h]) continue;
      hashes[h] = 1;
      folder = folder || DriveApp.getFolderById(prop_('BILLS_FOLDER'));
      var f = folder.createFile(Utilities.newBlob(bytes, 'application/pdf', 'mail_' + Date.now() + '_' + a.name.slice(0, 60)));
      got.push({ MsgID: msg.id, From: str_(hd.from).slice(0, 120), Subject: str_(hd.subject).slice(0, 200), MailDate: str_(hd.date).slice(0, 40), FileName: a.name.slice(0, 120), FileID: f.getId(), FileHash: h });
    }
  }
  if (!got.length) return 0;
  // Step 2 - short locked save: write the inbox rows ONCE (this also stops the same PDF being saved to Drive again every hour)
  return runTx_(function () {
    var have = {}; all_('PURIMP_MAIL').forEach(function (x) { have[x.MsgID + '|' + x.FileName] = 1; if (x.FileHash) have['H' + x.FileHash] = 1; });
    var added = 0;
    got.forEach(function (g) {
      if (have[g.MsgID + '|' + g.FileName] || have['H' + g.FileHash]) return;   // another run saved it a moment ago
      add_('PURIMP_MAIL', { MailID: nextId_('PMI'), MsgID: g.MsgID, From: g.From, Subject: g.Subject, MailDate: g.MailDate, FileName: g.FileName, FileID: g.FileID, FileHash: g.FileHash, Status: 'New', ImpID: '', CreatedAt: now_() });
      added++;
    });
    return added;
  });
}
/** Time trigger (every hour). Only fetches bill PDFs into the ERP inbox. */
function mailBillsTrigger() { try { resetMemo_(); PurImp_mailFetch_(); } catch (e) { try { console.error(String(e && e.stack || e)); } catch (e2) { } } }
function mailTriggerOn_() {
  var on = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'mailBillsTrigger'; });
  if (!on) ScriptApp.newTrigger('mailBillsTrigger').timeBased().everyHours(1).create();
}
function PurImp_mailCheck_(ctx, p) {
  var n = PurImp_mailFetch_();
  mailTriggerOn_();
  return { added: n };
}
function PurImp_inbox_(ctx, p) {
  return {
    mail: all_('PURIMP_MAIL').filter(function (x) { return x.Status === 'New'; }).reverse().slice(0, 50).map(function (x) { return { id: x.MailID, from: x.From, subject: x.Subject, date: x.MailDate, file: x.FileName }; }),
    pending: all_('PURIMP').filter(function (x) { return x.Status === 'Pending'; }).reverse().slice(0, 50).map(function (x) { return { id: x.ImpID, vendor: x.Vendor, invoiceNo: x.InvoiceNo, date: x.InvoiceDate, total: x.GrandTotal }; })
  };
}
function PurImp_pdf_(ctx, p) {
  var fid = '';
  if (p.mailId) { var m = idx_('PURIMP_MAIL', 'MailID')[str_(p.mailId)]; must_(m, 'Mail bill not found.'); fid = m.FileID; }
  else { var x = idx_('PURIMP', 'ImpID')[str_(p.impId)]; must_(x, 'Import not found.'); fid = x.FileID; }
  must_(fid, 'No PDF saved.');
  var b = DriveApp.getFileById(fid).getBlob();
  return 'data:application/pdf;base64,' + Utilities.base64Encode(b.getBytes());
}
function PurImp_mailIgnore_(ctx, p) {
  var m = idx_('PURIMP_MAIL', 'MailID')[str_(p.id)]; must_(m, 'Mail bill not found.');
  m.Status = 'Ignored'; save_('PURIMP_MAIL', m);
  return { id: m.MailID };
}
