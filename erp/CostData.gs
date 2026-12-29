// Hisab cost prices of 19 Nov 2026. [name, cost]
function hisabCosts_() { return []; } // 29 Dec 2026: data removed from this public repo (it is in the owner's private Drive backup). Live server keeps its own copy.

// One-time: adds the CostPrice column and fills cost from Hisab (owner runs it from the Apps Script editor). Safe to repeat; fills only products whose cost is still 0.
function menuImportCosts() {
  ownerOnly_();
  var s = sh_('PRODUCT_MASTER'), n = TB.PRODUCT_MASTER.cols.length;
  if (s.getMaxColumns() < n) s.insertColumnsAfter(s.getMaxColumns(), n - s.getMaxColumns());
  s.getRange(1, n).setValue('CostPrice').setFontWeight('bold').setBackground('#0b1f4b').setFontColor('#ffffff');
  s.getRange(2, n, Math.max(1, s.getMaxRows() - 1), 1).setNumberFormat('0.##');
  var cost = {}; hisabCosts_().forEach(function (r) { cost[up_(r[0])] = r[1]; });
  var done = 0;
  runTx_(function () {
    all_('PRODUCT_MASTER').forEach(function (p) {
      var c = cost[up_(p.Name)];
      if (c > 0 && !(num_(p.CostPrice) > 0)) { p.CostPrice = c; save_('PRODUCT_MASTER', p); done++; }
    });
  });
  try { SpreadsheetApp.getActive().toast('Cost added for ' + done + ' products'); } catch (e) {}
  Logger.log('Cost added for ' + done + ' products');
  return done;
}
