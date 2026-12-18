/* MF-053 (Matt, Processor User-Task Grid notes Nov 11; confirmed Nov 12 8:47 AM ET and Nov 16 10:45 AM ET, FF-086 item 1).
 * One status per party. Task cells come from the grid rows already loaded.
 * partyRoles, when the screen has them, is the list of roles actually on that file (one read for the whole grid, not one per row).
 *   done     = every live task for that party on the file is complete (green check)
 *   past-due = any live open task is overdue (past its own due date, MF-166). This wins over due-soon and done.
 *   due-soon = any live open task is due soon (its own due date is coming up) and none are overdue.
 *   open     = the party is on the file and tasks are not all done and none are due-soon or past-due (the cell stays empty).
 *              That includes a party who is on the file but has no tasks yet.
 *   blank    = that party is not on the file. Cancelled tasks do not count as the party being on the file.
 * When partyRoles is omitted, a party counts as on the file only when they have a live task.
 * partyTaskMark is the only place that decides done / overdue / open. MF-057 plugs in there:
 * a task shared by more than one buyer, or more than one seller, counts as done only when every one of them has finished. */
export const PARTY_COLUMNS = [
  ['buyer', 'Buyer', 'Client-Buyer'],
  ['seller', 'Seller', 'Client-Seller'],
  ['buyer-agent', "Buyer's Agent", 'Buyer Agent'],
  ['listing-agent', 'Listing Agent', 'Listing Agent'],
];

/* Live task cells for one party on one file. Cancelled and not-on-file cells are left out by the caller filter inside.
 *   'done'     every live task is complete
 *   'past-due' any live open task is overdue (past its own due date). This wins
 *   'due-soon' any live open task is due soon and none are overdue
 *   'open'     a live task is still open and neither color applies
 *   null       no live task (the caller shows a blank cell, or an empty cell when the party is on the file)
 * MF-057 changes taskCopiesDone, which is the line that waits for every buyer or every seller. */
export function partyTaskMark(cells) {
  const live = liveCells(cells);
  if (!live.length) return null;
  // MF-166: overdue (filled red box) wins over due soon (orange X).
  if (live.some((c) => c.state === 'past-due')) return 'past-due';
  if (live.some((c) => c.state === 'due-soon')) return 'due-soon';
  if (live.every(taskCopiesDone)) return 'done';
  return 'open';
}

/* MF-057 puts "1 of 2 done" and who is left on the task cell. The party column is where that shows, now that the task columns are not on the grid. */
export function partyProgress(cells) {
  const labeled = liveCells(cells).filter((c) => c.label || c.remainingLabel);
  return {
    label: labeled.map((c) => c.label).filter(Boolean).join('; '),
    remainingLabel: labeled.map((c) => c.remainingLabel).filter(Boolean).join('; '),
  };
}

function liveCells(cells) {
  return (cells || []).filter((c) => c && c.state && c.state !== 'na');
}

/* One grid cell is one task. Several buyers or sellers share it as copies (total / done).
 * It is complete only when every copy is done. MF-057 changes this check. */
function taskCopiesDone(cell) {
  if (!cell || cell.state !== 'done') return false;
  const total = Number(cell.total);
  if (total > 1) return Number(cell.done) === total;
  return true;
}

export function partyStatusForFile(rows, fileId, partyRoles) {
  const knowParties = Array.isArray(partyRoles);
  const onFile = new Set(knowParties ? partyRoles : []);
  const byRole = new Map();
  for (const row of rows || []) {
    if (!row || !row.role) continue;
    const cell = (row.cells && row.cells[fileId]) || { state: 'na' };
    if (!byRole.has(row.role)) byRole.set(row.role, []);
    byRole.get(row.role).push(cell);
  }
  const out = {};
  for (const [key, , role] of PARTY_COLUMNS) {
    const cells = byRole.get(role);
    const mark = partyTaskMark(cells);
    const progress = partyProgress(cells);
    if (!mark) out[key] = { state: (knowParties && onFile.has(role)) ? 'open' : 'blank', ...progress };
    else out[key] = { state: mark, ...progress };
  }
  return out;
}
