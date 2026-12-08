/* Speed (Dec 8 2026 ~2:50 AM ET, super admin on TEST: Place Order took about 2.7 s to open). Fake data, no hosted project, no secrets, no SQL.
 * Place Order read its people lists one after another: directory, staff logins, directory visibility, contact types, sales staff,
 * processors, preprocessors, closers = 8 requests in a row. Nothing was added by MF-120 / 128 / 129 / 121 (same 8 before and after them);
 * the reads were always in a line. Now the five lists are read together and, inside the directory read, the staff logins are read
 * together with the directory: the same requests, 3 in a row.
 * This test uses the real hosted adapter and the real Place Order render() with a fake client that waits 60 ms per request.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-place-order-parallel-reads.js */
import { readFileSync } from 'node:fs';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const L = 60;
const log = []; let inflight = 0, peak = 0, t0 = 0; let failDirectory = false;
const now = () => performance.now() - t0;
const wait = async (what) => { const rec = { what, start: now() }; log.push(rec); inflight += 1; peak = Math.max(peak, inflight); await new Promise((r) => setTimeout(r, L)); inflight -= 1; rec.end = now(); };
const profileRows = (role, n) => Array.from({ length: n }, (_, i) => ({ id: `${role}-${i}`, first_name: role, last_name: String(i), email: `${role}${i}@example.test`.replace(/\s/g, ''), phone: '', role, status: 'active', is_demo: false }));
const query = (table) => { const f = []; const run = async (one) => { await wait(`GET ${table}`); const data = table === 'profiles' && !f.includes('id') ? profileRows('Processor', 2) : []; return { data: one ? (data[0] || null) : data, error: null }; };
  const q = { select() { return q; }, eq(k) { f.push(k); return q; }, in(k) { f.push(k); return q; }, is() { return q; }, order() { return q; }, limit() { return q; }, maybeSingle() { return run(true); }, single() { return run(true); }, then(res, rej) { return run(false).then(res, rej); } };
  return q; };
const sb = {
  auth: { onAuthStateChange(fn) { sb.cb = fn; }, getUser: async () => ({ data: { user: { id: 'me' } }, error: null }), getSession: async () => ({ data: { session: { access_token: 'T', user: { id: 'me' } } } }), async signOut() { return { error: null }; } },
  from: (t) => query(t),
  async rpc(name) {
    if (name === 'my_profile') return { data: { id: 'me', role: 'Super admin', first_name: 'Test', last_name: 'Admin', is_admin: true, is_demo: false, status: 'active' }, error: null };
    if (name === 'demo_view_status') return { data: { active: false, expires_at: null }, error: null };
    await wait('RPC ' + name);
    if (name === 'contact_directory') { if (failDirectory) return { data: null, error: { message: 'directory down' } }; return { data: Array.from({ length: 6 }, (_, i) => ({ id: 'c' + i, first_name: 'F' + i, last_name: 'L' + i, email: `f${i}@example.test`, company: 'Co', profile_id: null })), error: null }; }
    return { data: [], error: null };
  },
};
globalThis.__fakeSB = sb;
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
globalThis.localStorage = mem(); globalThis.sessionStorage = mem();
const unhandled = []; process.on('unhandledRejection', (e) => unhandled.push(e));

const { createSupabaseAdapter } = await import('../js/data/supabase-adapter.js');
const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
sb.cb('INITIAL_SESSION', { user: { id: 'me' }, access_token: 'T' });
const user = { ...(await api.getSession()), role: 'Super admin', isAdmin: true };
const { render } = await import('../js/pages/ordernew.js');

// 1. Place Order opens with its reads overlapping
log.length = 0; peak = 0; t0 = performance.now();
const view = await render({ api, user, go() {} });
const wall = now();
ok(view && view.body, 'Place Order still draws');
// Rule 5 (test edit explained): this test said 8 requests with 4 in flight together. Speed round three (test-speed-0670.js) merged the five staff-login
// reads (directory staff, sales, processors, preprocessors, closers) into ONE profiles read, so there are 4 requests (directory, staff logins, then types and
// who-can-I-see) and at most 2 in flight. The point of this test, that the lists are not read one after another (about 3 round trips at most), is unchanged.
// Rule 5 (round four, stamp 0720): the "who can I see" profiles read is now started from the directory rows as soon as they arrive. In this fake the
// directory rows have no login (profile_id null), so that read has nothing to ask for and is skipped; the staff logins added to the list are still kept by
// the staff-id set. 3 requests now (directory, staff logins, types), same overlap.
ok(log.length === 3, `the five staff lists are one read, so 3 requests are made (got ${log.length}: ${log.map((r) => r.what).join(', ')})`);
ok(peak >= 2, `directory and staff logins are in flight together (peak ${peak})`);
ok(wall < L * 3.5, `the reads take about 2 round trips, not 8 (${Math.round(wall)} ms with ${L} ms per request; 8 in a row would be ${8 * L} ms)`);
const dirStart = log.find((r) => r.what === 'RPC contact_directory').start; const staffStart = log.find((r) => r.what === 'GET profiles').start;
ok(Math.abs(dirStart - staffStart) < L / 2, 'inside the directory read, the staff logins are asked for at the same time as the directory');

// 2. The directory still lists the staff logins that have no contact row, and the people on the form are the same
const contacts = await api.listContacts();
ok(contacts.some((c) => String(c.id).startsWith('staff:')) && contacts.filter((c) => !String(c.id).startsWith('staff:')).length === 6, 'listContacts still returns the 6 contacts plus the staff logins without a contact');

// 3. A failed directory read is still the error you see, with no stray unhandled error from the staff read
failDirectory = true;
// Rule 5 (round four): the whole list is now kept for 90 s, and a save drops it. A save here, so this check still asks the database and sees its error.
await api.saveAgentTaskNote('x', 'note');
let msg = ''; try { await api.listContacts(); } catch (e) { msg = e.message; }
await new Promise((r) => setTimeout(r, L * 3));
ok(/directory down/.test(msg), 'a directory error is reported as before');
ok(unhandled.length === 0, 'and the parallel staff read leaves no unhandled rejection');
failDirectory = false;

// 4. Source shape: one Promise.all for the lists, each optional list still falls back to an empty list
const src = readFileSync(new URL('../js/pages/ordernew.js', import.meta.url), 'utf8');
ok(src.includes("await Promise.all([api.listContacts('', { warm: true }), optional(() => api.listSalesStaff()), optional(() => api.listProcessors()), optional(() => api.listPreprocessors()), optional(() => api.listActiveStaff())])"), 'Place Order reads the five lists together');
ok(src.includes('const optional = async (fn) => { try { return (await fn()) || []; } catch (e) { return []; } };'), 'a failing optional list is still just empty');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
process.exit(0);
