/**
 * Biz.gs - Phase 1 of the business upgrade: stock ageing, owner daily summary, business error check.
 * Read-only. Nothing here changes a record. Cost values are produced only for ADMIN.
 */
function bizDays_(d) { var t = Date.parse(String(d).slice(0, 10) + 'T00:00:00+05:30'); return t ? Math.floor((Date.now() - t) / 86400000) : 9999; }

// ---- stock ageing: how long the stock we hold has been sitting (30 / 60 / 90 days) ----
function Rep_ageing_(ctx, p) {
  var admin = ctx.role === 'ADMIN', sm = stockMap_(), lastIn = {}, B = ['0-30', '31-60', '61-90', '90+'];
  tail_('STOCK_MOVEMENTS', 15000).forEach(function (m) { if (IN_TYPES[m.Type] && m.Type !== 'ADJUST_PLUS') { var d = String(m.DateTime).slice(0, 10); if (!lastIn[m.ProductID] || d > lastIn[m.ProductID]) lastIn[m.ProductID] = d; } });
  var ser = {};
  all_('SERIAL_REGISTER').forEach(function (it) { if (it.Status === 'Available') (ser[it.ProductID] = ser[it.ProductID] || []).push(it); });
  var rows = [], tot = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 }, val = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
  function bk(d) { return d <= 30 ? '0-30' : d <= 60 ? '31-60' : d <= 90 ? '61-90' : '90+'; }
  products_().forEach(function (x) {
    if (x.Active !== 'YES') return;
    var av = stockOut_(sm[x.ProductID]).available; if (av <= 0) return;
    var r = { productId: x.ProductID, name: x.Name, category: x.Category, qty: av, b: { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 }, oldest: 0 }, left = av, items = ser[x.ProductID] || [];
    items.forEach(function (it) { if (left <= 0) return; var d = bizDays_(it.CreatedAt); r.b[bk(d)]++; r.oldest = Math.max(r.oldest, d); left--; });
    if (left > 0) { var d2 = lastIn[x.ProductID] ? bizDays_(lastIn[x.ProductID]) : 9999; r.b[bk(d2)] += left; r.oldest = Math.max(r.oldest, d2 === 9999 ? 0 : d2); r.unknown = d2 === 9999; }
    B.forEach(function (k) { tot[k] += r.b[k]; if (admin) val[k] += r.b[k] * num_(x.CostPrice); });
    if (admin) r.value90 = r.b['90+'] * num_(x.CostPrice);
    rows.push(r);
  });
  rows.sort(function (a, b) { return (b.b['90+'] - a.b['90+']) || (b.b['61-90'] - a.b['61-90']) || (b.oldest - a.oldest); });
  var out = { totals: tot, rows: rows.slice(0, 300) };
  if (admin) { B.forEach(function (k) { val[k] = Math.round(val[k]); }); out.value = val; }
  return out;
}

// ---- business error detection: only things that need an action ----
function Rep_checks_(ctx, p) {
  var sm = stockMap_(), L = [], prods = products_().filter(function (x) { return x.Active === 'YES'; });
  function add(key, sev, title, hint, rows, go) { if (rows.length) L.push({ key: key, sev: sev, title: title, hint: hint, count: rows.length, rows: rows.slice(0, 25), go: go || '' }); }
  var minus = [], noCost = [], noSell = [], below = [];
  prods.forEach(function (x) {
    var s = stockOut_(sm[x.ProductID]), name = x.Name;
    if (s.physical < 0 || s.available < 0) minus.push(name + ' (' + s.available + ')');
    if (s.physical > 0 && !(num_(x.CostPrice) > 0)) noCost.push(name);
    if (s.physical > 0 && !(num_(x.SellPrice) > 0)) noSell.push(name);
    if (num_(x.CostPrice) > 0 && num_(x.SellPrice) > 0 && num_(x.SellPrice) < num_(x.CostPrice)) below.push(name + ' (sell ' + x.SellPrice + ' < cost ' + x.CostPrice + ')');
  });
  add('minus', 'high', 'Stock is below zero', 'Recount these products and fix the stock.', minus, 'stock');
  add('below', 'high', 'Selling price is lower than purchase price', 'You will lose money on these.', below, 'products');
  add('nocost', 'mid', 'In stock but purchase price missing', 'Profit cannot be calculated.', noCost, 'products');
  add('nosell', 'mid', 'In stock but selling price is 0', 'Quotations and bills will show 0.', noSell, 'products');
  var today = today_(), old = [], zero = [];
  all_('SALES_ORDERS').forEach(function (o) {
    if (o.Status === 'Pending' || o.Status === 'Reserved' || o.Status === 'Processing' || o.Status === 'Ready') { var d = bizDays_(o.OrderDate); if (d >= 3) old.push(o.OrderID + ' · ' + o.OrderDate + ' · ' + o.Status); }
    if (o.Status === 'Delivered' && !(o.Total > 0)) zero.push(o.OrderID + ' · ' + o.OrderDate);
  });
  add('oldord', 'mid', 'Sales orders open for 3+ days', 'Deliver or cancel them so stock stays correct.', old, 'sales');
  add('zeroord', 'mid', 'Delivered sale with total 0', 'Price was not entered.', zero, 'sales');
  var costOf = {}; prods.forEach(function (x) { costOf[x.ProductID] = num_(x.CostPrice); });
  var dOrd = {}; all_('SALES_ORDERS').forEach(function (o) { if (o.Status === 'Delivered' && bizDays_(o.OrderDate) <= 30) dOrd[o.OrderID] = o; });
  var loss = []; all_('SALES_ITEMS').forEach(function (l) { var o = dOrd[l.OrderID], c = costOf[l.ProductID]; if (o && c > 0 && l.UnitPrice > 0 && l.UnitPrice < c) loss.push(o.OrderID + ' · ' + o.OrderDate + ' · ' + ((productById_(l.ProductID) || {}).Name || l.ProductID) + ' (sold ' + l.UnitPrice + ', cost ' + c + ')'); });
  add('loss', 'high', 'Sold below purchase price (last 30 days)', 'Check the price entered on these sales.', loss, 'sales');
  var pend = [];
  all_('PURCHASES').forEach(function (h) { if (h.Status && h.Status !== 'Received' && h.Status !== 'Cancelled' && bizDays_(h.PurchaseDate) >= 3) pend.push(h.PurchaseID + ' · ' + h.Vendor + ' · ' + h.PurchaseDate + ' · ' + h.Status); });
  add('pendpur', 'mid', 'Purchase bills not received yet (3+ days)', 'Receive the goods or cancel the bill.', pend, 'purchase');
  var seen = {}, dup = [];
  all_('SERIAL_REGISTER').forEach(function (it) { var s = String(it.MfrSerial || '').trim().toUpperCase(); if (!s) return; if (seen[s] && dup.indexOf(s) < 0) dup.push(s); seen[s] = 1; });
  add('dupser', 'high', 'Same serial number used twice', 'One of them is a mistake.', dup, 'stock');
  var fu = [];
  all_('QUOTES').forEach(function (q) { if ((q.Status === 'Follow-up Required' || q.Status === 'Sent') && q.FollowDate && q.FollowDate <= today) fu.push(q.QuoteID + ' · ' + q.CustName + ' · due ' + q.FollowDate); });
  add('qfollow', 'low', 'Quotation follow-ups due', 'Call the customer.', fu, 'quotes');
  var hi = 0; L.forEach(function (x) { if (x.sev === 'high') hi += x.count; });
  return { checks: L, total: L.reduce(function (a, x) { return a + x.count; }, 0), high: hi };
}

// ---- owner daily summary (admin) ----
function Rep_daily_(ctx, p) {
  var d = str_(p.date) || today_(), orders = all_('SALES_ORDERS'), items = all_('SALES_ITEMS'), cost = {}, ok = {}, sales = 0, n = 0, profit = 0, open = 0;
  all_('PRODUCT_MASTER').forEach(function (x) { cost[x.ProductID] = num_(x.CostPrice); });
  var qty = {};
  orders.forEach(function (o) {
    if (o.Status === 'Delivered' && o.OrderDate === d) { ok[o.OrderID] = 1; sales += o.Total; n++; }
    if (o.Status === 'Pending' || o.Status === 'Reserved' || o.Status === 'Processing' || o.Status === 'Ready') open++;
  });
  items.forEach(function (l) { if (!ok[l.OrderID]) return; var c = cost[l.ProductID] || 0; if (l.UnitPrice > 0 && c > 0) profit += (l.UnitPrice - c) * l.Qty; qty[l.ProductID] = (qty[l.ProductID] || 0) + l.Qty; });
  var top = Object.keys(qty).map(function (k) { return { name: (productById_(k) || {}).Name || k, qty: qty[k] }; }).sort(function (a, b) { return b.qty - a.qty; }).slice(0, 5);
  var pur = 0, pn = 0, pitems = {};
  all_('PURCHASE_ITEMS').forEach(function (l) { (pitems[l.PurchaseID] = pitems[l.PurchaseID] || []).push(l); });
  all_('PURCHASES').forEach(function (h) { if (h.PurchaseDate === d) { pn++; (pitems[h.PurchaseID] || []).forEach(function (l) { pur += l.QtyReceived * l.PurchasePrice; }); } });
  var qn = 0, qv = 0, qw = 0;
  all_('QUOTES').forEach(function (q) { if (String(q.QDate).slice(0, 10) === d) { qn++; qv += q.Total; } if (q.Status === 'Converted' && String(q.ConvertedAt).slice(0, 10) === d) qw++; });
  var chk = Rep_checks_(ctx, {}), low = lowStockRows_().length, month = dashTarget_();
  return { date: d, sales: Math.round(sales), orders: n, profit: Math.round(profit), purchase: Math.round(pur), purchaseBills: pn, quotes: qn, quoteValue: Math.round(qv), converted: qw, openOrders: open, lowStock: low, issues: chk.total, high: chk.high, top: top, month: month };
}

// ---- vendor purchase price comparison (admin) ----
function Rep_vendors_(ctx, p) {
  var hd = {}; all_('PURCHASES').forEach(function (h) { if (h.Status !== 'Cancelled') hd[h.PurchaseID] = h; });
  var by = {};
  all_('PURCHASE_ITEMS').forEach(function (l) {
    var h = hd[l.PurchaseID]; if (!h || !(l.QtyReceived > 0) || !(l.PurchasePrice > 0)) return;
    var v = str_(h.Vendor).trim() || '(no vendor)', pr = by[l.ProductID] = by[l.ProductID] || {};
    var r = pr[v] = pr[v] || { vendor: v, n: 0, last: 0, lastDate: '', min: 0, max: 0, qty: 0, amt: 0 };
    r.n++; r.qty += l.QtyReceived; r.amt += l.QtyReceived * l.PurchasePrice;
    if (!r.min || l.PurchasePrice < r.min) r.min = l.PurchasePrice; if (l.PurchasePrice > r.max) r.max = l.PurchasePrice;
    if (h.PurchaseDate >= r.lastDate) { r.lastDate = h.PurchaseDate; r.last = l.PurchasePrice; }
  });
  var rows = Object.keys(by).map(function (pid) {
    var pr = (productById_(pid) || {}), vs = Object.keys(by[pid]).map(function (k) { var r = by[pid][k]; r.avg = Math.round(r.amt / r.qty * 100) / 100; delete r.amt; return r; });
    vs.sort(function (a, b) { return a.last - b.last; });
    var best = vs[0], worst = vs[vs.length - 1], newest = vs.slice().sort(function (a, b) { return a.lastDate < b.lastDate ? 1 : -1; })[0];
    return { productId: pid, name: pr.Name || pid, category: pr.Category || '', vendors: vs, best: best.vendor, bestPrice: best.last, newestVendor: newest.vendor, newestPrice: newest.last, saving: vs.length > 1 ? worst.last - best.last : 0, payMore: newest.last > best.last ? newest.last - best.last : 0 };
  });
  rows.sort(function (a, b) { return (b.vendors.length > 1) - (a.vendors.length > 1) || b.payMore - a.payMore || (a.name < b.name ? -1 : 1); });
  return { rows: rows.slice(0, 400), multi: rows.filter(function (r) { return r.vendors.length > 1; }).length };
}
