/* Clients list cold load. Views leave with the contact list. Companies wait until Create or Edit.
 * Activity reads run 12 at a time. Fake data only. No network and no hosted project.
 * Run: node test/test-crm-clients-list-speed.js
 */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';

const { window, document } = parseHTML('<!doctype html><html><body><div id="app"></div></body></html>');
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
const local = mem();
window.localStorage = local; window.sessionStorage = mem();
globalThis.window = window; globalThis.document = document;
globalThis.localStorage = local; globalThis.sessionStorage = window.sessionStorage;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
globalThis.Event = window.Event;
let hash = '#/crm/contacts';
const location = { get hash() { return hash; }, set hash(v) { hash = String(v); }, search: '', pathname: '/', href: 'http://localhost/' };
window.location = location; globalThis.location = location;
window.history = { replaceState() {} };
const NativeForm = globalThis.FormData;
globalThis.FormData = class extends NativeForm {
  constructor(form) { super(); if (form && form.querySelectorAll) form.querySelectorAll('[name]').forEach((el) => { if (!el.disabled) this.append(el.name, el.value || ''); }); }
};

const { render } = await import('../js/pages/crm.js');
const { closeModal } = await import('../js/ui.js');
const { dealsPage } = await import('../js/pages/crm-deals.js');
const { crmSupabase } = await import('../js/data/supabase-crm.js');

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const overlap = (a, b) => !!(a && b && a.start < b.end - 10 && b.start < a.end - 10);

const me = { id: 'u1', role: 'Admin', isAdmin: true, canEdit: true, canConfigure: true, name: 'Ada Admin' };
const reader = { ...me, canEdit: false, canConfigure: false, role: 'Processor', isAdmin: false };
const owners = [{ id: 'u1', name: 'Ada Admin', role: 'Admin' }];
const cfg = { customFields: [], picklists: {} };
const company = { id: 'co-1', name: 'Harbor Realty', state: 'MD', archived: false, kind: 'brokerage' };
const ada = { id: 'a', name: 'Ada Buyer', firstName: 'Ada', lastName: 'Buyer', email: 'ada@example.test', accountId: 'co-1', accountName: 'Harbor Realty', company: 'Harbor Realty', ownerId: 'u1', ownerName: 'Ada Admin', archived: false, orders: 0, volume: 0, tags: [], salesReps: [], contactType: 'other', links: {}, relationshipStatus: '', phone: '', mobile: '', county: '', state: 'MD' };
const casey = { ...ada, id: 'c', name: 'Casey Sample', firstName: 'Casey', lastName: 'Sample', email: 'casey@example.test', accountId: null, accountName: '', company: '' };
const detail = { ...ada, salesReps: [], tags: [], orders: [], totals: { orders: 0, open: 0, closed: 0, cancelled: 0, volume: 0 }, opportunities: [], hasLogin: false, lastContactedOn: '', activities: [], invitedMeetings: [], attachments: [], links: {} };

function slotApi(spans, name, ms, value) {
  return async (...args) => {
    const slot = { name, start: Date.now(), end: 0, args };
    spans.push(slot);
    await sleep(ms);
    slot.end = Date.now();
    if (typeof value === 'function') return value(...args);
    return value;
  };
}
function api(extra = {}) {
  return {
    crmMe: async () => me,
    listCrmOwners: async () => owners,
    listCrmAssignees: async () => owners,
    getCrmSettings: async () => cfg,
    listCrmViews: async () => [],
    listCrmSavedFilters: async () => [],
    listCrmContacts: async () => [ada, casey],
    listCrmAccounts: async () => [company],
    listCrmLeads: async () => [ada],
    listCrmEmails: async () => [],
    noteCrmRecent: async () => ({ ok: true }),
    getCrmContact: async () => detail,
    getCrmContactNav: async () => ({ pos: 1, total: 1, prev: null, next: null }),
    createCrmContact: async () => ({ id: 'new', name: 'New Client' }),
    updateCrmContact: async (id) => ({ ...detail, id }),
    ...extra,
  };
}
async function paint(view) {
  const host = document.getElementById('app');
  host.innerHTML = String(view.body);
  host.querySelectorAll('form').forEach((f) => { f.querySelectorAll('[name]').forEach((el) => { f[el.name] = el; }); });
  if (view.mount) view.mount(host);
  return host;
}
function options(form, name) {
  const box = form && form.querySelector(`select[name="${name}"]`);
  return box ? [...box.options].map((o) => o.textContent).join('|') : '';
}
function selected(form, name) {
  const box = form && form.querySelector(`select[name="${name}"]`);
  if (!box) return '';
  const marked = [...box.options].filter((o) => o.hasAttribute('selected') || o.selected);
  const o = marked.length ? marked[marked.length - 1] : box.options[0];
  return o ? o.textContent : '';
}

const spans = [];
const listApi = api({
  listCrmContacts: slotApi(spans, 'contacts', 40, [ada, casey]),
  listCrmViews: slotApi(spans, 'views', 40, []),
  listCrmAccounts: slotApi(spans, 'accounts', 40, [company]),
});
hash = '#/crm/contacts';
const list = await render({ api: listApi, params: { section: 'contacts' }, refresh() {}, go() {} });
const listHtml = String(list.body);
const contactsSpan = spans.find((s) => s.name === 'contacts');
const viewsSpan = spans.find((s) => s.name === 'views');
ok(overlap(contactsSpan, viewsSpan), 'crm_views starts while the contact list is still in flight');
ok(!spans.some((s) => s.name === 'accounts'), 'opening the Clients list does not fetch companies');
ok(listHtml.includes('All Clients'), 'the list body still has the views bar before the rows are drawn');
const host = await paint(list);
ok(host.textContent.includes('Casey Sample') && host.textContent.includes('Ada Buyer'), 'the list still shows both clients after it draws');
const rowIds = [...host.querySelectorAll('[data-row]')].map((r) => r.getAttribute('data-row'));
ok(rowIds.join() === 'a,c', 'clients stay in name order (' + rowIds.join() + ')');
ok(!document.getElementById('person-form'), 'the company picker is not opened with the list');

closeModal();
const createSpans = [];
let createAccounts = 0;
const createApi = api({
  listCrmAccounts: async () => {
    createAccounts += 1;
    createSpans.push({ name: 'accounts', start: Date.now() });
    await sleep(30);
    return [company];
  },
});
const created = await render({ api: createApi, me, params: { section: 'new', id: 'contact' }, refresh() {}, go() {} });
ok(createAccounts === 0, 'Add client does not fetch companies until the form opens');
const createHost = await paint(created);
ok(!!document.querySelector('[data-accounts-loading]') && !document.getElementById('person-form'), 'Create shows Loading… and does not open a blank company picker');
await sleep(50);
const createForm = document.getElementById('person-form');
const createCompanies = options(createForm, 'accountId');
ok(!!createForm && createCompanies.includes('Harbor Realty') && selected(createForm, 'accountId').includes('(none)'), 'Create waits for the company list, then the picker lists Harbor Realty and starts on (none) (' + createCompanies + ')');
ok(createAccounts === 1, 'Create fetches the company list once');

closeModal();
const editApi = api({
  listCrmAccounts: async () => { await sleep(20); return [company]; },
});
const edited = await render({ api: editApi, me, params: { section: 'contacts', id: 'a' }, refresh() {}, go() {} });
const editHost = await paint(edited);
ok(!editHost.querySelector('[data-accounts-loading]'), 'opening a client does not fetch companies for the page');
editHost.querySelector('[data-edit-contact]').click();
ok(!!document.querySelector('[data-accounts-loading]') && !document.getElementById('person-form'), 'Edit shows Loading… before the company list is back');
await sleep(40);
const editForm = document.getElementById('person-form');
ok(!!editForm && selected(editForm, 'accountId').includes('Harbor Realty'), 'Edit fills the company picker before the form is shown (' + selected(editForm, 'accountId') + ')');

closeModal();
const brokenApi = api({
  listCrmAccounts: async () => { throw new Error('PGRST500 relation does not exist'); },
});
const broken = await render({ api: brokenApi, me, params: { section: 'new', id: 'contact' }, refresh() {}, go() {} });
await paint(broken);
await sleep(20);
const brokenText = (document.getElementById('modal') || document.body).textContent;
ok(brokenText.includes('The company list did not load. Close this and try again.') && !brokenText.includes('PGRST500') && !document.getElementById('person-form'), 'a failed company list tells the user what to do and does not open a blank picker');

const missed = [];
const failViews = api({
  listCrmContacts: slotApi(missed, 'contacts', 15, () => { throw new Error('The client list did not load. Try again.'); }),
  listCrmViews: slotApi(missed, 'views', 40, () => { throw new Error('views blew up'); }),
});
const failedList = await render({ api: failViews, params: { section: 'contacts' }, refresh() {}, go() {} });
const failedText = String(failedList.body);
ok(failedText.includes('The client list did not load. Try again.') && !failedText.includes('views blew up'), 'a failed client list still wins over a views read that was started early');

const quiet = api({ crmMe: async () => reader });
let quietAccounts = 0;
quiet.listCrmAccounts = async () => { quietAccounts += 1; return [company]; };
await render({ api: quiet, me: reader, params: { section: 'contacts' }, refresh() {}, go() {} });
ok(quietAccounts === 0, 'someone who cannot edit still does not fetch companies for the list');

const leadSpans = [];
const leadApi = api({
  listCrmLeads: slotApi(leadSpans, 'leads', 20, [ada]),
  listCrmAccounts: slotApi(leadSpans, 'accounts', 20, [company]),
  listCrmViews: slotApi(leadSpans, 'views', 20, []),
});
hash = '#/crm/leads';
await render({ api: leadApi, params: { section: 'leads' }, refresh() {}, go() {} });
const leadAccounts = leadSpans.find((s) => s.name === 'accounts');
const leadViews = leadSpans.find((s) => s.name === 'views');
ok(leadAccounts && leadViews && leadViews.start >= leadAccounts.end - 15, 'Leads still load companies, then views');

const companySpans = [];
const companyApi = api({
  listCrmAccounts: slotApi(companySpans, 'accounts', 20, [{ ...company, contacts: 1, orders: 0, volume: 0, ownerName: 'Ada Admin', city: 'Rockville' }]),
  listCrmViews: slotApi(companySpans, 'views', 20, []),
});
hash = '#/crm/accounts';
const companies = await render({ api: companyApi, params: { section: 'accounts' }, refresh() {}, go() {} });
const coAccounts = companySpans.find((s) => s.name === 'accounts');
const coViews = companySpans.find((s) => s.name === 'views');
ok(coAccounts && coViews && coViews.start >= coAccounts.end - 15, 'Companies still load the company list, then views (' + companySpans.map((s) => s.name).join(' ') + ')');
const companyHost = await paint(companies);
ok(companyHost.textContent.includes('Harbor Realty'), 'the Companies list still shows the company');

hash = '#/crm/deals';
const dealSpans = [];
const deal = { id: 'd1', name: '1 Main St', fileNumber: 'F1', propertyAddress: '1 Main St', amount: 1, loanAmount: null, stage: 'Active', status: 'Open', closingDate: '2026-12-20', openDate: '2026-11-01', ownerName: 'Ada Admin', salesReps: '', clientName: 'Casey', state: 'MD', sourceText: '' };
const dealApi = {
  listCrmDealFilters: slotApi(dealSpans, 'filters', 30, { scope: 'all', role: 'Admin', me: { id: 'u1', name: 'Ada Admin' }, owners: [], clients: [], sources: [], statuses: ['Open', 'Closed', 'All'] }),
  listCrmDeals: slotApi(dealSpans, 'deals', 30, [deal]),
  listCrmViews: slotApi(dealSpans, 'views', 30, []),
  listCrmSavedFilters: async () => [],
};
const deals = await dealsPage({ api: dealApi, me, params: {}, refresh() {}, cfg });
ok(overlap(dealSpans.find((s) => s.name === 'deals'), dealSpans.find((s) => s.name === 'views')) && overlap(dealSpans.find((s) => s.name === 'filters'), dealSpans.find((s) => s.name === 'views')), 'Deals still start the views bar with the deal list');
ok(String(deals.body).includes('All Deals'), 'the Deals list body still has the views bar');
const dealsHost = await paint(deals);
ok(dealsHost.textContent.includes('1 Main St'), 'the Deals list still shows the deal after it draws');

ok(readFileSync('js/data/supabase-crm.js', 'utf8').includes('const ACTIVITY_AT_ONCE = 12;'), 'activity reads run 12 at a time');
const ids = Array.from({ length: 1950 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
const calls = [];
let inflight = 0;
let peak = 0;
const sb = {
  rpc: async (name) => (name === 'crm_contact_list' ? { data: ids.map((id) => ({ id, name: id })), error: null } : { data: [], error: null }),
  from() {
    const q = {
      select() { return q; }, eq() { return q; },
      in(_col, list) {
        calls.push(list.length);
        inflight += 1;
        peak = Math.max(peak, inflight);
        const data = list.map((id) => ({ entity_id: id, occurred_on: '2026-02-02', created_at: '2026-01-01', created_by: 'ada' }));
        return Promise.resolve({ data, error: null }).finally(() => { inflight -= 1; });
      },
    };
    return q;
  },
};
const hosted = crmSupabase({ sb, ok: (r) => { if (r && r.error) throw r.error; return r && r.data; }, camel: (r) => r, me: async () => me, flags: { crm: true } });
const rows = await hosted.listCrmContacts();
ok(calls.length === 13 && calls.every((n) => n <= 150) && peak === 12, '1950 contacts use 13 chunks of at most 150, with 12 in flight (' + calls.length + ' chunks, peak ' + peak + ')');
ok(rows.map((r) => r.id).join() === ids.join() && rows[0].lastActivityAt === '2026-02-02' && rows[1949].lastActivityBy === 'ada', 'activity stamping keeps the contact order and the newest stamp');

console.log(fail ? fail + ' failed' : 'crm clients list speed passed');
if (fail) process.exit(1);
