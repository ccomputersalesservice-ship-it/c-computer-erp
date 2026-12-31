/** Stock.gs - the ONLY place where stock numbers change, plus serial register & scan lookup */

var STOCK_FIELDS = ['Physical', 'Available', 'Reserved', 'Sold', 'Returned', 'Damaged'];
// Physical = Available + Reserved + Returned + Damaged  (goods inside the shop)
// Sold = units with customers.
var MOVE_DELTA = {
  PURCHASE_IN:     function (q) { return { Physical: q, Available: q }; },
  OPENING_IN:      function (q) { return { Physical: q, Available: q }; },
  RESERVE:         function (q) { return { Available: -q, Reserved: q }; },
  RELEASE:         function (q) { return { Available: q, Reserved: -q }; },
  DELIVER:         function (q) { return { Reserved: -q, Physical: -q, Sold: q }; },
  RETURN_IN:       function (q) { return { Sold: -q, Returned: q, Physical: q }; },
  INSPECT_OK:      function (q) { return { Returned: -q, Available: q }; },
  INSPECT_DAMAGED: function (q) { return { Returned: -q, Damaged: q }; },
  DAMAGE:          function (q) { return { Available: -q, Damaged: q }; },
  WRITE_OFF:       function (q) { return { Damaged: -q, Physical: -q }; },
  BUILD_USE:       function (q) { return { Available: -q, Physical: -q }; },
  BUILD_RELEASE:   function (q) { return { Available: q, Physical: q }; },
  BUILD_SOLD:      function (q) { return { Sold: q }; },
  ADJUST_PLUS:     function (q) { return { Available: q, Physical: q }; },
  ADJUST_MINUS:    function (q) { return { Available: -q, Physical: -q }; },
  HISAB_OUT:       function (q) { return { Available: -q, Physical: -q, Sold: q }; },
  PART_UNDO:       function (q) { return { Available: q, Physical: q, Sold: -q }; }   // a part fitted by mistake goes back to stock (reverse of HISAB_OUT)
};

function stk_(pid) {
  var m = stockMap_(), s = m[pid];
  if (!s) s = add_('STOCK_REGISTER', { ProductID: pid, Physical: 0, Available: 0, Reserved: 0, Sold: 0, Returned: 0, Damaged: 0, UpdatedAt: now_() });
  return s;
}
/**
 * spec: {pid, type, qty, itemId, mfr, ref, note}
 * Applies the stock change, refuses negative stock, writes the permanent movement row.
 */
function stockOp_(ctx, spec) {
  var q = Math.floor(num_(spec.qty));
  if (!(q >= 1)) throw new Error('stockOp_: bad qty');
  var fn = MOVE_DELTA[spec.type];
  if (!fn) throw new Error('stockOp_: bad type ' + spec.type);
  var s = stk_(spec.pid), prev = s.Available, d = fn(q), pr = productById_(spec.pid);
  Object.keys(d).forEach(function (k) { s[k] = num_(s[k]) + d[k]; });
  STOCK_FIELDS.forEach(function (f) {
    must_(s[f] >= 0, 'Not enough stock' + (pr ? ' for ' + pr.Name : '') + '. Stock cannot go below zero.');
  });
  if (s.Physical !== s.Available + s.Reserved + s.Returned + s.Damaged) throw new Error('Stock invariant broken for ' + spec.pid);
  s.UpdatedAt = now_();
  save_('STOCK_REGISTER', s);
  add_('STOCK_MOVEMENTS', {
    MoveID: nextId_('MOV'), DateTime: now_(), ProductID: spec.pid, Qty: q, ItemID: spec.itemId || '', MfrSerial: spec.mfr || '',
    Type: spec.type, StaffName: ctx ? ctx.name : '', RefID: spec.ref || '', PrevAvailable: prev, NewAvailable: s.Available, Note: str_(spec.note).slice(0, 200)
  });
  return s;
}

// ---------- serial / item register ----------
function serialMap_() {
  if (G.sm) return G.sm;
  var m = {};
  all_('SERIAL_REGISTER').forEach(function (it) { if (it.MfrSerial && it.Status !== 'Deleted') m[up_(it.MfrSerial)] = it; });
  G.sm = m;
  return m;
}
function itemStatus_(it, status, extra) {
  it.Status = status; it.UpdatedAt = now_();
  if (extra) Object.keys(extra).forEach(function (k) { it[k] = extra[k]; });
  save_('SERIAL_REGISTER', it);
}
/** Creates item records + stock for received goods. Returns created items. */
function receiveGoods_(ctx, prod, qty, serials, purchaseId, type, note) {
  qty = Math.floor(num_(qty));
  must_(qty >= 1, 'Quantity must be 1 or more.');
  if (prod.TrackingType === 'QTY') {
    // no item register for QTY products, but the owner may type serials: each serial is stored on its own stock movement row (searchable in Stock moves)
    var qs = (serials || []).map(str_).filter(Boolean), qseen = {}, used = {};
    must_(qs.length <= qty, prod.Name + ': more serials than quantity.');
    if (qs.length) {
      var smq = serialMap_();
      all_('STOCK_MOVEMENTS').forEach(function (m) { if (m.MfrSerial && (m.Type === 'PURCHASE_IN' || m.Type === 'OPENING_IN')) used[up_(m.MfrSerial)] = m.ProductID; });
      qs.forEach(function (sn) {
        var k = up_(sn);
        must_(/^[A-Za-z0-9._\/\-]{3,40}$/.test(sn), 'Serial "' + sn + '" has invalid characters.');
        must_(!qseen[k], 'Serial ' + sn + ' is repeated in this entry.');
        must_(!smq[k] && !used[k], 'Serial ' + sn + ' is already registered.');
        qseen[k] = 1;
      });
    }
    qs.forEach(function (sn) { stockOp_(ctx, { pid: prod.ProductID, type: type, qty: 1, mfr: sn, ref: purchaseId, note: note }); });
    if (qty - qs.length > 0) stockOp_(ctx, { pid: prod.ProductID, type: type, qty: qty - qs.length, ref: purchaseId, note: note });
    return [];
  }
  serials = (serials || []).map(str_).filter(Boolean);
  if (prod.TrackingType === 'SERIAL') must_(serials.length === qty, prod.Name + ': enter exactly ' + qty + ' serial number(s). You entered ' + serials.length + '.');
  else must_(serials.length === 0 || serials.length === qty, prod.Name + ': serial count must match quantity (or leave blank).');
  var sm = serialMap_(), seen = {};
  serials.forEach(function (sn) {
    var k = up_(sn);
    must_(/^[A-Za-z0-9._\/\-]{3,40}$/.test(sn), 'Serial "' + sn + '" has invalid characters.');
    must_(!seen[k], 'Serial ' + sn + ' is repeated in this entry.');
    must_(!sm[k], 'Serial ' + sn + ' is already registered (' + (sm[k] ? sm[k].ItemID : '') + ').');
    seen[k] = 1;
  });
  var ids = nextIds_('ITM', qty), out = [];
  for (var i = 0; i < qty; i++) {
    var it = add_('SERIAL_REGISTER', {
      ItemID: ids[i], ProductID: prod.ProductID, MfrSerial: serials[i] || '', Barcode: itemBarcode_(ids[i]),
      PurchaseID: purchaseId, Status: 'Available', OrderID: '', BuildID: '', CreatedAt: now_(), UpdatedAt: now_()
    });
    if (serials[i]) sm[up_(serials[i])] = it;
    stockOp_(ctx, { pid: prod.ProductID, type: type, qty: 1, itemId: ids[i], mfr: serials[i] || '', ref: purchaseId, note: note });
    out.push({ itemId: ids[i], serial: serials[i] || '', barcode: it.Barcode, productId: prod.ProductID });
  }
  return out;
}

function itemOut_(it) {
  var p = productById_(it.ProductID) || {};
  return {
    itemId: it.ItemID, serial: it.MfrSerial, barcode: it.Barcode, productId: it.ProductID, productName: p.Name || '', model: p.Model || '',
    status: it.Status, purchaseId: it.PurchaseID, orderId: it.OrderID, buildId: it.BuildID, createdAt: it.CreatedAt
  };
}
function Serial_list_(ctx, p) {
  var q = str_(p.q).toLowerCase(), st = str_(p.status), pid = str_(p.productId);
  var size = Math.min(Math.max(num_(p.size) || 25, 5), 100), page = Math.max(num_(p.page) || 1, 1);
  var rows = all_('SERIAL_REGISTER').filter(function (it) {
    if (it.Status === 'Deleted' && st !== 'Deleted') return false;
    if (st && it.Status !== st) return false;
    if (pid && it.ProductID !== pid) return false;
    if (q) {
      var pr = productById_(it.ProductID);
      var hay = (it.ItemID + ' ' + it.MfrSerial + ' ' + it.Barcode + ' ' + it.OrderID + ' ' + (pr ? pr.Name + ' ' + pr.Model : '')).toLowerCase();
      if (!matchTokens_(hay, q)) return false;
    }
    return true;
  });
  rows.sort(function (a, b) { return a.ItemID < b.ItemID ? 1 : -1; });
  return { rows: rows.slice((page - 1) * size, page * size).map(itemOut_), total: rows.length, page: page, size: size };
}
function findItem_(code) {
  code = str_(code);
  if (!code) return null;
  var map = idx_('SERIAL_REGISTER', 'ItemID');
  var m;
  if ((m = code.match(/^CC-ITM-(\d+)$/i))) return map['CC-ITM-' + pad_(Number(m[1]), 5)] || null;
  if (/^90\d{8}$/.test(code)) return map['CC-ITM-' + pad_(Number(code.slice(2)), 5)] || null;
  return serialMap_()[up_(code)] || null;
}
function Serial_item_(ctx, p) {
  var it = findItem_(p.code);
  must_(it, 'Item not found.');
  var out = itemOut_(it);
  out.history = tail_('STOCK_MOVEMENTS', 4000).filter(function (m) { return m.ItemID === it.ItemID; }).reverse().slice(0, 30).map(moveOut_);
  return out;
}
function Serial_free_(ctx, p) {
  var pid = str_(p.productId), line = p.buy ? partBuy_().line : null;
  return all_('SERIAL_REGISTER').filter(function (it) { return it.ProductID === pid && it.Status === 'Available'; })
    .slice(0, 300).map(function (it) {
      var o = { itemId: it.ItemID, serial: it.MfrSerial, barcode: it.Barcode };
      if (line) { var b = line[it.PurchaseID + '|' + pid]; if (b) { o.buyDate = b.date; if (ctx.role === 'ADMIN') o.buyPrice = b.price; } }
      return o;
    });
}

// ---------- scan lookup (fast path) ----------
function Scan_lookup_(ctx, p) {
  var code = str_(p.code);
  must_(code, 'Nothing scanned.');
  var it = null, prod = null;
  if (/^CC-ITM-\d+$/i.test(code) || /^90\d{8}$/.test(code)) it = findItem_(code);
  if (!it) {
    var low = code.toLowerCase(), list = products_();
    for (var i = 0; i < list.length; i++) {
      var x = list[i];
      if (x.Barcode === code || x.ProductID.toLowerCase() === low || (x.SKU && x.SKU.toLowerCase() === low)) { prod = x; break; }
    }
  }
  if (!it && !prod) it = findItem_(code);
  if (it) prod = productById_(it.ProductID);
  if (!prod) return { kind: 'UNKNOWN', code: code };
  var o = {}; Object.keys(prod).forEach(function (k) { if (k !== '_s') o[k] = prod[k]; });
  if (ctx.role !== 'ADMIN') { delete o.CostPrice; delete o.SellPrice; }   // only the owner sees cost / selling price
  o.stock = stockOut_(stockMap_()[prod.ProductID]);
  return { kind: it ? 'ITEM' : 'PRODUCT', code: code, product: o, item: it ? itemOut_(it) : null };
}

// ---------- stock views ----------
function Stock_list_(ctx, p) {
  var q = str_(p.q), cat = str_(p.category), low = !!p.low;
  var size = Math.min(Math.max(num_(p.size) || 30, 5), 100), page = Math.max(num_(p.page) || 1, 1);
  var sm = stockMap_();
  var rows = products_().filter(function (x) {
    if (x.Active !== 'YES' && !p.inactive) return false;
    if (cat && x.Category !== cat) return false;
    if (q && !matchTokens_(x._s, q)) return false;
    if (low && !(x.ReorderLevel > 0 && num_(sm[x.ProductID] && sm[x.ProductID].Available) <= x.ReorderLevel)) return false;
    return true;
  });
  rows.sort(function (a, b) { return a.Name < b.Name ? -1 : 1; });
  var tot = { physical: 0, available: 0, reserved: 0, sold: 0, returned: 0, damaged: 0 };
  rows.forEach(function (x) { var s = stockOut_(sm[x.ProductID]); Object.keys(tot).forEach(function (k) { tot[k] += s[k]; }); });
  return {
    total: rows.length, page: page, size: size, totals: tot,
    rows: rows.slice((page - 1) * size, page * size).map(function (x) {
      return { ProductID: x.ProductID, Name: x.Name, Category: x.Category, Brand: x.Brand, Model: x.Model, TrackingType: x.TrackingType, ReorderLevel: x.ReorderLevel, stock: stockOut_(sm[x.ProductID]) };
    })
  };
}
function moveOut_(m) {
  var pr = productById_(m.ProductID);
  return { id: m.MoveID, dt: m.DateTime, productId: m.ProductID, product: pr ? pr.Name : m.ProductID, qty: m.Qty, itemId: m.ItemID, serial: m.MfrSerial, type: m.Type, staff: m.StaffName, ref: m.RefID, prev: m.PrevAvailable, next: m.NewAvailable, note: m.Note };
}
function Stock_moves_(ctx, p) {
  var pid = str_(p.productId), type = str_(p.type), q = str_(p.q).toLowerCase(), from = str_(p.from), to = str_(p.to);
  var size = Math.min(Math.max(num_(p.size) || 30, 5), 100), page = Math.max(num_(p.page) || 1, 1);
  var rows = tail_('STOCK_MOVEMENTS', 5000).filter(function (m) {
    if (pid && m.ProductID !== pid) return false;
    if (type && m.Type !== type) return false;
    if (from && m.DateTime.slice(0, 10) < from) return false;
    if (to && m.DateTime.slice(0, 10) > to) return false;
    if (q) { var pr = productById_(m.ProductID); if (!matchTokens_((m.ItemID + ' ' + m.MfrSerial + ' ' + m.RefID + ' ' + m.StaffName + ' ' + (pr ? pr.Name : '')).toLowerCase(), q)) return false; }
    return true;
  }).reverse();
  return { rows: rows.slice((page - 1) * size, page * size).map(moveOut_), total: rows.length, page: page, size: size };
}

// ---------- damage / inspection / write-off ----------
function Stock_damage_(ctx, p) {
  var pid = str_(p.productId), prod = productById_(pid);
  must_(prod, 'Product not found.');
  must_(str_(p.note).length >= 3, 'Write a short reason for the damage.');
  if (prod.TrackingType === 'QTY') {
    var q = Math.floor(num_(p.qty)); must_(q >= 1, 'Enter quantity.');
    stockOp_(ctx, { pid: pid, type: 'DAMAGE', qty: q, note: p.note });
  } else {
    var it = findItem_(p.itemId); must_(it && it.ProductID === pid, 'Choose the item.');
    must_(it.Status === 'Available', 'Only Available items can be marked damaged (this one is ' + it.Status + ').');
    itemStatus_(it, 'Damaged');
    stockOp_(ctx, { pid: pid, type: 'DAMAGE', qty: 1, itemId: it.ItemID, mfr: it.MfrSerial, note: p.note });
  }
  audit_(ctx, 'STOCK_DAMAGE', 'PRODUCT', pid, str_(p.note));
  return true;
}
function Stock_inspect_(ctx, p) {
  var pid = str_(p.productId), prod = productById_(pid);
  must_(prod, 'Product not found.');
  var ok = up_(p.result) === 'OK', type = ok ? 'INSPECT_OK' : 'INSPECT_DAMAGED';
  if (prod.TrackingType === 'QTY') {
    var q = Math.floor(num_(p.qty)); must_(q >= 1, 'Enter quantity.');
    stockOp_(ctx, { pid: pid, type: type, qty: q, note: p.note });
  } else {
    var it = findItem_(p.itemId); must_(it && it.ProductID === pid, 'Choose the item.');
    must_(it.Status === 'Returned', 'This item is not waiting for inspection.');
    itemStatus_(it, ok ? 'Available' : 'Damaged');
    stockOp_(ctx, { pid: pid, type: type, qty: 1, itemId: it.ItemID, mfr: it.MfrSerial, note: p.note });
  }
  audit_(ctx, 'RETURN_INSPECTED', 'PRODUCT', pid, up_(p.result));
  return true;
}
function Stock_writeoff_(ctx, p) {
  var pid = str_(p.productId), prod = productById_(pid);
  must_(prod, 'Product not found.');
  must_(str_(p.note).length >= 3, 'Write a short reason.');
  if (prod.TrackingType === 'QTY') {
    var q = Math.floor(num_(p.qty)); must_(q >= 1, 'Enter quantity.');
    stockOp_(ctx, { pid: pid, type: 'WRITE_OFF', qty: q, note: p.note });
  } else {
    var it = findItem_(p.itemId); must_(it && it.ProductID === pid, 'Choose the item.');
    must_(it.Status === 'Damaged', 'Only Damaged items can be written off.');
    itemStatus_(it, 'WrittenOff');
    stockOp_(ctx, { pid: pid, type: 'WRITE_OFF', qty: 1, itemId: it.ItemID, mfr: it.MfrSerial, note: p.note });
  }
  audit_(ctx, 'STOCK_WRITEOFF', 'PRODUCT', pid, str_(p.note));
  return true;
}

// ---------- opening stock (only after audit + owner approval) ----------
function Stock_opening_(ctx, p) {
  must_(p.approved === true, 'Tick the box: stock audit done and owner approved.');
  var rows = p.rows || [];
  must_(rows.length >= 1 && rows.length <= 200, 'Add 1 to 200 rows.');
  var done = [], pmap = idx_('PRODUCT_MASTER', 'ProductID'), ref = 'OPENING-' + today_();
  rows.forEach(function (r) {
    var prod = pmap[str_(r.productId)];
    must_(prod, 'Product ' + r.productId + ' not found.');
    var created = receiveGoods_(ctx, prod, r.qty, r.serials, ref, 'OPENING_IN', 'Opening stock');
    done.push({ productId: prod.ProductID, name: prod.Name, qty: Math.floor(num_(r.qty)), items: created });
  });
  audit_(ctx, 'OPENING_STOCK', 'STOCK', ref, rows.length + ' rows');
  return done;
}

// ---------- own serial numbers for stock that has none (owner only) ----------
function ownSerialCode_(prod) {
  var t = up_(str_(prod && prod.Name) + ' ' + str_(prod && prod.Category)), M = [['SSD', /\bSSD\b|SOLID STATE/], ['HDD', /\bHDD\b|HARD DISK|HARDDISK|PASS ?PORT/], ['RAM', /\bRAM\b|DDR\d|MEMORY/], ['MON', /MONITOR|\bLED\b|\bLCD\b/], ['KBD', /KEYBOARD|KEY BOARD/], ['MSE', /\bMOUSE\b/], ['CAB', /CABLE|EXTENSION|\bHDMI\b|\bVGA\b/], ['CAS', /CASING|CABINET/], ['CPU', /PROCESSOR|\bCPU\b|CORE I\d|RYZEN/], ['MBD', /MOTHER ?BOARD|\bMB\b/], ['GPU', /GRAPHIC|\bGPU\b|GEFORCE/], ['SMP', /\bSMPS\b|\bPSU\b|POWER SUPPLY/], ['LAP', /LAPTOP|NOTEBOOK/], ['PRN', /PRINTER|CARTRIDGE|TONER/], ['PEN', /PEN ?DRIVE|PENDRIVE|FLASH DRIVE/], ['CAM', /WEB ?CAM|CAMERA|\bCCTV\b/], ['UPS', /\bUPS\b|BATTERY/]];
  for (var i = 0; i < M.length; i++) if (M[i][1].test(t)) return M[i][0];
  var c = up_(str_(prod && prod.Category)).replace(/[^A-Z]/g, '');
  return c && c !== 'OTHER' ? c.slice(0, 3) : 'CC';
}
function ownSerialMake_(used, n, prod) {
  var d = new Date(), pre = ownSerialCode_(prod) + String(d.getFullYear()).slice(2) + pad_(d.getMonth() + 1, 2) + pad_(d.getDate(), 2) + '-', CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', out = [];
  while (out.length < n) {
    var t = ''; for (var i = 0; i < 5; i++) t += CH.charAt(Math.floor(Math.random() * CH.length));
    var sn = pre + t; if (!used[up_(sn)]) { used[up_(sn)] = 1; out.push(sn); }
  }
  return out;
}
/** QTY product -> becomes Item-ID tracked and every Available piece gets its own serial.
 *  Item/Serial product -> only pieces that have a blank serial get one. Stock numbers do not change. */
function Stock_serialize_(ctx, p) {
  var pid = str_(p.productId), prod = productById_(pid);
  must_(prod, 'Product not found.');
  var s = stk_(pid), used = {}, sm = serialMap_();
  Object.keys(sm).forEach(function (k) { used[k] = 1; });
  var made = [];
  // optional: serials typed by the owner from the supplier bill (must match the piece count exactly, no duplicates)
  var given = []; if (p.serials && p.serials.length) { var seen = {}; p.serials.forEach(function (x) { var u = up_(str_(x)).replace(/\s+/g, ''); if (u) given.push(u); });
    given.forEach(function (u) { must_(!seen[u], 'Same serial 2 var lakhyu: ' + u); seen[u] = 1; must_(!used[u], 'Aa serial stock ma pehla thi chhe: ' + u); must_(u.length >= 3 && u.length <= 40, 'Serial 3 thi 40 akshar nu hovu joie: ' + u); }); }
  if (prod.TrackingType === 'QTY') {
    var q = Math.floor(num_(s.Available));
    must_(q >= 1, 'Aa product nu stock 0 chhe.');
    must_(q <= 300, 'Ek var ma 300 sudhi j. Pehla stock ochhu karo.');
    must_(num_(s.Reserved) === 0 && num_(s.Returned) === 0 && num_(s.Damaged) === 0, 'Pehla pending order / return / damaged puru karo, pachhi serial banavo.');
    must_(!all_('SERIAL_REGISTER').some(function (x) { return x.ProductID === pid; }), 'Aa product ma item pehla thi chhe.');
    if (p.check) return { count: q, tracking: 'QTY', name: prod.Name };
    if (given.length) must_(given.length === q, 'Stock ma ' + q + ' piece che, tame ' + given.length + ' serial lakhya. Barabar ginti joie.');
    var sns = given.length ? given : ownSerialMake_(used, q, prod), ids = nextIds_('ITM', q);
    for (var i = 0; i < q; i++) {
      var it = add_('SERIAL_REGISTER', { ItemID: ids[i], ProductID: pid, MfrSerial: sns[i], Barcode: itemBarcode_(ids[i]), PurchaseID: '', Status: 'Available', OrderID: '', BuildID: '', CreatedAt: now_(), UpdatedAt: now_() });
      made.push({ itemId: it.ItemID, serial: sns[i] });
    }
    var prow = idx_('PRODUCT_MASTER', 'ProductID')[pid]; prow.TrackingType = 'ITEMID'; prow.UpdatedAt = now_(); save_('PRODUCT_MASTER', prow);
  } else {
    var blanks = all_('SERIAL_REGISTER').filter(function (x) { return x.ProductID === pid && x.Status === 'Available' && !str_(x.MfrSerial); }).slice(0, 300);
    must_(blanks.length >= 1, 'Badha Available piece ma serial pehla thi chhe.');
    if (p.check) return { count: blanks.length, tracking: prod.TrackingType, name: prod.Name };
    if (given.length) must_(given.length === blanks.length, 'Serial vagar na ' + blanks.length + ' piece che, tame ' + given.length + ' serial lakhya. Barabar ginti joie.');
    var sn2 = given.length ? given : ownSerialMake_(used, blanks.length, prod);
    blanks.forEach(function (x, j) { x.MfrSerial = sn2[j]; x.UpdatedAt = now_(); save_('SERIAL_REGISTER', x); made.push({ itemId: x.ItemID, serial: sn2[j] }); });
  }
  audit_(ctx, 'STOCK_SERIALIZE', 'PRODUCT', pid, prod.Name + ' x' + made.length);
  return { productId: pid, name: prod.Name + (prod.Model ? ' ' + prod.Model : ''), items: made };
}

// own serials for stock without serial: Admin, and the staff member named Nakul (owner's choice)
function Stock_serializeAllowed_(ctx, p) {
  must_(ctx.role === 'ADMIN' || ctx.role === 'ACCOUNTS' || /nakul/i.test(String(ctx.name || '')), 'Only Admin or Accounts (Nakul, Medam) can do this.');
  return Stock_serialize_(ctx, p);
}

// Purchase screen: "Darek piece ne serial apo" -> product becomes Item-ID tracked. Admin or Nakul (same rule as own serials).
function Prod_trkItem_(ctx, p) {
  must_(ctx.role === 'ADMIN' || ctx.role === 'ACCOUNTS' || /nakul/i.test(String(ctx.name || '')), 'Only Admin or Accounts (Nakul, Medam) can do this.');
  var pid = str_(p.productId), prod = productById_(pid);
  must_(prod, 'Product not found.');
  if (prod.TrackingType !== 'QTY') return { productId: pid, tracking: prod.TrackingType };
  var s = stk_(pid);
  if (Math.floor(num_(s.Available)) >= 1) { Stock_serialize_(ctx, { productId: pid }); return { productId: pid, tracking: 'ITEMID' }; }
  must_(num_(s.Physical) + num_(s.Sold) + num_(s.Returned) + num_(s.Damaged) === 0 && !all_('SERIAL_REGISTER').some(function (x) { return x.ProductID === pid; }), 'Aa product ma pehla no hisab chhe, Admin ne kaho.');
  var prow = idx_('PRODUCT_MASTER', 'ProductID')[pid]; prow.TrackingType = 'ITEMID'; prow.UpdatedAt = now_(); save_('PRODUCT_MASTER', prow);
  audit_(ctx, 'PRODUCT_TRACK_ITEMID', 'PRODUCT', pid, prod.Name);
  after_(function () { cacheDropBig_('PM'); });
  return { productId: pid, tracking: 'ITEMID' };
}

// many products at once (max 10 per call): same rules as one product; failures are listed, nothing else is touched
function Stock_serializeMany_(ctx, p) {
  must_(ctx.role === 'ADMIN' || ctx.role === 'ACCOUNTS' || /nakul/i.test(String(ctx.name || '')), 'Only Admin or Accounts (Nakul, Medam) can do this.');
  var ids = (p.productIds || []).slice(0, 10), done = [], fail = [];
  ids.forEach(function (pid) {
    try { done.push(Stock_serialize_(ctx, { productId: pid })); }
    catch (e) { fail.push({ productId: pid, name: (productById_(pid) || {}).Name || pid, error: String(e && e.message || e) }); }
  });
  return { done: done, fail: fail };
}

// ---------- Hisab Excel sync: ONLY stock quantity of QTY products (ADMIN). Photos / product data never touched ----------
function Stock_sync_(ctx, p) {
  var rows = p.rows || [];
  must_(rows.length >= 1 && rows.length <= 400, '1 thi 400 row j.');
  var ref = 'HISAB-SYNC-' + today_(), done = [];
  rows.forEach(function (r) {
    var pid = str_(r.productId), prod = productById_(pid);
    if (!prod) return;
    var want = Math.floor(num_(r.qty)); if (!(want >= 0)) return;
    if (prod.TrackingType !== 'QTY') {   // serial / item-id products: only "not in Hisab at all" (0) -> every Available piece is removed from stock (history kept)
      if (want !== 0) return;
      var left = all_('SERIAL_REGISTER').filter(function (x) { return x.ProductID === pid && x.Status === 'Available'; });
      if (!left.length || left.length > 100) return;
      left.forEach(function (it) {
        itemStatus_(it, 'Deleted');
        stockOp_(ctx, { pid: pid, type: 'ADJUST_MINUS', qty: 1, itemId: it.ItemID, mfr: it.MfrSerial, ref: ref, note: 'Hisab stock sync (not in Hisab)' });
      });
      done.push({ productId: pid, name: prod.Name, from: left.length, to: 0 });
      return;
    }
    var s = stk_(pid), have = Math.floor(num_(s.Available)), d = want - have;
    if (d === 0) return;
    stockOp_(ctx, { pid: pid, type: d > 0 ? 'ADJUST_PLUS' : 'ADJUST_MINUS', qty: Math.abs(d), ref: ref, note: 'Hisab stock sync' });
    done.push({ productId: pid, name: prod.Name, from: have, to: want });
  });
  audit_(ctx, 'HISAB_STOCK_SYNC', 'STOCK', ref, done.length + ' products');
  return done;
}

// Nakul (or admin) sends the Hisab comparison for approval; admin approves -> only then stock changes
function Stock_syncReq_(ctx, p) {
  must_(ctx.role === 'ADMIN' || /nakul/i.test(ctx.name || ''), 'Aa option Nakul ane Admin mate j chhe.');
  var rows = (p.rows || []).map(function (r) { return { productId: str_(r.productId), name: str_(r.name).slice(0, 80), from: Math.floor(num_(r.from)), qty: Math.floor(num_(r.qty)) }; })
    .filter(function (r) { return r.productId && r.qty >= 0; });
  must_(rows.length >= 1 && rows.length <= 400, '1 thi 400 row j.');
  var id = nextId_('SSY');
  add_('STOCKSYNC', { SyncID: id, Status: 'Pending', RowsJson: JSON.stringify(rows), Summary: rows.length + ' products', CreatedBy: ctx.name, CreatedAt: now_(), ApprovedBy: '', ApprovedAt: '', Note: '' });
  audit_(ctx, 'STOCKSYNC_REQUEST', 'STOCKSYNC', id, rows.length + ' products');
  return { id: id, count: rows.length };
}
function Stock_syncList_(ctx, p) {
  return all_('STOCKSYNC').filter(function (x) { return !p.status || x.Status === p.status; }).reverse().slice(0, 20).map(function (x) {
    return { id: x.SyncID, status: x.Status, by: x.CreatedBy, at: x.CreatedAt, approvedBy: x.ApprovedBy, rows: JSON.parse(x.RowsJson || '[]') };
  });
}
function Stock_syncDo_(ctx, p) {
  var x = idx_('STOCKSYNC', 'SyncID')[str_(p.id)]; must_(x, 'Request not found.');
  must_(x.Status === 'Pending', 'Aa request pehla thi ' + x.Status + ' chhe.');
  var done = [];
  if (p.approve) done = Stock_sync_(ctx, { rows: JSON.parse(x.RowsJson || '[]') });
  x.Status = p.approve ? 'Approved' : 'Rejected'; x.ApprovedBy = ctx.name; x.ApprovedAt = now_(); x.Note = p.approve ? done.length + ' changed' : '';
  save_('STOCKSYNC', x);
  audit_(ctx, p.approve ? 'STOCKSYNC_APPROVED' : 'STOCKSYNC_REJECTED', 'STOCKSYNC', x.SyncID, x.Note);
  return { changed: done.length };
}

// Admin: create many products from Hisab names (QTY, category Other) and fill stock in one call
function Stock_bulkNew_(ctx, p) {
  var rows = p.rows || [];
  must_(rows.length >= 1 && rows.length <= 80, '1 thi 80 product j.');
  var made = [], fail = [];
  rows.forEach(function (r) {
    try {
      var o = Prod_create_(ctx, { name: str_(r.name).trim(), category: 'Other', trackingType: 'QTY', reorderLevel: 0, brand: '', model: '', sellPrice: 0 });
      made.push({ productId: o.id, qty: Math.floor(num_(r.qty)) });
    } catch (e) { fail.push(str_(r.name) + ' (' + e.message + ')'); }
  });
  var ref = 'HISAB-NEW-' + today_(), stocked = 0;
  made.forEach(function (m) { if (m.qty >= 1) { stockOp_(ctx, { pid: m.productId, type: 'ADJUST_PLUS', qty: m.qty, ref: ref, note: 'Hisab new product' }); stocked++; } });
  audit_(ctx, 'HISAB_NEW_PRODUCTS', 'STOCK', ref, made.length + ' products');
  return { made: made.length, stocked: stocked, fail: fail };
}

// Purchase screen: fix the product NAME (photos use photo.upload, open to all staff). Admin or Nakul.
function Prod_rename_(ctx, p) {
  must_(ctx.role === 'ADMIN' || ctx.role === 'ACCOUNTS' || /nakul/i.test(String(ctx.name || '')), 'Only Admin or Accounts (Nakul, Medam) can do this.');
  var pid = str_(p.productId), nm = str_(p.name).replace(/\s+/g, ' ').trim();
  must_(nm.length >= 2 && nm.length <= 120, 'Name 2 thi 120 akshar nu rakho.');
  var prow = idx_('PRODUCT_MASTER', 'ProductID')[pid];
  must_(prow, 'Product not found.');
  var old = prow.Name; prow.Name = nm; if (p.brand !== undefined) prow.Brand = str_(p.brand).replace(/\s+/g, ' ').trim().slice(0, 60);
  prow.UpdatedAt = now_(); save_('PRODUCT_MASTER', prow);
  audit_(ctx, 'PRODUCT_RENAMED', 'PRODUCT', pid, old + ' -> ' + nm);
  after_(function () { cacheDropBig_('PM'); });
  return { productId: pid, name: nm, brand: prow.Brand || '' };
}


// ADMIN only: change the manufacturer serial of ONE piece. Only while the piece is Available (not sold / reserved / in a build). Old value is kept in the audit log.
function Serial_edit_(ctx, p) {
  must_(ctx.role === 'ADMIN', 'Only Admin can change a serial number.');
  var id = str_(p.itemId), it = idx_('SERIAL_REGISTER', 'ItemID')[id];
  must_(it && it.Status !== 'Deleted', 'Item not found.');
  must_(it.Status === 'Available', 'Aa piece Available nathi (' + it.Status + '), etle serial badlay nahi.');
  var ns = up_(str_(p.serial)).replace(/\s+/g, '');
  must_(ns.length >= 3 && ns.length <= 40, 'Serial 3 thi 40 akshar nu hovu joie.');
  var other = serialMap_()[ns];
  must_(!other || other.ItemID === it.ItemID, 'Aa serial pehla thi biji piece par chhe: ' + ns);
  var old = it.MfrSerial || '';
  must_(old !== ns, 'Serial same j chhe.');
  it.MfrSerial = ns; it.UpdatedAt = now_(); save_('SERIAL_REGISTER', it);
  G.sm = null;
  audit_(ctx, 'SERIAL_EDIT', 'ITEM', id, (old || '-') + ' -> ' + ns);
  return { itemId: id, serial: ns, old: old };
}

/* delete (clear) the manufacturer serial of one piece: ItemID, stock and sticker stay; old serial is kept in the audit log. Admin only, Available pieces only. */
function Serial_clear_(ctx, p) {
  must_(ctx.role === 'ADMIN', 'Only Admin can delete a serial number.');
  var id = str_(p.itemId), it = idx_('SERIAL_REGISTER', 'ItemID')[id];
  must_(it && it.Status !== 'Deleted', 'Item not found.');
  must_(it.Status === 'Available', 'Aa piece Available nathi (' + it.Status + '), etle serial delete nahi thay.');
  var old = it.MfrSerial || '';
  must_(old, 'Aa piece par delete karva jevo serial nathi.');
  it.MfrSerial = ''; it.UpdatedAt = now_(); save_('SERIAL_REGISTER', it);
  G.sm = null;
  audit_(ctx, 'SERIAL_CLEAR', 'ITEM', id, old + ' -> (khali)');
  return { itemId: id, old: old };
}
