/* Round seven (Dec 8 2026): the Test Bot at 0760 saw a hover fire six startup calls and a click wait for them, and contact_types (24 kB, ~350 ms) on every reload.
 * (1) The browser's auth client repeats SIGNED_IN with the SAME access token whenever a tab becomes visible; that no longer throws the signed-in person away.
 *     A new token, another person, USER_UPDATED and a sign-out still do.
 * (2) contact_types answers are kept in the tab for the same person and View-as state; a new contact is asked for by itself; any write, sign-out or another person drops them.
 * Real adapter, fake client. No hosted project and no secrets.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-speed-0780.js */
import { createSupabaseAdapter } from '../js/data/supabase-adapter.js';
import { readFileSync } from 'node:fs';
let fail = 0;
const check = (cond, msg) => { if (cond) console.log('ok', msg); else { fail += 1; console.log('FAIL', msg); } };
const store = new Map();
globalThis.sessionStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
// ---- fake Supabase client: deals, tasks (paged), switches, deal_contacts ----
function makeClient(state) {
  const query = (table) => {
    const q = { table, filters: [], span: null };
    const rows = () => {
      let r = (state.tables[table] || []).slice();
      for (const [kind, col, val] of q.filters) r = r.filter((x) => (kind === 'in' ? val.includes(x[col]) : x[col] === val));
      r.sort((x, y) => String(x.created_at).localeCompare(String(y.created_at)) || String(x.id).localeCompare(String(y.id)));
      const capped = q.span ? r.slice(q.span[0], q.span[1] + 1) : r.slice(0, 1000);   // PostgREST caps unranged reads too
      return capped;
    };
    Object.assign(q, {
      select() { return q; }, order() { return q; },
      eq(col, val) { q.filters.push(['eq', col, val]); return q; },
      in(col, val) { q.filters.push(['in', col, val]); return q; },
      range(a, b) { q.span = [a, b]; return q; },
      async single() { state.reads.push(`${table}:single:${state.who}`); const r = rows()[0]; return { data: r ? { ...r, street: r.street + '-FOR-' + state.who } : null, error: r ? null : { message: 'none' } }; },
      async maybeSingle() { return { data: rows()[0] || null, error: null }; },
      then(res, rej) { state.reads.push(`${table}:${state.who}`); return Promise.resolve({ data: rows(), error: null }).then(res, rej); },
    });
    return q;
  };
  return {
    auth: { onAuthStateChange(fn) { state.cb = fn; }, async getUser() { return { data: { user: state.who ? { id: state.who } : null } }; }, async signOut() { state.who = ''; return { error: null }; } },
    from: query,
    async rpc(name, args) {
      state.rpcs.push(name);
      if (name === 'my_profile') return { data: { id: state.who, role: state.role || 'Processor', is_demo: false }, error: null };
      if (name === 'demo_view_status') return { data: { active: false }, error: null };
      if (name === 'contact_directory') return { data: (state.directory || []), error: null };
      if (name === 'contact_types') { state.typeCalls.push(args.p_ids.slice()); return { data: args.p_ids.map((id) => ({ contact_id: id, contact_type: 'Agent' })), error: null }; }
      if (name === 'deal_contacts') return { data: (state.contacts[args.p_deal] || []), error: null };
      return { data: [], error: null };
    },
    functions: {},
  };
}


const profileReads = (state) => state.rpcs.filter((r) => r === 'my_profile').length;
// ---- (1) a repeat SIGNED_IN with the same token keeps the person ----
{
  const state = { who: 'A', reads: [], rpcs: [], contacts: {}, tables: { deals: [] }, typeCalls: [] };
  globalThis.__fakeSB = makeClient(state);
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  state.cb('INITIAL_SESSION', { user: { id: 'A' }, access_token: 'T1' });
  const u1 = await api.sessionUser();
  const base = profileReads(state);
  check(base >= 1 && u1 && u1.id === 'A', 'the first look at the signed-in person reads the profile');
  await api.sessionUser();
  check(profileReads(state) === base, 'a second look reads nothing (the person is held)');
  state.cb('SIGNED_IN', { user: { id: 'A' }, access_token: 'T1' });   // the tab became visible again
  await api.sessionUser();
  check(profileReads(state) === base, 'the same person with the same token (tab visible again) is kept: no second profile read');
  state.cb('SIGNED_IN', { user: { id: 'A' }, access_token: 'T2' });   // a real new sign-in
  await api.sessionUser();
  check(profileReads(state) > base, 'a new token for the same person still reads the profile again');
  const base2 = profileReads(state);
  state.cb('SIGNED_IN', { user: { id: 'A' } });   // no token: as before
  await api.sessionUser();
  check(profileReads(state) > base2, 'a repeat SIGNED_IN with no token is still treated as a new sign-in');
  state.who = 'B'; state.cb('SIGNED_IN', { user: { id: 'B' }, access_token: 'T2' });   // another person, even with a token that looks the same
  const uB = await api.sessionUser();
  check(uB && uB.id === 'B', 'another person is never kept as the first person');
}

// ---- (2) contact types are kept in the tab ----
{
  const state = { who: 'A', reads: [], rpcs: [], contacts: {}, tables: { deals: [] }, typeCalls: [] };
  const dir = (n) => Array.from({ length: n }, (_, i) => ({ id: 'c' + i, first_name: 'F' + i, last_name: 'L' + i, email: `f${i}@example.test`, company: '', profile_id: null }));
  state.directory = dir(5);
  globalThis.__fakeSB = makeClient(state);
  store.clear();
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  state.cb('INITIAL_SESSION', { user: { id: 'A' }, access_token: 'T1' });
  await api.beginNavigation({});
  const list = async () => api.listContacts('', { inner: true });
  const first = await list();
  check(state.typeCalls.length === 1 && state.typeCalls[0].length === 5 && first.every((c) => c.contactType === 'Agent'), 'the first read asks for every contact type once');
  const second = await list();
  check(state.typeCalls.length === 1 && second.every((c) => c.contactType === 'Agent'), 'a second read (a reload) asks for none: the kept types are used');
  state.directory = dir(7);
  const third = await list();
  check(state.typeCalls.length === 2 && state.typeCalls[1].join() === 'c5,c6' && third.length === 7 && third.every((c) => c.contactType === 'Agent'), 'a new contact is asked for by itself');
  await api.resetDemoData();   // any write
  const fourth = await list();
  check(state.typeCalls.length === 3 && state.typeCalls[2].length === 7 && fourth.length === 7, 'after a write every type is asked for again');
  state.who = 'B'; state.cb('SIGNED_IN', { user: { id: 'B' }, access_token: 'TB' });
  await api.beginNavigation({});
  const fifth = await list();
  check(state.typeCalls.length === 4 && state.typeCalls[3].length === 7 && fifth.length === 7, 'another person never gets the first person\'s kept types');
  await api.signOut();
  check(![...store.keys()].some((k) => k.startsWith('cla-contact-types')), 'signing out drops the kept types');
}

const src = readFileSync(new URL('../js/data/supabase-adapter.js', import.meta.url), 'utf8');
check(/token === lastAuthToken/.test(src) && /SIGNED_IN_SAME_TOKEN/.test(src), 'adapter: a repeat SIGNED_IN with the same token is told apart from a new sign-in');
const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
check(/afterFrames\(\(\) => \{ try \{ if \(window\.claPreload\)/.test(app) && /afterPaint\(warmPlaceOrderModules\)/.test(app), 'app.js: Place Order\'s script files are asked for two frames after paint; the code loads at idle');

console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
