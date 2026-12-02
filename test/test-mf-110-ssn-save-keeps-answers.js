/* MF-110 (Matt Landsberg, Dec 2 2026, Gmail 1a2378f2929feda0, file FL-26-97545). Fake data only.
 * Bug: on Personal Information, typing the answers and then clicking "Save Social Security number" saved only the number and then
 * reloaded the form, so every answer typed since the last save was erased. The button now saves the answers with the number.
 * Checks seller and buyer, an open task and a finished one, and a bad number (nothing is erased and no reload happens). */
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
const wait = () => new Promise((r) => setTimeout(r, 30));

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '22 Seller Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');

const answers = { full_name: 'Sara Seller', email: 'sara.seller@example.test', cell_phone: '301-555-0100', current_address: '22 Seller Lane, Rockville, MD 20850' };

async function openForm(user, role) {
  await api.signInDev(user);
  const mine = (await api.listTasks(deal.id)).find((t) => t.templateCode === 'personal_info' && t.assignedRole === role && t.mine);
  const opened = await api.getTask(mine.id);
  const task = { ...opened, dealId: deal.id, spouseRow: null, spouseStaff: false };
  document.body.innerHTML = toText(intakeFormHtml(task, { page: true, state: 'MD' }));
  const calls = [];
  mountIntakeForm(document.body, { api, t: task, afterSave(mode) { calls.push(mode); } });
  const form = document.querySelector('form[data-intake-form]');
  type(form, opened.formData || {});   // the form opens with what was saved
  form.querySelectorAll('input[type="file"]').forEach((fi) => { if (!fi.files) Object.defineProperty(fi, 'files', { configurable: true, value: [] }); });
  return { id: mine.id, form, calls, task };
}
/* linkedom does not read a select's value from its options the way a browser does, so the test sets the options itself. */
const setControl = (el, value) => {
  if (String(el.tagName).toUpperCase() !== 'SELECT') { el.value = value; return; }
  [...el.querySelectorAll('option')].forEach((o) => { if (!o.hasAttribute('value')) o.setAttribute('value', o.textContent); });
  [...el.querySelectorAll('option')].forEach((o) => { if (o.getAttribute('value') === value) o.setAttribute('selected', ''); else o.removeAttribute('selected'); });
};
const type = (form, vals) => { for (const [n, v] of Object.entries(vals)) { const el = form.querySelector(`[name="${n}"]`); if (el) setControl(el, v); } };
const clickSsn = async (form, ssn) => { form.querySelector('[data-buyer-ssn]').value = ssn; form.querySelector('[data-ssn-save]').dispatchEvent(new window.Event('click', { bubbles: true })); await wait(); };

for (const [user, role, label] of [['u-seller', 'Client-Seller', 'Seller'], ['u-buyer', 'Client-Buyer', 'Buyer']]) {
  const { id, form, calls } = await openForm(user, role);
  ok(form.querySelector('[data-ssn-save]') && form.querySelector('[name="full_name"]'), `${label} Personal information shows the answers and the Save Social Security number button`);
  type(form, answers);
  await clickSsn(form, '123-45-6789');
  const saved = await api.getTask(id);
  ok(Object.entries(answers).every(([k, v]) => (saved.formData || {})[k] === v), `${label}: the answers typed before Save Social Security number are saved with the number`);
  ok(saved.status === 'in_progress', `${label}: the task is saved as progress, not completed`);
  ok(String(await api.readBuyerSsn(id)).endsWith('6789'), `${label}: the Social Security number is saved`);
  ok(!JSON.stringify(saved.formData || {}).includes('123-45-6789') && !JSON.stringify(saved.formData || {}).includes('123456789'), `${label}: the full number is not stored with the answers`);
  ok(calls.length === 1 && calls[0] === 'save', `${label}: the form reloads once, after everything is saved`);
  ok(form.querySelector('[name="full_name"]').value === answers.full_name, `${label}: the answers are still on the screen after Save`);

  // a bad number: nothing on the screen is erased, no reload, and the person is told what to do
  const second = await openForm(user, role);
  type(second.form, { full_name: 'Sara Seller Changed' });
  const before = (await api.getTask(second.id)).formData.full_name;
  await clickSsn(second.form, '12-3');
  ok(second.calls.length === 0 && second.form.querySelector('[name="full_name"]').value === 'Sara Seller Changed', `${label}: a bad number leaves what was typed on the screen and does not reload`);
  ok((await api.getTask(second.id)).formData.full_name === before, `${label}: a bad number saves nothing`);

  // a bad answer (email): the number may be saved, but the screen keeps everything and shows the field error
  type(second.form, { email: 'not-an-email' });
  await clickSsn(second.form, '987-65-4321');
  ok(second.calls.length === 0 && second.form.querySelector('[name="full_name"]').value === 'Sara Seller Changed', `${label}: a bad email leaves what was typed on the screen`);
}

// a finished task stays finished when the number is saved from the button
{
  await api.signInDev('u-seller');
  const mine = (await api.listTasks(deal.id)).find((t) => t.templateCode === 'personal_info' && t.assignedRole === 'Client-Seller' && t.mine);
  const full = await api.getTask(mine.id);
  const sample = (f) => (f.type === 'select' ? (f.opts || [])[0] : f.type === 'email' ? 'sara.seller@example.test' : f.type === 'phone' || /phone/.test(f.k) ? '301-555-0100' : f.type === 'date' ? '1980-01-02' : f.type === 'state' ? 'MD' : f.type === 'yesno' ? 'No' : 'Sample');
  const fill = { ...answers };
  for (const f of full.fields.filter((z) => z.req && !(z.k in fill))) fill[f.k] = sample(f);
  const finished = await api.saveTaskForm(mine.id, fill, { complete: true }).catch((e) => ({ error: e.message }));
  ok(finished.status === 'done', `the test could finish the seller form (${finished.error || 'done'})`);
  const { id, form, calls } = await openForm('u-seller', 'Client-Seller');
  await clickSsn(form, '111-22-3333');
  const after = await api.getTask(id);
  ok(after.status === 'done' && calls[0] === 'complete', 'a finished Personal information stays complete when the number is saved');
  ok(after.formData.full_name === answers.full_name, 'a finished Personal information keeps its answers when the number is saved');
}

console.log(fail ? fail + ' failed' : 'mf-110 ssn save keeps answers passed');
if (fail) process.exit(1);
