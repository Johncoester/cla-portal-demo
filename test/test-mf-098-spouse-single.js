/* MF-098 (Matt Landsberg, Portal Feedback Dec 1 2026). Fake data only.
 * Single hides Spouse information. Another status shows it again. Saving while Single does not require spouse answers and does not erase a spouse already saved. */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { intakeFormHtml, mountIntakeForm } from '../js/pages/dealtaskform.js';
import { spouseSectionHidden } from '../js/pages/spouse.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window;
globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement;
globalThis.Node = window.Node;
globalThis.Event = window.Event;

/* Node's FormData does not read a linkedom form. This stand-in copies the named fields the way a browser would. */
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

ok(spouseSectionHidden('Single') === true, 'Single hides Spouse information');
ok(['Married', 'Divorced', 'Widowed', '', null].every((s) => spouseSectionHidden(s) === false), 'any other marital status, including a blank choice, shows Spouse information');

const spouseRow = { participantId: 'p-seller', taskId: 't-seller', fullName: 'Sam Spouse', cellPhone: '301-555-0199', email: 'sam.spouse@example.test' };
const base = { id: 't1', templateCode: 'personal_info', canFill: true, fields: [{ k: 'marital_status', label: 'Marital status', type: 'select', req: true, opts: ['Single', 'Married', 'Divorced', 'Widowed'] }], spouseRow, spouseStaff: false };
const markup = (role, status) => toText(intakeFormHtml({ ...base, assignedRole: role, formData: { marital_status: status } }, { page: true, state: 'MD' }));
const hidden = (html) => /<fieldset[^>]*data-spouse-section[^>]*\shidden[\s>]/.test(html) || /<fieldset[^>]*\shidden[^>]*data-spouse-section/.test(html);

for (const role of ['Client-Seller', 'Client-Buyer']) {
  const single = markup(role, 'Single');
  ok(single.includes('Spouse information') && hidden(single), `${role} Personal information hides Spouse information when Marital status is Single`);
  for (const status of ['Married', 'Divorced', 'Widowed', '']) {
    const shown = markup(role, status);
    ok(shown.includes('Spouse information') && shown.includes('Sam Spouse') && !hidden(shown), `${role} shows Spouse information when Marital status is ${status || 'blank'}`);
  }
}

const css = readFileSync(new URL('../css/portal.css', import.meta.url), 'utf8');
ok(/\[hidden\]\s*\{\s*display:\s*none\s*!important/.test(css) && !/fieldset\.span2\s*\{[^}]*display\s*:\s*flex\s*!important/.test(css), 'a hidden Spouse information section stays off the screen on a phone');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '22 Seller Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');
const parties = (await api.getDeal(deal.id)).participants;
const sellerParty = parties.find((p) => p.role === 'Client-Seller');
await api.signInDev('u-seller');
const sellerPersonal = (await api.listTasks(deal.id)).find((t) => t.templateCode === 'personal_info' && t.assignedRole === 'Client-Seller' && t.mine);
const opened = await api.getTask(sellerPersonal.id);
const spouseInput = { fullName: 'Sam Spouse', citizenship: 'U.S. Citizen', gender: 'Female', maritalStatus: 'Married', cellPhone: '3015550199', homePhone: '', workPhone: '', email: 'sam.spouse@example.test', dateOfBirth: '1988-03-04', poaGiven: 'Yes' };
await api.saveSpouse(deal.id, sellerParty.id, spouseInput);
let spouseSaves = 0;
const origSaveSpouse = api.saveSpouse.bind(api);
api.saveSpouse = async (...args) => { spouseSaves += 1; return origSaveSpouse(...args); };

const task = { ...opened, dealId: deal.id, spouseRow: { participantId: sellerParty.id, taskId: opened.id, ...spouseInput }, spouseStaff: false, formData: { ...(opened.formData || {}), marital_status: 'Married' } };
document.body.innerHTML = toText(intakeFormHtml(task, { page: true, state: 'MD' }));
let savedMode = '';
mountIntakeForm(document.body, { api, t: task, afterSave(mode) { savedMode = mode; } });
const form = document.querySelector('form[data-intake-form]');
const section = form.querySelector('[data-spouse-section]');
const marital = form.querySelector('[name="marital_status"]');
/* The form's options use their text as the value, which a browser does on its own. linkedom does not, so the test sets it. */
const setControl = (el, value) => {
  if (!el) return;
  if (String(el.tagName).toUpperCase() !== 'SELECT') { el.value = value; return; }
  [...el.querySelectorAll('option')].forEach((o) => { if (!o.hasAttribute('value')) o.setAttribute('value', o.textContent); });
  [...el.querySelectorAll('option')].forEach((o) => { if (o.getAttribute('value') === value) o.setAttribute('selected', ''); else o.removeAttribute('selected'); });
};
const setStatus = (value) => { setControl(marital, value); marital.dispatchEvent(new window.Event('change', { bubbles: true })); };
ok(section && !section.hidden && section.textContent.includes('Spouse information'), 'the seller form starts with Spouse information showing');
setStatus('Single');
ok(section.hidden === true, 'choosing Single removes Spouse information');
setStatus('Widowed');
ok(section.hidden === false && form.querySelector('[name="spouseFullName"]').value === 'Sam Spouse', 'choosing Widowed shows Spouse information again, with the saved name still in the form');
setStatus('Divorced');
ok(section.hidden === false, 'Divorced shows Spouse information');
setStatus('Married');
ok(section.hidden === false, 'Married shows Spouse information');
setStatus('');
ok(section.hidden === false, 'clearing Marital status shows Spouse information');
setStatus('Single');
form.querySelector('[name="spouseCellPhone"]').value = '555';
form.querySelectorAll('input[type="file"]').forEach((fi) => { if (!fi.files) Object.defineProperty(fi, 'files', { configurable: true, value: [] }); });
const fill = { full_name: 'Sara Seller', email: 'sara.seller@example.test', cell_phone: '3015550100', current_address: '22 Seller Lane, Rockville, MD 20850', attending_closing: 'Yes', settlement_type: 'In person' };
for (const [name, value] of Object.entries(fill)) setControl(form.querySelector(`[name="${name}"]`), value);
// NG-8 (Nathaly, Dec 17 2026): the seller questionnaire now needs these answers, and No to "Do you have an SSN or Tax ID?", before Mark complete.
for (const [name, value] of Object.entries({ citizenship: 'U.S. Citizen', date_of_birth: '1980-01-02', divorce: 'No', primary_residence: 'Yes', homestead: 'Yes', tenants_after: 'No', deceased_owners: 'No', in_state: 'Yes', name_changed: 'No', bankruptcy: 'No' })) setControl(form.querySelector(`[name="${name}"]`), value);
const ng8Gate = form.querySelector('[data-ng8-ssn-gate]'); if (ng8Gate) setControl(ng8Gate, 'No');
form.querySelector('button[data-mode="complete"]').dispatchEvent(new window.Event('click', { bubbles: true }));
form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((r) => setTimeout(r, 30));
const kept = (await api.getSpouse(deal.id)).find((row) => row.participantId === sellerParty.id);
const done = await api.getTask(sellerPersonal.id);
ok(savedMode === 'complete' && done.status === 'done' && done.formData.marital_status === 'Single', 'saving as Single completes Personal information without spouse answers');
ok(spouseSaves === 0 && kept.fullName === 'Sam Spouse' && kept.cellPhone === '3015550199' && kept.email === 'sam.spouse@example.test' && kept.poaGiven === 'Yes', 'saving while Single does not rewrite or erase the spouse already saved');
ok(!document.querySelector('.toast.err'), 'a short spouse phone left in the hidden section does not block the save');
setStatus('Married');
ok(section.hidden === false && form.querySelector('[name="spouseFullName"]').value === 'Sam Spouse', 'after the save, choosing Married shows the same spouse answers again');

console.log(fail ? fail + ' failed' : 'mf-098 spouse single passed');
if (fail) process.exit(1);
