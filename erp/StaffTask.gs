/* ===== Task / Work Assign (admin gives work to staff; staff see only their own). All data in NEW sheets WORK_*; nothing existing is touched. ===== */
var WT_ST = ['Assigned', 'Accepted', 'In Progress', 'On Hold', 'Completed', 'Cancelled'], WT_PR = ['Low', 'Medium', 'High', 'Urgent'], WT_CAT = ['General', 'Service', 'PC Build', 'Delivery', 'Purchase', 'Stock', 'Customer', 'Other'];
function wtLive_(r) { return String(r.WTID).charAt(0) !== '~'; }
function wtDue_(v) { var s = String(v || '').replace('T', ' ').slice(0, 16); return s; }
function wtFinal_(st) { return st === 'Completed' || st === 'Cancelled'; }
function wtOut_(r) {
  var due = wtDue_(r.DueAt), over = !!due && !wtFinal_(r.Status) && due < now_().slice(0, 16);
  return { id: r.WTID, group: r.GroupID, title: r.Title, detail: r.Detail, cat: r.Category, prio: r.Priority, due: due, status: r.Status, staff: r.Staff, by: r.CreatedBy, at: String(r.CreatedAt || '').slice(0, 16), acc: String(r.AcceptedAt || '').slice(0, 16), start: String(r.StartedAt || '').slice(0, 16), done: String(r.DoneAt || '').slice(0, 16), notify: r.Notify !== 'No', remark: r.Remark, overdue: over };
}
function wtNote_(staff, wtid, kind, text, key) {
  if (!staff) return;
  if (key) { var ex = all_('WORK_NOTES').some(function (n) { return n.Key === key; }); if (ex) return; }
  add_('WORK_NOTES', { WNID: nextId_('WNT'), Staff: staff, WTID: wtid, Kind: kind, Text: String(text).slice(0, 300), Read: 'No', CreatedAt: now_(), Key: key || '' });
}
function wtGet_(ctx, id, ownerOnly) {
  var t = idx_('WORK_TASKS', 'WTID')[str_(id)]; must_(t, 'Task malyo nahi.');
  if (ctx.role !== 'ADMIN') must_(t.Staff === ctx.name, 'Aa task tamaro nathi.');
  return t;
}
function Wt_list_(ctx, p) {
  var adm = ctx.role === 'ADMIN';
  var rows = all_('WORK_TASKS').filter(function (r) { return wtLive_(r) && (adm || r.Staff === ctx.name); }).map(wtOut_);
  rows.sort(function (a, b) { return a.id < b.id ? 1 : -1; });
  var out = { rows: rows, cats: WT_CAT, prios: WT_PR, statuses: WT_ST, me: ctx.name };
  if (adm) out.staff = all_('USERS').filter(function (u) { return u.Active === 'YES'; }).map(function (u) { return u.Name; });
  return out;
}
function Wt_save_(ctx, p) {
  var title = str_(p.title).slice(0, 120), pr = str_(p.prio) || 'Medium', cat = str_(p.cat) || 'General', due = wtDue_(p.due);
  must_(title.length >= 2, 'Task nu title lakho.');
  must_(WT_PR.indexOf(pr) >= 0, 'Priority barabar nathi.');
  must_(WT_CAT.indexOf(cat) >= 0, 'Category barabar nathi.');
  must_(!due || /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(due), 'Due tarikh barabar nathi.');
  var o = { Title: title, Detail: str_(p.detail).slice(0, 1500), Category: cat, Priority: pr, DueAt: due, Notify: p.notify === false ? 'No' : 'Yes', UpdatedAt: now_() };
  if (str_(p.id)) {
    var t = idx_('WORK_TASKS', 'WTID')[str_(p.id)]; must_(t, 'Task malyo nahi.');
    Object.keys(o).forEach(function (k) { t[k] = o[k]; }); save_('WORK_TASKS', t);
    if (o.Notify === 'Yes') wtNote_(t.Staff, t.WTID, 'edit', 'Task badlayo: ' + title, '');
    audit_(ctx, 'WORKTASK_EDIT', 'WORK_TASKS', t.WTID, title);
    return { id: t.WTID };
  }
  var staff = (p.staff || []).map(str_).filter(function (x, i, a) { return x && a.indexOf(x) === i; }).slice(0, 10);
  must_(staff.length, 'Konne aapvo te pasand karo.');
  var names = all_('USERS').filter(function (u) { return u.Active === 'YES'; }).map(function (u) { return u.Name; });
  staff.forEach(function (s) { must_(names.indexOf(s) >= 0, 'Staff malyo nahi: ' + s); });
  var gid = nextId_('WTG'), ids = [];
  staff.forEach(function (s) {
    var id = nextId_('WTK'), r = {}; Object.keys(o).forEach(function (k) { r[k] = o[k]; });
    r.WTID = id; r.GroupID = gid; r.Status = 'Assigned'; r.Staff = s; r.CreatedBy = ctx.name; r.CreatedAt = now_();
    add_('WORK_TASKS', r); ids.push(id);
    if (o.Notify === 'Yes') wtNote_(s, id, 'new', 'Navu task: ' + title + (due ? ' (Due ' + due + ')' : ''), '');
    audit_(ctx, 'WORKTASK_ADD', 'WORK_TASKS', id, title + ' -> ' + s);
  });
  return { ids: ids };
}
function Wt_reassign_(ctx, p) {
  var t = idx_('WORK_TASKS', 'WTID')[str_(p.id)]; must_(t, 'Task malyo nahi.');
  var to = str_(p.staff), names = all_('USERS').filter(function (u) { return u.Active === 'YES'; }).map(function (u) { return u.Name; });
  must_(names.indexOf(to) >= 0, 'Staff malyo nahi.');
  var from = t.Staff; t.Staff = to; if (!wtFinal_(t.Status)) t.Status = 'Assigned'; t.AcceptedAt = ''; t.StartedAt = ''; t.UpdatedAt = now_(); save_('WORK_TASKS', t);
  if (t.Notify !== 'No') { wtNote_(to, t.WTID, 'new', 'Task tamne soupyu: ' + t.Title, ''); wtNote_(from, t.WTID, 'edit', 'Task bija ne soupyu: ' + t.Title, ''); }
  audit_(ctx, 'WORKTASK_REASSIGN', 'WORK_TASKS', t.WTID, from + ' -> ' + to);
  return { ok: true };
}
function Wt_cancel_(ctx, p) {
  var t = idx_('WORK_TASKS', 'WTID')[str_(p.id)]; must_(t, 'Task malyo nahi.');
  t.Status = 'Cancelled'; t.UpdatedAt = now_(); save_('WORK_TASKS', t);
  if (t.Notify !== 'No') wtNote_(t.Staff, t.WTID, 'edit', 'Task cancel thayu: ' + t.Title, '');
  audit_(ctx, 'WORKTASK_CANCEL', 'WORK_TASKS', t.WTID, t.Title);
  return { ok: true };
}
function Wt_del_(ctx, p) {
  var t = idx_('WORK_TASKS', 'WTID')[str_(p.id)]; must_(t, 'Task malyo nahi.');
  var id = t.WTID; t.WTID = '~' + id; save_('WORK_TASKS', t); audit_(ctx, 'WORKTASK_DEL', 'WORK_TASKS', id, t.Title);
  return { ok: true };
}
function Wt_status_(ctx, p) {
  var t = wtGet_(ctx, p.id), st = str_(p.status);
  must_(['Accepted', 'In Progress', 'On Hold', 'Completed'].indexOf(st) >= 0, 'Status barabar nathi.');
  must_(!wtFinal_(t.Status), 'Aa task purun / cancel thayu chhe.');
  var n = now_();
  t.Status = st; t.UpdatedAt = n;
  if (st === 'Accepted' && !t.AcceptedAt) t.AcceptedAt = n;
  if (st === 'In Progress') { if (!t.AcceptedAt) t.AcceptedAt = n; if (!t.StartedAt) t.StartedAt = n; }
  if (st === 'Completed') { t.DoneAt = n; if (!t.AcceptedAt) t.AcceptedAt = n; if (!t.StartedAt) t.StartedAt = n; }
  var rm = str_(p.remark).slice(0, 500); if (rm) { t.Remark = rm; add_('WORK_COMMENTS', { WCID: nextId_('WCM'), WTID: t.WTID, By: ctx.name, Text: rm, CreatedAt: n }); }
  save_('WORK_TASKS', t);
  if (st === 'Completed' && ctx.role === 'ADMIN') wtNote_(t.Staff, t.WTID, 'done', 'Admin e task puru mark karyu: ' + t.Title, '');
  else if (st === 'Completed') wtNote_('ADMIN', t.WTID, 'done', t.Staff + ' e task puru karyu: ' + t.Title, '');
  else if (st === 'Accepted' || st === 'In Progress') wtNote_('ADMIN', t.WTID, 'info', t.Staff + ': ' + st + ' - ' + t.Title, '');
  audit_(ctx, 'WORKTASK_STATUS', 'WORK_TASKS', t.WTID, st);
  return { ok: true };
}
function Wt_comment_(ctx, p) {
  var t = wtGet_(ctx, p.id), tx = str_(p.text).slice(0, 500); must_(tx, 'Remark lakho.');
  add_('WORK_COMMENTS', { WCID: nextId_('WCM'), WTID: t.WTID, By: ctx.name, Text: tx, CreatedAt: now_() });
  if (ctx.role !== 'ADMIN') wtNote_('ADMIN', t.WTID, 'info', ctx.name + ' remark: ' + tx.slice(0, 80), '');
  else wtNote_(t.Staff, t.WTID, 'info', 'Admin remark: ' + tx.slice(0, 80), '');
  return { ok: true };
}
function Wt_detail_(ctx, p) {
  var t = wtGet_(ctx, p.id);
  var cm = all_('WORK_COMMENTS').filter(function (c) { return c.WTID === t.WTID; }).map(function (c) { return { by: c.By, text: c.Text, at: String(c.CreatedAt || '').slice(0, 16) }; });
  var fl = all_('WORK_FILES').filter(function (f) { return f.WTID === t.WTID && String(f.WFID).charAt(0) !== '~'; }).map(function (f) { return { fid: f.WFID, kind: f.Kind, thumb: String(f.Thumb || ''), by: f.CreatedBy, at: String(f.CreatedAt || '').slice(0, 16) }; });
  return { task: wtOut_(t), comments: cm, files: fl };
}
function Wt_photoAdd_(ctx, p) {
  var t = wtGet_(ctx, p.id), kind = str_(p.kind);
  must_(kind === 'Assign' || kind === 'Done', 'Photo no prakar barabar nathi.');
  if (kind === 'Assign') must_(ctx.role === 'ADMIN', 'Fakt Admin task photo mukI shake.');
  var full = dataUrlParts_(p.dataUrl);
  must_(full.b64.length < 4000000, 'Photo bahu moto chhe.');
  must_(String(p.thumbUrl || '').length < 45000, 'Thumbnail bahu motu chhe.');
  var bytes = Utilities.base64Decode(full.b64), hash = md5hex_(bytes);
  var have = all_('WORK_FILES').filter(function (f) { return f.WTID === t.WTID && String(f.WFID).charAt(0) !== '~'; });
  for (var i = 0; i < have.length; i++) if (have[i].Hash === hash) return { duplicate: true, fid: have[i].WFID };
  must_(have.length < 12, 'Ek task ma vadhu ma vadhu 12 photo.');
  var folder = DriveApp.getFolderById(prop_('PHOTOS_FOLDER'));
  var file = folder.createFile(Utilities.newBlob(bytes, full.mime, t.WTID + '_' + Date.now() + (full.mime === 'image/png' ? '.png' : '.jpg')));
  var fid = nextId_('WFL');
  add_('WORK_FILES', { WFID: fid, WTID: t.WTID, Kind: kind, FileID: file.getId(), Hash: hash, Thumb: str_(p.thumbUrl), CreatedBy: ctx.name, CreatedAt: now_() });
  audit_(ctx, 'WORKTASK_PHOTO', 'WORK_TASKS', t.WTID, kind);
  return { fid: fid };
}
function Wt_photoFull_(ctx, p) {
  var f = idx_('WORK_FILES', 'WFID')[str_(p.fid)]; must_(f, 'Photo malyo nahi.');
  wtGet_(ctx, f.WTID);
  var b = DriveApp.getFileById(f.FileID).getBlob();
  return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
}
function Wt_notes_(ctx, p) {
  var me = ctx.role === 'ADMIN' ? 'ADMIN' : ctx.name;
  if (ctx.role !== 'ADMIN') {   // due-soon / overdue reminders for this staff member, once each
    var nowS = now_().slice(0, 16), soon = Utilities.formatDate(new Date(Date.now() + 24 * 3600 * 1000), tz_(), 'yyyy-MM-dd HH:mm');
    all_('WORK_TASKS').filter(function (r) { return wtLive_(r) && r.Staff === ctx.name && !wtFinal_(r.Status) && r.Notify !== 'No' && wtDue_(r.DueAt); }).forEach(function (r) {
      var d = wtDue_(r.DueAt);
      if (d < nowS) wtNote_(ctx.name, r.WTID, 'overdue', 'Late thayu: ' + r.Title + ' (Due ' + d + ')', 'over:' + r.WTID);
      else if (d <= soon) wtNote_(ctx.name, r.WTID, 'due', 'Due thava aavyu: ' + r.Title + ' (' + d + ')', 'due:' + r.WTID);
    });
  }
  var rows = all_('WORK_NOTES').filter(function (n) { return n.Staff === me; });
  rows.sort(function (a, b) { return a.WNID < b.WNID ? 1 : -1; });
  var unread = rows.filter(function (n) { return n.Read !== 'Yes'; }).length;
  return { unread: unread, rows: rows.slice(0, 30).map(function (n) { return { id: n.WNID, tid: n.WTID, kind: n.Kind, text: n.Text, read: n.Read === 'Yes', at: String(n.CreatedAt || '').slice(0, 16) }; }) };
}
function Wt_read_(ctx, p) {
  var me = ctx.role === 'ADMIN' ? 'ADMIN' : ctx.name, ids = (p.ids || []).map(str_), n = 0;
  all_('WORK_NOTES').forEach(function (r) { if (r.Staff === me && r.Read !== 'Yes' && (p.all || ids.indexOf(r.WNID) >= 0)) { r.Read = 'Yes'; save_('WORK_NOTES', r); n++; } });
  return { n: n };
}
function Wt_report_(ctx, p) {
  var m = {};
  all_('WORK_TASKS').filter(wtLive_).forEach(function (r) {
    var o = m[r.Staff] = m[r.Staff] || { staff: r.Staff, total: 0, done: 0, prog: 0, pending: 0, overdue: 0, onTime: 0, cancelled: 0 };
    var x = wtOut_(r); o.total++;
    if (r.Status === 'Completed') { o.done++; if (!x.due || x.done <= x.due) o.onTime++; }
    else if (r.Status === 'Cancelled') o.cancelled++;
    else if (r.Status === 'In Progress') o.prog++; else o.pending++;
    if (x.overdue) o.overdue++;
  });
  return { rows: Object.keys(m).map(function (k) { return m[k]; }) };
}
