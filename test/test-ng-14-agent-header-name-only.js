/* NG-14 (Nathaly Guerrero, Selling Agent UAT Video 04, confirmed Fri Dec 18 2026 8:55 PM ET, Gmail 1a28c0328e171d7a; tracker row 697).
   The top-right user header shows just the agent's name: no "Buyer Agent", "Listing Agent", "... on this file" or "Outside user" label next to it,
   on the Agent Dashboard and inside a file, in both header layouts. Staff, admins, the Transaction Coordinator and clients keep their label.
   Local mock data only. */
import { readFileSync } from 'node:fs';
import { createMockAdapter } from '../js/data/mock-adapter.js';
import { headerShowsAgentNameOnly } from '../js/data/agent-user.js';
import { applyActing, writeActing } from '../js/data/acting-role.js';
import { fileRolesLabel, roleLabel, isOutside } from '../js/data/constants.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };

// The same expressions app.js uses for the label text in each header layout (checked against app.js below).
const mainText = (u, deal) => (isOutside(u.role) ? (deal ? `${deal.myRoleLabel || deal.myRole} on this file` : fileRolesLabel(u.fileLabels || u.fileRoles)) : roleLabel(u));
const clientText = (u, deal) => (deal ? `${deal.myRoleLabel || deal.myRole} on this file` : fileRolesLabel(u.fileLabels || u.fileRoles));
const shown = (u, deal, layout = 'main') => (headerShowsAgentNameOnly(u, deal) ? '' : (layout === 'client' ? clientText(u, deal) : mainText(u, deal)));

async function person(uid) {
  const store = mem();
  const api = createMockAdapter({ storage: store, sessionStorage: mem() });
  await api.signInDev(uid);
  const u = await api.getMyProfile();
  const deals = await api.listDeals().catch(() => []);
  return { api, u, deals, store };
}

// ---- Agents: Buyer Agent and Listing Agent ----
for (const uid of ['u-bagent', 'u-lagent']) {
  const { u, deals } = await person(uid);
  ok(u.role === 'Outside user' && deals.some((d) => d.myRole === 'Buyer Agent') && deals.some((d) => d.myRole === 'Listing Agent'), `${uid}: mock agent is Buyer Agent on one file and Listing Agent on another`);
  ok(shown(u, null) === '', `${uid}: Agent Dashboard header shows only the name (was "${mainText(u, null)}")`);
  for (const d of deals) {
    const full = await person(uid).then((p) => p.api.getDeal(d.id));
    ok(shown(u, full) === '', `${uid}: inside file ${d.id} (${full.myRoleLabel || full.myRole}) the header shows only the name`);
    ok(shown(u, full, 'client') === '', `${uid}: inside file ${d.id}, light header layout, only the name`);
  }
}
// Built-in demo people that carry the agent role directly
ok(headerShowsAgentNameOnly({ role: 'Buyer Agent' }, null) && headerShowsAgentNameOnly({ role: 'Listing Agent' }, { myRole: 'Listing Agent' }), 'demo Buyer Agent / Listing Agent logins show only the name');

// ---- Agent who is also a buyer on another file (MF-114 View as) ----
{
  const { u, deals, store } = await person('u-multi');
  const agentFile = deals.find((d) => d.myRole === 'Buyer Agent'); const clientFile = deals.find((d) => d.myRole === 'Client-Buyer');
  ok(!!agentFile && !!clientFile, 'u-multi: agent on one file, buyer on another');
  writeActing(u, 'agent', store);
  ok(shown(applyActing(u, store), null) === '', 'u-multi viewing as Agent: dashboard header shows only the name');
  writeActing(u, 'client', store);
  const asClient = applyActing(u, store);
  ok(shown(asClient, null) !== '' && /Client-Buyer/.test(shown(asClient, null)), `u-multi viewing as Buyer / Seller: dashboard keeps the client label "${shown(asClient, null)}"`);
  ok(shown(u, agentFile) === '', 'u-multi inside the file where they are the Buyer Agent: only the name');
  ok(shown(u, clientFile, 'client') === 'Client-Buyer on this file', `u-multi inside the file where they are the buyer: keeps "Client-Buyer on this file" [${shown(u, clientFile, 'client')}]`);
}
// Self-represented: buyer who is their own Buyer's Agent
{
  const { u, deals } = await person('u-selfrep');
  ok(deals.length > 0 && shown(u, deals[0]) === '', `u-selfrep inside their file (${deals[0] && deals[0].myRoleLabel}): only the name`);
}

// ---- Unchanged: staff, admins, Transaction Coordinator, clients ----
for (const [uid, want] of [['u-proc', 'Processor'], ['u-preproc', 'Preprocessor'], ['u-sp', 'Sales Person'], ['u-team', 'Sales Team'], ['u-tc', 'Transaction Coordinator'], ['u-admin', 'Super admin'], ['u-adam', 'Admin']]) {
  const { u, deals } = await person(uid);
  ok(shown(u, null) === want, `${uid}: dashboard header still shows "${want}" [${shown(u, null)}]`);
  if (deals[0]) ok(shown(u, deals[0]) === want, `${uid}: inside a file the header still shows "${want}" [${shown(u, deals[0])}]`);
}
for (const [uid, want] of [['u-buyer', 'Client-Buyer'], ['u-seller', 'Client-Seller']]) {
  const { u, deals } = await person(uid);
  ok(shown(u, null) === want, `${uid}: dashboard header still shows "${want}" [${shown(u, null)}]`);
  ok(shown(u, null, 'client') === want, `${uid}: light header still shows "${want}"`);
  if (deals[0]) ok(shown(u, deals[0], 'client') === `${want} on this file`, `${uid}: inside a file the light header still shows "${want} on this file" [${shown(u, deals[0], 'client')}]`);
}
// An agent's Transaction Coordinator labelled on the file keeps "Transaction Coordinator on this file"
ok(!headerShowsAgentNameOnly({ role: 'Outside user', fileRoles: ['Buyer Agent'] }, { myRole: 'Buyer Agent', myRoleLabel: 'Transaction Coordinator' }), 'a TC on the file keeps "Transaction Coordinator on this file"');
// Outside user not on any file and not an agent: unchanged
ok(!headerShowsAgentNameOnly({ role: 'Outside user', fileRoles: [] }, null), 'an outside user with no file roles keeps "not on any file yet"');

// ---- app.js: both header layouts use the check, and the old label text is otherwise unchanged ----
const app = readFileSync('js/app.js', 'utf8');
ok((app.match(/headerShowsAgentNameOnly\(u, deal\) \? '' : html`<span class="role-tag" data-role-tag>/g) || []).length === 2, 'both header layouts (standard and light client/TC shell) skip the role label for agents');
ok(app.includes("import { headerShowsAgentNameOnly } from './data/agent-user.js?v=202612210800'"), 'app.js loads the NG-14 check');
ok(app.includes("${isOutside(u.role) ? (deal ? `${deal.myRoleLabel || deal.myRole} on this file` : fileRolesLabel(u.fileLabels || u.fileRoles)) : roleLabel(u)}"), 'the standard header label text for other roles is unchanged');
ok(!/playwright/.test(readFileSync('test/test-ng-14-agent-header-name-only.js', 'utf8').split('\n').filter((l) => /^\s*import /.test(l)).join('\n')), 'no browser import in this test');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('NG-14 checks passed');
