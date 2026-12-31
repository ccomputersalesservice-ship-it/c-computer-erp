/* ===== Onsite Visit: work done at the customer's place + customer's signature (phone screen). New sheet ONSITE_VISITS only; nothing existing is touched. ===== */
function onsOut_(r, full) {
  var o = { id: r.OnID, date: String(r.VisitDate || '').slice(0, 10), customer: r.CustName, mobile: r.CustMobile, address: r.Address, problem: r.Problem, work: r.WorkDone, amount: Number(r.Amount) || 0, staff: r.Staff, at: String(r.CreatedAt || '').slice(0, 16), hasSign: !!r.Sign };
  if (full) o.sign = r.Sign || '';
  return o;
}
function Ons_list_(ctx, p) {
  var adm = ctx.role === 'ADMIN', q = str_(p.q).toLowerCase();
  var rows = all_('ONSITE_VISITS').filter(function (r) {
    if (String(r.OnID).charAt(0) === '~') return false;
    if (!adm && r.Staff !== ctx.name) return false;
    return !q || (String(r.CustName) + ' ' + String(r.CustMobile) + ' ' + String(r.Address) + ' ' + String(r.OnID)).toLowerCase().indexOf(q) >= 0;
  }).map(function (r) { return onsOut_(r, false); });
  rows.sort(function (a, b) { return a.id < b.id ? 1 : -1; });
  return { rows: rows.slice(0, 200) };
}
function Ons_get_(ctx, p) {
  var r = idx_('ONSITE_VISITS', 'OnID')[str_(p.id)]; must_(r, 'Visit malyo nahi.');
  must_(ctx.role === 'ADMIN' || r.Staff === ctx.name, 'Aa visit tamaro nathi.');
  return onsOut_(r, true);
}
function Ons_save_(ctx, p) {
  var cust = str_(p.customer).slice(0, 80), mob = str_(p.mobile).replace(/\D/g, '').slice(-10), sign = String(p.sign || '');
  must_(cust.length >= 2, 'Customer naam lakho.');
  must_(!mob || mob.length === 10, 'Mobile 10 ank no lakho.');
  must_(str_(p.work).length >= 2, 'Su kaam karyu te lakho.');
  must_(sign.indexOf('data:image/') === 0 && sign.length > 500, 'Customer ni sign levi jaruri chhe.');
  must_(sign.length < 45000, 'Sign bahu moti chhe, fari karo.');
  var id = nextId_('ONS');
  add_('ONSITE_VISITS', { OnID: id, VisitDate: str_(p.date).slice(0, 10) || now_().slice(0, 10), CustName: cust, CustMobile: mob, Address: str_(p.address).slice(0, 200), Problem: str_(p.problem).slice(0, 500), WorkDone: str_(p.work).slice(0, 1500), Amount: Number(p.amount) || 0, Staff: ctx.name, Sign: sign, CreatedAt: now_() });
  audit_(ctx, 'ONSITE_ADD', 'ONSITE_VISITS', id, cust);
  return { id: id };
}
