/* NG-11 (Nathaly Guerrero, SellerRegistration.mp4, Gmail 1a2847c7dea8a6af; confirmed Dec 17 2026 12:26 PM ET, Gmail 1a2850aa6ce2d098):
 * "alert the processor as soon as the client says they won't attend closing OR picks online settlement. Either answer should trigger it."
 * Pure helpers, no network. Used by the mock adapter; mirrored in SQL by the tasks trigger
 * private.tasks_closing_attendance_alert (supabase/migrations/20261217142500_ng11_closing_attendance_alert.sql).
 *
 * Answers on the buyer's or seller's Personal information task:
 *   attending_closing = 'No'      -> "Attending the closing?" answered No
 *   settlement_type   = 'Online'  -> "In-person or online settlement?" answered Online (seller copies only)
 * An alert goes out when the saved answers NEWLY show one of those: the answer was not there before this save.
 * Re-saving the same answers sends nothing. Changing back to Yes / In person and later to No / Online again sends a new alert. */

export const CLOSING_ALERT_ROLES = ['Client-Buyer', 'Client-Seller'];

const val = (d, k) => String((d && d[k]) == null ? '' : d[k]).trim().toLowerCase();
export const closingAlertState = (data) => ({ notAttending: val(data, 'attending_closing') === 'no', online: val(data, 'settlement_type') === 'online' });

/* Which answers are new in this save, or null when nothing new needs an alert. */
export function closingAlertChange(templateCode, role, before, after) {
  if (templateCode !== 'personal_info' || !CLOSING_ALERT_ROLES.includes(role)) return null;
  const b = closingAlertState(before); const a = closingAlertState(after);
  const notAttending = a.notAttending && !b.notAttending;
  const online = a.online && !b.online;
  return notAttending || online ? { notAttending, online } : null;
}

export function closingAlertTitle({ name, role, fileNumber, notAttending, online }) {
  const who = role === 'Client-Seller' ? 'Seller' : 'Buyer';
  const what = notAttending && online ? "won't attend closing and picked online settlement"
    : notAttending ? "won't attend closing" : 'picked online settlement';
  return `${String(name || '').trim() || `The ${who.toLowerCase()}`} (${who}) on ${fileNumber || 'a file'}: ${what}. Please reach out to find out where they will sign.`;
}
