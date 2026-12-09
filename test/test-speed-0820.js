/* Speed round ten (Dec 9 2026). Test Bot at 0810 on TEST: the first one or two Place Order opens after a fresh start took 1.5-1.9 s, and after
 * coming back to the tab (h) the click read the directory, the staff logins and the contact types again. Cause found in the rig: for anyone with
 * an HR employee record, the HR presence ping (at start, every 60 s and when the tab becomes visible) went through the adapter as a write, so it
 * threw away the people list started for Place Order and the kept contact types. Also: the Place Order code is compiled ahead
 * (explicit compile hints), and the off-screen warm-up lays the agents' lists out with the kept people. Fake data only, no hosted project, no SQL.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-speed-0820.js */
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



const dir = (n) => Array.from({ length: n }, (_, i) => ({ id: 'c' + i, first_name: 'F' + i, last_name: 'L' + i, email: `f${i}@example.test`, company: '', profile_id: null }));
const count = (state, name) => state.rpcs.filter((r) => r === name).length;
async function fresh() {
  const state = { who: 'A', reads: [], rpcs: [], contacts: {}, tables: { deals: [] }, typeCalls: [], directory: dir(5) };
  globalThis.__fakeSB = makeClient(state); store.clear();
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  state.cb('INITIAL_SESSION', { user: { id: 'A' }, access_token: 'T1' });
  await api.beginNavigation({});
  return { state, api };
}
// ---- (1) the HR presence ping keeps the Place Order people list and the contact types ----
{
  const { state, api } = await fresh();
  check(api.readPlaceOrderPeopleKept() === null, 'nothing is kept before the Orders page starts the people list (and asking reads nothing)');
  const early = api.readPlaceOrderPeopleEarly(); await early;
  const w0 = api.writeSerial();
  check(api.readPlaceOrderPeopleKept() === early, 'the warm-up gets the people list the Orders page started');
  check(api.writeSerial() === w0, 'asking for the kept people list is a read (it does not count as a write)');
  await api.hrSessionHeartbeat();
  check(api.writeSerial() === w0, 'the HR presence ping is not counted as a write');
  const dirReads = count(state, 'contact_directory'); const typeCalls = state.typeCalls.length;
  const people = await api.listContacts('', { warm: true });
  check(people.length === 5 && count(state, 'contact_directory') === dirReads, 'after the ping, Place Order still gets the people list started earlier (no second directory read)');
  await api.listContacts('', { inner: true });
  check(state.typeCalls.length === typeCalls, 'after the ping, the kept contact types are still used (no contact_types read)');
}
// ---- (2) a real write still drops them ----
{
  const { state, api } = await fresh();
  await api.readPlaceOrderPeopleEarly();
  const w0 = api.writeSerial();
  await api.resetDemoData();
  check(api.writeSerial() > w0, 'a real write still counts');
  check(api.readPlaceOrderPeopleKept() === null, 'a real write still drops the kept people list');
  const typeCalls = state.typeCalls.length; await api.listContacts('', { inner: true });
  check(state.typeCalls.length === typeCalls + 1, 'a real write still drops the kept contact types');
}
// ---- (3) source pins ----
const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const ad = src('js/data/supabase-adapter.js'); const po = src('js/pages/ordernew.js');
check(/const PRESENCE_WRITE = new Set\(\['hrSessionHeartbeat'\]\);/.test(ad), 'only the HR presence ping is treated as a presence write');
check(/if \(PRESENCE_WRITE\.has\(name\)\) \{ a\[name\] = function \(\.\.\.args\) \{ carry\.clear\(\); return fn\.apply\(this, args\); \}; return; \}/.test(ad), 'the presence ping still drops the carried order reads');
const HINTED = ['js/pages/ordernew.js', 'js/pages/occ-fields.js', 'js/pages/person-picker.js', 'js/pages/sales-multi.js', 'js/data/file-party.js', 'js/data/preprocessor-pick.js', 'js/data/order-draft.js',
  'js/pages/county-field.js', 'js/pages/parcel-fields.js', 'js/data/emd-holder.js', 'js/pages/agent-fees-box.js', 'js/pages/lender-section.js', 'js/data/county-field.js', 'js/pages/dealtaskform.js'];
check(HINTED.every((f) => src(f).startsWith('//# allFunctionsCalledOnLoad\n')), 'the Place Order and task form files ask the browser to compile them when they load (explicit compile hints)');
const index = src('index.html');
check(HINTED.every((f) => !index.includes(`<link rel="modulepreload" href="${f}?`)), 'none of the compiled-ahead files is in the startup list (startup compiles nothing more)');
check(po.includes("mark('start');") && po.includes("mark(i >= parts.length ? 'done' : 'stopped')") && po.includes("performance.mark('cla:po-warm:' + n)"), 'the warm-up leaves cla:po-warm:start and :done marks');
check(po.includes('readPlaceOrderPeopleKept') && po.includes('sel.innerHTML = dirOptionsHtml(list, role)') && (po.includes('sel.innerHTML = dirOptionsHtml(people, role);') || po.includes("optCache.set(k, dirOptionsHtml(people, role))")), 'the warm-up and the page draw the agents\' lists with the same function');

console.log(fail ? `${fail} FAILED` : 'all passed');
process.exit(fail ? 1 : 0);
