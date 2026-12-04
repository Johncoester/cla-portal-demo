/* CRM-LEAD-OWNER-RESET. The Edit form opened Owner on Unassigned and Company on (none),
 * so saving City wrote those blanks over the record. Fake data only.
 * Run: unshare -rn node --import ./test/register-supabase-fake.mjs test/test-crm-edit-prefill.js */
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

const { render } = await import('../js/pages/crm.js');
const { closeModal } = await import('../js/ui.js');

const SLOAN = '00000000-0000-4000-8d00-000000000004';
const SAM = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const CO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const tick = () => new Promise((r) => setTimeout(r, 0));
async function settle() { for (let i = 0; i < 6; i++) await tick(); }
function submit(form) { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); }

const me = { id: 'u-admin', name: 'Ada Admin', role: 'Super admin', isAdmin: true, canEdit: true, canConfigure: true, email: 'ada@example.test' };
const owners = [{ id: SAM, name: 'Sam Sales', role: 'Sales Person' }];
const company = { id: CO, name: 'Harbor Realty', state: 'MD', city: 'Rockville', kind: 'brokerage', archived: false, ownerId: SAM, ownerName: 'Sam Sales' };
const totals = { orders: 0, open: 0, closed: 0, cancelled: 0, volume: 0 };

const patches = [];
function remember(kind, id, patch) { patches.push({ kind, id, patch }); return { id, ...patch }; }

function shell(over) {
  return {
    crmMe: async () => me,
    listCrmOwners: async () => owners,
    listCrmAssignees: async () => owners,
    getCrmSettings: async () => ({ customFields: [], picklists: { oppStage: [{ value: 'New', label: 'New', retired: false }], accountKind: [{ value: 'brokerage', label: 'Brokerage', retired: false }] } }),
    listCrmEmails: async () => [],
    lookupCompanies: async () => [],
    listCrmAccounts: async () => [company],
    listCrmContacts: async () => [],
    listCrmLeads: async () => [],
    listCrmOpportunities: async () => [],
    updateCrmLead: async (id, patch) => remember('lead', id, patch),
    updateCrmContact: async (id, patch) => remember('contact', id, patch),
    updateCrmAccount: async (id, patch) => remember('account', id, patch),
    updateCrmOpportunity: async (id, patch) => remember('opportunity', id, patch),
    ...over,
  };
}

function selected(form, name) {
  const box = form && form.querySelector(`select[name="${name}"]`);
  if (!box) return { value: '', label: '', missing: true };
  const marked = [...box.options].filter((o) => o.hasAttribute('selected') || o.selected);
  const o = marked.length ? marked[marked.length - 1] : box.options[0];
  return { value: o ? (o.getAttribute('value') ?? '') : '', label: o ? o.textContent : '' };
}

async function openPage(section, id, record, lists) {
  loc.hash = `#/crm/${section}${id ? '/' + id : ''}`;
  closeModal();
  const host = document.getElementById('app');
  host.innerHTML = '';
  const view = await render({ api: shell({ ...lists, [`getCrm${section === 'leads' ? 'Lead' : section === 'contacts' ? 'Contact' : section === 'accounts' ? 'Account' : 'Opportunity'}`]: async () => record }), params: { section, id }, refresh() {}, go() {} });
  host.innerHTML = String(view.body);
  if (view.mount) view.mount(host);
  return host;
}

function kept(patch, key, id) {
  if (!patch || !(key in patch)) return true;
  return same(patch[key], id) && String(patch[key]) !== '';
}

const lead = {
  id: 'lead-1', name: 'Aaron Kowalski', firstName: 'Aaron', lastName: 'Kowalski', email: 'aaron@example.test', phone: '3015550100',
  ownerId: SLOAN, ownerName: 'Sloan Demo', accountId: CO.toUpperCase(), accountName: 'Harbor Realty', company: 'Harbor Realty', companyText: '',
  city: 'Testville', state: 'MD', relationshipStatus: 'Meeting Set', leadSource: 'Social Media', links: {}, converted: false, archived: false,
  activities: [], invitedMeetings: [], attachments: [], noteFiles: [],
};
const contact = {
  id: 'contact-1', name: 'Ada Buyer', firstName: 'Ada', lastName: 'Buyer', email: 'ada.buyer@example.test', phone: '3015550101',
  ownerId: SLOAN, ownerName: 'Sloan Demo', accountId: CO.toUpperCase(), accountName: 'Harbor Realty', company: 'Harbor Realty',
  city: 'Testville', state: 'MD', relationshipStatus: 'Prospecting', leadSource: '', links: {}, archived: false, hasLogin: false,
  salesReps: [], tags: [], orders: [], totals, opportunities: [], contactType: 'realtor',
  activities: [], invitedMeetings: [], attachments: [], noteFiles: [],
};
const account = {
  id: 'co-1', name: 'Harbor Realty', kind: 'brokerage', phone: '3015550199', website: '', city: 'Rockville', state: 'MD', notes: 'Main office',
  ownerId: SLOAN, ownerName: 'Sloan Demo', archived: false, contactList: [], orders: [], totals, opportunities: [],
  activities: [], invitedMeetings: [], attachments: [], noteFiles: [],
};
const opp = {
  id: 'opp-1', name: 'Harbor referrals', stage: 'New', ownerId: SLOAN, ownerName: 'Sloan Demo',
  accountId: CO.toUpperCase(), accountName: 'Harbor Realty', contactId: '', contactName: '',
  estVolume: 120000, expectedClose: '2026-12-15', archived: false, notes: '',
};

const leadHost = await openPage('leads', lead.id, lead, { listCrmLeads: async () => [lead] });
leadHost.querySelector('[data-edit-lead]').click();
let form = document.getElementById('person-form');
let owner = selected(form, 'ownerId');
let companySel = selected(form, 'accountId');
ok(!!form && same(owner.value, SLOAN) && /Sloan Demo/.test(owner.label) && !/Unassigned/.test(owner.label), `lead Edit prefills Owner Sloan Demo (${owner.label || 'blank'} / ${owner.value || 'blank'})`);
ok(same(companySel.value, CO) && /Harbor Realty/.test(companySel.label) && companySel.label !== '(none)', `lead Edit prefills Company Harbor Realty (${companySel.label || 'blank'} / ${companySel.value || 'blank'})`);
form.querySelector('[name=city]').value = 'Baltimore';
submit(form);
await settle();
let saved = patches.filter((p) => p.kind === 'lead').pop();
ok(saved && saved.patch.city === 'Baltimore' && kept(saved.patch, 'ownerId', SLOAN) && kept(saved.patch, 'accountId', CO) && kept(saved.patch, 'state', 'MD'), `saving City on the lead leaves owner, company, and state (${JSON.stringify(saved && saved.patch)})`);

const contactHost = await openPage('contacts', contact.id, contact, { listCrmContacts: async () => [contact] });
contactHost.querySelector('[data-edit-contact]').click();
form = document.getElementById('person-form');
owner = selected(form, 'ownerId');
companySel = selected(form, 'accountId');
ok(!!form && same(owner.value, SLOAN) && /Sloan Demo/.test(owner.label), `client Edit prefills Owner Sloan Demo (${owner.label || 'blank'})`);
ok(same(companySel.value, CO) && /Harbor Realty/.test(companySel.label), `client Edit prefills Company Harbor Realty (${companySel.label || 'blank'})`);
form.querySelector('[name=city]').value = 'Baltimore';
submit(form);
await settle();
saved = patches.filter((p) => p.kind === 'contact').pop();
ok(saved && saved.patch.city === 'Baltimore' && kept(saved.patch, 'ownerId', SLOAN) && kept(saved.patch, 'accountId', CO), `saving City on the client leaves owner and company (${JSON.stringify(saved && saved.patch)})`);

const accountHost = await openPage('accounts', account.id, account, {});
accountHost.querySelector('[data-edit-account]').click();
form = document.getElementById('acc-form');
owner = selected(form, 'ownerId');
const name = form && form.querySelector('[name=name]');
ok(!!form && name && name.value === 'Harbor Realty' && same(owner.value, SLOAN) && /Sloan Demo/.test(owner.label), `company Edit prefills the company name and Owner Sloan Demo (${owner.label || 'blank'})`);
form.querySelector('[name=city]').value = 'Baltimore';
submit(form);
await settle();
saved = patches.filter((p) => p.kind === 'account').pop();
ok(saved && saved.patch.city === 'Baltimore' && kept(saved.patch, 'ownerId', SLOAN) && (!('name' in saved.patch) || saved.patch.name === 'Harbor Realty'), `saving City on the company leaves the owner (${JSON.stringify(saved && saved.patch)})`);

const oppHost = await openPage('pipeline', '', null, { listCrmOpportunities: async () => [opp], listCrmContacts: async () => [] });
const editOpp = oppHost.querySelector('[data-edit-opp="opp-1"]');
ok(!!editOpp, 'an opportunity has an Edit button');
if (editOpp) editOpp.click();
form = document.getElementById('opp-form');
owner = selected(form, 'ownerId');
companySel = selected(form, 'accountId');
ok(!!form && same(owner.value, SLOAN) && /Sloan Demo/.test(owner.label), `opportunity Edit prefills Owner Sloan Demo (${owner.label || 'blank'})`);
ok(same(companySel.value, CO) && /Harbor Realty/.test(companySel.label), `opportunity Edit prefills Company Harbor Realty (${companySel.label || 'blank'})`);
if (form) { form.querySelector('[name=estVolume]').value = '125000'; submit(form); }
await settle();
saved = patches.filter((p) => p.kind === 'opportunity').pop();
ok(saved && String(saved.patch.estVolume) === '125000' && kept(saved.patch, 'ownerId', SLOAN) && kept(saved.patch, 'accountId', CO), `saving volume on the opportunity leaves owner and company (${JSON.stringify(saved && saved.patch)})`);

console.log(fail ? fail + ' failed' : 'crm edit prefill passed');
if (fail) process.exit(1);
