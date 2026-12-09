/* 0790 follow-up to PR 593 (Dec 8 2026).
 * (1) A repeat SIGNED_IN with the same user and the same access token (the tab became visible again) still keeps the held person, but the background
 *     recheck of the profile, HR extras, demo status and module switches now starts straight away instead of waiting for the 30 s window. A role change
 *     or a View-as started on another device is then picked up and the page redraws. A normal navigation still makes only its background getUser.
 * (2) The kept contact_types are dropped when a navigation confirms a sign-out and when a page load finds no stored session (INITIAL_SESSION null).
 * Real adapter, fake client. No hosted project and no secrets.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-held-recheck-0790.js */
import { createSupabaseAdapter } from '../js/data/supabase-adapter.js';

let fail = 0;
const check = (cond, msg) => { if (cond) console.log('ok', msg); else { fail += 1; console.log('FAIL', msg); } };
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const settle = async () => { for (let i = 0; i < 10; i += 1) await wait(2); };
const mem = new Map();
globalThis.sessionStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } };
const kept = () => sessionStorage.getItem('cla-contact-types:v1');
const dir = (n) => Array.from({ length: n }, (_, i) => ({ id: 'c' + i, first_name: 'F' + i, last_name: 'L' + i, email: `f${i}@example.test`, company: '', profile_id: null }));

function rig() {
  const s = { session: { user: { id: 'A' }, access_token: 'T1' }, role: 'Processor', demo: null, calls: [] };
  const sb = {
    auth: {
      onAuthStateChange(fn) { s.cb = fn; },
      async getUser() { s.calls.push('getUser'); return s.session ? { data: { user: { id: s.session.user.id } }, error: null } : { data: { user: null }, error: { name: 'AuthSessionMissingError', message: 'Auth session missing!', status: 400 } }; },
      async getSession() { return { data: { session: s.session }, error: null }; },
      async signOut() { s.session = null; return { error: null }; },
    },
    from(table) {
      const o = {};
      for (const m of ['select', 'order', 'eq', 'in', 'range', 'limit', 'neq', 'or', 'is', 'gte', 'lte', 'not', 'filter']) o[m] = () => o;
      o.single = async () => ({ data: null, error: null }); o.maybeSingle = async () => ({ data: null, error: null });
      o.then = (res, rej) => { s.calls.push('table:' + table); return Promise.resolve({ data: [], error: null }).then(res, rej); };
      return o;
    },
    async rpc(name, args) {
      s.calls.push(name);
      if (name === 'my_profile') { const d = s.demo && s.demo.active; return { data: { id: d ? s.demo.target_id : (s.session && s.session.user.id), role: d ? 'Buyer' : s.role, is_demo: !!d }, error: null }; }
      if (name === 'demo_view_status') return { data: s.demo || { active: false }, error: null };
      if (name === 'contact_directory') return { data: dir(4), error: null };
      if (name === 'contact_types') { const who = s.session ? s.session.user.id : 'anon'; return { data: args.p_ids.map((id) => ({ contact_id: id, contact_type: who + '-type' })), error: null }; }
      return { data: [], error: null };
    },
    functions: {},
  };
  return { s, sb };
}
async function boot() {
  const { s, sb } = rig();
  globalThis.__fakeSB = sb;
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  const moved = [];
  api.watchIdentity((why) => moved.push(why));
  s.cb('INITIAL_SESSION', s.session);
  const nav = async () => {
    let r = await api.beginNavigation(null); let demo = r.demo ? await r.demo : null;
    if (r.user && demo && demo.active) { r = await api.beginNavigation(null); demo = r.demo ? await r.demo : null; }
    await settle();
    return { held: r.held === true, user: r.user, demo };
  };
  for (let i = 0; i < 3; i += 1) await nav();   // the held person is kept after the first full check
  s.calls.length = 0;
  return { s, api, moved, nav };
}
const count = (s, name) => s.calls.filter((c) => c === name).length;

// 1. A normal navigation (a click) with no visibility event: only the background getUser, as before.
{
  const t = await boot();
  const n = await t.nav();
  check(n.held && count(t.s, 'getUser') === 1 && count(t.s, 'my_profile') === 0 && count(t.s, 'demo_view_status') === 0, 'a normal navigation uses the held person and reads only getUser in the background');
}

// 2. A repeat same-token SIGNED_IN keeps the held person, starts the recheck straight away, and a server-side role change is picked up.
{
  const t = await boot();
  t.s.role = 'Admin';
  t.s.cb('SIGNED_IN', t.s.session);   // the tab became visible again
  await settle();
  check(count(t.s, 'my_profile') === 1 && count(t.s, 'demo_view_status') === 1, 'the visibility repeat SIGNED_IN starts one background recheck straight away (no 30 s wait)');
  check(t.moved.includes('profile'), 'a role changed on the server is picked up by that recheck and the page redraws');
  const n = await t.nav();
  check(n.user && n.user.role === 'Admin' && !n.held, 'the next navigation shows the new role (Admin) from a full check');
}

// 3. The same for a View-as started on another device (no storage signal in this tab).
{
  const t = await boot();
  t.s.demo = { active: true, actor_id: 'A', target_id: 'D1' };
  t.s.cb('SIGNED_IN', t.s.session);
  await settle();
  check(t.moved.includes('profile'), 'a View-as started on another device is picked up by the recheck on the visibility repeat SIGNED_IN and the page redraws');
  const n = await t.nav();
  check(n.user && n.user.id === 'D1' && n.demo && n.demo.active, 'the next navigation shows the View-as person (D1)');
}

// 4. No change on the server: the visibility recheck runs once and does not redraw; the held person stays.
{
  const t = await boot();
  t.s.cb('SIGNED_IN', t.s.session);
  await settle();
  check(count(t.s, 'my_profile') === 1 && t.moved.length === 0, 'with nothing changed, the visibility recheck runs once and does not redraw');
  const n = await t.nav();
  check(n.held && n.user && n.user.id === 'A', 'with nothing changed, the held person is still used on the next navigation');
}

// 5. Other auth events do not start the forced recheck.
{
  const t = await boot();
  t.s.cb('TOKEN_REFRESHED', { user: { id: 'A' }, access_token: 'T2' });
  await settle();
  check(count(t.s, 'my_profile') === 0, 'TOKEN_REFRESHED does not start the forced recheck');
}

// 6. Sign-out clears the kept contact types: a navigation that confirms the sign-out.
{
  mem.clear();
  const t = await boot();
  await t.api.listContacts('', { inner: true }); await settle();
  check(!!kept(), 'A: contact types are kept in the tab');
  t.s.cb('TOKEN_REFRESHED', null);   // an event with no session that is not SIGNED_OUT: drops the held person only
  t.s.session = null;                // the session is gone with no SIGNED_OUT event in this tab
  const n = await t.api.beginNavigation(null); await settle();
  check(!n.user && !kept(), 'a navigation that confirms the sign-out drops the kept contact types');
}

// 7. A page load that finds no stored session (INITIAL_SESSION null) clears the kept contact types.
{
  mem.clear();
  mem.set('cla-contact-types:v1', JSON.stringify({ owner: 'A', at: Date.now(), map: { c0: 'A-type' } }));
  const { s, sb } = rig(); s.session = null;
  globalThis.__fakeSB = sb;
  await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  s.cb('INITIAL_SESSION', null);
  check(!kept(), 'INITIAL_SESSION with no session drops the kept contact types');
}

// 8. A reload while signed in keeps them (INITIAL_SESSION with a session does not clear).
{
  mem.clear();
  mem.set('cla-contact-types:v1', JSON.stringify({ owner: 'A', at: Date.now(), map: { c0: 'A-type' } }));
  const { s, sb } = rig();
  globalThis.__fakeSB = sb;
  await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  s.cb('INITIAL_SESSION', s.session);
  check(!!kept(), 'INITIAL_SESSION with a session keeps the kept contact types for a reload');
}

// 9. 0790 (Test Bot 0780 on TEST): after more than 30 s, a navigation (a Place Order click) draws from the held person and makes 0 blocking startup
//    calls. The background getUser starts as before; the profile, HR, demo and module reads start only after the navigation has handed the held
//    person back. On main, hr_role from that recheck starts before the navigation resolves.
{
  const realNow = Date.now; let skew = 0; Date.now = () => realNow() + skew;
  try {
    const t = await boot();
    skew += 35000;
    const r = await t.api.beginNavigation({ warm: 'place-order' });
    await r.hr; await r.demo; await r.mods;
    // getUser is the background person check every held navigation makes (portal-boot-speed spec); it is not awaited and is not part of the startup reads.
    const startup = (c) => ['my_profile', 'demo_view_status', 'hr_role', 'hr_employees', 'table:module_settings', 'table:role_module_access'].includes(c);
    const blocking = t.s.calls.filter(startup);
    check(r.held === true, 'after more than 30 s, a navigation still uses the held person');
    check(blocking.length === 0, `after more than 30 s, a navigation makes 0 blocking startup calls (saw ${blocking.join(',') || 'none'})`);
    await settle();
    check(t.s.calls.includes('getUser') && t.s.calls.includes('my_profile'), 'the background recheck still runs right after, once the navigation has resolved');
  } finally { Date.now = realNow; }
}

// 10. At most one recheck in flight: a held navigation and a visibility repeat SIGNED_IN close together share one recheck.
{
  const realNow = Date.now; let skew = 0; Date.now = () => realNow() + skew;
  try {
    const t = await boot();
    skew += 35000;
    const r = await t.api.beginNavigation(null);
    t.s.cb('SIGNED_IN', t.s.session);   // the tab became visible again, right after the click
    await settle();
    check(r.held === true && count(t.s, 'my_profile') === 1 && count(t.s, 'getUser') === 1, `a navigation and a visibility repeat close together run one recheck (my_profile ${count(t.s, 'my_profile')}, getUser ${count(t.s, 'getUser')})`);
  } finally { Date.now = realNow; }
}

// 11. The other order: the visibility repeat starts the recheck first, then the click navigates while it runs. Still one recheck.
{
  const realNow = Date.now; let skew = 0; Date.now = () => realNow() + skew;
  try {
    const t = await boot();
    skew += 35000;
    t.s.cb('SIGNED_IN', t.s.session);
    const r = await t.api.beginNavigation(null);
    await settle();
    check(r.held === true && count(t.s, 'my_profile') === 1 && count(t.s, 'getUser') === 1, `a visibility repeat then a navigation run one recheck (my_profile ${count(t.s, 'my_profile')}, getUser ${count(t.s, 'getUser')})`);
  } finally { Date.now = realNow; }
}

console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
