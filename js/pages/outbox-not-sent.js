// GMAIL-ONLY-D (John Coester, chat 9:32 AM ET Nov 29 2026): "Show a 'Not sent' status with the reason on the order wherever the
// email would appear, so the processor sees it on the file." One shared display for every file screen that shows portal email
// (Email tab, Messages, and the task Remind / history lines once CONNECT-REMIND uses taskNotSentLine). Reads only outbox rows
// the database already lets this person read (outbox_select: Admins, and processors, preprocessors and TCs on their own files).
import { html, fmtDateTime, pill } from '../ui.js?v=202611161500';

export const NOT_SENT = ['failed', 'skipped', 'blocked'];
const LABEL = { failed: ['Not sent', 'bad'], skipped: ['Not sent', 'bad'], blocked: ['Not sent (held)', 'warn'] };

/* who gets the outbox read at all: staff who can open the Reminder Outbox (no call for clients, agents or sales) */
export function canSeeFileOutbox(u) {
  if (!u) return false;
  return !!u.isAdmin || ['Processor', 'Preprocessor', 'Transaction Coordinator', 'Admin', 'Super admin'].includes(u.role);
}

/* the plain reason: what the sender wrote, else the portal hold, else a generic line. Never a raw code. */
export function notSentReason(o = {}) {
  const r = String(o.statusReason || '').trim();
  if (r) return r;
  const b = String(o.sendBlocked || '').trim();
  if (b) return `Held by the portal: ${b}`;
  return 'The email was not sent. Open the Reminder Outbox for details.';
}
export function notSentRows(rows = []) {
  return (rows || []).filter((o) => o && NOT_SENT.includes(o.status))
    .sort((a, b) => String(b.processedAt || b.createdAt || '').localeCompare(String(a.processedAt || a.createdAt || '')));
}
export function notSentItem(o) {
  const [label, cls] = LABEL[o.status] || LABEL.failed;
  const to = o.toName ? `${o.toName} <${o.toEmail || ''}>` : (o.toEmail || '');
  return html`<li data-not-sent="${o.id}" data-not-sent-status="${o.status}">${pill(label, cls)} <strong>${o.subject || '(no subject)'}</strong> to ${to}
    <span class="muted small">${fmtDateTime(o.processedAt || o.createdAt)}</span><br><span class="small" data-not-sent-reason>${notSentReason(o)}</span></li>`;
}
/* the file-level box. Empty string when nothing on the file failed. */
export function notSentPanel(rows = [], { limit = 5 } = {}) {
  const list = notSentRows(rows);
  if (!list.length) return '';
  const shown = list.slice(0, limit);
  return html`<div class="notice warn" data-not-sent-panel role="status"><strong>${list.length === 1 ? '1 email on this file was not sent' : `${list.length} emails on this file were not sent`}</strong>
    <ul class="plain" data-not-sent-list>${shown.map(notSentItem)}</ul>${list.length > shown.length ? html`<p class="small">${list.length - shown.length} more in the <a href="#/outbox">Reminder Outbox</a>.</p>` : html`<p class="small">All automatic emails: <a href="#/outbox">Reminder Outbox</a>.</p>`}</div>`;
}
/* one line for a task (Remind and the task history): the latest email for that task when it was not sent. For CONNECT-REMIND (PR 454). */
export function taskNotSentLine(rows = [], taskId) {
  const mine = (rows || []).filter((o) => o && o.taskId === taskId)
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const last = mine[0];
  if (!last || !NOT_SENT.includes(last.status)) return '';
  const [label, cls] = LABEL[last.status] || LABEL.failed;
  return html`<span class="small" data-task-not-sent="${taskId}">${pill(label, cls)} ${notSentReason(last)}</span>`;
}
/* read the file's outbox once; never throws (no outbox, no box) */
export async function loadFileOutbox(api, deal, user) {
  if (!api || typeof api.listDealOutbox !== 'function' || !deal || !deal.id || !canSeeFileOutbox(user)) return [];
  try { return (await api.listDealOutbox(deal.id)) || []; } catch (e) { return []; }
}
