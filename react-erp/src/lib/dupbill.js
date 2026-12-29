/* Is this vendor invoice already entered? (same vendor + bill number, ignoring spaces/symbols/case) */
import { api } from './core.js';
const nz = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export async function findDupBill(vendor, billNo) {
  const b = nz(billNo); if (b.length < 3) return null;
  try {
    const r = await api('pur.list', { q: String(billNo).trim(), page: 1, size: 20 }, { loader: false, fresh: true });
    /* 29 Dec: same bill number from ANOTHER vendor is not a duplicate; deleted bills don't count */
    const v = nz(vendor), sameV = x => { const w = nz(x.vendor); return !v || !w || w.includes(v) || v.includes(w) || w.slice(0, 5) === v.slice(0, 5); };
    const hit = (r.rows || []).find(x => nz(x.billNo) === b && !/deleted|cancel/i.test(x.status || '') && sameV(x));
    if (hit) return { id: hit.purchaseId, vendor: hit.vendor, date: hit.date, status: hit.status };
  } catch (e) { }
  return null;
}
export const dupText = d => `⚠ Aa invoice already entry thai gayo chhe: ${d.id} · ${d.vendor || ''}${d.date ? ' · ' + d.date : ''}. Pharithi entry na karo (double stock thai jase).`;
