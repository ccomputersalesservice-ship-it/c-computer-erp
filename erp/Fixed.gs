/** Fixed.gs - Fixed Kharcha + Staff Office Time inside the ERP (admin only).
 *  Uses the SAME "Fixed" and "Users" tabs of the shop CRM sheet, so the old CRM keeps working.
 *  Never reads or shows the PIN column of the CRM Users tab. Nothing is ever deleted: "Band" only switches active to 0. */
function fxSheet_(name) {
  var sh = SpreadsheetApp.openById(CRM_SHEET_ID).getSheetByName(name);
  must_(sh, name + ' sheet not found in CRM sheet.');
  return sh;
}
function fxHead_(sh) {
  var h = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0], m = {};
  for (var i = 0; i < h.length; i++) m[String(h[i])] = i + 1;
  return m;
}
function fxRows_() {
  var sh = fxSheet_('Fixed'); if (sh.getLastRow() < 2) return [];
  var v = sh.getRange(1, 1, sh.getLastRow(), 11).getDisplayValues(), h = v[0], out = [];
  for (var i = 1; i < v.length; i++) {
    var o = { _row: i + 1 }; for (var j = 0; j < h.length; j++) o[h[j]] = v[i][j];
    if (!o.id) continue;
    if (String(o.deleted) && String(o.deleted) !== '0' && String(o.deleted).toLowerCase() !== 'false') continue;
    out.push(o);
  }
  return out;
}
function fxOut_(o, ym, dom) {
  var active = String(o.active === '' || o.active === undefined ? '1' : o.active) !== '0', paid = String(o.paid_month || '') === ym, day = num_(o.day);
  return { id: String(o.id), name: String(o.name || ''), amount: num_(o.amount), day: day, type: String(o.type || 'Business'), active: active,
    paid: paid, paidDate: String(o.paid_date || ''), paidFrom: String(o.paid_from || ''), remarks: String(o.remarks || ''),
    status: !active ? 'Band' : paid ? 'Paid' : (day && day <= dom ? 'Overdue' : 'Baki') };
}
function Fixed_list_(ctx, p) {
  must_(ctx.role === 'ADMIN', 'Only Admin.');
  var t = today_(), ym = t.slice(0, 7), dom = num_(t.slice(8, 10));
  var rows = fxRows_().map(function (o) { return fxOut_(o, ym, dom); });
  rows.sort(function (a, b) { return (a.active === b.active ? 0 : a.active ? -1 : 1) || (a.day - b.day) || (a.name < b.name ? -1 : 1); });
  var s = { total: 0, paid: 0, baki: 0, bakiBiz: 0, bakiPer: 0 };
  rows.forEach(function (r) {
    if (!r.active) return; s.total += r.amount;
    if (r.paid) s.paid += r.amount; else { s.baki += r.amount; if (r.type === 'Personal') s.bakiPer += r.amount; else s.bakiBiz += r.amount; }
  });
  return { month: ym, today: t, sum: s, rows: rows, accts: CASH_ACCTS };
}
function fxCheck_(p) {
  var name = str_(p.name), amt = num_(p.amount), day = Math.round(num_(p.day)), type = str_(p.type);
  must_(name, 'Enter name.'); must_(amt > 0, 'Enter a valid amount.'); must_(day >= 1 && day <= 31, 'Due date must be 1 to 31.');
  if (['Business', 'Personal', 'Finance'].indexOf(type) < 0) type = 'Business';
  return { name: name, amount: amt, day: day, type: type, remarks: str_(p.remarks) };
}
function fxFind_(id) {
  var hit = null; fxRows_().forEach(function (o) { if (String(o.id) === String(id)) hit = o; });
  must_(hit, 'Fixed kharcha not found.'); return hit;
}
function fxSet_(sh, row, h, key, val, text) {
  var c = sh.getRange(row, h[key], 1, 1); if (text) c.setNumberFormat('@'); c.setValue(val);
}
function Fixed_save_(ctx, p) {
  must_(ctx.role === 'ADMIN', 'Only Admin.');
  var c = fxCheck_(p), sh = fxSheet_('Fixed'), h = fxHead_(sh);
  if (p.id) {
    var o = fxFind_(p.id);
    fxSet_(sh, o._row, h, 'name', c.name); fxSet_(sh, o._row, h, 'amount', c.amount); fxSet_(sh, o._row, h, 'day', c.day); fxSet_(sh, o._row, h, 'type', c.type); fxSet_(sh, o._row, h, 'remarks', c.remarks);
    audit_(ctx, 'FIXED_EDIT', 'FIXED', o.id, c.name + ' ' + c.amount + ' day ' + c.day);
    return { ok: true, id: o.id };
  }
  var id = Utilities.getUuid(), last = sh.getLastRow();
  if (last + 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 20);
  sh.getRange(last + 1, 1, 1, 11).setValues([[id, c.name, c.amount, c.day, c.type, 1, '', '', '', c.remarks, '']]);
  audit_(ctx, 'FIXED_ADD', 'FIXED', id, c.name + ' ' + c.amount + ' day ' + c.day);
  return { ok: true, id: id };
}
function Fixed_active_(ctx, p) {
  must_(ctx.role === 'ADMIN', 'Only Admin.');
  var o = fxFind_(p.id), sh = fxSheet_('Fixed'), h = fxHead_(sh), on = p.active === false || p.active === 'false' || p.active === 0 ? 0 : 1;
  fxSet_(sh, o._row, h, 'active', on);
  audit_(ctx, on ? 'FIXED_START' : 'FIXED_BAND', 'FIXED', o.id, o.name);
  return { ok: true };
}
function Fixed_pay_(ctx, p) {
  must_(ctx.role === 'ADMIN', 'Only Admin.');
  var o = fxFind_(p.id), t = today_(), date = str_(p.date) || t, mode = str_(p.mode), amt = num_(p.amount) || num_(o.amount);
  must_(/^\d{4}-\d{2}-\d{2}$/.test(date), 'Wrong date.'); must_(amt > 0, 'Enter a valid amount.');
  must_(CASH_ACCTS.indexOf(mode) >= 0, 'Choose account.');
  must_(String(o.active === '' ? '1' : o.active) !== '0', 'This kharcha is Band.');
  var ym = date.slice(0, 7); must_(String(o.paid_month || '') !== ym, 'Already paid for this month.');
  var cat = str_(p.cat) || 'Other';
  must_(cat !== 'Transfer' && cat !== 'Opening Balance', 'Choose a normal category.');
  cashAppend_([cashRow_(ctx, 'out', cat, String(o.name), amt, mode, 'Fixed kharcha ' + ym, date)]);
  var sh = fxSheet_('Fixed'), h = fxHead_(sh);
  fxSet_(sh, o._row, h, 'paid_month', ym, true); fxSet_(sh, o._row, h, 'paid_date', date, true); fxSet_(sh, o._row, h, 'paid_from', mode);
  audit_(ctx, 'FIXED_PAY', 'FIXED', o.id, o.name + ' ' + amt + ' ' + mode + ' ' + date);
  return { ok: true };
}

/* ---------- Staff office time (CRM "Users" tab: start, close, enabled, extra). PIN column is never read out. ---------- */
function fxHm_(s) {
  s = String(s || '').trim(); var m = /^(\d{1,2}):(\d{2})/.exec(s); if (!m) return '';
  var h = +m[1], mi = +m[2]; if (h > 23 || mi > 59) return '';
  return (h < 10 ? '0' : '') + h + ':' + m[2];
}
function fxUsers_() {
  var sh = fxSheet_('Users'); if (sh.getLastRow() < 2) return [];
  var v = sh.getRange(1, 1, sh.getLastRow(), Math.max(7, sh.getLastColumn())).getDisplayValues(), h = v[0], out = [];
  for (var i = 1; i < v.length; i++) {
    var o = { _row: i + 1 }; for (var j = 0; j < h.length; j++) if (String(h[j]) !== 'pin') o[h[j]] = v[i][j];
    if (!o.name) continue; out.push(o);
  }
  return out;
}
function Staff_time_list_(ctx, p) {
  must_(ctx.role === 'ADMIN', 'Only Admin.');
  var now = Date.now();
  return fxUsers_().filter(function (o) { return String(o.role).toLowerCase() !== 'admin'; }).map(function (o) {
    var ex = num_(o.extra);
    return { name: String(o.name), role: String(o.role || 'staff'), start: fxHm_(o.start), close: fxHm_(o.close), enabled: String(o.enabled) === '1' || String(o.enabled).toLowerCase() === 'true', extraActive: ex > now, extraUntil: ex > now ? Utilities.formatDate(new Date(ex), 'Asia/Kolkata', 'HH:mm') : '' };
  });
}
function Staff_time_save_(ctx, p) {
  must_(ctx.role === 'ADMIN', 'Only Admin.');
  var nm = str_(p.name), hit = null; fxUsers_().forEach(function (o) { if (String(o.name) === nm && String(o.role).toLowerCase() !== 'admin') hit = o; });
  must_(hit, 'Staff not found.');
  var sh = fxSheet_('Users'), h = fxHead_(sh), st = fxHm_(p.start), cl = fxHm_(p.close);
  must_(st && cl, 'Enter start and close time.'); must_(st < cl, 'Close time must be after start time.');
  fxSet_(sh, hit._row, h, 'start', st, true); fxSet_(sh, hit._row, h, 'close', cl, true);
  fxSet_(sh, hit._row, h, 'enabled', p.enabled === true || p.enabled === 'true' || p.enabled === 1 ? 1 : 0);
  audit_(ctx, 'STAFF_TIME_SAVE', 'STAFF', nm, st + '-' + cl + ' enabled ' + (p.enabled ? 1 : 0));
  return { ok: true };
}
function Staff_extra_(ctx, p) {
  must_(ctx.role === 'ADMIN', 'Only Admin.');
  var nm = str_(p.name), hit = null; fxUsers_().forEach(function (o) { if (String(o.name) === nm && String(o.role).toLowerCase() !== 'admin') hit = o; });
  must_(hit, 'Staff not found.');
  var sh = fxSheet_('Users'), h = fxHead_(sh); must_(h.extra, 'Extra column not found.');
  fxSet_(sh, hit._row, h, 'extra', Date.now() + 3600000);
  audit_(ctx, 'STAFF_EXTRA_HOUR', 'STAFF', nm, '+1 hour');
  return { ok: true };
}
