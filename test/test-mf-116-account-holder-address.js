/* MF-116 follow-up (Matt Landsberg, Dec 4 2026, 7:16 PM ET, Gmail 1a2438fa9dec22f2): "account holders address only".
 * When Wire is chosen, the required bank-address question (MF-092, key bank_address) asks for the account holder's address.
 * Same key, still required, only for Wire; saved answers stay readable. No database file. Fake data only. */
import { TEMPLATE_DEFS, validateForm, BANK_ADDRESS_QUESTION, ACCOUNT_HOLDER_ADDRESS_QUESTION, withAccountHolderAddress, withWireSettlementLine, accountHolderMessage } from '../js/data/templates.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { intakeFormHtml } from '../js/pages/dealtaskform.js';
import { toText } from '../js/ui.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

ok(ACCOUNT_HOLDER_ADDRESS_QUESTION === "What is the account holder's address?" && !/bank/i.test(ACCOUNT_HOLDER_ADDRESS_QUESTION), 'the question asks for the account holder\'s address and no longer mentions the bank');
const v5 = TEMPLATE_DEFS.find((d) => d.code === 'seller_proceeds' && d.version === 5);
const raw = v5.fields.find((f) => f.k === 'bank_address');
const shown = withAccountHolderAddress(v5.fields, 'seller_proceeds').find((f) => f.k === 'bank_address');
ok(shown.label === ACCOUNT_HOLDER_ADDRESS_QUESTION && shown.k === 'bank_address' && shown.req === true && shown.type === raw.type && JSON.stringify(shown.when) === JSON.stringify(['method', 'Wire transfer']), 'same key, type, Wire-only rule, and still required; only the wording changes');
ok(raw.label === BANK_ADDRESS_QUESTION, 'the stored template is untouched (no database file)');
for (const def of TEMPLATE_DEFS.filter((d) => d.code === 'seller_proceeds')) {
  const out = withAccountHolderAddress(def.fields, 'seller_proceeds');
  ok(out.length === def.fields.length && out.filter((f) => f.k === 'bank_address').length === (def.fields.some((f) => f.k === 'bank_address') ? 1 : 0), `seller_proceeds v${def.version}: no question added or removed`);
  ok(withAccountHolderAddress(out, 'seller_proceeds') === out, `seller_proceeds v${def.version}: applying it twice changes nothing`);
}
const other = TEMPLATE_DEFS.find((d) => d.code === 'personal_info');
ok(withAccountHolderAddress(other.fields, 'personal_info') === other.fields, 'no other task is touched');
ok(accountHolderMessage(`${BANK_ADDRESS_QUESTION} is required.`) === `${ACCOUNT_HOLDER_ADDRESS_QUESTION} is required.` && accountHolderMessage(undefined) === '', 'a database message that names the old wording shows the new one');

// the check still refuses a blank address on Wire and ignores it for the other methods
const fields = withWireSettlementLine(v5.fields, 'seller_proceeds');
const wire = { method: 'Wire transfer', account_name: 'Sally Seller (fake)', bank_name: 'Sample Bank (fake)', routing: '021000021', account: '123456789', proceeds_ack: true };
const blank = validateForm(fields, { ...wire, bank_address: '' }, true);
ok(blank.errors.some((e) => e.k === 'bank_address' && e.msg === `${ACCOUNT_HOLDER_ADDRESS_QUESTION} is required.`), 'a blank account holder address cannot be marked complete');
const fedex = validateForm(fields, { method: 'Check sent by FedEx', mail_street: '9 Oak', mail_city: 'Rockville', mail_state: 'MD', mail_zip: '20850', proceeds_ack: true, bank_address: '1 Old Bank Rd' }, true);
ok(!fedex.errors.some((e) => e.k === 'bank_address') && !('bank_address' in fedex.data), 'other payout methods still do not ask for or keep it');

// seller form, staff view and an answer saved before this change
const api = createMockAdapter({ storage: mem(), sessionStorage: mem() });
await api.signInDev('u-admin');
const deal = await api.createDeal({ street: '31 Holder Way', city: 'Rockville', state: 'MD', zip: '20850', processorId: 'u-proc' });
await api.addParticipant(deal.id, 'c-seller', 'Client-Seller');
await api.signInDev('u-seller');
const sp = (await api.listTasks(deal.id)).find((t) => t.templateCode === 'seller_proceeds' && t.mine);
const opened = await api.getTask(sp.id);
const html = toText(intakeFormHtml({ ...opened, canFill: true, dealId: deal.id }, { page: true, state: 'MD' })).replace(/&#39;/g, "'");   // the page escapes the apostrophe
ok(html.includes(ACCOUNT_HOLDER_ADDRESS_QUESTION) && !html.includes(BANK_ADDRESS_QUESTION) && !/address associated with this bank/i.test(html) && html.includes('data-k="bank_address"'), 'the seller form shows the new question and never the bank wording');
const old = '100 Old Bank Plaza, Bethesda, MD 20814 (fake)';
const saved = await api.saveTaskForm(sp.id, { method: 'Wire transfer', bank_address: old }, { complete: false });
ok(saved.formData.bank_address === old, 'an address saved under the old question is kept exactly');
const reopened = await api.getTask(sp.id);
ok(reopened.formData.bank_address === old && reopened.fields.find((f) => f.k === 'bank_address').label === ACCOUNT_HOLDER_ADDRESS_QUESTION, 'it is shown again under the new wording');
let msg = '';
try { await api.saveTaskForm(sp.id, { ...wire, bank_address: '' }, { complete: true }); } catch (e) { msg = e.message; }
ok(msg.includes(ACCOUNT_HOLDER_ADDRESS_QUESTION) && !msg.includes('associated with this bank') && msg.includes('required'), 'marking Wire complete with it blank tells the seller to fill it in, in the new words');
await api.signInDev('u-proc');
const staffView = await api.getTask(sp.id);
ok(staffView.fields.find((f) => f.k === 'bank_address').label === ACCOUNT_HOLDER_ADDRESS_QUESTION && staffView.formData.bank_address === old, 'staff see the same wording with the saved answer');

console.log(fail ? fail + ' failed' : 'mf-116 account holder address passed');
if (fail) process.exit(1);
