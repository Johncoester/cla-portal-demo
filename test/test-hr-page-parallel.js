/* HR session read no longer blocks the page's data call (Dec 5 2026).
 * Fake client only. No hosted project and no secrets.
 * A cold load, a reload (fresh page, stored session), and an expired held sign-in start the page read
 * while hr_role / hr_employees / hr_my_reports are still in flight, unless the redirect needs those fields.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-hr-page-parallel.js
 *
 * This file fails on main: the page read does not start until the HR answer has settled, so signed-in
 * content waits a full extra round. It passes once the page read overlaps that answer. */
import { spawnSync } from 'node:child_process';

const CASES = ['proc-cold', 'proc-slow', 'proc-fail', 'admin', 'sales', 'client', 'agent', 'hr', 'hr-crm', 'demo'];

if (!process.env.HR_CASE) {
  const hooked = process.execArgv.some((a) => String(a).includes('register-supabase-fake') || String(a).includes('redirect-supabase'));
  if (!hooked) {
    console.log('FAIL this test needs the fake Supabase loader');
    process.exit(1);
  }
  let fail = 0;
  for (const c of CASES) {
    const r = spawnSync(process.execPath, [...process.execArgv, process.argv[1]], {
      env: { ...process.env, HR_CASE: c }, encoding: 'utf8', timeout: 120000,
    });
    process.stdout.write(r.stdout || '');
    process.stderr.write(r.stderr || '');
    if (r.status !== 0) { fail += 1; console.log('FAIL case ' + c + ' exited ' + r.status); }
  }
  if (fail) { console.log(fail + ' case(s) failed'); process.exit(1); }
  console.log('all passed');
  process.exit(0);
}

const CASE = process.env.HR_CASE;
const unhandled = [];
process.on('unhandledRejection', (err) => { unhandled.push((err && err.message) || String(err)); });

const { parseHTML } = await import('/tmp/domtest/node_modules/linkedom/worker.js');
const { window, document } = parseHTML('<!doctype html><html><body><div id="app"></div></body></html>');
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
const local = mem(); const session = mem();
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.localStorage = local; window.sessionStorage = session;
globalThis.window = window; globalThis.document = document;
globalThis.localStorage = local; globalThis.sessionStorage = session;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
globalThis.HTMLInputElement = window.HTMLInputElement;
window.CLA_PORTAL_CONFIG = { mode: 'supabase', url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY' };
window.CLA_WS_DEFAULT = 'everything';
let hash = CASE === 'hr-crm' ? '#/crm' : '#/dashboard';
const location = {
  get hash() { return hash; },
  set hash(v) { hash = String(v); window.dispatchEvent(new window.Event('hashchange')); },
  search: '', pathname: '/', href: 'http://localhost/',
  replace(url) { const s = String(url); location.hash = s.includes('#') ? '#' + s.split('#').slice(1).join('#') : s; },
};
window.location = location; globalThis.location = location;
window.history = { replaceState() {}, pushState() {} }; globalThis.history = window.history;
window.confirm = () => true;
document.visibilityState = 'visible';

const ROUND = 60;
const SLOW = CASE === 'proc-slow' ? 300 : 0;
const PEOPLE = {
  admin: { id: 'p-ada', role: 'Super admin', first: 'Ada', last: 'Admin', admin: true, hrRole: 'super', employee: true },
  sales: { id: 'p-sam', role: 'Sales Person', first: 'Sam', last: 'Sales', admin: false, hrRole: null, employee: false },
  proc: { id: 'p-pat', role: 'Processor', first: 'Pat', last: 'Processor', admin: false, hrRole: 'employee', employee: true },
  client: { id: 'p-bea', role: 'Outside user', first: 'Bea', last: 'Buyer', admin: false, hrRole: null, employee: false, files: ['Client-Buyer'] },
  agent: { id: 'p-amy', role: 'Buyer Agent', first: 'Amy', last: 'Agent', admin: false, hrRole: null, employee: false },
  hr: { id: 'p-hana', role: 'Employee', first: 'Hana', last: 'Employee', admin: false, hrRole: 'employee', employee: true, hrLive: true },
};
const whoKey = CASE.startsWith('proc') ? 'proc' : CASE === 'hr-crm' ? 'hr' : CASE === 'demo' ? 'admin' : CASE;
const persona = PEOPLE[whoKey];
const sales = PEOPLE.sales;

const state = { ms: ROUND, pageStart: 0, hrSettled: 0, hrReads: 0, crm: 0, deals: 0, demoOn: false, failHr: CASE === 'proc-fail' };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const profileOf = (p) => ({
  id: p.id, email: p.first.toLowerCase() + '@example.test', first_name: p.first, last_name: p.last, phone: '',
  role: p.role, status: 'active', is_admin: p.admin, is_demo: false,
});
const employeeOf = (p) => ({
  id: 'hre-' + p.id, employee_code: 'CLA-001', profile_id: p.id, first_name: p.first, last_name: p.last, email: p.first.toLowerCase() + '@example.test',
  job_title: 'Staff', employment_status: 'active', archived_at: null, department_id: null, designation_id: null, reporting_to: null,
});

function delayFor(kind, name) {
  if (kind === 'rpc' && name === 'hr_role') return ROUND + SLOW;
  return ROUND;
}

function answerQuery(table, q) {
  if (table === 'hr_employees' && q.one) {
    const row = persona.employee ? employeeOf(persona) : null;
    const id = q.filters.find((f) => f[0] === 'id');
    const pid = q.filters.find((f) => f[0] === 'profile_id');
    if (row && ((id && id[1] === row.id) || (pid && pid[1] === row.profile_id) || (!id && !pid))) return { data: row, error: null };
    return { data: null, error: null };
  }
  if (table === 'module_settings' && persona.hrLive) return { data: [{ module: 'hr', live: true, updated_at: '2026-12-01T00:00:00Z', updated_by: 'p-ada' }], error: null };
  if (q.head) return { data: null, count: 0, error: null };
  return { data: [], error: null, count: 0 };
}

function query(table) {
  const q = { filters: [], head: false, one: false };
  const run = async () => {
    const t0 = Date.now();
    if (table === 'deals' && !state.pageStart) state.pageStart = t0;
    if (table === 'deals') state.deals += 1;
    if (String(table).startsWith('crm')) state.crm += 1;
    await wait(delayFor('table', table));
    return answerQuery(table, q);
  };
  const chain = {
    select(_c, opts) { if (opts && opts.head) q.head = true; return chain; },
    eq(c, v) { q.filters.push([c, v]); return chain; },
    neq() { return chain; }, in() { return chain; }, is() { return chain; },
    order() { return chain; }, limit() { return chain; }, range() { return chain; },
    gte() { return chain; }, lt() { return chain; }, ilike() { return chain; }, or() { return chain; },
    update() { return chain; },
    maybeSingle() { q.one = true; return run(); },
    single() { q.one = true; return run(); },
    then(res, rej) { return run().then(res, rej); },
  };
  return chain;
}

globalThis.__fakeSB = {
  auth: {
    onAuthStateChange(fn) { state.authCb = fn; },
    async getSession() {
      await wait(ROUND);
      const id = state.whoId;
      return { data: { session: id ? { access_token: 'TOKEN-' + id, user: { id } } : null } };
    },
    async getUser() {
      await wait(ROUND);
      const id = state.whoId;
      return { data: { user: id ? { id } : null }, error: id ? null : { status: 401, message: 'no session' } };
    },
    async signOut() { state.whoId = ''; return { error: null }; },
  },
  from: query,
  async rpc(name) {
    const t0 = Date.now();
    if (String(name).startsWith('crm')) state.crm += 1;
    await wait(delayFor('rpc', name));
    if (name === 'hr_role' || name === 'hr_my_reports') state.hrReads += 1;
    if (name === 'hr_my_reports') state.hrSettled = Date.now();
    if (name === 'hr_role' && !persona.hrRole) state.hrSettled = Date.now();
    if (name === 'my_profile') {
      if (state.demoOn) return { data: profileOf(sales), error: null };
      return { data: state.whoId ? profileOf(persona) : null, error: null };
    }
    if (name === 'demo_view_status' || name === 'start_demo_view' || name === 'stop_demo_view') {
      if (name === 'start_demo_view') state.demoOn = true;
      if (name === 'stop_demo_view') state.demoOn = false;
      if (!state.demoOn) return { data: { active: false }, error: null };
      return { data: { active: true, actor_id: persona.id, target_id: sales.id, portal_role: 'Sales Person', target_name: 'Sam Sales', expires_at: new Date(Date.now() + 3600000).toISOString() }, error: null };
    }
    if (name === 'hr_role') return { data: persona.hrRole, error: null };
    if (name === 'hr_my_reports') {
      if (state.failHr) return { data: null, error: { message: 'hr down' } };
      return { data: [], error: null };
    }
    if (name === 'my_file_roles_full') {
      const roles = persona.files || [];
      return { data: roles.map((role) => ({ deal_id: 'd1', role, roles: [role], label: role, self_rep: false })), error: null };
    }
    if (name === 'module_access') return { data: persona.hrLive ? 'live' : 'beta', error: null };
    if (name === 'gmail_send_problem') return { data: { not_sending: false, failed: 0 }, error: null };
    return { data: [], error: null };
  },
  channel() { return { on() { return this; }, subscribe() { return this; } }; },
  removeChannel() {},
  functions: { async invoke() { await wait(ROUND); return { data: { allowed: false }, error: null }; } },
};
state.whoId = persona.id;

let fail = 0;
const check = (cond, msg) => { if (cond) console.log('ok', CASE, msg); else { fail += 1; console.log('FAIL', CASE, msg); } };
const text = () => document.body.textContent || '';
async function until(pred, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (pred()) return true;
    await wait(15);
  }
  return false;
}

const bootAt = Date.now();
const app = await import('../js/app.js');
const ready = await until(() => text().includes('Work queue') || text().includes('Admin overview') || text().includes('Team dashboard') || text().includes('Open Orders') || text().includes('My transactions') || text().includes('My profile') || text().includes('Hana') || text().includes('The CRM is for CLA staff only') || text().includes('Not available') || text().includes('Page not found') || text().includes('err-text'));
const readyAt = Date.now();
const gap = state.hrSettled ? readyAt - state.hrSettled : -1;
console.log('TIMING signed-in content ready', JSON.stringify({
  case: CASE, roundMs: ROUND, slowHrExtraMs: SLOW, readyMs: readyAt - bootAt,
  pageStartMs: state.pageStart ? state.pageStart - bootAt : null,
  hrSettledMs: state.hrSettled ? state.hrSettled - bootAt : null,
  contentAfterHrMs: gap, deals: state.deals, crm: state.crm, hrReads: state.hrReads,
}));

function overlapOk() {
  return !!(state.pageStart && state.hrSettled && state.pageStart < state.hrSettled - 15);
}

if (CASE === 'proc-cold' || CASE === 'proc-slow') {
  check(ready && text().includes('Work queue') && text().includes('Pat'), 'processor cold load shows the work queue for Pat');
  check(text().includes('Processor'), 'the shell names the Processor role');
  check(unhandled.length === 0, 'no unhandled rejection (' + unhandled.join('; ') + ')');
}
// At a flat 60 ms the HR reports round finishes with the module check, so the page cannot start any sooner.
// When HR is slower than that check, main waits for it and then reads the page. This branch reads the page during HR.
if (CASE === 'proc-slow') {
  check(overlapOk(), 'a slow HR read does not hold the page (page ' + (state.pageStart - bootAt) + ' ms, HR ' + (state.hrSettled - bootAt) + ' ms)');
  check(gap >= 0 && gap < ROUND, 'signed-in content is ready without a full extra round after the slow HR answer (' + gap + ' ms, round ' + ROUND + ')');
}

if (CASE === 'proc-cold' || CASE === 'proc-slow') {
  state.pageStart = 0; state.hrSettled = 0;
  await app.render();
  await until(() => text().includes('Work queue'));
  check(text().includes('Work queue') && text().includes('Pat'), 'a reload with a held sign-in shows the same work queue');
  check(unhandled.length === 0, 'a held reload does not reject');
  const realNow = Date.now;
  Date.now = () => realNow() + 11 * 60 * 1000;
  const readsBeforeExpiry = state.hrReads;
  state.pageStart = 0; state.hrSettled = 0;
  const again = Date.now();
  await app.render();
  const saw = await until(() => text().includes('Work queue') && state.hrSettled);
  Date.now = realNow;
  check(saw && text().includes('Work queue') && text().includes('Pat'), 'an expired held sign-in still shows the work queue');
  check(state.hrReads > readsBeforeExpiry, 'an expired held sign-in reads HR again');
  if (SLOW) check(state.pageStart && state.hrSettled && state.pageStart < state.hrSettled - 15, 'an expired held sign-in starts the page read before the slow HR answer settles');
  check(unhandled.length === 0, 'no unhandled rejection after reload and expiry');
  console.log('TIMING expired held', JSON.stringify({ pageStartMs: state.pageStart ? state.pageStart - again : null, hrSettledMs: state.hrSettled ? state.hrSettled - again : null }));
}

if (CASE === 'proc-fail') {
  check(ready && text().includes('Work queue') && text().includes('Pat'), 'a failed HR read still shows the work queue');
  check(!text().includes('hr down'), 'the HR failure is not shown as a raw error');
  check(unhandled.length === 0, 'a failed HR read does not reject unhandled (' + unhandled.join('; ') + ')');
}

if (CASE === 'admin') {
  check(ready && text().includes('Admin overview') && text().includes('Ada'), 'admin cold load shows the Admin overview for Ada');
  check(!!document.querySelector('[data-ws-pick="hr"]'), 'the admin shell offers HR once the role answer is in');
  check(text().includes('Super admin'), 'the shell names the Super admin role');
  check(unhandled.length === 0, 'no unhandled rejection');
}

if (CASE === 'sales') {
  check(ready && text().includes('Team dashboard') && text().includes('Sam'), 'salesperson cold load shows the team dashboard for Sam');
  check(text().includes('Sales Person'), 'the shell names the Sales Person role');
  check(unhandled.length === 0, 'no unhandled rejection');
}

if (CASE === 'client') {
  check(ready && text().includes('Open Orders') && text().includes('Bea'), 'client cold load lands on Open Orders for Bea');
  check(!text().includes('Work queue') && !text().includes('Admin overview'), 'a client does not see a staff dashboard');
  check(unhandled.length === 0, 'no unhandled rejection');
}

if (CASE === 'agent') {
  check(ready && text().includes('My transactions') && text().includes('Amy'), 'agent cold load shows My transactions for Amy');
  check(unhandled.length === 0, 'no unhandled rejection');
}

if (CASE === 'hr') {
  check(ready && (text().includes('My profile') || text().includes('Hana')) && hash.startsWith('#/hr'), 'HR-only cold load leaves the dashboard for HR (' + hash + ')');
  check(!text().includes('Work queue') && !text().includes('Admin overview') && !text().includes('Open Orders'), 'an HR-only login does not draw a portal page');
  check(state.deals === 0 && state.crm === 0, 'an HR-only login does not read orders or CRM (' + state.deals + ' deals, ' + state.crm + ' crm)');
  check(unhandled.length === 0, 'no unhandled rejection');
}

if (CASE === 'hr-crm') {
  check(ready && text().includes('The CRM is for CLA staff only'), 'an HR-only login on CRM is refused in their own portal');
  check(!text().includes('My Tasks') && state.crm === 0 && state.deals === 0, 'CRM is not rendered and no CRM or order read is sent (' + state.crm + ' crm, ' + state.deals + ' deals)');
  check(unhandled.length === 0, 'no unhandled rejection');
}

if (CASE === 'demo') {
  check(ready && text().includes('Admin overview'), 'demo switch starts from the admin overview');
  const { getAdapter } = await import('../js/data/adapter.js');
  const api = await getAdapter();
  state.pageStart = 0; state.hrSettled = 0; state.crm = 0;
  await api.startDemoView(sales.id);
  const t0 = Date.now();
  await app.render();
  const saw = await until(() => text().includes('Team dashboard') && text().includes('Viewing as'));
  check(saw && text().includes('Sam') && !text().includes('Admin overview'), 'demo mode shows the salesperson dashboard, not the admin overview');
  check(text().includes('Viewing as'), 'the shell says who is being viewed');
  check(unhandled.length === 0, 'no unhandled rejection');
  console.log('TIMING demo switch signed-in content ready', JSON.stringify({ readyMs: Date.now() - t0, pageStartMs: state.pageStart ? state.pageStart - t0 : null, hrSettledMs: state.hrSettled ? state.hrSettled - t0 : null }));
}

if (!ready) console.log('BODY', text().replace(/\s+/g, ' ').slice(0, 500));
console.log(CASE, fail ? fail + ' failed' : 'passed');
process.exit(fail ? 1 : 0);
