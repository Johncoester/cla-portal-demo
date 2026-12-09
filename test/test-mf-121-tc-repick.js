/* MF-121 follow-up (Test Bot, Dec 8 2026 ~2:50 AM ET; tracker row 583). Two bugs on Place Order step 5, fake data only, no SQL.
 *  (1) Re-picking a Transaction coordinator kept the previous contact's email in the Email box, so the "same person as the agent" refusal kept
 *      firing until the email was cleared by hand. Picking a contact now replaces all four boxes; clearing the pick empties them.
 *  (2) The refusal / same-person toast stayed on screen after the coordinator was cleared or changed, and followed onto later pages.
 *      It now goes when the problem goes, and when the page is left.
 * This test mounts the real Place Order page on a DOM (linkedom) and uses the mock adapter. */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';

const { window, document } = parseHTML('<!doctype html><html><body><div id="root"></div></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event; globalThis.CustomEvent = window.CustomEvent;
globalThis.location = { hash: '#/orders/new', pathname: '/', search: '' };
const optionVal = (o) => (o && (o.getAttribute('value') ?? o.value)) || '';
Object.defineProperty(window.HTMLSelectElement.prototype, 'value', {
  get() { const opts = [...this.options || []]; const o = opts.find((x) => x.hasAttribute('selected') || x.selected) || opts[0]; return optionVal(o); },
  set(v) { const want = String(v); for (const o of [...this.options || []]) { if (optionVal(o) === want) o.setAttribute('selected', ''); else o.removeAttribute('selected'); } },
});
globalThis.FormData = class DomFormData { constructor(form) { this.pairs = []; if (!form) return; form.querySelectorAll('input, select, textarea').forEach((el) => { if (!el.name || el.disabled || el.type === 'file') return; if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) return; this.pairs.push([el.name, el.value]); }); }
  forEach(fn) { this.pairs.forEach(([k, v]) => fn(v, k)); } entries() { return this.pairs[Symbol.iterator](); } get(k) { const p = this.pairs.find((x) => x[0] === k); return p ? p[1] : null; } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
globalThis.sessionStorage = mem(); globalThis.localStorage = mem();
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };

const { createMockAdapter } = await import('../js/data/mock-adapter.js');
const { toText } = await import('../js/ui.js');
const { render } = await import('../js/pages/ordernew.js');
const { BUYER_AGENT_TC } = await import('../js/data/agent-tc.js');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-proc');
const withEmail = await api.createContact({ firstName: 'Dana', lastName: 'Coordinator-Fake', company: 'Fake TC Co', email: 'dana.tc@example.test', phone: '301-555-0142', contactType: 'agent_tc' });
const bare = await api.createContact({ firstName: 'Evan', lastName: 'NoEmail-Fake', company: '', email: '', phone: '', contactType: 'agent_tc' });
const user = await api.getSession();
const view = await render({ api, user, go: () => {} });
const root = document.getElementById('root');
root.innerHTML = toText(view.body);
view.mount(root);
for (const f of root.querySelectorAll('form')) Object.defineProperty(f, 'elements', { get() { return [...this.querySelectorAll('input, select, textarea, button')]; } });   // linkedom has no form.elements list

const box = (role) => root.querySelector(`[data-dir="p:${role}"]`);
const field = (role, k) => box(role).querySelector(`[data-dir-field="${k}"]`);
const pick = (role, value) => { const sel = box(role).querySelector('[data-dir-select]'); sel.dispatchEvent(new window.Event('pointerdown')); sel.value = value;   // 0850: like a person, press the dropdown first (that fills its full list)
   sel.dispatchEvent(new window.Event('change', { bubbles: true })); };
const tcState = () => ['person', 'company', 'phone', 'email'].map((k) => field(BUYER_AGENT_TC, k).value);
const toasts = () => [...document.querySelectorAll('#toasts .toast.err')];
const click = (el) => el.dispatchEvent(new window.Event('click', { bubbles: true }));
const next = () => { click(root.querySelector('[data-wiz-tab="agents"]')); click(root.querySelector('[data-wiz-next]')); };   // always from the Agents step
const hid = () => box(BUYER_AGENT_TC).querySelector('input[type=hidden]').value;
click(root.querySelector('[data-wiz-tab="agents"]'));

// Bug 1: the boxes follow the pick
pick('Buyer Agent', 'c-bagent');
pick(BUYER_AGENT_TC, 'c-bagent');
ok(field(BUYER_AGENT_TC, 'email').value === 'bianca.buyeragent@example.test', 'picking the agent as coordinator fills their email');
next();
ok(toasts().length === 1 && /agent/i.test(toasts()[0].textContent), 'the same-person refusal shows as a toast');

pick(BUYER_AGENT_TC, withEmail.id);
ok(tcState().join('|') === 'Dana Coordinator-Fake|Fake TC Co|301-555-0142|dana.tc@example.test', 'picking a different coordinator replaces person, company, phone and email: ' + tcState().join('|'));
ok(hid() === withEmail.id, 'the saved pick is the new coordinator');
ok(toasts().length === 0, 'the refusal toast is gone once the coordinator is a different person');
next();
ok(toasts().length === 0 && !/same|already/i.test(root.querySelector('[data-wiz-step="agents"] [data-wiz-errors]').textContent), 'Next no longer refuses: no same-person error is left from the old email');

pick(BUYER_AGENT_TC, bare.id);
ok(tcState().join('|') === 'Evan NoEmail-Fake|||', 'a coordinator with no company, phone or email leaves those boxes empty, not the last person\'s: ' + tcState().join('|'));

pick(BUYER_AGENT_TC, '');
ok(tcState().join('|') === '|||' && hid() === '', 'clearing the pick empties all four boxes and the saved pick');

// typed text with nothing picked is not wiped by choosing "Not listed"
field(BUYER_AGENT_TC, 'person').value = 'Typed By Hand';
pick(BUYER_AGENT_TC, '');
ok(field(BUYER_AGENT_TC, 'person').value === 'Typed By Hand', 'text typed by hand (no pick) stays when "Not listed" is chosen again');
field(BUYER_AGENT_TC, 'person').value = '';

// Bug 2: toast follows the condition
pick(BUYER_AGENT_TC, 'c-bagent');
next();
ok(toasts().length === 1, 'the refusal toast appears again for the same person');
pick(BUYER_AGENT_TC, '');
ok(toasts().length === 0, 'clearing the coordinator dismisses the toast');

pick(BUYER_AGENT_TC, 'c-bagent');
next();
ok(toasts().length === 1, 'the toast is up again');
field(BUYER_AGENT_TC, 'email').value = 'someone.else@example.test';
field(BUYER_AGENT_TC, 'email').dispatchEvent(new window.Event('input', { bubbles: true }));
ok(toasts().length === 0, 'typing a different email also dismisses it (the problem no longer applies)');

pick(BUYER_AGENT_TC, 'c-bagent');
next();
ok(toasts().length === 1, 'the toast is up once more');
view.unmount();
ok(toasts().length === 0, 'leaving the page dismisses the toast');

// the other (non-step) error toasts are not touched by this
const src = readFileSync(new URL('../js/pages/ordernew.js', import.meta.url), 'utf8');
ok(src.includes('stepErrors: true') && src.includes('dropStepToast(); };'), 'validation toasts are tracked and dropped on unmount');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
