/* ===== License Keys (inside ERP, admin only; new sheet LICENSES; nothing existing is touched) ===== */
var LIC_ST = ['Active', 'Inactive'];
function licOut_(r) {
  return { id: r.LID, customer: r.Customer, mobile: r.Mobile, software: r.Software, version: r.Version, ltype: r.LicType, key: r.LicKey, purchase: String(r.PurchaseDate || '').slice(0, 10), activation: String(r.ActivationDate || '').slice(0, 10), expiry: String(r.ExpiryDate || '').slice(0, 10), noExpiry: r.NoExpiry === 'Yes', pc: r.PCName, serial: r.PCSerial, sys: r.SysType, amount: Number(r.Amount) || 0, notes: r.Notes, status: r.Status || 'Active', by: r.CreatedBy, at: String(r.CreatedAt || '').slice(0, 16) };
}
function Lic_seed_() {
  if (prop_('LIC_SEEDED')) return;
  props_().setProperty('LIC_SEEDED', '1');
  if (all_('LICENSES').length) return;
  [['bhargav lalita', '9737246574', 'coral', '2023', 'Lifetime', 'DE24R27-M4PHUV7-DFSLHHF-WHCH8NE', '2026-12-08', 'hp vali systeam che biji key che 2time nakhe ci che'],
   ['ustav', '6355605095', 'coral', '2023', 'Lifetime', '', '2026-12-08', 'i5 8gen 33500 new akvelu che te']].forEach(function (x) {
    add_('LICENSES', { LID: nextId_('LIC'), Customer: x[0], Mobile: x[1], Software: x[2], Version: x[3], LicType: x[4], LicKey: x[5], PurchaseDate: x[6], ActivationDate: x[6], ExpiryDate: '', NoExpiry: 'Yes', PCName: '', PCSerial: '', SysType: '', Amount: 0, Notes: x[7], Status: 'Active', CreatedBy: 'Old License Manager', CreatedAt: now_(), UpdatedAt: now_() });
  });
}
function Lic_list_(ctx, p) {
  Lic_seed_();
  var rows = all_('LICENSES').filter(function (r) { return String(r.LID).charAt(0) !== '~'; }).map(licOut_);
  rows.sort(function (a, b) { return a.id < b.id ? 1 : -1; });
  return { rows: rows };
}
function Lic_save_(ctx, p) {
  var cu = str_(p.customer).slice(0, 80), mo = str_(p.mobile).replace(/\D/g, '').slice(-10), sw = str_(p.software).slice(0, 80), st = str_(p.status) || 'Active', ne = p.noExpiry ? 'Yes' : 'No';
  must_(cu.length >= 2, 'Customer naam lakho.');
  must_(mo.length === 10, 'Mobile 10 ank no lakho.');
  must_(sw.length >= 2, 'Software nu naam lakho.');
  must_(LIC_ST.indexOf(st) >= 0, 'Status barabar nathi.');
  var ds = ['purchase', 'activation', 'expiry'].map(function (k) { var v = str_(p[k]); must_(!v || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Tarikh barabar nathi.'); return v; });
  var o = { Customer: cu, Mobile: mo, Software: sw, Version: str_(p.version).slice(0, 40), LicType: str_(p.ltype).slice(0, 40), LicKey: str_(p.key).slice(0, 250), PurchaseDate: ds[0], ActivationDate: ds[1], ExpiryDate: ne === 'Yes' ? '' : ds[2], NoExpiry: ne, PCName: str_(p.pc).slice(0, 80), PCSerial: str_(p.serial).slice(0, 80), SysType: str_(p.sys).slice(0, 40), Amount: Number(p.amount) || 0, Notes: str_(p.notes).slice(0, 1500), Status: st, UpdatedAt: now_() };
  if (str_(p.id)) {
    var t = idx_('LICENSES', 'LID')[str_(p.id)]; must_(t, 'License malyu nahi.');
    Object.keys(o).forEach(function (k) { t[k] = o[k]; }); save_('LICENSES', t);
    audit_(ctx, 'LICENSE_EDIT', 'LICENSES', t.LID, cu + ' / ' + sw);
    return { id: t.LID };
  }
  var id = nextId_('LIC'); o.LID = id; o.CreatedBy = ctx.name; o.CreatedAt = now_();
  add_('LICENSES', o); audit_(ctx, 'LICENSE_ADD', 'LICENSES', id, cu + ' / ' + sw);
  return { id: id };
}
function Lic_del_(ctx, p) {
  var t = idx_('LICENSES', 'LID')[str_(p.id)]; must_(t, 'License malyu nahi.');
  var id = t.LID; t.LID = '~' + id; save_('LICENSES', t); audit_(ctx, 'LICENSE_DEL', 'LICENSES', id, t.Customer);
  return { ok: true };
}

/* ===== License photos (PC photo + Activation photo). New sheet LICENSES_PHOTOS; files go in the existing private Photos folder. Nothing existing is touched. ===== */
var LPH_KIND = ['PC Photo', 'Activation Photo'];
function Lic_photos_(ctx, p) {
  var id = str_(p.id);
  var rows = all_('LICENSES_PHOTOS').filter(function (r) { return r.LID === id && String(r.LPID).charAt(0) !== '~'; });
  return { rows: rows.map(function (r) { return { pid: r.LPID, kind: r.Kind, thumb: String(r.Thumb || ''), by: r.CreatedBy, at: String(r.CreatedAt || '').slice(0, 16) }; }) };
}
function Lic_photoAdd_(ctx, p) {
  var id = str_(p.id), kind = str_(p.kind);
  must_(idx_('LICENSES', 'LID')[id], 'License malyu nahi.');
  must_(LPH_KIND.indexOf(kind) >= 0, 'Photo no prakar barabar nathi.');
  var full = dataUrlParts_(p.dataUrl);
  must_(full.b64.length < 4000000, 'Photo bahu moto chhe.');
  must_(String(p.thumbUrl || '').length < 45000, 'Thumbnail bahu motu chhe.');
  var bytes = Utilities.base64Decode(full.b64), hash = md5hex_(bytes);
  var have = all_('LICENSES_PHOTOS').filter(function (r) { return r.LID === id && String(r.LPID).charAt(0) !== '~'; });
  for (var i = 0; i < have.length; i++) if (have[i].Hash === hash) return { duplicate: true, pid: have[i].LPID };
  must_(have.length < 10, 'Ek license ma vadhu ma vadhu 10 photo.');
  var folder = DriveApp.getFolderById(prop_('PHOTOS_FOLDER'));
  var file = folder.createFile(Utilities.newBlob(bytes, full.mime, id + '_' + Date.now() + (full.mime === 'image/png' ? '.png' : '.jpg')));
  var pid = nextId_('LPH');
  add_('LICENSES_PHOTOS', { LPID: pid, LID: id, Kind: kind, FileID: file.getId(), Hash: hash, Thumb: str_(p.thumbUrl), CreatedBy: ctx.name, CreatedAt: now_() });
  audit_(ctx, 'LICENSE_PHOTO_ADD', 'LICENSES', id, kind);
  return { pid: pid };
}
function Lic_photoFull_(ctx, p) {
  var t = idx_('LICENSES_PHOTOS', 'LPID')[str_(p.pid)]; must_(t, 'Photo malyo nahi.');
  var b = DriveApp.getFileById(t.FileID).getBlob();
  return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
}
function Lic_photoDel_(ctx, p) {   // soft delete only: the row is hidden, the Drive file is kept
  var t = idx_('LICENSES_PHOTOS', 'LPID')[str_(p.pid)]; must_(t, 'Photo malyo nahi.');
  var id = t.LPID; t.LPID = '~' + id; save_('LICENSES_PHOTOS', t); audit_(ctx, 'LICENSE_PHOTO_DEL', 'LICENSES', t.LID, id);
  return { ok: true };
}
