import React from 'react';
import { Alert } from '@mui/material';
import { api } from './core.js';
import { barcodeFromImage } from './ui.jsx';
/* 30 Dec (owner's yes): serial search also shows where the piece came from (supplier bill or opening stock) and where it is now. Read only. */
export const dmyS = d => { const m = String(d || '').match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? (+m[3]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1] + ' ' + m[1] : (d || ''); };
const ST_GU = { Available: 'Stock ma chhe (Available)', Reserved: 'Bill ma chadhelo, haju stock ma (Reserved)', Sold: 'Vechayelo (Sold)', InBuild: 'PC build ma', Returned: 'Return aavelo', Damaged: 'Kharab (Damaged)', Deleted: 'Delete' };
export async function serSrc(v) {
  if (v.replace(/\s/g, '').length < 5) return null;
  const r = await api('scan', { code: v }, { loader: false });
  if (!r || r.kind !== 'ITEM' || !r.item) return null;
  const it = r.item, o = { serial: it.serial || it.itemId, name: (r.product && r.product.Name) || it.productName || '', status: it.status, orderId: it.orderId, buildId: it.buildId, pid: it.purchaseId || '' };
  const m = o.pid.match(/^OPENING-(\d{4}-\d\d-\d\d)/i);
  if (m) o.from = 'Opening stock (shuru no stock) · ' + dmyS(m[1]);
  else if (o.pid) { try { const pu = await api('pur.get', { id: o.pid }, { loader: false }); o.from = (pu.vendor || '-') + ' · Bill ' + (pu.billNo || '-') + ' · ' + dmyS(pu.date || pu.at); } catch (e) { o.from = 'Purchase ' + o.pid; } }
  else o.from = 'ERP ma purchase ni vigat nathi';
  return o;
}
export function SerSrc({ s }) {
  return <Alert severity="info" sx={{ mb: 2 }}><b>{s.serial}</b> · {s.name}
    <div>📦 <b>Kya thi aavyu:</b> {s.from}</div>
    <div>📍 <b>Atyare:</b> {ST_GU[s.status] || s.status || '-'}{s.orderId ? ' · Bill ' + s.orderId : ''}{s.buildId ? ' · ' + s.buildId : ''}</div></Alert>;
}
/* 30 Dec: read the barcode from a photo that is already on this device (no server call); '' if not found in 4 s */
export async function quickSerial(du) {
  if (!du) return '';
  try {
    const c = await Promise.race([barcodeFromImage(du, true), new Promise(r => setTimeout(() => r(''), 4000))]);
    const v = String(c || '').trim().toUpperCase().replace(/\s+/g, '');
    return v.length >= 4 && !/^HTTPS?:/.test(v) ? v : '';
  } catch (e) { return ''; }
}
