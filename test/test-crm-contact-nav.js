/* CRM-CONTACT-LIST-TIMEOUT. Fake records only. No network.
 * The client page shows prev/next from getCrmContactNav and does not load the full client list.
 * If that call is missing or fails, the client still opens and the arrows are left off.
 * This fails on main, where the page waits for listCrmContacts. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };

const crmSrc = read('js/pages/crm.js');
const pageSrc = crmSrc.slice(crmSrc.indexOf('async function contactPage'), crmSrc.indexOf('async function accountsList'));
const leadSrc = crmSrc.slice(crmSrc.indexOf('async function leadPage'), crmSrc.indexOf('async function contactsList'));
ok(pageSrc.includes('contactNav(api, c.id)') && !pageSrc.includes('listCrmContacts') && crmSrc.includes("typeof api.getCrmContactNav !== 'function'"), 'the client page asks for neighbours and does not load the full client list');
ok(leadSrc.includes('recNav(api.listCrmLeads()'), 'a lead still uses the lead list for its arrows');
ok(read('js/data/supabase-crm.js').includes("rpc('crm_contact_nav', { p_id: id })") && read('js/data/mock-part-crm.js').includes('async getCrmContactNav(id)'), 'both back ends have getCrmContactNav');

const { window, document } = parseHTML('<!doctype html><html><body><div id="app"></div></body></html>');
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.Element.prototype.scrollIntoView = function () {};
const local = mem(); const session = mem();
window.localStorage = local; window.sessionStorage = session;
globalThis.window = window; globalThis.document = document;
globalThis.localStorage = local; globalThis.sessionStorage = session;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
window.location = { hash: '#/crm/contacts/contact-rich', search: '', pathname: '/', href: 'http://localhost/' };
globalThis.location = window.location;
window.history = { replaceState() {} };

const { toText } = await import('../js/ui.js');
const { render } = await import('../js/pages/crm.js');

const me = { id: 'u-admin', role: 'Admin', isAdmin: true, canEdit: true, canConfigure: true, name: 'Ada Admin' };
const cfg = { customFields: [], picklists: {} };
const contact = {
  id: 'contact-rich', name: 'Casey Sample', ownerName: 'Ada Admin', email: 'casey.sample@example.test', phone: '',
  company: 'Harbor Realty (fake)', contactType: 'other', links: {}, archived: false, salesReps: [], tags: [],
  orders: [], totals: { orders: 0, open: 0, closed: 0, cancelled: 0, volume: 0 }, opportunities: [],
  hasLogin: false, lastContactedOn: '', activities: [], invitedMeetings: [], attachments: [],
};
const calls = [];
function wrap(name, fn) { return async (...args) => { calls.push(name); return fn(...args); }; }
function apiWith(nav) {
  calls.length = 0;
  const api = {
    crmMe: wrap('crmMe', async () => me),
    listCrmOwners: wrap('listCrmOwners', async () => []),
    listCrmAssignees: wrap('listCrmAssignees', async () => []),
    getCrmSettings: wrap('getCrmSettings', async () => cfg),
    listCrmAccounts: wrap('listCrmAccounts', async () => []),
    listCrmContacts: wrap('listCrmContacts', async () => { throw new Error('the full client list was loaded'); }),
    listCrmEmails: wrap('listCrmEmails', async () => []),
    noteCrmRecent: wrap('noteCrmRecent', async () => ({ ok: true })),
    getCrmContact: wrap('getCrmContact', async () => contact),
  };
  if (nav !== undefined) api.getCrmContactNav = wrap('getCrmContactNav', nav);
  return api;
}
async function open(api) {
  const view = await render({ api, me, params: { section: 'contacts', id: contact.id }, refresh() {}, go() {} });
  const host = document.getElementById('app');
  host.innerHTML = toText(view.body);
  if (view.mount) view.mount(host);
  return host;
}

const withNav = await open(apiWith(async () => ({ pos: 2, total: 3, prev: { id: 'contact-a', name: 'Ada Buyer' }, next: { id: 'contact-c', name: 'Cora Client' } })));
ok(withNav.querySelector('[data-contact="contact-rich"]') && withNav.textContent.includes('Casey Sample'), 'the client page opens');
ok(!withNav.querySelector('[data-crm-unavailable]') && !withNav.textContent.includes('Not available'), 'a successful neighbour read does not show Not available');
const prev = withNav.querySelector('[data-rec-prev]');
const next = withNav.querySelector('[data-rec-next]');
ok(prev && prev.getAttribute('href') === '#/crm/contacts/contact-a' && prev.getAttribute('title') === 'Previous: Ada Buyer', 'previous goes to the prior client');
ok(next && next.getAttribute('href') === '#/crm/contacts/contact-c' && next.getAttribute('title') === 'Next: Cora Client', 'next goes to the following client');
ok(withNav.querySelector('[data-rec-nav]').textContent.includes('2 of 3'), 'the page shows this client\'s place in the list');
ok(calls.includes('getCrmContactNav') && !calls.includes('listCrmContacts'), 'opening the client calls the neighbour read and not the full list (' + calls.join(', ') + ')');

const missing = await open(apiWith(undefined));
ok(missing.querySelector('[data-contact="contact-rich"]') && !missing.querySelector('[data-crm-unavailable]') && !missing.querySelector('[data-rec-nav]'), 'with no neighbour read the client still opens and the arrows are off');
ok(!calls.includes('listCrmContacts') && !calls.includes('getCrmContactNav'), 'a missing neighbour read does not fall back to the full list');

const broken = await open(apiWith(async () => { throw new Error('The neighbour list is not available yet.'); }));
ok(broken.querySelector('[data-contact="contact-rich"]') && broken.textContent.includes('Casey Sample') && !broken.querySelector('[data-crm-unavailable]') && !broken.textContent.includes('Not available') && !broken.querySelector('[data-rec-nav]'), 'a failed neighbour read still shows the client');
ok(calls.includes('getCrmContactNav') && !calls.includes('listCrmContacts'), 'a failed neighbour read does not load the full list');

console.log(fail ? fail + ' failed' : 'crm contact nav passed');
if (fail) process.exit(1);
