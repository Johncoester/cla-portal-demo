// Admin > Gmail Status (GMAIL-ONLY-C, John Coester, chat 9:32 AM ET Nov 29 2026). No fallback sender: every portal email goes
// from the staff member's own Gmail, so admins can see at a glance who is connected and whose emails are not going out.
import { html, fmtDateTime, pill } from '../ui.js?v=202611161500';
import { canSeeGmailStatus, gmailState, gmailCounts } from '../data/gmail-status.js?v=202611314630';

export async function render({ api, user }) {
  if (!canSeeGmailStatus(user) || !api.listStaffGmailStatus) throw new Error('That page does not exist.');
  let rows = []; let failed = false;
  try { rows = await api.listStaffGmailStatus(); } catch (e) { failed = true; }
  const c = gmailCounts(rows);
  const tr = (r) => { const [label, cls] = gmailState(r); const name = `${r.firstName || ''} ${r.lastName || ''}`.trim() || r.email;
    return html`<tr data-gmail-row="${r.profileId}" data-gmail-state="${r.gmail || 'not_connected'}"><td><strong>${name}</strong><br><span class="muted small">${r.email}</span></td><td>${r.role}</td>
      <td>${pill(label, cls)}${r.gmail === 'connected' && r.gmailEmail ? html`<br><span class="muted small">${r.gmailEmail}</span>` : ''}</td>
      <td class="nowrap">${r.gmail === 'connected' && r.connectedAt ? fmtDateTime(r.connectedAt) : ''}</td>
      <td data-gmail-failed="${r.failed7d || 0}">${r.failed7d ? html`<strong>${r.failed7d}</strong>` : '0'}</td></tr>`; };
  const body = html`<div class="box-title"><h2><span class="h-ico"></span>Gmail Status</h2></div>
    <p class="notice info">Every portal email is sent from the staff member's own Gmail. Anyone marked Not connected needs to go to Profile Setting &gt; Gmail &gt; Connect, or their emails are not sent.</p>
    ${failed ? html`<p class="notice warn" data-gmail-status-error role="alert">Gmail status didn't load. Reload the page; if it still doesn't load, try again in a few minutes.</p>`
      : rows.length ? html`<p data-gmail-counts><strong>${c.connected}</strong> of ${c.total} staff connected${c.notConnected ? html` &middot; <strong>${c.notConnected}</strong> not connected` : ''}.</p>
        <div class="tbl-wrap"><table class="tbl striped" data-gmail-status><thead><tr><th>Staff member</th><th>Role</th><th>Gmail</th><th>Connected since</th><th>Emails not sent (last 7 days)</th></tr></thead><tbody>${rows.map(tr)}</tbody></table></div>`
      : html`<p class="muted" data-gmail-status-empty>No active staff found. Gmail status is available on CLA Portal Live Test.</p>`}`;
  return { title: 'Gmail Status', crumbs: [['Gmail Status']], body };
}
