/** PartFit.gs - one-tap "Part Lagavyo": scan serial -> pick Service job / Build Record / Walk-in -> Done.
 *  New sheet PARTFIT only (creates itself). Existing data is never edited except through the same stock/order helpers the normal screens use. */
var PF_TARGETS = ['SERVICE', 'BREC', 'WALKIN'];
function pfWarrantyUntil_(months) {
  months = Math.max(0, Math.min(60, Math.floor(num_(months))));
  if (!months) return '';
  var d = new Date(); d.setMonth(d.getMonth() + months);
  return Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd');
}
function pfWalkinCustomer_(ctx, c) {
  c = c || {};
  if (str_(c.mobile) || str_(c.name)) return custUpsert_(ctx, c);
  var hit = null;
  all_('CUSTOMERS').forEach(function (x) { if (x.Name === 'WALK-IN') hit = x; });
  return hit || add_('CUSTOMERS', { CustomerID: nextId_('CUS'), Name: 'WALK-IN', Mobile: '0000000000', Address: '', CreatedAt: now_() });
}
function pfTarget_(p) {
  var kind = str_(p.target);
  must_(PF_TARGETS.indexOf(kind) >= 0, 'Kya lagavyo te pasand karo (Service / Build Record / Walk-in).');
  var t = { kind: kind, id: '', name: str_(p.custName), mobile: str_(p.custMobile) };
  if (kind === 'SERVICE') {
    must_(str_(p.targetId), 'Service job pasand karo.');
    t.id = str_(p.targetId);
  } else if (kind === 'BREC') {
    var r = idx_('BREC_MAIN', 'RecID')[str_(p.targetId)];
    must_(r && r.Status !== 'Cancelled' && r.Status !== 'Deleted', 'Build Record malyo nahi.');
    t.id = r.RecID; t.name = t.name || r.CustName; t.mobile = t.mobile || r.CustMobile;
  }
  return t;
}
// attach one real item (serial) to the target. Returns the id of what was created (order / build record part).
// walk-in sale must have a price (staff may enter the selling price; cost/profit stay hidden). No Rs 0 bills.
function pfSale_(ctx, cust, prod, it, p, note) {
  var price = num_(p.price); must_(price > 0, 'Walk-in ma price nakho (Rs 0 no bill na bane).'); must_(price < 100000000, 'Price barabar nathi.');
  var o = Ord_create_(ctx, { customerId: cust.CustomerID, status: 'Reserved', note: note, lines: [it ? { productId: prod.ProductID, itemId: it.ItemID } : { productId: prod.ProductID, qty: 1 }] });
  all_('SALES_ITEMS').forEach(function (l) { if (l.OrderID === o.orderId) { l.UnitPrice = price; save_('SALES_ITEMS', l); } });
  var so = idx_('SALES_ORDERS', 'OrderID')[o.orderId]; so.Total = price * 1; so.UpdatedAt = now_(); save_('SALES_ORDERS', so);
  Ord_status_(ctx, { orderId: o.orderId, status: 'Delivered' });
  return o.orderId;
}
function pfAttach_(ctx, it, prod, t, p) {
  if (t.kind === 'WALKIN') {
    var cust = pfWalkinCustomer_(ctx, { name: t.name, mobile: t.mobile });
    return pfSale_(ctx, cust, prod, it, p, 'Part Lagavyo');
  }
  if (t.kind === 'SERVICE') {
    stockOp_(ctx, { pid: prod.ProductID, type: 'HISAB_OUT', qty: 1, itemId: it.ItemID, mfr: it.MfrSerial, ref: t.id, note: 'Part Lagavyo (service)' });
    itemStatus_(it, 'Sold', { OrderID: t.id });
    return t.id;
  }
  // BREC: part row only; stock minus stays in the existing Hisab step (avoids double minus)
  Brec_add_(ctx, { id: t.id, parts: [{ part: prod.Category || 'Part', brand: prod.Brand || '', spec: prod.Name.slice(0, 60), serial: it.MfrSerial || it.ItemID, dataUrl: str_(p.photo), thumbUrl: str_(p.thumb) }] });
  return t.id;
}
function pfRow_(f) {
  return { id: f.FitID, date: String(f.CreatedAt || '').slice(0, 16), serial: f.Serial, product: f.ProductName, target: f.Target, targetId: f.TargetID, cust: f.CustName, mobile: f.CustMobile,
    months: f.WarrantyMonths, until: f.WarrantyUntil, status: f.Status, staff: f.Staff, orderId: f.RefID, note: f.Note, pid: f.ProductID || '', ph: !!f.FileID };
}
// the photo taken while fitting the part (read only); staff can open only their own
function Part_photo_(ctx, p) {
  var f = idx_('PARTFIT', 'FitID')[str_(p.id)];
  must_(f && f.FileID, 'Photo nathi.');
  must_(ctx.role === 'ADMIN' || ctx.role === 'ACCOUNTS' || f.Staff === ctx.name, 'Aa part bija staff no che.');
  var b = DriveApp.getFileById(f.FileID).getBlob();
  return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
}
function Part_fit_(ctx, p) {
  var t = pfTarget_(p), code = str_(p.code), months = p.months === undefined || p.months === '' ? 12 : num_(p.months);
  if (t.kind === 'WALKIN') must_(num_(p.price) > 0, 'Walk-in ma price nakho (Rs 0 no bill na bane).');
  var it = null, prod = null, status = 'Done', ref = '';
  if (code) {
    it = findItem_(code);
    if (!it && p.purchasePending === true && t.kind === 'BREC') {   // serial not in stock yet: purchase entry is still pending. Part goes on the Build Record now; it links itself when the serial reaches stock.
      status = 'Purchase Pending'; code = code.toUpperCase().replace(/\s+/g, '');
      prod = { ProductID: '', Name: 'Serial ' + code + ' (Purchase Pending)' };
      Brec_add_(ctx, { id: t.id, parts: [{ part: 'Part', brand: '', spec: 'Purchase Pending', serial: code, dataUrl: str_(p.photo), thumbUrl: str_(p.thumb) }] });
      ref = t.id;
    } else {
    must_(it, 'Aa serial stock ma nathi. Serial barabar chhe? Purchase entry baki hoy to Admin ne kaho.');
    prod = idx_('PRODUCT_MASTER', 'ProductID')[it.ProductID];
    must_(it.Status === 'Available', 'Aa serial vaparai gayo chhe (' + it.Status + (it.OrderID ? ' / ' + it.OrderID : '') + ').');
    ref = pfAttach_(ctx, it, prod, t, p);
    }
  } else {
    prod = idx_('PRODUCT_MASTER', 'ProductID')[str_(p.productId)];
    must_(prod, 'Serial scan karo, athva photo valo rasto vapro ane product pasand karo.');
    must_(str_(p.photo), 'Serial na hoy to part no photo levo farjiyat chhe.');
    if (prod.TrackingType === 'QTY') {
      if (t.kind === 'BREC') Brec_add_(ctx, { id: t.id, parts: [{ part: prod.Category || 'Part', brand: prod.Brand || '', spec: prod.Name.slice(0, 60), serial: '', dataUrl: p.photo, thumbUrl: p.thumb }] });
      else if (t.kind === 'WALKIN') {
        var cust = pfWalkinCustomer_(ctx, { name: t.name, mobile: t.mobile });
        ref = pfSale_(ctx, cust, prod, null, p, 'Part Lagavyo (photo)');
      } else { stockOp_(ctx, { pid: prod.ProductID, type: 'HISAB_OUT', qty: 1, ref: t.id, note: 'Part Lagavyo (service)' }); ref = t.id; }
    } else {
      status = 'Serial Pending';   // serial item needed but not known yet: nothing is taken from stock until the serial comes
    }
  }
  var fid = nextId_('PFT'), fileId = '';
  if (str_(p.photo)) {
    try { var b = billParts_(str_(p.photo)); fileId = DriveApp.getFolderById(prop_('BILLS_FOLDER')).createFile(Utilities.newBlob(Utilities.base64Decode(b.b64), b.mime, 'partfit_' + fid + b.ext)).getId(); } catch (e) { fileId = ''; }
  }
  add_('PARTFIT', { FitID: fid, Serial: it ? (it.MfrSerial || it.ItemID) : (status === 'Purchase Pending' ? code : ''), ItemID: it ? it.ItemID : '', ProductID: prod.ProductID, ProductName: prod.Name, Target: t.kind, TargetID: t.id,
    CustName: t.name, CustMobile: t.mobile, WarrantyMonths: months, WarrantyUntil: status === 'Done' ? pfWarrantyUntil_(months) : '', Status: status, Staff: ctx.name, RefID: ref, FileID: fileId,
    Note: str_(p.note).slice(0, 200), Price: t.kind === 'WALKIN' ? num_(p.price) : '', CreatedAt: now_(), DoneAt: status === 'Done' ? now_() : '' });
  if (status === 'Serial Pending' || status === 'Purchase Pending') {
    var tid = nextId_('WTK'), pp = status === 'Purchase Pending';
    add_('WORK_TASKS', { WTID: tid, GroupID: nextId_('WTG'), Title: (pp ? 'Purchase Pending: serial ' + code : 'Serial Pending: ' + prod.Name), Detail: fid + ' - ' + t.kind + ' ' + t.id + ' ' + t.name + (pp ? '. Purchase entry karo, serial aapoaap jodai jase.' : '. Aaje j serial nakho.'), Category: 'Stock', Priority: 'High',
      DueAt: today_() + ' 23:59', Notify: 'Yes', UpdatedAt: now_(), Status: 'Assigned', Staff: ctx.name, CreatedBy: ctx.name, CreatedAt: now_() });
    wtNote_(ctx.name, tid, 'new', (pp ? 'Purchase Pending: serial ' + code + ' - purchase entry karo.' : 'Serial Pending: ' + prod.Name + ' - aaje j serial nakho.'), '');
  }
  audit_(ctx, 'PART_FIT', 'PARTFIT', fid, prod.Name + ' -> ' + t.kind + ' ' + t.id + ' ' + status);
  return { id: fid, status: status, until: status === 'Done' ? pfWarrantyUntil_(months) : '', ref: ref };
}
// Staff types the serial that was pending: the real attach happens now.
function Part_serial_(ctx, p) {
  var f = idx_('PARTFIT', 'FitID')[str_(p.id)];
  must_(f && f.Status === 'Serial Pending', 'Aa entry Serial Pending nathi.');
  var it = findItem_(str_(p.code));
  must_(it, 'Aa serial stock ma nathi. Serial barabar chhe? Purchase entry baki hoy to Admin ne kaho.');
  must_(it.ProductID === f.ProductID, 'Aa serial bija product no chhe.');
  must_(it.Status === 'Available', 'Aa serial vaparai gayo chhe (' + it.Status + ').');
  var prod = idx_('PRODUCT_MASTER', 'ProductID')[it.ProductID];
  var t = { kind: f.Target, id: f.TargetID, name: f.CustName, mobile: f.CustMobile };
  f.RefID = pfAttach_(ctx, it, prod, t, { price: f.Price });
  f.Serial = it.MfrSerial || it.ItemID; f.ItemID = it.ItemID; f.Status = 'Done'; f.DoneAt = now_(); f.WarrantyUntil = pfWarrantyUntil_(f.WarrantyMonths);
  save_('PARTFIT', f);
  all_('WORK_TASKS').forEach(function (w) { if (w.Status !== 'Completed' && String(w.Detail).indexOf(f.FitID + ' ') === 0) { w.Status = 'Completed'; w.DoneAt = now_(); w.UpdatedAt = now_(); save_('WORK_TASKS', w); } });
  audit_(ctx, 'PART_SERIAL_DONE', 'PARTFIT', f.FitID, f.Serial);
  return { id: f.FitID, until: f.WarrantyUntil };
}
// Purchase Pending parts link themselves once their serial is in stock (read-only for stock: nothing is taken from it here, same as a normal Build Record part).
function pfLinkPurchase_(ctx) {
  try {
    all_('PARTFIT').forEach(function (f) {
      if (f.Status !== 'Purchase Pending' || !f.Serial) return;
      var it = findItem_(f.Serial); if (!it || it.Status !== 'Available') return;
      var prod = idx_('PRODUCT_MASTER', 'ProductID')[it.ProductID];
      f.ItemID = it.ItemID; f.ProductID = it.ProductID; if (prod) f.ProductName = prod.Name; f.Serial = it.MfrSerial || it.ItemID;
      f.Status = 'Done'; f.DoneAt = now_(); f.WarrantyUntil = pfWarrantyUntil_(f.WarrantyMonths); save_('PARTFIT', f);
      all_('WORK_TASKS').forEach(function (w) { if (w.Status !== 'Completed' && String(w.Detail).indexOf(f.FitID + ' ') === 0) { w.Status = 'Completed'; w.DoneAt = now_(); w.UpdatedAt = now_(); save_('WORK_TASKS', w); } });
      audit_(ctx, 'PART_PURCHASE_LINKED', 'PARTFIT', f.FitID, f.Serial);
    });
  } catch (e) { }
}
// Edits a fitted part: warranty months, note, job, and (Service parts) a wrong item swapped for the right one (old item goes back to stock). Stock quantity is never touched here.
function Part_edit_(ctx, p) {
  var f = idx_('PARTFIT', 'FitID')[str_(p.id)];
  must_(f, 'Part malyo nahi.');
  var ch = [];
  if (p.months !== undefined && p.months !== '') {
    var m = Math.max(0, Math.min(60, Math.floor(num_(p.months))));
    f.WarrantyMonths = m;
    if (f.Status === 'Done') {
      var b = new Date(String(f.DoneAt || f.CreatedAt).replace(' ', 'T')); if (isNaN(b.getTime())) b = new Date();
      b.setMonth(b.getMonth() + m);
      f.WarrantyUntil = m ? Utilities.formatDate(b, 'Asia/Kolkata', 'yyyy-MM-dd') : '';
    }
    ch.push('warranty ' + m);
  }
  if (p.note !== undefined) { f.Note = str_(p.note).slice(0, 200); ch.push('note'); }
  var nj = str_(p.newJob);
  if (nj && nj !== str_(f.TargetID)) {
    must_(f.Target === 'SERVICE', 'Job faqat Service na part ma badli shakay.');
    var old = str_(f.TargetID), it = f.ItemID ? findItem_(f.ItemID) : null;
    if (it && it.Status === 'Sold' && str_(it.OrderID) === old) itemStatus_(it, 'Sold', { OrderID: nj });
    f.TargetID = nj; f.RefID = nj;
    if (str_(p.custName)) f.CustName = str_(p.custName);
    if (str_(p.custMobile)) f.CustMobile = str_(p.custMobile);
    ch.push('job ' + old + ' -> ' + nj);
  }
  var ns = str_(p.newSerial);
  if (ns) {
    must_(f.Target === 'SERVICE' && f.Status === 'Done' && f.ItemID, 'Item faqat Service na Done part ma badli shakay.');
    var o0 = findItem_(f.ItemID), n0 = findItem_(ns);
    must_(o0, 'Juno item malyo nahi.');
    must_(o0.Status === 'Sold' && str_(o0.OrderID) === str_(f.TargetID), 'Juno item have aa job par nathi (' + o0.Status + ' ' + str_(o0.OrderID) + '). Badli na shakay.');
    must_(n0, 'Navu serial stock ma nathi.');
    must_(n0.ItemID !== o0.ItemID, 'Aa j serial chhe.');
    must_(n0.Status === 'Available', 'Navo serial vaparai gayo chhe (' + n0.Status + ').');
    var billed = all_('SALES_ITEMS').some(function (l) { var od = idx_('SALES_ORDERS', 'OrderID')[l.OrderID]; return l.ItemID === o0.ItemID && od && od.Status !== 'Cancelled' && od.Status !== 'Deleted' && od.Status !== 'Returned'; });
    must_(!billed, 'Aa part nu bill bani gayu chhe. Pehla te bill Cancel / Return karo.');
    var np = idx_('PRODUCT_MASTER', 'ProductID')[n0.ProductID];
    stockOp_(ctx, { pid: o0.ProductID, type: 'PART_UNDO', qty: 1, itemId: o0.ItemID, mfr: o0.MfrSerial, ref: f.TargetID, note: 'Part Lagavyo badlyu (khotu item)' });
    itemStatus_(o0, 'Available', { OrderID: '' });
    pfAttach_(ctx, n0, np, { kind: 'SERVICE', id: f.TargetID, name: f.CustName, mobile: f.CustMobile }, {});
    f.Serial = n0.MfrSerial || n0.ItemID; f.ItemID = n0.ItemID; f.ProductID = np.ProductID; f.ProductName = np.Name;
    ch.push('item ' + (o0.MfrSerial || o0.ItemID) + ' -> ' + (n0.MfrSerial || n0.ItemID));
  }
  must_(ch.length, 'Kai badlyu nathi.');
  save_('PARTFIT', f);
  audit_(ctx, 'PART_EDIT', 'PARTFIT', f.FitID, ch.join(', '));
  return pfRow_(f);
}
// Admin removes a part that was fitted by mistake (Service parts): the item goes back to stock, the row is kept as Deleted (never erased).
function Part_delete_(ctx, p) {
  must_(ctx.role === 'ADMIN', 'Faqat admin delete kari shake.');
  var f = idx_('PARTFIT', 'FitID')[str_(p.id)];
  must_(f && f.Status !== 'Deleted', 'Part malyo nahi.');
  must_(f.Target === 'SERVICE', 'Delete faqat Service na part mate chhe.');
  if (f.Status === 'Done') {
    if (f.ItemID) {
      var o0 = findItem_(f.ItemID);
      must_(o0 && o0.Status === 'Sold' && str_(o0.OrderID) === str_(f.TargetID), 'Aa item have aa job par nathi. Delete na thay.');
      var billed = all_('SALES_ITEMS').some(function (l) { var od = idx_('SALES_ORDERS', 'OrderID')[l.OrderID]; return l.ItemID === o0.ItemID && od && od.Status !== 'Cancelled' && od.Status !== 'Deleted' && od.Status !== 'Returned'; });
      must_(!billed, 'Aa part nu bill bani gayu chhe. Pehla te bill Cancel / Return karo.');
      stockOp_(ctx, { pid: o0.ProductID, type: 'PART_UNDO', qty: 1, itemId: o0.ItemID, mfr: o0.MfrSerial, ref: f.TargetID, note: 'Part Lagavyo delete' });
      itemStatus_(o0, 'Available', { OrderID: '' });
    } else if (f.ProductID) {
      stockOp_(ctx, { pid: f.ProductID, type: 'PART_UNDO', qty: 1, ref: f.TargetID, note: 'Part Lagavyo delete' });
    }
  }
  f.Status = 'Deleted'; f.Note = (str_(f.Note) ? str_(f.Note) + ' | ' : '') + 'Deleted ' + now_();
  save_('PARTFIT', f);
  audit_(ctx, 'PART_DELETE', 'PARTFIT', f.FitID, f.ProductName + ' ' + f.Serial + ' ' + f.TargetID);
  return { id: f.FitID, status: 'Deleted' };
}
function Part_list_(ctx, p) {
  pfLinkPurchase_(ctx);
  var q = str_(p.q).toLowerCase(), mine = ctx.role !== 'ADMIN';
  var rows = all_('PARTFIT').slice().reverse().filter(function (f) { return (!mine || f.Staff === ctx.name) && (!q || (f.Serial + ' ' + f.ProductName + ' ' + f.CustName + ' ' + f.CustMobile + ' ' + f.TargetID).toLowerCase().indexOf(q) >= 0); });
  return rows.slice(0, 100).map(pfRow_);
}
function Part_pending_(ctx, p) {
  pfLinkPurchase_(ctx);
  var td = today_(), admin = ctx.role === 'ADMIN';
  var live = {}; all_('BREC_PARTS').forEach(function (x) { if (x.Status === 'Active' && x.Serial) live[x.RecID + '|' + x.Serial] = 1; });
  var rows = all_('PARTFIT').filter(function (f) {
    if (!(f.Status === 'Serial Pending' || f.Status === 'Purchase Pending') || !(admin || f.Staff === ctx.name)) return false;
    if (f.Target === 'BREC' && f.Serial && !live[f.TargetID + '|' + String(f.Serial).toUpperCase().replace(/\s+/g, '')] && !live[f.TargetID + '|' + f.Serial]) return false;   // serial was corrected in the Build Record: no longer pending
    return true;
  });
  var out = rows.map(function (f) { var r = pfRow_(f); r.overdue = String(f.CreatedAt).slice(0, 10) < td; return r; });
  return { count: out.length, overdue: out.filter(function (x) { return x.overdue; }).length, rows: out.slice(0, 50) };
}
