/* Product matching helpers for bills (purchase now, sales later). Pure functions, no server calls.
   Rule: a model code (letters+digits like B760M, 14700F, 5G) must match; words only help. Nothing here saves anything. */
const UNIT = /^\d+(GB|TB|MB|W|MM|M|MTR|TH|ND|RD|ST|PCS|NOS|INCH|IN|V|A|HZ|MHZ|GHZ)$/;
const STOP = new Set(['THE', 'AND', 'FOR', 'WITH', 'PCS', 'NOS', 'NO', 'PC', 'NEW', 'OF', 'TO', 'IN', 'BOX', 'PACK', 'PIECE', 'QTY']);
export const nz = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const toks = s => String(s || '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
export function modelCodes(s) { return toks(s).filter(t => /\d/.test(t) && /[A-Z]/.test(t) && !UNIT.test(t)); }
export function words(s) { return toks(s).filter(t => t.length > 1 && !STOP.has(t) && !/^\d+$/.test(t)); }
const pText = p => [p.Name || p.name, p.Model || p.model, p.Brand || p.brand].filter(Boolean).join(' ');
/** how close a bill line is to a product: { score, codesAll, codesHit, wordsHit } */
export function score(desc, p) {
  const have = toks(pText(p)), hs = new Set(have), hj = have.join('');
  const mc = modelCodes(desc), ws = words(desc);
  const inP = t => hs.has(t) || (t.length >= 4 && hj.includes(t));
  const codesHit = mc.filter(inP).length, wordsHit = ws.filter(inP).length;
  const pc = modelCodes(pText(p)).filter(t => !mc.some(m => m === t || m.includes(t) || t.includes(m)));   // product has a model code the bill does not
  let sc = codesHit * 3 + wordsHit - (mc.length && !codesHit ? 3 : 0) - (pc.length && mc.length ? 1 : 0);
  return { score: sc, codesAll: mc.length > 0 && codesHit === mc.length, codesHit, wordsHit, codes: mc.length };
}
/** best first; 'sure' = all model codes match and it clearly beats the next one */
export function rank(desc, list) {
  const out = (list || []).map(p => ({ p, ...score(desc, p) })).sort((a, b) => b.score - a.score);
  out.forEach((x, i) => { x.near = x.score >= 2 && (x.codesHit > 0 || x.codes === 0) && i < 3; });
  if (out[0]) out[0].sure = out[0].codesAll && out[0].wordsHit >= 1 && (!out[1] || out[1].score < out[0].score);
  return out;
}
/** products that look like the same thing (same model codes, or same words when no code) - for the owner to look at, never merged by itself */
export function dupGroups(list) {
  const g = {};
  (list || []).forEach(p => {
    if (String(p.Active || p.active || 'YES').toUpperCase() === 'NO') return;
    const t = pText(p), mc = modelCodes(t).sort();
    const key = mc.length ? 'M|' + mc.join(' ') : 'W|' + words(t).sort().join(' ');
    if (key.length < 5) return;
    (g[key] = g[key] || []).push(p);
  });
  return Object.keys(g).filter(k => g[k].length > 1).map(k => ({ key: k, items: g[k] })).sort((a, b) => b.items.length - a.items.length);
}
