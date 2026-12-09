/** Backup.gs + Settings + Audit log + global search */

function Backup_make_() {
  var id = prop_('SS_ID'), folder = DriveApp.getFolderById(prop_('BACKUP_FOLDER'));
  var stamp = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd_HH-mm');
  var name = 'C COMPUTER ERP Backup ' + stamp;
  var f = DriveApp.getFileById(id).makeCopy(name, folder);
  props_().setProperty('LAST_BACKUP_MS', String(Date.now()));
  // keep only the newest N backups
  var keep = Math.max(7, num_(settings_().BACKUP_KEEP) || 30), list = [], it = folder.getFiles();
  while (it.hasNext()) { var x = it.next(); if (x.getName().indexOf('C COMPUTER ERP Backup ') === 0) list.push({ f: x, n: x.getName() }); }
  list.sort(function (a, b) { return a.n < b.n ? 1 : -1; });
  list.slice(keep).forEach(function (o) { try { o.f.setTrashed(true); } catch (e) {} });
  return { id: f.getId(), name: name, url: f.getUrl() };
}
function Backup_run_(ctx) {
  var r = Backup_make_();
  var lk = LockService.getScriptLock(); lk.waitLock(5000);
  try { resetMemo_(); audit_(ctx, 'BACKUP', 'SYSTEM', r.id, r.name); flush_(); } finally { lk.releaseLock(); }
  return r;
}
function Backup_xlsx_(ctx) {
  var id = prop_('SS_ID');
  var resp = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + id + '/export?format=xlsx', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  must_(resp.getResponseCode() === 200, 'Excel export failed. Try again in a minute.');
  var name = 'C COMPUTER ERP Export ' + Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd_HH-mm') + '.xlsx';
  var f = DriveApp.getFolderById(prop_('BACKUP_FOLDER')).createFile(resp.getBlob().setName(name));
  return { id: f.getId(), name: name, url: f.getUrl() };
}
function Backup_info_() {
  var folder = DriveApp.getFolderById(prop_('BACKUP_FOLDER')), out = [], it = folder.getFiles();
  while (it.hasNext()) { var x = it.next(); out.push({ name: x.getName(), url: x.getUrl(), size: x.getSize() }); }
  out.sort(function (a, b) { return a.name < b.name ? 1 : -1; });
  var daily = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'dailyBackupTrigger'; });
  return { files: out.slice(0, 15), daily: daily };
}

// ---------- settings (admin) ----------
var SETTING_RULES = {
  SHOP_NAME: 'text', SHOP_ADDRESS: 'text', SHOP_PHONE: 'text', CATEGORIES: 'list', STAFF_ORDER_STATUSES: 'statuses',
  STAFF_CAN_ADD_PRODUCT: 'yn', FAST_MIN_30D: 'int', SLOW_MAX_90D: 'int', DEAD_DAYS: 'int', DEFAULT_LABEL: 'label', DEFAULT_LANG: 'lang', BACKUP_KEEP: 'int'
};
function Settings_getAll_() {
  var s = settings_(), out = {};
  Object.keys(SETTING_RULES).forEach(function (k) { out[k] = s[k] === undefined ? '' : s[k]; });
  return out;
}
function Settings_save_(ctx, p) {
  var v = p.values || {};
  Object.keys(v).forEach(function (k) {
    var rule = SETTING_RULES[k], val = str_(v[k]);
    must_(rule, 'Unknown setting.');
    if (rule === 'int') must_(/^\d{1,4}$/.test(val), k + ' must be a number.');
    if (rule === 'yn') val = up_(val) === 'YES' ? 'YES' : 'NO';
    if (rule === 'label') must_(LABEL_SIZES.indexOf(val) >= 0, 'Bad label size.');
    if (rule === 'lang') must_(['both', 'en', 'gu'].indexOf(val) >= 0, 'Bad language.');
    if (rule === 'statuses') {
      val = val.split(',').map(function (x) { return x.trim(); }).filter(function (x) { return ['Reserved', 'Processing', 'Ready', 'Delivered', 'Cancelled'].indexOf(x) >= 0; }).join(',');
    }
    if (rule === 'list') { val = val.split(',').map(function (x) { return x.trim(); }).filter(Boolean).join(','); must_(val.indexOf('Other') >= 0, 'Keep "Other" in the category list.'); }
    if (rule === 'text') val = val.slice(0, 150);
    setSetting_(k, val);
  });
  audit_(ctx, 'SETTINGS_SAVED', 'SETTINGS', '', Object.keys(v).join(','));
  return true;
}
function Log_list_(ctx, p) {
  var size = Math.min(Math.max(num_(p.size) || 40, 10), 100), page = Math.max(num_(p.page) || 1, 1), q = str_(p.q).toLowerCase();
  var rows = tail_('AUDIT_LOG', 3000).filter(function (r) { return !q || (r.Action + ' ' + r.UserName + ' ' + r.EntityID + ' ' + r.Details).toLowerCase().indexOf(q) >= 0; }).reverse();
  return { total: rows.length, page: page, size: size, rows: rows.slice((page - 1) * size, page * size).map(function (r) { return { dt: r.DateTime, user: r.UserName, action: r.Action, entity: r.Entity, id: r.EntityID, details: r.Details }; }) };
}

// ---------- top search bar ----------
function Search_global_(ctx, p) {
  var q = str_(p.q);
  if (q.length < 2) return { products: [], customers: [], orders: [], items: [] };
  var ql = q.toLowerCase(), d = q.replace(/\D/g, ''), out = { products: [], customers: [], orders: [], items: [] };
  var list = products_();
  for (var i = 0; i < list.length && out.products.length < 6; i++) if (matchTokens_(list[i]._s, q)) out.products.push({ id: list[i].ProductID, name: list[i].Name, sub: list[i].Category + (list[i].Brand ? ' · ' + list[i].Brand : '') });
  all_('CUSTOMERS').forEach(function (c) { if (out.customers.length < 5 && (c.Name.toLowerCase().indexOf(ql) >= 0 || (d.length >= 3 && c.Mobile.indexOf(d) >= 0))) out.customers.push({ id: c.CustomerID, name: c.Name, sub: c.Mobile }); });
  if (/cc-ord|^\d{1,5}$/i.test(q)) all_('SALES_ORDERS').forEach(function (o) { if (out.orders.length < 5 && o.OrderID.toLowerCase().indexOf(ql) >= 0) out.orders.push({ id: o.OrderID, name: o.OrderID, sub: o.Status }); });
  all_('SERIAL_REGISTER').forEach(function (it) { if (out.items.length < 5 && (it.MfrSerial.toLowerCase().indexOf(ql) >= 0 || it.ItemID.toLowerCase().indexOf(ql) >= 0)) out.items.push({ id: it.ItemID, name: it.MfrSerial || it.ItemID, sub: (productById_(it.ProductID) || {}).Name + ' · ' + it.Status }); });
  return out;
}
