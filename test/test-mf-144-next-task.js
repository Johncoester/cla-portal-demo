// MF-144 (Matt Landsberg, Portal Feedback Dec 11 2026, Agent User item 6): after a task is completed, open the next open task.
import { readFileSync } from 'node:fs';
import { pickNextTask, nextTaskHref } from '../js/data/next-task.js';
let failed = 0; const ok = (c, m) => { console.log((c ? 'ok ' : 'FAIL ') + m); if (!c) failed++; };
const tasks = [
  { id: 'a', mine: true, status: 'done', dueDate: '2026-12-01' },
  { id: 'b', mine: true, status: 'todo', dueDate: '2026-12-20', title: 'B' },
  { id: 'c', mine: true, status: 'in_progress', dueDate: '2026-12-10', title: 'C' },
  { id: 'd', mine: false, status: 'todo', dueDate: '2026-12-02' },
  { id: 'e', mine: true, status: 'cancelled', dueDate: '2026-12-02' },
  { id: 'f', mine: true, status: 'blocked', dueDate: '2026-12-02' },
  { id: 'g', mine: true, status: 'todo' },
];
ok(pickNextTask(tasks, 'x').id === 'c', 'earliest due open task of mine comes next');
ok(pickNextTask(tasks, 'c').id === 'b', 'the task just completed is skipped');
ok(pickNextTask(tasks.filter((t) => t.id !== 'b' && t.id !== 'c'), 'x').id === 'g', 'a task with no due date comes last but still counts');
ok(pickNextTask([{ id: 'z', mine: true, status: 'done' }], 'x') === null, 'nothing open -> null');
ok(pickNextTask(null, 'x') === null, 'no list -> null');
const href = await nextTaskHref({ listTasks: async () => tasks }, 'deal-1', 'c');
ok(href === '/deals/deal-1/tasks/b?next=1', 'href opens the next task on the same file');
ok(await nextTaskHref({ listTasks: async () => { throw new Error('offline'); } }, 'deal-1', 'c') === '', 'a failed read falls back (no error)');
const agent = readFileSync(new URL('../js/pages/dealagenttask.js', import.meta.url), 'utf8');
const form = readFileSync(new URL('../js/pages/dealtaskform.js', import.meta.url), 'utf8');
ok(agent.includes('const next = await nextTaskHref(api, deal.id, t.id);') && agent.includes('go(next || '), 'agent tasks go to the next task, else the done page as before');
ok(form.includes('const next = await nextTaskHref(api, deal.id, t.id);') && form.includes("if (mode !== 'complete') { toast('Progress saved'); refresh(); return; }"), 'intake tasks go to the next task on Complete; Save progress is unchanged');
if (failed) { console.log(failed + ' failed'); process.exit(1); } else console.log('all passed');
