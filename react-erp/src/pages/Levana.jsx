/* Levana / Devana (31 Dec, owner): like Hisab's Contacts Receivable / Payable.
   Server ledger.sum adds up: opening balances copied once from Hisab + ERP sales bills marked Baki / part-paid + ERP purchase bills not paid,
   minus Cash Book payments ("Customer Payment" in / "Vendor" out) by party name. Payments are saved in the Cash Book (cash.add); nothing old is changed. */
import React, { useEffect, useState } from 'react';
import { Alert, Autocomplete, Box, Button, MenuItem, Paper, Stack, Tab, Tabs, TextField, Typography, Chip } from '@mui/material';
import { openPurchase } from './Purchase.jsx';
import { api, inr, isAdmin, rid, toast, work, todayStr } from '../lib/core.js';
import { PageHead, Skel, DataTable, openDialog } from '../lib/ui.jsx';
import { refresh } from '../lib/nav.js';
import { bgSave } from '../lib/bgsave.jsx';

/* the list on screen; a payment is taken off it at once, then the true figures come from the server */
let LD = null, LR = new Set();
const bump = () => LR.forEach(f => f());
const useL = () => { const [, s] = useState(0); useEffect(() => { const f = () => s(x => x + 1); LR.add(f); return () => { LR.delete(f); }; }, []); };
const side = k => LD && (k === 'PAY' ? LD.payable : LD.receivable);
const findP = (k, name) => { const d = side(k), q = String(name || '').trim().toUpperCase(); return d && d.rows.find(r => String(r.name).trim().toUpperCase() === q); };
const dmy = d => String(d || '').slice(0, 10).split('-').reverse().join('-');
function takeOff(kind, party, amt, bill) {
  const d = side(kind), x = findP(kind, party); if (!x) return;
  x.left = Math.round((x.left - amt) * 100) / 100; d.total = Math.round((d.total - amt) * 100) / 100;
  if (bill) { [x.list, x.all].forEach(l => (l || []).forEach(b => { if (b.id === bill.id && b.bill === bill.bill) b.left = Math.max(0, Math.round((b.left - amt) * 100) / 100); })); if (x.list) x.list = x.list.filter(b => b.left > 0.5); }
  bump();
}
let lastQ = 0;
const reload = () => { const my = ++lastQ; return api('ledger.sum', {}, { loader: false, fresh: true }).then(r => { if (my === lastQ) { LD = r; bump(); } }); };

const ACCTS = ['Cash', 'HDFC', 'IDBI', 'Wallet', 'Saving'];
/* vendor box like Hisab: tabs Baki bill / Badha bill / Payment / Vigat; a click on a bill opens the full purchase (serials, invoice, lines) */
function VendorBox({ x: x0 }) {
  useL(); const x = findP('PAY', x0.name) || { ...x0, left: 0, list: [] };
  const [t, setT] = useState(0);
  const billCols = [{ h: 'Date', k: b => b.date || '-' }, { h: 'Bill', k: b => <><b>{b.id === 'OPEN' ? b.bill : 'Bill ' + (b.bill || '-')}</b>{b.id !== 'OPEN' && <><br /><small>{b.id} · kholva click karo</small></>}</> },
    { h: 'Rakam ₹', align: 'right', k: b => inr(b.total) }, { h: 'Baki ₹', align: 'right', k: b => b.left > 0.5 ? <b style={{ color: '#b91c1c' }}>{inr(b.left)}</b> : <Chip size="small" color="success" label="Chukvayu" /> },
    { h: '', k: b => b.left > 0.5 ? <Button size="small" variant="contained" color="error" onClick={e => { e.stopPropagation(); payBox('PAY', x.name, null, b); }}>Aapya</Button> : null }];
  const open = b => { if (b.id && b.id !== 'OPEN') openPurchase(b.id); };
  const all = x.all || x.list || [], pl = x.paylog || [];
  return <Box>
    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}><Typography variant="h5" fontWeight={900} color="#b91c1c">{inr(x.left)}</Typography><Chip color="warning" label="Devana" /></Stack>
    <Tabs value={t} onChange={(e, v) => setT(v)} variant="scrollable" sx={{ mb: 1 }}><Tab label={'Baki bill (' + (x.list || []).length + ')'} /><Tab label={'Badha bill (' + all.length + ')'} /><Tab label={'Payment (' + pl.length + ')'} /><Tab label="Vigat" /></Tabs>
    {t === 0 && <DataTable rows={x.list || []} empty="Koi baki bill nathi 🎉" onRow={open} cols={billCols} />}
    {t === 1 && <DataTable rows={all} empty="Koi bill nathi" onRow={open} cols={billCols} />}
    {t === 2 && <DataTable rows={pl} empty="Haju koi payment nondhyu nathi" cols={[{ h: 'Date', k: p => p.date }, { h: 'Rakam ₹', align: 'right', k: p => <b>{inr(p.amt)}</b> }, { h: 'Khatu', k: p => p.mode }, { h: 'Bill', k: p => p.ref ? (p.ref === 'OPEN' ? 'Juno baki' : p.ref) : 'Juna bill ma' }, { h: 'Note', k: p => <small>{p.note}</small> }]} />}
    {t === 3 && <Stack gap={0.5}><Typography>Juno baki (Hisab mathi): <b>{inr(x.open)}</b></Typography><Typography>ERP purchase bill baki: <b>{inr(x.bills)}</b></Typography><Typography>Aapelu payment: <b>− {inr(x.paid)}</b></Typography><Typography fontWeight={900}>Devana: {inr(x.left)}</Typography></Stack>}
  </Box>;
}
function openParty(x, kind) {
  if (kind === 'PAY') return openDialog(x.name, () => <VendorBox x={x} />, { maxWidth: 'md', actions: close => <><Button color="inherit" onClick={close}>Band</Button><Button variant="contained" color="error" onClick={() => { close(); payBox('PAY', x.name); }}>💸 Payment aapya (juna bill ma)</Button></> });
  openDialog(x.name + ' · ' + inr(x.left), () => <Stack gap={1} sx={{ pt: 1 }}>
    {x.mobile && <Typography>📞 {x.mobile}</Typography>}
    <Typography>Juno baki (Hisab mathi): <b>{inr(x.open)}</b></Typography>
    <Typography>ERP na baki bill: <b>{inr(x.bills)}</b> ({x.n} bill)</Typography>
    <Typography>Pachhi aavela payment: <b>− {inr(x.paid)}</b></Typography>
    <Typography variant="h6" fontWeight={900} color="#c2410c">Levana: {inr(x.left)}</Typography>
  </Stack>, { maxWidth: 'xs', actions: close => <><Button color="inherit" onClick={close}>Band</Button><Button variant="contained" onClick={() => { close(); payBox(kind, x.name); }}>💰 Payment aavya</Button></> });
}
function payBox(kind, party, names, bill) {   // bill: one vendor bill from the Devana list -> this payment goes to that bill
  const v = { party: party || '', amount: bill ? String(bill.left) : '', mode: 'Cash', date: todayStr(), note: '' };
  openDialog(kind === 'REC' ? 'Customer pase thi payment aavya' : 'Vendor ne payment aapya', () => <Stack gap={1.5} sx={{ pt: 1 }}>
    <Autocomplete freeSolo options={names || []} defaultValue={v.party} onInputChange={(e, t) => { v.party = t; }} renderInput={p => <TextField {...p} label={kind === 'REC' ? 'Customer nu naam *' : 'Vendor nu naam *'} />} />
    {bill && <Alert severity="warning">Aa payment aa bill mate: <b>{bill.id === 'OPEN' ? bill.bill : 'Bill ' + (bill.bill || '-') + ' (' + bill.id + ')'}</b>{bill.date && <><br />📅 Bill ni date: <b>{dmy(bill.date)}</b></>}<br />Baki: <b>{inr(bill.left)}</b></Alert>}
    <TextField label="Rakam ₹ *" type="number" defaultValue={v.amount} inputProps={{ inputMode: 'numeric', min: 0 }} onChange={e => { v.amount = e.target.value; }} />
    <TextField select label="Khatu" defaultValue="Cash" onChange={e => { v.mode = e.target.value; }}>{ACCTS.map(a => <MenuItem key={a} value={a}>{a}</MenuItem>)}</TextField>
    <TextField type="date" label={kind === 'PAY' ? 'Payment ni date' : 'Date'} defaultValue={v.date} InputLabelProps={{ shrink: true }} inputProps={{ max: todayStr() }} onChange={e => { v.date = e.target.value; }} />
    <TextField label="Note" onChange={e => { v.note = e.target.value; }} />
    <Alert severity="info">Aa payment Cash Book ma pan nondhase ({kind === 'REC' ? 'Customer Payment' : 'Vendor'}). Naam {kind === 'REC' ? 'customer' : 'vendor'} jevu j lakho.{kind === 'PAY' && !bill ? ' Bill pasand na karo to sauthi juna bill ma ganase.' : ''}</Alert>
  </Stack>, { maxWidth: 'xs', sticky: true, actions: close => <Button variant="contained" onClick={() => { try {
    const amt = Math.round((+v.amount || 0) * 100) / 100;
    if (String(v.party).trim().length < 2) throw new Error('Naam lakho.');
    if (!(amt > 0)) throw new Error('Rakam lakho.');
    if (!v.date || v.date > todayStr()) throw new Error('Date barabar nathi.');
    const p = { type: kind === 'REC' ? 'in' : 'out', cat: kind === 'REC' ? 'Customer Payment' : 'Vendor', party: String(v.party).trim(), amount: amt, mode: v.mode, date: v.date, note: bill ? [bill.id === 'OPEN' ? 'OPEN juno baki' : 'Bill ' + (bill.bill || '') + ' ' + bill.id, v.note].filter(Boolean).join(' · ') : v.note };
    close(); lastQ++; takeOff(kind, p.party, amt, bill);
    bgSave('cash.add', p, { what: p.party + ' · ' + inr(amt), ok: '✅ Payment nondhayu: ' + p.party + ' ' + inr(amt), done: () => reload().catch(() => { }), undo: () => reload().catch(() => { }) });
  } catch (e) { toast(e.message, 'bad'); } }}>Save</Button> });
}
/* owner: paste the Hisab contacts list (name and amount per line), saved as opening balances; the newest row per party counts */
function openingBox() {
  const v = { kind: 'REC', asOf: todayStr(), text: '' };
  const parse = t => {   // "NAME  1,45,086.00" on one line, or the name on one line and "₹ 1,45,086.00" on the next (copied from Hisab)
    const out = []; let name = '';
    String(t || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean).forEach(x => {
      const one = x.match(/^(.*?[A-Za-z].*?)[\t ,]+(?:₹\s*)?(-?[\d,]+(?:\.\d+)?)\s*(?:Dr|Cr)?\s*$/i), amt = x.match(/^(?:₹\s*)?(-?[\d,]+(?:\.\d+)?)\s*(?:Dr|Cr)?$/i);
      if (one) { out.push({ party: one[1].replace(/[\t ,]+$/, '').trim(), amount: +one[2].replace(/,/g, '') }); name = ''; }
      else if (amt && name) { out.push({ party: name, amount: +amt[1].replace(/,/g, '') }); name = ''; }
      else if (/[A-Za-z]/.test(x)) name = x;
    });
    return out.filter(r => r.party.length >= 2 && r.amount);
  };
  function Body() {
    const [, setN] = useState(0), rows = parse(v.text), tot = rows.reduce((a, r) => a + r.amount, 0);
    return <Stack gap={1.5} sx={{ pt: 1 }}>
      <Alert severity="info">Hisab ma Contacts Receivable (levana) ke Payable (devana) ni yaadi kholo, naam ane rakam copy kari ahiya paste karo. Ek line ma ek naam ane teni rakam.</Alert>
      <TextField select label="Kai yaadi?" defaultValue="REC" onChange={e => { v.kind = e.target.value; setN(n => n + 1); }}><MenuItem value="REC">Levana (customer pase)</MenuItem><MenuItem value="PAY">Devana (vendor ne)</MenuItem></TextField>
      <TextField type="date" label="Kai date sudhi no baki?" defaultValue={v.asOf} InputLabelProps={{ shrink: true }} inputProps={{ max: todayStr() }} helperText="Aa date pachhi na ERP bill ane payment j umerase" onChange={e => { v.asOf = e.target.value; }} />
      <TextField multiline minRows={6} label="Naam ane rakam (paste karo)" placeholder={'CUSTOMER NAME   5000\nBIJA NAAM   1200'} onChange={e => { v.text = e.target.value; setN(n => n + 1); }} />
      <Typography fontWeight={800}>{rows.length} naam · kul {inr(tot)}</Typography>
    </Stack>;
  }
  openDialog('Juna baki Hisab mathi nakho', () => <Body />, { maxWidth: 'sm', sticky: true, actions: close => <Button variant="contained" onClick={() => work(async () => {
    const rows = parse(v.text);
    if (!rows.length) throw new Error('Naam ane rakam mali nahi. Ek line ma naam pachhi rakam lakho.');
    const r = await api('ledger.open.save', { kind: v.kind, asOf: v.asOf, rows }, { rid: rid(), loader: true });
    toast((r && r.saved) + ' naam no juno baki nondhayo', 'ok'); close(); refresh();
  })}>Save</Button> });
}
function Side({ title, d, kind, col }) {
  const names = d.rows.map(x => x.name);
  return <Paper sx={{ p: 2, flex: 1, minWidth: 280 }}>
    <Stack direction="row" justifyContent="space-between" alignItems="center"><Box><Typography fontWeight={800}>{title}</Typography><Typography variant="h4" fontWeight={900} color={col}>{inr(d.total)}</Typography><Typography variant="caption">{d.count} naam</Typography></Box>
      <Button variant="contained" color={kind === 'REC' ? 'success' : 'error'} onClick={() => payBox(kind, '', names)}>{kind === 'REC' ? '💰 Payment aavya' : '💸 Payment aapya'}</Button></Stack>
    <DataTable rows={d.rows} empty="Koi baki nathi 🎉" onRow={x => openParty(x, kind)} cols={[{ h: 'Naam', k: x => <><b>{x.name}</b>{x.mobile ? <><br /><small>{x.mobile}</small></> : null}{kind === 'PAY' && (x.list || []).length ? <><br /><small>{x.list.length} bill baki · click karo</small></> : null}</> }, { h: '₹', align: 'right', k: x => <b style={{ color: col }}>{inr(x.left)}</b> }]} />
  </Paper>;
}
export default function Levana() {
  useL(); const d = LD, [err, setErr] = useState('');   /* the last list shows at once, the fresh one replaces it */
  useEffect(() => { let on = true; const my = ++lastQ; api('ledger.sum', {}, { loader: false }).then(r => { if (on && my === lastQ) { LD = r; bump(); } }, e => { if (on && !LD) setErr(e.message || 'Error'); }); return () => { on = false; }; }, []);
  return <Box>
    <PageHead title="Levana / Devana">{isAdmin() && <Button variant="outlined" onClick={openingBox}>📥 Juna baki Hisab mathi nakho</Button>}</PageHead>
    {err ? <Alert severity="error">{err}</Alert> : !d ? <Skel /> : <>
      {!d.openSet ? <Alert severity="warning" sx={{ mb: 2 }}>Juna baki (ERP pehla no) haju nakhyo nathi, etle atyare faqt ERP na bill ganay chhe ane total Hisab thi alag aavse.{isAdmin() ? ' Upar "Juna baki Hisab mathi nakho" dabavo.' : ''}</Alert>
        : <Alert severity="info" sx={{ mb: 2 }}>Juno baki {d.asOf} sudhi no Hisab mathi, ane te pachhi na ERP bill ane payment umerya chhe.</Alert>}
      <Stack direction={{ xs: 'column', md: 'row' }} gap={2}>
        <Side title="Levana (customer pase)" d={d.receivable} kind="REC" col="#c2410c" />
        <Side title="Devana (vendor ne)" d={d.payable} kind="PAY" col="#b91c1c" />
      </Stack></>}
  </Box>;
}
