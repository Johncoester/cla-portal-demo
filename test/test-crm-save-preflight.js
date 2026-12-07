/* Edit on a lead, client, or company warms that record's save request once.
 * The form is already open. A failed warm-up is ignored. Read-only people never send one.
 * The save itself still sends the edited fields. Fake data only.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-crm-save-preflight.js
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';

const { window, document } = parseHTML('<!doctype html><html><body><div id="app"></div></body></html>');
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear() { m.clear(); }, key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
window.localStorage = mem();
window.sessionStorage = mem();
globalThis.window = window;
globalThis.document = document;
globalThis.localStorage = window.localStorage;
globalThis.sessionStorage = window.sessionStorage;
globalThis.HTMLElement = window.HTMLElement;
globalThis.Node = window.Node;
globalThis.Event = window.Event;
const loc = { hash: '#/crm/leads', search: '', pathname: '/', origin: 'https://test.example' };
globalThis.location = loc;

function controlValue(el) {
  if (!el || el.disabled || el.type === 'file') return undefined;
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'SELECT') {
    const marked = [...el.options].filter((o) => o.hasAttribute('selected') || o.selected);
    const o = marked.length ? marked[marked.length - 1] : el.options[0];
    return o ? (o.getAttribute('value') ?? '') : '';
  }
  if (el.type === 'checkbox' || el.type === 'radio') return el.checked ? (el.value || 'on') : undefined;
  return el.value == null ? '' : String(el.value);
}
globalThis.FormData = class {
  constructor(form) {
    this._v = [];
    if (!form || !form.querySelectorAll) return;
    form.querySelectorAll('input, select, textarea').forEach((el) => {
      const v = controlValue(el);
      if (v !== undefined && el.name) this._v.push([el.name, v]);
    });
  }
  entries() { return this._v[Symbol.iterator](); }
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { render } = await import('../js/pages/crm.js');
const { closeModal } = await import('../js/ui.js');
const { crmSupabase } = await import('../js/data/supabase-crm.js');

let fail = 0;
let leaks = 0;
const noises = [];
process.on('unhandledRejection', () => { leaks += 1; });
const origError = console.error;
const origWarn = console.warn;
console.error = (...a) => { noises.push(a.map(String).join(' ')); origError.apply(console, a); };
console.warn = (...a) => { noises.push(a.map(String).join(' ')); origWarn.apply(console, a); };
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const tick = () => new Promise((r) => setTimeout(r, 0));
async function settle() { for (let i = 0; i < 8; i++) await tick(); }
const read = (p) => readFileSync(path.join(root, p), 'utf8');

const OWNER = '00000000-0000-4000-8d00-000000000004';
const admin = { id: 'u-admin', name: 'Ada Admin', role: 'Super admin', isAdmin: true, canEdit: true, canConfigure: true, email: 'ada@example.test' };
const sales = { id: OWNER, name: 'Sloan Demo', role: 'Sales Person', isAdmin: false, canEdit: true, canConfigure: false, email: 'sloan@example.test' };
const processor = { id: 'u-proc', name: 'Pat Processor', role: 'Processor', isAdmin: false, canEdit: false, canConfigure: false, email: 'pat@example.test' };
const procOwner = { ...processor, id: OWNER };
const client = { id: 'u-client', name: 'Casey Client', role: 'Outside user', isAdmin: false, canEdit: false, email: 'casey@example.test' };
const agent = { id: 'u-agent', name: 'Ari Agent', role: 'Agent', isAdmin: false, canEdit: true, email: 'ari@example.test' };
const demo = { ...admin, isDemo: true };
const viewAs = { ...sales, demoViewActive: true };
const owners = [{ id: OWNER, name: 'Sloan Demo', role: 'Sales Person' }];
const company = { id: 'co-1', name: 'Harbor Realty', state: 'MD', city: 'Rockville', kind: 'brokerage', archived: false, ownerId: OWNER, ownerName: 'Sloan Demo' };
const totals = { orders: 0, open: 0, closed: 0, cancelled: 0, volume: 0 };
const settings = { customFields: [], picklists: { oppStage: [{ value: 'New', label: 'New', retired: false }], accountKind: [{ value: 'brokerage', label: 'Brokerage', retired: false }] } };

function person(id, extra = {}) {
  return {
    id, name: 'Aaron Kowalski', firstName: 'Aaron', lastName: 'Kowalski', email: 'aaron@example.test', phone: '3015550100',
    ownerId: OWNER, ownerName: 'Sloan Demo', accountId: '', accountName: '', company: '', companyText: '',
    city: 'Testville', state: 'MD', relationshipStatus: 'Prospecting', leadSource: '', links: {}, converted: false, archived: false,
    hasLogin: false, salesReps: [], tags: [], orders: [], totals, opportunities: [], contactType: 'realtor',
    activities: [], invitedMeetings: [], attachments: [], noteFiles: [], ...extra,
  };
}
function account(id) {
  return {
    id, name: 'Harbor Realty', kind: 'brokerage', phone: '3015550199', website: '', city: 'Rockville', state: 'MD', notes: 'Main office',
    ownerId: OWNER, ownerName: 'Sloan Demo', archived: false, contactList: [], orders: [], totals, opportunities: [],
    activities: [], invitedMeetings: [], attachments: [], noteFiles: [],
  };
}

const saves = [];
function shell(me, over = {}) {
  const record = over.record || person('lead-x');
  return {
    crmMe: async () => me,
    listCrmOwners: async () => owners,
    listCrmAssignees: async () => owners,
    getCrmSettings: async () => settings,
    listCrmEmails: async () => [],
    listCrmAccounts: async () => [company],
    listCrmLeads: async () => [record],
    listCrmContacts: async () => [],
    listCrmOpportunities: async () => [],
    getCrmLead: async () => record,
    getCrmContact: async () => record,
    getCrmAccount: async () => record,
    updateCrmLead: async (id, patch) => { saves.push({ kind: 'lead', id, patch }); return { id, ...patch }; },
    updateCrmContact: async (id, patch) => { saves.push({ kind: 'contact', id, patch }); return { id, ...patch }; },
    updateCrmAccount: async (id, patch) => { saves.push({ kind: 'account', id, patch }); return { id, ...patch }; },
    ...over.api,
  };
}
async function open(section, id, me, record, apiExtra) {
  loc.hash = `#/crm/${section}/${id}`;
  closeModal();
  const host = document.getElementById('app');
  host.innerHTML = '';
  const view = await render({ api: shell(me, { record, api: apiExtra }), params: { section, id }, refresh() {}, go() {} });
  host.innerHTML = String(view.body);
  if (view.mount) view.mount(host);
  return host;
}
function click(host, sel) {
  const b = host.querySelector(sel);
  if (b) b.click();
  return b;
}

const warms = [];
let warmGate = null;
let warmMode = 'ok';
function warmCrmSave(kind, id) {
  warms.push([kind, id]);
  if (warmMode === 'hang') return new Promise((resolve) => { warmGate = resolve; });
  if (warmMode === 'fail') return Promise.reject(new Error('warm-up failed'));
  return Promise.resolve();
}

const lead = person('lead-1');
const host = await open('leads', lead.id, admin, lead, { warmCrmSave });
ok(warms.length === 0 && !document.getElementById('person-form'), 'opening the lead does not warm the save and does not open Edit');
warmMode = 'hang';
const edit = click(host, '[data-edit-lead]');
ok(!!edit && !!document.getElementById('person-form') && warms.length === 1 && warms[0][0] === 'lead' && warms[0][1] === lead.id, 'Edit opens the lead form without waiting for the warm-up, and warms that lead once');
closeModal();
click(host, '[data-edit-lead]');
ok(!!document.getElementById('person-form') && warms.length === 1, 'opening Edit again on the same lead does not warm a second time');
if (warmGate) warmGate();
await settle();

const lead2 = person('lead-2', { name: 'Blair Diaz', firstName: 'Blair', lastName: 'Diaz' });
const host2 = await open('leads', lead2.id, admin, lead2, { warmCrmSave });
warmMode = 'ok';
click(host2, '[data-edit-lead]');
ok(warms.filter((w) => w[0] === 'lead' && w[1] === lead2.id).length === 1, 'a different lead warms once');

const own = person('lead-own');
const ownHost = await open('leads', own.id, sales, own, { warmCrmSave });
click(ownHost, '[data-edit-lead]');
ok(warms.some((w) => w[1] === own.id), 'a salesperson warms a lead they own when Edit opens');

async function noWarm(section, id, me, record, label) {
  const before = warms.length;
  const h = await open(section, id, me, record, { warmCrmSave });
  const btn = h.querySelector('[data-edit-lead],[data-edit-contact],[data-edit-account]');
  if (btn) btn.click();
  ok(warms.length === before, label);
  return h;
}
await noWarm('leads', 'lead-view-proc', processor, person('lead-view-proc'), 'a read-only processor does not warm a lead, including from the locked Edit button');
const ownedProc = await noWarm('leads', 'lead-proc-own', procOwner, person('lead-proc-own'), 'a processor who owns the lead still does not warm it');
ok(!!ownedProc.querySelector('[data-edit-lead]') && !!document.getElementById('person-form'), 'that processor can still open Edit');
await noWarm('leads', 'lead-client', client, person('lead-client'), 'a client sign-in does not warm a lead');
await noWarm('leads', 'lead-agent', agent, person('lead-agent'), 'an agent sign-in does not warm a lead');
await noWarm('leads', 'lead-demo', demo, person('lead-demo'), 'Demo mode does not warm a lead');
await noWarm('leads', 'lead-viewas', viewAs, person('lead-viewas'), 'View-as does not warm a lead');

const bare = person('lead-mock');
const mockHost = await open('leads', bare.id, admin, bare, {});
click(mockHost, '[data-edit-lead]');
ok(!!document.getElementById('person-form') && !warms.some((w) => w[1] === bare.id), 'mock mode has no warm-up call and Edit still opens');
ok(!read('js/data/mock-part-crm.js').includes('warmCrmSave'), 'the mock CRM does not define a save warm-up');

warmMode = 'fail';
const badLead = person('lead-bad');
const badHost = await open('leads', badLead.id, admin, badLead, { warmCrmSave });
const noiseAt = noises.length;
const leaksAt = leaks;
click(badHost, '[data-edit-lead]');
await settle();
const form = document.getElementById('person-form');
ok(!!form && noises.length === noiseAt && leaks === leaksAt, 'a failed lead warm-up does not log, reject out of the page, or close the form');
form.querySelector('[name=city]').value = 'Baltimore';
form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await settle();
const savedLead = saves.filter((s) => s.kind === 'lead' && s.id === badLead.id).pop();
ok(savedLead && savedLead.patch.city === 'Baltimore' && !('not-a-uuid' in (savedLead.patch || {})), 'the lead save still sends the edited city after a failed warm-up');

const contactRec = person('contact-1');
const contactHost = await open('contacts', contactRec.id, admin, contactRec, { warmCrmSave });
ok(warms.filter((w) => w[0] === 'contact').length === 0, 'opening a client does not warm the save');
warmMode = 'hang';
click(contactHost, '[data-edit-contact]');
ok(!!document.getElementById('person-form') && warms.filter((w) => w[0] === 'contact' && w[1] === contactRec.id).length === 1, 'Edit opens the client form without waiting, and warms that client once');
closeModal();
click(contactHost, '[data-edit-contact]');
ok(warms.filter((w) => w[0] === 'contact' && w[1] === contactRec.id).length === 1, 'opening Edit again on the same client does not warm a second time');
if (warmGate) warmGate();
await noWarm('contacts', 'contact-proc', processor, person('contact-proc'), 'a read-only processor does not warm a client');
await noWarm('contacts', 'contact-out', client, person('contact-out'), 'a client sign-in does not warm a client record');

const co = account('co-1');
const coHost = await open('accounts', co.id, admin, co, { warmCrmSave });
ok(warms.filter((w) => w[0] === 'account').length === 0, 'opening a company does not warm the save');
warmMode = 'ok';
click(coHost, '[data-edit-account]');
ok(!!document.getElementById('acc-form') && warms.filter((w) => w[0] === 'account' && w[1] === co.id).length === 1, 'Edit opens the company form and warms that company once');
closeModal();
click(coHost, '[data-edit-account]');
ok(warms.filter((w) => w[0] === 'account' && w[1] === co.id).length === 1, 'opening Edit again on the same company does not warm a second time');
const coForm = document.getElementById('acc-form');
coForm.querySelector('[name=city]').value = 'Baltimore';
coForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await settle();
const savedCo = saves.filter((s) => s.kind === 'account' && s.id === co.id).pop();
ok(savedCo && savedCo.patch.city === 'Baltimore', 'the company save still sends the edited city');
await noWarm('accounts', 'co-proc', processor, account('co-proc'), 'a read-only processor does not warm a company');

function recorder(user) {
  const calls = [];
  const row = {
    id: '11111111-1111-4111-8111-111111111111', first_name: 'Riley', last_name: 'Sample', company: '', email: 'riley@example.test', phone: '',
    source: '', status: 'Prospecting', notes: '', owner_id: 'u1', account_id: null, converted_at: null, archived_at: null,
    role_in_company: '', title: '', mobile: '', assistant: '', asst_phone: '', agent_split: null, license_no: '',
    sales_volume_last_year: null, deals_closed_last_year: null, zillow_url: '', crm_street: '', crm_city: 'Baltimore', crm_state: 'MD',
    crm_zip: '', crm_county: '', links: {}, name: 'Harbor Realty', kind: 'brokerage', city: 'Baltimore', state: 'MD',
  };
  const sb = {
    from(table) {
      const state = { table, op: 'read', body: undefined, filters: [], selected: false };
      const api = {
        update(body) { state.op = 'update'; state.body = body; return api; },
        insert(body) { state.op = 'insert'; state.body = body; return api; },
        select() { state.selected = true; return api; },
        eq(col, val) { state.filters.push([col, val]); return api; },
        in() { return api; },
        order() { return api; },
        single() { calls.push({ ...state, filters: state.filters.slice() }); return Promise.resolve({ data: { ...row, id: (state.filters.find((f) => f[0] === 'id') || [])[1] || row.id }, error: null }); },
        maybeSingle() { return Promise.resolve({ data: null, error: null }); },
        then(res, rej) { return Promise.resolve({ data: [], error: null }).then(res, rej); },
      };
      return api;
    },
    rpc(name, args) {
      calls.push({ op: 'rpc', name, args: args || {} });
      if (name === 'crm_owners' || name === 'crm_owner_labels' || name === 'crm_assignees') return Promise.resolve({ data: [{ id: 'u1', name: 'Ada Admin', role: 'Admin' }], error: null });
      if (name === 'crm_update_contact') return Promise.resolve(args && args.p_id === 'not-a-uuid' ? { data: null, error: { message: 'invalid input syntax for type uuid' } } : { data: null, error: null });
      if (name === 'crm_contact_detail') return Promise.resolve({ data: { id: args.p_id, name: 'Ada Buyer', firstName: 'Ada', lastName: 'Buyer', orders: [] }, error: null });
      return Promise.resolve({ data: null, error: null });
    },
  };
  const okFn = (r) => { if (r && r.error) throw new Error(r.error.message); return r ? r.data : null; };
  const camel = (o) => (Array.isArray(o) ? o.map(camel) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), camel(v)])) : o);
  const api = crmSupabase({ sb, ok: okFn, camel, me: async () => user, flags: { crm: true } });
  return { api, calls };
}
const editor = { id: 'u1', name: 'Ada Admin', role: 'Admin', isAdmin: true, email: 'ada@example.test', firstName: 'Ada', lastName: 'Admin' };
const live = recorder(editor);
const leadId = '11111111-1111-4111-8111-111111111111';
await live.api.warmCrmSave('lead', leadId);
await live.api.warmCrmSave('lead', leadId);
const leadWarms = live.calls.filter((c) => c.op === 'update' && c.table === 'crm_leads');
ok(leadWarms.length === 1 && leadWarms[0].body && Object.keys(leadWarms[0].body).length === 0 && leadWarms[0].selected && leadWarms[0].filters.some((f) => f[0] === 'id' && f[1] === leadId), 'the lead warm-up is one empty PATCH on that lead id, with the save\'s select');
const otherId = '22222222-2222-4222-8222-222222222222';
await live.api.warmCrmSave('lead', otherId);
ok(live.calls.filter((c) => c.op === 'update' && c.table === 'crm_leads' && c.filters.some((f) => f[1] === otherId)).length === 1, 'a second lead gets its own warm-up');
const saved = await live.api.updateCrmLead(leadId, { city: 'Baltimore' });
const leadWrites = live.calls.filter((c) => c.op === 'update' && c.table === 'crm_leads' && c.body && c.body.crm_city === 'Baltimore');
ok(saved && saved.name === 'Riley Sample' && saved.city === 'Baltimore' && leadWrites.length === 1, 'the lead save still writes the city and returns the saved lead');

const acctId = '33333333-3333-4333-8333-333333333333';
await live.api.warmCrmSave('account', acctId);
await live.api.warmCrmSave('account', acctId);
const acctWarms = live.calls.filter((c) => c.op === 'update' && c.table === 'crm_accounts');
ok(acctWarms.length === 1 && acctWarms[0].body && Object.keys(acctWarms[0].body).length === 0 && acctWarms[0].filters.some((f) => f[0] === 'id' && f[1] === acctId), 'the company warm-up is one empty PATCH on that company id');
const savedAcct = await live.api.updateCrmAccount(acctId, { city: 'Baltimore' });
const acctWrites = live.calls.filter((c) => c.op === 'update' && c.table === 'crm_accounts' && c.body && c.body.city === 'Baltimore');
ok(savedAcct && savedAcct.city === 'Baltimore' && acctWrites.length === 1, 'the company save still writes the city');

const contactId = '44444444-4444-4444-8444-444444444444';
await live.api.warmCrmSave('contact', contactId);
await live.api.warmCrmSave('contact', contactId);
const contactWarms = live.calls.filter((c) => c.op === 'rpc' && c.name === 'crm_update_contact' && c.args && c.args.p_id === 'not-a-uuid');
ok(contactWarms.length === 1 && contactWarms.every((c) => c.args.p_id !== contactId && c.args.p && Object.keys(c.args.p).length === 0), 'the client warm-up posts the save RPC once with an id that is not a uuid and an empty patch');
const savedContact = await live.api.updateCrmContact(contactId, { city: 'Baltimore' });
const contactWrites = live.calls.filter((c) => c.op === 'rpc' && c.name === 'crm_update_contact' && c.args && c.args.p_id === contactId);
ok(savedContact && savedContact.id === contactId && contactWrites.length === 1 && contactWrites[0].args.p.city === 'Baltimore', 'the client save still sends that client id and the edited city');

async function refused(user, label) {
  const box = recorder(user);
  await box.api.warmCrmSave('lead', leadId);
  await box.api.warmCrmSave('account', acctId);
  await box.api.warmCrmSave('contact', contactId);
  const sent = box.calls.filter((c) => c.op === 'update' || (c.op === 'rpc' && c.name === 'crm_update_contact'));
  ok(sent.length === 0, label);
}
await refused({ ...editor, isDemo: true }, 'a demo login sends no warm-up');
await refused({ id: 'u-sales', role: 'Sales Person', isAdmin: false, demoViewActive: true, email: 's@example.test' }, 'View-as sends no warm-up');
await refused({ id: 'u-proc', role: 'Processor', isAdmin: false, email: 'p@example.test' }, 'a read-only processor sends no warm-up');
await refused({ id: 'u-pre', role: 'Preprocessor', isAdmin: false, email: 'p@example.test' }, 'a read-only preprocessor sends no warm-up');
await refused({ id: 'u-out', role: 'Outside user', isAdmin: false, email: 'c@example.test' }, 'a client role sends no warm-up');
await refused({ id: 'u-ag', role: 'Agent', isAdmin: false, email: 'a@example.test' }, 'an agent role sends no warm-up');

const boom = crmSupabase({
  sb: { from() { throw new Error('network down'); }, rpc() { return Promise.reject(new Error('network down')); } },
  ok: (r) => r && r.data,
  camel: (o) => o,
  me: async () => editor,
  flags: { crm: true },
});
let blew = '';
try { await boom.warmCrmSave('lead', '55555555-5555-4555-8555-555555555555'); } catch (e) { blew = e.message; }
try { await boom.warmCrmSave('contact', '66666666-6666-4666-8666-666666666666'); } catch (e) { blew += e.message; }
ok(blew === '' && noises.length === noiseAt, 'a warm-up that cannot reach the server is swallowed with no console noise');

const src = read('js/data/supabase-crm.js');
ok(src.includes(".update(await withCustom('lead', leadIn(v), v)).eq('id', id)") && src.includes(".update(await withCustom('account', accIn(v), v)).eq('id', id)") && src.includes("rpc('crm_update_contact', { p_id: id, p: await withCustom('contact', contactIn(noCf(v)), v) })"), 'the lead, client, and company save calls are unchanged');

console.log(fail ? fail + ' failed' : 'crm save preflight passed');
if (fail || leaks) process.exit(1);
