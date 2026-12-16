// NG-2 (Nathaly Guerrero, Dec 16 2026 video, confirmed "Yes, this is correct"): money boxes on the new order screen show
// $X,XXX.XX once the user leaves the box, the way Qualia does (typing 550000 ends as $550,000.00).
// Display only. While typing, the existing comma format (Matt, Nov 3 (b), formatMoneyInput in app.js) stays, so the cursor does not jump.
// Every save still reads the box through moneyAmount (js/data/constants.js), which ignores "$" and commas, so the stored number is unchanged.
// Blank stays blank (never turned into $0.00). Anything that is not a valid amount is left as typed so the save check can refuse it.
// NG-1 (Initial / Additional Deposit): a new money box only needs data-money and to sit inside the new order form (#nof) to get this.
import { moneyAmount } from './constants.js?v=202612080470';

export const ORDER_MONEY_FORM = '#nof';
export function moneyDollars(v) {
  const s = String(v == null ? '' : v);
  if (!s.trim()) return '';
  let n; try { n = moneyAmount(s); } catch (e) { return s; }
  if (n == null) return '';
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export const isOrderMoneyInput = (el) => !!(el && typeof el.closest === 'function' && el.hasAttribute('data-money') && el.closest(ORDER_MONEY_FORM));
export function showOrderMoney(el) { if (!isOrderMoneyInput(el)) return; const next = moneyDollars(el.value); if (next !== el.value) el.value = next; }
// Every money box in the new order form that the user is not typing in (skip = the box that just fired the event).
export function showOrderMoneyAll(form, skip = null) {
  if (!form || typeof form.querySelectorAll !== 'function') return;
  form.querySelectorAll('input[data-money]').forEach((el) => { if (el !== skip && document.activeElement !== el) showOrderMoney(el); });
}
