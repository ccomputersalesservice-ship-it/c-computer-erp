/* Save in the background (owner, 2 Jan 2027: "fast chale"): the box closes at once, the save goes on behind.
   Nothing is hidden: if it fails, a red box says so and the same save (same request id, never twice) can be sent again. Leaving the page while a save runs asks first. */
import React from 'react';
import { Alert, Button } from '@mui/material';
import { api, rid, toast } from './core.js';
import { openDialog } from './ui.jsx';
let n = 0;
if (typeof window !== 'undefined') window.addEventListener('beforeunload', e => { if (n > 0) { e.preventDefault(); e.returnValue = ''; } });
export function bgSave(action, payload, { what, ok, done, undo }) {
  const id = rid(), go = async () => {
    n++; let r; try { r = await api(action, payload, { rid: id, loader: false }); } catch (e) {
      openDialog('❌ Save NATHI thayu', () => <Alert severity="error"><b>{what}</b><br />{e.message}<br />Aa entry haju nondhai nathi. "Fari save karo" dabavo.</Alert>, { maxWidth: 'xs', sticky: true, actions: close => <><Button color="inherit" onClick={() => { close(); undo && undo(); }}>Rehva do</Button><Button variant="contained" color="error" onClick={() => { close(); go(); }}>Fari save karo</Button></> });
      return;
    } finally { n--; }
    toast(ok, 'ok'); done && done(r);
  };
  toast('Save thay chhe… ' + what); go();
}
