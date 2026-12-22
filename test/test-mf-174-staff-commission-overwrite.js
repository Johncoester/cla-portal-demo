/* MF-174 (Matt Landsberg, Dec 22 2026, Gmail 1a29eaf7466c95e0; confirmed 1a29f1ce7245feea, tracker row 704): "for agent commission tasks, why is
 * it greyed out? If a processor needs to overwrite a commission amount, they should be able to do so (and the change should be housed in the logs)."
 * Matt, 1:56 PM ET: "anyone on the CLA side should be able to overwrite it."
 * Now CLA staff who may change this side's Agent fees (Processor, Preprocessor, Admin, Super admin) can type Commission ($) on the agent's
 * Commission information task. Since MF-075 a Preprocessor can edit Agent fees on any file, assigned or not, so an unassigned Preprocessor gets
 * the box too. Rule 27 review fixes: the save is built from a fresh Agent fees read, so another person's admin / other fee changes survive, and a
 * failed fresh read saves nothing.
 * Commission information task. It saves the same single Agent fees amount through the same save, so Agent fees, the task and the total agree, and the
 * Agent fees Change history records who, when, the old and the new amount. View-only Sales Person / Sales Team keep no access; agents keep MF-127.
 * Demo adapter, fake data only. */
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { prepareCommissionEdit, saveCommissionFromTask, COMMISSION_REASON_ERROR, COMMISSION_REASON_FIELD } from '../js/data/commission-task-edit.js';
import * as cte from '../js/data/commission-task-edit.js';
const { COMMISSION_REREAD_ERROR, COMMISSION_REASON_RELOAD_ERROR } = cte;   // new messages; missing on the old code, so the checks below compare text
import { intakeFormHtml, mountIntakeForm } from '../js/pages/dealtaskform.js';
import { toText } from '../js/ui.js';

const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node; globalThis.Event = window.Event;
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
const history = async (dealId, side) => { await asUser('u-proc'); return (await api.getAgentFeeHistory(dealId)).filter((h) => h.side === side && h.kind === 'commission'); };
const buyerTask = 't-1-commissions-bagent';

// ---- processor on MD-style file: the box takes an amount, saves it in Agent fees, logs it once ----
await asUser('u-proc');   // entered by CLA staff, so not confirmed by the agent
await api.saveAgentFees('deal-1', 'buyer', { commission: { basis: 'amount', amount: 10000, payer: 'buyer' }, admin: { amount: 250, payer: 'buyer' }, other: [] }, '');
let r = await prep('u-proc', buyerTask);
ok(r.t.commissionEdit && r.t.commissionEdit.staff && r.t.commissionEdit.side === 'buyer', 'processor: the Commission ($) box can be typed in');
ok(box(r.html) && !/readonly/.test(box(r.html)) && r.html.includes('overwrite this amount'), 'processor: the box is not greyed out and says CLA Title can overwrite it');
ok(!r.html.includes('data-commission-reason'), 'processor: no reason box while the agent has not confirmed');
const h0 = (await history('deal-1', 'buyer')).length;
r = await prep('u-proc', buyerTask);
ok(await saveCommissionFromTask(api, r.t, '$12,500.00'), 'processor: typing 12,500 saves');
await api.saveTaskForm(buyerTask, { ...r.t.formData, brokerage: 'Harbor Realty (fake)', broker_fee: '100', commission_shown: '12500' }, { complete: false });
let fees = await (async () => { await asUser('u-proc'); return api.getAgentFees('deal-1'); })();
ok(fees.fees.buyer.commission.amount === 12500 && fees.fees.buyer.admin.amount === 250, 'the Agent fees amount is the same 12,500; the admin fee is untouched');
let task = await api.getTask(buyerTask);
ok(Number(task.formData.commission_shown) === 12500 && Number(task.formData.total_commission) === 12600, 'the task shows 12,500 and Total commission = 12,500 + broker fee 100');
let h1 = await history('deal-1', 'buyer');
const last = h1[0];
ok(h1.length === h0 + 1, 'exactly one Change history entry for the change');
ok(last && last.byName === 'Paula Processor' && !!last.at && Number(last.oldValue && last.oldValue.amount) === 10000 && Number(last.newValue && last.newValue.amount) === 12500,
  'the entry shows who (Paula Processor), when, old $10,000 and new $12,500');

// ---- saving again with the same amount: no change, no new entry ----
r = await prep('u-proc', buyerTask);
ok((await saveCommissionFromTask(api, r.t, '12,500')) === false, 'saving the same amount changes nothing');
await api.saveTaskForm(buyerTask, { ...r.t.formData, commission_shown: '12500' }, { complete: false });
ok((await history('deal-1', 'buyer')).length === h0 + 1, 'no new history entry when nothing changed');

// ---- bad input: plain message, nothing saved ----
r = await prep('u-proc', buyerTask);
let msg = null; try { await saveCommissionFromTask(api, r.t, 'abc'); } catch (e) { msg = e.message; }
ok(msg === 'Commission ($) must be a dollar amount, like 14,550.', 'letters: the plain amount message');
msg = null; try { await saveCommissionFromTask(api, r.t, '999999999'); } catch (e) { msg = e.message; }
ok(!!msg && /more than the sales price/.test(msg), 'more than the sales price: a plain message');
ok((await api.getAgentFees('deal-1')).fees.buyer.commission.amount === 12500 && (await history('deal-1', 'buyer')).length === h0 + 1, 'a refused amount saved nothing and logged nothing');

// ---- other CLA staff who may change Agent fees ----
for (const [id, label] of [['u-preproc', 'assigned preprocessor'], ['u-adam', 'admin'], ['u-admin', 'super admin']]) {
  const x = await prep(id, buyerTask);
  ok(x.t.commissionEdit && x.t.commissionEdit.staff && !/readonly/.test(box(x.html)), label + ': can overwrite the amount');
}
r = await prep('u-preproc', buyerTask);
await saveCommissionFromTask(api, r.t, '12600');
let h2 = await history('deal-1', 'buyer');
ok(h2[0].byName === 'Pat Preprocessor' && Number(h2[0].oldValue.amount) === 12500 && Number(h2[0].newValue.amount) === 12600, 'preprocessor change is logged under their name, 12,500 -> 12,600');

// ---- view-only sales roles: no form, no edit ----
for (const [id, label] of [['u-sp', 'sales person'], ['u-team', 'sales team']]) {
  const x = await prep(id, buyerTask).catch(() => ({ t: {}, html: '' }));
  ok(!x.t.commissionEdit && !(/name="commission_shown"/.test(x.html) && !/readonly/.test(box(x.html))), label + ': cannot overwrite (view-only, as before)');
  await asUser(id);
  let refused = false; try { await api.saveAgentFees('deal-1', 'buyer', { commission: { basis: 'amount', amount: 1, payer: 'buyer' } }, ''); } catch (e) { refused = true; }
  ok(refused, label + ': the Agent fees save still refuses them');
}
// ---- the TC cannot fill this task (it holds masked bank details), so the TC still changes it in Agent fees ----
{
  const x = await prep('u-tc2', buyerTask).catch(() => ({ t: {}, html: '' }));
  ok(!x.t.commissionEdit, 'TC: no typing box on the task (cannot fill it); Agent fees is unchanged for the TC');
}

// ---- the agent keeps MF-127 ----
r = await prep('u-bagent', buyerTask);
ok(r.t.commissionEdit && !r.t.commissionEdit.staff && r.html.includes('Saving this task saves it for CLA Title'), 'buyer agent: still types the amount, with the agent hint');

// ---- concurrent edit: the agent changes the amount after the processor opened the task ----
r = await prep('u-proc', buyerTask);   // processor sees 12,600
await asUser('u-bagent');   // the agent changes it (and confirms it) while the processor's page is open
await api.saveAgentFees('deal-1', 'buyer', { commission: { basis: 'amount', amount: 13000, payer: 'buyer' }, admin: { amount: 250, payer: 'buyer' }, other: [] }, '');
await asUser('u-proc');
ok((await saveCommissionFromTask(api, r.t, '12600')) === false && (await api.getAgentFees('deal-1')).fees.buyer.commission.amount === 13000,
  'processor saves the task without touching Commission ($): the agent\'s newer 13,000 is kept');
msg = null; try { await saveCommissionFromTask(api, r.t, '14000'); } catch (e) { msg = e.message; }
ok(!!msg && /changed by someone else/.test(msg) && (await api.getAgentFees('deal-1')).fees.buyer.commission.amount === 13000,
  'processor types a different amount after the agent changed it: refused with a plain reload message, nothing overwritten');

// ---- confirmed by the agent: staff must give a reason, saved in the history ----
r = await prep('u-proc', buyerTask);
ok(r.t.commissionEdit && r.t.commissionEdit.needReason && r.html.includes('data-commission-reason') && r.html.includes('name="' + COMMISSION_REASON_FIELD + '"'), 'agent confirmed: the processor sees a reason box');
const hc = (await history('deal-1', 'buyer')).length;
msg = null; let field = null; try { await saveCommissionFromTask(api, r.t, '13500'); } catch (e) { msg = e.message; field = e.fieldErrors && e.fieldErrors[0].k; }
ok(msg === COMMISSION_REASON_ERROR && field === COMMISSION_REASON_FIELD, 'confirmed fees, no reason: plain message on the reason box');
ok((await api.getAgentFees('deal-1')).fees.buyer.commission.amount === 13000, 'nothing saved without the reason');
// through the form: Save is refused before any request
document.body.innerHTML = r.html;
let writes = 0;
const watch = (name) => { const orig = api[name]; api[name] = (...a) => { writes++; return orig.apply(api, a); }; };
['saveAgentFees', 'saveTaskForm'].forEach(watch);
mountIntakeForm(document.body, { api, t: r.t, afterSave() {} });
const formEl = document.querySelector('#tform');
document.querySelector('#tform [name="commission_shown"]').value = '13500';
formEl.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
for (let i = 0; i < 5; i++) await new Promise((res) => setTimeout(res, 0));
const rerr = document.querySelector('#tform .fld[data-k="' + COMMISSION_REASON_FIELD + '"] .ferr');
ok(writes === 0 && rerr && rerr.textContent === COMMISSION_REASON_ERROR, 'form Save without a reason: message on the reason box, no request');
document.querySelector('#tform [name="' + COMMISSION_REASON_FIELD + '"]').value = 'Agent agreed by phone (fake)';
formEl.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
for (let i = 0; i < 10; i++) await new Promise((res) => setTimeout(res, 0));
await asUser('u-proc');
const hcf = await history('deal-1', 'buyer');
const savedTask = await api.getTask(buyerTask);
ok((await api.getAgentFees('deal-1')).fees.buyer.commission.amount === 13500 && hcf.length === hc + 1 && hcf[0].reason === 'Agent agreed by phone (fake)', 'form Save with a reason: 13,500 saved, one history entry with the reason');
ok(!savedTask.formData || !(COMMISSION_REASON_FIELD in savedTask.formData), 'the reason is not stored in the task answers');

// ---- a completed task: staff overwrite keeps it complete ----
r = await prep('u-lagent', 't-2-commissions-lagent', 'deal-2');
await api.saveTaskForm('t-2-commissions-lagent', { ...r.t.formData, brokerage: 'Oak Street Realty (fake)', license_id: 'FAKE-0606', payout_method: 'At settlement', commission_shown: r.t.formData.commission_shown || '' }, { complete: true }).catch((e) => console.log('complete err', e.message));
await asUser('u-proc');
const beforeDone = await api.getTask('t-2-commissions-lagent');
r = await prep('u-proc', 't-2-commissions-lagent', 'deal-2');
if (beforeDone.status === 'done' && r.t.commissionEdit) {
  await saveCommissionFromTask(api, r.t, '9000', 'Correction (fake)');
  await api.saveTaskForm('t-2-commissions-lagent', { ...r.t.formData, commission_shown: '9000' }, { complete: true });
  const afterDone = await api.getTask('t-2-commissions-lagent');
  ok(afterDone.status === 'done' && Number(afterDone.formData.commission_shown) === 9000, 'completed task: staff overwrite changes the amount and the task stays complete');
} else ok(false, 'completed task setup (' + beforeDone.status + ', edit ' + !!r.t.commissionEdit + ')');

// ==== Rule 27 review fixes (CLA CRM Bot, Dec 22 2026): fresh Agent fees read at save time ====
const sideOf = async (dealId, side) => { return (await api.getAgentFees(dealId)).fees[side] || {}; };
const histAll = async (dealId, side) => { return (await api.getAgentFeeHistory(dealId)).filter((h) => h.side === side).length; };
const failingReads = () => { const orig = api.getAgentFees; api.getAgentFees = async () => { throw new Error('network down (fake)'); }; return () => { api.getAgentFees = orig; }; };
const L2 = 't-2-commissions-lagent';
const others = (sd) => (sd.other || []).map((o) => ({ description: o.description, amount: o.amount, paidTo: o.paidTo, payer: o.payer }));

// setup deal-2 listing: staff entered 8,000 with admin 250 and one other fee (not confirmed)
await asUser('u-proc');
await api.saveAgentFees('deal-2', 'listing', { commission: { basis: 'amount', amount: 8000, payer: 'seller' }, admin: { amount: 250, payer: 'seller' },
  other: [{ description: 'Courier', amount: 40, paidTo: 'Fast Courier (fake)', payer: 'seller' }] }, 'Reset (fake)');

// ---- staff: admin fee changed and an other fee added after the processor opened the page: both survive ----
r = await prep('u-proc', L2, 'deal-2');
ok(r.t.commissionEdit && r.t.commissionEdit.staff && !r.t.commissionEdit.needReason, 'staff: listing task editable, not confirmed');
await asUser('u-proc');
await api.saveAgentFees('deal-2', 'listing', { commission: { basis: 'amount', amount: 8000, payer: 'seller' }, admin: { amount: 400, payer: 'seller' },
  other: [{ description: 'Courier', amount: 40, paidTo: 'Fast Courier (fake)', payer: 'seller' }, { description: 'Signs', amount: 50, paidTo: 'Sign Co (fake)', payer: 'seller' }] }, '');
await asUser('u-proc');
ok(await saveCommissionFromTask(api, r.t, '8500'), 'staff: commission change saves after other fees changed');
let sd = await sideOf('deal-2', 'listing');
ok(sd.commission.amount === 8500, 'staff: the new commission 8,500 is saved');
ok(sd.admin && sd.admin.amount === 400, 'staff: the admin fee changed to 400 after the page opened survives (got ' + (sd.admin && sd.admin.amount) + ')');
ok(sd.other && sd.other.length === 2 && sd.other.some((o) => o.description === 'Signs'), 'staff: the other fee added after the page opened survives (got ' + (sd.other || []).length + ')');

// ---- same for the agent's own save (MF-127) ----
r = await prep('u-lagent', L2, 'deal-2');
await asUser('u-proc');
sd = await sideOf('deal-2', 'listing');
await api.saveAgentFees('deal-2', 'listing', { commission: { basis: 'amount', amount: 8500, payer: 'seller' }, admin: { amount: 450, payer: 'seller' },
  other: [...others(sd), { description: 'Photos', amount: 75, paidTo: 'Photo Co (fake)', payer: 'seller' }] }, 'Staff fix (fake)');
await asUser('u-lagent');
ok(await saveCommissionFromTask(api, r.t, '8600'), 'agent: commission change saves after other fees changed');
sd = await sideOf('deal-2', 'listing');
ok(sd.commission.amount === 8600 && sd.admin && sd.admin.amount === 450 && sd.other.length === 3, 'agent: admin fee 450 and the added other fee survive the agent save (admin ' + (sd.admin && sd.admin.amount) + ', other ' + sd.other.length + ')');

// ---- the fresh read fails: nothing saved, plain message, for staff and agent ----
for (const [id, label] of [['u-proc', 'staff'], ['u-lagent', 'agent']]) {
  r = await prep(id, L2, 'deal-2');
  const before = await sideOf('deal-2', 'listing'); const hb = await histAll('deal-2', 'listing');
  await asUser(id);
  const restore = failingReads();
  let m = null; try { await saveCommissionFromTask(api, r.t, '8700'); } catch (e) { m = e.message; }
  restore();
  const after = await sideOf('deal-2', 'listing');
  ok(m === COMMISSION_REREAD_ERROR, label + ': a failed fresh read refuses with a plain message (got ' + m + ')');
  ok(after.commission.amount === before.commission.amount && after.admin.amount === before.admin.amount && after.other.length === before.other.length && (await histAll('deal-2', 'listing')) === hb,
    label + ': a failed fresh read saved nothing and logged nothing');
}

// ---- failed fresh read while someone else changed the commission: still refused, nothing overwritten ----
r = await prep('u-proc', L2, 'deal-2');
await asUser('u-lagent');
sd = await sideOf('deal-2', 'listing');
await api.saveAgentFees('deal-2', 'listing', { commission: { basis: 'amount', amount: 9000, payer: 'seller' }, admin: { amount: 450, payer: 'seller' }, other: others(sd) }, '');
await asUser('u-proc');
let restore = failingReads();
msg = null; try { await saveCommissionFromTask(api, r.t, '9100'); } catch (e) { msg = e.message; }
restore();
ok(msg === COMMISSION_REREAD_ERROR && (await sideOf('deal-2', 'listing')).commission.amount === 9000, 'staff: failed fresh read after the agent set 9,000: refused, 9,000 kept');

// ---- unchanged amount: no fresh read, nothing saved, no history ----
r = await prep('u-proc', L2, 'deal-2');
{
  const hb = await histAll('deal-2', 'listing'); await asUser('u-proc');
  let reads = 0; const orig = api.getAgentFees; api.getAgentFees = async (...a) => { reads++; return orig.apply(api, a); };
  const res = await saveCommissionFromTask(api, r.t, String(r.t.commissionEdit.amount));
  api.getAgentFees = orig;
  ok(res === false && reads === 0 && (await histAll('deal-2', 'listing')) === hb, 'unchanged amount: saves nothing, adds no history, makes no extra read');
}

// ---- staff: the agent confirms the fees after the staff page opened: reason needed, no reason box, so reload ----
const B2 = 't-2-commissions-bagent';
await asUser('u-proc');
await api.saveAgentFees('deal-2', 'buyer', { commission: { basis: 'amount', amount: 7000, payer: 'buyer' }, admin: { amount: 200, payer: 'buyer' }, other: [] }, '');
r = await prep('u-proc', B2, 'deal-2');
ok(r.t.commissionEdit && r.t.commissionEdit.staff && !r.t.commissionEdit.needReason && !r.html.includes('data-commission-reason'), 'staff: no reason box while not confirmed');
await asUser('u-bagent');
await api.saveAgentFees('deal-2', 'buyer', { commission: { basis: 'amount', amount: 7000, payer: 'buyer' }, admin: { amount: 200, payer: 'buyer' }, other: [] }, '');   // the agent saves = confirms
ok(!!(await sideOf('deal-2', 'buyer')).confirmed, 'setup: the agent confirmed the buyer fees');
const hc2 = await histAll('deal-2', 'buyer');
await asUser('u-proc');
msg = null; try { await saveCommissionFromTask(api, r.t, '7500'); } catch (e) { msg = e.message; }
ok(msg === COMMISSION_REASON_RELOAD_ERROR && (await sideOf('deal-2', 'buyer')).commission.amount === 7000 && (await histAll('deal-2', 'buyer')) === hc2,
  'staff: confirmed after the page opened: told to reload and enter a reason, nothing saved (got ' + msg + ')');
r = await prep('u-proc', B2, 'deal-2');
ok(r.t.commissionEdit.needReason && r.html.includes('data-commission-reason'), 'staff: after reload the reason box is there');
ok(await saveCommissionFromTask(api, r.t, '7500', 'Agent agreed (fake)'), 'staff: with the reason, 7,500 saves');
sd = await sideOf('deal-2', 'buyer');
ok(sd.commission.amount === 7500 && sd.admin.amount === 200, 'staff: 7,500 stored, admin fee kept');

process.exit(fail ? 1 : 0);
