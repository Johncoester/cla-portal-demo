/* MF-131 (Matt Landsberg, email Dec 14 2026 3:58 PM ET, confirmed Dec 14 5:10 PM ET):
 * "Remove the Agent Fees box for agents and keep the Commission information task."
 * Agents (Buyer Agent, Listing Agent, and an agent's TC acting for them) no longer see the Agent fees box on Tasks,
 * and the page no longer reads agent fees for them. CLA staff and CLA TCs keep the box. Buyers and sellers never saw it.
 * Fake data only. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { toText } from '../js/ui.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { render as renderTasks } from '../js/pages/dealtasks.js';
import { agentFeesPanel, viewerOf } from '../js/pages/agent-fees-box.js';
import { intakeFormHtml } from '../js/pages/dealtaskform.js';
import { agentCommissionWords, AGENT_COMMISSION_NOTE, AGENT_COMMISSION_READONLY_HINT, COMMISSION_EDIT_HINT } from '../js/data/commission-task-edit.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;
globalThis.location = { hash: '#/deals/x/tasks', search: '', pathname: '/' };

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

const api = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { accounting: true } });
await api.signInDev('u-proc');
const deal = await api.createDeal({ street: '131 Fee Box Lane', city: 'Rockville', state: 'MD', zip: '20850', openDate: '2026-11-01', purchasePrice: '400000' });
await api.saveAgentFees(deal.id, 'listing', { commission: { basis: 'percent', percent: 3, amount: 12000, payer: 'seller' }, admin: null, other: [] }, '');
await api.saveAgentFees(deal.id, 'buyer', { commission: { basis: 'percent', percent: 2, amount: 8000, payer: 'buyer' }, admin: null, other: [] }, '');
const full = await api.getDeal(deal.id);
const proc = await api.getSession();

// Staff keep the box
globalThis.location.hash = '#/deals/' + full.id + '/tasks';
const staffHtml = toText((await renderTasks({ api, user: proc, deal: full, refresh() {}, go() {} })).body);
ok(staffHtml.includes('data-agent-fees-side="listing"') && staffHtml.includes('data-agent-fees-side="buyer"'), 'Processor (CLA staff) still sees the Agent fees box under both agent sections');

const seedTasks = await api.listTasks('deal-5');
const seedComm = await api.getTask(seedTasks.find((x) => x.templateCode === 'commissions').id);
ok(!!seedComm, 'fake data has a Commission information task to show');
const commissionTask = { ...seedComm, dealId: full.id, mine: true };
for (const [label, user] of [
  ['Listing Agent', { id: 'u-la', role: 'Listing Agent', roles: ['Listing Agent'], accountRole: 'Outside user' }],
  ['Buyer Agent', { id: 'u-ba', role: 'Buyer Agent', roles: ['Buyer Agent'], accountRole: 'Outside user' }],
  ['Listing Agent TC acting for the agent', { id: 'u-latc', role: 'Listing Agent TC', roles: ['Listing Agent TC', 'Listing Agent'], accountRole: 'Outside user' }],
]) {
  let reads = 0;
  const agentApi = { ...api, listTasks: async () => [{ ...commissionTask, fields: undefined, assignedRole: user.roles.includes('Buyer Agent') ? 'Buyer Agent' : 'Listing Agent', ownerId: user.id }], getAgentFees: async (...a) => { reads += 1; return api.getAgentFees(...a); } };
  const p = await agentFeesPanel({ api: agentApi, user }, full);
  ok(p && Object.keys(p.bySide).length === 0 && reads === 0, label + ': no Agent fees box and no agent-fee read');
  const html = toText((await renderTasks({ api: agentApi, user, deal: full, refresh() {}, go() {} })).body);
  ok(!html.includes('data-agent-fees') && !html.includes('data-agent-fee-side'), label + ': Tasks page shows no Agent fees box');
  ok(html.includes('Commission information'), label + ': the Commission information task is still listed');
  ok(reads === 0, label + ': opening Tasks makes no agent-fee read (one call fewer)');
}

// The task an agent opens no longer points to a box they cannot see (display only; hosted template text is unchanged)
const agentUser = { id: 'u-la', role: 'Listing Agent', roles: ['Listing Agent'], accountRole: 'Outside user' };
const forAgent = agentCommissionWords(structuredClone(seedComm), agentUser);
const agentForm = toText(intakeFormHtml(forAgent, { page: true, state: 'MD' }));
ok(!/Agent fees/.test(forAgent.description) && /Type your commission amount in Commission/.test(forAgent.description), 'agent: the task description no longer mentions the Agent fees box');
ok(agentForm.includes(AGENT_COMMISSION_NOTE) && !/Agent fees box/.test(agentForm), 'agent: the Your commission note says to type it on the task');
ok(agentForm.includes(AGENT_COMMISSION_READONLY_HINT) && !/Change it in Agent fees/.test(agentForm), 'agent: a read-only commission says CLA Title entered it and to message the processor');
ok(!/Agent fees/.test(COMMISSION_EDIT_HINT), 'agent: the type-here hint no longer mentions Agent fees');
const forStaff = agentCommissionWords(structuredClone(seedComm), proc);
const staffForm = toText(intakeFormHtml(forStaff, { page: true, state: 'MD' }));
ok(forStaff.description === seedComm.description && /Change it in Agent fees/.test(staffForm), 'staff: the task still points to the Agent fees box they keep');

// CLA TC and other staff keep it
ok(viewerOf({ role: 'Transaction Coordinator' }).kind === 'tc', 'CLA Transaction Coordinator keeps the box (confirms for their agents)');
for (const role of ['Sales Person', 'Sales Team', 'Sales Processor', 'Super admin']) ok(viewerOf({ role }).kind === 'staff', role + ' keeps the box');
for (const role of ['Client-Buyer', 'Client-Seller']) ok(viewerOf({ role, roles: [role], accountRole: 'Outside user' }) === null, role + ' never sees it');

console.log(fail ? fail + ' failed' : 'MF-131 agent fees box staff only passed');
if (fail) process.exit(1);
