/* HD product photos on the cards (owner, 1 Jan 2027).
   The small 150 px copy shows at once; then the clear photo (the big one already kept in Google Drive) replaces it.
   Nothing is written to any sheet. Each device keeps its own clear copy in the browser, so it is fetched only once. */
import { useEffect, useRef, useState } from 'react';
import { api } from './core.js';

const PX = 640, mem = new Map();
const sigOf = t => String(t || '').length + ':' + String(t || '').slice(-28);   // changes when the product photo is replaced
let dbp = null;
const db = () => dbp || (dbp = new Promise((ok, no) => { const q = indexedDB.open('ccHdPhoto', 1); q.onupgradeneeded = () => q.result.createObjectStore('p'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }));
const idb = async (mode, f) => { try { const d = await db(); return await new Promise((ok, no) => { const r = f(d.transaction('p', mode).objectStore('p')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); } catch (e) { return undefined; } };

function small(u) {
  return new Promise((ok, no) => { const im = new Image(); im.onerror = no; im.onload = () => {
    const k = Math.min(1, PX / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
    let o = c.toDataURL('image/webp', 0.82); if (!/^data:image\/webp/.test(o)) o = c.toDataURL('image/jpeg', 0.82); ok(o); }; im.src = u; });
}
/* queue: newest (on screen now) first, 6 photos per call, at most 2 calls together so saving work is not slowed */
const wait = new Map(); let run = 0, tm = 0, off = 0;
const kick = () => { clearTimeout(tm); tm = setTimeout(pump, 60); };
async function pump() {
  if (run >= 2 || !wait.size || Date.now() < off) { if (wait.size && Date.now() < off) for (const [k, w] of [...wait]) { wait.delete(k); w.ok(''); } return; }
  const ids = [...wait.keys()].reverse().slice(0, 6), w = ids.map(i => { const x = wait.get(i); wait.delete(i); return x; }); run++;
  if (wait.size) kick();
  let m = null; try { m = await api('photo.hd', { ids }, { loader: false }); } catch (e) { off = Date.now() + 60000; }
  for (let n = 0; n < ids.length; n++) { let u = ''; try { if (m && m[ids[n]]) { u = await small(m[ids[n]]); idb('readwrite', s => s.put({ s: w[n].sig, u }, ids[n])); } } catch (e) { } w[n].ok(u); }
  run--; if (wait.size) kick();
}
function hd(id, thumb) {
  const sig = sigOf(thumb), h = mem.get(id);
  if (h && h.sig === sig) return h.p;
  const p = (async () => { const c = await idb('readonly', s => s.get(id)); if (c && c.s === sig && c.u) return c.u; return new Promise(ok => { const o = wait.get(id); if (o) o.ok(''); wait.set(id, { sig, ok }); kick(); }); })();
  mem.set(id, { sig, p }); p.then(u => { if (!u) { const x = mem.get(id); if (x && x.p === p) mem.delete(id); } });
  return p;
}
/* returns [ref, url]: only photos shown 90 px or bigger and on the screen are fetched */
export function useHd(id, thumb) {
  const ref = useRef(null), [u, setU] = useState('');
  useEffect(() => {
    setU(''); const el = ref.current; if (!el || !id || !thumb || typeof IntersectionObserver === 'undefined' || el.offsetWidth < 90 || el.offsetHeight < 90) return;
    let on = true; const io = new IntersectionObserver(x => { if (x.some(e => e.isIntersecting)) { io.disconnect(); hd(id, thumb).then(v => { if (on && v) setU(v); }); } }, { rootMargin: '150px' });
    io.observe(el); return () => { on = false; io.disconnect(); };
  }, [id, thumb]);
  return [ref, u || thumb];
}
