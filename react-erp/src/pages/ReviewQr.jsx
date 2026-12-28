/* Google Review QR: show on screen to a customer, or send the link on WhatsApp */
import React from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import qrgen from 'qrcode-generator';
import { toast } from '../lib/core.js';
import { openDialog } from '../lib/ui.jsx';


const TXT = ['C COMPUTER mathi Laptop lidhu. Bhav vyajbi, staff khub saro ane samjavi ne aape chhe. Badhane bhalaman karu chhu!', 'Computer / Laptop ni service zadapi ane sari mali. Samaye kam thayu ane bhav pan yogya. Aabhar C COMPUTER!', 'Katargam ma Computer mate shreshth dukan. Original product, bill sathe warranty ane sari service. 5 star!'];
const THANKS = 'Aapno khub khub aabhar 🙏 Tamaro review amne vadhu sari seva aapva ni prerna aape chhe. Fari jarur padharjo - C COMPUTER, Katargam, Surat.';
const waOpen = t => window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank');
const cp = t => { try { navigator.clipboard.writeText(t); toast('Copy thai gayu', 'ok'); } catch (e) { toast(t, 'ok'); } };
function Texts() {
  return <Stack gap={1} sx={{ width: '100%', mt: 1 }}>
    <Typography fontWeight={800}>✍️ Customer e shu lakhvu (tap karo = copy)</Typography>
    {TXT.map((t, i) => <Box key={i} onClick={() => cp(t)} sx={{ border: '1px solid #e2e8f0', borderRadius: 2, p: 1.2, cursor: 'pointer', bgcolor: '#f8fafc', fontSize: 14 }}>{t}</Box>)}
    <Typography fontWeight={800} sx={{ mt: 1 }}>🙏 Review pachhi Thank you message</Typography>
    <Box sx={{ border: '1px solid #bbf7d0', borderRadius: 2, p: 1.2, bgcolor: '#f0fdf4', fontSize: 14 }}>{THANKS}</Box>
    <Stack direction="row" gap={1} flexWrap="wrap"><Button size="small" variant="contained" color="success" onClick={() => waOpen(THANKS)}>💬 Thank you WhatsApp par moklo</Button><Button size="small" variant="outlined" onClick={() => cp(THANKS)}>📋 Copy</Button></Stack>
  </Stack>;
}
export const REVIEW_URL = 'https://ccomputersalesservice-ship-it.github.io/c-computer-erp/review/';
export function openReviewQr() {
  const q = qrgen(0, 'M'); q.addData(REVIEW_URL); q.make();
  const svg = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  const msg = 'Namaste! C COMPUTER ma aavva badal aabhar 🙏 Tamaro anubhav 1 minute ma Google par lakho, amne khub gamshe: ' + REVIEW_URL;
  return openDialog('⭐ Google Review', () => <Stack alignItems="center" gap={1.5} sx={{ pt: 1 }}>
    <Typography fontWeight={800} textAlign="center">Customer ne aa QR scan karava</Typography>
    <Box sx={{ width: 260, maxWidth: '80%', bgcolor: '#fff', p: 1, borderRadius: 2, border: '1px solid #e2e8f0' }} dangerouslySetInnerHTML={{ __html: svg }} />
    <Typography variant="caption" color="text.secondary" textAlign="center">Scan karta j review lakhva nu page khule chhe. Review pachhi Thank you message aave chhe.</Typography>
    <Stack direction="row" gap={1} flexWrap="wrap" justifyContent="center">
      <Button variant="contained" color="success" onClick={() => window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank')}>💬 WhatsApp par moklo</Button>
      <Button variant="outlined" onClick={() => { try { navigator.clipboard.writeText(REVIEW_URL); toast('Link copy thai gayi', 'ok'); } catch (e) { toast(REVIEW_URL, 'ok'); } }}>📋 Link copy</Button>
    </Stack>
    <Texts />
  </Stack>, { maxWidth: 'xs' });
}

export default function ReviewPage() {
  const q = qrgen(0, 'M'); q.addData(REVIEW_URL); q.make();
  const svg = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  const msg = 'Namaste! C COMPUTER ma aavva badal aabhar 🙏 Tamaro anubhav 1 minute ma Google par lakho, amne khub gamshe: ' + REVIEW_URL;
  return <Stack alignItems="center" gap={1.5} sx={{ pt: 2 }}>
    <Typography variant="h5" fontWeight={800}>⭐ Google Review</Typography>
    <Typography textAlign="center">Customer ne aa QR scan karava. Scan karta j review lakhva nu page khule chhe.</Typography>
    <Box sx={{ width: 300, maxWidth: '80%', bgcolor: '#fff', p: 1, borderRadius: 2, border: '1px solid #e2e8f0' }} dangerouslySetInnerHTML={{ __html: svg }} />
    <Stack direction="row" gap={1} flexWrap="wrap" justifyContent="center">
      <Button variant="contained" color="success" onClick={() => window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank')}>💬 WhatsApp par moklo</Button>
      <Button variant="outlined" onClick={() => { try { navigator.clipboard.writeText(REVIEW_URL); toast('Link copy thai gayi', 'ok'); } catch (e) { toast(REVIEW_URL, 'ok'); } }}>📋 Link copy</Button>
    </Stack>
    <Box sx={{ maxWidth: 520, width: '100%' }}><Texts /></Box>
  </Stack>;
}
