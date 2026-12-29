/* ===== C COMPUTER AI Assistant (free: rules on your own ERP data + Chrome voice). Read-only. Same rules as JS_Assistant.html ===== */
import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, MenuItem, Select, Stack, TextField, Alert } from '@mui/material';
import { api, S, inr, esc, isAdmin, toast, rid } from '../lib/core.js';
import { openDialog } from '../lib/ui.jsx';
import { go, navItems } from '../lib/nav.js';
import { newJob } from './Service.jsx';
import { photoQuick } from './Products.jsx';
import { mailBills, openImport } from './PurImport.jsx';
import { askErp, bakiOf } from '../lib/ask.js';
import { gujToRoman } from '../lib/guj.js';
import { supaOn, supaSelect } from '../lib/supa.js';
import { openProduct } from './Products.jsx';
import { openOrder } from './Sales.jsx';
import { openBrec } from './BuildRec.jsx';
import { openCustomer } from './Customers.jsx';
import { openItem } from './Serial.jsx';
const AI = { close: null };
const AI_ACT = { svnew: newJob, phquick: photoQuick, pimail: mailBills, piopen: openImport };
const AI_W = {
  sales: /\b(sale|sales|sell|sold|vechan|vechaan|vechyu|vechu|vechi|bikri|bechan|becha|bikra|bill)\b|વેચ|વેંચ|સેલ|बिक्री|बेच|सेल/i,
  profit: /\b(profit|nafo|nafa|naffo|munafa|munafo|kamai|kamani|margin)\b|નફો|નફા|મુનાફ|કમાણી|मुनाफ|नफा|फायदा|कमाई/i,
  purchase: /\b(purchase|purchese|kharidi|kharid|kharidyu|buy|bought|inward)\b|ખરીદ|પરચ|પર્ચ|खरीद|पर्चेज/i,
  udhar: /\b(udhar|udhaar|udhari|baki|baaki|bakaya|pending payment|outstanding|receivable|due|dues|lena)\b|ઉધાર|બાકી|लेना|उधार|बकाया|बाकी/i,
  vendor: /\b(vendor|vendors|supplier|dealer|party|dena|aapvana|apvana|payable)\b|વેન્ડર|સપ્લાયર|આપવાના|देना|सप्लायर|वेंडर/i,
  low: /\b(low|ochho|ocho|ochha|kam|khatam|khalas|reorder|out of stock)\b|ઓછો|ઓછા|ખતમ|खत्म|कम/i,
  stock: /\b(stock|maal|mal|inventory|ketla|ketlu|kitna|kitne|how many|available|che|chhe)\b|સ્ટોક|માલ|કેટલ|स्टॉक|माल|कितन/i,
  today: /\b(today|aaj|aje|aaje|aj)\b|આજ|आज/i,
  yest: /\b(yesterday|kale|gaikale|gai kale|kal)\b|ગઈકાલ|કાલે|कल/i,
  month: /\b(month|mahino|mahina|mahine|mahinanu|monthly|is mahine)\b|મહિન|महीन|महिन/i,
  lastm: /\b(last month|gaya mahine|gaya mahina|pichhla mahina|pichle mahine|previous month)\b|ગયા મહિ|पिछले महीने|पिछला महीना/i,
  help: /\b(help|madad|shu puchhu|what can)\b|મદદ|मदद/i
};
const AI_CAT = { laptop: /laptop|લેપટોપ|लैपटॉप|लेपटॉप/i, desktop: /desktop|ડેસ્કટોપ|डेस्कटॉप/i, printer: /printer|પ્રિન્ટર|प्रिंटर/i, monitor: /monitor|મોનિટર|मॉनिटर/i, ssd: /\bssd\b/i, ram: /\bram\b|રેમ|रैम/i, mouse: /mouse|માઉસ|माउस/i, keyboard: /keyboard|કીબોર્ડ|कीबोर्ड/i };
const AI_STOPW = new Set('ketla ketlu ketli kitna kitne kitni how many much che chhe hai he stock ma maa mein available baki total kul badho badha nu no ni na to kaho kahe batao batav show what is the in aapna mara maro mari apna mera amare amari shop dukan nang piece pcs units કેટલા કેટલું કેટલી કેટલો છે માં નું નો ની ના સ્ટોક બાકી કુલ બધા બધો આપણા મારા દુકાન कितने कितना कितनी है हैं में का की के स्टॉक कुल बचा बाकी दुकान'.split(' '));
const aiClean = t => String(t).replace(/[?.,!।]/g, ' ').split(/\s+/).filter(w => w && !AI_STOPW.has(w.toLowerCase())).join(' ');
const aiCatFor = t => { const cats = (S.boot && S.boot.categories) || []; for (const k in AI_CAT) if (AI_CAT[k].test(t)) { const c = cats.find(x => x.toLowerCase().includes(k)); if (c) return c; } return cats.find(c => c.length > 2 && new RegExp('\\b' + c.replace(/[^\w]/g, '') + '\\b', 'i').test(t)) || ''; };


/* ---------- open pages / do actions by voice or text ---------- */
const AI_OPEN = /\b(open|kholo|kholvu|khol|kholi|khulo|chalu|batav|batavo|bataav|dekhad|dekhadi|jao|jav|le\s*jao|go to|show)\b|ખોલ|ખુલ|બતાવ|દેખાડ|ચાલુ|खोल|दिखा|दिखाओ|चालू|ले\s*चलो/i;
const AI_NAV = [
  ['service', /service|sarvis|sarvice|repair|ripair|job\b|jobs|સર્વિસ|સર્વીસ|રિપેર|सर्विस|रिपेयर/i, 'Service Records'],
  ['pos', /\bpos\b|quick order|counter|billing|બિલિંગ|પોસ|बिलिंग/i, 'POS / Quick Order'],
  ['quotes', /quotation|quote|kotation|kotesan|estimate|ક્વોટ|કોટેશન|कोटेशन|क्वोट/i, 'Quotations'],
  ['brec', /build record|build rekord|બિલ્ડ રેકોર્ડ/i, 'Build Record'],
  ['build', /build pc|pc build|બિલ્ડ/i, 'Build PC'],
  ['purchase', /purchase|kharidi|ખરીદી|खरीद/i, 'Purchase'],
  ['sales', /\bsales\b|order list|vechan list|વેચાણ|बिक्री/i, 'Sales'],
  ['stock', /\bstock\b|maal|સ્ટોક|स्टॉक/i, 'Stock'],
  ['serial', /serial|સિરિયલ|सीरियल/i, 'Serial No.'],
  ['customers', /customer|grahak|ગ્રાહક|ग्राहक/i, 'Customer'],
  ['cash', /cash ?book|rokad|રોકડ|कैश/i, 'Cash Book'],
  ['reports', /report|રિપોર્ટ|रिपोर्ट/i, 'Reports'],
  ['print', /sticker|print|સ્ટીકર|स्टिकर/i, 'Print Stickers'],
  ['products', /product|item|પ્રોડક્ટ|प्रोडक्ट/i, 'Products'],
  ['dash', /dashboard|home|ડેશબોર્ડ|होम|डैशबोर्ड/i, 'Dashboard']
];
const AI_DO = [
  [/(navo|new|navu|add|નવો|નવું|नया).{0,12}(job|service|સર્વિસ|सर्विस|જોબ|जॉब|जोब)/i, 'service', 'svnew', 'Navo service job'],
  [/photo|ફોટો|फोटो/i, 'products', 'phquick', 'Photo vagar na product'],
  [/mail.{0,10}bill|bill.{0,10}mail|gmail|મેલ/i, 'purchase', 'pimail', 'Mail bills'],
  [/pdf.{0,10}bill|bill.{0,10}import/i, 'purchase', 'piopen', 'PDF bill import']
];
function aiNav(t) {
  const left = t.toLowerCase().split(/[\s?.,!]+/).filter(w => w && !AI_STOPW.has(w) && !AI_OPEN.test(w) && !AI_NAV.some(n => n[1].test(w)) && !/^(page|menu|list|tab|screen|bhai|please|pls|karo|na|nu|ne|quick|order|record|book|no)$/.test(w));
  const allowed = navItems(), qa = /ketl|kitn|\bkul\b|total|ochho|\blow\b|aaj|aje|kale|mahin|how many|કેટલ|કુલ|આજ|કાલ|कितन|आज|कुल/i.test(t), short = !qa && t.trim().split(/\s+/).length <= 3, open = AI_OPEN.test(t);
  for (const [re, route, act, lbl] of AI_DO) if (re.test(t) && (open || short || /navo|new|નવો|नया/i.test(t)) && allowed.includes(route)) return { route, act, lbl };
  if ((!open && !short) || left.length || (qa && !/khol|khul|open|ખોલ|ખુલ|खोल|kholo/i.test(t))) return null;   /* "RAM stock", "deep goti nu bill batavo" are questions, not page names */
  for (const [route, re, lbl] of AI_NAV) if (re.test(t)) return allowed.includes(route) ? { route, lbl } : { no: lbl };
  return null;
}
const AI_DLV = '<br><small>ℹ Mahina no nafo ane target fakt "Delivered" bill parthi ganay chhe. Reserved bill ama nathi.</small>';
/* where the exact answers come from (all read only) */
const AI_MEM = {};
const aiOnce = (k, fn) => { const m = AI_MEM[k]; if (m && Date.now() - m.t < 60000) return m.p; const p = fn(); AI_MEM[k] = { t: Date.now(), p }; p.catch(() => { delete AI_MEM[k]; }); return p; };
const L0 = { loader: false };
async function aiPages(action, size) { const rows = []; for (let p = 1; p <= 40; p++) { const r = await api(action, { page: p, size }, L0); (r.rows || []).forEach(x => rows.push(x)); if (!r.rows || !r.rows.length || rows.length >= r.total) break; } return rows; }
const AI_SRC = {
  products: () => aiOnce('p', async () => {
    let rows = null; try { const r = await api('prod.all', {}, L0); rows = r && r.rows; } catch (e) { }
    if (!rows || !rows.length) rows = await aiPages('stock.list', 100);
    return rows.map(x => { const s = x.stock || {}; return { id: x.ProductID, name: x.Name, cat: x.Category, brand: x.Brand, model: x.Model, available: s.available, physical: s.physical, reserved: s.reserved }; });
  }),
  orders: () => aiOnce('o', () => aiPages('ord.list', 50)),
  customers: q => api('cust.search', { q }, L0).then(r => Array.isArray(r) ? r : (r && r.rows) || []),
  builds: q => api('brec.find', { q }, L0).then(r => Array.isArray(r) ? r : []),
  serials: q => api('search', { q }, L0).then(r => (r && r.items) || []),
  ordersBy: q => api('ord.list', { q, page: 1, size: 10 }, L0).then(r => (r && r.rows) || []),
  crmDue: () => api('dash.ops', { full: 1 }, L0).then(o => (o && o.receivables) || null),
  /* bill lines: fast copy first; bills not copied yet are opened one by one */
  lines: async os => {
    let out = [];
    if (supaOn()) try { for (let off = 0; ; off += 1000) { const r = await supaSelect('erp_sales_items', { select: 'orderid,productid,qty,unitprice', limit: 1000, offset: off, order: '_row' }); r.rows.forEach(l => out.push({ orderId: l.orderid, productId: l.productid, qty: +l.qty || 0, price: +l.unitprice || 0 })); if (r.rows.length < 1000) break; } } catch (e) { out = []; }
    const got = new Set(out.map(l => l.orderId)), miss = os.filter(o => !got.has(o.orderId));
    if (miss.length > 60) throw new Error('Ghana bill chhe. Thodi var pachhi farithi puchho.');
    for (let i = 0; i < miss.length; i += 6) (await Promise.all(miss.slice(i, i + 6).map(o => api('ord.get', { id: o.orderId }, L0)))).forEach(d => (d.lines || []).forEach(l => out.push({ orderId: d.orderId, productId: l.productId, qty: +l.qty || 0, price: +l.unitPrice || 0 })));
    return out;
  }
};
const AI_GO = { prod: openProduct, ord: openOrder, brec: openBrec, cust: openCustomer, item: openItem };
/* Gujarati / Hindi letters -> English letters, so voice typing in any script finds the same product or customer */
const aiRoman = t => gujToRoman(String(t || '').replace(/[\u0901-\u0970]/g, c => c === '\u0964' ? ' ' : String.fromCharCode(c.charCodeAt(0) + 0x180)));
async function aiExact(v) {
  const t = aiRoman(v), pf = AI_W.profit.test(t), r = await askErp(pf ? t.replace(new RegExp(AI_W.profit.source, 'ig'), ' ') + ' vechan' : t, AI_SRC);
  if (!pf) return r;
  if (/\b(vendor|supplier)/i.test(t)) return null;
  return { priv: true, h: (r ? r.h + '<br><br>' : '') + await aiAnswer(v.replace(/purchase|kharidi/ig, '')) };
}
async function aiAnswer(qq) {
  const t = String(qq || '').trim(), a = isAdmin(), W = k => AI_W[k].test(t);
  if (!t) return 'Kai puchho. Jem ke: "aaj nu vechan?"';
  if (W('help')) return aiHelp();
  const nv = aiNav(t);
  if (nv && nv.no) return '🔒 ' + esc(nv.no) + ' tamara mate chalu nathi.';
  if (nv) { setTimeout(() => { if (AI.close) AI.close(); go(nv.route); if (nv.act) setTimeout(() => AI_ACT[nv.act] && AI_ACT[nv.act](), 700); }, 600); return '✅ ' + esc(nv.lbl) + ' kholu chhu...'; }
  const needAdmin = () => '🔒 Aa vigat fakat Owner (Admin) joi shake.';
  const cat0 = aiCatFor(t), money = W('sales') || W('profit') || W('purchase') || W('vendor') || /udhar|ઉધાર|उधार/i.test(t);
  // money owed to you / by you  (from your CRM accounts: Dues + Bills)
  if (W('udhar') && !W('vendor') && !(cat0 && !money)) {
    if (!a) return needAdmin();
    const o = await api('dash.ops', { full: 1 }, { loader: false }).catch(() => null), r = o && o.receivables;
    if (!r) return 'Udhar ni vigat CRM mathi mali nahi.';
    return `💰 Customer udhar baki: <b>${inr(r.total)}</b> (${r.count} customer)` + (r.rows.length ? '<br>' + r.rows.slice(0, 8).map(x => `• ${esc(x.name)} – ${inr(x.left)}`).join('<br>') : '');
  }
  if (W('vendor') && (W('udhar') || /dena|aapva|apva|payable|બાકી|देना|baki|outstanding/i.test(t))) {
    if (!a) return needAdmin();
    const o = await api('dash.ops', { full: 1 }, { loader: false }).catch(() => null), p = o && o.payables;
    if (!p) return 'Vendor bill ni vigat CRM mathi mali nahi.';
    return `🏭 Vendor ne aapvana baki: <b>${inr(p.total)}</b> (${p.count} bill)` + (p.overdueCount ? `<br>⚠ Mudat vitavi gai: ${p.overdueCount} bill, ${inr(p.overdueAmount)}` : '') + (p.rows.length ? '<br>' + p.rows.slice(0, 8).map(x => `• ${esc(x.vendor)} – ${inr(x.left)}`).join('<br>') : '');
  }
  // sales / profit / purchase by period
  if ((W('sales') || W('profit') || W('purchase')) && !(cat0 && !W('profit') && !/vechan|sales|વેચાણ|बिक्री/i.test(t))) {
    if (!a) return needAdmin();
    if (W('lastm') || (W('month') && !W('today'))) {
      const lm = W('lastm'), d = await api('dash', { period: lm ? 'lastmonth' : 'month' }, { loader: false });
      const dl = lm ? null : await api('rep.daily', {}, { loader: false }).catch(() => null);
      let s = `📅 ${lm ? 'Gaya mahine' : 'Aa mahine'}: Kharidi <b>${inr(d.cards.totalPurchase)}</b>`;
      if (dl && dl.month) s += `<br>Nafo: <b>${inr(dl.month.profit)}</b>` + (dl.month.target ? `<br>Target ${inr(dl.month.target)} – ${dl.month.pct}% puru, ${inr(dl.month.remaining)} baki (${dl.month.daysLeft} divas)` : '') + AI_DLV;
      else if (W('profit')) s += '<br>Gaya mahina no nafo ERP ma alag thi malto nathi.';
      return s;
    }
    const d = await api('dash', { period: 'month' }, { loader: false }), day = W('yest') ? d.today.yesterday : d.today.today, lbl = W('yest') ? 'Gaikale' : 'Aaje';
    const parts = [];
    
    if (W('profit')) parts.push(`Nafo <b>${inr(day.profit)}</b>`);
    if (W('purchase')) parts.push(`Kharidi <b>${inr(day.purchase)}</b>`);
    return `📊 ${lbl}: ` + (parts.join(' · ') || '-') + (W('profit') ? '<br><small>ℹ Jena kharid bhav ERP ma nathi, te product no nafo ama ganayo nathi.</small>' : '');
  }
  if (W('low')) {
    const r = await api('stock.list', { low: 1, size: 30 }, { loader: false });
    return r.rows.length ? `⚠ Ochho stock (${r.total}):<br>` + r.rows.slice(0, 15).map(x => `• ${esc(x.Name)} – ${x.stock.available} baki`).join('<br>') : '✅ Koi item ochho nathi.';
  }
  // category or product stock
  const cat = aiCatFor(t), q = aiClean(t), nonAscii = /[^\x00-\x7F]/.test(t);
  if (nonAscii && !cat) return 'Mane samjanyu nahi 🙏';
  if (cat || W('stock')) {
    const rest = cat ? aiClean(q.replace(new RegExp(Object.values(AI_CAT).map(r => r.source).join('|'), 'ig'), ' ').replace(new RegExp(cat, 'ig'), ' ')) : q;
    const r = await api('stock.list', Object.assign({ size: 100 }, cat ? { category: cat } : {}, rest && rest.length > 1 ? { q: rest } : {}), { loader: false });
    const avail = r.rows.filter(x => x.stock.available > 0);
    if (!cat && !rest) return `📦 Kul stock: <b>${r.totals.physical}</b> nang (${r.totals.available} vechva mate taiyar, ${r.total} product)`;
    if (!r.rows.length) return 'Mane samjanyu nahi';   /* a word was not understood: never say "stock is empty" because of that */
    const n = avail.reduce((s, x) => s + x.stock.available, 0);
    return `📦 ${esc(cat || rest)}: <b>${n}</b> nang available` + (avail.length ? '<br>' + avail.slice(0, 15).map(x => `• ${esc(x.Name)} – ${x.stock.available}`).join('<br>') : '') + (r.total > 100 ? '<br><small>(pehla 100 product joya)</small>' : '');
  }
  if (q.length > 2) {   // last try: treat as a product name
    const r = await api('stock.list', { q, size: 20 }, { loader: false });
    if (r.rows.length) return `📦 "${esc(q)}":<br>` + r.rows.slice(0, 10).map(x => `• ${esc(x.Name)} – ${x.stock.available} available`).join('<br>');
  }
  return 'Mane samjanyu nahi 🙏 ' + aiHelp();
}
const aiHelp = () => 'Aavu kaho:<br>• <b>Service kholo</b> · POS kholo · Quotation kholo · <b>Navo job</b> · Photo vagar na · Mail bills<br>• Aaj nu vechan? · Aaj no nafo? · Gaikale nu vechan?<br>• Aa mahine nu vechan / nafo? · Gaya mahine?<br>• Ketla laptop chhe? · Dell 5420 ketla chhe? · Kul stock?<br>• Ochho stock? · Udhar ketlu baki? · Vendor ne ketla aapvana?';
const AI_CHIPS = [['🛠 Service kholo', 'service kholo'], ['➕ Navo job', 'navo job'], ['🧾 POS kholo', 'pos kholo'], ['Aaj nu vechan', 'aaj nu vechan'], ['Aaj no nafo', 'aaj no nafo'], ['Aa mahino', 'aa mahine nu vechan ane nafo'], ['Laptop ketla?', 'ketla laptop che'], ['Kul stock', 'kul stock'], ['Ochho stock', 'ochho stock'], ['Udhar baki', 'udhar ketlu baki'], ['Vendor baki', 'vendor ne ketla aapvana baki']];
const AI_LOG = [];   /* conversation history (kept while the app is open) */
const aiPlain = h => String(h || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
let AI_FC = { t: 0, v: '' };
async function aiFacts() {   /* live ERP facts for the AI (money only for admin) */
  if (Date.now() - AI_FC.t < 60000) return AI_FC.v;
  const a = isAdmin(), o = [], safe = p => p.catch(() => null);
  const [d, dl, ops, low] = await Promise.all([safe(api('dash', { period: 'month' }, { loader: false })), a ? safe(api('rep.daily', {}, { loader: false })) : null, a ? safe(api('dash.ops', { full: 1 }, { loader: false })) : null, safe(api('stock.list', { low: 1, size: 12 }, { loader: false }))]);
  if (d && d.cards) o.push(`Catalogue: ${d.cards.totalProducts} products, total stock ${d.cards.totalStock} units.`);
  if (a) { const os = await safe(AI_SRC.orders()); if (os) { const k = n => { const x = new Date(); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }, sum = f => { const l = os.filter(z => /^(Reserved|Processing|Ready|Delivered)$/.test(z.status) && String(z.date).startsWith(f)); return `Rs ${l.reduce((s, z) => s + (+z.total || 0), 0)} in ${l.length} bills`; }; o.push(`Sales bills made in ERP: today ${sum(k(0))}; yesterday ${sum(k(-1))}; this month ${sum(k(0).slice(0, 7))}. Unpaid (baki) on sales bills Rs ${os.reduce((s, z) => s + bakiOf(z), 0)}.`); } }
  if (a && d && d.today) { const t = d.today.today || {}, y = d.today.yesterday || {}; o.push(`Purchase: today Rs ${t.purchase}, yesterday Rs ${y.purchase}` + (d.cards ? `, this month Rs ${d.cards.totalPurchase}` : '') + '.'); }
  if (dl && dl.month) o.push(`Month profit Rs ${dl.month.profit} (counts ONLY bills marked Delivered; most bills are still Reserved, so say this)` + (dl.month.target ? `, target Rs ${dl.month.target}, ${dl.month.pct}% done, Rs ${dl.month.remaining} remaining, ${dl.month.daysLeft} days left.` : '.'));
  if (ops && ops.receivables) o.push(`Customer udhar total Rs ${ops.receivables.total} (${ops.receivables.count} customers): ` + (ops.receivables.rows || []).slice(0, 8).map(x => `${x.name} Rs ${x.left}`).join(', '));
  if (ops && ops.payables) o.push(`Vendor payable total Rs ${ops.payables.total} (${ops.payables.count} bills): ` + (ops.payables.rows || []).slice(0, 8).map(x => `${x.vendor} Rs ${x.left}`).join(', '));
  if (low && low.rows) o.push(`Low stock items (${low.total}): ` + low.rows.slice(0, 12).map(x => `${x.Name} ${x.stock.available}`).join(', '));
  AI_FC = { t: Date.now(), v: o.join('\n') }; return AI_FC.v;
}
const aiLangOf = t => /[઀-૿]/.test(t) ? 'gu-IN' : /[ऀ-ॿ]/.test(t) ? 'hi-IN' : 'en-IN';
const AI_BARS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
function Chat() {
  const sr = window.SpeechRecognition || window.webkitSpeechRecognition, ss = window.speechSynthesis;
  const ld = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
  const [, bump] = useState(0), [q, setQ] = useState(''), [lang, setLang] = useState(() => ld('ccAiLang', 'gu-IN')), [mic, setMic] = useState(false), [interim, setInterim] = useState(''), [speaking, setSpeaking] = useState(false), [busy, setBusy] = useState(false);
  const [mute, setMute] = useState(() => ld('ccAiMute', '0') === '1'), [rate, setRate] = useState(() => +ld('ccAiRate', '1')), [cont, setCont] = useState(() => ld('ccAiCont', '0') === '1'), [needKey, setNeedKey] = useState(false), [kv, setKv] = useState(''), [noVoice, setNoVoice] = useState(false);
  const box = useRef(null), rec = useRef(null), alive = useRef(true), contR = useRef(cont), muteR = useRef(mute), rateR = useRef(rate), langR = useRef(lang);
  contR.current = cont; muteR.current = mute; rateR.current = rate; langR.current = lang;
  const sv = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [AI_LOG.length, busy, interim]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; try { ss && ss.cancel(); } catch (e) { } try { rec.current && rec.current.abort(); } catch (e) { } }; }, []);
  const stopSpeak = () => { try { ss && ss.cancel(); } catch (e) { } setSpeaking(false); };
  const listen = () => {
    if (!sr) return toast('Aa browser ma bolvanu nathi. Chrome vapro.', 'bad');
    stopSpeak(); try { rec.current && rec.current.abort(); } catch (e) { }
    const r = new sr(); rec.current = r; r.lang = langR.current; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1; let fin = '', last = '';
    sv('ccAiLang', langR.current); setMic(true); setInterim('');
    r.onresult = e => { let it = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const x = e.results[i]; if (x.isFinal) fin += x[0].transcript; else it += x[0].transcript; } last = fin + it; if (alive.current) setInterim(last); };
    r.onerror = e => { if (e.error === 'not-allowed') toast('Mic ni permission aapo (Allow)', 'bad'); else if (e.error !== 'aborted' && e.error !== 'no-speech') toast('Avaj na sambhlayo, farithi bolo', 'bad'); };
    r.onend = () => { if (!alive.current) return; setMic(false); setInterim(''); const v = (fin || last).trim(); if (v) ask(v); };
    try { r.start(); } catch (e) { setMic(false); }
  };
  const afterAnswer = () => { if (alive.current && contR.current && sr) setTimeout(() => alive.current && contR.current && listen(), 400); };
  const speak = (text, done) => {
    if (!ss || muteR.current || !text) return done && done();
    try {
      ss.cancel(); const L = aiLangOf(text), u = new SpeechSynthesisUtterance(text); u.lang = L; u.rate = rateR.current;
      const vs = ss.getVoices() || [], v = vs.find(x => String(x.lang).replace('_', '-').toLowerCase().startsWith(L.slice(0, 2).toLowerCase()) && String(x.lang).replace('_', '-').toLowerCase().includes(L.slice(3).toLowerCase())) || vs.find(x => String(x.lang).toLowerCase().startsWith(L.slice(0, 2)));
      if (v) u.voice = v; else if (vs.length && L !== 'en-IN') setNoVoice(true);
      u.onstart = () => alive.current && setSpeaking(true); u.onend = u.onerror = () => { if (alive.current) setSpeaking(false); done && done(); };
      ss.speak(u);
    } catch (e) { done && done(); }
  };
  const ask = async v => {
    v = String(v || '').trim(); if (!v) return;
    if (!isAdmin()) return;
    stopSpeak(); const hist = AI_LOG.filter(x => x.t && x.ai).slice(-8).map(x => ({ r: x.me ? 'user' : 'model', t: x.t }));   /* only earlier AI talk goes to the AI, never ERP / customer answers */
    const mine = { me: true, h: esc(v), t: v }, row = { h: '…', t: '' }; AI_LOG.push(mine, row); setBusy(true); bump(n => n + 1);
    let show = '', say = '', nav = false, ex = null;
    try {
      const nv = aiNav(v), rule = nv ? await aiAnswer(v) : ''; nav = !!nv;
      if (nav) show = rule; else if (AI_W.help.test(v)) show = aiHelp();
      else if ((ex = await aiExact(v))) show = ex.h;                       /* exact ERP answer, shown as it is */
      else { const r0 = await aiAnswer(v); if (!/^Mane samjanyu nahi/.test(r0)) show = r0; }
    } catch (e) { show = '⚠ ERP mathi jawab na malyo: ' + esc(e.message); }
    if (!show) {
      try {
        const body = { msgs: hist.concat([{ r: 'user', t: v }]), facts: await aiFacts().catch(() => '') }; let r; try { r = await api('ai.chat', body, { loader: false }); } catch (e) { if (/Network/i.test(e.message)) r = await api('ai.chat', body, { loader: false }); else throw e; }
        if (r.nokey) { if (alive.current) setNeedKey(true); show = 'AI chalu karva mate Gemini key nakho (niche).'; }
        else { say = r.say; show = esc(r.show).replace(/\n/g, '<br>'); mine.ai = row.ai = true; }
      } catch (e) { show = '⚠ ' + esc(e.message); }
    } else if (!nav) say = aiPlain(show).split('\n')[0].replace(/[^\w\s₹.,:%()-]/g, ' ').slice(0, 220);
    row.h = show; row.t = aiPlain(show).slice(0, 700); setBusy(false); if (alive.current) bump(n => n + 1);
    if (say && !nav) speak(say, afterAnswer); else afterAnswer();
  };
  const saveKey = async () => { try { await api('ai.key.save', { key: kv.trim() }, { rid: rid(), loader: true }); setKv(''); setNeedKey(false); toast('AI key save thai. Farithi puchho.'); } catch (e) { toast(e.message, 'bad'); } };
  const NV = '#07122b', NB = '#38bdf8';
  return <Box sx={{ bgcolor: NV, color: '#e6f0ff', borderRadius: 3, p: 1.5, '@keyframes ccw': { '0%,100%': { height: '6px' }, '50%': { height: '30px' } } }}>
    <Box ref={box} onClick={e => { const k = e.target.closest && e.target.closest('[data-open]'); if (!k) return; const d = k.getAttribute('data-open'), i = d.indexOf(':'), f = AI_GO[d.slice(0, i)]; if (f) f(d.slice(i + 1)); }} sx={{ height: '42vh', overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 1, pr: .5 }}>
      <Box sx={{ border: '1px solid #1e3a8a', borderRadius: 2, px: 1.5, py: 1, fontSize: 14, color: '#9ec5ff' }}>Namaste Yogesh! Gujarati, Hindi ke English ma puchho — lakhi ne ke 🎤 boli ne.</Box>
      {AI_LOG.map((x, i) => <Box key={i} sx={{ alignSelf: x.me ? 'flex-end' : 'flex-start', background: x.me ? 'linear-gradient(135deg,#0ea5e9,#2563eb)' : '#0f1f45', border: x.me ? 'none' : '1px solid #1e3a8a', color: '#fff', px: 1.5, py: 1, borderRadius: 3, maxWidth: '92%', lineHeight: 1.5, fontSize: 15 }} dangerouslySetInnerHTML={{ __html: x.h }} />)}
      {interim && <Box sx={{ alignSelf: 'flex-end', border: `1px dashed ${NB}`, color: NB, px: 1.5, py: .8, borderRadius: 3, maxWidth: '92%' }}>🎤 {interim}</Box>}
    </Box>
    {(mic || speaking) && <Stack direction="row" gap={.5} justifyContent="center" alignItems="center" sx={{ height: 36, my: .5 }}>{AI_BARS.map(k => <Box key={k} sx={{ width: 5, borderRadius: 3, bgcolor: mic ? NB : '#22c55e', height: '6px', animation: `ccw ${0.6 + (k % 4) * .15}s ease-in-out ${k * .05}s infinite` }} />)}<Box sx={{ ml: 1, fontSize: 13, color: mic ? NB : '#86efac' }}>{mic ? 'Sambhlu chhu…' : 'Bolu chhu…'}</Box></Stack>}
    {needKey && <Box sx={{ my: 1, p: 1.2, border: '1px solid #f59e0b', borderRadius: 2 }}>
      {isAdmin() ? <><Box sx={{ fontSize: 13, mb: .8 }}>Natural AI mate free Gemini key ek var nakho (aistudio.google.com/apikey ma free banay):</Box><Stack direction="row" gap={1}><TextField size="small" fullWidth type="password" autoComplete="off" placeholder="Key paste karo (Ctrl+V)" value={kv} onChange={e => setKv(e.target.value)} sx={{ input: { color: '#fff' } }} /><Button variant="contained" onClick={saveKey} disabled={!kv.trim()}>Save</Button></Stack></> : <Box sx={{ fontSize: 13 }}>AI chalu karva Owner e Gemini key nakhvi padse.</Box>}</Box>}
    {noVoice && <Alert severity="warning" sx={{ my: 1 }} onClose={() => setNoVoice(false)}>Aa device ma Gujarati avaj nathi. Phone: Settings → Text-to-speech → Gujarati download karo. Tya sudhi jawab lakhelo dekhase.</Alert>}
    <Stack direction="row" flexWrap="wrap" gap={.8} sx={{ my: 1 }}>{AI_CHIPS.filter(c => isAdmin() || !/vechan|nafo|mahino|baki/.test(c[1])).map(c => <Button key={c[1]} size="small" variant="outlined" onClick={() => ask(c[1])} sx={{ color: '#9ec5ff', borderColor: '#1e3a8a' }}>{c[0]}</Button>)}</Stack>
    <Stack direction="row" gap={1} sx={{ mb: 1 }}>
      <TextField fullWidth size="small" placeholder="Lakho: RAM ketli chhe? / Customer nu naam / aaj nu vechan" autoComplete="off" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { ask(q); setQ(''); } }} sx={{ input: { color: '#fff' }, '& fieldset': { borderColor: '#1e3a8a' } }} />
      <Button variant="contained" onClick={() => { ask(q); setQ(''); }}>➤</Button>
    </Stack>
    <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
      {sr && <Button variant="contained" onClick={() => mic ? (() => { try { rec.current && rec.current.stop(); } catch (e) { } })() : listen()} sx={{ flex: 1, minWidth: 130, py: 1.2, fontSize: 16, background: mic ? '#dc2626' : 'linear-gradient(135deg,#0ea5e9,#2563eb)', boxShadow: `0 0 14px ${NB}` }}>{mic ? '⏹ Bandh (sambhlu chhu)' : '🎤 Bolo'}</Button>}
      {speaking && <Button variant="outlined" color="warning" onClick={stopSpeak}>⏹ Avaj bandh</Button>}
      <Select size="small" value={lang} onChange={e => { setLang(e.target.value); sv('ccAiLang', e.target.value); }} sx={{ color: '#fff', '& fieldset': { borderColor: '#1e3a8a' } }}><MenuItem value="gu-IN">ગુજ</MenuItem><MenuItem value="hi-IN">हिं</MenuItem><MenuItem value="en-IN">Eng</MenuItem></Select>
    </Stack>
    <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ mt: 1, fontSize: 13 }}>
      <Button size="small" variant={mute ? 'contained' : 'outlined'} color={mute ? 'error' : 'info'} onClick={() => { const m = !mute; setMute(m); sv('ccAiMute', m ? '1' : '0'); if (m) stopSpeak(); }}>{mute ? '🔇 Mute' : '🔊 Avaj chalu'}</Button>
      <Select size="small" value={rate} onChange={e => { setRate(+e.target.value); sv('ccAiRate', e.target.value); }} sx={{ color: '#fff', fontSize: 13, '& fieldset': { borderColor: '#1e3a8a' } }}><MenuItem value={0.8}>Dhimu</MenuItem><MenuItem value={1}>Normal</MenuItem><MenuItem value={1.25}>Jadapi</MenuItem></Select>
      <Button size="small" variant={cont ? 'contained' : 'outlined'} onClick={() => { const c = !cont; setCont(c); sv('ccAiCont', c ? '1' : '0'); }}>{cont ? '🔁 Satat vaat: ON' : '🔁 Satat vaat: OFF'}</Button>
      <Button size="small" variant="text" onClick={() => { AI_LOG.length = 0; stopSpeak(); bump(n => n + 1); }} sx={{ color: '#9ec5ff' }}>🗑 Clear</Button>
    </Stack>
  </Box>;
}
export function openAssistant() { if (!isAdmin()) return toast('🔒 Assistant fakt Admin mate chhe.', 'bad'); const d = openDialog('🤖 C COMPUTER Assistant', () => <Chat />, { maxWidth: 'sm', onClose: () => { AI.close = null; } }); AI.close = d.close; }
