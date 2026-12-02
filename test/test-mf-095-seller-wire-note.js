/* MF-095 (Matt Landsberg, Portal Feedback Dec 1 2026, confirmed 3:16 PM ET):
 * the $5,000 wire sentence is gone from a new seller proceeds form and still on v2 and v3.
 * Buyer cash-to-close wording is not changed. Fake data only. */
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { intakeFormHtml } from '../js/pages/dealtaskform.js';
import { toText } from '../js/ui.js';
import { TEMPLATE_DEFS, applySellerProceedsV4, PROCEEDS_WIRE_NOTE, PROCEEDS_METHOD_V3, PROCEEDS_STATEMENT_V3 } from '../js/data/templates.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const NOTE = 'Proceeds of $5,000.00 or more must be sent by wire transfer.';

const sp2 = TEMPLATE_DEFS.find((t) => t.code === 'seller_proceeds' && t.version === 2);
const sp3 = TEMPLATE_DEFS.find((t) => t.code === 'seller_proceeds' && t.version === 3);
const sp4 = TEMPLATE_DEFS.find((t) => t.code === 'seller_proceeds' && t.version === 4);
ok(sp2 && sp3 && sp4, 'seller_proceeds v2, v3 and v4 are all defined');
ok(sp2.fields.some((f) => f.k === 'proceeds_wire_note' && f.text === PROCEEDS_WIRE_NOTE), 'v2 still has the wire note');
ok(sp3.fields.some((f) => f.k === 'proceeds_wire_note' && f.text === NOTE), 'v3 still has the wire note');
ok(!sp4.fields.some((f) => f.k === 'proceeds_wire_note' || (f.text || '').includes('5,000')), 'v4 does not have the wire note or any $5,000 sentence');
ok(sp4.fields.map((f) => f.k).join(',') === sp3.fields.filter((f) => f.k !== 'proceeds_wire_note').map((f) => f.k).join(','), 'v4 is v3 minus that one field, in the same order');
ok(sp4.fields.find((f) => f.k === 'method').label === PROCEEDS_METHOD_V3, 'the method label is unchanged');
ok(sp4.fields.find((f) => f.k === 'proceeds_statement').text === PROCEEDS_STATEMENT_V3, 'the acknowledgment text is unchanged');
ok(sp4.fields.find((f) => f.k === 'proceeds_ack').req === true, 'the checkbox is still required');
ok(sp4.fields.find((f) => f.k === 'notes').label === sp3.fields.find((f) => f.k === 'notes').label, 'the notes label is unchanged (MF-094)');
ok(!sp4.fields.some((f) => f.k === 'bank_address' || f.k === 'bank_street'), 'no bank address field was added (MF-092)');

const carrying = [];
for (const t of TEMPLATE_DEFS) {
  for (const f of t.fields || []) {
    const blob = `${f.k} ${f.label} ${f.text || ''}`;
    if (/5,000\.00 or more|proceeds_wire_note/.test(blob)) carrying.push(`${t.code} v${t.version}`);
  }
}
ok([...new Set(carrying)].sort().join(',') === 'seller_proceeds v2,seller_proceeds v3', 'no buyer template, and no other seller version, carries the sentence');

const buyerSurfaces = ['js/pages/theme-cards.js', 'js/pages/dealaccounting-cd.js', 'js/pages/dealaccounting-charges.js', 'js/pages/deal.js'];
for (const file of buyerSurfaces) {
  ok(!readFileSync(file, 'utf8').includes(NOTE), `${file} does not contain the seller wire sentence`);
}

const d = { taskTemplates: [{ ...sp3, id: 'tt-seller_proceeds-v3', active: true, version: 3 }], tasks: [
  { id: 'saved', templateCode: 'seller_proceeds', templateId: 'tt-seller_proceeds-v3', templateVersion: 3, kind: 'form', status: 'todo', savedAt: 'x', formData: { method: 'Wire transfer', bank_name: 'Test Bank' } },
  { id: 'progress', templateCode: 'seller_proceeds', templateId: 'tt-seller_proceeds-v3', templateVersion: 3, kind: 'form', status: 'in_progress', savedAt: 'x', formData: { method: 'Check sent by FedEx' } },
  { id: 'fresh', templateCode: 'seller_proceeds', templateId: 'tt-seller_proceeds-v3', templateVersion: 3, kind: 'form', status: 'todo', savedAt: null, formData: {} },
] };
const moved = applySellerProceedsV4(d);
ok(moved.added.length === 1 && moved.moved === 1, 'v4 is published and only the untouched copy moves');
ok(d.tasks[0].templateId === 'tt-seller_proceeds-v3' && d.tasks[0].formData.bank_name === 'Test Bank', 'a copy with answers stays on v3');
ok(d.tasks[1].templateVersion === 3 && d.tasks[1].formData.method === 'Check sent by FedEx', 'an in-progress copy stays on v3');
ok(d.tasks[2].templateVersion === 4, 'the empty to-do moves to v4');
const published = d.taskTemplates.find((t) => t.version === 4);
ok(published && !published.fields.some((f) => f.text === NOTE) && d.taskTemplates.find((t) => t.version === 3).fields.some((f) => f.text === NOTE), 'the published v4 drops the sentence and v3 keeps it');
ok(applySellerProceedsV4(d).added.length === 0 && applySellerProceedsV4(d).moved === 0, 'running it again changes nothing');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '4 Seller Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');
await api.signInDev('u-seller');
const sellerTasks = await api.listTasks(deal.id);
const proceeds = await api.getTask(sellerTasks.find((t) => t.templateCode === 'seller_proceeds' && t.mine).id);
const sellerHtml = toText(intakeFormHtml({ ...proceeds, canFill: true }, { page: true, state: 'MD' }));
ok(proceeds.templateVersion === 5 && !sellerHtml.includes(NOTE), 'the seller form does not show the wire sentence');
ok(sellerHtml.includes('SELLER OF RECORD') && sellerHtml.includes('I acknowledge and understand the above statement.'), 'the seller still sees the acknowledgment');
const partial = await api.saveTaskForm(proceeds.id, { method: 'Check at settlement', settlement_ack: true, notes: 'Call me first' }, { complete: false });
ok(partial.formData.notes === 'Call me first' && partial.status !== 'done', 'save progress keeps the notes and does not finish the task');
let blocked = '';
try { await api.saveTaskForm(proceeds.id, { method: 'Check at settlement', settlement_ack: true, notes: 'Call me first' }, { complete: true }); } catch (e) { blocked = e.message; }
ok(blocked.includes('I acknowledge'), 'leaving the acknowledgment unticked is refused');
const keptAnswers = await api.getTask(proceeds.id);
ok(keptAnswers.status !== 'done' && keptAnswers.formData.method === 'Check at settlement' && keptAnswers.formData.notes === 'Call me first', 'a failed submit keeps the saved answers');

await api.signInDev('u-buyer');
const buyerTasks = await api.listTasks(deal.id);
const buyerBlobs = [];
for (const t of buyerTasks.filter((t) => t.mine)) {
  const open = await api.getTask(t.id);
  buyerBlobs.push(toText(intakeFormHtml({ ...open, canFill: true }, { page: true, state: 'MD' })));
}
ok(buyerBlobs.length > 0 && buyerBlobs.every((html) => !html.includes(NOTE) && !html.includes('proceeds_wire_note')), 'buyer tasks do not show the seller wire sentence');

const sql = readFileSync('supabase/migrations/20261201120000_mf095_seller_wire_note.sql', 'utf8');
const roll = readFileSync('supabase/rollbacks/20261201120000_mf095_seller_wire_note.sql', 'utf8');
ok(/seller_proceeds v3 is not the active version/.test(sql) && /task\.saved_at is null/.test(sql) && /proceeds_wire_note/.test(sql) && !/\bgrant\s+(select|insert|update|execute)\b/i.test(sql) && !/security definer/i.test(sql) && !/create (or replace )?function/i.test(sql) && !/validate_form/i.test(sql), 'the database file publishes v4 from v3, moves only untouched copies, and does not change grants, RLS, functions or the validator');
ok(/version = 4/.test(roll) && /version = 3/.test(roll) && /saved_at is null/.test(roll), 'the rollback returns untouched copies to v3');

console.log(fail ? fail + ' failed' : 'mf-095 seller wire note passed');
if (fail) process.exit(1);
