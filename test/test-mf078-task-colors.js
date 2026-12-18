/* MF-166 (Matt, "Portal Feedback Dec 16", Dec 16 2026; confirmed Dec 17 2026 9:40 AM ET, Gmail 1a28472bc7513e01).
   This file used to check MF-078 (red = settlement within 7 days, orange = 7+ days past due). Matt asked for the
   colors to be replaced: overdue (the task is past its OWN due date) is a filled red box; due soon (the task's own
   due date is coming up) is an orange X. Defaults pending Matt's confirmation: due soon = today through 3 days ahead;
   overdue starts the day after the due date. Done and cancelled never get either mark. The settlement date is not used.
   Fake dates only. Nothing is applied on a hosted project. */
import { readFileSync } from 'node:fs';
import { taskUrgency, calendarDaysBetween, urgencyTone, urgencyGridState, strongestUrgency, overdueBoxHtml, DUE_SOON_DAYS, OVERDUE_AFTER_DAYS } from '../js/data/task-urgency.js';
import { partyTaskGridCell } from '../js/data/party-task-completion.js';
import { buildTaskGrid } from '../js/data/task-board.js';
import { partyStatusForFile, partyTaskMark } from '../js/data/task-grid-parties.js';
import { CLS } from '../js/pages/dealtasks.js';
import { toText } from '../js/ui.js';
import { render } from '../js/pages/dealtasks.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const TODAY = '2026-11-27';
const open = (over) => ({ id: 't1', status: 'todo', dueDate: '2026-12-20', ...over });
const u = (over, today = TODAY) => taskUrgency(open(over), { today, closingDate: over && over.closingDate });

ok(DUE_SOON_DAYS === 3 && OVERDUE_AFTER_DAYS === 1, 'the defaults are due soon within 3 days and overdue the day after the due date');
ok(calendarDaysBetween('2026-11-27', '2026-11-30') === 3, '3 days ahead is exactly 3 calendar days');

ok(u({ dueDate: '2026-11-26' }) === 'red', 'a task due yesterday is overdue (red box)');
ok(u({ dueDate: '2026-11-20' }) === 'red', 'a task 7 days past its due date is overdue (red box)');
ok(u({ dueDate: '2026-11-22' }) === 'red', 'a task 5 days past its due date is overdue (no 7-day wait any more)');
ok(u({ dueDate: '2026-11-27' }) === 'orange', 'a task due today is due soon (orange X), not overdue');
ok(u({ dueDate: '2026-11-28' }) === 'orange', 'a task due tomorrow is due soon');
ok(u({ dueDate: '2026-11-30' }) === 'orange', 'a task due 3 days ahead is due soon');
ok(u({ dueDate: '2026-12-01' }) === '', 'a task due 4 days ahead has no mark');
ok(u({ dueDate: '2026-12-20' }) === '', 'a task due far ahead has no mark');
ok(u({ dueDate: '' }) === '', 'a task with no due date has no mark');
ok(taskUrgency(open({ dueDate: '2026-12-20' }), { today: TODAY, closingDate: '2026-11-27' }) === '', 'settlement today no longer makes an open task red');
ok(taskUrgency(open({ dueDate: '2026-12-20' }), { today: TODAY, closingDate: '2026-12-01' }) === '', 'settlement within 7 days no longer makes an open task red');
ok(u({ status: 'in_progress', dueDate: '2026-11-26' }) === 'red', 'started tasks use the same date rules');
ok(u({ status: 'blocked', dueDate: '2026-11-29' }) === 'orange', 'blocked tasks use the same date rules');
ok(u({ status: 'done', dueDate: '2026-11-20' }) === '', 'a done task never gets a mark, even when past due');
ok(u({ status: 'done', dueDate: '2026-11-28' }) === '', 'a done task never gets the due-soon mark');
ok(u({ status: 'cancelled', dueDate: '2026-11-20' }) === '', 'a cancelled task never gets a mark');
ok(taskUrgency(open({ dueDate: '2026-11-20' }), {}) === '', 'with no today, no mark');
ok(taskUrgency({ status: 'todo', due_date: '2026-11-26' }, { today: TODAY }) === 'red', 'a hosted row with due_date works too');
ok(urgencyTone('red') === 'is-past-due' && urgencyTone('orange') === 'is-due-soon', 'the Tasks tab uses the overdue and due-soon row classes');
ok(urgencyGridState('red') === 'past-due' && urgencyGridState('orange') === 'due-soon', 'the Task Grid uses the overdue and due-soon cell states');
ok(strongestUrgency(['orange', 'red', '']) === 'red', 'overdue is the stronger of the two marks');
ok(overdueBoxHtml('3 overdue') === '<span class="overdue-box" data-overdue-box>3 overdue</span>', 'the overdue box carries its label');
ok(overdueBoxHtml('<b>') === '<span class="overdue-box" data-overdue-box>&lt;b&gt;</span>', 'the overdue box escapes its label');

ok(CLS.todo === 'todo' && CLS.in_progress === 'info' && CLS.todo !== CLS.in_progress, '"to do" uses its own pill class, not the started color');
const css = readFileSync(new URL('../css/portal.css', import.meta.url), 'utf8');
ok(/\.pill\.todo/.test(css) && /\.pill\.info/.test(css), 'the stylesheet has a distinct to-do pill');
ok(/\.overdue-box \{[^}]*background: var\(--bad\); color: #fff/.test(css), 'the overdue box is filled red with white text');
ok(/\.overdue-square \{[^}]*background: var\(--bad\)/.test(css), 'the Task Grid overdue mark is a filled red square');
ok(/tr\.is-past-due td \{ background: var\(--bad-bg\)/.test(css), 'overdue rows on the Tasks tab are red');
ok(/tr\.is-due-soon td \{ background: #fff4e5/.test(css), 'due-soon rows on the Tasks tab are orange');

const cell = (copies, close) => partyTaskGridCell(copies, TODAY, close);
ok(cell([open({ dueDate: '2026-11-26' })], '2026-12-20').state === 'past-due', 'the grid cell is overdue the day after the due date');
ok(cell([open({ dueDate: '2026-11-29' })], '2026-12-20').state === 'due-soon', 'the grid cell is due soon 2 days before the due date');
ok(cell([open({ dueDate: '2026-12-20' })], '2026-11-27').state === 'pending', 'the grid cell stays plain when settlement is today but the task is not due soon');
ok(cell([open({ dueDate: '2026-11-26' }), open({ id: 't2', dueDate: '2026-11-28' })], '2026-12-20').state === 'past-due', 'overdue wins over due soon on the grid');
ok(cell([open({ status: 'done', dueDate: '2026-11-20' })], '2026-12-04').state === 'done', 'a done grid cell stays done');

const deal = (id, closingDate) => ({ id, fileNumber: 'MD-' + id, street: id + ' St', city: 'Baltimore', state: 'MD', zip: '21201', closingDate, status: 'Open', transactionType: 'Purchase' });
const task = (id, dealId, status, dueDate) => ({ id, dealId, assignedRole: 'Client-Buyer', title: 'Upload ID', status, dueDate, completedAt: status === 'done' ? '2026-11-10T15:00:00Z' : null });
const grid = buildTaskGrid([
  task('soon', 'c1', 'todo', '2026-11-29'),
  task('late', 'c2', 'todo', '2026-11-26'),
  task('done', 'c3', 'done', '2026-11-20'),
  task('settle', 'c4', 'todo', '2026-12-20'),
], [deal('c1', '2026-12-20'), deal('c2', '2026-12-20'), deal('c3', '2026-11-27'), deal('c4', '2026-11-27')], TODAY);
ok(partyStatusForFile(grid.rows, 'c1').buyer.state === 'due-soon', 'the party mark is due soon when the task is due in 2 days');
ok(partyStatusForFile(grid.rows, 'c2').buyer.state === 'past-due', 'the party mark is overdue when the task is past its due date');
ok(partyStatusForFile(grid.rows, 'c3').buyer.state === 'done', 'a completed party stays a check even when its due date passed');
ok(partyStatusForFile(grid.rows, 'c4').buyer.state === 'open', 'a party whose task is not due soon is plain even when settlement is today');
ok(partyTaskMark([{ state: 'due-soon' }, { state: 'past-due' }]) === 'past-due', 'a party with both marks shows the overdue red box');

// Tasks tab rows, with the clock held at TODAY so the dates above apply.
const RealDate = Date;
const frozenMs = new RealDate(TODAY + 'T12:00:00').getTime();
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(frozenMs); } static now() { return frozenMs; } };
const dealPage = { id: 'd1', transactionType: 'Purchase', closingDate: '2026-11-27', participants: [] };
const pageTasks = [
  { id: 't-late', title: 'Upload ID', status: 'todo', assignedRole: 'Client-Buyer', kind: 'simple', dueDate: '2026-11-26', dealId: 'd1', canTick: true },
  { id: 't-soon', title: 'Personal information', status: 'in_progress', assignedRole: 'Client-Buyer', kind: 'simple', dueDate: '2026-11-29', dealId: 'd1', canTick: true },
  { id: 't-far', title: 'Survey', status: 'todo', assignedRole: 'Client-Buyer', kind: 'simple', dueDate: '2026-12-20', dealId: 'd1', canTick: true },
  { id: 't-done', title: 'Home warranty', status: 'done', assignedRole: 'Client-Buyer', kind: 'simple', dueDate: '2026-11-20', dealId: 'd1', canTick: true },
  { id: 'a-late', title: 'Commission information', status: 'todo', assignedRole: 'Buyer Agent', kind: 'agent', dueDate: '2026-11-26', dealId: 'd1', mine: true },
  { id: 'a-soon', title: 'Agent upload', status: 'todo', assignedRole: 'Buyer Agent', kind: 'agent', dueDate: '2026-11-29', dealId: 'd1', mine: true },
  { id: 'a-done', title: 'Agent done', status: 'done', assignedRole: 'Buyer Agent', kind: 'agent', dueDate: '2026-11-20', dealId: 'd1', mine: true },
];
globalThis.location = { hash: '#/deals/d1/tasks', search: '', pathname: '/' };
const api = { listTasks: async () => pageTasks, listAgreements: async () => ({ agreements: [] }) };
const rowOf = (h, id) => { const at = h.indexOf('data-task-row="' + id + '"'); const start = h.lastIndexOf('<tr', at); return h.slice(start, h.indexOf('</tr>', at)); };
for (const [role, user] of [
  ['Processor', { id: 'u-proc', role: 'Processor', roles: ['Processor'] }],
  ['Transaction Coordinator', { id: 'u-tc', role: 'Transaction Coordinator', roles: ['Transaction Coordinator'] }],
  ['Client-Buyer', { id: 'u-buyer', role: 'Client-Buyer', roles: ['Client-Buyer'] }],
  ['Client-Seller', { id: 'u-seller', role: 'Client-Seller', roles: ['Client-Seller'] }],
  ['Buyer Agent', { id: 'u-ba', role: 'Buyer Agent', roles: ['Buyer Agent'] }],
]) {
  const h = toText((await render({ api, user, deal: dealPage, refresh() {} })).body);
  const late = rowOf(h, 't-late'), soon = rowOf(h, 't-soon'), far = rowOf(h, 't-far'), done = rowOf(h, 't-done');
  if (!late && role === 'Buyer Agent') {
    // FF-101a: an agent sees only their own tasks (My Tasks).
    const aLate = rowOf(h, 'a-late'), aSoon = rowOf(h, 'a-soon'), aDone = rowOf(h, 'a-done');
    ok(aLate.includes('data-task-tone="is-past-due"') && aLate.includes('data-overdue-box'), role + ': an overdue own task row is red and shows the filled red box');
    ok(aSoon.includes('data-task-tone="is-due-soon"') && aSoon.includes('data-due-soon-mark'), role + ': a due-soon own task row is orange and shows the orange X');
    ok(!aDone.includes('data-overdue-box') && !aDone.includes('data-due-soon-mark'), role + ': a done own task shows neither mark');
    continue;
  }
  ok(late.includes('data-task-tone="is-past-due"') && late.includes('data-overdue-box'), role + ': an overdue task row is red and shows the filled red box');
  ok(soon.includes('data-task-tone="is-due-soon"') && soon.includes('data-due-soon-mark') && !soon.includes('data-overdue-box'), role + ': a due-soon task row is orange and shows the orange X');
  ok(!far.includes('is-past-due') && !far.includes('is-due-soon') && !far.includes('data-overdue-box'), role + ': a task due later, with settlement today, has no mark');
  ok(!done.includes('data-overdue-box') && !done.includes('data-due-soon-mark') && done.includes('data-task-tone="is-done"'), role + ': a done task shows neither mark');
}
globalThis.Date = RealDate;

const page = readFileSync(new URL('../js/pages/dealtasks.js', import.meta.url), 'utf8');
const gridPage = readFileSync(new URL('../js/pages/taskgrid.js', import.meta.url), 'utf8');
ok(page.includes('task-urgency.js') && gridPage.includes('overdue-square') && gridPage.includes('past-due'), 'both the Tasks tab and the Task Grid use the MF-166 marks');

console.log(fail ? fail + ' failed' : 'mf166 task colors passed');
if (fail) process.exit(1);
