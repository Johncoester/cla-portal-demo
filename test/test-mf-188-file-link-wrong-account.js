/* MF-188 (Matt Landsberg, Dec 27 2026): a file link opened under an account that is not on the file showed the raw
 * "Cannot coerce the result to a single JSON object". Now it is a plain message, and every role that is on the file still opens it,
 * including one person holding two roles. Real adapter, fake client, fake people.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-mf-188-file-link-wrong-account.js */
import { readFileSync } from 'node:fs';
import { createSupabaseAdapter } from '../js/data/supabase-adapter.js';
import { FILE_UNAVAILABLE, fileRow } from '../js/data/deal-columns.js';

let fail = 0;
const check = (cond, msg) => { if (cond) console.log('ok', msg); else { fail += 1; console.log('FAIL', msg); } };
const settle = async () => { for (let i = 0; i < 8; i += 1) await new Promise((r) => setTimeout(r, 0)); };
const ID = 'U-fake-person';

// profileDelay: how long my_profile takes. A slow profile (or a fast file read) is the timing that lost the role before the fix.
function rig({ role, roles = [], profileDelay = 0, err = null }) {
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
        async single() { if (err) return { data: null, error: err }; return { data: { id: 'f1', street: 'Fake Street', status: 'Open' }, error: null }; },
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


const RAW = { code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object', details: 'The result contains 0 rows' };
const open = async (opts) => { rig(opts); const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' }); await api.beginNavigation(null); return api; };
const caught = (p) => p.then(() => null, (e) => e);
const outside = ['Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent'].map((r) => [r, { role: 'Outside user', roles: fileRole(r) }]);
outside.push(['agent TC', { role: 'Outside user', roles: [{ deal_id: 'f1', role: 'Buyer Agent', roles: ['Buyer Agent'], label: 'Transaction Coordinator' }] }]);
outside.push(['two roles on one file', { role: 'Outside user', roles: [{ deal_id: 'f1', role: 'Buyer Agent', roles: ['Buyer Agent', 'Client-Buyer'], label: "Buyer + Buyer's Agent", self_rep: true }] }]);
const staff = ['Processor', 'Preprocessor', 'Transaction Coordinator', 'Sales Person', 'Sales Team', 'Admin', 'Super admin'].map((r) => [r, { role: r, roles: fileRole(r) }]);
for (const [label, opts] of [...outside, ...staff]) {
  let api = await open(opts);
  const d = await api.getDeal('f1'); const s = await api.readFileShell('f1');
  check(d.id === 'f1' && s.id === 'f1', label + ': a file they are on still opens');
  if (opts.role === 'Outside user') check(d.myRole === opts.roles[0].role && d.myRoles.length === opts.roles[0].roles.length, label + ': keeps their role(s) on the file');
  api = await open({ ...opts, roles: [], err: RAW });
  for (const [how, p] of [['getDeal', () => api.getDeal('f1')], ['readFileShell', () => api.readFileShell('f1')]]) {
    const e = await caught(p());
    check(e && e.message === FILE_UNAVAILABLE && e.fileUnavailable === true, label + ' ' + how + ': a file they cannot open gives the plain message');
  }
}
const ok = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
const other = await caught(Promise.resolve().then(() => fileRow({ error: { code: '57014', message: 'canceling statement' } }, ok)));
check(other && other.message === 'canceling statement' && !other.fileUnavailable, 'other errors are passed through unchanged');
const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
check(app.includes(FILE_UNAVAILABLE) && app.includes('data-switch-account') && app.includes('sessionStorage.setItem(RETURN_KEY, back)'), 'the file page shows the switch-account screen and returns to the file after login');
check(!/sign in/i.test(FILE_UNAVAILABLE), 'the message is not mistaken for an ended session');
await settle();
console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
