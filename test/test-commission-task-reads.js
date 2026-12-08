/* Speed round two (Dec 8 2026). Test Bot on TEST: the Commission task took 1.41 s (buyer) and 1.29 s (listing), target under 1 s, 43 requests.
 * The task was read twice (tasks, deal_contacts, task_templates, get_task_form: once to see whether it is an agent task, once for the page),
 * each read was four requests in a row, Agent fees was read twice, and then the note and the wire default came one after another.
 * Now: one read of the task (the people, the template and the answers together), one read of Agent fees, and the fees, the note and the wire default together.
 * Real hosted adapter + real Commission task render() with a fake client that waits 50 ms per request. Fake data, no hosted project, no secrets, no SQL.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-commission-task-reads.js */
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const L = 50; const log = []; let t0 = 0; const now = () => performance.now() - t0;
let failFeesOnce = false; let templateHidden = false; let formError = false;
const wait = async (what) => { const rec = { what, start: now() }; log.push(rec); await new Promise((r) => setTimeout(r, L)); rec.end = now(); };
const depthOf = () => { const d = log.map(() => 0); log.forEach((r, i) => { let m = 0; log.forEach((o, j) => { if (j !== i && o.end != null && o.end <= r.start + 1) m = Math.max(m, d[j]); }); d[i] = m + 1; }); return Math.max(0, ...d); };
const count = (w) => log.filter((r) => r.what === w).length;
const FIELDS = ['broker_fee', 'commission_shown', 'total_commission', 'payout_method', 'mail_street', 'mail_city'].map((k) => ({ k, label: k, type: k === 'payout_method' ? 'select' : 'text', options: ['Wire', 'FedEx overnight'], roles: ['Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller'] }));
let who = null;   // { id, role, assigned }
const taskRow = () => ({ id: 't1', deal_id: 'd1', title: 'Commission', description: '', assigned_role: who.assigned, status: 'todo', due_date: null, completed_at: null, completed_by: null, created_by: 'u-sa', created_at: '2026-11-02T00:00:00Z', kind: 'form', participant_id: 'pp1', owner_profile_id: who.owner, template_id: 'tpl1', template_code: 'commissions', template_version: 3, saved_at: null, saved_by: null });
const query = (table) => { let f = {}; let single = false;
  const run = async () => { await wait('GET ' + table);
    if (table === 'tasks') return { data: single ? taskRow() : [taskRow()], error: null };
    if (table === 'task_templates') return { data: templateHidden ? null : { id: 'tpl1', code: 'commissions', version: 3, title: 'Commission', fields: FIELDS }, error: null };
    return { data: single ? null : [], error: null }; };
  const q = { select() { return q; }, eq(k, v) { f[k] = v; return q; }, in() { return q; }, is() { return q; }, order() { return q; }, limit() { return q; }, single() { single = true; return run(); }, maybeSingle() { single = true; return run(); }, then(a, b) { return run().then(a, b); } };
  return q; };
const sb = {
  auth: { onAuthStateChange(fn) { sb.cb = fn; }, getUser: async () => ({ data: { user: { id: 'me' } }, error: null }), getSession: async () => ({ data: { session: { access_token: 'T', user: { id: 'me' } } } }), async signOut() { return { error: null }; } },
  from: (t) => query(t),
  async rpc(name) {
    if (name === 'my_profile') return { data: { id: 'me', role: who.role, first_name: 'Test', last_name: 'User', is_admin: who.role === 'Super admin', is_demo: false, status: 'active' }, error: null };
    if (name === 'demo_view_status') return { data: { active: false, expires_at: null }, error: null };
    if (name === 'my_file_roles_full') return { data: [], error: null };
    await wait('RPC ' + name);
    if (name === 'deal_contacts') return { data: [{ participant_id: 'pp1', contact_id: 'c1', profile_id: 'me', role: who.assigned }], error: null };
    if (name === 'get_task_form') return formError ? { data: null, error: { message: 'boom' } } : { data: { broker_fee: '' }, error: null };
    if (name === 'get_task_template') return { data: { id: 'tpl1', code: 'commissions', version: 3, title: 'Commission', fields: FIELDS }, error: null };
    if (name === 'agent_fee_sides') return { data: [{ side: 'buyer', access: 'edit' }, { side: 'listing', access: 'edit' }], error: null };
    if (name === 'agent_fees') { if (failFeesOnce) { failFeesOnce = false; return { data: null, error: { message: 'blip' } }; } return { data: [{ side: 'buyer', kind: 'commission', slot: 0, basis: 'amount', amount: 9000, payer: 'seller', source: 'agent', can_edit: true }, { side: 'listing', kind: 'commission', slot: 0, basis: 'amount', amount: 7000, payer: 'seller', source: 'agent', can_edit: true }], error: null }; }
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
const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
const { render } = await import('../js/pages/dealtaskform.js');
const deal = { id: 'd1', fileNumber: 'MD-26-99001', state: 'MD', transactionType: 'Purchase', purchasePrice: 400000, participants: [{ id: 'pp1', role: 'Buyer Agent', contact: { id: 'c1', firstName: 'Pat', lastName: 'Party' } }] };
const ROLES = {
  agent: { role: 'Outside user', assigned: 'Buyer Agent', owner: 'me', agentNote: true },
  buyer: { role: 'Outside user', assigned: 'Client-Buyer', owner: 'me' },
  seller: { role: 'Outside user', assigned: 'Client-Seller', owner: 'me' },
  tc: { role: 'Transaction Coordinator', assigned: 'Buyer Agent', owner: 'u-ag' },
  staff: { role: 'Processor', assigned: 'Buyer Agent', owner: 'u-ag' },
  admin: { role: 'Super admin', assigned: 'Buyer Agent', owner: 'u-ag' },
};
for (const [name, r] of Object.entries(ROLES)) {
  who = r; api.dropFileReads && api.dropFileReads();
  sb.cb('INITIAL_SESSION', { user: { id: 'me' }, access_token: 'T' });
  const user = { ...(await api.getSession()), role: r.role, isAdmin: r.role === 'Super admin', accountRole: r.role === 'Outside user' ? r.assigned : undefined };
  log.length = 0; t0 = performance.now();
  const view = await render({ api, deal, user, params: { id: 'd1', sub: 't1' }, refresh() {}, go() {} });
  const wall = now();
  const html = view && (view.body || view.html) ? String(view.body && view.body.toString ? view.body.toString() : view.body || view.html) : '';
  ok(!!view && html.length > 50, `${name}: the Commission task still draws`);
  ok(count('GET tasks') === 1 && count('RPC deal_contacts') === 1 && count('GET task_templates') === 1 && count('RPC get_task_form') === 1, `${name}: the task is read once (tasks ${count('GET tasks')}, deal_contacts ${count('RPC deal_contacts')}, templates ${count('GET task_templates')}, form ${count('RPC get_task_form')})`);
  ok(count('RPC agent_fee_sides') <= 1 && count('RPC agent_fees') <= 1, `${name}: Agent fees is read at most once`);
  ok(depthOf() <= 3, `${name}: ${depthOf()} round trips in a row (was 8 or more); ${log.length} requests, ${Math.round(wall)} ms at ${L} ms each`);
  if (name === 'agent') {
    ok(/hello/.test(html), 'agent: the private note is still on the page');
    ok(/First Bank/.test(html) || count('RPC get_my_wire_default') === 1, 'agent: the saved wire default is still read');
    ok(/9,000|9000/.test(html), 'agent: Commission ($) is still filled from Agent fees');
    ok(count('RPC get_agent_task_note') === 1, 'agent: note read once');
  }
  if (name === 'buyer' || name === 'seller') ok(count('RPC get_agent_task_note') === 0 && count('RPC agent_fees') === 0, `${name}: no agent-only reads`);
}
// A task whose template the viewer's rules hide still falls back to get_task_template; a failed answers read still shows the form error state.
who = ROLES.admin; templateHidden = true; log.length = 0; t0 = performance.now();
await render({ api, deal, user: { ...(await api.getSession()), role: 'Super admin', isAdmin: true }, params: { id: 'd1', sub: 't1' }, refresh() {}, go() {} });
ok(count('RPC get_task_template') === 1, 'a hidden template still falls back to get_task_template'); templateHidden = false;
formError = true; let formMsg = 'no throw';
try { const v = await render({ api, deal, user: { ...(await api.getSession()), role: 'Super admin', isAdmin: true }, params: { id: 'd1', sub: 't1' }, refresh() {}, go() {} }); formMsg = v ? 'drew' : 'empty'; } catch (e) { formMsg = e.message; }
ok(formMsg === 'drew', `a failed saved-answers read still draws the page (${formMsg})`); formError = false;
// A blip on the first Agent fees read is not kept: the second step asks again, as before
who = ROLES.agent; failFeesOnce = true; log.length = 0;
await render({ api, deal, user: { ...(await api.getSession()), role: 'Outside user', accountRole: 'Buyer Agent' }, params: { id: 'd1', sub: 't1' }, refresh() {}, go() {} });
ok(count('RPC agent_fees') === 2, 'after a failed Agent fees read the page asks again once (same as before)');
await new Promise((r) => setTimeout(r, L * 2));
ok(unhandled.length === 0, 'no unhandled rejection');
if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('commission task reads passed');
