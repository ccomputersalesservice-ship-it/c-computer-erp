/* ===== Team Orders / PC Build Orders: staff-assigned customer orders (separate new sheet TEAM_ORDERS; nothing existing is touched) ===== */
var TOR_ST = ['Pending', 'In Progress', 'Completed', 'Cancelled'], TOR_TY = ['PC Build', 'Laptop', 'Monitor', 'Service', 'CCTV', 'Printer', 'Other'];
function torD_(v) { return String(v || '').slice(0, 10); }
function torOut_(r) {
  var cfg = []; try { cfg = JSON.parse(r.Config || '[]'); } catch (e) { cfg = []; }
  return { id: r.TOID, customer: r.Customer, mobile: r.Mobile, type: r.Type, details: r.Details, assigned: r.AssignedTo, orderDate: torD_(r.OrderDate), targetDate: torD_(r.TargetDate), status: r.Status, serial: r.Serial, config: cfg, notes: r.Notes, by: r.CreatedBy, at: String(r.CreatedAt || '').slice(0, 16) };
}
function Tor_list_(ctx, p) {
  var rows = all_('TEAM_ORDERS').filter(function (r) { return String(r.TOID).charAt(0) !== '~'; }).map(torOut_);
  rows.sort(function (a, b) { return a.id < b.id ? 1 : -1; });
  var staff = all_('USERS').filter(function (u) { return u.Active === 'YES'; }).map(function (u) { return u.Name; });
  return { rows: rows, staff: staff, types: TOR_TY, statuses: TOR_ST };
}
function Tor_save_(ctx, p) {
  var name = str_(p.customer).slice(0, 80), mo = str_(p.mobile).replace(/\D/g, '').slice(-10), ty = str_(p.type) || 'PC Build', st = str_(p.status) || 'Pending';
  must_(name.length >= 2, 'Customer naam lakho.');
  must_(!mo || mo.length === 10, 'Mobile 10 ank no lakho.');
  must_(TOR_TY.indexOf(ty) >= 0, 'Order type barabar nathi.');
  must_(TOR_ST.indexOf(st) >= 0, 'Status barabar nathi.');
  var od = str_(p.orderDate) || today_(), td = str_(p.targetDate);
  must_(/^\d{4}-\d{2}-\d{2}$/.test(od), 'Order tarikh barabar nathi.');
  must_(!td || /^\d{4}-\d{2}-\d{2}$/.test(td), 'Target tarikh barabar nathi.');
  var cfg = (p.config || []).slice(0, 25).map(function (c) { return { c: str_(c.c).slice(0, 40), m: str_(c.m).slice(0, 120), q: Math.min(Math.max(Math.floor(Number(c.q)) || 1, 1), 999), s: str_(c.s).slice(0, 60) }; }).filter(function (c) { return c.c || c.m || c.s; });
  var o = { Customer: name, Mobile: mo, Type: ty, Details: str_(p.details).slice(0, 1500), AssignedTo: str_(p.assigned).slice(0, 60), OrderDate: od, TargetDate: td, Status: st, Serial: str_(p.serial).slice(0, 80), Config: JSON.stringify(cfg), Notes: str_(p.notes).slice(0, 1500), UpdatedAt: now_() };
  if (str_(p.id)) {
    var t = idx_('TEAM_ORDERS', 'TOID')[str_(p.id)]; must_(t, 'Order malyo nahi.');
    Object.keys(o).forEach(function (k) { t[k] = o[k]; }); save_('TEAM_ORDERS', t);
    audit_(ctx, 'TEAM_ORDER_EDIT', 'TEAM_ORDERS', t.TOID, name);
    return { id: t.TOID };
  }
  var id = nextId_('TOR'); o.TOID = id; o.CreatedBy = ctx.name; o.CreatedAt = now_();
  add_('TEAM_ORDERS', o); audit_(ctx, 'TEAM_ORDER_ADD', 'TEAM_ORDERS', id, name);
  return { id: id };
}
function Tor_status_(ctx, p) {
  var st = str_(p.status); must_(TOR_ST.indexOf(st) >= 0, 'Status barabar nathi.');
  var t = idx_('TEAM_ORDERS', 'TOID')[str_(p.id)]; must_(t, 'Order malyo nahi.');
  t.Status = st; t.UpdatedAt = now_(); save_('TEAM_ORDERS', t); audit_(ctx, 'TEAM_ORDER_STATUS', 'TEAM_ORDERS', t.TOID, st);
  return { ok: true };
}
function Tor_del_(ctx, p) {
  var t = idx_('TEAM_ORDERS', 'TOID')[str_(p.id)]; must_(t, 'Order malyo nahi.');
  var id = t.TOID; t.TOID = '~' + id; save_('TEAM_ORDERS', t); audit_(ctx, 'TEAM_ORDER_DEL', 'TEAM_ORDERS', id, t.Customer);
  return { ok: true };
}

/* ===== Price Compare saved lists (new sheet PRICE_COMPARES; admin only) ===== */
function Pcm_save_(ctx, p) {
  var cu = str_(p.customer).slice(0, 80), js = JSON.stringify({ v: (p.v || []).slice(0, 3).map(function (x) { return { n: str_(x.n).slice(0, 60), t: str_(x.t).slice(0, 12000) }; }), g: str_(p.g).slice(0, 10) });
  must_(cu.length >= 2, 'Customer naam lakho.');
  must_(js.length < 45000, 'List bahu moti chhe.');
  if (str_(p.id)) {
    var t = idx_('PRICE_COMPARES', 'PCID')[str_(p.id)]; must_(t, 'Compare malyu nahi.');
    t.Customer = cu; t.Json = js; save_('PRICE_COMPARES', t); audit_(ctx, 'PCOMPARE_EDIT', 'PRICE_COMPARES', t.PCID, cu);
    return { id: t.PCID };
  }
  var id = nextId_('PCM'); add_('PRICE_COMPARES', { PCID: id, Customer: cu, Json: js, CreatedBy: ctx.name, CreatedAt: now_() });
  audit_(ctx, 'PCOMPARE_ADD', 'PRICE_COMPARES', id, cu);
  return { id: id };
}
function Pcm_list_(ctx, p) {
  var rows = all_('PRICE_COMPARES').filter(function (r) { return String(r.PCID).charAt(0) !== '~'; }).map(function (r) {
    var d = {}; try { d = JSON.parse(r.Json || '{}'); } catch (e) { d = {}; }
    return { id: r.PCID, customer: r.Customer, v: d.v || [], g: d.g || 0, by: r.CreatedBy, at: String(r.CreatedAt || '').slice(0, 16) };
  });
  rows.sort(function (a, b) { return a.id < b.id ? 1 : -1; });
  return { rows: rows };
}
function Pcm_del_(ctx, p) {
  var t = idx_('PRICE_COMPARES', 'PCID')[str_(p.id)]; must_(t, 'Compare malyu nahi.');
  var id = t.PCID; t.PCID = '~' + id; save_('PRICE_COMPARES', t); audit_(ctx, 'PCOMPARE_DEL', 'PRICE_COMPARES', id, t.Customer);
  return { ok: true };
}

/* ===== Serial photos of PC Build parts (new sheet TEAM_ORDER_PHOTOS; old photo of the same part is only hidden, never deleted) ===== */
function Tor_photoAdd_(ctx, p) {
  var o = idx_('TEAM_ORDERS', 'TOID')[str_(p.id)]; must_(o, 'Order malyo nahi.');
  var part = Math.floor(Number(p.part)); must_(part >= 0 && part < 25, 'Part barabar nathi.');
  var full = dataUrlParts_(p.dataUrl);
  must_(full.b64.length < 4000000, 'Photo bahu moto chhe.');
  must_(String(p.thumbUrl || '').length < 45000, 'Thumbnail bahu motu chhe.');
  var bytes = Utilities.base64Decode(full.b64), hash = md5hex_(bytes);
  var have = all_('TEAM_ORDER_PHOTOS').filter(function (f) { return f.TOID === o.TOID && String(f.TPID).charAt(0) !== '~'; });
  for (var i = 0; i < have.length; i++) if (have[i].Hash === hash && Number(have[i].Part) === part) return { duplicate: true, tpid: have[i].TPID };
  must_(have.length < 40, 'Ek order ma vadhu ma vadhu 40 photo.');
  have.forEach(function (f) { if (Number(f.Part) === part) { var t = idx_('TEAM_ORDER_PHOTOS', 'TPID')[f.TPID]; t.TPID = '~' + f.TPID; save_('TEAM_ORDER_PHOTOS', t); } });
  var folder = DriveApp.getFolderById(prop_('PHOTOS_FOLDER'));
  var file = folder.createFile(Utilities.newBlob(bytes, full.mime, o.TOID + '_' + part + '_' + Date.now() + (full.mime === 'image/png' ? '.png' : '.jpg')));
  var id = nextId_('TPH');
  add_('TEAM_ORDER_PHOTOS', { TPID: id, TOID: o.TOID, Part: part, PartName: str_(p.partName).slice(0, 40), FileID: file.getId(), Hash: hash, Thumb: str_(p.thumbUrl), CreatedBy: ctx.name, CreatedAt: now_() });
  audit_(ctx, 'TEAM_ORDER_PHOTO', 'TEAM_ORDERS', o.TOID, str_(p.partName).slice(0, 40));
  return { tpid: id };
}
function Tor_photos_(ctx, p) {
  return all_('TEAM_ORDER_PHOTOS').filter(function (f) { return f.TOID === str_(p.id) && String(f.TPID).charAt(0) !== '~'; }).map(function (f) { return { tpid: f.TPID, part: Number(f.Part), thumb: String(f.Thumb || ''), by: f.CreatedBy }; });
}
function Tor_photoFull_(ctx, p) {
  var f = idx_('TEAM_ORDER_PHOTOS', 'TPID')[str_(p.tpid)]; must_(f, 'Photo malyo nahi.');
  var b = DriveApp.getFileById(f.FileID).getBlob();
  return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
}
