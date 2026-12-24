/** Cash.gs - Cash Book inside the ERP. Uses the SAME "Txns" tab of the shop CRM sheet, so the old CRM keeps working and old data stays. */
var CASH_ACCTS = ['Cash', 'HDFC', 'IDBI', 'Wallet', 'Saving'];
function cashOk_(ctx) {
  var f = String(ctx.name || '').trim().split(/\s+/)[0].toUpperCase(), l = String(ctx.loginId || '').toUpperCase();
  must_(ctx.role === 'ADMIN' || f === 'NAKUL' || l === 'NAKUL' || f === 'MANSI' || l === 'MANSI', 'Cash Book is only for Admin, Nakul and Mansi.');
}
function cashSheet_() {
  var sh = SpreadsheetApp.openById(CRM_SHEET_ID).getSheetByName('Txns');
  must_(sh, 'Txns sheet not found in CRM sheet.');
  return sh;
}
function cashRows_() {
  var sh = cashSheet_(); if (sh.getLastRow() < 2) return [];
  var v = sh.getRange(1, 1, sh.getLastRow(), 11).getValues(), h = v[0], out = [];
  for (var i = 1; i < v.length; i++) {
    var o = { _row: i + 1 }; for (var j = 0; j < h.length; j++) o[h[j]] = v[i][j];
    if (!o.id) continue;
    if (String(o.deleted) && String(o.deleted) !== '0' && String(o.deleted).toLowerCase() !== 'false') continue;
    out.push({ _row: o._row, id: String(o.id), date: crmDate_(o.date), type: String(o.type) === 'in' ? 'in' : 'out', cat: String(o.cat || ''), party: String(o.party || ''),
      amount: num_(o.amount), mode: String(o.mode || ''), note: String(o.note || ''), by: String(o.by || ''), time: o.time instanceof Date ? Utilities.formatDate(o.time, 'Asia/Kolkata', 'HH:mm') : String(o.time || '') });
  }
  return out;
}
function cashGroup_(r) {
  if (r.cat === 'Transfer' || r.cat === 'Opening Balance') return '';
  if (r.type === 'in') return 'IN';
  var c = r.cat;
  if (c === 'Office' || c === 'Personal' || c === 'Family' || c === 'Vendor' || c === 'Saving') return c;
  return 'Other';
}
function cashAgg_(rows) {
  var sum = { Office: 0, Personal: 0, Family: 0, Vendor: 0, Saving: 0, Other: 0, OUT: 0, IN: 0 };
  rows.forEach(function (r) { var g = cashGroup_(r); if (!g) return; if (g === 'IN') sum.IN += r.amount; else { sum[g] += r.amount; sum.OUT += r.amount; } });
  return sum;
}
function Cash_list_(ctx, p) {
  cashOk_(ctx);
  var all = cashRows_(), month = str_(p.month) || today_().slice(0, 7), bal = {}, tot = 0;
  CASH_ACCTS.forEach(function (a) { bal[a] = 0; });
  all.forEach(function (r) { var s = r.type === 'in' ? r.amount : -r.amount; bal[r.mode] = (bal[r.mode] || 0) + s; tot += s; });
  var from = str_(p.from), to = str_(p.to), mode = str_(p.mode);
  var scope = all.filter(function (r) {
    if (from && r.date < from) return false; if (to && r.date > to) return false;
    if (mode && r.mode !== mode) return false; return true;
  });
  var view = { in: 0, out: 0 }; scope.forEach(function (r) { if (r.type === 'in') view.in += r.amount; else view.out += r.amount; }); view.bal = view.in - view.out;
  var rows = scope.filter(function (r) {
    if (p.type && r.type !== p.type) return false;
    if (p.by && r.by !== p.by) return false;
    if (p.q && (r.party + ' ' + r.note + ' ' + r.cat + ' ' + r.amount).toLowerCase().indexOf(String(p.q).toLowerCase()) < 0) return false;
    return true;
  });
  var sum = cashAgg_(all.filter(function (r) { return r.date.slice(0, 7) === month; })), days = {};
  rows.forEach(function (r) { var g = cashGroup_(r); if (!g) return; var d = days[r.date] = days[r.date] || { date: r.date, in: 0, out: 0 }; if (g === 'IN') d.in += r.amount; else d.out += r.amount; });
  if (mode && !p.q && !p.type && !p.by) {
    var run = 0, bm = {}, asc = all.filter(function (r) { return r.mode === mode; });
    asc.sort(function (a, b) { return (a.date + a.time) === (b.date + b.time) ? a._row - b._row : ((a.date + a.time) < (b.date + b.time) ? -1 : 1); });
    asc.forEach(function (r) { run += r.type === 'in' ? r.amount : -r.amount; bm[r.id] = run; });
    rows.forEach(function (r) { r.bal = bm[r.id]; });
  }
  rows.sort(function (a, b) { return (a.date + a.time) < (b.date + b.time) ? 1 : (a.date + a.time) === (b.date + b.time) ? (b._row - a._row) : -1; });
  var bys = {}; all.forEach(function (r) { if (r.by) bys[r.by] = 1; });
  return { month: month, balances: bal, total: tot, sum: sum, view: view, personalLimit: 10000, days: Object.keys(days).sort().reverse().map(function (k) { return days[k]; }),
    count: rows.length, rows: rows.slice(0, 1500).map(function (r) { r.n = r._row; delete r._row; return r; }), by: Object.keys(bys), accts: CASH_ACCTS, admin: ctx.role === 'ADMIN' };
}
function cashAppend_(rows) {
  var sh = cashSheet_(), last = sh.getLastRow();
  if (last + rows.length > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), rows.length + 100);
  sh.getRange(last + 1, 1, rows.length, 11).setValues(rows);
}
function cashRow_(ctx, type, cat, party, amt, mode, note, date) {
  return [Utilities.getUuid(), date, type, cat, party, amt, mode, note, ctx.name, '', Utilities.formatDate(new Date(), 'Asia/Kolkata', 'HH:mm')];
}
function cashChk_(p) {
  var amt = num_(p.amount); must_(amt > 0, 'Enter a valid amount.');
  var date = str_(p.date) || today_(); must_(/^\d{4}-\d{2}-\d{2}$/.test(date), 'Wrong date.');
  return { amt: amt, date: date };
}
function Cash_add_(ctx, p) {
  cashOk_(ctx); var c = cashChk_(p), type = p.type === 'in' ? 'in' : 'out', mode = str_(p.mode);
  must_(CASH_ACCTS.indexOf(mode) >= 0, 'Choose account.'); var cat = str_(p.cat) || 'Other';
  must_(cat !== 'Transfer' && cat !== 'Opening Balance', 'Use the Transfer button for transfers.');
  cashAppend_([cashRow_(ctx, type, cat, str_(p.party), c.amt, mode, str_(p.note), c.date)]);
  audit_(ctx, 'CASH_ADD', 'CASHBOOK', '', type + ' ' + c.amt + ' ' + mode + ' ' + cat);
  return { ok: true };
}
function Cash_transfer_(ctx, p) {
  cashOk_(ctx); var c = cashChk_(p), f = str_(p.from), t = str_(p.to);
  must_(CASH_ACCTS.indexOf(f) >= 0 && CASH_ACCTS.indexOf(t) >= 0 && f !== t, 'Choose two different accounts.');
  var n = str_(p.note);
  cashAppend_([cashRow_(ctx, 'out', 'Transfer', 'To ' + t, c.amt, f, n, c.date), cashRow_(ctx, 'in', 'Transfer', 'From ' + f, c.amt, t, n, c.date)]);
  audit_(ctx, 'CASH_TRANSFER', 'CASHBOOK', '', c.amt + ' ' + f + '->' + t);
  return { ok: true };
}
function cashFind_(id) {
  var hit = null; cashRows_().forEach(function (r) { if (r.id === String(id)) hit = r; });
  must_(hit, 'Entry not found.'); return hit;
}
function Cash_edit_(ctx, p) {
  var r = cashFind_(p.id), c = cashChk_(p), sh = cashSheet_(), mode = str_(p.mode);
  must_(CASH_ACCTS.indexOf(mode) >= 0, 'Choose account.');
  var cat = r.cat === 'Transfer' || r.cat === 'Opening Balance' ? r.cat : (str_(p.cat) || 'Other');
  sh.getRange(r._row, 2, 1, 7).setValues([[c.date, p.type === 'in' ? 'in' : 'out', cat, str_(p.party), c.amt, mode, str_(p.note)]]);
  audit_(ctx, 'CASH_EDIT', 'CASHBOOK', r.id, 'was ' + r.type + ' ' + r.amount + ' ' + r.mode + ' -> ' + c.amt + ' ' + mode);
  return { ok: true };
}
function Cash_del_(ctx, p) {
  var r = cashFind_(p.id), sh = cashSheet_();
  sh.getRange(r._row, 10, 1, 1).setValues([['1']]);
  audit_(ctx, 'CASH_DELETE', 'CASHBOOK', r.id, r.type + ' ' + r.amount + ' ' + r.mode + ' ' + r.cat + ' ' + r.party);
  return { ok: true };
}
