/* MF-104 (Matt Landsberg, Portal Feedback Dec 2 2026, confirmed Dec 2 2026 11:20 AM ET, Gmail 1a2378f2929feda0). Fake data only.
 * Seller Outstanding Mortgage Information no longer asks for the lender phone. Older answers that have a phone keep it and still open,
 * read, and save. Place Order's lender phone (MF-017) is a different question and is not touched here. */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { validateForm, mortgageSummaryLines, TEMPLATE_DEFS } from '../js/data/templates.js';
import { intakeFormHtml, mountIntakeForm } from '../js/pages/dealtaskform.js';
import { sellerMortgagesCard } from '../js/pages/dealpayoffs.js';
import { mortgagesFromAnswers } from '../js/data/seller-payoffs.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;
globalThis.FormData = class DomFormData {
  constructor(form) { this.pairs = []; if (!form || !form.querySelectorAll) return;
    form.querySelectorAll('input, select, textarea').forEach((el) => { if (!el.name || el.disabled || el.type === 'file') return; if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) return; this.pairs.push([el.name, el.type === 'checkbox' ? 'on' : el.value]); }); }
  forEach(fn) { this.pairs.forEach(([k, v]) => fn(v, k)); }
};
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

const fields = [{ k: 'mortgages', label: 'Mortgages', type: 'mortgages', req: false }];
const oldAnswer = JSON.stringify([{ lender: 'Bank of Example (fake)', phone: '301-555-0110', loan_number: '987456123', loan_type: 'HELOC' }, { lender: 'Old Credit Union (fake)', phone: '555-0111', loan_number: '4455', loan_type: 'First' }]);

// 1. The form: no phone question, on the first row or on "Add another mortgage"
const blank = toText(intakeFormHtml({ id: 't0', status: 'todo', canFill: true, fields, formData: {} }, { page: true }));
ok(blank.includes('data-mlender') && blank.includes('data-mloan') && blank.includes('data-mtype') && !/data-mphone(?!-keep)/.test(blank) && !/>Phone</.test(blank), 'a blank Outstanding Mortgage form has lender, loan number and type, and no phone question');
const src = readFileSync(new URL('../js/pages/dealtaskform.js', import.meta.url), 'utf8');
ok(!/data-mphone(?!-keep)/.test(src) && !src.includes('<label>Phone<'), '"Add another mortgage" rows have no phone question either');

// 2. An older answer with a phone still opens; the phone is carried quietly and shown to staff
const old = toText(intakeFormHtml({ id: 't1', status: 'todo', canFill: true, fields, formData: { mortgages: oldAnswer } }, { page: true }));
ok(old.includes('Bank of Example (fake)') && old.includes('Old Credit Union (fake)') && old.includes('data-mphone-keep') && !/>Phone</.test(old), 'an older answer opens with its lenders; its phone is kept out of sight, not asked');
const readOnly = toText(intakeFormHtml({ id: 't1', status: 'done', canFill: true, fields, formData: { mortgages: oldAnswer } }, { page: true, doneReadOnly: true }));
ok(readOnly.includes('Bank of Example (fake)') && readOnly.includes('Loan number 987456123') && readOnly.includes('Phone 301-555-0110') && !readOnly.includes('[{'), 'a finished older answer reads as plain lines (no raw list) and still shows its phone');
const newer = mortgageSummaryLines(JSON.stringify([{ lender: 'New Bank (fake)', loan_number: '1', loan_type: 'First' }]));
ok(newer.length === 1 && newer[0] === 'New Bank (fake) \u00b7 Loan number 1 \u00b7 Type First', 'a new answer has no phone in its summary');
ok(mortgageSummaryLines('not json').length === 0 && mortgageSummaryLines('').length === 0 && mortgageSummaryLines(null).length === 0, 'an unreadable or empty answer lists nothing instead of breaking');

// 3. Server-side rule on the page: no phone check any more, an older odd phone is kept
const saved = validateForm(fields, { mortgages: oldAnswer }, true);
ok(!saved.errors.length && JSON.parse(saved.data.mortgages)[1].phone === '555-0111', 'saving an older answer with a short phone is not refused');

// 4. Payoffs card: Phone column only when an older answer has a phone
const P = { payoffs: [] };
const withPhone = toText(sellerMortgagesCard(mortgagesFromAnswers({ mortgages: oldAnswer }), P, true));
const withoutPhone = toText(sellerMortgagesCard(mortgagesFromAnswers({ mortgages: JSON.stringify([{ lender: 'New Bank (fake)', loan_number: '1', loan_type: 'First' }]) }), P, true));
ok(withPhone.includes('<th>Phone</th>') && withPhone.includes('301-555-0110'), 'Payoffs still shows the phone from an older answer');
ok(!withoutPhone.includes('<th>Phone</th>') && withoutPhone.includes('New Bank (fake)') && withoutPhone.includes('data-po-seller-add='), 'Payoffs hides the empty Phone column for a new answer and still lists the lender');

// 5. A seller edits an older answer in the form: the phone survives the save, no error, a new row has none
const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '22 Seller Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.signInDev('u-seller');
const mortTask = (await api.listTasks(deal.id)).find((t) => t.templateCode === 'mortgage_info' && t.mine);
ok(!!mortTask, 'the seller has an Outstanding Mortgage Information task');
const opened = await api.getTask(mortTask.id);
ok(!opened.fields.some((f) => /phone/i.test(f.k)), 'the template itself has no phone question');
await api.saveTaskForm(mortTask.id, { mortgages: oldAnswer }, { complete: false });
const reopened = await api.getTask(mortTask.id);
const task = { ...reopened, dealId: deal.id };
document.body.innerHTML = toText(intakeFormHtml(task, { page: true, state: 'MD' }));
mountIntakeForm(document.body, { api, t: task, afterSave() {} });
const form = document.querySelector('form[data-intake-form]');
form.querySelectorAll('input[type="file"]').forEach((fi) => { if (!fi.files) Object.defineProperty(fi, 'files', { configurable: true, value: [] }); });
form.querySelector('[data-add-mortgage]').dispatchEvent(new window.Event('click', { bubbles: true }));
const rows = [...form.querySelectorAll('[data-mortgage-row]')];
ok(rows.length === 3 && !rows[2].querySelector('[data-mphone-keep]') && !rows[2].textContent.includes('Phone'), '"Add another mortgage" adds a row with no phone');
rows[0].querySelector('[data-mloan]').value = '111222333';
rows[2].querySelector('[data-mlender]').value = 'Third Bank (fake)';
form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((r) => setTimeout(r, 30));
const after = JSON.parse((await api.getTask(mortTask.id)).formData.mortgages);
ok(after.length === 3 && after[0].phone === '301-555-0110' && after[0].loan_number === '111222333' && after[1].phone === '555-0111' && !after[2].phone && after[2].lender === 'Third Bank (fake)', 'saving keeps each older phone, takes the edit, and adds the new mortgage without a phone');
ok(!document.querySelector('.toast.err'), 'an older short phone does not block the save');

// 6. Place Order lender phone (MF-017) is untouched
const order = readFileSync(new URL('../js/pages/ordernew.js', import.meta.url), 'utf8');
ok(/lender.?phone/i.test(order), 'Place Order still has its lender phone');
ok(!TEMPLATE_DEFS.some((t) => t.code === 'lender_info' && !t.fields.some((f) => f.k === 'officer_phone')), 'the buyer Lender task still asks for the loan officer phone');

console.log(fail ? fail + ' failed' : 'mf-104 no lender phone passed');
if (fail) process.exit(1);
