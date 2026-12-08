/* Speed round four (Dec 8 2026). Test Bot at stamp 0670 (super admin on TEST): Place Order click 1.93 s, but hovering the button did not warm it,
 * Orders called contact_directory twice on load, and Place Order read it again. The Listing Commission task read the file twice
 * (tasks, deal_contacts, deal_entities, deals, deal_file_titles) and ran the file-wide background loads next to the form.
 * Real hosted adapter + fake client that waits 40 ms per request. Fake data, no hosted project, no secrets, no SQL.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-speed-0720.js */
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
const taskRow = () => ({ id: TID, deal_id: DID, title: 'Commission', description: '', assigned_role: who.assigned, status: 'todo', kind: 'form', participant_id: 'pp1', owner_profile_id: 'ag', template_id: 'tpl1', template_code: 'commissions', template_version: 3 });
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
    if (name === 'my_profile') return { data: { id: authId, role: who.role, is_admin: who.role === 'Super admin', is_demo: false, status: 'active' }, error: null };
    if (name === 'demo_view_status') return { data: { active: false }, error: null };
    await wait('RPC ' + name);
    if (name === 'contact_directory') return { data: DIR, error: null };
    if (name === 'deal_contacts') return { data: [{ participant_id: 'pp1', contact_id: 'c1', profile_id: 'me', role: who.assigned }], error: null };
    if (name === 'get_task_form') return { data: { broker_fee: '' }, error: null };
    if (name === 'open_order_mail') return { data: [], error: null };
    return { data: [], error: null };
  } };
globalThis.__fakeSB = sb;
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
globalThis.localStorage = mem(); globalThis.sessionStorage = mem();
const unhandled = []; process.on('unhandledRejection', (e) => unhandled.push(e));
const { createSupabaseAdapter } = await import('../js/data/supabase-adapter.js');
const { render: renderTask } = await import('../js/pages/dealtaskform.js');
const signIn = async (api, r) => { who = r; sb.cb('INITIAL_SESSION', { user: { id: 'me' }, access_token: 'T' }); await api.beginNavigation(null); return { ...(await api.getSession()), role: r.role, isAdmin: r.role === 'Super admin' }; };
const settle = (ms = L * 4) => new Promise((r) => setTimeout(r, ms));

// ---------- Place Order: Orders load -> click = no new contact_directory ----------
const poRoles = [
  ['Super admin', { role: 'Super admin' }],
  ['Admin', { role: 'Admin' }],
  ['Processor', { role: 'Processor' }],
];
for (const [name, r] of poRoles) {
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(api, r);
  log.length = 0;
  // Orders page loads: the unread-mail badges are a read, then the idle early start (orders.js, 800 ms after draw)
  await api.orderMailUnread();
  const early = api.readPlaceOrderPeopleEarly(); await early; await settle(L);
  ok(count('RPC contact_directory') === 1, `${name}: Orders loads the people list once (${count('RPC contact_directory')})`);
  // hovering the Place Order button again, then the click: route, then the page's own ask, then a second render
  api.readPlaceOrderPeopleEarly();
  await api.beginNavigation({ warm: 'place-order' });
  const before = count('RPC contact_directory'); const t1 = performance.now();
  const list = await api.listContacts('', { warm: true });
  await api.listContacts('');
  ok(count('RPC contact_directory') === before && before === 1, `${name}: Place Order click after Orders loaded makes no new contact_directory request (${count('RPC contact_directory') - before} new; total ${count('RPC contact_directory')})`);
  ok(performance.now() - t1 < L / 2, `${name}: the click is answered from the kept read (${Math.round(performance.now() - t1)} ms)`);
  ok(list.filter((c) => !String(c.id).startsWith('staff:')).length === 4, `${name}: the kept list is the same list (4 contacts)`);
  // a save drops it: the next ask reads fresh
  await api.saveAgentTaskNote('x', 'note'); const n1 = count('RPC contact_directory');
  await api.listContacts('', { warm: true });
  ok(count('RPC contact_directory') === n1 + 1, `${name}: after a save the list is read fresh`);
  // a search is its own read
  const n2 = count('RPC contact_directory'); await api.listContacts('f1');
  ok(count('RPC contact_directory') === n2 + 1, `${name}: a search reads for itself`);
}
// hover only (no Orders early start), then route, then page: one read
{
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(api, { role: 'Super admin' });
  log.length = 0;
  api.readPlaceOrderPeopleEarly(); await settle(L * 2);
  await api.orderMailUnread();   // the Orders badges finish in between: a read, so the kept list stays
  await api.beginNavigation({ warm: 'place-order' });
  await api.listContacts('', { warm: true });
  ok(count('RPC contact_directory') === 1, `hover then click: one contact_directory read (${count('RPC contact_directory')})`);
}
// reload straight on #/orders/new: the route starts the whole people list (directory + follow-ups), the page shares it
{
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  who = { role: 'Super admin' }; sb.cb('INITIAL_SESSION', { user: { id: 'me' }, access_token: 'T' });
  log.length = 0;
  await api.beginNavigation({ warm: 'place-order' });
  await api.getSession();
  await api.listContacts('', { warm: true });
  ok(count('RPC contact_directory') === 1, `reload on Place Order: one contact_directory read (${count('RPC contact_directory')})`);
}

// ---------- one task page: one pass for every role ----------
// Mirrors app.js earlyFile + deal.js renderFile for tasks/<id> (source checks below keep the mirror honest).
const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const dealPage = readFileSync(new URL('../js/pages/deal.js', import.meta.url), 'utf8');
ok(/const oneTask = tab === 'tasks' && !!route\.params\.sub;/.test(app) /* round five (rule 5): the staff early start now DOES read the file header on one task page, because deal.js reads it too (one shared read); see test-speed-0740.js */ && /tab === 'tasks' && !oneTask && api\.listTasks/.test(app), 'app.js: on one task page the staff early start no longer reads the whole task list (the file header is one shared read, started with the route since round five)');
ok(/tab === 'tasks' && route\.params\.sub && api\.readFileShell/.test(app), 'app.js: an outside user on one task page gets the file header, not the full file');
ok(/const oneTaskPage = tabName === 'tasks' && !!params\.sub;/.test(dealPage) && dealPage.includes('(oneTaskPage && !!api.readFileShell)'), 'deal.js: the one task page opens on the file header for outside users too');

const taskRoles = [
  ['super admin, listing task', { role: 'Super admin', assigned: 'Listing Agent' }],
  ['super admin, buyer task', { role: 'Super admin', assigned: 'Buyer Agent' }],
  ['processor, listing task', { role: 'Processor', assigned: 'Listing Agent' }],
  ['listing agent', { role: 'Outside user', assigned: 'Listing Agent' }],
  ['buyer agent', { role: 'Outside user', assigned: 'Buyer Agent' }],
  ['buyer (client)', { role: 'Outside user', assigned: 'Client-Buyer' }],
  ['seller (client)', { role: 'Outside user', assigned: 'Client-Seller' }],
];
const FILE = ['GET tasks', 'RPC deal_contacts', 'GET deals', 'RPC deal_file_titles', 'RPC deal_entities', 'RPC deal_sales_list', 'RPC deal_source', 'RPC contact_types'];
for (const [name, r] of taskRoles) {
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  const user = await signIn(api, r);
  log.length = 0;
  await api.beginNavigation({ dealId: DID, tab: 'tasks', sub: TID, gated: false });
  // app.js earlyFile, round four: one task page starts no file header and no task list
  await settle(L * 3);
  const deal = await api.readFileShell(DID);   // deal.js, round four: header for every role on one task page
  const v = await renderTask({ api, deal, user, params: { id: DID, sub: TID }, refresh() {}, go() {} });
  await settle(L * 3);
  const dup = FILE.filter((w) => count(w) > 1).map((w) => `${w} x${count(w)}`);
  ok(dup.length === 0, `${name}: every file read is made once (${dup.join(', ') || 'no duplicates'})`);
  ok(count('RPC deal_sales_list') === 0 && count('RPC deal_source') === 0 && count('RPC contact_types') === 0, `${name}: no full-file reads (sales, source, contact types) on the task page`);
  ok(v && typeof v === 'object', `${name}: the task page still renders`);
}
// the Tasks tab (no single task) still starts its list early
{
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(api, { role: 'Super admin' });
  log.length = 0;
  await api.beginNavigation({ dealId: DID, tab: 'tasks', sub: '', gated: false }); await settle(L * 3);
  ok(count('GET tasks') === 1, `the Tasks tab still starts the task list with the route (${count('GET tasks')})`);
}
// background loads wait for the paint on one task page
// Round five (rule 5): rememberCounts on one task page now passes { light: true } (the counts-only read, see test-speed-0740.js). The paint wait is unchanged.
ok(/afterPaint\(\(\) => \{ if \(my === rendering\) rememberCounts\(api, did, uid, my, \{ light: true \}\); \}\)/.test(app), 'app.js: on one task page the tab-count overview waits until the form is painted');
ok(/const later = !!\(ctx\.params && ctx\.params\.tab === 'tasks' && ctx\.params\.sub\);/.test(dealPage), 'deal.js: on one task page the fee fill-in check waits until the form is painted');


// ---------- buyer / seller on one task page: the lender is only a contact on the file, not on the order row ----------
// Round four opens one task page on the file header (participants []). The client tab header counts the To-do list with the lender check,
// so it must still see a lender that is only a contact. Compared with the full file read (what main gave the client).
{
  const { clientTabChrome } = await import('../js/pages/client-overview.js');
  const lenderRow = { participant_id: 'pl', contact_id: 'cl', profile_id: null, role: 'Lender', first_name: '', last_name: '', company: 'Fake Bank' };
  for (const [name, role] of [['buyer (client)', 'Client-Buyer'], ['seller (client)', 'Client-Seller']]) {
    const calls = [];
    const parties = [{ id: 'pl', role: 'Lender', contactId: 'cl', entity: null, contact: { id: 'cl', firstName: '', lastName: '', company: 'Fake Bank' } }];
    const lenderTask = { id: 'tl', dealId: DID, title: 'Lender information', templateCode: 'lender_info', status: 'todo', mine: true, kind: 'form', assignedRole: role };
    const api = {
      readOverview: async () => ({ counts: {} }),
      listTasks: async () => [lenderTask],
      listAgreements: async () => [],
      listTaskParties: async () => { calls.push('parties'); return parties; },
    };
    const user = { id: 'me', role, roles: [role], accountRole: 'Outside user' };
    const shell = { id: DID, fileNumber: 'MD-1', street: 's', city: 'c', state: 'MD', zip: '1', participants: [], lenderName: '', lenderContact: '' };
    const full = { ...shell, participants: [{ id: 'pl', role: 'Lender', contact: { id: 'cl', company: 'Fake Bank' } }] };
    const shellHtml = String(await clientTabChrome({ api, user }, shell, 'tasks'));
    const fullHtml = String(await clientTabChrome({ api, user }, full, 'tasks'));
    const todoOf = (h) => { const m = h.match(/data-co-tab="To-do list"[^>]*>(?:(?!<\/a>)[\s\S])*?<span class="n">(\d+)<\/span>/); return m ? m[1] : '0'; };
    ok(shellHtml === fullHtml, `${name}, one task page, lender only a contact: the tab header (To-do count) is the same as with the full file read (badges ${todoOf(shellHtml)} vs ${todoOf(fullHtml)})`);
    ok(calls.length === 1, `${name}: the parties are read once for that check (${calls.length})`);
  }
}

// ---------- the kept people list: no leak across users or View-as; refresh after contact edits ----------
{
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(api, { role: 'Super admin' });
  log.length = 0;
  await api.listContacts(''); const n0 = count('RPC contact_directory');
  await api.listContacts('');
  ok(n0 === 1 && count('RPC contact_directory') === 1, 'same person: the kept list is reused');
  await api.updateContact('c1', { phone: '5550100' }).catch(() => null);
  let n1 = count('RPC contact_directory'); await api.listContacts('');
  ok(count('RPC contact_directory') === n1 + 1, `after a contact edit (updateContact) the Contacts list is read fresh (${count('RPC contact_directory') - n1} new)`);
  await api.createContact({ firstName: 'New', lastName: 'Person', email: 'new@example.test' }).catch(() => null);
  n1 = count('RPC contact_directory'); await api.listContacts('');
  ok(count('RPC contact_directory') === n1 + 1, `after adding a contact (createContact) the list is read fresh (${count('RPC contact_directory') - n1} new)`);
  if (api.startDemoView) { await api.startDemoView('other').catch(() => null); }
  n1 = count('RPC contact_directory'); await api.listContacts('');
  ok(count('RPC contact_directory') === n1 + 1, `after starting View-as the list is read fresh, not the earlier view's (${count('RPC contact_directory') - n1} new)`);
  if (api.stopDemoView) { await api.stopDemoView().catch(() => null); }
  n1 = count('RPC contact_directory'); await api.listContacts('');
  ok(count('RPC contact_directory') === n1 + 1, `after stopping View-as the list is read fresh (${count('RPC contact_directory') - n1} new)`);
  // sign-out, then another person signs in on the same page
  await api.signOut().catch(() => null);
  sb.cb('SIGNED_OUT', null);
  authId = 'other'; who = { role: 'Processor' };
  sb.cb('SIGNED_IN', { user: { id: 'other' }, access_token: 'T2' });
  await api.beginNavigation(null);
  n1 = count('RPC contact_directory'); await api.listContacts('').catch(() => null);
  ok(count('RPC contact_directory') === n1 + 1, `after sign-out and another person signing in, the list is read for that person (${count('RPC contact_directory') - n1} new)`);
  authId = 'me';
}

await settle(L * 2);
ok(unhandled.length === 0, 'no unhandled rejection');
if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('speed 0720 passed');
process.exit(0);
