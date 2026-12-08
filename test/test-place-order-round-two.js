/* Speed round two (Dec 8 2026). Test Bot on TEST: Place Order still took 2.8 to 3.6 s, and it opened on a saved draft at the Review step.
 * Review checks for another open file at the same address. That check read every open file in the state, THEN the buyers and sellers of those files
 * (two requests in a row, the second with every file id in the web address). The people list also read "who can I see" and THEN the contact types.
 * Now: the files and their buyers and sellers come back in one read (the old two reads run only if the database refuses that shape), and the visibility
 * read and the contact types are asked together. Same answers, fewer round trips in a row.
 * Fake data, no hosted project, no secrets, no SQL. Run: node --import ./test/register-supabase-fake.mjs test/test-place-order-round-two.js */
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const L = 50; const log = []; let t0 = 0; let refuseEmbed = false; const now = () => performance.now() - t0;
const wait = async (what) => { const rec = { what, start: now() }; log.push(rec); await new Promise((r) => setTimeout(r, L)); rec.end = now(); };
const depthOf = () => { const d = log.map(() => 0); log.forEach((r, i) => { let m = 0; log.forEach((o, j) => { if (j !== i && o.end != null && o.end <= r.start + 1) m = Math.max(m, d[j]); }); d[i] = m + 1; }); return Math.max(0, ...d); };
const DEALS = [
  { id: 'd1', file_number: 'MD-26-1', street: '12 Main St', city: 'Baltimore', state: 'MD', zip: '21201', status: 'Open' },
  { id: 'd2', file_number: 'MD-26-2', street: '9 Elm St', city: 'Baltimore', state: 'MD', zip: '21201', status: 'Open' },
];
const PARTS = [{ deal_id: 'd1', contact_id: 'cb1', role: 'Client-Buyer' }, { deal_id: 'd1', contact_id: 'cs1', role: 'Client-Seller' }, { deal_id: 'd2', contact_id: 'cb2', role: 'Client-Buyer' }];
const query = (table) => { let sel = ''; const f = [];
  const run = async () => { await wait('GET ' + table);
    if (table === 'deals') {
      if (/deal_participants\(/.test(sel)) { if (refuseEmbed) return { data: null, error: { message: 'no relationship' } }; return { data: DEALS.map((d) => ({ ...d, deal_participants: PARTS.filter((p) => p.deal_id === d.id) })), error: null }; }
      return { data: DEALS, error: null }; }
    if (table === 'deal_participants') return { data: PARTS, error: null };
    if (table === 'profiles') return { data: f.includes('id') ? [{ id: 'p1' }] : [], error: null };   // p2 is hidden from this person
    return { data: [], error: null }; };
  const q = { select(s) { sel = s || ''; return q; }, eq(k) { f.push(k); return q; }, neq() { return q; }, in(k) { f.push(k); return q; }, is() { return q; }, order() { return q; }, limit() { return q; }, then(a, b) { return run().then(a, b); } };
  return q; };
const sb = {
  auth: { onAuthStateChange(fn) { sb.cb = fn; }, getUser: async () => ({ data: { user: { id: 'me' } }, error: null }), getSession: async () => ({ data: { session: { access_token: 'T', user: { id: 'me' } } } }), async signOut() { return { error: null }; } },
  from: (t) => query(t),
  async rpc(name) {
    if (name === 'my_profile') return { data: { id: 'me', role: 'Super admin', first_name: 'Test', last_name: 'Admin', is_admin: true, is_demo: false, status: 'active' }, error: null };
    if (name === 'demo_view_status') return { data: { active: false, expires_at: null }, error: null };
    await wait('RPC ' + name);
    if (name === 'contact_directory') return { data: [
      { id: 'c1', first_name: 'Ann', last_name: 'One', email: 'a@example.test', profile_id: 'p1' },
      { id: 'c2', first_name: 'Hid', last_name: 'Den', email: 'h@example.test', profile_id: 'p2' },
      { id: 'c3', first_name: 'Cy', last_name: 'Three', email: 'c@example.test', profile_id: null }], error: null };
    if (name === 'contact_types') return { data: [{ contact_id: 'c1', contact_type: 'buyer' }, { contact_id: 'c2', contact_type: 'seller' }, { contact_id: 'c3', contact_type: 'lender' }], error: null };
    return { data: [], error: null };
  },
};
globalThis.__fakeSB = sb;
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
globalThis.localStorage = mem(); globalThis.sessionStorage = mem();
const { createSupabaseAdapter } = await import('../js/data/supabase-adapter.js');
const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
sb.cb('INITIAL_SESSION', { user: { id: 'me' }, access_token: 'T' });
await api.getSession();

// 1. Duplicate check: one round trip, same matches as the two-read path
const ask = () => api.findDuplicateOrders({ street: '12 Main Street', city: 'Baltimore', state: 'MD', zip: '21201', buyerIds: ['cb1'], sellerIds: [] });
log.length = 0; t0 = performance.now(); const fast = await ask(); const fastLog = log.map((r) => r.what); const fastDepth = depthOf();
ok(fastDepth === 1 && fastLog.length === 1, `the duplicate check is one request (${fastLog.join(', ')}), 1 round trip`);
ok(fast.length === 1 && fast[0].id === 'd1', 'it still finds the open file at that address');
refuseEmbed = true; log.length = 0; t0 = performance.now(); const slow = await ask(); const slowDepth = depthOf();
ok(JSON.stringify(slow) === JSON.stringify(fast), 'if the database refuses the joined read, the old two reads give the same answer');
ok(slowDepth === 3 && log.some((r) => r.what === 'GET deal_participants'), 'and they run (the failed joined read, then the two old ones: 3 in a row)');
refuseEmbed = false;

// 2. People list: visibility and contact types together; hidden contact is still dropped and types are the same
log.length = 0; t0 = performance.now(); const list = await api.listContacts(); const d = depthOf();
ok(d === 2, `the people list is 2 round trips (directory, then visibility and types together); was 3 (got ${d}: ${log.map((r) => r.what).join(', ')})`);
ok(!list.some((c) => c.id === 'c2'), 'a contact whose login this person cannot see is still left out');
ok(list.find((c) => c.id === 'c1').contactType === 'buyer' && list.find((c) => c.id === 'c3').contactType === 'lender', 'contact types are the same as before');
if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('place order round two passed');
