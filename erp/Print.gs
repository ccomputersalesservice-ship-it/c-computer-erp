/** Print.gs - sticker data + print history (the actual drawing of barcodes happens in the browser) */

var LABEL_SIZES = ['50x25', '20x10'];

function Print_data_(ctx, p) {
  var out = [];
  (p.itemIds || []).slice(0, 300).forEach(function (code) {
    var it = findItem_(code);
    if (!it) return;
    var pr = productById_(it.ProductID) || {};
    out.push({ kind: 'ITEM', ref: it.ItemID, barcode: it.Barcode, itemId: it.ItemID, serial: it.MfrSerial, name: pr.Name || '', model: pr.Model || '', productId: it.ProductID });
  });
  (p.productIds || []).slice(0, 300).forEach(function (id) {
    var pr = productById_(id);
    if (pr) out.push({ kind: 'PRODUCT', ref: pr.ProductID, barcode: pr.Barcode, itemId: pr.ProductID, serial: '', name: pr.Name, model: pr.Model, productId: pr.ProductID });
  });
  must_(out.length, 'Nothing to print.');
  return out;
}
function Print_log_(ctx, p) {
  var size = str_(p.size), tpl = up_(p.template) === 'BARCODE' ? 'BARCODE' : 'PRODUCT';
  must_(LABEL_SIZES.indexOf(size) >= 0, 'Choose label size.');
  var refs = (p.refs || []).slice(0, 300), qty = Math.max(1, Math.floor(num_(p.qty)) || 1);
  must_(refs.length, 'Nothing to log.');
  refs.forEach(function (r) {
    add_('PRINT_HISTORY', { PrintID: nextId_('PRT'), DateTime: now_(), Kind: /^CC-ITM/.test(r) ? 'ITEM' : 'PRODUCT', RefID: r, Template: tpl, Size: size, Qty: qty, PrintedBy: ctx.name, Note: str_(p.note).slice(0, 100) });
  });
  return true;
}
function Print_history_(ctx, p) {
  var size = Math.min(Math.max(num_(p.size) || 30, 5), 100), page = Math.max(num_(p.page) || 1, 1), q = str_(p.q).toLowerCase();
  var rows = tail_('PRINT_HISTORY', 2000).filter(function (r) { return !q || (r.RefID + ' ' + r.PrintedBy + ' ' + r.Template).toLowerCase().indexOf(q) >= 0; }).reverse();
  return {
    total: rows.length, page: page, size: size,
    rows: rows.slice((page - 1) * size, page * size).map(function (r) { return { id: r.PrintID, dt: r.DateTime, kind: r.Kind, ref: r.RefID, template: r.Template, size: r.Size, qty: r.Qty, by: r.PrintedBy }; })
  };
}
