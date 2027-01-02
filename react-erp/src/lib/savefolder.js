/* Quotation PDFs go straight into one folder of this computer (owner, 2 Jan 2027).
   Chrome / Edge on a PC: the folder is chosen once and remembered on that PC. Phone or other browsers: normal download as before.
   Nothing in that folder is ever deleted or replaced: a second copy is saved as "name (2).pdf". */
import { toast } from './core.js';

export const canFolder = () => typeof window.showDirectoryPicker === 'function';
let mem;   // undefined = not read yet, null = not chosen
const store = (mode, f) => new Promise((ok, no) => {
  const q = indexedDB.open('ccSaveFolder', 1); q.onupgradeneeded = () => q.result.createObjectStore('h'); q.onerror = () => no(q.error);
  q.onsuccess = () => { const d = q.result, r = f(d.transaction('h', mode).objectStore('h')); r.onsuccess = () => { ok(r.result); d.close(); }; r.onerror = () => { no(r.error); d.close(); }; };
});
export async function quoteDir() { if (!canFolder()) return null; if (mem === undefined) { try { mem = (await store('readonly', s => s.get('quote'))) || null; } catch (e) { mem = null; } } return mem; }
/* must run inside a click */
export async function pickQuoteDir() {
  let h; try { h = await window.showDirectoryPicker({ id: 'ccquote', mode: 'readwrite', startIn: 'desktop' }); } catch (e) { if (e && e.name !== 'AbortError') toast('Folder na khulyu: ' + e.message, 'bad'); return null; }
  mem = h; try { await store('readwrite', s => s.put(h, 'quote')); } catch (e) { toast('Folder aa vakhat mate j set thayu. Kale fari pasand karvu padse.', 'bad'); return h; }
  toast('✅ Have badha quotation "' + h.name + '" folder ma jase', 'ok'); return h;
}
/* ask the browser's permission at the start of the click (Chrome asks again after a restart until "Allow on every visit" is pressed) */
export async function quoteDirReady() {
  const h = await quoteDir(); if (!h) return null;
  try { const o = { mode: 'readwrite' }; if ((await h.queryPermission(o)) === 'granted' || (await h.requestPermission(o)) === 'granted') return h; } catch (e) { }
  return null;
}
const dl = file => { const u = URL.createObjectURL(file), a = document.createElement('a'); a.href = u; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
/* returns the place where the file went */
export async function saveQuoteFile(file, h) {
  if (h) try {
    const has = async n => { try { await h.getFileHandle(n); return true; } catch (e) { if (e && e.name === 'NotFoundError') return false; throw e; } };
    const m = file.name.match(/^(.*?)(\.[^.]+)?$/); let n = file.name; for (let i = 2; await has(n); i++) n = m[1] + ' (' + i + ')' + (m[2] || '');
    const w = await (await h.getFileHandle(n, { create: true })).createWritable(); await w.write(file); await w.close();
    return { folder: h.name, name: n };
  } catch (e) { toast('"' + h.name + '" folder ma save na thayu, Downloads ma mukyu. Folder fari pasand karo.', 'bad'); }
  dl(file); return { folder: '', name: file.name };
}
