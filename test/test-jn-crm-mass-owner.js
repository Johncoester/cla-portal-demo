/* JN-CRM-MASS-OWNER (tracker row 570). Janine Santos.
 * Update a field offers Lead Owner, Client Owner, and Company Owner.
 * The list is the same one as Edit: anyone who can open the CRM, plus the previous choices.
 * Fake data only. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { toText } from '../js/ui.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { crmOwnerOption } from '../js/data/crm-owner.js';
import { bulkFieldsFor, fieldPatch } from '../js/data/crm-bulk.js';
import { render } from '../js/pages/crm.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear() { m.clear(); }, key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
const roles = ['Processor', 'Preprocessor', 'Sales Person', 'Sales Team', 'Transaction Coordinator', 'Admin', 'Super admin', 'Employee', 'Outside user'];
for (const role of roles) {
  const p = { status: 'active', role, canOwnCrm: false, isAdmin: role === 'Admin' || role === 'Super admin' };
  const open = role === 'Admin' || role === 'Super admin' || ['Processor', 'Preprocessor', 'Sales Person', 'Sales Team'].includes(role);
  ok(crmOwnerOption(p) === open, role + (open ? ' can be an owner' : ' cannot be an owner'));
}
ok(crmOwnerOption({ status: 'disabled', role: 'Processor', canOwnCrm: false, isAdmin: false }) === false, 'a disabled processor is not an owner');
ok(crmOwnerOption({ status: 'active', role: 'Transaction Coordinator', canOwnCrm: true, isAdmin: false }) === true, 'a ticked coordinator stays an owner');

ok(bulkFieldsFor('lead').find((f) => f.key === 'ownerId').label === 'Lead Owner', 'leads offer Lead Owner');
ok(bulkFieldsFor('contact').find((f) => f.key === 'ownerId').label === 'Client Owner', 'clients offer Client Owner');
ok(bulkFieldsFor('account').find((f) => f.key === 'ownerId').label === 'Company Owner', 'companies offer Company Owner');
ok(!bulkFieldsFor('deal').some((f) => f.key === 'ownerId') && !bulkFieldsFor('opportunity').some((f) => f.key === 'ownerId'), 'deals and opportunities do not gain an owner field here');
ok(fieldPatch('lead', 'ownerId', 'u-proc').ownerId === 'u-proc', 'an owner id is kept for the save');
let blank = '';
try { fieldPatch('contact', 'ownerId', '  '); } catch (e) { blank = e.message; }
ok(blank === 'Choose an owner from the list.', 'a blank owner is refused before it saves');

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
globalThis.location = { hash: '#/crm/leads', search: '', pathname: '/', origin: 'https://test.example' };
globalThis.FormData = class {
  constructor(form) { this._v = {}; if (form && form.querySelectorAll) form.querySelectorAll('[name]').forEach((el) => { if (!el.disabled) this._v[el.name] = el.value || ''; }); }
  entries() { return Object.entries(this._v); }
};
const selectValue = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value');
Object.defineProperty(window.HTMLSelectElement.prototype, 'value', {
  configurable: true,
  get() { return selectValue.get.call(this); },
  set(v) {
    const want = String(v);
    [...this.options].forEach((o) => { if (o.getAttribute('value') === want) o.setAttribute('selected', ''); else o.removeAttribute('selected'); });
  },
});

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const odd = await api.adminCreateUser({ email: 'ava.tag@example.test', firstName: 'Ava <tag>', lastName: 'Owner', role: 'Processor' });
const leads = await api.listCrmLeads();
const lead = leads.find((l) => !l.archived && !l.converted);
const before = lead.ownerId;
const saved = await api.crmMassUpdate({ module: 'leads', ids: [lead.id], field: 'ownerId', value: 'u-proc' });
ok(saved.updated === 1 && (await api.getCrmLead(lead.id)).ownerId === 'u-proc', 'mass update sets the lead owner');
const client = (await api.listCrmContacts()).find((c) => c.id);
const company = (await api.listCrmAccounts()).find((a) => a.id);
ok((await api.crmMassUpdate({ module: 'clients', ids: [client.id], field: 'ownerId', value: 'u-preproc' })).updated === 1, 'mass update sets the client owner');
ok((await api.getCrmContact(client.id)).ownerId === 'u-preproc' || (await api.getCrmContact(client.id)).crmOwnerId === 'u-preproc', 'the client keeps that owner');
ok((await api.crmMassUpdate({ module: 'companies', ids: [company.id], field: 'ownerId', value: 'u-team' })).updated === 1, 'mass update sets the company owner');
const refused = await api.crmMassUpdate({ module: 'leads', ids: [lead.id], field: 'ownerId', value: 'u-tc' });
ok(refused.failed === 1 && refused.updated === 0 && (await api.getCrmLead(lead.id)).ownerId === 'u-proc', 'mass update refuses a transaction coordinator and leaves the lead');
ok(before !== undefined, 'the sample lead had an owner field');

globalThis.location.hash = '#/crm/leads';
const view = await render({ api, params: { section: 'leads' }, refresh() {}, go() {} });
const host = document.getElementById('app');
host.innerHTML = toText(view.body);
if (view.mount) view.mount(host);
const box = host.querySelector('[data-bulk-row]');
ok(!!box, 'the leads list can select a row');
box.checked = true;
box.setAttribute('checked', '');
box.dispatchEvent(new window.Event('change', { bubbles: true }));
const fieldBtn = host.querySelector('[data-bulk-field]');
ok(!!fieldBtn, 'Update a field is on the leads list');
fieldBtn.click();
await Promise.resolve();
const modal = document.getElementById('modal');
const toast = document.querySelector('.toast.err .toast-text');
ok(!!modal, 'Update a field opens' + (toast ? ' (' + toast.textContent + ')' : ''));
if (!modal) { console.log(fail ? fail + ' failed' : ''); process.exit(1); }
const field = modal.querySelector('[name=field]');
const labels = [...field.options].map((o) => o.textContent);
ok(labels.includes('Lead Owner'), 'Update a field lists Lead Owner');
field.value = 'ownerId';
field.dispatchEvent(new window.Event('change', { bubbles: true }));
const value = modal.querySelector('[name=value]');
const names = [...value.options].map((o) => o.textContent);
ok(names.some((t) => t.includes('Sam Salesperson (Sales Person)')) && names.some((t) => t.includes('Paula Processor (Processor)')), 'the owner box uses the same name and role as Edit');
ok(!names.some((t) => t.includes('Terry Coordinator')), 'the owner box leaves out a transaction coordinator');
const raw = value.innerHTML;
ok(raw.includes('Ava &lt;tag&gt; Owner (Processor)') && !raw.includes('Ava <tag>'), 'a name with a tag is escaped');
ok([...value.options].some((o) => o.value === odd.id), 'the escaped name still submits that person id');

console.log(fail ? fail + ' failed' : 'jn crm mass owner passed');
if (fail) process.exit(1);
