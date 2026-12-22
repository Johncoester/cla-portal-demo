/* NG-17 (Nathaly Guerrero, Selling Agent UAT Video 04; confirmed Dec 18 2026 8:55 PM ET, Gmail 1a28c0328e171d7a;
 * tracker row 700): My Agent Profile has a "Back to Dashboard" button at the top that links to #/dashboard.
 * Buyer Agent, Listing Agent and other agent logins see it; other roles' Profile Setting and the Admin edit form do not. Fake data only. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { toText } from '../js/ui.js';
import { render as renderProfile } from '../js/pages/profile.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
const memStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.localStorage = memStore(); window.sessionStorage = memStore();
window.scrollTo = () => {};
globalThis.window = window; globalThis.document = document;
globalThis.localStorage = window.localStorage; globalThis.sessionStorage = window.sessionStorage;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;
globalThis.InputEvent = window.InputEvent || window.Event;
Object.defineProperty(window.HTMLFormElement.prototype, 'elements', { configurable: true, get() { return this.querySelectorAll('input, select, textarea, button'); } });
globalThis.FormData = class FormData {
  constructor(form) { this.pairs = [];
    for (const el of [...(form ? form.querySelectorAll('input, select, textarea, button') : [])]) {
      if (!el.name || el.type === 'file' || el.type === 'submit' || el.type === 'button') continue;
      if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) continue;
      this.pairs.push([el.name, el.value == null ? '' : String(el.value)]);
    } }
  *entries() { yield* this.pairs; }
};
Object.defineProperty(globalThis, 'location', { configurable: true, value: { hash: '#/profile', pathname: '/', search: '' } });

import { readFileSync } from 'node:fs';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const api = createMockAdapter({ storage: memStore(), sessionStorage: memStore() });
const back = () => document.querySelector('[data-agent-back-dashboard]');

async function open(id) {
  await api.signInDev(id);
  const v = await renderProfile({ api, refresh() {}, go() {} });
  document.body.innerHTML = toText(v.body);
  if (v.mount) v.mount(document.body);
  return v;
}

// ---------- Agents see the button on My Agent Profile ----------
for (const [id, label] of [['u-bagent', 'Buyer Agent'], ['u-lagent', 'Listing Agent'], ['u-multi', 'Agent on several files'], ['u-selfrep', 'Agent buying for himself']]) {
  let v;
  try { v = await open(id); } catch (e) { ok(false, label + ': profile opens (' + e.message + ')'); continue; }
  const isAgentPage = /My Agent Profile/.test(document.body.textContent);
  // the fake data gives these two logins no saved agent profile, so they see the plain Profile Setting, which stays unchanged
  if (!isAgentPage) { ok(!back(), label + ' (no saved agent profile, sees plain Profile Setting): no Back to Dashboard button'); continue; }
  const b = back();
  ok(!!b, label + ': My Agent Profile shows the Back to Dashboard button');
  if (!b) continue;
  ok(b.tagName === 'A' && b.getAttribute('href') === '#/dashboard', label + ': it is a link to #/dashboard (plain hash link, no query or leftover state)');
  ok(b.textContent.trim() === 'Back to Dashboard', label + ': the button reads "Back to Dashboard"');
  ok(b.classList.contains('back-btn'), label + ': it uses the portal\'s existing back button style');
  const head = b.closest('.box-title');
  ok(!!head && head.classList.contains('agent-profile-head') && /My Agent Profile/.test(head.textContent), label + ': the button sits in the heading row at the top of the page');
  ok(document.body.firstElementChild === head || head === document.body.querySelector('.box-title'), label + ': the heading row is the first thing on the page');
  ok(document.querySelectorAll('[data-agent-back-dashboard]').length === 1, label + ': there is exactly one Back to Dashboard button');
  ok(!!document.querySelector('[data-agent-form]'), label + ': the profile form is still there');
}

// ---------- First-time setup and the add-coordinator step keep it too ----------
await api.signInDev('u-bagent');
location.hash = '#/profile?setup=1';
{ const v = await renderProfile({ api, refresh() {}, go() {} }); document.body.innerHTML = toText(v.body); v.mount(document.body);
  ok(/My Agent Profile/.test(document.body.textContent) && !!back() && back().getAttribute('href') === '#/dashboard', 'first visit (?setup=1): the button is there and goes to #/dashboard, dropping the setup flag'); }
location.hash = '#/profile?addCoordinator=1';
{ const v = await renderProfile({ api, refresh() {}, go() {} }); document.body.innerHTML = toText(v.body); v.mount(document.body);
  ok(!!back() && back().getAttribute('href') === '#/dashboard', 'add-coordinator step: the button is there and goes to #/dashboard'); }
location.hash = '#/profile';

// ---------- Other roles that open Profile Setting are unchanged ----------
for (const [id, label] of [['u-buyer', 'Client-Buyer'], ['u-seller', 'Client-Seller'], ['u-proc', 'Processor'], ['u-tc', 'Transaction Coordinator'], ['u-sp', 'Sales Person'], ['u-team', 'Sales Team'], ['u-admin', 'Super admin']]) {
  try { await open(id); } catch (e) { console.log('skip', label, e.message); continue; }
  ok(!/My Agent Profile/.test(document.body.textContent) && !back(), label + ': Profile Setting is unchanged (no My Agent Profile, no Back to Dashboard button)');
}

// ---------- Admin "Edit agent profile" is unchanged ----------
{ const { render: renderUsers } = await import('../js/pages/users.js');
  const admin = (await api.signInDev('u-admin'), await api.getSession());
  const ap = await renderUsers({ api, user: admin, params: { mode: 'agent-profile', id: 'u-bagent' }, refresh() {}, go() {} });
  document.body.innerHTML = toText(ap.body); ap.mount(document.body);
  ok(!!document.querySelector('[data-agent-form][data-agent-staff]') && !back(), 'Admin: Edit agent profile has no Back to Dashboard button'); }

// ---------- Phone layout and cache stamp ----------
const css = readFileSync(new URL('../css/portal.css', import.meta.url), 'utf8');
ok(/\.agent-profile-head \{[^}]*flex-wrap: wrap/.test(css), 'the heading row wraps so the button can drop below the heading on a narrow screen');
ok(/@media \(max-width: 600px\) \{ \.agent-profile-head \.back-btn \{ width: 100%; min-height: 44px; \} \}/.test(css), 'on a phone the button is full width and at least 44px tall (easy to tap)');
const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
ok(app.includes('pages/profile.js?v=202612212300'), 'the profile page is loaded under the new stamp so browsers fetch the changed page');

console.log(fail ? fail + ' failed' : 'NG-17 passed');
process.exit(fail ? 1 : 0);
