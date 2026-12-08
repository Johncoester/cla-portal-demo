/* MF-126 (Matt, Dec 6 2026): after login, an agent with open tasks is sent to
 * that file (or the Open Tasks list). A banner at the top links to complete
 * them or dismisses for the session. A saved file deep link is not stolen.
 * Agents only; one listMyTasks read. */
import { readFileSync } from 'node:fs';
import {
  isAgentUser, openTaskSummary, completeOpenTasksHref, loginHashForOpenTasks,
  agentAfterLoginHash, readSavedFileReturn, FILE_RETURN_KEY, bannerDismissed,
  dismissOpenTasksBanner, BANNER_DISMISS_KEY, setAskComplete, askCompleteDeal,
  openTasksBannerCopy, shouldLoadOpenTasksBanner, hideBannerOnThisPage,
} from '../js/data/agent-open-tasks.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const mem = () => {
  const m = new Map();
  globalThis.sessionStorage = {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
  return m;
};
mem();

ok(isAgentUser({ role: 'Buyer Agent' }) && isAgentUser({ role: 'Listing Agent' }) && !isAgentUser({ role: 'Processor' }) && !isAgentUser({ role: 'Client-Buyer' }), 'only buyer and listing agents are included');

const t1 = { id: 't1', dealId: 'd1', status: 'todo', mine: true, deal: { status: 'Open' } };
const t2 = { id: 't2', dealId: 'd1', status: 'in_progress', mine: true };
const t3 = { id: 't3', dealId: 'd2', status: 'todo', mine: true };
const done = { id: 't4', dealId: 'd3', status: 'done', mine: true };
const other = { id: 't5', dealId: 'd4', status: 'todo', mine: false };
const one = openTaskSummary([t1, t2, done, other]);
ok(one.count === 2 && one.dealIds.length === 1 && one.dealIds[0] === 'd1', 'one file is counted even when it has two open tasks');
const two = openTaskSummary([t1, t3]);
ok(two.dealIds.length === 2 && completeOpenTasksHref(two) === '#/orders?view=tasks', 'two files go to the Open Tasks list');
ok(completeOpenTasksHref(one) === '#/deals/d1/tasks', 'one file links to that file’s tasks');
ok(loginHashForOpenTasks(one) === '#/deals/d1' && loginHashForOpenTasks(two) === '#/orders?view=tasks' && loginHashForOpenTasks({ count: 0, dealIds: [] }) === '', 'after login, one file opens the file and two or more open the list');
ok(loginHashForOpenTasks(one, { savedReturn: '#/deals/keep-me' }) === '#/deals/keep-me', 'a saved file deep link is not replaced');

sessionStorage.setItem(FILE_RETURN_KEY, '#/deals/abc-123');
ok(readSavedFileReturn({ consume: true }) === '#/deals/abc-123' && readSavedFileReturn({ consume: true }) === '', 'a saved return is consumed once');
sessionStorage.setItem(FILE_RETURN_KEY, '#/orders');
ok(readSavedFileReturn({ consume: true }) === '', 'a non-file return is ignored');

const calls = [];
const api = { listMyTasks: async () => { calls.push('list'); return [t1, t3]; } };
ok(await agentAfterLoginHash(api, { role: 'Processor' }, '') === '' && calls.length === 0, 'staff are not redirected and no extra task list is read');
ok((await agentAfterLoginHash(api, { role: 'Buyer Agent' }, '#/deals/kept')) === '#/deals/kept' && calls.length === 0, 'a saved return skips the task-list read');
const dest = await agentAfterLoginHash(api, { role: 'Listing Agent' }, '');
ok(dest === '#/orders?view=tasks' && calls.length === 1, 'an agent with two files is sent to Open Tasks after one listMyTasks read');

mem();
const oneApi = { listMyTasks: async () => [t1] };
const oneDest = await agentAfterLoginHash(oneApi, { role: 'Buyer Agent' }, '');
ok(oneDest === '#/deals/d1' && askCompleteDeal() === 'd1', 'one file sets the Complete open tasks? prompt on that file');
const copy = openTasksBannerCopy({ count: 2, dealIds: ['d1'] }, { dealId: 'd1' });
ok(copy && copy.action === 'Complete open tasks?' && copy.href === '#/deals/d1/tasks', 'the file prompt uses Complete open tasks?');

ok(shouldLoadOpenTasksBanner({ role: 'Buyer Agent' }) === true, 'the banner is considered until it is dismissed');
dismissOpenTasksBanner();
ok(bannerDismissed() && !shouldLoadOpenTasksBanner({ role: 'Buyer Agent' }) && !askCompleteDeal(), 'dismiss hides the banner for the session and clears the prompt');

ok(!hideBannerOnThisPage({ count: 1, dealIds: ['d1'] }, { hash: '#/dashboard', dealId: '' }), 'the banner shows on other screens');
ok(hideBannerOnThisPage({ count: 2, dealIds: ['d1', 'd2'] }, { hash: '#/orders?view=tasks' }), 'the banner hides on the Open Tasks list it would have linked to');
ok(hideBannerOnThisPage({ count: 1, dealIds: ['d1'] }, { hash: '#/deals/d1/tasks', dealId: 'd1' }), 'the banner hides on that file’s tasks tab');

const app = read('js/app.js');
const entry = read('js/pages/entry.js');
ok(app.includes("from './data/agent-open-tasks.js") && app.includes('openTasksBanner(') && app.includes('data-open-tasks-dismiss') && app.includes('agentAfterLoginHash'), 'the shell draws the banner and uses the login helper');
ok(entry.includes('goAfterLogin') && entry.includes('agentAfterLoginHash') && entry.includes('readSavedFileReturn'), 'every sign-in path uses the helper and keeps a saved file return');

console.log(fail ? fail + ' failed' : 'mf-126 open tasks banner passed');
if (fail) process.exit(1);
