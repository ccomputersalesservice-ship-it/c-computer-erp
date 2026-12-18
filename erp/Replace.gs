// Replacement register — warranty replacement of customer products (SSD etc). Own sheet REPLACE; never touches stock/cash.
var RPL_ST = ['Received', 'Sent to Company', 'Replacement Received', 'Given to Customer', 'Rejected'];
function Rpl_save_(ctx, p) {
  var name = str_(p.name), mo = str_(p.mobile).replace(/\D/g, '').slice(-10), date = str_(p.date) || today_();
  must_(name.length >= 2, 'Customer naam lakho.');
  must_(!mo || mo.length === 10, 'Mobile 10 ank no lakho.');
  must_(/^\d{4}-\d{2}-\d{2}$/.test(date), 'Tarikh barabar nathi.');
  var imgs = (p.images || []).filter(Boolean);
  must_(imgs.length <= 4, 'Vadhu ma vadhu 4 photo.');
  var id = nextId_('REP'), fids = [];
  if (imgs.length) {
    var folder = DriveApp.getFolderById(prop_('BILLS_FOLDER'));
    imgs.forEach(function (u, i) { var b = billParts_(str_(u)); fids.push(folder.createFile(Utilities.newBlob(Utilities.base64Decode(b.b64), b.mime, 'replace_' + id + '_' + (i + 1) + b.ext)).getId()); });
  }
  add_('REPLACE', { RepID: id, Date: date, CustName: name, Mobile: mo, Product: str_(p.product) || 'SSD', SizeGB: str_(p.size), Brand: str_(p.brand),
    BillNo: str_(p.billNo), OldSerial: str_(p.oldSerial), NewSerial: '', Status: 'Received', Company: str_(p.company), FileIDs: fids.join(','), Note: str_(p.note).slice(0, 300),
    Log: JSON.stringify([{ t: now_(), by: ctx.name, s: 'Received', ph: fids.length }]), CreatedBy: ctx.name, CreatedAt: now_() });
  audit_(ctx, 'rpl.save', 'REPLACE', id, name);
  return { id: id };
}
function Rpl_list_(ctx, p) {
  var q = str_(p.q).toLowerCase();
  return all_('REPLACE').slice().reverse().filter(function (x) {
    if (x.Status === 'Deleted') return false;
    return !q || (x.CustName + ' ' + x.Mobile + ' ' + x.BillNo + ' ' + x.OldSerial + ' ' + x.NewSerial + ' ' + x.RepID).toLowerCase().indexOf(q) >= 0;
  }).slice(0, 200).map(function (x) {
    return { id: x.RepID, date: x.Date, name: x.CustName, mobile: x.Mobile, product: x.Product, size: x.SizeGB, brand: x.Brand, billNo: x.BillNo,
      oldSerial: x.OldSerial, newSerial: x.NewSerial, status: x.Status, company: x.Company, note: x.Note, log: (function () { try { return JSON.parse(x.Log || '[]'); } catch (e) { return []; } })(), photos: x.FileIDs ? x.FileIDs.split(',').length : 0, by: x.CreatedBy };
  });
}
function Rpl_status_(ctx, p) {
  var x = idx_('REPLACE', 'RepID')[str_(p.id)]; must_(x, 'Replacement entry nathi malti.');
  var st = str_(p.status); must_(RPL_ST.indexOf(st) >= 0, 'Status pasand karo.');
  x.Status = st; if (str_(p.newSerial)) x.NewSerial = str_(p.newSerial); if (str_(p.company)) x.Company = str_(p.company);
  var imgs = (p.images || []).filter(Boolean), have = x.FileIDs ? x.FileIDs.split(',') : [];
  must_(have.length + imgs.length <= 10, 'Vadhu ma vadhu 10 photo.');
  if (imgs.length) {
    var folder = DriveApp.getFolderById(prop_('BILLS_FOLDER'));
    imgs.forEach(function (u, i) { var b = billParts_(str_(u)); have.push(folder.createFile(Utilities.newBlob(Utilities.base64Decode(b.b64), b.mime, 'replace_' + x.RepID + '_' + (have.length + 1) + b.ext)).getId()); });
    x.FileIDs = have.join(',');
  }
  var log = []; try { log = JSON.parse(x.Log || '[]'); } catch (e) { }
  log.push({ t: now_(), by: ctx.name, s: st, ns: str_(p.newSerial), co: str_(p.company), ph: imgs.length }); x.Log = JSON.stringify(log);
  save_('REPLACE', x); audit_(ctx, 'rpl.status', 'REPLACE', x.RepID, st);
  return { ok: true };
}
function Rpl_photo_(ctx, p) {
  var x = idx_('REPLACE', 'RepID')[str_(p.id)]; must_(x && x.FileIDs, 'Photo nathi.');
  return x.FileIDs.split(',').map(function (id) { var b = DriveApp.getFileById(id).getBlob(); return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()); });
}

// Admin only. Soft delete: the row and its photos stay in the sheet / Drive; it is only hidden from the list.
function Rpl_delete_(ctx, p) {
  must_(ctx.role === 'ADMIN', 'Only Admin can delete.');
  var x = idx_('REPLACE', 'RepID')[str_(p.id)]; must_(x && x.Status !== 'Deleted', 'Replacement entry nathi malti.');
  var log = []; try { log = JSON.parse(x.Log || '[]'); } catch (e) { }
  log.push({ t: now_(), by: ctx.name, s: 'Deleted', prev: x.Status }); x.Log = JSON.stringify(log); x.Status = 'Deleted';
  save_('REPLACE', x); audit_(ctx, 'rpl.delete', 'REPLACE', x.RepID, x.CustName);
  return { ok: true };
}
