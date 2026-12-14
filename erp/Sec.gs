
/* ---------- Login security: Google Authenticator (TOTP) + throttling + optional reCAPTCHA ---------- */
var B32_ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32enc_(bytes) {
  var bits = '', out = '', i;
  for (i = 0; i < bytes.length; i++) bits += ('00000000' + (bytes[i] & 255).toString(2)).slice(-8);
  for (i = 0; i < bits.length; i += 5) out += B32_.charAt(parseInt((bits.substr(i, 5) + '0000').slice(0, 5), 2));
  return out;
}
function b32dec_(s) {
  var bits = '', out = [], i;
  s = String(s).toUpperCase().replace(/[^A-Z2-7]/g, '');
  for (i = 0; i < s.length; i++) bits += ('00000' + B32_.indexOf(s.charAt(i)).toString(2)).slice(-5);
  for (i = 0; i + 8 <= bits.length; i += 8) { var b = parseInt(bits.substr(i, 8), 2); out.push(b > 127 ? b - 256 : b); }
  return out;
}
function totpCode_(secret, counter) {
  var msg = [0, 0, 0, 0, (counter >>> 24) & 255, (counter >>> 16) & 255, (counter >>> 8) & 255, counter & 255].map(function (b) { return b > 127 ? b - 256 : b; });
  var h = Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_1, msg, b32dec_(secret));
  var o = h[19] & 15;
  var bin = ((h[o] & 0x7f) << 24) | ((h[o + 1] & 255) << 16) | ((h[o + 2] & 255) << 8) | (h[o + 3] & 255);
  return ('000000' + (bin % 1000000)).slice(-6);
}
/* returns the matched time-step (>0) or 0; accepts +-1 step (30 s) for phone clock drift */
function totpCheck_(secret, code) {
  code = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) return 0;
  var c = Math.floor(Date.now() / 30000);
  for (var d = -2; d <= 2; d++) if (totpCode_(secret, c + d) === code) return c + d;
  return 0;
}
function totpNewSecret_() {
  var v = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''), b = [];
  for (var i = 0; i < 10; i++) b.push(parseInt(v.substr(i * 2, 2), 16) & 255);
  return b32enc_(b);                                                  // 10 random bytes = 16 letters
}
function twoFaOn_() { return prop_('TWOFA_OFF') !== '1'; }          // kill switch: Script property TWOFA_OFF = 1 turns 2FA off
function tSecrets_() { try { return JSON.parse(prop_('TOTP') || '{}'); } catch (e) { return {}; } }
function tPend_() { try { return JSON.parse(prop_('TOTP_PEND') || '{}'); } catch (e) { return {}; } }
function tSave_(m) { props_().setProperty('TOTP', JSON.stringify(m)); }
/* simple counter in the script cache: returns true while under the limit */
function rlOk_(key, max, sec) {
  var c = CacheService.getScriptCache(), n = +(c.get(key) || 0) + 1;
  c.put(key, String(n), sec);
  return n <= max;
}
function devKey_(p) { var d = String(p.dev || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 40); return d; }
function Sec_cfg_(ctx, p) { return { cap: prop_('RECAPTCHA_SITE') || '' }; }
function capOk_(token) {
  var sec = prop_('RECAPTCHA_SECRET'); if (!sec) return true;       // captcha is off until both keys are set
  if (!token) return false;
  try {
    var r = UrlFetchApp.fetch('https://www.google.com/recaptcha/api/siteverify', { method: 'post', payload: { secret: sec, response: String(token) }, muteHttpExceptions: true });
    return !!JSON.parse(r.getContentText()).success;
  } catch (e) { return true; }                                       // if Google cannot be reached, do not lock the shop out
}
function Sec_reset2fa_(ctx, p) {                                      // ADMIN: forget a user's authenticator (they set it up again at next login)
  var uid = str_(p.uid); must_(uid, 'User select karo.');
  var m = tSecrets_(); delete m[uid]; tSave_(m);
  audit_(ctx, '2FA_RESET', 'USER', uid, '');
  return { ok: true };
}
function Sec_status_(ctx, p) { var m = tSecrets_(); var o = {}; Object.keys(m).forEach(function (k) { o[k] = 1; }); return { on: twoFaOn_(), users: o }; }
