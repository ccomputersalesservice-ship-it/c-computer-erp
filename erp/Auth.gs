/** Auth.gs - PIN hashing, sessions, login, users */

var PIN_ROUNDS = 300;
var SESSION_SEC = 21600; // 6 hours
var MAX_FAILS = 5, LOCK_MIN = 15;

function hashPin_(pin, salt) {
  var pepper = prop_('PEPPER') || '';
  var d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + pin + ':' + pepper, Utilities.Charset.UTF_8);
  for (var i = 0; i < PIN_ROUNDS; i++) {
    var b = d.slice(); b.push.apply(b, Utilities.newBlob(salt).getBytes());
    d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, b);
  }
  return d.map(function (x) { return ('0' + (x & 0xff).toString(16)).slice(-2); }).join('');
}

function usersMap_() {
  var m = cacheGetBig_('UMAP');
  if (m) return m;
  m = {};
  all_('USERS').forEach(function (u) { m[u.UserID] = { uid: u.UserID, loginId: u.LoginID, name: u.Name, role: u.Role, active: u.Active === 'YES' }; });
  cachePutBig_('UMAP', m, 300);
  return m;
}

function session_(token) {
  token = String(token || '');
  if (token.length < 40) return null;
  var v = CacheService.getScriptCache().get('S_' + token);
  if (!v) return null;
  var s = JSON.parse(v), u = usersMap_()[s.uid];
  if (!u || !u.active) { CacheService.getScriptCache().remove('S_' + token); return null; }
  if (!s.t || Date.now() - s.t > 1800000) { s.t = Date.now(); try { CacheService.getScriptCache().put('S_' + token, JSON.stringify(s), SESSION_SEC); } catch (e) { } }   // 29 Dec: login stays while the ERP is in use (6 h from last use)
  return { uid: u.uid, name: u.name, role: u.role, loginId: u.loginId };
}

function loginFail_(u, bad, dk) {
  u.FailCount = num_(u.FailCount) + 1;
  var msg = bad;
  var c = CacheService.getScriptCache(); if (dk !== 'DF_none') c.put(dk, String(+(c.get(dk) || 0) + 1), 900);   // this device: 5 wrong tries = blocked 15 min
  if (u.FailCount >= MAX_FAILS) {
    u.FailCount = 0;
    u.LockUntil = Utilities.formatDate(new Date(Date.now() + LOCK_MIN * 60000), tz_(), 'yyyy-MM-dd HH:mm:ss');
    msg = 'Too many wrong attempts. Login locked for ' + LOCK_MIN + ' minutes.';
  }
  loginWrite_(8000, function () { save_('USERS', u); audit_({ uid: u.UserID, name: u.Name }, 'LOGIN_FAIL', 'USER', u.UserID, ''); });   // keep the failure count even though we now throw
  throw userErr_(msg);
}

function Auth_login_(ctx, p) {
  var loginId = str_(p.loginId).toLowerCase(), pin = str_(p.pin);
  must_(loginId && pin, 'Enter Login ID and PIN.');
  var cache = CacheService.getScriptCache(), dk = devKey_(p) ? 'DF_' + devKey_(p) + '_' + loginId : 'DF_none';   // 29 Dec: wrong PIN blocks only that staff on this device   // no device id (old app copy) = shared harmless bucket is avoided below
  must_(rlOk_('RLG', +prop_('RL_GLOBAL') || 60, 60), 'Bahu vadhare login try thai che. 1 minute ruki ne try karo.');
  must_(rlOk_('RLU_' + loginId, +prop_('RL_USER') || 10, 60), 'Bahu vadhare try thai. 1 minute ruki ne try karo.');
  must_(dk === 'DF_none' || +(cache.get(dk) || 0) < MAX_FAILS, 'Aa device par ghani galat try thai. 15 minute pachhi try karo.');
  var code = str_(p.code).replace(/\s/g, '');
  if (!code) must_(capOk_(p.cap), 'Captcha ("Hu robot nathi") tick karo.');
  var u = findUserByLogin_(loginId);
  var bad = 'Wrong Login ID or PIN.';
  if (!u || u.Active !== 'YES') { hashPin_(pin, 'x'); if (dk !== 'DF_none') cache.put(dk, String(+(cache.get(dk) || 0) + 1), 900); throw userErr_(bad); }
  if (u.LockUntil && String(u.LockUntil) > now_()) throw userErr_('Too many wrong attempts. Try again after ' + String(u.LockUntil).slice(11, 16) + '.');
  if (hashPin_(pin, u.Salt) !== u.PinHash) loginFail_(u, bad, dk);
  if (twoFaOn_()) {
    var sec = tSecrets_()[u.UserID];
    if (sec) {
      if (!code) return { need2fa: 'code' };
      var ctr = totpCheck_(sec, code);
      if (!ctr || cache.get('TU_' + u.UserID + '_' + ctr)) loginFail_(u, 'Authenticator code barabar nathi.', dk);
      cache.put('TU_' + u.UserID + '_' + ctr, '1', 120);
    } else {
      var pm = tPend_(), pend = pm[u.UserID];                          // setup key is kept until it is confirmed (does not expire)
      if (!pend) { pend = totpNewSecret_(); pm[u.UserID] = pend; props_().setProperty('TOTP_PEND', JSON.stringify(pm)); }
      if (!code) return { need2fa: 'setup', secret: pend, uri: 'otpauth://totp/C%20COMPUTER:' + encodeURIComponent(u.LoginID) + '?secret=' + pend + '&issuer=C%20COMPUTER' };
      var c2 = totpCheck_(pend, code);
      if (!c2) loginFail_(u, 'Code barabar nathi. Phone no time automatic (Date & time) rakho.', dk);
      var m = tSecrets_(); m[u.UserID] = pend; tSave_(m); pm = tPend_(); delete pm[u.UserID]; props_().setProperty('TOTP_PEND', JSON.stringify(pm));
      cache.put('TU_' + u.UserID + '_' + c2, '1', 120);
      audit_({ uid: u.UserID, name: u.Name }, '2FA_ENABLED', 'USER', u.UserID, '');
    }
  }
  must_(inHours_({ uid: u.UserID, role: u.Role }), offMsg_(u.UserID));
  cache.remove(dk);
  u.FailCount = 0; u.LockUntil = ''; u.LastLogin = now_();
  loginWrite_(3000, function () { save_('USERS', u); audit_({ uid: u.UserID, name: u.Name }, 'LOGIN', 'USER', u.UserID, ''); });   // if another job is busy, skip the log line instead of making the user wait
  var tok = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  cache.put('S_' + tok, JSON.stringify({ uid: u.UserID }), SESSION_SEC);
  return { token: tok, user: { id: u.UserID, name: u.Name, role: u.Role, loginId: u.LoginID } };
}

// Login does not wait in the queue behind other save jobs: it takes the lock only briefly for its own small write.
function loginWrite_(ms, fn) {
  var lk = LockService.getScriptLock();
  if (!lk.tryLock(ms)) { discard_(); return false; }
  try { fn(); flush_(); return true; } catch (e) { discard_(); return false; } finally { lk.releaseLock(); }
}

function Auth_logout_(ctx, p, token) {
  CacheService.getScriptCache().remove('S_' + token);
  return true;
}

function Auth_bootstrap_(ctx) {
  var s = settings_();
  var out = {
    user: { id: ctx.uid, name: ctx.name, role: ctx.role, loginId: ctx.loginId },
    categories: categories_(),
    shop: { name: s.SHOP_NAME, address: s.SHOP_ADDRESS, phone: s.SHOP_PHONE },
    lang: s.DEFAULT_LANG, label: s.DEFAULT_LABEL, staffAddProduct: String(s.STAFF_CAN_ADD_PRODUCT).toUpperCase() === 'YES',
    staffStatuses: s.STAFF_ORDER_STATUSES.split(',').map(function (x) { return x.trim(); })
  };
  return out;
}

function Auth_changePin_(ctx, p) {
  var u = idx_('USERS', 'UserID')[ctx.uid];
  must_(u, 'User not found.');
  must_(hashPin_(str_(p.oldPin), u.Salt) === u.PinHash, 'Old PIN is wrong.');
  must_(validPin_(str_(p.newPin)), 'New PIN must be 4-8 digits and not too simple.');
  u.Salt = Utilities.getUuid(); u.PinHash = hashPin_(str_(p.newPin), u.Salt);
  save_('USERS', u); audit_(ctx, 'PIN_CHANGED', 'USER', u.UserID, '');
  return true;
}

// ----- Admin: users -----
function User_list_() {
  return all_('USERS').map(function (u) { return { id: u.UserID, loginId: u.LoginID, name: u.Name, role: u.Role, active: u.Active === 'YES', lastLogin: u.LastLogin }; });
}
function User_save_(ctx, p) {
  var loginId = str_(p.loginId).toLowerCase(), name = str_(p.name), role = up_(p.role) === 'ADMIN' ? 'ADMIN' : up_(p.role) === 'ACCOUNTS' ? 'ACCOUNTS' : 'STAFF';
  must_(/^[a-z0-9._-]{3,20}$/.test(loginId), 'Login ID: 3-20 small letters/numbers.');
  must_(name, 'Enter name.');
  var u = p.id ? idx_('USERS', 'UserID')[p.id] : null;
  var dup = findUserByLogin_(loginId);
  must_(!dup || (u && dup.UserID === u.UserID), 'This Login ID is already used.');
  var active = p.active === false ? 'NO' : 'YES';
  if (!u) {
    must_(validPin_(str_(p.pin)), 'PIN must be 4-8 digits and not too simple (not 1234, 0000).');
    var salt = Utilities.getUuid(), id = nextId_('USR');
    add_('USERS', { UserID: id, LoginID: loginId, Name: name, Role: role, PinHash: hashPin_(str_(p.pin), salt), Salt: salt, Active: active, FailCount: 0, LockUntil: '', LastLogin: '', CreatedAt: now_() });
    audit_(ctx, 'USER_CREATED', 'USER', id, loginId + ' ' + role);
  } else {
    if ((u.Role === 'ADMIN' && (role !== 'ADMIN' || active === 'NO'))) {
      var admins = all_('USERS').filter(function (x) { return x.Role === 'ADMIN' && x.Active === 'YES'; });
      must_(admins.length > 1, 'You cannot remove the last active Admin.');
    }
    u.LoginID = loginId; u.Name = name; u.Role = role; u.Active = active;
    if (str_(p.pin)) {
      must_(validPin_(str_(p.pin)), 'PIN must be 4-8 digits and not too simple.');
      u.Salt = Utilities.getUuid(); u.PinHash = hashPin_(str_(p.pin), u.Salt); u.FailCount = 0; u.LockUntil = '';
    }
    save_('USERS', u);
    audit_(ctx, 'USER_UPDATED', 'USER', u.UserID, loginId + ' ' + role + ' ' + active + (str_(p.pin) ? ' PIN reset' : ''));
  }
  after_(function () { cacheDropBig_('UMAP'); });
  return true;
}
