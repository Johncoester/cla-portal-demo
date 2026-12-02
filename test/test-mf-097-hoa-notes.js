/* MF-097 (Matt, Dec 1 2026): Confirm HOA Information gets an optional notes box. Forwarding address stays version 2. */
import { readFileSync } from 'node:fs';
import { TEMPLATE_DEFS, HOA_NOTES_LABEL, fieldsForRole, validateForm, applyHoaInfoV3, applySellerTasks } from '../js/data/templates.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { intakeFormHtml } from '../js/pages/dealtaskform.js';
import { toText } from '../js/ui.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

const v2 = TEMPLATE_DEFS.find((t) => t.code === 'hoa_info' && t.version === 2);
const v3 = TEMPLATE_DEFS.find((t) => t.code === 'hoa_info' && t.version === 3);
ok(v3 && v2 && v3.title === 'Confirm HOA Information', 'hoa_info v3 is the same Confirm HOA Information task');
ok(!v2.fields.some((f) => f.k === 'hoa_notes') && v3.fields.length === v2.fields.length + 1, 'v3 adds one field and leaves v2 unchanged');
const notes = v3.fields.find((f) => f.k === 'hoa_notes');
ok(notes && notes.label === HOA_NOTES_LABEL && notes.type === 'textarea' && notes.req === false, 'the new field is an optional textarea labeled Additional instructions or notes');
ok(fieldsForRole(v3.fields, 'Client-Seller').some((f) => f.k === 'hoa_notes'), 'a seller copy shows the notes field');
ok(v3.roles.length === 1 && v3.roles[0] === 'Client-Seller' && !v3.roles.includes('Client-Buyer'), 'the task stays seller-only');

const fwds = TEMPLATE_DEFS.filter((t) => t.code === 'forwarding_address');
ok(fwds.some((t) => t.version === 2) && fwds.every((t) => !(t.fields || []).some((f) => f.k === 'hoa_notes')), 'Forwarding address stays version 2 and does not get the HOA notes field');

const hoaAnswers = { association_name: 'Oak HOA', assoc_type: 'HOA', dues_amount: '120', payment_schedule: 'Monthly', confirm_hoa: true };
const withoutNotes = validateForm(v3.fields, hoaAnswers, true);
ok(withoutNotes.errors.length === 0 && withoutNotes.data.hoa_notes === undefined, 'the notes box is not required to mark the task complete');
const withNotes = validateForm(v3.fields, { ...hoaAnswers, hoa_notes: '  Gate code is 1234.  ' }, false);
ok(withNotes.errors.length === 0 && withNotes.data.hoa_notes === 'Gate code is 1234.', 'a note is kept, with extra spaces trimmed');
const badEmail = validateForm(v3.fields, { ...hoaAnswers, contact_email: 'not-an-email', hoa_notes: 'Keep this' }, false);
ok(badEmail.errors.some((e) => /email/i.test(e.msg)), 'a bad management email is still rejected');
const noHoa = validateForm(v3.fields, { none: true, hoa_notes: 'There used to be an HOA.' }, true);
ok(noHoa.errors.length === 0 && noHoa.data.hoa_notes === undefined && noHoa.data.none === true, 'ticking No HOA still hides the notes box with the other questions');

const d = { taskTemplates: [{ ...v2, id: 'tt-hoa_info-v2', active: true }], tasks: [
  { id: 'saved', templateCode: 'hoa_info', templateId: 'tt-hoa_info-v2', kind: 'form', status: 'todo', savedAt: 'x', formData: { association_name: 'Saved HOA' } },
  { id: 'fresh', templateCode: 'hoa_info', templateId: 'tt-hoa_info-v2', kind: 'form', status: 'todo', savedAt: null, formData: {} },
  { id: 'done', templateCode: 'hoa_info', templateId: 'tt-hoa_info-v2', kind: 'form', status: 'done', savedAt: null, formData: {} },
] };
const moved = applyHoaInfoV3(d);
ok(moved.added.length === 1 && moved.moved === 1, 'v3 is added and only the untouched to-do copy moves');
ok(d.tasks[0].templateId === 'tt-hoa_info-v2' && d.tasks[0].formData.association_name === 'Saved HOA', 'a copy with saved answers stays on v2');
ok(d.tasks[1].templateVersion === 3, 'the empty to-do copy moves to v3');
ok(d.tasks[2].templateVersion !== 3, 'a finished copy stays on its version');
ok(applyHoaInfoV3(d).added.length === 0 && applyHoaInfoV3(d).moved === 0, 'running it again changes nothing');

const onlyV1 = { taskTemplates: [{ ...TEMPLATE_DEFS.find((t) => t.code === 'hoa_info' && t.version === 1), id: 'tt-hoa_info-v1', active: true }], tasks: [
  { id: 'old', templateCode: 'hoa_info', templateId: 'tt-hoa_info-v1', kind: 'form', status: 'todo', savedAt: null, formData: {} },
] };
applySellerTasks(onlyV1);
const afterSeller = applyHoaInfoV3(onlyV1);
ok(afterSeller.added.length === 1 && onlyV1.tasks[0].templateVersion === 3, 'an untouched v1 copy moves up to v3 after the v2 publish');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '19 HOA Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.addParticipant(deal.id, 'c-lagent', 'Listing Agent');
await api.addParticipant(deal.id, 'c-bagent', 'Buyer Agent');

await api.signInDev('u-seller');
const sellerTasks = await api.listTasks(deal.id);
const sellerHoa = sellerTasks.find((t) => t.templateCode === 'hoa_info' && t.assignedRole === 'Client-Seller' && t.mine);
ok(sellerHoa && sellerHoa.title === 'Confirm HOA Information', 'the seller still has Confirm HOA Information');
const sellerOpen = await api.getTask(sellerHoa.id);
ok(sellerOpen.templateVersion === 3 && sellerOpen.fields.some((f) => f.k === 'hoa_notes' && f.label === HOA_NOTES_LABEL && !f.req), 'the seller form shows the optional notes field');
const html = toText(intakeFormHtml(sellerOpen, { page: true, state: 'MD' }));
const at = html.indexOf('data-k="hoa_notes"');
const notesHtml = at < 0 ? '' : html.slice(Math.max(0, at - 40), at + 320);
ok(notesHtml.includes('class="span2 fld"') && notesHtml.includes('Additional instructions or notes') && notesHtml.includes('<textarea') && notesHtml.includes('name="hoa_notes"') && notesHtml.includes('maxlength="2000"'), 'the notes box uses the same full-width textarea as other task notes');
ok(!notesHtml.includes('class="req"') && !/required/.test(notesHtml), 'the notes box is not marked required');

const saved = await api.saveTaskForm(sellerHoa.id, { ...hoaAnswers, contact_email: 'hank.hoa@example.test', hoa_notes: 'Please call the manager before ordering the letter.' });
ok(saved.formData.hoa_notes === 'Please call the manager before ordering the letter.' && saved.formData.association_name === 'Oak HOA' && saved.formData.confirm_hoa === true, 'notes save with the other HOA answers');
const again = await api.getTask(sellerHoa.id);
ok(again.formData.hoa_notes === 'Please call the manager before ordering the letter.' && again.formData.dues_amount === '120', 'opening the task again keeps the notes and the other answers');

let blocked = '';
try {
  await api.saveTaskForm(sellerHoa.id, { ...hoaAnswers, contact_email: 'not-an-email', hoa_notes: 'This note must not replace the saved one.' });
} catch (e) { blocked = e.message; }
ok(/email/i.test(blocked), 'a bad email tells the seller to fix the email');
const kept = await api.getTask(sellerHoa.id);
ok(kept.formData.hoa_notes === 'Please call the manager before ordering the letter.' && kept.formData.association_name === 'Oak HOA' && kept.formData.contact_email === 'hank.hoa@example.test', 'a failed save keeps the notes and the other answers');

const done = await api.saveTaskForm(sellerHoa.id, { ...hoaAnswers, contact_email: 'hank.hoa@example.test' }, { complete: true });
ok(done.status === 'done' && done.formData.hoa_notes === undefined && done.formData.confirm_hoa === true, 'the seller can finish Confirm HOA without typing notes');

await api.signInDev('u-buyer');
const buyerTasks = await api.listTasks(deal.id);
ok(!buyerTasks.some((t) => t.templateCode === 'hoa_info'), 'a buyer does not get Confirm HOA Information');
const buyerPi = buyerTasks.find((t) => t.templateCode === 'personal_info' && t.assignedRole === 'Client-Buyer' && t.mine);
const buyerOpen = await api.getTask(buyerPi.id);
ok(buyerOpen && buyerOpen.fields.some((f) => f.k === 'current_address') && !buyerOpen.fields.some((f) => f.k === 'hoa_notes'), 'the buyer Personal information form still opens and has no HOA notes field');

await api.signInDev('u-proc');
const procOpen = await api.getTask(sellerHoa.id);
ok(procOpen.fields.some((f) => f.k === 'hoa_notes'), 'the processor still opens the seller HOA task and sees the notes');
const procFwd = (await api.listTasks(deal.id)).find((t) => t.templateCode === 'forwarding_address' && t.assignedRole === 'Client-Seller');
const fwdOpen = await api.getTask(procFwd.id);
ok(fwdOpen && fwdOpen.templateVersion === 2 && !fwdOpen.fields.some((f) => f.k === 'hoa_notes') && fwdOpen.fields.some((f) => f.k === 'notes'), 'the seller Forwarding address task stays version 2, with its own notes question and not the HOA notes field');

await api.signInDev('u-lagent');
const agentTasks = await api.listTasks(deal.id);
ok(!agentTasks.some((t) => t.templateCode === 'hoa_info'), 'the listing agent still does not see the seller HOA task in their own list');
const agentComm = agentTasks.find((t) => t.templateCode === 'commissions' && t.mine);
const agentCommOpen = await api.getTask(agentComm.id);
ok(agentCommOpen && agentCommOpen.fields.some((f) => f.k === 'brokerage') && !agentCommOpen.fields.some((f) => f.k === 'hoa_notes'), 'the listing agent commission form still opens and has no HOA notes field');
await api.signInDev('u-bagent');
const buyerAgentTasks = await api.listTasks(deal.id);
ok(!buyerAgentTasks.some((t) => t.templateCode === 'hoa_info'), 'the buyer agent does not get Confirm HOA Information');
const buyerAgentComm = buyerAgentTasks.find((t) => t.templateCode === 'commissions' && t.mine);
ok(buyerAgentComm && (await api.getTask(buyerAgentComm.id)).fields.some((f) => f.k === 'license_id'), 'the buyer agent commission form still opens');

const css = readFileSync('css/portal.css', 'utf8');
ok(/@media \(max-width: 860px\)[\s\S]*\.form-grid \{ grid-template-columns: 1fr; \}/.test(css), 'the task form stacks to one column on a phone, so the notes box uses the full width');

const sql = readFileSync('supabase/migrations/20261201210000_mf097_hoa_notes.sql', 'utf8');
const roll = readFileSync('supabase/rollbacks/20261201210000_mf097_hoa_notes.sql', 'utf8');
ok(/Additional instructions or notes/.test(sql) && /hoa_info v2 is not the active version/.test(sql) && /task\.saved_at is null/.test(sql) && /forwarding_address/.test(sql), 'the database file publishes the notes field from v2 and moves only untouched copies');
ok(!/\bgrant\s+(select|insert|update|execute)\b/i.test(sql) && !/create policy/i.test(sql) && !/security definer/i.test(sql) && !/create or replace function/i.test(sql), 'the database file does not change grants, RLS, or functions');
ok(/version = 3/.test(roll) && /version = 2/.test(roll) && /Forwarding address is not touched/.test(roll) && /lock_timeout = '3s'/.test(roll), 'the rollback returns untouched copies to v2, leaves Forwarding address alone, and does not wait forever for a lock');

console.log(fail ? fail + ' failed' : 'mf-097 hoa notes passed');
if (fail) process.exit(1);
