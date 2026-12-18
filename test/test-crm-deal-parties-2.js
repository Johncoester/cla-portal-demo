/* JN-CRM-DEAL-PARTIES-2. An agent's page in CRM Clients shows that client's company.
 * A linked CRM company is a link. A typed company is plain text. A blank stays blank.
 * Fake data only. No network and no hosted database. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { ensureSettings } from '../js/data/crm-config.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body><div id="app"></div><div id="toasts"></div></body></html>');
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear() { m.clear(); }, key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
window.localStorage = mem(); window.sessionStorage = mem();
globalThis.window = window; globalThis.document = document;
globalThis.localStorage = window.localStorage; globalThis.sessionStorage = window.sessionStorage;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
globalThis.Event = window.Event;
let hash = '#/crm/contacts';
const location = { get hash() { return hash; }, set hash(v) { hash = String(v); }, search: '', pathname: '/', href: 'http://localhost/' };
window.location = location; globalThis.location = location;
window.history = { replaceState() {} };
const NativeForm = globalThis.FormData;
globalThis.FormData = class extends NativeForm {
  constructor(form) {
    super();
    if (form && form.querySelectorAll) form.querySelectorAll('[name]').forEach((el) => { if (!el.disabled) this.append(el.name, el.value || ''); });
  }
};

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const me = { id: 'u-admin', role: 'Admin', isAdmin: true, canEdit: true, canConfigure: true, name: 'King John Admin', email: 'admin@example.test' };
const cfg = ensureSettings({});
const calls = [];
const note = (name) => { calls.push(name); };

const marcus = {
  id: 'c-marcus', name: 'Marcus Bennett', firstName: 'Marcus', lastName: 'Bennett', email: 'marcus@example.test', phone: '410-555-0512',
  contactType: 'realtor', accountId: 'acc-charm', accountName: '', company: 'Charm City Premier Realty', companyName: null,
  ownerName: 'Sam Sales', ownerId: 'u-sp', archived: false, orders: 1, volume: 0, tags: [], relationshipStatus: 'Active', roleInCompany: 'Realtor',
};
const priya = {
  id: 'c-priya', name: 'Priya Nair', firstName: 'Priya', lastName: 'Nair', email: 'priya@example.test', phone: '443-555-0634',
  contactType: 'realtor', accountId: null, accountName: null, company: null, companyName: 'Howard County Homes & Estates',
  ownerName: 'Sam Sales', ownerId: 'u-sp', archived: false, orders: 1, volume: 0, tags: [], relationshipStatus: 'Active', roleInCompany: 'Realtor',
};
const cameron = {
  id: 'c-cameron', name: 'Cameron Brooks', firstName: 'Cameron', lastName: 'Brooks', email: 'cameron@example.test', phone: '410-555-0100',
  contactType: 'buyer_seller', accountId: null, accountName: null, company: null, companyName: 'null',
  ownerName: '', ownerId: '', archived: false, orders: 1, volume: 0, tags: [], relationshipStatus: '', roleInCompany: '',
};
const linda = {
  id: 'c-linda', name: 'Linda Lender', firstName: 'Linda', lastName: 'Lender', email: 'linda@example.test', phone: '',
  contactType: 'lender', accountId: 'acc-harbor', accountName: 'Harbor Realty (fake)', company: 'Old Typed <script>', companyName: 'Old Typed <script>',
  ownerName: 'Sam Sales', ownerId: 'u-sp', archived: false, orders: 0, volume: 0, tags: [], relationshipStatus: 'Active', roleInCompany: 'Lender',
};
const rows = [marcus, priya, cameron, linda];

function detailOf(row) {
  return {
    ...row, hasLogin: false, salesReps: [], lastContactedOn: null, fromLeadId: null, links: {}, description: '',
    orders: [], totals: { orders: 0, open: 0, closed: 0, cancelled: 0, volume: 0 }, opportunities: [],
    activities: [], invitedMeetings: [], attachments: [], noteFiles: [], tags: row.tags || [],
  };
}

const api = {
  crmMe: async () => { note('crmMe'); return me; },
  listCrmOwners: async () => { note('owners'); return [{ id: 'u-sp', name: 'Sam Sales' }]; },
  listCrmAssignees: async () => { note('assignees'); return []; },
  getCrmSettings: async () => { note('settings'); return cfg; },
  listCrmViews: async () => { note('views'); return []; },
  listCrmSavedFilters: async () => [],
  listCrmContacts: async () => { note('listCrmContacts'); return rows; },
  listCrmEmails: async () => { note('emails'); return []; },
  getCrmContact: async (id) => { note('getCrmContact'); const row = rows.find((r) => r.id === id); if (!row) throw new Error('Client not found.'); return detailOf(row); },
  listAgentTcs: async () => { note('listAgentTcs'); return []; },
  noteCrmRecent() { note('recent'); },
};

const { render } = await import('../js/pages/crm.js');

function companyCell(host, id) {
  const tr = host.querySelector(`tr[data-row="${id}"]`);
  const td = tr && tr.querySelector('td[data-col="companyName"]');
  return td;
}
const badWords = (html, text) => !/\bnull\b|\bundefined\b/.test(text) && !/<script/i.test(html);

async function show(params) {
  const view = await render({ api, params, refresh() {}, go() {} });
  const host = document.getElementById('app');
  host.innerHTML = toText(view.body);
  host.querySelectorAll('form').forEach((f) => { f.querySelectorAll('[name]').forEach((el) => { f[el.name] = el; }); });
  if (view.mount) view.mount(host);
  return { view, host };
}

const before = calls.slice();
const list = await show({ section: 'contacts' });
const listCalls = calls.slice(before.length);
ok(!listCalls.includes('crm_account_list') && listCalls.filter((n) => n === 'listCrmContacts').length === 1, 'the Clients list reads the client rows once and does not look up a company per row');
const headers = [...list.host.querySelectorAll('#crm-t-contacts thead th')].map((th) => th.textContent.replace(/\s+/g, ' ').trim());
ok(headers.some((h) => h.startsWith('Company Name')), 'Clients still has a Company Name column (' + headers.slice(0, 4).join(', ') + ')');

const marcusCell = companyCell(list.host, 'c-marcus');
const priyaCell = companyCell(list.host, 'c-priya');
const cameronCell = companyCell(list.host, 'c-cameron');
const lindaCell = companyCell(list.host, 'c-linda');
const marcusLink = marcusCell && marcusCell.querySelector('a[data-client-company]');
ok(marcusLink && marcusLink.getAttribute('href') === '#/crm/accounts/acc-charm' && marcusLink.textContent === 'Charm City Premier Realty', 'a linked agent shows the typed company as a link when the company record name did not come back');
ok(priyaCell && !priyaCell.querySelector('a') && priyaCell.textContent === 'Howard County Homes & Estates', 'a typed company with no company record shows as plain text');
ok(cameronCell && cameronCell.textContent === '' && badWords(cameronCell.innerHTML, cameronCell.textContent), 'a blank company is an empty cell');
ok(lindaLinkText(lindaCell) === 'Harbor Realty (fake)' && lindaCell.querySelector('a').getAttribute('href') === '#/crm/accounts/acc-harbor' && badWords(lindaCell.innerHTML, lindaCell.textContent) && lindaCell.innerHTML.includes('Harbor Realty (fake)') && !lindaCell.innerHTML.includes('<script>'), 'the linked company name wins over a different typed name, and the text is escaped');

function lindaLinkText(cell) { const a = cell && cell.querySelector('a'); return a ? a.textContent : ''; }

const sortBtn = list.host.querySelector('th[data-col="companyName"] button');
ok(!!sortBtn, 'Company Name can be sorted from the column heading');
if (sortBtn) sortBtn.click();
const order = [...list.host.querySelectorAll('#crm-t-contacts tbody tr[data-row]')].map((tr) => tr.getAttribute('data-row'));
ok(order.join(',') === 'c-marcus,c-linda,c-priya,c-cameron', 'sorting by company uses the name on screen and leaves the blank last (' + order.join(',') + ')');

async function companyOn(id) {
  const page = await render({ api, params: { section: 'contacts', id }, refresh() {}, go() {} });
  const host = document.createElement('div');
  host.innerHTML = toText(page.body);
  const dd = host.querySelector('[data-person-view] [data-f="company"]');
  return { text: dd ? dd.textContent : '', html: dd ? dd.innerHTML : '', link: dd && dd.querySelector('a') };
}
const marcusPage = await companyOn('c-marcus');
const priyaPage = await companyOn('c-priya');
const cameronPage = await companyOn('c-cameron');
const lindaPage = await companyOn('c-linda');
ok(marcusPage.link && marcusPage.link.getAttribute('href') === '#/crm/accounts/acc-charm' && marcusPage.text === 'Charm City Premier Realty', 'Marcus\'s client page links his company');
ok(!priyaPage.link && priyaPage.text === 'Howard County Homes & Estates' && badWords(priyaPage.html, priyaPage.text), 'Priya\'s client page shows the typed company and no link');
ok(!cameronPage.link && cameronPage.text === '—' && badWords(cameronPage.html, cameronPage.text), 'Cameron\'s client page leaves a blank company as a dash');
ok(lindaPage.link && lindaPage.text === 'Harbor Realty (fake)' && !lindaPage.html.includes('<script>') && lindaPage.html.includes('&lt;script&gt;') === false, 'the client page shows the linked company, not the old typed text');

const mock = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { crm: true } });
await mock.signInDev('u-admin');
const demo = await render({ api: mock, params: { section: 'contacts' }, refresh() {}, go() {} });
const demoHost = document.getElementById('app');
demoHost.innerHTML = toText(demo.body);
demoHost.querySelectorAll('form').forEach((f) => { f.querySelectorAll('[name]').forEach((el) => { f[el.name] = el; }); });
if (demo.mount) demo.mount(demoHost);
const bianca = companyCell(demoHost, 'c-bagent');
const biancaLink = bianca && bianca.querySelector('a[data-client-company]');
ok(biancaLink && biancaLink.getAttribute('href') === '#/crm/accounts/acc-harbor' && biancaLink.textContent === 'Harbor Realty (fake)', 'the demo agent Bianca shows Harbor Realty as a company link');
const ben = companyCell(demoHost, 'c-buyer');
ok(ben && ben.textContent === '' && badWords(ben.innerHTML, ben.textContent), 'the demo buyer Ben has a blank company');

const typed = await mock.createCrmContact({ firstName: 'Riley', lastName: 'Typed', email: 'riley.typed.parties@example.test', phone: '301-555-0199', company: 'Bay & Co <script>', roleInCompany: 'Realtor', relationshipStatus: 'Prospecting', state: 'MD', contactType: 'realtor' });
hash = '#/crm/contacts/' + typed.id;
const typedPage = await render({ api: mock, params: { section: 'contacts', id: typed.id }, refresh() {}, go() {} });
const typedHost = document.createElement('div');
typedHost.innerHTML = toText(typedPage.body);
const typedCo = typedHost.querySelector('[data-f="company"]');
ok(typedCo && !typedCo.querySelector('a') && typedCo.textContent === 'Bay & Co <script>' && typedCo.innerHTML.includes('&amp;') && typedCo.innerHTML.includes('&lt;script&gt;') && !typedCo.innerHTML.includes('<script>'), 'a typed company on the client page is escaped and is not a link');

console.log(fail ? fail + ' failed' : 'crm deal parties 2 passed');
if (fail) process.exit(1);
