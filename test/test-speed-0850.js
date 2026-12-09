/* Speed round twelve (Dec 9 2026). With a real-sized directory (about 1,000 people, hundreds of agents), Place Order filled five agent, coordinator
 * and lender dropdowns with every option before the form could draw: at 12x CPU in the rig the click took about 1.25 s. Each dropdown now
 * starts with "Not listed" plus the person already picked, and gets its full list right after the form is drawn (one dropdown per task, the
 * open step first) or at once when it is focused, pressed or typed in. Mock data only (mock adapter). DOM: linkedom (CI installs it at /tmp/domtest).
 * Run: node --import ./test/register-supabase-fake.mjs test/test-speed-0850.js */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window;
globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement;
globalThis.Node = window.Node;
globalThis.Event = window.Event;
globalThis.KeyboardEvent = window.KeyboardEvent || window.Event;
globalThis.location = { href: 'https://testportal.example/#/orders/new', hash: '#/orders/new', search: '' };
window.scrollTo = () => {};
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
globalThis.sessionStorage = mem();
globalThis.localStorage = mem();
globalThis.FormData = class { constructor(form) { this.form = form; } entries() { const rows = []; this.form.querySelectorAll('[name]').forEach((el) => { if (el.type === 'radio' || el.type === 'checkbox') { if (el.checked) rows.push([el.name, el.value]); return; } if (el.tagName === 'SELECT') { const hit = [...el.querySelectorAll('option')].find((o) => o.selected || o.hasAttribute('selected')); rows.push([el.name, hit ? (hit.getAttribute('value') || '') : '']); return; } rows.push([el.name, el.value]); }); return rows[Symbol.iterator](); } getAll(name) { return [...this.entries()].filter(([k]) => k === name).map(([, v]) => v); } get(name) { const hit = [...this.entries()].find(([k]) => k === name); return hit ? hit[1] : null; } };
Object.defineProperty(window.HTMLFormElement.prototype, 'elements', { get() { return this.querySelectorAll('input, select, textarea, button'); } });
if (!window.HTMLInputElement.prototype.checkValidity) window.HTMLInputElement.prototype.checkValidity = function () { return true; };
if (!window.HTMLSelectElement.prototype.checkValidity) window.HTMLSelectElement.prototype.checkValidity = function () { return true; };
if (!window.HTMLTextAreaElement.prototype.checkValidity) window.HTMLTextAreaElement.prototype.checkValidity = function () { return true; };
try { Object.defineProperty(window.HTMLInputElement.prototype, 'files', { configurable: true, get() { return this.type === 'file' ? [] : undefined; } }); } catch (e) { /* linkedom already has files */ }
const selectValue = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value');
if (selectValue && !selectValue.set) {
  Object.defineProperty(window.HTMLSelectElement.prototype, 'value', {
    get() { const hit = [...this.options || []].find((o) => o.selected || o.hasAttribute('selected')); return hit ? hit.value : ''; },
    set(v) { [...this.options || []].forEach((o) => { const on = o.value === v; o.selected = on; if (on) o.setAttribute('selected', ''); else o.removeAttribute('selected'); }); },
  });
}
for (const C of [window.HTMLInputElement, window.HTMLSelectElement, window.HTMLTextAreaElement]) {
  if (!C.prototype.validity) Object.defineProperty(C.prototype, 'validity', { get() { return { valueMissing: false, typeMismatch: false, rangeOverflow: false, tooLong: false }; } });
  if (!('willValidate' in C.prototype)) Object.defineProperty(C.prototype, 'willValidate', { get() { return false; } });
}

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const tick = () => new Promise((r) => setTimeout(r, 40));

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-proc');
const user = await api.getSession();
const { render } = await import('../js/pages/ordernew.js');
const page = await render({ api, user, go() {} });
document.body.innerHTML = toText(page.body);
page.mount(document.body);
const sel = (role) => document.querySelector(`[data-dir="p:${role}"] [data-dir-select]`);
const roles = ['Buyer Agent', 'Listing Agent', 'Lender'];
ok(roles.every((r) => sel(r) && sel(r).querySelectorAll('option').length <= 2), 'right after mount each dropdown holds only "Not listed" (and a picked person): ' + roles.map((r) => sel(r).querySelectorAll('option').length).join(','));
sel('Lender').dispatchEvent(new window.Event('focus'));
ok(sel('Lender').querySelectorAll('optgroup').length > 0, 'focusing a dropdown fills its full list at once');
await new Promise((r) => setTimeout(r, 80));
ok(roles.every((r) => sel(r).querySelectorAll('optgroup').length > 0), 'shortly after the form is drawn every dropdown has its full list');
ok([...sel('Buyer Agent').querySelectorAll('option')].some((o) => o.getAttribute('value') === 'c-bagent'), 'the buyer agent list has the same agents as before');
// a picked person (restored draft) shows without the whole list
{
  const page2 = await render({ api, user, go() {} });
  const host = document.createElement('div'); document.body.appendChild(host); host.innerHTML = toText(page2.body);
  const card = host.querySelector('[data-dir="p:Buyer Agent"]'); card.querySelector('input[type=hidden]').value = 'c-bagent';
  page2.mount(host);
  const s2 = host.querySelector('[data-dir="p:Buyer Agent"] [data-dir-select]');
  ok(s2.querySelectorAll('option').length <= 2, 'before the full list, the dropdown is small (' + s2.querySelectorAll('option').length + ')');
}
const po = readFileSync(new URL('../js/pages/ordernew.js', import.meta.url), 'utf8');
ok(po.includes("['focus', 'pointerdown', 'mousedown', 'touchstart', 'keydown'].forEach((t) => sel.addEventListener(t, fill, { capture: true, passive: true }));"), 'a dropdown fills at once when a person focuses, presses or types in it');
ok(po.includes('if (snap.id && !full) { selected = snap.id; hid.value = snap.id; paint(); }'), 'a restored pick is kept without the whole list');
ok(po.includes("optCache.set(k, dirOptionsHtml(people, role))"), 'each kind of list is built once (agents, coordinators, lenders), with the same function as before');
console.log(fail ? `${fail} FAILED` : 'all passed');
process.exit(fail ? 1 : 0);
