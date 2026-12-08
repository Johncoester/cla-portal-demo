/* Speed round three (Dec 8 2026). Test Bot at stamp 0610 (super admin on TEST): Place Order click 3.56 s, reload 2.12 s; Commission task click about 1.3 s.
 * Place Order: the people directory (the one slow read) now starts before the page is opened: with the route, on the Orders page once it has drawn, and
 * when the Place Order button is pointed at. Place Order uses that start once. The five staff-login reads (sales, processors, preprocessors, closers, directory staff) are one read.
 * Commission task: the task read, the file's people, the template, the answers, Agent fees, the agent's note and the saved wire default start with the route
 * and the task row, not after the page has drawn; the file's people are read once, not twice.
 * Real hosted adapter + fake client that waits 50 ms per request. Fake data, no hosted project, no secrets, no SQL.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-speed-0670.js */
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const L = 50; const log = []; let t0 = 0; const now = () => performance.now() - t0;
const wait = async (what) => { const rec = { what, start: now() }; log.push(rec); await new Promise((r) => setTimeout(r, L)); rec.end = now(); return rec; };
const count = (w) => log.filter((r) => r.what === w).length;
const TID = '11111111-2222-4333-8444-555555555555';
const FIELDS = ['broker_fee', 'commission_shown', 'total_commission', 'payout_method'].map((k) => ({ k, label: k, type: 'text', roles: ['Buyer Agent', 'Listing Agent'] }));
let who = { role: 'Outside user', assigned: 'Listing Agent' };
let sharedStaffFails = false;
const STAFF = [
  { id: 's1', first_name: 'Zed', last_name: 'Adams', email: 'z@example.test', phone: '', role: 'Processor', status: 'active', is_demo: false },
  { id: 's2', first_name: 'Amy', last_name: 'Young', email: 'a@example.test', phone: '', role: 'Preprocessor', status: 'active', is_demo: false },
  { id: 's3', first_name: 'Bob', last_name: 'Brown', email: 'b@example.test', phone: '', role: 'Sales Person', status: 'active', is_demo: false },
  { id: 's4', first_name: 'Cy', last_name: 'Clark', email: 'c@example.test', phone: '', role: 'Admin', status: 'active', is_demo: false },
  { id: 's5', first_name: 'Dee', last_name: 'Demo', email: 'd@example.test', phone: '', role: 'Processor', status: 'active', is_demo: true },
];
const taskRow = () => ({ id: TID, deal_id: 'd1', title: 'Commission', description: '', assigned_role: who.assigned, status: 'todo', due_date: null, completed_at: null, completed_by: null, created_by: 'u-sa', created_at: '2026-11-02T00:00:00Z', kind: 'form', participant_id: 'pp1', owner_profile_id: 'me', template_id: 'tpl1', template_code: 'commissions', template_version: 3, saved_at: null, saved_by: null });
const query = (table) => { const f = {}; let single = false; let roles = null;
  const run = async () => { await wait('GET ' + table);
    if (table === 'tasks') return { data: single ? taskRow() : [taskRow()], error: null };
    if (table === 'task_templates') return { data: { id: 'tpl1', code: 'commissions', version: 3, title: 'Commission', fields: FIELDS }, error: null };
    if (table === 'profiles') {
      if (f.id) return { data: [], error: null };
      if (sharedStaffFails && roles && roles.length > 3 && !f.__own) { sharedStaffFails = false; return { data: null, error: { message: 'column denied' } }; }
      let rows = STAFF.filter((p) => p.status === f.status);
      if (roles) rows = rows.filter((p) => roles.includes(p.role)); if (f.role) rows = rows.filter((p) => p.role === f.role);
      return { data: rows, error: null }; }
    return { data: single ? null : [], error: null }; };
  const q = { select() { return q; }, eq(k, v) { f[k] = v; return q; }, in(k, v) { if (k === 'role') roles = v; else f[k] = true; return q; }, is() { return q; }, order() { return q; }, limit() { return q; }, single() { single = true; return run(); }, maybeSingle() { single = true; return run(); }, then(a, b) { return run().then(a, b); } };
  return q; };
const sb = {
  auth: { onAuthStateChange(fn) { sb.cb = fn; }, getUser: async () => ({ data: { user: { id: 'me' } }, error: null }), getSession: async () => ({ data: { session: { access_token: 'T', user: { id: 'me' } } } }), async signOut() { return { error: null }; } },
  from: (t) => query(t),
  async rpc(name, args) {
    if (name === 'my_profile') return { data: { id: 'me', role: who.role, first_name: 'Test', last_name: 'User', is_admin: who.role === 'Super admin', is_demo: false, status: 'active' }, error: null };
    if (name === 'demo_view_status') return { data: { active: false, expires_at: null }, error: null };
    if (name === 'my_file_roles_full') return { data: [], error: null };
    await wait('RPC ' + name);
    if (name === 'deal_contacts') return { data: [{ participant_id: 'pp1', contact_id: 'c1', profile_id: 'me', role: who.assigned }], error: null };
    if (name === 'contact_directory') return { data: Array.from({ length: 4 }, (_, i) => ({ id: 'c' + i, first_name: 'F' + i, last_name: 'L' + i, email: `f${i}@example.test`, company: 'Co', profile_id: null })), error: null };
    if (name === 'get_task_form') return { data: { broker_fee: '' }, error: null };
    if (name === 'agent_fee_sides') return { data: [{ side: 'listing', access: 'edit' }], error: null };
    if (name === 'agent_fees') return { data: [{ side: 'listing', kind: 'commission', slot: 0, basis: 'amount', amount: 9000, payer: 'seller', source: 'agent', can_edit: true }], error: null };
    if (name === 'get_agent_task_note') return { data: { note: 'hello', updatedAt: null }, error: null };
    if (name === 'get_my_wire_default') return { data: { bankName: 'First Bank', accountName: 'A', routing: '1', account: '2' }, error: null };
    return { data: [], error: null };
  },
};
globalThis.__fakeSB = sb;
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
globalThis.localStorage = mem(); globalThis.sessionStorage = mem();
const unhandled = []; process.on('unhandledRejection', (e) => unhandled.push(e));
const { createSupabaseAdapter } = await import('../js/data/supabase-adapter.js');
const signIn = async (api, r) => { who = r; api.dropFileReads && api.dropFileReads(); sb.cb('INITIAL_SESSION', { user: { id: 'me' }, access_token: 'T' }); return { ...(await api.getSession()), role: r.role, isAdmin: r.role === 'Super admin' }; };

// ---------- Place Order: the people list starts early and is used once ----------
{
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(api, { role: 'Super admin' });
  ok(typeof api.readPlaceOrderPeopleEarly === 'function', 'the data layer offers an early start for the Place Order people list');
  log.length = 0; t0 = performance.now();
  await api.readPlaceOrderPeopleEarly(); await api.readPlaceOrderPeopleEarly();   // pointing at the button twice is still one start
  ok(count('RPC contact_directory') === 1, `two early starts make one directory read (${count('RPC contact_directory')})`);
  const before = log.length; const t1 = now();
  const list = await api.listContacts('', { warm: true });
  ok(now() - t1 < L / 2 && log.length === before, `Place Order's own ask is answered by the early start with no new request (${Math.round(now() - t1)} ms, ${log.length - before} new requests)`);
  ok(list.filter((c) => !String(c.id).startsWith('staff:')).length === 4 && list.some((c) => String(c.id).startsWith('staff:')), 'the early list is the same list: 4 contacts plus the staff logins without a contact');
  await api.listContacts('', { warm: true });
  // Rule 5 (round four, stamp 0720): the people list is now kept for 90 s and shared by every ask, not handed over once, so the next Place Order reuses it.
  ok(count('RPC contact_directory') === 1, 'round four: the kept read is shared, so the next Place Order makes no new directory read');
  // an ask with no warm option or with a search never takes it
  await api.readPlaceOrderPeopleEarly(); const n0 = count('RPC contact_directory');
  await api.listContacts(''); await api.listContacts('f1', { warm: true });
  // Rule 5 (round four): an ordinary whole-list ask shares the kept read too (that is what stopped Orders and Place Order reading it twice); a search still reads for itself.
  ok(count('RPC contact_directory') === n0 + 1, 'round four: an ordinary whole-list ask shares the kept read; a search reads for itself');
  // a write drops it
  await api.saveAgentTaskNote('x', 'note'); const n1 = count('RPC contact_directory');
  await api.listContacts('', { warm: true });
  ok(count('RPC contact_directory') === n1 + 1, 'after a save the early start is not used (a fresh read)');
  // the route itself starts the directory before sign-in is confirmed
  log.length = 0; t0 = performance.now();
  const nav = api.beginNavigation({ warm: 'place-order' });
  await new Promise((r) => setTimeout(r, 5));
  await nav;
  // Rule 5 (round four): the ask just above (after the save) already read and kept a fresh list, so the route shares it and starts nothing new.
  ok(count('RPC contact_directory') === 0, `round four: the route shares the fresh list kept by the ask before it (${count('RPC contact_directory')} new)`);
  const b2 = log.length;
  await api.listContacts('', { warm: true });
  // Rule 5 (round four): same kept list, so Place Order adds no directory read.
  ok(count('RPC contact_directory') === 0, 'round four: and Place Order uses that kept list (no new directory read)');
}

// ---------- staff logins: one read, each list keeps its own filter ----------
{
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(api, { role: 'Super admin' });
  log.length = 0; t0 = performance.now();
  const [sales, procs, pre, closers, dir] = await Promise.all([api.listSalesStaff(), api.listProcessors(), api.listPreprocessors(), api.listActiveStaff(), api.listContacts('')]);
  // Rule 5 (round four): the whole list is kept from the Place Order checks above (same person, no save), so this block makes no profiles read at all for the directory.
  ok(count('GET profiles') <= 1, `round four: the staff lists share the kept people list, so at most the one shared staff read is made (${count('GET profiles')})`);
  ok(sales.map((p) => p.id).join() === 's3', `sales list keeps only sales roles (${sales.map((p) => p.id)})`);
  ok(pre.map((p) => p.id).join() === 's2', 'preprocessor list keeps only Preprocessors');
  ok(procs.map((p) => p.id).sort().join() === 's1,s2,s3,s4', `processor list keeps every staff login of this (non-demo) side (${procs.map((p) => p.id).sort()})`);
  ok(closers.map((p) => p.lastName).join() === 'Adams,Brown,Clark,Young', `closers are in last name order (${closers.map((p) => p.lastName)})`);
  ok(dir.filter((c) => String(c.id).startsWith('staff:')).length === 4, 'the directory still adds the staff logins without a contact (demo logins stay out)');
  ok(procs[0] && procs[0].name && sales[0].name === 'Bob Brown', 'names are still tidied the same way');
  // a refused shared read: every list asks on its own, as before
  sharedStaffFails = true; log.length = 0;
  const again = await Promise.all([api.listSalesStaff(), api.listPreprocessors()]);
  ok(again[0].map((p) => p.id).join() === 's3' && again[1].map((p) => p.id).join() === 's2', 'if the shared read is refused the lists still come back right');
}

// ---------- Commission task: reads start with the route and the task row ----------
const roles = { agent: { role: 'Outside user', assigned: 'Listing Agent' }, admin: { role: 'Super admin', assigned: 'Listing Agent' }, buyer: { role: 'Outside user', assigned: 'Client-Buyer' } };
for (const [name, r] of Object.entries(roles)) {
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  const user = await signIn(api, r);
  log.length = 0; t0 = performance.now();
  await api.beginNavigation({ dealId: 'd1', tab: 'tasks', sub: TID, gated: false });
  const started = log.length;
  ok(count('GET tasks') >= 1, `${name}: the task read starts with the route (${count('GET tasks')} tasks read before the page asks)`);
  await new Promise((resolve) => setTimeout(resolve, L * 3));   // the reads finish while the page is still loading its script
  log.length = 0;
  const t1 = now();
  const got = await api.getTask(TID);
  const asked = now() - t1;
  ok(asked < L / 2 && count('GET tasks') === 0 && count('GET task_templates') === 0 && count('RPC get_task_form') === 0 && count('RPC deal_contacts') === 0, `${name}: the page's task ask is answered from the early reads (${Math.round(asked)} ms, ${log.length} new requests)`);
  ok(got && got.id === TID && got.templateCode === 'commissions' && (name === 'buyer' || (got.fields || []).length === 4), `${name}: the task is the same (template ${got && got.templateCode}, ${(got && got.fields || []).length} fields)`);
  if (name === 'agent') {
    log.length = 0; const t2 = now();
    const [fees, note, wire] = await Promise.all([api.getAgentFees('d1'), api.getAgentTaskNote(TID), api.getMyWireDefault()]);
    ok(now() - t2 < L / 2 && log.length === 0, `agent: Agent fees, the note and the wire default were started with the task row (${log.length} new requests)`);
    ok(fees && fees.fees.listing.commission.amount === 9000 && note && note.note === 'hello' && wire && wire.bankName === 'First Bank', 'agent: the same fees, note and wire default come back');
    log.length = 0; await api.getAgentFees('d1');
    ok(count('RPC agent_fees') === 1, 'agent: the early Agent fees read is used once; the next ask reads again');
  }
  if (name === 'buyer') {
    log.length = 0; await api.getAgentTaskNote(TID); ok(count('RPC get_agent_task_note') === 1, 'buyer: a buyer task starts no agent reads (the note is read only when asked)');
  }
  // the people on the file: the Tasks tab's read and the task read share one deal_contacts request
  const api2 = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(api2, r);
  log.length = 0;
  await api2.beginNavigation({ dealId: 'd1', tab: 'tasks', sub: TID, gated: false });
  await new Promise((resolve) => setTimeout(resolve, L * 3)); await api2.getTask(TID);
  ok(count('RPC deal_contacts') === 1, `${name}: the file's people are read once for the Tasks tab and the task (${count('RPC deal_contacts')}; was 2)`);
  // a save drops the early reads
  await api2.beginNavigation({ dealId: 'd1', tab: 'tasks', sub: TID, gated: false }); await new Promise((resolve) => setTimeout(resolve, L * 3));
  await api2.saveAgentTaskNote(TID, 'x'); log.length = 0; await api2.getTask(TID);
  ok(count('GET tasks') === 1, `${name}: after a save the page reads the task again, not the early copy`);
  // not a task route: nothing starts
  const api3 = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(api3, r); log.length = 0;
  await api3.beginNavigation({ dealId: 'd1', tab: 'documents', sub: 'folder', gated: false });
  ok(count('GET tasks') === 0 && count('RPC get_task_form') === 0, `${name}: a route that is not a task starts no task reads`);
}
await new Promise((r) => setTimeout(r, L * 3));
ok(unhandled.length === 0, 'no unhandled rejection');
if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('speed 0670 passed');
process.exit(0);
