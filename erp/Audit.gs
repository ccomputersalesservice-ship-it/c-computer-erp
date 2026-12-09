/** Audit.gs - Stock Audit (staff count blind, admin approves) */

var IN_SHOP = { Available: 1, Reserved: 1, Returned: 1, Damaged: 1 };

function setSetting_(key, value) {
  var m = idx_('SETTINGS', 'Key'), r = m[key];
  if (r) { r.Value = value; save_('SETTINGS', r); } else add_('SETTINGS', { Key: key, Value: value, Note: '' });
  after_(function () { cacheDropBig_('SET'); });
}
function openAudit_() { return str_((idx_('SETTINGS', 'Key')['AUDIT_OPEN'] || {}).Value); }

function Aud_open_(ctx, p) {
  var id = nextId_('AUD');
  setSetting_('AUDIT_OPEN', id);
  audit_(ctx, 'AUDIT_OPENED', 'AUDIT', id, str_(p.note));
  return { auditId: id };
}

function Aud_count_(ctx, p) {
  var aid = openAudit_();
  must_(aid, 'No stock audit is open. Ask Admin to start one.');
  var pid = str_(p.productId), prod = idx_('PRODUCT_MASTER', 'ProductID')[pid];
  must_(prod, 'Product not found.');
  var sys = num_(stk_(pid).Physical), counted = 0, damaged = 0, f = { missing: [], unregistered: [], duplicate: [], wrong: [], damagedFound: [] };
  if (prod.TrackingType === 'QTY') {
    counted = Math.floor(num_(p.counted)); damaged = Math.floor(num_(p.damaged));
    must_(counted >= 0 && damaged >= 0 && damaged <= counted, 'Counted quantity is not valid (damaged cannot be more than counted).');
  } else {
    var codes = (p.scanned || []).map(str_).filter(Boolean), seen = {}, present = {};
    codes.forEach(function (c) {
      var it = findItem_(c);
      var key = it ? it.ItemID : up_(c);
      if (seen[key]) { f.duplicate.push(c); return; }
      seen[key] = 1;
      if (!it) { f.unregistered.push(c); return; }
      if (it.ProductID !== pid) { f.wrong.push(c + ' (' + it.ItemID + ' is another product)'); return; }
      present[it.ItemID] = it;
      if (it.Status === 'Damaged') f.damagedFound.push(it.MfrSerial || it.ItemID);
    });
    all_('SERIAL_REGISTER').forEach(function (it) {
      if (it.ProductID === pid && IN_SHOP[it.Status] && !present[it.ItemID]) f.missing.push(it.ItemID + (it.MfrSerial ? ' / ' + it.MfrSerial : ''));
    });
    counted = Object.keys(present).length; damaged = f.damagedFound.length;
    sys = all_('SERIAL_REGISTER').filter(function (it) { return it.ProductID === pid && IN_SHOP[it.Status]; }).length;
  }
  var diff = counted - sys;
  var line = null;
  all_('STOCK_AUDIT').forEach(function (l) { if (l.AuditID === aid && l.ProductID === pid && l.Status === 'Counted') line = l; });
  var rec = { AuditID: aid, ProductID: pid, SystemQty: sys, CountedQty: counted, Diff: diff, DamagedQty: damaged, Status: 'Counted', Findings: JSON.stringify(f).slice(0, 40000), CountedBy: ctx.name, CountedAt: now_(), ApprovedBy: '', ApprovedAt: '', Note: str_(p.note).slice(0, 200) };
  if (line) { Object.keys(rec).forEach(function (k) { line[k] = rec[k]; }); save_('STOCK_AUDIT', line); }
  else { rec.LineID = nextId_('ADL'); add_('STOCK_AUDIT', rec); }
  audit_(ctx, 'AUDIT_COUNT', 'PRODUCT', pid, 'counted ' + counted);
  // staff do not get the system quantity back (blind count); admin does
  return ctx.role === 'ADMIN' ? { counted: counted, system: sys, diff: diff } : { counted: counted, saved: true };
}

function Aud_list_(ctx, p) {
  var aid = str_(p.auditId) || openAudit_(), admin = ctx.role === 'ADMIN';
  var sessions = {};
  var rows = all_('STOCK_AUDIT');
  rows.forEach(function (l) { var s = sessions[l.AuditID] = sessions[l.AuditID] || { auditId: l.AuditID, lines: 0, approved: 0, date: l.CountedAt.slice(0, 10) }; s.lines++; if (l.Status === 'Approved') s.approved++; });
  var out = rows.filter(function (l) { return l.AuditID === aid; }).map(function (l) {
    var pr = productById_(l.ProductID) || {}, o = { lineId: l.LineID, productId: l.ProductID, product: pr.Name || l.ProductID, tracking: pr.TrackingType, counted: l.CountedQty, damaged: l.DamagedQty, status: l.Status, by: l.CountedBy, at: l.CountedAt, note: l.Note };
    if (admin) { o.system = l.SystemQty; o.diff = l.Diff; o.findings = JSON.parse(l.Findings || '{}'); o.approvedBy = l.ApprovedBy; }
    return o;
  }).reverse();
  return { open: openAudit_(), auditId: aid, lines: out, sessions: admin ? Object.keys(sessions).sort().reverse().map(function (k) { return sessions[k]; }).slice(0, 30) : [] };
}

function Aud_decide_(ctx, p) {
  var l = idx_('STOCK_AUDIT', 'LineID')[str_(p.lineId)];
  must_(l && l.Status === 'Counted', 'This count is not waiting for approval.');
  if (up_(p.decision) === 'REJECT') {
    l.Status = 'Rejected'; l.ApprovedBy = ctx.name; l.ApprovedAt = now_(); save_('STOCK_AUDIT', l);
    audit_(ctx, 'AUDIT_REJECTED', 'AUDIT', l.LineID, l.ProductID);
    return true;
  }
  var prod = idx_('PRODUCT_MASTER', 'ProductID')[l.ProductID], f = JSON.parse(l.Findings || '{}'), msg = [];
  if (prod.TrackingType === 'QTY') {
    var s = stk_(l.ProductID), diff = l.CountedQty - s.Physical;      // use live stock, not the old snapshot
    if (diff > 0) stockOp_(ctx, { pid: l.ProductID, type: 'ADJUST_PLUS', qty: diff, ref: l.AuditID, note: 'Stock audit' });
    if (diff < 0) {
      must_(s.Available >= -diff, 'Cannot reduce: ' + (-diff) + ' missing but only ' + s.Available + ' available (rest is reserved/returned). Fix orders first.');
      stockOp_(ctx, { pid: l.ProductID, type: 'ADJUST_MINUS', qty: -diff, ref: l.AuditID, note: 'Stock audit' });
    }
    var more = l.DamagedQty - stk_(l.ProductID).Damaged;
    if (more > 0) { must_(stk_(l.ProductID).Available >= more, 'Not enough available stock to move to damaged.'); stockOp_(ctx, { pid: l.ProductID, type: 'DAMAGE', qty: more, ref: l.AuditID, note: 'Stock audit - damaged found' }); }
  } else {
    (f.missing || []).forEach(function (txt) {
      var it = findItem_(txt.split(' / ')[0]);
      if (!it || it.ProductID !== l.ProductID) return;
      if (it.Status === 'Available' || it.Status === 'Damaged' || it.Status === 'Returned') {
        var type = it.Status === 'Damaged' ? 'WRITE_OFF' : it.Status === 'Returned' ? null : 'ADJUST_MINUS';
        if (!type) { msg.push(it.ItemID + ' is waiting for return inspection - not changed'); return; }
        itemStatus_(it, 'Missing');
        stockOp_(ctx, { pid: l.ProductID, type: type, qty: 1, itemId: it.ItemID, mfr: it.MfrSerial, ref: l.AuditID, note: 'Stock audit - missing' });
      } else msg.push(it.ItemID + ' is ' + it.Status + ' (reserved for a customer) - not changed');
    });
  }
  l.Status = 'Approved'; l.ApprovedBy = ctx.name; l.ApprovedAt = now_();
  if (msg.length) l.Note = (l.Note ? l.Note + ' | ' : '') + msg.join('; ').slice(0, 150);
  save_('STOCK_AUDIT', l);
  audit_(ctx, 'AUDIT_APPROVED', 'AUDIT', l.LineID, l.ProductID);
  return { notes: msg };
}
