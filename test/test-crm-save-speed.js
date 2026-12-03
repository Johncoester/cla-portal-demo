/* Note and task saves should not reload the deal. Fake client, 120 ms per round trip. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body><div id="app"></div></body></html>');
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const local = mem(); const session = mem();
window.localStorage = local; window.sessionStorage = session;
globalThis.window = window; globalThis.document = document;
globalThis.localStorage = local; globalThis.sessionStorage = session;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
window.location = { hash: '#/crm/deals/d1', search: '', pathname: '/', href: 'http://localhost/' };
globalThis.location = window.location;
window.history = { replaceState() {} };
const NativeForm = globalThis.FormData;
globalThis.FormData = class extends NativeForm {
  constructor(form) { super(); if (form && form.querySelectorAll) form.querySelectorAll('[name]').forEach((el) => { if (!el.disabled) this.append(el.name, el.value || ''); }); }
};

const { dealsPage } = await import('../js/pages/crm-deals.js');
const HOP = 120;
let fail = 0;
const check = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const deal = {
  id: 'd1', fileNumber: 'MD-26-97225', name: 'E2E 123 Fake St', propertyAddress: 'E2E 123 Fake St',
  activities: [], emails: [], people: [], attachments: [], invitedMeetings: [], canEdit: true,
  stage: 'Active', status: 'Open', amount: 1, loanAmount: null, ownerName: 'Sam', salesReps: '',
};
const me = { id: 'u-sales', role: 'Sales Person', isAdmin: false, canEdit: true, name: 'Sam Sales', firstName: 'Sam', lastName: 'Sales' };
let calls = [];
let gate = Promise.resolve();
const hop = async (name) => { calls.push(name); const turn = gate.then(() => sleep(HOP)); gate = turn; await turn; };
const api = {
  async getCrmDeal() { await hop('getCrmDeal'); return deal; },
  async addCrmNote(_e, _id, text) {
    await hop('addCrmNote');
    if (String(text).includes('boom')) throw new Error('That note was not saved. Try again.');
    return { id: 'note-1', kind: 'note', subject: String(text).trim(), body: '', status: 'done', createdAt: '2026-12-03T12:00:00Z', createdByName: 'Sam Sales', system: false, entity: 'deal', entityId: 'd1' };
  },
  async createCrmTask(v) {
    await hop('createCrmTask');
    if (!v.subject) throw new Error('Subject is required.');
    return { id: 'task-1', kind: 'task', subject: v.subject, status: v.status || 'Not Started', dueDate: v.dueDate, ownerId: v.ownerId, open: true, entity: 'deal', entityId: 'd1', createdAt: '2026-12-03T12:00:00Z' };
  },
  async updateCrmNote() { await hop('updateCrmNote'); return { id: 'note-1', kind: 'note', subject: 'Edited', body: '', createdByName: 'Sam Sales' }; },
};
let refreshed = 0;
const view = await dealsPage({ api, me, params: { id: 'd1' }, refresh() { refreshed += 1; }, cfg: null, assignees: [] });
const host = document.getElementById('app');
host.innerHTML = toText(view.body);
host.querySelectorAll('form').forEach((f) => { f.querySelectorAll('[name]').forEach((el) => { f[el.name] = el; }); });
view.mount(host);
check(calls.filter((c) => c === 'getCrmDeal').length === 1, 'opening the deal is one read');
const liveForm = () => host.querySelector('#note-form');
calls = []; refreshed = 0;
liveForm().querySelector('textarea').value = '   ';
liveForm().dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await sleep(40);
check(calls.length === 0 && refreshed === 0 && (host.querySelector('[data-note-err]') || {}).textContent === 'Write a note first.', 'a blank note stays in the box and is not saved');
liveForm().querySelector('textarea').value = 'Called the lender';
const t0 = Date.now();
liveForm().dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
let noteMs = 0;
let seenPending = false;
for (let i = 0; i < 40 && !noteMs; i += 1) {
  await sleep(20);
  if (host.textContent.includes('Called the lender') && deal.activities[0] && deal.activities[0].id === 'pending-note') {
    seenPending = true;
    if (host.querySelector('[data-note-edit]')) seenPending = false;
  }
  if (deal.activities[0] && deal.activities[0].id === 'note-1') noteMs = Date.now() - t0;
}
check(seenPending, 'the note text shows before the save comes back');
check(host.textContent.includes('Called the lender') && calls.join() === 'addCrmNote' && refreshed === 0 && deal.activities.length === 1, 'a note shows after one save and does not reload the deal');
check(noteMs > 0 && noteMs < 350, 'a note save stays under one hop plus a little (' + noteMs + ' ms)');
calls = [];
liveForm().querySelector('textarea').value = 'boom please';
liveForm().dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await sleep(250);
const typed = liveForm() && liveForm().querySelector('textarea') ? liveForm().querySelector('textarea').value : '';
const err = host.querySelector('[data-notes] [data-note-err]');
check((deal.activities || []).every((a) => a.subject !== 'boom please') && typed === 'boom please' && err && /not saved/i.test(err.textContent), 'a failed note comes back into the box and leaves the list');
const taskBtn = host.querySelector('[data-new-task]');
check(!!taskBtn, 'the deal still has the new task button');
calls = []; refreshed = 0;
taskBtn.click();
const taskForm = document.querySelector('#task-form');
check(!!taskForm, 'the task form opens without a reload');
taskForm.querySelector('[name=subject]').value = 'Call the lender';
taskForm.querySelector('[name=dueDate]').value = '2026-12-20';
const t1 = Date.now();
taskForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
let taskMs = 0;
for (let i = 0; i < 30 && !taskMs; i += 1) {
  await sleep(20);
  if (host.textContent.includes('Call the lender')) taskMs = Date.now() - t1;
}
check(host.textContent.includes('Call the lender') && calls.join() === 'createCrmTask' && refreshed === 0, 'a task shows after one save and does not reload the deal');
check(taskMs > 0 && taskMs < 350, 'a task save stays under one hop plus a little (' + taskMs + ' ms)');
console.log('note-save-ms', noteMs, 'task-save-ms', taskMs, 'hop-ms', HOP);
console.log(fail ? fail + ' failed' : 'crm save speed passed');
if (fail) process.exit(1);
