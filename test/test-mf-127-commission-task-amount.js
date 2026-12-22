/* MF-127 (Matt Landsberg, Dec 6 2026, Gmail 1a24c2ea923a7ccb, confirmed 1a24c3a0d255731f): "The commission field does not work; no amount can be entered."
 * Root cause: Commission ($) on the agent's Commission information task is a read-only mirror of Agent fees (FF-101b) that looked like a normal box.
 * Now the agent on that side types the amount there and it is saved in Agent fees; staff and the TC see a plainly read-only box. Demo adapter, fake data only. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { prepareCommissionEdit, saveCommissionFromTask, parseCommissionTyped, COMMISSION_AMOUNT_ERROR } from '../js/data/commission-task-edit.js';
import { intakeFormHtml, mountIntakeForm } from '../js/pages/dealtaskform.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;
// linkedom's form is not a browser FormData source; read the fields from the form the way a browser would
globalThis.FormData = class FormData {
  constructor(form) {
    this.pairs = [...((form && form.querySelectorAll) ? form.querySelectorAll('input,select,textarea') : [])]
      .filter((el) => el.name && el.type !== 'file' && el.type !== 'submit' && el.type !== 'button')
      .map((el) => [el.name, el.value == null ? '' : String(el.value)]);
  }
  *entries() { yield* this.pairs; }
  forEach(fn) { this.pairs.forEach(([k, v]) => fn(v, k)); }
  get(k) { const hit = this.pairs.find((x) => x[0] === k); return hit ? hit[1] : null; }
};
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const api = createMockAdapter({ storage: mem(), sessionStorage: mem(), features: { accounting: true } });
const asUser = async (id) => { await api.signInDev(id); return api.getSession(); };
const prep = async (id, taskId, dealId = 'deal-1') => {
  const user = await asUser(id); const deal = await api.getDeal(dealId); const t = await api.getTask(taskId);
  await prepareCommissionEdit({ api, deal, user, t });
  return { user, deal, t, html: toText(intakeFormHtml(t, { page: true, state: 'MD' })) };
};
const box = (html) => (html.match(/<input[^>]*name="commission_shown"[^>]*>/) || [''])[0];

// ---- the buyer's agent (nothing entered yet): the box takes a number, saves it in Agent fees, and the task total follows ----
const buyerTask = 't-1-commissions-bagent';
let r = await prep('u-bagent', buyerTask);
ok(r.t.commissionEdit && r.t.commissionEdit.side === 'buyer', 'buyer agent: the Commission ($) box can be typed in');
ok(box(r.html) && !/readonly/.test(box(r.html)) && r.html.includes('data-commission-hint="edit"'), 'buyer agent: the box is not read-only and says where the amount is saved');
ok(r.t.formData.commission_shown === '' , 'buyer agent: nothing entered shows an empty box, not 0');
ok(!!(await saveCommissionFromTask(api, r.t, '$14,250.50')), 'buyer agent: typing 14,250.50 saves');
let fees = await api.getAgentFees('deal-1');
const c = fees.fees.buyer.commission;
ok(c && c.amount === 14250.5 && c.percent > 2.9 && c.percent < 3, `the amount is the buyer side's Agent fees commission, with the % worked out from the sales price (${c && c.percent}%)`);
ok(c.source === 'agent' && c.confirmedRole === 'agent', 'it is recorded as typed and confirmed by the agent, with history');
ok((await api.getAgentFeeHistory('deal-1')).some((h) => h.side === 'buyer' && h.kind === 'commission'), 'the Agent fees change history shows it');
await api.saveTaskForm(buyerTask, { ...r.t.formData, brokerage: 'Harbor Realty (fake)', license_id: 'FAKE-1010', broker_fee: '100', payout_method: 'At settlement', commission_shown: '14250.50' }, { complete: true });
const done = await api.getTask(buyerTask);
ok(done.status === 'done' && Number(done.formData.commission_shown) === 14250.5 && Number(done.formData.total_commission) === 14350.5, 'the task completes; Commission ($) and Total commission = commission + broker fee');
ok(!!r.t.commissionEdit && (await saveCommissionFromTask(api, r.t, '14,250.50')) === false, 'saving again with the same amount changes nothing');

// ---- things that go wrong: plain messages, the typed value stays, nothing is saved ----
r = await prep('u-bagent', buyerTask);
const failMsg = async (typed) => { try { await saveCommissionFromTask(api, r.t, typed); return null; } catch (e) { return { msg: e.message, field: (e.fieldErrors || [])[0] && e.fieldErrors[0].k }; } };
let e1 = await failMsg('abc');
ok(e1 && e1.field === 'commission_shown' && e1.msg === COMMISSION_AMOUNT_ERROR && !/Error|undefined/.test(e1.msg), 'letters: "Commission ($) must be a dollar amount" on that field');
e1 = await failMsg('-5');
ok(e1 && e1.field === 'commission_shown' && e1.msg === COMMISSION_AMOUNT_ERROR, 'a negative amount: the same plain message, nothing is saved');
e1 = await failMsg('999999999');
ok(e1 && /more than the sales price/.test(e1.msg), 'more than the sales price: a plain message');
ok((await api.getAgentFees('deal-1')).fees.buyer.commission.amount === 14250.5, 'a refused amount saved nothing');
ok((await saveCommissionFromTask(api, r.t, '')) === false && (await api.getAgentFees('deal-1')).fees.buyer.commission.amount === 14250.5, 'a blank box leaves the Agent fees amount alone');

// ---- the listing agent (deal-2): an amount already in Agent fees shows in the box; changing it keeps the admin and other fees ----
await asUser('u-lagent');
const fst = await api.saveAgentFees('deal-2', 'listing', { commission: { basis: 'amount', amount: 10000, payer: 'seller' }, admin: { amount: 250, payer: 'seller' },
  other: [{ description: 'Courier', amount: 40, paidTo: 'Fast Courier (fake)', payer: 'seller' }] }, '');
const before = fst.fees.listing;
r = await prep('u-lagent', 't-2-commissions-lagent', 'deal-2');
ok(r.t.commissionEdit && r.t.commissionEdit.side === 'listing' && r.t.formData.commission_shown === '10000', 'listing agent: the box shows the Agent fees amount and can be changed');
await saveCommissionFromTask(api, r.t, '15,000');
const after = (await api.getAgentFees('deal-2')).fees.listing;
ok(after.commission.amount === 15000 && after.admin && after.admin.amount === 250 && after.other.length === 1 && after.other[0].description === 'Courier', 'listing agent: the new amount saved; admin and other fees untouched');
await saveCommissionFromTask(api, r.t, '16,000');
ok((await api.getAgentFees('deal-2')).fees.listing.other.length === 1, 'a second change in the same form still keeps the other fees');
ok((await api.getAgentFees('deal-2')).sides.buyer === undefined, "the listing agent still doesn't get the buyer side");
// a commission with an additional amount (or split) is changed in Agent fees, not here
await api.saveAgentFees('deal-2', 'listing', { commission: { basis: 'percent', percent: 2, amount: 10400, additional: 400, payer: 'seller' } }, '');
r = await prep('u-lagent', 't-2-commissions-lagent', 'deal-2');
ok(!r.t.commissionEdit && /readonly/.test(box(r.html)), 'a commission built with an additional amount stays read-only here (change it in Agent fees)');
// a finished copy on the old version has no Commission ($) box at all
r = await prep('u-lagent', 't-1-commissions-lagent', 'deal-1');
ok(!r.t.commissionEdit && !/name="commission_shown"/.test(r.html), 'a finished v1 task is unchanged');

// ---- every other role: a clearly read-only box, no way to save an amount from the task ----
// MF-174 (Matt, Dec 22 2026, row 704): CLA staff who may change Agent fees (processor, super admin) now overwrite Commission ($) on this task,
// so they are checked here for the editable box instead of the read-only one. The TC and the sales person are unchanged (see test-mf-174-staff-commission-overwrite.js).
for (const [id, label] of [['u-proc', 'processor'], ['u-admin', 'super admin']]) {
  const x = await prep(id, buyerTask);
  ok(x.t.commissionEdit && x.t.commissionEdit.staff && /commission_shown/.test(x.html) && !/readonly/.test(box(x.html)), `${label}: can overwrite Commission ($) on the task (MF-174)`);
}
for (const [id, label] of [['u-tc', 'transaction coordinator'], ['u-sp', 'sales person']]) {
  const x = await prep(id, buyerTask);
  if (!x.t.fields || !x.t.canFill && !/commission_shown/.test(x.html)) { ok(!x.t.commissionEdit, `${label}: no typing box (they cannot fill this task)`); continue; }
  ok(!x.t.commissionEdit, `${label}: stays read-only`);
  if (/commission_shown/.test(x.html)) ok(/readonly/.test(box(x.html)) && x.html.includes('data-commission-hint="readonly"') && x.html.includes('Agent fees'), `${label}: the box is read-only and says to use Agent fees`);
}
// a buyer or seller client never gets the box or an edit
for (const id of ['u-buyer', 'u-seller']) {
  const x = await prep(id, buyerTask).catch(() => ({ t: {}, html: '' }));
  ok(!x.t.commissionEdit && !/name="commission_shown"[^>]*>/.test(x.html.replace(/readonly/g, 'RO')) || /readonly/.test(box(x.html)), `${id}: no commission box to type in`);
}
// the buyer agent cannot reach the listing agent's task copy through this
await asUser('u-bagent');
const other = await prep('u-bagent', 't-1-commissions-lagent').catch(() => null);
ok(!other || !other.t.commissionEdit, "the buyer's agent cannot type into the listing agent's task");

// ---- a refinance has no agent fees: nothing to type into ----
const refi = { id: 'x', transactionType: 'Refinance', purchasePrice: 0 };
const tt = { templateCode: 'commissions', canFill: true, assignedRole: 'Buyer Agent', fields: [{ k: 'broker_fee' }], formData: {} };
await prepareCommissionEdit({ api, deal: refi, user: await asUser('u-bagent'), t: tt });
ok(!tt.commissionEdit, 'refinance: stays read-only');

// ---- the page code is wired in both places the form opens ----
import { readFileSync } from 'node:fs';
const form = readFileSync(new URL('../js/pages/dealtaskform.js', import.meta.url), 'utf8');
const tasks = readFileSync(new URL('../js/pages/dealtasks.js', import.meta.url), 'utf8');
ok(form.includes('await prepareCommissionEdit({ api: feesApi, deal, user: c0.user, t })') && form.includes('await saveCommissionFromTask(api, t, data.commission_shown, data[COMMISSION_REASON_FIELD])'), 'the task page prepares the box and saves the amount before the task');
ok(form.includes('parseCommissionTyped(box ? box.value') && form.includes("addEventListener('blur'"), 'Save checks the amount before any request, and blur shows the same message');
ok(tasks.includes('prepareCommissionEdit({ api, deal, user, t: full })'), 'the Tasks tab "Expand all" form does the same');

// ---- parse and the form: the message shows on blur and Save, before any request (Demo view 403 must not hide it) ----
const expectAmtErr = (fn, label) => {
  try { fn(); ok(false, label); } catch (e) {
    ok(e.message === COMMISSION_AMOUNT_ERROR && e.fieldErrors && e.fieldErrors[0].k === 'commission_shown', label);
  }
};
expectAmtErr(() => parseCommissionTyped('abc'), 'parseCommissionTyped("abc") is the exact field error, with no save');
expectAmtErr(() => parseCommissionTyped('-5'), 'parseCommissionTyped("-5") is the same exact field error, with no save');
ok(parseCommissionTyped('').n == null && parseCommissionTyped('   ').n == null, 'a blank box is allowed (nothing changes)');
ok(parseCommissionTyped('1,234.56').n === 1234.56, 'a dollar amount parses');

r = await prep('u-bagent', buyerTask);
let writes = 0;
const watch = (name) => { const orig = api[name]; if (typeof orig === 'function') api[name] = (...args) => { writes += 1; return orig.apply(api, args); }; };
['saveAgentFees', 'saveTaskForm', 'uploadForTask', 'saveSpouse', 'savePartySsn', 'saveBuyerSsn'].forEach(watch);
document.body.innerHTML = r.html;
const root = document.body;
const formEl = document.querySelector('#tform');
ok(!!formEl && !!r.t.commissionEdit, 'the agent form is on the page and can be typed into');
mountIntakeForm(root, { api, t: r.t, afterSave() { writes += 100; } });
const amtBox = document.querySelector('#tform [name="commission_shown"]');
const ferr = document.querySelector('#tform .fld[data-k="commission_shown"] .ferr');
amtBox.value = 'abc';
amtBox.dispatchEvent(new Event('blur', { bubbles: true }));
ok(writes === 0 && ferr && ferr.textContent === COMMISSION_AMOUNT_ERROR && amtBox.value === 'abc', 'blur on "abc" shows the exact message, keeps what was typed, and makes no request');
amtBox.value = '-5';
amtBox.dispatchEvent(new Event('blur', { bubbles: true }));
ok(writes === 0 && ferr.textContent === COMMISSION_AMOUNT_ERROR && amtBox.value === '-5', 'blur on -5 shows the exact message, keeps what was typed, and makes no request');
amtBox.value = '12.00';
amtBox.dispatchEvent(new Event('blur', { bubbles: true }));
ok(writes === 0 && ferr.textContent === '', 'blur on a good amount clears the message and still makes no request');
amtBox.value = 'abc';
formEl.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
await new Promise((res) => setTimeout(res, 0));
await new Promise((res) => setTimeout(res, 0));
ok(writes === 0 && ferr.textContent === COMMISSION_AMOUNT_ERROR && amtBox.value === 'abc', 'Save on "abc" shows the exact message, keeps what was typed, and makes no request');

process.exit(fail ? 1 : 0);
