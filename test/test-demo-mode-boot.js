/* Demo mode boot (Dec 3 2026, fix/demo-mode-boot). While a Super admin views a seeded demo user, TEST's my_profile answers for the
 * demo target (effective_uid), so the profile id is not the signed-in id. Before this fix every boot then failed and sent the
 * Super admin back to the sign-in page for the 30 minutes the view lasts. The target's profile is now accepted only when this
 * auth user's own demo status is active, names them as the actor and names this profile as the target. Keys stay on the auth id.
 * Real adapter, fake client. No hosted project, no passwords, no secrets.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-demo-mode-boot.js */
import { readFileSync } from 'node:fs';
import { createSupabaseAdapter } from '../js/data/supabase-adapter.js';

let fail = 0;
const check = (cond, msg) => { if (cond) console.log('ok', msg); else { fail += 1; console.log('FAIL', msg); } };
const settle = async () => { for (let i = 0; i < 8; i += 1) await new Promise((r) => setTimeout(r, 0)); };

const ADMIN = 'A-super-admin';
const SAM = 'S-demo-sales';
const OTHER = 'T-other-demo';
const PROFILES = {
  [ADMIN]: { id: ADMIN, role: 'Super admin', is_admin: true, status: 'active', is_demo: false, first_name: 'Fake', last_name: 'Admin', email: 'fake-admin@example.test' },
  [SAM]: { id: SAM, role: 'Sales Person', is_admin: false, status: 'active', is_demo: true, first_name: 'Sam', last_name: 'Demo', email: 'sam-demo@example.test' },
};

// state.demo = null (no view) or { actor, target, active }. state.profileAnswers: optional queue of ids my_profile answers first;
// state.profileAlways: my_profile always answers this id (a profile that never matches).
function rig(state) {
  state.rpcs = []; state.reads = [];
  const effective = () => (state.demo && state.demo.active && state.demo.actor === ADMIN ? state.demo.target : ADMIN);
  const sb = {
    auth: {
      onAuthStateChange(fn) { state.cb = fn; },
      async getSession() { return { data: { session: { access_token: 'FAKE-TOKEN', user: { id: ADMIN } } } }; },
      async getUser() { return { data: { user: { id: ADMIN, email: 'fake-admin@example.test' } }, error: null }; },
      async signOut() { state.signOuts = (state.signOuts || 0) + 1; return { error: null }; },
    },
    from(table) {
      const q = {
        select() { return q; }, eq() { return q; }, is() { return q; }, in() { return q; }, order() { return q; }, range() { return q; }, update() { return q; },
        async single() { state.reads.push(table + ':' + effective()); return { data: { id: 'f1', street: 'STREET-FOR-' + effective(), status: 'Open' }, error: null }; },
        async maybeSingle() { return { data: null, error: null }; },
        then(res, rej) { return Promise.resolve({ data: [], error: null }).then(res, rej); },
      };
      return q;
    },
    async rpc(name) {
      state.rpcs.push(name);
      if (name === 'my_profile') {
        const id = state.profileAlways || (state.profileAnswers && state.profileAnswers.length ? state.profileAnswers.shift() : effective());
        return { data: PROFILES[id] || { ...PROFILES[SAM], id }, error: null };
      }
      if (name === 'demo_view_status') {
        const d = state.demo;
        if (!d || !d.active) return { data: { active: false, actor_id: ADMIN }, error: null };
        return { data: { active: true, actor_id: d.actor, target_id: d.target, target_name: 'Sam Demo', role: 'Sales Person', portal_role: 'Sales Person', expires_at: new Date(Date.now() + 1800000).toISOString() }, error: null };
      }
      return { data: [], error: null };
    },
    functions: {},
  };
  globalThis.__fakeSB = sb;
  return sb;
}
const fresh = async (state) => { rig(state); return createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' }); };
const count = (state, name) => state.rpcs.filter((n) => n === name).length;

// 1) An active demo: my_profile returns the target. The boot keeps the target as the person, on the auth id.
{
  const state = { demo: { actor: ADMIN, target: SAM, active: true } };
  const api = await fresh(state);
  const nav = await api.beginNavigation(null);
  const demo = nav && await nav.demo;
  check(nav.user && nav.user.id === SAM && nav.user.role === 'Sales Person' && !nav.user.isAdmin, 'an active demo boots as the demo person, with their role and no admin rights');
  check(nav.user && nav.user.authId === ADMIN && nav.user.demoViewActive === true, 'the demo person carries the signed-in id and the demo flag');
  check(demo && demo.active === true && demo.targetId === SAM, 'the demo status for the banner and Stop demo comes back with the boot');
  check(count(state, 'my_profile') === 1 && count(state, 'demo_view_status') === 1, 'one profile read and one demo read, no retry loop');
  const s = await api.getSession();
  const p = await api.getMyProfile();
  check(s && s.id === SAM && p && p.id === SAM, 'getSession and getMyProfile return the same demo person');
  check(!state.signOuts, 'nothing signs out');
}

// 2) A profile for someone else with no active demo is still rejected (old rule).
{
  const state = { demo: null, profileAlways: SAM };
  const api = await fresh(state);
  const nav = await api.beginNavigation(null);
  check(nav && nav.user === null, 'no active demo: a profile with another id is not accepted by the boot');
  check((await api.getSession()) === null, 'no active demo: getSession does not accept it either');
}

// 3) An expired demo falls back to the real user, even if the first profile answer was still the old target.
{
  const state = { demo: { actor: ADMIN, target: SAM, active: false }, profileAnswers: [SAM] };
  const api = await fresh(state);
  const nav = await api.beginNavigation(null);
  check(nav.user && nav.user.id === ADMIN && !nav.user.demoViewActive && nav.user.role === 'Super admin', 'an expired demo boots as the real Super admin');
}
{
  // Demo on, then it expires (or is stopped in another tab) between navigations.
  const state = { demo: { actor: ADMIN, target: SAM, active: true } };
  const api = await fresh(state);
  let nav = await api.beginNavigation({ dealId: 'f1', tab: 'contacts' }); await nav.demo;
  check(nav.user.id === SAM, 'demo navigation 1 is the demo person');
  const inDemo = await api.readFileShell('f1');
  nav = await api.beginNavigation({ dealId: 'f1', tab: 'documents' }); await nav.demo;
  const again = await api.readFileShell('f1');
  check(inDemo.street === 'STREET-FOR-' + SAM && again.street === inDemo.street, 'inside the demo, a tab switch may reuse the demo person\'s carried order read');
  state.demo.active = false;
  nav = await api.beginNavigation({ dealId: 'f1', tab: 'contacts' }); await nav.demo;
  check(nav.user && nav.user.id === ADMIN && !nav.user.demoViewActive, 'after expiry the next navigation is the real Super admin');
  const after = await api.readFileShell('f1');
  check(after.street === 'STREET-FOR-' + ADMIN, 'after expiry no order read carried from the demo person is served to the real account');
  state.demo = { actor: ADMIN, target: SAM, active: true };
  nav = await api.beginNavigation({ dealId: 'f1', tab: 'documents' }); await nav.demo;
  const back = await api.readFileShell('f1');
  check(nav.user.id === SAM && back.street === 'STREET-FOR-' + SAM, 'starting the demo again does not serve the real account\'s carried read to the demo person');
}

// 4) A demo that names another target (or another actor) is rejected.
{
  const state = { demo: { actor: ADMIN, target: OTHER, active: true }, profileAlways: SAM };
  const api = await fresh(state);
  const nav = await api.beginNavigation(null);
  check(nav && nav.user === null, 'the profile is not the demo target: rejected');
}
{
  const state = { demo: { actor: 'X-someone-else', target: SAM, active: true }, profileAlways: SAM };
  const api = await fresh(state);
  const nav = await api.beginNavigation(null);
  check(nav && nav.user === null, 'the demo names another actor: rejected');
}

// 4b) Demo boot, then the demo ends, then a stale answer still names the target: nobody is ever the target (rule 27, PR 525).
{
  const state = { demo: { actor: ADMIN, target: SAM, active: true } };
  const api = await fresh(state);
  const nav = await api.beginNavigation(null); await nav.demo;
  check(nav.user && nav.user.id === SAM, 'stale-answer case: the demo boot is the demo person');
  state.demo.active = false; state.profileAlways = SAM;   // the demo ended, but my_profile still answers for the target
  const boot2 = await api.beginNavigation(null);
  check(boot2.user === null, 'after the demo ended, a stale target answer boots nobody');
  const s = await api.getSession();
  const p = await api.getMyProfile();
  check(!s || s.id !== SAM, 'after the demo ended, getSession is never the target');
  check(!p || p.id !== SAM, 'after the demo ended, getMyProfile is never the target');
  // and with a clean answer the real user comes back
  state.profileAlways = null;
  const boot3 = await api.beginNavigation(null);
  check(boot3.user && boot3.user.id === ADMIN && !boot3.user.authId, 'once my_profile answers for the real user, the real Super admin is back');
  check((await api.getSession()).id === ADMIN && (await api.getMyProfile()).id === ADMIN, 'getSession and getMyProfile return the real user');
}

// 5) Writes stay blocked by the server while the view is on (view_as_readonly in the TEST schema); this fix adds no write path.
{
  const schema = readFileSync(new URL('../supabase/baseline/test_schema.sql', import.meta.url), 'utf8');
  check(/FUNCTION private\.view_as_readonly\(\)[\s\S]{0,400}is_viewing_as\(\)[\s\S]{0,200}read-only/.test(schema), 'the server-side read-only guard for View as is in the TEST schema');
  const src = readFileSync(new URL('../js/data/supabase-adapter.js', import.meta.url), 'utf8');
  check(/demoNamesTarget\(d, user\.id, loaded\.id\)/.test(src) && /d\.active === true/.test(src), 'the adapter accepts another id only for this user\'s active demo target');
}

await settle();
console.log(fail ? fail + ' failed' : 'demo mode boot passed');
if (fail) process.exit(1);
