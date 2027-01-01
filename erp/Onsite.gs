/* ===== Onsite Visit: office gives the visit to a staff member (Pending) -> staff goes, customer signs on the phone -> Complete. New sheet ONSITE_VISITS only.
   Both sides get the normal ERP notification (wtNote_). When the visit is linked to a Service job, signing also marks that job Delivered (through the normal Crm_jobUpdate_). ===== */
function onsOut_(r, full) {
  var o = { id: r.OnID, date: String(r.VisitDate || '').slice(0, 10), customer: r.CustName, mobile: r.CustMobile, address: r.Address, problem: r.Problem, work: r.WorkDone, amount: Number(r.Amount) || 0, staff: r.Staff,
    at: String(r.SignedAt || r.CreatedAt || '').slice(0, 16), hasSign: !!r.Sign, jobId: r.JobID || '', jobSid: r.JobSid || '', status: r.Status || 'Complete', sentAt: String(r.SentAt || '').slice(0, 16), sentBy: r.SentBy || '',
    map: r.MapLink || '', plan: String(r.PlanAt || '').slice(0, 16), by: r.AssignedBy || '', asgAt: String(r.AssignedAt || '').slice(0, 16), lat: r.Lat || '', lng: r.Lng || '', acc: r.LocAcc || '', bill: onsBillOut_(r.BillJson) };
  if (full) o.sign = r.Sign || '';
  return o;
}
/* bill of a visit: t = kind of work, l = lines {k, n, s, a}, pay. In warranty every line is 0. Parts and replacement parts are taken from stock by their serial (onsStock_). No Sales / Cash Book entry. */
var ONS_T_ = { WARRANTY: 1, SERVICE: 1, FORMAT: 1, PARTS: 1, REPL: 1 };
function onsBillOut_(s) { if (!s) return null; try { return JSON.parse(s); } catch (e) { return null; } }
function onsBillIn_(b) {
  if (!b || typeof b !== 'object') return null;
  var t = (Array.isArray(b.t) ? b.t : []).map(String).filter(function (x, i, a) { return ONS_T_[x] && a.indexOf(x) === i; }), war = t.indexOf('WARRANTY') >= 0;
  must_(t.length, 'Su karyu te pasand karo (Warranty / Service / Format / Parts / Replacement).');
  var l = (Array.isArray(b.l) ? b.l : []).slice(0, 20).map(function (x) { return { k: String(x.k || ''), n: str_(x.n).slice(0, 80), s: str_(x.s).toUpperCase().slice(0, 60), o: x.k === 'REPL' ? str_(x.o).toUpperCase().slice(0, 60) : '', pid: str_(x.pid), iid: str_(x.iid), a: war ? 0 : Math.max(0, Math.round(num_(x.a) * 100) / 100) }; })
    .filter(function (x) { return t.indexOf(x.k) >= 0 && x.k !== 'WARRANTY' && ((x.k !== 'PARTS' && x.k !== 'REPL') || x.n); });
  must_(t.indexOf('PARTS') < 0 || l.some(function (x) { return x.k === 'PARTS'; }), 'Kayo part nakhyo te naam lakho.');
  must_(t.indexOf('REPL') < 0 || l.some(function (x) { return x.k === 'REPL'; }), 'Replacement ma kayo part aapyo te lakho.');
  var tot = l.reduce(function (a, x) { return a + x.a; }, 0), pay = ['Cash', 'UPI', 'Baki'].indexOf(String(b.pay)) >= 0 ? String(b.pay) : '';
  must_(tot === 0 || pay, 'Payment Cash, UPI ke Baki pasand karo.');
  return { t: t, l: l, pay: tot ? pay : '', tot: tot };
}
/* takes the fitted parts out of stock (same stock steps as Part Lagavyo). was = the earlier bill of this visit: a part removed from it goes back to stock, one that stays is not taken twice */
function onsStock_(ctx, b, was, id) {
  var old = ((was && was.l) || []).filter(function (x) { return x.st; }), keep = function (f) { for (var i = 0; i < old.length; i++) if (f(old[i])) return old.splice(i, 1)[0]; return null; };
  b.l.forEach(function (x) {
    x.st = 0;
    if (x.k !== 'PARTS' && x.k !== 'REPL') { delete x.pid; delete x.iid; delete x.o; return; }
    var it = x.iid || x.s ? findItem_(x.iid || x.s) : null;
    if (x.iid) must_(it, 'Serial ' + x.s + ' stock ma malyo nahi.');
    if (it) {
      var pr = productById_(it.ProductID); must_(pr, 'Product malyo nahi.');
      x.pid = it.ProductID; x.iid = it.ItemID; x.n = String(pr.Name).slice(0, 80); x.s = it.MfrSerial || it.ItemID; x.st = 1;
      if (keep(function (y) { return y.iid === x.iid; })) return;
      must_(it.Status === 'Available', x.s + ': aa serial vaparai gayo chhe (' + it.Status + (it.OrderID ? ' / ' + it.OrderID : '') + ').');
      stockOp_(ctx, { pid: x.pid, type: 'HISAB_OUT', qty: 1, itemId: it.ItemID, mfr: it.MfrSerial, ref: id, note: x.k === 'REPL' ? 'Onsite replacement' : 'Onsite part' });
      itemStatus_(it, 'Sold', { OrderID: id });
    } else if (x.pid) {
      var p2 = productById_(x.pid); must_(p2, 'Product malyo nahi.'); must_(p2.TrackingType === 'QTY', p2.Name + ': serial pasand karo.');
      x.n = String(p2.Name).slice(0, 80); x.st = 1;
      if (keep(function (y) { return !y.iid && y.pid === x.pid; })) return;
      stockOp_(ctx, { pid: x.pid, type: 'HISAB_OUT', qty: 1, ref: id, note: x.k === 'REPL' ? 'Onsite replacement' : 'Onsite part' });
    }
  });
  old.forEach(function (y) {
    if (y.iid) { var o0 = findItem_(y.iid); must_(o0 && o0.Status === 'Sold' && str_(o0.OrderID) === id, y.s + ': aa serial have aa visit par nathi, kadhi na shakay.'); }
    stockOp_(ctx, { pid: y.pid, type: 'PART_UNDO', qty: 1, itemId: y.iid || '', mfr: y.iid ? y.s : '', ref: id, note: 'Onsite bill mathi kadhyo' });
    if (y.iid) itemStatus_(o0, 'Available', { OrderID: '' });
  });
  return b;
}
function onsNoStock_(b) { return b ? b.l.filter(function (x) { return (x.k === 'PARTS' || x.k === 'REPL') && !x.st; }).map(function (x) { return x.n; }).join(', ') : ''; }
function onsOffice_(ctx) { return ctx.role === 'ADMIN' || ctx.role === 'ACCOUNTS'; }   // office logins see every visit, assign and send the slip; other staff see their own
function onsStaff_() { return all_('USERS').filter(function (u) { return u.Active === 'YES'; }).map(function (u) { return u.Name; }); }
function onsMob_(v) { return str_(v).replace(/\D/g, '').slice(-10); }
function onsMap_(v) { var s = str_(v).slice(0, 400), m = s.match(/https:\/\/[^\s"'<>]+/); if (m) s = m[0]; if (!s) return ''; must_(/^https:\/\/(maps\.app\.goo\.gl|goo\.gl|maps\.google\.[a-z.]+|(www\.)?google\.[a-z.]+\/maps)([\/?]|$)/i.test(s), 'Location link Google Maps ni nathi.'); return s; }
function Ons_list_(ctx, p) {
  var off = onsOffice_(ctx), q = str_(p.q).toLowerCase();
  var mine = all_('ONSITE_VISITS').filter(function (r) { return String(r.OnID).charAt(0) !== '~' && (off || r.Staff === ctx.name); });
  var out = { rows: [], office: off, me: ctx.name, toSend: off ? mine.filter(function (r) { return (r.Status || 'Complete') === 'Complete' && !r.SentAt; }).length : 0, myPending: mine.filter(function (r) { return r.Status === 'Pending' && r.Staff === ctx.name; }).length, jobs: [] };
  if (p.lite) return out;
  var rows = mine.filter(function (r) {
    return !q || (String(r.CustName) + ' ' + String(r.CustMobile) + ' ' + String(r.Address) + ' ' + String(r.OnID) + ' ' + String(r.JobSid) + ' ' + String(r.Staff)).toLowerCase().indexOf(q) >= 0;
  }).map(function (r) { return onsOut_(r, false); });
  rows.sort(function (a, b) { return a.id < b.id ? 1 : -1; });
  out.rows = rows.filter(function (r) { return r.status === 'Pending'; }).concat(rows.filter(function (r) { return r.status !== 'Pending'; }).slice(0, 200));
  if (off) out.staff = onsStaff_();
  // open Service jobs marked onsite and not given to anyone yet
  try {
    var used = {}; all_('ONSITE_VISITS').forEach(function (r) { if (r.JobID && r.Status === 'Pending') used[String(r.JobID)] = 1; });
    out.jobs = crmJobsCached_().filter(function (j) { return j.onsite && String(j.onsite) !== '0' && !used[String(j.id)] && (String(j.status) === 'Pending' || String(j.status) === 'Processing'); })
      .slice(-60).reverse().map(function (j) { return { id: String(j.id), sid: String(j.sid), name: String(j.name || ''), phone: String(j.phone || ''), device: (String(j.brand || '') + ' ' + String(j.device || '')).trim(), issue: String(j.issue || ''), date: String(j.date || ''), status: String(j.status) }; });
  } catch (e) { out.jobs = []; }
  return out;
}
function Ons_get_(ctx, p) {
  var r = idx_('ONSITE_VISITS', 'OnID')[str_(p.id)]; must_(r, 'Visit malyo nahi.');
  must_(onsOffice_(ctx) || r.Staff === ctx.name, 'Aa visit tamaro nathi.');
  var o = onsOut_(r, true);
  o.photos = onsPhotos_(r.OnID).map(function (f) { return { fid: f.WFID, kind: f.Kind, thumb: String(f.Thumb || ''), by: f.CreatedBy, at: String(f.CreatedAt || '').slice(0, 16) }; });
  return o;
}
/* photos (CPU / customer): private Drive folder + WORK_FILES rows whose WTID is the visit number */
function onsPhotos_(id) { return all_('WORK_FILES').filter(function (f) { return f.WTID === id && String(f.WFID).charAt(0) !== '~'; }); }
function Ons_photoAdd_(ctx, p) {
  var r = idx_('ONSITE_VISITS', 'OnID')[str_(p.id)], kind = str_(p.kind); must_(r, 'Visit malyo nahi.');
  must_(onsOffice_(ctx) || r.Staff === ctx.name, 'Aa visit tamaro nathi.');
  must_(kind === 'CPU' || kind === 'Customer', 'Photo no prakar barabar nathi.');
  var full = dataUrlParts_(p.dataUrl); must_(full.b64.length < 4000000, 'Photo bahu moto chhe.');
  must_(String(p.thumbUrl || '').length < 45000, 'Photo bahu moto chhe.'); if (str_(p.thumbUrl)) dataUrlParts_(p.thumbUrl);
  var bytes = Utilities.base64Decode(full.b64), hash = md5hex_(bytes), have = onsPhotos_(r.OnID);
  for (var i = 0; i < have.length; i++) if (have[i].Hash === hash) return { duplicate: true, fid: have[i].WFID };
  must_(have.length < 10, 'Ek visit ma vadhu ma vadhu 10 photo.');
  var file = DriveApp.getFolderById(prop_('PHOTOS_FOLDER')).createFile(Utilities.newBlob(bytes, full.mime, r.OnID + '_' + kind + '_' + Date.now() + (full.mime === 'image/png' ? '.png' : '.jpg'))), fid = nextId_('WFL');
  add_('WORK_FILES', { WFID: fid, WTID: r.OnID, Kind: kind, FileID: file.getId(), Hash: hash, Thumb: str_(p.thumbUrl), CreatedBy: ctx.name, CreatedAt: now_() });
  audit_(ctx, 'ONSITE_PHOTO', 'ONSITE_VISITS', r.OnID, kind);
  return { fid: fid };
}
function Ons_photoFull_(ctx, p) {
  var f = idx_('WORK_FILES', 'WFID')[str_(p.fid)]; must_(f, 'Photo malyo nahi.');
  var r = idx_('ONSITE_VISITS', 'OnID')[f.WTID]; must_(r && (onsOffice_(ctx) || r.Staff === ctx.name), 'Aa visit tamaro nathi.');
  var b = DriveApp.getFileById(f.FileID).getBlob();
  return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
}
function onsJob_(jid) { if (!jid) return null; var job = null; crmJobsCached_().forEach(function (j) { if (String(j.id) === jid) job = j; }); must_(job, 'Service job malyo nahi.'); return job; }
/* office: give a visit to a staff member, or change one that is not complete yet */
function Ons_assign_(ctx, p) {
  must_(onsOffice_(ctx), 'Fakt office login kaam aapi shake.');
  var cust = str_(p.customer).slice(0, 80), mob = onsMob_(p.mobile), staff = str_(p.staff), prob = str_(p.problem).slice(0, 500), plan = str_(p.plan).replace('T', ' ').slice(0, 16), t = now_();
  must_(cust.length >= 2, 'Customer naam lakho.');
  must_(mob.length === 10, 'Mobile 10 ank no lakho.');
  must_(prob.length >= 2, 'Su problem / kaam chhe te lakho.');
  must_(onsStaff_().indexOf(staff) >= 0, 'Kone moklva te staff pasand karo.');
  must_(!plan || /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(plan), 'Javano samay barabar nathi.');
  var o = { CustName: cust, CustMobile: mob, Address: str_(p.address).slice(0, 200), Problem: prob, Staff: staff, MapLink: onsMap_(p.map), PlanAt: plan }, tail = cust + (o.Address ? ', ' + o.Address : '') + ' - ' + prob.slice(0, 80) + (plan ? ' (' + plan + ')' : '');
  if (str_(p.id)) {
    var r = idx_('ONSITE_VISITS', 'OnID')[str_(p.id)]; must_(r, 'Visit malyo nahi.'); must_(r.Status === 'Pending', 'Aa visit puri / cancel thai gai chhe.');
    var from = r.Staff; Object.keys(o).forEach(function (k) { r[k] = o[k]; }); if (from !== staff) { r.AssignedBy = ctx.name; r.AssignedAt = t; } save_('ONSITE_VISITS', r);
    if (from !== staff) { wtNote_(from, r.OnID, 'edit', 'Onsite bija ne aapyu: ' + cust, ''); wtNote_(staff, r.OnID, 'new', 'Onsite javanu: ' + tail, ''); } else if (staff !== ctx.name) wtNote_(staff, r.OnID, 'edit', 'Onsite badlayu: ' + tail, '');
    audit_(ctx, 'ONSITE_EDIT', 'ONSITE_VISITS', r.OnID, from === staff ? cust : from + ' -> ' + staff);
    return { id: r.OnID };
  }
  var jid = str_(p.jobId), job = onsJob_(jid), id = nextId_('ONS');
  if (jid) must_(!all_('ONSITE_VISITS').some(function (r) { return String(r.JobID) === jid && r.Status === 'Pending'; }), 'Aa Service job pehla thi staff ne aapelu chhe.');
  o.OnID = id; o.VisitDate = t.slice(0, 10); o.WorkDone = ''; o.Amount = 0; o.Sign = ''; o.CreatedAt = t; o.JobID = jid; o.JobSid = job ? String(job.sid) : ''; o.Status = 'Pending'; o.SignedAt = ''; o.SentAt = ''; o.SentBy = ''; o.AssignedBy = ctx.name; o.AssignedAt = t;
  add_('ONSITE_VISITS', o);
  if (staff !== ctx.name) wtNote_(staff, id, 'new', 'Onsite javanu: ' + tail, '');
  audit_(ctx, 'ONSITE_ASSIGN', 'ONSITE_VISITS', id, cust + ' -> ' + staff);
  return { id: id };
}
function Ons_cancel_(ctx, p) {
  must_(onsOffice_(ctx), 'Fakt office login cancel kari shake.');
  var r = idx_('ONSITE_VISITS', 'OnID')[str_(p.id)]; must_(r, 'Visit malyo nahi.'); must_(r.Status === 'Pending', 'Aa visit puri / cancel thai gai chhe.');
  r.Status = 'Cancelled'; save_('ONSITE_VISITS', r);
  if (r.Staff !== ctx.name) wtNote_(r.Staff, r.OnID, 'edit', 'Onsite cancel thayu: ' + r.CustName, '');
  audit_(ctx, 'ONSITE_CANCEL', 'ONSITE_VISITS', r.OnID, r.CustName);
  return { ok: true };
}
/* customer signed: completes the given visit (p.id), or saves a new finished one */
function Ons_save_(ctx, p) {
  var cust = str_(p.customer).slice(0, 80), mob = onsMob_(p.mobile), sign = String(p.sign || ''), wk = str_(p.work).slice(0, 1500), old = null;
  must_(cust.length >= 2, 'Customer naam lakho.');
  must_(mob.length === 10, 'Mobile 10 ank no lakho (PDF mokalva mate).');
  must_(wk.length >= 2, 'Su kaam karyu te lakho.');
  must_(sign.indexOf('data:image/') === 0 && sign.length > 500, 'Customer ni sign levi jaruri chhe.');
  must_(sign.length < 45000, 'Sign bahu moti chhe, fari karo.');
  var bill = onsBillIn_(p.bill);
  if (str_(p.id)) {
    old = idx_('ONSITE_VISITS', 'OnID')[str_(p.id)]; must_(old, 'Visit malyo nahi.');
    must_(onsOffice_(ctx) || old.Staff === ctx.name, 'Aa visit tamaro nathi.');
    must_(old.Status === 'Pending', old.Status === 'Cancelled' ? 'Aa visit cancel thai gai chhe.' : 'Aa visit pehla thi Complete chhe.');
  }
  var jid = old ? str_(old.JobID) : str_(p.jobId), job = null, t = now_(), la = Number(p.lat), ln = Number(p.lng), hasLoc = str_(p.lat) !== '' && str_(p.lng) !== '' && Math.abs(la) <= 90 && Math.abs(ln) <= 180;
  if (jid) { try { job = onsJob_(jid); } catch (e) { if (!old) throw e; } }
  var o = { CustName: cust, CustMobile: mob, Address: str_(p.address).slice(0, 200), Problem: str_(p.problem).slice(0, 500), WorkDone: wk, Amount: bill ? bill.tot : Math.max(0, num_(p.amount)), BillJson: '', Sign: sign, Status: 'Complete', VisitDate: t.slice(0, 10), SignedAt: t,
    Lat: hasLoc ? la.toFixed(6) : '', Lng: hasLoc ? ln.toFixed(6) : '', LocAcc: hasLoc ? String(Math.round(num_(p.acc))) : '' }, id = old ? old.OnID : nextId_('ONS');
  if (bill) o.BillJson = JSON.stringify(onsStock_(ctx, bill, null, id));
  if (old) { Object.keys(o).forEach(function (k) { old[k] = o[k]; }); save_('ONSITE_VISITS', old); }
  else { o.OnID = id; o.Staff = ctx.name; o.CreatedAt = t; o.JobID = jid; o.JobSid = job ? String(job.sid) : ''; o.SentAt = ''; o.SentBy = ''; o.MapLink = ''; o.PlanAt = ''; o.AssignedBy = ''; o.AssignedAt = ''; add_('ONSITE_VISITS', o); }
  audit_(ctx, 'ONSITE_DONE', 'ONSITE_VISITS', id, cust + (job ? ' / ' + job.sid : ''));
  var tx = ctx.name + ' e onsite puru karyu: ' + cust + ' - ' + wk.slice(0, 100) + (onsNoStock_(bill) ? ' | STOCK MA NATHI: ' + onsNoStock_(bill) : '');
  if (ctx.role !== 'ADMIN') wtNote_('ADMIN', id, 'done', tx, '');
  if (old && old.AssignedBy && old.AssignedBy !== ctx.name && all_('USERS').some(function (u) { return u.Name === old.AssignedBy && u.Role !== 'ADMIN'; })) wtNote_(old.AssignedBy, id, 'done', tx, '');
  var done = false;
  if (job && (String(job.status) === 'Pending' || String(job.status) === 'Processing' || String(job.status) === 'Ready')) {
    Crm_jobUpdate_(ctx, { id: jid, status: 'Delivered', w: ('Onsite ' + id + ': ' + wk).slice(0, 500), dto: cust }); done = true;
  }
  return { id: id, at: t.slice(0, 16), jobSid: job ? String(job.sid) : '', jobDone: done };
}
/* office makes / corrects the bill of a finished visit. The customer's signature was for the earlier details, so the bill is marked as edited */
function Ons_bill_(ctx, p) {
  must_(onsOffice_(ctx), 'Bill fakt office login badli shake.');
  var r = idx_('ONSITE_VISITS', 'OnID')[str_(p.id)]; must_(r, 'Visit malyo nahi.'); must_((r.Status || 'Complete') === 'Complete', 'Visit haju puri nathi thai.');
  var b = onsBillIn_(p.bill), was = num_(r.Amount); must_(b, 'Bill ni vigat nathi.');
  onsStock_(ctx, b, onsBillOut_(r.BillJson), r.OnID);
  b.e = { by: ctx.name, at: now_().slice(0, 16) };
  r.BillJson = JSON.stringify(b); r.Amount = b.tot; save_('ONSITE_VISITS', r);
  audit_(ctx, 'ONSITE_BILL', 'ONSITE_VISITS', r.OnID, b.t.join('+') + ' ' + was + ' -> ' + b.tot);
  return onsOut_(r, false);
}
function Ons_sent_(ctx, p) {
  must_(onsOffice_(ctx), 'Slip fakt office mathi mokalay.');
  var r = idx_('ONSITE_VISITS', 'OnID')[str_(p.id)]; must_(r, 'Visit malyo nahi.'); must_((r.Status || 'Complete') === 'Complete', 'Visit haju puri nathi thai.');
  if (!r.SentAt) { r.SentAt = now_(); r.SentBy = ctx.name; save_('ONSITE_VISITS', r); audit_(ctx, 'ONSITE_SENT', 'ONSITE_VISITS', r.OnID, r.CustMobile); }
  return onsOut_(r, false);
}
