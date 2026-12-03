/* MF-105 (Matt Landsberg, Portal Feedback Dec 2 2026, confirmed Dec 2 2026 11:20 AM ET, Gmail 1a2378f2929feda0). Fake data only.
 * Seller Outstanding Mortgage Information gets an OPTIONAL "Current servicer name" next to the lender name. It does not replace the lender.
 * Answers saved before have no servicer and must still open, read and save. */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { validateForm, mortgageSummaryLines } from '../js/data/templates.js';
import { intakeFormHtml, mountIntakeForm } from '../js/pages/dealtaskform.js';
import { sellerMortgagesCard } from '../js/pages/dealpayoffs.js';
import { mortgagesFromAnswers, payoffInputFor } from '../js/data/seller-payoffs.js';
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
const olderAnswer = JSON.stringify([{ lender: 'Bank of Example (fake)', loan_number: '987456123', loan_type: 'HELOC' }]);
const newAnswer = JSON.stringify([{ lender: 'Bank of Example (fake)', servicer: 'Fake Servicing Co', loan_number: '987456123', loan_type: 'First' }]);

// 1. The form: a servicer box next to the lender, optional, on the first row and on "Add another mortgage"
const blank = toText(intakeFormHtml({ id: 't0', status: 'todo', canFill: true, fields, formData: {} }, { page: true }));
ok(blank.includes('data-mlender') && blank.includes('data-mservicer') && blank.includes('Current servicer name (optional)') && blank.indexOf('data-mlender') < blank.indexOf('data-mservicer') && blank.indexOf('data-mservicer') < blank.indexOf('data-mloan'), 'a blank form has Lender, then Current servicer name (optional), then Loan number');
ok(blank.includes('data-mloan') && blank.includes('data-mtype') && !/required/.test(blank.slice(blank.indexOf('data-mservicer') - 80, blank.indexOf('data-mservicer') + 120)), 'the lender, loan number and type are still there and the servicer is not required');
const src = readFileSync(new URL('../js/pages/dealtaskform.js', import.meta.url), 'utf8');
ok((src.match(/data-mservicer/g) || []).length >= 3, '"Add another mortgage" rows have the servicer box too');

// 2. An older answer (no servicer) opens, reads and saves; a new answer shows its servicer
const old = toText(intakeFormHtml({ id: 't1', status: 'todo', canFill: true, fields, formData: { mortgages: olderAnswer } }, { page: true }));
ok(old.includes('Bank of Example (fake)') && old.includes('data-mservicer'), 'an older answer opens with its lender and an empty servicer box');
const readOnly = toText(intakeFormHtml({ id: 't2', status: 'done', canFill: true, fields, formData: { mortgages: newAnswer } }, { page: true, doneReadOnly: true }));
ok(readOnly.includes('Servicer Fake Servicing Co') && readOnly.includes('Loan number 987456123') && !readOnly.includes('[{'), 'a finished answer reads as plain lines and shows the servicer');
ok(mortgageSummaryLines(olderAnswer)[0] === 'Bank of Example (fake) \u00b7 Loan number 987456123 \u00b7 Type HELOC', 'an older answer has no Servicer text in its summary');
ok(mortgageSummaryLines(newAnswer)[0] === 'Bank of Example (fake) \u00b7 Servicer Fake Servicing Co \u00b7 Loan number 987456123 \u00b7 Type First', 'a new answer lists the servicer right after the lender');
ok(mortgageSummaryLines('not json').length === 0 && mortgageSummaryLines(null).length === 0, 'an unreadable or empty answer lists nothing instead of breaking');

// 3. Server-side rule on the page: servicer is optional and capped, never an error
const longName = 'S'.repeat(300);
const saved = validateForm(fields, { mortgages: JSON.stringify([{ lender: 'L', servicer: '  ' + longName + '  ', loan_number: '1' }]) }, true);
ok(!saved.errors.length && JSON.parse(saved.data.mortgages)[0].servicer.length === 120, 'a long servicer is trimmed to 120 characters, with no error');
const noServicer = validateForm(fields, { mortgages: olderAnswer }, true);
ok(!noServicer.errors.length && JSON.parse(noServicer.data.mortgages)[0].servicer === '', 'leaving the servicer blank is fine');

// 4. Staff Payoffs: a Servicer column only when a seller gave one; the payoff keeps the lender name
const P = { payoffs: [] };
const withS = toText(sellerMortgagesCard(mortgagesFromAnswers({ mortgages: newAnswer }), P, true));
const withoutS = toText(sellerMortgagesCard(mortgagesFromAnswers({ mortgages: olderAnswer }), P, true));
ok(withS.includes('<th>Servicer</th>') && withS.includes('Fake Servicing Co') && withS.includes('Bank of Example (fake)'), 'Payoffs shows the servicer next to the lender when one was given');
ok(!withoutS.includes('<th>Servicer</th>') && withoutS.includes('Bank of Example (fake)'), 'Payoffs has no empty Servicer column for older answers');
const inp = payoffInputFor(mortgagesFromAnswers({ mortgages: newAnswer })[0], 1);
ok(inp.lender.name === 'Bank of Example (fake)' && inp.note.includes('servicer Fake Servicing Co'), 'adding it to a payoff tab keeps the lender as the payoff lender and notes the servicer');

// 5. A seller fills in the form: the servicer is saved on its row, a row without one saves too
const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '22 Seller Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.signInDev('u-seller');
const mortTask = (await api.listTasks(deal.id)).find((t) => t.templateCode === 'mortgage_info' && t.mine);
ok(!!mortTask, 'the seller has an Outstanding Mortgage Information task');
await api.saveTaskForm(mortTask.id, { mortgages: olderAnswer }, { complete: false });
const task = { ...(await api.getTask(mortTask.id)), dealId: deal.id };
document.body.innerHTML = toText(intakeFormHtml(task, { page: true, state: 'MD' }));
mountIntakeForm(document.body, { api, t: task, afterSave() {} });
const form = document.querySelector('form[data-intake-form]');
form.querySelectorAll('input[type="file"]').forEach((fi) => { if (!fi.files) Object.defineProperty(fi, 'files', { configurable: true, value: [] }); });
form.querySelector('[data-add-mortgage]').dispatchEvent(new window.Event('click', { bubbles: true }));
const rows = [...form.querySelectorAll('[data-mortgage-row]')];
ok(rows.length === 2 && rows[1].querySelector('[data-mservicer]'), '"Add another mortgage" adds a row with a servicer box');
rows[0].querySelector('[data-mservicer]').value = 'Fake Servicing Co';
rows[1].querySelector('[data-mlender]').value = 'Second Bank (fake)';
form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((r) => setTimeout(r, 30));
const after = JSON.parse((await api.getTask(mortTask.id)).formData.mortgages);
ok(after.length === 2 && after[0].servicer === 'Fake Servicing Co' && after[0].lender === 'Bank of Example (fake)' && after[1].lender === 'Second Bank (fake)' && !after[1].servicer, 'saving keeps the lender, saves the servicer on its own row, and a row without one is fine');
ok(!document.querySelector('.toast.err'), 'no error on save');

// 6. MF-104 still holds: no lender phone question, and the template is not changed (no SQL)
ok(!/data-mphone(?!-keep)/.test(src), 'still no lender phone question on the seller task');

console.log(fail ? fail + ' failed' : 'mf-105 servicer name passed');
if (fail) process.exit(1);
