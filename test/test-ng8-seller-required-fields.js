/* NG-8 (Nathaly Guerrero, Processor; SellerRegistration.mp4, Gmail 1a2847c7dea8a6af; confirmed Dec 17 2026 12:26 PM ET, Gmail 1a2850aa6ce2d098).
 * Seller Personal information (seller questionnaire): Citizenship, Date of birth, "Do you have an SSN or Tax ID?" (Yes reveals a required SSN / Tax ID),
 * Currently getting divorced, primary residence, homestead, tenants at/after closing, any vested owners deceased, in-state resident,
 * name changed since purchase and ever declared bankruptcy are required (red asterisk; Mark complete blocked with a clear message).
 * Survey, water service provider, water meter location, ground rent and front foot benefit stay optional. Save progress is never blocked.
 * MF-110: a seller who already saved an SSN shows Yes and keeps the saved (masked) number. Buyer Personal information is unchanged. Fake data only. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { intakeFormHtml, mountIntakeForm } from '../js/pages/dealtaskform.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window;
globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement;
globalThis.Node = window.Node;
globalThis.Event = window.Event;
const store = new Map();
globalThis.FormData = class DomFormData {
  constructor(form) {
    this.pairs = [];
    if (!form || !form.querySelectorAll) return;
    form.querySelectorAll('input, select, textarea').forEach((el) => {
      if (!el.name || el.disabled) return;
      if (el.type === 'file') return;
      if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) return;
      this.pairs.push([el.name, el.type === 'checkbox' ? 'on' : el.value]);
    });
  }
  forEach(fn) { this.pairs.forEach(([k, v]) => fn(v, k)); }
};

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const wait = () => new Promise((r) => setTimeout(r, 40));
const setControl = (el, value) => {
  if (String(el.tagName).toUpperCase() !== 'SELECT') { el.value = value; return; }
  [...el.querySelectorAll('option')].forEach((o) => { if (!o.hasAttribute('value')) o.setAttribute('value', o.textContent); });
  [...el.querySelectorAll('option')].forEach((o) => { if (o.getAttribute('value') === value) o.setAttribute('selected', ''); else o.removeAttribute('selected'); });
  try { el.value = value; } catch (e) { /* linkedom select */ }
};
const type = (form, vals) => { for (const [n, v] of Object.entries(vals)) { const el = form.querySelector(`[name="${n}"]`); if (el) setControl(el, v); } };
const star = (form, k) => { const box = form.querySelector(`.fld[data-k="${k}"]`); return !!box && !!box.querySelector('span.req'); };
const toasts = () => [...document.querySelectorAll('.toast-text, .toast')].map((x) => x.textContent).join(' | ');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '22 Seller Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');
const taskOf = async (who, role) => { await api.signInDev(who); return (await api.listTasks(deal.id)).find((t) => t.templateCode === 'personal_info' && t.assignedRole === role); };

async function open(who, id, opts = {}) {
  await api.signInDev(who);
  const opened = await api.getTask(id);
  let ssnShown = '';
  try { ssnShown = (await api.readBuyerSsn(id)) || ''; } catch (e) { ssnShown = ''; }
  const task = { ...opened, dealId: deal.id, spouseRow: null, spouseStaff: !!opts.staff, ssnShown, ssnStaff: !!opts.staff };
  document.body.innerHTML = toText(intakeFormHtml(task, { page: true, state: 'MD', ...opts }));
  const calls = [];
  mountIntakeForm(document.body, { api, t: task, afterSave(mode) { calls.push(mode); } });
  const form = document.querySelector('form[data-intake-form]');
  if (form) form.querySelectorAll('input[type="file"]').forEach((fi) => { if (!fi.files) Object.defineProperty(fi, 'files', { configurable: true, value: [] }); });
  return { form, calls, task };
}
const submit = async (form, mode) => {
  const b = form.querySelector(`button[data-mode="${mode}"]`);
  b.dispatchEvent(new window.Event('click', { bubbles: true }));
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await wait(); await wait();
};

const REQUIRED = ['citizenship', 'date_of_birth', 'divorce', 'primary_residence', 'homestead', 'tenants_after', 'deceased_owners', 'in_state', 'name_changed', 'bankruptcy'];
const OPTIONAL = ['existing_survey', 'water_provider', 'water_meter', 'ground_rent', 'front_foot'];
const base = { full_name: 'Sara Seller', email: 'sara.seller@example.test', cell_phone: '301-555-0100', current_address: '22 Seller Lane, Rockville, MD 20850', marital_status: 'Single', attending_closing: 'Yes', settlement_type: 'In person' };
const allReq = { citizenship: 'U.S. Citizen', date_of_birth: '1980-01-02', divorce: 'No', primary_residence: 'Yes', homestead: 'Yes', tenants_after: 'No', deceased_owners: 'No', in_state: 'Yes', name_changed: 'No', bankruptcy: 'No' };

const seller = await taskOf('u-seller', 'Client-Seller');
ok(!!seller, 'the seller has a Personal information task');

// ---- seller form: asterisks ----
{
  const { form } = await open('u-seller', seller.id);
  ok(!!form, 'the seller can fill the form');
  for (const k of REQUIRED) ok(star(form, k), `seller: ${k} shows the red asterisk`);
  for (const k of OPTIONAL) {
    const box = form.querySelector(`.fld[data-k="${k}"]`);
    ok(!!box, `seller: optional ${k} is on the form`);
    ok(!star(form, k), `seller: optional ${k} has no asterisk`);
  }
  ok(star(form, 'full_name'), 'seller: already-required Full legal name keeps its asterisk');
  const gate = form.querySelector('[data-ng8-ssn-gate]');
  const gateBox = form.querySelector('[data-ng8-ssn-gate-box]');
  ok(!!gate && gateBox.textContent.includes('Do you have an SSN or Tax ID?'), 'seller: asks "Do you have an SSN or Tax ID?"');
  ok(!!gateBox && !!gateBox.querySelector('span.req'), 'seller: the SSN or Tax ID question has the red asterisk');
  ok(!!gate && !gate.value && !gate.querySelector('option[selected]'), 'seller: the SSN or Tax ID question starts unanswered when nothing is saved');
  const num = form.querySelector('[data-ng8-ssn-number]');
  ok(!!num && num.hidden, 'seller: the SSN / Tax ID box is hidden until Yes');
  ok(!!num && num.textContent.includes('SSN / Tax ID') && !!num.querySelector('span.req'), 'seller: the SSN / Tax ID box is labelled and marked required');
  ok(!!num && !!num.querySelector('[data-buyer-ssn]') && !!num.querySelector('[data-ssn-save]'), 'seller: the SSN box keeps its input and Save Social Security number button (MF-110)');
  if (gate && num) {
    setControl(gate, 'Yes'); gate.dispatchEvent(new window.Event('change', { bubbles: true }));
    ok(!num.hidden, 'seller: choosing Yes shows the SSN / Tax ID box');
    setControl(gate, 'No'); gate.dispatchEvent(new window.Event('change', { bubbles: true }));
    ok(num.hidden, 'seller: choosing No hides the SSN / Tax ID box');
  }
}

// ---- Save progress is never blocked ----
{
  const { form, calls } = await open('u-seller', seller.id);
  type(form, { ...base, citizenship: 'U.S. Citizen' });
  await submit(form, 'save');
  const saved = await api.getTask(seller.id);
  ok(calls[0] === 'save' && saved.formData.citizenship === 'U.S. Citizen' && saved.status !== 'done', 'seller: Save progress saves partial answers without blocking');
}

// ---- Mark complete blocked while required answers are missing ----
{
  const { form, calls } = await open('u-seller', seller.id);
  type(form, base);
  await submit(form, 'complete');
  const after = await api.getTask(seller.id);
  ok(calls.length === 0 && after.status !== 'done', 'seller: Mark complete is blocked while required answers are missing');
  for (const k of REQUIRED) ok(form.querySelector(`.fld[data-k="${k}"]`).classList.contains('has-err'), `seller: missing ${k} is highlighted`);
  ok(form.querySelector('[data-ng8-ssn-gate-box]').classList.contains('has-err'), 'seller: the unanswered SSN or Tax ID question is highlighted');
  for (const k of OPTIONAL) ok(!form.querySelector(`.fld[data-k="${k}"]`).classList.contains('has-err'), `seller: optional ${k} is not flagged`);
  const msg = toasts();
  ok(/Cannot mark complete yet/.test(msg) && /Citizenship/.test(msg) && /Date of birth/.test(msg) && /Do you have an SSN or Tax ID\?/.test(msg), 'seller: the message names the missing required fields (' + msg.slice(0, 200) + ')');
}

// ---- each required question blocks on its own ----
for (const k of REQUIRED) {
  const { form, calls } = await open('u-seller', seller.id);
  type(form, { ...base, ...allReq, [k]: '' });
  const gate = form.querySelector('[data-ng8-ssn-gate]'); if (gate) setControl(gate, 'No');
  await submit(form, 'complete');
  const after = await api.getTask(seller.id);
  ok(calls.length === 0 && after.status !== 'done' && form.querySelector(`.fld[data-k="${k}"]`).classList.contains('has-err'), `seller: Mark complete is blocked when only ${k} is blank`);
}

// ---- Yes without a number blocks; Yes with a number completes ----
{
  const { form, calls } = await open('u-seller', seller.id);
  type(form, { ...base, ...allReq });
  const gate = form.querySelector('[data-ng8-ssn-gate]'); if (gate) setControl(gate, 'Yes');
  await submit(form, 'complete');
  ok(calls.length === 0 && (await api.getTask(seller.id)).status !== 'done', 'seller: Yes with no SSN / Tax ID blocks Mark complete');
  ok(form.querySelector('[data-ng8-ssn-number]').classList.contains('has-err'), 'seller: the missing SSN / Tax ID is highlighted');
  const ssn = form.querySelector('[data-buyer-ssn]'); if (ssn) ssn.value = '900-12-3456';
  await submit(form, 'complete');
  const after = await api.getTask(seller.id);
  ok(calls[0] === 'complete' && after.status === 'done', 'seller: Yes with an SSN / Tax ID completes, with the optional fields left blank');
  ok(String(await api.readBuyerSsn(seller.id)).endsWith('3456'), 'seller: the SSN / Tax ID typed on Mark complete is saved separately');
  ok(!JSON.stringify(after.formData).includes('900123456') && !JSON.stringify(after.formData).includes('900-12-3456'), 'seller: the number is not stored with the answers');
}

// ---- MF-110: a seller who already saved an SSN sees Yes and keeps the masked number ----
{
  const { form } = await open('u-seller', seller.id);
  const gate = form.querySelector('[data-ng8-ssn-gate]');
  ok(!!gate && gate.value === 'Yes', 'seller with a saved SSN: the question shows Yes');
  const num = form.querySelector('[data-ng8-ssn-number]');
  ok(!!num && !num.hidden, 'seller with a saved SSN: the SSN / Tax ID box is shown');
  const mask = form.querySelector('[data-buyer-ssn-box] [data-ssn-mask]');
  ok(!!mask && mask.textContent === '***-**-3456', 'seller with a saved SSN: still sees only ***-**-3456');
  // finished task, seller: read-only completed view is unchanged (no form)
}

// ---- staff editing the seller section see the same required marks; staff read the full saved number ----
{
  const { form } = await open('u-proc', seller.id, { staff: true });
  if (form) {
    for (const k of REQUIRED) ok(star(form, k), `staff on the seller section: ${k} shows the red asterisk`);
    const gate = form.querySelector('[data-ng8-ssn-gate]');
    ok(!!gate && gate.value === 'Yes', 'staff on the seller section: saved SSN shows Yes');
  } else ok(false, 'staff can open the seller section');
}

// ---- No satisfies the question: a second seller answers No and completes with no number ----
{
  await api.signInDev('u-admin');
  const d2 = await api.createDeal({ street: '5 No Ssn Ct', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
  await api.addParticipant(d2.id, 'c-seller', 'Client-Seller');
  await api.signInDev('u-seller');
  const t2 = (await api.listTasks(d2.id)).find((t) => t.templateCode === 'personal_info' && t.assignedRole === 'Client-Seller');
  let { form, calls } = await open('u-seller', t2.id);
  type(form, { ...base, ...allReq });
  const gate = form.querySelector('[data-ng8-ssn-gate]'); if (gate) setControl(gate, 'No');
  await submit(form, 'save');
  ({ form, calls } = await open('u-seller', t2.id));
  const gate2 = form.querySelector('[data-ng8-ssn-gate]');
  ok(!!gate2 && gate2.value === 'No', 'seller: No is remembered after Save progress and reopening');
  ok((await api.getTask(t2.id)).formData.seller_has_tax_id === 'No', 'seller: No is saved with the answers (seller_has_tax_id), not only in this browser');
  ok(form.querySelectorAll('[data-ng8-ssn-gate]').length === 1, 'seller: the SSN or Tax ID question is drawn once');
  type(form, { ...base, ...allReq });
  await submit(form, 'complete');
  ok(calls[0] === 'complete' && (await api.getTask(t2.id)).status === 'done', 'seller: No satisfies the SSN question and Mark complete goes through');
  ok(!(await api.readBuyerSsn(t2.id)), 'seller: No saves no number');
}

// ---- Yes, type an SSN / Tax ID, switch to No: the hidden box is cleared, so the typed number is not saved ----
{
  await api.signInDev('u-admin');
  const d3 = await api.createDeal({ street: '9 Switch Back Rd', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
  await api.addParticipant(d3.id, 'c-seller', 'Client-Seller');
  await api.signInDev('u-seller');
  const t3 = (await api.listTasks(d3.id)).find((t) => t.templateCode === 'personal_info' && t.assignedRole === 'Client-Seller');
  let { form } = await open('u-seller', t3.id);
  type(form, { ...base, ...allReq });
  const gate = form.querySelector('[data-ng8-ssn-gate]');
  const num = form.querySelector('[data-ng8-ssn-number]');
  const ssn = form.querySelector('[data-buyer-ssn]');
  setControl(gate, 'Yes'); gate.dispatchEvent(new window.Event('change', { bubbles: true }));
  ok(!num.hidden, 'seller: Yes shows the SSN / Tax ID box before switching');
  ssn.value = '900-55-7777';
  setControl(gate, 'No'); gate.dispatchEvent(new window.Event('change', { bubbles: true }));
  ok(num.hidden, 'seller: switching Yes to No hides the SSN / Tax ID box');
  ok(ssn.value === '', 'seller: switching Yes to No clears the SSN / Tax ID typed in the hidden box');
  await submit(form, 'save');
  ok(!(await api.readBuyerSsn(t3.id)), 'seller: Save progress after switching Yes to No saves no number');
  ok((await api.getTask(t3.id)).formData.seller_has_tax_id === 'No', 'seller: switching Yes to No saves No as the answer');
  ({ form } = await open('u-seller', t3.id));
  ok(form.querySelector('[data-ng8-ssn-gate]').value === 'No' && form.querySelector('[data-ng8-ssn-number]').hidden, 'seller: after switching Yes to No and reopening, No stays and the box stays hidden');
}

// ---- buyer Personal information is unchanged ----
{
  const buyer = await taskOf('u-buyer', 'Client-Buyer');
  const { form } = await open('u-buyer', buyer.id);
  for (const k of ['citizenship', 'date_of_birth', 'divorce', 'primary_residence']) ok(!star(form, k), `buyer: ${k} stays optional (no asterisk)`);
  ok(!form.querySelector('[data-ng8-ssn-gate]'), 'buyer: no "Do you have an SSN or Tax ID?" question');
  const box = form.querySelector('[data-buyer-ssn-box]');
  ok(!!box && box.textContent.includes('Social Security number'), 'buyer: keeps the Social Security number box as before');
  type(form, { full_name: 'Bob Buyer', email: 'bob.buyer@example.test', cell_phone: '301-555-0101', current_address: '1 Buyer St', marital_status: 'Single', attending_closing: 'Yes' });
  const { calls } = { calls: [] };
  await submit(form, 'complete');
  ok((await api.getTask(buyer.id)).status === 'done', 'buyer: Mark complete still works without the seller questions');
  void calls;
}

console.log(fail ? fail + ' failed' : 'ng8 seller required fields passed');
if (fail) process.exit(1);
