/* GST of a Sales bill. "GST 18" in the order note = GST bill (price + 18%). Same maths as the printed invoice. */
const discOf = nt => +((String(nt || '').match(/Disc\s+([\d.]+)/i) || [])[1] || 0);
/* 1 = GST bill, 0 = without GST, null = not written on this bill (entry had no payment / bill type) */
export const gstOf = nt => /GST\s*18/i.test(String(nt || '')) ? 1 : /Pay:/i.test(String(nt || '')) ? 0 : null;
export function gstCalc(total, nt, g) {
  const t = Math.max(0, (+total || 0) - discOf(nt)), x = g ? Math.round(t * 0.09 * 100) / 100 : 0;
  return { sub: t, disc: discOf(nt), half: x, grand: Math.round(t + 2 * x) };
}
