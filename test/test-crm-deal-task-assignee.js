/* Deal tasks in the CRM can be assigned to any active CRM user, including a sales rep.
 * The single-task Assigned to list and mass update both use the CRM user list already on the page.
 * A processor still cannot edit. A lead task still follows the old owner rule.
 * Fake data only. Run: node test/test-crm-deal-task-assignee.js
 */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { taskModal } from '../js/pages/crm-forms.js';
import { bulkBar, wireBulk } from '../js/pages/crm-bulk.js';
import { toText } from '../js/ui.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear() { m.clear(); }, key: (i) => [...m.keys()][i], get length() { return m.size; } }; };

const page = readFileSync(new URL('../js/pages/crm-bulk.js', import.meta.url), 'utf8');
ok(page.includes('data-bulk-assignee') && page.includes('Assign to') && page.includes("entity: 'deal'") && page.includes('ownerId'), 'mass update of a deal task asks for a CRM user');
ok(!page.includes("Assigned to the file's Processor") && !page.includes("assignedRole: 'Processor'"), 'a deal task is not forced onto the file processor');

const { window, document } = parseHTML('<!doctype html><html><body><div id="app"></div></body></html>');
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const local = mem();
window.localStorage = local;
window.sessionStorage = mem();
globalThis.window = window;
globalThis.document = document;
globalThis.localStorage = local;
globalThis.sessionStorage = window.sessionStorage;
globalThis.HTMLElement = window.HTMLElement;
globalThis.Node = window.Node;
globalThis.Event = window.Event;
window.history = { replaceState() {} };
let hash = '#/crm/deals';
const location = { get hash() { return hash; }, set hash(v) { hash = String(v); }, search: '', pathname: '/', href: 'http://localhost/' };
window.location = location;
globalThis.location = location;

function fresh() { return createMockAdapter({ storage: mem(), sessionStorage: mem() }); }
const names = (rows) => (rows || []).map((p) => `${p.name} (${p.role})`);
const hasRole = (rows, role) => (rows || []).some((p) => p.role === role);

const admin = fresh();
await admin.signInDev('u-admin');
const owners = await admin.listCrmOwners();
ok(hasRole(owners, 'Sales Person') && hasRole(owners, 'Processor') && hasRole(owners, 'Preprocessor') && hasRole(owners, 'Sales Team') && hasRole(owners, 'Super admin'), 'the CRM user list already includes sales reps and processors (' + names(owners).join(', ') + ')');
ok(!owners.some((p) => p.role === 'Transaction Coordinator' || p.role === 'Outside user'), 'a coordinator and an outside user are not CRM users');

const dealTask = await admin.createCrmTask({ entity: 'deal', entityId: 'deal-1', subject: 'Call the buyer', dueDate: '2026-12-20', ownerId: 'u-sp', description: 'Call the buyer' });
ok(dealTask.entity === 'deal' && dealTask.ownerId === 'u-sp' && dealTask.ownerName.includes('Sam'), 'a super admin saves a deal task assigned to the sales rep');
const toProc = await admin.updateCrmTask(dealTask.id, { ownerId: 'u-proc' });
ok(toProc.ownerId === 'u-proc', 'the same task can be reassigned to the processor');
let notCrm = '';
try { await admin.createCrmTask({ entity: 'deal', entityId: 'deal-1', subject: 'Nope', dueDate: '2026-12-21', ownerId: 'u-tc' }); } catch (e) { notCrm = e.message; }
ok(/CRM user|list/.test(notCrm), 'a person who is not a CRM user is refused (' + notCrm + ')');

const sales = fresh();
await sales.signInDev('u-sp');
const salesOwners = await sales.listCrmOwners();
ok(hasRole(salesOwners, 'Sales Person') && hasRole(salesOwners, 'Processor'), 'a sales person sees every CRM user, not only themselves');
const bySam = await sales.createCrmTask({ entity: 'deal', entityId: 'deal-1', subject: 'Send the rate sheet', dueDate: '2026-12-22', ownerId: 'u-proc' });
ok(bySam.ownerId === 'u-proc', 'a sales person can assign a deal task to the processor');
let leadBlocked = '';
const lead = (await sales.listCrmLeads()).find((l) => l.ownerId === 'u-sp' && !l.archived && !l.converted);
try { await sales.createCrmTask({ entity: 'lead', entityId: lead.id, subject: 'Lead call', dueDate: '2026-12-23', ownerId: 'u-team' }); } catch (e) { leadBlocked = e.message; }
ok(/themselves/.test(leadBlocked), 'a sales person still cannot assign a lead task to someone else (' + leadBlocked + ')');

const proc = fresh();
await proc.signInDev('u-proc');
const procMe = await proc.crmMe();
ok(procMe.canEdit === false && procMe.role === 'Processor', 'the processor is still read-only in the CRM');
let procBlocked = '';
try { await proc.createCrmTask({ entity: 'deal', entityId: 'deal-1', subject: 'Should not save', dueDate: '2026-12-24', ownerId: 'u-sp' }); } catch (e) { procBlocked = e.message; }
ok(/read-only|Processor/.test(procBlocked), 'a processor still cannot save a deal task (' + procBlocked + ')');

function optionText(root) { return [...root.querySelectorAll('option')].map((o) => o.textContent); }
taskModal(admin, { entity: 'deal', entityId: 'deal-1', parentName: '145 Main', me: await admin.crmMe(), crmUsers: owners, assignees: [{ id: 'u-sp', name: 'Sam Salesperson', role: 'Sales Person' }] }, null, () => {});
const picked = document.querySelector('[data-deal-assignee]');
const pickedText = optionText(picked || document);
ok(!!picked && pickedText.some((t) => /Sales Person/.test(t)) && pickedText.some((t) => /Processor/.test(t)) && !pickedText.some((t) => /Transaction Coordinator/.test(t)), 'the deal task Assigned to list is every CRM user (' + pickedText.join(' | ') + ')');
document.getElementById('modal').remove();

const host = document.getElementById('app');
const rows = [{ id: 'deal-1', name: '145 Main' }];
let saved = null;
const bulkApi = { createCrmTask: async (input) => { saved = input; return input; } };
host.innerHTML = toText(bulkBar('deal')) + '<input type="checkbox" data-bulk-row value="deal-1" checked>';
wireBulk(host, {
  module: 'deal', api: bulkApi, me: { id: 'u-admin', role: 'Super admin', isAdmin: true, canEdit: true },
  owners: owners.filter((p) => p.role === 'Sales Person'), assignees: owners,
  getPageRows: () => rows, clear() {}, refresh() {},
});
host.querySelector('[data-bulk-task]').click();
const bulkOpts = optionText(document.querySelector('[data-bulk-assignee]') || document);
ok(bulkOpts.some((t) => /Sales Person/.test(t)) && bulkOpts.some((t) => /Processor/.test(t)), 'mass update lists sales reps and processors (' + bulkOpts.join(' | ') + ')');
const form = document.getElementById('bulk-task');
form.querySelectorAll('[name]').forEach((el) => { form[el.name] = el; });
form.subject.value = 'Follow up';
form.dueDate.value = '2026-12-20';
Object.defineProperty(form.ownerId, 'value', { configurable: true, get() { return 'u-sp'; } });
form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await new Promise((r) => setTimeout(r, 20));
ok(saved && saved.entity === 'deal' && saved.entityId === 'deal-1' && saved.ownerId === 'u-sp' && saved.subject === 'Follow up', 'mass update saves the sales rep as the assignee (' + JSON.stringify(saved) + ')');

document.getElementById('modal').remove();
host.innerHTML = toText(bulkBar('deal')) + '<input type="checkbox" data-bulk-row value="deal-1" checked>';
wireBulk(host, {
  module: 'deal', api: bulkApi, me: { id: 'u-proc', role: 'Processor', isAdmin: false, canEdit: false },
  owners: owners, assignees: owners, getPageRows: () => rows, clear() {}, refresh() {},
});
host.querySelector('[data-bulk-task]').click();
ok(!document.getElementById('bulk-task'), 'a processor still cannot open mass update of deal tasks');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('deal task assignees passed');
