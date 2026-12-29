/** Reports.gs - dashboard and reports. Money values are produced ONLY for ADMIN routes. */

function ym_(d) { return String(d).slice(0, 7); }
function lastMonths_(n) {
  var out = [], d = new Date();
  for (var i = n - 1; i >= 0; i--) {
    var x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push(Utilities.formatDate(x, tz_(), 'yyyy-MM'));
  }
  return out;
}
function monthLabel_(k) { return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(k.slice(5, 7)) - 1]; }
function periodRange_(period) {
  var t = today_(), y = t.slice(0, 4), m = t.slice(0, 7);
  if (period === 'all') return ['0000-00-00', '9999-99-99'];
  if (period === 'year') return [y + '-01-01', y + '-12-31'];
  if (period === 'lastmonth') { var d = new Date(Number(y), Number(t.slice(5, 7)) - 2, 1); var k = Utilities.formatDate(d, tz_(), 'yyyy-MM'); return [k + '-01', k + '-31']; }
  return [m + '-01', m + '-31'];
}
function lowStockRows_(limit) {
  var sm = stockMap_(), out = [];
  products_().forEach(function (x) {
    if (x.Active !== 'YES' || !(x.ReorderLevel > 0)) return;
    var av = num_(sm[x.ProductID] && sm[x.ProductID].Available);
    if (av <= x.ReorderLevel) out.push({ productId: x.ProductID, name: x.Name, category: x.Category, current: av, reorder: x.ReorderLevel });
  });
  out.sort(function (a, b) { return (a.current / a.reorder) - (b.current / b.reorder); });
  return limit ? out.slice(0, limit) : out;
}
var IN_TYPES = { PURCHASE_IN: 1, OPENING_IN: 1, RETURN_IN: 1, ADJUST_PLUS: 1 };
var OUT_TYPES = { DELIVER: 1, BUILD_SOLD: 1, WRITE_OFF: 1, ADJUST_MINUS: 1 };

function Rep_dashboard_(ctx, p) {
  var admin = ctx.role === 'ADMIN', period = ['month', 'lastmonth', 'year', 'all'].indexOf(p.period) >= 0 ? p.period : 'month';
  var ck = 'DASH_' + (admin ? 'A' : 'S') + '_' + period;
  var c = CacheService.getScriptCache().get(ck);
  if (c) { var cj = JSON.parse(c); cj.followups = Q_followups_(ctx, 6); return cj; }
  var rng = periodRange_(period), prods = products_(), sm = stockMap_();
  var active = prods.filter(function (x) { return x.Active === 'YES'; });
  var tot = { physical: 0, available: 0, reserved: 0 }, serialUnits = 0, qtyUnits = 0, byCat = {};
  active.forEach(function (x) {
    var s = stockOut_(sm[x.ProductID]);
    tot.physical += s.physical; tot.available += s.available; tot.reserved += s.reserved;
    if (x.TrackingType === 'QTY') qtyUnits += s.physical; else serialUnits += s.physical;
    byCat[x.Category] = (byCat[x.Category] || 0) + s.physical;
  });
  var orders = all_('SALES_ORDERS'), inP = function (d) { return d >= rng[0] && d <= rng[1]; };
  var cnt = { total: 0, pending: 0, delivered: 0 }, sales = 0;
  orders.forEach(function (o) {
    if (o.Status === 'Pending' || HOLDING[o.Status]) cnt.pending++;
    if (!inP(o.OrderDate)) return;
    cnt.total++;
    if (o.Status === 'Delivered') cnt.delivered++; if (SOLD_ST_[o.Status]) sales += o.Total;
  });
  var moves = tail_('STOCK_MOVEMENTS', 4000), months = lastMonths_(6), mv = {};
  months.forEach(function (k) { mv[k] = { in: 0, out: 0 }; });
  moves.forEach(function (m) { var k = ym_(m.DateTime); if (!mv[k]) return; if (IN_TYPES[m.Type]) mv[k].in += m.Qty; else if (OUT_TYPES[m.Type]) mv[k].out += m.Qty; });
  var cats = Object.keys(byCat).map(function (k) { return { name: k, value: byCat[k] }; }).filter(function (x) { return x.value > 0; }).sort(function (a, b) { return b.value - a.value; });
  var j = ordersJoin_();
  var recentOrders = orders.slice(-6).reverse().map(function (o) {
    var r = { orderId: o.OrderID, customer: (j.cust[o.CustomerID] || {}).Name || '', status: o.Status, date: o.OrderDate };
    if (admin) r.total = o.Total;
    return r;
  });
  var recentAct = moves.slice(-8).reverse().map(moveOut_);
  var out = {
    role: ctx.role, period: period,
    cards: { products: active.length, stockUnits: tot.physical, available: tot.available, reserved: tot.reserved, low: lowStockRows_().length, orders: cnt.total, pending: cnt.pending, delivered: cnt.delivered, serialised: serialUnits, qtyBased: qtyUnits },
    categories: cats, movement: months.map(function (k) { return { label: monthLabel_(k), in: mv[k].in, out: mv[k].out }; }),
    lowStock: lowStockRows_(5), recentOrders: recentOrders, recentActivity: recentAct
  };
  if (admin) {
    var by = {};
    all_('PURCHASE_ITEMS').forEach(function (l) { (by[l.PurchaseID] = by[l.PurchaseID] || []).push(l); });
    var purch = 0, pm = {}, sm2 = {}, hdrs = all_('PURCHASES');
    months.forEach(function (k) { pm[k] = 0; sm2[k] = 0; });
    var amountOf = function (id) { var a = 0; (by[id] || []).forEach(function (l) { a += l.QtyReceived * l.PurchasePrice; }); return a; };
    hdrs.forEach(function (h) { if (PUR_GONE_(h)) return; var a = amountOf(h.PurchaseID); if (inP(h.PurchaseDate)) purch += a; var k = ym_(h.PurchaseDate); if (pm[k] !== undefined) pm[k] += a; });
    orders.forEach(function (o) { var k = ym_(o.OrderDate); if (SOLD_ST_[o.Status] && sm2[k] !== undefined) sm2[k] += o.Total; });
    out.cards.totalPurchase = purch; out.cards.totalSales = sales;
    var sv = 0, nc = 0;
    all_('PRODUCT_MASTER').forEach(function (x) {
      if (x.Active !== 'YES') return;
      var ph = stockOut_(sm[x.ProductID]).physical;
      if (ph <= 0) return;
      if (num_(x.CostPrice) > 0) sv += ph * num_(x.CostPrice); else nc++;
    });
    out.cards.stockValue = Math.round(sv); out.cards.noCost = nc;
    out.trend = months.map(function (k) { return { label: monthLabel_(k), sales: sm2[k], purchase: pm[k] }; });
    out.recentPurchases = hdrs.slice(-5).reverse().map(function (h) { return { purchaseId: h.PurchaseID, vendor: h.Vendor, billNo: h.BillNo, date: h.PurchaseDate, status: h.Status, amount: amountOf(h.PurchaseID) }; });
  }
  out.alerts = dashAlerts_(admin, sm);
  var bs = dashBest_(admin, rng);
  out.best = bs;
  if (admin) { out.today = dashToday_(); out.target = dashTarget_(); }
  out.recentAct2 = recentActs_(8);
  out.followups = Q_followups_(ctx, 6);   // per-user, so it is re-read on every load (never taken from the shared cache)
  try { CacheService.getScriptCache().put(ck, JSON.stringify(out), 45); } catch (e) {}
  return out;
}

var SALES_TARGET = 1500000;
// 29 Dec: sales = billed orders (Reserved/Processing/Ready/Delivered); deleted/cancelled purchases are not counted
var SOLD_ST_ = { Delivered: 1, Reserved: 1, Processing: 1, Ready: 1 };
function PUR_GONE_(h) { return /delet|cancel/i.test(String(h.Status || '')); }
function dayStr_(offsetDays) { return Utilities.formatDate(new Date(Date.now() + offsetDays * 86400000), tz_(), 'yyyy-MM-dd'); }
// money for one calendar day: delivered-order sales, profit on priced lines, purchases received
function dashDay_(d, ctxData) {
  var sales = 0, profit = 0, orders = 0, purch = 0;
  var ok = {};
  ctxData.orders.forEach(function (o) { if (SOLD_ST_[o.Status] && o.OrderDate === d) { ok[o.OrderID] = 1; sales += o.Total; orders++; } });
  ctxData.items.forEach(function (l) {
    if (!ok[l.OrderID]) return;
    var c = ctxData.cost[l.ProductID] || 0;
    if (l.UnitPrice > 0 && c > 0) profit += (l.UnitPrice - c) * l.Qty;
  });
  ctxData.pur.forEach(function (h) { if (!PUR_GONE_(h) && h.PurchaseDate === d) (ctxData.pitems[h.PurchaseID] || []).forEach(function (l) { purch += l.QtyReceived * l.PurchasePrice; }); });
  return { sales: Math.round(sales), profit: Math.round(profit), purchase: Math.round(purch), orders: orders };
}
function dashData_() {
  var cost = {}, pitems = {};
  all_('PRODUCT_MASTER').forEach(function (x) { cost[x.ProductID] = num_(x.CostPrice); });
  all_('PURCHASE_ITEMS').forEach(function (l) { (pitems[l.PurchaseID] = pitems[l.PurchaseID] || []).push(l); });
  return { orders: all_('SALES_ORDERS'), items: all_('SALES_ITEMS'), pur: all_('PURCHASES'), pitems: pitems, cost: cost };
}
function pctChg_(a, b) { return b > 0 ? Math.round((a - b) / b * 100) : (a > 0 ? 100 : 0); }
function dashToday_() {
  var dd = dashData_(), t = dashDay_(dayStr_(0), dd), y = dashDay_(dayStr_(-1), dd);
  return { today: t, yesterday: y, growth: { sales: pctChg_(t.sales, y.sales), profit: pctChg_(t.profit, y.profit), purchase: pctChg_(t.purchase, y.purchase) } };
}
function dashTarget_() {
  var now = new Date(), ym = today_().slice(0, 7), dd = dashData_(), ok = {}, achieved = 0, profit = 0;
  dd.orders.forEach(function (o) { if (o.Status === 'Delivered' && String(o.OrderDate).slice(0, 7) === ym) { ok[o.OrderID] = 1; achieved += o.Total; } });
  dd.items.forEach(function (l) { if (ok[l.OrderID]) { var c = dd.cost[l.ProductID] || 0; if (l.UnitPrice > 0 && c > 0) profit += (l.UnitPrice - c) * l.Qty; } });
  var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)), dim = new Date(y, m, 0).getDate(), day = Number(today_().slice(8, 10)), left = Math.max(1, dim - day + 1);
  var rem = Math.max(0, SALES_TARGET - achieved);
  return { target: SALES_TARGET, achieved: Math.round(achieved), remaining: Math.round(rem), pct: Math.min(100, Math.round(achieved / SALES_TARGET * 100)), perDay: Math.round(rem / left), daysLeft: left, profit: Math.round(profit) };
}
// stock alerts. Lists carry no prices. "Without purchase price" is admin only.
function dashAlerts_(admin, sm) {
  var prods = products_().filter(function (x) { return x.Active === 'YES'; }), now = Date.now(), lastOut = {};
  tail_('STOCK_MOVEMENTS', 4000).forEach(function (m) {
    if (!OUT_TYPES[m.Type] || m.Type === 'WRITE_OFF') return;
    var t = Date.parse(String(m.DateTime).replace(' ', 'T') + '+05:30'); if (t && (!lastOut[m.ProductID] || t > lastOut[m.ProductID])) lastOut[m.ProductID] = t;
  });
  var L = { out: [], low: [], noCost: [], dead: [], slow: [] };
  prods.forEach(function (x) {
    var s = stockOut_(sm[x.ProductID]), row = { productId: x.ProductID, name: x.Name, category: x.Category, brand: x.Brand, model: x.Model, available: s.available, physical: s.physical };
    if (s.available <= 0) L.out.push(row);
    if (x.ReorderLevel > 0 && s.available <= x.ReorderLevel) L.low.push(Object.assign({ reorder: x.ReorderLevel }, row));
    if (admin && s.physical > 0 && !(num_(x.CostPrice) > 0)) L.noCost.push(row);
    if (s.physical > 0) {
      var lo = lastOut[x.ProductID], days = lo ? (now - lo) / 86400000 : 9999;
      if (days > 90) L.dead.push(row); else if (days > 30) L.slow.push(row);
    }
  });
  var out = { counts: {}, lists: {} };
  Object.keys(L).forEach(function (k) { out.counts[k] = L[k].length; out.lists[k] = L[k].slice(0, 60); });
  return out;
}
// best sellers (delivered orders in the period). profit + purchased only for admin.
function dashBest_(admin, rng) {
  var dd = dashData_(), ok = {}, by = {}, pur = {};
  dd.orders.forEach(function (o) { if (o.Status === 'Delivered' && o.OrderDate >= rng[0] && o.OrderDate <= rng[1]) ok[o.OrderID] = 1; });
  dd.items.forEach(function (l) {
    if (!ok[l.OrderID]) return;
    var r = by[l.ProductID] = by[l.ProductID] || { qty: 0, profit: 0 };
    r.qty += l.Qty; var c = dd.cost[l.ProductID] || 0; if (l.UnitPrice > 0 && c > 0) r.profit += (l.UnitPrice - c) * l.Qty;
  });
  var pm = {}; products_().forEach(function (x) { pm[x.ProductID] = x; });
  var mk = function (id, extra) { var x = pm[id] || {}; return Object.assign({ productId: id, name: x.Name || id, model: x.Model || '', brand: x.Brand || '' }, extra); };
  var ids = Object.keys(by);
  var out = { top: ids.sort(function (a, b) { return by[b].qty - by[a].qty; }).slice(0, 10).map(function (id) { return mk(id, { qty: by[id].qty, profit: admin ? Math.round(by[id].profit) : undefined }); }) };
  if (admin) {
    out.profit = Object.keys(by).filter(function (id) { return by[id].profit > 0; }).sort(function (a, b) { return by[b].profit - by[a].profit; }).slice(0, 10).map(function (id) { return mk(id, { qty: by[id].qty, profit: Math.round(by[id].profit) }); });
    dd.pur.forEach(function (h) { if (h.PurchaseDate >= rng[0] && h.PurchaseDate <= rng[1]) (dd.pitems[h.PurchaseID] || []).forEach(function (l) { pur[l.ProductID] = (pur[l.ProductID] || 0) + l.QtyReceived; }); });
    out.purchased = Object.keys(pur).filter(function (id) { return pur[id] > 0; }).sort(function (a, b) { return pur[b] - pur[a]; }).slice(0, 10).map(function (id) { return mk(id, { qty: pur[id] }); });
  }
  return out;
}
// latest activity with date, time and staff (from the audit log)
function recentActs_(n) {
  return tail_('AUDIT_LOG', n).reverse().map(function (a) { return { dt: a.DateTime, who: a.UserName, action: a.Action, entity: a.Entity, id: a.EntityID }; });
}

function Rep_sales_(ctx, p) {
  var from = str_(p.from) || periodRange_('month')[0], to = str_(p.to) || periodRange_('month')[1];
  var ords = all_('SALES_ORDERS').filter(function (o) { return o.Status === 'Delivered' && o.OrderDate >= from && o.OrderDate <= to; }), ok = {};
  ords.forEach(function (o) { ok[o.OrderID] = o; });
  var byP = {}, total = 0, qty = 0;
  all_('SALES_ITEMS').forEach(function (l) {
    if (!ok[l.OrderID]) return;
    var r = byP[l.ProductID] = byP[l.ProductID] || { productId: l.ProductID, name: (productById_(l.ProductID) || {}).Name || l.ProductID, qty: 0, amount: 0 };
    r.qty += l.Qty; r.amount += l.Qty * l.UnitPrice; total += l.Qty * l.UnitPrice; qty += l.Qty;
  });
  return { from: from, to: to, orders: ords.length, qty: qty, amount: total, rows: Object.keys(byP).map(function (k) { return byP[k]; }).sort(function (a, b) { return b.amount - a.amount; }) };
}
function Rep_purchase_(ctx, p) {
  var from = str_(p.from) || periodRange_('month')[0], to = str_(p.to) || periodRange_('month')[1];
  var h = {};
  all_('PURCHASES').forEach(function (x) { if (x.PurchaseDate >= from && x.PurchaseDate <= to) h[x.PurchaseID] = x; });
  var rows = [], total = 0;
  all_('PURCHASE_ITEMS').forEach(function (l) {
    var x = h[l.PurchaseID]; if (!x || l.QtyReceived <= 0) return;
    var amt = l.QtyReceived * l.PurchasePrice; total += amt;
    rows.push({ purchaseId: x.PurchaseID, date: x.PurchaseDate, vendor: x.Vendor, billNo: x.BillNo, product: (productById_(l.ProductID) || {}).Name || l.ProductID, qty: l.QtyReceived, price: l.PurchasePrice, amount: amt });
  });
  rows.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  return { from: from, to: to, amount: total, rows: rows };
}
function Rep_stock_(ctx, p) {
  var sm = stockMap_(), by = {};
  products_().forEach(function (x) {
    if (x.Active !== 'YES') return;
    var r = by[x.Category] = by[x.Category] || { category: x.Category, products: 0, physical: 0, available: 0, reserved: 0, returned: 0, damaged: 0 }, s = stockOut_(sm[x.ProductID]);
    r.products++; r.physical += s.physical; r.available += s.available; r.reserved += s.reserved; r.returned += s.returned; r.damaged += s.damaged;
  });
  return { rows: Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.physical - a.physical; }) };
}
function soldMap_(days) {
  var cut = Utilities.formatDate(new Date(Date.now() - days * 86400000), tz_(), 'yyyy-MM-dd'), m = {};
  tail_('STOCK_MOVEMENTS', 15000).forEach(function (x) {
    if ((x.Type === 'DELIVER' || x.Type === 'BUILD_SOLD') && x.DateTime.slice(0, 10) >= cut) m[x.ProductID] = (m[x.ProductID] || 0) + x.Qty;
  });
  return m;
}
function Rep_reorder_(ctx, p) {
  var s30 = soldMap_(30);
  return lowStockRows_().map(function (r) {
    var target = Math.max(r.reorder * 2, s30[r.productId] || 0);
    r.sold30 = s30[r.productId] || 0; r.suggested = Math.max(0, target - r.current);
    return r;
  });
}
function Rep_movement_(ctx, p) {
  var fastMin = num_(setting_('FAST_MIN_30D')) || 5, slowMax = num_(setting_('SLOW_MAX_90D')) || 2, deadDays = num_(setting_('DEAD_DAYS')) || 180;
  var d = function (n) { return Utilities.formatDate(new Date(Date.now() - n * 86400000), tz_(), 'yyyy-MM-dd'); };
  var c30 = d(30), c90 = d(90), cDead = d(deadDays);
  var info = {}, rows = tail_('STOCK_MOVEMENTS', 15000);
  var windowFrom = rows.length ? rows[0].DateTime.slice(0, 10) : today_();
  rows.forEach(function (x) {
    var r = info[x.ProductID] = info[x.ProductID] || { s30: 0, s90: 0, lastSale: '', lastMove: '' };
    var day = x.DateTime.slice(0, 10);
    if (day > r.lastMove) r.lastMove = day;
    if (x.Type === 'DELIVER' || x.Type === 'BUILD_SOLD') { if (day >= c30) r.s30 += x.Qty; if (day >= c90) r.s90 += x.Qty; if (day > r.lastSale) r.lastSale = day; }
  });
  var sm = stockMap_(), res = { fast: [], slow: [], dead: [], none: [] };
  products_().forEach(function (x) {
    if (x.Active !== 'YES') return;
    var s = stockOut_(sm[x.ProductID]), r = info[x.ProductID] || { s30: 0, s90: 0, lastSale: '', lastMove: '' };
    var row = { productId: x.ProductID, name: x.Name, category: x.Category, stock: s.physical, sold30: r.s30, sold90: r.s90, lastSale: r.lastSale, lastMove: r.lastMove };
    var old = function (days) { return x.CreatedAt.slice(0, 10) <= d(days); };
    if (r.s30 >= fastMin) res.fast.push(row);
    else if (r.s90 > 0 && r.s90 <= slowMax) res.slow.push(row);
    if (s.physical > 0) {
      if ((!r.lastSale || r.lastSale < cDead) && old(deadDays) && windowFrom <= cDead) res.dead.push(row);
      if ((!r.lastMove || r.lastMove < c90) && old(90) && windowFrom <= c90) res.none.push(row);
    }
  });
  res.fast.sort(function (a, b) { return b.sold30 - a.sold30; });
  res.slow.sort(function (a, b) { return a.sold90 - b.sold90; });
  res.rules = { fastMin: fastMin, slowMax: slowMax, deadDays: deadDays, historyFrom: windowFrom };
  return res;
}
