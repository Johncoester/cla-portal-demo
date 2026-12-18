/* NG-9 (Nathaly Guerrero, Processor; SellerRegistration.mp4, Gmail 1a2847c7dea8a6af; confirmed Dec 17 2026 12:26 PM ET, Gmail 1a2850aa6ce2d098).
 * Seller Personal information (seller questionnaire): when the seller answers Yes to "Any vested owners deceased?", a required
 * "Deceased owner's full legal name" box (red asterisk) and the note "Please upload a copy of the death certificate in Documents." show right under it.
 * No or blank hides both and the name is not required. Mark complete is blocked when Yes and the name is blank; Save progress still saves partial answers.
 * The name is saved and shows for the processor on the Tasks tab, on the completed read-only view and on Intake by person.
 * The database file adds the same two questions to the stored templates, because the database drops answers that are not on the template. Fake data only. */
import { readFileSync, existsSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { intakeFormHtml, mountIntakeForm } from '../js/pages/dealtaskform.js';
import { render as intakeByPerson } from '../js/pages/dealintake.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window;
globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement;
globalThis.Node = window.Node;
globalThis.Event = window.Event;
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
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
const dom = (h) => parseHTML('<!doctype html><html><body>' + toText(h) + '</body></html>').document;
const setControl = (el, value) => {
  if (String(el.tagName).toUpperCase() !== 'SELECT') { el.value = value; return; }
  [...el.querySelectorAll('option')].forEach((o) => { if (!o.hasAttribute('value')) o.setAttribute('value', o.textContent); });
  [...el.querySelectorAll('option')].forEach((o) => { if (o.getAttribute('value') === value) o.setAttribute('selected', ''); else o.removeAttribute('selected'); });
  try { el.value = value; } catch (e) { /* linkedom select */ }
};
const type = (form, vals) => { for (const [n, v] of Object.entries(vals)) { const el = form.querySelector(`[name="${n}"]`); if (el) setControl(el, v); } };
const choose = (form, k, v) => { const el = form.querySelector(`[name="${k}"]`); setControl(el, v); el.dispatchEvent(new window.Event('change', { bubbles: true })); };
const box = (root, k) => root.querySelector(`.fld[data-k="${k}"]`);
const shown = (root, k) => { const b = box(root, k); return !!b && !b.hidden; };
const star = (root, k) => { const b = box(root, k); return !!b && !!b.querySelector('span.req'); };
const answer = (root, label) => { const dt = [...root.querySelectorAll('dl.answers dt')].find((d) => d.textContent.trim() === label); return dt && dt.nextElementSibling ? dt.nextElementSibling.textContent.trim() : undefined; };

const NAME = 'deceased_owner_name';
const NOTE = 'deceased_owner_note';
const NAME_LABEL = "Deceased owner's full legal name";
const NOTE_TEXT = 'Please upload a copy of the death certificate in Documents.';
// NG-8 (PR 684) made these seller questions required and added the required "Do you have an SSN or Tax ID?" Yes/No question
// (seller_has_tax_id). NG-9's Mark complete checks are about the deceased owner name, so each Mark complete below first answers the NG-8
// questions (deceased_owners itself is chosen by each check). No NG-9 assertion changed.
const ng8Required = { citizenship: 'U.S. Citizen', date_of_birth: '1980-01-02', divorce: 'No', primary_residence: 'Yes', homestead: 'Yes', tenants_after: 'No', in_state: 'Yes', name_changed: 'No', bankruptcy: 'No' };
const answerNg8 = (form) => { type(form, ng8Required); const gate = form.querySelector('[data-ng8-ssn-gate]'); if (gate) setControl(gate, 'No'); };
const base = { full_name: 'Sara Seller', email: 'sara.seller@example.test', cell_phone: '301-555-0100', current_address: '22 Seller Lane, Rockville, MD 20850', marital_status: 'Single', attending_closing: 'Yes', settlement_type: 'In person' };

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '22 Seller Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');
const taskOf = async (who, role) => { await api.signInDev(who); return (await api.listTasks(deal.id)).find((t) => t.templateCode === 'personal_info' && t.assignedRole === role); };

async function open(who, id, opts = {}) {
  await api.signInDev(who);
  const opened = await api.getTask(id);
  const task = { ...opened, dealId: deal.id, spouseRow: null };
  document.body.innerHTML = toText(intakeFormHtml(task, { page: true, state: 'MD', ...opts }));
  const calls = [];
  document.querySelectorAll('select option').forEach((o) => { if (!o.hasAttribute('value')) o.setAttribute('value', o.textContent); });
  mountIntakeForm(document.body, { api, t: task, afterSave(mode) { calls.push(mode); } });
  const form = document.querySelector('form[data-intake-form]');
  if (form) form.querySelectorAll('input[type="file"]').forEach((fi) => { if (!fi.files) Object.defineProperty(fi, 'files', { configurable: true, value: [] }); });
  return { form, calls, task };
}
const submit = async (form, mode) => {
  const b = form.querySelector(`button[data-mode="${mode}"]`);
  b.dispatchEvent(new window.Event('click', { bubbles: true }));
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await wait(); await wait(); await wait();
};

const seller = await taskOf('u-seller', 'Client-Seller');
ok(!!seller, 'the seller has a Personal information task');
await api.signInDev('u-seller');
const opened = await api.getTask(seller.id);
const keys = opened.fields.map((f) => f.k);
const iDec = keys.indexOf('deceased_owners');
ok(iDec >= 0 && keys[iDec + 1] === NAME && keys[iDec + 2] === NOTE, 'the name box and the death certificate note come right after "Any vested owners deceased?"');
const fName = opened.fields.find((f) => f.k === NAME);
ok(!!fName && fName.label === NAME_LABEL && fName.req === true && JSON.stringify(fName.when) === '["deceased_owners","Yes"]', 'the name box is "' + NAME_LABEL + '", required, shown only on Yes');

// ---- seller: blank and No hide both; Yes shows both ----
{
  const { form } = await open('u-seller', seller.id);
  ok(!!form, 'the seller can fill the form');
  ok(!!box(form, 'deceased_owners'), 'the seller form asks "Any vested owners deceased?"');
  ok(!shown(form, NAME) && !shown(form, NOTE), 'blank: the deceased owner name box and the death certificate note are hidden');
  choose(form, 'deceased_owners', 'Yes');
  ok(shown(form, NAME), 'Yes: the deceased owner name box shows');
  ok(star(form, NAME), 'Yes: the deceased owner name box has the red asterisk');
  ok(shown(form, NOTE) && box(form, NOTE).textContent.includes(NOTE_TEXT), 'Yes: the note asks "' + NOTE_TEXT + '"');
  const kids = [...form.children];
  ok(kids.indexOf(box(form, NAME)) === kids.indexOf(box(form, 'deceased_owners')) + 1 && kids.indexOf(box(form, NOTE)) === kids.indexOf(box(form, NAME)) + 1, 'Yes: the name box and note sit right under the question');
  choose(form, 'deceased_owners', 'No');
  ok(!shown(form, NAME) && !shown(form, NOTE), 'No: both are hidden again');
  choose(form, 'deceased_owners', '');
  ok(!shown(form, NAME) && !shown(form, NOTE), 'back to blank: both stay hidden');
}

// ---- No: Mark complete does not need the name ----
{
  const { form } = await open('u-seller', seller.id);
  type(form, base); choose(form, 'deceased_owners', 'No');
  answerNg8(form);   // NG-8 required seller answers, including No to "Do you have an SSN or Tax ID?"
  await submit(form, 'complete');
  const after = await api.getTask(seller.id);
  ok(after.status === 'done' && !after.formData[NAME], 'No: Mark complete works without a deceased owner name');
  await api.saveTaskForm(seller.id, { ...base, deceased_owners: 'No' });   // reopen as in progress for the next checks
}

// ---- Yes with a blank name: Save progress works, Mark complete is blocked ----
{
  const { form, calls } = await open('u-seller', seller.id);
  type(form, { ...base, citizenship: 'U.S. Citizen' }); choose(form, 'deceased_owners', 'Yes');
  await submit(form, 'save');
  const saved = await api.getTask(seller.id);
  ok(calls[0] === 'save' && saved.formData.deceased_owners === 'Yes' && saved.formData.citizenship === 'U.S. Citizen' && saved.status !== 'done', 'Yes with a blank name: Save progress saves the partial answers');
}
{
  const { form } = await open('u-seller', seller.id);
  const dbg = await api.getTask(seller.id);   ok(shown(form, NAME), 'reopening with Yes saved shows the name box');
  type(form, base); choose(form, 'deceased_owners', 'Yes');
  answerNg8(form);   // NG-8 required seller answers, including No to "Do you have an SSN or Tax ID?"
  await submit(form, 'complete');
  const after = await api.getTask(seller.id);
  ok(after.status !== 'done', 'Yes with a blank name: Mark complete is blocked');
  const b = box(form, NAME);
  ok(!!b && b.classList.contains('has-err') && b.querySelector('.ferr').textContent.includes(NAME_LABEL), 'Yes with a blank name: the name box is highlighted and says it is required');
}

// ---- Yes with the name: saved, and Mark complete works ----
{
  const { form } = await open('u-seller', seller.id);
  type(form, base); choose(form, 'deceased_owners', 'Yes'); type(form, { [NAME]: 'John Quincy Deceased' });
  answerNg8(form);   // NG-8 required seller answers, including No to "Do you have an SSN or Tax ID?"
  await submit(form, 'complete');
  await api.signInDev('u-seller');
  const after = await api.getTask(seller.id);
  ok(after.status === 'done' && after.formData[NAME] === 'John Quincy Deceased', 'Yes with the name: Mark complete works and the name is saved');
}

// ---- seller reopens the completed task: read-only answers show the name ----
{
  await api.signInDev('u-seller');
  const done = await api.getTask(seller.id);
  const ro = dom(intakeFormHtml({ ...done, dealId: deal.id }, { page: true, state: 'MD', doneReadOnly: true }));
  ok(!!ro.querySelector('[data-task-done-read-only]'), 'completed seller task opens read-only for the seller');
  ok(answer(ro, NAME_LABEL) === 'John Quincy Deceased', 'completed read-only view shows the deceased owner name');
}

// ---- processor: Tasks tab seller section (same form), read-only answers, Intake by person ----
{
  await api.signInDev('u-proc');
  const staff = await api.getTask(seller.id);
  ok(!!staff.canFill, 'the processor can open the seller section');
  const s = dom(intakeFormHtml({ ...staff, dealId: deal.id }, { state: 'MD' }));
  const inp = s.querySelector(`[name="${NAME}"]`);
  ok(!!inp && inp.getAttribute('value') === 'John Quincy Deceased', 'processor on the Tasks tab sees the saved deceased owner name');
  const ro = dom(intakeFormHtml({ ...staff, canFill: false }, { page: true, state: 'MD' }));
  ok(answer(ro, NAME_LABEL) === 'John Quincy Deceased', 'processor read-only answers show the deceased owner name');
  const page = await intakeByPerson({ api, deal: await api.getDeal(deal.id) });
  ok(answer(dom(page.body), NAME_LABEL) === 'John Quincy Deceased', 'Intake by person shows the deceased owner name');
}

// ---- processor edits: switching to No drops the name (it is not shown or kept) ----
{
  await api.signInDev('u-proc');
  const saved = await api.saveTaskForm(seller.id, { ...base, deceased_owners: 'No', [NAME]: 'John Quincy Deceased' });
  ok(!saved.formData[NAME], 'No: a leftover name is not kept');
  const page = await intakeByPerson({ api, deal: await api.getDeal(deal.id) });
  ok(answer(dom(page.body), NAME_LABEL) === undefined, 'No: Intake by person does not show a deceased owner name');
}

// ---- buyer Personal information is unchanged ----
{
  const buyer = await taskOf('u-buyer', 'Client-Buyer');
  await api.signInDev('u-buyer');
  const b = buyer ? await api.getTask(buyer.id) : null;
  ok(!!b && !b.fields.some((f) => f.k === NAME || f.k === NOTE || f.k === 'deceased_owners'), 'buyer Personal information does not get the seller questions');
}

// ---- database file ----
{
  const mig = new URL('../supabase/migrations/20261217154000_ng9_deceased_owner_name.sql', import.meta.url);
  const rb = new URL('../supabase/rollbacks/20261217154000_ng9_deceased_owner_name.sql', import.meta.url);
  ok(existsSync(mig) && existsSync(rb), 'the NG-9 database file and its rollback exist');
  if (existsSync(mig)) {
    const sql = readFileSync(mig, 'utf8');
    ok(/deceased_owner_name/.test(sql) && /deceased_owner_note/.test(sql) && /"req":true/.test(sql) && /\["deceased_owners","Yes"\]/.test(sql), 'the database file adds the required name shown on Yes, and the note');
    ok(/code = 'personal_info'/.test(sql) && !/update public\.tasks\b/.test(sql), 'the database file changes the stored templates only; copies and answers are not touched');
  }
}

console.log(fail ? fail + ' failed' : 'ng9 deceased owner name passed');
process.exit(fail ? 1 : 0);
