/* ===== Onsite Visit: work done at the customer's place + customer's signature (phone screen). New sheet ONSITE_VISITS only.
   When the visit is opened from a Service job, signing also marks that job Delivered (through the normal Crm_jobUpdate_, with its log). ===== */
function onsOut_(r, full) {
  var o = { id: r.OnID, date: String(r.VisitDate || '').slice(0, 10), customer: r.CustName, mobile: r.CustMobile, address: r.Address, problem: r.Problem, work: r.WorkDone, amount: Number(r.Amount) || 0, staff: r.Staff,
    at: String(r.SignedAt || r.CreatedAt || '').slice(0, 16), hasSign: !!r.Sign, jobSid: r.JobSid || '', status: r.Status || 'Complete', sentAt: String(r.SentAt || '').slice(0, 16), sentBy: r.SentBy || '' };
  if (full) o.sign = r.Sign || '';
  return o;
}
function onsOffice_(ctx) { return ctx.role === 'ADMIN' || ctx.role === 'ACCOUNTS'; }   // office logins see every visit and send the slip; other staff see their own
function Ons_list_(ctx, p) {
  var off = onsOffice_(ctx), q = str_(p.q).toLowerCase();
  var mine = all_('ONSITE_VISITS').filter(function (r) { return String(r.OnID).charAt(0) !== '~' && (off || r.Staff === ctx.name); });
  var rows = mine.filter(function (r) {
    return !q || (String(r.CustName) + ' ' + String(r.CustMobile) + ' ' + String(r.Address) + ' ' + String(r.OnID) + ' ' + String(r.JobSid)).toLowerCase().indexOf(q) >= 0;
  }).map(function (r) { return onsOut_(r, false); });
  rows.sort(function (a, b) { return a.id < b.id ? 1 : -1; });
  var out = { rows: rows.slice(0, 200), office: off, toSend: off ? mine.filter(function (r) { return !r.SentAt; }).length : 0, jobs: [] };
  if (p.lite) { out.rows = []; return out; }
  // open Service jobs marked onsite: staff opens one, details fill by themselves
  try {
    out.jobs = crmJobsCached_().filter(function (j) { return j.onsite && String(j.onsite) !== '0' && (String(j.status) === 'Pending' || String(j.status) === 'Processing'); })
      .slice(-60).reverse().map(function (j) { return { id: String(j.id), sid: String(j.sid), name: String(j.name || ''), phone: String(j.phone || ''), device: (String(j.brand || '') + ' ' + String(j.device || '')).trim(), issue: String(j.issue || ''), date: String(j.date || ''), status: String(j.status) }; });
  } catch (e) { out.jobs = []; }
  return out;
}
function Ons_get_(ctx, p) {
  var r = idx_('ONSITE_VISITS', 'OnID')[str_(p.id)]; must_(r, 'Visit malyo nahi.');
  must_(onsOffice_(ctx) || r.Staff === ctx.name, 'Aa visit tamaro nathi.');
  return onsOut_(r, true);
}
function Ons_save_(ctx, p) {
  var cust = str_(p.customer).slice(0, 80), mob = str_(p.mobile).replace(/\D/g, '').slice(-10), sign = String(p.sign || ''), jid = str_(p.jobId), job = null, wk = str_(p.work).slice(0, 1500);
  must_(cust.length >= 2, 'Customer naam lakho.');
  must_(mob.length === 10, 'Mobile 10 ank no lakho (PDF mokalva mate).');
  must_(wk.length >= 2, 'Su kaam karyu te lakho.');
  must_(sign.indexOf('data:image/') === 0 && sign.length > 500, 'Customer ni sign levi jaruri chhe.');
  must_(sign.length < 45000, 'Sign bahu moti chhe, fari karo.');
  if (jid) { crmJobsCached_().forEach(function (j) { if (String(j.id) === jid) job = j; }); must_(job, 'Service job malyo nahi.'); }
  var id = nextId_('ONS'), t = now_();
  add_('ONSITE_VISITS', { OnID: id, VisitDate: t.slice(0, 10), CustName: cust, CustMobile: mob, Address: str_(p.address).slice(0, 200), Problem: str_(p.problem).slice(0, 500), WorkDone: wk, Amount: Math.max(0, num_(p.amount)), Staff: ctx.name, Sign: sign, CreatedAt: t,
    JobID: jid, JobSid: job ? String(job.sid) : '', Status: 'Complete', SignedAt: t, SentAt: '', SentBy: '' });
  audit_(ctx, 'ONSITE_ADD', 'ONSITE_VISITS', id, cust + (job ? ' / ' + job.sid : ''));
  var done = false;
  if (job && (String(job.status) === 'Pending' || String(job.status) === 'Processing' || String(job.status) === 'Ready')) {
    Crm_jobUpdate_(ctx, { id: jid, status: 'Delivered', w: ('Onsite ' + id + ': ' + wk).slice(0, 500), dto: cust }); done = true;
  }
  return { id: id, at: t.slice(0, 16), jobSid: job ? String(job.sid) : '', jobDone: done };
}
function Ons_sent_(ctx, p) {
  must_(onsOffice_(ctx), 'Slip fakt office mathi mokalay.');
  var r = idx_('ONSITE_VISITS', 'OnID')[str_(p.id)]; must_(r, 'Visit malyo nahi.');
  if (!r.SentAt) { r.SentAt = now_(); r.SentBy = ctx.name; save_('ONSITE_VISITS', r); audit_(ctx, 'ONSITE_SENT', 'ONSITE_VISITS', r.OnID, r.CustMobile); }
  return onsOut_(r, false);
}
