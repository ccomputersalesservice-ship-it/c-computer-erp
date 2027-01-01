/* navigation: same rules as go() in the live ERP */
import { S, store, isAdmin, isAcct, CRM_URL } from './core.js';

export const ADMIN_ONLY = ['problems', 'ledger', 'aisales', 'aipur', 'dbtest', 'users', 'settings', 'pcmp', 'fixed'];
export const ROUTE_KEYS = ['shome', 'onsite', 'baki', 'levana', 'greview', 'problems', 'dash', 'sheetsales', 'ledger', 'aisales', 'aipur', 'products', 'purchase', 'sales', 'stock', 'serial', 'customers', 'reports', 'audit', 'build', 'brec', 'chal', 'replace', 'partfit', 'print', 'users', 'settings', 'scan', 'crm', 'service', 'quotes', 'quote', 'cash', 'pcmp', 'pos', 'fixed', 'dbtest', 'tasks', 'orders', 'lickeys', 'worktasks'];
/* Which menus each staff member sees (by name). Admin sees everything. */
export const STAFF_MENUS = { USTAV: ['dash', 'onsite', 'tasks', 'worktasks', 'orders', 'quotes', 'service', 'partfit', 'replace', 'sales', 'brec', 'serial', 'products', 'greview', 'lickeys'], NAKUL: ['dash', 'onsite', 'tasks', 'worktasks', 'orders', 'quotes', 'service', 'partfit', 'replace', 'cash', 'purchase', 'sales', 'stock', 'greview', 'lickeys'] };
export const ACCT_MENUS = ['dash', 'onsite', 'tasks', 'worktasks', 'orders', 'products', 'purchase', 'pos', 'sales', 'baki', 'levana', 'quotes', 'stock', 'serial', 'brec', 'partfit', 'replace', 'service', 'cash', 'customers', 'print', 'greview', 'lickeys'];
/* Nakul (accounts login) also sees Staff Sheet Sales */
export const isNakul = () => !!S.user && (String(S.user.name || '').trim().split(/\s+/)[0].toUpperCase() === 'NAKUL' || String(S.user.loginId || '').trim().toUpperCase() === 'NAKUL');
export function userMenus() {
  if (!S.user || isAdmin() || isAcct()) return null;
  const k = String(S.user.name || '').trim().split(/\s+/)[0].toUpperCase(), k2 = String(S.user.loginId || '').trim().toUpperCase();
  return STAFF_MENUS[k] || STAFF_MENUS[k2] || null;
}
export function navItems() {
  const a = isAdmin();
  if (isAcct()) return ACCT_MENUS.concat(['sheetsales']);
  if (userMenus()) return userMenus();
  const l = ['dash', 'onsite', 'greview', 'products', 'purchase', 'pcmp', 'pos', 'sales', 'baki', 'levana', 'sheetsales', 'aisales', 'aipur', 'chal', 'partfit', 'replace', 'quotes', 'stock', 'serial', 'customers', 'orders', 'lickeys', 'brec', 'audit', 'print', 'reports', 'service', 'cash', 'ledger', 'tasks', 'worktasks', 'fixed', 'crm'];
  if (!a) { l.splice(l.indexOf('aisales'), 2); l.splice(l.indexOf('chal'), 1); l.splice(l.indexOf('crm'), 1); l.splice(l.indexOf('lickeys'), 1); }
  if (a) l.push('problems', 'users', 'settings');
  return l;
}

const subs = new Set();
let snap = { route: S.route, params: S.params, n: 0 };
export const navStore = { sub: f => { subs.add(f); return () => subs.delete(f); }, get: () => snap };
function emit() { snap = { route: S.route, params: S.params, n: snap.n + 1 }; subs.forEach(f => f()); }
export let onCrmBlocked = () => { };
export function setCrmBlocked(f) { onCrmBlocked = f; }

export function go(route, params, noPush) {
  if (route === 'shome') route = 'dash';   // staff Home removed for everyone (owner, 1 Jan 2027); an old saved screen opens the Dashboard
  { const um = userMenus(); if (um && !um.includes(route) && !(route === 'quote' && um.includes('quotes'))) route = um[0]; }
  if (route === 'crm' && isAdmin()) { const w = window.open(CRM_URL, '_blank'); if (!w) onCrmBlocked(); return; }
  if (isAcct() && !ACCT_MENUS.includes(route) && route !== 'quote' && route !== 'sheetsales') route = 'sales';
  if (route === 'sheetsales' && !isAdmin() && !isAcct()) route = isAcct() ? 'sales' : 'dash';
  if (!ROUTE_KEYS.includes(route) || (ADMIN_ONLY.includes(route) && !isAdmin())) route = isAcct() ? 'sales' : 'dash';
  if ((!noPush && S.route !== route) || (!noPush && params && Object.keys(params).length)) S.stack.push({ route: S.route, params: S.params });
  if (S.stack.length > 30) S.stack.shift();
  S.route = route; S.params = Object.assign({}, params || {});
  store.set('route', route);
  window.scrollTo(0, 0);
  emit();
}
/* first screen after login: Dashboard for everyone */
export const homeRoute = () => 'dash';
export function back() { const b = S.stack.pop(); if (b) go(b.route, b.params, true); else go(homeRoute(), {}, true); }
export function refresh() { emit(); }
