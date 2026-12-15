/* MF-152 (Matt Landsberg, email Dec 14 2026 3:58 PM ET: "When all tasks are completed, show that all tasks are completed and take
 * the user back to the Overview Screen"; confirm-back answer Dec 14 5:10 PM ET: "buyers and sellers"). Fake data only. */
import { readFileSync } from 'node:fs';
import { parseHTML } from '/tmp/domtest/node_modules/linkedom/worker.js';
const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.window = window; globalThis.document = document;
const { clientTodoLeft, ALL_TASKS_DONE } = await import('../js/pages/client-overview.js');
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
const d = { id: 'deal-152', participants: [] };
const buyer = { id: 'u-b', role: 'Client-Buyer', roles: ['Client-Buyer'], accountRole: 'Outside user' };
const api = (tasks, agreements) => ({ listTasks: async () => tasks, listAgreements: async () => ({ agreements, pending: agreements.filter((a) => !a.myAck).length }) });
const done = [{ id: 'a', mine: true, status: 'done' }, { id: 'b', mine: false, status: 'todo' }, { id: 'c', mine: true, status: 'cancelled' }];
ok(await clientTodoLeft(api(done, [{ code: 'privacy', title: 'Privacy', myAck: true }]), d, buyer) === 0, 'nothing of theirs open and every agreement acknowledged: all done');
ok(await clientTodoLeft(api([...done, { id: 'x', mine: true, status: 'todo' }], []), d, buyer) === 1, 'an open task of theirs is still to do');
ok(await clientTodoLeft(api([...done, { id: 'y', mine: true, status: 'blocked' }], []), d, buyer) === 1, 'a blocked task of theirs still counts, like the Overview to-do list');
ok(await clientTodoLeft(api(done, [{ code: 'e_consent', title: 'E-consent', myAck: false }]), d, buyer) === 1, 'an agreement still to acknowledge is still to do');
ok(/All your tasks are completed/.test(ALL_TASKS_DONE), 'the message says all tasks are completed');
const form = readFileSync(new URL('../js/pages/dealtaskform.js', import.meta.url), 'utf8');
const ags = readFileSync(new URL('../js/pages/dealagreements.js', import.meta.url), 'utf8');
const ov = readFileSync(new URL('../js/pages/client-overview.js', import.meta.url), 'utf8');
const goOverview = 'go(`/deals/${deal.id}?alldone=1`)';
ok(form.includes("const allDone = next ? '' : await allClientTasksDone(api, deal, c0.user); if (allDone) { toast(allDone); " + goOverview + '; return; }'), 'task page: last task done -> message and the Overview');
ok(form.includes('co.isPureClient(user)') && form.includes('user.accountRole'), 'only a buyer or seller (pure client) is sent to the Overview; agents and staff keep the old behaviour');
ok(ags.includes(goOverview) && ags.includes('lastOne && user && user.accountRole'), 'agreements page: the last agreement as the last to-do also goes to the Overview');
ok(ov.includes('data-all-tasks-done') && ov.includes('allDoneShown() && !todo.length'), 'the Overview shows the notice only after that and only when nothing is left');
console.log(fail ? fail + ' failed' : 'MF-152 all tasks done overview passed');
if (fail) process.exit(1);
