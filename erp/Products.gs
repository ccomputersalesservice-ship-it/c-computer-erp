/** Products.gs - Product Master and product photos (cost price is admin-only, never in the cached slim product) */

var TRACKING = { SERIAL: 'Manufacturer serial', ITEMID: 'Internal Item ID', QTY: 'Quantity only' };

function slimProduct_(p) {
  return {
    ProductID: p.ProductID, Name: p.Name, Category: p.Category, Brand: p.Brand, Model: p.Model, SKU: p.SKU,
    Barcode: p.Barcode, Description: p.Description, ReorderLevel: p.ReorderLevel, TrackingType: p.TrackingType,
    Active: p.Active, SellPrice: p.SellPrice, CreatedAt: p.CreatedAt,
    _s: [p.ProductID, p.Name, p.Category, p.Brand, p.Model, p.SKU, p.Barcode].join(' ').toLowerCase()
  };
}
function products_() {
  if (G.pm) return G.pm;
  var c = cacheGetBig_('PM');
  if (!c) { c = all_('PRODUCT_MASTER').map(slimProduct_); cachePutBig_('PM', c, 900); }
  G.pm = c;
  return c;
}
function productById_(pid) {
  var list = products_();
  for (var i = 0; i < list.length; i++) if (list[i].ProductID === pid) return list[i];
  return null;
}
function stockMap_() { return idx_('STOCK_REGISTER', 'ProductID'); }
function stockOut_(s) {
  s = s || {};
  return { physical: num_(s.Physical), available: num_(s.Available), reserved: num_(s.Reserved), sold: num_(s.Sold), returned: num_(s.Returned), damaged: num_(s.Damaged) };
}
function matchTokens_(hay, q) {
  var t = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  for (var i = 0; i < t.length; i++) if (hay.indexOf(t[i]) < 0) return false;
  return true;
}

// ---------- photos (metadata read without the heavy Thumb column) ----------
function photos_() {
  if (G.photos) return G.photos;
  var s = sh_('PRODUCT_PHOTOS'), lr = s.getLastRow(), out = [];
  if (lr > 1) {
    var v = s.getRange(2, 1, lr - 1, 7).getValues();
    for (var i = 0; i < v.length; i++) {
      if (!v[i][0] || !v[i][2]) continue; // blank or deleted
      out.push({ _r: i + 2, PhotoID: String(v[i][0]), ProductID: String(v[i][1]), FileID: String(v[i][2]), Hash: String(v[i][3]), SortNo: Number(v[i][4]) || 0 });
    }
  }
  G.photos = out;
  return out;
}
function photosOf_(pid) {
  return photos_().filter(function (x) { return x.ProductID === pid; }).sort(function (a, b) { return a.SortNo - b.SortNo; });
}
function dataUrlParts_(u) {
  var m = String(u || '').match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+\/=]+)$/);
  must_(m, 'Photo is not valid. Please take or choose a JPG/PNG photo.');
  return { mime: m[1], b64: m[2] };
}
function md5hex_(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, bytes).map(function (x) { return ('0' + (x & 0xff).toString(16)).slice(-2); }).join('');
}

function Photo_upload_(ctx, p) {
  var pid = str_(p.productId), prod = productById_(pid);
  must_(prod, 'Product not found.');
  var full = dataUrlParts_(p.dataUrl), thumb = dataUrlParts_(p.thumbUrl);
  must_(full.b64.length < 4000000, 'Photo is too big. Try again (it should auto-shrink).');
  must_(String(p.thumbUrl).length < 45000, 'Thumbnail too big.');
  var bytes = Utilities.base64Decode(full.b64), hash = md5hex_(bytes);
  var list = photosOf_(pid);
  for (var i = 0; i < list.length; i++) if (list[i].Hash === hash) return { duplicate: true, photoId: list[i].PhotoID };
  var s = sh_('PRODUCT_PHOTOS');
  var folder = DriveApp.getFolderById(prop_('PHOTOS_FOLDER'));
  var ext = full.mime === 'image/png' ? 'png' : 'jpg';
  var rep = p.replaceId ? list.filter(function (x) { return x.PhotoID === p.replaceId; })[0] : null;
  must_(rep || !p.replaceId, 'Photo to replace was not found.');
  must_(rep || list.length < 6, 'Maximum 6 photos per product.');
  var file = folder.createFile(Utilities.newBlob(bytes, full.mime, pid + '_' + Date.now() + '.' + ext));
  var now = now_();
  if (rep) {
    var old = rep.FileID;
    s.getRange(rep._r, 3, 1, 6).setValues([[file.getId(), hash, rep.SortNo, ctx.name, now, p.thumbUrl]]);
    s.getRange(rep._r, 8).setValue(p.thumbUrl);
    CacheService.getScriptCache().remove('TH_' + rep.PhotoID);
    try { DriveApp.getFileById(old).setTrashed(true); } catch (e) {}
    audit_(ctx, 'PHOTO_REPLACED', 'PRODUCT', pid, rep.PhotoID);
    return { photoId: rep.PhotoID };
  }
  var id = nextId_('PHO');
  var sort = list.length ? list[list.length - 1].SortNo + 1 : 1;
  var row = s.getLastRow() + 1;
  if (row > s.getMaxRows()) s.insertRowsAfter(s.getMaxRows(), 200);
  s.getRange(row, 1, 1, 8).setNumberFormats([['@', '@', '@', '@', '0', '@', '@', '@']]);
  s.getRange(row, 1, 1, 8).setValues([[id, pid, file.getId(), hash, sort, ctx.name, now, p.thumbUrl]]);
  audit_(ctx, 'PHOTO_ADDED', 'PRODUCT', pid, id);
  return { photoId: id };
}
function Photo_delete_(ctx, p) {
  var ph = photos_().filter(function (x) { return x.PhotoID === p.photoId; })[0];
  must_(ph, 'Photo not found.');
  var s = sh_('PRODUCT_PHOTOS');
  try { DriveApp.getFileById(ph.FileID).setTrashed(true); } catch (e) {}
  s.getRange(ph._r, 3, 1, 1).setValue('');
  s.getRange(ph._r, 8).setValue('');
  CacheService.getScriptCache().remove('TH_' + ph.PhotoID);
  audit_(ctx, 'PHOTO_DELETED', 'PRODUCT', ph.ProductID, ph.PhotoID);
  return true;
}
// Small thumbnails for cards: ids = product IDs and/or photoIds. Reads cached copy first.
function Photo_thumbs_(ctx, p) {
  var want = {}; // key -> photo
  var all = photos_();
  (p.ids || []).slice(0, 60).forEach(function (pid) {
    var first = null;
    all.forEach(function (x) { if (x.ProductID === pid && (!first || x.SortNo < first.SortNo)) first = x; });
    if (first) want[pid] = first;
  });
  (p.photoIds || []).slice(0, 12).forEach(function (id) {
    var f = all.filter(function (x) { return x.PhotoID === id; })[0];
    if (f) want[id] = f;
  });
  var c = CacheService.getScriptCache(), keys = Object.keys(want), ck = keys.map(function (k) { return 'TH_' + want[k].PhotoID; });
  var got = ck.length ? c.getAll(ck) : {}, out = {}, s = null, toCache = {};
  keys.forEach(function (k) {
    var ckey = 'TH_' + want[k].PhotoID, v = got[ckey];
    if (!v) {
      s = s || sh_('PRODUCT_PHOTOS');
      v = String(s.getRange(want[k]._r, 8).getValue() || '');
      if (v && v.length < 95000) toCache[ckey] = v;
    }
    if (v) out[k] = v;
  });
  if (Object.keys(toCache).length) { try { c.putAll(toCache, 21600); } catch (e) {} }
  return out;
}
function Photo_full_(ctx, p) {
  var ph = photos_().filter(function (x) { return x.PhotoID === p.photoId; })[0];
  must_(ph, 'Photo not found.');
  var b = DriveApp.getFileById(ph.FileID).getBlob();
  return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
}

// Clear photos for the product cards: the big photo from Drive, first photo of each product, at most 6 per call. Read only.
function Photo_hd_(ctx, p) {
  var all = photos_(), out = {}, size = 0;
  (p.ids || []).slice(0, 6).forEach(function (pid) {
    var first = null; pid = str_(pid);
    all.forEach(function (x) { if (x.ProductID === pid && (!first || x.SortNo < first.SortNo)) first = x; });
    if (!first || size > 6000000) return;
    try { var b = DriveApp.getFileById(first.FileID).getBlob(), u = 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()); size += u.length; out[pid] = u; } catch (e) {}
  });
  return out;
}

// ---------- listing / searching ----------
function Prod_list_(ctx, p) {
  var q = str_(p.q), cat = str_(p.category), st = str_(p.status) || 'active', low = !!p.low;
  var size = Math.min(Math.max(num_(p.size) || 20, 5), 50), page = Math.max(num_(p.page) || 1, 1);
  var sm = stockMap_(), pc = {};
  photos_().forEach(function (x) { pc[x.ProductID] = (pc[x.ProductID] || 0) + 1; });
  var rows = products_().filter(function (x) {
    if (st === 'active' && x.Active !== 'YES') return false;
    if (st === 'inactive' && x.Active === 'YES') return false;
    if (cat && x.Category !== cat) return false;
    if (q && !matchTokens_(x._s, q)) return false;
    if (low) { var s = sm[x.ProductID]; if (!(x.ReorderLevel > 0 && num_(s && s.Available) <= x.ReorderLevel)) return false; }
    return true;
  });
  rows.sort(function (a, b) { return a.Name < b.Name ? -1 : a.Name > b.Name ? 1 : 0; });
  var total = rows.length, slice = rows.slice((page - 1) * size, page * size).map(function (x) {
    var o = {}; Object.keys(x).forEach(function (k) { if (k !== '_s') o[k] = x[k]; });
    if (ctx.role !== 'ADMIN') delete o.SellPrice;
    o.stock = stockOut_(sm[x.ProductID]); o.photos = pc[x.ProductID] || 0;
    return o;
  });
  return { rows: slice, total: total, page: page, size: size };
}
// all active products in ONE call (POS start): same rows as prod.list, no page limit, read only
function Prod_all_(ctx, p) {
  var sm = stockMap_(), pc = {};
  photos_().forEach(function (x) { pc[x.ProductID] = (pc[x.ProductID] || 0) + 1; });
  var rows = products_().filter(function (x) { return x.Active === 'YES'; });
  rows.sort(function (a, b) { return a.Name < b.Name ? -1 : a.Name > b.Name ? 1 : 0; });
  var out = rows.map(function (x) {
    var o = {}; Object.keys(x).forEach(function (k) { if (k !== '_s') o[k] = x[k]; });
    if (ctx.role !== 'ADMIN') delete o.SellPrice;
    o.stock = stockOut_(sm[x.ProductID]); o.photos = pc[x.ProductID] || 0;
    return o;
  });
  return { rows: out, total: out.length };
}
// last purchase of every product + every purchase line's price: read only. Price goes out to ADMIN only.
function partBuy_() {
  var hd = {}, last = {}, line = {};
  all_('PURCHASES').forEach(function (h) { if (h.Status !== 'Deleted' && h.Status !== 'Cancelled') hd[h.PurchaseID] = h; });
  all_('PURCHASE_ITEMS').forEach(function (l) {
    var h = hd[l.PurchaseID]; if (!h || !(num_(l.QtyReceived) > 0)) return;
    var r = { date: String(h.PurchaseDate || '').slice(0, 10), price: num_(l.PurchasePrice), id: l.PurchaseID }, o = last[l.ProductID];
    line[l.PurchaseID + '|' + l.ProductID] = r;
    if (!o || r.date > o.date || (r.date === o.date && r.id > o.id)) last[l.ProductID] = r;
  });
  return { last: last, line: line };
}
function Prod_quick_(ctx, p) {
  var q = str_(p.q), sm = stockMap_(), out = [], buy = !!p.buy;
  if (!q) return [];
  var list = products_();
  for (var i = 0; i < list.length && (buy || out.length < 15); i++) {
    var x = list[i];
    if (x.Active !== 'YES' || !matchTokens_(x._s, q)) continue;
    out.push({ ProductID: x.ProductID, Name: x.Name, Category: x.Category, Brand: x.Brand, Model: x.Model, TrackingType: x.TrackingType, Barcode: x.Barcode, SellPrice: ctx.role === 'ADMIN' ? x.SellPrice : undefined, available: num_(sm[x.ProductID] && sm[x.ProductID].Available) });
  }
  if (buy) {   // Part add list: in-stock products first, with last purchase date (and price for the owner)
    out = out.map(function (x, n) { return { x: x, n: n }; }).sort(function (a, b) { return (b.x.available > 0 ? 1 : 0) - (a.x.available > 0 ? 1 : 0) || a.n - b.n; }).slice(0, 15).map(function (z) { return z.x; });
    var last = partBuy_().last;
    out.forEach(function (x) { var b = last[x.ProductID]; if (b) { x.buyDate = b.date; if (ctx.role === 'ADMIN') x.buyPrice = b.price; } });
  }
  return out;
}
function Prod_get_(ctx, p) {
  var x = productById_(str_(p.id));
  must_(x, 'Product not found.');
  var o = {}; Object.keys(x).forEach(function (k) { if (k !== '_s') o[k] = x[k]; });
  if (ctx.role !== 'ADMIN') delete o.SellPrice;
  else o.CostPrice = num_((idx_('PRODUCT_MASTER', 'ProductID')[x.ProductID] || {}).CostPrice);
  o.stock = stockOut_(stockMap_()[x.ProductID]);
  o.photos = photosOf_(x.ProductID).map(function (f) { return { id: f.PhotoID, sort: f.SortNo }; });
  return o;
}

// ---------- create / update ----------
function Prod_validate_(p, existing) {
  var name = str_(p.name), cat = str_(p.category), tr = up_(p.trackingType);
  must_(name && name.length <= 120, 'Enter product name.');
  must_(categories_().indexOf(cat) >= 0, 'Choose a category.');
  must_(TRACKING[tr], 'Choose tracking type.');
  var rl = Math.floor(num_(p.reorderLevel));
  must_(rl >= 0 && rl < 100000, 'Reorder level must be 0 or more.');
  var sp = num_(p.sellPrice);
  must_(sp >= 0, 'Selling price cannot be negative.');
  var sku = str_(p.sku), bc = str_(p.barcode);
  must_(!/^(90|80)\d{8}$/.test(bc) || (existing && bc === existing.Barcode), 'This barcode format is reserved for C COMPUTER stickers. Leave barcode blank to auto-generate.');
  must_(!/^CC-/i.test(bc), 'Barcode cannot start with CC-.');
  var all = all_('PRODUCT_MASTER');
  for (var i = 0; i < all.length; i++) {
    var o = all[i]; if (existing && o.ProductID === existing.ProductID) continue;
    must_(!bc || o.Barcode !== bc, 'Barcode already belongs to: ' + o.Name);
    must_(!sku || o.SKU.toLowerCase() !== sku.toLowerCase(), 'SKU already used by: ' + o.Name);
  }
  return { name: name, cat: cat, tr: tr, rl: rl, sp: sp, sku: sku, bc: bc };
}
function costIn_(p) {
  var c = num_(p.costPrice);
  must_(c >= 0 && c < 100000000, 'Cost price is not valid.');
  return c;
}
function Prod_create_(ctx, p) {
  var v = Prod_validate_(p, null);
  var id = nextId_('PRD');
  var o = add_('PRODUCT_MASTER', {
    ProductID: id, Name: v.name, Category: v.cat, Brand: str_(p.brand), Model: str_(p.model), SKU: v.sku,
    Barcode: v.bc || productAutoBarcode_(id), Description: str_(p.description).slice(0, 500), ReorderLevel: v.rl,
    TrackingType: v.tr, Active: 'YES', SellPrice: ctx.role === 'ADMIN' ? v.sp : 0, CreatedAt: now_(), CreatedBy: ctx.name, UpdatedAt: now_(),
    CostPrice: ctx.role === 'ADMIN' ? costIn_(p) : 0
  });
  add_('STOCK_REGISTER', { ProductID: id, Physical: 0, Available: 0, Reserved: 0, Sold: 0, Returned: 0, Damaged: 0, UpdatedAt: now_() });
  audit_(ctx, 'PRODUCT_CREATED', 'PRODUCT', id, v.name);
  after_(function () { cacheDropBig_('PM'); });
  return { id: id, barcode: o.Barcode };
}
function Prod_save_(ctx, p) {
  if (!p.id) {
    must_(ctx.role === 'ADMIN' || up_(setting_('STAFF_CAN_ADD_PRODUCT')) === 'YES', 'Only Admin can add products. Ask the owner.');
    return Prod_create_(ctx, p);
  }
  must_(ctx.role === 'ADMIN', 'Only Admin can edit products.');
  var o = idx_('PRODUCT_MASTER', 'ProductID')[str_(p.id)];
  must_(o, 'Product not found.');
  var v = Prod_validate_(p, o);
  if (v.tr !== o.TrackingType) {
    var s = stockMap_()[o.ProductID];
    must_(!s || (num_(s.Physical) + num_(s.Sold) + num_(s.Returned) + num_(s.Damaged) === 0), 'Tracking type cannot change after stock exists.');
    var anyItem = all_('SERIAL_REGISTER').some(function (x) { return x.ProductID === o.ProductID; });
    must_(!anyItem, 'Tracking type cannot change after items were registered.');
  }
  o.Name = v.name; o.Category = v.cat; o.Brand = str_(p.brand); o.Model = str_(p.model); o.SKU = v.sku;
  o.Barcode = v.bc || o.Barcode || productAutoBarcode_(o.ProductID);
  o.Description = str_(p.description).slice(0, 500); o.ReorderLevel = v.rl; o.TrackingType = v.tr;
  o.Active = p.active === false ? 'NO' : 'YES'; o.SellPrice = v.sp; o.UpdatedAt = now_();
  if (p.costPrice !== undefined && p.costPrice !== '') o.CostPrice = costIn_(p);
  save_('PRODUCT_MASTER', o);
  audit_(ctx, 'PRODUCT_UPDATED', 'PRODUCT', o.ProductID, o.Name);
  after_(function () { cacheDropBig_('PM'); });
  return { id: o.ProductID, barcode: o.Barcode };
}

/* Nakul / Admin: add a NEW product (name + category + tracking only, no prices). Never edits an existing product. */
function Prod_quickadd_(ctx, p) {
  must_(ctx.role === 'ADMIN' || ctx.role === 'ACCOUNTS' || /nakul/i.test(ctx.name || ''), 'Only Admin or Accounts (Nakul, Medam) can add products.');
  return Prod_create_(ctx, { name: p.name, category: p.category, trackingType: p.trackingType, reorderLevel: 0, sellPrice: 0, costPrice: 0, description: 'Created from purchase' });
}

/* Admin: hide a duplicate / unused product (Active = NO). Nothing is deleted; it can be turned back on in Products. Only when it has no stock in hand. */
function Prod_hide_(ctx, p) {
  must_(ctx.role === 'ADMIN', 'Only Admin can remove products.');
  var o = idx_('PRODUCT_MASTER', 'ProductID')[str_(p.id)];
  must_(o && o.Active === 'YES', 'Product not found.');
  var s = stockOut_(stockMap_()[o.ProductID]);
  must_(s.physical <= 0 && s.reserved <= 0, 'Aa product ma stock che (' + s.physical + '). Pehla stock bija product ma lai jao athva 0 karo.');
  o.Active = 'NO'; o.UpdatedAt = now_();
  save_('PRODUCT_MASTER', o);
  audit_(ctx, 'PRODUCT_HIDDEN', 'PRODUCT', o.ProductID, o.Name);
  after_(function () { cacheDropBig_('PM'); });
  return { id: o.ProductID };
}
