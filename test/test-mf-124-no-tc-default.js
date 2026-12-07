/* MF-124 (Matt Landsberg, Dec 6 2026, Gmail 1a24c2ea923a7ccb, confirmed 1a24c3a0d255731f): "make the default to have no Transaction Coordinator but a select button
 * to add the Transaction Coordinator and their details. Currently it gets stuck if I have no transaction coordinator."
 * An agent's profile (and the coordinator list on a contact record) now starts with no coordinator and a button that opens the details form.
 * The first-time step has a way to carry on with none. Demo adapter, fake data only. */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { toText } from '../js/ui.js';
import { agentTcSectionHtml, mountAgentTcSection } from '../js/pages/agent-tc-panel.js';
import { render as renderProfile, firstProfileSave, isFirstProfileVisit, isAddCoordinatorStep, addCoordinatorPath, scrollToAddCoordinator } from '../js/pages/profile.js';
import { markAgentOnboard, AGENT_ONBOARD_KEY } from '../js/data/agent-profile.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
const memStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.localStorage = memStore(); window.sessionStorage = memStore();
window.scrollTo = () => {};
globalThis.window = window; globalThis.document = document;
globalThis.localStorage = window.localStorage; globalThis.sessionStorage = window.sessionStorage;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
globalThis.Event = window.Event;
globalThis.InputEvent = window.InputEvent || window.Event;
Object.defineProperty(window.HTMLFormElement.prototype, 'elements', {
  configurable: true,
  get() { return this.querySelectorAll('input, select, textarea, button'); },
});
globalThis.FormData = class FormData {
  constructor(form) {
    this.pairs = [];
    for (const el of [...(form && form.elements ? form.elements : [])]) {
      if (!el.name || el.type === 'file' || el.type === 'submit' || el.type === 'button') continue;
      if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) continue;
      this.pairs.push([el.name, el.value == null ? '' : String(el.value)]);
    }
  }
  *entries() { yield* this.pairs; }
};
const hash = { value: '#/profile' };
Object.defineProperty(globalThis, 'location', { configurable: true, value: { get hash() { return hash.value; }, set hash(v) { hash.value = v; }, pathname: '/', search: '' } });

// linkedom has no form.reset(); this stands in for it (clears the typed values, the way a browser does)
window.HTMLElement.prototype.reset = window.HTMLFormElement.prototype.reset = function reset() { this.querySelectorAll('input,textarea').forEach((el) => { if (el.type !== 'checkbox' && el.type !== 'radio') el.value = ''; }); };
// linkedom's form class has no .elements, so read the fields straight from the form
globalThis.FormData = class FormData { constructor(form) { this.pairs = [...form.querySelectorAll('input,select,textarea')].filter((el) => el.name && el.type !== 'file' && el.type !== 'submit' && el.type !== 'button').map((el) => [el.name, el.value == null ? '' : String(el.value)]); } *entries() { yield* this.pairs; } };
globalThis.FormData.prototype.get = function get(k) { const hit = this.pairs.find((x) => x[0] === k); return hit ? hit[1] : null; };   // the shim above only lists entries
// linkedom's <select>.value has no setter (a browser's does); give it one so the page code that clears the picker can run
const selProto = Object.getPrototypeOf(document.createElement('select'));
Object.defineProperty(selProto, 'value', { configurable: true, get() { return this._v === undefined ? '' : this._v; }, set(v) { this._v = String(v); } });
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

const api = createMockAdapter({ storage: memStore(), sessionStorage: memStore() });
async function as(id) { await api.signInDev(id); return api.getSession(); }

async function openProfile(id, { onboard = false, hashValue = '#/profile', store } = {}) {
  const session = await as(id);
  const box = store || memStore();
  if (onboard) markAgentOnboard(box);
  hash.value = hashValue;
  let went = '';
  let refreshed = 0;
  const orig = globalThis.sessionStorage;
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: box });
  window.sessionStorage = box;
  const view = await renderProfile({ api, refresh() { refreshed += 1; }, go(path) { went = path; } });
  document.body.innerHTML = toText(view.body);
  view.mount(document.body);
  return { session, went: () => went, refreshed: () => refreshed, form: document.querySelector('[data-agent-form]'), plain: document.querySelector('#pf'), box };
}

function restoreStorage(orig) {
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: orig });
  window.sessionStorage = orig;
}


const origStore = globalThis.sessionStorage;
const tick = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const q = (s) => document.querySelector(s);
const type = (name, v) => { const el = q(`[data-tc-add] [name="${name}"]`); el.value = v; };

// ---- both agent roles, a first-time visit with no coordinator ----
for (const [id, label] of [['u-bagent', 'Buyer Agent'], ['u-lagent', 'Listing Agent']]) {
  const first = await openProfile(id, { onboard: true });
  await tick();
  ok(!!q('[data-tc-empty]') && /That is fine/.test(q('[data-tc-empty]').textContent), `${label}: no coordinator is the default, and the page says that is fine`);
  ok(q('[data-tc-add]').hidden === true, `${label}: the details form is closed by default`);
  ok(q('[data-tc-open]') && !q('[data-tc-open]').hidden && q('[data-tc-open]').textContent.trim() === 'Add a transaction coordinator', `${label}: an Add a transaction coordinator button is shown`);
  ok(q('[data-agent-submit]').textContent.trim() === 'Save and continue', `${label}: the first Save says Save and continue`);
  first.form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(80);
  ok(first.went() === '/profile?addCoordinator=1', `${label}: the first save with no coordinator still moves on (to the add-coordinator step)`);
  restoreStorage(origStore);
}

// ---- the add-coordinator step: add one, or carry on with none ----
hash.value = '#/profile?addCoordinator=1';
const step = await openProfile('u-bagent', { hashValue: '#/profile?addCoordinator=1' });
await tick();
ok(q('[data-tc-continue]') && !q('[data-tc-continue]').hidden && q('[data-tc-continue]').getAttribute('href') === '#/orders', 'the step offers Continue without a coordinator (to Open Orders)');
ok(q('[data-tc-add]').hidden === true, 'the step still starts with no coordinator and the form closed');
q('[data-tc-open]').click();
ok(q('[data-tc-add]').hidden === false && q('[data-tc-open]').hidden === true && q('[data-tc-open]').getAttribute('aria-expanded') === 'true', 'the button opens the details form');
q('[data-tc-cancel]').click();
ok(q('[data-tc-add]').hidden === true && !q('[data-tc-open]').hidden, 'Cancel closes the form again');
q('[data-tc-open]').click();
// bad input first: plain messages, nothing saved, typed values stay
type('email', 'not-an-email'); type('firstName', 'Tia');
q('[data-tc-add]').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick();
ok(!q('[data-tc-err]').hidden && /email/i.test(q('[data-tc-err]').textContent) && q('[data-tc-empty]'), 'a bad email shows a plain message and adds nothing');
ok(q('[data-tc-add] [name="firstName"]').value === 'Tia', 'what was typed stays after a refused save');
type('email', ''); type('firstName', ''); type('company', '');
q('[data-tc-add]').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick();
ok(!q('[data-tc-err]').hidden && q('[data-tc-empty]'), 'an empty form asks for a name or company and adds nothing');
// a real one
type('firstName', 'Tia'); type('lastName', 'Coordinator-Fake'); type('email', 'tia.tc.fake@example.test'); type('phone', '301-555-0188'); type('company', 'Harbor Realty (fake)');
q('[data-tc-add]').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(120);
ok(!q('[data-tc-empty]') && /Tia/.test(q('[data-tc-table]').textContent) && /Harbor Realty/.test(q('[data-tc-table]').textContent), 'the added coordinator and their details show in the list');
ok(q('[data-tc-add]').hidden === true && q('[data-tc-open]').textContent.trim() === 'Add another transaction coordinator', 'the form closes after adding, and the button now says Add another');
const mineAgent = (await api.listContacts()).find((c) => c.profileId === 'u-bagent');
ok((await api.listAgentTcs(mineAgent.id)).length === 1, 'one coordinator is linked to this agent');
// remove -> back to the default
globalThis.confirm = () => true;
q('[data-tc-remove]').click(); await tick(120);
ok(!!q('[data-tc-empty]') && q('[data-tc-open]').textContent.trim() === 'Add a transaction coordinator', 'removing the coordinator goes back to no coordinator');
restoreStorage(origStore);

// ---- a later visit (not the step): no Continue link ----
hash.value = '#/profile';
await openProfile('u-lagent', { hashValue: '#/profile' }); await tick();
ok(q('[data-tc-continue]').hidden === true && q('[data-agent-submit]').textContent.trim() === 'Save profile', 'a normal profile visit has no Continue link and keeps Save profile');
restoreStorage(origStore);

// ---- read-only viewers and other roles ----
const ro = agentTcSectionHtml({ canEdit: false });
ok(!toText(ro).includes('data-tc-open') && toText(ro).includes('data-tc-readonly'), 'a read-only viewer gets no Add button');
for (const [id, label] of [['u-proc', 'processor'], ['u-tc', 'transaction coordinator'], ['u-admin', 'super admin'], ['u-buyer', 'buyer client']]) {
  const x = await openProfile(id, { onboard: true }); await tick();
  ok(!q('[data-agent-tcs]') && !!x.plain, `${label}: Profile Setting has no coordinator section (unchanged)`);
  restoreStorage(origStore);
}
// staff opening an agent's record get the same default
await as('u-admin'); const agentContact = (await api.listContacts()).find((c) => c.profileId === 'u-lagent');
document.body.innerHTML = toText(agentTcSectionHtml({ canEdit: true })); mountAgentTcSection(document.body, { api, agentContactId: agentContact.id, canEdit: true }); await tick();
ok(q('[data-tc-add]').hidden === true && !!q('[data-tc-empty]') && q('[data-tc-continue]').hidden === true, 'a processor or admin editing an agent record sees the same no-coordinator default');
const stale = readFileSync(new URL('../js/pages/agent-tc-panel.js', import.meta.url), 'utf8');
ok(!/data-tc-add[^>]*novalidate>\s*<h4/.test(stale.replace('hidden ', '')) || stale.includes('data-tc-add id="tc-add-form" hidden'), 'the form is closed in the markup itself');
console.log(fail ? fail + ' failed' : 'MF-124 no coordinator by default passed');
if (fail) process.exit(1);
