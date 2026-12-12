/* MF-146 (Matt Landsberg, "Portal Feedback Dec 11", Agent User item 8; John approved Dec 12 2026).
 * On the Commission information task, under "How should we send your commission?", an agent can tick "Send to the same recipient as before".
 * It fills the payout method and its details from the agent's own most recent completed Commission information task on another file:
 * FedEx overnight (the check mailing address), Wire (bank details) or At settlement. Buyer Agent and Listing Agent, their own answers only.
 * Extends MF-130 (saved wire default on the profile, Buyer Agent only), which is unchanged. Database: public.get_my_last_commission_payout. */
export const SAME_RECIPIENT_LABEL = 'Send to the same recipient as before';
export const SAME_RECIPIENT_ROLES = Object.freeze(['Buyer Agent', 'Listing Agent']);
export const PAYOUT_DETAIL_KEYS = Object.freeze({
  'At settlement': Object.freeze([]),
  'FedEx overnight': Object.freeze(['mail_street', 'mail_unit', 'mail_city', 'mail_state', 'mail_zip']),
  Wire: Object.freeze(['bank_name', 'account_name', 'routing', 'account']),
});
export const ALL_PAYOUT_DETAIL_KEYS = Object.freeze([...PAYOUT_DETAIL_KEYS['FedEx overnight'], ...PAYOUT_DETAIL_KEYS.Wire]);

/* The database answer as the task's answer keys, or null. Masked numbers (View as) are never offered, so no bullets land in the boxes. */
export function cleanLastPayout(r) {
  if (!r || r.masked || !Object.prototype.hasOwnProperty.call(PAYOUT_DETAIL_KEYS, r.payout_method)) return null;
  const out = { payout_method: r.payout_method };
  for (const k of PAYOUT_DETAIL_KEYS[r.payout_method]) if (r[k] != null && String(r[k]).trim() !== '') out[k] = String(r[k]);
  if (r.payout_method === 'Wire' && !(out.bank_name && out.routing && out.account)) return null;
  if (r.payout_method === 'FedEx overnight' && !(out.mail_street && out.mail_city && out.mail_state && out.mail_zip)) return null;
  return out;
}

/* One plain line under the checkbox: "Wire to First Bank, account ending 6789". */
export function lastPayoutSummary(p) {
  if (!p) return '';
  if (p.payout_method === 'Wire') return `Wire to ${p.bank_name}, account ending ${String(p.account || '').slice(-4)}`;
  if (p.payout_method === 'FedEx overnight') return `FedEx overnight check to ${[p.mail_street, p.mail_unit].filter(Boolean).join(' ')}, ${p.mail_city}, ${p.mail_state} ${p.mail_zip}`;
  return 'At settlement';
}

/* True when the form already holds exactly these answers (the box starts ticked on a saved form). */
export function formMatchesPayout(get, p) {
  if (!p || get('payout_method') !== p.payout_method) return false;
  return PAYOUT_DETAIL_KEYS[p.payout_method].every((k) => String(get(k) || '') === String(p[k] || ''));
}
