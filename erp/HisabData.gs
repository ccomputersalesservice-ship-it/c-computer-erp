// Hisab stock snapshot of 19 Nov 2026. [name, category, tracking, qty, serials[], hsn, note]
function hisabRows_() { return []; } // 29 Dec 2026: data removed from this public repo (it is in the owner's private Drive backup). Live server keeps its own copy.

// One-time import of the Hisab stock list (owner runs it). Safe to run again: products with the same name are skipped.
function menuImportHisab() {
  ownerOnly_();
  var rows = hisabRows_(), made = 0, skipped = 0, units = 0, errs = [];
  var have = {};
  all_('PRODUCT_MASTER').forEach(function (p) { have[up_(p.Name)] = 1; });
  for (var i = 0; i < rows.length; i += 40) {
    var chunk = rows.slice(i, i + 40);
    runTx_(function () {
      var ctx = { uid: 'OWNER', name: 'Owner' }, ref = 'OPENING-' + today_();
      chunk.forEach(function (r) {
        if (have[up_(r[0])]) { skipped++; return; }
        var pr = Prod_create_(ctx, { name: r[0], category: r[1], trackingType: r[2], reorderLevel: 0, sellPrice: 0, description: ('HSN ' + r[5] + (r[6] ? ' | ' + r[6] : '')).slice(0, 500) });
        have[up_(r[0])] = 1; made++;
        if (r[3] >= 1) {
          var prod = idx_('PRODUCT_MASTER', 'ProductID')[pr.id];
          receiveGoods_(ctx, prod, r[3], r[4], ref, 'OPENING_IN', 'Opening stock from Hisab 19 Nov 2026');
          units += r[3];
        }
      });
      audit_(ctx, 'OPENING_STOCK', 'STOCK', ref, 'Hisab import chunk ' + (i / 40 + 1));
    });
  }
  var msg = 'Hisab import done. Products added: ' + made + ', skipped (already there): ' + skipped + ', stock units added: ' + units;
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) {}
  return msg;
}
