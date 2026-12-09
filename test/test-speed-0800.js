/* Speed round eight (Dec 9 2026). Test Bot at stamp 0790: Place Order click 0.5 to 0.65 s with one data call, so the time is in the browser.
 * In a throttled real Chromium the first open spends about a third of its time on work the second open does not repeat (first-time word shaping,
 * parsing and layout of the form's text, the first run of render()). warmPlaceOrderLayout builds the form once with an empty people list, lays each
 * step out off screen on an idle slice, and throws it away. This checks that it touches no data, leaves nothing behind, only runs for people who can
 * place orders, and stops when the real form is open. Fake data only. DOM: linkedom (CI installs it at /tmp/domtest).
 * Run: node --import ./test/register-supabase-fake.mjs test/test-speed-0800.js */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const { window, document } = parseHTML('<!doctype html><html><body><div id="app"><div id="view"></div></div></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
const store = new Map(); globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { warmPlaceOrderLayout } = await import('../js/pages/ordernew.js');
ok(typeof warmPlaceOrderLayout === 'function', 'ordernew.js exports warmPlaceOrderLayout');

const calls = []; const spy = (n) => async () => { calls.push(n); return []; };
const api = { mode: 'hosted', claRepresentationReady: true, listContacts: spy('listContacts'), listSalesStaff: spy('listSalesStaff'), listProcessors: spy('listProcessors'), listPreprocessors: spy('listPreprocessors'), listActiveStaff: spy('listActiveStaff'), createContact: spy('createContact'), createDeal: spy('createDeal') };
const staff = { id: 'u1', role: 'Super admin', isAdmin: true, firstName: 'Fake', lastName: 'Admin' };
const view = document.getElementById('view');
const before = document.body.innerHTML;
let attaches = 0; const realAppend = view.appendChild.bind(view); view.appendChild = (n) => { if (n && n.getAttribute && n.getAttribute('aria-hidden') === 'true') attaches += 1; return realAppend(n); };
ok(await warmPlaceOrderLayout({ api, user: { id: 'u2', role: 'Sales Person', isAdmin: false } }) === false, 'a person who cannot place orders gets nothing built');
ok(await warmPlaceOrderLayout({}) === false, 'no person: nothing built');
// the real adapter is never asked for people, and nothing is written
const started = await warmPlaceOrderLayout({ api, user: staff });
ok(started === true, 'a person who can place orders starts the warm-up');
ok(await warmPlaceOrderLayout({ api, user: staff }) === false, 'it runs once per page load');
await new Promise((r) => setTimeout(r, 700));
ok(attaches === 7, 'each of the 7 steps is laid out off screen once (' + attaches + ')');
ok(calls.length === 0, 'the adapter is not asked for anything (people lists, creates): ' + JSON.stringify(calls));
ok(!document.getElementById('nof') && !document.querySelector('form#nof'), 'no form (and no ids) are left in the page afterwards');
ok(document.body.innerHTML === before, 'the page is exactly as it was');
ok(store.size === 0, 'no draft or other storage is written');

// when the real form is open the warm-up stops
{
  const { warmPlaceOrderLayout: again } = await import('../js/pages/ordernew.js?again');
  attaches = 0; const real = document.createElement('form'); real.id = 'nof'; document.body.appendChild(real);
  ok(await again({ api, user: staff }) === true, 'a second copy of the module starts too');
  await new Promise((r) => setTimeout(r, 400));
  ok(attaches === 0, 'with the real form open, nothing more is laid out off screen');
  real.remove();
}
// source pins
const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const src = readFileSync(new URL('../js/pages/ordernew.js', import.meta.url), 'utf8');
ok(/placeOrderCtx = \{ api, user: u \}/.test(app) && /warmPlaceOrderLayout\(ctx\)/.test(app) && /requestIdleCallback\(go/.test(app), 'app.js: starts the layout warm-up from the idle import, with the adapter and person of the page that painted');
ok(/runsOrders\(u\) && !placeOrderModules/.test(app), 'app.js: only for a person who can place orders, once');
ok(/document\.getElementById\('nof'\)\) (return;|\{ mark\(i >= parts\.length \? 'done' : 'stopped'\); return; \})/.test(src), 'ordernew.js: the warm-up stops when the real form is open');
ok(!/\bmount\(/.test(src.slice(src.indexOf('export async function warmPlaceOrderLayout'))), 'ordernew.js: the warm-up never calls mount()');
if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('speed 0800 passed');
process.exit(0);
