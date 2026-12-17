/* MF-068 (Matt Landsberg, Portal Feedback Nov 25 2026): Order Status milestones can be
 * checked off on their own, in any order. deals.stage is the highest completed index (or 0 if none).
 * A missing milestones_done set is derived from stage; a Closed file with no saved set is all done.
 * MF-123 (Matt, Dec 6 2026): Seller Info Received sits at index 3, after Buyer Info. A leftover
 * length-10 set is expanded by inserting at that index (false, unless the file is Closed or all ten were true). */
export const MILESTONE_COUNT = 11;
/** Index of the MF-123 Seller Info Received step, and the length of a pre-MF-123 stored set. */
export const SELLER_INFO_INDEX = 3;
export const LEGACY_MILESTONE_COUNT = 10;

export function emptyMilestones() {
  return Array.from({ length: MILESTONE_COUNT }, () => false);
}

/** Backfill used for files that already have a linear stage and no saved set. Inclusive of the current step. */
export function milestonesFromStage(stage) {
  const n = Number(stage);
  const cur = Number.isInteger(n) ? Math.max(0, Math.min(MILESTONE_COUNT - 1, n)) : 0;
  return Array.from({ length: MILESTONE_COUNT }, (_, i) => i <= cur);
}

/** Turn a pre-MF-123 length-10 set into 11 steps by inserting at SELLER_INFO_INDEX. */
export function expandLegacyMilestones(raw, status) {
  if (!Array.isArray(raw) || raw.length !== LEGACY_MILESTONE_COUNT) return null;
  const insert = status === 'Closed' || raw.every(Boolean);
  return [...raw.slice(0, SELLER_INFO_INDEX).map((v) => !!v), !!insert, ...raw.slice(SELLER_INFO_INDEX).map((v) => !!v)];
}

export function parseMilestones(raw, stage, status) {
  if (Array.isArray(raw) && raw.length === MILESTONE_COUNT) return raw.map((v) => !!v);
  const expanded = expandLegacyMilestones(raw, status);
  if (expanded) return expanded;
  if (status === 'Closed') return Array.from({ length: MILESTONE_COUNT }, () => true);
  return milestonesFromStage(stage);
}

export function derivedStage(done) {
  const list = Array.isArray(done) ? done : [];
  let max = -1;
  for (let i = 0; i < list.length; i += 1) if (list[i]) max = i;
  return max < 0 ? 0 : max;
}

export function toggleMilestone(done, index) {
  const i = Number(index);
  if (!Number.isInteger(i) || i < 0 || i >= MILESTONE_COUNT) throw new Error('Unknown stage.');
  const next = (Array.isArray(done) && done.length === MILESTONE_COUNT ? done : parseMilestones(done, derivedStage(done))).slice();
  next[i] = !next[i];
  return next;
}

export function milestonesDoneCount(done) {
  return (Array.isArray(done) ? done : []).filter(Boolean).length;
}

/* MF-168 (Matt Landsberg, Portal Feedback Dec 16 2026, Gmail 1a27febd80ca6c04; confirmed Dec 16 3:49 PM ET, Gmail 1a2809e2634dba7c):
 * the 'Wire/Cash to Close Awareness' step (index 5) is no longer shown on any Order Status / closing progress bar, for every user.
 * The wire awareness checkbox on Agreements covers it now. Display only: STAGES, the stored milestones_done set and
 * deals.stage keep all 11 steps and their indexes, so reports and the database are unchanged. */
export const HIDDEN_MILESTONE_INDEX = 5;
export const VISIBLE_MILESTONE_COUNT = MILESTONE_COUNT - 1;
export const isVisibleMilestone = (i) => Number(i) !== HIDDEN_MILESTONE_INDEX;
export const visibleMilestoneIndexes = () => Array.from({ length: MILESTONE_COUNT }, (_, i) => i).filter(isVisibleMilestone);

/** How many of the SHOWN milestones are checked (the hidden wire step is not counted). */
export function visibleMilestonesDoneCount(done) {
  return (Array.isArray(done) ? done : []).filter((v, i) => v && isVisibleMilestone(i)).length;
}

/** 1-based position of a stored index among the shown steps (the hidden step gets the position of the next shown step). */
export function visibleStepNumber(index) {
  const i = Number(index) || 0;
  return visibleMilestoneIndexes().filter((v) => v < i).length + 1;
}

/** Linear progress (client and TC overviews) counted over the shown steps only.
 * done = shown steps before the current stage (all shown steps when Closed). If the current stage is the hidden step,
 * the next shown step (Processing) is shown as the current one. */
export function visibleLinearProgress(stage, status) {
  const total = VISIBLE_MILESTONE_COUNT;
  const vis = visibleMilestoneIndexes();
  if (status === 'Closed') return { total, done: total, currentIndex: null, stepNo: total, closed: true };
  const n = Number(stage);
  const cur = Number.isInteger(n) ? Math.max(0, Math.min(MILESTONE_COUNT - 1, n)) : 0;
  const done = vis.filter((i) => i < cur).length;
  const currentIndex = vis.includes(cur) ? cur : (vis.find((i) => i > cur) ?? null);
  const stepNo = currentIndex == null ? total : vis.indexOf(currentIndex) + 1;
  return { total, done, currentIndex, stepNo, closed: false };
}
