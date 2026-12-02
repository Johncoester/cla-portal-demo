/* MF-109 (Matt Landsberg, Dec 2 2026, Gmail 1a2378f2929feda0): Personal information no longer asks "Leaving town before closing?",
 * for sellers and buyers. The "Travel dates" follow-up only showed when Leaving town was Yes, so it goes too.
 * The seller In-state resident? question (MF-042) and every other question stay. Fake data only. */
import { readFileSync } from 'node:fs';
import { TEMPLATE_DEFS, fieldsForRole, applyPersonalNoLeavingTown } from '../js/data/templates.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const GONE = ['leaving_town', 'travel_dates'];

const v11 = TEMPLATE_DEFS.find((t) => t.code === 'personal_info' && t.version === 11);
const v12 = TEMPLATE_DEFS.find((t) => t.code === 'personal_info' && t.version === 12);
ok(v11 && v12, 'personal_info v12 is published next to v11');
ok(v11.fields.some((f) => f.k === 'leaving_town') && v11.fields.some((f) => f.k === 'travel_dates'), 'v11 is untouched and still has both questions');
ok(!v12.fields.some((f) => GONE.includes(f.k)), 'v12 has neither Leaving town nor Travel dates');
ok(v12.fields.length === v11.fields.length - 2, 'v12 has exactly two questions fewer than v11');
ok(JSON.stringify(v12.fields) === JSON.stringify(v11.fields.filter((f) => !GONE.includes(f.k))), 'every other question is kept, in the same order and unchanged');
// Travel dates only appears under Leaving town, so removing both leaves nothing dangling.
const dependsOnGone = v12.fields.filter((f) => f.when && GONE.includes(f.when[0]));
ok(dependsOnGone.length === 0, 'no remaining question depends on Leaving town');
ok(v11.fields.filter((f) => f.when && f.when[0] === 'leaving_town').map((f) => f.k).join() === 'travel_dates', 'Travel dates was the only follow-up to Leaving town');
for (const role of ['Client-Seller', 'Client-Buyer']) ok(!fieldsForRole(v12.fields, role).some((f) => GONE.includes(f.k)), `${role} does not see Leaving town on v12`);
ok(fieldsForRole(v12.fields, 'Client-Seller').some((f) => f.k === 'in_state'), 'the seller In-state resident? question stays (MF-042)');
ok(!v12.fields.some((f) => f.k === 'forwarding_address'), 'the forwarding address stays off (MF-108)');
for (const k of ['divorce', 'primary_residence', 'survey', 'md_first_time', 'homestead', 'water_provider']) ok(v12.fields.some((f) => f.k === k), `${k} stays`);

const d = { taskTemplates: [{ ...v11, id: 'tt-personal_info-v11', active: true }], tasks: [
  { id: 'saved', templateCode: 'personal_info', templateId: 'tt-personal_info-v11', templateVersion: 11, kind: 'form', status: 'todo', savedAt: 'x', formData: { leaving_town: 'Yes', travel_dates: 'Dec 1 to Dec 4' } },
  { id: 'fresh', templateCode: 'personal_info', templateId: 'tt-personal_info-v11', templateVersion: 11, kind: 'form', status: 'todo', savedAt: null, formData: {} },
  { id: 'done', templateCode: 'personal_info', templateId: 'tt-personal_info-v11', templateVersion: 11, kind: 'form', status: 'done', savedAt: null, formData: {} },
] };
const r = applyPersonalNoLeavingTown(d);
ok(r.added.length === 1 && r.moved === 1, 'v12 is added and only the untouched copy moves');
ok(d.tasks[0].templateId === 'tt-personal_info-v11' && d.tasks[0].formData.travel_dates === 'Dec 1 to Dec 4', 'a copy with saved answers stays on v11 and keeps them');
ok(d.tasks[1].templateVersion === 12, 'the empty to-do copy moves to v12');
ok(d.tasks[2].templateVersion === 11, 'a finished copy stays on v11');
ok(applyPersonalNoLeavingTown(d).added.length === 0 && applyPersonalNoLeavingTown(d).moved === 0, 'running it again changes nothing');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '17 Seller Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');
await api.signInDev('u-seller');
const sellerTasks = await api.listTasks(deal.id);
const sellerPi = await api.getTask(sellerTasks.find((t) => t.templateCode === 'personal_info' && t.assignedRole === 'Client-Seller' && t.mine).id);
ok(sellerPi.templateVersion === 12 && !sellerPi.fields.some((f) => GONE.includes(f.k)), 'a new seller Personal information task is v12 with no Leaving town or Travel dates');
ok(sellerPi.fields.some((f) => f.k === 'in_state') && sellerPi.fields.some((f) => f.k === 'current_address'), 'the seller still has In-state resident? and the current address');
const saved = await api.saveTaskForm(sellerPi.id, { full_name: 'Sara Seller', leaving_town: 'Yes', travel_dates: 'should not be kept' });
ok(saved.formData.full_name === 'Sara Seller' && !('leaving_town' in saved.formData) && !('travel_dates' in saved.formData), 'an old page cannot save Leaving town or Travel dates on the new form');
await api.signInDev('u-buyer');
const buyerPi = await api.getTask((await api.listTasks(deal.id)).find((t) => t.templateCode === 'personal_info' && t.assignedRole === 'Client-Buyer' && t.mine).id);
ok(buyerPi.templateVersion === 12 && !buyerPi.fields.some((f) => GONE.includes(f.k)) && buyerPi.fields.some((f) => f.k === 'divorce'), 'the buyer form has no Leaving town and keeps the other buyer questions');
await api.signInDev('u-proc');
const procView = await api.getTask(sellerPi.id);
ok(!procView.fields.some((f) => GONE.includes(f.k)), 'the processor sees the same form without Leaving town');

const sql = readFileSync('supabase/migrations/20261202215000_mf109_personal_no_leaving_town.sql', 'utf8');
const roll = readFileSync('supabase/rollbacks/20261202215000_mf109_personal_no_leaving_town.sql', 'utf8');
ok(/drift: personal_info v11/.test(sql) && /task\.saved_at is null/.test(sql) && !/\bgrant\s+(select|insert|update|execute)\b/i.test(sql) && !/security definer|create (or replace )?function|policy/i.test(sql), 'the database file publishes v12 from v11, moves only untouched copies, and changes no grants, RLS or functions');
ok(/version = 12/.test(roll) && /version = 11/.test(roll), 'the rollback returns untouched copies to v11');

console.log(fail ? fail + ' failed' : 'mf-109 no leaving town passed');
if (fail) process.exit(1);
