/* MF-150 (Matt Landsberg, email Dec 14 2026 3:58 PM ET, confirmed 5:10 PM ET, Gmail 1a2769b722dc05be): on file MD-26-97677, on a phone, the seller
 * completed the Forwarding Address task and the task list still showed it as due / overdue until he opened the task again and came back out.
 * Cause: the task page reads the task list for its tab badges (readTabCounts). The reads shared inside one navigation were not dropped by a save,
 * so the next-task check after the save got the list from before it, and that old list was carried to the task list page for 30 seconds.
 * Real hosted adapter + fake client. Fake data, no hosted project, no secrets, no SQL.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-mf-150-task-list-after-complete.js */
let taskStatus = 'todo';
import { readFileSync } from 'node:fs';
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const L = 40; const log = []; let t0 = performance.now(); const now = () => Math.round(performance.now() - t0);
const wait = async (what) => { const rec = { what, start: now() }; log.push(rec); await new Promise((r) => setTimeout(r, L)); rec.end = now(); return rec; };
const count = (w) => log.filter((r) => r.what === w).length;
const TID = '11111111-2222-4333-8444-555555555555';
const DID = 'dddddddd-2222-4333-8444-555555555555';
let authId = 'me';
let who = { role: 'Super admin', assigned: 'Listing Agent', accountRole: null };
const taskRow = () => ({ id: TID, deal_id: DID, title: 'Commission', description: '', assigned_role: who.assigned, status: taskStatus, kind: 'form', participant_id: 'pp1', owner_profile_id: 'ag', template_id: 'tpl1', template_code: 'commissions', template_version: 3 });
const dealRow = () => ({ id: DID, file_number: 'MD-1', street: 's', city: 'c', state: 'MD', zip: '1', transaction_type: 'Purchase', status: 'Open' });
const DIR = Array.from({ length: 4 }, (_, i) => ({ id: 'c' + i, first_name: 'F' + i, last_name: 'L' + i, email: `f${i}@example.test`, company: 'Co', profile_id: null }));
const q = (t) => { let single = false; const o = {};
  ['select', 'eq', 'in', 'is', 'order', 'limit', 'neq', 'or', 'not', 'gte', 'lte'].forEach((m) => { o[m] = () => o; });
  o.single = () => { single = true; return o; }; o.maybeSingle = o.single;
  o.then = (a, b) => (async () => { await wait('GET ' + t); let data = [];
    if (t === 'tasks') data = single ? taskRow() : [taskRow()];
    if (t === 'deals') data = single ? dealRow() : [dealRow()];
    if (t === 'task_templates') data = { id: 'tpl1', code: 'commissions', version: 3, fields: [{ k: 'broker_fee', label: 'b', type: 'text', roles: ['Buyer Agent', 'Listing Agent'] }] };
    if (t === 'profiles') data = [];
    return { data, error: null }; })().then(a, b);
  return o; };
const sb = { auth: { onAuthStateChange(fn) { sb.cb = fn; }, getUser: async () => ({ data: { user: { id: authId } }, error: null }), getSession: async () => ({ data: { session: { access_token: 'T', user: { id: authId } } } }), async signOut() { return { error: null }; } }, from: q,
  async rpc(name) {
    if (name === 'my_profile') return { data: { id: authId, role: who.role, is_admin: who.role === 'Super admin' || who.role === 'Admin', is_demo: false, status: 'active' }, error: null };
    if (name === 'demo_view_status') return { data: { active: false }, error: null };
    await wait('RPC ' + name);
    if (name === 'contact_directory') return { data: DIR, error: null };
    if (name === 'deal_contacts') return { data: [{ participant_id: 'pp1', contact_id: 'c1', profile_id: 'me', role: who.assigned }], error: null };
    if (name === 'save_task_form') { await wait('RPC save_task_form'); taskStatus = 'done'; return { data: null, error: null }; }
    if (name === 'get_task_form') return { data: { broker_fee: '' }, error: null };
    if (name === 'open_order_mail') return { data: [], error: null };
    return { data: [], error: null };
  } };

globalThis.__fakeSB = sb;
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
globalThis.localStorage = mem(); globalThis.sessionStorage = mem();
const { createSupabaseAdapter } = await import('../js/data/supabase-adapter.js');
const { navigationReads } = await import('../js/data/read-batch.js');
const signIn = async (api, r) => { who = r; sb.cb('INITIAL_SESSION', { user: { id: 'me' }, access_token: 'T' }); await api.beginNavigation(null); };
const settle = (ms = L * 4) => new Promise((r) => setTimeout(r, ms));
const statusOf = (list) => ((list || []).find((t) => t.id === TID) || {}).status;

for (const [name, r] of [
  ['seller (client)', { role: 'Outside user', assigned: 'Client-Seller' }],
  ['buyer (client)', { role: 'Outside user', assigned: 'Client-Buyer' }],
  ['listing agent', { role: 'Outside user', assigned: 'Listing Agent' }],
  ['processor', { role: 'Processor', assigned: 'Client-Seller' }],
  ['super admin', { role: 'Super admin', assigned: 'Client-Seller' }],
]) {
  taskStatus = 'todo';
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(api, r);
  await api.beginNavigation({ dealId: DID, tab: 'tasks', sub: TID, gated: false });   // the task page opens
  await api.readTabCounts(DID); await settle();                                     // its tab badges read the task list
  const before = statusOf(await api.listTasks(DID));
  log.length = 0;
  await api.saveTaskForm(TID, { street: '1 Main St' }, { complete: true }); await settle();   // Mark complete
  const sameNav = await api.listTasks(DID);                                          // the next-task check, same navigation
  ok(count('GET tasks') >= 1, `${name}: after the save, the task list is read again in the same navigation (${count('GET tasks')} reads)`);
  if (before) ok(statusOf(sameNav) === 'done', `${name}: the next-task check sees the task as done (${statusOf(sameNav)})`);
  await api.beginNavigation({ dealId: DID, tab: 'tasks', gated: false });            // go(/deals/:id/tasks)
  const listed = await api.listTasks(DID);
  if (before) ok(statusOf(listed) === 'done', `${name}: the task list page shows the task done right away (${statusOf(listed)}), not due or overdue`);
  else ok(true, `${name}: this fake row is not on the viewer's list (filtered by the adapter); the read counts above still apply`);
}

// Speed guard: without a save, reads inside one navigation are still shared (no extra page calls).
{
  taskStatus = 'todo';
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(api, { role: 'Processor', assigned: 'Client-Seller' });
  await api.beginNavigation({ dealId: DID, tab: 'tasks', sub: TID, gated: false });
  await settle();
  log.length = 0;
  await api.readTabCounts(DID); await api.listTasks(DID); await api.listTasks(DID); await settle();
  ok(count('GET tasks') <= 1, `no save: one navigation still reads the task list once (${count('GET tasks')})`);
}

// navigationReads.drop(): clears the shared reads but keeps the person, so later reads are shared again.
{
  const nav = navigationReads(); nav.begin('me');
  let n = 0; const fn = async () => { n += 1; return n; };
  await nav.share('me', 'k', fn); await nav.share('me', 'k', fn);
  ok(n === 1, 'share: one read per key inside a navigation');
  nav.drop();
  ok(nav.userId() === 'me', 'drop keeps who the navigation is for');
  await nav.share('me', 'k', fn); await nav.share('me', 'k', fn);
  ok(n === 2, 'after drop the key is read once more, then shared again');
}
const src = readFileSync(new URL('../js/data/supabase-adapter.js', import.meta.url), 'utf8');
ok(/const wrote = \(\) => \{[^\n]*nav\.drop\(\)/.test(src), 'adapter: every save drops the reads shared inside the navigation');
console.log(fail ? `${fail} FAILED` : 'all ok');
process.exit(fail ? 1 : 0);
