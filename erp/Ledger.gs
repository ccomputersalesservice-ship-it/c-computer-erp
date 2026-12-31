/** Ledger.gs - "Levana / Devana": money customers owe the shop and money the shop owes vendors, party-wise (like Hisab's Contacts Receivable / Payable).
 * Read-only from ERP data: sales bills marked Baki or part-paid, purchase bills (bill total minus what the bill says was paid),
 * Cash Book payments (in + "Customer Payment" = customer paid; out + "Vendor" = vendor paid, by party name),
 * plus opening balances copied once from Hisab (sheet PARTY_OPEN, add-only; the newest row per party counts). */
function ledgerOpenSheet_(create) {
  var s = ss_().getSheetByName('PARTY_OPEN');
  if (!s && create) { s = ss_().insertSheet('PARTY_OPEN'); s.getRange(1, 1, 1, 7).setValues([['Kind', 'Party', 'Amount', 'AsOf', 'By', 'At', 'Note']]).setFontWeight('bold'); s.setFrozenRows(1); }
  return s;
}
function lnorm_(s) { return up_(s).replace(/^M\s*\/\s*S\.?\s+/, '').replace(/\bPRIVATE\b/g, 'PVT').replace(/\bLIMITED\b/g, 'LTD').replace(/[^A-Z0-9]/g, ''); }   // PVT LTD = PRIVATE LIMITED
function ledgerOpens_() {
  var s = ledgerOpenSheet_(false), out = {};
  if (!s || s.getLastRow() < 2) return { rows: [], asOf: '' };
  var v = s.getRange(2, 1, s.getLastRow() - 1, 7).getValues(), asOf = '';
  v.forEach(function (r) {
    var kind = str_(r[0]), party = str_(r[1]); if (!party || (kind !== 'REC' && kind !== 'PAY')) return;
    var d = r[3] instanceof Date ? Utilities.formatDate(r[3], tz_(), 'yyyy-MM-dd') : str_(r[3]).slice(0, 10);
    out[kind + '|' + lnorm_(party)] = { kind: kind, party: party, amount: num_(r[2]), asOf: d };
    if (d > asOf) asOf = d;
  });
  return { rows: Object.keys(out).map(function (k) { return out[k]; }), asOf: asOf };
}
function ledgerBakiAmt_(o) {
  var nt = str_(o.Note), m = nt.match(/Pay:\s*([^·|]+)/i), b = nt.match(/BAKI\s+([\d.]+)/);
  if (b) return num_(b[1]);
  if (m && /baki|udhar|credit/i.test(m[1])) return num_(o.Total);
  return 0;
}
function ledgerPurTotal_(h, lines) {
  var nt = str_(h.Note), bt = nt.match(/\[BILLTOTAL:\s*([\d.]+)\]/);
  if (bt && num_(bt[1]) > 0) return num_(bt[1]);
  var amt = 0; (lines || []).forEach(function (l) { amt += num_(l.QtyReceived) * num_(l.PurchasePrice); });
  if (/\[GST:\s*price ma extra\]/i.test(nt)) amt = amt * 1.18;
  return Math.round(amt);
}
function ledgerPurPaid_(h, total) {
  var m = str_(h.Note).match(/\[PAY:\s*([^\]]*)\]/); if (!m) return 0;
  var t = str_(m[1]); if (/^baki/i.test(t)) return 0;
  var n = t.match(/([\d.]+)/); return n ? Math.min(num_(n[1]), total) : total;
}
function Ledger_sum_(ctx, p) {
  cashOk_(ctx);
  var op = ledgerOpens_(), cut = op.asOf, rec = {}, pay = {};
  var get = function (map, name) { var k = lnorm_(name); if (!k) return null; return map[k] = map[k] || { name: str_(name), mobile: '', open: 0, bills: 0, paid: 0, n: 0 }; };
  op.rows.forEach(function (r) { var x = get(r.kind === 'REC' ? rec : pay, r.party); if (x) x.open += r.amount; });
  var cust = idx_('CUSTOMERS', 'CustomerID'), GONE = { Cancelled: 1, Deleted: 1, Returned: 1 };
  all_('SALES_ORDERS').forEach(function (o) {
    if (GONE[o.Status] || (cut && String(o.OrderDate) <= cut)) return;
    var a = ledgerBakiAmt_(o); if (!(a > 0)) return;
    var c = cust[o.CustomerID] || {}, x = get(rec, c.Name || o.CustomerID); if (!x) return;
    x.bills += a; x.n++; if (!x.mobile) x.mobile = str_(c.Mobile);
  });
  var lines = {}; all_('PURCHASE_ITEMS').forEach(function (l) { (lines[l.PurchaseID] = lines[l.PurchaseID] || []).push(l); });
  all_('PURCHASES').forEach(function (h) {
    if (h.Status === 'Deleted' || (cut && String(h.PurchaseDate) <= cut)) return;
    var t = ledgerPurTotal_(h, lines[h.PurchaseID]), left = t - ledgerPurPaid_(h, t); if (!(left > 0)) return;
    var x = get(pay, h.Vendor); if (!x) return; x.bills += left; x.n++;
  });
  cashRows_().forEach(function (r) {
    if (!r.party || (cut && String(r.date) <= cut)) return;
    if (r.type === 'in' && r.cat === 'Customer Payment') { var a = rec[lnorm_(r.party)]; if (a) a.paid += num_(r.amount); }
    if (r.type === 'out' && r.cat === 'Vendor') { var b = pay[lnorm_(r.party)]; if (b) b.paid += num_(r.amount); }
  });
  var fin = function (map) {
    var rows = Object.keys(map).map(function (k) { var x = map[k]; x.left = Math.round((x.open + x.bills - x.paid) * 100) / 100; return x; }).filter(function (x) { return x.left > 0.5; });
    rows.sort(function (a, b) { return b.left - a.left; });
    var t = 0; rows.forEach(function (x) { t += x.left; });
    return { total: Math.round(t * 100) / 100, count: rows.length, rows: rows };
  };
  return { asOf: cut, openSet: !!op.rows.length, receivable: fin(rec), payable: fin(pay) };
}
/* owner only: copy opening balances from Hisab once (or again later: the newest row per party wins). Nothing old is changed. */
function Ledger_open_save_(ctx, p) {
  var kind = str_(p.kind); must_(kind === 'REC' || kind === 'PAY', 'Levana ke Devana pasand karo.');
  var asOf = str_(p.asOf); must_(validDate_(asOf) && asOf <= today_(), 'Date barabar nathi.');
  var rows = (p.rows || []).map(function (r) { return { party: str_(r.party).slice(0, 80), amount: Math.round(num_(r.amount) * 100) / 100 }; }).filter(function (r) { return r.party.length >= 2 && r.amount !== 0; });
  must_(rows.length >= 1 && rows.length <= 2000, 'Koi naam ane rakam mali nahi.');
  var s = ledgerOpenSheet_(true), at = now_();
  s.getRange(s.getLastRow() + 1, 1, rows.length, 7).setValues(rows.map(function (r) { return [kind, r.party, r.amount, asOf, ctx.name, at, 'Hisab opening']; }));
  audit_(ctx, 'LEDGER_OPENING', 'LEDGER', kind, rows.length + ' party as of ' + asOf);
  return { saved: rows.length };
}
