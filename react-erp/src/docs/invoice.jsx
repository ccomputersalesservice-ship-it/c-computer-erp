/* A4 invoice + "WhatsApp PDF" helper - same code as the live ERP (JS_Invoice.html), as a module */
import { LOGO, qLoadJs, toast, esc, api } from '../lib/core.js';
import { openDialog } from '../lib/ui.jsx';
import React from 'react';
import qrgen from 'qrcode-generator';
import HEAD from '../lib/billhead.js';
import { splitNote, nameWarr } from '../lib/warr.js';
const REVIEW_URL = 'https://ccomputersalesservice-ship-it.github.io/c-computer-erp/review/';
const reviewQr = () => { const q = qrgen(0, 'M'); q.addData(REVIEW_URL); q.make(); return q.createSvgTag({ cellSize: 3, margin: 0, scalable: true }); };
import { Button } from '@mui/material';
export const DOCS = { prods: [] };
/* product list is needed for the HSN number on the bill; loaded once, a bill is never stopped for it (max 6 seconds) */
let hsnP = null, hsnAt = 0;
export function loadHsn() {
  if (hsnP && Date.now() - hsnAt < 10 * 60000) return hsnP;
  hsnAt = Date.now();
  const job = api('prod.all', {}, { loader: false }).then(r => { const x = (r && r.rows) || []; if (x.length) DOCS.prods = x; else hsnP = null; }, () => { hsnP = null; });
  return (hsnP = Promise.race([job, new Promise(k => setTimeout(k, 6000))]));
}
/* A4 printable invoice (C COMPUTER design) — opens in a new tab, read-only from the order */
export function invWords(n) {
  n = Math.round(+n || 0); if (!n) return 'Zero Rupees Only';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = x => x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : '');
  const three = x => (x >= 100 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : '') + (x % 100 ? two(x % 100) : '');
  const parts = []; const cr = Math.floor(n / 1e7); n %= 1e7; const lk = Math.floor(n / 1e5); n %= 1e5; const th = Math.floor(n / 1e3); n %= 1e3;
  if (cr) parts.push(three(cr) + ' Crore'); if (lk) parts.push(two(lk) + ' Lakh'); if (th) parts.push(two(th) + ' Thousand'); if (n) parts.push(three(n));
  return parts.join(' ') + ' Rupees Only';
}
function invHsn(pid) {
  const p = (DOCS.prods || []).find(x => (x.productId || x.id || x.ProductID) === pid);
  const m = p && String(p.description || p.Description || '').match(/HSN\s*:?\s*(\d{4,8})/i); return m ? m[1] : '';
}
/* ask first: GST invoice or Without GST. openWin=true opens the print tab right inside the click (so the browser does not block it) */
export function askGst(openWin, noPay) {
  return new Promise(res => {
    const pm = { Cash: false, UPI: false, Baki: false }; let gstOn = true; try { gstOn = localStorage.getItem('ccBillGst') !== '0'; } catch (e) {}
    const pick = g => { const win = openWin ? (() => { try { return window.open('', '_blank'); } catch (e) { return null; } })() : null; d.close(); res({ g, win, pay: Object.keys(pm).filter(k => pm[k]).join(' + ') }); };
    const Body = () => { const [, f] = React.useState(0); return <div style={{ margin: '8px 0' }}>{!noPay && <><b>Payment kevi rite?</b><div style={{ margin: '8px 0 14px' }}>{Object.keys(pm).map(k => <label key={k} style={{ marginRight: 22, fontSize: 18, cursor: 'pointer' }}><input type="checkbox" checked={pm[k]} onChange={() => { const on = !pm[k]; if (k === 'Baki') { pm.Cash = false; pm.UPI = false; } else pm.Baki = false; pm[k] = on; f(x => x + 1); }} style={{ width: 20, height: 20, marginRight: 6 }} />{k}</label>)}</div></>}<label style={{ fontSize: 18, cursor: 'pointer' }}><input type="checkbox" checked={gstOn} onChange={() => { gstOn = !gstOn; f(x => x + 1); }} style={{ width: 20, height: 20, marginRight: 6 }} />GST Invoice (tick na hoy to Without GST)</label></div>; };
    const d = openDialog('Bill banavo', () => <Body />, { maxWidth: 'xs', sticky: true, actions: () => <><Button color="inherit" onClick={() => { d.close(); res(null); }}>Cancel</Button><Button variant="contained" size="large" onClick={() => { try { localStorage.setItem('ccBillGst', gstOn ? '1' : '0'); } catch (e) {} pick(gstOn ? 1 : 0); }}>✅ Bill banavo</Button></> });
  });
}
export function invoiceHtml(o, g, payOv) {
  const note = String(o.note || ''), e = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const money = v => (Math.round((+v || 0) * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const payM = (note.match(/Pay:\s*([^·]+)/i) || [])[1] || '', pay = (payOv != null && payOv !== '' ? String(payOv) : payM.trim()).toLowerCase();
  const disc = +((note.match(/Disc\s+([\d.]+)/i) || [])[1] || 0), gst = g === 0 || g === 1 ? !!g : /GST\s*18/i.test(note);
  const lines = (o.lines || []).map(l => ({ d: l.name + (l.model && !String(l.name).includes(l.model) ? ' ' + l.model : ''), sn: l.serial || '', nt: splitNote(l.note).t, w: splitNote(l.note).w || nameWarr(l.name), hsn: invHsn(l.productId), q: +l.qty || 0, r: +l.unitPrice || 0 }));
  const rows = lines.slice(), hs = gst || lines.some(l => l.hsn);   /* owner, 2 Jan 2027: only as many lines as items, no empty lines; HSN column only when there is an HSN (always on a GST bill) */
  const cust = o.customer || {}, dt = String(o.date || '').slice(0, 10).split('-').reverse().join('-');
  const pays = [['Cash', /cash/], ['UPI', /upi/]];
  const ic = { user: '<circle cx="12" cy="8" r="4.5"/><path d="M3 22c0-6 4-8.500 9-8.500s9 2.500 9 8.500z"/>', doc: '<path fill="none" stroke="#fff" stroke-width="2" d="M5 2h10l4 4v16H5zM8 9h8M8 13h8M8 17h5"/>', gear: '<path d="M12 7.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9zm0 6.500a2 2 0 1 1 0-4 2 2 0 0 1 0 4z"/><path fill="none" stroke="#fff" stroke-width="3" d="M12 1.500v4M12 18.500v4M1.500 12h4M18.500 12h4M4.600 4.600l2.800 2.800M16.600 16.600l2.800 2.800M4.600 19.400l2.800-2.800M16.600 7.400l2.800-2.800"/>' };
  const svg = (k, w) => `<svg viewBox="0 0 24 24" width="${w || 18}" height="${w || 18}" fill="#fff">${ic[k]}</svg>`;
  const pin = '<svg viewBox="0 0 24 24" width="21" height="21" fill="#d40000"><path d="M12 1a8 8 0 0 0-8 8c0 6 8 14 8 14s8-8 8-14a8 8 0 0 0-8-8zm0 11a3.200 3.200 0 1 1 0-6.400 3.200 3.200 0 0 1 0 6.400z"/></svg>', tel = '<svg viewBox="0 0 24 24" width="19" height="19" fill="#d40000"><path d="M6.600 1.500 3 4c-1.500 3 1 8.500 4.500 12S16 22 19.500 21l2.500-3.500-5-3.500-2.500 2c-2-.8-5-3.800-6-6l2-2.500z"/></svg>';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Invoice ${e(o.orderId)}</title><style>
@page{size:A4;margin:8mm 0}@page :first{margin:0}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:"Segoe UI","Open Sans",Arial,Helvetica,sans-serif;color:#111;background:#e5e7eb}
.pg{width:210mm;min-height:296mm;margin:10px auto;background:#fff;display:flex;flex-direction:column}
.gsel{display:none!important}.hdi{display:block;width:100%}
.ad{display:flex;align-items:center;gap:7px;padding:5px 22px 4px;font-size:12px;font-weight:700;line-height:1.3}.ad .t{flex:1}.ad .p{font-size:15px;white-space:nowrap;font-weight:800;display:flex;align-items:center;gap:5px}.ad svg{flex:none}
.rb{display:flex;align-items:center;margin:2px 20px 0}.rb i{flex:1;height:2.5px;background:#1558b0}.rb u{display:block;width:13px;height:34px;background:#2f9bf0;transform:skewX(-27deg);margin:0 2px}.rb div{transform:skewX(-27deg);background:#0b2a66;margin:0 7px}.rb b{display:block;transform:skewX(27deg);color:#fff;font-size:25px;line-height:34px;padding:0 34px;letter-spacing:.5px;white-space:nowrap}
.r3{display:flex;gap:10px;margin:9px 20px 0}.r3 div{border:1.5px solid #0b2a66;border-radius:8px;padding:6px 12px;font-size:12.5px;font-weight:700;white-space:nowrap}.r3 .a{flex:1;white-space:normal}
.box2{display:flex;gap:10px;margin:9px 20px 0}.bx{flex:1;border:1.5px solid #0b2a66;border-radius:9px;overflow:hidden}.bx h3,.tc h3{margin:0;background:#0b2a66;color:#fff;font-size:15px;padding:4px 14px;display:flex;align-items:center;gap:10px}
.bx table{width:100%;font-size:12.5px;border-collapse:collapse;margin:3px 0}.bx td{padding:2px 6px 2px 16px;vertical-align:top;font-weight:700}.bx td:first-child{width:104px}.bx td:nth-child(2){width:14px;padding:2px 0}
.itw{margin:9px 20px 0;border:1.5px solid #0b2a66;border-radius:9px;overflow:hidden}table.it{width:100%;border-collapse:collapse;font-size:12.5px}.tight .it td{height:22px;font-size:11.5px;line-height:1.02;padding:0 8px}.tight .it small{font-size:9.5px}.tight .bx td{padding-top:1px;padding-bottom:1px;font-size:12px}.tight .bx table{margin:1px 0}.tight .tc ol{line-height:1.25;font-size:10.5px;margin-top:4px}.tight .tc .q{margin:6px 0}.tight .sg{padding:24px 0 6px}.tight .tt td{padding-top:1px;padding-bottom:1px}.tight .box2,.tight .itw,.tight .bt,.tight .tc,.tight .r3{margin-top:6px}.it th{background:#0b2a66;color:#fff;padding:6px 4px;border-left:1px solid #fff;font-size:12px;line-height:1.15}.it th:first-child{border-left:0}
.it td{border-top:1px solid #5b7bb0;border-left:1px solid #5b7bb0;padding:1px 8px;height:25.5px;font-weight:600;line-height:1.12}.it td:first-child{border-left:0}.it td.n{text-align:right;white-space:nowrap}.it td.c{text-align:center}.it b{font-weight:800}.it small{font-size:10.5px;font-style:italic;color:#222}
.bt{display:flex;gap:22px;margin:9px 20px 0;align-items:center}.bl{flex:1.45}.aw{border:1.5px solid #0b2a66;border-radius:9px;padding:9px 12px;display:flex;gap:12px;align-items:center;font-size:13.5px;min-height:62px}.aw i{flex:none;width:36px;height:36px;border-radius:50%;background:#0b2a66;color:#fff;font-style:normal;font-weight:800;font-size:22px;line-height:36px;text-align:center}.aw b{color:#0b1fa8;font-size:15px}
.tt{flex:1;border:1.5px solid #0b2a66;border-radius:9px;overflow:hidden}.tt table{width:100%;border-collapse:collapse;font-size:13.5px}.tt td{padding:3px 14px;border-bottom:1px solid #5b7bb0;font-weight:700}.tt td:last-child{text-align:right;border-left:1px solid #5b7bb0;white-space:nowrap}
.tt tr.g td{background:#ffd21a;font-size:19px;font-weight:800;border-bottom:0;padding:5px 14px}
.tc{display:flex;margin:10px 20px 0;border:1.5px solid #0b2a66;border-radius:9px;overflow:hidden;font-size:11.5px;align-items:stretch}.tc .l{flex:1;padding-bottom:4px}.tc h3{padding:5px 14px;clip-path:polygon(0 0,100% 0,96% 100%,0 100%);font-size:14px}.tc ol{margin:6px 0 2px;padding-left:34px;padding-right:12px;line-height:1.42}
.tc .q{display:flex;align-items:center;gap:14px;border-left:1.5px solid #0b2a66;margin:12px 0;padding:0 18px}.tc .q .s{width:92px;height:92px}.tc .q .x{text-align:center;font-size:15px;font-weight:800;line-height:1.35}.tc .q .x span{color:#ffb000;font-size:21px;letter-spacing:1px}
.sg{display:flex;justify-content:space-between;align-items:flex-start;margin:auto 34px 0;padding:32px 0 10px;font-size:13px;font-weight:700;text-align:center}.sg .z{width:33%;border-top:1.5px solid #0b2a66;padding-top:6px}.sg .m{padding:4px 34px;border-left:1.5px solid #0b2a66;border-right:1.5px solid #0b2a66;margin-top:4px}
.ft{background:#0b2a66;color:#fff;display:flex;justify-content:space-around;align-items:center;padding:12px 8px;font-size:12.5px;font-weight:600;border-top:5px solid #2f9bf0}.ft i{width:1.5px;height:16px;background:#fff}
.ck{display:inline-flex;align-items:center;gap:5px;font-weight:700;margin-right:12px;cursor:pointer}.ck i{width:14px;height:14px;border:1.5px solid #0b2a66;display:inline-block;text-align:center;font-style:normal;line-height:11px;font-size:11px}
[contenteditable]:hover{outline:1px dashed #f5b800}
.tb{position:sticky;top:0;background:#0b1f4b;padding:8px;text-align:center;z-index:5}.tb button{font-size:16px;padding:10px 22px;border:0;border-radius:6px;background:#f5b800;color:#0b1f4b;font-weight:800;margin:0 4px}
.tb small{display:block;color:#cbd5e1;margin-top:4px}
.pa{display:inline-block;min-width:50px;margin-left:3px;padding:0 4px;border-bottom:1.5px dashed #0b2a66;font-weight:800;cursor:text}
.it tr,.bt,.tc,.sg{break-inside:avoid}
@media print{body{background:#fff}.tb{display:none}.pg{margin:0}[contenteditable]:hover{outline:0}}
@media screen and (max-width:760px){body{zoom:.5}}
</style></head><body>
<div class="tb"><button onclick="window.print()">🖨 Print / Save PDF (A4)</button><button onclick="window.close()">✖ Close</button><small>Cash / UPI par click karo (2 pan chalse), baju ma amount lakho · lakhan par click kari sudharo</small></div>
<div class="pg">
 <img class="hdi" src="${HEAD}" alt="C COMPUTER">
 <div class="ad" id="hdn"${gst ? ' style="display:none"' : ''}>${pin}<div class="t">C-5, Near Business Fair, Laxmi Nagar Society, Katargam Road, Surat – 395004</div><div class="p">${tel}+91 81600 88439</div></div>
 <div class="ad" id="hdg"${gst ? '' : ' style="display:none"'}>${pin}<div class="t">B. NO. C/05, GR, Laxmi Nagar Society, KATARGAM TO KANTARESHWER MAHADEV ROAD, B/H GRAM PANCHAYAT, Katargam, Surat, 395004, Gujarat</div><div class="p">${tel}+91 81600 88439</div></div>
 <div class="rb"><i></i><u></u><u></u><div><b>THE COMPUTER HOUSE</b></div><u></u><u></u><i></i></div>
 <div class="gsel"><span class="ck" data-g="1"><i>${gst ? '✔' : ''}</i>GST Invoice</span><span class="ck" data-g="0"><i>${gst ? '' : '✔'}</i>Without GST</span></div>
 <div class="r3"><div class="a">State : Gujarat (Code : 24)<span class="gx"${gst ? '' : ' style="display:none"'}><br>GSTIN : 24BEMPC0588L2Z9 &nbsp; PAN : BEMPC0588L</span></div><div>Invoice No. &nbsp;: &nbsp;${e(o.orderId)}</div><div>📅 Date : &nbsp;<span contenteditable>${e(dt)}</span></div></div>
 <div class="box2">
  <div class="bx"><h3>${svg('user', 20)}Bill To</h3><table><tr><td>Name</td><td>:</td><td contenteditable>${e(cust.name)}</td></tr><tr><td>Mobile</td><td>:</td><td contenteditable>${e(cust.mobile)}</td></tr><tr><td>Address</td><td>:</td><td contenteditable>${e(cust.address)}</td></tr><tr class="go"${gst ? '' : ' style="display:none"'}><td>GSTIN</td><td>:</td><td contenteditable>${e((note.match(/GSTIN:\s*([0-9A-Z]{15})/) || [])[1] || '')}</td></tr></table></div>
  <div class="bx"><h3>${svg('doc', 20)}Invoice Details</h3><table><tr><td>Payment</td><td>:</td><td class="pm">${pays.map(p => `<span class="ck"><i>${p[1].test(pay) ? '✔' : ''}</i>${p[0]}</span>`).join('')}${o.due ? '<b style="color:#b91c1c">DUE</b>' : ''}${/hdfc|idbi/.test(pay) ? `<small> (${e(payM.trim())})</small>` : ''}</td></tr><tr><td>Warranty</td><td>:</td><td contenteditable>${o.warr ? '<b style="color:#15803d">IN WARRANTY</b>' : 'As Per Item'}</td></tr><tr><td>Ref. No.</td><td>:</td><td contenteditable></td></tr><tr><td>Terms</td><td>:</td><td contenteditable>E &amp; O.E</td></tr></table></div>
 </div>
 <div class="itw"><table class="it"><thead><tr><th style="width:42px">Sl.<br>No.</th><th>Description of Goods &amp; Serial No.</th><th class="hs" style="width:74px${hs ? '' : ';display:none'}">HSN/<br>SAC</th><th class="gx" style="width:48px${gst ? '' : ';display:none'}">GST<br>Rate</th><th style="width:66px">Warranty</th><th style="width:54px">Qty</th><th style="width:86px">Rate (₹)</th><th style="width:92px">Amount (₹)</th></tr></thead><tbody>
 ${rows.map((l, i) => l ? `<tr><td class="c"><b>${i + 1}</b></td><td contenteditable><b>${e(l.d)}</b>${l.sn ? `<br><small>S/N: ${e(l.sn)}</small>` : ''}${l.nt ? `<br><small>${e(l.nt)}</small>` : ''}</td><td class="c hs"${hs ? '' : ' style="display:none"'} contenteditable>${e(l.hsn)}</td><td class="c gx"${gst ? '' : ' style="display:none"'}>18 %</td><td class="c" style="white-space:nowrap;padding:1px 4px" contenteditable>${e(l.w)}</td><td class="c">${l.q} Nos</td><td class="n">${money(l.r)}</td><td class="n">${money(l.q * l.r)}</td></tr>` : `<tr class="fl"><td></td><td></td><td></td><td class="gx"${gst ? '' : ' style="display:none"'}></td><td></td><td></td><td></td><td></td></tr>`).join('')}
 </tbody></table></div>
 <div class="bt">
  <div class="bl"><div class="aw"><i>₹</i><div><b>Amount in Words :</b><br>INR <span id="aw"></span></div></div>${o.warr ? '<div style="margin-top:8px;border:2.5px solid #15803d;border-radius:9px;color:#15803d;text-align:center;font-weight:800;font-size:19px;padding:5px;letter-spacing:1px">✔ IN WARRANTY - NO CHARGE</div>' : ''}</div>
  <div class="tt"><table>
   <tr><td>Sub Total</td><td>₹ <span id="sub"></span></td></tr><tr class="ds"><td>Discount</td><td id="dis"></td></tr><tr class="gr ds"><td>Taxable Amount</td><td>₹ <span id="tax"></span></td></tr>
   <tr class="gr"><td>SGST @ 9%</td><td>₹ <span id="sg"></span></td></tr><tr class="gr"><td>CGST @ 9%</td><td>₹ <span id="cg"></span></td></tr><tr class="g"><td>Grand Total</td><td>₹ <span id="gt"></span></td></tr></table></div>
 </div>
 <div class="tc"><div class="l"><h3>${svg('gear', 20)}Terms &amp; Conditions / Service &amp; Warranty Details :</h3><ol id="tcl" contenteditable></ol></div><div class="q"><div class="s">${reviewQr()}</div><div class="x">Scan &amp; Review<br>on Google<br><span>★★★★★</span></div></div></div>
 <div class="sg"><div class="z" style="position:relative">${/^data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+$/.test(o.sign || '') ? `<img src="${o.sign}" alt="" style="position:absolute;left:50%;bottom:100%;transform:translateX(-50%);height:48px;max-width:100%;mix-blend-mode:multiply">` : ''}Receiver's Signature${o.signAt ? `<br><small style="font-weight:600">${e(o.signAt)}</small>` : ''}</div><div class="m">E. &amp; O. E.</div><div class="z">For C COMPUTER<br>Authorised Signature</div></div>
 <div class="ft"><span>SUBJECT TO SURAT JURISDICTION</span><i></i><span>THIS INVOICE IS COMPUTER GENERATED</span></div>
</div>
<script>
var SUB=${lines.reduce((a, l) => a + l.q * l.r, 0)},DIS=${disc},GST=${gst ? 1 : 0};
function m(v){return (Math.round(v*100)/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}
var W=${invWords.toString()};
function calc(){var t=Math.max(0,SUB-DIS),g=GST?Math.round(t*0.09*100)/100:0,G=Math.round(t+2*g);
 document.getElementById('sub').textContent=m(SUB);document.getElementById('dis').textContent=DIS?'- '+m(DIS):m(0);document.getElementById('tax').textContent=m(t);
 document.getElementById('cg').textContent=m(g);document.getElementById('sg').textContent=m(g);document.getElementById('gt').textContent=m(G);document.getElementById('aw').textContent=W(G);document.querySelectorAll('tr.gr').forEach(function(r){r.style.display=GST?'':'none'});document.querySelectorAll('.gx').forEach(function(r){r.style.display=GST?'':'none'});if(!DIS)document.querySelectorAll('tr.ds').forEach(function(r){r.style.display='none'});document.querySelectorAll('tr.go').forEach(function(r){r.style.display=GST?'':'none'});document.getElementById('hdg').style.display=GST?'':'none';document.getElementById('hdn').style.display=GST?'none':'';}
document.addEventListener('click',function(ev){var c=ev.target.closest('.ck');if(!c)return;
 if(c.dataset.g!=null){GST=+c.dataset.g;document.querySelectorAll('[data-g]').forEach(function(x){x.querySelector('i').textContent=(+x.dataset.g===GST)?'✔':''});calc();return;}
 if(c.closest('.pm')){if(ev.target.closest('.pa'))return;var j=c.querySelector('i'),on=!j.textContent;j.textContent=on?'✔':'';var pa=c.querySelector('.pa');if(!pa){pa=document.createElement('span');pa.className='pa';pa.contentEditable='true';pa.title='Amount lakho';c.appendChild(pa);}pa.style.display=on?'':'none';if(on&&!pa.textContent.trim()){pa.textContent='₹ ';}return;}
 var i=c.querySelector('i');i.textContent=i.textContent?'':'✔';});
var TCD=['Goods once sold will not be taken back or exchanged. (No Return)','Please check the product properly before leaving the shop.','Warranty / service as per company terms. For service, customer must bring the product to our shop or the company service centre.','No warranty for physical damage, burn, water damage, or broken / tampered seal.','Interest @18% p.a. will be charged if payment is not made on time.','Subject to Surat jurisdiction.'];
var TL=document.getElementById('tcl'),TS=null;try{TS=JSON.parse(localStorage.getItem('ccInvTerms')||'null')}catch(e){}
(TS||TCD).forEach(function(t){var li=document.createElement('li');li.textContent=t;TL.appendChild(li)});
TL.addEventListener('blur',function(){try{localStorage.setItem('ccInvTerms',JSON.stringify([].map.call(TL.querySelectorAll('li'),function(l){return l.textContent.trim()}).filter(Boolean)))}catch(e){}});
calc();
function fit(){var pg=document.querySelector('.pg'),mx=pg.offsetWidth*296/210+3,f=document.querySelectorAll('tr.fl'),i=f.length;while(i>0&&pg.offsetHeight>mx){i--;f[i].remove();}if(pg.offsetHeight>mx){pg.classList.add('tight');if(pg.offsetHeight<=mx){pg.style.minHeight='0';var ex=mx-3-pg.offsetHeight,rs=document.querySelectorAll('.it tbody tr');pg.style.minHeight='';if(ex>6)rs.forEach(function(r){r.style.height=Math.min(30,r.offsetHeight+Math.floor(ex/rs.length))+'px'});}if(pg.offsetHeight>mx)document.querySelectorAll('.it tbody tr').forEach(function(r){r.style.height=''});if(pg.offsetHeight>mx){pg.classList.remove('tight');document.querySelectorAll('.p1').forEach(function(x){x.remove()});}}}
fit();window.addEventListener('load',fit);
document.querySelectorAll('.pm .ck').forEach(function(c){if(c.querySelector('i').textContent){var pa=document.createElement('span');pa.className='pa';pa.contentEditable='true';pa.title='Amount lakho';pa.textContent='₹ ';c.appendChild(pa);}});
<\/script></body></html>`;
}
/* Make an A4 PDF from a printable page and send it on WhatsApp (phone: share sheet with PDF; laptop: download + open chat) */
/* remember that a bill was sent on WhatsApp / printed (own small sheet BILL_STATUS; never blocks the bill) */
export function markBill(orderId, kind) { try { if (orderId) api('bill.mark', { orderId, kind }, { loader: false }).catch(() => { }); } catch (e) { } }
export async function docPdfWa(html, fname, mobile, msg, orderId) {
  toast('⏳ PDF banave chhe…', '');
  if (!window.html2canvas) await qLoadJs(['https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js']);
  if (!(window.jspdf && window.jspdf.jsPDF)) await qLoadJs(['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js']);
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;left:-9999px;top:0;width:794px;height:1123px;border:0'; document.body.appendChild(f);
  let file;
  try {
    f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
    await new Promise(r => setTimeout(r, 300));
    await Promise.race([Promise.all([...f.contentDocument.images].map(im => im.complete ? 1 : new Promise(r => { im.onload = im.onerror = r; }))), new Promise(r => setTimeout(r, 4000))]);
    const pg = f.contentDocument.querySelector('.pg'); pg.style.margin = '0';
    const cv = await window.html2canvas(pg, { scale: 1.6, backgroundColor: '#ffffff', windowWidth: 794 });
    const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), h = cv.height * 210 / cv.width, fh = Math.min(h, 297), fw = 210 * fh / h;
    pdf.addImage(cv.toDataURL('image/jpeg', 0.9), 'JPEG', (210 - fw) / 2, 0, fw, fh);
    file = new File([pdf.output('blob')], fname.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.pdf', { type: 'application/pdf' });
  } finally { f.remove(); }
  const d = String(mobile || '').replace(/\D/g, '').slice(-10), mk = () => markBill(orderId, 'wa');
  const phone = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  if (phone && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], text: msg }); mk(); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    mk(); const mm = openDialog('📲 WhatsApp par mokalo', () => <p>PDF taiyar chhe. Niche button dabavo, pachhi <b>WhatsApp</b> ane customer pasand karo.</p>, { maxWidth: 'xs', actions: () => <button className="MuiButton-root" style={{ padding: '14px 20px', fontSize: 16, background: '#16a34a', color: '#fff', border: 0, borderRadius: 10, fontWeight: 700 }} onClick={async () => { try { await navigator.share({ files: [file], text: msg }); mm.close(); } catch (e) { if (e && e.name !== 'AbortError') toast('Share nathi thatu', 'bad'); } }}>📲 PDF mokalo</button> });
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  mk(); window.open(`https://wa.me/${d.length === 10 ? '91' + d : ''}?text=${encodeURIComponent(msg)}`, '_blank');
  openDialog('📲 WhatsApp', () => <><p><b>{file.name}</b> download thai gai chhe.</p><ol style={{ lineHeight: 1.8, paddingLeft: 20 }}><li>WhatsApp ma customer ni chat khuli gai chhe.</li><li>📎 (attach) dabavo → <b>Document</b>.</li><li>Downloads mathi aa PDF pasand kari ne mokalo.</li></ol></>, { maxWidth: 'xs' });
}
/* Save a copy of the bill PDF in Google Drive: C COMPUTER BILLS / year / month (runs quietly in background, never blocks the bill) */
const DRV_DONE = {};
export async function driveBill(o, html) {
  try {
    if (!o || !o.orderId || DRV_DONE[o.orderId]) return; DRV_DONE[o.orderId] = 1;
    if (!window.html2canvas) await qLoadJs(['https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js']);
    if (!(window.jspdf && window.jspdf.jsPDF)) await qLoadJs(['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js']);
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;left:-9999px;top:0;width:794px;height:1123px;border:0'; document.body.appendChild(f);
    let b64;
    try {
      f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
      await new Promise(r => setTimeout(r, 400));
      await Promise.race([Promise.all([...f.contentDocument.images].map(im => im.complete ? 1 : new Promise(r => { im.onload = im.onerror = r; }))), new Promise(r => setTimeout(r, 4000))]);
      const pg = f.contentDocument.querySelector('.pg'); pg.style.margin = '0';
      const cv = await window.html2canvas(pg, { scale: 1.6, backgroundColor: '#ffffff', windowWidth: 794 });
      const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), h = cv.height * 210 / cv.width, fh = Math.min(h, 297), fw = 210 * fh / h;
      pdf.addImage(cv.toDataURL('image/jpeg', 0.9), 'JPEG', (210 - fw) / 2, 0, fw, fh);
      b64 = pdf.output('datauristring').split(',')[1];
    } finally { f.remove(); }
    const c = o.customer || {}, mob = String(c.mobile || '').replace(/\D/g, '').slice(-10);
    const r = await api('bill.drive', { orderId: o.orderId, date: String(o.date || '').slice(0, 10), customer: c.name || '', mobile: mob, fileName: [o.orderId, c.name || 'Customer', mob].filter(Boolean).join(' - '), b64 }, { loader: false });
    if (r && r.saved) toast('📁 Bill Drive ma save: ' + r.folder, 'ok');
  } catch (e) { delete DRV_DONE[o && o.orderId]; }
}
export async function printInvoice(o) {
  loadHsn(); const a = await askGst(true); if (!a) return;
  const w = a.win;
  if (!w) return toast('Popup block thayu — browser ma popups allow karo', 'bad');
  await loadHsn();
  w.document.open(); w.document.write(invoiceHtml(o, a.g, a.pay)); w.document.close();
  driveBill(o, invoiceHtml(o, a.g, a.pay)); markBill(o.orderId, 'print');
}
