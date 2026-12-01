/* MF-093: seller, buyer, and agent task forms use a tighter vertical gap. Other forms keep the wider gap.
   Fake data only. The screen is exercised in a DOM (linkedom). */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window;
globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement;
globalThis.Node = window.Node;
globalThis.location = { origin: 'https://test.example', pathname: '/', hash: '#/deals/x/tasks/y', reload() {} };
globalThis.FormData = class { constructor(form) { this._v = {}; form.querySelectorAll('[name]').forEach((el) => { if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) return; if (!el.disabled) this._v[el.name] = el.value || ''; }); } forEach(fn) { Object.entries(this._v).forEach(([k, v]) => fn(v, k)); } entries() { return Object.entries(this._v); } };

const css = readFileSync(new URL('../css/portal.css', import.meta.url), 'utf8');
const htmlSrc = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

ok(/\.form-grid \{ display: grid; grid-template-columns: 1fr 1fr; gap: var\(--s4\) var\(--s5\); align-items: start; \}/.test(css), 'other forms still use the 16px by 20px gap');
ok(/form\[data-intake-form\]\.form-grid,\nform\[data-intake-form\] \.form-grid,\nform#atf\.form-grid,\nform#atf \.form-grid,\nform#signf\.form-grid \{ row-gap: var\(--s2\); \}/.test(css), 'task forms use the existing 8px row gap');
ok(!/form\[data-intake-form\][^{]*\{[^}]*grid-template-columns/.test(css), 'task forms do not change how many columns the fields use');
ok(/@media \(max-width: 860px\) \{[\s\S]*\.form-grid \{ grid-template-columns: 1fr; \}/.test(css), 'a phone still stacks every form in one column');
ok(htmlSrc.includes('css/portal.css?v=202611314810') && htmlSrc.includes('js/app.js?v=202611314900'), 'the stylesheet stamp stays on the tighter task-form spacing and the shell loads the notes-question code');

const { createMockAdapter } = await import('../js/data/mock-adapter.js');
const { toText } = await import('../js/ui.js');
const { intakeFormHtml, mountIntakeForm } = await import('../js/pages/dealtaskform.js');
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '12 Spacing Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.addParticipant(deal.id, 'c-lagent', 'Listing Agent');

const openForm = async (who, role, code) => {
  await api.signInDev(who);
  const listed = (await api.listTasks(deal.id)).find((t) => t.assignedRole === role && t.templateCode === code && t.kind === 'form');
  ok(!!listed, `${role} has a ${code} task`);
  if (!listed) return '';
  const task = await api.getTask(listed.id);
  return toText(intakeFormHtml({ ...task, canFill: true, status: 'todo' }, { page: true, state: 'MD' }));
};
const sellerHtml = await openForm('u-seller', 'Client-Seller', 'personal_info');
const buyerHtml = await openForm('u-buyer', 'Client-Buyer', 'personal_info');
const agentCommission = await openForm('u-lagent', 'Listing Agent', 'commissions');
ok(/<form id="tform" class="form-grid" data-intake-form=/.test(sellerHtml) && /Is the property your primary residence\?/.test(sellerHtml), 'the seller personal information form is the task form');
ok(/<form id="tform" class="form-grid" data-intake-form=/.test(buyerHtml) && /First-time home buyer in MD\?/.test(buyerHtml) && !/forwarding address/i.test(buyerHtml), 'the buyer personal information form is the task form');
ok(/<form id="tform" class="form-grid" data-intake-form=/.test(agentCommission) && /Broker fee/.test(agentCommission), 'the agent commission task is the same kind of form');

await api.signInDev('u-proc');
const sellerListed = (await api.listTasks(deal.id)).find((t) => t.assignedRole === 'Client-Seller' && t.templateCode === 'seller_proceeds');
const sellerTask = await api.getTask(sellerListed.id);
const staffHtml = toText(intakeFormHtml(sellerTask, { state: 'MD' }));
const staffExpand = staffHtml;
ok(/<form\s+class="form-grid" data-intake-form=/.test(staffExpand) && /Proceeds Instructions/.test(staffExpand) && /data-mode="complete"/.test(staffExpand) && /name="bank_name"/.test(staffExpand), 'staff Expand all shows the seller form with the same fields and buttons');
ok((sellerHtml.match(/name="/g) || []).length > 5, 'the seller form still has its fields');

await api.signInDev('u-lagent');
const agentListed = (await api.listTasks(deal.id)).find((t) => t.kind === 'agent' && t.templateCode === 'agent_transaction_info');
ok(!!agentListed, 'the listing agent has a transaction task');
const { render } = await import('../js/pages/dealagenttask.js');
const agentView = await render({ api, deal, params: { sub: agentListed.id }, go() {} });
const agentHtml = toText(agentView.body);
ok(/<form id="atf" class="form-grid"/.test(agentHtml) && /Estimated Closing Date/.test(agentHtml) && /Earnest deposit amount/.test(agentHtml), 'the agent task form is the agent page form');
ok(!agentHtml.includes('data-intake-form'), 'the agent task page is not the intake form');

await api.signInDev('u-seller');
const proceedsListed = (await api.listTasks(deal.id)).find((t) => t.assignedRole === 'Client-Seller' && t.templateCode === 'seller_proceeds' && t.mine);
const proceeds = await api.getTask(proceedsListed.id);
const root = document.createElement('div');
root.innerHTML = toText(intakeFormHtml(proceeds, { page: true, state: 'MD' }));
document.body.appendChild(root);
mountIntakeForm(root, { api, t: proceeds });
const bank = root.querySelector('[name="bank_name"]');
bank.value = 'Example Bank';
root.querySelector('[data-mode="complete"]').click();
root.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((r) => setTimeout(r, 0));
const bad = root.querySelector('.has-err .ferr');
ok(!!bad && /required|tick|Please/i.test(bad.textContent) && !/SQL|PGRST|23502/.test(bad.textContent), 'a blank required field still says what to fix');
ok(!!root.querySelector('[name="method"]') && bank && bank.value === 'Example Bank', 'what was typed is still on the form after the error');

console.log(fail ? fail + ' failed' : 'mf-093 task form spacing passed');
if (fail) process.exit(1);
