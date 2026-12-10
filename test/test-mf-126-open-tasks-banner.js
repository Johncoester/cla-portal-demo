/* MF-126 (Matt, Dec 6 2026): after login, an agent with open tasks is sent to
 * that file (or the Open Tasks list). A banner at the top links to complete
 * them or dismisses for the session. A saved file deep link is not stolen.
 * Agents only; one listMyTasks read. */
import { readFileSync } from 'node:fs';
import {
  isAgentUser, openTaskSummary, completeOpenTasksHref, loginHashForOpenTasks,
  agentAfterLoginHash, readSavedFileReturn, FILE_RETURN_KEY, bannerDismissed,
  dismissOpenTasksBanner, BANNER_DISMISS_KEY, setAskComplete, askCompleteDeal,
  openTasksBannerCopy, shouldLoadOpenTasksBanner, hideBannerOnThisPage, cachedOpenTaskSummary, clearOpenTasksState, SUMMARY_CACHE_KEY,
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

// A real agent signs in as 'Outside user'; the agent role is on their files. This is how the E2E agents on TEST look. A client-only outside user is not an agent.
ok(isAgentUser({ role: 'Outside user', fileRoles: ['Buyer Agent'] }) && isAgentUser({ role: 'Outside user', fileRoles: ['Listing Agent'] }) && isAgentUser({ role: 'Outside user', fileRoles: ['Client-Buyer', 'Listing Agent'] }), 'an outside user with an agent role on a file is an agent (MF-126)');
ok(!isAgentUser({ role: 'Outside user', fileRoles: ['Client-Buyer'] }) && !isAgentUser({ role: 'Outside user', fileRoles: [] }) && !isAgentUser({ role: 'Transaction Coordinator', fileRoles: ['Buyer Agent'] }) && !isAgentUser(null), 'a client-only outside user, a coordinator, and nobody are not agents');
{
  const outside = { role: 'Outside user', fileRoles: ['Buyer Agent'] };
  const one = { listMyTasks: async () => [{ id: 't1', dealId: 'd9', status: 'todo', mine: true, deal: { status: 'Open' } }] };
  ok(shouldLoadOpenTasksBanner(outside), 'the banner loads for an outside-user agent');
  ok(await agentAfterLoginHash(one, outside, '') === '#/deals/d9/tasks' || String(await agentAfterLoginHash(one, outside, '')).startsWith('#/deals/d9'), 'an outside-user agent with one open file lands on that file after sign-in');
  ok(await agentAfterLoginHash(one, { role: 'Outside user', fileRoles: ['Client-Buyer'] }, '') === '', 'a client-only outside user gets no agent landing');
}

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

// ESIGN-2 follow-up (John Coester, Dec 10 2026, 3:36 PM ET): the "please sign" email link is one Sign task, two segments after the file id.
// Before, the saved link was thrown away and the signer landed on their home page (Open Orders for a buyer) after signing in.
{
  const sign = '#/deals/feefa4a8-2e90-44c5-b516-1ae2054092d1/tasks/50503a09-c8b3-4a23-9f0e-526c52345917';
  sessionStorage.setItem(FILE_RETURN_KEY, sign);
  ok(readSavedFileReturn({ consume: true }) === sign, 'a saved Sign task link (file / tasks / task) is kept for after sign-in');
  sessionStorage.setItem(FILE_RETURN_KEY, '#/deals/abc/tasks?mine=1');
  ok(readSavedFileReturn({ consume: true }) === '#/deals/abc/tasks?mine=1', 'a file link with a query is kept');
  for (const bad of ['#/deals/x/tasks/y/z', 'https://evil.example/#/deals/x', '#//evil.example', '#/deals/x/../../login', 'javascript:alert(1)', '#/login']) {
    sessionStorage.setItem(FILE_RETURN_KEY, bad);
    ok(readSavedFileReturn({ consume: true }) === '', 'a return outside a file page is still ignored: ' + bad);
  }
  const buyer = { id: 'b1', role: 'Outside user', fileRoles: ['Client-Buyer'] };
  ok(await agentAfterLoginHash({ listMyTasks: async () => [] }, buyer, sign) === sign, 'a buyer who opened the email link goes back to the Sign task after sign-in');
}

const calls = [];
const api = { listMyTasks: async () => { calls.push('list'); return [t1, t3]; } };
ok(await agentAfterLoginHash(api, { role: 'Processor' }, '') === '' && calls.length === 0, 'staff are not redirected and no extra task list is read');
ok((await agentAfterLoginHash(api, { role: 'Buyer Agent' }, '#/deals/kept')) === '#/deals/kept' && calls.length === 0, 'a saved return skips the task-list read');
const dest = await agentAfterLoginHash(api, { role: 'Listing Agent' }, '');
ok(dest === '#/orders?view=tasks' && calls.length === 1, 'an agent with two files is sent to Open Tasks after one listMyTasks read');

mem();
const oneApi = { listMyTasks: async () => [t1] };
const agentA = { id: 'agent-a', role: 'Buyer Agent' }; const agentB = { id: 'agent-b', role: 'Outside user', fileRoles: ['Listing Agent'] };
const oneDest = await agentAfterLoginHash(oneApi, agentA, '');
ok(oneDest === '#/deals/d1' && askCompleteDeal(agentA) === 'd1', 'one file sets the Complete open tasks? prompt on that file');
const copy = openTasksBannerCopy({ count: 2, dealIds: ['d1'] }, { dealId: 'd1', user: agentA });
ok(copy && copy.action === 'Complete open tasks?' && copy.href === '#/deals/d1/tasks', 'the file prompt uses Complete open tasks?');

ok(shouldLoadOpenTasksBanner(agentA) === true, 'the banner is considered until it is dismissed');
dismissOpenTasksBanner(agentA);
ok(bannerDismissed(agentA) && !shouldLoadOpenTasksBanner(agentA) && !askCompleteDeal(agentA), 'dismiss hides the banner for the session and clears the prompt');

ok(!hideBannerOnThisPage({ count: 1, dealIds: ['d1'] }, { hash: '#/dashboard', dealId: '' }), 'the banner shows on other screens');
ok(hideBannerOnThisPage({ count: 2, dealIds: ['d1', 'd2'] }, { hash: '#/orders?view=tasks' }), 'the banner hides on the Open Tasks list it would have linked to');
ok(hideBannerOnThisPage({ count: 1, dealIds: ['d1'] }, { hash: '#/deals/d1/tasks', dealId: 'd1' }), 'the banner hides on that file’s tasks tab');
// Rule 27 (CRM Bot): agent A then agent B in the same tab, and View as.
mem();
await agentAfterLoginHash(oneApi, agentA, '');            // A signs in: one open file, so the summary and the prompt are cached
dismissOpenTasksBanner(agentA);                          // A dismisses the banner
ok(bannerDismissed(agentA) && cachedOpenTaskSummary(agentA) && cachedOpenTaskSummary(agentA).dealIds[0] === 'd1', 'A has a cached summary and a dismissed banner');
ok(cachedOpenTaskSummary(agentB) === null, "B does not get A's cached count or deal link");
ok(!bannerDismissed(agentB) && shouldLoadOpenTasksBanner(agentB), "A's dismiss does not hide the banner for B");
ok(askCompleteDeal(agentB) === '', "B does not get A's Complete open tasks? prompt");
const bCopy = openTasksBannerCopy({ count: 1, dealIds: ['d1'] }, { dealId: 'd1', user: agentB });
ok(bCopy && bCopy.action === 'Complete open tasks', "the banner copy for B does not use A's prompt");

mem();
await agentAfterLoginHash(oneApi, agentA, '');
const adminViewingB = { id: 'agent-b', role: 'Outside user', fileRoles: ['Buyer Agent'] };
ok(cachedOpenTaskSummary(adminViewingB) === null && askCompleteDeal(adminViewingB) === '', 'an admin using View as on B does not see A\'s banner data');

// A stored value in the old plain format (no owner) is ignored.
mem();
sessionStorage.setItem(SUMMARY_CACHE_KEY, JSON.stringify({ count: 3, dealIds: ['d1'] }));
sessionStorage.setItem(BANNER_DISMISS_KEY, '1');
ok(cachedOpenTaskSummary(agentA) === null && !bannerDismissed(agentA), 'old values without an owner are ignored');

// Logout, and demo View as start and stop, forget all three keys.
mem();
await agentAfterLoginHash(oneApi, agentA, ''); dismissOpenTasksBanner(agentA);
clearOpenTasksState();
ok(cachedOpenTaskSummary(agentA) === null && !bannerDismissed(agentA) && askCompleteDeal(agentA) === '', 'clearing removes the summary, the dismiss and the prompt');
const appSrc = read('js/app.js'); const demoSrc = read('js/pages/demo-view.js');
const signout = appSrc.split("const so = $('[data-signout]')")[1] || '';
ok(signout.slice(0, 700).includes('clearOpenTasksState()'), 'Logout clears the MF-126 keys');
const stopAt = appSrc.indexOf("const stop = $('[data-view-as-stop]')");
ok(stopAt > 0 && appSrc.slice(stopAt, stopAt + 900).includes('clearOpenTasksState()'), 'stopping View as clears the MF-126 keys');
ok(demoSrc.includes('clearOpenTasksState();') && demoSrc.indexOf('clearOpenTasksState();') < demoSrc.indexOf('await api.startDemoView('), 'starting View as clears the MF-126 keys before the demo view starts');


const app = read('js/app.js');
const entry = read('js/pages/entry.js');
ok(app.includes("from './data/agent-open-tasks.js") && app.includes('openTasksBanner(') && app.includes('data-open-tasks-dismiss') && app.includes('agentAfterLoginHash'), 'the shell draws the banner and uses the login helper');
ok(entry.includes('goAfterLogin') && entry.includes('agentAfterLoginHash') && entry.includes('readSavedFileReturn'), 'every sign-in path uses the helper and keeps a saved file return');

console.log(fail ? fail + ' failed' : 'mf-126 open tasks banner passed');
if (fail) process.exit(1);
