/* Walkthrough fix (Dec 21 2026): the TEST walkthrough (tests/e2e-roles/specs/janine-file.spec.js, "the buyer sees the agent
 * phone and not themselves on the closing team") sometimes found Citizenship back on "Lawful Permanent Resident" after the buyer set it
 * to blank and clicked Save progress. Cause: "Save progress" shows "Progress saved" and then draws the task page again from the server.
 * The old form stays on screen and editable until that redraw. The walkthrough changed Citizenship to blank in that gap, the redraw put
 * the saved answer back, and the Save click that followed (it waited for the new button) saved the old answer.
 * linkedom does not read a dropdown's current choice reliably, so the Citizenship dropdown case is checked in a real
 * browser on the mock portal (see the pull request). This check runs the real form code with a typed answer: save, change an answer while the save is finishing, redraw the form from what was saved, and
 * look at what the redrawn form shows. Fake data only. No browser, no playwright. */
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
      this.pairs.push([el.name, el.type === 'checkbox' ? 'on' : readValue(el)]);
    });
  }
  forEach(fn) { this.pairs.forEach(([k, v]) => fn(v, k)); }
};

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
/* linkedom does not keep a select's value the way a browser does; read and set the selected option instead. */
function readValue(el) {
  if (String(el.tagName).toUpperCase() !== 'SELECT') return el.value;
  const o = [...el.querySelectorAll('option')].find((x) => x.hasAttribute('selected'));
  return o ? (o.hasAttribute('value') ? o.getAttribute('value') : o.textContent) : '';
}
const setControl = (el, value) => {
  if (String(el.tagName).toUpperCase() !== 'SELECT') { el.value = value; return; }
  [...el.querySelectorAll('option')].forEach((o) => { if (!o.hasAttribute('value')) o.setAttribute('value', o.textContent); });
  [...el.querySelectorAll('option')].forEach((o) => { if (o.getAttribute('value') === value) o.setAttribute('selected', ''); else o.removeAttribute('selected'); });
  el.dispatchEvent(new window.Event('change', { bubbles: true }));
};

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '22 Buyer Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');
await api.signInDev('u-buyer');
const mine = (await api.listTasks(deal.id)).find((t) => t.templateCode === 'personal_info' && t.assignedRole === 'Client-Buyer' && t.mine);
ok(mine, 'the buyer has a Personal information task');

// a save that takes a while, like TEST
const realSave = api.saveTaskForm.bind(api);
let saveDelay = 0;
api.saveTaskForm = async (...a) => { if (saveDelay) await wait(saveDelay); return realSave(...a); };

async function draw() {
  const opened = await api.getTask(mine.id);
  const task = { ...opened, dealId: deal.id, spouseRow: null, spouseStaff: false };
  document.body.innerHTML = toText(intakeFormHtml(task, { page: true, state: 'MD' }));
  const calls = [];
  mountIntakeForm(document.body, { api, t: task, afterSave(mode) { calls.push(mode); } });
  const form = document.querySelector('form[data-intake-form]');
  form.querySelectorAll('input[type="file"]').forEach((fi) => { if (!fi.files) Object.defineProperty(fi, 'files', { configurable: true, value: [] }); });
  return { form, calls };
}
const saveProgress = (form) => { form.querySelector('button[data-mode="save"]').dispatchEvent(new window.Event('click', { bubbles: true })); form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); };

// 1. the walkthrough case, with a typed answer: the answer is changed while the previous save is finishing, then the redraw comes
{
  let { form } = await draw();
  setControl(form.querySelector('[name="notes"]'), 'Call after 5');
  saveDelay = 0; saveProgress(form); await wait(80);
  ({ form } = await draw());
  ok(form.querySelector('[name="notes"]').value === 'Call after 5', 'the note "Call after 5" is saved and shown');
  saveDelay = 120;
  saveProgress(form);
  await wait(30);
  setControl(form.querySelector('[name="notes"]'), '');   // cleared while the save is finishing
  form.querySelector('[name="notes"]').dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(200);
  const old = form;
  ({ form } = await draw());   // the redraw after "Progress saved"
  ok(old !== form && form.querySelector('[name="notes"]').value === '', 'a note cleared while the save was finishing is still blank after the redraw');
  ok(form.dataset.keptEditsWhileSaving === '1', 'the redrawn form marks that it put back an edit made while saving');
  saveDelay = 0; saveProgress(form); await wait(80);
  const stored = (await api.getTask(mine.id)).formData || {};
  ok(!stored.notes, 'the next Save progress saves the blank note');
}

// 2. a typed answer changed while the save is finishing is kept too
{
  let { form } = await draw();
  setControl(form.querySelector('[name="notes"]'), 'Call after 5');
  saveDelay = 120; saveProgress(form); await wait(30);
  setControl(form.querySelector('[name="notes"]'), 'Call after 6');
  form.querySelector('[name="notes"]').dispatchEvent(new window.Event('input', { bubbles: true }));
  await wait(200);
  ({ form } = await draw());
  ok(form.querySelector('[name="notes"]').value === 'Call after 6', 'a note changed while the save was finishing is still on the redrawn form');
}

// 3. nothing changed while saving: the redraw shows what was saved, and nothing is put back
{
  let { form } = await draw();
  setControl(form.querySelector('[name="citizenship"]'), 'U.S. Citizen');
  saveDelay = 60; saveProgress(form); await wait(200);
  ({ form } = await draw());
  ok(readValue(form.querySelector('[name="citizenship"]')) === 'U.S. Citizen', 'with no edit while saving, the redraw shows the saved Citizenship');
  ok(!form.dataset.keptEditsWhileSaving, 'with no edit while saving, nothing is put back');
}

// 4. a save that fails keeps what is on the screen and puts nothing back later
{
  let { form } = await draw();
  const good = api.saveTaskForm;
  api.saveTaskForm = async () => { throw new Error('Could not save'); };
  setControl(form.querySelector('[name="citizenship"]'), 'U.S. National');
  saveProgress(form); await wait(80);
  ok(readValue(form.querySelector('[name="citizenship"]')) === 'U.S. National', 'a failed save leaves the changed answer on the screen');
  api.saveTaskForm = good;
  ({ form } = await draw());
  ok(readValue(form.querySelector('[name="citizenship"]')) === 'U.S. Citizen', 'after a failed save, opening the form again shows the saved answer, not the unsaved one');
}

console.log(fail ? fail + ' failed' : 'save progress keeps edit during save passed');
if (fail) process.exit(1);
