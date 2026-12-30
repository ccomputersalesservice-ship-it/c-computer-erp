/** BuildRec.gs - "Build Record": serial number or photo for every part of a system / set sold to a customer.
 *  Additive only: it uses its own two sheets (created on first use) and never touches existing records. */

var BREC_KINDS = ['SYSTEM', 'SET', 'CPU', 'LAPTOP', 'OTHER'];

function brecFile_(ctx, recId, part, dataUrl) {
  var full = dataUrlParts_(dataUrl);
  must_(full.b64.length < 4000000, 'Photo is too big. Try again (it should auto-shrink).');
  var bytes = Utilities.base64Decode(full.b64);
  var folder = DriveApp.getFolderById(prop_('PHOTOS_FOLDER'));
  var ext = full.mime === 'image/png' ? 'png' : 'jpg';
  return folder.createFile(Utilities.newBlob(bytes, full.mime, recId + '_' + String(part).replace(/[^A-Za-z0-9]+/g, '') + '_' + Date.now() + '.' + ext)).getId();
}
function brecCheckPart_(x, i) {
  var part = str_(x.part), serial = str_(x.serial).toUpperCase().replace(/\s+/g, '');
  must_(part && part.length <= 40, 'Part ' + (i + 1) + ': name is missing.');
  must_(serial.length <= 60, part + ': serial is too long.');
  must_(serial || x.dataUrl, part + ': enter the serial number or add a photo.');
  if (x.dataUrl) { dataUrlParts_(x.dataUrl); must_(String(x.thumbUrl || '').length < 45000, part + ': thumbnail too big.'); }
  return { part: part, serial: serial, brand: str_(x.brand).slice(0, 40), spec: str_(x.spec).slice(0, 60) };
}
function brecSerialTaken_(serial, exceptRec) {
  var hit = null;
  if (!serial) return null;
  all_('BREC_PARTS').forEach(function (p) { if (p.Status === 'Active' && p.Serial === serial && p.RecID !== exceptRec) hit = p; });
  if (!hit) return null;
  var r = idx_('BREC_MAIN', 'RecID')[hit.RecID] || {};
  return 'Serial ' + serial + ' is already in ' + hit.RecID + (r.CustName ? ' (' + r.CustName + ')' : '') + '.';
}
function Brec_create_(ctx, p) {
  var kind = str_(p.kind);
  must_(BREC_KINDS.indexOf(kind) >= 0, 'Choose what was sold.');
  var cname = str_(p.customer && p.customer.name), cmob = str_(p.customer && p.customer.mobile);
  must_(cname.length >= 2, 'Enter customer name.');
  var parts = (p.parts || []).slice(0, 30);
  must_(parts.length >= 1 || (p.empty === true && kind === 'OTHER'), 'Add at least one part.');   // empty record only for Biju / Part, made from Part Lagavyo
  var seen = {}, chk = parts.map(function (x, i) {
    var c = brecCheckPart_(x, i);
    if (c.serial) {
      must_(!seen[c.serial], 'Serial ' + c.serial + ' is typed twice.');
      seen[c.serial] = 1;
      var t = brecSerialTaken_(c.serial, ''); must_(!t, t);
    }
    return c;
  });
  var cid = '';
  if (cmob) cid = custUpsert_(ctx, { name: cname, mobile: cmob }).CustomerID;
  var id = nextId_('BRC'), now = now_();
  add_('BREC_MAIN', { RecID: id, Kind: kind, Title: str_(p.title).slice(0, 80), Brand: str_(p.brand).slice(0, 40), CustomerID: cid, CustName: cname.slice(0, 80), CustMobile: cmob.slice(0, 15), Note: str_(p.note).slice(0, 200), Status: 'Active', CreatedBy: ctx.name, CreatedAt: now, UpdatedAt: now });
  parts.forEach(function (x, i) {
    var c = chk[i], fid = x.dataUrl ? brecFile_(ctx, id, c.part, x.dataUrl) : '';
    add_('BREC_PARTS', { PartID: nextId_('BRP'), RecID: id, Part: c.part, Brand: c.brand, Spec: c.spec, Serial: c.serial, FileID: fid, Thumb: x.dataUrl ? str_(x.thumbUrl) : '', Status: 'Active', ChangedFrom: '', AddedBy: ctx.name, AddedAt: now, Note: '' });
  });
  audit_(ctx, 'BREC_CREATED', 'BREC', id, kind + ' ' + cname);
  return { recId: id };
}
function brecPartOut_(x) {
  return { partId: x.PartID, part: x.Part, brand: x.Brand, spec: x.Spec, serial: x.Serial, hasPhoto: !!x.FileID, thumb: x.Thumb || '', status: x.Status, changedFrom: x.ChangedFrom, note: x.Note, at: x.AddedAt, by: x.AddedBy };
}
function Brec_get_(ctx, p) {
  var r = idx_('BREC_MAIN', 'RecID')[str_(p.id)];
  must_(r && r.Status !== 'Deleted', 'Record not found.');
  var parts = all_('BREC_PARTS').filter(function (x) { return x.RecID === r.RecID; });
  return {
    recId: r.RecID, kind: r.Kind, title: r.Title, brand: r.Brand, customer: { id: r.CustomerID, name: r.CustName, mobile: r.CustMobile }, note: r.Note, status: r.Status, by: r.CreatedBy, createdAt: r.CreatedAt,
    parts: parts.filter(function (x) { return x.Status === 'Active' || (r.Status === 'Cancelled' && x.Status === 'Cancelled'); }).map(brecPartOut_),
    history: parts.filter(function (x) { return x.Status === 'Replaced'; }).map(brecPartOut_)
  };
}
function Brec_list_(ctx, p) {
  var q = str_(p.q).toLowerCase(), cnt = {};
  all_('BREC_PARTS').forEach(function (x) { if (x.Status !== 'Replaced') cnt[x.RecID] = (cnt[x.RecID] || 0) + 1; });
  return all_('BREC_MAIN').filter(function (r) {
    if (r.Status === 'Deleted') return false;
    return !q || (r.RecID + ' ' + r.Title + ' ' + r.Brand + ' ' + r.CustName + ' ' + r.CustMobile).toLowerCase().indexOf(q) >= 0;
  }).sort(function (a, b) { return a.RecID < b.RecID ? 1 : -1; }).slice(0, 100).map(function (r) {
    return { recId: r.RecID, kind: r.Kind, title: r.Title, customer: r.CustName, mobile: r.CustMobile, parts: cnt[r.RecID] || 0, status: r.Status, createdAt: r.CreatedAt, by: r.CreatedBy, hisab: r.HisabDone === 'YES' ? 'YES' : 'NO', hisabNote: r.HisabNote || '', hisabBy: r.HisabBy || '', hisabAt: r.HisabAt || '' };
  });
}
// owner / staff marks: is this sale already entered in the Hisab software? (YES / NO + note). Changes nothing else.
function Brec_hisab_(ctx, p) {
  var r = idx_('BREC_MAIN', 'RecID')[str_(p.id)];
  must_(r && r.Status !== 'Deleted', 'Record not found.');
  r.HisabDone = str_(p.done) === 'YES' ? 'YES' : 'NO'; r.HisabNote = str_(p.note).slice(0, 200); r.HisabBy = ctx.name; r.HisabAt = now_();
  save_('BREC_MAIN', r);
  audit_(ctx, 'BREC_HISAB', 'BREC', r.RecID, r.HisabDone + (r.HisabNote ? ' | ' + r.HisabNote : ''));
  return { recId: r.RecID, hisab: r.HisabDone, hisabNote: r.HisabNote };
}
// find by serial number (also part of a serial)
function Brec_find_(ctx, p) {
  var q = str_(p.q).toUpperCase().replace(/\s+/g, '');
  must_(q.length >= 3, 'Type at least 3 characters of the serial number.');
  var main = idx_('BREC_MAIN', 'RecID'), out = [];
  all_('BREC_PARTS').forEach(function (x) {
    if (x.Serial && x.Serial.indexOf(q) >= 0 && out.length < 30) {
      var r = main[x.RecID] || {};
      if (r.Status === 'Deleted') return;
      out.push({ recId: x.RecID, part: x.Part, brand: x.Brand, serial: x.Serial, status: x.Status, customer: r.CustName || '', mobile: r.CustMobile || '', date: x.AddedAt || r.CreatedAt || '', by: x.AddedBy || r.CreatedBy || '' });
    }
  });
  return out;
}
function Brec_photo_(ctx, p) {
  var x = idx_('BREC_PARTS', 'PartID')[str_(p.partId)];
  must_(x && x.FileID, 'Photo not found.');
  var b = DriveApp.getFileById(x.FileID).getBlob();
  return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
}
// replace one part (old row is kept as history, new row points to it)
function Brec_change_(ctx, p) {
  var old = idx_('BREC_PARTS', 'PartID')[str_(p.partId)];
  must_(old && old.Status === 'Active', 'Part not found.');
  must_((idx_('BREC_MAIN', 'RecID')[old.RecID] || {}).Status !== 'Cancelled', 'This record is cancelled.');
  var c = brecCheckPart_({ part: old.Part, brand: p.brand !== undefined ? p.brand : old.Brand, spec: p.spec !== undefined ? p.spec : old.Spec, serial: p.serial, dataUrl: p.dataUrl, thumbUrl: p.thumbUrl }, 0);
  if (c.serial) { var t = brecSerialTaken_(c.serial, ''); must_(!t, t); }
  var fid = p.dataUrl ? brecFile_(ctx, old.RecID, c.part, p.dataUrl) : '', now = now_();
  old.Status = 'Replaced'; old.Note = str_(p.note).slice(0, 120) || old.Note; save_('BREC_PARTS', old);
  add_('BREC_PARTS', { PartID: nextId_('BRP'), RecID: old.RecID, Part: c.part, Brand: c.brand, Spec: c.spec, Serial: c.serial, FileID: fid, Thumb: p.dataUrl ? str_(p.thumbUrl) : '', Status: 'Active', ChangedFrom: old.PartID, AddedBy: ctx.name, AddedAt: now, Note: '' });
  if (old.Serial) all_('PARTFIT').forEach(function (f) { if (f.Target === 'BREC' && f.TargetID === old.RecID && f.Serial === old.Serial && (f.Status === 'Serial Pending' || f.Status === 'Purchase Pending')) { f.Status = 'Replaced'; save_('PARTFIT', f); } });
  var r = idx_('BREC_MAIN', 'RecID')[old.RecID]; r.UpdatedAt = now; save_('BREC_MAIN', r);
  audit_(ctx, 'BREC_PART_CHANGED', 'BREC', old.RecID, c.part + ' ' + (old.Serial || 'photo') + ' -> ' + (c.serial || 'photo'));
  return { recId: old.RecID };
}

// add more parts to an existing record later (example: mouse / monitor that arrive after the sale). Old parts are not touched.
function Brec_add_(ctx, p) {
  var r = idx_('BREC_MAIN', 'RecID')[str_(p.id)];
  must_(r, 'Record not found.');
  must_(r.Status !== 'Cancelled', 'This record is cancelled.');
  var parts = (p.parts || []).slice(0, 10);
  must_(parts.length >= 1, 'Add at least one part.');
  var have = all_('BREC_PARTS').filter(function (x) { return x.RecID === r.RecID && x.Status === 'Active'; }).length;
  must_(have + parts.length <= 40, 'Too many parts in one record.');
  var seen = {}, chk = parts.map(function (x, i) {
    var c = brecCheckPart_(x, i);
    if (c.serial) { must_(!seen[c.serial], 'Serial ' + c.serial + ' is typed twice.'); seen[c.serial] = 1; var t = brecSerialTaken_(c.serial, ''); must_(!t, t); }
    return c;
  });
  var now = now_();
  parts.forEach(function (x, i) {
    var c = chk[i], fid = x.dataUrl ? brecFile_(ctx, r.RecID, c.part, x.dataUrl) : '';
    add_('BREC_PARTS', { PartID: nextId_('BRP'), RecID: r.RecID, Part: c.part, Brand: c.brand, Spec: c.spec, Serial: c.serial, FileID: fid, Thumb: x.dataUrl ? str_(x.thumbUrl) : '', Status: 'Active', ChangedFrom: '', AddedBy: ctx.name, AddedAt: now, Note: 'Added later' });
  });
  r.UpdatedAt = now; save_('BREC_MAIN', r);
  audit_(ctx, 'BREC_PART_ADDED', 'BREC', r.RecID, chk.map(function (c) { return c.part; }).join(', '));
  return { recId: r.RecID };
}
// cancel a record (not a delete): everything stays for history, its serial numbers become free again. Admin only.
/* change the customer name / mobile on a Build Record (owner only). The old name and mobile are kept in the record's Note and in the audit log; the CUSTOMERS list is not changed. */
function Brec_cust_(ctx, p) {
  var r = idx_('BREC_MAIN', 'RecID')[str_(p.id)];
  must_(r, 'Record not found.');
  var n = str_(p.name), m = str_(p.mobile).replace(/\D/g, '').slice(-10);
  must_(n.length >= 2, 'Customer nu naam lakho.');
  must_(!m || m.length === 10, 'Mobile 10 aankda no lakho.');
  var oldM = String(r.CustMobile || ''), old = (r.CustName || '-') + (oldM ? ' / ' + oldM : '');
  if (n === r.CustName && m === oldM) return { recId: r.RecID, same: true };
  var cid = '';
  if (m) all_('CUSTOMERS').forEach(function (x) { if (String(x.Mobile) === m) cid = x.CustomerID; });   // link only; the customer list is not edited
  r.Note = ((r.Note ? r.Note + ' | ' : '') + 'Juno customer: ' + old + ' (' + ctx.name + ', ' + now_() + ')').slice(0, 1000);
  r.CustName = n.slice(0, 80); r.CustMobile = m; r.CustomerID = cid; r.UpdatedAt = now_();
  save_('BREC_MAIN', r);
  audit_(ctx, 'BREC_CUSTOMER_CHANGED', 'BREC', r.RecID, (old + ' -> ' + n + (m ? ' / ' + m : '')).slice(0, 200));
  return { recId: r.RecID };
}
function Brec_cancel_(ctx, p) {
  var r = idx_('BREC_MAIN', 'RecID')[str_(p.id)];
  must_(r, 'Record not found.');
  must_(r.Status !== 'Cancelled', 'Already cancelled.');
  var why = str_(p.reason);
  must_(why.length >= 2, 'Write the reason.');
  var now = now_();
  all_('BREC_PARTS').forEach(function (x) { if (x.RecID === r.RecID && x.Status === 'Active') { x.Status = 'Cancelled'; save_('BREC_PARTS', x); } });
  r.Status = 'Cancelled'; r.UpdatedAt = now;
  r.Note = (r.Note ? r.Note + ' | ' : '') + 'CANCELLED: ' + why.slice(0, 100);
  save_('BREC_MAIN', r);
  audit_(ctx, 'BREC_CANCELLED', 'BREC', r.RecID, why.slice(0, 100));
  return { recId: r.RecID };
}

// delete a record from the app (admin only). The rows are kept in the Sheet marked Deleted, so nothing is lost for good; its serial numbers become free.
function Brec_delete_(ctx, p) {
  var r = idx_('BREC_MAIN', 'RecID')[str_(p.id)];
  must_(r && r.Status !== 'Deleted', 'Record not found.');
  var now = now_();
  all_('BREC_PARTS').forEach(function (x) { if (x.RecID === r.RecID && x.Status !== 'Deleted') { x.Status = 'Deleted'; save_('BREC_PARTS', x); } });
  r.Note = (r.Note ? r.Note + ' | ' : '') + 'DELETED by ' + ctx.name + ' ' + now + (str_(p.reason) ? ': ' + str_(p.reason).slice(0, 100) : '');
  r.Status = 'Deleted'; r.UpdatedAt = now; save_('BREC_MAIN', r);
  audit_(ctx, 'BREC_DELETED', 'BREC', r.RecID, str_(p.reason).slice(0, 100));
  return { recId: r.RecID };
}

// Hisab sale bill checked by owner -> take the sold items out of ERP stock. Only once per record.
// serials fitted in a Build Record (used by stock minus)
function brParts_(rid) { return all_('BREC_PARTS').filter(function (x) { return x.RecID === rid && str_(x.Serial); }).map(function (x) { return str_(x.Serial); }); }
function Brec_stockout_(ctx, p) {
  var r = idx_('BREC_MAIN', 'RecID')[str_(p.id)];
  must_(r && r.Status !== 'Deleted' && r.Status !== 'Cancelled', 'Record not found.');
  var done = all_('STOCK_MOVEMENTS').some(function (m) { return m.Type === 'HISAB_OUT' && m.RefID === r.RecID; });
  must_(!done, 'Aa record nu stock pehla j minus thai gayu chhe.');
  var lines = (p.lines || []).slice(0, 40);
  must_(lines.length >= 1, 'Koi item nathi.');
  var need = {}, ser = {};
  lines.forEach(function (l) {
    var pid = str_(l.productId), prod = productById_(pid), q = Math.floor(num_(l.qty));
    must_(prod, 'Product not found.'); must_(q >= 1 && q <= 100, 'Qty barabar nathi: ' + prod.Name);
    need[pid] = (need[pid] || 0) + q;
    if (str_(l.serial)) { ser[pid] = (ser[pid] || []).concat(String(l.serial).split(/[,\s]+/).filter(Boolean)); }
  });
  var plan = [];
  Object.keys(need).forEach(function (pid) {
    var prod = productById_(pid), q = need[pid], s = stk_(pid);
    must_(s.Available >= q, 'Stock ochu chhe: ' + prod.Name + ' (stock ' + s.Available + ', joiye ' + q + ').');
    if (prod.TrackingType === 'QTY') { plan.push({ pid: pid, qty: q, items: null, name: prod.Name }); return; }
    var items = [], used = {};
    var bad = [];
    (ser[pid] || []).forEach(function (sn) { var it = findItem_(sn); if (it && it.ProductID === pid && it.Status === 'Available' && !used[it.ItemID] && items.length < q) { items.push(it); used[it.ItemID] = 1; } else if (!(it && it.ProductID === pid && it.Status === 'Available')) bad.push(sn); });
    // 29 Dec: a bill serial that is not an Available piece of this product stops the stock minus (before: another random piece was marked Sold)
    must_(!bad.length, 'Aa serial stock ma Available nathi: ' + bad.slice(0, 5).join(', ') + ' (' + prod.Name + '). Serial sacho karo, pachhi stock minus karo.');
    // no serial on the bill: first the pieces fitted in this Build Record, then any Available piece
    if (items.length < q) brParts_(r.RecID).forEach(function (sn) { var it = findItem_(sn); if (it && items.length < q && it.ProductID === pid && it.Status === 'Available' && !used[it.ItemID]) { items.push(it); used[it.ItemID] = 1; } });
    all_('SERIAL_REGISTER').forEach(function (it) { if (items.length < q && it.ProductID === pid && it.Status === 'Available' && !used[it.ItemID]) { items.push(it); used[it.ItemID] = 1; } });
    must_(items.length >= q, 'Serial item pura nathi: ' + prod.Name);
    plan.push({ pid: pid, qty: q, items: items, name: prod.Name });
  });
  var out = [];
  plan.forEach(function (x) {
    if (!x.items) stockOp_(ctx, { pid: x.pid, type: 'HISAB_OUT', qty: x.qty, ref: r.RecID, note: 'Hisab bill ' + r.RecID });
    else x.items.forEach(function (it) { itemStatus_(it, 'Sold', { BuildID: r.RecID }); stockOp_(ctx, { pid: x.pid, type: 'HISAB_OUT', qty: 1, itemId: it.ItemID, mfr: it.MfrSerial, ref: r.RecID, note: 'Hisab bill ' + r.RecID }); });
    out.push({ name: x.name, qty: x.qty });
  });
  audit_(ctx, 'BREC_STOCKOUT', 'BREC', r.RecID, out.map(function (o) { return o.name + ' x' + o.qty; }).join(', ').slice(0, 300));
  return { recId: r.RecID, out: out };
}
// has the stock of this record already been taken out? (used by the screen)
function Brec_stockdone_(ctx, p) {
  return { done: all_('STOCK_MOVEMENTS').some(function (m) { return m.Type === 'HISAB_OUT' && m.RefID === str_(p.id); }) };
}

// add or change only the photo of an active part (serial, brand, spec stay the same). The old photo file stays in Drive; its id is written in the audit log.
function Brec_setPhoto_(ctx, p) {
  var x = idx_('BREC_PARTS', 'PartID')[str_(p.partId)];
  must_(x && x.Status === 'Active', 'Part not found.');
  must_((idx_('BREC_MAIN', 'RecID')[x.RecID] || {}).Status !== 'Cancelled', 'This record is cancelled.');
  must_(p.dataUrl, 'Photo nakho.');
  dataUrlParts_(p.dataUrl); must_(String(p.thumbUrl || '').length < 45000, 'Thumbnail too big.');
  var oldF = x.FileID || '', fid = brecFile_(ctx, x.RecID, x.Part, p.dataUrl);
  x.FileID = fid; x.Thumb = str_(p.thumbUrl); save_('BREC_PARTS', x);
  var r = idx_('BREC_MAIN', 'RecID')[x.RecID]; if (r) { r.UpdatedAt = now_(); save_('BREC_MAIN', r); }
  audit_(ctx, 'BREC_PHOTO_SET', 'BREC', x.RecID, x.Part + ' ' + x.PartID + (oldF ? ' old photo file ' + oldF : ' (pehla photo nahotu)'));
  return { partId: x.PartID, thumb: x.Thumb };
}
