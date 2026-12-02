/* MF-094: the optional notes question is "Additional instructions or notes" everywhere the
 * portal used to ask "Anything else we should know?". Fake data only. No hosted database. */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { TEMPLATE_DEFS, ADDITIONAL_NOTES_LABEL } from '../js/data/templates.js';
import { intakeFormHtml } from '../js/pages/dealtaskform.js';
import { toText } from '../js/ui.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OLD = 'Anything else we should know?';
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const read = (p) => readFileSync(path.join(root, p), 'utf8');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'vendor') continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(js|html|css)$/.test(name)) out.push(full);
  }
  return out;
}

const portalHits = [];
for (const file of walk(path.join(root, 'js')).concat(walk(path.join(root, 'css'))).concat(readdirSync(root).filter((n) => n.endsWith('.html')).map((n) => path.join(root, n)))) {
  if (readFileSync(file, 'utf8').includes(OLD)) portalHits.push(path.relative(root, file));
}
ok(portalHits.length === 0, 'the portal pages do not show the old question' + (portalHits.length ? ': ' + portalHits.join(', ') : ''));
ok(!read('supabase/baseline/test_precondition.sql').includes(OLD), 'the fresh-database seed does not insert the old question');

const sql = read('supabase/migrations/20261201110000_mf094_notes_label.sql');
const roll = read('supabase/rollbacks/20261201110000_mf094_notes_label.sql');
ok(sql.includes(OLD) && sql.includes(ADDITIONAL_NOTES_LABEL) && /jsonb_agg/.test(sql) && /saved answers stay on notes/i.test(sql), 'the database file renames the stored question and leaves the answer key');
ok(/t\.code in \('personal_info', 'seller_proceeds'\)/.test(sql) && /elem->>\'k\' = 'notes'/.test(sql), 'the database file only renames the notes question on personal information and seller proceeds');
ok(sql.includes('20261201110000') && !sql.includes('20261131490000_mf094'), 'the database file is stamped after the files already applied on TEST');
ok(!/\bgrant\s+/i.test(sql) && !/security definer/i.test(sql) && !/create (or replace )?function/i.test(sql) && !/create policy/i.test(sql) && !/validate_form/i.test(sql), 'the database file does not change grants, functions, policies, or the validator');
ok(roll.includes(OLD) && roll.includes(ADDITIONAL_NOTES_LABEL) && /commission notes label/i.test(roll) && !/create policy/i.test(roll), 'the rollback puts the previous question back and leaves commission Notes');
ok(/t\.code in \('personal_info', 'seller_proceeds'\)/.test(roll) && /elem->>\'k\' = 'notes'/.test(roll) && /personal_info', 'seller_proceeds'\)/.test(roll), 'the rollback only restores notes on personal information and seller proceeds');
ok(sql.includes('20261131460000_mf094_added_to_order_email') && !read('supabase/migrations/20261131460000_mf094_added_to_order_email.sql').includes(ADDITIONAL_NOTES_LABEL), 'the older MF-094 email file is a different change and is not edited');

const notesOf = (t) => (t.fields || []).filter((f) => f.k === 'notes');
for (const t of TEMPLATE_DEFS) {
  for (const f of notesOf(t)) {
    if (t.code === 'personal_info' || t.code === 'seller_proceeds' || t.code === 'forwarding_address') {
      ok(f.label === ADDITIONAL_NOTES_LABEL && f.type === 'textarea' && !f.req, `${t.code} v${t.version} notes is the new optional question`);
    } else {
      ok(f.label !== ADDITIONAL_NOTES_LABEL && f.label !== OLD, `${t.code} v${t.version} keeps its own notes label (${f.label})`);
    }
  }
  ok(!JSON.stringify(t.fields || []).includes(OLD), `${t.code} v${t.version} does not contain the old question`);
}
ok(TEMPLATE_DEFS.find((t) => t.code === 'personal_info' && t.version === 1).fields.every((f) => f.k !== 'notes'), 'personal information v1 still has no notes box');
ok(TEMPLATE_DEFS.find((t) => t.code === 'commissions' && t.version === 3).fields.find((f) => f.k === 'notes').label === 'Notes', 'commission notes stays Notes');
const v10 = TEMPLATE_DEFS.find((t) => t.code === 'personal_info' && t.version === 10);
const v9 = TEMPLATE_DEFS.find((t) => t.code === 'personal_info' && t.version === 9);
ok(v10.fields.length === v9.fields.length, 'personal information v10 still has the same number of questions as v9');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '4 Note Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.addParticipant(deal.id, 'c-bagent', 'Buyer Agent');
await api.addParticipant(deal.id, 'c-lagent', 'Listing Agent');
const all = await api.listTasks(deal.id);
const buyerPi = all.find((t) => t.templateCode === 'personal_info' && t.assignedRole === 'Client-Buyer');
const sellerPi = all.find((t) => t.templateCode === 'personal_info' && t.assignedRole === 'Client-Seller');
const proceeds = all.find((t) => t.templateCode === 'seller_proceeds' && t.assignedRole === 'Client-Seller');
ok(buyerPi && sellerPi && proceeds, 'the new file has buyer personal information, seller personal information, and seller proceeds');

async function opened(userId, taskId) {
  await api.signInDev(userId);
  try {
    const t = await api.getTask(taskId);
    const html = toText(intakeFormHtml({ ...t }, { page: true, state: 'MD' }));
    return { html, version: t.templateVersion, hidden: !!t.formHidden, canFill: !!t.canFill };
  } catch (e) {
    return { error: e.message || String(e) };
  }
}
function seesQuestion(view) {
  return !!(view && !view.error && view.html.includes(ADDITIONAL_NOTES_LABEL) && !view.html.includes(OLD));
}
function doesNotSeeQuestion(view) {
  if (!view) return false;
  if (view.error) return !view.error.includes(OLD) && !view.error.includes(ADDITIONAL_NOTES_LABEL);
  return !view.html.includes(OLD) && !view.html.includes(ADDITIONAL_NOTES_LABEL);
}

const buyerView = await opened('u-buyer', buyerPi.id);
const buyerSeller = await opened('u-buyer', sellerPi.id);
const buyerProceeds = await opened('u-buyer', proceeds.id);
ok(seesQuestion(buyerView) && buyerView.version === 11, 'a buyer sees the new question on Personal information v11 (the current version after MF-108)');
ok(doesNotSeeQuestion(buyerSeller) && doesNotSeeQuestion(buyerProceeds), 'a buyer does not see the seller forms');

const sellerPiView = await opened('u-seller', sellerPi.id);
const sellerProceeds = await opened('u-seller', proceeds.id);
const sellerBuyer = await opened('u-seller', buyerPi.id);
ok(seesQuestion(sellerPiView), 'a seller sees the new question on Personal information');
ok(seesQuestion(sellerProceeds) && sellerProceeds.version === 5, 'a seller sees the new question on How you want your proceeds v5');
ok(doesNotSeeQuestion(sellerBuyer), 'a seller does not see the buyer form');

for (const id of ['u-proc', 'u-preproc', 'u-admin', 'u-adam']) {
  const pi = await opened(id, sellerPi.id);
  const sp = await opened(id, proceeds.id);
  ok(seesQuestion(pi) && seesQuestion(sp), `${id} sees the new question on both seller forms`);
}
const tcPi = await opened('u-tc', sellerPi.id);
ok(seesQuestion(tcPi), 'a transaction coordinator sees the new question on Personal information');

await api.signInDev('u-seller');
await api.saveTaskForm(proceeds.id, { notes: 'Gate code is 1234' }, { complete: false });
const tcProceeds = await opened('u-tc', proceeds.id);
ok(tcProceeds.html && tcProceeds.html.includes(ADDITIONAL_NOTES_LABEL) && tcProceeds.html.includes('Gate code is 1234') && !tcProceeds.html.includes(OLD) && !tcProceeds.canFill, 'a coordinator sees a saved proceeds note under the new question and cannot edit the bank form');

for (const id of ['u-bagent', 'u-lagent']) {
  const pi = await opened(id, buyerPi.id);
  const sp = await opened(id, proceeds.id);
  ok(doesNotSeeQuestion(pi) && doesNotSeeQuestion(sp), `${id} does not see the client question`);
}
const salesTeam = await opened('u-team', sellerPi.id);
ok(doesNotSeeQuestion(salesTeam), 'Sales Team can open the file but does not see this question');
const salesPerson = await opened('u-sp', sellerPi.id);
ok(doesNotSeeQuestion(salesPerson), 'a sales person who is not on this file does not see this question');

const oldCopy = await opened('u-buyer', 't-1-personal_info-buyer');
ok(seesQuestion(oldCopy) && oldCopy.version === 2, 'a personal information copy saved on v2 shows the new question');
const oldProceeds = await opened('u-seller', 't-1-seller_proceeds-seller');
ok(seesQuestion(oldProceeds), 'an existing seller proceeds copy shows the new question');
const selfRep = await opened('u-selfrep', 't-4-personal_info-selfrep');
ok(seesQuestion(selfRep), 'a buyer who is also the agent sees the new question on their own form');

await api.signInDev('u-seller');
await api.saveTaskForm(sellerPi.id, { notes: 'Call before 9' }, { complete: false });
let blocked = '';
try { await api.saveTaskForm(sellerPi.id, { notes: 'Call before 9', full_name: '' }, { complete: true }); }
catch (e) { blocked = e.message || ''; }
const kept = await api.getTask(sellerPi.id);
ok(/Full legal name is required/.test(blocked) && kept.formData.notes === 'Call before 9', 'marking complete with the name blank keeps the note and says the name is required');
await api.saveTaskForm(sellerPi.id, { notes: '   ', full_name: 'Sally Seller' }, { complete: false });
const cleared = await api.getTask(sellerPi.id);
ok(!cleared.formData.notes && cleared.formData.full_name === 'Sally Seller', 'a blank notes box is allowed and does not wipe the name already saved');

await api.signInDev('u-admin');
const tpls = await api.listTaskTemplates();
const activePi = tpls.find((t) => t.code === 'personal_info' && t.active);
const activeSp = tpls.find((t) => t.code === 'seller_proceeds' && t.active);
ok(activePi.fields.find((f) => f.k === 'notes').label === ADDITIONAL_NOTES_LABEL && activeSp.fields.find((f) => f.k === 'notes').label === ADDITIONAL_NOTES_LABEL, 'Task Templates lists the new question on the current versions');
ok(tpls.filter((t) => t.code === 'personal_info' || t.code === 'seller_proceeds').every((t) => !(t.fields || []).some((f) => f.label === OLD)), 'no stored template version in the demo still has the old question');
await api.signInDev('u-sp');
let salesTpl = '';
try { await api.listTaskTemplates(); } catch (e) { salesTpl = e.message || ''; }
ok(/staff/i.test(salesTpl), 'a sales person is not given the task template list');

console.log(fail ? fail + ' failed' : 'mf-094 notes label passed');
if (fail) process.exit(1);
