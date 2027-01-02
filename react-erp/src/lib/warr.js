/* Warranty of a bill line (owner, 2 Jan 2027). It is kept in front of the line's note: "Warranty: 1 Yr · Windows install" */
export const WARR = ['7 Days', '1 Month', '3 Month', '6 Month', '1 Yr', '2 Yr', '3 Yr', '5 Yr', 'No'];
export function splitNote(n) { const m = String(n || '').match(/^Warranty:\s*([^·]{1,20}?)\s*(?:·\s*([\s\S]*))?$/); return m ? { w: m[1], t: (m[2] || '').trim() } : { w: '', t: String(n || '') }; }
export const joinNote = (w, t) => (w ? 'Warranty: ' + w : '') + (w && String(t || '').trim() ? ' · ' : '') + String(t || '').trim();
/* warranty already written in the product name: "... (2YR)", "HHM 2 YEAR" */
export function nameWarr(name) { const m = String(name || '').match(/(?:^|[^\d.])(\d{1,2})\s*-?\s*(?:yrs?|years?)\b/i); return m && +m[1] > 0 && +m[1] <= 10 ? +m[1] + ' Yr' : ''; }
const K = 'ccWarr';
export function lastWarr(pid) { try { return JSON.parse(localStorage.getItem(K) || '{}')[pid] || ''; } catch (e) { return ''; } }
export function keepWarr(pid, w) { try { const m = JSON.parse(localStorage.getItem(K) || '{}'); if (w) m[pid] = w; else delete m[pid]; localStorage.setItem(K, JSON.stringify(m)); } catch (e) { } }
