/**
 * Purchase.gs
 * PRICE PRIVACY: PurchasePrice is written once and only ever returned to ADMIN and ACCOUNTS (Nakul, Medam).
 * Every staff-facing function below builds its output field by field and never touches PurchasePrice.
 */

function validDate_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s)) && !isNaN(new Date(s + 'T00:00:00Z').getTime()); }

function purchaseStatus_(lines) {
  var o = 0, r = 0;
  lines.forEach(function (l) { o += num_(l.QtyOrdered); r += num_(l.QtyReceived); });
  return r <= 0 ? 'Ordered' : (r >= o ? 'Received' : 'Partial');
}

function Pur_create_(ctx, p) {
  var vendor = str_(p.vendor), bill = str_(p.billNo), date = str_(p.date) || today_();
  must_(vendor && vendor.length <= 80, 'Enter vendor name.');
  must_(bill && bill.length <= 40, 'Enter bill number.');
  must_(validDate_(date), 'Purchase date is not valid.');
  var lines = p.lines || [];
  must_(lines.length >= 1 && lines.length <= 50, 'Add 1 to 50 products.');
  all_('PURCHASES').forEach(function (x) {
    if (x.Status === 'Deleted') return;
    must_(!(x.Vendor.toLowerCase() === vendor.toLowerCase() && x.BillNo.toLowerCase() === bill.toLowerCase()), 'This vendor + bill number was already entered (' + x.PurchaseID + ').');
  });
  var pmap = idx_('PRODUCT_MASTER', 'ProductID'), checked = [];
  lines.forEach(function (l, i) {
    var prod = pmap[str_(l.productId)], n = i + 1;
    must_(prod && prod.Active === 'YES', 'Line ' + n + ': choose a product.');
    var qo = Math.floor(num_(l.qtyOrdered || l.qty)), qr = l.qtyReceived === undefined ? qo : Math.floor(num_(l.qtyReceived));
    must_(qo >= 1 && qo <= 100000, 'Line ' + n + ': quantity must be 1 or more.');
    must_(qr >= 0 && qr <= qo, 'Line ' + n + ': received cannot be more than ordered.');
    var price = num_(l.price);
    must_(price > 0 && price < 100000000, 'Line ' + n + ': enter purchase price.');
    checked.push({ prod: prod, qo: qo, qr: qr, price: price, serials: l.serials || [] });
  });
  var billId = '', bl = (p.bills || (p.bill ? [p.bill] : [])).filter(function (x) { return x && x.dataUrl; });
  must_(bl.length <= 6, 'Maximum 6 bill files.');
  var bparts = bl.map(function (x) { return billParts_(x.dataUrl); });      // validate everything before saving anything
  if (!bparts.length && str_(p.billFileId)) billId = str_(p.billFileId);   // already-saved bill (PDF import)
  if (bparts.length) {
    var folder = DriveApp.getFolderById(prop_('BILLS_FOLDER')), ids = [];
    bparts.forEach(function (bp, i) { ids.push(folder.createFile(Utilities.newBlob(Utilities.base64Decode(bp.b64), bp.mime, 'bill_' + Date.now() + '_' + (i + 1) + bp.ext)).getId()); });
    billId = ids.join(',');
  }
  var pid = nextId_('PUR'), lineIds = nextIds_('PRL', checked.length), items = [], plines = [];
  checked.forEach(function (c, i) {
    var row = add_('PURCHASE_ITEMS', { LineID: lineIds[i], PurchaseID: pid, ProductID: c.prod.ProductID, QtyOrdered: c.qo, QtyReceived: 0, PurchasePrice: c.price, ReceivedAt: '' });
    plines.push(row);
  });
  var h = add_('PURCHASES', { PurchaseID: pid, Vendor: vendor, BillNo: bill, PurchaseDate: date, Status: 'Ordered', BillFileID: billId, CreatedBy: ctx.name, CreatedAt: now_(), Note: str_(p.note).slice(0, 200) });
  checked.forEach(function (c, i) {
    if (c.qr > 0) {
      items = items.concat(receiveGoods_(ctx, c.prod, c.qr, c.serials, pid, 'PURCHASE_IN', 'Bill ' + bill));
      plines[i].QtyReceived = c.qr; plines[i].ReceivedAt = now_();
      c.prod.CostPrice = c.price; save_('PRODUCT_MASTER', c.prod);   // latest purchase price = current cost (admin only)
    }
  });
  h.Status = purchaseStatus_(plines);
  audit_(ctx, 'PURCHASE_CREATED', 'PURCHASE', pid, vendor + ' / ' + bill + ' / ' + checked.length + ' lines');   // price never logged
  return { purchaseId: pid, status: h.Status, items: items.map(function (x) { var pr = pmap[x.productId]; x.productName = pr.Name; x.model = pr.Model; return x; }) };
}

function Pur_receive_(ctx, p) {
  var h = idx_('PURCHASES', 'PurchaseID')[str_(p.purchaseId)];
  must_(h, 'Purchase not found.');
  var lmap = idx_('PURCHASE_ITEMS', 'LineID'), pmap = idx_('PRODUCT_MASTER', 'ProductID'), items = [];
  (p.lines || []).forEach(function (l) {
    var ln = lmap[str_(l.lineId)];
    must_(ln && ln.PurchaseID === h.PurchaseID, 'Line not found.');
    var q = Math.floor(num_(l.qty));
    if (q === 0) return;
    must_(q >= 1 && q <= ln.QtyOrdered - ln.QtyReceived, 'Receive quantity is more than what is pending.');
    items = items.concat(receiveGoods_(ctx, pmap[ln.ProductID], q, l.serials, h.PurchaseID, 'PURCHASE_IN', 'Bill ' + h.BillNo));
    ln.QtyReceived += q; ln.ReceivedAt = now_(); save_('PURCHASE_ITEMS', ln);
  });
  var lines = all_('PURCHASE_ITEMS').filter(function (x) { return x.PurchaseID === h.PurchaseID; });
  h.Status = purchaseStatus_(lines); save_('PURCHASES', h);
  audit_(ctx, 'PURCHASE_RECEIVED', 'PURCHASE', h.PurchaseID, 'more goods received');
  return { purchaseId: h.PurchaseID, status: h.Status, items: items.map(function (x) { var pr = pmap[x.productId]; x.productName = pr.Name; x.model = pr.Model; return x; }) };
}

function Pur_list_(ctx, p) {
  var q = str_(p.q).toLowerCase(), st = str_(p.status), admin = ctx.role === 'ADMIN' || ctx.role === 'ACCOUNTS';
  var size = Math.min(Math.max(num_(p.size) || 20, 5), 50), page = Math.max(num_(p.page) || 1, 1);
  var by = {};
  all_('PURCHASE_ITEMS').forEach(function (l) { (by[l.PurchaseID] = by[l.PurchaseID] || []).push(l); });
  var rows = all_('PURCHASES').filter(function (h) {
    if (st === 'Deleted') { if (ctx.role !== 'ADMIN' || h.Status !== 'Deleted') return false; }
    else { if (h.Status === 'Deleted') return false; if (st && h.Status !== st) return false; }
    if (q && !matchTokens_((h.PurchaseID + ' ' + h.Vendor + ' ' + h.BillNo).toLowerCase(), q)) return false;
    return true;
  });
  rows.sort(function (a, b) { return a.PurchaseID < b.PurchaseID ? 1 : -1; });
  return {
    total: rows.length, page: page, size: size,
    rows: rows.slice((page - 1) * size, page * size).map(function (h) {
      var ls = by[h.PurchaseID] || [], o = 0, r = 0, amt = 0;
      ls.forEach(function (l) { o += l.QtyOrdered; r += l.QtyReceived; amt += l.QtyReceived * l.PurchasePrice; });
      var out = { purchaseId: h.PurchaseID, vendor: h.Vendor, billNo: h.BillNo, date: h.PurchaseDate, at: h.CreatedAt || '', status: h.Status, lines: ls.length, qtyOrdered: o, qtyReceived: r, by: h.CreatedBy, hasBill: !!h.BillFileID };
      if (admin) out.amount = amt;           // admin only
      return out;
    })
  };
}
function Pur_get_(ctx, p) {
  var h = idx_('PURCHASES', 'PurchaseID')[str_(p.id)];
  must_(h, 'Purchase not found.');
  var admin = ctx.role === 'ADMIN' || ctx.role === 'ACCOUNTS', total = 0;
  var lines = all_('PURCHASE_ITEMS').filter(function (l) { return l.PurchaseID === h.PurchaseID; }).map(function (l) {
    var pr = productById_(l.ProductID) || {};
    var o = { lineId: l.LineID, productId: l.ProductID, name: pr.Name || '', tracking: pr.TrackingType, qtyOrdered: l.QtyOrdered, qtyReceived: l.QtyReceived };
    if (admin) { o.price = l.PurchasePrice; total += l.PurchasePrice * l.QtyReceived; }
    return o;
  });
  /* items of this bill + serials made later for a quantity-only product of this bill (blank PurchaseID; shown only on the latest bill that has the product) */
  var myPids = {}; lines.forEach(function (l) { myPids[l.productId] = 1; });
  var laterBill = {}; all_('PURCHASE_ITEMS').forEach(function (l) { if (l.PurchaseID > h.PurchaseID && myPids[l.ProductID]) laterBill[l.ProductID] = 1; });
  var billDay = String(h.CreatedAt || '').slice(0, 10); /* old blank-PurchaseID items made BEFORE this bill belong to older stock, not to this bill */
  var items = all_('SERIAL_REGISTER').filter(function (x) { return x.PurchaseID === h.PurchaseID || (!x.PurchaseID && myPids[x.ProductID] && !laterBill[x.ProductID] && x.Status !== 'Deleted' && (!billDay || String(x.CreatedAt || '') >= billDay)); }).map(itemOut_);
  var out = { purchaseId: h.PurchaseID, vendor: h.Vendor, billNo: h.BillNo, date: h.PurchaseDate, at: h.CreatedAt || '', status: h.Status, by: h.CreatedBy, note: h.Note, hasBill: !!h.BillFileID, lines: lines, items: items };
  if (admin) out.total = total;
  return out;
}
function Pur_bill_(ctx, p) {
  var h = idx_('PURCHASES', 'PurchaseID')[str_(p.id)];
  must_(h && h.BillFileID, 'No bill saved.');
  return h.BillFileID.split(',').filter(Boolean).map(function (id) {
    var b = DriveApp.getFileById(id).getBlob();
    return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
  });
}

// ADMIN: delete a whole purchase (wrong bill / duplicate). Goods must still be unsold; stock is reversed with ADJUST_MINUS rows (history kept).
function Pur_delete_(ctx, p) {
  var h = idx_('PURCHASES', 'PurchaseID')[str_(p.id)];
  must_(h && h.Status !== 'Deleted', 'Purchase not found.');
  var pmap = idx_('PRODUCT_MASTER', 'ProductID');
  var items = all_('SERIAL_REGISTER').filter(function (x) { return x.PurchaseID === h.PurchaseID && x.Status !== 'Deleted'; });
  items.forEach(function (it) { must_(it.Status === 'Available', (it.MfrSerial || it.ItemID) + ' pachi vechai / vaparai gayu chhe (' + it.Status + '). Aa purchase delete nahi thay.'); });
  var qty = {}, mvs = all_('STOCK_MOVEMENTS').filter(function (m) { return m.RefID === h.PurchaseID && m.Type === 'PURCHASE_IN'; });
  mvs.forEach(function (m) { var pr = pmap[m.ProductID]; if (pr && pr.TrackingType === 'QTY') qty[m.ProductID] = (qty[m.ProductID] || 0) + num_(m.Qty); });
  var note = 'Purchase deleted ' + h.PurchaseID;
  items.forEach(function (it) {
    itemStatus_(it, 'Deleted');
    stockOp_(ctx, { pid: it.ProductID, type: 'ADJUST_MINUS', qty: 1, itemId: it.ItemID, mfr: it.MfrSerial, ref: h.PurchaseID, note: note });
  });
  Object.keys(qty).forEach(function (pid) { stockOp_(ctx, { pid: pid, type: 'ADJUST_MINUS', qty: qty[pid], ref: h.PurchaseID, note: note }); });
  mvs.forEach(function (m) { if (m.MfrSerial) { m.MfrSerial = ''; save_('STOCK_MOVEMENTS', m); } });   // frees typed serials so the bill can be entered again
  h.Status = 'Deleted'; save_('PURCHASES', h);
  all_('PURIMP').forEach(function (x) { if (x.PurchaseID === h.PurchaseID && x.Status === 'Approved') { x.Status = 'Rejected'; save_('PURIMP', x); } });   // so the same bill can be imported again
  audit_(ctx, 'PURCHASE_DELETED', 'PURCHASE', h.PurchaseID, h.Vendor + ' / ' + h.BillNo);
  return { purchaseId: h.PurchaseID, deleted: true };
}

/* Edit bill header (vendor / bill no / date / note). Stock and prices are NOT touched. Admin or Nakul. */
function Pur_edit_(ctx, p) {
  must_(ctx.role === 'ADMIN' || ctx.role === 'ACCOUNTS' || /nakul/i.test(ctx.name || ''), 'Only Admin or Accounts (Nakul, Medam) can edit a purchase.');
  var h = idx_('PURCHASES', 'PurchaseID')[str_(p.id)];
  must_(h && h.Status !== 'Deleted', 'Purchase not found.');
  var vendor = str_(p.vendor), bill = str_(p.billNo), date = str_(p.date) || h.PurchaseDate;
  must_(vendor && vendor.length <= 80, 'Enter vendor name.');
  must_(bill && bill.length <= 40, 'Enter bill number.');
  must_(validDate_(date), 'Purchase date is not valid.');
  all_('PURCHASES').forEach(function (x) {
    if (x.Status === 'Deleted' || x.PurchaseID === h.PurchaseID) return;
    must_(!(x.Vendor.toLowerCase() === vendor.toLowerCase() && x.BillNo.toLowerCase() === bill.toLowerCase()), 'This vendor + bill number already exists (' + x.PurchaseID + ').');
  });
  h.Vendor = vendor; h.BillNo = bill; h.PurchaseDate = date; h.Note = str_(p.note).slice(0, 200);
  /* optional: add more bill photo / PDF files (old files are kept) */
  var nb = (p.bills || []).filter(function (x) { return x && x.dataUrl; });
  if (nb.length) {
    var have = h.BillFileID ? String(h.BillFileID).split(',').filter(Boolean) : [];
    must_(have.length + nb.length <= 6, 'Maximum 6 bill files.');
    var nparts = nb.map(function (x) { return billParts_(x.dataUrl); });
    var bfolder = DriveApp.getFolderById(prop_('BILLS_FOLDER')), nids = [];
    nparts.forEach(function (bp, i) { nids.push(bfolder.createFile(Utilities.newBlob(Utilities.base64Decode(bp.b64), bp.mime, 'bill_' + Date.now() + '_e' + (i + 1) + bp.ext)).getId()); });
    h.BillFileID = have.concat(nids).join(',');
  }
  save_('PURCHASES', h);
  /* optional new price per line (stock is never touched). Blank / 0 = leave as is. */
  var lmap = idx_('PURCHASE_ITEMS', 'LineID'), pmap2 = idx_('PRODUCT_MASTER', 'ProductID'), allL = all_('PURCHASE_ITEMS');
  (p.lines || []).forEach(function (l) {
    var pr = num_(l.price); if (!(pr > 0)) return;
    must_(pr <= 10000000, 'Price is too large.');
    var ln = lmap[str_(l.lineId)]; must_(ln && ln.PurchaseID === h.PurchaseID, 'Line not found.');
    ln.PurchasePrice = pr; save_('PURCHASE_ITEMS', ln);
    var later = allL.some(function (x) { return x.ProductID === ln.ProductID && x.PurchaseID > h.PurchaseID && x.QtyReceived > 0; });
    var prod = pmap2[ln.ProductID]; if (prod && !later && ln.QtyReceived > 0) { prod.CostPrice = pr; save_('PRODUCT_MASTER', prod); }
  });
  audit_(ctx, 'PURCHASE_EDITED', 'PURCHASE', h.PurchaseID, vendor + ' / ' + bill);
  return { purchaseId: h.PurchaseID };
}

/* Add more products to an existing purchase (bill edit). New lines only; old lines and stock are not touched. */
function Pur_addLines_(ctx, p) {
  must_(ctx.role === 'ADMIN' || ctx.role === 'ACCOUNTS' || /nakul/i.test(ctx.name || ''), 'Only Admin or Accounts (Nakul, Medam) can edit a purchase.');
  var h = idx_('PURCHASES', 'PurchaseID')[str_(p.id)];
  must_(h && h.Status !== 'Deleted' && h.Status !== 'Cancelled', 'Purchase not found.');
  var lines = p.lines || [], pmap = idx_('PRODUCT_MASTER', 'ProductID'), checked = [];
  must_(lines.length >= 1 && lines.length <= 50, 'Add 1 to 50 products.');
  lines.forEach(function (l, i) {
    var prod = pmap[str_(l.productId)], n = i + 1;
    must_(prod && prod.Active === 'YES', 'Line ' + n + ': choose a product.');
    var q = Math.floor(num_(l.qty)), price = num_(l.price);
    must_(q >= 1 && q <= 100000, prod.Name + ': quantity must be 1 or more.');
    must_(price > 0 && price < 100000000, prod.Name + ': enter purchase price.');
    checked.push({ prod: prod, q: q, price: price, serials: l.serials || [] });
  });
  var ids = nextIds_('PRL', checked.length), items = [];
  checked.forEach(function (c, i) {
    items = items.concat(receiveGoods_(ctx, c.prod, c.q, c.serials, h.PurchaseID, 'PURCHASE_IN', 'Bill ' + h.BillNo));
    add_('PURCHASE_ITEMS', { LineID: ids[i], PurchaseID: h.PurchaseID, ProductID: c.prod.ProductID, QtyOrdered: c.q, QtyReceived: c.q, PurchasePrice: c.price, ReceivedAt: now_() });
    c.prod.CostPrice = c.price; save_('PRODUCT_MASTER', c.prod);
  });
  h.Status = purchaseStatus_(all_('PURCHASE_ITEMS').filter(function (x) { return x.PurchaseID === h.PurchaseID; })); save_('PURCHASES', h);
  audit_(ctx, 'PURCHASE_LINES_ADDED', 'PURCHASE', h.PurchaseID, checked.length + ' new line(s)');
  return { purchaseId: h.PurchaseID, items: items.map(function (x) { var pr = pmap[x.productId]; x.productName = pr.Name; x.model = pr.Model; return x; }) };
}


// ADMIN only: bring back a purchase that was deleted by mistake. The same records are switched back on and stock is added back with ADJUST_PLUS rows (history kept).
function Pur_restore_(ctx, p) {
  var h = idx_('PURCHASES', 'PurchaseID')[str_(p.id)];
  must_(h && h.Status === 'Deleted', 'Aa purchase deleted nathi.');
  var pmap = idx_('PRODUCT_MASTER', 'ProductID'), sm = serialMap_();
  var items = all_('SERIAL_REGISTER').filter(function (x) { return x.PurchaseID === h.PurchaseID && x.Status === 'Deleted'; });
  items.forEach(function (it) {
    var c = it.MfrSerial ? sm[up_(it.MfrSerial)] : null;
    must_(!c, 'Serial ' + it.MfrSerial + ' pehla thi bija record ma chhe (' + (c && c.ItemID) + '). Restore nahi thay.');
  });
  var qty = {};
  all_('STOCK_MOVEMENTS').filter(function (m) { return m.RefID === h.PurchaseID && m.Type === 'PURCHASE_IN'; }).forEach(function (m) {
    var pr = pmap[m.ProductID]; if (pr && pr.TrackingType === 'QTY') qty[m.ProductID] = (qty[m.ProductID] || 0) + num_(m.Qty);
  });
  var note = 'Purchase restored ' + h.PurchaseID;
  items.forEach(function (it) {
    itemStatus_(it, 'Available');
    stockOp_(ctx, { pid: it.ProductID, type: 'ADJUST_PLUS', qty: 1, itemId: it.ItemID, mfr: it.MfrSerial, ref: h.PurchaseID, note: note });
  });
  Object.keys(qty).forEach(function (pid) { stockOp_(ctx, { pid: pid, type: 'ADJUST_PLUS', qty: qty[pid], ref: h.PurchaseID, note: note }); });
  var o = 0, r = 0;
  all_('PURCHASE_ITEMS').forEach(function (l) { if (l.PurchaseID === h.PurchaseID) { o += num_(l.QtyOrdered); r += num_(l.QtyReceived); } });
  h.Status = r <= 0 ? 'Ordered' : (r >= o ? 'Received' : 'Partial'); save_('PURCHASES', h);
  audit_(ctx, 'PURCHASE_RESTORED', 'PURCHASE', h.PurchaseID, h.Vendor + ' / ' + h.BillNo);
  return { purchaseId: h.PurchaseID, restored: true, status: h.Status };
}
