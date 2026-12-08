/**
 * Quote.gs - Quotation module. Reuses PRODUCT_MASTER, STOCK, CUSTOMERS and SALES_ORDERS.
 * Purchase (cost) price and profit are produced ONLY for ADMIN. A quotation keeps a price snapshot
 * (QUOTE_ITEMS) so later product price changes never alter an old quotation.
 * A quotation never touches stock. "Convert" creates a normal PENDING order (no reservation).
 */
var Q_STATUSES = ['Draft', 'Sent', 'Follow-up Required', 'Approved', 'Rejected', 'Expired', 'Converted'];
var Q_OPEN = { 'Draft': 1, 'Sent': 1, 'Follow-up Required': 1 };
var Q_DEF = {
  QUOTE_SHOP_ADDR: 'C-5, Near Business Fair, Laxmi Nagar Society, Katargam, Surat, Gujarat 395004',
  QUOTE_PHONE: '8160088439', QUOTE_GSTIN: '', QUOTE_STATE: '24', QUOTE_GST_RATE: '18', QUOTE_MAX_DISC_PCT: '5', QUOTE_VALID_DAYS: '7',
  QUOTE_TERMS: '1. Quotation prices are valid for 2 days only.\n2. Product price and availability are subject to stock and market price changes.\n3. Warranty as per product / manufacturer warranty terms.\n4. Payment: 100% Advance / As Agreed.',
  QUOTE_BANK: ''
};
function qset_(k) { var v = setting_(k); return v === '' && Q_DEF[k] !== undefined ? Q_DEF[k] : v; }
function r2_(n) { return Math.round(num_(n) * 100) / 100; }
function addDays_(d, n) { var t = new Date(String(d) + 'T00:00:00+05:30'); return Utilities.formatDate(new Date(t.getTime() + n * 86400000), tz_(), 'yyyy-MM-dd'); }

// ---------- calculation (server is the only source of truth) ----------
function qCalc_(lines, o) {
  var rate0 = num_(o.rate), gross = 0, ldisc = 0, base = [];
  lines.forEach(function (l) {
    var g = num_(l.qty) * num_(l.unitPrice), d = Math.min(Math.max(0, num_(l.lineDisc)), g);
    gross += g; ldisc += d; base.push(g - d);
  });
  var afterLine = gross - ldisc, bill = Math.min(Math.max(0, num_(o.billDisc)), afterLine);
  var tax = 0, cg = 0, sg = 0, ig = 0, taxable = 0, brk = {}, cost = 0;
  lines.forEach(function (l, i) {
    var t = afterLine > 0 ? base[i] - bill * base[i] / afterLine : 0, rate = o.gst ? (l.gstRate === undefined || l.gstRate === '' ? rate0 : num_(l.gstRate)) : 0;
    var tx, tb;
    if (o.incl && rate > 0) { var gt = r2_(t); tb = r2_(gt * 100 / (100 + rate)); tx = r2_(gt - tb); t = tb; }
    else tx = r2_(t * rate / 100);
    l.taxable = r2_(t); l.tax = tx; l.total = r2_(t + tx); l.gstRate = rate;
    taxable += l.taxable; tax += tx; cost += num_(l.cost) * num_(l.qty);
    var b = brk[rate] = brk[rate] || { rate: rate, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    b.taxable += l.taxable;
    if (o.intra) { b.cgst += r2_(tx / 2); b.sgst += tx - r2_(tx / 2); } else b.igst += tx;
  });
  var breakup = Object.keys(brk).map(function (k) { var b = brk[k]; return { rate: b.rate, taxable: r2_(b.taxable), cgst: r2_(b.cgst), sgst: r2_(b.sgst), igst: r2_(b.igst) }; }).filter(function (b) { return b.rate > 0; });
  breakup.forEach(function (b) { cg += b.cgst; sg += b.sgst; ig += b.igst; });
  var exact = taxable + tax, total = Math.round(exact);
  return { gross: r2_(gross), lineDisc: r2_(ldisc), billDisc: r2_(bill), discount: r2_(ldisc + bill), taxable: r2_(taxable), tax: r2_(tax), cgst: r2_(cg), sgst: r2_(sg), igst: r2_(ig), roundOff: r2_(total - exact), total: total, cost: r2_(cost), breakup: breakup };
}
function qIntra_(gstNo, taxType) {
  if (taxType === 'IGST') return false;
  if (taxType === 'CGST_SGST') return true;
  var g = str_(gstNo); if (/^\d{2}/.test(g)) return g.slice(0, 2) === qset_('QUOTE_STATE');
  return true;
}

// ---------- helpers ----------
function qLog_(ctx, id, event, detail) {
  add_('QUOTE_LOG', { LogID: nextId_('QLG'), QuoteID: id, DateTime: now_(), Who: ctx.name, Event: event, Detail: String(detail || '').slice(0, 300) });
}
function qEffStatus_(q) {
  if (Q_OPEN[q.Status] && q.ValidUntil && q.ValidUntil < today_()) { q.Status = 'Expired'; save_('QUOTES', q); }
  return q.Status;
}
function qCanSee_(ctx, q) { return ctx.role === 'ADMIN' || q.CreatedByID === ctx.uid; }
function qLines_(id) { return all_('QUOTE_ITEMS').filter(function (l) { return l.QuoteID === id; }); }
function qStock_(l, sm) {
  if (!l.ProductID) return null;
  var s = sm[l.ProductID]; return num_(s && s.Available);
}
function qLineOut_(l, admin, sm) {
  var av = qStock_(l, sm), o = {
    lineId: l.LineID, kind: l.Kind, part: l.Part, productId: l.ProductID, name: l.Name, brand: l.Brand, model: l.Model, spec: l.Spec,
    qty: l.Qty, unitPrice: l.UnitPrice, lineDisc: l.LineDisc, gstRate: l.GstRate, taxable: l.Taxable, tax: l.Tax, total: l.Total,
    stockShort: av !== null && l.Qty > av, available: av, belowMin: num_(l.Cost) > 0 && l.UnitPrice > 0 && l.UnitPrice < num_(l.Cost)
  };
  if (admin) { o.cost = l.Cost; o.profit = r2_(l.Taxable - l.Cost * l.Qty); }
  return o;
}
function qOut_(q, ctx, lines) {
  var admin = ctx.role === 'ADMIN', sm = stockMap_();
  var o = {
    id: q.QuoteID, date: q.QDate, validUntil: q.ValidUntil, status: q.Status, customerId: q.CustomerID, name: q.CustName, mobile: q.CustMobile, address: q.CustAddress,
    gstNo: q.GSTNo, gst: String(q.GstMode).indexOf('GST') === 0, incl: q.GstMode === 'GSTINC', taxType: q.TaxType, note: q.Note, terms: q.Terms, format: q.Format,
    subtotal: r2_(q.Subtotal), discount: q.Discount, billDisc: q.BillDisc, tax: q.Tax, roundOff: q.RoundOff, total: q.Total,
    discStatus: q.DiscStatus, followDate: q.FollowDate, followNote: q.FollowNote, followBy: q.FollowBy, createdBy: q.CreatedBy, createdAt: q.CreatedAt, orderId: q.OrderID, convertedAt: q.ConvertedAt
  };
  if (lines) { o.lines = lines.map(function (l) { return qLineOut_(l, admin, sm); }); o.breakup = qBreakup_(lines, q); o.anyBelowMin = o.lines.some(function (l) { return l.belowMin; }); o.anyStockShort = o.lines.some(function (l) { return l.stockShort; }); }
  if (admin) { o.cost = q.Cost; o.profit = q.Profit; o.margin = q.Subtotal - q.Discount > 0 ? r2_(q.Profit / (q.Subtotal - q.Discount) * 100) : 0; }
  return o;
}
function qBreakup_(lines, q) {
  var intra = q.TaxType !== 'IGST', brk = {};
  if (String(q.GstMode).indexOf('GST') !== 0) return [];
  lines.forEach(function (l) {
    var b = brk[l.GstRate] = brk[l.GstRate] || { rate: l.GstRate, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    b.taxable += l.Taxable; if (intra) { b.cgst += r2_(l.Tax / 2); b.sgst += l.Tax - r2_(l.Tax / 2); } else b.igst += l.Tax;
  });
  return Object.keys(brk).map(function (k) { var b = brk[k]; return { rate: b.rate, taxable: r2_(b.taxable), cgst: r2_(b.cgst), sgst: r2_(b.sgst), igst: r2_(b.igst) }; }).filter(function (b) { return b.rate > 0; });
}

// ---------- product snapshot for the picker (selling price is shown to staff; cost only to admin) ----------
function Q_prod_(ctx, p) {
  var ids = (p.ids || []).slice(0, 40), sm = stockMap_(), out = [];
  ids.forEach(function (id) {
    var x = productById_(str_(id)); if (!x || x.Active !== 'YES') return;
    var o = { productId: x.ProductID, name: x.Name, brand: x.Brand, model: x.Model, spec: x.Description, category: x.Category, tracking: x.TrackingType, sellPrice: num_(x.SellPrice), available: num_(sm[x.ProductID] && sm[x.ProductID].Available) };
    if (ctx.role === 'ADMIN') o.cost = num_(x.CostPrice);
    out.push(o);
  });
  return out;
}

// ---------- save ----------
function Q_save_(ctx, p) {
  var admin = ctx.role === 'ADMIN', q = null, id = str_(p.id), isNew = !id;
  if (!isNew) { q = idx_('QUOTES', 'QuoteID')[id]; must_(q, 'Quotation not found.'); must_(qCanSee_(ctx, q), 'Not your quotation.'); must_(q.Status !== 'Converted', 'This quotation is already converted to a sale and is locked.'); }
  var cname = str_(p.name); must_(cname.length >= 2, 'Enter customer name.');
  var mobile = str_(p.mobile) ? normMobile_(p.mobile) : ''; if (mobile) must_(validMobile_(mobile), 'Mobile number must be 10 digits.');
  var gstNo = up_(p.gstNo); if (gstNo) must_(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(gstNo), 'GST number looks wrong (15 characters).');
  var gst = !!p.gst, intra = qIntra_(gstNo, str_(p.taxType)), taxType = intra ? 'CGST_SGST' : 'IGST';
  var src = p.lines || []; must_(src.length >= 1 && src.length <= 80, 'Add 1 to 80 items.');
  var pmap = idx_('PRODUCT_MASTER', 'ProductID'), lines = [];
  src.forEach(function (l, i) {
    var n = i + 1, kind = ['Product', 'Custom', 'Service'].indexOf(l.kind) >= 0 ? l.kind : 'Custom', prod = null;
    if (kind === 'Product') { prod = pmap[str_(l.productId)]; must_(prod && prod.Active === 'YES', 'Item ' + n + ': product not found.'); }
    var name = prod ? prod.Name : str_(l.name); must_(name, 'Item ' + n + ': enter a name.');
    var qty = num_(l.qty); must_(qty > 0 && qty <= 100000, 'Item ' + n + ': enter quantity.');
    if (prod && prod.TrackingType !== 'QTY') must_(qty === Math.floor(qty), 'Item ' + n + ': quantity must be a whole number.');
    var price = num_(l.unitPrice); must_(price >= 0, 'Item ' + n + ': price cannot be negative.');
    lines.push({ Kind: kind, Part: str_(l.part).slice(0, 30), ProductID: prod ? prod.ProductID : '', Name: name.slice(0, 120), Brand: prod ? prod.Brand : str_(l.brand).slice(0, 40), Model: prod ? prod.Model : str_(l.model).slice(0, 60), Spec: str_(l.spec).slice(0, 400), qty: qty, unitPrice: price, lineDisc: num_(l.lineDisc), gstRate: l.gstRate, cost: prod ? (admin && num_(l.cost) > 0 ? num_(l.cost) : num_(prod.CostPrice)) : (admin ? num_(l.cost) : 0) });
  });
  var incl = gst && !!p.incl;
  var calc = qCalc_(lines, { gst: gst, incl: incl, intra: intra, rate: l_rate_(p), billDisc: p.billDisc });
  var grossAll = calc.gross, discPct = grossAll > 0 ? calc.discount / grossAll * 100 : 0, maxPct = num_(qset_('QUOTE_MAX_DISC_PCT'));
  var discStatus = admin || discPct <= maxPct ? 'OK' : 'Pending';
  if (q && q.DiscStatus === 'Approved' && !admin && discPct <= (num_(q.Discount) / Math.max(1, num_(q.Subtotal)) * 100) + 0.001) discStatus = 'Approved';
  var date = str_(p.date) || today_(), valid = str_(p.validUntil) || addDays_(date, num_(qset_('QUOTE_VALID_DAYS')) || 7);
  var cust = null; if (str_(p.customerId)) cust = idx_('CUSTOMERS', 'CustomerID')[str_(p.customerId)];
  var rec = {
    QDate: date, ValidUntil: valid, CustomerID: cust ? cust.CustomerID : (q ? q.CustomerID : ''), CustName: cname, CustMobile: mobile, CustAddress: str_(p.address).slice(0, 200), GSTNo: gstNo,
    GstMode: gst ? (incl ? 'GSTINC' : 'GST') : 'NOGST', TaxType: taxType, Note: str_(p.note).slice(0, 400), Terms: str_(p.terms).slice(0, 1500), Format: ['simple', 'premium', 'detailed'].indexOf(p.format) >= 0 ? p.format : 'premium',
    Subtotal: calc.gross, Discount: calc.discount, BillDisc: calc.billDisc, Tax: calc.tax, RoundOff: calc.roundOff, Total: calc.total, Cost: calc.cost,
    Profit: r2_(calc.taxable - calc.cost), DiscStatus: discStatus, UpdatedAt: now_()
  };
  if (isNew) {
    id = nextId_('QTE');
    Object.assign(rec, { QuoteID: id, Status: 'Draft', FollowDate: str_(p.followDate), FollowNote: '', FollowBy: ctx.name, CreatedBy: ctx.name, CreatedByID: ctx.uid, CreatedAt: now_(), OrderID: '', ConvertedAt: '' });
    q = add_('QUOTES', rec);
  } else {
    Object.keys(rec).forEach(function (k) { q[k] = rec[k]; });
    if (q.Status === 'Expired' && valid >= today_()) q.Status = 'Draft';
    save_('QUOTES', q);
    qLines_(id).forEach(function (l) { l.QuoteID = '~' + l.QuoteID; save_('QUOTE_ITEMS', l); });   // old snapshot lines retired (kept in sheet, hidden)
  }
  var ids = nextIds_('QTL', lines.length);
  lines.forEach(function (l, i) {
    add_('QUOTE_ITEMS', { LineID: ids[i], QuoteID: id, Kind: l.Kind, Part: l.Part, ProductID: l.ProductID, Name: l.Name, Brand: l.Brand, Model: l.Model, Spec: l.Spec, Qty: l.qty, UnitPrice: l.unitPrice, LineDisc: r2_(l.lineDisc), GstRate: l.gstRate, Cost: l.cost, Taxable: l.taxable, Tax: l.tax, Total: l.total });
  });
  qLog_(ctx, id, isNew ? 'Created' : 'Edited', cname + ' · ' + calc.total + (discStatus === 'Pending' ? ' · discount needs admin approval' : ''));
  audit_(ctx, isNew ? 'QUOTE_CREATED' : 'QUOTE_EDITED', 'QUOTE', id, cname);
  return qGet_(ctx, { id: id }, true);
}
function l_rate_(p) { var r = p.gstRate === undefined || p.gstRate === '' ? qset_('QUOTE_GST_RATE') : p.gstRate; return Math.min(100, Math.max(0, num_(r))); }

// ---------- read ----------
function Q_get_(ctx, p) { return qGet_(ctx, p, false); }
function qGet_(ctx, p, noCheck) {
  var q = idx_('QUOTES', 'QuoteID')[str_(p.id)]; must_(q, 'Quotation not found.'); must_(noCheck || qCanSee_(ctx, q), 'Not your quotation.');
  qEffStatus_(q);
  var out = qOut_(q, ctx, qLines_(q.QuoteID));
  out.log = all_('QUOTE_LOG').filter(function (x) { return x.QuoteID === q.QuoteID; }).slice(-30).reverse().map(function (x) { return { dt: x.DateTime, who: x.Who, event: x.Event, detail: x.Detail }; });
  out.shop = { name: 'C COMPUTER – The Computer House', addr: qset_('QUOTE_SHOP_ADDR'), phone: qset_('QUOTE_PHONE'), gstin: qset_('QUOTE_GSTIN'), bank: qset_('QUOTE_BANK'), terms: q.Terms || qset_('QUOTE_TERMS') };
  return out;
}
function Q_list_(ctx, p) {
  var page = Math.max(1, num_(p.page) || 1), size = 25, st = str_(p.status), qq = str_(p.q).toLowerCase();
  var rows = all_('QUOTES').filter(function (q) { return qCanSee_(ctx, q); });
  rows.forEach(qEffStatus_);
  var counts = { all: rows.length }; Q_STATUSES.forEach(function (s) { counts[s] = 0; }); rows.forEach(function (q) { counts[q.Status] = (counts[q.Status] || 0) + 1; });
  rows = rows.filter(function (q) { return (!st || q.Status === st) && (!qq || (q.QuoteID + ' ' + q.CustName + ' ' + q.CustMobile).toLowerCase().indexOf(qq) >= 0); });
  rows.sort(function (a, b) { return a.QuoteID < b.QuoteID ? 1 : -1; });
  var out = { total: rows.length, page: page, size: size, counts: counts, today: today_(), rows: rows.slice((page - 1) * size, page * size).map(function (q) {
    var o = { id: q.QuoteID, date: q.QDate, validUntil: q.ValidUntil, status: q.Status, name: q.CustName, mobile: q.CustMobile, total: q.Total, by: q.CreatedBy, followDate: q.FollowDate, orderId: q.OrderID, discStatus: q.DiscStatus, at: q.CreatedAt };
    if (ctx.role === 'ADMIN') o.profit = q.Profit; return o; }) };
  return out;
}
function Q_cfg_(ctx, p) { return { gstRate: num_(qset_('QUOTE_GST_RATE')) || 18, state: qset_('QUOTE_STATE'), maxDiscPct: num_(qset_('QUOTE_MAX_DISC_PCT')), validDays: num_(qset_('QUOTE_VALID_DAYS')) || 7 }; }
function Q_dash_(ctx, p) {
  var rows = all_('QUOTES').filter(function (q) { return qCanSee_(ctx, q); }); rows.forEach(qEffStatus_);
  var admin = ctx.role === 'ADMIN', t = today_(), counts = {}, val = {};
  Q_STATUSES.forEach(function (s) { counts[s] = 0; val[s] = 0; });
  rows.forEach(function (q) { counts[q.Status]++; val[q.Status] += q.Total; });
  var out = { counts: counts, values: val, total: rows.length, followups: Q_followRows_(rows, t, 20), pendingApproval: rows.filter(function (q) { return q.DiscStatus === 'Pending' && Q_OPEN[q.Status]; }).length };
  if (admin) {
    var sent = rows.filter(function (q) { return q.Status !== 'Draft'; }).length;
    out.conversionRate = sent ? Math.round(counts['Converted'] / sent * 100) : 0;
    var by = {}; rows.forEach(function (q) { var b = by[q.CreatedBy] = by[q.CreatedBy] || { name: q.CreatedBy, count: 0, value: 0, converted: 0 }; b.count++; b.value += q.Total; if (q.Status === 'Converted') b.converted++; });
    out.staff = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.count - a.count; });
  }
  return out;
}
function Q_followRows_(rows, t, n) {
  return rows.filter(function (q) { return q.FollowDate && q.FollowDate <= t && (q.Status === 'Sent' || q.Status === 'Follow-up Required' || q.Status === 'Draft'); })
    .sort(function (a, b) { return a.FollowDate < b.FollowDate ? -1 : 1; }).slice(0, n)
    .map(function (q) { return { id: q.QuoteID, name: q.CustName, mobile: q.CustMobile, total: q.Total, followDate: q.FollowDate, followNote: q.FollowNote, by: q.FollowBy, status: q.Status }; });
}
function Q_followups_(ctx, n) {
  var rows = all_('QUOTES').filter(function (q) { return qCanSee_(ctx, q); });
  var list = Q_followRows_(rows, today_(), n); return { count: list.length, rows: list };
}

// ---------- status, follow-up, approval ----------
function Q_status_(ctx, p) {
  var q = idx_('QUOTES', 'QuoteID')[str_(p.id)]; must_(q, 'Quotation not found.'); must_(qCanSee_(ctx, q), 'Not your quotation.');
  must_(q.Status !== 'Converted', 'Already converted to a sale.');
  var to = str_(p.status);
  if (to) {
    must_(Q_STATUSES.indexOf(to) >= 0 && to !== 'Converted' && to !== 'Expired', 'Bad status.');
    if (to === 'Sent' || to === 'Approved') must_(q.DiscStatus !== 'Pending', 'Discount is waiting for admin approval. Ask the admin to approve it first.');
    var from = q.Status; q.Status = to;
    qLog_(ctx, q.QuoteID, 'Status', from + ' → ' + to);
  }
  if (p.followDate !== undefined) { q.FollowDate = str_(p.followDate); }
  if (p.followNote !== undefined && str_(p.followNote)) { q.FollowNote = str_(p.followNote).slice(0, 300); qLog_(ctx, q.QuoteID, 'Follow-up', q.FollowNote + (q.FollowDate ? ' (next ' + q.FollowDate + ')' : '')); }
  if (p.followBy !== undefined && ctx.role === 'ADMIN') q.FollowBy = str_(p.followBy).slice(0, 40);
  if (to === 'Sent' && !q.FollowDate) q.FollowDate = addDays_(today_(), 2);
  q.UpdatedAt = now_(); save_('QUOTES', q);
  return Q_get_(ctx, { id: q.QuoteID });
}
function Q_approve_(ctx, p) {
  var q = idx_('QUOTES', 'QuoteID')[str_(p.id)]; must_(q, 'Quotation not found.');
  q.DiscStatus = p.reject ? 'Pending' : 'Approved'; q.UpdatedAt = now_(); save_('QUOTES', q);
  qLog_(ctx, q.QuoteID, p.reject ? 'Discount not approved' : 'Discount approved', '');
  return Q_get_(ctx, { id: q.QuoteID });
}
function Q_log_(ctx, p) {   // PDF / print / WhatsApp history
  var q = idx_('QUOTES', 'QuoteID')[str_(p.id)]; must_(q, 'Quotation not found.'); must_(qCanSee_(ctx, q), 'Not your quotation.');
  var ev = ['PDF', 'Print', 'WhatsApp', 'Invoice'].indexOf(p.event) >= 0 ? p.event : 'PDF';
  qLog_(ctx, q.QuoteID, ev, str_(p.detail)); return { ok: true };
}

// ---------- duplicate ----------
function Q_dup_(ctx, p) {
  var q = idx_('QUOTES', 'QuoteID')[str_(p.id)]; must_(q, 'Quotation not found.'); must_(qCanSee_(ctx, q), 'Not your quotation.');
  var lines = qLines_(q.QuoteID), pm = idx_('PRODUCT_MASTER', 'ProductID');
  var src = lines.map(function (l) {   // fresh selling price for catalogue products; custom items keep their price
    var pr = l.ProductID ? pm[l.ProductID] : null;
    return { kind: l.Kind, part: l.Part, productId: l.ProductID, name: l.Name, brand: l.Brand, model: l.Model, spec: l.Spec, qty: l.Qty, unitPrice: pr && num_(pr.SellPrice) > 0 ? pr.SellPrice : l.UnitPrice, lineDisc: 0, gstRate: l.GstRate, cost: l.Cost };
  });
  return Q_save_(ctx, { name: q.CustName, mobile: q.CustMobile, address: q.CustAddress, gstNo: q.GSTNo, customerId: q.CustomerID, gst: String(q.GstMode).indexOf('GST') === 0, incl: q.GstMode === 'GSTINC', taxType: q.TaxType, lines: src, note: q.Note, format: q.Format, terms: q.Terms, billDisc: 0 });
}

// ---------- convert to sale ----------
function Q_convert_(ctx, p) {
  var q = idx_('QUOTES', 'QuoteID')[str_(p.id)]; must_(q, 'Quotation not found.'); must_(qCanSee_(ctx, q), 'Not your quotation.');
  must_(!q.OrderID && q.Status !== 'Converted', 'Already converted: sale ' + q.OrderID + '.');
  must_(q.Status !== 'Rejected' && q.Status !== 'Expired', 'A ' + q.Status.toLowerCase() + ' quotation cannot be converted. Edit the valid date or status first.');
  must_(q.DiscStatus !== 'Pending', 'Discount is waiting for admin approval.');
  must_(validMobile_(normMobile_(q.CustMobile)), 'Add a valid 10-digit customer mobile on the quotation first.');
  var lines = qLines_(q.QuoteID), plines = [], extras = [];
  lines.forEach(function (l) {
    var unit = r2_(l.Total / l.Qty);
    if (!l.ProductID) { extras.push(l.Name + ' ' + l.Total); return; }
    var pr = productById_(l.ProductID); must_(pr && pr.Active === 'YES', l.Name + ' is no longer an active product.');
    if (pr.TrackingType === 'QTY') plines.push({ productId: l.ProductID, qty: l.Qty, unitPrice: unit });
    else for (var i = 0; i < l.Qty; i++) plines.push({ productId: l.ProductID, qty: 1, unitPrice: unit });
  });
  must_(plines.length, 'No catalogue products on this quotation to sell.');
  var actx = Object.assign({}, ctx, { role: 'ADMIN' });   // internal call only: lets the snapshot prices be written
  var r = Ord_create_(actx, { customer: { name: q.CustName, mobile: q.CustMobile, address: q.CustAddress }, customerId: q.CustomerID || undefined, lines: plines, status: 'Pending', note: ('From quotation ' + q.QuoteID + (extras.length ? ' + ' + extras.join(', ') : '')).slice(0, 200) });
  q.OrderID = r.orderId; q.Status = 'Converted'; q.ConvertedAt = now_(); q.UpdatedAt = now_(); save_('QUOTES', q);
  qLog_(ctx, q.QuoteID, 'Converted', 'Sale ' + r.orderId + ' (stock is NOT reduced yet - it changes only when the sale is delivered)');
  audit_(ctx, 'QUOTE_CONVERTED', 'QUOTE', q.QuoteID, r.orderId);
  var out = Q_get_(ctx, { id: q.QuoteID }); out.extras = extras; return out;
}

// ---------- templates (PC builds / favourites) ----------
function Q_tpl_list_(ctx, p) {
  return all_('QUOTE_TEMPLATES').filter(function (t) { return t.TplID.charAt(0) !== '~'; }).map(function (t) { return { id: t.TplID, name: t.Name, kind: t.Kind, by: t.CreatedBy, lines: JSON.parse(t.Json || '[]') }; });
}
function Q_tpl_save_(ctx, p) {
  var name = str_(p.name); must_(name.length >= 2, 'Enter a template name.');
  var src = (p.lines || []).filter(function (l) { return l.productId || str_(l.name); }).slice(0, 40); must_(src.length, 'Add at least one line.');
  var slim = src.map(function (l) { return l.productId ? { productId: str_(l.productId), part: str_(l.part).slice(0, 30), qty: Math.max(1, num_(l.qty)) } : { productId: '', name: str_(l.name).slice(0, 120), spec: str_(l.spec).slice(0, 200), qty: Math.max(1, num_(l.qty)), price: Math.max(0, num_(l.price)) }; });
  add_('QUOTE_TEMPLATES', { TplID: nextId_('QTP'), Name: name.slice(0, 60), Kind: str_(p.kind) === 'PC' ? 'PC' : 'Favourite', Json: JSON.stringify(slim), CreatedBy: ctx.name, CreatedAt: now_() });
  return { ok: true };
}
function Q_tpl_del_(ctx, p) {
  var t = idx_('QUOTE_TEMPLATES', 'TplID')[str_(p.id)]; must_(t, 'Template not found.'); must_(ctx.role === 'ADMIN' || t.CreatedBy === ctx.name, 'Only the creator or admin can delete.');
  t.TplID = '~' + t.TplID; save_('QUOTE_TEMPLATES', t); return { ok: true };
}

// ---------- admin settings for quotations ----------
var Q_KEYS = ['QUOTE_SHOP_ADDR', 'QUOTE_PHONE', 'QUOTE_GSTIN', 'QUOTE_STATE', 'QUOTE_GST_RATE', 'QUOTE_MAX_DISC_PCT', 'QUOTE_VALID_DAYS', 'QUOTE_TERMS', 'QUOTE_BANK'];
function Q_set_get_(ctx, p) { var o = {}; Q_KEYS.forEach(function (k) { o[k] = qset_(k); }); return o; }
function Q_set_save_(ctx, p) {
  var v = p.values || {}, idx = idx_('SETTINGS', 'Key');
  Q_KEYS.forEach(function (k) {
    if (v[k] === undefined) return;
    var val = str_(v[k]).slice(0, 1500);
    if (k === 'QUOTE_GST_RATE' || k === 'QUOTE_MAX_DISC_PCT') must_(/^\d{1,3}(\.\d+)?$/.test(val) && num_(val) <= 100, k + ' must be a number up to 100.');
    if (k === 'QUOTE_VALID_DAYS') must_(/^\d{1,3}$/.test(val), 'Valid days must be a number.');
    if (k === 'QUOTE_STATE') must_(/^\d{2}$/.test(val), 'State code is 2 digits (Gujarat = 24).');
    if (k === 'QUOTE_GSTIN' && val) must_(/^\d{2}[A-Za-z]{5}\d{4}[A-Za-z][A-Za-z\d]Z[A-Za-z\d]$/.test(val), 'Shop GST number looks wrong.');
    var r = idx[k]; if (r) { r.Value = val; save_('SETTINGS', r); } else add_('SETTINGS', { Key: k, Value: val, Note: 'Quotation' });
  });
  cacheDropBig_('SET'); G.settings = null; audit_(ctx, 'QUOTE_SETTINGS', 'SETTINGS', '', Object.keys(v).join(','));
  return Q_set_get_(ctx, {});
}
