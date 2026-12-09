/* Speed round eleven (Dec 9 2026). Test Bot at 0820: the first opens after a fresh browser start were still slow with no data reads. In a real
 * Chromium with the same profile reloaded (like the Test Bot's runs), the first click spent its time asking the system for fonts: the page header
 * (36 px light title, small eyebrow) sits outside the form the warm-up laid out, and the step list's check mark (set by the page after a draft is
 * restored) is in no text font, so the browser searched the system fonts for it on the click. The warm-up now lays out the header too and the
 * symbols the page writes later, in the step-number style. Fake data only. DOM: linkedom (CI installs it at /tmp/domtest).
 * Run: node --import ./test/register-supabase-fake.mjs test/test-speed-0830.js */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const { window, document } = parseHTML('<!doctype html><html><body><div id="app"><div id="view"></div></div></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
const store = new Map(); globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { warmPlaceOrderLayout } = await import('../js/pages/ordernew.js');
const calls = []; const spy = (n) => async () => { calls.push(n); return []; };
const api = { mode: 'hosted', claRepresentationReady: true, listContacts: spy('listContacts'), listSalesStaff: spy('listSalesStaff'), listProcessors: spy('listProcessors'), listPreprocessors: spy('listPreprocessors'), listActiveStaff: spy('listActiveStaff'), createDeal: spy('createDeal') };
const staff = { id: 'u1', role: 'Super admin', isAdmin: true, firstName: 'Fake', lastName: 'Admin' };
const view = document.getElementById('view'); const before = document.body.innerHTML;
const seen = []; const realAppend = view.appendChild.bind(view);
view.appendChild = (n) => { if (n && n.getAttribute && n.getAttribute('aria-hidden') === 'true') seen.push({ title: !!n.querySelector('.page-title, h2'), form: !!n.querySelector('form#nof'), sym: [...n.querySelectorAll('.wiz-num')].some((x) => x.textContent.includes('\u2713') && x.textContent.includes('\u2192')), first: n.firstChild && n.firstChild.nodeName }); return realAppend(n); };
ok(await warmPlaceOrderLayout({ api, user: staff }) === true, 'the warm-up starts for a person who can place orders');
await new Promise((r) => setTimeout(r, 700));
ok(seen.length === 7, 'each of the 7 steps is still laid out off screen once (' + seen.length + ')');
ok(seen.every((s) => s.title && s.form), 'the page header (title and eyebrow) is laid out with the form every time');
ok(seen.every((s) => s.sym), 'the step list carries the check mark and the other symbols the page writes later');
ok(calls.length === 0, 'the adapter is not asked for anything: ' + JSON.stringify(calls));
ok(document.body.innerHTML === before && !document.getElementById('nof'), 'nothing is left in the page afterwards');
ok(store.size === 0, 'no draft or other storage is written');
const src = readFileSync(new URL('../js/pages/ordernew.js', import.meta.url), 'utf8');
ok(src.includes("'\\u2713'") && src.includes("sym.textContent = '\\u2713!\\u2192\\u2190\\u2014\\u00b7\\u2026\\u00d7'"), 'the warm-up symbols include the check mark the step list uses');
ok(src.includes('while (scratch.firstChild) holder.appendChild(scratch.firstChild);'), 'the whole page body (header and form) goes into the off-screen holder');
console.log(fail ? `${fail} FAILED` : 'all passed');
process.exit(fail ? 1 : 0);
