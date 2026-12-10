/** Crm.gs - the shop's existing CRM Google Sheet. Reads service records, and (since v32) adds new jobs and status/payment updates
 *  in the SAME format the old CRM writes, so the old CRM keeps working with the same data. Never deletes anything. */
var CRM_SHEET_ID = '18Xuaqu_qiH3V_XGmIratSvWKicS0o2kxCB_FSetlh18';

function crmRows_(tab) {
  var sh = SpreadsheetApp.openById(CRM_SHEET_ID).getSheetByName(tab);
  if (!sh || sh.getLastRow() < 2) return [];
  var v = sh.getDataRange().getValues(), h = v[0], out = [];
  for (var i = 1; i < v.length; i++) {
    var o = {}; for (var j = 0; j < h.length; j++) o[h[j]] = v[i][j];
    out.push(o);
  }
  return out;
}
function crmDate_(d) {
  if (d instanceof Date) return Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd');
  return String(d || '');
}
function crmJobOut_(r, admin) {
  var o = { id: String(r.id), sid: String(r.sid), date: crmDate_(r.date), time: String(r.time || ''), name: String(r.name || ''), phone: String(r.phone || ''),
    device: String(r.device || ''), brand: String(r.brand || ''), issue: String(r.issue || ''), status: String(r.status || ''),
    urgent: !!r.urgent && String(r.urgent) !== '0', onsite: !!r.onsite && String(r.onsite) !== '0', by: String(r.by || ''), acc: String(r.acc || ''), devpin: String(r.devpin || '') };
  if (admin) { o.total = Number(r.total) || 0; o.paid = Number(r.paid) || 0; }
  return o;
}
function Crm_jobs_(ctx, p) {
  var admin = ctx.role === 'ADMIN', q = str_(p.q).toLowerCase(), st = str_(p.status);
  var size = Math.min(Math.max(num_(p.size) || 25, 5), 100), page = Math.max(num_(p.page) || 1, 1);
  var all = crmJobsCached_();
  var counts = {};
  all.forEach(function (r) { var s = String(r.status || ''); counts[s] = (counts[s] || 0) + 1; });
  var rows = all.filter(function (r) {
    if (st && String(r.status) !== st) return false;
    if (!q) return true;
    return (r.sid + ' ' + r.name + ' ' + r.phone + ' ' + r.device + ' ' + r.brand + ' ' + r.issue).toLowerCase().indexOf(q) >= 0;
  });
  rows.sort(function (a, b) { return (crmDate_(a.date) + String(a.time)) < (crmDate_(b.date) + String(b.time)) ? 1 : -1; });
  return { total: rows.length, page: page, size: size, counts: counts, all: all.length,
    rows: rows.slice((page - 1) * size, page * size).map(function (r) { return crmJobOut_(r, admin); }) };
}
function Crm_job_(ctx, p) {
  var id = str_(p.id), hit = null;
  crmRows_('Jobs').forEach(function (r) { if (String(r.id) === id) hit = r; });
  must_(hit, 'Service record not found.');
  var o = crmJobOut_(hit, ctx.role === 'ADMIN'), log = [];
  try { log = JSON.parse(String(hit.log || '[]')); } catch (e) { log = []; }
  if (ctx.role !== 'ADMIN') log = log.map(function (l) { var c = {}; for (var k in l) if (['est', 'bill', 'pay'].indexOf(k) < 0) c[k] = l[k]; return c; });
  o.log = log; o.devpin = String(hit.devpin || ''); o.fu_next = String(hit.fu_next || ''); o.fu_note = String(hit.fu_note || '');
  return o;
}


/* ---------- Service jobs: add + update (same columns and log format as the old CRM) ---------- */
var CRM_ST = ['Pending', 'Processing', 'Ready', 'Delivered', 'Returned', 'Replacement'];
function crmJobsSheet_() { var sh = SpreadsheetApp.openById(CRM_SHEET_ID).getSheetByName('Jobs'); must_(sh, 'Jobs sheet not found in CRM sheet.'); return sh; }
function crmNowTag_() { return Utilities.formatDate(new Date(), 'Asia/Kolkata', 'MM-dd HH:mm'); }
function crmWithLock_(fn) { return fn(); }   // api() already holds the script lock for write routes
function Crm_jobNew_(ctx, p) {
  var name = str_(p.name), phone = str_(p.phone).replace(/\D/g, ''), dev = str_(p.device), issue = str_(p.issue);
  must_(name.length >= 2 && name.length <= 80, 'Enter customer name.');
  must_(phone.length === 10, 'Enter 10 digit mobile number.');
  must_(dev && dev.length <= 40, 'Choose device.');
  must_(issue.length >= 2 && issue.length <= 500, 'Write the problem.');
  return crmWithLock_(function () {
    var sh = crmJobsSheet_(), v = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), sh.getLastColumn()).getValues(), h = v[0].map(String), max = 0;
    for (var i = 1; i < v.length; i++) { var m = String(v[i][h.indexOf('sid')]).match(/^CC-(\d+)$/); if (m) max = Math.max(max, +m[1]); }
    var sid = 'CC-' + ('000' + (max + 1)).slice(-4), id = Utilities.getUuid();
    var o = { id: id, sid: sid, date: today_(), time: Utilities.formatDate(new Date(), 'Asia/Kolkata', 'HH:mm'), name: name, phone: phone, device: dev, issue: issue,
      total: 0, paid: 0, status: 'Pending', urgent: p.urgent ? '1' : '', onsite: p.onsite ? '1' : '', by: ctx.name, deleted: '', brand: str_(p.brand).slice(0, 40),
      acc: str_(p.acc).slice(0, 200), devpin: str_(p.devpin).slice(0, 40), st_by: ctx.name, st_at: crmNowTag_(), log: '[]' };
    var row = h.map(function (k) { return o[k] === undefined ? '' : o[k]; });
    sh.getRange(sh.getLastRow() + 1, 1, 1, h.length).setValues([row]);
    cacheDropBig_('CRMJ');
    audit_(ctx, 'SERVICE_JOB_NEW', 'SERVICE', sid, name + ' / ' + dev);
    return { id: id, sid: sid };
  });
}
function Crm_jobUpdate_(ctx, p) {
  var id = str_(p.id), st = str_(p.status), w = str_(p.w).slice(0, 500), say = str_(p.say).slice(0, 500);
  var est = num_(p.est), bill = num_(p.bill), pay = num_(p.pay), mode = str_(p.mode), dto = str_(p.dto).slice(0, 60), rd = str_(p.rd);
  must_(!st || CRM_ST.indexOf(st) >= 0, 'Wrong status.');
  must_(est >= 0 && bill >= 0 && pay >= 0 && bill < 10000000 && pay < 10000000, 'Wrong amount.');
  if (pay > 0) must_(CASH_ACCTS.indexOf(mode) >= 0, 'Choose payment account (Cash / HDFC / IDBI ...).');
  must_(!rd || /^\d{4}-\d{2}-\d{2}$/.test(rd), 'Wrong ready date.');
  must_(st || w || say || est || bill || pay, 'Nothing to save.');
  return crmWithLock_(function () {
    var sh = crmJobsSheet_(), v = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), sh.getLastColumn()).getValues(), h = v[0].map(String), r = -1;
    for (var i = 1; i < v.length; i++) if (String(v[i][h.indexOf('id')]) === id) { r = i; break; }
    must_(r > 0, 'Service record not found.');
    var row = v[r], g = function (k) { return row[h.indexOf(k)]; }, set = function (k, val) { var c = h.indexOf(k); if (c >= 0) row[c] = val; };
    must_(!(String(g('deleted')) && String(g('deleted')) !== '0'), 'This record is deleted.');
    var log = []; try { log = JSON.parse(String(g('log') || '[]')); } catch (e) { log = []; }
    var ent = { t: crmNowTag_(), by: ctx.name, s: st || (pay ? 'Payment' : String(g('status'))) };
    if (w) ent.w = w; if (say) ent.say = say; if (est) ent.est = est; if (rd) ent.rd = rd; if (bill) ent.bill = bill;
    if (pay) { ent.pay = pay; ent.mode = mode; } if (dto) ent.dto = dto;
    log.push(ent);
    if (st) { set('status', st); set('st_by', ctx.name); set('st_at', ent.t); }
    if (bill) set('total', bill);
    if (pay) set('paid', num_(g('paid')) + pay);
    set('log', JSON.stringify(log));
    sh.getRange(r + 1, 1, 1, h.length).setValues([row]);
    if (pay) cashAppend_([cashRow_(ctx, 'in', 'Collection', String(g('name')), pay, mode, String(g('sid')), today_())]);
    cacheDropBig_('CRMJ');
    audit_(ctx, 'SERVICE_JOB_UPDATE', 'SERVICE', String(g('sid')), (st || '') + (pay ? ' pay ' + pay + ' ' + mode : ''));
    return { id: id, status: String(g('status')), total: num_(g('total')), paid: num_(g('paid')) };
  });
}


/* Speed: the Service list is kept in a 45-second memory copy (slim fields only). Any new job / update from the ERP clears it at once. Data in the sheet is never changed by this. */
function crmJobsCached_() {
  var c = cacheGetBig_('CRMJ'); if (c) return c;
  var all = crmRows_('Jobs').filter(function (r) { return r.id && !(String(r.deleted) && String(r.deleted) !== '0'); }).map(function (r) {
    return { id: r.id, sid: r.sid, date: crmDate_(r.date), time: r.time, name: r.name, phone: r.phone, device: r.device, brand: r.brand, issue: r.issue, status: r.status, urgent: r.urgent, onsite: r.onsite, by: r.by, acc: r.acc, devpin: r.devpin, total: r.total, paid: r.paid };
  });
  cachePutBig_('CRMJ', all, 45);
  return all;
}
