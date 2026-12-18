/**
 * Setup.gs  -  one-time setup, owner menu inside the Google Sheet.
 * Menu functions are public (Google needs that) but each one first checks that
 * the person running it is the sheet owner, so website visitors cannot use them.
 */

function ownerOnly_() {
  var a = '', e = '';
  try { a = Session.getActiveUser().getEmail(); } catch (x) {}
  try { e = Session.getEffectiveUser().getEmail(); } catch (y) {}
  if (!a || a !== e) throw new Error('Only the owner can run this.');
}

function onOpen() {
  try {
    SpreadsheetApp.getUi().createMenu('C COMPUTER ERP')
      .addItem('1. Setup database (run once)', 'menuSetup')
      .addItem('2. Create / reset Admin login', 'menuCreateAdmin')
      .addItem('3. Add / reset Staff login', 'menuCreateStaff')
      .addSeparator()
      .addItem('Load 6 sample products', 'menuSampleProducts')
      .addItem('Import Hisab stock (run once)', 'menuImportHisab')
      .addItem('Add cost prices (run once)', 'menuImportCosts')
      .addItem('Backup now', 'menuBackupNow')
      .addItem('Turn on daily backup (2 AM)', 'menuDailyBackup')
      .addItem('Restore from a backup file', 'menuRestore')
      .addItem('Show website link', 'menuShowUrl')
      .addItem('Repair ID counters', 'menuRepairCounters')
      .addToUi();
  } catch (e) {}
}

function runTx_(fn) {
  var lk = LockService.getScriptLock();
  lk.waitLock(30000);
  try { resetMemo_(); var r = fn(); flush_(); return r; }
  catch (e) { discard_(); throw e; }
  finally { lk.releaseLock(); }
}

function menuSetup() {
  ownerOnly_();
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActive();
  props_().setProperty('SS_ID', ss.getId());
  if (!prop_('PEPPER')) props_().setProperty('PEPPER', Utilities.getUuid() + Utilities.getUuid());
  Object.keys(SCHEMA).forEach(function (name) {
    var s = ss.getSheetByName(name);
    if (!s) s = (ss.getSheets().length === 1 && ss.getSheets()[0].getLastRow() === 0 && ss.getSheets()[0].getName().indexOf('Sheet') === 0)
      ? ss.getSheets()[0].setName(name) : ss.insertSheet(name);
    var cols = TB[name].cols;
    if (s.getMaxColumns() < cols.length + 1) s.insertColumnsAfter(s.getMaxColumns(), cols.length + 1 - s.getMaxColumns());
    var hr = s.getRange(1, 1, 1, cols.length);
    hr.setValues([cols]).setFontWeight('bold').setBackground('#0b1f4b').setFontColor('#ffffff');
    s.setFrozenRows(1);
    if (s.getMaxColumns() > cols.length + 1) s.deleteColumns(cols.length + 1, s.getMaxColumns() - cols.length - 1);
    // text columns stay text (keeps leading zeros of mobile numbers, serials, barcodes)
    cols.forEach(function (c, i) {
      s.getRange(2, i + 1, Math.max(1, s.getMaxRows() - 1), 1).setNumberFormat(TB[name].num[c] ? '0.##' : '@');
    });
  });
  // settings rows
  var sset = ss.getSheetByName('SETTINGS');
  if (sset.getLastRow() < 2) {
    var rows = Object.keys(DEFAULT_SETTINGS).map(function (k) { return [k, DEFAULT_SETTINGS[k], '']; });
    sset.getRange(2, 1, rows.length, 3).setValues(rows);
  }
  // private Drive folders
  ['PHOTOS_FOLDER:C COMPUTER ERP - Photos (private)', 'BILLS_FOLDER:C COMPUTER ERP - Bills (private)', 'BACKUP_FOLDER:C COMPUTER ERP - Backups (private)'].forEach(function (x) {
    var k = x.split(':')[0], n = x.split(':')[1];
    var id = prop_(k), ok = false;
    if (id) { try { DriveApp.getFolderById(id); ok = true; } catch (e) {} }
    if (!ok) props_().setProperty(k, DriveApp.createFolder(n).getId());
  });
  cacheDropBig_('SET');
  ui.alert('Setup finished',
    'Database sheets and private Drive folders are ready.\n\nNext: menu  C COMPUTER ERP  >  2. Create / reset Admin login.', ui.ButtonSet.OK);
}

function validPin_(pin) {
  return /^\d{4,8}$/.test(pin) && !/^(\d)\1+$/.test(pin) && ['1234', '12345', '123456', '4321', '0123'].indexOf(pin) < 0;
}

function promptUser_(title, role) {
  var ui = SpreadsheetApp.getUi();
  var a = ui.prompt(title, 'Login ID (example: owner, staff1). Small letters, no spaces:', ui.ButtonSet.OK_CANCEL);
  if (a.getSelectedButton() !== ui.Button.OK) return;
  var loginId = a.getResponseText().trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,20}$/.test(loginId)) { ui.alert('Login ID must be 3-20 letters/numbers.'); return; }
  var b = ui.prompt(title, 'Full name to show on screen:', ui.ButtonSet.OK_CANCEL);
  if (b.getSelectedButton() !== ui.Button.OK) return;
  var name = b.getResponseText().trim();
  var c = ui.prompt(title, 'PIN (4 to 8 digits, not 1234 / 0000). Nobody else should see this screen:', ui.ButtonSet.OK_CANCEL);
  if (c.getSelectedButton() !== ui.Button.OK) return;
  var pin = c.getResponseText().trim();
  if (!validPin_(pin)) { ui.alert('PIN must be 4-8 digits and not too simple (not 1234, 0000).'); return; }
  var res = runTx_(function () {
    var u = findUserByLogin_(loginId);
    var salt = Utilities.getUuid();
    if (u) { u.Salt = salt; u.PinHash = hashPin_(pin, salt); u.Name = name || u.Name; u.Role = role; u.Active = 'YES'; u.FailCount = 0; u.LockUntil = ''; save_('USERS', u); audit_(null, 'USER_PIN_RESET', 'USER', u.UserID, loginId); return 'updated'; }
    var id = nextId_('USR');
    add_('USERS', { UserID: id, LoginID: loginId, Name: name || loginId, Role: role, PinHash: hashPin_(pin, salt), Salt: salt, Active: 'YES', FailCount: 0, LockUntil: '', LastLogin: '', CreatedAt: now_() });
    audit_(null, 'USER_CREATED', 'USER', id, loginId + ' ' + role);
    return 'created';
  });
  cacheDropBig_('UMAP');
  ui.alert('Done', 'Login "' + loginId + '" ' + res + '.', ui.ButtonSet.OK);
}
function menuCreateAdmin() { ownerOnly_(); promptUser_('Admin / Owner login', 'ADMIN'); }
function menuCreateStaff() { ownerOnly_(); promptUser_('Staff login', 'STAFF'); }

function menuSampleProducts() {
  ownerOnly_();
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('Add 6 sample products? (No stock is added. You can make them Inactive later.)', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var list = [
    ['Dell Latitude 5420', 'Laptop', 'Dell', 'Latitude 5420', 'SERIAL', 5],
    ['HP EliteBook 840 G7', 'Laptop', 'HP', 'EliteBook 840 G7', 'SERIAL', 3],
    ['Crucial RAM 8GB DDR4', 'RAM', 'Crucial', 'CT8G4', 'ITEMID', 20],
    ['Logitech Mouse USB', 'Mouse', 'Logitech', 'B100', 'QTY', 30],
    ['HDMI Cable 1.5M', 'Accessories', 'Generic', '1.5M', 'QTY', 25],
    ['Samsung Monitor 22 inch', 'Monitor', 'Samsung', 'S22', 'SERIAL', 4]
  ];
  runTx_(function () {
    var ctx = { uid: 'OWNER', name: 'Owner' };
    list.forEach(function (x) {
      Prod_create_(ctx, { name: x[0], category: x[1], brand: x[2], model: x[3], trackingType: x[4], reorderLevel: x[5], description: 'SAMPLE product - make Inactive when not needed' });
    });
  });
  ui.alert('Sample products added.');
}

function menuBackupNow() { ownerOnly_(); var r = Backup_make_(); SpreadsheetApp.getUi().alert('Backup saved in Drive:\n' + r.name); }
// No-UI version: turns the daily 2 AM backup ON (run once from the editor).
function enableDailyBackupNow() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyBackupTrigger') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyBackupTrigger').timeBased().everyDays(1).atHour(2).create();
}
function menuDailyBackup() {
  ownerOnly_();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyBackupTrigger') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyBackupTrigger').timeBased().everyDays(1).atHour(2).create();
  SpreadsheetApp.getUi().alert('Daily backup is ON (around 2 AM).');
}
// public because Google triggers need a public name; rate-limited so visitors cannot abuse it
function dailyBackupTrigger() {
  var last = Number(prop_('LAST_BACKUP_MS') || 0);
  if (Date.now() - last < 12 * 3600 * 1000) return;
  Backup_make_();
}
function menuRestore() {
  ownerOnly_();
  var ui = SpreadsheetApp.getUi();
  var a = ui.prompt('Restore', 'Paste the link (or ID) of the BACKUP Google Sheet file:', ui.ButtonSet.OK_CANCEL);
  if (a.getSelectedButton() !== ui.Button.OK) return;
  var m = a.getResponseText().match(/[-\w]{25,}/);
  if (!m) { ui.alert('Could not read the link.'); return; }
  var b = ui.alert('DANGER', 'This will REPLACE all current data with the backup. A safety backup of current data is taken first. Continue?', ui.ButtonSet.YES_NO);
  if (b !== ui.Button.YES) return;
  Backup_make_();
  var src = SpreadsheetApp.openById(m[0]), dst = SpreadsheetApp.getActive(), n = 0;
  Object.keys(SCHEMA).forEach(function (name) {
    var s = src.getSheetByName(name), d = dst.getSheetByName(name);
    if (!s || !d) return;
    var lr = s.getLastRow(), cn = TB[name].cols.length;
    if (d.getLastRow() > 1) d.getRange(2, 1, d.getLastRow() - 1, cn).clearContent();
    if (lr > 1) {
      if (lr > d.getMaxRows()) d.insertRowsAfter(d.getMaxRows(), lr - d.getMaxRows());
      d.getRange(2, 1, lr - 1, cn).setNumberFormat('@').setValues(s.getRange(2, 1, lr - 1, cn).getValues());
    }
    n++;
  });
  ['CTR_PRD', 'CTR_ITM', 'CTR_CUS', 'CTR_ORD', 'CTR_PUR', 'CTR_BLD', 'CTR_USR', 'CTR_PHO', 'CTR_MOV', 'CTR_PRL', 'CTR_SAL', 'CTR_AUD', 'CTR_ADL', 'CTR_BCL', 'CTR_PRT', 'CTR_LOG'].forEach(function (k) { props_().deleteProperty(k); });
  CacheService.getScriptCache().removeAll(['UMAP_N', 'SET_N', 'PM_N']);
  ui.alert('Restored ' + n + ' sheets. All users must login again.');
}
function menuShowUrl() {
  ownerOnly_();
  var u = ''; try { u = ScriptApp.getService().getUrl(); } catch (e) {}
  SpreadsheetApp.getUi().alert(u ? 'Your ERP website link:\n' + u : 'Not deployed yet. Apps Script > Deploy > New deployment > Web app.');
}
function menuRepairCounters() {
  ownerOnly_();
  Object.keys(ID_DEF).forEach(function (k) { props_().deleteProperty('CTR_' + k); });
  SpreadsheetApp.getUi().alert('ID counters will be recalculated from the highest existing IDs.');
}

function findUserByLogin_(loginId) {
  var l = str_(loginId).toLowerCase(), rows = all_('USERS');
  for (var i = 0; i < rows.length; i++) if (String(rows[i].LoginID).toLowerCase() === l) return rows[i];
  return null;
}

/* ---------- keep the server awake (faster first click). Runs every 5 min from 8 AM to 11 PM; very light. ---------- */
function menuKeepWarm() {
  ownerOnly_();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'keepWarmTrigger') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('keepWarmTrigger').timeBased().everyMinutes(5).create();
  try { SpreadsheetApp.getUi().alert('Fast mode is ON.'); } catch (e) { }
}
// public because Google triggers need a public name; it only reads (warms the product cache)
function keepWarmTrigger() {
  var h = Number(Utilities.formatDate(new Date(), 'Asia/Kolkata', 'H'));
  if (h < 8 || h >= 23) return;
  try { ss_(); products_(); } catch (e) { }
}
