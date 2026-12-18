/* MF-166 (Matt, "Portal Feedback Dec 16", Dec 16 2026; confirmed Dec 17 2026 9:40 AM ET, Gmail 1a28472bc7513e01).
 * Colors for open tasks (to do, started, blocked) on the file's Tasks tab and the Task Grid. Replaces MF-078.
 * 'red'    = overdue: the task's own due date has passed (starts the day after the due date). Shown as a filled red box.
 * 'orange' = due soon: the task's own due date is today or within the next few days. Shown as an orange X.
 * The settlement / closing date is no longer used. Done and cancelled tasks never get either mark.
 * The two numbers below are defaults pending Matt's confirmation. */

export const OPEN_URGENCY_STATUSES = ['todo', 'in_progress', 'blocked'];

// Pending Matt's confirmation: due soon = due today or up to this many days ahead.
export const DUE_SOON_DAYS = 3;
// Pending Matt's confirmation: overdue starts this many days after the due date (1 = the day after).
export const OVERDUE_AFTER_DAYS = 1;

export function calendarDaysBetween(fromYmd, toYmd) {
  const a = ymdParts(fromYmd);
  const b = ymdParts(toYmd);
  if (!a || !b) return null;
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 864e5);
}

function ymdParts(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || '').trim());
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return { y, m: mo, d };
}

export function isOpenUrgencyStatus(task) {
  return !!(task && OPEN_URGENCY_STATUSES.includes(task.status));
}

export function closingDateOf(task, closingDate) {
  return closingDate || (task && (task.closingDate || (task.deal && task.deal.closingDate))) || '';
}

/* Returns 'red' (overdue), 'orange' (due soon), or '' for a single task.
 * closingDate is accepted so callers need not change, but is not used (MF-166). */
export function taskUrgency(task, { today } = {}) {
  if (!isOpenUrgencyStatus(task) || !today) return '';
  const due = task.dueDate || task.due_date || '';
  if (!due) return '';
  const untilDue = calendarDaysBetween(today, due);
  if (untilDue == null) return '';
  if (-untilDue >= OVERDUE_AFTER_DAYS) return 'red';
  if (untilDue >= 0 && untilDue <= DUE_SOON_DAYS) return 'orange';
  return '';
}

/* File Tasks tab row class. is-past-due is drawn as the overdue (red) row; is-due-soon as the due-soon (orange) row. */
export function urgencyTone(urgency) {
  if (urgency === 'red') return 'is-past-due';
  if (urgency === 'orange') return 'is-due-soon';
  return '';
}

/* Task Grid cell / party mark for the strongest open copy. */
export function urgencyGridState(urgency) {
  if (urgency === 'red') return 'past-due';
  if (urgency === 'orange') return 'due-soon';
  return '';
}

/* Overdue (red) wins over due soon (orange). */
export function strongestUrgency(values) {
  if ((values || []).includes('red')) return 'red';
  if ((values || []).includes('orange')) return 'orange';
  return '';
}

/* MF-166: the filled red box that marks an overdue task on the Open Tasks list, the task lists and the dashboards.
 * text is the label inside the box ("overdue", "3 overdue"). */
export function overdueBoxHtml(text = 'overdue') {
  return `<span class="overdue-box" data-overdue-box>${String(text == null ? '' : text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}</span>`;
}
