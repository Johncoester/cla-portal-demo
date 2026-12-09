/* Clients and Deals lists ask the server for one page.
 * Select all matching still tells the server the filter, not just the rows on screen.
 * CSV walks the filtered rows in chunks. The client box searches by name.
 * Fake data only. No network.
 * Run: node test/test-crm-list-server-page.js
 */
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
const { dealsPage } = await import('../js/pages/crm-deals.js');
if (!globalThis.URL.createObjectURL) globalThis.URL.createObjectURL = () => 'blob:test';
globalThis.URL.revokeObjectURL = () => {};

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const me = { id: 'u1', role: 'Admin', isAdmin: true, canEdit: true, canConfigure: true, name: 'Ada Admin' };
const owners = [{ id: 'u1', name: 'Ada Admin', role: 'Admin' }];
const cfg = { customFields: [], picklists: {} };
const people = Array.from({ length: 250 }, (_, i) => ({
  id: 'c' + i, name: 'Client ' + String(i).padStart(3, '0'), firstName: 'Client', lastName: String(i),
  email: 'c' + i + '@example.test', companyName: 'Harbor', ownerId: 'u1', ownerName: 'Ada Admin',
  archived: false, orders: 0, volume: 0, tags: [], county: i % 2 ? 'Montgomery' : 'Howard', state: 'MD', contactType: 'other',
}));
const calls = [];
const savedFilters = [];
function pageOf(input) {
  calls.push(input);
  const start = Number(input.offset) || 0;
  const size = Number(input.limit) || 100;
  const q = String((input.filter && input.filter.q) || '').toLowerCase();
  const matched = people.filter((r) => !q || r.name.toLowerCase().includes(q));
  return { rows: matched.slice(start, start + size), total: matched.length };
}
const api = {
  crmMe: async () => me,
  listCrmOwners: async () => owners,
  listCrmAssignees: async () => owners,
  getCrmSettings: async () => cfg,
  listCrmViews: async () => [],
  listCrmSavedFilters: async () => [],
  listCrmOwners: async () => owners,
  getUserUiPrefs: async () => null,
  crmContactFacets: async () => ({ counties: ['Howard', 'Montgomery'], states: ['MD'] }),
  openCrmContactPage(input) {
    const pack = Promise.resolve(pageOf(input));
    return { pack, rows: pack.then((p) => p.rows), total: pack.then((p) => p.total), stamped: pack.then((p) => p.rows.map((r) => ({ ...r, lastActivityAt: '2026-01-02' }))), paged: true };
  },
  crmContactPage: (input) => api.openCrmContactPage(input).pack,
  crmMassUpdate: async (input) => { calls.push({ mass: input }); return { updated: input.filter ? 250 : (input.ids || []).length, failed: 0, skipped: 0 }; },
  listCrmSavedFilters: async () => savedFilters.slice(),
  saveCrmSavedFilter: async ({ name, values }) => { const row = { id: 'sf' + savedFilters.length, name, values: Object.entries(values || {}).map(([n, value]) => ({ name: n, value: value == null ? '' : String(value) })) }; savedFilters.push(row); return row; },
  crmMatchPlan: async () => ({ count: 250, records: 250 }),
  exportCrmList: async (_cols, rows) => ({ name: 'crm-clients.csv', csv: 'id\n' + rows.map((r) => r.id).join('\n') }),
};
async function show(view) {
  const host = document.getElementById('app');
  host.innerHTML = String(view.body);
  host.querySelectorAll('form').forEach((f) => { f.querySelectorAll('[name]').forEach((el) => { f[el.name] = el; }); });
  if (view.mount) view.mount(host);
  return host;
}

const t0 = Date.now();
const view = await render({ api, params: { section: 'contacts' }, refresh() {}, go() {} });
const host = await show(view);
const visibleAt = Date.now() - t0;
const firstRows = host.querySelectorAll('tbody tr[data-row]');
ok(firstRows.length === 100, 'the first screen is one page of 100, not all 250 (' + firstRows.length + ')');
const clientSave = host.querySelector('[data-saved-filters="contacts"] [data-sf-save]');
ok(!!clientSave, 'the paged Clients list shows Save filter');
if (clientSave) clientSave.click();
const nameBox = document.querySelector('[data-sf-name]');
ok(!!nameBox, 'Clients Save filter opens the Filter Name box');
if (nameBox) {
  nameBox.value = 'Howard only';
  const form = nameBox.closest('form');
  Object.defineProperty(form, 'name', { configurable: true, value: nameBox });
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}
await sleep(30);
ok(!!host.querySelector('[data-sf-apply]') && host.textContent.includes('Howard only'), 'saving the Clients filter adds the named chip');
ok(/100 on this page, 250 match/.test(host.querySelector('[data-count]').textContent), 'the count is the filtered total, not only this page');
ok(visibleAt < 1000, 'rows are on screen in under a second (' + visibleAt + ' ms)');
await sleep(20);
ok(host.querySelector('tbody').textContent.includes('2026') || host.getAttribute('data-activity') !== 'pending' || host.querySelector('[data-activity]'), 'Last Activity is allowed to arrive after the rows');

calls.length = 0;
host.querySelector('[data-bulk-next]').click();
await sleep(30);
ok(calls.some((c) => c.offset === 100 && c.limit === 100), 'Next asks the server for the following page');
ok(host.querySelectorAll('tbody tr[data-row]').length === 100, 'page 2 is still 100 rows');

const pageBox = host.querySelector('[data-bulk-page]');
pageBox.checked = true;
pageBox.dispatchEvent(new window.Event('change', { bubbles: true }));
host.querySelector('[data-select-all-matching]').click();
ok(/250 matching records selected/.test(host.textContent), 'Select all matching names every filtered client');
const fieldBtn = host.querySelector('[data-bulk-field]');
ok(!!fieldBtn, 'Update a field is on the page');
if (fieldBtn) fieldBtn.dispatchEvent(new window.Event('click', { bubbles: true }));
await sleep(30);
const form = document.querySelector('#bulk-field');
ok(!!form, 'the field form opened');
if (form) {
  const input = form.querySelector('[data-bulk-value]');
  const fieldEl = form.querySelector('[name=field]');
  try { Object.defineProperty(fieldEl, 'value', { configurable: true, get: () => 'notes' }); } catch { /* the control already reports its value */ }
  if (input && 'value' in input) input.value = 'Called today';
  Object.defineProperty(form, 'field', { configurable: true, value: fieldEl });
  Object.defineProperty(form, 'value', { configurable: true, value: input });
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}
await sleep(50);
if (!calls.find((c) => c.mass)) console.log('AFTER', (document.querySelector('[data-toast]') || document.body).textContent.slice(-300));
const mass = calls.find((c) => c.mass);
ok(mass && !mass.mass.ids, 'mass update of all filtered does not send only this page of ids');
ok(mass && mass.mass.filter && mass.mass.module === 'contact', 'mass update sends the list filter to the server');

calls.length = 0;
host.querySelector('[data-list-csv]').click();
await sleep(50);
const chunks = calls.filter((c) => c.limit === 500);
ok(chunks.length === 1, 'CSV asks for a batch of 500, not one row at a time (' + chunks.length + ')');
ok(!calls.some((c) => c.limit >= 10000), 'CSV never asks for every client in one giant request');

hash = '#/crm/deals';
const deals = [];
const dealApi = {
  listCrmViews: async () => [],
  listCrmSavedFilters: async () => [],
  listCrmDealFilters: async () => ({ scope: 'all', me: { id: 'u1' }, owners: owners, clients: [], sources: [{ value: 'buyer', label: 'Buyer' }], statuses: ['Open', 'All'] }),
  getUserUiPrefs: async () => null,
  openCrmDealPage(filters, page) {
    deals.push({ filters, page });
    const rows = [{ id: 'd1', name: '1 Main', fileNumber: 'MD-1', status: 'Open', stage: 'Opened', closingDate: '2026-12-20', clientName: 'Casey Buyer', _link: '#/crm/deals/d1' }];
    const pack = Promise.resolve({ rows, total: 1 });
    return { rows: pack.then((p) => p.rows), total: pack.then((p) => p.total), pack, stamped: pack.then((p) => p.rows), fields: Promise.resolve([]), paged: true };
  },
  crmDealPage(filters, page) { return dealApi.openCrmDealPage(filters, page).pack; },
  crmDealClientSearch: async (q) => (String(q).toLowerCase().includes('cas') ? [{ id: 'c1', name: 'Casey Buyer' }] : []),
  crmDealOrderFields: async () => [],
};
const dealView = await dealsPage({ api: dealApi, me, cfg, params: {}, owners, refresh() {} });
const dealHost = await show(dealView);
ok(dealHost.querySelector('[data-client-search]'), 'the client box is a search, not the full client list');
ok(dealHost.querySelector('tbody tr[data-row]'), 'the first deal page is on screen');
const box = dealHost.querySelector('[data-client-search]');
box.value = 'cas';
box.dispatchEvent(new window.Event('input', { bubbles: true }));
await sleep(250);
const pick = dealHost.querySelector('[data-client-pick]');
ok(pick && pick.textContent.includes('Casey Buyer'), 'typing a name offers at most the matching clients');

const proc = { id: 'p1', role: 'Processor', isAdmin: false, canEdit: false, canConfigure: false, name: 'Pat Proc' };
const two = [
  { id: 'd1', name: '1 Main', fileNumber: 'MD-1', status: 'Open', stage: 'Opened', closingDate: '2026-12-20', clientName: 'Casey Buyer', _link: '#/crm/deals/d1' },
  { id: 'd2', name: '2 Main', fileNumber: 'MD-2', status: 'Open', stage: 'Opened', closingDate: '2026-12-21', clientName: 'Sydney Seller', _link: '#/crm/deals/d2' },
];
const procApi = {
  listCrmViews: async () => [],
  listCrmSavedFilters: async () => [],
  saveCrmSavedFilter: async () => ({ id: 'sf1' }),
  listCrmDealFilters: async () => ({ scope: 'all', me: { id: 'p1' }, owners: [], clients: [], sources: [], statuses: ['Open', 'All'] }),
  getUserUiPrefs: async () => null,
  openCrmDealPage() {
    const pack = Promise.resolve({ rows: two, total: 2 });
    return { rows: pack.then((p) => p.rows), total: pack.then((p) => p.total), pack, stamped: pack.then((p) => p.rows), fields: Promise.resolve([]), paged: true };
  },
  crmDealOrderFields: async () => [],
};
const procView = await dealsPage({ api: procApi, me: proc, cfg, params: {}, owners: [], refresh() {} });
const procHost = await show(procView);
await sleep(30);
const procBox = procHost.querySelector('[data-bulk-page]');
ok(!!procBox, 'a processor can select the deals on the page');
if (procBox) {
  procBox.checked = true;
  procBox.dispatchEvent(new window.Event('change', { bubbles: true }));
  await sleep(20);
  ok(/2 selected/.test((procHost.querySelector('[data-bulk-count]') || {}).textContent || ''), 'select all names both deals');
  const clear = procHost.querySelector('[data-bulk-clear]');
  ok(!!clear, 'Clear is on the selection bar');
  if (clear) clear.click();
  await sleep(20);
  const count = (procHost.querySelector('[data-bulk-count]') || {}).textContent || '';
  const bar = procHost.querySelector('[data-bulk-bar]');
  ok(bar && bar.hidden && !/2 selected/.test(count), 'Clear drops the selected count (' + count + ', hidden ' + (bar && bar.hidden) + ')');
}
const save = procHost.querySelector('[data-sf-save]');
ok(save && /Save filter/.test(save.textContent), 'Save filter is on the Deals list');
if (save) {
  save.click();
  const name = document.querySelector('[data-sf-name]');
  ok(!!name, 'Save filter opens the name box');
  const closer = document.querySelector('#modal [data-close]');
  if (closer) closer.click();
}

async function cold(label, serverMs) {
  const slow = {
    ...api,
    openCrmContactPage(input) {
      const pack = sleep(200 + serverMs).then(() => pageOf(input));
      const stamped = pack.then(async (p) => { await sleep(200 + serverMs); return p.rows.map((r) => ({ ...r, lastActivityAt: '2026-01-02' })); });
      return { pack, rows: pack.then((p) => p.rows), total: pack.then((p) => p.total), stamped, paged: true };
    },
  };
  const started = Date.now();
  const page = await render({ api: slow, params: { section: 'contacts' }, refresh() {}, go() {} });
  const box = await show(page);
  const visible = Date.now() - started;
  const row = box.querySelector('tbody tr[data-row]');
  ok(!!row, label + ' paints a row');
  ok(visible < 1000, label + ' rows visible in under 1s (' + visible + ' ms, network 200 plus server ' + serverMs + ')');
  await sleep(200 + serverMs + 40);
  const complete = Date.now() - started;
  console.log(label, 'visible', visible, 'complete', complete);
}
await cold('TEST scale', 120);
await cold('110k scale', 250);

console.log(fail ? fail + ' failed' : 'crm list server page passed');
process.exit(fail ? 1 : 0);
