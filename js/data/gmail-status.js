/* GMAIL-ONLY-C (John Coester, chat 9:32 AM ET Nov 29 2026): Admin > Gmail Status. Every staff member who sends portal email,
 * Connected or Not connected. The database decides who is listed (public.admin_gmail_status, Admins and Super admins only). */
export const canSeeGmailStatus = (u) => !!u && !!u.isAdmin;
export const GMAIL_LABEL = { connected: ['Connected', 'ok'], needs_reconnect: ['Not connected (needs reconnecting)', 'bad'], not_connected: ['Not connected', 'bad'] };
export function gmailState(row = {}) { return GMAIL_LABEL[row.gmail] || GMAIL_LABEL.not_connected; }
export function gmailCounts(rows = []) {
  const connected = rows.filter((r) => r.gmail === 'connected').length;
  return { total: rows.length, connected, notConnected: rows.length - connected };
}
