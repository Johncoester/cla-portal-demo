/* MF-106 (Matt Landsberg, Portal Feedback Dec 2 2026, confirmed Dec 2 2026 11:20 AM ET, Gmail 1a2378f2929feda0). Fake data only.
 * Seller Outstanding Mortgage Information gets a REQUIRED Yes/No: "Are there any other mortgages or HELOCs on the property?".
 * No follow-up questions when the answer is Yes. mortgage_info v3 = v2 plus that one select. */
import { readFileSync } from 'node:fs';
import { TEMPLATE_DEFS, OTHER_MORTGAGES_LABEL, fieldsForRole, validateForm, applyMortgageInfoV3, applySellerTasks } from '../js/data/templates.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { intakeFormHtml } from '../js/pages/dealtaskform.js';
import { toText } from '../js/ui.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

const v2 = TEMPLATE_DEFS.find((t) => t.code === 'mortgage_info' && t.version === 2);
const v3 = TEMPLATE_DEFS.find((t) => t.code === 'mortgage_info' && t.version === 3);
ok(v3 && v2 && v3.title === 'Outstanding Mortgage Information' && v3.roles.length === 1 && v3.roles[0] === 'Client-Seller', 'mortgage_info v3 is the same seller-only Outstanding Mortgage Information task');
ok(!v2.fields.some((f) => f.k === 'other_mortgages') && v3.fields.length === v2.fields.length + 1, 'v3 adds exactly one field and leaves v2 unchanged');
const q = v3.fields.find((f) => f.k === 'other_mortgages');
ok(q && q.label === 'Are there any other mortgages or HELOCs on the property?' && q.label === OTHER_MORTGAGES_LABEL && q.type === 'select' && q.req === true && q.opts.join('|') === 'Yes|No', 'the new field is a required Yes/No with Matt\'s wording');
ok(!q.when && v3.fields.filter((f) => f.when).length === 0 && v3.fields.length === 3, 'there is no follow-up question when the answer is Yes');
ok(fieldsForRole(v3.fields, 'Client-Seller').some((f) => f.k === 'other_mortgages'), 'a seller copy shows the question');

// Validation: required when completing; not required when saving progress or when "No mortgage" is ticked
const list = JSON.stringify([{ lender: 'Bank of Example (fake)', loan_number: '123456', loan_type: 'First' }]);
const blank = validateForm(v3.fields, { mortgages: list }, true);
ok(blank.errors.some((e) => e.k === 'other_mortgages'), 'completing the task without answering the Yes/No is refused');
ok(validateForm(v3.fields, { mortgages: list }, false).errors.length === 0, 'saving progress without it is fine');
ok(validateForm(v3.fields, { mortgages: list, other_mortgages: 'Yes' }, true).errors.length === 0, 'Yes completes the task, with no follow-up asked');
ok(validateForm(v3.fields, { mortgages: list, other_mortgages: 'No' }, true).errors.length === 0, 'No completes the task');
ok(validateForm(v3.fields, { mortgages: list, other_mortgages: 'Maybe' }, true).errors.some((e) => e.k === 'other_mortgages'), 'only Yes or No is accepted');
const none = validateForm(v3.fields, { none: true, other_mortgages: 'Yes' }, true);
ok(none.errors.length === 0 && none.data.other_mortgages === undefined && none.data.none === true, 'ticking "No mortgage on this property" hides the Yes/No and does not ask it');

// Publish rule (mock of the SQL): only untouched to-do copies move to v3
const d = { taskTemplates: [{ ...v2, id: 'tt-mortgage_info-v2', active: true }], tasks: [
  { id: 'saved', templateCode: 'mortgage_info', templateId: 'tt-mortgage_info-v2', kind: 'form', status: 'todo', savedAt: 'x', formData: { mortgages: list } },
  { id: 'fresh', templateCode: 'mortgage_info', templateId: 'tt-mortgage_info-v2', kind: 'form', status: 'todo', savedAt: null, formData: {} },
  { id: 'done', templateCode: 'mortgage_info', templateId: 'tt-mortgage_info-v2', kind: 'form', status: 'done', savedAt: null, formData: {} },
] };
const moved = applyMortgageInfoV3(d);
ok(moved.added.length === 1 && moved.moved === 1, 'v3 is added and only the untouched to-do copy moves');
ok(d.tasks[0].templateId === 'tt-mortgage_info-v2' && d.tasks[0].formData.mortgages === list, 'a copy with saved answers stays on v2, with its answers');
ok(d.tasks[1].templateVersion === 3, 'the empty to-do copy moves to v3');
ok(d.tasks[2].templateVersion !== 3, 'a finished copy stays on its version');
ok(applyMortgageInfoV3(d).added.length === 0 && applyMortgageInfoV3(d).moved === 0, 'running it again changes nothing');
const onlyV1 = { taskTemplates: [{ ...TEMPLATE_DEFS.find((t) => t.code === 'mortgage_info' && t.version === 1), id: 'tt-mortgage_info-v1', active: true }], tasks: [
  { id: 'old', templateCode: 'mortgage_info', templateId: 'tt-mortgage_info-v1', kind: 'form', status: 'todo', savedAt: null, formData: {} },
] };
applySellerTasks(onlyV1);
applyMortgageInfoV3(onlyV1);
ok(onlyV1.tasks[0].templateVersion === 3, 'an untouched v1 copy moves up to v3 after the v2 publish');

// The seller's form and the roles that use it
const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '23 Mortgage Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.addParticipant(deal.id, 'c-lagent', 'Listing Agent');
await api.signInDev('u-seller');
const mort = (await api.listTasks(deal.id)).find((t) => t.templateCode === 'mortgage_info' && t.mine);
const open = await api.getTask(mort.id);
// MF-115 (rule 5): a new copy now opens on v4, which keeps this question unchanged and adds optional payoff sections. v3 or newer is the check.
ok(open.templateVersion >= 3 && open.fields.some((f) => f.k === 'other_mortgages' && f.req), 'a new seller copy opens on v3 or newer with the required question');
const html = toText(intakeFormHtml(open, { page: true, state: 'MD' }));
const at = html.indexOf('data-k="other_mortgages"');
const qHtml = at < 0 ? '' : html.slice(at, at + 420);
ok(qHtml.includes('Are there any other mortgages or HELOCs on the property?') && qHtml.includes('<select name="other_mortgages">') && qHtml.includes('>Yes<') && qHtml.includes('>No<') && html.indexOf('data-mortgages') < at, 'the form shows the Yes/No dropdown after the mortgage list');
let refused = '';
try { await api.saveTaskForm(mort.id, { mortgages: list }, { complete: true }); } catch (e) { refused = e.message; }
ok(!!refused, 'Mark complete without the Yes/No is refused');
const progress = await api.saveTaskForm(mort.id, { mortgages: list });
ok(progress.status !== 'done' && JSON.parse(progress.formData.mortgages)[0].lender === 'Bank of Example (fake)', 'Save progress keeps the mortgage list');
const done = await api.saveTaskForm(mort.id, { mortgages: list, other_mortgages: 'Yes' }, { complete: true });
ok(done.status === 'done' && done.formData.other_mortgages === 'Yes', 'with Yes answered the task completes and the answer is saved');
await api.signInDev('u-proc');
const procOpen = await api.getTask(mort.id);
ok(procOpen.formData.other_mortgages === 'Yes' && procOpen.fields.some((f) => f.k === 'other_mortgages'), 'the processor opens the same task and sees the answer');
const procHtml = toText(intakeFormHtml({ ...procOpen, status: 'done' }, { page: true, doneReadOnly: true, state: 'MD' }));
ok(procHtml.includes('Are there any other mortgages or HELOCs on the property?') && procHtml.includes('Yes'), 'the read-only view lists the question and its answer');
await api.signInDev('u-buyer');
ok(!(await api.listTasks(deal.id)).some((t) => t.templateCode === 'mortgage_info'), 'a buyer does not get the Outstanding Mortgage task');
await api.signInDev('u-lagent');
ok(!(await api.listTasks(deal.id)).some((t) => t.templateCode === 'mortgage_info' && t.mine && t.assignedRole === 'Client-Seller'), 'the listing agent is not asked the seller question as their own task');
const buyerLender = TEMPLATE_DEFS.filter((t) => t.code === 'lender_info');
ok(buyerLender.every((t) => !t.fields.some((f) => f.k === 'other_mortgages')), 'the buyer Lender task does not get the question');

// The database file: publishes v3 from v2 only, moves only untouched copies, has a rollback and a readback
const sql = readFileSync('supabase/migrations/20261202233000_mf106_other_mortgages.sql', 'utf8');
const roll = readFileSync('supabase/rollbacks/20261202233000_mf106_other_mortgages.sql', 'utf8');
ok(/Are there any other mortgages or HELOCs on the property\?/.test(sql) && /"req":true/.test(sql) && /"opts":\["Yes","No"\]/.test(sql) && !/"when"/.test(sql), 'the database file adds the required Yes/No with no follow-up condition');
ok(/drift: mortgage_info v2 is not the active version/.test(sql) && /task\.saved_at is null/.test(sql) && /form_data, '\{\}'::jsonb\) = '\{\}'::jsonb/.test(sql) && /lock_timeout/.test(sql), 'it checks for drift and moves only untouched to-do copies');
ok(/do \$readback\$/.test(sql) && /readback: mortgage_info v3 is not active/.test(sql), 'it ends with a readback that raises if v3 is wrong');
ok(!/create (or replace )?function|create policy|alter policy|grant |drop /i.test(sql), 'it adds no function or policy and drops nothing');
ok(/active = true where code = 'mortgage_info' and version = 2/.test(roll) && /version = 3 and task\.template_version = 3|task\.template_version = 3/.test(roll) && !/delete\s+from/i.test(roll), 'the rollback makes v2 active again and deletes nothing');

console.log(fail ? fail + ' failed' : 'mf-106 other mortgages passed');
if (fail) process.exit(1);
