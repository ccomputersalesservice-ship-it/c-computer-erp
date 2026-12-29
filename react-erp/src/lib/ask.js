/* ===== Assistant answers straight from the ERP (exact numbers, no AI). Read only. Pure functions: data comes in through `src`, so it can be tested.
   askErp(text, src) -> null (not this kind of question) | { h: html, priv: true when it holds customer details (never sent to the AI) } ===== */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = n => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const W = s => new Set(s.split(/\s+/).filter(Boolean));
/* words that only carry the question, never a product or a customer name */
const STOP = W(`ketala ketali ketalun ketalu ketalo kitane kitani kitana kitni nun a chhu chhi ketla ketlu ketli ketlo kitna kitne kitni how many much che chhe chhu hai he is are there stock stok maal mal ma maa mein me ne na ni nu no nai nahi nathi and ane aur the a an of for to thi se ke ka ki ko
 available kul bhdu bdhu bdhi bdha bhadu badho badhu badha badhi total kaho kahe batao batav batavo batavjo bataav show dekhad dekhado dekhadi apo aapo ap apjo what which who kon kone kona kyare kya kyan shu su in aapna apna apni apde aapde mara maro mari mare mera amare amara amari shop dukan
 nang piece pieces pcs pic nos unit units hmna hamna hmana hamana hamda hamnaa atyare atiyare abhi abi now currently right padi padya padyu pdya pdyu pade hoy hoi hse hase hashe raheli rahela baki baaki bakaya left remaining
 please pls plz jara zara ok okay hello hi hey bhala janavo janva joiye joie joi jova joyu juo karo kari karvo mate vishe vise details detail vigat info mahiti list badhe item items product products saman vastu tenu tena teni tene aa te e pan j bhi hi kem cho chho good morning evening night thanks thank you aabhar bhai yogesh yogeshbhai`);
const SALE = W('sale sales sell selling sold sell vechan vechaan vechyu vechyo vechu vechi vechai vechay vechaya vechayu vechayo vechayi vechela veche bikri bechan becha beche bikra bika biki bika bill bills billing order orders lidhu lidha lidhi lidhel kharidyu');
const BUY = W('purchase purchased purchese pruchase kharidi kharid buy bought inward');
const DUE = W('udhar udhaar udhari baki baaki bakaya outstanding receivable due dues lena leva levana');
const VEND = W('vendor vendors supplier dealer');
const CUST = W('customer customers grahak grahako party client');
const PROFIT = W('profit nafo nafa naffo munafa munafo kamai kamani margin');
const LOW = W('low ochho ocho ochha khatam khalas reorder');
const TIME = W('ajanun ajnun ajnu aajnu today aaj aaje aje aj yesterday kale kaale gaikale gaikal gai kal month mahino mahina mahine mahinanu mahinama monthly week athvadiyu athvadiya athvadiye hafta hafte gaya gayo gya last pichhla pichle chhella chella year varsh sal divas divasnu roj this current');
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const SYN = { rem: 'ram', raim: 'ram', laipatop: 'laptop', laiptop: 'laptop', remm: 'ram', laptops: 'laptop', leptop: 'laptop', labtop: 'laptop', harddisk: 'hdd', keybord: 'keyboard', kibord: 'keyboard', moniter: 'monitor', cabinate: 'cabinet', cabinat: 'cabinet', prosessor: 'processor', prossesor: 'processor', printar: 'printer', maus: 'mouse', camera: 'cctv', cpu: 'processor', graphics: 'graphic', gpu: 'graphic', mobo: 'motherboard', led: 'monitor', hardisk: 'hdd' };
/* what a common word really means. Goes by the product NAME, because the ERP categories are mixed up (cables are filed under Laptop, a motherboard under RAM).
   [must have, must not have]; the "must not" part is skipped when the user typed such a word himself ("laptop battery"). Order = which word leads. */
const SYS = '\\bi[3579]\\b|ryzen';
const MEAN = {
  ram: [/\bram\b|\bddr\d/, new RegExp('mother ?board|\\bmbd?\\b|graphic|\\bgt\\b|' + SYS)],
  ssd: [/\bssd\b/, new RegExp('enclosure|\\bcase\\b|caddy|cable|' + SYS)],
  hdd: [/\bhdd\b|hard ?disk/, new RegExp('enclosure|\\bcase\\b|casing|pouch|caddy|cable|\\bssd\\b|' + SYS)],
  motherboard: [/mother ?board|\bmbd?\b/, /repair/],
  graphic: [/graphic|\bgt\b|\bgtx\b|\brtx\b/, /mother ?board/],
  processor: [/processor|\bcpu (intel )?(core )?i[3579]\b|\bi[3579]\b.*\bcpu\b/, /\bfan\b|cooler/],
  monitor: [/monitor|moniter|\bled\b/, /stand|mount|cable|light|strip|\btv\b/],
  printer: [/printer/, /cable|sticker/],
  keyboard: [/keybo?a?rd|\bcombo\b/, /laptop|sticker/],
  mouse: [/\bmouse\b|\bcombo\b/, /\bpad\b/],
  laptop: [/\blaptop\b|\bused\b.*\bi[3579]\b/, /batter|\bbag\b|cable|adapt|charger|keybo?a?rd|repring|repair|stand|screen|^ (evm |ccs )?ram\b|laptop ram|ddr\d laptop/]
};
const DEAD = { Cancelled: 1, Deleted: 1, Returned: 1 };

export const norm = s => ' ' + String(s || '').toLowerCase().replace(/(\d)\s+(gb|tb|mb|mtr|meter|inch|w|v)\b/g, '$1$2').replace(/\bddr\s*-?\s*(\d)/g, 'ddr$1').replace(/[^a-z0-9.]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
const toksOf = t => norm(String(t || '').replace(/hard\s+disk/gi, 'hdd').replace(/mother\s+board/gi, 'motherboard').replace(/[?!,।]/g, ' ').replace(/\.(\s|$)/g, ' ')).trim().split(' ').filter(Boolean).map(w => SYN[w] || w);
const hit = (hay, t) => t.length <= 3 && !/\d/.test(t) ? hay.includes(' ' + t + ' ') : /^\d+$/.test(t) ? hay.includes(' ' + t + ' ') : hay.includes(t.length <= 4 && /^\d/.test(t) ? ' ' + t : t);
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

export function periodOf(toks, text, now) {
  const T = now || new Date(), day = n => { const d = new Date(T); d.setDate(d.getDate() + n); return ymd(d); }, has = (...w) => w.some(x => toks.includes(x)), y = T.getFullYear(), m = T.getMonth();
  const dm = String(text || '').toLowerCase().match(/\b(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/);
  if (dm) { let d = new Date(y, MON.indexOf(dm[2]), +dm[1]); if (d > T) d = new Date(y - 1, MON.indexOf(dm[2]), +dm[1]); const k = ymd(d); return { from: k, to: k, lbl: dm[1] + ' ' + dm[2][0].toUpperCase() + dm[2].slice(1) }; }
  const last = has('gaya', 'gayo', 'gya', 'last', 'pichhla', 'pichle', 'chhella', 'chella'), mon = has('month', 'mahino', 'mahina', 'mahine', 'mahinanu', 'mahinama', 'monthly'), wk = has('week', 'athvadiyu', 'athvadiya', 'athvadiye', 'hafta', 'hafte');
  if (mon && last) return { from: ymd(new Date(y, m - 1, 1)), to: ymd(new Date(y, m, 0)), lbl: 'Gaya mahine' };
  if (mon) return { from: ymd(new Date(y, m, 1)), to: ymd(T), lbl: 'Aa mahine' };
  if (wk) return { from: day(-6), to: day(0), lbl: 'Chhella 7 divas ma' };
  if (has('year', 'varsh', 'sal')) return last ? { from: (y - 1) + '-01-01', to: (y - 1) + '-12-31', lbl: 'Gaya varshe' } : { from: y + '-01-01', to: ymd(T), lbl: 'Aa varshe' };
  if (has('yesterday', 'kale', 'kaale', 'gaikale', 'gaikal', 'kal')) return { from: day(-1), to: day(-1), lbl: 'Gaikale' };
  if (has('today', 'aaj', 'aaje', 'aje', 'aj', 'ajanun', 'ajnun', 'ajnu', 'aajnu')) return { from: day(0), to: day(0), lbl: 'Aaje' };
  return null;
}

/* find products for the words; words that exist in no product are reported, never silently searched */
export function findProducts(toks, prods) {
  const P = prods.map(p => ({ p, name: norm(p.name), hay: norm([p.name, p.brand, p.model, p.cat].join(' ')) }));
  const lead = Object.keys(MEAN).find(k => toks.includes(k)), own = lead && toks.some(t => t !== lead && MEAN[lead][1].test(' ' + t + ' '));
  const ok = (x, t) => MEAN[t] ? MEAN[t][0].test(x.name) && (t !== lead || own || !MEAN[t][1].test(x.name)) : hit(x.hay, t);
  const known = [], unknown = [];
  toks.forEach(t => (P.some(x => ok(x, t)) ? known : unknown).push(t));
  let rows = known.length ? P.filter(x => known.every(t => ok(x, t))).map(x => x.p) : [], near = false;
  if (!rows.length && known.length > 1) {      /* every word exists, but not together in one product: show the closest ones and say so */
    const sc = P.map(x => ({ x, n: known.filter(t => ok(x, t)).length })), mx = Math.max(...sc.map(y => y.n));
    if (mx * 2 >= toks.length) { rows = sc.filter(y => y.n === mx).map(y => y.x.p); near = true; }
  }
  return { rows, known, unknown, near };
}
const NAMEX = W('bhai bhaiya ben bahen sir medam madam ji');
export function matchName(name, toks) {
  const snd = x => x.replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/([a-z])\1/g, '$1');    /* "dip" (typed in Gujarati) = "Deep" */
  const h = ' ' + snd(String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()) + ' ', j = h.replace(/ /g, ''); toks = toks.map(snd);
  const core = toks.filter(t => !NAMEX.has(t)), use = core.length ? core : toks;
  return use.length > 0 && use.some(t => t.length >= 3) && use.every(t => (t.length <= 2 ? h.includes(' ' + t + ' ') : h.includes(' ' + t) || (t.length >= 5 && j.includes(t))));
}
export const bakiOf = o => { const nt = String(o.note || ''), m = nt.match(/BAKI\s+([\d.]+)/), p = nt.match(/Pay:\s*([^·|]+)/i); if (DEAD[o.status]) return 0; if (m) return +m[1]; return p && /baki|udhar|credit/i.test(p[1]) ? (+o.total || 0) : 0; };
const link = (k, id, txt) => `<a data-open="${k}:${esc(id)}" style="color:#7dd3fc;text-decoration:underline;cursor:pointer">${esc(txt)}</a>`;
const dt = d => { const m = String(d || '').match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? (+m[3]) + ' ' + MON[+m[2] - 1].replace(/^./, c => c.toUpperCase()) + ' ' + m[1] : ''; };
const noteOf = u => u.length ? `<br><small>⚠ "${esc(u.join(' '))}" mane na malyu, etle e shabd vagar shodhyu.</small>` : '';

function stockAns(f) {
  if (f.near) return `🔎 "${esc(f.known.concat(f.unknown).join(' ').toUpperCase())}" barabar avu product malyu nathi. Milta product:<br>` + f.rows.slice().sort((a, b) => (+b.available || 0) - (+a.available || 0)).slice(0, 10).map(p => `• ${link('prod', p.id, p.name)} – <b>${+p.available || 0}</b>`).join('<br>');
  const s = f.rows.map(p => ({ p, a: +p.available || 0 })).sort((x, y) => y.a - x.a), inS = s.filter(x => x.a > 0), n = inS.reduce((q, x) => q + x.a, 0), res = f.rows.reduce((q, p) => q + (+p.reserved || 0), 0), nm = f.known.join(' ').toUpperCase();
  if (!n) return `📦 ${esc(nm)}: hamna <b>vechva mate ek pan nang nathi</b> (${f.rows.length} product chhe, badha ma 0).` + (res ? ` ${res} nang bill ma Reserved chhe.` : '') + noteOf(f.unknown);
  return `📦 ${esc(nm)}: <b>${n} nang</b> vechva mate chhe (${inS.length} product)` + (res ? ` · ${res} Reserved` : '') + '<br>' + inS.slice(0, 20).map(x => `• ${link('prod', x.p.id, x.p.name)} – <b>${x.a}</b>`).join('<br>') + (inS.length > 20 ? `<br>… bija ${inS.length - 20} product` : '') + noteOf(f.unknown);
}
/* sales = billed orders, the same rule as the Dashboard (Reserved / Processing / Ready / Delivered); not-yet-Delivered ones are said openly */
const SOLD = { Reserved: 1, Processing: 1, Ready: 1, Delivered: 1 };
const undel = os => { const n = os.filter(o => o.status !== 'Delivered').length; return n ? `<br><small>ℹ Ama thi ${n} bill nu status haju "Delivered" nathi.</small>` : ''; };

async function custAns(toks, src, orders, onlyDue) {
  const mob = toks.find(t => /^\d{5,12}$/.test(t)), isMe = o => mob ? String(o.mobile || '').includes(mob.slice(-10)) : matchName(o.customer || o.name, toks);
  const os = orders.filter(o => o.status !== 'Deleted' && isMe(o)), by = {};
  const add = (name, mobile) => { const k = String(mobile || '').slice(-10) || String(name || '').trim().toLowerCase(); return by[k] = by[k] || { name, mobile, os: [], br: [] }; };
  os.forEach(o => add(o.customer, o.mobile).os.push(o));
  const words = toks.filter(t => !NAMEX.has(t)), keys = mob ? [mob.slice(-10)] : (words.length ? words : toks).filter(t => t.length >= 3).sort((a, b) => b.length - a.length).slice(0, 2);
  const many = fn => Promise.all(keys.map(k => fn(k).catch(() => []))).then(a => a.flat().filter(Boolean)), [cs, br] = await Promise.all([many(src.customers), many(src.builds)]);
  (cs || []).filter(c => isMe({ name: c.name, mobile: c.mobile })).forEach(c => { add(c.name, c.mobile).id = c.id; });
  const seen = {}; (br || []).filter(b => b.recId && !seen[b.recId] && isMe({ name: b.customer, mobile: b.mobile }) && (seen[b.recId] = 1)).forEach(b => {
    const same = Object.values(by).find(x => String(x.name || '').trim().toLowerCase() === String(b.customer || '').trim().toLowerCase()); (same || add(b.customer, b.mobile)).br.push(b);
  });
  const list = Object.values(by); if (!list.length) return null;
  const h = list.slice(0, 6).map(c => {
    const live = c.os.filter(o => !DEAD[o.status]), due = live.reduce((s, o) => s + bakiOf(o), 0), tot = live.reduce((s, o) => s + (+o.total || 0), 0), np = live.filter(o => !(+o.total)).length;
    return `👤 ${c.id ? link('cust', c.id, c.name) : '<b>' + esc(c.name || '-') + '</b>'}${c.mobile ? ' · ' + esc(c.mobile) : ''}<br>` + (live.length ? `${live.length} bill · kul <b>${inr(tot)}</b> · baki <b>${inr(due)}</b>` + (np ? ` <small>(${np} bill ma bhav nakhyo nathi)</small>` : '') : 'Sales bill nathi.') +
      (onlyDue ? live.filter(o => bakiOf(o) > 0) : c.os).slice(0, 8).map(o => `<br>• ${link('ord', o.orderId, o.orderId)} · ${dt(o.date)} · ${esc(o.first || '')}${o.items > 1 ? ' +' + (o.items - 1) : ''} · ${inr(o.total)} · ${esc(o.status)}${bakiOf(o) ? ' · baki ' + inr(bakiOf(o)) : ''}`).join('') +
      c.br.slice(0, 5).map(b => `<br>🖥 ${link('brec', b.recId, b.recId)} Build Record${b.date ? ' · ' + dt(b.date) : ''}`).join('');
  }).join('<br><br>') + (list.length > 6 ? `<br><br>… bija ${list.length - 6} customer. Pura naam ke mobile lakho.` : '');
  return h;
}

export async function askErp(text, src, now) {
  const all = toksOf(text); if (!all.length) return null;
  const has = S => all.some(t => S.has(t)), L = all.filter(t => !STOP.has(t) && !SALE.has(t) && !BUY.has(t) && !DUE.has(t) && !VEND.has(t) && !CUST.has(t) && !PROFIT.has(t) && !LOW.has(t) && !TIME.has(t));
  const per = periodOf(all, text, now); let words = per && /\d{1,2}\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(text) ? L.filter(t => !/^\d{1,2}$/.test(t) && !MON.includes(t.slice(0, 3))) : L;
  if (has(PROFIT) || has(VEND) || has(BUY)) return null;               /* the older rules answer these */
  /* 1. a serial number */
  const raw = String(text).toUpperCase().split(/[\s,?]+/).filter(t => /^[A-Z0-9][A-Z0-9\-_/]{6,}$/.test(t) && (t.match(/\d/g) || []).length >= 3 && !/^(\+?91)?[6-9]\d{9}$/.test(t) && !/^CC-(ORD|BRC|PUR|PRD|CUS)-/.test(t));
  for (const s of raw) {
    const [it, br, od] = await Promise.all([src.serials(s).catch(() => []), src.builds(s).catch(() => []), src.ordersBy(s).catch(() => [])]);
    const o1 = (it || []).slice(0, 5), b1 = (br || []).filter(b => b.recId).slice(0, 5), d1 = (od || []).filter(o => o.status !== 'Deleted').slice(0, 5);
    if (o1.length || b1.length || d1.length) return { priv: true, h: `🔢 <b>${esc(s)}</b>` + o1.map(i => `<br>• ${link('item', i.id, i.name)} – ${esc(i.sub)}`).join('') + d1.map(o => `<br>🧾 ${link('ord', o.orderId, o.orderId)} · ${esc(o.customer)} · ${dt(o.date)} · ${esc(o.status)}`).join('') + b1.map(b => `<br>🖥 ${link('brec', b.recId, b.recId)} · ${esc(b.customer || '')}${b.part ? ' · ' + esc(b.part) : ''}`).join('') + (d1.length ? '' : '<br><small>Sales bill ma aa serial nathi.</small>') };
  }
  const doc = String(text).toUpperCase().match(/\bCC-(ORD|BRC)-\d+\b/); if (doc) return { priv: true, h: `📄 ${link(doc[1] === 'ORD' ? 'ord' : 'brec', doc[0], doc[0])} – kholva click karo.` };
  const mobile = words.some(t => /^(91)?[6-9]\d{9}$/.test(t));
  const needOrders = () => src.orders();
  const inPer = os => per ? os.filter(o => String(o.date).slice(0, 10) >= per.from && String(o.date).slice(0, 10) <= per.to) : os;
  /* 2. nothing specific named: totals */
  if (!words.length) {
    if (has(LOW)) return null;
    if (has(SALE) || (per && !has(DUE) && !has(CUST))) {
      const p = per || periodOf(['aaj'], '', now), os = (await needOrders()).filter(o => SOLD[o.status] && String(o.date).slice(0, 10) >= p.from && String(o.date).slice(0, 10) <= p.to);
      const tot = os.reduce((s, o) => s + (+o.total || 0), 0), due = os.reduce((s, o) => s + bakiOf(o), 0), np = os.filter(o => !(+o.total)).length;
      if (!os.length) return { h: `📊 ${p.lbl}: ERP ma ek pan Sales bill banyu nathi.` };
      return { priv: true, h: `📊 ${p.lbl}: <b>${inr(tot)}</b> nu vechan · <b>${os.length}</b> bill` + (due ? ` · ama thi baki ${inr(due)}` : '') + (np ? `<br><small>⚠ ${np} bill ma bhav nakhyo nathi.</small>` : '') + undel(os) + '<br>' + os.slice(0, 12).map(o => `• ${link('ord', o.orderId, o.orderId)} · ${esc(o.customer)} · ${inr(o.total)}`).join('<br>') + (os.length > 12 ? `<br>… bija ${os.length - 12} bill` : '') };
    }
    if (has(DUE)) {
      const by = {}; (await needOrders()).forEach(o => { const b = bakiOf(o); if (b > 0) { const k = o.mobile || o.customer, c = by[k] = by[k] || { n: o.customer, t: 0, c: 0 }; c.t += b; c.c++; } });
      const l = Object.values(by).sort((a, b) => b.t - a.t), t = l.reduce((s, c) => s + c.t, 0), crm = await src.crmDue().catch(() => null);
      return { priv: true, h: `💰 Sales bill ma baki: <b>${inr(t)}</b> (${l.length} customer)` + (l.length ? '<br>' + l.slice(0, 12).map(c => `• ${esc(c.n)} – ${inr(c.t)}`).join('<br>') : '') + (crm ? `<br><br>🛠 CRM ma udhar: <b>${inr(crm.total)}</b> (${crm.count} customer)` + ((crm.rows || []).length ? '<br>' + crm.rows.slice(0, 8).map(x => `• ${esc(x.name)} – ${inr(x.left)}`).join('<br>') : '') : '') };
    }
    if (all.some(t => /^(stock|stok|maal|mal)$/.test(t))) {
      const P = await src.products(), ph = P.reduce((s, p) => s + (+p.physical || 0), 0), av = P.reduce((s, p) => s + (+p.available || 0), 0), cat = {};
      P.forEach(p => { if (+p.available > 0) cat[p.cat || 'Other'] = (cat[p.cat || 'Other'] || 0) + (+p.available); });
      return { h: `📦 Kul stock: <b>${ph} nang</b> · vechva mate <b>${av}</b> · ${P.length} product<br>` + Object.entries(cat).sort((a, b) => b[1] - a[1]).map(([k, v]) => `• ${esc(k)} – ${v}`).join('<br>') };
    }
    return null;
  }
  if (words.length > 5 && all.some(t => /^(ketl|kitn|stock|available)/.test(t)) && words.some(t => MEAN[t])) words = words.filter(t => MEAN[t] || /^\d+(gb|tb)$|^ddr\d$|^i[3579]$/.test(t));   /* a long sentence about stock: keep the product words */
  if (has(LOW) || words.length > 5) return null;                      /* long talk, not a lookup: the AI may answer */
  /* 3. something is named: customer or product? */
  const f = mobile ? { rows: [], known: [], unknown: words } : findProducts(words, await src.products());
  const full = f.rows.length > 0 && !f.unknown.length && !f.near, qty = all.some(t => /^(stock|stok|maal|mal|ketla|ketlu|ketli|ketlo|kitna|kitne|kitni|available|nang|piece|pcs|many)$/.test(t));
  if (!(full && qty && !has(CUST) && !has(DUE) && !has(SALE))) {
    const c = full && has(SALE) && !has(CUST) ? null : await custAns(words, src, await needOrders(), has(DUE));
    if (c) return { priv: true, h: c + (full && !has(CUST) && !has(DUE) ? '<br><br>' + stockAns(f) : '') };
  }
  if (has(CUST) || has(DUE) || mobile) return { priv: true, h: `👤 "${esc(words.join(' '))}" naam / mobile no customer malyo nathi (Sales, Customer ane Build Record ma joyu).` };
  if (f.rows.length && (full || f.near || (qty || has(SALE)) && f.known.some(t => t.length >= 3 && !/^\d/.test(t)))) {
    if (!has(SALE) || f.near) return { h: stockAns(f) };
    const ids = {}; f.rows.forEach(p => { ids[p.id] = p; });
    const os = inPer(await needOrders()).filter(o => SOLD[o.status]), lines = await src.lines(os), om = {}; os.forEach(o => { om[o.orderId] = o; });
    const ls = lines.filter(l => om[l.orderId] && ids[l.productId]), by = {}; ls.forEach(l => { const r = by[l.productId] = by[l.productId] || { n: ids[l.productId].name, q: 0, a: 0 }; r.q += +l.qty || 0; r.a += (+l.qty || 0) * (+l.price || 0); });
    const r = Object.entries(by).sort((a, b) => b[1].q - a[1].q), q = r.reduce((s, x) => s + x[1].q, 0), a = r.reduce((s, x) => s + x[1].a, 0), used = [...new Set(ls.map(l => l.orderId))].map(id => om[id]), nm = f.known.join(' ').toUpperCase(), when = per ? per.lbl : 'Atyar sudhi';
    if (!q) return { h: `📊 ${when} ${esc(nm)} Sales bill ma vechayu nathi.` + noteOf(f.unknown) };
    return { h: `📊 ${when} ${esc(nm)}: <b>${q} nang</b> vechaya · <b>${inr(a)}</b> · ${used.length} bill<br>` + r.slice(0, 15).map(([id, x]) => `• ${link('prod', id, x.n)} – <b>${x.q}</b> · ${inr(x.a)}`).join('<br>') + noteOf(f.unknown) + undel(used) };
  }
  if (has(SALE) || qty || words.length <= 3 && all.length <= 5) return { priv: true, h: `🔎 "${esc(words.join(' '))}" mane ERP ma malyu nathi (product, customer, serial joya). Spelling joi lo, ke mobile number lakho.` };
  return null;
}
