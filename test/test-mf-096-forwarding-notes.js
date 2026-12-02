/* MF-096: optional "Additional instructions or notes" on the seller Forwarding address task only. */
import { readFileSync } from 'node:fs';
import { TEMPLATE_DEFS, FORWARDING_V1_FIELDS, FORWARDING_NOTES_LABEL, fieldsForRole, validateForm, applyForwardingNotes } from '../js/data/templates.js';
import { intakeFormHtml } from '../js/pages/dealtaskform.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const text = (h) => String(h && h.__html != null ? h.__html : h);

const v1 = TEMPLATE_DEFS.find((t) => t.code === 'forwarding_address' && t.version === 1);
const v2 = TEMPLATE_DEFS.find((t) => t.code === 'forwarding_address' && t.version === 2);
ok(v1 && v2 && v2.roles.length === 1 && v2.roles[0] === 'Client-Seller', 'version 2 is the seller Forwarding address task');
ok(v1.fields.length === FORWARDING_V1_FIELDS.length && v1.fields.every((f, i) => f.k === FORWARDING_V1_FIELDS[i].k && f.label === FORWARDING_V1_FIELDS[i].label && f.req === FORWARDING_V1_FIELDS[i].req), 'version 1 questions and labels are unchanged');
const notes = v2.fields[v2.fields.length - 1];
ok(v2.fields.length === v1.fields.length + 1 && notes.k === 'notes' && notes.label === FORWARDING_NOTES_LABEL && notes.type === 'textarea' && notes.req === false, 'version 2 adds one optional notes question at the end');
ok(v2.fields.slice(0, -1).every((f, i) => f.label === v1.fields[i].label && f.k === v1.fields[i].k), 'the address questions keep their labels');
ok(!fieldsForRole(v2.fields, 'Client-Buyer').some((f) => f.k === 'notes') || v2.roles.includes('Client-Seller'), 'the task is still assigned to the seller');
const hoa = TEMPLATE_DEFS.filter((t) => t.code === 'hoa_info');
ok(hoa.length && hoa.every((t) => !(t.fields || []).some((f) => f.k === 'notes')) && hoa.filter((t) => t.version < 3).every((t) => !(t.fields || []).some((f) => f.label === FORWARDING_NOTES_LABEL)), 'the Forwarding address notes question is not added to Confirm HOA');

const sellerFields = fieldsForRole(v2.fields, 'Client-Seller');
const html = text(intakeFormHtml({ id: 't-fwd', status: 'todo', canFill: true, templateCode: 'forwarding_address', templateVersion: 2, assignedRole: 'Client-Seller', fields: sellerFields, formData: {} }, { page: true }));
ok(html.includes(FORWARDING_NOTES_LABEL) && html.includes('name="notes"') && html.includes('<textarea'), 'a seller sees the notes box');
ok(!html.includes(`${FORWARDING_NOTES_LABEL} <span class="req">`), 'the notes box is not marked required');
ok(html.includes('Forwarding street address') && html.includes('Best phone after closing'), 'the existing address questions are still on the form');
const filled = text(intakeFormHtml({ id: 't-fwd', status: 'todo', canFill: true, templateCode: 'forwarding_address', assignedRole: 'Client-Seller', fields: sellerFields, formData: { street: '9 Next Street', notes: 'Leave the deed with the neighbor.' } }, { page: true }));
ok(filled.includes('Leave the deed with the neighbor.') && filled.includes('9 Next Street'), 'saved notes and the street are shown again');

const blank = validateForm(sellerFields, { street: '9 Next Street', city: 'Rockville', state: 'MD', zip: '20850' }, true);
ok(!blank.errors.length && blank.data.notes === undefined, 'the task can be completed with the notes box left blank');
const kept = validateForm(sellerFields, { street: '9 Next Street', city: 'Rockville', state: 'MD', zip: '20850', notes: 'Call before mailing.' }, true);
ok(!kept.errors.length && kept.data.notes === 'Call before mailing.' && kept.data.street === '9 Next Street', 'a filled notes box is saved with the address');
const bad = validateForm(sellerFields, { street: '9 Next Street', city: 'Rockville', state: 'MD', zip: 'nope', notes: 'Call before mailing.' }, true);
ok(bad.errors.some((e) => e.k === 'zip') && bad.data.notes === 'Call before mailing.' && bad.data.street === '9 Next Street', 'a bad ZIP is rejected and the typed notes stay in the checked answers');

const d = { taskTemplates: [{ ...v1, id: 'tt-forwarding_address-v1', active: true }], tasks: [
  { id: 'saved', templateCode: 'forwarding_address', templateId: 'tt-forwarding_address-v1', templateVersion: 1, kind: 'form', status: 'todo', savedAt: 'x', formData: { street: '9 Next Street' } },
  { id: 'fresh', templateCode: 'forwarding_address', templateId: 'tt-forwarding_address-v1', templateVersion: 1, kind: 'form', status: 'todo', savedAt: null, formData: {} },
  { id: 'done', templateCode: 'forwarding_address', templateId: 'tt-forwarding_address-v1', templateVersion: 1, kind: 'form', status: 'done', savedAt: null, formData: {} },
] };
const moved = applyForwardingNotes(d);
ok(moved.added.length === 1 && moved.moved === 1, 'version 2 is added and only the untouched copy moves');
ok(d.tasks[0].templateId === 'tt-forwarding_address-v1' && d.tasks[0].formData.street === '9 Next Street', 'a copy with a saved street stays on version 1');
ok(d.tasks[1].templateVersion === 2, 'the empty to-do copy moves to version 2');
ok(d.tasks[2].templateVersion === 1, 'a finished copy stays on version 1');
ok(applyForwardingNotes(d).added.length === 0 && applyForwardingNotes(d).moved === 0, 'running it again changes nothing');

const css = readFileSync('css/portal.css', 'utf8');
ok(/@media \(max-width: 860px\)[\s\S]*\.form-grid \{ grid-template-columns: 1fr; \}/.test(css) && css.includes('textarea { resize: vertical; min-height: 44px; }'), 'on a phone the form stacks in one column and the notes box uses the existing text area');

const sql = readFileSync('supabase/migrations/20261201130000_mf096_forwarding_notes.sql', 'utf8');
const roll = readFileSync('supabase/rollbacks/20261201130000_mf096_forwarding_notes.sql', 'utf8');
ok(/Additional instructions or notes/.test(sql) && /task\.saved_at is null/.test(sql) && /drift: forwarding_address v1 is not the active version/.test(sql) && /hoa_info' and t\.active/.test(sql) && !/\bgrant\s+(select|insert|update|execute)\b/i.test(sql) && !/security definer/i.test(sql) && !/create (or replace )?function/i.test(sql), 'the database file publishes version 2 from version 1, moves only untouched copies, checks only the live HOA form, and does not change grants, RLS, or functions');
ok(/lock_timeout/.test(roll) && /version = 2/.test(roll) && /version = 1/.test(roll) && /Confirm HOA is not touched/.test(roll), 'the rollback waits at most 3 seconds, returns untouched copies to version 1, and leaves Confirm HOA alone');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '16 Seller Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.signInDev('u-buyer');
const buyerTasks = await api.listTasks(deal.id);
ok(!buyerTasks.some((t) => t.templateCode === 'forwarding_address'), 'a buyer does not get the Forwarding address task');
await api.signInDev('u-seller');
const sellerFwd = (await api.listTasks(deal.id)).find((t) => t.templateCode === 'forwarding_address' && t.assignedRole === 'Client-Seller');
ok(sellerFwd, 'the seller still has a Forwarding address task');
const opened = await api.getTask(sellerFwd.id);
ok(opened.templateVersion === 2 && opened.fields.some((f) => f.k === 'notes' && f.label === FORWARDING_NOTES_LABEL && !f.req), 'the seller form is version 2 and the notes question is not required');
ok(opened.fields.some((f) => f.label === 'Forwarding street address') && !opened.fields.some((f) => f.k === 'confirm_hoa'), 'the address questions are still there and this is not the HOA task');
const address = { street: '9 Next Street', unit: '2', city: 'Rockville', state: 'md', zip: '20850', phone_after: '3015550199', notes: 'Leave packages with the neighbor.' };
await api.saveTaskForm(sellerFwd.id, address, { complete: false });
const again = await api.getTask(sellerFwd.id);
ok(again.formData.notes === 'Leave packages with the neighbor.' && again.formData.street === '9 Next Street' && again.formData.state === 'MD' && again.formData.phone_after === '301-555-0199', 'saving and opening the task again keeps the notes and the address');
let threw = false;
try { await api.saveTaskForm(sellerFwd.id, { ...address, zip: 'nope', notes: 'A different note that should not replace the saved one.' }, { complete: true }); }
catch (e) { threw = /ZIP/.test(e.message); }
ok(threw, 'a bad ZIP tells the seller to fix the ZIP');
const afterFail = await api.getTask(sellerFwd.id);
ok(afterFail.formData.notes === 'Leave packages with the neighbor.' && afterFail.formData.street === '9 Next Street' && afterFail.formData.zip === '20850', 'a failed save keeps the address and the notes already stored');
await api.saveTaskForm(sellerFwd.id, { street: '9 Next Street', city: 'Rockville', state: 'MD', zip: '20850' }, { complete: true });
const done = await api.getTask(sellerFwd.id);
ok(done.status === 'done' && done.formData.notes === undefined && done.formData.street === '9 Next Street', 'the seller can mark the task complete with the notes box blank');
await api.signInDev('u-proc');
const asProc = await api.getTask(sellerFwd.id);
ok(asProc.fields.some((f) => f.k === 'notes') && asProc.formData.street === '9 Next Street', 'a processor can still open the seller task');
const sellerHoa = (await api.listTasks(deal.id)).find((t) => t.templateCode === 'hoa_info' && t.assignedRole === 'Client-Seller');
const hoaOpen = await api.getTask(sellerHoa.id);
ok(hoaOpen.templateVersion === 3 && hoaOpen.fields.some((f) => f.k === 'hoa_notes') && !hoaOpen.fields.some((f) => f.k === 'notes'), 'Confirm HOA keeps its own notes question and does not show the Forwarding address notes box');

console.log(fail ? fail + ' failed' : 'mf-096 forwarding notes passed');
if (fail) process.exit(1);
