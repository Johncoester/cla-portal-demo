/* Leads and Clients sort from column arrows (JN-49). Fake data only. No network and no hosted database. */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { toText } from '../js/ui.js';
import { savedListSort, listView } from '../js/pages/crm-kit.js';
import { resetColumnPrefSession } from '../js/data/crm-columns.js';
import { crmFilter, crmSort } from '../js/data/crm.js';
import { filterFromValues } from '../js/data/crm-match.js';
import { matchesDateWindow } from '../js/data/crm-date-filter.js';
import { createMockAdapter, STORAGE_KEY } from '../js/data/mock-adapter.js';
import { render } from '../js/pages/crm.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear() { m.clear(); }, key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
const wait = () => new Promise((resolve) => setTimeout(resolve, 0));

const { window, document } = parseHTML('<!doctype html><html><body><div id="app"></div></body></html>');
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const local = mem();
window.localStorage = local; window.sessionStorage = mem();
globalThis.window = window; globalThis.document = document;
globalThis.localStorage = local; globalThis.sessionStorage = window.sessionStorage;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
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
    const opts = [...this.options];
    opts.forEach((o) => { o.selected = o.getAttribute('value') === want; });
    if (selectValue.get.call(this) !== want) {
      const hit = opts.find((o) => o.getAttribute('value') === want);
      if (hit) hit.setAttribute('selected', '');
      opts.forEach((o) => { if (o !== hit) o.removeAttribute('selected'); });
    }
  },
});
const nameForms = (host) => { host.querySelectorAll('form').forEach((f) => { f.querySelectorAll('[name]').forEach((el) => { f[el.name] = el; }); if (!f.elements) Object.defineProperty(f, 'elements', { configurable: true, get() { return f.querySelectorAll('[name]'); } }); }); };
const paint = (view) => { const host = document.getElementById('app'); host.innerHTML = toText(view.body); nameForms(host); view.mount(host); return host; };
const ids = (host) => [...host.querySelectorAll('tbody tr[data-row]')].map((tr) => tr.dataset.row);
const change = (el) => el.dispatchEvent(new window.Event('change', { bubbles: true }));
const input = (el) => el.dispatchEvent(new window.Event('input', { bubbles: true }));

const sorts = [['name', 'Name'], ['company', 'Company'], ['createdAt', 'Created Time'], ['lastContactedOn', 'Last contacted']];
const cols = [['name', 'Name'], ['company', 'Company'], ['createdAt', 'Created Time'], ['email', 'Email']];
const fields = ['name', 'company', 'email'];
const many = Array.from({ length: 25 }, (_, i) => ({
  id: 'r' + String(i).padStart(2, '0'),
  name: 'Person ' + String(i).padStart(2, '0'),
  company: i % 2 ? 'North' : 'South',
  email: 'p' + i + '@example.test',
  createdAt: i < 12 ? '2026-11-01T15:00:00Z' : '2026-10-01T15:00:00Z',
  archived: false,
  converted: false,
}));

ok(savedListSort({ prefs: { sort: 'company:desc' } }, new Set(['company'])).dir === 'desc', 'a stored field:dir sort is read');
ok(savedListSort({ sortField: 'name', sortDir: 'desc' }, new Set(['name'])).field === 'name', 'sortField and sortDir are read');
ok(savedListSort({ sort: { field: 'company', dir: 'asc' } }, new Set(['company'])).dir === 'asc', 'an object sort is read');
ok(savedListSort({ prefs: { sort: 'missing:desc' } }, new Set(['name'])) === null, 'a sort for a field this list does not offer is ignored');

resetColumnPrefSession();
const leadView = listView({
  key: 'leads', userId: 'u-sort', rows: many, cols, sorts, fields, dates: true, headerSort: true, sortDefault: 'createdAt:desc',
  bulk: { module: 'lead', me: { canEdit: false } },
});
const host = paint(leadView);
ok(!host.querySelector('[name=sort]') && host.querySelectorAll('button.th-sort').length === cols.length, 'Leads have column arrows and no Sort menu');
ok(host.querySelector('th[data-sort="createdAt"]').getAttribute('aria-sort') === 'descending' && host.querySelector('th[data-sort="createdAt"] .dn').classList.contains('on'), 'Leads still open on Created Time, newest first');
ok(host.querySelector('th[data-sort="company"] .sort-arrows'), 'the arrow markup matches Deals');

host.querySelector('th[data-sort="company"] button').click();
let order = ids(host);
ok(host.querySelector('th[data-sort="company"]').getAttribute('aria-sort') === 'ascending' && order[0] === 'r01' && order[1] === 'r03', 'the first click sorts Company ascending');
host.querySelector('th[data-sort="company"] button').click();
order = ids(host);
ok(host.querySelector('th[data-sort="company"]').getAttribute('aria-sort') === 'descending' && order[0] === 'r00' && order[1] === 'r02', 'the second click sorts Company descending');

const pageSizeEl = host.querySelector('[data-page-size]');
pageSizeEl.value = '10';
change(pageSizeEl);
ok(ids(host).length === 10 && host.querySelector('[data-count]').textContent.includes('10 on this page') && host.querySelector('[data-count]').textContent.includes('25 of 25'), 'page size still pages the sorted list');
const page1 = ids(host).slice();
host.querySelector('[data-bulk-next]').click();
const page2 = ids(host);
ok(page2[0] !== page1[0] && page2.length === 10 && !page2.some((id) => page1.includes(id)), 'the next page is the next sorted rows');
ok(host.querySelector('th[data-sort="company"]').getAttribute('aria-sort') === 'descending', 'paging keeps the column sort');

host.querySelector('[name=createdAtOp]').value = 'on';
host.querySelector('[name=createdAtValue]').value = '2026-11-01';
change(host.querySelector('[name=createdAtOp]'));
ok(host.querySelector('[data-count]').textContent.includes('10 on this page') && host.querySelector('[data-count]').textContent.includes('12 of 25'), 'the Created Time filter still narrows the sorted page');
host.querySelector('[data-bulk-page]').checked = true;
change(host.querySelector('[data-bulk-page]'));
const offer = host.querySelector('[data-match-banner]');
ok(offer && !offer.hidden && offer.textContent.includes('Select all 12'), 'select all matching still offers the filtered rows');
host.querySelector('[data-select-all-matching]').click();
ok(host.querySelector('[data-match-banner]').textContent.includes('All 12 matching records are selected'), 'select all matching still selects the filtered set');

host.querySelector('[data-crm-reset]').click();
ok(!host.querySelector('[name=createdAtOp]').value && host.querySelector('th[data-sort="company"]').getAttribute('aria-sort') === 'descending', 'reset clears the date filter and keeps the column sort');

resetColumnPrefSession();
let reads = 0;
const prefApi = { async getUserUiPrefs() { reads += 1; return { module: 'leads', prefs: { sort: 'company:desc', pageSize: 20 }, updatedAt: '2026-11-11T00:00:00Z' }; } };
const savedView = listView({
  key: 'leads', userId: 'u-pref', rows: many, cols, sorts, fields, headerSort: true, sortDefault: 'name:asc',
  saved: { api: prefApi, listKey: 'leads' },
});
const prefHost = paint(savedView);
await wait(); await wait(); await wait();
ok(reads === 1 && prefHost.querySelector('th[data-sort="company"]').getAttribute('aria-sort') === 'descending' && ids(prefHost)[0] === 'r00', 'a saved sort in user_ui_prefs replaces the default once it loads');
ok(prefHost.querySelector('[data-page-size]').value === '20' && ids(prefHost).length === 20, 'the same preference read still applies the page size');
const again = listView({ key: 'leads', userId: 'u-pref', rows: many, cols, sorts, fields, headerSort: true, sortDefault: 'name:asc', saved: { api: prefApi, listKey: 'leads' } });
const againHost = paint(again);
await wait(); await wait();
ok(reads === 1 && againHost.querySelector('th[data-sort="company"]').getAttribute('aria-sort') === 'descending', 'opening the list again uses the sort already read');

resetColumnPrefSession();
const fieldApi = { async getUserUiPrefs() { return { prefs: { sortField: 'name', sortDir: 'desc' } }; } };
const fieldHost = paint(listView({ key: 'contacts', userId: 'u-field', rows: many, cols, sorts, fields, headerSort: true, sortDefault: 'name:asc', saved: { api: fieldApi, listKey: 'contacts' } }));
await wait(); await wait(); await wait();
ok(fieldHost.querySelector('th[data-sort="name"]').getAttribute('aria-sort') === 'descending' && ids(fieldHost)[0] === 'r24', 'sortField and sortDir on the login row still sort Clients');

const KINDS = ['brokerage', 'lender', 'hoa', 'utility', 'other', 'payoff_lender'];
const CITIES = ['Adams', 'Baltimore', 'Cambridge', 'Dover', 'Easton', 'Frederick', 'Gaithersburg', 'Hagerstown', 'Ithaca', 'Juneau', 'York', 'Annapolis'];
const STATES = ['MD', 'PA', 'DE', 'VA', 'DC', 'WV'];
const companyRows = Array.from({ length: 12 }, (_, i) => ({
  id: 'co-' + String(i).padStart(2, '0'),
  name: 'Company ' + String(i).padStart(2, '0'),
  kind: KINDS[i % KINDS.length],
  city: i === 4 ? '' : CITIES[i],
  state: i === 4 ? '' : STATES[i % STATES.length],
  ownerId: ['u-sam', 'u-pat', ''][i % 3],
  ownerName: ['Sam Sales', 'Pat Owner', ''][i % 3],
  contacts: i,
  orders: 11 - i,
  volume: i * 100,
  website: i % 4 === 0 ? '' : 'https://co-' + i + '.example.test',
  notes: i % 3 === 0 ? 'harbor note' : 'plain note ' + i,
  createdAt: '2026-01-' + String(i + 1).padStart(2, '0') + 'T15:00:00Z',
  modifiedAt: i % 5 === 0 ? null : '2026-03-' + String(i + 1).padStart(2, '0') + 'T15:00:00Z',
  lastActivityAt: i % 4 === 0 ? null : '2026-06-' + String((i % 27) + 1).padStart(2, '0') + 'T15:00:00Z',
  archived: i === 11,
}));
const mappedCompanies = companyRows.map((a) => ({ ...a, place: [a.city, a.state].filter(Boolean).join(', ') }));
const companyFields = ['name', 'city', 'website', 'notes'];
const companyValues = (host) => { const v = {}; host.querySelectorAll('#crm-f-accounts [name]').forEach((el) => { if (!el.disabled) v[el.name] = el.value || ''; }); return v; };
const orderedCompanies = (host, key, dir) => {
  const v = companyValues(host);
  let list = crmSort(crmFilter(mappedCompanies, v, companyFields), key, dir);
  list = list.filter((r) => (filterFromValues(v).dates || []).every((d) => matchesDateWindow(r[d.field], d)));
  return list.map((r) => r.id);
};
const arrowOn = (host, key, dir) => {
  const th = host.querySelector(`th[data-sort="${key}"]`);
  if (!th) return false;
  const others = [...host.querySelectorAll('th[data-sort]')].filter((t) => t !== th);
  return th.getAttribute('aria-sort') === (dir === 'asc' ? 'ascending' : 'descending')
    && th.querySelector('.sort-arrows')
    && th.querySelector('.up').classList.contains('on') === (dir === 'asc')
    && th.querySelector('.dn').classList.contains('on') === (dir === 'desc')
    && others.every((t) => !t.hasAttribute('aria-sort') && !t.querySelector('.up').classList.contains('on') && !t.querySelector('.dn').classList.contains('on'));
};
const companyCfg = { customFields: [], picklists: { accountKind: KINDS.map((k) => ({ value: k, label: k === 'payoff_lender' ? 'Payoff lender' : k[0].toUpperCase() + k.slice(1) })) } };
const companyOwners = [{ id: 'u-sam', name: 'Sam Sales', role: 'Sales Person' }, { id: 'u-pat', name: 'Pat Owner', role: 'Sales Person' }];
const companyApi = (id, prefs) => ({
  crmMe: async () => ({ id, role: 'Admin', isAdmin: true, canEdit: true, canConfigure: true, name: 'Ada Admin', email: 'ada.admin@example.test' }),
  listCrmOwners: async () => companyOwners,
  listCrmAssignees: async () => companyOwners,
  getCrmSettings: async () => companyCfg,
  listCrmViews: async () => [],
  listCrmSavedFilters: async () => [],
  listCrmAccounts: async () => companyRows,
  getUserUiPrefs: async () => prefs || { prefs: {} },
});

resetColumnPrefSession();
const companyView = await render({ api: companyApi('u-co'), params: { section: 'accounts' }, refresh() {}, go() {} });
const company = paint(companyView);
await wait(); await wait(); await wait();
const companyKeys = [...company.querySelectorAll('th[data-sort]')].map((th) => th.dataset.sort);
ok(!company.querySelector('[name=sort]') && company.querySelectorAll('button.th-sort').length === companyKeys.length, 'Companies have column arrows and no Sort menu');
ok(companyKeys.join() === 'name,kind,place,ownerName,contacts,orders,volume,createdAt,modifiedAt,lastActivityAt', 'every Companies column on the list can be sorted');
ok(arrowOn(company, 'name', 'asc') && ids(company).join() === orderedCompanies(company, 'name', 'asc').join(), 'Companies open on Company Name, A to Z');
for (const key of companyKeys) {
  const button = () => company.querySelector(`th[data-sort="${key}"] button`);
  const before = company.querySelector(`th[data-sort="${key}"]`).getAttribute('aria-sort');
  button().click();
  const dir1 = before === 'ascending' ? 'desc' : 'asc';
  ok(arrowOn(company, key, dir1) && ids(company).join() === orderedCompanies(company, key, dir1).join(), key + ' sorts ' + dir1 + ' and shows the arrow');
  button().click();
  const dir2 = dir1 === 'asc' ? 'desc' : 'asc';
  ok(arrowOn(company, key, dir2) && ids(company).join() === orderedCompanies(company, key, dir2).join(), key + ' sorts ' + dir2 + ' and shows the arrow');
  ok(orderedCompanies(company, key, 'asc').join() !== orderedCompanies(company, key, 'desc').join(), key + ' changes order when the direction changes');
}
const pageSizeElCo = company.querySelector('[data-page-size]');
pageSizeElCo.value = '10';
change(pageSizeElCo);
if (company.querySelector('th[data-sort="name"]').getAttribute('aria-sort') !== 'ascending') company.querySelector('th[data-sort="name"] button').click();
const nameOrder = orderedCompanies(company, 'name', 'asc');
ok(nameOrder.length === 11 && ids(company).join() === nameOrder.slice(0, 10).join() && company.querySelector('[data-count]').textContent.includes('10 on this page') && company.querySelector('[data-count]').textContent.includes('11 of 12'), 'page size pages the sorted Companies list and leaves the archived company out');
company.querySelector('[data-bulk-next]').click();
ok(ids(company).join() === nameOrder.slice(10).join() && arrowOn(company, 'name', 'asc'), 'the next Companies page is the rest of the same sort');
const qCo = company.querySelector('[name=q]');
qCo.value = 'harbor';
input(qCo);
const harbor = orderedCompanies(company, 'name', 'asc');
ok(harbor.length === 4 && ids(company).join() === harbor.join() && !ids(company).includes('co-11') && arrowOn(company, 'name', 'asc'), 'search sorts the matching companies and still hides archived');
company.querySelector('[name=kind]').value = 'brokerage';
change(company.querySelector('[name=kind]'));
ok(ids(company).join() === 'co-00,co-06' && company.querySelector('[data-count]').textContent.includes('2 of 12'), 'the type filter and the search sort only the companies that match both');
company.querySelector('[name=createdAtOp]').value = 'on';
company.querySelector('[name=createdAtValue]').value = '2026-01-03';
change(company.querySelector('[name=createdAtOp]'));
ok(ids(company).length === 0 && company.querySelector('[data-count]').textContent.includes('0 of 12'), 'a date that matches none of the filtered companies shows nothing');
company.querySelector('[data-crm-reset]').click();
ok(!company.querySelector('[name=q]').value && !company.querySelector('[name=kind]').value && !company.querySelector('[name=createdAtOp]').value && arrowOn(company, 'name', 'asc'), 'reset clears search, type, and the date, and keeps the column sort');
ok(ids(company).join() === orderedCompanies(company, 'name', 'asc').slice(0, 10).join(), 'reset returns the first page of active companies in that sort');
company.querySelector('[name=createdAtOp]').value = 'after';
company.querySelector('[name=createdAtValue]').value = '2026-01-08';
change(company.querySelector('[name=createdAtOp]'));
const afterDate = orderedCompanies(company, 'name', 'asc');
ok(afterDate.length > 1 && afterDate.length < 11 && ids(company).join() === afterDate.join() && arrowOn(company, 'name', 'asc'), 'Created Time sorts only the companies in that window');
company.querySelector('th[data-sort="volume"] button').click();
ok(arrowOn(company, 'volume', 'asc') && ids(company).join() === orderedCompanies(company, 'volume', 'asc').join(), 'volume sorts the dated companies from low to high');
company.querySelector('th[data-sort="volume"] button').click();
ok(arrowOn(company, 'volume', 'desc') && ids(company).join() === orderedCompanies(company, 'volume', 'desc').join(), 'volume sorts the dated companies from high to low');
company.querySelector('[data-crm-reset]').click();
ok(!company.querySelector('[name=createdAtOp]').value && arrowOn(company, 'volume', 'desc'), 'reset clears the date and keeps the volume sort');
company.querySelector('[name=ownerId]').value = 'none';
change(company.querySelector('[name=ownerId]'));
ok(ids(company).every((id) => { const row = mappedCompanies.find((r) => r.id === id); return row && !row.ownerId && !row.archived; }) && ids(company).join() === orderedCompanies(company, 'volume', 'desc').join(), 'unassigned companies stay in the volume sort');
company.querySelector('[name=archived]').value = 'only';
change(company.querySelector('[name=archived]'));
ok(ids(company).join() === 'co-11', 'archived only shows the archived company, including when an owner filter is set');

resetColumnPrefSession();
const savedCompany = paint(await render({ api: companyApi('u-co-saved', { prefs: { sort: 'volume:desc' } }), params: { section: 'accounts' }, refresh() {}, go() {} }));
await wait(); await wait(); await wait();
ok(arrowOn(savedCompany, 'volume', 'desc') && ids(savedCompany)[0] === 'co-10' && !ids(savedCompany).includes('co-11'), 'a saved volume sort opens Companies high to low and still hides archived');

const crm = read('js/pages/crm.js');
const leadCall = crm.slice(crm.indexOf("listKey: 'leads'"), crm.indexOf("listKey: 'contacts'"));
const contactCall = crm.slice(crm.indexOf("listKey: 'contacts'"), crm.indexOf("listKey: 'accounts'"));
const accountFn = crm.slice(crm.indexOf('async function accountsList'), crm.indexOf('function accountForm'));
ok(leadCall.includes('headerSort: true') && contactCall.includes('headerSort: true') && accountFn.includes('headerSort: true'), 'Leads, Clients, and Companies sort from the column headers');
const deals = read('js/pages/crm-deals.js');
ok(deals.includes('class="th-sort"') && deals.includes('sort-arrows') && read('js/pages/crm-kit.js').includes('class="th-sort"') && read('js/pages/crm-kit.js').includes('sort-arrows'), 'the list arrows use the Deals header markup');

const bag = mem();
const demo = createMockAdapter({ storage: bag, sessionStorage: mem() });
await demo.signInDev('u-admin');
await demo.saveUserUiPrefs('leads', { order: ['name'], pageSize: 30 });
const raw = JSON.parse(bag.getItem(STORAGE_KEY));
const stored = raw.userUiPrefs.find((r) => r.module === 'leads');
stored.prefs.sort = 'company:desc';
stored.prefs.sortField = 'county';
stored.prefs.sortDir = 'asc';
bag.setItem(STORAGE_KEY, JSON.stringify(raw));
const reloaded = createMockAdapter({ storage: bag, sessionStorage: mem() });
await reloaded.signInDev('u-admin');
const got = await reloaded.getUserUiPrefs('leads');
ok(got.prefs.sort === 'company:desc' && got.prefs.sortField === 'county' && got.prefs.sortDir === 'asc' && got.prefs.order.join() === 'name' && got.prefs.pageSize === 30, 'a sort already stored on the login is returned with the columns and page size');
const kept = await reloaded.saveUserUiPrefs('leads', { order: ['email', 'name'] });
ok(kept.prefs.sort === 'company:desc' && kept.prefs.order.join() === 'email,name' && (await reloaded.getUserUiPrefs('leads')).prefs.pageSize === 30, 'saving columns keeps the stored sort and the page size');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) { if (name !== 'vendor' && name !== 'node_modules') walk(full, out); else if (name === 'vendor' && existsSync(path.join(full, 'cla-calculator'))) walk(path.join(full, 'cla-calculator'), out); }   // CLA's own vendored calculator imports its rate snapshot with a stamp; third-party vendor code stays skipped
    else if (/\.(js|html)$/.test(name)) out.push(full);
  }
  return out;
}
const files = walk(path.join(root, 'js')).concat(readdirSync(root).filter((n) => n.endsWith('.html')).map((n) => path.join(root, n)));
const specRe = /(['"])([^'"\s]+?)\?v=(\d+)\1/g;
const hits = new Map();
for (const file of files) {
  const rel = path.relative(root, file);
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(specRe)) {
    if (!m[2].includes('/')) continue;
    const target = path.normalize(path.join(path.dirname(rel), m[2])).replace(/\\/g, '/');
    if (!hits.has(target)) hits.set(target, []);
    hits.get(target).push({ from: rel, stamp: m[3] });
  }
}
const changed = new Set(execFileSync('git', ['diff', '--name-only', 'origin/main'], { cwd: root, encoding: 'utf8' }).split('\n').filter((f) => f.startsWith('js/') || f === 'index.html'));
const closure = new Set([...changed].filter((f) => /\.(js|html)$/.test(f)));
let grew = true;
while (grew) {
  grew = false;
  for (const [target, list] of hits) {
    if (!closure.has(target)) continue;
    for (const h of list) if (!closure.has(h.from)) { closure.add(h.from); grew = true; }
  }
}
const allowed = new Set(['202612080520', '202612080470', '202612080460', '202612080450', '202612080440', '202612080430', '202612080420', '202612080410', '202612080340', '202612080320', '202612080310', '202612080220', '202612080210', '202612080000', '202612072400', '202612072330', '202612072300', '202612072230', '202612072200', '202612072100', '202612072000', '202612041900', '202612041830', '202612041800', '202612041730', '202612041700', '202612041600', '202612041525', '202612041515', '202612041430', '202612041400', '202612041300', '202612041200', '202612041100', '202612040500', '202612040400', '202612040300', '202612040200', '202612040100', '202612032300', '202612032200', '202612032000', '202612031900', '202612031400', '202612031300', '202612030900', '202612030400', '202612022700', '202612022600', '202612022500', '202612022340', '202612022310', '202612022300', '202612022110', '202612022100', '202612022000', '202612021630', '202612021610', '202612021500', '202612021400', '202612021300', '202612021200']);
const issues = [];

const dual = [];
const missing = [];
for (const target of closure) {
  if (target === 'index.html') continue;
  const list = hits.get(target) || [];
  const stamps = [...new Set(list.map((h) => h.stamp))];
  if (!list.length && !files.some((f) => path.relative(root, f) !== target && readFileSync(f, 'utf8').includes(path.basename(target)))) continue;
  if (!list.length) missing.push(target);
  if (stamps.length !== 1 || !allowed.has(stamps[0])) issues.push(target + ' ' + (stamps.join(',') || 'none'));
  if (stamps.length > 1) dual.push(target + ' ' + stamps.join(','));
}
ok(issues.length === 0, 'cache stamps agree' + (issues.length ? ': ' + issues.join('; ') : ''));
ok(dual.length === 0, 'dual-stamp scan ' + dual.length + (dual.length ? ': ' + dual.join('; ') : ''));
ok(missing.length === 0, 'recursive import check missing ' + missing.length + (missing.length ? ': ' + missing.join('; ') : ''));
console.log('cache-stamp issues', issues.length);
console.log('dual-stamp', dual.length);
console.log('recursive-import missing', missing.length);

console.log(fail ? fail + ' failed' : 'crm sort arrows passed');
if (fail) process.exit(1);
