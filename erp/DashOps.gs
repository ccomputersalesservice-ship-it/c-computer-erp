/** DashOps.gs - extra dashboard sections (welcome, service summary, alerts, daily summary, accounts, receivables/payables).
 *  READ ONLY: it only reads the shop CRM sheet (Jobs, Tasks, Requests, Fixed, Bills, Dues, Closing, Txns). It never writes anything. */
function dopsRd_(ss, tab) {
  var sh = ss.getSheetByName(tab); if (!sh || sh.getLastRow() < 2) return [];
  var v = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues(), h = v[0], out = [];
  for (var i = 1; i < v.length; i++) { var o = {}; for (var j = 0; j < h.length; j++) o[h[j]] = v[i][j]; if (o.id) out.push(o); }
  return out;
}
function dopsLive_(r) { var d = String(r.deleted === undefined ? '' : r.deleted); return !d || d === '0' || d.toLowerCase() === 'false'; }
function dopsFlag_(v) { var s = String(v === undefined ? '' : v); return !!s && s !== '0' && s.toLowerCase() !== 'false'; }
function dopsDay_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Kolkata', 'yyyy-MM-dd') : String(v || '').slice(0, 10); }

/** Pure calculation (also used by the tests). src = {jobs,tasks,reqs,fixed,bills,dues,closing,cash:{rows,balances}} */
function dashOpsCalc_(src, date, today, full) {
  var jobs = src.jobs.filter(dopsLive_), st = { total: jobs.length, Pending: 0, Processing: 0, Ready: 0, Delivered: 0, Returned: 0, Replacement: 0, urgent: 0, onsite: 0 };
  jobs.forEach(function (j) {
    var s = String(j.status || ''); if (st[s] !== undefined && s !== 'total') st[s]++; else if (/replac/i.test(s)) st.Replacement++;
    if (dopsFlag_(j.urgent)) st.urgent++; if (dopsFlag_(j.onsite)) st.onsite++;
  });
  var out = { full: !!full, date: date, today: today, services: st };
  if (!full) return out;
  var cap = function (a, n) { return a.slice(0, n); };
  // overdue work: Pending / Processing for 3 days or more (same 3-day rule the ERP business check already uses)
  var od = jobs.filter(function (j) { var s = String(j.status); return (s === 'Pending' || s === 'Processing') && bizDays_(dopsDay_(j.date)) >= 3; })
    .map(function (j) { return { id: String(j.id), sid: String(j.sid), name: String(j.name || ''), device: (String(j.brand || '') + ' ' + String(j.device || '')).trim(), status: String(j.status), days: bizDays_(dopsDay_(j.date)) }; })
    .sort(function (a, b) { return b.days - a.days; });
  // today's pending tasks
  var tasks = src.tasks.filter(dopsLive_).filter(function (t) {
    var due = dopsDay_(t.due); if (due && due > today) return false;
    if (String(t.repeat || '')) return dopsDay_(t.done_date) !== today;
    return !dopsFlag_(t.done);
  }).map(function (t) { return { who: String(t.who || ''), title: String(t.title || ''), due: dopsDay_(t.due) }; });
  // monthly fixed expenses not yet paid this month and already due
  var ym = today.slice(0, 7), dom = Number(today.slice(8, 10));
  var exp = src.fixed.filter(dopsLive_).filter(function (f) { return String(f.active === undefined ? '1' : f.active) !== '0' && String(f.paid_month || '') !== ym && (Number(f.day) || 0) <= dom; })
    .map(function (f) { return { name: String(f.name || ''), amount: Number(f.amount) || 0, day: Number(f.day) || 0 }; });
  // vendor bills
  var pay = src.bills.filter(dopsLive_).map(function (b) { return { vendor: String(b.vendor || ''), item: String(b.item || ''), due: dopsDay_(b.due), left: (Number(b.amount) || 0) - (Number(b.paid) || 0) }; })
    .filter(function (b) { return b.left > 0; });
  var payOver = pay.filter(function (b) { return b.due && b.due <= today; });
  // customer dues
  var rec = src.dues.filter(dopsLive_).filter(function (d) { return String(d.status) !== 'Paid'; })
    .map(function (d) { return { name: String(d.name || ''), phone: String(d.phone || ''), status: String(d.status || ''), left: (Number(d.bill) || 0) - (Number(d.received) || 0), next: String(d.fu_next || '') }; })
    .filter(function (d) { return d.left > 0; });
  var sum = function (a, k) { var t = 0; a.forEach(function (x) { t += x[k]; }); return t; };
  var reqs = src.reqs.filter(dopsLive_).filter(function (r) { return String(r.status) === 'New'; })
    .map(function (r) { return { name: String(r.name || ''), phone: String(r.phone || ''), device: String(r.device || ''), issue: String(r.issue || ''), date: dopsDay_(r.date) }; });
  out.alerts = {
    overdue: { count: od.length, rows: cap(od, 15) },
    tasks: { count: tasks.length, rows: cap(tasks, 15) },
    expenses: { count: exp.length, amount: sum(exp, 'amount'), rows: cap(exp, 15) },
    vendor: { count: payOver.length, amount: sum(payOver, 'left'), rows: cap(payOver.sort(function (a, b) { return a.due < b.due ? -1 : 1; }), 15) },
    requests: { count: reqs.length, rows: cap(reqs, 15) }
  };
  // daily summary for the chosen date
  var rows = src.cash.rows, inc = 0, tin = 0, tout = 0, n = 0, INC = { Sale: 1, 'Customer Payment': 1, Collection: 1 };
  rows.forEach(function (r) {
    if (r.date !== date || cashGroup_(r) === '') return; n++;
    if (r.type === 'in') { tin += r.amount; if (INC[r.cat]) inc += r.amount; } else tout += r.amount;
  });
  var mmdd = date.slice(5, 10), done = jobs.filter(function (j) { return String(j.status) === 'Delivered' && String(j.st_at || '').slice(0, 5) === mmdd; }).length;
  var cl = null; src.closing.filter(dopsLive_).forEach(function (c) { if (dopsDay_(c.date) === date) cl = { expected: Number(c.expected) || 0, actual: Number(c.actual) || 0, diff: Number(c.diff) || 0, by: String(c.by || ''), time: String(c.time || ''), note: String(c.note || '') }; });
  out.daily = { income: inc, totalIn: tin, totalOut: tout, entries: n, serviceDone: done, outstanding: sum(rec, 'left'), cashBalance: src.cash.balances.Cash || 0, closing: cl };
  out.accounts = { balances: src.cash.balances, total: src.cash.total };
  rec.sort(function (a, b) { return b.left - a.left; });
  out.receivables = { total: sum(rec, 'left'), count: rec.length, rows: cap(rec, 20) };
  out.payables = { total: sum(pay, 'left'), count: pay.length, overdueCount: payOver.length, overdueAmount: sum(payOver, 'left'), rows: cap(pay.sort(function (a, b) { return b.left - a.left; }), 20) };
  return out;
}

function Dash_ops_(ctx, p) {
  var date = str_(p.date); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) date = today_();
  var full = ctx.role === 'ADMIN'; if (!full) { try { cashOk_(ctx); full = true; } catch (e) { full = false; } }
  var ck = 'OPS_' + (full ? 'F' : 'S') + '_' + date, c = CacheService.getScriptCache().get(ck);
  if (c) return JSON.parse(c);
  var ss = SpreadsheetApp.openById(CRM_SHEET_ID), src = { jobs: dopsRd_(ss, 'Jobs') };
  if (full) {
    src.tasks = dopsRd_(ss, 'Tasks'); src.reqs = dopsRd_(ss, 'Requests'); src.fixed = dopsRd_(ss, 'Fixed'); src.bills = dopsRd_(ss, 'Bills'); src.dues = dopsRd_(ss, 'Dues'); src.closing = dopsRd_(ss, 'Closing');
    var cr = cashRows_(), bal = {}, tot = 0; CASH_ACCTS.forEach(function (a) { bal[a] = 0; });
    cr.forEach(function (r) { var s = r.type === 'in' ? r.amount : -r.amount; bal[r.mode] = (bal[r.mode] || 0) + s; tot += s; });
    src.cash = { rows: cr, balances: bal, total: tot };
  }
  var out = dashOpsCalc_(src, date, today_(), full);
  try { CacheService.getScriptCache().put(ck, JSON.stringify(out), 30); } catch (e) {}
  return out;
}
