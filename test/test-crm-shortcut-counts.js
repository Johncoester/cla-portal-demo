/* JN-CRM-DEAL-SHORTCUT-COUNTS (tracker row 558). Fake records only. No network.
 * Counts on the left shortcuts match the section headings already on the page.
 * Opening a lead, company, or deal makes the same requests as before. A lead reload starts emails and the lead list with the lead, then the company list.
 * Opening a client no longer reads every company. That list loads when Edit opens.
 * CRM-CONTACT-LIST-TIMEOUT: opening a client asks getCrmContactNav instead of the full client list. The shortcut counts are unchanged. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';

const { window, document } = parseHTML('<!doctype html><html><body><div id="app"></div></body></html>');
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.Element.prototype.scrollIntoView = function () {};
const local = mem(); const session = mem();
window.localStorage = local; window.sessionStorage = session;
globalThis.window = window; globalThis.document = document;
globalThis.localStorage = local; globalThis.sessionStorage = session;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
window.location = { hash: '#/crm/leads/lead-rich', search: '', pathname: '/', href: 'http://localhost/' };
globalThis.location = window.location;
window.history = { replaceState() {} };
const NativeForm = globalThis.FormData;
globalThis.FormData = class extends NativeForm {
  constructor(form) { super(); if (form && form.querySelectorAll) form.querySelectorAll('[name]').forEach((el) => { if (!el.disabled) this.append(el.name, el.value || ''); }); }
};
globalThis.FileReader = class { readAsDataURL() { this.result = 'data:text/plain,hi'; queueMicrotask(() => this.onload()); } };

const { toText } = await import('../js/ui.js');
const { render } = await import('../js/pages/crm.js');
const { wireShortcuts } = await import('../js/pages/crm-shortcuts.js');

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const me = { id: 'u-admin', role: 'Admin', isAdmin: true, canEdit: true, canConfigure: true, name: 'Ada Admin', firstName: 'Ada', lastName: 'Admin' };
const cfg = { customFields: [], picklists: {} };
const ATTACK = '<img src=x onerror=alert(1)>';
const note = (id, subject) => ({ id, kind: 'note', subject, body: subject === ATTACK ? ATTACK : '', status: 'done', createdAt: '2026-12-01T15:00:00Z', createdByName: 'Ada Admin', system: false, ownerId: 'u-admin' });
const task = (id, status) => ({ id, kind: 'task', subject: 'Call the lender', status, dueDate: '2026-12-20', ownerName: 'Ada Admin', ownerId: 'u-admin', open: status !== 'Completed', priority: 'High' });
const meeting = { id: 'meet-1', kind: 'meeting', subject: 'Lunch', startsAt: '2026-12-20T15:00', endsAt: '2026-12-20T16:00', allDay: false, hostName: 'Ada Admin', meetingType: 'Lunch Meeting', open: true };
const call = (id, callStatus) => ({ id, kind: 'call', subject: 'Intro call', callStatus, callType: 'Outbound', callStart: '2026-12-20T15:00', ownerName: 'Ada Admin', open: callStatus === 'Scheduled' });
const invited = { id: 'inv-1', kind: 'meeting', subject: 'Someone else', startsAt: '2026-12-21T10:00', endsAt: '2026-12-21T11:00', hostName: 'Pat', parentLink: '#/crm/leads/other', parentName: 'Other Person' };
const email = (id) => ({ id, subject: 'Hello ' + id, to: ['casey@example.test'], cc: [], bcc: [], from: 'ada@example.test', statusLabel: 'Drafted (not sent)', scheduledAt: null, createdAt: '2026-12-01T12:00:00Z', createdByName: 'Ada Admin', attachments: [], html: '<p>Hi</p>', notice: 'Not sent' });
const file = (id, name) => ({ id, name, size: 1200, uploadedByName: 'Ada Admin', createdAt: '2026-12-01T12:00:00Z', mimeType: 'text/plain' });
const order = (id) => ({ dealId: id, fileNumber: 'FAKE-' + id, address: '1 Main St', roles: ['Buyer'], people: ['Casey Sample (Buyer)'], canOpen: false, openDate: '2026-11-01', status: 'Open', purchasePrice: 1000 });

const richActs = [note('n1', ATTACK), task('t-open', 'Not Started'), task('t-closed', 'Completed'), meeting, call('c-open', 'Scheduled'), call('c-closed', 'Completed')];
const actsFor = (entity) => richActs.map((a) => ({ ...a, entity }));
const blank = () => ({ activities: [], invitedMeetings: [], attachments: [], emails: [] });
const records = {
  'lead-rich': { id: 'lead-rich', name: 'Casey Sample', ownerName: 'Ada Admin', email: 'casey.sample@example.test', phone: '', company: 'Harbor Realty (fake)', contactType: 'other', links: {}, archived: false, converted: false, relationshipStatus: 'Prospecting', ...blank(), activities: actsFor('lead'), invitedMeetings: [{ ...invited }], emails: [email('e1'), email('e2')] },
  'lead-empty': { id: 'lead-empty', name: 'Empty Lead', ownerName: 'Ada Admin', email: 'empty.lead@example.test', phone: '', company: '', contactType: 'other', links: {}, archived: false, converted: false, relationshipStatus: 'Prospecting', ...blank() },
  'contact-rich': { id: 'contact-rich', name: 'Casey Sample', ownerName: 'Ada Admin', email: 'casey.sample@example.test', phone: '', company: 'Harbor Realty (fake)', contactType: 'other', links: {}, archived: false, salesReps: [], tags: [], orders: [order('o1'), order('o2')], totals: { orders: 2, open: 2, closed: 0, cancelled: 0, volume: 2000 }, opportunities: [], hasLogin: false, lastContactedOn: '', ...blank(), activities: actsFor('contact'), invitedMeetings: [{ ...invited }], emails: [email('e1'), email('e2')] },
  'contact-empty': { id: 'contact-empty', name: 'Empty Client', ownerName: 'Ada Admin', email: 'empty.client@example.test', phone: '', company: '', contactType: 'other', links: {}, archived: false, salesReps: [], tags: [], orders: [], totals: { orders: 0, open: 0, closed: 0, cancelled: 0, volume: 0 }, opportunities: [], hasLogin: false, lastContactedOn: '', ...blank() },
  'account-rich': { id: 'account-rich', name: 'Harbor Realty (fake)', kind: 'brokerage', city: 'Rockville', state: 'MD', ownerName: 'Ada Admin', phone: '', website: '', notes: '', contactList: [], orders: [order('o1'), order('o2')], totals: { orders: 2, open: 2, closed: 0, cancelled: 0, volume: 2000 }, opportunities: [], ...blank(), activities: actsFor('account'), invitedMeetings: [{ ...invited }], attachments: Array.from({ length: 11 }, (_, i) => file('f' + i, 'file-' + i + '.txt')), emails: [email('e1'), email('e2')] },
  'account-empty': { id: 'account-empty', name: 'Empty Company', kind: 'brokerage', city: '', state: 'MD', ownerName: 'Ada Admin', phone: '', website: '', notes: '', contactList: [], orders: [], totals: { orders: 0, open: 0, closed: 0, cancelled: 0, volume: 0 }, opportunities: [], ...blank() },
  'deal-rich': { id: 'deal-rich', name: '1 Main St', fileNumber: 'FAKE-RICH', propertyAddress: '1 Main St', amount: 1000, loanAmount: null, stage: 'Opened', status: 'Open', ownerName: 'Ada Admin', salesReps: '', transactionType: 'Purchase', people: [], ...blank(), activities: actsFor('deal'), invitedMeetings: [{ ...invited }], emails: [email('e1'), email('e2')] },
  'deal-janine': { id: 'deal-janine', name: 'Janine test file', fileNumber: 'MD-26-97550', propertyAddress: 'Janine test file', amount: 1000, loanAmount: null, stage: 'Opened', status: 'Open', ownerName: 'Ada Admin', salesReps: '', transactionType: 'Purchase', people: [], ...blank(), activities: [{ ...note('n-janine', 'One note'), entity: 'deal' }, { ...task('t-janine', 'Not Started'), entity: 'deal' }], emails: [] },
  'deal-empty': { id: 'deal-empty', name: 'Empty Deal', fileNumber: 'FAKE-EMPTY', propertyAddress: 'Empty Deal', amount: 1, loanAmount: null, stage: 'Opened', status: 'Open', ownerName: 'Ada Admin', salesReps: '', transactionType: 'Purchase', people: [], ...blank() },
};
const byId = (id) => records[id];
const calls = [];
function wrap(name, fn) { return async (...args) => { calls.push(name); return fn(...args); }; }
const api = {
  crmMe: wrap('crmMe', async () => me),
  listCrmOwners: wrap('listCrmOwners', async () => []),
  listCrmAssignees: wrap('listCrmAssignees', async () => []),
  getCrmSettings: wrap('getCrmSettings', async () => cfg),
  listCrmAccounts: wrap('listCrmAccounts', async () => []),
  listCrmLeads: wrap('listCrmLeads', async () => [records['lead-rich'], records['lead-empty']]),
  listCrmContacts: wrap('listCrmContacts', async () => [records['contact-rich'], records['contact-empty']]),
  getCrmContactNav: wrap('getCrmContactNav', async () => ({ pos: 1, total: 2, prev: null, next: { id: 'contact-empty', name: 'Empty Client' } })),
  listCrmEmails: wrap('listCrmEmails', async (entity, id) => (byId(id) && byId(id).emails) || []),
  noteCrmRecent: wrap('noteCrmRecent', async () => ({ ok: true })),
  getCrmLead: wrap('getCrmLead', async (id) => byId(id)),
  getCrmContact: wrap('getCrmContact', async (id) => byId(id)),
  getCrmAccount: wrap('getCrmAccount', async (id) => byId(id)),
  getCrmDeal: wrap('getCrmDeal', async (id) => byId(id)),
  getCrmDealDisbursement: wrap('getCrmDealDisbursement', async () => ({ canEdit: false, history: [] })),
  addCrmNote: wrap('addCrmNote', async (entity, id, text) => {
    if (!String(text).trim()) throw new Error('Write a note first.');
    if (String(text).includes('boom')) throw new Error('That note was not saved. Try again.');
    const saved = note('note-' + (byId(id).activities.length + 1), String(text).trim());
    saved.entity = entity; saved.entityId = id;
    byId(id).activities = [saved, ...byId(id).activities.filter((a) => a.id !== 'pending-note')];
    return saved;
  }),
  createCrmTask: wrap('createCrmTask', async (v) => {
    if (!v.subject) throw new Error('Subject is required.');
    const saved = task('task-new', v.status || 'Not Started');
    saved.subject = v.subject; saved.dueDate = v.dueDate; saved.entity = v.entity; saved.entityId = v.entityId;
    byId(v.entityId).activities = [saved, ...byId(v.entityId).activities];
    return saved;
  }),
  closeCrmTask: wrap('closeCrmTask', async (id) => {
    for (const rec of Object.values(records)) {
      const row = (rec.activities || []).find((a) => a.id === id);
      if (row) { row.status = 'Completed'; row.open = false; }
    }
    return {};
  }),
  logCrmActivity: wrap('logCrmActivity', async (v) => {
    const rec = byId(v.entityId);
    rec.emails = [email('email-new'), ...rec.emails];
    return { id: 'email-new' };
  }),
  addCrmAttachment: wrap('addCrmAttachment', async (entity, id, fileRow) => {
    const saved = file('att-new', fileRow.name);
    byId(id).attachments = [...byId(id).attachments, saved];
    return saved;
  }),
};

const OPEN_CALLS = {
  leads: ['crmMe', 'listCrmOwners', 'listCrmAssignees', 'getCrmSettings', 'getCrmLead', 'listCrmEmails', 'listCrmLeads', 'listCrmAccounts', 'noteCrmRecent'],
  contacts: ['crmMe', 'listCrmOwners', 'listCrmAssignees', 'getCrmSettings', 'getCrmContact', 'listCrmEmails', 'noteCrmRecent', 'getCrmContactNav'],
  accounts: ['crmMe', 'listCrmOwners', 'listCrmAssignees', 'getCrmSettings', 'getCrmAccount', 'listCrmEmails', 'noteCrmRecent'],
  deals: ['crmMe', 'listCrmOwners', 'listCrmAssignees', 'getCrmSettings', 'getCrmDeal', 'getCrmDealDisbursement', 'noteCrmRecent'],
};

let refresh = async () => {};
async function open(section, id) {
  const start = calls.length;
  const params = { section, id };
  const view = await render({ api, me, params, refresh() { return refresh(); }, go() {} });
  const afterLoad = calls.length;
  const host = document.getElementById('app');
  host.innerHTML = toText(view.body);
  if (view.mount) view.mount(host);
  refresh = async () => {
    const again = await render({ api, me, params, refresh() { return refresh(); }, go() {} });
    host.innerHTML = toText(again.body);
    if (again.mount) again.mount(host);
  };
  return { host, duringLoad: calls.slice(start, afterLoad), duringMount: calls.slice(afterLoad) };
}

function shortcut(host, key) {
  return host.querySelector('[data-crm-shortcuts] [data-crm-jump="' + key + '"] [data-crm-count]');
}
function shown(host, key) {
  const btn = host.querySelector('[data-crm-shortcuts] [data-crm-jump="' + key + '"]');
  return btn ? btn.textContent.replace(/\s+/g, ' ').trim() : '';
}
function heading(host, sel) {
  const h = host.querySelector(sel + ' h3');
  const m = h ? String(h.textContent).match(/\((\d+)\)/) : null;
  return m ? m[1] : '';
}
function same(host, key, sel, label) {
  const n = heading(host, sel);
  const el = shortcut(host, key);
  ok(!!el && el.getAttribute('data-crm-count') === n && el.textContent === '(' + n + ')' && shown(host, key) === label + ' (' + n + ')', label + ' shortcut is (' + n + '), the same as its heading');
  return n;
}

const lead = await open('leads', 'lead-rich');
ok(lead.duringMount.length === 0 && lead.duringLoad.join() === OPEN_CALLS.leads.join(), 'opening a lead is ' + OPEN_CALLS.leads.length + ' requests and the shortcuts add none (' + lead.duringLoad.join() + ')');
ok(same(lead.host, 'notes', '[data-notes]', 'Notes') === '1', 'the lead note count is 1');
ok(same(lead.host, 'open', '[data-open-acts]', 'Open Activities') === '3', 'Open Activities counts the task, the meeting, and the call together');
ok(same(lead.host, 'closed', '[data-closed-acts]', 'Closed Activities') === '2', 'Closed Activities matches its heading');
ok(same(lead.host, 'emails', '[data-emails-list]', 'Emails') === '2', 'Emails matches its heading');
ok(same(lead.host, 'attachments', '[data-attachments]', 'Attachments') === '0', 'zero attachments shows (0)');
ok(!lead.host.querySelector('[data-crm-jump="deals"]'), 'a lead still has no Deals shortcut');
ok(lead.host.querySelector('[data-invited] h3').textContent.includes('(1)') && shortcut(lead.host, 'open').getAttribute('data-crm-count') === '3', 'an invited meeting stays out of Open Activities');
ok(!lead.host.querySelector('[data-crm-shortcuts]').innerHTML.includes('<img') && !lead.host.querySelector('[data-crm-shortcuts]').textContent.includes('onerror') && !lead.host.querySelector('[data-crm-shortcuts]').textContent.includes(ATTACK), 'a note that contains markup is not copied into the shortcut');

const client = await open('contacts', 'contact-rich');
ok(client.duringMount.length === 0 && client.duringLoad.join() === OPEN_CALLS.contacts.join(), 'opening a client is ' + OPEN_CALLS.contacts.length + ' requests and the shortcuts add none');
ok(same(client.host, 'notes', '[data-notes]', 'Notes') === '1' && same(client.host, 'open', '[data-open-acts]', 'Open Activities') === '3' && same(client.host, 'closed', '[data-closed-acts]', 'Closed Activities') === '2' && same(client.host, 'emails', '[data-emails-list]', 'Emails') === '2' && same(client.host, 'attachments', '[data-attachments]', 'Attachments') === '0', 'a client shortcut matches each section heading');
const orderN = client.host.querySelector('[data-order-totals] strong').textContent.trim();
ok(orderN === '2' && shortcut(client.host, 'deals').getAttribute('data-crm-count') === '2' && shown(client.host, 'deals') === 'Deals (2)', 'Deals shows the order count already on the client');

const company = await open('accounts', 'account-rich');
ok(company.duringMount.length === 0 && company.duringLoad.join() === OPEN_CALLS.accounts.join(), 'opening a company is ' + OPEN_CALLS.accounts.length + ' requests and the shortcuts add none');
ok(same(company.host, 'notes', '[data-notes]', 'Notes') === '1' && same(company.host, 'open', '[data-open-acts]', 'Open Activities') === '3' && same(company.host, 'emails', '[data-emails-list]', 'Emails') === '2', 'a company shortcut matches each section heading');
ok(same(company.host, 'attachments', '[data-attachments]', 'Attachments') === '11' && !shown(company.host, 'attachments').includes('10+'), 'eleven attachments show (11), the same as the heading');
ok(shortcut(company.host, 'deals').getAttribute('data-crm-count') === company.host.querySelector('[data-order-totals] strong').textContent.trim(), 'Deals on a company matches the orders already listed');

const deal = await open('deals', 'deal-rich');
ok(deal.duringMount.length === 0 && deal.duringLoad.join() === OPEN_CALLS.deals.join(), 'opening a deal is ' + OPEN_CALLS.deals.length + ' requests and the shortcuts add none');
ok(same(deal.host, 'notes', '[data-notes]', 'Notes') === '1' && same(deal.host, 'open', '[data-open-acts]', 'Open Activities') === '3' && same(deal.host, 'closed', '[data-closed-acts]', 'Closed Activities') === '2' && same(deal.host, 'emails', '[data-emails-list]', 'Emails') === '2' && same(deal.host, 'attachments', '[data-attachments]', 'Attachments') === '0', 'a deal shortcut matches each section heading');
ok(!deal.host.querySelector('[data-crm-jump="deals"]'), 'a deal still has no Deals shortcut');

const janine = await open('deals', 'deal-janine');
ok(janine.duringLoad.join() === OPEN_CALLS.deals.join() && janine.duringMount.length === 0, 'the Janine test deal opens with the same requests');
ok(shown(janine.host, 'notes') === 'Notes (1)' && shown(janine.host, 'open') === 'Open Activities (1)' && shown(janine.host, 'closed') === 'Closed Activities (0)' && shown(janine.host, 'emails') === 'Emails (0)' && shown(janine.host, 'attachments') === 'Attachments (0)', 'MD-26-97550 shows Notes (1) and Open Activities (1), and the empty sections show (0)');
ok(janine.host.querySelector('[data-notes] h3').textContent.includes('Notes (1)') && janine.host.querySelector('[data-open-acts] h3').textContent.includes('Open Activities (1)'), 'those shortcut counts are the same numbers as the section headings');
ok(janine.host.textContent.includes('MD-26-97550'), 'the page is the MD-26-97550 deal');

const empty = await open('leads', 'lead-empty');
ok(empty.duringLoad.join() === OPEN_CALLS.leads.join(), 'an empty lead is the same number of requests');
const zeros = ['notes', 'open', 'closed', 'emails', 'attachments'];
ok(zeros.every((key) => shown(empty.host, key).endsWith('(0)') && shortcut(empty.host, key).getAttribute('data-crm-count') === '0'), 'every empty shortcut shows (0)');
const css = empty.host.querySelector('#crm-shortcut-css').textContent;
ok(css.includes('minmax(0, 1fr)') && css.includes('max-width: 100%') && css.includes('white-space: nowrap') && css.includes('flex-wrap: wrap') && css.includes('@media (max-width: 800px)') && empty.host.querySelector('[data-crm-record]').classList.contains('has-shortcuts'), 'a zero count stays inside the panel on a wide screen and on a phone');
ok(!empty.host.querySelector('[data-crm-shortcuts] [hidden]'), 'a zero does not hide the shortcut');

calls.length = 0;
const blankNote = empty.host.querySelector('#note-form');
blankNote.querySelector('textarea').value = '   ';
blankNote.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await sleep(30);
ok(calls.length === 0 && shown(empty.host, 'notes') === 'Notes (0)' && empty.host.querySelector('[data-note-err]').textContent === 'Write a note first.', 'a blank note is not saved and the count stays (0)');

calls.length = 0;
empty.host.querySelector('#note-form textarea').value = 'Called the lender';
empty.host.querySelector('#note-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
for (let i = 0; i < 20 && shown(empty.host, 'notes') !== 'Notes (1)'; i += 1) await sleep(15);
ok(shown(empty.host, 'notes') === 'Notes (1)' && heading(empty.host, '[data-notes]') === '1' && calls.join() === 'addCrmNote', 'adding a note updates Notes (1) without another read');

calls.length = 0;
empty.host.querySelector('#note-form textarea').value = 'boom please';
empty.host.querySelector('#note-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await sleep(40);
const typed = empty.host.querySelector('#note-form textarea');
ok(shown(empty.host, 'notes') === 'Notes (1)' && heading(empty.host, '[data-notes]') === '1' && typed && typed.value === 'boom please' && calls.join() === 'addCrmNote', 'a note that does not save is taken back out and the count stays (1)');

calls.length = 0;
empty.host.querySelector('[data-new-task]').click();
const taskForm = document.querySelector('#task-form');
ok(!!taskForm, 'the task form opens on the page');
taskForm.querySelector('[name=subject]').value = 'Call the lender';
taskForm.querySelector('[name=dueDate]').value = '2026-12-20';
taskForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
for (let i = 0; i < 20 && shown(empty.host, 'open') !== 'Open Activities (1)'; i += 1) await sleep(15);
ok(shown(empty.host, 'open') === 'Open Activities (1)' && heading(empty.host, '[data-open-acts]') === '1' && calls.join() === 'createCrmTask', 'adding a task updates Open Activities (1) without reloading the lead');

calls.length = 0;
empty.host.querySelector('[data-close-task]').click();
for (let i = 0; i < 20 && shown(empty.host, 'open') !== 'Open Activities (0)'; i += 1) await sleep(15);
ok(shown(empty.host, 'open') === 'Open Activities (0)' && shown(empty.host, 'closed') === 'Closed Activities (1)' && calls[0] === 'closeCrmTask' && calls.slice(1).join() === OPEN_CALLS.leads.join(), 'closing a task moves it to Closed Activities and reloads with the same requests as opening the lead');

calls.length = 0;
empty.host.querySelector('[data-log-email]').click();
const logForm = document.querySelector('#log-form');
ok(!!logForm, 'Log an email opens on the page');
logForm.querySelector('[name=subject]').value = 'Follow up';
logForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
for (let i = 0; i < 20 && shown(empty.host, 'emails') !== 'Emails (1)'; i += 1) await sleep(15);
ok(shown(empty.host, 'emails') === 'Emails (1)' && heading(empty.host, '[data-emails-list]') === '1' && calls[0] === 'logCrmActivity' && calls.slice(1).join() === OPEN_CALLS.leads.join(), 'logging an email updates Emails (1) on the same reload the page already does');

const dealEmpty = await open('deals', 'deal-empty');
ok(dealEmpty.duringLoad.join() === OPEN_CALLS.deals.join(), 'an empty deal is the same number of requests');
calls.length = 0;
dealEmpty.host.querySelector('#note-form textarea').value = 'Note on the deal';
dealEmpty.host.querySelector('#note-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
for (let i = 0; i < 20 && shown(dealEmpty.host, 'notes') !== 'Notes (1)'; i += 1) await sleep(15);
ok(shown(dealEmpty.host, 'notes') === 'Notes (1)' && calls.join() === 'addCrmNote', 'adding a note on a deal updates Notes (1) without reloading the deal');

calls.length = 0;
const att = dealEmpty.host.querySelector('[data-att-file]');
Object.defineProperty(att, 'files', { configurable: true, value: [new File(['hi'], 'contract.txt', { type: 'text/plain' })] });
dealEmpty.host.querySelector('#att-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
for (let i = 0; i < 30 && shown(dealEmpty.host, 'attachments') !== 'Attachments (1)'; i += 1) await sleep(15);
ok(shown(dealEmpty.host, 'attachments') === 'Attachments (1)' && heading(dealEmpty.host, '[data-attachments]') === '1' && calls[0] === 'addCrmAttachment' && calls.slice(1).join() === OPEN_CALLS.deals.join(), 'attaching a file updates Attachments (1) on the reload the page already does');

const beforeRemove = calls.length;
const attHead = dealEmpty.host.querySelector('[data-attachments] h3');
attHead.textContent = 'Attachments (0)';
dealEmpty.host.querySelector('[data-att]').remove();
await sleep(20);
ok(shown(dealEmpty.host, 'attachments') === 'Attachments (0)' && calls.length === beforeRemove, 'removing the file already on the page updates Attachments (0) with no request');

for (const [section, id, seq] of [['contacts', 'contact-empty', OPEN_CALLS.contacts], ['accounts', 'account-empty', OPEN_CALLS.accounts]]) {
  const page = await open(section, id);
  ok(page.duringLoad.join() === seq.join() && page.duringMount.length === 0, 'opening ' + section + ' still makes ' + seq.length + ' requests');
  calls.length = 0;
  page.host.querySelector('#note-form textarea').value = 'Note on ' + section;
  page.host.querySelector('#note-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  for (let i = 0; i < 20 && shown(page.host, 'notes') !== 'Notes (1)'; i += 1) await sleep(15);
  ok(shown(page.host, 'notes') === 'Notes (1)' && heading(page.host, '[data-notes]') === '1' && calls.join() === 'addCrmNote' && shown(page.host, 'open') === 'Open Activities (0)', section + ' Notes updates to (1) and Open Activities stays (0)');
}

const hostile = document.createElement('div');
hostile.innerHTML = '<div data-crm-record class="crm-record has-shortcuts"><nav data-crm-shortcuts></nav><div data-crm-record-main><div data-notes><h3>Notes (2)<img src=x onerror=alert(1)></h3><ul><li data-note="a"></li><li data-note="b"></li></ul></div><div data-open-acts><h3>Open Activities (0)</h3></div><div data-attachments><h3>Attachments (&lt;script&gt;)</h3><table><tr data-att="z"></tr></table></div></div></div>';
wireShortcuts(hostile);
ok(shown(hostile, 'notes') === 'Notes (2)' && !hostile.querySelector('[data-crm-shortcuts]').innerHTML.includes('<img') && !hostile.querySelector('[data-crm-shortcuts]').innerHTML.includes('onerror'), 'the shortcut keeps the heading number and drops the markup');
ok(shown(hostile, 'open') === 'Open Activities (0)' && shown(hostile, 'attachments') === 'Attachments (1)' && !hostile.querySelector('[data-crm-shortcuts]').innerHTML.includes('script'), 'a heading that is not a plain number uses the rows already drawn, escaped');

const jumps = [];
dealEmpty.host.querySelector('[data-notes]').scrollIntoView = function () { jumps.push('notes'); };
dealEmpty.host.querySelector('[data-crm-jump="notes"] [data-crm-count]').click();
ok(jumps.length === 1 && dealEmpty.host.querySelector('[data-crm-jump="notes"]').getAttribute('aria-current') === 'true', 'clicking the count still jumps to that section');

console.log('requests-before', JSON.stringify({ leads: OPEN_CALLS.leads.length, contacts: OPEN_CALLS.contacts.length, accounts: OPEN_CALLS.accounts.length, deals: OPEN_CALLS.deals.length }));
console.log('requests-after', JSON.stringify({ leads: OPEN_CALLS.leads.length, contacts: OPEN_CALLS.contacts.length, accounts: OPEN_CALLS.accounts.length, deals: OPEN_CALLS.deals.length }));
console.log(fail ? fail + ' failed' : 'crm shortcut counts passed');
if (fail) process.exit(1);
