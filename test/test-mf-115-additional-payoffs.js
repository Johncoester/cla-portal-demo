/* MF-115 (Matt Landsberg, Dec 4 2026, Gmail 1a2426c754e20f51). Fake data only.
 * When the seller answers Yes to "Are there any other mortgages or HELOCs on the property?", two more payoff sections appear
 * (Lender, Current servicer, Loan number, Type) plus a notes box. All optional. mortgage_info v4. */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { TEMPLATE_DEFS, ADDL_PAYOFF_KEYS, ADDL_PAYOFF_NOTES_LABEL, fieldsForRole, fieldActive, validateForm, applyMortgageInfoV4, applyMortgageInfoV3, applySellerTasks } from '../js/data/templates.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { intakeFormHtml, mountIntakeForm } from '../js/pages/dealtaskform.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;
globalThis.FormData = class DomFormData {
  constructor(form) { this.pairs = []; if (!form || !form.querySelectorAll) return;
    form.querySelectorAll('input, select, textarea').forEach((el) => { if (!el.name || el.disabled || el.type === 'file') return; if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) return; this.pairs.push([el.name, el.type === 'checkbox' ? 'on' : el.value]); }); }
  forEach(fn) { this.pairs.forEach(([k, v]) => fn(v, k)); }
};
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

const v3 = TEMPLATE_DEFS.find((t) => t.code === 'mortgage_info' && t.version === 3);
const v4 = TEMPLATE_DEFS.find((t) => t.code === 'mortgage_info' && t.version === 4);
ok(v4 && v4.title === 'Outstanding Mortgage Information' && v4.roles.join() === 'Client-Seller', 'mortgage_info v4 is the same seller-only Outstanding Mortgage Information task');
ok(JSON.stringify(v4.fields.slice(0, 3)) === JSON.stringify(v3.fields) && v3.fields.length === 3, 'v4 keeps the v3 questions exactly (tick, mortgage list, required Yes/No) and v3 is unchanged');
const extra = v4.fields.slice(3);
const real = extra.filter((f) => f.type !== 'info');
ok(extra.length === 11 && real.length === 9, 'v4 adds two headings, eight payoff questions and one notes box');
for (const n of [1, 2]) {
  const labels = real.filter((f) => f.k.startsWith(`addl_${n}_`)).map((f) => f.label);
  ok(labels.join('|') === ['Lender', 'Current servicer', 'Loan number', 'Type'].map((l) => `Additional payoff ${n}: ${l}`).join('|'), `section ${n} has Lender, Current servicer, Loan number and Type`);
}
const notes = real.find((f) => f.k === 'addl_notes');
ok(notes && notes.type === 'textarea' && notes.label === ADDL_PAYOFF_NOTES_LABEL, 'one notes box');
ok(extra.every((f) => f.when && f.when[0] === 'other_mortgages' && f.when[1] === 'Yes') && extra.every((f) => f.req === false), 'every new question is optional and only shows on Yes');
ok(v4.fields.filter((f) => f.req).map((f) => f.k).join() === 'other_mortgages', 'the only required question is still the Yes/No');
ok(ADDL_PAYOFF_KEYS.length === 9, 'the list of new answer keys has nine entries');

// Showing and validating
const yes = { other_mortgages: 'Yes' };
ok(v4.fields.filter((f) => fieldActive(f, yes)).length === 14 && v4.fields.filter((f) => fieldActive(f, { other_mortgages: 'No' })).length === 3 && v4.fields.filter((f) => fieldActive(f, {})).length === 3, 'Yes shows all eleven new boxes; No or no answer shows none');
ok(v4.fields.filter((f) => fieldActive(f, { none: true, other_mortgages: 'Yes' })).length === 1, 'ticking "No mortgage on this property" hides every one of them');
const list = JSON.stringify([{ lender: 'Bank of Example (fake)', loan_number: '123456', loan_type: 'First' }]);
const bare = validateForm(v4.fields, { mortgages: list, other_mortgages: 'Yes' }, true);
ok(bare.errors.length === 0, 'Yes with all the new boxes blank still completes (all optional)');
const filled = validateForm(v4.fields, { mortgages: list, other_mortgages: 'Yes', addl_1_lender: 'Second Bank (fake)', addl_1_servicer: 'Servicer One', addl_1_loan_number: 'A-77', addl_1_type: 'HELOC', addl_2_lender: 'Third Bank (fake)', addl_notes: 'Payoff 2 is a second lien.' }, true);
ok(filled.errors.length === 0 && filled.data.addl_1_lender === 'Second Bank (fake)' && filled.data.addl_2_lender === 'Third Bank (fake)' && filled.data.addl_notes === 'Payoff 2 is a second lien.', 'filled boxes are accepted and kept');
const noAns = validateForm(v4.fields, { mortgages: list, other_mortgages: 'No', addl_1_lender: 'Leftover' }, true);
ok(noAns.errors.length === 0 && noAns.data.addl_1_lender === undefined, 'a leftover payoff answer is dropped when the answer is No');
ok(validateForm(v4.fields, { mortgages: list, addl_1_lender: 'x' }, true).errors.some((e) => e.k === 'other_mortgages'), 'failure case: completing without the Yes/No is still refused');

// Publish rule
const d = { taskTemplates: [{ ...v3, id: 'tt-mortgage_info-v3', active: true }], tasks: [
  { id: 'saved', templateCode: 'mortgage_info', templateId: 'tt-mortgage_info-v3', kind: 'form', status: 'todo', savedAt: 'x', formData: { other_mortgages: 'Yes' } },
  { id: 'fresh', templateCode: 'mortgage_info', templateId: 'tt-mortgage_info-v3', kind: 'form', status: 'todo', savedAt: null, formData: {} },
  { id: 'done', templateCode: 'mortgage_info', templateId: 'tt-mortgage_info-v3', kind: 'form', status: 'done', savedAt: null, formData: {} },
] };
const r = applyMortgageInfoV4(d);
ok(r.added.length === 1 && r.moved === 1 && d.tasks[1].templateVersion === 4, 'v4 is added and only the untouched to-do copy moves');
ok(d.tasks[0].templateId === 'tt-mortgage_info-v3' && d.tasks[0].formData.other_mortgages === 'Yes' && d.tasks[2].templateVersion !== 4, 'a copy with saved answers and a finished copy stay on v3');
ok(applyMortgageInfoV4(d).added.length === 0 && applyMortgageInfoV4(d).moved === 0, 'running it again changes nothing');
const old = { taskTemplates: [{ ...TEMPLATE_DEFS.find((t) => t.code === 'mortgage_info' && t.version === 1), id: 'tt-mortgage_info-v1', active: true }], tasks: [{ id: 'old', templateCode: 'mortgage_info', templateId: 'tt-mortgage_info-v1', kind: 'form', status: 'todo', savedAt: null, formData: {} }] };
applySellerTasks(old); applyMortgageInfoV3(old); applyMortgageInfoV4(old);
ok(old.tasks[0].templateVersion === 4, 'an untouched v1 copy moves up to v4');

// The seller's form, end to end
const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '24 Payoff Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.signInDev('u-seller');
const mort = (await api.listTasks(deal.id)).find((t) => t.templateCode === 'mortgage_info' && t.mine);
const open = await api.getTask(mort.id);
ok(open.templateVersion === 4 && open.fields.some((f) => f.k === 'addl_notes'), 'a new seller copy opens on v4');
const task = { ...open, dealId: deal.id };
document.body.innerHTML = toText(intakeFormHtml(task, { page: true, state: 'MD' }));
mountIntakeForm(document.body, { api, t: task, afterSave() {} });
const form = document.querySelector('form[data-intake-form]');
const sel = form.querySelector('[name="other_mortgages"]');
const setSel = (v) => { [...sel.querySelectorAll('option')].forEach((o) => { if (!o.hasAttribute('value')) o.setAttribute('value', o.textContent); if (o.getAttribute('value') === v) o.setAttribute('selected', ''); else o.removeAttribute('selected'); }); sel.dispatchEvent(new window.Event('change', { bubbles: true })); };
const shown = () => ADDL_PAYOFF_KEYS.concat('addl_1_head', 'addl_2_head').filter((k) => { const el = form.querySelector(`[data-k="${k}"]`); return el && !el.hidden; }).length;
ok(shown() === 0, 'before any answer none of the new boxes show');
setSel('Yes'); ok(shown() === 11, 'choosing Yes shows both payoff sections and the notes box');
const order = [...form.querySelectorAll('[data-k]')].map((e) => e.getAttribute('data-k'));
ok(order.indexOf('other_mortgages') < order.indexOf('addl_1_head') && order.indexOf('addl_1_type') < order.indexOf('addl_2_head') && order.indexOf('addl_2_type') < order.indexOf('addl_notes'), 'order: the Yes/No, section 1, section 2, then the notes');
setSel('No'); ok(shown() === 0, 'choosing No hides them again');
setSel('Yes');
form.querySelector('[name="addl_1_lender"]').value = 'Second Bank (fake)';
form.querySelector('[name="addl_notes"]').value = 'Second lien from 2019.';
const saved = await api.saveTaskForm(mort.id, { mortgages: list, other_mortgages: 'Yes', addl_1_lender: 'Second Bank (fake)', addl_notes: 'Second lien from 2019.' }, { complete: true });
ok(saved.status === 'done' && saved.formData.addl_1_lender === 'Second Bank (fake)' && saved.formData.addl_notes === 'Second lien from 2019.', 'the task completes and the extra answers are saved');
await api.signInDev('u-proc');
const proc = await api.getTask(mort.id);
const readOnly = toText(intakeFormHtml({ ...proc, status: 'done' }, { page: true, doneReadOnly: true, state: 'MD' }));
ok(readOnly.includes('Additional payoff 1: Lender') && readOnly.includes('Second Bank (fake)') && readOnly.includes('Second lien from 2019.') && !readOnly.includes('Additional payoff 2: Lender'), 'staff see the answers with clear labels; unanswered boxes are not listed');
await api.signInDev('u-buyer');
ok(!(await api.listTasks(deal.id)).some((t) => t.templateCode === 'mortgage_info'), 'a buyer does not get the Outstanding Mortgage task');

// The database file
const sql = readFileSync('supabase/migrations/20261204193000_mf115_additional_payoffs.sql', 'utf8');
const roll = readFileSync('supabase/rollbacks/20261204193000_mf115_additional_payoffs.sql', 'utf8');
ok(/drift: mortgage_info v3 is not the active version/.test(sql) && /task\.saved_at is null/.test(sql) && /lock_timeout/.test(sql) && /do \$readback\$/.test(sql), 'the database file checks drift, moves only untouched copies and ends with a readback');
ok(!/create (or replace )?function|create policy|alter policy|grant |drop /i.test(sql), 'it adds no function or policy and drops nothing');
ok(/active = true where code = 'mortgage_info' and version = 3/.test(roll) && !/delete\s+from/i.test(roll), 'the rollback makes v3 active again and deletes nothing');

ok(/version = 4 and active|v4 does not exist/.test(roll) && /v3 does not exist/.test(roll) && /already rolled back/.test(roll) && /readback/.test(roll) && /rollback refused/.test(roll), 'the rollback refuses unless v4 exists and is the one active version and v3 exists, does nothing on a second run, and ends with a readback');
ok(/should have 3 questions, so v3 plus the 11 new ones should total 14/.test(sql) && !/should have 3 questions before/.test(sql), 'the forward file\'s drift message matches what it checks (3 + 11 = 14)');

console.log(fail ? fail + ' failed' : 'mf-115 additional payoffs passed');
if (fail) process.exit(1);
