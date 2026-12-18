/* MF-166 (Matt, confirmed Dec 17 2026 9:40 AM ET, Gmail 1a28472bc7513e01): the Open Tasks list, the All tasks
   list, the dashboards and the Open Orders list show an overdue task with a filled red box instead of the old
   light "overdue" pill. Fake data only. */
import { readFileSync } from 'node:fs';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

for (const [file, what] of [
  ['js/pages/open-tasks.js', 'the Open Tasks list'],
  ['js/pages/taskboard.js', 'the All tasks list (and the Work queue task list)'],
  ['js/pages/dashboard.js', 'the dashboards'],
  ['js/pages/orders.js', 'the Open Orders list'],
  ['js/pages/dealintake.js', 'Intake by person'],
  ['js/pages/client-home.js', 'the buyer / seller home cards'],
  ['js/pages/dealtasks.js', "the file's Tasks tab"],
]) {
  const s = src(file);
  ok(s.includes('overdueBoxHtml'), what + ' uses the filled red overdue box');
  const taskText = file === 'js/pages/dashboard.js' ? s.split('\n').filter((l) => !l.includes('emdDueDate')).join('\n') : s;
  const taskPills = [...taskText.matchAll(/pill\(([^()]*(?:\([^()]*\)[^()]*)*), 'bad'\)/g)].filter((m) => /overdue/i.test(m[1]) && !/emd/i.test(m[0]));
  ok(taskPills.length === 0, what + ' no longer uses the old light overdue pill' + (taskPills.length ? ': ' + taskPills[0][0] : ''));
}
const dash = src('js/pages/dashboard.js');
ok(dash.includes("overdue ? html` ${pill('Overdue', 'bad')}`"), 'the TC dashboard EMD card keeps its own Overdue pill (an EMD, not a task)');

const { toText } = await import('../js/ui.js');
const { openTaskRows } = await import('../js/pages/open-tasks.js');
const rows = openTaskRows([{ id: 't1', dealId: 'd1', title: 'Upload ID', status: 'todo', dueDate: '2020-01-01', mine: true, deal: { id: 'd1', status: 'Open' } }], [{ id: 'd1', fileNumber: 'MD-1', status: 'Open' }], '2026-12-17');
ok(rows.length === 1 && rows[0].overdue === true, 'a task due before today is overdue on the Open Tasks list');

const grid = src('js/pages/taskgrid.js');
ok(grid.includes('overdue-square') && !grid.includes('bad-text" aria-label="Due soon"'), 'the Task Grid draws overdue as a filled red box, not a red X');
ok(grid.includes('aria-label="Due soon">&#10008;</span>') && grid.includes('warn-text" aria-label="Due soon"'), 'the Task Grid draws due soon as an orange X');

console.log(fail ? fail + ' failed' : 'mf166 overdue box passed');
if (fail) process.exit(1);
