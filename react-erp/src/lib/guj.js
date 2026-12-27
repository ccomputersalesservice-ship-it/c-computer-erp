/* Gujarati script -> Roman (English letters). Approximate, rule based. Used so saved text and search are in English. */
const V = { 'અ': 'a', 'આ': 'a', 'ઇ': 'i', 'ઈ': 'i', 'ઉ': 'u', 'ઊ': 'u', 'ઋ': 'ru', 'એ': 'e', 'ઐ': 'ai', 'ઓ': 'o', 'ઔ': 'au', 'ઍ': 'e', 'ઑ': 'o' };
const M = { 'ા': 'a', 'િ': 'i', 'ી': 'i', 'ુ': 'u', 'ૂ': 'u', 'ૃ': 'ru', 'ે': 'e', 'ૈ': 'ai', 'ો': 'o', 'ૌ': 'au', 'ૅ': 'e', 'ૉ': 'o' };
const C = { 'ક': 'k', 'ખ': 'kh', 'ગ': 'g', 'ઘ': 'gh', 'ઙ': 'n', 'ચ': 'ch', 'છ': 'chh', 'જ': 'j', 'ઝ': 'jh', 'ઞ': 'n', 'ટ': 't', 'ઠ': 'th', 'ડ': 'd', 'ઢ': 'dh', 'ણ': 'n', 'ત': 't', 'થ': 'th', 'દ': 'd', 'ધ': 'dh', 'ન': 'n', 'પ': 'p', 'ફ': 'f', 'બ': 'b', 'ભ': 'bh', 'મ': 'm', 'ય': 'y', 'ર': 'r', 'લ': 'l', 'ળ': 'l', 'વ': 'v', 'શ': 'sh', 'ષ': 'sh', 'સ': 's', 'હ': 'h' };
const D = { '૦': '0', '૧': '1', '૨': '2', '૩': '3', '૪': '4', '૫': '5', '૬': '6', '૭': '7', '૮': '8', '૯': '9' };
const RX = /[\u0A80-\u0AFF]/;
export const hasGuj = s => typeof s === 'string' && RX.test(s);
const DICT = { 'લેપટોપ': 'laptop', 'મધરબોર્ડ': 'motherboard', 'કોમ્પ્યુટર': 'computer', 'કમ્પ્યુટર': 'computer', 'સિરિયલ': 'serial', 'નંબર': 'number', 'પ્રોસેસર': 'processor', 'મોનિટર': 'monitor', 'કીબોર્ડ': 'keyboard', 'માઉસ': 'mouse', 'ચાર્જર': 'charger', 'પેમેન્ટ': 'payment', 'બિલ': 'bill', 'સ્ટોક': 'stock', 'પ્રિન્ટર': 'printer', 'રેમ': 'RAM', 'એસએસડી': 'SSD', 'હાર્ડડિસ્ક': 'harddisk', 'બેટરી': 'battery', 'સર્વિસ': 'service', 'ગ્રાહક': 'customer', 'કસ્ટમર': 'customer', 'ઓર્ડર': 'order', 'પરચેસ': 'purchase', 'સેલ': 'sale', 'વોરંટી': 'warranty', 'ગેરંટી': 'guarantee', 'કેબલ': 'cable', 'રાઉટર': 'router', 'કેમેરા': 'camera', 'ફેન': 'fan', 'ડિસ્પ્લે': 'display', 'સ્ક્રીન': 'screen', 'પેનડ્રાઈવ': 'pendrive', 'સીપીયુ': 'CPU' };
function word(w) {
  if (DICT[w]) return DICT[w];
  /* build syllables: [consonant-roman, vowel-roman|null(inherent)] */
  const ch = [...w], out = []; let i = 0;
  while (i < ch.length) {
    const c = ch[i];
    if (V[c]) { out.push({ v: V[c], full: 1 }); i++; if (ch[i] === 'ં' || ch[i] === 'ઁ') { out[out.length - 1].v += 'n'; i++; } continue; }
    if (C[c]) {
      let cons = C[c]; i++; let vow = 'a', inh = true;
      while (ch[i] === '્' && C[ch[i + 1]]) { cons += C[ch[i + 1]]; i += 2; }
      if (ch[i] === '્') { vow = ''; inh = false; i++; }
      else if (M[ch[i]]) { vow = M[ch[i]]; inh = false; i++; }
      let nas = ''; if (ch[i] === 'ં' || ch[i] === 'ઁ') { nas = /[પફબભમ]/.test(ch[i + 1] || '') ? 'm' : 'n'; i++; } else if (ch[i] === 'ઃ') { nas = 'h'; i++; }
      out.push({ c: cons, v: vow + nas, inh }); continue;
    }
    if (D[c]) { out.push({ raw: D[c] }); i++; continue; }
    if (c === '઼' || c === '્' || c === 'ં') { i++; continue; }
    out.push({ raw: c }); i++;
  }
  /* drop inherent 'a' at word end, and mid-word when it sits between vowel-bearing syllables */
  for (let k = out.length - 1; k >= 0; k--) {
    const s = out[k]; if (!s.inh) continue;
    if (k === out.length - 1) { s.v = ''; continue; }
    if (k > 0 && out[k - 1].c !== undefined && out[k - 1].inh === false && k < out.length - 1 && out[k + 1].c !== undefined && out[k + 1].inh !== false) { /* keep: avoid long clusters */ }
    const prev = out[k - 1], next = out[k + 1];
    if (prev && !prev.raw && prev.v !== '' && next && next.c !== undefined && next.v !== '' && k >= 2) s.v = '';
  }
  return out.map(s => s.raw !== undefined ? s.raw : (s.full ? s.v : (s.c + s.v))).join('');
}
export function gujToRoman(t) {
  if (!hasGuj(t)) return t;
  return String(t).replace(/[\u0A80-\u0AFF]+/g, w => word(w));
}
export function gujDeep(x) {
  if (typeof x === 'string') return hasGuj(x) ? gujToRoman(x) : x;
  if (Array.isArray(x)) { let ch = false; const r = x.map(v => { const n = gujDeep(v); if (n !== v) ch = true; return n; }); return ch ? r : x; }
  if (x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype) { let ch = false; const r = {}; for (const k in x) { const n = gujDeep(x[k]); if (n !== x[k]) ch = true; r[k] = n; } return ch ? r : x; }
  return x;
}
