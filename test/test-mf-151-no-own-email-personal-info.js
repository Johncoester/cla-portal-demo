/* MF-151 (Matt Landsberg, email Dec 14 2026 3:58 PM ET: "Remove the email field in Personal Information for buyers and sellers,
 * as their email is how they access the portal." Confirm-back answer Dec 14 5:10 PM ET: "keep the spouses email, as it may be needed.").
 * A buyer or seller filling their own Personal information no longer sees Email; the form carries their sign-in email in a hidden
 * field, because every published version still requires Email and the database checks it. Spouse email stays. Staff unchanged. Fake data only. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { readFileSync } from 'node:fs';
import { toText } from '../js/ui.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { intakeFormHtml, hideOwnEmail } from '../js/pages/dealtaskform.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document;
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const formOf = (t) => { const box = document.createElement('div'); box.innerHTML = toText(intakeFormHtml(t, { page: true, state: 'MD' })); return box; };

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '151 Email Way', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');

for (const [who, role] of [['u-buyer', 'Client-Buyer'], ['u-seller', 'Client-Seller']]) {
  await api.signInDev(who);
  const me = await api.getSession();
  const fileUser = { ...me, role, roles: [role], accountRole: 'Outside user' };   // the deal shell rewrites role to the role on this file
  const list = await api.listTasks(deal.id);
  const pi = await api.getTask(list.find((t) => t.templateCode === 'personal_info' && t.assignedRole === role && t.mine).id);
  ok(pi.fields.some((f) => f.k === 'email' && f.req), role + ': the published template still has Email as required (why the hidden field is needed)');
  hideOwnEmail(pi, fileUser);
  const box = formOf(pi);
  const visible = [...box.querySelectorAll('input[name="email"]')].filter((i) => i.getAttribute('type') !== 'hidden');
  const hidden = box.querySelector('input[type="hidden"][name="email"][data-own-email]');
  ok(visible.length === 0 && !box.querySelector('[data-k="email"]'), role + ': no Email question on their Personal information');
  ok(!!me.email && hidden && hidden.getAttribute('value') === me.email, role + ': the form carries their sign-in email (' + me.email + ') so Save and Complete still pass');
  ok(!!box.querySelector('input[name="cell_phone"]') && !!box.querySelector('input[name="full_name"]'), role + ': the other contact questions stay');
  // An email already saved on this copy is kept as is
  const again = hideOwnEmail({ ...pi, ownEmailHidden: undefined, formData: { email: 'typed.before@example.com' } }, fileUser);
  ok(again.ownEmailHidden === 'typed.before@example.com', role + ': an email already saved on the copy is kept, not replaced');
  const saved = await api.saveTaskForm(pi.id, { full_name: 'Fake Person', email: hidden.getAttribute('value') });
  ok(saved && ((saved.formData || {}).email === me.email || (await api.getTask(pi.id)).formData.email === me.email), role + ': a save stores their sign-in email on the copy');
}

// Spouse email stays (it is the spouse section, not this question)
ok(readFileSync(new URL('../js/pages/spouse.js', import.meta.url), 'utf8').includes("'spouseEmail'"), 'the spouse section still asks for the spouse email');

// Staff and agents are unchanged; no email known keeps the question
await api.signInDev('u-proc');
const proc = await api.getSession();
const procList = await api.listTasks(deal.id);
const buyerPi = await api.getTask(procList.find((t) => t.templateCode === 'personal_info' && t.assignedRole === 'Client-Buyer').id);
hideOwnEmail(buyerPi, proc);
ok(!buyerPi.ownEmailHidden && formOf(buyerPi).querySelector('input[name="email"]:not([type="hidden"])'), 'Processor still sees the Email question on a buyer\'s Personal information');
const agentTry = hideOwnEmail({ ...buyerPi, ownEmailHidden: undefined }, { id: 'a', role: 'Buyer Agent', roles: ['Buyer Agent'], accountRole: 'Outside user', email: 'agent@example.com' });
ok(!agentTry.ownEmailHidden, 'an agent opening it is unchanged');
const noEmail = hideOwnEmail({ ...buyerPi, ownEmailHidden: undefined, formData: {} }, { id: 'b', role: 'Client-Buyer', roles: ['Client-Buyer'], accountRole: 'Outside user', email: '' });
ok(!noEmail.ownEmailHidden, 'with no sign-in email known the question stays, so the form can still be completed');
const other = hideOwnEmail({ templateCode: 'forwarding_address', assignedRole: 'Client-Seller', fields: [] }, { role: 'Client-Seller', accountRole: 'Outside user', email: 's@example.com' });
ok(!other.ownEmailHidden, 'other tasks are untouched');

console.log(fail ? fail + ' failed' : 'MF-151 no own email on Personal information passed');
if (fail) process.exit(1);
