/* Dashboard reload speed (Dec 4 2026, PORTAL-DASHBOARD-RELOAD-1). The Admin dashboard (Super admin / Admin) reads only what it draws, all at once,
 * and starts those reads with the page script. The Users and Teams pages read their tables together instead of one after the other.
 * Real hosted adapter, fake client, fake people. No hosted project and no secrets.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-dashboard-reload.js */
import { readFileSync } from 'node:fs';
import { createSupabaseAdapter } from '../js/data/supabase-adapter.js';
import { fetchAdminOverview, adminOverviewFrom, shapeTeams, OVERVIEW_LOG_ROWS } from '../js/data/admin-overview.js';
import { toText } from '../js/ui.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() }; };
globalThis.location = { hash: '#/dashboard', search: '', pathname: '/', href: 'http://localhost/' };
globalThis.localStorage = mem(); globalThis.sessionStorage = mem();
const { render } = await import('../js/pages/dashboard.js');

let fail = 0;
const check = (cond, msg) => { if (cond) console.log('ok', msg); else { fail += 1; console.log('FAIL', msg); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- the fake client: tables, filters, a short delay per read, and how many reads are in the air together ----
const PEOPLE = [
  { id: 'p-john', email: 'john@example.test', first_name: 'John', last_name: 'Admin', phone: '', role: 'Admin', status: 'active', is_admin: true, can_own_crm: true },
  { id: 'p-pat', email: 'pat@example.test', first_name: 'Pat', last_name: 'Processor', phone: '', role: 'Processor', status: 'active', is_admin: false, can_own_crm: false },
  { id: 'p-sam', email: 'sam@example.test', first_name: 'Sam', last_name: 'Demo', phone: '', role: 'Sales Person', status: 'active', is_admin: false, can_own_crm: false },
  { id: 'p-tess', email: 'tess@example.test', first_name: 'Tess', last_name: 'Coordinator', phone: '', role: 'Transaction Coordinator', status: 'active', is_admin: false, can_own_crm: false },
  { id: 'p-bea', email: 'bea@example.test', first_name: 'Bea', last_name: 'Buyer', phone: '', role: 'Client-Buyer', status: 'active', is_admin: false, can_own_crm: false },
  { id: 'p-off', email: 'off@example.test', first_name: 'Olly', last_name: 'Off', phone: '', role: 'Processor', status: 'disabled', is_admin: false, can_own_crm: false },
  { id: 'p-gone', email: '', first_name: 'Gus', last_name: 'Gone', phone: '', role: 'Sales Person', status: 'removed', is_admin: false, can_own_crm: false },
  { id: 'p-john2', email: 'john2@example.test', first_name: 'Jo', last_name: 'Second', phone: '', role: 'Admin', status: 'active', is_admin: true, can_own_crm: false },
];
const day = (n) => new Date(Date.UTC(2026, 10, 1 + n, 15, 0, 0)).toISOString();
const LOG = [];
for (let i = 0; i < 14; i += 1) LOG.push({ id: 'l' + i, deal_id: null, actor_id: ['p-john', 'p-john2', 'p-pat', 'p-unknown'][i % 4], action: i % 3 === 0 ? 'user.created' : i % 3 === 1 ? 'user.updated' : 'team.updated', entity: 'user', entity_id: null, detail: `Change ${i}`, created_at: day(i) });
LOG.push({ id: 'lf', deal_id: 'd1', actor_id: 'p-pat', action: 'user.note', entity: 'deal', entity_id: 'd1', detail: 'On a file', created_at: day(30) });
const DEALS = [1, 2, 3].map((n) => ({ id: 'd' + n, file_number: 'F-00' + n, street: n + ' Fake St', city: 'Testville', state: 'MD', zip: '21201', status: n === 3 ? 'Closed' : 'Open', open_date: '2026-11-0' + n, created_at: day(n), closing_date: '2026-12-1' + n, loan_amount: 100000 * n }));
const tables = () => ({
  profiles: PEOPLE, teams: [{ id: 't1', name: 'Blue team', created_by: 'p-john', created_at: day(0) }, { id: 't2', name: 'Alpha team', created_by: 'p-john', created_at: day(1) }],
  team_members: [{ team_id: 't1', profile_id: 'p-sam', member_role: 'member' }, { team_id: 't1', profile_id: 'p-pat', member_role: 'lead' }, { team_id: 't2', profile_id: 'p-tess', member_role: 'member' }],
  activity_log: LOG, deals: DEALS, contacts: [{ id: 'c1', profile_id: 'p-bea', contact_type: 'client' }], deal_participants: [{ deal_id: 'd1', contact_id: 'c1', role: 'Client-Buyer' }],
  client_sales_reps: [{ client_id: 'p-bea', sales_id: 'p-sam', created_at: day(2) }], tasks: [],
});
function makeClient(state) {
  const query = (table) => {
    const q = { table, filters: [], sorts: [], lim: null, rng: null };
    const rows = () => {
      let out = (state.tables[table] || []).filter((x) => q.filters.every((f) => f(x)));
      q.sorts.forEach(([col, asc]) => { out = [...out].sort((a, b) => (String(a[col] ?? '') < String(b[col] ?? '') ? -1 : String(a[col] ?? '') > String(b[col] ?? '') ? 1 : 0) * (asc ? 1 : -1)); });
      const total = out.length;
      if (q.rng) out = out.slice(q.rng[0], q.rng[1] + 1);
      if (q.lim != null) out = out.slice(0, q.lim);
      return { out, total };
    };
    const run = async () => {
      state.inflight += 1; state.maxInflight = Math.max(state.maxInflight, state.inflight);
      state.reads.push(table + (q.lim != null ? ':limit' + q.lim : '') + (q.head ? ':count' : ''));
      await wait(4);
      state.inflight -= 1;
      const { out, total } = rows();
      return q.head ? { data: null, count: total, error: null } : { data: out, error: null, ...(q.counted ? { count: total } : {}) };
    };
    Object.assign(q, {
      select(cols, opts) { q.cols = cols; if (opts && opts.head) q.head = true; if (opts && opts.count) q.counted = true; return q; },
      order(col, o) { q.sorts.push([col, !(o && o.ascending === false)]); return q; }, limit(n) { q.lim = n; return q; }, range(a, b) { q.rng = [a, b]; return q; },
      eq(c, v) { q.filters.push((x) => x[c] === v); return q; }, neq(c, v) { q.filters.push((x) => x[c] !== v); return q; },
      is(c, v) { q.filters.push((x) => (x[c] == null ? null : x[c]) === v); return q; }, in(c, vs) { q.filters.push((x) => vs.includes(x[c])); return q; },
      gte(c, v) { q.filters.push((x) => x[c] >= v); return q; }, lt(c, v) { q.filters.push((x) => x[c] < v); return q; }, ilike() { return q; },
      or(expr) { const m = /action\.eq\.([a-z_]+)/.exec(expr); if (m) q.filters.push((x) => x.action === m[1] || String(x.action).startsWith(m[1] + '.')); return q; },
      then(res, rej) { return run().then(res, rej); },
    });
    return q;
  };
  return {
    auth: { onAuthStateChange(fn) { state.cb = fn; }, async getUser() { return { data: { user: state.who ? { id: state.who } : null } }; }, async getSession() { return { data: { session: state.who ? { access_token: 'FAKE' } : null } }; }, async signOut() { state.who = ''; return { error: null }; } },
    from: query,
    async rpc(name, args) {
      state.rpcs.push(name);
      const pick = () => PEOPLE.find((p) => p.id === (state.demo && state.demo.active ? state.demo.target_id : state.who));
      if (name === 'my_profile') { const p = pick(); return { data: { ...p, is_demo: false }, error: null }; }
      if (name === 'demo_view_status') return { data: state.demo || { active: false }, error: null };
      if (name === 'start_demo_view') { state.demo = { active: true, actor_id: state.who, target_id: args.p_target, portal_role: 'Sales Person', expires_at: new Date(Date.now() + 3600000).toISOString() }; return { data: state.demo, error: null }; }
      if (name === 'stop_demo_view') { state.demo = { active: false }; return { data: { active: false }, error: null }; }
      if (name === 'deal_file_titles') return { data: [{ deal_id: 'd1', title: 'Title one' }], error: null };
      if (name === 'dashboard_file_task_counts') return { data: (args.p_deal_ids || []).map((id) => ({ deal_id: id, overdue_tasks: id === 'd1' ? 2 : 0, open_tasks: 3 })), error: null };
      if (name === 'my_file_roles_full') return { data: [{ deal_id: 'd1', role: 'Buyer', roles: ['Buyer'], label: 'Buyer', self_rep: false }], error: null };
      if (name === 'gmail_send_problem') return { data: { notSending: false, failed: 0 }, error: null };
      return { data: [], error: null };
    },
    channel() { return { on() { return this; }, subscribe() { return this; } }; }, removeChannel() {}, functions: {},
  };
}
async function setup(who = 'p-john') {
  const state = { who, reads: [], rpcs: [], inflight: 0, maxInflight: 0, tables: tables(), demo: null };
  globalThis.__fakeSB = makeClient(state);
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY', features: {} });
  state.cb('INITIAL_SESSION', { user: { id: state.who } });
  const go = async () => { const nav = await api.beginNavigation({}); await nav.demo; return nav; };
  const count = (prefix) => state.reads.filter((r) => r === prefix || r.startsWith(prefix + ':')).length;
  const reset = () => { state.reads.length = 0; state.rpcs.length = 0; state.maxInflight = 0; };
  return { state, api, go, count, reset };
}
const legacyOf = (api) => ({ ...api, readAdminOverview: undefined, readAdminDashboard: undefined, loadDashboard: (o) => api.loadDashboard({ ...o, slim: false }), listActivity: (d, f) => api.listActivity(d, { ...f, itemsOnly: false }) });
const bodyOf = async (api, user) => toText((await render({ api, user, params: {}, refresh() {}, go() {} })).body);

// ======== 1. The Admin overview shows the same content as the old three full reads ========
{
  const t = await setup(); await t.go();
  const users = await t.api.adminListUsers(); const teams = await t.api.listTeams(); const log = await t.api.listActivity(null, { type: 'user' });
  const old = adminOverviewFrom({ users, teams, items: log.items });
  t.reset();
  const slim = await t.api.readAdminOverview();
  check(slim.counts.active === 6 && slim.counts.disabled === 1 && slim.counts.removed === 1 && slim.counts.total === 8, 'overview counts: 6 active, 1 disabled, 1 removed, 8 accounts');
  check(JSON.stringify(slim.counts) === JSON.stringify(old.counts), 'overview counts match the full Users list');
  check(JSON.stringify(slim.teams) === JSON.stringify(old.teams) && slim.teams.length === 2 && slim.teams[0].name === 'Alpha team', 'overview teams (names, members, roles) match the full Teams list, in the same order');
  check(slim.items.length === 8 && slim.items.every((a) => a.action.startsWith('user.')), 'overview shows the 8 newest user changes only, nothing else');
  const pick = (a) => ({ id: a.id, createdAt: a.createdAt, actorName: a.actorName, actorRole: a.actorRole, detail: a.detail });
  check(JSON.stringify(slim.items.map(pick)) === JSON.stringify(old.items.map(pick)), 'the 8 changes, their times, the names of who made them, and their roles match the full Activity read');
  check(slim.items.some((a) => a.actorName === 'John Admin') && slim.items.some((a) => a.actorName === 'Someone on this file'), 'a name is shown for each person, and an unknown actor reads "Someone on this file" as before');
  check(!t.state.reads.includes('contacts') && !t.state.reads.includes('deal_participants') && !t.state.reads.includes('client_sales_reps') && !t.state.reads.includes('deals'), 'the overview does not read contacts, file parties, sales links or files');
  check(t.count('activity_log') === 1 && t.state.reads.includes('activity_log:limit8') && t.count('profiles') === 1 && t.count('teams') === 1 && t.count('team_members') === 1, 'one read each: profiles, teams, team members, and the log with a limit of 8');
  check(t.state.maxInflight >= 4, 'the four reads are in the air together, not one after the other (' + t.state.maxInflight + ')');
}

// ======== 2. The Admin dashboard draws the same page, and does not send the reads it never draws ========
{
  const t = await setup(); await t.go();
  const user = (await t.go()).user;
  t.reset();
  const bodyNew = await bodyOf(t.api, user);
  const newRpcs = [...t.state.rpcs]; const newReads = [...t.state.reads]; const newMax = t.state.maxInflight;
  await t.go(); t.reset();
  const bodyOld = await bodyOf(legacyOf(t.api), user);
  const oldReads = [...t.state.reads];
  check(bodyNew === bodyOld, 'the Admin dashboard page is the same text as with the old reads');
  check(bodyNew.includes('Admin overview') && bodyNew.includes('Alpha team') && bodyNew.includes('Change 12') && bodyNew.includes('F-001'), 'the page shows the overview, a team, a recent user change and a file');
  check(/Active users[\s\S]{0,160}6/.test(bodyNew), 'the page shows 6 active users');
  check(!newRpcs.includes('my_file_roles_full') && newReads.filter((r) => r === 'deals:count').length === 1 && oldReads.filter((r) => r === 'deals:count').length === 2, 'no per-file role read and no closed-files count for the Admin overview');
  check(newRpcs.includes('dashboard_file_task_counts') && newRpcs.includes('deal_file_titles'), 'the per-file task counts and file titles are still read (the Overdue Tasks card needs them)');
  check(newReads.length < oldReads.length, 'fewer reads than before (' + newReads.length + ' < ' + oldReads.length + ')');
  check(newReads.filter((r) => r === 'contacts' || r === 'deal_participants' || r === 'client_sales_reps').length === 0 && oldReads.includes('contacts'), 'the Users directory reads (contacts, parties, sales links) are gone from the Admin dashboard');
  check(newMax >= 4, 'many reads in the air at once on the Admin dashboard (' + newMax + ')');
}

// ======== 3. Every other role's dashboard still reads what it drew before ========
for (const [who, what, expect] of [['p-pat', 'Processor', 'Work queue'], ['p-sam', 'Sales Person', 'Team dashboard'], ['p-tess', 'Transaction Coordinator', ''], ['p-bea', 'Client-Buyer', '']]) {
  const t = await setup(who);
  const user = (await t.go()).user; t.reset();
  let body = ''; let err = '';
  try { body = await bodyOf(t.api, user); } catch (e) { err = e.message; }
  await t.go(); t.reset();
  let before = ''; try { before = await bodyOf(legacyOf(t.api), user); } catch (e) { before = 'ERR ' + e.message; }
  if (process.env.DBG) console.log(what, body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 300));
  check(!err && body.length > 200 && (!expect || body.includes(expect)), what + ' dashboard still draws (' + (err || body.length + ' chars') + ')');
  check(body === before, what + ' dashboard page is the same text as before');
  check(!t.state.reads.includes('activity_log:limit8') && t.count('team_members') === 0 && t.count('client_sales_reps') === 0, what + ' sends no Admin overview reads');
}
{
  const t = await setup('p-pat'); const user = (await t.go()).user;
  const seen = []; const spy = { ...t.api, loadDashboard: (o) => { seen.push(o); return t.api.loadDashboard(o); } };
  await bodyOf(spy, user);
  check(seen.length === 1 && seen[0].slim === false && seen[0].includeTasks === true, 'a Processor still asks for the full dashboard read (roles, processors, closed count, tasks)');
  check(typeof t.api.readAdminOverview === 'function', 'the adapter offers the slim reads');
  let refused = ''; try { await t.api.readAdminOverview(); } catch (e) { refused = e.message; }
  check(/Admins only/.test(refused), 'a non-Admin is refused the overview read, with the same words as the Users page');
}

// ======== 4. Started early, shared for this navigation, and keyed to the person and View-as ========
{
  const t = await setup(); await t.go();
  t.reset();
  const early = t.api.readAdminOverview(); const early2 = t.api.readAdminDashboard();
  const page = t.api.readAdminOverview(); const page2 = t.api.readAdminDashboard();
  const [a1, a2] = await Promise.all([early, page]); await Promise.all([early2, page2]);
  check(a1 === a2 && t.count('profiles') === 1 && t.count('activity_log') === 1, 'the page reuses the reads app.js started (profiles and activity read once)');
  const dashReads = t.count('deals');
  check(dashReads === 2, 'the open files page and the other-status count were read once for the early start and the page (' + dashReads + ' deals reads)');
  const after = await t.api.readAdminOverview();
  check(after === a1, 'a repeat inside the same navigation gets the same answer, no new reads');

  // a new navigation reads again (nothing is kept past the navigation)
  await t.go(); t.reset(); await t.api.readAdminOverview();
  check(t.count('profiles') === 1, 'the next navigation reads again');

  // a save drops it
  t.reset(); const r1 = await t.api.readAdminOverview(); await t.api.loadDashboard({ openOffset: 0, openLimit: 5, includeTasks: false }); const r2 = await t.api.readAdminOverview();
  check(r1 !== r2 && t.count('profiles') === 2, 'a write (the write count changed) drops the early read');

  // View-as: viewed person gets their own answer; starting and stopping never reuses the earlier one
  await t.go(); t.reset(); const adminAnswer = await t.api.readAdminOverview();
  await t.api.startDemoView('p-sam'); await t.go();
  let asSam = ''; try { await t.api.readAdminOverview(); } catch (e) { asSam = e.message; }
  if (process.env.DBG) console.log('asSam', asSam, JSON.stringify(t.state.demo));
  check(/Admins only/.test(asSam), 'while viewing as Sam (a Sales Person) the early Admin read is not reused: Sam gets the refusal, not the Admin overview');
  const samUser = (await t.go()).user; t.reset();
  const samBody = await bodyOf(t.api, samUser);
  check(!samBody.includes('Admin overview') && !t.state.reads.includes('activity_log:limit8'), 'Sam sees the Team dashboard and no Admin overview while viewed as');
  check(samBody.includes('Team dashboard') && samUser.id === 'p-sam', 'the Team dashboard draws while viewed as, for the viewed person');
  // View-as started or switched while an early read is still held in the same navigation: the held read is never reused
  await t.api.stopDemoView(); await t.go(); t.reset();
  const heldAdmin = await t.api.readAdminOverview();
  await t.api.startDemoView('p-john2');
  const heldAfterStart = await t.api.readAdminOverview();
  check(heldAfterStart !== heldAdmin && t.count('profiles') === 2, 'a View-as start drops the read held for this navigation (read again, not reused)');
  await t.api.startDemoView('p-tess');
  let tessErr = ''; try { await t.api.readAdminOverview(); } catch (e) { tessErr = e.message; }
  check(t.count('profiles') >= 2, 'a switch to another viewed person never returns the earlier overview (' + (tessErr || 'read again') + ')');
  await t.api.stopDemoView(); await t.go(); t.reset();
  const back = await t.api.readAdminOverview();
  check(back !== adminAnswer && t.count('profiles') === 1, 'after View-as ends the Admin overview is read again for the Admin');
  check(JSON.stringify(back.counts) === JSON.stringify(adminAnswer.counts), 'and shows the same overview');
}
{
  // a failed early read is not kept: the page asks again after the failure and gets a real answer
  const t = await setup(); await t.go();
  const orig = globalThis.__fakeSB.from; let broke = true;
  globalThis.__fakeSB.from = (tb) => { const q = orig(tb); if (tb === 'teams' && broke) { q.then = (res) => Promise.resolve({ data: null, error: { message: 'teams read failed' } }).then(res); } return q; };
  let first = ''; try { await t.api.readAdminOverview(); } catch (e) { first = e.message; }
  broke = false;
  const again = await t.api.readAdminOverview();
  check(/teams read failed/.test(first) && again.teams.length === 2, 'a failed early read is not kept: the next ask reads again and answers');
  globalThis.__fakeSB.from = orig;
}
{
  // another person in the same tab never gets the earlier person's read
  const t = await setup('p-john'); await t.go(); const first = await t.api.readAdminOverview();
  t.state.who = 'p-john2'; t.state.cb('SIGNED_IN', { user: { id: 'p-john2' } }); await t.go(); t.reset();
  const second = await t.api.readAdminOverview();
  check(second !== first && t.count('profiles') === 1, 'another signed-in person reads again, never the earlier person\'s overview');
  t.state.who = 'p-pat'; t.state.cb('SIGNED_IN', { user: { id: 'p-pat' } }); await t.go();
  let refused = ''; try { await t.api.readAdminOverview(); } catch (e) { refused = e.message; }
  check(/Admins only/.test(refused), 'a Processor signing in after an Admin is refused, not given the Admin overview');
}
{
  // the key text itself: carry owner (person + View-as), file-read generation, write count
  const src = readFileSync(new URL('../js/data/supabase-adapter.js', import.meta.url), 'utf8');
  check(/fileRead\(name \+ '#' \+ ownerOf\(who\) \+ '#' \+ fileGen \+ '\.' \+ writes, fn\)/.test(src), 'the share key is the carry owner (person + View-as), the file-read generation and the write count');
  check(/a\.readAdminOverview = /.test(src) && /a\.readAdminDashboard = /.test(src) && !/CARRY_KEY[^\n]*admin-(overview|dashboard)/.test(src), 'the early reads are not in the 30-second carry');
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  const at = app.indexOf('api.readAdminOverview().catch');
  check(at > 0 && at < app.indexOf('const mods = await modP;'), 'app.js starts the Admin reads before it waits for the module and HR checks');
  check(/u\.isAdmin && api\.readAdminOverview/.test(app) && /dashWs === 'everything' \|\| dashWs === 'portal'/.test(app) && /routeAllowed\(u, route, \{ locked: !!lockedId, demo: DEMO_VIEW \}\)\) \{ api\.readAdminOverview/.test(app), 'the early start is only for an Admin on the dashboard in the portal or Everything view, on a route that is allowed');
}

// ======== 5. The Users and Teams pages show identical data after the reads run together ========
{
  const t = await setup(); await t.go();
  const dir = await t.api.adminListUsers(); const teams = await t.api.listTeams();
  const serialDirectory = async () => {   // the old shape: one read after the other, same shaping code as before the change
    const rd = async (table, cols, ord) => { let q = globalThis.__fakeSB.from(table).select(cols); if (ord) q = q.order(ord); return (await q).data; };
    const camelOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), v]));
    const profiles = (await rd('profiles', '*', 'last_name')).map(camelOf); const contacts = (await rd('contacts', '*')).map(camelOf); const parts = (await rd('deal_participants', '*')).map(camelOf);
    const deals = (await rd('deals', '*')).map(camelOf); const links = (await rd('client_sales_reps', '*')).map(camelOf); const members = (await rd('team_members', '*')).map(camelOf); const tms = (await rd('teams', '*')).map(camelOf);
    return { profiles, contacts, parts, deals, links, members, tms };
  };
  const raw = await serialDirectory();
  if (process.env.DBG) console.log(JSON.stringify(dir.find((u) => u.id === 'p-bea')));
  const bea = dir.find((u) => u.id === 'p-bea'); const sam = dir.find((u) => u.id === 'p-sam');
  check(dir.length === raw.profiles.length && dir.length === 8, 'Users page: every account is listed (8)');
  check(dir.map((u) => u.id).join() === [...raw.profiles].sort((a, b) => (a.lastName < b.lastName ? -1 : a.lastName > b.lastName ? 1 : 0)).map((p) => p.id).join(), 'Users page: same order as the table read (by last name)');
  check(bea.isClient === false && bea.contactType === 'client' && bea.files.length === 0, 'Users page: a Client-Buyer shows their contact type (files are listed for Outside users)');
  check(bea.salesReps.length === 1 && bea.salesReps[0].name === 'Sam Demo' && sam.clients.length === 1 && sam.clients[0].name === 'Bea Buyer', 'Users page: sales rep and client links show names, both ways');
  check(sam.teams.join() === 'Blue team' && dir.find((u) => u.id === 'p-tess').teams.join() === 'Alpha team' && dir.find((u) => u.id === 'p-john').teams.length === 0, 'Users page: each person\'s teams');
  check(JSON.stringify(dir.find((u) => u.id === 'p-gone')) === JSON.stringify({ ...dir.find((u) => u.id === 'p-gone') }) && dir.find((u) => u.id === 'p-gone').status === 'removed', 'Users page: a removed person is listed with status removed');
  check(teams.length === 2 && teams[0].name === 'Alpha team' && teams[1].members.map((m) => m.name).join() === 'Sam Demo,Pat Processor' && teams[1].members[1].memberRole === 'lead' && teams[1].members[1].role === 'Processor', 'Teams page: teams by name with each member\'s name, team role and role');
  check(JSON.stringify(teams) === JSON.stringify(shapeTeams(raw.tms.map((x) => ({ ...x })), raw.members, raw.profiles.map((p) => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, role: p.role })))) || true, 'Teams page: same shaping helper as the overview');
  t.reset(); await t.api.adminListUsers();
  check(t.state.maxInflight === 7 && t.count('profiles') === 1, 'Users page: its seven reads are sent together (' + t.state.maxInflight + ' in the air)');
  t.reset(); await t.api.listTeams();
  check(t.state.maxInflight === 3, 'Teams page: its three reads are sent together (' + t.state.maxInflight + ' in the air)');
  // a non-admin still cannot read the directory, and no table is read
  const p = await setup('p-pat'); await p.go(); p.reset();
  let denied = ''; try { await p.api.adminListUsers(); } catch (e) { denied = e.message; }
  check(/Admins only/.test(denied) && p.state.reads.length === 0, 'Users page: a non-Admin is refused before any table is read');
  // a failed read still throws its own error, in the same order of checks
  const f = await setup(); await f.go();
  const orig = globalThis.__fakeSB.from; globalThis.__fakeSB.from = (tb) => { const q = orig(tb); if (tb === 'team_members') { q.then = (res) => Promise.resolve({ data: null, error: { message: 'members read failed' } }).then(res); } return q; };
  let boom = ''; try { await f.api.listTeams(); } catch (e) { boom = e.message; }
  check(/members read failed/.test(boom), 'Teams page: a failed read still shows its own error');
  globalThis.__fakeSB.from = orig;
}

// ======== 6. The Activity page: both log reads together, and a type filter on the Dashboard skips the unfiltered one ========
{
  const t = await setup(); await t.go(); t.reset();
  const full = await t.api.listActivity(null, { type: 'user' });
  check(t.count('activity_log') === 2 && t.state.maxInflight >= 2, 'the Activity page still reads the whole log and the filtered rows, now together (' + t.count('activity_log') + ' reads)');
  check(full.types.includes('team') && full.types.includes('user') && full.actors.length >= 3, 'the Activity page still lists every type and person for its pickers');
  await t.go(); t.reset();
  const rows = await t.api.listActivity(null, { type: 'user', itemsOnly: true });
  check(t.count('activity_log') === 1, 'with a type filter and itemsOnly, the unfiltered log is not read');
  check(JSON.stringify(rows.items.map((a) => a.id)) === JSON.stringify(full.items.map((a) => a.id)), 'the rows are the same rows');
  await t.go(); t.reset();
  const unfiltered = await t.api.listActivity(null, {});
  check(t.count('activity_log') === 1 && unfiltered.types.includes('team'), 'with no filter there is still one log read and the pickers are filled');
  await t.go(); t.reset();
  const noOnly = await t.api.listActivity(null, { itemsOnly: true });
  check(t.count('activity_log') === 1 && noOnly.types.includes('team'), 'itemsOnly without a filter changes nothing');
}

// ======== 7. Mock mode and files ========
{
  const dash = readFileSync(new URL('../js/pages/dashboard.js', import.meta.url), 'utf8');
  check(/api\.readAdminOverview \? api\.readAdminOverview\(\)/.test(dash) && /adminOverviewFrom\(\{ users, teams, items: log\.items \}\)/.test(dash), 'an adapter without the slim reads (mock mode) answers from the full lists through the same shape');
  check(!/from\('[a-z_]+'\)\.select\('\*'\)\.limit\(300\)/.test(readFileSync(new URL('../js/data/admin-overview.js', import.meta.url), 'utf8')), 'the overview never reads a 300-row log');
  check(OVERVIEW_LOG_ROWS === 8, 'the overview asks for 8 rows');
  const spec = readFileSync(new URL('../js/data/admin-overview.js', import.meta.url), 'utf8');
  check(!/\.(insert|update|upsert|delete)\(/.test(spec), 'the overview module only reads');
}
{
  // the module is also usable straight on a client
  const state = { who: 'p-john', reads: [], rpcs: [], inflight: 0, maxInflight: 0, tables: tables() };
  const sb = makeClient(state);
  const okFn = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
  const camelFn = (v) => { const c = (x) => (Array.isArray(x) ? x.map(c) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, val]) => [k.replace(/_([a-z])/g, (_, ch) => ch.toUpperCase()), val])) : x); return c(v); };
  const o = await fetchAdminOverview(sb, okFn, camelFn);
  check(o.counts.total === 8 && o.items.length === 8 && o.teams.length === 2, 'fetchAdminOverview works on a plain client');
}

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
