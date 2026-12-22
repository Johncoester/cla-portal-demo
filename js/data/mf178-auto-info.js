/* MF-178 (Matt Landsberg, Portal Test Feedback Dec 22 2026, Gmail 1a29eaf7466c95e0; confirmed Dec 22 1:56 PM ET, Gmail 1a29f1ce7245feea):
 * when every task of the buyer's side on a file is completed, "Buyer Info Received" (stored milestone index 2) is checked automatically;
 * same for the seller's side and "Seller Info Received" (index 3). On hosted data a database trigger does this
 * (supabase/migrations/20261222190000_mf178_auto_info_milestones.sql). This is the same rule for the mock (demo) adapter:
 * mockTaskSnapshot / mockAutoInfoMilestones compare the tasks before and after each mock save, so every mock path that finishes,
 * cancels or removes a task is covered, the same way the trigger covers every database path. */
import { parseMilestones, derivedStage } from './milestones.js?v=202612171715';

export const INFO_MILESTONE = {
  'Client-Buyer': { index: 2, label: 'Buyer Info Received', side: 'buyer' },
  'Client-Seller': { index: 3, label: 'Seller Info Received', side: 'seller' },
};
const OPEN = ['todo', 'in_progress', 'blocked'];

/** id -> { dealId, role, status } for every task. */
export function mockTaskSnapshot(tasks) {
  const m = new Map();
  for (const t of tasks || []) m.set(t.id, { dealId: t.dealId, role: t.assignedRole, status: t.status });
  return m;
}

/** The (deal, side) pairs whose tasks just became fewer or more finished: a task finished or cancelled, an open task removed or moved away. */
export function sidesToCheck(before, tasks) {
  const out = new Map();
  const add = (dealId, role) => { if (INFO_MILESTONE[role] && dealId) out.set(`${dealId}|${role}`, { dealId, role }); };
  const now = new Map((tasks || []).map((t) => [t.id, t]));
  for (const t of tasks || []) {
    const b = before.get(t.id);
    if (!b) { if (t.status === 'done' || t.status === 'cancelled') add(t.dealId, t.assignedRole); continue; }
    if (b.status !== t.status) {
      if (t.status === 'done' || t.status === 'cancelled') add(t.dealId, t.assignedRole);
      if (b.role !== t.assignedRole && OPEN.includes(b.status)) add(b.dealId, b.role);
    } else if ((b.role !== t.assignedRole || b.dealId !== t.dealId) && OPEN.includes(b.status)) add(b.dealId, b.role);
  }
  for (const [id, b] of before) if (!now.has(id) && OPEN.includes(b.status)) add(b.dealId, b.role);
  return [...out.values()];
}

/** True when the side has at least one task that is not cancelled and none of its tasks is still open. */
export function sideAllDone(tasks, dealId, role) {
  const side = (tasks || []).filter((t) => t.dealId === dealId && t.assignedRole === role && t.status !== 'cancelled');
  return side.length > 0 && side.every((t) => t.status === 'done');
}

/** Apply the rule to the mock data. log(dealId, actorId, action, entity, entityId, detail). Returns how many milestones were checked. */
export function mockAutoInfoMilestones(d, before, log, actorId = null) {
  let n = 0;
  for (const { dealId, role } of sidesToCheck(before, d.tasks)) {
    const q = (d.deals || []).find((x) => x.id === dealId);
    if (!q || q.status === 'Closed' || q.status === 'Cancelled') continue;
    const m = INFO_MILESTONE[role];
    const set = parseMilestones(q.milestonesDone, q.stage, q.status);
    if (set[m.index] || !sideAllDone(d.tasks, dealId, role)) continue;
    set[m.index] = true;
    q.milestonesDone = set;
    q.stage = derivedStage(set);
    log(dealId, actorId, 'stage.changed', 'deal', dealId, `${m.label} checked automatically: all ${m.side} tasks are completed`);
    n += 1;
  }
  return n;
}
