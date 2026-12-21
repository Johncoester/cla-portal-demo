/* NG-13 (Nathaly Guerrero, Selling Agent UAT Video 04, Gmail 1a28b191113e3abb; confirmed Dec 18 2026 8:55 PM ET, Gmail 1a28c0328e171d7a;
 * tracker row 696): Brokerage name and License number are required, with the portal's red asterisk, on agent registration
 * (Set up your agent account) and on My Agent Profile. Submitting or saving without them is blocked with a plain message.
 * The Admin / Super admin "Edit agent profile" form is unchanged. Fake data only. */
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

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const redStar = (el) => { const label = el && el.closest('label'); return !!label && [...label.querySelectorAll('span.req')].some((s) => s.textContent.trim() === '*'); };
const reqAttrs = (el) => !!el && el.hasAttribute('required') && el.getAttribute('aria-required') === 'true';
const errText = (form) => { const e = form.querySelector('[data-form-err]'); return e && !e.hidden ? e.textContent.trim() : ''; };
const submit = async (form) => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await wait(60); };

const api = createMockAdapter({ storage: memStore(), sessionStorage: memStore() });

// ---------- Agent registration (invite link) ----------
const signup = await import('../js/pages/agent-signup.js');
const inv = await api.getAgentInvite('demo-lena-pending-0001');
ok(inv.status === 'pending' && inv.inviteKind !== 'client', 'the demo agent invite is pending and is an agent invite');
const view = await signup.render({ api, params: { token: 'demo-lena-pending-0001' }, go() {} });
document.body.innerHTML = toText(view.body);
view.mount(document.body);
let form = document.querySelector('[data-agent-form]');
ok(!!form && /Set up your agent account/.test(document.body.textContent), 'the agent invite opens "Set up your agent account"');
for (const [name, text] of [['firstName', 'First name'], ['lastName', 'Last name'], ['email', 'Email'], ['cellPhone', 'Cell phone'], ['brokerage', 'Brokerage name'], ['licenseNumber', 'License number']]) {
  ok(redStar(form.querySelector(`[name=${name}]`)), `registration: ${text} shows the red asterisk`);
}
for (const name of ['officePhone', 'street', 'city', 'otherContact']) ok(!redStar(form.querySelector(`[name=${name}]`)), `registration: ${name} stays optional (no asterisk)`);
const heads = [...form.querySelectorAll('h4')].map((h) => h.textContent.trim());
ok(heads.some((h) => h === 'Brokerage and office') && !heads.some((h) => /Brokerage and office.*optional/.test(h)), 'registration: the "Brokerage and office" heading no longer says optional');
for (const name of ['brokerage', 'licenseNumber']) ok(reqAttrs(form.querySelector(`[name=${name}]`)), `registration: ${name} has required and aria-required="true"`);
ok(!/four required fields/.test(document.body.textContent) && /required fields \(marked with \*\)/.test(document.body.textContent), 'registration: the welcome text no longer says only four fields are required');

let accepted = 0; const realAccept = api.acceptAgentInvite.bind(api);
api.acceptAgentInvite = async (...a) => { accepted += 1; return realAccept(...a); };
form.querySelector('[name=cellPhone]').value = form.querySelector('[name=cellPhone]').value || '301-555-0199';
form.querySelector('[name=brokerage]').value = '';
form.querySelector('[name=licenseNumber]').value = '';
await submit(form);
ok(accepted === 0, 'registration: Create my account with blank Brokerage name and License number does not create the account');
ok(errText(form) === 'Brokerage name and License number are required. Please fill them in.', 'registration: the message names both missing fields: "' + errText(form) + '"');
form.querySelector('[name=brokerage]').value = '   ';
form.querySelector('[name=licenseNumber]').value = 'FAKE-MD-1234';
await submit(form);
ok(accepted === 0 && errText(form) === 'Brokerage name is required. Please fill it in.', 'registration: spaces alone do not count as a Brokerage name');
form.querySelector('[name=brokerage]').value = 'Lena Realty (fake)';
form.querySelector('[name=licenseNumber]').value = '';
await submit(form);
ok(accepted === 0 && errText(form) === 'License number is required. Please fill it in.', 'registration: a blank License number is blocked');
form.querySelector('[name=licenseNumber]').value = 'FAKE-MD-1234';
await submit(form);
ok(accepted === 1, 'registration: with Brokerage name and License number filled in, the account is created');
const lena = await api.getMyAgentProfile().catch(() => null);
ok(!lena || (lena.brokerage === 'Lena Realty (fake)' && lena.licenseNumber === 'FAKE-MD-1234'), 'registration: the brokerage and license are saved');
api.acceptAgentInvite = realAccept;

// ---------- My Agent Profile (Buyer Agent and Listing Agent) ----------
for (const [id, label] of [['u-bagent', 'Buyer Agent'], ['u-lagent', 'Listing Agent']]) {
  await api.signInDev(id);
  const before = await api.getMyAgentProfile();
  const pv = await renderProfile({ api, refresh() {}, go() {} });
  document.body.innerHTML = toText(pv.body);
  pv.mount(document.body);
  form = document.querySelector('[data-agent-form]');
  ok(!!form && /My Agent Profile/.test(document.body.textContent), `${label}: Profile Setting shows My Agent Profile`);
  ok(redStar(form.querySelector('[name=brokerage]')) && redStar(form.querySelector('[name=licenseNumber]')), `${label}: Brokerage name and License number show the red asterisk`);
  ok(![...form.querySelectorAll('h4')].some((h) => /Brokerage and office.*optional/.test(h.textContent)), `${label}: the "Brokerage and office" heading no longer says optional`);
  for (const name of ['brokerage', 'licenseNumber']) ok(reqAttrs(form.querySelector(`[name=${name}]`)), `${label}: ${name} has required and aria-required="true"`);
  ok(!redStar(form.querySelector('[name=officePhone]')) && !redStar(form.querySelector('[name=street]')), `${label}: office phone and address stay optional`);
  let posts = 0; const realUpd = api.updateMyAgentProfile.bind(api);
  api.updateMyAgentProfile = async (p) => { posts += 1; return realUpd(p); };
  form.querySelector('[name=licenseNumber]').value = '';
  await submit(form);
  ok(posts === 0 && errText(form) === 'License number is required. Please fill it in.', `${label}: Save profile with a blank License number is blocked`);
  // auto-save must not save around the check either
  form.querySelector('[name=brokerage]').value = '';
  form.dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(1000);
  ok(posts === 0 && errText(form) === 'Brokerage name and License number are required. Please fill them in.', `${label}: auto-save with both blank does not save and shows the message`);
  ok((await api.getMyAgentProfile()).brokerage === before.brokerage, `${label}: the saved brokerage is unchanged after the blocked saves`);
  form.querySelector('[name=brokerage]').value = before.brokerage || 'Harbor Realty (fake)';
  form.querySelector('[name=licenseNumber]').value = before.licenseNumber || 'FAKE-MD-0505';
  await submit(form);
  ok(posts === 1 && !errText(form), `${label}: Save profile works once both are filled in`);
  api.updateMyAgentProfile = realUpd;
}

// ---------- Admin / Super admin "Edit agent profile" is unchanged ----------
const { render: renderUsers } = await import('../js/pages/users.js');
const admin = (await api.signInDev('u-admin'), await api.getSession());
const ap = await renderUsers({ api, user: admin, params: { mode: 'agent-profile', id: 'u-bagent' }, refresh() {}, go() {} });
document.body.innerHTML = toText(ap.body);
ap.mount(document.body);
form = document.querySelector('[data-agent-form]');
ok(!!form && form.hasAttribute('data-agent-staff'), 'Admin: Edit agent profile opens the staff form');
ok(!redStar(form.querySelector('[name=brokerage]')) && !form.querySelector('[name=licenseNumber]'), 'Admin: the staff form keeps Brokerage name without an asterisk and has no License number');
{ const b = form.querySelector('[name=brokerage]'); ok(!!b && !b.hasAttribute('required') && !b.hasAttribute('aria-required'), 'Admin: the staff form Brokerage name is not required'); }
ok([...form.querySelectorAll('h4')].some((h) => /Brokerage and office\s*\(optional\)/.test(h.textContent)), 'Admin: the staff heading still says (optional)');
form.querySelector('[name=brokerage]').value = '';
let adminPosts = 0; const realAdmin = api.adminUpdateAgentProfile.bind(api);
api.adminUpdateAgentProfile = async (...a) => { adminPosts += 1; return realAdmin(...a); };
await submit(form);
ok(adminPosts === 1, 'Admin: saving an agent profile with a blank brokerage still works as before');

console.log(fail ? fail + ' failed' : 'NG-13 passed');
process.exit(fail ? 1 : 0);
