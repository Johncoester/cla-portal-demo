/* MF-127 (Matt, Dec 6 2026, Gmail 1a24c2ea923a7ccb; confirmed 1a24c3a0d255731f): "The commission field does not work; no amount can be entered."
 * Since FF-101b the Commission ($) box on the agent's Commission information task is a read-only mirror of Agent fees (one place keeps the
 * number). It looked like a normal empty box showing 0, so an agent typed into it and nothing happened. Now the agent can type the amount there:
 * saving the task saves that amount as their side's Agent fees commission first (the same save, the same checks and the same history as
 * the Agent fees box), then saves the task. CLA staff and the TC still see a clearly read-only box (they change it in Agent fees).
 * No database change: the task guard still rewrites Commission ($) from Agent fees. */
import { AGENT_ROLE_SIDE, readAgentFees, feeNumber } from './agent-fees.js?v=202611246500';
import { formatCommissionMoney, moneyAmountOrZero, totalCommissionAmount } from './templates.js?v=202612221810';

export const COMMISSION_EDIT_HINT = 'Type your commission amount. Saving this task saves it for CLA Title.';
// MF-131 (Matt, Dec 14 2026: "remove agent fees box"): agents no longer see the Agent fees box, so nothing an agent reads may point to it.
export const AGENT_COMMISSION_READONLY_HINT = 'Entered by CLA Title. To change it, message your processor.';
export const AGENT_COMMISSION_NOTE = 'Type your commission amount in Commission ($) below. Saving this task saves it for CLA Title, so it matches Accounting and the settlement statement. Enter a broker fee here if you have one. Total commission is your commission plus the broker fee.';
export const AGENT_COMMISSION_NOTE_V2 = 'CLA Title enters your commission and fees. To change them, message your processor.';
const AGENT_DESCRIPTION_FIXES = [
  ['Your commission amount stays in the Agent fees box.', 'Type your commission amount in Commission ($).'],
  ['Your commission and fees are entered in the Agent fees box under your agent task section on Tasks.', 'CLA Title enters your commission and fees.'],
];
/* MF-131: true when this person sees the Commission information task as an agent (a Buyer / Listing Agent, or an outside TC acting as one). */
export const viewsAsAgent = (user) => !!user && (user.roles || [user.role]).some((r) => !!AGENT_ROLE_SIDE[r]);
/* MF-131: display-only rewording of the commissions task for an agent. The hosted template text still names the Agent fees box; agents
 * no longer have that box, so the description, the 'Your commission' note and the read-only hint are reworded when drawn. No database change. */
export function agentCommissionWords(t, user) {
  if (!t || t.templateCode !== 'commissions' || !viewsAsAgent(user)) return t;
  t.agentNoFeesBox = true;
  if (typeof t.description === 'string') for (const [a, b] of AGENT_DESCRIPTION_FIXES) t.description = t.description.replace(a, b);
  const v3 = isCommissionTaskV3(t);
  t.fields = (t.fields || []).map((f) => (f && f.k === 'agent_fees_note' && typeof f.text === 'string' && /Agent fees/.test(f.text) ? { ...f, text: v3 ? AGENT_COMMISSION_NOTE : AGENT_COMMISSION_NOTE_V2 } : f));
  return t;
}
export const COMMISSION_READONLY_HINT = 'Shown from Agent fees. Change it in Agent fees under the agent task section on Tasks.';
export const COMMISSION_AMOUNT_ERROR = 'Commission ($) must be a dollar amount, like 14,550.';
export const BROKER_FEE_ERROR = 'Broker fee ($) must be a dollar amount, like 14,550.';
export const isCommissionTaskV3 = (t) => !!t && t.templateCode === 'commissions' && (t.fields || []).some((f) => f.k === 'broker_fee');

const amountError = (msg) => { const e = new Error(msg); e.fieldErrors = [{ k: 'commission_shown', msg }]; return e; };
const brokerError = (msg) => { const e = new Error(msg); e.fieldErrors = [{ k: 'broker_fee', msg }]; return e; };

/* Parse the typed Commission ($) with no network. A blank box is allowed (nothing changes). A bad amount throws a field error. */
export function parseCommissionTyped(typed) {
  const text = String(typed == null ? '' : typed).trim();
  if (!text) return { text, n: null };
  let n;
  try { n = feeNumber(text, 'Commission ($)'); } catch (e) { throw amountError(COMMISSION_AMOUNT_ERROR); }
  return { text, n };
}

/* Parse Broker fee ($) the same way, with no network. A blank box is allowed. A bad amount throws a field error. */
export function parseBrokerFeeTyped(typed) {
  const text = String(typed == null ? '' : typed).trim();
  if (!text) return { text, n: null };
  let n;
  try { n = feeNumber(text, 'Broker fee ($)'); } catch (e) { throw brokerError(BROKER_FEE_ERROR); }
  return { text, n };
}

const plainFee = (f) => !!f && !(Number(f.additional) > 0) && !(Number(f.base) > 0) && (!f.payer || f.payer === 'buyer' || f.payer === 'seller');

/* Sets t.commissionEdit when this person is the agent on the task's side and may type the amount here. Never throws; on any doubt the box stays read-only.
 * MF-174 (Matt, Dec 22 2026): CLA staff who may change this side's Agent fees (Processor, Preprocessor, Admin, Super admin) and a TC who
 * may change them can also type the amount here (since MF-075 a Preprocessor can edit Agent fees on any file,
 * assigned or not, so an unassigned Preprocessor gets the box too). It is the same single Agent fees amount, saved through the same save (same checks, same history). */
export async function prepareCommissionEdit({ api, deal, user, t }) {
  try {
    if (!isCommissionTaskV3(t) || !t.canFill || t.formHidden || !api.getAgentFees || !api.saveAgentFees || !user || !deal) return t;
    const side = AGENT_ROLE_SIDE[t.assignedRole];
    const mySides = (user.roles || [user.role]).map((r) => AGENT_ROLE_SIDE[r]).filter(Boolean);
    const outside = !!(user.accountRole || user.role === 'Outside user');   // an agent signs in as an outside user; staff and the TC never do
    if (!side || deal.transactionType === 'Refinance') return t;
    const asAgent = mySides.includes(side) || outside;
    const asStaff = !asAgent && !outside;   // CLA staff or the TC; whether they may change this side comes from Agent fees below
    if (!asAgent && !asStaff) return t;
    const view = await api.getAgentFees(deal.id);
    if (!view || !view.sides || view.sides[side] !== 'edit') return t;   // view-only Sales Person / Sales Team stay read-only (an unassigned Preprocessor can edit Agent fees since MF-075, so gets the box)
    const fees = (view.fees && view.fees[side]) || null;
    if (fees && fees.commission && !plainFee(fees.commission)) return t;   // base / additional amount / split: change it in Agent fees
    const amount = fees && fees.commission && fees.commission.amount != null ? Number(fees.commission.amount) : null;
    t.commissionFromFees = amount;
    // staff changing a fee the agent (or TC) confirmed must give a reason, the same rule as the Agent fees box
    const staffActor = asStaff && user.role !== 'Transaction Coordinator';
    t.commissionEdit = { side, dealId: deal.id, price: Number(deal.purchasePrice) || 0, fees, amount, staff: asStaff, needReason: !!(staffActor && fees && fees.confirmed), staffActor };
    t.formData = { ...(t.formData || {}), commission_shown: amount == null ? '' : formatCommissionMoney(amount) };
    t.formData.total_commission = formatCommissionMoney(moneyAmountOrZero(amount) + moneyAmountOrZero(t.formData.broker_fee));
  } catch (e) { delete t.commissionEdit; }
  return t;
}

export const COMMISSION_REASON_FIELD = 'commission_reason';
export const COMMISSION_REASON_ERROR = 'The agent confirmed these fees. Enter a reason for the change (the agent will see it).';
export const STAFF_COMMISSION_EDIT_HINT = 'CLA Title can overwrite this amount here. Saving this task saves it in Agent fees too, and the change is recorded in the Agent fees Change history.';
export const STAFF_COMMISSION_REASON_HINT = 'The agent confirmed these fees. If you change the amount, enter a reason below.';

/* The typed Commission ($) -> Agent fees. Returns true when something was saved. Throws a field error with a plain message.
 * Rule 27 review of PR 705 (CLA CRM Bot, Dec 22 2026): save_agent_fees replaces the whole side and deletes any fee missing from the payload.
 * So the payload is built from a FRESH Agent fees read made at save time (admin fee, other fees, commission payer as they are now), changing only
 * the commission amount. If that read fails or no longer shows this side as editable, nothing is saved. The same applies to the agent's MF-127 save. */
export const COMMISSION_REREAD_ERROR = 'The current Agent fees could not be checked, so the commission was not saved. Check your connection and try again, or reload the page. Nothing was saved.';
export const COMMISSION_NO_LONGER_EDIT_ERROR = 'You can no longer change the commission on this file. Reload the page. Nothing was saved.';
export const COMMISSION_CHANGED_ERROR = 'The commission was changed by someone else since you opened this task. Reload the page to see the new amount, then change it if needed. Nothing was saved.';
export const COMMISSION_REASON_RELOAD_ERROR = 'The agent confirmed these fees since you opened this task. Reload the page, change the amount again and enter a reason for the change. Nothing was saved.';
export const COMMISSION_NOW_COMPLEX_ERROR = 'The commission was changed since you opened this task and now has a split, base or additional amount. Reload the page and change it in Agent fees. Nothing was saved.';
const sameCents = (a, b) => (a == null && b == null) || (a != null && b != null && Math.round(a * 100) === Math.round(b * 100));
const readFail = (msg, k = 'commission_shown') => { const e = new Error(msg); e.fieldErrors = [{ k, msg }]; return e; };

export async function saveCommissionFromTask(api, t, typed, reason = '') {
  const ce = t.commissionEdit; if (!ce) return false;
  const { n } = parseCommissionTyped(typed);
  const fresh = async () => {
    let view;
    try { view = api.getAgentFees ? await api.getAgentFees(ce.dealId) : null; } catch (e) { throw readFail(COMMISSION_REREAD_ERROR); }
    if (!view || !view.sides) throw readFail(COMMISSION_REREAD_ERROR);
    if (view.sides[ce.side] !== 'edit') throw readFail(COMMISSION_NO_LONGER_EDIT_ERROR);
    return (view.fees && view.fees[ce.side]) || null;
  };
  const amountOf = (f) => (f && f.commission && f.commission.amount != null ? Number(f.commission.amount) : null);
  if (n == null) return false;   // left blank: nothing changes (an amount already in Agent fees stays)
  if (ce.amount != null && Math.round(n * 100) === Math.round(ce.amount * 100)) {
    // same as when the page opened (or as this form already saved). If the fee save went through but the task save then failed, and someone
    // changed the commission before the retry, show the current amount instead of leaving the old typed value on screen. Nothing is saved here.
    if (ce.savedOnce) {
      try {
        const now = amountOf(await fresh());
        if (!sameCents(now, n)) {
          ce.amount = now; t.commissionFromFees = now;
          const shown = formatCommissionMoney(moneyAmountOrZero(now));
          t.formData = { ...(t.formData || {}), commission_shown: shown };
          if (typeof document !== 'undefined') {
            const box = document.querySelector('[name="commission_shown"]'); if (box && !box.readOnly) box.value = commissionCurrency(shown);
            const tb = document.querySelector('[name="total_commission"]');
            if (tb) { const broker = document.querySelector('[name="broker_fee"]'); tb.value = commissionCurrency(totalCommissionAmount(now, broker ? broker.value : '')); }
          }
        }
      } catch (e) { /* display only: the task save stores the current Agent fees amount anyway (database guard) */ }
    }
    return false;
  }
  const f = (await fresh()) || {};
  const now = amountOf(f);
  // someone else may have changed the amount since this page opened. Saving must not put the old amount back, or replace their new one.
  if (!sameCents(now, ce.amount) && !sameCents(now, n)) throw amountError(COMMISSION_CHANGED_ERROR);
  if (f.commission && !plainFee(f.commission)) throw amountError(COMMISSION_NOW_COMPLEX_ERROR);
  if (sameCents(now, n)) { ce.amount = n; return false; }   // someone else already set exactly this amount: nothing to save, no history
  const why = String(reason == null ? '' : reason).trim();
  const needReason = !!(ce.staffActor && f.confirmed);   // from the fresh read: the agent may have confirmed after the page opened
  if (needReason && why.length < 3) {
    if (!ce.needReason) throw amountError(COMMISSION_REASON_RELOAD_ERROR);   // no reason box on this page: reload to get it
    const e = new Error(COMMISSION_REASON_ERROR); e.fieldErrors = [{ k: COMMISSION_REASON_FIELD, msg: COMMISSION_REASON_ERROR }]; throw e;
  }
  const c = f.commission || {};
  const input = { commissionBasis: 'amount', commissionAmount: String(n), commissionPayer: c.payer || '',
    adminAmount: f.admin ? f.admin.amount : '', adminPayer: f.admin ? f.admin.payer : '',
    other: (f.other || []).map((o) => ({ description: o.description, amount: o.amount, paidTo: o.paidTo, payer: o.payer })) };
  let payload;
  try { payload = readAgentFees(input, { side: ce.side, price: ce.price }); }
  catch (e) { throw amountError(/Add the sales price/.test(e.message) ? 'Add the sales price on the order first, so CLA Title can work out the commission %.' : e.message); }
  try { await api.saveAgentFees(ce.dealId, ce.side, payload, needReason ? why : ''); }
  catch (e) { throw amountError((ce.staff ? 'The commission' : 'Your commission') + ' was not saved. ' + (e.message || 'Try again, or ask CLA Title for help.')); }
  ce.amount = n; ce.savedOnce = true;   // a second save in this same form with the same amount changes nothing
  return true;
}

/* NG-15 (Nathaly Guerrero, Selling Agent UAT Video 04, confirmed Dec 18 2026 8:55 PM ET, Gmail 1a28c0328e171d7a; tracker row 698):
 * the dollar boxes on the Commission information task (Commission ($), Broker fee ($), Total commission ($)) show $X,XXX.XX, the same as the
 * money boxes on the new order screen (NG-2). Display only: every reader of these boxes already ignores "$" and commas (feeNumber,
 * moneyAmountOrZero, and the TEST database guard strips both), so saving, the total and Agent fees are unchanged. Blank stays blank;
 * anything that is not a plain amount is left as typed so the existing plain error still shows. */
export const COMMISSION_MONEY_KEYS = ['commission_amount', 'commission_shown', 'broker_fee', 'total_commission'];
export const isCommissionMoneyField = (t, f) => !!t && t.templateCode === 'commissions' && !!f && f.type === 'money' && COMMISSION_MONEY_KEYS.includes(f.k);
export function commissionCurrency(v) {
  const s = String(v == null ? '' : v);
  if (!s.trim()) return '';
  const plain = s.trim().replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(plain)) return s;
  const n = Number(plain);
  if (!Number.isFinite(n)) return s;
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
/* NG-15: the task page line under the description read "... · template commissions v3". Nathaly saw this internal template tag
 * (written "(view : template-commission-v1)" in the confirm-back) and asked for it to be removed. On the Commission information task the
 * "· template ..." part is left out for every role. Display only; no database change. */
export const hideCommissionTemplateTag = (t) => !!t && t.templateCode === 'commissions';
/* NG-15: also drop a literal "(view : template-...)" tag if a stored task description ever carries one. */
export function cleanTaskDescription(text) {
  if (typeof text !== 'string') return text;
  return text.replace(/\s*\(\s*view\s*:\s*template-[a-z0-9_-]+\s*\)/gi, '').replace(/[ \t]{2,}/g, ' ').trim();
}
/* NG-15: a Commission information dollar answer is saved as the plain number it always was ("1500.5"), never with "$" or commas, so stored
 * answers, comparisons and history stay the same as before. A blank or bad amount is returned unchanged. */
export function plainCommissionAmount(v) {
  if (typeof v !== 'string' || !v.trim()) return v;
  const plain = v.trim().replace(/[$,\s]/g, '');
  return /^\d+(\.\d+)?$|^\.\d+$/.test(plain) ? plain : v;
}
export function plainCommissionAnswers(t, data) {
  if (!t || t.templateCode !== 'commissions' || !data) return data;
  for (const k of COMMISSION_MONEY_KEYS) if (k in data) data[k] = plainCommissionAmount(data[k]);
  return data;
}
