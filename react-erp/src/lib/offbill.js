/* Temporary bill printed from this PC while there is no internet. The real bill (with the real bill number) is made by the ERP when the internet is back. */
import { esc, inr } from './core.js';

export function offlineBillHtml(o) {
  const rows = o.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}${l.serial ? `<div style="font-size:11px;color:#444">S/N: ${esc(l.serial)}</div>` : ''}</td><td style="text-align:right">${l.qty}</td><td style="text-align:right">${inr(l.price)}</td><td style="text-align:right">${inr(Math.max(0, l.qty * l.price - (+l.disc || 0)))}</td></tr>`).join('');
  const t = o.totals;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(o.no)}</title><style>
body{font:13px Arial,sans-serif;margin:14px;color:#111}h2{margin:0}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #999;padding:5px 6px;text-align:left;vertical-align:top}th{background:#eee}
.tmp{border:2px dashed #b91c1c;color:#b91c1c;padding:6px;margin:8px 0;font-weight:700;text-align:center}.r{text-align:right}</style></head><body>
<h2>C COMPUTER SALES &amp; SERVICE</h2>
<div>B. NO. C/05, GR, Laxmi Nagar Society, Katargam to Kantareshwar Mahadev Road, Katargam, Surat 395004</div>
<div>WhatsApp: 8160088439</div>
<div class="tmp">TEMPORARY BILL (offline) – ${esc(o.no)}<br><span style="font-weight:400">Pakka bill number ane GST bill internet aave pachhi banse.</span></div>
<div><b>Date:</b> ${esc(o.date)} &nbsp; <b>Customer:</b> ${esc(o.cust.name)} &nbsp; <b>Mobile:</b> ${esc(o.cust.mobile)}${o.cust.address ? '<br><b>Address:</b> ' + esc(o.cust.address) : ''}</div>
<table><tr><th>#</th><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr>${rows}</table>
<table style="width:55%;margin-left:auto;margin-top:6px">
<tr><td>Total</td><td class="r">${inr(t.gross)}</td></tr>
${t.ld + t.od ? `<tr><td>Discount</td><td class="r">− ${inr(t.ld + t.od)}</td></tr>` : ''}
${t.gst ? `<tr><td>GST 18%</td><td class="r">${inr(t.gst)}</td></tr>` : ''}
<tr><td><b>Payable</b></td><td class="r"><b>${inr(t.total)}</b></td></tr>
<tr><td>Payment (${esc(o.pay)})</td><td class="r">${inr(o.paid)}</td></tr>
${o.baki > 0 ? `<tr><td><b>Baki (Udhar)</b></td><td class="r"><b>${inr(o.baki)}</b></td></tr>` : ''}
</table>
<p style="margin-top:30px">Sign: ____________________</p>
</body></html>`;
}

export function printHtml(html) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const d = f.contentWindow.document; d.open(); d.write(html); d.close();
  setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { } setTimeout(() => { try { document.body.removeChild(f); } catch (e) { } }, 60000); }, 300);
}
