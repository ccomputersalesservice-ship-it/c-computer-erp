/** SupaSync.gs - copy of changed rows from the Google Sheets to the fast database (sheets are only read here, never written).
 * 2 Jan 2027: a save used to send the whole sheet again (45 s). Now every block of 100 rows has its own fingerprint and only changed blocks are sent. */
var SUPA_LATER = { AUDIT_LOG: 1, PRINT_HISTORY: 1 };   // log sheets: copied by the one-minute timer, the user does not wait for them
function Supa_req_(method, path, body, prefer) {
  var h = { apikey: SUPA_PUB, Authorization: 'Bearer ' + Supa_jwt_(), 'Content-Type': 'application/json' }; if (prefer) h.Prefer = prefer;
  var o = { url: SUPA_REST + path, method: method, headers: h, muteHttpExceptions: true }; if (body) o.payload = JSON.stringify(body); return o;
}
function Supa_sheetSync_(name) {
  var s = SpreadsheetApp.getActive().getSheetByName(name); if (!s) return 'nosheet';
  var lr = s.getLastRow(), lc = s.getLastColumn(); if (lr < 1 || lc < 1) return 'empty';
  var all = s.getRange(1, 1, lr, lc).getDisplayValues(), header = all[0].map(function (h) { return String(h).trim().toLowerCase(); }), vals = all.slice(1);
  var p = props_(), key = 'SUPAB_' + name, old = null; try { old = JSON.parse(p.getProperty(key) || 'null'); } catch (e) { }
  var hs = JSON.stringify(header), N = 100, dig = [], send = [], tb = 'erp_' + name.toLowerCase(), cm = SUPA_COLMAP[name] || {};
  for (var i = 0; i < vals.length; i += N) {
    var blk = vals.slice(i, i + N), d = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, hs + JSON.stringify(blk), Utilities.Charset.UTF_8)).slice(0, 8);
    dig.push(d); if (!old || old.d[i / N] !== d) send.push({ at: i, rows: blk });
  }
  var cut = !old || old.n > lr;
  if (!send.length && !cut) return 'same';
  var reqs = send.map(function (b) { return Supa_req_('post', tb + '?on_conflict=_row', b.rows.map(function (r, j) { var o = { _row: b.at + j + 2 }; header.forEach(function (h, k) { if (h) o[cm[h] || h] = r[k]; }); return o; }), 'resolution=merge-duplicates,return=minimal'); });
  if (cut) reqs.push(Supa_req_('delete', tb + '?_row=gt.' + lr));
  p.deleteProperty(key);   // if anything below fails, the next run sends the whole sheet again
  for (var q = 0; q < reqs.length; q += 8) UrlFetchApp.fetchAll(reqs.slice(q, q + 8)).forEach(function (r) { var c = r.getResponseCode(); if (c >= 300) throw new Error('DB ' + c + ' ' + r.getContentText().slice(0, 200)); });
  p.setProperty(key, JSON.stringify({ n: lr, d: dig }));
  return 'synced ' + send.length + '/' + dig.length;
}
/* full = every sheet; quick = what the user just saved, without the log sheets */
function Supa_run_(full, quick) {
  var p = props_(), all = SpreadsheetApp.getActive().getSheets().map(function (s) { return s.getName(); }).filter(function (n) { return !SUPA_SKIP[n]; });
  var dirty = (p.getProperty('SUPA_DIRTY') || '').split(',').filter(Boolean), res = {};
  var list = full ? all : dirty.filter(function (n) { return all.indexOf(n) >= 0 && !(quick && SUPA_LATER[n]); });
  // taken off the list BEFORE reading, so a save that comes in the middle is marked again and not lost
  p.setProperty('SUPA_DIRTY', dirty.filter(function (n) { return list.indexOf(n) < 0 && all.indexOf(n) >= 0; }).join(','));
  var bad = []; list.forEach(function (n) { try { res[n] = Supa_sheetSync_(n); } catch (e) { if (!/PGRST205/.test(e.message)) bad.push(n); /* PGRST205 = this sheet has no table in the database: nothing to repeat */ res[n] = 'ERR ' + e.message; p.setProperty('SUPA_ERR', now_() + ' ' + n + ' ' + e.message); } });
  if (bad.length) Supa_mark_(bad);
  if (full) p.setProperty('SUPA_LASTFULL', String(Date.now()));
  p.setProperty('SUPA_LASTRUN', now_());
  return res;
}
function Supa_flush_(ctx, p) {
  var lock = LockService.getUserLock(); if (!lock.tryLock(8000)) return { busy: true };
  try { Supa_run_(false, true); return { ok: true }; } finally { lock.releaseLock(); }
}
