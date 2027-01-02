/** Passkey.gs - Face ID / fingerprint login (owner, 2 Jan 2027).
 * The phone keeps the face / finger and a private key. The ERP stores only the public key of that phone.
 * One Script Property per phone: PK_<hash of credential id> = {u: UserID, c: credential id, p: public key (x|y, base64url), n: phone name, at, last}
 * No sheet is touched except the normal login line (LastLogin + audit log). The PIN login stays as it is. */
var PK_ORIGIN = 'https://ccomputersalesservice-ship-it.github.io', PK_RPID = 'ccomputersalesservice-ship-it.github.io';

function pkB64_(s) { s = String(s || '').replace(/[^A-Za-z0-9_\-]/g, ''); while (s.length % 4) s += '='; return Utilities.base64DecodeWebSafe(s); }
function pkHex_(b) { return b.map(function (x) { return ('0' + (x & 0xff).toString(16)).slice(-2); }).join(''); }
function pkSha_(b) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, b); }
function pkKey_(credId) { return 'PK_' + pkHex_(pkSha_(pkB64_(credId))).slice(0, 40); }
function pkGet_(k) { try { return JSON.parse(prop_(k) || 'null'); } catch (e) { return null; } }

/* ---- ECDSA P-256 check of a signature (public data only) ---- */
var PKC_ = null;
function pkCurve_() {
  if (PKC_) return PKC_; var H = function (h) { return BigInt('0x' + h); };
  PKC_ = { p: H('ffffffff00000001000000000000000000000000ffffffffffffffffffffffff'), n: H('ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'), b: H('5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'),
    gx: H('6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), gy: H('4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5'), O: BigInt(0), I: BigInt(1), T: BigInt(2), R: BigInt(3) };
  return PKC_;
}
function pkMod_(a, m) { var r = a % m; return r < BigInt(0) ? r + m : r; }
function pkInv_(a, m) { var o = BigInt(0), r0 = m, r1 = pkMod_(a, m), t0 = o, t1 = BigInt(1); while (r1 !== o) { var q = r0 / r1, r2 = r0 - q * r1, t2 = t0 - q * t1; r0 = r1; r1 = r2; t0 = t1; t1 = t2; } return pkMod_(t0, m); }
/* points are [X, Y, Z] (Jacobian); Z = 0 is infinity */
function pkDbl_(P) {
  var C = pkCurve_(), p = C.p; if (P[2] === C.O || P[1] === C.O) return [C.I, C.I, C.O];
  var d = pkMod_(P[2] * P[2], p), g = pkMod_(P[1] * P[1], p), b = pkMod_(P[0] * g, p), a = pkMod_(C.R * (P[0] - d) * (P[0] + d), p), e8 = BigInt(8), e4 = BigInt(4);
  var x = pkMod_(a * a - e8 * b, p), z = pkMod_(C.T * P[1] * P[2], p), y = pkMod_(a * (e4 * b - x) - e8 * g * g, p); return [x, y, z];
}
function pkAdd_(P, Q) {
  var C = pkCurve_(), p = C.p; if (P[2] === C.O) return Q; if (Q[2] === C.O) return P;
  var z1 = pkMod_(P[2] * P[2], p), z2 = pkMod_(Q[2] * Q[2], p), u1 = pkMod_(P[0] * z2, p), u2 = pkMod_(Q[0] * z1, p), s1 = pkMod_(P[1] * Q[2] * z2, p), s2 = pkMod_(Q[1] * P[2] * z1, p);
  if (u1 === u2) return s1 === s2 ? pkDbl_(P) : [C.I, C.I, C.O];
  var h = pkMod_(u2 - u1, p), r = pkMod_(s2 - s1, p), h2 = pkMod_(h * h, p), h3 = pkMod_(h * h2, p), v = pkMod_(u1 * h2, p);
  var x = pkMod_(r * r - h3 - C.T * v, p); return [x, pkMod_(r * (v - x) - s1 * h3, p), pkMod_(h * P[2] * Q[2], p)];
}
function pkOnCurve_(x, y) { var C = pkCurve_(), p = C.p; return x < p && y < p && pkMod_(y * y - (x * x * x - C.R * x + C.b), p) === C.O; }
/* DER signature -> [r, s]; strict, null when the shape is wrong */
function pkDer_(b) {
  b = b.map(function (x) { return x & 0xff; }); if (b.length < 8 || b.length > 72 || b[0] !== 0x30 || b[1] !== b.length - 2 || b[2] !== 2) return null;
  var l = b[3]; if (!l || 4 + l + 2 > b.length || b[4 + l] !== 2) return null; var m = b[5 + l]; if (!m || 6 + l + m !== b.length) return null;
  return [BigInt('0x' + pkHex_(b.slice(4, 4 + l))), BigInt('0x' + pkHex_(b.slice(6 + l)))];
}
function pkVerify_(pub, hash, sig) {
  var C = pkCurve_(), d = pkDer_(sig); if (!d || pub.length !== 64) return false; var r = d[0], s = d[1];
  if (r < C.I || r >= C.n || s < C.I || s >= C.n) return false;
  var x = BigInt('0x' + pkHex_(pub.slice(0, 32))), y = BigInt('0x' + pkHex_(pub.slice(32))); if (!pkOnCurve_(x, y)) return false;
  var w = pkInv_(s, C.n), a = pkMod_(BigInt('0x' + pkHex_(hash)) * w, C.n).toString(2), b = pkMod_(r * w, C.n).toString(2), L = Math.max(a.length, b.length);
  while (a.length < L) a = '0' + a; while (b.length < L) b = '0' + b;
  var G0 = [C.gx, C.gy, C.I], Q = [x, y, C.I], S = pkAdd_(G0, Q), P = [C.I, C.I, C.O];
  for (var i = 0; i < L; i++) { P = pkDbl_(P); var t = a[i] === '1' ? (b[i] === '1' ? S : G0) : (b[i] === '1' ? Q : null); if (t) P = pkAdd_(P, t); }
  if (P[2] === C.O) return false; var zi = pkInv_(P[2], C.p); return pkMod_(pkMod_(P[0] * zi * zi, C.p), C.n) === r;
}

/* ---- challenge: used once, lives 10 minutes ---- */
function pkNewChal_(val) { var c = Utilities.base64EncodeWebSafe(pkSha_(Utilities.newBlob(Utilities.getUuid() + Utilities.getUuid() + Date.now()).getBytes())).replace(/=+$/, ''); CacheService.getScriptCache().put('PKC_' + c, val, 600); return c; }
function pkClient_(cd, type, val) {
  var o = null; try { o = JSON.parse(Utilities.newBlob(pkB64_(cd)).getDataAsString()); } catch (e) { }
  var bad = 'Face / Fingerprint login na thayu. Fari try karo.'; must_(o && o.type === type && o.origin === PK_ORIGIN && !o.crossOrigin, bad);
  var c = CacheService.getScriptCache(), k = 'PKC_' + String(o.challenge || '').replace(/[^A-Za-z0-9_\-]/g, '').slice(0, 60), v = c.get(k); c.remove(k);
  must_(v === val, 'Vadhare vaar thai gai. Fari dabavo.');
}

/* logged-in user turns it on for the phone in hand */
function Pk_start_(ctx, p) { return { ch: pkNewChal_('R_' + ctx.uid), uid: ctx.uid, name: ctx.name, rp: PK_RPID }; }
function Pk_add_(ctx, p) {
  pkClient_(p.cd, 'webauthn.create', 'R_' + ctx.uid);
  var id = String(p.id || '').replace(/[^A-Za-z0-9_\-]/g, ''), pub = pkB64_(p.pub); must_(id.length >= 16 && id.length <= 400, 'Aa phone ma chalu na thayu.');
  must_(pub.length === 64 && pkOnCurve_(BigInt('0x' + pkHex_(pub.slice(0, 32))), BigInt('0x' + pkHex_(pub.slice(32)))), 'Aa phone ma chalu na thayu.');
  var k = pkKey_(id), old = pkGet_(k); must_(!old || old.u === ctx.uid, 'Aa phone bija user sathe jodayelo chhe.');
  var mine = pkAll_(ctx.uid); must_(old || mine.length < 6, 'Ek user na 6 phone / PC sudhi j. Juna kadhi nakho.');
  props_().setProperty(k, JSON.stringify({ u: ctx.uid, c: id, p: String(p.pub), n: str_(p.dev).replace(/[<>"]/g, '').slice(0, 40), at: now_(), last: '' }));
  auditNow_(ctx, 'FACE_LOGIN_ON', 'USER', ctx.uid, str_(p.dev).slice(0, 40)); return { ok: true };
}
function pkAll_(uid) { var a = props_().getProperties(), o = []; Object.keys(a).forEach(function (k) { if (!/^PK_[0-9a-f]{40}$/.test(k)) return; var v = null; try { v = JSON.parse(a[k]); } catch (e) { } if (v && v.u === uid) o.push({ k: k, n: v.n, at: v.at, last: v.last }); }); return o; }
function Pk_list_(ctx, p) { return pkAll_(ctx.role === 'ADMIN' && p.uid ? str_(p.uid) : ctx.uid); }
function Pk_del_(ctx, p) {
  var uid = ctx.role === 'ADMIN' && p.uid ? str_(p.uid) : ctx.uid, n = 0;
  pkAll_(uid).forEach(function (x) { if (!p.k || p.k === x.k) { props_().deleteProperty(x.k); n++; } });
  auditNow_(ctx, 'FACE_LOGIN_OFF', 'USER', uid, n + ' phone'); return { n: n };
}

/* login page (no session yet) */
function Pk_chal_(ctx, p) { must_(rlOk_('RLPC', 120, 60), '1 minute ruki ne try karo.'); return { ch: pkNewChal_('L') }; }
function Pk_login_(ctx, p) {
  must_(rlOk_('RLG', +prop_('RL_GLOBAL') || 60, 60), 'Bahu vadhare login try thai che. 1 minute ruki ne try karo.');
  var bad = 'Face / Fingerprint login na thayu. PIN thi login karo.', v = pkGet_(pkKey_(p.id)); must_(v, 'Aa phone no Face / Fingerprint login band chhe. PIN thi login karo.');
  pkClient_(p.cd, 'webauthn.get', 'L');
  var ad = pkB64_(p.ad), f = ad[32] & 0xff; must_(ad.length >= 37 && pkHex_(ad.slice(0, 32)) === pkHex_(pkSha_(Utilities.newBlob(PK_RPID).getBytes())), bad);
  must_((f & 1) && (f & 4), bad);   // a person was there AND the phone checked the face / finger / phone lock
  must_(pkVerify_(pkB64_(v.p), pkSha_(ad.concat(pkSha_(pkB64_(p.cd)))), pkB64_(p.sig)), bad);
  var u = idx_('USERS', 'UserID')[v.u]; must_(u && u.Active === 'YES', bad);
  must_(inHours_({ uid: u.UserID, role: u.Role }), offMsg_(u.UserID));
  u.LastLogin = now_(); v.last = now_(); try { props_().setProperty(pkKey_(p.id), JSON.stringify(v)); } catch (e) { }
  loginWrite_(3000, function () { save_('USERS', u); audit_({ uid: u.UserID, name: u.Name }, 'LOGIN', 'USER', u.UserID, 'Face / Fingerprint'); });
  var tok = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  CacheService.getScriptCache().put('S_' + tok, JSON.stringify({ uid: u.UserID }), SESSION_SEC);
  return { token: tok, user: { id: u.UserID, name: u.Name, role: u.Role, loginId: u.LoginID } };
}

// ---------- Office time + weekly off per user (Script Property USER_HOURS; Admin is never limited). Days: 1 = Monday ... 7 = Sunday ----------
function hours_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('USER_HOURS') || '{}'); } catch (e) { return {}; } }
function offDays_(h) { return h && h.d ? h.d : [7]; }   // owner, 2 Jan 2027: Sunday is off for all staff unless changed
function isOffDay_(h) { return offDays_(h).indexOf(+Utilities.formatDate(new Date(), 'Asia/Kolkata', 'u')) >= 0; }
function inHours_(u) {
  if (!u || u.role === 'ADMIN') return true;
  var h = hours_()[u.uid] || {};
  if (h.x && h.x > Date.now()) return true;
  if (isOffDay_(h)) return false;
  if (!h.s || !h.e) return true;
  var n = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'HH:mm');
  return h.s <= h.e ? (n >= h.s && n <= h.e) : (n >= h.s || n <= h.e);
}
function offMsg_(uid) { return isOffDay_(hours_()[uid]) ? 'Aaje raja chhe, etle login band chhe. Jaruri hoy to owner ne kaho.' : 'Office time bahar login band chhe. Jaruri hoy to owner ne kaho.'; }
function Hours_get_(ctx, p) { var h = hours_(), o = {}; Object.keys(h).forEach(function (k) { o[k] = { s: h[k].s || '', e: h[k].e || '', d: offDays_(h[k]), xLeft: h[k].x && h[k].x > Date.now() ? Math.ceil((h[k].x - Date.now()) / 60000) : 0 }; }); return o; }
function Hours_save_(ctx, p) {
  var uid = str_(p.uid); must_(uid, 'User missing.');
  var h = hours_(), c = h[uid] || {};
  if (p.start !== undefined) { c.s = /^\d\d:\d\d$/.test(String(p.start)) ? p.start : ''; c.e = /^\d\d:\d\d$/.test(String(p.end)) ? p.end : ''; }
  if (Array.isArray(p.off)) c.d = p.off.map(Number).filter(function (x, i, a) { return x >= 1 && x <= 7 && Math.floor(x) === x && a.indexOf(x) === i; });
  if (p.extraMinutes) c.x = Date.now() + Math.min(480, Math.max(1, +p.extraMinutes)) * 60000;
  if (p.clearExtra) c.x = 0;
  h[uid] = c; PropertiesService.getScriptProperties().setProperty('USER_HOURS', JSON.stringify(h));
  return { ok: true };
}
