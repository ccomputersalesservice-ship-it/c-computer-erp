/* owner's rule (31 Dec 2026): sale price = purchase cost + profit slab. Prices can always be changed by hand in the form. */
export const profitFor = c => c <= 2000 ? 200 : c <= 5000 ? 300 : c <= 10000 ? 500 : 1500;
export const slabPrice = c => Math.round(c + profitFor(c));
export const SLAB_TXT = 'kharidi + profit (₹2000 sudhi +200, ₹5000 sudhi +300, ₹10000 sudhi +500, tena upar +1500)';
