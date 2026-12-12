// MF-144 (Matt Landsberg, Portal Feedback Dec 11 2026, Agent User item 6): when a task is completed, open the next open task
// for this person on the same file, without going back to My Tasks. Earliest due date first; nothing left -> null.
const OPEN = ['todo', 'in_progress'];
export function pickNextTask(tasks, doneId) {
  const mine = (tasks || []).filter((t) => t && t.id !== doneId && t.mine && OPEN.includes(t.status));
  mine.sort((a, b) => String(a.dueDate || '9999-12-31').localeCompare(String(b.dueDate || '9999-12-31')) || String(a.title || '').localeCompare(String(b.title || '')));
  return mine[0] || null;
}
// One task-list read after the save. A failed read never blocks: the caller keeps its old behaviour.
export async function nextTaskHref(api, dealId, doneId) {
  if (!api || !api.listTasks || !dealId) return '';
  try { const next = pickNextTask(await api.listTasks(dealId), doneId); return next ? `/deals/${dealId}/tasks/${next.id}?next=1` : ''; } catch (e) { return ''; }
}
