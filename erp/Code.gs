/**
 * C COMPUTER ERP  -  Code.gs
 * Web entry point, secure API router, database layer, IDs, locking, sessions.
 *
 * SECURITY RULE: every function that can be called from the browser
 * (google.script.run) is exposed only through api(). All other functions end
 * with an underscore "_" so Google blocks direct calls from the browser.
 * The only public functions are: doGet, include, api, onOpen, menu* (owner-only
 * guarded) and dailyBackupTrigger (rate limited).
 */

var APP = { NAME: 'C COMPUTER ERP', VERSION: '1.0.0' };

// ---------- Table definitions. "#" suffix = numeric column ----------
var SCHEMA = {
  USERS:           'UserID,LoginID,Name,Role,PinHash,Salt,Active,FailCount#,LockUntil,LastLogin,CreatedAt',
  PRODUCT_MASTER:  'ProductID,Name,Category,Brand,Model,SKU,Barcode,Description,ReorderLevel#,TrackingType,Active,SellPrice#,CreatedAt,CreatedBy,UpdatedAt,CostPrice#',
  PRODUCT_PHOTOS:  'PhotoID,ProductID,FileID,Hash,SortNo#,UploadedBy,UploadedAt,Thumb',
  STOCK_REGISTER:  'ProductID,Physical#,Available#,Reserved#,Sold#,Returned#,Damaged#,UpdatedAt',
  SERIAL_REGISTER: 'ItemID,ProductID,MfrSerial,Barcode,PurchaseID,Status,OrderID,BuildID,CreatedAt,UpdatedAt',
  PURCHASES:       'PurchaseID,Vendor,BillNo,PurchaseDate,Status,BillFileID,CreatedBy,CreatedAt,Note',
  PURCHASE_ITEMS:  'LineID,PurchaseID,ProductID,QtyOrdered#,QtyReceived#,PurchasePrice#,ReceivedAt',
  CUSTOMERS:       'CustomerID,Name,Mobile,Address,CreatedAt',
  SALES_ORDERS:    'OrderID,CustomerID,OrderDate,Status,StaffName,StaffID,Total#,Note,UpdatedAt,CreatedAt',
  SALES_ITEMS:     'LineID,OrderID,ProductID,Qty#,ItemID,MfrSerial,UnitPrice#',
  STOCK_MOVEMENTS: 'MoveID,DateTime,ProductID,Qty#,ItemID,MfrSerial,Type,StaffName,RefID,PrevAvailable#,NewAvailable#,Note',
  STOCK_AUDIT:     'LineID,AuditID,ProductID,SystemQty#,CountedQty#,Diff#,DamagedQty#,Status,Findings,CountedBy,CountedAt,ApprovedBy,ApprovedAt,Note',
  BUILDS:          'BuildID,Name,CustomerID,Status,Note,CreatedBy,CreatedAt,UpdatedAt',
  BUILD_COMPONENTS:'LineID,BuildID,ProductID,ComponentType,ItemID,MfrSerial,Qty#,Status,AddedBy,AddedAt',
  BREC_MAIN:       'RecID,Kind,Title,Brand,CustomerID,CustName,CustMobile,Note,Status,CreatedBy,CreatedAt,UpdatedAt,HisabDone,HisabNote,HisabBy,HisabAt',
  BREC_PARTS:      'PartID,RecID,Part,Brand,Spec,Serial,FileID,Thumb,Status,ChangedFrom,AddedBy,AddedAt,Note',
  PRINT_HISTORY:   'PrintID,DateTime,Kind,RefID,Template,Size,Qty#,PrintedBy,Note',
  AUDIT_LOG:       'LogID,DateTime,UserID,UserName,Action,Entity,EntityID,Details',
  PURIMP:          'ImpID,Vendor,VendorGSTIN,InvoiceNo,InvoiceDate,Terms,Subtotal#,Tax#,GrandTotal#,Status,FileID,FileHash,Copies#,LinesJson,CreatedBy,CreatedAt,ApprovedBy,ApprovedAt,PurchaseID,Note',
  PURIMP_MAIL:     'MailID,MsgID,From,Subject,MailDate,FileName,FileID,FileHash,Status,ImpID,CreatedAt',
  PARTFIT:         'FitID,Serial,ItemID,ProductID,ProductName,Target,TargetID,CustName,CustMobile,WarrantyMonths#,WarrantyUntil,Status,Staff,RefID,FileID,Note,Price#,CreatedAt,DoneAt',
  REPLACE:         'RepID,Date,CustName,Mobile,Product,SizeGB,Brand,BillNo,OldSerial,NewSerial,Status,Company,FileIDs,Note,Log,CreatedBy,CreatedAt',
  CHALLAN:         'ChalID,BillNo,BillDate,OrderID,CustomerID,CustName,Mobile,Total#,Tax#,Paid#,Pending#,PayMode,FileIDs,LinesJson,Note,CreatedBy,CreatedAt',
  QUOTES:          'QuoteID,QDate,ValidUntil,CustomerID,CustName,CustMobile,CustAddress,GSTNo,GstMode,TaxType,Status,Note,Terms,Format,Subtotal#,Discount#,BillDisc#,Tax#,RoundOff#,Total#,Cost#,Profit#,DiscStatus,FollowDate,FollowNote,FollowBy,CreatedBy,CreatedByID,CreatedAt,UpdatedAt,OrderID,ConvertedAt',
  QUOTE_ITEMS:     'LineID,QuoteID,Kind,Part,ProductID,Name,Brand,Model,Spec,Qty#,UnitPrice#,LineDisc#,GstRate#,Cost#,Taxable#,Tax#,Total#',
  QUOTE_TEMPLATES: 'TplID,Name,Kind,Json,CreatedBy,CreatedAt',
  LICENSES:        'LID,Customer,Mobile,Software,Version,LicType,LicKey,PurchaseDate,ActivationDate,ExpiryDate,NoExpiry,PCName,PCSerial,SysType,Amount#,Notes,Status,CreatedBy,CreatedAt,UpdatedAt',
  LICENSES_PHOTOS: 'LPID,LID,Kind,FileID,Hash,Thumb,CreatedBy,CreatedAt',
  ONSITE_VISITS:   'OnID,VisitDate,CustName,CustMobile,Address,Problem,WorkDone,Amount#,Staff,Sign,CreatedAt,JobID,JobSid,Status,SignedAt,SentAt,SentBy,MapLink,PlanAt,AssignedBy,AssignedAt,Lat,Lng,LocAcc,BillJson',
  WORK_TASKS:      'WTID,GroupID,Title,Detail,Category,Priority,DueAt,Status,Staff,CreatedBy,CreatedAt,UpdatedAt,AcceptedAt,StartedAt,DoneAt,Notify,Remark',
  WORK_NOTES:      'WNID,Staff,WTID,Kind,Text,Read,CreatedAt,Key',
  WORK_COMMENTS:   'WCID,WTID,By,Text,CreatedAt',
  WORK_FILES:      'WFID,WTID,Kind,FileID,Hash,Thumb,CreatedBy,CreatedAt',
  TEAM_ORDER_PHOTOS: 'TPID,TOID,Part,PartName,FileID,Hash,Thumb,CreatedBy,CreatedAt',
  PRICE_COMPARES:  'PCID,Customer,Json,CreatedBy,CreatedAt',
  TEAM_ORDERS:     'TOID,Customer,Mobile,Type,Details,AssignedTo,OrderDate,TargetDate,Status,Serial,Config,Notes,CreatedBy,CreatedAt,UpdatedAt',
  QUOTE_LOG:       'LogID,QuoteID,DateTime,Who,Event,Detail',
  STOCKSYNC:       'SyncID,Status,RowsJson,Summary,CreatedBy,CreatedAt,ApprovedBy,ApprovedAt,Note',
  SETTINGS:        'Key,Value,Note'
};
var TB = (function () {
  var out = {};
  Object.keys(SCHEMA).forEach(function (n) {
    var cols = [], num = {};
    SCHEMA[n].split(',').forEach(function (c) {
      if (c.slice(-1) === '#') { c = c.slice(0, -1); num[c] = true; }
      cols.push(c);
    });
    out[n] = { cols: cols, num: num };
  });
  return out;
})();

// ID prefixes: key -> [prefix, sheet, column]
var ID_DEF = {
  PRD: ['CC-PRD-', 'PRODUCT_MASTER', 'ProductID'],
  ITM: ['CC-ITM-', 'SERIAL_REGISTER', 'ItemID'],
  CUS: ['CC-CUS-', 'CUSTOMERS', 'CustomerID'],
  ORD: ['CC-ORD-', 'SALES_ORDERS', 'OrderID'],
  PUR: ['CC-PUR-', 'PURCHASES', 'PurchaseID'],
  BLD: ['CC-BLD-', 'BUILDS', 'BuildID'],
  USR: ['CC-USR-', 'USERS', 'UserID'],
  QTE: ['CC-QTE-', 'QUOTES', 'QuoteID'],
  QTL: ['CC-QTL-', 'QUOTE_ITEMS', 'LineID'],
  QTP: ['CC-QTP-', 'QUOTE_TEMPLATES', 'TplID'],
  TPH: ['CC-TPH-', 'TEAM_ORDER_PHOTOS', 'TPID'],
  TOR: ['CC-TOR-', 'TEAM_ORDERS', 'TOID'],
  PCM: ['CC-PCM-', 'PRICE_COMPARES', 'PCID'],
  LIC: ['CC-LIC-', 'LICENSES', 'LID'],
  LPH: ['CC-LPH-', 'LICENSES_PHOTOS', 'LPID'],
  ONS: ['CC-ONS-', 'ONSITE_VISITS', 'OnID'],
  WTK: ['CC-WTK-', 'WORK_TASKS', 'WTID'],
  WTG: ['CC-WTG-', 'WORK_TASKS', 'GroupID'],
  WNT: ['CC-WNT-', 'WORK_NOTES', 'WNID'],
  WCM: ['CC-WCM-', 'WORK_COMMENTS', 'WCID'],
  WFL: ['CC-WFL-', 'WORK_FILES', 'WFID'],
  QLG: ['CC-QLG-', 'QUOTE_LOG', 'LogID'],
  PHO: ['CC-PHO-', 'PRODUCT_PHOTOS', 'PhotoID'],
  MOV: ['CC-MOV-', 'STOCK_MOVEMENTS', 'MoveID'],
  PRL: ['CC-PRL-', 'PURCHASE_ITEMS', 'LineID'],
  SAL: ['CC-SAL-', 'SALES_ITEMS', 'LineID'],
  AUD: ['CC-AUD-', 'STOCK_AUDIT', 'AuditID'],
  ADL: ['CC-ADL-', 'STOCK_AUDIT', 'LineID'],
  BCL: ['CC-BCL-', 'BUILD_COMPONENTS', 'LineID'],
  BRC: ['CC-BRC-', 'BREC_MAIN', 'RecID'],
  BRP: ['CC-BRP-', 'BREC_PARTS', 'PartID'],
  PIM: ['CC-PIM-', 'PURIMP', 'ImpID'],
  PMI: ['CC-PMI-', 'PURIMP_MAIL', 'MailID'],
  SSY: ['CC-SSY-', 'STOCKSYNC', 'SyncID'],
  CHL: ['CC-CHL-', 'CHALLAN', 'ChalID'],
  REP: ['CC-REP-', 'REPLACE', 'RepID'],
  PFT: ['CC-PFT-', 'PARTFIT', 'FitID'],
  PRT: ['CC-PRT-', 'PRINT_HISTORY', 'PrintID'],
  LOG: ['CC-LOG-', 'AUDIT_LOG', 'LogID']
};

var G = { memo: {}, idx: {}, pending: {}, dirty: {}, after: [], pm: null, photos: null, sm: null };

// ---------- Web app ----------
function doGet(e) {
  var t = HtmlService.createTemplateFromFile('Index');
  return t.evaluate()
    .setTitle('C COMPUTER ERP')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
// Lets the fast Netlify copy of the screen talk to this same backend (same api(), same login/PIN rules).
function doPost(e) {
  var out;
  try {
    var b = JSON.parse(e.postData.contents);
    out = api(String(b.t || ''), String(b.a || ''), b.p || {});
  } catch (err) { out = { ok: false, error: 'Bad request.' }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function include(name) { return HtmlService.createHtmlOutputFromFile(name).getContent(); }

var ACCT_OK = { 'pk.start': 1, 'pk.add': 1, 'pk.list': 1, 'pk.del': 1, 'onsite.list': 1, 'onsite.get': 1, 'onsite.save': 1, 'onsite.sent': 1, 'onsite.bill': 1, 'onsite.assign': 1, 'onsite.cancel': 1, 'onsite.photo': 1, 'onsite.photofull': 1, 'dash': 1, 'dash.ops': 1, 'brec.cust': 1, 'ledger.sum': 1, 'search': 1, 'tasks.list': 1, 'tasks.save': 1, 'tasks.done': 1, 'quote.list': 1, 'quote.get': 1, 'quote.dash': 1, 'quote.cfg': 1, 'quote.status': 1, 'quote.log': 1, 'quote.dup': 1, 'quote.convert': 1, 'quote.tpl.list': 1, 'quote.tpl.save': 1, 'prod.all': 1, 'lic.list': 1, 'lic.photos': 1, 'lic.photo.full': 1, 'part.fit': 1, 'part.serial': 1, 'part.list': 1, 'part.photo': 1, 'part.edit': 1, 'part.pending': 1, 'brec.ai': 1, 'brec.list': 1, 'brec.get': 1, 'brec.photo': 1, 'brec.hisab': 1, 'brec.setphoto': 1, 'sheet.sales': 1, 'cash.list': 1, 'cash.add': 1, 'cash.transfer': 1, 'prod.rename': 1, 'stock.trkitem': 1, 'stock.serialize': 1, 'stock.serializemany': 1, 'stock.syncreq': 1, 'logout': 1, 'bootstrap': 1, 'changePin': 1, 'ord.list': 1, 'ord.get': 1, 'ord.price': 1, 'ord.qty': 1, 'ord.edit': 1, 'ord.pay': 1, 'ord.date': 1, 'ord.lineserial': 1, 'ord.soldlines': 1, 'prod.quick': 1, 'serial.free': 1, 'serial.list': 1, 'serial.item': 1, 'serial.photo': 1, 'scan': 1, 'cust.search': 1, 'cust.list': 1, 'photo.thumbs': 1, 'photo.full': 1, 'photo.hd': 1, 'photo.upload': 1, 'prod.quickadd': 1, 'pur.edit': 1, 'pur.addlines': 1, 'pur.list': 1, 'pur.get': 1, 'pur.bill': 1, 'pur.delete': 1, 'pur.create': 1, 'pur.receive': 1, 'pur.scan': 1, 'print.data': 1, 'print.log': 1, 'print.history': 1, 'tor.list': 1, 'tor.save': 1, 'tor.status': 1, 'tor.photo.add': 1, 'tor.photos': 1, 'tor.photo.full': 1, 'wt.list': 1, 'wt.status': 1, 'wt.comment': 1, 'wt.detail': 1, 'wt.photo.add': 1, 'wt.photo.full': 1, 'wt.notes': 1, 'wt.read': 1 };
// ---------- API router ----------
// r: PUBLIC | USER (admin + staff) | ADMIN ; w: write action (takes lock)
function routes_() {
  return {
    'login':          { r: 'PUBLIC', f: Auth_login_ },
    'sec.cfg':        { r: 'PUBLIC', f: Sec_cfg_ },
    'pk.chal':        { r: 'PUBLIC', f: Pk_chal_ },
    'pk.login':       { r: 'PUBLIC', f: Pk_login_ },
    'pk.start':       { r: 'USER',   f: Pk_start_ },
    'pk.add':         { r: 'USER',   f: Pk_add_ },
    'pk.list':        { r: 'USER',   f: Pk_list_ },
    'pk.del':         { r: 'USER',   f: Pk_del_ },
    'sec.status':     { r: 'ADMIN', f: Sec_status_ },
    'sec.reset2fa':   { r: 'ADMIN', w: true, f: Sec_reset2fa_ },
    'logout':         { r: 'USER',   f: Auth_logout_ },
    'bootstrap':      { r: 'USER',   f: Auth_bootstrap_ },
    'changePin':      { r: 'USER',   w: true, f: Auth_changePin_ },
    'users.list':     { r: 'ADMIN',  f: User_list_ },
    'users.save':     { r: 'ADMIN',  w: true, f: User_save_ },
    'dash':           { r: 'USER',   f: Rep_dashboard_ },
    'dash.ops':       { r: 'USER',   f: Dash_ops_ },
    'quote.list':     { r: 'USER',   f: Q_list_ },
    'quote.get':      { r: 'USER',   f: Q_get_ },
    'quote.dash':     { r: 'USER',   f: Q_dash_ },
    'quote.cfg':      { r: 'USER',   f: Q_cfg_ },
    'quote.prod':     { r: 'USER',   f: Q_prod_ },
    'quote.save':     { r: 'USER',   w: true, f: Q_save_ },
    'quote.status':   { r: 'USER',   w: true, f: Q_status_ },
    'quote.approve':  { r: 'ADMIN',  w: true, f: Q_approve_ },
    'quote.log':      { r: 'USER',   w: true, f: Q_log_ },
    'quote.dup':      { r: 'USER',   w: true, f: Q_dup_ },
    'quote.convert':  { r: 'USER',   w: true, f: Q_convert_ },
    'quote.tpl.list': { r: 'USER',   f: Q_tpl_list_ },
    'quote.tpl.save': { r: 'USER',   w: true, f: Q_tpl_save_ },
    'quote.tpl.del':  { r: 'USER',   w: true, f: Q_tpl_del_ },
    'quote.set.get':  { r: 'ADMIN',  f: Q_set_get_ },
    'quote.set.save': { r: 'ADMIN',  w: true, f: Q_set_save_ },
    'search':         { r: 'USER',   f: Search_global_ },
    'scan':           { r: 'USER',   f: Scan_lookup_ },
    'prod.list':      { r: 'USER',   f: Prod_list_ },
    'prod.all':       { r: 'USER',   f: Prod_all_ },
    'prod.quick':     { r: 'USER',   f: Prod_quick_ },
    'prod.get':       { r: 'USER',   f: Prod_get_ },
    'prod.save':      { r: 'USER',   w: true, f: Prod_save_ },
    'prod.hide':      { r: 'ADMIN',  w: true, f: Prod_hide_ },
    'prod.quickadd':  { r: 'USER',   w: true, f: Prod_quickadd_ },
    'photo.thumbs':   { r: 'USER',   f: Photo_thumbs_ },
    'photo.full':     { r: 'USER',   f: Photo_full_ },
    'photo.hd':       { r: 'USER',   f: Photo_hd_ },
    'photo.upload':   { r: 'USER',   w: true, f: Photo_upload_ },
    'photo.delete':   { r: 'ADMIN',  w: true, f: Photo_delete_ },
    'stock.list':     { r: 'USER',   f: Stock_list_ },
    'stock.moves':    { r: 'USER',   f: Stock_moves_ },
    'stock.damage':   { r: 'USER',   w: true, f: Stock_damage_ },
    'stock.inspect':  { r: 'ADMIN',  w: true, f: Stock_inspect_ },
    'stock.writeoff': { r: 'ADMIN',  w: true, f: Stock_writeoff_ },
    'stock.serialize': { r: 'USER',  w: true, f: Stock_serializeAllowed_ },
    'prod.rename': { r: 'USER',  w: true, f: Prod_rename_ },
    'stock.trkitem': { r: 'USER',  w: true, f: Prod_trkItem_ },
    'stock.serializemany': { r: 'USER',  w: true, f: Stock_serializeMany_ },
    'stock.sync':     { r: 'ADMIN',  w: true, f: Stock_sync_ },
    'stock.bulknew':  { r: 'ADMIN',  w: true, f: Stock_bulkNew_ },
    'stock.syncreq':  { r: 'USER',   w: true, f: Stock_syncReq_ },
    'stock.synclist': { r: 'ADMIN',  f: Stock_syncList_ },
    'stock.syncdo':   { r: 'ADMIN',  w: true, f: Stock_syncDo_ },
    'stock.opening':  { r: 'ADMIN',  w: true, f: Stock_opening_ },
    'serial.list':    { r: 'USER',   f: Serial_list_ },
    'serial.item':    { r: 'USER',   f: Serial_item_ },
    'serial.edit':    { r: 'ADMIN',  w: true, f: Serial_edit_ },
    'serial.clear':   { r: 'ADMIN',  w: true, f: Serial_clear_ },
    'serial.free':    { r: 'USER',   f: Serial_free_ },
    'pur.list':       { r: 'USER',   f: Pur_list_ },
    'pur.get':        { r: 'USER',   f: Pur_get_ },
    'pur.create':     { r: 'USER',   w: true, f: Pur_create_ },
    'pur.receive':    { r: 'USER',   w: true, f: Pur_receive_ },
    'pur.bill':       { r: 'ACCT',   f: Pur_bill_ },
    'pur.delete':     { r: 'ACCT',   w: true, f: Pur_delete_ },
    'pur.edit':       { r: 'USER',   w: true, f: Pur_edit_ },
    'pur.addlines':   { r: 'USER',   w: true, f: Pur_addLines_ },
    'serial.photo':   { r: 'USER',   f: Serial_photo_ },
    'purimp.save':    { r: 'ADMIN',  w: true, f: PurImp_save_ },
    'purimp.list':    { r: 'ADMIN',  f: PurImp_list_ },
    'purimp.get':     { r: 'ADMIN',  f: PurImp_get_ },
    'purimp.approve': { r: 'ADMIN',  w: true, f: PurImp_approve_ },
    'purimp.reject':  { r: 'ADMIN',  w: true, f: PurImp_reject_ },
    'purimp.inbox':   { r: 'ADMIN',  f: PurImp_inbox_ },
    'purimp.pdf':     { r: 'ADMIN',  f: PurImp_pdf_ },
    'purimp.mailcheck': { r: 'ADMIN', f: PurImp_mailCheck_ },
    'purimp.mailignore': { r: 'ADMIN', w: true, f: PurImp_mailIgnore_ },
    'chal.scan':      { r: 'ADMIN',  f: Chal_scan_ },
    'chal.save':      { r: 'ADMIN',  w: true, f: Chal_save_ },
    'chal.list':      { r: 'ADMIN',  f: Chal_list_ },
    'chal.photo':     { r: 'ADMIN',  f: Chal_photo_ },
    'rpl.save':       { r: 'USER',   w: true, f: Rpl_save_ },
    'rpl.list':       { r: 'USER',   f: Rpl_list_ },
    'rpl.status':     { r: 'USER',   w: true, f: Rpl_status_ },
    'rpl.photo':      { r: 'USER',   f: Rpl_photo_ },
    'part.fit':       { r: 'USER',   w: true, f: Part_fit_ },
    'part.serial':    { r: 'USER',   w: true, f: Part_serial_ },
    'part.list':      { r: 'USER',   f: Part_list_ },
    'part.photo':     { r: 'USER',   f: Part_photo_ },
    'part.edit':      { r: 'USER',   w: true, f: Part_edit_ },
    'part.delete':    { r: 'ADMIN',  w: true, f: Part_delete_ },
    'part.pending':   { r: 'USER',   f: Part_pending_ },
    'rpl.delete':     { r: 'ADMIN',  w: true, f: Rpl_delete_ },
    'ai.key.save':    { r: 'ADMIN',  w: true, f: Ai_keySave_ },
    'ai.key.status':  { r: 'ADMIN',  f: Ai_keyStatus_ },
    'ai.chat':        { r: 'ADMIN',  f: Ai_chat_ },
    'tor.list':       { r: 'USER',   f: Tor_list_ },
    'tor.save':       { r: 'USER',   w: true, f: Tor_save_ },
    'tor.status':     { r: 'USER',   w: true, f: Tor_status_ },
    'tor.photo.add':  { r: 'USER',   w: true, f: Tor_photoAdd_ },
    'tor.photos':     { r: 'USER',   f: Tor_photos_ },
    'tor.photo.full': { r: 'USER',   f: Tor_photoFull_ },
    'tor.del':        { r: 'ADMIN',  w: true, f: Tor_del_ },
    'pcm.list':       { r: 'ADMIN',  f: Pcm_list_ },
    'pcm.save':       { r: 'ADMIN',  w: true, f: Pcm_save_ },
    'pcm.del':        { r: 'ADMIN',  w: true, f: Pcm_del_ },
    'lic.list':       { r: 'USER',  f: Lic_list_ },
    'lic.save':       { r: 'ADMIN',  w: true, f: Lic_save_ },
    'lic.del':        { r: 'ADMIN',  w: true, f: Lic_del_ },
    'lic.photos':     { r: 'USER',  f: Lic_photos_ },
    'lic.photo.add':  { r: 'ADMIN',  w: true, f: Lic_photoAdd_ },
    'lic.photo.full': { r: 'USER',  f: Lic_photoFull_ },
    'lic.photo.del':  { r: 'ADMIN',  w: true, f: Lic_photoDel_ },
    'onsite.list':    { r: 'USER',   f: Ons_list_ },
    'onsite.get':     { r: 'USER',   f: Ons_get_ },
    'onsite.save':    { r: 'USER',   w: true, f: Ons_save_ },
    'onsite.sent':    { r: 'USER',   w: true, f: Ons_sent_ },
    'onsite.bill':    { r: 'USER',   w: true, f: Ons_bill_ },
    'onsite.assign':  { r: 'USER',   w: true, f: Ons_assign_ },
    'onsite.cancel':  { r: 'USER',   w: true, f: Ons_cancel_ },
    'onsite.photo':   { r: 'USER',   w: true, f: Ons_photoAdd_ },
    'onsite.photofull': { r: 'USER', f: Ons_photoFull_ },
    'wt.list':        { r: 'USER',   f: Wt_list_ },
    'wt.save':        { r: 'ADMIN',  w: true, f: Wt_save_ },
    'wt.reassign':    { r: 'ADMIN',  w: true, f: Wt_reassign_ },
    'wt.cancel':      { r: 'ADMIN',  w: true, f: Wt_cancel_ },
    'wt.del':         { r: 'ADMIN',  w: true, f: Wt_del_ },
    'wt.status':      { r: 'USER',   w: true, f: Wt_status_ },
    'wt.comment':     { r: 'USER',   w: true, f: Wt_comment_ },
    'wt.detail':      { r: 'USER',   f: Wt_detail_ },
    'wt.photo.add':   { r: 'USER',   w: true, f: Wt_photoAdd_ },
    'wt.photo.full':  { r: 'USER',   f: Wt_photoFull_ },
    'wt.notes':       { r: 'USER',   f: Wt_notes_ },
    'wt.read':        { r: 'USER',   w: true, f: Wt_read_ },
    'wt.report':      { r: 'ADMIN',  f: Wt_report_ },
    'pur.scan':       { r: 'USER',   f: Scan_bill_ },
    'cust.search':    { r: 'USER',   f: Cust_search_ },
    'cust.list':      { r: 'USER',   f: Cust_list_ },
    'crm.jobs':       { r: 'USER',   f: Crm_jobs_ },
    'crm.job':        { r: 'USER',   f: Crm_job_ },
    'crm.jobnew':     { r: 'USER',   w: true, f: Crm_jobNew_ },
    'crm.jobupd':     { r: 'USER',   w: true, f: Crm_jobUpdate_ },
    'cash.list':      { r: 'USER',   f: Cash_list_ },
    'cash.add':       { r: 'USER',   w: true, f: Cash_add_ },
    'cash.transfer':  { r: 'USER',   w: true, f: Cash_transfer_ },
    'cash.edit':      { r: 'ADMIN',  w: true, f: Cash_edit_ },
    'cash.del':       { r: 'ADMIN',  w: true, f: Cash_del_ },
    'fixed.list':     { r: 'ADMIN',  f: Fixed_list_ },
    'fixed.save':     { r: 'ADMIN',  w: true, f: Fixed_save_ },
    'fixed.active':   { r: 'ADMIN',  w: true, f: Fixed_active_ },
    'fixed.pay':      { r: 'ADMIN',  w: true, f: Fixed_pay_ },
    'stafftime.list': { r: 'ADMIN',  f: Staff_time_list_ },
    'stafftime.save': { r: 'ADMIN',  w: true, f: Staff_time_save_ },
    'stafftime.extra':{ r: 'ADMIN',  w: true, f: Staff_extra_ },
    'cust.save':      { r: 'USER',   w: true, f: Cust_save_ },
    'ord.list':       { r: 'USER',   f: Ord_list_ },
    'ord.get':        { r: 'USER',   f: Ord_get_ },
    'ord.create':     { r: 'USER',   w: true, f: Ord_create_ },
    'sheet.sales':    { r: 'USER',   f: SheetSales_day_ },
    'ord.status':     { r: 'USER',   w: true, f: Ord_status_ },
    'ord.delete':     { r: 'ADMIN',  w: true, f: Ord_delete_ },
    'ord.price':      { r: 'ACCT',   w: true, f: Ord_price_ },
    'ord.qty':        { r: 'ACCT',   w: true, f: Ord_qty_ },
    'ord.edit':       { r: 'ACCT',   w: true, f: Ord_edit_ },
    'ord.pay':        { r: 'ACCT',   w: true, f: Ord_pay_ },
    'ord.date':       { r: 'ACCT',   w: true, f: Ord_date_ },
    'ord.lineserial': { r: 'ACCT',   w: true, f: Ord_lineSerial_ },
    'ord.soldlines':  { r: 'ACCT',   f: Ord_soldLines_ },
    'aud.open':       { r: 'ADMIN',  w: true, f: Aud_open_ },
    'aud.count':      { r: 'USER',   w: true, f: Aud_count_ },
    'aud.list':       { r: 'USER',   f: Aud_list_ },
    'aud.decide':     { r: 'ADMIN',  w: true, f: Aud_decide_ },
    'build.list':     { r: 'USER',   f: Build_list_ },
    'build.get':      { r: 'USER',   f: Build_get_ },
    'build.create':   { r: 'USER',   w: true, f: Build_create_ },
    'build.add':      { r: 'USER',   w: true, f: Build_add_ },
    'build.remove':   { r: 'USER',   w: true, f: Build_remove_ },
    'build.status':   { r: 'USER',   w: true, f: Build_status_ },
    'brec.list':      { r: 'USER',   f: Brec_list_ },
    'brec.stockout':  { r: 'ADMIN', w: true, f: Brec_stockout_ },
    'brec.stockdone': { r: 'ADMIN', f: Brec_stockdone_ },
    'brec.hisab':     { r: 'USER',   w: true, f: Brec_hisab_ },
    'brec.get':       { r: 'USER',   f: Brec_get_ },
    'brec.find':      { r: 'USER',   f: Brec_find_ },
    'brec.photo':     { r: 'USER',   f: Brec_photo_ },
    'brec.ai':        { r: 'ACCT',  f: Brec_ai_ },
    'brec.create':    { r: 'USER',   w: true, f: Brec_create_ },
    'brec.change':    { r: 'USER',   w: true, f: Brec_change_ },
    'brec.add':       { r: 'USER',   w: true, f: Brec_add_ },
    'brec.setphoto':  { r: 'USER',   w: true, f: Brec_setPhoto_ },
    'brec.cancel':    { r: 'ADMIN',  w: true, f: Brec_cancel_ },
    'brec.cust':      { r: 'ACCT',   w: true, f: Brec_cust_ },
    'ledger.sum':     { r: 'ACCT',   f: Ledger_sum_ },
    'ledger.open.save': { r: 'ADMIN', w: true, f: Ledger_open_save_ },
    'brec.delete':    { r: 'ADMIN',  w: true, f: Brec_delete_ },
    'print.data':     { r: 'USER',   f: Print_data_ },
    'print.log':      { r: 'USER',   w: true, f: Print_log_ },
    'print.history':  { r: 'USER',   f: Print_history_ },
    'rep.sales':      { r: 'ADMIN',  f: Rep_sales_ },
    'rep.purchase':   { r: 'ADMIN',  f: Rep_purchase_ },
    'rep.stock':      { r: 'USER',   f: Rep_stock_ },
    'rep.reorder':    { r: 'USER',   f: Rep_reorder_ },
    'rep.ageing':     { r: 'USER',   f: Rep_ageing_ },
    'rep.checks':     { r: 'ADMIN',  f: Rep_checks_ },
    'rep.daily':      { r: 'ADMIN',  f: Rep_daily_ },
    'rep.vendors':    { r: 'ADMIN',  f: Rep_vendors_ },
    'rep.movement':   { r: 'ADMIN',  f: Rep_movement_ },
    'settings.get':   { r: 'ADMIN',  f: Settings_getAll_ },
    'settings.save':  { r: 'ADMIN',  w: true, f: Settings_save_ },
    'log.list':       { r: 'ADMIN',  f: Log_list_ },
    'backup.run':     { r: 'ADMIN',  f: Backup_run_ },
    'backup.xlsx':    { r: 'ADMIN',  f: Backup_xlsx_ },
    'backup.info':    { r: 'ADMIN',  f: Backup_info_ }
  };
}

function api(token, action, payload) {
  var t0 = Date.now();
  var locked = null;
  try {
    var r = routes_()[String(action)];
    if (!r) return { ok: false, error: 'Unknown request.' };
    payload = payload || {};
    var ctx = null;
    if (r.r !== 'PUBLIC') {
      ctx = session_(token);
      if (!ctx) return { ok: false, code: 'AUTH', error: 'Session expired. Please login again.' };
      if (ctx.role === 'ACCOUNTS' && ACCT_OK[String(action)] !== 1) {
        auditNow_(ctx, 'DENIED', 'API', action, 'Accounts user tried a non-accounts action');
        return { ok: false, code: 'FORBIDDEN', error: 'Accounts login can only add prices to orders.' };
      }
      if (r.r === 'ACCT' && ctx.role !== 'ADMIN' && ctx.role !== 'ACCOUNTS') {
        return { ok: false, code: 'FORBIDDEN', error: 'Only Admin or Accounts can set prices.' };
      }
      if (r.r === 'ADMIN' && ctx.role !== 'ADMIN') {
        auditNow_(ctx, 'DENIED', 'API', action, 'Staff tried an admin-only action');
        return { ok: false, code: 'FORBIDDEN', error: 'Only Admin can do this.' };
      }
    }
    var rid = r.w && payload._rid ? 'RQ_' + String(payload._rid).slice(0, 60) : null;
    if (rid) {
      var prev = CacheService.getScriptCache().get(rid);
      if (prev) return JSON.parse(prev);            // double-click / retry protection
    }
    if (r.w) { locked = LockService.getScriptLock(); try { locked.waitLock(25000); } catch (le) { return { ok: false, error: 'Server is busy. Please try again in a few seconds.' }; } }
    if (rid) {   // same save sent again while the first one was still running: give back the first result, do not save twice
      var prev2 = CacheService.getScriptCache().get(rid);
      if (prev2) return JSON.parse(prev2);
    }
    resetMemo_();
    var data = r.f(ctx, payload, token);
    flush_();
    var res = { ok: true, data: data, ms: Date.now() - t0 };
    if (rid) { try { var s = JSON.stringify(res); if (s.length < 90000) CacheService.getScriptCache().put(rid, s, 600); } catch (e2) {} }
    var post = G.post || []; G.post = [];
    if (locked) { try { locked.releaseLock(); } catch (e5) {} locked = null; }   // other staff can save now
    post.forEach(function (f) { try { f(); } catch (e6) { try { console.error('post job: ' + String(e6 && e6.stack || e6)); } catch (e7) {} } });
    return res;
  } catch (err) {
    discard_();
    if (err && err.isUser) return { ok: false, error: err.message };
    try { console.error(String(err && err.stack || err)); } catch (e3) {}
    return { ok: false, error: 'Something went wrong. Please try again. If it repeats, tell the owner.' };
  } finally {
    if (locked) { try { locked.releaseLock(); } catch (e4) {} }
  }
}

function userErr_(msg) { var e = new Error(msg); e.isUser = true; return e; }

// ---------- generic helpers ----------
function now_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm:ss'); }
function today_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); }
function tz_() { return 'Asia/Kolkata'; }
function props_() { return PropertiesService.getScriptProperties(); }
function prop_(k) { return props_().getProperty(k); }
function pad_(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
function num_(v) { var n = Number(v); return isFinite(n) ? n : 0; }
function str_(v) { return v === undefined || v === null ? '' : String(v).trim(); }
function up_(v) { return str_(v).toUpperCase(); }
function must_(cond, msg) { if (!cond) throw userErr_(msg); }
function monthKey_(s) { return String(s || '').slice(0, 7); }

// ---------- database layer (batched, atomic per request) ----------
function resetMemo_() { G.memo = {}; G.idx = {}; G.pending = {}; G.dirty = {}; G.after = []; G.post = []; G.settings = null; G.pm = null; G.photos = null; G.sm = null; }
function discard_() { G.pending = {}; G.dirty = {}; G.memo = {}; G.idx = {}; G.after = []; G.post = []; }
// run something (e.g. clear a cache) only after the data was really written
function after_(fn) { G.after.push(fn); }
// slow outside work (other spreadsheet, mail...) that may run AFTER the save lock is let go, so other staff do not wait for it
function post_(fn) { (G.post = G.post || []).push(fn); }

function ss_() {
  if (!G.ss) {
    var id = prop_('SS_ID');
    if (!id) throw new Error('Database is not set up. Run setup from the Google Sheet menu.');
    G.ss = SpreadsheetApp.openById(id);
  }
  return G.ss;
}
function sh_(name) {
  var s = ss_().getSheetByName(name);
  if (!s && SCHEMA[name] && (name.indexOf('QUOTE') === 0 || name.indexOf('BREC') === 0 || name.indexOf('PURIMP') === 0 || name.indexOf('STOCKSYNC') === 0 || name.indexOf('CHALLAN') === 0 || name.indexOf('REPLACE') === 0 || name.indexOf('PARTFIT') === 0 || name.indexOf('TEAM_') === 0 || name.indexOf('PRICE_') === 0 || name.indexOf('LICENSES') === 0 || name.indexOf('WORK_') === 0 || name.indexOf('ONSITE_') === 0)) {   // quotation + build-record sheets create themselves on first use
    s = ss_().insertSheet(name); var cols = TB[name].cols;
    if (s.getMaxColumns() < cols.length + 1) s.insertColumnsAfter(s.getMaxColumns(), cols.length + 1 - s.getMaxColumns());
    s.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#0b1f4b').setFontColor('#ffffff'); s.setFrozenRows(1);
  }
  if (!s) throw new Error('Missing sheet ' + name);
  if ((name === 'BREC_MAIN' && !G.hdrOk) || (name === 'ONSITE_VISITS' && !G.hdrOn)) {   // new columns added later: make room + write their headings once per request
    if (name === 'BREC_MAIN') G.hdrOk = 1; else G.hdrOn = 1; var cl = TB[name].cols;
    if (s.getMaxColumns() < cl.length) s.insertColumnsAfter(s.getMaxColumns(), cl.length - s.getMaxColumns());
    var hv = s.getRange(1, 1, 1, cl.length).getValues()[0];
    for (var hi = 0; hi < cl.length; hi++) if (hv[hi] === '') s.getRange(1, hi + 1).setValue(cl[hi]).setFontWeight('bold').setBackground('#0b1f4b').setFontColor('#ffffff');
  }
  return s;
}
function normCell_(v, isNum) {
  if (isNum) return Number(v) || 0;
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd HH:mm:ss');
  if (v === null || v === undefined) return '';
  return typeof v === 'string' ? v : String(v);
}
function all_(name) {
  if (G.memo[name]) return G.memo[name];
  var s = sh_(name), def = TB[name], n = def.cols.length, lr = s.getLastRow(), out = [];
  if (lr > 1) {
    var v = s.getRange(2, 1, lr - 1, n).getValues();
    for (var i = 0; i < v.length; i++) {
      if (v[i][0] === '' ) continue;
      var o = { _r: i + 2 };
      for (var j = 0; j < n; j++) o[def.cols[j]] = normCell_(v[i][j], def.num[def.cols[j]]);
      out.push(o);
    }
  }
  if (G.pending[name] && G.pending[name].length) out = out.concat(G.pending[name]);   // rows added earlier in this request (not written yet)
  G.memo[name] = out;
  return out;
}
// last n rows only (for big history sheets)
function tail_(name, n) {
  if (G.memo[name]) return G.memo[name].slice(-n);
  var s = sh_(name), def = TB[name], cn = def.cols.length, lr = s.getLastRow(), out = [];
  if (lr < 2) return (G.pending[name] || []).slice(-n);
  var start = Math.max(2, lr - n + 1);
  var v = s.getRange(start, 1, lr - start + 1, cn).getValues();
  for (var i = 0; i < v.length; i++) {
    if (v[i][0] === '') continue;
    var o = { _r: start + i };
    for (var j = 0; j < cn; j++) o[def.cols[j]] = normCell_(v[i][j], def.num[def.cols[j]]);
    out.push(o);
  }
  if (G.pending[name] && G.pending[name].length) out = out.concat(G.pending[name]).slice(-n);
  return out;
}
function idx_(name, col) {
  var k = name + '|' + col;
  if (G.idx[k]) return G.idx[k];
  var m = {}, rows = all_(name);
  for (var i = 0; i < rows.length; i++) m[rows[i][col]] = rows[i];
  G.idx[k] = m;
  return m;
}
function addIdx_(name, o) {
  Object.keys(G.idx).forEach(function (k) {
    if (k.indexOf(name + '|') === 0) G.idx[k][o[k.split('|')[1]]] = o;
  });
}
// queue a new row (written at the end of the request)
function add_(name, o) {
  // speed: the whole sheet is NOT read just to add one row (AUDIT_LOG, STOCK_MOVEMENTS grow every day). all_/tail_ add these rows if read later.
  o._r = 0; o._new = true;
  if (G.memo[name]) G.memo[name].push(o);
  (G.pending[name] = G.pending[name] || []).push(o);
  addIdx_(name, o);
  return o;
}
// mark an existing row (object from all_/idx_, already modified) to be saved
function save_(name, o) {
  if (o._new) return o;
  (G.dirty[name] = G.dirty[name] || {})[o._r] = o;
  return o;
}
function rowVals_(name, o) {
  var def = TB[name];
  return def.cols.map(function (c) { var v = o[c]; return v === undefined || v === null ? '' : v; });
}
function flush_() {
  // updates
  Object.keys(G.dirty).forEach(function (name) {
    var map = G.dirty[name], rows = Object.keys(map).map(Number).sort(function (a, b) { return a - b; });
    if (!rows.length) return;
    var s = sh_(name), cn = TB[name].cols.length;
    if (rows.length > 6 && rows[rows.length - 1] - rows[0] < 400) {
      var all = all_(name), from = rows[0], to = rows[rows.length - 1], block = [];
      for (var i = 0; i < all.length; i++) if (all[i]._r >= from && all[i]._r <= to) block.push(all[i]);
      var vals = block.map(function (o) { return rowVals_(name, o); });
      if (vals.length === to - from + 1) { s.getRange(from, 1, vals.length, cn).setValues(vals); return; }
    }
    rows.forEach(function (r) { s.getRange(r, 1, 1, cn).setValues([rowVals_(name, map[r])]); });
  });
  // appends
  Object.keys(G.pending).forEach(function (name) {
    var list = G.pending[name];
    if (!list.length) return;
    var s = sh_(name), def = TB[name], cn = def.cols.length;
    var start = s.getLastRow() + 1;
    var need = start + list.length - 1;
    if (need > s.getMaxRows()) s.insertRowsAfter(s.getMaxRows(), Math.max(500, need - s.getMaxRows()));
    var rng = s.getRange(start, 1, list.length, cn);
    var fm = list.map(function () { return def.cols.map(function (c) { return def.num[c] ? '0.##' : '@'; }); });
    rng.setNumberFormats(fm);
    rng.setValues(list.map(function (o) { return rowVals_(name, o); }));
    list.forEach(function (o, i) { o._r = start + i; o._new = false; });
  });
  G.pending = {}; G.dirty = {};
  var a = G.after; G.after = [];
  a.forEach(function (f) { try { f(); } catch (e) {} });
}
// log that must survive even when the request later fails (denied / login fail)
function auditNow_(ctx, action, entity, id, details) {
  try {
    var lk = LockService.getScriptLock(); lk.waitLock(5000);
    try {
      var s = sh_('AUDIT_LOG'), n = nextId_('LOG');
      var start = s.getLastRow() + 1;
      if (start > s.getMaxRows()) s.insertRowsAfter(s.getMaxRows(), 500);
      s.getRange(start, 1, 1, 8).setNumberFormats([['@','@','@','@','@','@','@','@']]);
      s.getRange(start, 1, 1, 8).setValues([[n, now_(), ctx ? ctx.uid : '', ctx ? ctx.name : '', action, entity || '', id || '', String(details || '').slice(0, 500)]]);
    } finally { lk.releaseLock(); }
  } catch (e) {}
}
function audit_(ctx, action, entity, id, details) {
  add_('AUDIT_LOG', { LogID: nextId_('LOG'), DateTime: now_(), UserID: ctx ? ctx.uid : '', UserName: ctx ? ctx.name : '', Action: action, Entity: entity || '', EntityID: id || '', Details: String(details || '').slice(0, 500) });
}

// ---------- unique IDs (always called while the script lock is held) ----------
function nextIds_(key, count) {
  var d = ID_DEF[key], pk = 'CTR_' + key, p = props_();
  var cur = p.getProperty(pk);
  if (cur === null) {
    var mx = 0, rows = all_(d[1]);
    rows.forEach(function (r) { var m = String(r[d[2]]).match(/(\d+)$/); if (m) mx = Math.max(mx, Number(m[1])); });
    cur = String(mx);
  }
  var n = Number(cur), out = [];
  for (var i = 0; i < count; i++) { n++; out.push(d[0] + pad_(n, 5)); }
  p.setProperty(pk, String(n));
  return out;
}
function nextId_(key) { return nextIds_(key, 1)[0]; }
function idNum_(id) { var m = String(id).match(/(\d+)$/); return m ? Number(m[1]) : 0; }
// Numeric barcodes (Code 128-C). Items: 90 + 8 digits. Auto product barcode: 80 + 8 digits.
function itemBarcode_(itemId) { return '90' + pad_(idNum_(itemId), 8); }
function productAutoBarcode_(pid) { return '80' + pad_(idNum_(pid), 8); }

// ---------- big-value cache (chunked) ----------
function cacheGetBig_(key) {
  var c = CacheService.getScriptCache(), n = c.get(key + '_N');
  if (!n) return null;
  var keys = [], i; for (i = 0; i < Number(n); i++) keys.push(key + '_' + i);
  var got = c.getAll(keys), s = '';
  for (i = 0; i < keys.length; i++) { if (got[keys[i]] === undefined) return null; s += got[keys[i]]; }
  try { return JSON.parse(s); } catch (e) { return null; }
}
function cachePutBig_(key, obj, sec) {
  var c = CacheService.getScriptCache(), s = JSON.stringify(obj), size = 90000, parts = {}, n = 0;
  for (var i = 0; i < s.length; i += size) { parts[key + '_' + n] = s.slice(i, i + size); n++; }
  if (n > 40) return;
  parts[key + '_N'] = String(n);
  c.putAll(parts, sec || 600);
}
function cacheDropBig_(key) { CacheService.getScriptCache().remove(key + '_N'); }

// ---------- settings ----------
var DEFAULT_SETTINGS = {
  SHOP_NAME: 'C COMPUTER – The Computer House',
  SHOP_ADDRESS: 'Surat, Gujarat, India',
  SHOP_PHONE: '',
  CATEGORIES: 'Laptop,Desktop,RAM,SSD,HDD,Monitor,Printer,Keyboard,Mouse,Accessories,CCTV,NVR,Networking,Other',
  STAFF_ORDER_STATUSES: 'Reserved,Processing,Ready,Delivered',
  STAFF_CAN_ADD_PRODUCT: 'NO',
  FAST_MIN_30D: '5',
  SLOW_MAX_90D: '2',
  DEAD_DAYS: '180',
  DEFAULT_LABEL: '50x25',
  DEFAULT_LANG: 'both',
  BACKUP_KEEP: '30'
};
function settings_() {
  if (G.settings) return G.settings;
  var cached = cacheGetBig_('SET'), out = cached;
  if (!out) {
    out = {};
    Object.keys(DEFAULT_SETTINGS).forEach(function (k) { out[k] = DEFAULT_SETTINGS[k]; });
    all_('SETTINGS').forEach(function (r) { if (r.Key) out[r.Key] = r.Value; });
    cachePutBig_('SET', out, 600);
  }
  G.settings = out;
  return out;
}
function setting_(k) { return str_(settings_()[k]); }
function categories_() { return setting_('CATEGORIES').split(',').map(function (s) { return s.trim(); }).filter(Boolean); }
