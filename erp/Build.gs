/** Build.gs - assembled desktop / PC build management */

var BUILD_TYPES = ['Processor', 'Motherboard', 'RAM', 'SSD', 'HDD', 'Cabinet', 'SMPS', 'GPU', 'Other'];
var BUILD_FLOW = { Draft: ['Completed', 'Cancelled'], Completed: ['Delivered', 'Cancelled'], Delivered: [], Cancelled: [] };

function Build_create_(ctx, p) {
  var name = str_(p.name);
  must_(name && name.length <= 80, 'Enter build name (example: i5 7th Gen PC).');
  var cid = '';
  if (p.customer && (str_(p.customer.mobile) || str_(p.customer.name))) cid = custUpsert_(ctx, p.customer).CustomerID;
  var id = nextId_('BLD');
  add_('BUILDS', { BuildID: id, Name: name, CustomerID: cid, Status: 'Draft', Note: str_(p.note).slice(0, 200), CreatedBy: ctx.name, CreatedAt: now_(), UpdatedAt: now_() });
  audit_(ctx, 'BUILD_CREATED', 'BUILD', id, name);
  return { buildId: id };
}
function buildOpen_(id) {
  var b = idx_('BUILDS', 'BuildID')[str_(id)];
  must_(b, 'Build not found.');
  must_(b.Status === 'Draft' || b.Status === 'Completed', 'This build is ' + b.Status + ' and cannot be changed.');
  return b;
}
function Build_add_(ctx, p) {
  var b = buildOpen_(p.buildId), type = str_(p.type);
  must_(BUILD_TYPES.indexOf(type) >= 0, 'Choose component type.');
  var prod, it = null, qty = 1;
  if (str_(p.code)) {
    it = findItem_(p.code);
    must_(it, 'Serial / Item ID not found in stock register.');
    prod = idx_('PRODUCT_MASTER', 'ProductID')[it.ProductID];
    must_(it.Status === 'Available', 'This item is not available (' + it.Status + (it.BuildID ? ' in ' + it.BuildID : '') + (it.OrderID ? ' / ' + it.OrderID : '') + ').');
  } else {
    prod = idx_('PRODUCT_MASTER', 'ProductID')[str_(p.productId)];
    must_(prod, 'Choose product.');
    must_(prod.TrackingType === 'QTY', 'This product is tracked individually - scan its serial / item ID.');
    qty = Math.floor(num_(p.qty)); must_(qty >= 1, 'Enter quantity.');
  }
  if (it) { itemStatus_(it, 'InBuild', { BuildID: b.BuildID }); }
  stockOp_(ctx, { pid: prod.ProductID, type: 'BUILD_USE', qty: qty, itemId: it ? it.ItemID : '', mfr: it ? it.MfrSerial : '', ref: b.BuildID });
  var id = nextId_('BCL');
  add_('BUILD_COMPONENTS', { LineID: id, BuildID: b.BuildID, ProductID: prod.ProductID, ComponentType: type, ItemID: it ? it.ItemID : '', MfrSerial: it ? it.MfrSerial : '', Qty: qty, Status: 'Active', AddedBy: ctx.name, AddedAt: now_() });
  b.UpdatedAt = now_(); save_('BUILDS', b);
  audit_(ctx, 'BUILD_COMPONENT_ADDED', 'BUILD', b.BuildID, type + ' ' + prod.Name);
  return { lineId: id };
}
function releaseComponent_(ctx, c, b) {
  var it = c.ItemID ? findItem_(c.ItemID) : null;
  stockOp_(ctx, { pid: c.ProductID, type: 'BUILD_RELEASE', qty: c.Qty, itemId: c.ItemID, mfr: c.MfrSerial, ref: b.BuildID });
  if (it) itemStatus_(it, 'Available', { BuildID: '' });
  c.Status = 'Removed'; save_('BUILD_COMPONENTS', c);
}
function Build_remove_(ctx, p) {
  var c = idx_('BUILD_COMPONENTS', 'LineID')[str_(p.lineId)];
  must_(c && c.Status === 'Active', 'Component not found.');
  var b = buildOpen_(c.BuildID);
  releaseComponent_(ctx, c, b);
  b.UpdatedAt = now_(); save_('BUILDS', b);
  audit_(ctx, 'BUILD_COMPONENT_REMOVED', 'BUILD', b.BuildID, c.ItemID || c.ProductID);
  return true;
}
function Build_status_(ctx, p) {
  var b = idx_('BUILDS', 'BuildID')[str_(p.buildId)];
  must_(b, 'Build not found.');
  var to = str_(p.status);
  must_((BUILD_FLOW[b.Status] || []).indexOf(to) >= 0, 'Build cannot change from ' + b.Status + ' to ' + to + '.');
  if (to === 'Cancelled' || to === 'Delivered') must_(ctx.role === 'ADMIN' || to === 'Delivered', 'Only Admin can cancel a build.');
  var comps = all_('BUILD_COMPONENTS').filter(function (c) { return c.BuildID === b.BuildID && c.Status === 'Active'; });
  if (to === 'Completed') must_(comps.length >= 1, 'Add at least one component.');
  if (to === 'Cancelled') comps.forEach(function (c) { releaseComponent_(ctx, c, b); });
  if (to === 'Delivered') {
    if (!b.CustomerID && p.customer) b.CustomerID = custUpsert_(ctx, p.customer).CustomerID;
    must_(b.CustomerID, 'Add customer (name + mobile) before delivery.');
    comps.forEach(function (c) {
      stockOp_(ctx, { pid: c.ProductID, type: 'BUILD_SOLD', qty: c.Qty, itemId: c.ItemID, mfr: c.MfrSerial, ref: b.BuildID });
      if (c.ItemID) itemStatus_(findItem_(c.ItemID), 'Sold', { BuildID: b.BuildID });
    });
  }
  b.Status = to; b.UpdatedAt = now_(); save_('BUILDS', b);
  audit_(ctx, 'BUILD_' + to.toUpperCase(), 'BUILD', b.BuildID, '');
  return { buildId: b.BuildID, status: to };
}
function Build_list_(ctx, p) {
  var q = str_(p.q).toLowerCase(), st = str_(p.status), cust = idx_('CUSTOMERS', 'CustomerID'), cnt = {};
  all_('BUILD_COMPONENTS').forEach(function (c) { if (c.Status === 'Active') cnt[c.BuildID] = (cnt[c.BuildID] || 0) + 1; });
  var rows = all_('BUILDS').filter(function (b) {
    if (st && b.Status !== st) return false;
    var c = cust[b.CustomerID] || {};
    return !q || (b.BuildID + ' ' + b.Name + ' ' + (c.Name || '') + ' ' + (c.Mobile || '')).toLowerCase().indexOf(q) >= 0;
  }).sort(function (a, b) { return a.BuildID < b.BuildID ? 1 : -1; }).slice(0, 100);
  return rows.map(function (b) { var c = cust[b.CustomerID] || {}; return { buildId: b.BuildID, name: b.Name, status: b.Status, customer: c.Name || '', mobile: c.Mobile || '', components: cnt[b.BuildID] || 0, createdAt: b.CreatedAt, by: b.CreatedBy }; });
}
function Build_get_(ctx, p) {
  var b = idx_('BUILDS', 'BuildID')[str_(p.id)];
  must_(b, 'Build not found.');
  var c = idx_('CUSTOMERS', 'CustomerID')[b.CustomerID] || {};
  var comps = all_('BUILD_COMPONENTS').filter(function (x) { return x.BuildID === b.BuildID && x.Status === 'Active'; }).map(function (x) {
    var pr = productById_(x.ProductID) || {};
    return { lineId: x.LineID, type: x.ComponentType, productId: x.ProductID, name: pr.Name || '', itemId: x.ItemID, serial: x.MfrSerial, qty: x.Qty };
  });
  return { buildId: b.BuildID, name: b.Name, status: b.Status, note: b.Note, customer: c.Name ? { id: c.CustomerID, name: c.Name, mobile: c.Mobile } : null, components: comps, next: BUILD_FLOW[b.Status] || [], types: BUILD_TYPES };
}
