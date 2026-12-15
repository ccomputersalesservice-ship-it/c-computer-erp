/* Ledger Reconciliation (Admin). Compares OUR ledger (Hisab) with the PARTY / vendor ledger.
   Privacy: files are read only inside this browser (pdf.js + SheetJS from our own site). Nothing is sent to any server or AI.
   Data safety: read-only module. It never changes Sales, Purchase, Stock, Customer or Vendor data. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, Checkbox, Chip, FormControlLabel, IconButton, MenuItem, Paper, Select, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { inr, toast } from '../lib/core.js';
import { DataTable, confirmBox } from '../lib/ui.jsx';
import { pdfLib } from '../docs/pdfparse.js';
import { fromGrid, linesToRows, compare, sample, ourAmt, partyAmt, r2 } from '../lib/ledger.js';

const C = { green: '#15803d', red: '#dc2626', orange: '#ea580c', navy: '#0b1f4d', purple: '#6d28d9' };
const ST = { matched: ['✓ Match', C.green], manual: ['✓ Hath thi match', C.green], amount: ['Amount alag', C.orange], date: ['Date alag', C.orange], uncertain: ['Confirm karo?', C.purple] };
const fd = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' }) : '-';

function loadXlsx() {
  return window.XLSX ? Promise.resolve(window.XLSX) : new Promise((ok, no) => { const e = document.createElement('script'); e.src = 'xlsx.full.min.js'; e.onload = () => ok(window.XLSX); e.onerror = () => { const e2 = document.createElement('script'); e2.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'; e2.onload = () => ok(window.XLSX); e2.onerror = () => no(new Error('Excel reader load na thayu')); document.head.appendChild(e2); }; document.head.appendChild(e); });
}
async function pdfLines(file) {
  await pdfLib();
  const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise, out = [];
  for (let n = 1; n <= Math.min(pdf.numPages, 80); n++) {
    const tc = await (await pdf.getPage(n)).getTextContent(), rows = [];
    tc.items.forEach(it => { if (!it.str || !it.str.trim()) return; const y = it.transform[5]; let r = rows.find(q => Math.abs(q.y - y) < 3); if (!r) { r = { y, it: [] }; rows.push(r); } r.it.push({ x: it.transform[4], s: it.str }); });
    rows.sort((a, b) => b.y - a.y).forEach(r => { r.it.sort((a, b) => a.x - b.x); out.push(r.it.map(i => i.s).join(' ')); });
  }
  return out;
}
async function readLedger(files) {
  const all = { rows: [], opening: null, closing: null, note: '', files: [] };
  for (const f of files) {
    let r;
    if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
      const lines = await pdfLines(f);
      if (!lines.length) { all.note += f.name + ': aa scan karelo PDF che (andar text nathi). Hisab mathi Excel export kari upload karo. '; continue; }
      r = linesToRows(lines);
    } else if (/\.(xlsx|xls|csv)$/i.test(f.name)) {
      const X = await loadXlsx(), wb = X.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      r = fromGrid(X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true }));
    } else { all.note += f.name + ': fakt PDF / Excel chale. '; continue; }
    all.rows = all.rows.concat(r.rows); if (all.opening === null) all.opening = r.opening; if (r.closing !== null) all.closing = r.closing; if (r.note) all.note += f.name + ': ' + r.note + ' ';
    all.files.push(f.name + ' (' + r.rows.length + ' entry)');
  }
  all.rows.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  return all;
}

/* editable review table: nothing is guessed silently - unclear rows are flagged and the owner can fix them */
function Review({ L, setL, title }) {
  const upd = (id, k, v) => setL({ ...L, rows: L.rows.map(r => r.id === id ? { ...r, [k]: k === 'dr' || k === 'cr' ? r2(v) : v, flag: k === 'dr' || k === 'cr' ? '' : r.flag } : r) });
  const del = id => setL({ ...L, rows: L.rows.filter(r => r.id !== id) });
  const add = () => setL({ ...L, rows: L.rows.concat([{ id: 'M' + Date.now(), date: '', vno: '', inv: '', part: '', dr: 0, cr: 0, bal: null, flag: 'Navi line' }]) });
  const tf = (r, k, w, type) => <TextField size="small" variant="standard" type={type || 'text'} value={r[k] ?? ''} onChange={e => upd(r.id, k, e.target.value)} sx={{ width: w }} />;
  return <Box>
    <Stack direction="row" gap={2} alignItems="center" flexWrap="wrap" sx={{ mb: 1 }}>
      <Typography fontWeight={800}>{title}: {L.rows.length} entry</Typography>
      <TextField size="small" type="number" label="Opening balance" value={L.opening ?? ''} onChange={e => setL({ ...L, opening: e.target.value === '' ? null : +e.target.value })} sx={{ width: 160 }} />
      <TextField size="small" type="number" label="Closing balance (ledger ma lakhelu)" value={L.closing ?? ''} onChange={e => setL({ ...L, closing: e.target.value === '' ? null : +e.target.value })} sx={{ width: 230 }} />
      <Button size="small" onClick={add}>+ Line</Button>
    </Stack>
    {L.rows.some(r => r.flag) && <Alert severity="warning" sx={{ mb: 1 }}>Pila (yellow) line ma ERP ne pakku nathi. Debit/Credit sacho karo, pachhi compare karo.</Alert>}
    <DataTable maxH={380} rows={L.rows} empty="Haju koi entry nathi" cols={[
      { h: 'Date', k: r => tf(r, 'date', 120, 'date') }, { h: 'Voucher', k: r => tf(r, 'vno', 90) }, { h: 'Invoice', k: r => tf(r, 'inv', 100) },
      { h: 'Particulars', k: r => <Box sx={{ bgcolor: r.flag ? '#fef9c3' : 'transparent' }}>{tf(r, 'part', 200)}{r.flag ? <Typography variant="caption" color={C.orange} display="block">{r.flag}</Typography> : null}</Box> },
      { h: 'Debit', k: r => tf(r, 'dr', 90, 'number'), align: 'right' }, { h: 'Credit', k: r => tf(r, 'cr', 90, 'number'), align: 'right' },
      { h: 'Balance', k: r => r.bal === null ? '' : inr(r.bal), align: 'right' }, { h: '', k: r => <IconButton size="small" onClick={() => del(r.id)}>✕</IconButton> }]} />
  </Box>;
}

function Card({ label, value, color }) {
  return <Paper variant="outlined" sx={{ p: 1.5, borderLeft: '5px solid ' + (color || C.navy), minWidth: 150, flex: '1 1 150px' }}><Typography variant="caption" color="text.secondary">{label}</Typography><Typography fontWeight={900} fontSize={20} color={color}>{value}</Typography></Paper>;
}

function Upload({ label, onLoad, hint }) {
  const ref = useRef();
  return <Paper variant="outlined" sx={{ p: 2, flex: '1 1 300px' }}>
    <Typography fontWeight={800}>{label}</Typography>
    <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>{hint}</Typography>
    <Button variant="contained" onClick={() => ref.current.click()}>📂 PDF / Excel pasand karo (ek ke ghani)</Button>
    <input ref={ref} hidden type="file" multiple accept=".pdf,.xlsx,.xls,.csv" onChange={e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) onLoad(f); }} />
  </Paper>;
}

export default function LedgerRecon({ demoTab }) {
  /* work is kept ONLY on this device (browser storage) so a refresh does not lose it; nothing goes to any server */
  const KEY = 'ccLedgerWork';
  const S0 = demoTab !== undefined ? sample() : null;
  const SV = useMemo(() => { if (demoTab !== undefined) return null; try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }, []);
  const g = (k, d) => (SV && SV[k] !== undefined ? SV[k] : d);
  const [our, setOur] = useState(S0 ? S0.our : g('our', null)), [party, setParty] = useState(S0 ? S0.party : g('party', null)), [busy, setBusy] = useState('');
  const [partyName, setPartyName] = useState(g('partyName', '')), [from, setFrom] = useState(g('from', '')), [to, setTo] = useState(g('to', ''));
  const [opt, setOpt] = useState(g('opt', { mirror: true, amtTol: 1, dayTol: 7 })), [manual, setManual] = useState(g('manual', [])), [tab, setTab] = useState(demoTab || g('tab', 0)), [step, setStep] = useState(demoTab !== undefined ? 'result' : g('step', 'upload'));
  const [savedAt, setSavedAt] = useState(g('at', ''));
  useEffect(() => {
    if (demoTab !== undefined) return;
    const t = setTimeout(() => {
      try {
        if (!our && !party) { localStorage.removeItem(KEY); setSavedAt(''); return; }
        const at = new Date().toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
        localStorage.setItem(KEY, JSON.stringify({ our, party, partyName, from, to, opt, manual, tab, step, at })); setSavedAt(at);
      } catch (e) { /* storage full or blocked: keep working without saving */ }
    }, 400);
    return () => clearTimeout(t);
  }, [our, party, partyName, from, to, opt, manual, tab, step]);
  const [selO, setSelO] = useState(''), [selP, setSelP] = useState('');
  const load = (who, files) => { setBusy(who); readLedger(files).then(r => { (who === 'our' ? setOur : setParty)(r); setBusy(''); if (r.note) toast(r.note, 'bad'); else toast(r.rows.length + ' entry vanchai ✓', 'ok'); }, e => { setBusy(''); toast(e.message, 'bad'); }); };
  const inPeriod = r => (!from || r.date >= from) && (!to || r.date <= to);
  const res = useMemo(() => our && party ? compare(our.rows.filter(inPeriod), party.rows.filter(inPeriod), { ...opt, manual }) : null, [our, party, opt, manual, from, to]);
  const pa = r => partyAmt(r, opt.mirror);
  const ourClose = our ? (our.closing ?? r2((+our.opening || 0) + (res ? res.stats.ourNet : 0))) : 0;
  const partyClose = party ? (party.closing !== null ? (opt.mirror ? -party.closing : party.closing) : r2((opt.mirror ? -(+party.opening || 0) : (+party.opening || 0)) + (res ? res.stats.partyNet : 0))) : 0;

  /* one simple "what to check in Hisab" list, biggest amount first */
  const todo = !res ? [] : [].concat(
    res.missOur.map(r => ({ k: 'red', date: r.date, ref: r.inv || r.vno, amt: pa(r), what: 'Hisab ma NATHI', act: 'Party pase aa entry che. Hisab ma chadhavo (bill/payment check karo).', part: r.part })),
    res.missParty.filter(r => !res.dups.our.has(r.id)).map(r => ({ k: 'red', date: r.date, ref: r.inv || r.vno, amt: ourAmt(r), what: 'Party pase NATHI', act: 'Tamara Hisab ma che, party na books ma nathi. Hisab ma sachi che ke nahi check karo, pachhi party ne kaho.', part: r.part })),
    res.missParty.filter(r => res.dups.our.has(r.id)).map(r => ({ k: 'orange', date: r.date, ref: r.inv || r.vno, amt: ourAmt(r), what: 'Hisab ma BE VAR', act: 'Aa bill Hisab ma be var chadhelu lage che. Ek kadho.', part: r.part })),
    res.pairs.filter(p => p.status === 'amount').map(p => ({ k: 'orange', date: p.our.date, ref: p.our.inv || p.our.vno, amt: p.dAmt, what: 'AMOUNT ALAG', act: 'Hisab ma ' + inr(Math.abs(ourAmt(p.our))) + ', party pase ' + inr(Math.abs(pa(p.party))) + '. Bill joi ne sacho amount karo.', part: p.our.part })),
    res.pairs.filter(p => p.status === 'date').map(p => ({ k: 'orange', date: p.our.date, ref: p.our.inv || p.our.vno, amt: 0, what: 'DATE ALAG', act: 'Hisab ma ' + fd(p.our.date) + ', party pase ' + fd(p.party.date) + '. Amount same che, fakt date check karo.', part: p.our.part }))
  ).sort((x, y) => Math.abs(y.amt) - Math.abs(x.amt));
  const exportXlsx = async () => {
    const X = await loadXlsx(), wb = X.utils.book_new(), s = res.stats;
    const row = (r, f) => ({ Date: r.date, Voucher: r.vno, Invoice: r.inv, Particulars: r.part, Debit: r.dr, Credit: r.cr, Amount: f(r) });
    X.utils.book_append_sheet(wb, X.utils.json_to_sheet([{ Party: partyName, From: from, To: to, 'Our closing': ourClose, 'Party closing (our side)': partyClose, Difference: r2(ourClose - partyClose), Matched: s.matched, 'Amount mismatch': s.amount, 'Date mismatch': s.date, Uncertain: s.uncertain, Missing: s.missing, Duplicates: s.dupl }]), 'Summary');
    X.utils.book_append_sheet(wb, X.utils.json_to_sheet(res.pairs.map(p => ({ Status: ST[p.status][0], Reason: p.why, 'Our date': p.our.date, 'Our ref': p.our.inv || p.our.vno, 'Our amount': ourAmt(p.our), 'Party date': p.party.date, 'Party ref': p.party.inv || p.party.vno, 'Party amount': pa(p.party), 'Amount diff': p.dAmt, 'Day diff': p.dDays }))), 'Matched + Mismatch');
    X.utils.book_append_sheet(wb, X.utils.json_to_sheet(res.missOur.map(r => row(r, pa))), 'Missing in Our Books');
    X.utils.book_append_sheet(wb, X.utils.json_to_sheet(res.missParty.map(r => row(r, ourAmt))), 'Missing in Party Books');
    X.writeFile(wb, 'Ledger Reconciliation ' + (partyName || 'Party') + '.xlsx');
  };
  const printPdf = () => {
    const s = res.stats, w = window.open('', '_blank'); if (!w) return toast('Popup allow karo', 'bad');
    const tr = (L, f) => L.map(r => '<tr><td>' + fd(r.date) + '</td><td>' + (r.inv || r.vno || '') + '</td><td>' + (r.part || '') + '</td><td style="text-align:right">' + inr(f(r)) + '</td></tr>').join('');
    w.document.write('<html><head><title>Ledger Reconciliation</title><style>body{font-family:Arial;padding:20px}table{border-collapse:collapse;width:100%;margin:8px 0 18px}td,th{border:1px solid #ccc;padding:4px 6px;font-size:12px}h2{margin:0;color:#0b1f4d}</style></head><body>'
      + '<h2>C COMPUTER – The Computer House</h2><h3>Ledger Reconciliation: ' + (partyName || 'Party') + ' ' + (from || '') + ' – ' + (to || '') + '</h3>'
      + '<table><tr><th>Our closing</th><th>Party closing</th><th>Difference</th><th>Matched</th><th>Mismatch</th><th>Missing</th><th>Duplicates</th></tr><tr><td>' + inr(ourClose) + '</td><td>' + inr(partyClose) + '</td><td>' + inr(r2(ourClose - partyClose)) + '</td><td>' + s.matched + '</td><td>' + (s.amount + s.date) + '</td><td>' + s.missing + '</td><td>' + s.dupl + '</td></tr></table>'
      + '<h3>Hisab ma shu check karvu</h3><table><tr><th>#</th><th>Date</th><th>Bill/Voucher</th><th>Shu che</th><th>Amount</th><th>Shu karvu</th><th>✓</th></tr>' + todo.map((x, i) => '<tr><td>' + (i + 1) + '</td><td>' + fd(x.date) + '</td><td>' + (x.ref || '-') + '</td><td><b>' + x.what + '</b></td><td style="text-align:right">' + (x.amt ? inr(Math.abs(x.amt)) : '-') + '</td><td>' + x.act + '</td><td style="width:30px"></td></tr>').join('') + '</table>'
      + '<h4>Missing in Our Books</h4><table><tr><th>Date</th><th>Ref</th><th>Particulars</th><th>Amount</th></tr>' + tr(res.missOur, pa) + '</table>'
      + '<h4>Missing in Party Books</h4><table><tr><th>Date</th><th>Ref</th><th>Particulars</th><th>Amount</th></tr>' + tr(res.missParty, ourAmt) + '</table>'
      + '<h4>Mismatch</h4><table><tr><th>Status</th><th>Our</th><th>Party</th><th>Diff</th></tr>' + res.pairs.filter(p => p.status !== 'matched' && p.status !== 'manual').map(p => '<tr><td>' + ST[p.status][0] + '</td><td>' + fd(p.our.date) + ' ' + (p.our.inv || p.our.vno) + ' ' + inr(ourAmt(p.our)) + '</td><td>' + fd(p.party.date) + ' ' + (p.party.inv || p.party.vno) + ' ' + inr(pa(p.party)) + '</td><td>' + inr(p.dAmt) + ' / ' + p.dDays + ' din</td></tr>').join('') + '</table></body></html>');
    w.document.close(); setTimeout(() => w.print(), 400);
  };

  const pairCols = [
    { h: 'Status', k: p => <Chip size="small" label={ST[p.status][0]} sx={{ bgcolor: ST[p.status][1], color: '#fff', fontWeight: 700 }} /> },
    { h: 'Apna books', k: p => <><b>{p.our.inv || p.our.vno}</b> · {fd(p.our.date)}<br /><small>{p.our.part}</small></> },
    { h: 'Amount', k: p => inr(ourAmt(p.our)), align: 'right' },
    { h: 'Party books', k: p => <><b>{p.party.inv || p.party.vno}</b> · {fd(p.party.date)}<br /><small>{p.party.part}</small></> },
    { h: 'Amount', k: p => inr(pa(p.party)), align: 'right' },
    { h: 'Fark', k: p => <>{p.dAmt ? <b style={{ color: C.orange }}>{inr(p.dAmt)}</b> : null}{p.dDays ? <small> {p.dDays} din</small> : null}</> },
    { h: '', k: p => p.status === 'uncertain' ? <Button size="small" color="success" onClick={() => setManual(m => m.concat([[p.our.id, p.party.id]]))}>✓ Same che</Button> : p.status === 'manual' ? <Button size="small" onClick={() => setManual(m => m.filter(x => x[0] !== p.our.id))}>Undo</Button> : null }];
  const missCols = (f, side) => [
    { h: '', k: r => <Checkbox size="small" checked={(side === 'our' ? selO : selP) === r.id} onChange={() => (side === 'our' ? setSelO : setSelP)(v => v === r.id ? '' : r.id)} /> },
    { h: 'Date', k: r => fd(r.date), nw: true }, { h: 'Voucher / Invoice', k: r => <b>{r.inv || r.vno || '-'}</b> }, { h: 'Particulars', k: r => r.part },
    { h: 'Amount', k: r => <b style={{ color: C.red }}>{inr(f(r))}</b>, align: 'right' },
    { h: 'Duplicate?', k: r => (res.dups.our.has(r.id) || res.dups.party.has(r.id)) ? <Chip size="small" color="warning" label="Be var entry" /> : '' },
    { h: '', k: () => <Button size="small" disabled title="Aavta bhag ma: owner approval sathe">Import (pachhi)</Button> }];

  return <Box>
    <Box sx={{ background: 'linear-gradient(120deg,#0b1f4d,#3b2a8f)', color: '#fff', borderRadius: 3, p: 2.5, mb: 2 }}>
      <Typography variant="h5" fontWeight={900}>📒 Ledger Reconciliation</Typography>
      <Typography variant="body2" sx={{ opacity: .85 }}>Apna hisab ni ledger ane party ni ledger sarkhavo · Files fakt tamara browser ma vanchay che, kyaay bahar jati nathi · ERP no koi data badlato nathi</Typography>
    </Box>
    <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 2 }}>
      <TextField size="small" label="Party / Vendor nu naam" value={partyName} onChange={e => setPartyName(e.target.value)} sx={{ minWidth: 220 }} />
      <TextField size="small" type="date" label="From" InputLabelProps={{ shrink: true }} value={from} onChange={e => setFrom(e.target.value)} />
      <TextField size="small" type="date" label="To" InputLabelProps={{ shrink: true }} value={to} onChange={e => setTo(e.target.value)} />
      <Button onClick={() => { const s = sample(); setOur(s.our); setParty(s.party); setPartyName('DEMO TRADERS (dummy)'); setManual([]); setStep('review'); toast('Dummy data load thayo', 'ok'); }}>🧪 Dummy data thi try karo</Button>
      {(our || party) && <Button color="error" onClick={() => confirmBox('Badhu kaadhi ne navu sharu karvu che? (Upload karel banne ledger ane match kadhai jashe)').then(ok => { if (!ok) return; setOur(null); setParty(null); setManual([]); setPartyName(''); setFrom(''); setTo(''); setTab(0); setStep('upload'); })}>Navu sharu karo</Button>}
      {savedAt && <Chip size="small" color="success" variant="outlined" label={'💾 Aa PC ma save che · ' + savedAt} />}
    </Stack>

    {step === 'upload' && <Stack direction="row" gap={2} flexWrap="wrap" sx={{ mb: 2 }}>
      <Upload label="A. Apni Ledger (Hisab software)" hint={busy === 'our' ? 'Vanchu chhu...' : our ? '✓ ' + our.rows.length + ' entry · ' + our.files.join(', ') : 'Hisab mathi party ni ledger PDF athva Excel'} onLoad={f => load('our', f)} />
      <Upload label="B. Party / Vendor ni Ledger" hint={busy === 'party' ? 'Vanchu chhu...' : party ? '✓ ' + party.rows.length + ' entry · ' + party.files.join(', ') : 'Party e mokleli statement PDF athva Excel'} onLoad={f => load('party', f)} />
    </Stack>}
    {step === 'upload' && our && party && <Button variant="contained" size="large" onClick={() => setStep('review')}>Aagal: entry check karo →</Button>}

    {step === 'review' && our && party && <Stack gap={2}>
      <Alert severity="info">Compare karta pehla banne ledger ni entry joi lo. Khotu vanchayu hoy to ahiya j sudharo. Aa sudharo fakt aa screen ma che, koi file ke ERP ma nathi jato.</Alert>
      <Paper variant="outlined" sx={{ p: 2 }}><Review L={our} setL={setOur} title="A. Apni Ledger" /></Paper>
      <Paper variant="outlined" sx={{ p: 2 }}><Review L={party} setL={setParty} title="B. Party Ledger" /></Paper>
      <Stack direction="row" gap={1}><Button onClick={() => setStep('upload')}>← Pachha</Button><Button variant="contained" size="large" onClick={() => { setStep('result'); setTab(4); }}>✓ Compare karo</Button></Stack>
    </Stack>}

    {step === 'result' && res && <Box>
      <Paper variant="outlined" sx={{ p: 1.5, mb: 2 }}><Stack direction="row" gap={2} alignItems="center" flexWrap="wrap">
        <Typography variant="body2" fontWeight={700}>Niyam:</Typography>
        <FormControlLabel control={<Checkbox checked={opt.mirror} onChange={e => setOpt({ ...opt, mirror: e.target.checked })} />} label="Party ni ledger ulti che (apno Debit = teno Credit)" />
        <TextField size="small" type="number" label="Amount fark chalse (₹)" value={opt.amtTol} onChange={e => setOpt({ ...opt, amtTol: Math.max(0, +e.target.value || 0) })} sx={{ width: 160 }} />
        <TextField size="small" type="number" label="Date fark chalse (din)" value={opt.dayTol} onChange={e => setOpt({ ...opt, dayTol: Math.max(0, +e.target.value || 0) })} sx={{ width: 160 }} />
        <Button onClick={() => setStep('review')}>✎ Entry sudharo</Button>
        <Button variant="outlined" onClick={exportXlsx}>⬇ Excel</Button><Button variant="outlined" onClick={printPdf}>⬇ PDF</Button>
      </Stack></Paper>
      <Tabs value={tab} onChange={(e, v) => setTab(v)} variant="scrollable" sx={{ mb: 2 }}>
        <Tab label="Ledger View" /><Tab label={'Difference / Mismatch (' + (res.stats.amount + res.stats.date + res.stats.uncertain) + ')'} /><Tab label={'Missing (Apna books) (' + res.missOur.length + ')'} /><Tab label={'Missing (Party books) (' + res.missParty.length + ')'} /><Tab label="Summary" />
      </Tabs>
      {tab === 4 && <Box>
        <Stack direction="row" gap={1.5} flexWrap="wrap" sx={{ mb: 2 }}>
          <Card label="Apno closing balance" value={inr(ourClose)} /><Card label="Party no closing (apni baju thi)" value={inr(partyClose)} />
          <Card label="Total fark" value={inr(r2(ourClose - partyClose))} color={Math.abs(ourClose - partyClose) > opt.amtTol ? C.red : C.green} />
          <Card label="Total entry" value={res.stats.total} />
        </Stack>
        <Stack direction="row" gap={1.5} flexWrap="wrap">
          <Card label="✓ Match" value={res.stats.matched} color={C.green} /><Card label="Missing" value={res.stats.missing} color={C.red} />
          <Card label="Amount / Date fark" value={res.stats.amount + res.stats.date} color={C.orange} /><Card label="Confirm karvana" value={res.stats.uncertain} color={C.purple} /><Card label="Be var entry" value={res.stats.dupl} color={C.orange} />
        </Stack>
        <Typography variant="h6" fontWeight={900} sx={{ mt: 3, mb: 1 }}>🔎 Hisab ma shu check karvu ({todo.length})</Typography>
        {!todo.length ? <Alert severity="success">Koi bhul nathi 👍 Banne ledger sarkhi che.</Alert> :
          <DataTable rows={todo} cols={[
            { h: '#', k: (x, i) => i + 1 }, { h: 'Date', k: x => fd(x.date), nw: true }, { h: 'Bill / Voucher', k: x => <b>{x.ref || '-'}</b> },
            { h: 'Shu che', k: x => <Chip size="small" label={x.what} sx={{ bgcolor: x.k === 'red' ? C.red : C.orange, color: '#fff', fontWeight: 800 }} /> },
            { h: 'Amount', k: x => x.amt ? <b>{inr(Math.abs(x.amt))}</b> : '-', align: 'right' },
            { h: 'Shu karvu', k: x => <><span>{x.act}</span>{x.part ? <><br /><small style={{ color: '#64748b' }}>{x.part}</small></> : null}</> }]} />}
        <Alert severity="info" sx={{ mt: 2 }}>Fakt amount sarkhi hoy etle ERP be entry ne "same" nathi manatu. Evi entry "Confirm karo?" ma aave che - tame ✓ dabavo to j match thay.</Alert>
      </Box>}
      {tab === 0 && <Stack direction={{ xs: 'column', md: 'row' }} gap={2}>
        {[['A. Apni Ledger', our.rows.filter(inPeriod), ourAmt], ['B. Party Ledger', party.rows.filter(inPeriod), pa]].map(([t, L, f]) => <Box key={t} sx={{ flex: 1, minWidth: 0 }}>
          <Typography fontWeight={800} sx={{ mb: 1 }}>{t}</Typography>
          <DataTable maxH={520} rows={L} cols={[{ h: 'Date', k: r => fd(r.date), nw: true }, { h: 'Ref', k: r => r.inv || r.vno }, { h: 'Particulars', k: r => r.part },
            { h: 'Amount', k: r => { const used = res.pairs.find(p => p.our.id === r.id || p.party.id === r.id); const col = !used ? C.red : ST[used.status][1]; return <b style={{ color: col }}>{inr(f(r))}</b>; }, align: 'right' }]} />
        </Box>)}
      </Stack>}
      {tab === 1 && <Box>
        {res.stats.uncertain > 0 && <Alert severity="info" sx={{ mb: 1 }} action={<Button color="inherit" variant="outlined" onClick={() => setManual(m => m.concat(res.pairs.filter(p => p.status === 'uncertain').map(p => [p.our.id, p.party.id])))}>✓ Badha {res.stats.uncertain} same che</Button>}>Aa {res.stats.uncertain} entry ma bill no. nathi, pan amount ane date male che. Joi lo, barabar hoy to ek click ma badhi confirm karo.</Alert>}
        <DataTable rows={res.pairs.filter(p => p.status !== 'matched')} empty="Koi fark nathi 👍" cols={pairCols} />
      </Box>}
      {(tab === 2 || tab === 3) && <Box>
        {selO && selP && <Alert severity="success" sx={{ mb: 1 }} action={<Button color="inherit" onClick={() => { setManual(m => m.concat([[selO, selP]])); setSelO(''); setSelP(''); }}>✓ Banne ne match karo</Button>}>Ek apni ane ek party ni entry pasand thai che.</Alert>}
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>{tab === 2 ? 'Party na books ma che pan apna Hisab ma nathi.' : 'Apna Hisab ma che pan party na books ma nathi.'} Hath thi jodvu hoy to ek line aa tab ma ane ek line bija tab ma tick karo.</Typography>
        <DataTable rows={tab === 2 ? res.missOur : res.missParty} empty="Kai baki nathi 👍" cols={tab === 2 ? missCols(pa, 'party') : missCols(ourAmt, 'our')} />
      </Box>}
    </Box>}
  </Box>;
}
