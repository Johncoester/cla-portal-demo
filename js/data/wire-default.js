/* MF-130 (Matt Landsberg, Dec 6 2026; answer Dec 7: "saved default on their profile/preferences").
 * An agent saves their commission wire instructions once on their profile. On the Commission information task, choosing Wire
 * offers them: "Send to the wire instructions previously provided?". Yes fills the four bank fields; No leaves them blank.
 * Agents only, and only their own. Buyers, sellers and CLA staff never get this. Never the CLA wire instructions (those go to buyers only). */
import { routingOk, accountOk, maskAccount } from './constants.js?v=202612080470';

export const WIRE_DEFAULT_QUESTION = 'Send to the wire instructions previously provided?';
export const WIRE_DEFAULT_YES = 'Yes, use the wire instructions previously provided';
export const WIRE_DEFAULT_NO = 'No, I will enter different wire instructions';
export const WIRE_DEFAULT_FIELDS = Object.freeze(['bank_name', 'account_name', 'routing', 'account']);

/* The agent's typed values, trimmed and checked with the same rules the task form uses. Throws one plain sentence. */
export function cleanWireDefault(v) {
  const x = v || {};
  const bankName = String(x.bankName || '').trim();
  const accountName = String(x.accountName || '').trim();
  const routing = String(x.routing || '').replace(/\s+/g, '');
  const account = String(x.account || '').replace(/\s+/g, '');
  if (!bankName) throw new Error('Enter the bank name.');
  if (!accountName) throw new Error('Enter the name on the account.');
  if (!routingOk(routing)) throw new Error('Routing number must be a valid 9-digit routing number.');
  if (!accountOk(account)) throw new Error('Account number must be 4 to 17 digits.');
  if (bankName.length > 120 || accountName.length > 120) throw new Error('Bank name and name on the account must be 120 characters or fewer.');
  return { bankName, accountName, routing, account };
}

/* "First Bank, account ending 6789" (the full number is not shown in the question). */
export function wireDefaultSummary(d) {
  if (!d) return '';
  return `${d.bankName}, account ending ${String(d.account || '').slice(-4)}`;
}

/* The saved default as the Commission task's answer keys. */
export function wireDefaultAnswers(d) {
  if (!d) return {};
  return { bank_name: d.bankName, account_name: d.accountName, routing: d.routing, account: d.account };
}

export const wireDefaultMasked = (d) => (d ? maskAccount(d.account) : '');
