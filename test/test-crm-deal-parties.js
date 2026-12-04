/* JN-CRM-DEAL-PARTIES-1. A CRM deal's people table shows Phone and Company from getCrmDeal.
 * Fake data only. No network and no hosted database. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { crmSupabase } from '../js/data/supabase-crm.js';
import { fmtPhone } from '../js/data/constants.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body><div id="app"></div></body></html>');
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear() { m.clear(); }, key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
window.localStorage = mem(); window.sessionStorage = mem();
globalThis.window = window; globalThis.document = document;
globalThis.localStorage = window.localStorage; globalThis.sessionStorage = window.sessionStorage;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
let hash = '#/crm/deals/deal-1';
const location = { get hash() { return hash; }, set hash(v) { hash = String(v); }, search: '', pathname: '/', href: 'http://localhost/' };
window.location = location; globalThis.location = location;
window.history = { replaceState() {} };
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const NativeForm = globalThis.FormData;
globalThis.FormData = class extends NativeForm {
  constructor(form) {
    super();
    if (form && form.querySelectorAll) form.querySelectorAll('[name]').forEach((el) => { if (!el.disabled) this.append(el.name, el.value || ''); });
  }
};

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const okFn = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
const camel = (o) => (Array.isArray(o) ? o.map(camel) : o && typeof o === 'object'
  ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), camel(v)])) : o);

const DEAL = '81c35d28-8563-4801-b46e-79aa9313dc9b';
const dealRow = { id: DEAL, name: 'MD-26-97215 1 Main St', fileNumber: 'MD-26-97215', propertyAddress: '1 Main St', amount: 250000, loanAmount: null, stage: 'Active', status: 'Open', closingDate: '2026-12-01', openDate: '2026-11-01', ownerName: 'Sam Sales', salesReps: 'Sam Sales', transactionType: 'Purchase', clientName: 'Ada Buyer', contactName: 'Riley Agent' };
const contacts = [
  { role: 'Buyer Agent', first_name: 'Bianca', last_name: 'Buyer-Agent', email: 'bianca@example.test', phone: '3015550105', company: 'Harbor Realty (fake)', contact_id: 'c-bagent', contact_hidden: false },
  { role: 'Client-Buyer', first_name: 'Ben', last_name: 'Buyer', email: 'ben@example.test', phone: null, company: null, contact_id: 'c-buyer', contact_hidden: false },
  { role: 'Lender', first_name: 'Linda', last_name: 'Lender', email: 'linda@example.test', phone: '', company: 'Bay & Co <script>', contact_id: 'c-lender', contact_hidden: false },
  { role: 'Listing Agent', first_name: 'Hidden', last_name: 'Side', email: 'secret@example.test', phone: '4105550199', company: 'Secret Co', contact_id: 'c-hid', contact_hidden: true },
  { role: 'HOA', first_name: 'Gone', last_name: 'Person', email: 'gone@example.test', phone: '3015550100', company: 'Gone Co', contact_id: 'c-gone', removed: true },
];

function client(store) {
  const calls = [];
  const from = (table) => {
    const q = { table, filters: [] };
    const run = () => {
      calls.push({ op: 'from', table });
      const data = store({ op: 'from', table });
      const error = data && data.__error ? { message: data.__error } : null;
      return Promise.resolve({ data: error ? null : data, error });
    };
    const api = { select() { return api; }, eq() { return api; }, order() { return api; }, then(res, rej) { return run().then(res, rej); } };
    return api;
  };
  const sb = { from, calls, rpc: async (name, args) => { calls.push({ op: 'rpc', name, args }); const data = store({ op: 'rpc', name, args }); const error = data && data.__error ? { message: data.__error } : null; return { data: error ? null : data, error }; } };
  return { sb, calls };
}

function hosted(extra = {}) {
  const { sb, calls } = client((q) => {
    if (q.op === 'rpc' && q.name === 'crm_deal_one') return q.args && q.args.p_id === DEAL ? dealRow : null;
    if (q.op === 'rpc' && q.name === 'crm_deal_order_field') return { id: q.args.p_id, state: 'MD', lenderName: '', loanOfficerName: '', buyerAgentTcName: '', listingAgentTcName: '', processorName: '' };
    if (q.op === 'rpc' && q.name === 'deal_contacts') return extra.contactsError ? { __error: 'deal_contacts refused' } : contacts;
    return [];
  });
  const me = async () => ({ id: 'u-sales', role: 'Sales Person', isAdmin: false, email: 'sam@example.test', firstName: 'Sam', lastName: 'Sales' });
  const api = crmSupabase({ sb, ok: okFn, camel, me, flags: { crm: true } });
  return { api, calls };
}

const { dealsPage } = await import('../js/pages/crm-deals.js');

function peopleTable(html) {
  const host = document.createElement('div');
  host.innerHTML = html;
  const table = host.querySelector('[data-deal-people] table');
  const headers = [...table.querySelectorAll('thead th')].map((th) => th.textContent);
  const rows = [...table.querySelectorAll('tbody tr')].map((tr) => {
    const cells = [...tr.querySelectorAll('td')];
    return { role: cells[0].textContent, name: cells[1].textContent, email: cells[2].textContent, phone: cells[3].textContent, phoneHtml: cells[3].innerHTML, company: cells[4].textContent, companyHtml: cells[4].innerHTML };
  });
  return { headers, rows };
}
const blankCell = (text, html) => text === '' && !/null|undefined/.test(html);

const { api, calls } = hosted();
const before = calls.length;
const opened = await api.getCrmDeal(DEAL);
const contactReads = calls.filter((c) => c.op === 'rpc' && c.name === 'deal_contacts');
const contactTables = calls.filter((c) => c.op === 'from' && c.table === 'contacts');
ok(contactReads.length === 1 && contactReads[0].args.p_deal === DEAL && contactTables.length === 0 && calls.length > before, 'phone and company come from the one deal_contacts read');
const bianca = opened.people.find((p) => p.name === 'Bianca Buyer-Agent');
const ben = opened.people.find((p) => p.name === 'Ben Buyer');
const linda = opened.people.find((p) => p.name === 'Linda Lender');
const hidden = opened.people.find((p) => p.name === 'Hidden Side');
ok(opened.people.length === 4 && !opened.people.some((p) => p.name === 'Gone Person'), 'a removed person is left off the deal');
ok(bianca && bianca.phone === '3015550105' && bianca.company === 'Harbor Realty (fake)' && bianca.email === 'bianca@example.test', 'the hosted deal keeps the phone and company deal_contacts returned');
ok(ben && ben.phone === '' && ben.company === '' && linda && linda.phone === '' && linda.company === 'Bay & Co <script>', 'a missing phone or company is an empty string');
ok(hidden && hidden.phone === '' && hidden.email === '' && hidden.company === 'Secret Co', 'a hidden contact keeps the company and leaves the phone blank');

const me = await api.crmMe();
const view = await dealsPage({ api, me, params: { id: DEAL }, refresh() {} });
const shown = peopleTable(toText(view.body));
ok(shown.headers.join('|') === 'Role|Name|Email|Phone|Company', 'the people table adds Phone and Company after Email');
const shownBianca = shown.rows.find((r) => r.name === 'Bianca Buyer-Agent');
const shownBen = shown.rows.find((r) => r.name === 'Ben Buyer');
const shownLinda = shown.rows.find((r) => r.name === 'Linda Lender');
ok(shownBianca && shownBianca.phone === '301-555-0105' && shownBianca.phone === fmtPhone(bianca.phone) && shownBianca.company === 'Harbor Realty (fake)', 'the phone is shown the way the CRM formats a phone, and the company matches the deal');
ok(shownBen && blankCell(shownBen.phone, shownBen.phoneHtml) && blankCell(shownBen.company, shownBen.companyHtml), 'a blank phone and company render as empty cells');
ok(shownLinda && blankCell(shownLinda.phone, shownLinda.phoneHtml) && shownLinda.company === 'Bay & Co <script>' && shownLinda.companyHtml.includes('Bay &amp; Co &lt;script&gt;') && !shownLinda.companyHtml.includes('<script>'), 'company text is escaped the same way as the other cells');
ok(calls.filter((c) => c.op === 'rpc' && c.name === 'deal_contacts').length === 2, 'opening the page does not read contacts again for each person');

const refused = hosted({ contactsError: true });
const stood = await refused.api.getCrmDeal(DEAL);
ok(stood.people.length === 2 && stood.people.every((p) => p.phone === '' && p.company === ''), 'when contacts cannot be read, the stand-in rows leave phone and company blank');
const stoodView = await dealsPage({ api: refused.api, me, params: { id: DEAL }, refresh() {} });
const stoodRows = peopleTable(toText(stoodView.body)).rows;
ok(stoodRows.length === 2 && stoodRows.every((r) => blankCell(r.phone, r.phoneHtml) && blankCell(r.company, r.companyHtml)), 'those stand-in rows render empty phone and company cells');

const mock = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { crm: true } });
const users = await mock.listDevUsers();
const admin = users.find((u) => u.role === 'Super admin') || users.find((u) => u.isAdmin);
await mock.signInDev(admin.id);
const blankId = (await mock.createCrmContact({ firstName: 'No', lastName: 'Phone', email: 'no.phone.parties@example.test', phone: '', company: '', roleInCompany: 'Realtor', relationshipStatus: 'Prospecting', state: 'MD', contactType: 'realtor' })).id;
const markedId = (await mock.createCrmContact({ firstName: 'Pat', lastName: 'Parties', email: 'pat.parties@example.test', phone: '2025550199', company: 'Bay & Co <script>', roleInCompany: 'Realtor', relationshipStatus: 'Prospecting', state: 'MD', contactType: 'realtor' })).id;
await mock.addParticipant('deal-1', blankId, 'Abstractor');
await mock.addParticipant('deal-1', markedId, 'Other');
const detail = await mock.getCrmDeal('deal-1');
const seededBen = detail.people.find((p) => p.role === 'Client-Buyer' && p.name === 'Ben Buyer');
const seededLinda = detail.people.find((p) => p.role === 'Lender' && p.name === 'Linda Lender');
const madeBlank = detail.people.find((p) => p.name === 'No Phone');
const madePat = detail.people.find((p) => p.name === 'Pat Parties');
ok(seededBen && seededBen.phone === '301-555-0107' && seededBen.company === '', 'the demo deal carries Ben\'s phone and leaves his company blank');
ok(seededLinda && seededLinda.phone === '410-555-0111' && seededLinda.company === 'Example Home Loans (fake)', 'the demo deal carries Linda\'s phone and company');
ok(madeBlank && madeBlank.phone === '' && madeBlank.company === '' && madePat && madePat.phone === '202-555-0199' && madePat.company === 'Bay & Co <script>', 'a demo contact with no phone or company stays blank, and a typed phone is kept');
const mockMe = await mock.crmMe();
hash = '#/crm/deals/deal-1';
const mockView = await dealsPage({ api: mock, me: mockMe, params: { id: 'deal-1' }, refresh() {} });
const mockRows = peopleTable(toText(mockView.body));
ok(mockRows.headers.join('|') === 'Role|Name|Email|Phone|Company', 'the demo people table has the same Phone and Company columns');
const mockBen = mockRows.rows.find((r) => r.role === 'Client-Buyer' && r.name === 'Ben Buyer');
const mockLinda = mockRows.rows.find((r) => r.role === 'Lender' && r.name === 'Linda Lender');
const mockBlank = mockRows.rows.find((r) => r.name === 'No Phone');
const mockPat = mockRows.rows.find((r) => r.name === 'Pat Parties');
ok(mockBen && mockBen.phone === fmtPhone(seededBen.phone) && blankCell(mockBen.company, mockBen.companyHtml), 'the demo page shows Ben\'s phone and an empty company');
ok(mockLinda && mockLinda.phone === fmtPhone(seededLinda.phone) && mockLinda.company === seededLinda.company, 'the demo page shows Linda\'s phone and company from the deal');
ok(mockBlank && blankCell(mockBlank.phone, mockBlank.phoneHtml) && blankCell(mockBlank.company, mockBlank.companyHtml), 'a demo person with no phone or company renders empty cells');
ok(mockPat && mockPat.phone === '202-555-0199' && mockPat.phone === fmtPhone(madePat.phone) && mockPat.company === 'Bay & Co <script>' && mockPat.companyHtml.includes('&amp;') && mockPat.companyHtml.includes('&lt;script&gt;') && !mockPat.companyHtml.includes('<script>'), 'the demo page formats the phone and escapes the company');

console.log(fail ? fail + ' failed' : 'crm deal parties passed');
if (fail) process.exit(1);
