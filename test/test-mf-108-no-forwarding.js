/* MF-108 (Matt Landsberg, Dec 2 2026, Gmail 1a2378f2929feda0): the seller Personal information task no longer asks for a forwarding address.
 * The seller Forwarding address task still does. Buyers never had it (MF-074). Fake data only. */
import { readFileSync } from 'node:fs';
import { TEMPLATE_DEFS, fieldsForRole, applyPersonalNoForwarding } from '../js/data/templates.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

const v10 = TEMPLATE_DEFS.find((t) => t.code === 'personal_info' && t.version === 10);
const v11 = TEMPLATE_DEFS.find((t) => t.code === 'personal_info' && t.version === 11);
ok(v10 && v11, 'personal_info v11 is published next to v10');
ok(v10.fields.some((f) => f.k === 'forwarding_address'), 'v10 is unchanged: it still has forwarding address');
ok(!v11.fields.some((f) => f.k === 'forwarding_address'), 'v11 has no forwarding address');
ok(v11.fields.length === v10.fields.length - 1, 'v11 has exactly one question fewer than v10');
ok(JSON.stringify(v11.fields.map((f) => f.k)) === JSON.stringify(v10.fields.filter((f) => f.k !== 'forwarding_address').map((f) => f.k)), 'every other question is kept, in the same order');
ok(JSON.stringify(v11.fields.filter((f) => f.k !== 'forwarding_address')) === JSON.stringify(v10.fields.filter((f) => f.k !== 'forwarding_address')), 'no other question changed (labels, required, roles)');
for (const role of ['Client-Seller', 'Client-Buyer']) ok(!fieldsForRole(v11.fields, role).some((f) => f.k === 'forwarding_address'), `${role} does not see forwarding address on v11`);
ok(fieldsForRole(v11.fields, 'Client-Seller').some((f) => f.k === 'in_state'), 'the seller In-state resident? question stays (MF-042)');
ok(fieldsForRole(v11.fields, 'Client-Seller').some((f) => f.k === 'current_address'), 'the seller current address question stays');
const fwdTask = TEMPLATE_DEFS.filter((t) => t.code === 'forwarding_address').sort((a, b) => b.version - a.version)[0];
ok(fwdTask && fwdTask.roles.length === 1 && fwdTask.roles[0] === 'Client-Seller' && ['street', 'city', 'state', 'zip'].every((k) => fwdTask.fields.some((f) => f.k === k)), 'the seller Forwarding address task is unchanged and still asks for the address');

const d = { taskTemplates: [{ ...v10, id: 'tt-personal_info-v10', active: true }], tasks: [
  { id: 'saved', templateCode: 'personal_info', templateId: 'tt-personal_info-v10', templateVersion: 10, kind: 'form', status: 'todo', savedAt: 'x', formData: { forwarding_address: '9 Next Street, Rockville, MD 20850' } },
  { id: 'fresh', templateCode: 'personal_info', templateId: 'tt-personal_info-v10', templateVersion: 10, kind: 'form', status: 'todo', savedAt: null, formData: {} },
  { id: 'done', templateCode: 'personal_info', templateId: 'tt-personal_info-v10', templateVersion: 10, kind: 'form', status: 'done', savedAt: null, formData: {} },
] };
const r = applyPersonalNoForwarding(d);
ok(r.added.length === 1 && r.moved === 1, 'v11 is added and only the untouched copy moves');
ok(d.tasks[0].templateId === 'tt-personal_info-v10' && d.tasks[0].formData.forwarding_address.includes('9 Next Street'), 'a copy with a saved forwarding address stays on v10 and keeps the answer');
ok(d.tasks[1].templateVersion === 11, 'the empty to-do copy moves to v11');
ok(d.tasks[2].templateVersion === 10, 'a finished copy stays on v10');
ok(applyPersonalNoForwarding(d).added.length === 0 && applyPersonalNoForwarding(d).moved === 0, 'running it again changes nothing');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '16 Seller Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');
await api.signInDev('u-seller');
const sellerTasks = await api.listTasks(deal.id);
const sellerPi = await api.getTask(sellerTasks.find((t) => t.templateCode === 'personal_info' && t.assignedRole === 'Client-Seller' && t.mine).id);
ok(sellerPi.templateVersion === 12 && !sellerPi.fields.some((f) => f.k === 'forwarding_address'), 'a new seller Personal information task is the current version (v12, after MF-109) with no forwarding address');
const sellerFwd = sellerTasks.find((t) => t.templateCode === 'forwarding_address' && t.assignedRole === 'Client-Seller');
ok(sellerFwd, 'the seller still gets the separate Forwarding address task');
const fwdOpen = await api.getTask(sellerFwd.id);
ok(fwdOpen.fields.some((f) => f.k === 'street'), 'and it asks for the street');
const saved = await api.saveTaskForm(sellerPi.id, { full_name: 'Sara Seller', forwarding_address: 'should not be kept' });
ok(saved.formData.full_name === 'Sara Seller' && !('forwarding_address' in saved.formData), 'an old page cannot save a forwarding address on the new form');
await api.signInDev('u-buyer');
const buyerPi = await api.getTask((await api.listTasks(deal.id)).find((t) => t.templateCode === 'personal_info' && t.assignedRole === 'Client-Buyer' && t.mine).id);
ok(!buyerPi.fields.some((f) => f.k === 'forwarding_address') && buyerPi.fields.some((f) => f.k === 'current_address'), 'the buyer form is unchanged: no forwarding address (MF-074), current address stays');
await api.signInDev('u-proc');
const procView = await api.getTask(sellerPi.id);
ok(!procView.fields.some((f) => f.k === 'forwarding_address'), 'the processor sees the same form with no forwarding address');

const sql = readFileSync('supabase/migrations/20261202185000_mf108_seller_personal_no_forwarding.sql', 'utf8');
const roll = readFileSync('supabase/rollbacks/20261202185000_mf108_seller_personal_no_forwarding.sql', 'utf8');
ok(/drift: personal_info v10/.test(sql) && /task\.saved_at is null/.test(sql) && !/\bgrant\s+(select|insert|update|execute)\b/i.test(sql) && !/security definer|create (or replace )?function|policy/i.test(sql), 'the database file publishes v11 from v10, moves only untouched copies, and changes no grants, RLS or functions');
ok(/version = 11/.test(roll) && /version = 10/.test(roll) && /forwarding_address task is not touched/.test(roll), 'the rollback returns untouched copies to v10 and leaves the task alone');

console.log(fail ? fail + ' failed' : 'mf-108 no forwarding passed');
if (fail) process.exit(1);
