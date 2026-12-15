/* Ledger Reconciliation engine: reading ledger rows and comparing two ledgers.
   Pure functions, no network. Everything runs in the user's own browser. */

const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
export const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const r2 = n => Math.round((+n || 0) * 100) / 100;

/* any date text -> 'yyyy-mm-dd' or '' */
export function toDate(v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 86400000)); return d.toISOString().slice(0, 10); }
  if (v instanceof Date && !isNaN(v)) return new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return fmt(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/);
  if (m) return fmt(yr(m[3]), +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[-\s/.]?([A-Za-z]{3})[A-Za-z]*[-\s/.,]*(\d{2,4})\b/);
  if (m && MON[m[2].toUpperCase()]) return fmt(yr(m[3]), MON[m[2].toUpperCase()], +m[1]);
  return '';
}
const yr = y => { y = +y; return y < 100 ? 2000 + y : y; };
function fmt(y, mo, d) { if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y > 1990 && y < 2100)) return ''; return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }

/* '1,23,456.50 Dr' -> { v: 123456.5, side: 'Dr' } ; returns null if not a money value */
export function money(t) {
  const s = String(t === null || t === undefined ? '' : t).trim();
  if (typeof t === 'number') return { v: t, side: '' };
  const m = s.match(/^\(?-?₹?\s*([\d,]+(?:\.\d{1,2})?)\)?\s*(Dr|Cr|DR|CR|dr|cr)?\.?$/);
  if (!m) return null;
  const v = parseFloat(m[1].replace(/,/g, '')); if (!isFinite(v)) return null;
  return { v: /^\(|^-/.test(s) ? -v : v, side: m[2] ? (m[2][0].toUpperCase() === 'D' ? 'Dr' : 'Cr') : '' };
}
const signedBal = b => !b ? null : (b.side === 'Cr' ? -Math.abs(b.v) : b.v);

let SEQ = 0;
const mkRow = o => ({ id: 'L' + (++SEQ), date: '', vno: '', inv: '', part: '', dr: 0, cr: 0, bal: null, flag: '', ...o });

/* ---------- Excel / sheet rows (array of arrays) ---------- */
export function fromGrid(aoa) {
  const out = { rows: [], opening: null, closing: null, note: '' };
  let hi = -1, col = {};
  for (let i = 0; i < Math.min(aoa.length, 40); i++) {
    const r = aoa[i].map(c => String(c).trim()), c = {};
    r.forEach((t, j) => {
      if (c.date === undefined && /^(date|dt|tran\.?\s*date|vch\.?\s*date|bill\s*date)$/i.test(t)) c.date = j;
      else if (c.vno === undefined && /(vch|voucher|v\.?\s*no|doc\.?\s*no|entry\s*no)/i.test(t)) c.vno = j;
      else if (c.inv === undefined && /(inv|bill\s*no|ref)/i.test(t)) c.inv = j;
      else if (c.part === undefined && /(particular|narration|description|account|details)/i.test(t)) c.part = j;
      else if (c.dr === undefined && /^(debit|dr\.?|debit\s*amt|debit\s*\(?.?\)?|withdrawal)/i.test(t)) c.dr = j;
      else if (c.cr === undefined && /^(credit|cr\.?|credit\s*amt|credit\s*\(?.?\)?|deposit)/i.test(t)) c.cr = j;
      else if (c.bal === undefined && /^(balance|bal\.?|closing|running)/i.test(t)) c.bal = j;
    });
    if (c.date !== undefined && (c.dr !== undefined || c.cr !== undefined)) { hi = i; col = c; break; }
  }
  if (hi < 0) { out.note = 'Excel ma "Date" ane "Debit/Credit" vala heading na malya. Neeche hath thi entry sudharo.'; return linesToRows(aoa.map(r => r.join('  ')), out); }
  for (let i = hi + 1; i < aoa.length; i++) {
    const r = aoa[i], txt = r.join(' ');
    const g = k => col[k] === undefined ? '' : r[col[k]];
    const dr = money(g('dr')), cr = money(g('cr')), b = money(g('bal'));
    if (/opening/i.test(txt)) { const a = (dr && dr.v) || -((cr && cr.v) || 0) || signedBal(b); if (a) out.opening = a; continue; }
    if (/closing/i.test(txt)) { const a = signedBal(b) ?? ((dr && dr.v) || -((cr && cr.v) || 0)); if (a) out.closing = a; continue; }
    const d = toDate(g('date'));
    if (!d || (!(dr && dr.v) && !(cr && cr.v))) continue;
    out.rows.push(mkRow({ date: d, vno: String(g('vno')).trim(), inv: String(g('inv')).trim(), part: String(g('part')).trim(), dr: r2(dr ? Math.abs(dr.v) : 0), cr: r2(cr ? Math.abs(cr.v) : 0), bal: signedBal(b) }));
  }
  return out;
}

/* ---------- PDF text lines ---------- */
export function linesToRows(lines, out) {
  out = out || { rows: [], opening: null, closing: null, note: '' };
  let prev = out.opening;
  lines.forEach(line => {
    const s = String(line).replace(/\s+/g, ' ').trim(); if (!s) return;
    const toks = s.split(' ');
    const amts = [];
    toks.forEach((t, i) => { const nx = toks[i + 1] || ''; const m = money(/^(dr|cr)\.?$/i.test(nx) ? t + ' ' + nx : t); if (m && /[.,]|^\d{3,}/.test(t) && !/^\d{4}$/.test(t)) amts.push({ i, ...m }); });
    if (/opening/i.test(s)) { const a = amts[amts.length - 1]; if (a) { out.opening = signedBal(a) ?? a.v; prev = out.opening; } return; }
    if (/closing/i.test(s)) { const a = amts[amts.length - 1]; if (a) out.closing = signedBal(a) ?? a.v; return; }
    const d = toDate(s); if (!d || !amts.length) return;
    let rest = /^\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2,4}\b/.test(s) ? s.replace(/^\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2,4}/, '') : s.replace(/^\S+/, '');
    amts.forEach(a => { rest = rest.replace(toks[a.i], ' '); });
    rest = rest.replace(/\b(Dr|Cr)\.?\b/g, ' ').replace(/\s+/g, ' ').trim();
    const ref = (rest.match(/\b[A-Z]{0,6}[-/]?\d{2,}[A-Z0-9/-]*\b/i) || [''])[0];
    const part = rest.replace(ref, '').replace(/\s+/g, ' ').trim();
    let dr = 0, cr = 0, bal = null, flag = '';
    if (amts.length >= 2) {
      const b = amts[amts.length - 1]; bal = signedBal(b) ?? b.v;
      const amt = Math.abs(amts[amts.length - 2].v);
      if (amts.length >= 3) { dr = Math.abs(amts[amts.length - 3].v); cr = amt; if (dr && cr) flag = 'Dr/Cr check karo'; }
      else if (prev !== null && Math.abs(prev + amt - bal) < 1) dr = amt;
      else if (prev !== null && Math.abs(prev - amt - bal) < 1) cr = amt;
      else { dr = amt; flag = 'Debit ke Credit? check karo'; }
    } else { dr = Math.abs(amts[0].v); flag = 'Debit ke Credit? check karo'; }
    if (bal !== null) prev = bal;
    out.rows.push(mkRow({ date: d, vno: ref, inv: '', part, dr: r2(dr), cr: r2(cr), bal, flag }));
  });
  if (!out.rows.length && !out.note) out.note = 'Aa file mathi entry na vanchai. Scan karelo PDF hoy to Excel export vapro.';
  return out;
}

/* ---------- compare ---------- */
const days = (a, b) => Math.abs((new Date(a) - new Date(b)) / 86400000);
const refOf = r => norm(r.inv) || norm(r.vno);
export const ourAmt = r => r2(r.dr - r.cr);
export const partyAmt = (r, mirror) => r2(mirror ? r.cr - r.dr : r.dr - r.cr);

export function compare(our, party, opt) {
  const o = { mirror: true, amtTol: 1, dayTol: 7, manual: [], ...(opt || {}) };
  const used = new Set(), pairs = [];
  const pa = r => partyAmt(r, o.mirror);
  const dupKey = (r, a) => refOf(r) + '|' + Math.abs(a);
  const dups = { our: new Set(), party: new Set() };
  [[our, ourAmt, 'our'], [party, pa, 'party']].forEach(([L, f, k]) => { const c = {}; L.forEach(r => { if (!refOf(r)) return; const key = dupKey(r, f(r)); (c[key] = c[key] || []).push(r.id); }); Object.values(c).forEach(ids => { if (ids.length > 1) ids.forEach(i => dups[k].add(i)); }); });
  const byId = {}; our.concat(party).forEach(r => { byId[r.id] = r; });
  const ourLeft = our.filter(r => true);
  const take = (orow, prow, status, why) => { used.add(orow.id); used.add(prow.id); pairs.push({ our: orow, party: prow, status, why, dAmt: r2(ourAmt(orow) - pa(prow)), dDays: orow.date && prow.date ? days(orow.date, prow.date) : 0 }); };
  // 0. manual matches chosen by the owner
  (o.manual || []).forEach(([a, b]) => { if (byId[a] && byId[b] && !used.has(a) && !used.has(b)) take(byId[a], byId[b], 'manual', 'Hath thi match'); });
  // 1. same invoice / voucher number
  const pref = {}; party.forEach(r => { const k = refOf(r); if (k) (pref[k] = pref[k] || []).push(r); });
  ourLeft.forEach(r => {
    if (used.has(r.id)) return; const k = refOf(r); if (!k || !pref[k]) return;
    const c = pref[k].filter(p => !used.has(p.id)).sort((x, y) => Math.abs(ourAmt(r) - pa(x)) - Math.abs(ourAmt(r) - pa(y)))[0];
    if (!c) return;
    const dA = Math.abs(ourAmt(r) - pa(c)), dD = r.date && c.date ? days(r.date, c.date) : 0;
    if (dA > o.amtTol) take(r, c, 'amount', 'Bill/Voucher same, amount alag');
    else if (dD > o.dayTol) take(r, c, 'date', 'Bill/Voucher same, date alag');
    else take(r, c, 'matched', 'Bill/Voucher + amount + date same');
  });
  // 2. no reference match: same amount and near date, only one candidate -> "uncertain" (needs owner confirm)
  ourLeft.forEach(r => {
    if (used.has(r.id)) return;
    const c = party.filter(p => !used.has(p.id) && Math.abs(ourAmt(r) - pa(p)) <= o.amtTol && (!r.date || !p.date || days(r.date, p.date) <= o.dayTol));
    if (c.length === 1) take(r, c[0], 'uncertain', 'Fakt amount + date male che - confirm karo');
  });
  // 3. same amount, several candidates: suggest the one with the clearly nearest date (still needs owner confirm)
  ourLeft.forEach(r => {
    if (used.has(r.id) || !r.date) return;
    const c = party.filter(p => !used.has(p.id) && p.date && Math.abs(ourAmt(r) - pa(p)) <= o.amtTol && days(r.date, p.date) <= o.dayTol).sort((x, y) => days(r.date, x.date) - days(r.date, y.date));
    if (c.length > 1 && days(r.date, c[0].date) < days(r.date, c[1].date)) take(r, c[0], 'uncertain', 'Same amount ni ' + c.length + ' entry - najik ni date vali lidhi, confirm karo');
  });
  const missParty = our.filter(r => !used.has(r.id)), missOur = party.filter(r => !used.has(r.id));
  const cnt = s => pairs.filter(p => p.status === s).length;
  const sum = (L, f) => r2(L.reduce((a, r) => a + f(r), 0));
  return {
    pairs, missParty, missOur, dups,
    stats: { total: our.length + party.length, matched: cnt('matched') + cnt('manual'), amount: cnt('amount'), date: cnt('date'), uncertain: cnt('uncertain'), missing: missParty.length + missOur.length, dupl: dups.our.size + dups.party.size, ourNet: sum(our, ourAmt), partyNet: sum(party, pa), missPartyAmt: sum(missParty, ourAmt), missOurAmt: sum(missOur, pa) }
  };
}

/* dummy ledgers for testing (no real data) */
export function sample() {
  SEQ = 0;
  const our = [
    ['2026-11-02', 'PUR-101', 'INV-501', 'Purchase - Keyboard', 0, 12500],
    ['2026-11-05', 'PAY-11', '', 'Paid by UPI HDFC', 10000, 0],
    ['2026-11-09', 'PUR-102', 'INV-517', 'Purchase - Mouse', 0, 4800],
    ['2026-11-15', 'PUR-103', 'INV-530', 'Purchase - SSD', 0, 22000],
    ['2026-11-20', 'PAY-12', '', 'Cash paid', 5000, 0],
    ['2026-11-27', 'PUR-105', 'INV-560', 'Purchase - Cable', 0, 1500],
    ['2026-11-27', 'PUR-105', 'INV-560', 'Purchase - Cable', 0, 1500]].map(a => mkRow({ date: a[0], vno: a[1], inv: a[2], part: a[3], dr: a[4], cr: a[5] }));
  const party = [
    ['2026-11-02', 'S-77', 'INV-501', 'Sales - C Computer', 12500, 0],
    ['2026-11-06', 'R-31', '', 'Receipt UPI', 0, 10000],
    ['2026-11-09', 'S-80', 'INV-517', 'Sales', 4850, 0],
    ['2026-11-25', 'S-85', 'INV-530', 'Sales', 22000, 0],
    ['2026-11-22', 'S-86', 'INV-541', 'Sales - RAM', 3200, 0],
    ['2026-11-27', 'S-90', 'INV-560', 'Sales', 1500, 0]].map(a => mkRow({ date: a[0], vno: a[1], inv: a[2], part: a[3], dr: a[4], cr: a[5] }));
  return { our: { rows: our, opening: 0, closing: null }, party: { rows: party, opening: 0, closing: null } };
}
