/* Service job sticker (owner chose design 3, 2 Jan 2027): name and mobile big on top, barcode in the middle, job no + date, problem + device */
import { esc } from './core.js';
const PT = 0.3528, LH = 1.12;   /* 1 pt in mm, line height */
/* biggest font (pt) that keeps the text in one line of w mm */
const fitPt = (t, w, max, min) => { let u = 0; for (const c of String(t)) u += /[A-Z0-9@&]/.test(c) ? .72 : /[iljt.,' \-]/.test(c) ? .33 : /[mw]/.test(c) ? .9 : /[\u0A80-\u0AFF\u0900-\u097F]/.test(c) ? .75 : .61; return Math.max(min, Math.min(max, Math.floor(w / (Math.max(u, 1) * PT) * 2) / 2)); };
/* w x h = free space on the label in mm, bc = barcodeSvg(job no). Everything is made to fit inside h, so the paper size never changes */
export function jobLabel(j, w, h, bc) {
  const BAR = 4.8, GAP = .8, k = Math.min(1, (h - BAR - GAP) / ((14 + 12 + 9 + 7) * LH * PT));
  const line = (pt, t, more) => `<div style="font:${(pt * k).toFixed(2)}pt Arial;line-height:${LH};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center;${more || ''}">${t}</div>`;
  const nm = String(j.name || '').trim().toUpperCase(), dt = String(j.date || '').slice(0, 10).split('-').reverse().join('-'), dev = String(j.device || '') + (j.brand ? ' - ' + j.brand : '');
  return line(Math.min(14, fitPt(nm, w, 14, 7) / k), '<b>' + esc(nm) + '</b>') + line(12, '<b>' + esc(j.phone) + '</b>', 'letter-spacing:.3mm')
    + `<div style="margin:${GAP / 2}mm 0">${bc.svg.replace('<svg ', `<svg style="display:block;margin:0 auto" width="${Math.min(w, bc.modules * 0.375)}mm" height="${BAR}mm" `)}</div>`
    + line(9, '<b>' + esc(j.sid) + '</b> | ' + esc(dt)) + line(7, [j.issue, dev].filter(Boolean).map(esc).join(' | '));
}
