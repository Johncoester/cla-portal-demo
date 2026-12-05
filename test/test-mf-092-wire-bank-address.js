/* MF-092 (Matt Landsberg, Portal Feedback Dec 1 2026, confirmed Dec 1 3:16 PM ET).
 * Seller task "How you want your proceeds": Wire shows the bank-address question.
 * Other payout methods hide it. A blank address cannot be marked complete.
 * Fake data only. Does not apply SQL. */
import { readFileSync } from 'node:fs';
import { TEMPLATE_DEFS, validateForm, applySellerProceedsBankAddress, BANK_ADDRESS_QUESTION, ACCOUNT_HOLDER_ADDRESS_QUESTION, ADDITIONAL_NOTES_LABEL, PROCEEDS_WIRE_NOTE } from '../js/data/templates.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { intakeFormHtml, mountIntakeForm } from '../js/pages/dealtaskform.js';
import { toText } from '../js/ui.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const Q = BANK_ADDRESS_QUESTION;
const addr = '100 Sample Bank Plaza, Bethesda, MD 20814';
const wire = {
  method: 'Wire transfer', bank_name: 'Sample Bank (fake)', routing: '021000021', account: '123456789',
  account_name: 'Sally Seller', bank_address: addr, proceeds_ack: true,
};

const v1 = TEMPLATE_DEFS.find((t) => t.code === 'seller_proceeds' && t.version === 1);
const v2 = TEMPLATE_DEFS.find((t) => t.code === 'seller_proceeds' && t.version === 2);
const v3 = TEMPLATE_DEFS.find((t) => t.code === 'seller_proceeds' && t.version === 3);
const v5 = TEMPLATE_DEFS.find((t) => t.code === 'seller_proceeds' && t.version === 5);
const field = (t) => t && t.fields.find((f) => f.k === 'bank_address');
ok(v1 && v2 && v3 && v5 && !field(v1) && !field(v2) && !field(v3) && field(v5), 'v5 is the only proceeds version with the bank address question');
ok(field(v5).label === Q && field(v5).type === 'text' && field(v5).req === true && JSON.stringify(field(v5).when) === '["method","Wire transfer"]', 'the question, type, required flag and Wire-only rule match what Matt asked');
ok(v5.fields[v5.fields.findIndex((f) => f.k === 'account_name') + 1].k === 'bank_address', 'the question sits with the other wire fields');
ok(!v5.fields.some((f) => f.k === 'proceeds_wire_note') && v3.fields.find((f) => f.k === 'proceeds_wire_note').text === PROCEEDS_WIRE_NOTE, 'v5 does not put the $5,000 sentence back; v3 still has it');
ok(v5.fields.find((f) => f.k === 'notes').label === v3.fields.find((f) => f.k === 'notes').label, 'v5 keeps the notes label from the previous proceeds form');
ok(v5.fields.length === v3.fields.filter((f) => f.k !== 'proceeds_wire_note').length + 1 && v5.fields.filter((f) => f.k === 'bank_address').length === 1, 'v5 adds the address question and does not copy it twice');
ok(JSON.stringify(v5.fields.find((f) => f.k === 'method').opts) === JSON.stringify(v3.fields.find((f) => f.k === 'method').opts), 'the payout choices are unchanged');

const kept = { taskTemplates: [{ ...v3, id: 'tt-seller_proceeds-v3', active: true }], tasks: [
  { id: 'saved', templateCode: 'seller_proceeds', templateId: 'tt-seller_proceeds-v3', kind: 'form', status: 'todo', savedAt: 'x', formData: { method: 'Wire transfer', bank_name: 'Sample Bank (fake)' } },
  { id: 'fresh', templateCode: 'seller_proceeds', templateId: 'tt-seller_proceeds-v3', kind: 'form', status: 'todo', savedAt: null, formData: {} },
  { id: 'done', templateCode: 'seller_proceeds', templateId: 'tt-seller_proceeds-v3', templateVersion: 3, kind: 'form', status: 'done', savedAt: null, formData: {} },
] };
const published = applySellerProceedsBankAddress(kept);
ok(published.added.length === 1 && published.moved === 1, 'v5 is published and only the untouched to-do moves');
ok(kept.tasks[0].templateId === 'tt-seller_proceeds-v3' && kept.tasks[0].formData.bank_name === 'Sample Bank (fake)', 'a copy with answers stays on v3');
ok(kept.tasks[1].templateVersion === 5, 'the empty to-do moves to v5');
ok(kept.tasks[2].templateVersion === 3 && kept.tasks[2].templateId === 'tt-seller_proceeds-v3', 'a finished copy stays on v3');
ok(applySellerProceedsBankAddress(kept).added.length === 0 && applySellerProceedsBankAddress(kept).moved === 0, 'running it again changes nothing');

const show = validateForm(v5.fields, wire, true);
ok(show.errors.length === 0 && show.data.bank_address === addr, 'a filled wire address is saved');
const blank = validateForm(v5.fields, { ...wire, bank_address: '   ' }, true);
ok(blank.errors.some((e) => e.k === 'bank_address' && e.msg === `${Q} is required.`), 'a blank address cannot be marked complete');
const fedex = validateForm(v5.fields, { method: 'Check sent by FedEx', mail_street: '9 Oak', mail_city: 'Rockville', mail_state: 'MD', mail_zip: '20850', proceeds_ack: true, bank_address: addr }, true);
ok(!fedex.errors.some((e) => e.k === 'bank_address') && !('bank_address' in fedex.data), 'FedEx does not ask for or keep the bank address');
const atSettlement = validateForm(v5.fields, { method: 'Check at settlement', settlement_ack: true, proceeds_ack: true, bank_address: addr }, true);
ok(atSettlement.errors.length === 0 && !('bank_address' in atSettlement.data), 'a check at settlement does not ask for the bank address');

const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '9 Proceeds Way', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-buyer', 'Client-Buyer');
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.addParticipant(deal.id, 'c-lagent', 'Listing Agent');

await api.signInDev('u-seller');
const sellerTasks = await api.listTasks(deal.id);
const proceeds = await api.getTask(sellerTasks.find((t) => t.templateCode === 'seller_proceeds' && t.mine).id);
ok(proceeds.templateVersion === 5, 'a new seller proceeds task is v5');
const html = toText(intakeFormHtml({ ...proceeds, canFill: true }, { page: true })).replace(/&#39;/g, "'");   // the page escapes the apostrophe in "holder's"
// Rule 5 (Matt, Dec 4 7:16 PM ET, MF-116 follow-up): the seller now sees the account holder's address wording on the same question (same key, still required).
ok(html.includes(ACCOUNT_HOLDER_ADDRESS_QUESTION) && !html.includes(Q) && html.includes('form-grid') && html.includes('data-k="bank_address"'), 'the seller form includes the question in the existing form layout');
ok(!html.includes(PROCEEDS_WIRE_NOTE) && html.includes(ADDITIONAL_NOTES_LABEL) && !html.includes('Anything else we should know?'), 'the new form does not show the $5,000 sentence and still has the notes question');

let blocked = '';
try { await api.saveTaskForm(proceeds.id, { ...wire, bank_address: '' }, { complete: true }); } catch (e) { blocked = e.message; }
ok(blocked.includes(ACCOUNT_HOLDER_ADDRESS_QUESTION) && blocked.includes('required'), 'marking Wire complete with a blank address tells the seller to fill it in');
const stillOpen = await api.getTask(proceeds.id);
ok(stillOpen.status !== 'done' && !stillOpen.formData.bank_address, 'a refused save does not wipe the task or mark it complete');

const partial = await api.saveTaskForm(proceeds.id, { method: 'Wire transfer', bank_name: 'Sample Bank (fake)', bank_address: addr }, { complete: false });
ok(partial.status !== 'done' && partial.formData.bank_address === addr && partial.formData.bank_name === 'Sample Bank (fake)', 'save progress keeps the address the seller typed');

const done = await api.saveTaskForm(proceeds.id, wire, { complete: true });
ok(done.status === 'done' && done.formData.bank_address === addr, 'Wire with an address can be marked complete');

await api.signInDev('u-admin');
const other = await api.createDeal({ street: '4 Check Lane', city: 'Bethesda', state: 'MD', zip: '20814', processorId: 'u-proc' });
await api.addParticipant(other.id, 'c-seller', 'Client-Seller');
await api.signInDev('u-seller');
const checkTask = await api.getTask((await api.listTasks(other.id)).find((t) => t.templateCode === 'seller_proceeds' && t.mine).id);
const checkDone = await api.saveTaskForm(checkTask.id, { method: 'Check at settlement', settlement_ack: true, proceeds_ack: true, bank_address: addr }, { complete: true });
ok(checkDone.status === 'done' && !('bank_address' in checkDone.formData), 'Check at settlement completes without the bank address');

await api.signInDev('u-buyer');
const buyer = await api.getTask((await api.listTasks(deal.id)).find((t) => t.templateCode === 'personal_info' && t.mine).id);
const buyerHtml = toText(intakeFormHtml({ ...buyer, canFill: true }, { page: true, state: 'MD' }));
ok(!buyer.fields.some((f) => f.k === 'bank_address') && !buyerHtml.includes(Q), 'the buyer Personal information form does not ask the bank address question');
const buyerSaved = await api.saveTaskForm(buyer.id, { full_name: 'Ben Buyer' }, { complete: false });
ok(buyerSaved.formData.full_name === 'Ben Buyer', 'the buyer form still saves');

await api.signInDev('u-lagent');
const commission = await api.getTask((await api.listTasks(deal.id)).find((t) => t.templateCode === 'commissions' && t.mine).id);
const agentHtml = toText(intakeFormHtml({ ...commission, canFill: true }, { page: true }));
ok(!commission.fields.some((f) => f.k === 'bank_address') && !agentHtml.includes(Q) && agentHtml.includes('How should we send your commission?'), 'the agent commission form is unchanged and does not ask the seller bank address question');
const agentSaved = await api.saveTaskForm(commission.id, { brokerage: 'Oak Street Realty (fake)', payout_method: 'Wire' }, { complete: false });
ok(agentSaved.formData.brokerage === 'Oak Street Realty (fake)' && agentSaved.formData.payout_method === 'Wire', 'the agent form still saves a wire payout');

await api.signInDev('u-proc');
const staffView = await api.getTask(checkTask.id);
// Rule 5 (Matt, Dec 4 7:16 PM ET): staff see the same question under the account holder wording.
ok(staffView.fields.some((f) => f.k === 'bank_address' && f.label === ACCOUNT_HOLDER_ADDRESS_QUESTION) && staffView.canFill, 'a processor can open the seller proceeds form and sees the question');
const staffHtml = toText(intakeFormHtml({ ...staffView, canFill: true }, { page: true })).replace(/&#39;/g, "'");
ok(staffHtml.includes(ACCOUNT_HOLDER_ADDRESS_QUESTION) && staffHtml.includes('Wire transfer') && staffHtml.includes('Check sent by FedEx'), 'staff see the same proceeds questions, including the other payout methods');

const { parseHTML } = await import('/tmp/domtest/node_modules/linkedom/worker.js');
const { window, document } = parseHTML('<!doctype html><html><body><div id="root"></div></body></html>');
globalThis.window = window;
globalThis.document = document;
const root = document.getElementById('root');
await api.signInDev('u-admin');
const screenDeal = await api.createDeal({ street: '2 Switch Lane', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(screenDeal.id, 'c-seller', 'Client-Seller');
await api.signInDev('u-seller');
const fresh = await api.getTask((await api.listTasks(screenDeal.id)).find((t) => t.templateCode === 'seller_proceeds' && t.mine).id);
root.innerHTML = toText(intakeFormHtml({ ...fresh, canFill: true }, { page: true }));
// Node's FormData rejects a linkedom form. This stand-in reads the same named fields the page reads.
globalThis.FormData = class {
  constructor(form) {
    this.entries = [];
    if (!form || !form.querySelectorAll) return;
    form.querySelectorAll('input[name], select[name], textarea[name]').forEach((el) => {
      if (el.type === 'file') return;
      if (el.type === 'checkbox') { if (el.checked) this.entries.push([el.name, 'on']); return; }
      this.entries.push([el.name, el.value]);
    });
  }
  forEach(fn) { this.entries.forEach(([k, v]) => fn(v, k)); }
};
mountIntakeForm(root, { api, t: fresh });
const box = () => root.querySelector('[data-k="bank_address"]');
const input = () => root.querySelector('[name="bank_address"]');
const method = root.querySelector('[name="method"]');
const pick = (value) => {
  const match = [...method.options].find((o) => (o.value || o.textContent) === value);
  if (!match.value) match.value = value;
  match.selected = true;
  method.dispatchEvent(new window.Event('change', { bubbles: true }));
};
ok(box().hidden, 'the address question is hidden until a payout method is chosen');
pick('Wire transfer');
ok(!box().hidden && root.querySelector('[data-k="bank_name"]').hidden === false, 'Wire shows the address question with the other wire fields');
input().value = addr;
pick('Check sent by FedEx');
ok(box().hidden && input().value === addr, 'FedEx hides the question and keeps what was typed');
pick('Check at settlement');
ok(box().hidden && input().value === addr, 'a check at settlement hides the question and keeps what was typed');
pick('Wire transfer');
ok(!box().hidden && input().value === addr, 'switching back to Wire shows the same address');
const css = readFileSync('css/portal.css', 'utf8');
ok(/@media \(max-width: 860px\)[\s\S]*\.form-grid \{ grid-template-columns: 1fr; \}/.test(css) && box().closest('form').classList.contains('form-grid'), 'the question uses the existing form, which stacks on a phone');

const sql = readFileSync('supabase/migrations/20261201193000_mf092_seller_wire_bank_address.sql', 'utf8');
const roll = readFileSync('supabase/rollbacks/20261201193000_mf092_seller_wire_bank_address.sql', 'utf8');
ok(sql.includes(Q) && sql.includes('v4 without the $5,000 wire note is not the active version') && sql.includes('task.saved_at is null') && sql.includes('the notes label changed from v4') && sql.includes("nxt.version = 5") && !sql.includes('if sp_active = 4 then'), 'the database file publishes v5 from MF-095 v4, refuses a different v4, and copies the notes label');
ok(!/\bgrant\s+(select|insert|update|execute)\b/i.test(sql) && !/security definer/i.test(sql) && !/create (or replace )?function/i.test(sql) && !/validate_form/i.test(sql) && !/policy/i.test(sql), 'the database file does not change grants, functions, the validator, or policies');
ok(roll.includes('version = 4') && roll.includes('version = 5') && roll.includes("set local lock_timeout = '3s'") && roll.includes('task.saved_at is null') && !/delete from public\.task_templates/i.test(roll), 'the rollback returns untouched copies to v4 and sets a lock timeout');

console.log(fail ? fail + ' failed' : 'mf-092 wire bank address passed');
if (fail) process.exit(1);
