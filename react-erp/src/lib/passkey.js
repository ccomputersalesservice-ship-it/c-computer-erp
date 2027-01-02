/* Face ID / fingerprint login (owner, 2 Jan 2027). The face / finger never leaves the phone; the ERP gets only a signed "yes" from the phone.
   ccPk on this device = [{ id: credential id, uid, name }] : only tells which button to show, it cannot log in by itself. */
import { api, remote, store } from './core.js';
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const raw = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform || ''));
export const pkWord = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) ? 'Face ID' : isPhone() ? 'Fingerprint / Face' : 'Windows Hello';
export async function pkCan() { try { return !!(window.PublicKeyCredential && navigator.credentials && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; } }
export function pkMine() { try { const a = JSON.parse(store.lget('ccPk') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
const keep = a => store.lset('ccPk', JSON.stringify(a));
export const pkForget = uid => keep(pkMine().filter(x => x.uid !== uid));
const device = () => { const u = navigator.userAgent; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android ' + ((u.match(/Android [\d.]+; ([^;)]+)/) || [])[1] || '') : /Windows/.test(u) ? 'Windows PC' : 'Device'; };
const why = e => e && (e.name === 'NotAllowedError' || e.name === 'AbortError') ? Object.assign(new Error('Cancel thayu ke vaar lagi. Fari dabavo.'), { quiet: 1 }) : e && e.name === 'InvalidStateError' ? new Error('Aa phone ma pehla thi chalu chhe.') : e;

/* turn on: s = answer of pk.start, taken before the click so the phone shows its window at once */
export const pkStart = () => api('pk.start', {}, { loader: false });
export async function pkAdd(s) {
  let c; try {
    c = await navigator.credentials.create({ publicKey: { challenge: raw(s.ch), rp: { id: s.rp, name: 'C COMPUTER ERP' }, user: { id: new TextEncoder().encode(s.uid), name: s.name, displayName: s.name }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' }, attestation: 'none', timeout: 120000 } });
  } catch (e) { throw why(e); }
  const r = c.response, spki = r.getPublicKey && r.getPublicKey(); if (!spki || r.getPublicKeyAlgorithm() !== -7) throw new Error('Aa phone / browser ma nathi chaltu. Phone update karo.');
  await api('pk.add', { id: b64(c.rawId), cd: b64(r.clientDataJSON), pub: b64(new Uint8Array(spki).slice(-64)), dev: device() }, { loader: true });
  keep(pkMine().filter(x => x.uid !== s.uid).concat([{ id: b64(c.rawId), uid: s.uid, name: s.name }]));
}
/* login page */
let ch = null, chAt = 0;
export async function pkChal() { if (ch && Date.now() - chAt < 8 * 60000) return ch; const r = await remote.run(null, 'pk.chal', {}); if (!r || !r.ok) throw new Error((r && r.error) || 'Net nathi chaltu.'); ch = r.data.ch; chAt = Date.now(); return ch; }
export async function pkLogin() {
  const c0 = await pkChal(); let c; ch = null;
  try { c = await navigator.credentials.get({ publicKey: { challenge: raw(c0), allowCredentials: pkMine().map(x => ({ type: 'public-key', id: raw(x.id), transports: ['internal'] })), userVerification: 'required', timeout: 120000 } }); } catch (e) { pkChal().catch(() => { }); throw why(e); }
  const r = c.response, id = b64(c.rawId); return { id, send: () => remote.run(null, 'pk.login', { id, cd: b64(r.clientDataJSON), ad: b64(r.authenticatorData), sig: b64(r.signature) }) };
}
export const pkDrop = id => keep(pkMine().filter(x => x.id !== id));
