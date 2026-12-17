/* MF-152 flake (Dec 17 2026): the buyer / seller "all tasks are completed" redirect sometimes went to the task list instead of the Overview.
 * Cause: the file header read (readFileShell) starts while the navigation's sign-in check is still running. A navigation that does the full
 * check forgets the remembered person first, so the header skipped the person's role on the file (myRole null, "null on this file" in the
 * top bar). That header is kept for 30 s, so the task page did not know the buyer or seller was a client, and MF-152 fell back to
 * "Task complete. Thank you!" and the task list. Seen in e2e-roles run 49978771230, attempt 1 (buyer) and attempt 4 (seller).
 * Real adapter, fake client, fake people. No hosted project, no passwords, no secrets.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-mf-152-flake-shell-role.js */
import { createSupabaseAdapter } from '../js/data/supabase-adapter.js';

let fail = 0;
const check = (cond, msg) => { if (cond) console.log('ok', msg); else { fail += 1; console.log('FAIL', msg); } };
const settle = async () => { for (let i = 0; i < 8; i += 1) await new Promise((r) => setTimeout(r, 0)); };
const ID = 'U-fake-person';

// profileDelay: how long my_profile takes. A slow profile (or a fast file read) is the timing that lost the role before the fix.
function rig({ role, roles = [], profileDelay = 0 }) {
  const state = { rpcs: [] };
  const sb = {
    auth: {
      onAuthStateChange() {},
      async getSession() { return { data: { session: { access_token: 'FAKE-TOKEN', user: { id: ID } } } }; },
      async getUser() { return { data: { user: { id: ID, email: 'fake@example.test' } }, error: null }; },
      async signOut() { return { error: null }; },
    },
    from() {
      const q = {
        select() { return q; }, eq() { return q; }, is() { return q; }, in() { return q; }, order() { return q; }, range() { return q; }, limit() { return q; },
        async single() { return { data: { id: 'f1', street: 'Fake Street', status: 'Open' }, error: null }; },
        async maybeSingle() { return { data: null, error: null }; },
        then(res, rej) { return Promise.resolve({ data: [], error: null }).then(res, rej); },
      };
      return q;
    },
    async rpc(name) {
      state.rpcs.push(name);
      if (name === 'my_profile') { if (profileDelay) await new Promise((r) => setTimeout(r, profileDelay)); return { data: { id: ID, role, is_admin: false, status: 'active', first_name: 'Fake', last_name: 'Person', email: 'fake@example.test' }, error: null }; }
      if (name === 'my_file_roles_full') return { data: roles, error: null };
      if (name === 'demo_view_status') return { data: { active: false, actor_id: ID }, error: null };
      return { data: [], error: null };
    },
    functions: {},
  };
  globalThis.__fakeSB = sb;
  return state;
}
const fileRole = (role) => [{ deal_id: 'f1', role, roles: [role], label: role }];

// The e2e path: sign in (lands on the dashboard), open the file's task list, open the one open task, complete it.
async function walk(opts) {
  const state = rig(opts);
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await api.beginNavigation(null);                                   // dashboard after sign-in: full check
  await api.beginNavigation({ dealId: 'f1', tab: 'tasks' });          // task list: warms the file header
  const nav = await api.beginNavigation({ dealId: 'f1', tab: 'tasks', sub: 't1' });   // the task page
  const shell = await api.readFileShell('f1');
  return { state, nav, shell, rolesReads: state.rpcs.filter((n) => n === 'my_file_roles_full').length };
}

for (const profileDelay of [0, 30]) {
  for (const role of ['Client-Buyer', 'Client-Seller']) {
    const { nav, shell } = await walk({ role: 'Outside user', roles: fileRole(role), profileDelay });
    check(nav.user && nav.user.role === 'Outside user', `profile delay ${profileDelay} ms: the ${role} is signed in as an outside user`);
    check(shell.myRole === role && shell.myRoleLabel === role, `profile delay ${profileDelay} ms: the task page's file header carries the ${role} role (got ${JSON.stringify(shell.myRole)})`);
  }
  const agent = await walk({ role: 'Outside user', roles: fileRole('Buyer Agent'), profileDelay });
  check(agent.shell.myRole === 'Buyer Agent', `profile delay ${profileDelay} ms: an agent's file header carries their role too (got ${JSON.stringify(agent.shell.myRole)})`);
}

// A cold open straight onto the task page (full check), with a slow profile.
{
  rig({ role: 'Outside user', roles: fileRole('Client-Buyer'), profileDelay: 30 });
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await api.beginNavigation({ dealId: 'f1', tab: 'tasks', sub: 't1' });
  const shell = await api.readFileShell('f1');
  check(shell.myRole === 'Client-Buyer', `cold open of the task page: the file header carries Client-Buyer (got ${JSON.stringify(shell.myRole)})`);
}

// Staff are unchanged: no role on the file from the header, and no roles read for it.
for (const role of ['Processor', 'Transaction Coordinator']) {
  const { shell, rolesReads } = await walk({ role, profileDelay: 30 });
  check(!shell.myRole, `${role}: the file header still carries no file role`);
  check(rolesReads === 0, `${role}: the file header still makes no roles read`);
}
await settle();
console.log(fail ? fail + ' failed' : 'mf-152 flake shell role passed');
if (fail) process.exit(1);
