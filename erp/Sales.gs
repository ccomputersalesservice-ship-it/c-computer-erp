/** Sales.gs - customers and customer orders (reservation, delivery, return) */

var ORDER_FLOW = {
  Pending:    ['Reserved', 'Cancelled'],
  Reserved:   ['Processing', 'Ready', 'Delivered', 'Cancelled'],
  Processing: ['Ready', 'Delivered', 'Cancelled'],
  Ready:      ['Delivered', 'Cancelled'],
  Delivered:  ['Returned'],
  Cancelled:  [],
  Returned:   []
};
var HOLDING = { Reserved: 1, Processing: 1, Ready: 1 };   // statuses where stock is reserved

function normMobile_(m) {
  var d = String(m || '').replace(/\D/g, '');
  if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
  if (d.length === 11 && d.charAt(0) === '0') d = d.slice(1);
  return d;
}
function validMobile_(d) { return /^[6-9]\d{9}$/.test(d); }

function custOut_(c) { return { id: c.CustomerID, name: c.Name, mobile: c.Mobile, address: c.Address, createdAt: c.CreatedAt }; }
function Cust_search_(ctx, p) {
  var q = str_(p.q).toLowerCase(), d = q.replace(/\D/g, ''), out = [];
  if (q.length < 2) return [];
  var rows = all_('CUSTOMERS');
  for (var i = 0; i < rows.length && out.length < 10; i++) {
    var c = rows[i];
    if ((d.length >= 3 && c.Mobile.indexOf(d) >= 0) || c.Name.toLowerCase().indexOf(q) >= 0) out.push(custOut_(c));
  }
  return out;
}
function Cust_list_(ctx, p) {
  var q = str_(p.q).toLowerCase(), size = Math.min(Math.max(num_(p.size) || 25, 5), 100), page = Math.max(num_(p.page) || 1, 1);
  var counts = {};
  all_('SALES_ORDERS').forEach(function (o) { counts[o.CustomerID] = (counts[o.CustomerID] || 0) + 1; });
  var rows = all_('CUSTOMERS').filter(function (c) { return !q || (c.Name + ' ' + c.Mobile + ' ' + c.CustomerID).toLowerCase().indexOf(q) >= 0; });
  rows.sort(function (a, b) { return a.CustomerID < b.CustomerID ? 1 : -1; });
  return { total: rows.length, page: page, size: size, rows: rows.slice((page - 1) * size, page * size).map(function (c) { var o = custOut_(c); o.orders = counts[c.CustomerID] || 0; return o; }) };
}
function custUpsert_(ctx, c) {
  var mobile = normMobile_(c.mobile), name = str_(c.name);
  must_(validMobile_(mobile), 'Enter a valid 10 digit mobile number.');
  var existing = null;
  all_('CUSTOMERS').forEach(function (x) { if (x.Mobile === mobile) existing = x; });
  if (existing) {
    if (name && name !== existing.Name) existing.Name = name;
    if (str_(c.address)) existing.Address = str_(c.address).slice(0, 200);
    save_('CUSTOMERS', existing);
    return existing;
  }
  must_(name, 'Enter customer name.');
  var id = nextId_('CUS');
  audit_(ctx, 'CUSTOMER_CREATED', 'CUSTOMER', id, name);
  return add_('CUSTOMERS', { CustomerID: id, Name: name.slice(0, 80), Mobile: mobile, Address: str_(c.address).slice(0, 200), CreatedAt: now_() });
}
function Cust_save_(ctx, p) { return custOut_(custUpsert_(ctx, p)); }

// ---------- orders ----------
function reserveLine_(ctx, ln, prod, orderId, it) {
  if (prod.TrackingType === 'QTY') {
    stockOp_(ctx, { pid: prod.ProductID, type: 'RESERVE', qty: ln.Qty, ref: orderId });
  } else {
    must_(it, prod.Name + ': choose the item / serial number.');
    must_(it.ProductID === prod.ProductID, 'Serial ' + (it.MfrSerial || it.ItemID) + ' belongs to a different product.');
    must_(it.Status === 'Available', 'Item ' + (it.MfrSerial || it.ItemID) + ' is not available (it is ' + it.Status + ').');
    itemStatus_(it, 'Reserved', { OrderID: orderId });
    stockOp_(ctx, { pid: prod.ProductID, type: 'RESERVE', qty: 1, itemId: it.ItemID, mfr: it.MfrSerial, ref: orderId });
    ln.ItemID = it.ItemID; ln.MfrSerial = it.MfrSerial; save_('SALES_ITEMS', ln);
  }
}
function Ord_create_(ctx, p) {
  var svcJob = str_(p.svcJob);   // bill of parts already fitted to a service job: stock was already taken then, so no second deduction
  var status = svcJob ? 'Delivered' : (str_(p.status) === 'Pending' ? 'Pending' : 'Reserved');
  var lines = p.lines || [];
  must_(lines.length >= 1 && lines.length <= 60, 'Add 1 to 60 products.');
  var cust = null;
  if (p.customerId) { cust = idx_('CUSTOMERS', 'CustomerID')[str_(p.customerId)]; must_(cust, 'Customer not found.'); if (p.customer && str_(p.customer.address)) { cust.Address = str_(p.customer.address); save_('CUSTOMERS', cust); } }
  else cust = custUpsert_(ctx, p.customer || {});
  var pmap = idx_('PRODUCT_MASTER', 'ProductID'), used = {}, clean = [], total = 0;
  lines.forEach(function (l, i) {
    var prod = pmap[str_(l.productId)], n = i + 1;
    must_(prod && prod.Active === 'YES', 'Line ' + n + ': choose a product.');
    var qty = prod.TrackingType === 'QTY' ? Math.floor(num_(l.qty)) : 1;
    must_(qty >= 1 && qty <= 100000, 'Line ' + n + ': enter quantity.');
    var price = ctx.role !== 'ADMIN' ? 0 : (l.unitPrice === undefined || l.unitPrice === '' ? num_(prod.SellPrice) : num_(l.unitPrice));
    must_(price >= 0, 'Line ' + n + ': price cannot be negative.');
    var it = null;
    if (prod.TrackingType !== 'QTY' && str_(l.itemId)) {
      it = findItem_(l.itemId);
      must_(it && it.ProductID === prod.ProductID, 'Line ' + n + ': item not found for this product.');
      must_(!used[it.ItemID], 'Item ' + (it.MfrSerial || it.ItemID) + ' is added twice.');
      used[it.ItemID] = 1;
      if (svcJob) must_(it.Status === 'Sold' && str_(it.OrderID) === svcJob, 'Line ' + n + ': serial ' + (it.MfrSerial || it.ItemID) + ' is not fitted to job ' + svcJob + '.');
    }
    if (status === 'Reserved' && prod.TrackingType !== 'QTY') must_(it, 'Line ' + n + ': choose the serial / item for ' + prod.Name + '.');
    if (svcJob) must_(it, 'Line ' + n + ': serial needed for job bill.');
    clean.push({ prod: prod, qty: qty, price: price, it: it });
    total += qty * price;
  });
  var oid = nextId_('ORD'), lids = nextIds_('SAL', clean.length);
  var odate = today_(), pd = str_(p.date);   // bill date: today unless a past date is chosen (not in the future, at most 90 days back)
  if (pd && pd !== odate) { must_(validDate_(pd), 'Bill ni date barabar nathi.'); must_(pd <= odate, 'Aagal ni (future) date na chale.'); var lim = Utilities.formatDate(new Date(Date.now() - 90 * 864e5), tz_(), 'yyyy-MM-dd'); must_(pd >= lim, '90 divas thi juni date na chale.'); odate = pd; }
  add_('SALES_ORDERS', { OrderID: oid, CustomerID: cust.CustomerID, OrderDate: odate, Status: status, StaffName: ctx.name, StaffID: ctx.uid, Total: total, Note: str_(p.note).slice(0, 200), UpdatedAt: now_(), CreatedAt: now_() });
  clean.forEach(function (c, i) {
    var ln = add_('SALES_ITEMS', { LineID: lids[i], OrderID: oid, ProductID: c.prod.ProductID, Qty: c.qty, ItemID: c.it ? c.it.ItemID : '', MfrSerial: c.it ? c.it.MfrSerial : '', UnitPrice: c.price });
    if (status === 'Reserved') reserveLine_(ctx, ln, c.prod, oid, c.it);
  });
  audit_(ctx, 'ORDER_CREATED', 'ORDER', oid, cust.Name + ' ' + status + (odate !== today_() ? ' · date ' + odate : ''));
  if (p.sheet && p.sheet.bill !== undefined) { var sd = clean.map(function (c) { return c.prod.Name + (c.qty > 1 ? ' x' + c.qty : ''); }).join(', '), cn = cust.Name, cm = cust.Mobile, sv = p.sheet; post_(function () { staffSheetPush_(ctx, oid, cn, cm, sd, sv); }); }
  return { orderId: oid, status: status, total: ctx.role === 'ADMIN' ? total : undefined };
}

function Ord_status_(ctx, p) {
  var o = idx_('SALES_ORDERS', 'OrderID')[str_(p.orderId)];
  must_(o, 'Order not found.');
  var to = str_(p.status);
  must_((ORDER_FLOW[o.Status] || []).indexOf(to) >= 0, 'Order cannot change from ' + o.Status + ' to ' + to + '.');
  if (ctx.role !== 'ADMIN') {
    var allowed = setting_('STAFF_ORDER_STATUSES').split(',').map(function (x) { return x.trim(); });
    must_(to !== 'Returned' && allowed.indexOf(to) >= 0, 'Only Admin can set status ' + to + '.');
  }
  var lines = all_('SALES_ITEMS').filter(function (l) { return l.OrderID === o.OrderID; });
  var pmap = idx_('PRODUCT_MASTER', 'ProductID'), assign = p.assign || {};
  lines.forEach(function (ln) {
    var prod = pmap[ln.ProductID], it = ln.ItemID ? findItem_(ln.ItemID) : null;
    if (to === 'Reserved') {
      if (prod.TrackingType !== 'QTY' && !it && assign[ln.LineID]) {
        it = findItem_(assign[ln.LineID]);
        must_(it, 'Item not found.');
      }
      reserveLine_(ctx, ln, prod, o.OrderID, it);
    } else if (to === 'Delivered') {
      stockOp_(ctx, { pid: ln.ProductID, type: 'DELIVER', qty: ln.Qty, itemId: ln.ItemID, mfr: ln.MfrSerial, ref: o.OrderID });
      if (it) itemStatus_(it, 'Sold', { OrderID: o.OrderID });
    } else if (to === 'Cancelled' && HOLDING[o.Status]) {
      stockOp_(ctx, { pid: ln.ProductID, type: 'RELEASE', qty: ln.Qty, itemId: ln.ItemID, mfr: ln.MfrSerial, ref: o.OrderID });
      if (it) itemStatus_(it, 'Available', { OrderID: '' });
    } else if (to === 'Returned') {
      stockOp_(ctx, { pid: ln.ProductID, type: 'RETURN_IN', qty: ln.Qty, itemId: ln.ItemID, mfr: ln.MfrSerial, ref: o.OrderID, note: str_(p.note) });
      if (it) itemStatus_(it, 'Returned');
    }
  });
  o.Status = to; o.UpdatedAt = now_();
  if (str_(p.note)) o.Note = (o.Note ? o.Note + ' | ' : '') + str_(p.note).slice(0, 100);
  save_('SALES_ORDERS', o);
  audit_(ctx, 'ORDER_' + to.toUpperCase(), 'ORDER', o.OrderID, '');
  return { orderId: o.OrderID, status: to };
}

// Admin removes a CANCELLED order from the lists. The record is kept (status 'Deleted') for audit; it had no stock effect because cancelling already released the stock.
function Ord_delete_(ctx, p) {
  var o = idx_('SALES_ORDERS', 'OrderID')[str_(p.orderId)];
  must_(o, 'Order not found.');
  if (o.Status === 'Delivered') {
    // bill of parts fitted to a Service job: stock was taken at fitting, so removing the bill from the list has no stock effect (the part stays on the job)
    var ls = all_('SALES_ITEMS').filter(function (l) { return l.OrderID === o.OrderID; });
    var svc = ls.length > 0 && ls.every(function (l) { var it = l.ItemID ? findItem_(l.ItemID) : null; return it && it.Status === 'Sold' && str_(it.OrderID) && str_(it.OrderID) !== o.OrderID; });
    must_(svc, 'Delivered order delete nathi thato. Pehla Returned karo.');
  } else {
    must_(o.Status === 'Cancelled', 'Only a Cancelled order can be deleted. Cancel it first.');
  }
  o.Status = 'Deleted'; o.UpdatedAt = now_(); save_('SALES_ORDERS', o);
  audit_(ctx, 'ORDER_DELETED', 'ORDER', o.OrderID, 'removed from lists (record kept)');
  return { orderId: o.OrderID, status: 'Deleted' };
}
function ordersJoin_() {
  var lines = {}, cust = idx_('CUSTOMERS', 'CustomerID');
  all_('SALES_ITEMS').forEach(function (l) { (lines[l.OrderID] = lines[l.OrderID] || []).push(l); });
  return { lines: lines, cust: cust };
}
function Ord_list_(ctx, p) {
  var q = str_(p.q).toLowerCase(), st = str_(p.status), cid = str_(p.customerId);
  var size = Math.min(Math.max(num_(p.size) || 20, 5), 50), page = Math.max(num_(p.page) || 1, 1);
  var j = ordersJoin_();
  var rows = all_('SALES_ORDERS').filter(function (o) {
    if (st && o.Status !== st) return false;
    if (!st && o.Status === 'Deleted') return false;
    if (cid && o.CustomerID !== cid) return false;
    if (q) {
      var c = j.cust[o.CustomerID] || {}, hay = [o.OrderID, c.Name, c.Mobile];
      (j.lines[o.OrderID] || []).forEach(function (l) { var pr = productById_(l.ProductID); hay.push(l.ItemID, l.MfrSerial, pr ? pr.Name + ' ' + pr.Model : ''); });
      if (!matchTokens_(hay.join(' ').toLowerCase(), q)) return false;
    }
    return true;
  });
  var byDate = p.sort === 'date';   // bill date, newest first
  rows.sort(function (a, b) { var x = String(a.OrderDate || ''), y = String(b.OrderDate || ''); if (byDate && x !== y) return x < y ? 1 : -1; return a.OrderID < b.OrderID ? 1 : -1; });
  return {
    total: rows.length, page: page, size: size,
    rows: rows.slice((page - 1) * size, page * size).map(function (o) {
      var c = j.cust[o.CustomerID] || {}, ls = j.lines[o.OrderID] || [], f = ls[0] ? productById_(ls[0].ProductID) : null;
      return { orderId: o.OrderID, date: o.OrderDate, at: o.CreatedAt || o.UpdatedAt || '', status: o.Status, total: ctx.role === 'STAFF' ? undefined : o.Total, pricePending: num_(o.Total) === 0 && o.Status !== 'Cancelled', staff: o.StaffName, customer: c.Name || '', mobile: c.Mobile || '', note: o.Note || '', items: ls.length, first: f ? f.Name : '', productIds: ls.map(function (l) { return l.ProductID; }).filter(function (x, i, z) { return x && z.indexOf(x) === i; }).slice(0, 4) };
    })
  };
}
function Ord_get_(ctx, p) {
  var o = idx_('SALES_ORDERS', 'OrderID')[str_(p.id)];
  must_(o, 'Order not found.');
  var c = idx_('CUSTOMERS', 'CustomerID')[o.CustomerID] || {};
  var lines = all_('SALES_ITEMS').filter(function (l) { return l.OrderID === o.OrderID; }).map(function (l) {
    var pr = productById_(l.ProductID) || {};
    return { lineId: l.LineID, productId: l.ProductID, name: pr.Name || '', model: pr.Model || '', tracking: pr.TrackingType, qty: l.Qty, itemId: l.ItemID, serial: l.MfrSerial, unitPrice: ctx.role === 'STAFF' ? undefined : l.UnitPrice, suggested: ctx.role === 'STAFF' ? undefined : num_(pr.SellPrice) };
  });
  var next = (ORDER_FLOW[o.Status] || []).filter(function (s) {
    if (ctx.role === 'ADMIN') return true;
    return s !== 'Returned' && setting_('STAFF_ORDER_STATUSES').split(',').map(function (x) { return x.trim(); }).indexOf(s) >= 0;
  });
  return { orderId: o.OrderID, date: o.OrderDate, at: o.CreatedAt || o.UpdatedAt || '', status: o.Status, total: ctx.role === 'STAFF' ? undefined : o.Total, pricePending: num_(o.Total) === 0 && o.Status !== 'Cancelled', staff: o.StaffName, note: o.Note, customer: custOut_(c.CustomerID ? c : { CustomerID: '', Name: '', Mobile: '', Address: '', CreatedAt: '' }), lines: lines, next: next };
}

// Admin or Accounts writes the selling price of an order (sales staff never see prices)
function Ord_price_(ctx, p) {
  var o = idx_('SALES_ORDERS', 'OrderID')[str_(p.orderId)];
  must_(o, 'Order not found.');
  must_(o.Status !== 'Cancelled', 'Cancelled order cannot be priced.');
  var lines = all_('SALES_ITEMS').filter(function (l) { return l.OrderID === o.OrderID; }), by = {};
  lines.forEach(function (l) { by[l.LineID] = l; });
  var given = p.lines || [], total = 0;
  given.forEach(function (g) {
    var l = by[str_(g.lineId)]; must_(l, 'Line not found.');
    var pr = num_(g.unitPrice); must_(pr >= 0 && pr < 100000000, 'Enter a valid price.');
    l.UnitPrice = pr; save_('SALES_ITEMS', l);
  });
  lines.forEach(function (l) { total += num_(l.Qty) * num_(l.UnitPrice); });
  must_(total > 0, 'Enter the price for the products.');
  o.Total = total; o.UpdatedAt = now_(); save_('SALES_ORDERS', o);
  audit_(ctx, 'ORDER_PRICED', 'ORDER', o.OrderID, 'total ' + total);
  return { orderId: o.OrderID, total: total };
}

// Admin or Accounts changes the QUANTITY of a quantity-type line on an open order (Pending / Reserved / Processing / Ready).
// If the order holds stock, only the difference is reserved or released, so stock stays correct. Serial/item lines are always 1 and cannot change.
function Ord_qty_(ctx, p) {
  var o = idx_('SALES_ORDERS', 'OrderID')[str_(p.orderId)];
  must_(o, 'Order not found.');
  must_(o.Status === 'Pending' || HOLDING[o.Status], 'Qty can be changed only on an open order (not ' + o.Status + ').');
  var lines = all_('SALES_ITEMS').filter(function (l) { return l.OrderID === o.OrderID; }), by = {};
  lines.forEach(function (l) { by[l.LineID] = l; });
  var given = p.lines || [], pmap = idx_('PRODUCT_MASTER', 'ProductID'), changes = [];
  must_(given.length >= 1, 'Nothing to change.');
  given.forEach(function (g) {
    var l = by[str_(g.lineId)]; must_(l, 'Line not found.');
    var prod = pmap[l.ProductID] || {};
    must_(prod.TrackingType === 'QTY', (prod.Name || 'This item') + ': serial / item lines are always qty 1. Remove it and add again if needed.');
    var nq = Math.floor(num_(g.qty)); must_(nq >= 1 && nq <= 100000, 'Enter a valid quantity (1 or more).');
    var oq = Math.floor(num_(l.Qty));
    if (nq !== oq) changes.push({ l: l, nq: nq, oq: oq });
  });
  must_(changes.length, 'Quantity is not changed.');
  changes.forEach(function (c) {
    if (HOLDING[o.Status]) {
      if (c.nq > c.oq) stockOp_(ctx, { pid: c.l.ProductID, type: 'RESERVE', qty: c.nq - c.oq, ref: o.OrderID, note: 'qty edit ' + c.oq + '->' + c.nq });
      else stockOp_(ctx, { pid: c.l.ProductID, type: 'RELEASE', qty: c.oq - c.nq, ref: o.OrderID, note: 'qty edit ' + c.oq + '->' + c.nq });
    }
    c.l.Qty = c.nq; save_('SALES_ITEMS', c.l);
  });
  var total = 0; lines.forEach(function (l) { total += num_(l.Qty) * num_(l.UnitPrice); });
  o.Total = total; o.UpdatedAt = now_(); save_('SALES_ORDERS', o);
  audit_(ctx, 'ORDER_QTY', 'ORDER', o.OrderID, changes.map(function (c) { return c.l.LineID + ' ' + c.oq + '->' + c.nq; }).join(', '));
  return { orderId: o.OrderID, total: total };
}

// Admin or Accounts edits an OPEN order (Pending / Reserved / Processing / Ready): customer, price, qty, serial, add or remove products.
// Stock follows exactly: removed or lowered items are released first, then added or raised items are reserved. All-or-nothing (any error undoes the whole edit).
// A removed line is never erased: its OrderID is tagged 'X-<order>' so it drops out of the bill but the row stays for audit.
function Ord_edit_(ctx, p) {
  var o = idx_('SALES_ORDERS', 'OrderID')[str_(p.orderId)];
  must_(o, 'Order not found.');
  var hold = !!HOLDING[o.Status];
  must_(o.Status === 'Pending' || hold, 'Bill can be edited only while the order is open (not ' + o.Status + ').');
  var old = all_('SALES_ITEMS').filter(function (l) { return l.OrderID === o.OrderID; }), oldBy = {};
  old.forEach(function (l) { oldBy[l.LineID] = l; });
  var given = p.lines || [], pmap = idx_('PRODUCT_MASTER', 'ProductID');
  must_(given.length >= 1 && given.length <= 60, 'Keep 1 to 60 products on the bill.');
  var keep = {}, rel = [], res = [], used = {}, adds = [], notes = [];
  given.forEach(function (g, i) {
    var n = i + 1, price = (g.unitPrice === undefined || g.unitPrice === '' || g.unitPrice === null) ? null : num_(g.unitPrice);
    must_(price === null || (price >= 0 && price < 100000000), 'Line ' + n + ': enter a valid price.');
    if (str_(g.lineId)) {
      var l = oldBy[str_(g.lineId)]; must_(l, 'Line ' + n + ' not found on this order.');
      must_(!keep[l.LineID], 'Line ' + n + ' is repeated.'); keep[l.LineID] = l;
      var prod = pmap[l.ProductID] || {};
      if (prod.TrackingType === 'QTY') {
        var nq = Math.floor(num_(g.qty === undefined ? l.Qty : g.qty)); must_(nq >= 1 && nq <= 100000, 'Line ' + n + ': enter quantity.');
        if (nq !== Math.floor(num_(l.Qty))) { var oq = Math.floor(num_(l.Qty)); if (hold) (nq < oq ? rel : res).push({ k: 'qty', l: l, prod: prod, d: Math.abs(nq - oq) }); notes.push(l.LineID + ' qty ' + oq + '->' + nq); l.Qty = nq; save_('SALES_ITEMS', l); }
      } else {
        var code = str_(g.itemId);
        if (code && code !== l.ItemID) {
          var it = findItem_(code); must_(it && it.ProductID === l.ProductID, 'Line ' + n + ': item not found for this product.');
          must_(it.Status === 'Available', 'Item ' + (it.MfrSerial || it.ItemID) + ' is not available (it is ' + it.Status + ').');
          if (hold && l.ItemID) rel.push({ k: 'item', l: l, prod: prod });
          res.push({ k: 'swap', l: l, prod: prod, it: it, hold: hold }); notes.push(l.LineID + ' serial ' + (l.MfrSerial || l.ItemID || '-') + '->' + (it.MfrSerial || it.ItemID));
        }
      }
      if (price !== null && price !== num_(l.UnitPrice)) { notes.push(l.LineID + ' price ' + num_(l.UnitPrice) + '->' + price); l.UnitPrice = price; save_('SALES_ITEMS', l); }
    } else {
      var np = pmap[str_(g.productId)]; must_(np && np.Active === 'YES', 'Line ' + n + ': choose a product.');
      var q = np.TrackingType === 'QTY' ? Math.floor(num_(g.qty)) : 1; must_(q >= 1 && q <= 100000, 'Line ' + n + ': enter quantity.');
      var nit = null;
      if (np.TrackingType !== 'QTY' && str_(g.itemId)) { nit = findItem_(g.itemId); must_(nit && nit.ProductID === np.ProductID, 'Line ' + n + ': item not found for this product.'); must_(nit.Status === 'Available', 'Item ' + (nit.MfrSerial || nit.ItemID) + ' is not available (it is ' + nit.Status + ').'); }
      if (hold && np.TrackingType !== 'QTY') must_(nit, 'Line ' + n + ': choose the serial / item for ' + np.Name + '.');
      adds.push({ prod: np, qty: q, it: nit, price: price === null ? 0 : price }); notes.push('add ' + np.Name + ' x' + q);
    }
  });
  var removed = old.filter(function (l) { return !keep[l.LineID]; });
  must_(removed.length < old.length || adds.length, 'Keep at least one product.');
  // same serial twice on the final bill?
  var seen = {};
  function dupChk(code, nm) { if (!code) return; must_(!seen[code], 'Item ' + nm + ' is on the bill twice.'); seen[code] = 1; }
  Object.keys(keep).forEach(function (k) { var l = keep[k], sw = res.filter(function (r) { return r.k === 'swap' && r.l === l; })[0]; dupChk(sw ? sw.it.ItemID : l.ItemID, sw ? (sw.it.MfrSerial || sw.it.ItemID) : (l.MfrSerial || l.ItemID)); });
  adds.forEach(function (a) { if (a.it) dupChk(a.it.ItemID, a.it.MfrSerial || a.it.ItemID); });
  // 1) releases
  removed.forEach(function (l) {
    var prod = pmap[l.ProductID] || {}, it = l.ItemID ? findItem_(l.ItemID) : null;
    if (hold) { stockOp_(ctx, { pid: l.ProductID, type: 'RELEASE', qty: l.Qty, itemId: l.ItemID, mfr: l.MfrSerial, ref: o.OrderID, note: 'bill edit: removed' }); if (it) itemStatus_(it, 'Available', { OrderID: '' }); }
    notes.push('removed ' + (prod.Name || l.ProductID) + ' x' + l.Qty);
    l.OrderID = 'X-' + o.OrderID; save_('SALES_ITEMS', l);
  });
  rel.forEach(function (r) {
    if (r.k === 'qty') stockOp_(ctx, { pid: r.l.ProductID, type: 'RELEASE', qty: r.d, ref: o.OrderID, note: 'bill edit: qty down' });
    else { var it0 = findItem_(r.l.ItemID); stockOp_(ctx, { pid: r.l.ProductID, type: 'RELEASE', qty: 1, itemId: r.l.ItemID, mfr: r.l.MfrSerial, ref: o.OrderID, note: 'bill edit: serial changed' }); if (it0) itemStatus_(it0, 'Available', { OrderID: '' }); }
  });
  // 2) reserves
  res.forEach(function (r) {
    if (r.k === 'qty') stockOp_(ctx, { pid: r.l.ProductID, type: 'RESERVE', qty: r.d, ref: o.OrderID, note: 'bill edit: qty up' });
    else if (r.hold) reserveLine_(ctx, r.l, r.prod, o.OrderID, r.it);
    else { r.l.ItemID = r.it.ItemID; r.l.MfrSerial = r.it.MfrSerial; save_('SALES_ITEMS', r.l); }
  });
  adds.forEach(function (a) {
    var ln = add_('SALES_ITEMS', { LineID: nextId_('SAL'), OrderID: o.OrderID, ProductID: a.prod.ProductID, Qty: a.qty, ItemID: a.it ? a.it.ItemID : '', MfrSerial: a.it ? a.it.MfrSerial : '', UnitPrice: a.price });
    if (hold) reserveLine_(ctx, ln, a.prod, o.OrderID, a.it);
  });
  if (p.customer && (str_(p.customer.mobile) || str_(p.customer.name))) {
    var cu = custUpsert_(ctx, p.customer);
    if (cu.CustomerID !== o.CustomerID) { notes.push('customer ' + o.CustomerID + '->' + cu.CustomerID); o.CustomerID = cu.CustomerID; }
  }
  var total = 0;
  all_('SALES_ITEMS').forEach(function (l) { if (l.OrderID === o.OrderID) total += num_(l.Qty) * num_(l.UnitPrice); });
  o.Total = total; o.UpdatedAt = now_(); save_('SALES_ORDERS', o);
  audit_(ctx, 'ORDER_EDITED', 'ORDER', o.OrderID, notes.join('; ').slice(0, 450));
  return { orderId: o.OrderID, total: total };
}

/* ---------- POS sale -> monthly STAFF SHEET (day tab, CUSTOMER SALES rows 6-25). Columns are found by their header (row 5), so moving columns is safe. Only fills an EMPTY row, never overwrites. ---------- */
var SS_MON_ = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
function staffSheetId_(d) {
  // from 2027 the sheet in use is "... - C Computer (Full Functions)"; the plain name is only used when that one does not exist (owner, 1 Jan 2027)
  var ym = Utilities.formatDate(d, tz_(), 'yyyyMM'), fk = 'STAFFSSF_' + ym, key = 'STAFFSS_' + ym, id = prop_(fk);
  if (id) return id;
  var name = SS_MON_[d.getMonth()] + ' STAFF SHEET ' + d.getFullYear() + ' - C Computer', it;
  if (d.getFullYear() >= 2027) {
    it = DriveApp.getFilesByName(name + ' (Full Functions)');
    while (it.hasNext()) { var f = it.next(); if (!f.isTrashed()) { id = f.getId(); props_().setProperty(fk, id); return id; } }
  }
  id = prop_(key); if (id) return id;
  it = DriveApp.getFilesByName(name);
  if (!it.hasNext()) return '';
  id = it.next().getId(); props_().setProperty(key, id); return id;
}
function staffSheetCols_(sh) {
  var h = sh.getRange(5, 1, 1, 15).getDisplayValues()[0], c = {};
  var rx = { staff: /staff/i, time: /entry\s*time/i, cust: /customer/i, mob: /mobile/i, prod: /product|desc/i, bill: /bill\s*amount/i, cash: /^\s*cash/i, idbi: /idbi/i, hdfc: /hdfc/i, recv: /total\s*rec/i, bal: /balance/i, date: /entry\s*date/i };
  h.forEach(function (t, i) { Object.keys(rx).forEach(function (k) { if (!c[k] && rx[k].test(t)) c[k] = i + 1; }); });
  return c;
}
function staffSheetPush_(ctx, oid, custName, mobile, desc, s) {
  // runs after the ERP save lock is let go; its own small lock so two bills never pick the same empty Staff Sheet row
  var lk = null;
  try { lk = LockService.getDocumentLock() || LockService.getUserLock(); if (!lk.tryLock(20000)) { props_().setProperty('STAFFSS_LASTERR', now_() + ' ' + oid + ' busy'); return 'busy'; } } catch (e0) { lk = null; }
  try { var r = staffSheetPush0_(ctx, oid, custName, mobile, desc, s); SpreadsheetApp.flush(); return r; }
  catch (e) { try { props_().setProperty('STAFFSS_LASTERR', now_() + ' ' + oid + ' ' + String(e && e.message || e).slice(0, 300)); } catch (e2) {} return 'err'; }
  finally { if (lk) { try { lk.releaseLock(); } catch (e3) {} } }
}
function staffSheetPush0_(ctx, oid, custName, mobile, desc, s) {
  if (prop_('STAFFSS_OFF') === '1') return 'off';
  var d = new Date(), id = staffSheetId_(d); if (!id) return 'nosheet';
  var sh = SpreadsheetApp.openById(id).getSheetByName(String(d.getDate())); if (!sh) return 'notab';
  var c = staffSheetCols_(sh);
  if (!c.cust || !c.bill || !c.prod) return 'nocols';
  var v = sh.getRange(6, 1, 20, 15).getValues(), n = sh.getRange(6, c.cust, 20, 1).getNotes(), row = -1;
  for (var k = 0; k < 20; k++) if (String(n[k][0]).indexOf(oid) >= 0) return 'dup';
  var keys = ['cust', 'mob', 'prod', 'bill', 'cash', 'idbi', 'hdfc'].filter(function (x) { return c[x]; });
  for (var i = 0; i < 20; i++) if (keys.every(function (x) { var y = v[i][c[x] - 1]; return y === '' || y === null; })) { row = 6 + i; break; }
  if (row < 0) return 'full';
  var pay = String(s.pay || ''), paid = Math.max(0, num_(s.paid)), bill = Math.max(0, num_(s.bill)), put = {};
  put.cust = custName; put.mob = mobile ? String(mobile) : ''; put.prod = String(desc).slice(0, 90); put.bill = bill || '';
  if (paid > 0) { if (/IDBI/i.test(pay)) put.idbi = paid; else if (/HDFC|card|bank/i.test(pay)) put.hdfc = paid; else put.cash = paid; }
  var who = String(ctx.name || '').split(/\s+/)[0]; who = who.charAt(0).toUpperCase() + who.slice(1).toLowerCase();
  put.staff = who; put.time = Utilities.formatDate(d, tz_(), 'hh:mm a'); put.date = Utilities.formatDate(d, tz_(), 'dd-MMM-yyyy');
  Object.keys(put).forEach(function (k) { if (c[k] && put[k] !== '' && put[k] !== undefined) sh.getRange(row, c[k]).setValue(put[k]); });
  sh.getRange(row, c.cust).setNote('ERP ' + oid + ' · ' + pay);
  return 'ok';
}
/* Admin: read one day's CUSTOMER SALES from the Staff Sheet (read only) */
function SheetSales_day_(ctx, p) {
  must_(ctx.role === 'ADMIN' || ctx.role === 'ACCOUNTS', 'Staff Sheet Sales fakt Admin ane Accounts (Nakul, Medam) mate che.');
  var ds = str_(p.date) || today_(); must_(validDate_(ds), 'Date barabar nathi.');
  var a = ds.split('-'), d = new Date(+a[0], +a[1] - 1, +a[2]), id = staffSheetId_(d);
  must_(id, SS_MON_[d.getMonth()] + ' STAFF SHEET ' + d.getFullYear() + ' - C Computer naam ni sheet Drive ma nathi.');
  var sh = SpreadsheetApp.openById(id).getSheetByName(String(d.getDate())); must_(sh, 'Sheet ma "' + d.getDate() + '" tab nathi.');
  var c = staffSheetCols_(sh), v = sh.getRange(6, 1, 20, 15).getValues(), dv = sh.getRange(6, 1, 20, 15).getDisplayValues(), rows = [];
  var g = function (r, k) { return c[k] ? v[r][c[k] - 1] : ''; }, gd = function (r, k) { return c[k] ? dv[r][c[k] - 1] : ''; };
  for (var i = 0; i < 20; i++) {
    if (!String(g(i, 'cust')).trim() && !num_(g(i, 'bill')) && !String(g(i, 'prod')).trim()) continue;
    rows.push({ no: i + 1, staff: gd(i, 'staff'), time: gd(i, 'time'), cust: gd(i, 'cust'), mob: gd(i, 'mob'), prod: gd(i, 'prod'), bill: num_(g(i, 'bill')), cash: num_(g(i, 'cash')), idbi: num_(g(i, 'idbi')), hdfc: num_(g(i, 'hdfc')), recv: num_(g(i, 'recv')), bal: num_(g(i, 'bal')) });
  }
  return { date: ds, url: 'https://docs.google.com/spreadsheets/d/' + id + '/edit#gid=' + sh.getSheetId(), rows: rows };
}

// ---------- SOLD SERIAL (additive) ----------
// A Quantity-only product was sold without a serial. Later the serial is known (supplier bill sticker): write it on the sold bill line.
// Stock is NOT touched (the piece is already held / sold on that order). Only SALES_ITEMS.MfrSerial gets text. Admin / Accounts.
function soldSerialList_(txt) {
  var out = [];
  String(txt === undefined || txt === null ? '' : txt).split(/[\n,;]+/).forEach(function (x) { var u = up_(x).replace(/\s+/g, ''); if (u) out.push(u); });
  return out;
}
function Ord_lineSerial_(ctx, p) {
  var o = idx_('SALES_ORDERS', 'OrderID')[str_(p.orderId)];
  must_(o, 'Order not found.');
  must_(o.Status !== 'Cancelled' && o.Status !== 'Deleted', 'Cancelled order ma serial nakhi shakay nahi.');
  var lines = all_('SALES_ITEMS'), l = null;
  lines.forEach(function (x) { if (x.LineID === str_(p.lineId) && x.OrderID === o.OrderID) l = x; });
  must_(l, 'Bill line malyi nahi.');
  var prod = productById_(l.ProductID) || {};
  must_(prod.TrackingType === 'QTY', (prod.Name || 'Aa product') + ': ema pehla thi serial / item tracking che. Serial "Edit bill" ma thi badlo.');
  must_(!str_(l.ItemID), 'Aa line ma pehla thi item che.');
  var list = soldSerialList_(p.serial), qty = Math.floor(num_(l.Qty)) || 1, seen = {}, sm = serialMap_();
  must_(list.length <= qty, 'Aa line ma ' + qty + ' piece che, tame ' + list.length + ' serial lakhya.');
  list.forEach(function (u) {
    must_(u.length >= 3 && u.length <= 40, 'Serial 3 thi 40 akshar nu hovu joie: ' + u);
    must_(!seen[u], 'Same serial 2 var lakhyu: ' + u); seen[u] = 1;
    must_(!sm[u], 'Aa serial stock ma pehla thi chhe: ' + u);
  });
  lines.forEach(function (x) {
    if (x.LineID === l.LineID || str_(x.OrderID).indexOf('X-') === 0 || !str_(x.MfrSerial)) return;
    soldSerialList_(x.MfrSerial).forEach(function (u) { must_(!seen[u], 'Aa serial biji bill line (' + x.OrderID + ') ma pehla thi chhe: ' + u); });
  });
  var old = str_(l.MfrSerial);
  l.MfrSerial = list.join(', ');
  save_('SALES_ITEMS', l);
  o.UpdatedAt = now_(); save_('SALES_ORDERS', o);
  audit_(ctx, 'ORDER_SOLD_SERIAL', 'ORDER', o.OrderID, (prod.Name || l.ProductID) + ' ' + (old || '-') + ' -> ' + (l.MfrSerial || '-'));
  return { orderId: o.OrderID, lineId: l.LineID, serial: l.MfrSerial };
}
// open sold lines of a Quantity-only product that still have no serial (Purchase screen offers to fill them)
function Ord_soldLines_(ctx, p) {
  var pid = str_(p.productId), orders = idx_('SALES_ORDERS', 'OrderID'), cust = idx_('CUSTOMERS', 'CustomerID'), out = [];
  var prod = productById_(pid) || {};
  if (prod.TrackingType !== 'QTY') return [];
  all_('SALES_ITEMS').forEach(function (l) {
    if (l.ProductID !== pid || str_(l.OrderID).indexOf('X-') === 0 || str_(l.ItemID)) return;
    var o = orders[l.OrderID]; if (!o || o.Status === 'Cancelled' || o.Status === 'Deleted') return;
    var have = soldSerialList_(l.MfrSerial).length, qty = Math.floor(num_(l.Qty)) || 1;
    if (have >= qty) return;
    out.push({ orderId: o.OrderID, lineId: l.LineID, qty: qty, have: have, serial: str_(l.MfrSerial), date: o.OrderDate, status: o.Status, customer: (cust[o.CustomerID] || {}).Name || '' });
  });
  return out.slice(-20);
}

/* change only the "Pay: Cash/UPI/Baki" part of the bill note (no stock, price, customer or line is touched) */
function Ord_pay_(ctx, p) {
  var o = idx_('SALES_ORDERS', 'OrderID')[str_(p.orderId)];
  must_(o, 'Order not found.');
  must_(o.Status !== 'Deleted', 'Deleted bill ma payment badli shakay nahi.');
  var pay = str_(p.pay);
  must_(pay === 'Cash' || pay === 'UPI' || pay === 'Baki', 'Payment Cash / UPI / Baki ma thi pasand karo.');
  var note = str_(o.Note), parts = note ? note.split(' · ') : [], done = false;
  parts = parts.map(function (x) { if (/^\s*Pay:/i.test(x)) { done = true; return 'Pay: ' + pay; } return x; });
  parts = parts.map(function (x) { var m = x.match(/^\s*BAKI\s+([\d.]+)\s*$/); return m ? 'Pehla baki ' + m[1] + ' (' + today_() + ' e ' + pay + ')' : x; });   // part-paid bill: payment changed later -> old BAKI kept as text, no longer counted as udhar
  if (!done) parts.push('Pay: ' + pay);
  o.Note = parts.join(' · ').slice(0, 200); o.UpdatedAt = now_();
  save_('SALES_ORDERS', o);
  return { orderId: o.OrderID, note: o.Note };
}

/* change the date of a saved bill (owner / accounts). Only OrderDate changes; the old date stays in the audit log. Stock, prices, serials and payment are not touched. */
function Ord_date_(ctx, p) {
  var o = idx_('SALES_ORDERS', 'OrderID')[str_(p.orderId)], d = str_(p.date), t = today_();
  must_(o, 'Order not found.');
  must_(o.Status !== 'Deleted' && o.Status !== 'Cancelled', 'Cancel ke Delete thayela bill ni date badli shakay nahi.');
  must_(validDate_(d), 'Bill ni date barabar nathi.');
  must_(d <= t, 'Aagal ni (future) date na chale.');
  var old = String(o.OrderDate || '').slice(0, 10);
  if (d === old) return { orderId: o.OrderID, date: d, same: true };
  must_(d >= Utilities.formatDate(new Date(Date.now() - 90 * 864e5), tz_(), 'yyyy-MM-dd'), '90 divas thi juni date na chale.');
  o.OrderDate = d; o.UpdatedAt = now_();
  save_('SALES_ORDERS', o);
  audit_(ctx, 'ORDER_DATE_CHANGED', 'ORDER', o.OrderID, old + ' -> ' + d);
  return { orderId: o.OrderID, date: d };
}
