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
const allowed = new Set(['202612291510', '202612291500', '202612290760', '202612290750', '202612290740', '202612290730', '202612290720', '202612290710', '202612290700', '202612222000', '202612181215', '202612181210', '202612181200', '202612180705', '202612180605', '202612222000', '202612180215', '202612172345', '202612172135', '202612171715', '202612171610', '202612171340', '202612171215', '202612171115', '202612161610', '202612161500', '202612161230', '202612101700', '202612161030', '202612152330', '202612152200', '202612152130', '202612152100', '202612152030', '202612151900', '202612151830', '202612151640', '202612151600', '202612151530', '202612151500', '202612151430', '202612151400', '202612151330', '202612151300', '202612151200', '202612151140', '202612151120', '202612151040', '202612150910', '202612150810', '202612150710', '202612141900', '202612141500', '202612121630', '202612121610', '202612121550', '202612121540', '202612121530', '202612121510', '202612121400', '202612121300', '202612111500', '202612111400', '202612111300', '202612111200', '202612110800', '202612110600', '202612110500', '202612110400', '202612110300', '202612110200', '202612102300', '202612101830', '202612091250', '202612091240', '202612091210', '202612091200', '202612080860', '202612080850', '202612080830', '202612080830', '202612080820', '202612080820', '202612080810', '202612080810', '202612080800', '202612080800', '202612080790', '202612080780', '202612080770', '202612080760', '202612080740', '202612080720', '202612080710', '202612080690', '202612080700', '202612080680', '202612080570', '202612080750', '202612080670', '202612080660', '202612080650', '202612080620', '202612080610', '202612080600', '202612080580', '202612080560', '202612080550', '202612080540', '202612080510', '202612080490', '202612080480', '202612080470', '202612080460', '202612080450', '202612080440', '202612080430', '202612080420', '202612080410', '202612080340', '202612080320', '202612080310', '202612080220', '202612080210', '202612080000', '202612072400', '202612072330', '202612072300', '202612072230', '202612072200', '202612072100', '202612072000', '202612041900', '202612041830', '202612041800', '202612041730', '202612041700', '202612041600', '202612041525', '202612041515', '202612041430', '202612041400', '202612041300', '202612041200', '202612041100', '202612040500', '202612040400', '202612040300', '202612040200', '202612040100', '202612032300', '202612032200', '202612032000', '202612031900', '202612031400', '202612031300', '202612030900', '202612030400', '202612022700', '202612022600', '202612022500', '202612022340', '202612022310', '202612022300', '202612022110', '202612022100', '202612022000', '202612021630', '202612021610', '202612021500', '202612021400', '202612021300', '202612021200', '202611315800', '202611315700', '202611315600', '202611315500', '202611315400', '202611315300', '202611315200', '202611315100', '202611314900', '202611314800', '202611314750', '202611314700', '202611314650', '202611314640', '202611314630', '202611314620', '202611314610', '202611314600', '202611314590', '202611314580', '202611314570', '202611314560', '202611314550', '202611314530', '202611314520', '202611314510', '202611314500', '202611314000', '202611313900', '202611313800', '202611313600', '202611313300', '202611313100', '202611312900', '202611312800', '202611312700', '202611312500', '202611312400', '202611312200', '202611312100', '202611312000', '202611311400', '202611311300', '202611311100', '202611311000', '202611310900', '202611310800', '202611310700', '202611310600', '202611310500', '202611310300', '202611310200', '202611310100', '202611310000', '202611302300', '202611302200', '202611302100', '202611302000', '202611301900', '202611301800', '202611301700', '202611301600', '202611301500', '202611301400', '202611301300', '202611301200', '202611301100', '202611301000', '202611300900', '202611300700', '202611300600', '202611300545', '202611300430', '202611291700', '202611291600', '202611291500', '202611291400', '202611290900', '202611290800', '202611290700', '202611290610', '202611290600', '202611290310', '202611290300', '202611290200', '202611289980', '202611289960', '202611289950', '202611281200', '202611270100', '202611269910', '202611269900', '202611261100', '202611261050', '202611261000', '202611249950', '202611249900', '202611249870', '202611249850', '202611249800', '202611249700', '202611249600', '202611249500', '202611249400', '202611249300', '202611249200', '202611249000', '202611248300', '202611248200', '202611248190', '202611248180', '202611248170', '202611248160', '202611248150', '202611248140', '202611248130', '202611248120', '202611248110', '202611248100', '202611247900', '202611247800', '202611247700', '202611247600', '202611247200', '202611247100', '202611247000', '202611246900', '202611246800', '202611246700', '202611246600', '202611246500', '202611246400', '202611246300', '202611246200', '202611246000', '202611245900', '202611245800', '202611245400', '202611245200', '202611245000', '202611244900', '202611244600', '202611244500', '202611244300', '202611244035', '202611244034', '202611244033', '202611244032', '202611244031', '202611244030', '202611244029', '202611244028', '202611244027', '202611244026', '202611244025', '202611244024', '202611244023', '202611244022', '202611244021', '202611244020', '202611244015', '202611244014', '202611244013', '202611244012', '202611244011', '202611244010', '202611244005', '202611244004', '202611244003', '202611244002', '202611244001', '202611244000', '202611243900', '202611243827', '202611243826', '202611243825', '202611243824', '202611243823', '202611243822', '202611243821', '202611243820', '202611243819', '202611243818', '202611243817', '202611243816', '202611243815', '202611243814', '202611243813', '202611243812', '202611243811', '202611243810', '202611243809', '202611243808', '202611243807', '202611243806', '202611243805', '202611243804', '202611243803', '202611243802', '202611243801', '202611243800', '202611243628', '202611243627', '202611243626', '202611243625', '202611243624', '202611243623', '202611243622', '202611243621', '202611243620', '202611243619', '202611243618', '202611243617', '202611243616', '202611243615', '202611243614', '202611243613', '202611243612', '202611243611', '202611243610', '202611243609', '202611243608', '202611243607', '202611243606', '202611243605', '202611243604', '202611243603', '202611243602', '202611243601', '202611243600', '202611243300', '202611243235', '202611243234', '202611243233', '202611243232', '202611243231', '202611243230', '202611243229', '202611243228', '202611243227', '202611243226', '202611243225', '202611243224', '202611243223', '202611243222', '202611243221', '202611243220', '202611243210', '202611243200', '202611243112', '202611243111', '202611243110', '202611243109', '202611243108', '202611243107', '202611243106', '202611243105', '202611243104', '202611243103', '202611243102', '202611243101', '202611243100', '202611243083', '202611243082', '202611243081', '202611243080', '202611243079', '202611243078', '202611243077', '202611243076', '202611243075', '202611243074', '202611243073', '202611243072', '202611243071', '202611243070', '202611243069', '202611243068', '202611243067', '202611243066', '202611243065', '202611243064', '202611243063', '202611243062', '202611243061', '202611243060', '202611243059', '202611243058', '202611243057', '202611243056', '202611243055', '202611243054', '202611243053', '202611243052', '202611243051', '202611243050', '202611243049', '202611243048', '202611243047', '202611243046', '202611243045', '202611243044', '202611243043', '202611243042', '202611243041', '202611243040', '202611243039', '202611243038', '202611243037', '202611243036', '202611243035', '202611243034', '202611243033', '202611243032', '202611243031', '202611243030', '202611243029', '202611243028', '202611243027', '202611243026', '202611243025', '202611243024', '202611243023', '202611243022', '202611243021', '202611243020', '202611243019', '202611243018', '202611243017', '202611243016', '202611243015', '202611243014', '202611243013', '202611243012', '202611243011', '202611243010', '202611243009', '202611243008', '202611243007', '202611243006', '202611243005', '202611243004', '202611243003', '202611243002', '202611243001', '202611243000', '202611242922', '202611242921', '202611242920', '202611242919', '202611242918', '202611242917', '202611242916', '202611242915', '202611242914', '202611242913', '202611242912', '202611242911', '202611242910', '202611242909', '202611242908', '202611242907', '202611242906', '202611242905', '202611242904', '202611242903', '202611242902', '202611242901', '202611242900', '202611242880', '202611242870', '202611242860', '202611242850', '202611242840', '202611242830', '202611242820', '202611242810', '202611242800', '202611242790', '202611242784', '202611242783', '202611242782', '202611242781', '202611242780', '202611242770', '202611242760', '202611242750', '202611242740', '202611242730', '202611242720', '202611242710', '202611242700', '202611242600', '202611242500', '202611242400', '202611242290', '202611242280', '202611242270', '202611242220', '202611242210', '202611242200', '202611242100', '202611242060', '202611242030', '202611242020', '202611242010', '202611242000', '202611241900', '202611241800', '202611241700', '202611241600', '202611241500', '202611241400', '202611241300', '202611241000', '202611223100', '202611223000', '202611222800', '202611222700', '202611222600', '202611222500', '202611222400', '202611222300', '202611222200', '202611222100', '202611222000', '202611221900', '202611221800', '202611221700', '202611221600', '202611221300', '202611221200', '202611221100', '202611221000', '202611211100', '202611211000', '202611201000', '202611191800', '202611191700', '202611191600', '202611191500', '202611191400', '202611191200', '202611191100', '202611191000', '202611190900', '202611190800', '202611190700', '202611190600', '202611190500', '202611182140', '202611182130', '202611182120', '202611182110', '202611182100', '202611171400', '202611171200', '202611171100', '202611171000', '202611170900', '202611170800', '202611170700', '202611162300', '202611162200', '202611162100', '202611162000', '202611161900', '202611161800', '202611161500', '202611161400', '202611161200', '202611161100', '202611160900', '202611160800', '202611160700', '202611160600', '202611160500', '202611160400', '202611160300', '202611141400', '202611140900']);
const issues = [];

const dual = [];
const missing = [];
for (const target of closure) {
  if (target === 'index.html' || target === 'esign.html') continue;   // the top-level pages: the portal and (ESIGN-SITE-1) the CLA e-sign site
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
