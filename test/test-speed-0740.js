/* Speed round five (Dec 8 2026). Test Bot at stamp 0720 (super admin on TEST): the Listing Commission task still read tasks, deals, deal_contacts and
 * deal_entities twice (the second copy is the file-wide tab-count read that runs after the form paints, and it re-read the whole file), the task's
 * parties started only after the task had been read, and the first Place Order open after a reload waited on its own script files and a second
 * staff-logins read. Real hosted adapter + fake client that waits 40 ms per request. Fake data, no hosted project, no secrets, no SQL.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-speed-0740.js */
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
    if (name === 'my_profile') return { data: { id: authId, role: who.role, is_admin: who.role === 'Super admin' || who.role === 'Admin', is_demo: false, status: 'active' }, error: null };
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

const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const adapterSrc = readFileSync(new URL('../js/data/supabase-adapter.js', import.meta.url), 'utf8');
const startOf = (w, n = 0) => (log.filter((r) => r.what === w)[n] || {}).start;

// ---------- one task page, cold: the parties start with the route; the tab counts reuse the file header ----------
const taskRoles = [
  ['super admin, listing task', { role: 'Super admin', assigned: 'Listing Agent' }],
  ['super admin, buyer task', { role: 'Super admin', assigned: 'Buyer Agent' }],
  ['processor, listing task', { role: 'Processor', assigned: 'Listing Agent' }],
  ['listing agent', { role: 'Outside user', assigned: 'Listing Agent' }],
  ['buyer agent', { role: 'Outside user', assigned: 'Buyer Agent' }],
  ['buyer (client)', { role: 'Outside user', assigned: 'Client-Buyer' }],
  ['seller (client)', { role: 'Outside user', assigned: 'Client-Seller' }],
];
const FILE_ONCE = ['RPC deal_contacts', 'GET deals', 'RPC deal_file_titles', 'RPC deal_entities'];
const FULL_ONLY = ['RPC deal_sales_list', 'RPC deal_source', 'RPC contact_types'];
for (const [name, r] of taskRoles) {
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  const user = await signIn(api, r);
  log.length = 0; t0 = performance.now();
  await api.beginNavigation({ dealId: DID, tab: 'tasks', sub: TID, gated: false });   // app.js route start
  await settle(L * 0.5);
  ok(count('GET deals') === 1 && count('RPC deal_file_titles') === 1, `${name}: the file header starts with the route too (${count('GET deals')} deals, ${count('RPC deal_file_titles')} titles)`);
  ok(count('RPC deal_entities') === 1 && count('RPC deal_contacts') <= 1, `${name}: the task's parties (entities + contacts) start with the route (${count('RPC deal_entities')} entities, ${count('RPC deal_contacts')} contacts)`);
  await settle(L * 3);
  const deal = await api.readFileShell(DID);
  const v = await renderTask({ api, deal, user, params: { id: DID, sub: TID }, refresh() {}, go() {} });
  ok(startOf('RPC deal_entities') < startOf('GET task_templates'), `${name}: the parties do not wait for the task to be read first (entities at ${startOf('RPC deal_entities')} ms, template at ${startOf('GET task_templates')} ms)`);
  // app.js after the form paints: the tab badges. On one task page this is the counts-only read.
  const counts = await api.readTabCounts(DID);
  await settle(L * 3);
  const dup = FILE_ONCE.filter((w) => count(w) > 1).map((w) => `${w} x${count(w)}`);
  ok(dup.length === 0, `${name}: after the badges are read, each file read was still made once (${dup.join(', ') || 'no duplicates'})`);
  ok(FULL_ONLY.every((w) => count(w) === 0), `${name}: the badges do not read the sales, source or contact types`);
  ok(count('GET tasks') <= 2, `${name}: tasks are the task row plus the one list the Tasks badge needs (${count('GET tasks')})`);
  ok(counts && counts.counts && typeof counts.counts.tasks === 'number', `${name}: the badges read gives the five counts`);
  ok(v && typeof v === 'object', `${name}: the task page still renders`);
}

// ---------- the counts-only badges are the same numbers as the full overview ----------
for (const [name, r] of taskRoles) {
  const apiA = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(apiA, r);
  const light = await apiA.readTabCounts(DID);
  const apiB = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(apiB, r);
  const full = await apiB.getOrderOverview(DID);
  ok(JSON.stringify(light.counts) === JSON.stringify(full.counts), `${name}: counts-only badges equal the full overview's counts (${JSON.stringify(light.counts)})`);
  ok(light.outstanding === full.outstanding, `${name}: the outstanding task count is the same (${light.outstanding})`);
}
// an overview already read for this file is used as it is (no second read)
{
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(api, { role: 'Super admin', assigned: 'Listing Agent' });
  await api.readOverview(DID); await settle(L);
  log.length = 0;
  await api.readTabCounts(DID); await settle(L);
  ok(log.length === 0, `an overview kept for this file serves the badges with no new request (${log.length})`);
}
// a save makes the badges read fresh
{
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(api, { role: 'Super admin', assigned: 'Listing Agent' });
  await api.readTabCounts(DID); await settle(L);
  await api.saveAgentTaskNote('x', 'note'); await settle(L);
  await api.beginNavigation(null);   // the page refresh after a save is a new navigation
  log.length = 0;
  await api.readTabCounts(DID); await settle(L);
  ok(count('GET tasks') >= 1, `after a save the badges are read fresh (${count('GET tasks')} task reads)`);
}
// another person on the same adapter never gets the first person's badges
{
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(api, { role: 'Super admin', assigned: 'Listing Agent' });
  await api.readTabCounts(DID); await settle(L);
  authId = 'other'; sb.cb('SIGNED_OUT', null); await settle(L); sb.cb('SIGNED_IN', { user: { id: 'other' }, access_token: 'T2' }); await api.beginNavigation(null);
  log.length = 0;
  await api.readTabCounts(DID).catch(() => null); await settle(L);
  ok(count('GET tasks') >= 1, `after another person signs in, the badges are read for that person (${count('GET tasks')} task reads)`);
  authId = 'me';
}

// ---------- buyer / seller header on one task page: counts-only read, same header ----------
{
  const { clientTabChrome } = await import('../js/pages/client-overview.js');
  const dealPageSrc = readFileSync(new URL('../js/pages/deal.js', import.meta.url), 'utf8');
  ok((dealPageSrc.match(/clientTabChrome\(ctx, deal, tab, \{ light: oneTaskPage \}\)/g) || []).length === 2, 'deal.js: the client header on one task page asks for the counts-only read');
  for (const [name, role] of [['buyer (client)', 'Client-Buyer'], ['seller (client)', 'Client-Seller']]) {
    const used = [];
    const counts = { tasks: 3, inbox: 2, documents: 4 };
    const mk = () => ({
      readOverview: async () => { used.push('overview'); return { counts }; },
      readTabCounts: async () => { used.push('counts'); return { counts }; },
      listTasks: async () => [], listAgreements: async () => [], listTaskParties: async () => [],
    });
    const user = { id: 'me', role, roles: [role], accountRole: 'Outside user' };
    const shell = { id: DID, fileNumber: 'MD-1', street: 's', city: 'c', state: 'MD', zip: '1', participants: [] };
    const fullHtml = String(await clientTabChrome({ api: mk(), user }, shell, 'tasks'));
    const lightHtml = String(await clientTabChrome({ api: mk(), user }, shell, 'tasks', { light: true }));
    ok(fullHtml === lightHtml, `${name}: the header is the same with the counts-only read`);
    ok(used.join(',') === 'overview,counts', `${name}: one task page uses readTabCounts; other tabs keep readOverview (${used.join(',')})`);
  }
}

// ---------- source checks that keep the app.js mirror honest ----------
ok(/rememberCounts\(api, did, uid, my, \{ light: true \}\)/.test(app) && /\(light && api\.readTabCounts\) \|\| api\.readOverview/.test(app), 'app.js: the badges on one task page use the counts-only read');
ok(/if \(warmScope\(\) && a\.listTaskParties\) a\.listTaskParties\(id\)/.test(adapterSrc), 'adapter: a task route starts the task\'s parties with the task read');
ok(/viewerOnFile\(sb, dealId, u, warmScope\(\)\)/.test(adapterSrc), 'adapter: the task list shares the deal_contacts read with the task page');

// ---------- Place Order, first open after a reload ----------
// 1) the staff logins read is kept (90 s, same person / View-as / write count) and shared by every list that asks for it
for (const [name, r] of [['Super admin', { role: 'Super admin' }], ['Admin', { role: 'Admin' }], ['Processor', { role: 'Processor' }]]) {
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(api, r);
  log.length = 0;
  await api.readPlaceOrderPeopleEarly(); await settle(L);
  const early = count('GET profiles');
  await api.listProcessors(); await api.listPreprocessors(); await api.listActiveStaff(); await api.listContacts('', { warm: true }); await settle(L);
  ok(early >= 1 && count('GET profiles') === early, `${name}: Place Order's staff lists reuse the staff read the early start made (${early} before, ${count('GET profiles')} after)`);
  // a save drops it
  await api.saveAgentTaskNote('x', 'note'); const n1 = count('GET profiles');
  await api.listProcessors(); await settle(L);
  ok(count('GET profiles') === n1 + 1, `${name}: after a save the staff logins are read fresh`);
  // View-as drops it
  await api.startDemoView?.({ role: 'Buyer' }).catch(() => null);
}
// 2) another person never gets the first person's staff read
{
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' });
  await signIn(api, { role: 'Super admin' });
  await api.readPlaceOrderPeopleEarly(); await api.listProcessors(); await settle(L);
  authId = 'other'; sb.cb('SIGNED_OUT', null); await settle(L); sb.cb('SIGNED_IN', { user: { id: 'other' }, access_token: 'T2' }); await api.beginNavigation(null);
  log.length = 0;
  await api.listProcessors().catch(() => null); await settle(L);
  ok(count('GET profiles') >= 1, `after another person signs in, the staff logins are read for that person (${count('GET profiles')})`);
  authId = 'me';
}
// 3) Place Order's script files are fetched ahead of the click
// (0780: the same once-per-session check, now with the link fetch two frames after paint in front of the idle import; pin widened, not weakened)
ok(/function warmPlaceOrderModules\(\)/.test(app) && /import\('\.\/pages\/ordernew\.js\?v=\d+'\)/.test(app) && !/pages\['orders\/new'\]\(\)/.test(app), 'app.js: Place Order\'s script files can be fetched ahead of the click');
ok(/if \(link\) \{ warmPlaceOrderModules\(\);/.test(app), 'app.js: pointing at, touching or focusing the Place Order button fetches them');
ok(/runsOrders\(u\) && !placeOrderModules && route\.page !== 'orders\/new'\)[^\n]*afterPaint\(warmPlaceOrderModules\)/.test(app), 'app.js: after a page paints, a person who can place orders fetches them once');

await settle(L * 2);
ok(unhandled.length === 0, 'no unhandled rejection');
if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('speed 0740 passed');
process.exit(0);
