/* MF-116 (Matt Landsberg, Dec 4 2026, Gmail 1a2426c754e20f51). Fake data only.
 * On a seller's "How you want your proceeds", choosing Wire transfer shows the exact line about confirming at settlement.
 * It is only a note: every wire box that was required is still required, and the bank address (MF-092) is not optional. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { intakeFormHtml, mountIntakeForm } from '../js/pages/dealtaskform.js';
import { WIRE_SETTLEMENT_LINE, withWireSettlementLine, TEMPLATE_DEFS, BANK_ADDRESS_QUESTION } from '../js/data/templates.js';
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

ok(WIRE_SETTLEMENT_LINE === 'We will ask you to confirm this at settlement. You may also leave this blank and provide wire information at settlement with the notary.', 'the line is word for word what Matt asked for');

// every version of the task gets the line right under the method question, nothing else changes
for (const def of TEMPLATE_DEFS.filter((d) => d.code === 'seller_proceeds')) {
  const out = withWireSettlementLine(def.fields, 'seller_proceeds');
  const i = out.findIndex((f) => f.k === 'method');
  ok(out.length === def.fields.length + 1 && out[i + 1].k === 'wire_settlement_line' && out[i + 1].type === 'info' && out[i + 1].when[1] === 'Wire transfer', `seller_proceeds v${def.version}: the line sits under the method question, only for Wire transfer`);
  // Rule 5 (Matt, Dec 4 7:16 PM ET): the only question that differs is bank_address, whose wording is now the account holder's address. Everything else is still compared exactly.
  const restored = out.filter((f) => f.k !== 'wire_settlement_line').map((f) => (f.k === 'bank_address' ? { ...f, label: BANK_ADDRESS_QUESTION } : f));
  ok(JSON.stringify(restored) === JSON.stringify(def.fields), `seller_proceeds v${def.version}: every other question is untouched`);
  ok(withWireSettlementLine(out, 'seller_proceeds').length === out.length, `seller_proceeds v${def.version}: adding it twice does not repeat it`);
}
const bank = TEMPLATE_DEFS.find((d) => d.code === 'seller_proceeds' && d.version === 5).fields.find((f) => f.k === 'bank_address');
ok(bank && bank.req === true, 'the bank address (MF-092) is still required');
const other = TEMPLATE_DEFS.find((d) => d.code === 'personal_info');
ok(withWireSettlementLine(other.fields, 'personal_info') === other.fields, 'no other task gets the line');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '22 Seller Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.signInDev('u-seller');
const tasks = await api.listTasks(deal.id);
const sp = tasks.find((t) => t.templateCode === 'seller_proceeds' && t.mine);
const opened = await api.getTask(sp.id);
const task = { ...opened, dealId: deal.id };
document.body.innerHTML = toText(intakeFormHtml(task, { page: true, state: 'MD' }));
mountIntakeForm(document.body, { api, t: task, afterSave() {} });
const form = document.querySelector('form[data-intake-form]');
const method = form.querySelector('[name="method"]');
const line = form.querySelector('[data-k="wire_settlement_line"]');
const setMethod = (v) => { [...method.querySelectorAll('option')].forEach((o) => { if (!o.hasAttribute('value')) o.setAttribute('value', o.textContent); if (o.getAttribute('value') === v) o.setAttribute('selected', ''); else o.removeAttribute('selected'); }); method.dispatchEvent(new window.Event('change', { bubbles: true })); };
ok(line && line.textContent.trim() === WIRE_SETTLEMENT_LINE, 'the seller form carries the line, with no heading or extra words');
ok(!line.querySelector('strong'), 'no empty heading is drawn');
setMethod('Check sent by FedEx'); ok(line.hidden === true, 'hidden while the seller picks Check sent by FedEx');
setMethod('Check at settlement'); ok(line.hidden === true, 'hidden while the seller picks Check at settlement');
setMethod('Wire transfer'); ok(line.hidden === false, 'shown as soon as the seller picks Wire transfer');
const order = [...form.querySelectorAll('[data-k]')].map((e) => e.getAttribute('data-k'));
ok(order[order.indexOf('method') + 1] === 'wire_settlement_line', 'it appears directly under the method question');
ok(form.querySelector('[data-k="bank_address"] .req') && form.querySelector('[data-k="bank_name"] .req') && form.querySelector('[data-k="routing"] .req') && form.querySelector('[data-k="account"] .req') && form.querySelector('[data-k="account_name"] .req'), 'every wire box still shows its required star');
// failure case: Mark complete with Wire and the boxes blank still stops, and the line is not saved as an answer
setMethod('Wire transfer');
form.querySelector('button[data-mode="complete"]').dispatchEvent(new window.Event('click', { bubbles: true }));
form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((r) => setTimeout(r, 40));
const after = await api.getTask(sp.id);
ok(after.status !== 'done', 'Mark complete on Wire with the bank boxes blank is still refused');
ok(!('wire_settlement_line' in (after.formData || {})), 'the line is never saved as an answer');

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all passed');
