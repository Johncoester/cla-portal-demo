/* Clients and Deals paint before Last Activity stamps, then fill that column.
 * A sort or filter on Last Activity waits so the rows are never a wrong answer.
 * Fake data only. No network and no hosted project.
 * Run: node test/test-crm-list-activity-paint.js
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
if (!globalThis.URL.createObjectURL) globalThis.URL.createObjectURL = () => 'blob:test';
if (!globalThis.URL.revokeObjectURL) globalThis.URL.revokeObjectURL = () => {};
const NativeForm = globalThis.FormData;
globalThis.FormData = class extends NativeForm {
  constructor(form) { super(); if (form && form.querySelectorAll) form.querySelectorAll('[name]').forEach((el) => { if (!el.disabled) this.append(el.name, el.value || ''); }); }
};

const { render } = await import('../js/pages/crm.js');
const { dealsPage } = await import('../js/pages/crm-deals.js');
const { listView } = await import('../js/pages/crm-kit.js');
const { crmSupabase } = await import('../js/data/supabase-crm.js');

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const setSelect = (el, value) => {
  [...el.options].forEach((o) => { if (o.getAttribute('value') === value) o.setAttribute('selected', ''); else o.removeAttribute('selected'); });
  el.dispatchEvent(new window.Event('change', { bubbles: true }));
};
const idsOf = (root) => [...root.querySelectorAll('tbody tr[data-row]')].map((tr) => tr.getAttribute('data-row'));
const cellOf = (root, id, col) => {
  const tr = [...root.querySelectorAll('tbody tr[data-row]')].find((row) => row.getAttribute('data-row') === id);
  const td = tr && [...tr.querySelectorAll('td[data-col]')].find((el) => el.getAttribute('data-col') === col);
  return td ? td.textContent : '';
};

const me = { id: 'u1', role: 'Admin', isAdmin: true, canEdit: true, canConfigure: true, name: 'Ada Admin', email: 'ada@example.test' };
const owners = [{ id: 'u1', name: 'Ada Admin', role: 'Admin' }];
const cfg = { customFields: [], picklists: {}, fields: {} };
const nasty = 'Ann & <img src=x onerror=alert(1)>';
const ann = { id: 'a', name: nasty, firstName: 'Ann', lastName: 'A', email: 'ann@example.test', companyName: 'Harbor', company: 'Harbor', ownerId: 'u1', ownerName: 'Ada Admin', archived: false, orders: 0, volume: 0, tags: [], contactType: 'other', county: '', state: 'MD', createdAt: '2026-01-02T00:00:00Z' };
const bea = { ...ann, id: 'b', name: 'Bea', firstName: 'Bea', lastName: 'B', email: 'bea@example.test' };
const cy = { ...ann, id: 'c', name: 'Cy', firstName: 'Cy', lastName: 'C', email: 'cy@example.test' };
const stampedPeople = [
  { ...ann, lastActivityAt: '2026-06-15T15:00:00Z', lastActivityBy: 'u1' },
  { ...bea, lastActivityAt: '2026-01-01T15:00:00Z', lastActivityBy: 'u1' },
  { ...cy, lastActivityAt: null, lastActivityBy: null },
];

function paint(view) {
  const host = document.getElementById('app');
  host.innerHTML = String(view.body || '');
  host.querySelectorAll('form').forEach((f) => { f.querySelectorAll('[name]').forEach((el) => { f[el.name] = el; }); });
  if (view.mount) view.mount(host);
  return host;
}
function baseApi(extra = {}) {
  return {
    crmMe: async () => me,
    listCrmOwners: async () => owners,
    listCrmAssignees: async () => owners,
    getCrmSettings: async () => cfg,
    listCrmViews: async () => [],
    listCrmSavedFilters: async () => [],
    listCrmContacts: async () => [ann, bea, cy],
    listCrmAccounts: async () => [],
    listCrmLeads: async () => [],
    ...extra,
  };
}
function heldList(rows, stamped) {
  let release;
  const gate = new Promise((r) => { release = r; });
  let opened = false;
  return {
    release,
    open() {
      opened = true;
      return {
        rows: Promise.resolve(rows.map((r) => ({ ...r, lastActivityAt: null, lastActivityBy: null }))),
        stamped: gate.then(() => stamped.map((r) => ({ ...r }))),
      };
    },
    get opened() { return opened; },
  };
}

const cols = [
  ['name', 'Name', (r) => r.name, (r) => r.name],
  ['lastActivityAt', 'Last Activity Time', (r) => (r.lastActivityAt ? String(r.lastActivityAt) : '—'), (r) => r.lastActivityAt || ''],
];
const blankRows = [
  { id: 'a', name: nasty, lastActivityAt: null },
  { id: 'b', name: 'Bea', lastActivityAt: null },
  { id: 'c', name: 'Cy', lastActivityAt: null },
];
const fullRows = [
  { id: 'a', name: nasty, lastActivityAt: '2026-06-15T15:00:00Z', lastActivityBy: 'u1' },
  { id: 'b', name: 'Bea', lastActivityAt: '2026-01-01T15:00:00Z', lastActivityBy: 'u1' },
  { id: 'c', name: 'Cy', lastActivityAt: null, lastActivityBy: null },
];
function viewOf(pending, rows) {
  return listView({
    key: 'paint-' + Math.random().toString(16).slice(2),
    userId: 'u1', rows, cols, headerSort: true, dates: true, activityPending: pending, csv: 'clients.csv',
    fields: ['name'], sortDefault: 'name:asc',
    sorts: [['name', 'Name'], ['lastActivityAt', 'Last Activity Time']],
  });
}

const early = viewOf(true, blankRows.map((r) => ({ ...r })));
const host = paint(early);
ok(host.querySelector('[data-activity="pending"]'), 'the list paints while Last Activity is still loading');
ok(idsOf(host).join() === 'a,b,c', 'rows are on screen before the stamps (' + idsOf(host).join() + ')');
ok(cellOf(host, 'a', 'lastActivityAt') === '—' && cellOf(host, 'b', 'lastActivityAt') === '—', 'Last Activity is blank until the stamps arrive');
ok(!host.querySelector('img') && host.textContent.includes('Ann &'), 'a name with a tag is shown as text');
const beforeOrder = idsOf(host).join();
early.updateRows(fullRows.map((r) => ({ ...r })));
ok(host.querySelector('[data-activity="ready"]'), 'the list is finished once the stamps arrive');
ok(idsOf(host).join() === beforeOrder, 'filling Last Activity does not reorder a name sort (' + idsOf(host).join() + ')');
ok(cellOf(host, 'a', 'lastActivityAt').includes('2026-06-15') && cellOf(host, 'b', 'lastActivityAt').includes('2026-01-01') && cellOf(host, 'c', 'lastActivityAt') === '—', 'the stamps fill the Last Activity cells');
ok(!host.querySelector('[data-activity-note]').textContent, 'the loading note goes away once the stamps are in');

const sorting = viewOf(true, blankRows.map((r) => ({ ...r })));
const sortHost = paint(sorting);
const sortStamp = [
  { id: 'a', name: nasty, lastActivityAt: '2026-01-01T15:00:00Z', lastActivityBy: 'u1' },
  { id: 'b', name: 'Bea', lastActivityAt: '2026-06-15T15:00:00Z', lastActivityBy: 'u1' },
  { id: 'c', name: 'Cy', lastActivityAt: null, lastActivityBy: null },
];
sortHost.querySelector('th[data-sort="lastActivityAt"] button').click();
sortHost.querySelector('th[data-sort="lastActivityAt"] button').click();
ok(idsOf(sortHost).join() === 'a,b,c', 'sorting by Last Activity before the stamps does not move the rows');
ok(sortHost.querySelector('[data-activity-note]').textContent.includes('will apply when it arrives'), 'the list says the Last Activity sort will apply when the stamps arrive');
ok(sortHost.querySelector('th[data-sort="name"]').getAttribute('aria-sort') === 'ascending', 'the arrow stays on the sort that is actually shown');
sorting.updateRows(sortStamp);
ok(idsOf(sortHost).join() === 'b,a,c', 'newest Last Activity is first once the stamps arrive (' + idsOf(sortHost).join() + ')');
ok(sortHost.querySelector('th[data-sort="lastActivityAt"]').getAttribute('aria-sort') === 'descending', 'the Last Activity arrow is on after the stamps arrive');

const filtering = viewOf(true, blankRows.map((r) => ({ ...r })));
const filterHost = paint(filtering);
setSelect(filterHost.querySelector('[data-date-op="lastActivityAt"]'), 'not_empty');
ok(idsOf(filterHost).join() === 'a,b,c', 'a Last Activity filter does not hide rows before the stamps arrive (' + idsOf(filterHost).join() + ')');
ok(filterHost.querySelector('[data-activity-note]').textContent.includes('will apply when it arrives'), 'the list says the Last Activity filter will apply when the stamps arrive');
filtering.updateRows(fullRows.map((r) => ({ ...r })));
ok(idsOf(filterHost).join() === 'a,b', 'the Last Activity filter matches only rows that have a stamp (' + idsOf(filterHost).join() + ')');

const finished = viewOf(false, fullRows.map((r) => ({ ...r })));
const doneHost = paint(finished);
setSelect(doneHost.querySelector('[data-date-op="lastActivityAt"]'), 'not_empty');
ok(idsOf(doneHost).join() === idsOf(filterHost).join(), 'a list that already has stamps filters the same way (' + idsOf(doneHost).join() + ')');

let csvText = '';
URL.createObjectURL = (blob) => { const reader = blob.text ? blob.text() : Promise.resolve(''); reader.then((t) => { csvText = t; }); return 'blob:test'; };
const csvView = viewOf(true, blankRows.map((r) => ({ ...r })));
const csvHost = paint(csvView);
csvHost.querySelector('[data-list-csv]').click();
await sleep(20);
ok(csvText === '', 'CSV that includes Last Activity waits for the stamps');
csvView.updateRows(fullRows.map((r) => ({ ...r })));
await sleep(30);
ok(csvText.includes('2026-06-15') && csvText.includes('2026-01-01') && csvText.includes('Ann &'), 'the CSV has the stamps and the escaped name (' + csvText.slice(0, 180) + ')');

const held = heldList([ann, bea, cy], stampedPeople);
hash = '#/crm/contacts';
const pageApi = baseApi({ openCrmContactList: () => held.open() });
const page = await render({ api: pageApi, params: { section: 'contacts' }, refresh() {}, go() {} });
const pageHost = paint(page);
ok(held.opened && pageHost.querySelector('[data-activity="pending"]'), 'Clients paints from the contact list before the activity read finishes');
ok(!pageHost.querySelector('img') && pageHost.textContent.includes('Ann &'), 'Clients escapes the name while the stamps are still loading');
const pageOrder = idsOf(pageHost).join();
const drop = pageHost.querySelector('[data-col-pick="modifiedAt"]');
if (drop) { drop.checked = false; drop.dispatchEvent(new window.Event('change', { bubbles: true })); }
const showActivity = pageHost.querySelector('[data-col-pick="lastActivityAt"]');
showActivity.checked = true;
showActivity.dispatchEvent(new window.Event('change', { bubbles: true }));
ok(cellOf(pageHost, 'a', 'lastActivityAt').includes('—'), 'the Last Activity column is blank on the Clients list until the stamps arrive');
held.release();
await sleep(30);
ok(pageHost.querySelector('[data-activity="ready"]'), 'Clients marks the list ready when the stamps arrive');
ok(idsOf(pageHost).join() === pageOrder, 'Clients does not reorder when the stamps fill a name sort');
ok(!cellOf(pageHost, 'a', 'lastActivityAt').includes('—') && cellOf(pageHost, 'c', 'lastActivityAt').includes('—'), 'Clients fills Last Activity and leaves a row with no activity blank');

const heldFilter = heldList([ann, bea, cy], stampedPeople);
const filterPage = await render({ api: baseApi({ openCrmContactList: () => heldFilter.open() }), params: { section: 'contacts' }, refresh() {}, go() {} });
const filterPageHost = paint(filterPage);
setSelect(filterPageHost.querySelector('[data-date-op="lastActivityAt"]'), 'not_empty');
ok(idsOf(filterPageHost).length === 3, 'Clients keeps every row when Last Activity is filtered before the stamps arrive');
heldFilter.release();
await sleep(30);
ok(idsOf(filterPageHost).join() === 'a,b', 'Clients applies the Last Activity filter when the stamps arrive (' + idsOf(filterPageHost).join() + ')');

const dealA = { id: 'da', name: '1 Alpha St', propertyAddress: '1 Alpha St', fileNumber: 'F1', amount: 10, stage: 'Opened', status: 'Open', closingDate: '2026-12-20', openDate: '2026-11-01', ownerName: 'Ada Admin', clientName: 'Ann', sourceText: '', salesReps: '' };
const dealB = { id: 'db', name: '2 Beta St', propertyAddress: '2 Beta St', fileNumber: 'F2', amount: 20, stage: 'Opened', status: 'Open', closingDate: '2026-11-01', openDate: '2026-10-01', ownerName: 'Ada Admin', clientName: 'Bea', sourceText: '', salesReps: '' };
const dealFilters = { scope: 'all', role: 'Admin', me: { id: 'u1', name: 'Ada Admin' }, owners: [], clients: [], sources: [], statuses: ['Open', 'Closed', 'All'] };
const heldDeals = heldList([dealA, dealB], [
  { ...dealA, lastActivityAt: '2026-01-01T15:00:00Z', lastActivityBy: 'u1' },
  { ...dealB, lastActivityAt: '2026-06-15T15:00:00Z', lastActivityBy: 'u1' },
]);
hash = '#/crm/deals';
const dealApi = baseApi({
  listCrmDealFilters: async () => dealFilters,
  openCrmDealList: () => heldDeals.open(),
});
const deals = await dealsPage({ api: dealApi, me, params: {}, refresh() {}, cfg });
const dealsHost = paint(deals);
ok(heldDeals.opened && dealsHost.querySelector('[data-activity="pending"]'), 'Deals paints from the deal list before the activity read finishes');
ok(dealsHost.textContent.includes('1 Alpha St') && dealsHost.textContent.includes('2 Beta St'), 'both deals are on screen before the stamps');
const dealOrder = idsOf(dealsHost).join();
const dealPick = dealsHost.querySelector('[data-col-pick="lastActivityAt"]');
dealPick.checked = true;
dealPick.dispatchEvent(new window.Event('change', { bubbles: true }));
ok(cellOf(dealsHost, 'da', 'lastActivityAt') === '', 'the Deals Last Activity cell is blank until the stamps arrive');
dealsHost.querySelector('th[data-sort="lastActivityAt"] button').click();
dealsHost.querySelector('th[data-sort="lastActivityAt"] button').click();
ok(idsOf(dealsHost).join() === dealOrder, 'sorting Deals by Last Activity before the stamps does not move the rows (' + idsOf(dealsHost).join() + ')');
ok(dealsHost.querySelector('[data-activity-note]').textContent.includes('will apply when it arrives'), 'Deals says the Last Activity sort will apply when the stamps arrive');
heldDeals.release();
await sleep(30);
ok(dealsHost.querySelector('[data-activity="ready"]'), 'Deals marks the list ready when the stamps arrive');
ok(idsOf(dealsHost).join() === 'db,da', 'Deals sorts by Last Activity once the stamps arrive (' + idsOf(dealsHost).join() + ')');

const heldDealFilter = heldList([dealA, dealB], [
  { ...dealA, lastActivityAt: null, lastActivityBy: null },
  { ...dealB, lastActivityAt: '2026-06-15T15:00:00Z', lastActivityBy: 'u1' },
]);
const dealFilterApi = baseApi({
  listCrmDealFilters: async () => dealFilters,
  openCrmDealList: () => heldDealFilter.open(),
});
const dealFilterPage = await dealsPage({ api: dealFilterApi, me, params: {}, refresh() {}, cfg });
const dealFilterHost = paint(dealFilterPage);
setSelect(dealFilterHost.querySelector('[data-date-op="lastActivityAt"]'), 'not_empty');
ok(idsOf(dealFilterHost).length === 2, 'a Deals Last Activity filter does not hide rows before the stamps arrive');
heldDealFilter.release();
await sleep(30);
ok(idsOf(dealFilterHost).join() === 'db', 'the Deals Last Activity filter matches the finished stamps (' + idsOf(dealFilterHost).join() + ')');

const leadSpans = [];
const leadApi = baseApi({
  listCrmLeads: async () => { leadSpans.push('leads'); return [{ ...ann, name: 'Lead Ann', company: 'Harbor' }]; },
  listCrmAccounts: async () => { leadSpans.push('accounts'); return [{ id: 'co', name: 'Harbor Realty', city: 'Rockville', state: 'MD', kind: 'brokerage', ownerName: 'Ada Admin', contacts: 1, orders: 0, volume: 0, archived: false }]; },
  listCrmViews: async () => { leadSpans.push('views'); return []; },
});
hash = '#/crm/leads';
const leads = await render({ api: leadApi, params: { section: 'leads' }, refresh() {}, go() {} });
const leadHost = paint(leads);
ok(leadSpans.join() === 'leads,accounts,views', 'Leads still load the lead list, then companies, then views (' + leadSpans.join() + ')');
ok(leadHost.textContent.includes('Lead Ann'), 'the Leads list still shows the lead');

hash = '#/crm/accounts';
const companies = await render({ api: leadApi, params: { section: 'accounts' }, refresh() {}, go() {} });
const companyHost = paint(companies);
ok(companyHost.textContent.includes('Harbor Realty'), 'the Companies list still shows the company');

let gateRelease;
const activityGate = new Promise((r) => { gateRelease = r; });
let activityReads = 0;
const gated = crmSupabase({
  sb: {
    rpc: async (name) => (name === 'crm_contact_list' || name === 'crm_deals'
      ? { data: [{ id: 'row-1', name: 'Row', status: 'Open', stage: 'Open', closingDate: '2026-12-01' }], error: null }
      : { data: name === 'crm_deal_order_fields' ? [] : [], error: null }),
    from() {
      const q = { select() { return q; }, eq() { return q; }, in() { activityReads += 1; return activityGate.then(() => ({ data: [{ entity_id: 'row-1', occurred_on: '2026-03-03', created_at: '2026-01-01', created_by: 'ada' }], error: null })); } };
      return q;
    },
  },
  ok: (r) => { if (r && r.error) throw r.error; return r && r.data; },
  camel: (r) => r,
  me: async () => me,
  flags: { crm: true },
});
const openedContacts = gated.openCrmContactList();
const earlyContacts = await openedContacts.rows;
ok(earlyContacts[0] && earlyContacts[0].lastActivityAt == null, 'openCrmContactList returns the contact rows before the activity read finishes');
let contactsDone = false;
const contactsWait = openedContacts.stamped.then((rows) => { contactsDone = true; return rows; });
await sleep(15);
ok(!contactsDone, 'list callers that wait for stamps are still waiting');
const openedDeals = gated.openCrmDealList({ status: 'Open' });
const earlyDeals = await openedDeals.rows;
ok(earlyDeals[0] && earlyDeals[0].lastActivityAt == null, 'openCrmDealList returns the deal rows before the activity read');
gateRelease();
const stampedContacts = await contactsWait;
const stampedDeals = await openedDeals.stamped;
const listed = await gated.listCrmContacts();
ok(stampedContacts[0].lastActivityAt === '2026-03-03' && stampedDeals[0].lastActivityAt === '2026-03-03' && listed[0].lastActivityAt === '2026-03-03', 'the full list methods still return the stamps');

ok(readFileSync('js/pages/crm-kit.js', 'utf8').includes('updateRows: (next) => sendRows(next)'), 'listView has a rows-updated hook');
ok(!readFileSync('index.html', 'utf8').includes('css/portal.css?v=202612080300'), 'the stylesheet pin is not the CRM stamp');

const HOP = 200;
function coldApi(contacts, deals) {
  const hit = () => sleep(HOP);
  const sb = {
    rpc: async (name) => {
      await hit();
      // The Clients and Deals screens now ask for one page. The stand-in answers with one page of the same rows so the paint timing still measures the list, not a missing function. The check did not change.
      if (name === 'crm_contact_list') return { data: contacts, error: null };
      if (name === 'crm_contact_page') return { data: { rows: contacts.slice(0, 100), total: contacts.length, limit: 100, offset: 0 }, error: null };
      if (name === 'crm_deals') return { data: deals, error: null };
      if (name === 'crm_deal_page') return { data: { rows: deals, total: deals.length, limit: 100, offset: 0 }, error: null };
      if (name === 'crm_contact_facets') return { data: { counties: [], states: [] }, error: null };
      if (name === 'crm_deal_order_fields') return { data: [], error: null };
      if (name === 'crm_deal_filters') return { data: dealFilters, error: null };
      if (name === 'crm_owners' || name === 'crm_assignees') return { data: [{ id: 'u1', name: 'Ada Admin', role: 'Admin' }], error: null };
      if (name === 'crm_settings') return { data: {}, error: null };
      return { data: [], error: null };
    },
    from(table) {
      const q = {
        select() { return q; }, eq() { return q; }, is() { return q; }, order() { return q; },
        in(_col, ids) {
          const data = table === 'crm_activities' ? ids.map((id) => ({ entity_id: id, occurred_on: '2026-02-02T15:00:00Z', created_at: '2026-01-01T00:00:00Z', created_by: 'u1' })) : [];
          return hit().then(() => ({ data, error: null }));
        },
        maybeSingle() { return hit().then(() => ({ data: null, error: null })); },
        then(resolve, reject) { return hit().then(() => ({ data: [], error: null })).then(resolve, reject); },
      };
      return q;
    },
  };
  const hosted = crmSupabase({ sb, ok: (r) => { if (r && r.error) throw r.error; return r && r.data; }, camel: (r) => r, me: async () => me, flags: { crm: true } });
  return {
    ...hosted,
    crmMe: async () => me,
    listCrmViews: async () => { await hit(); return []; },
    listCrmSavedFilters: async () => [],
  };
}
const manyContacts = Array.from({ length: 3600 }, (_, i) => ({ id: 'c' + String(i).padStart(4, '0'), name: 'Client ' + String(i).padStart(4, '0'), email: 'c' + i + '@example.test', ownerId: 'u1', ownerName: 'Ada Admin', archived: false, orders: 0, volume: 0, tags: [], county: '', state: 'MD', createdAt: '2026-01-01T00:00:00Z' }));
const manyDeals = Array.from({ length: 180 }, (_, i) => ({ id: 'd' + String(i).padStart(3, '0'), name: 'Deal ' + String(i).padStart(3, '0'), propertyAddress: String(i) + ' Main St', fileNumber: 'F' + i, amount: i, stage: 'Opened', status: 'Open', closingDate: '2026-12-20', openDate: '2026-11-01', ownerName: 'Ada Admin', clientName: 'Ann', sourceText: '', salesReps: '' }));

async function timeClients(mode) {
  const api = coldApi(manyContacts, manyDeals);
  const t0 = Date.now();
  await api.crmMe();
  await Promise.all([api.listCrmOwners(), api.listCrmAssignees(), api.getCrmSettings()]);
  const shared = Date.now() - t0;
  if (mode === 'before') {
    const rowsP = api.listCrmContacts();
    const viewsP = api.listCrmViews('contacts');
    const rows = await rowsP;
    await viewsP;
    const lv = listView({ key: 'harness-contacts-before', userId: 'u1', rows, cols: [['name', 'Name']], headerSort: true, sortDefault: 'name:asc' });
    paint(lv);
    const done = Date.now() - t0;
    return { shared, rowsVisible: done, complete: done, n: rows.length };
  }
  hash = '#/crm/contacts';
  const view = await render({ api, params: { section: 'contacts' }, refresh() {}, go() {} });
  const painted = paint(view);
  const rowsVisible = Date.now() - t0;
  const pending = painted.querySelector('[data-activity="pending"]');
  const startIds = idsOf(painted).slice(0, 5).join();
  const deadline = Date.now() + 5000;
  while (painted.querySelector('[data-activity="pending"]') && Date.now() < deadline) await sleep(20);
  const complete = Date.now() - t0;
  return { shared, rowsVisible, complete, pending: !!pending, sameOrder: idsOf(painted).slice(0, 5).join() === startIds, ready: painted.querySelector('[data-activity="ready"]') };
}
async function timeDeals(mode) {
  const api = coldApi(manyContacts, manyDeals);
  const t0 = Date.now();
  await api.crmMe();
  await Promise.all([api.listCrmOwners(), api.listCrmAssignees(), api.getCrmSettings()]);
  const shared = Date.now() - t0;
  if (mode === 'before') {
    const rowsP = api.listCrmDeals({ status: 'Open', ownerId: '', clientId: '', source: '' });
    const filtersP = api.listCrmDealFilters();
    const viewsP = api.listCrmViews('deals');
    const [rows] = await Promise.all([rowsP, filtersP, viewsP]);
    const lv = listView({ key: 'harness-deals-before', userId: 'u1', rows, cols: [['name', 'Name']], headerSort: true, sortDefault: 'name:asc' });
    paint(lv);
    const done = Date.now() - t0;
    return { shared, rowsVisible: done, complete: done, n: rows.length };
  }
  hash = '#/crm/deals';
  const view = await render({ api, params: { section: 'deals' }, refresh() {}, go() {} });
  const painted = paint(view);
  const rowsVisible = Date.now() - t0;
  const pending = painted.querySelector('[data-activity="pending"]');
  const startIds = idsOf(painted).slice(0, 5).join();
  const deadline = Date.now() + 5000;
  while (painted.querySelector('[data-activity="pending"]') && Date.now() < deadline) await sleep(20);
  const complete = Date.now() - t0;
  return { shared, rowsVisible, complete, pending: !!pending, sameOrder: idsOf(painted).slice(0, 5).join() === startIds, ready: !!painted.querySelector('[data-activity="ready"]') };
}

const clientsBefore = await timeClients('before');
const clientsAfter = await timeClients('after');
const dealsBefore = await timeDeals('before');
const dealsAfter = await timeDeals('after');
console.log('HARNESS clients before rows-visible', clientsBefore.rowsVisible, 'complete', clientsBefore.complete, 'shared', clientsBefore.shared);
console.log('HARNESS clients after rows-visible', clientsAfter.rowsVisible, 'complete', clientsAfter.complete, 'shared', clientsAfter.shared, 'pending', clientsAfter.pending, 'sameOrder', clientsAfter.sameOrder);
console.log('HARNESS deals before rows-visible', dealsBefore.rowsVisible, 'complete', dealsBefore.complete, 'shared', dealsBefore.shared);
console.log('HARNESS deals after rows-visible', dealsAfter.rowsVisible, 'complete', dealsAfter.complete, 'shared', dealsAfter.shared, 'pending', dealsAfter.pending, 'sameOrder', dealsAfter.sameOrder);
ok(clientsBefore.n === 3600 && clientsBefore.rowsVisible === clientsBefore.complete, 'before (fix A) Clients shows rows only when the list is complete');
ok(clientsAfter.pending && clientsAfter.ready && clientsAfter.sameOrder, 'after Clients shows rows while Last Activity is loading and does not reorder them');
ok(clientsAfter.rowsVisible + 150 < clientsAfter.complete, 'after Clients rows are visible before the stamps finish (' + clientsAfter.rowsVisible + ' then ' + clientsAfter.complete + ')');
ok(clientsAfter.rowsVisible + 150 < clientsBefore.rowsVisible, 'after Clients is on screen sooner than fix A (' + clientsAfter.rowsVisible + ' vs ' + clientsBefore.rowsVisible + ')');
ok(dealsBefore.n === 180 && dealsBefore.rowsVisible === dealsBefore.complete, 'before (fix A) Deals shows rows only when the list is complete');
ok(dealsAfter.pending && dealsAfter.ready && dealsAfter.sameOrder, 'after Deals shows rows while Last Activity is loading and does not reorder them');
ok(dealsAfter.rowsVisible + 100 < dealsAfter.complete, 'after Deals rows are visible before the stamps finish (' + dealsAfter.rowsVisible + ' then ' + dealsAfter.complete + ')');
ok(dealsAfter.rowsVisible + 100 < dealsBefore.rowsVisible, 'after Deals is on screen sooner than fix A (' + dealsAfter.rowsVisible + ' vs ' + dealsBefore.rowsVisible + ')');

console.log(fail ? fail + ' failed' : 'crm list activity paint passed');
if (fail) process.exit(1);
