/* Reload speed (Dec 3 2026, PORTAL-RELOAD-SPEED-1): a reload (F5) of a file page sends fewer reads and fewer rounds of reads.
 * Fake clients only. No hosted project and no secrets.
 * Run: node tools/run-tests.mjs test/test-reload-speed.js */
import { readFileSync } from 'node:fs';
import { gmailSupabase } from '../js/data/supabase-gmail.js';
import { roleAccessSupabase } from '../js/data/supabase-role-access.js';

let fail = 0;
const check = (cond, msg) => { if (cond) console.log('ok', msg); else { fail += 1; console.log('FAIL', msg); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

// ---- the Gmail list and the Email unread count share one list_deal_emails call while it is in flight ----
function gmailClient(state) {
  return {
    auth: { async getUser() { return { data: { user: { id: state.who } } }; } },
    async rpc(name, args) {
      const listed = state.emails; const err = state.listError;
      state.calls.push(name + ':' + (args && args.p_deal) + ':' + state.who);
      await tick(10);
      if (name === 'list_deal_emails') return err ? { data: null, error: { message: err } } : { data: listed, error: null };
      return { data: [], error: null };
    },
    from(table) {
      state.calls.push('table:' + table);
      const q = { select() { return q; }, eq() { return q; }, in() { return q; }, order() { return q; }, limit() { return q; },
        then(res, rej) { return Promise.resolve({ data: [], error: null }).then(res, rej); } };
      return q;
    },
  };
}
const camel = (x) => x; const ok = (r) => { if (r.error) throw r.error; return r.data; };
{
  const state = { who: 'A', calls: [], emails: [{ id: 'm1', deal_id: 'f1', direction: 'in', sent_at: '2026-12-01' }] };
  const g = gmailSupabase({ sb: gmailClient(state), ok, camel, confirmedId: () => state.who });
  const [list] = await Promise.all([g.listDealEmails('f1'), g.fileEmailUnreadCount('f1')]);
  const n = state.calls.filter((c) => c.startsWith('list_deal_emails')).length;
  check(n === 1 && list.length === 1, 'the file Gmail list and the Email count share one list_deal_emails call (' + n + ')');
  await g.listDealEmails('f1');
  check(state.calls.filter((c) => c.startsWith('list_deal_emails')).length === 2, 'nothing is kept once it answered: a later list asks again');
  state.who = 'B';
  await Promise.all([g.listDealEmails('f1'), (async () => { await tick(1); state.who = 'B'; return g.listDealEmails('f2'); })()]);
  check(state.calls.filter((c) => c.startsWith('list_deal_emails:f1:B')).length === 1 && state.calls.filter((c) => c.startsWith('list_deal_emails:f2:B')).length === 1, 'another file is its own call');
}
{
  const state = { who: 'A', calls: [], emails: [] };
  let id = 'A';
  const g = gmailSupabase({ sb: gmailClient(state), ok, camel, confirmedId: () => id });
  const p1 = g.listDealEmails('f1'); id = 'B'; state.who = 'B'; const p2 = g.listDealEmails('f1');
  await Promise.all([p1, p2]);
  check(state.calls.filter((c) => c.startsWith('list_deal_emails')).length === 2, 'another person never shares a call that is in flight for someone else');
}
{
  const state = { who: 'A', calls: [], emails: [] };
  const g = gmailSupabase({ sb: gmailClient(state), ok, camel, confirmedId: () => '' });
  await Promise.all([g.listDealEmails('f1'), g.listDealEmails('f1')]);
  check(state.calls.filter((c) => c.startsWith('list_deal_emails')).length === 2, 'with no confirmed person nothing is shared');
}
{
  const state = { who: 'A', calls: [], emails: [] };
  const g = gmailSupabase({ sb: gmailClient(state), ok, camel, confirmedId: () => 'A' });
  const n = await g.fileEmailUnreadCount('f1');
  check(n === 0 && !state.calls.includes('table:deal_emails'), 'an empty list is the answer: the staff table is not read again');
  state.listError = 'function list_deal_emails does not exist';
  await g.fileEmailUnreadCount('f1');
  check(state.calls.includes('table:deal_emails'), 'the staff table is still read when list_deal_emails itself failed');
}


{
  const state = { who: 'A', calls: [], emails: [{ id: 'm1' }] };
  let view = '';
  const g = gmailSupabase({ sb: gmailClient(state), ok, camel, confirmedId: () => 'A', ownerKey: () => 'A' + (view ? '|' + view : '') });
  const p1 = g.listDealEmails('f1');
  view = 'as:demo:Buyer:t';
  const p2 = g.listDealEmails('f1');
  await Promise.all([p1, p2]);
  check(state.calls.filter((c) => c.startsWith('list_deal_emails')).length === 2, 'a View-as or demo change does not reuse the earlier list_deal_emails read');
  view = 'as:demo:Buyer:t';
  state.calls = [];
  await Promise.all([g.listDealEmails('f1'), g.fileEmailUnreadCount('f1')]);
  check(state.calls.filter((c) => c.startsWith('list_deal_emails')).length === 1, 'the same person and View-as still share one in-flight list read');
}
{
  const state = { who: 'A', calls: [], emails: [{ id: 'old' }] };
  let wr = 0;
  const g = gmailSupabase({ sb: gmailClient(state), ok, camel, confirmedId: () => 'A', writeSerial: () => wr });
  const p1 = g.listDealEmails('f1');
  wr = 1;   // a send (or any write) finished while that read was still in flight
  state.emails = [{ id: 'new' }];
  const p2 = g.listDealEmails('f1');
  const [first, second] = await Promise.all([p1, p2]);
  check(state.calls.filter((c) => c.startsWith('list_deal_emails')).length === 2 && first[0].id === 'old' && second[0].id === 'new', 'a write that finishes during an earlier list read does not hand that stale list to the next caller');
  state.calls = [];
  const p3 = g.listDealEmails('f1');
  g.dropDealEmailListFlight();
  const p4 = g.listDealEmails('f1');
  await Promise.all([p3, p4]);
  check(state.calls.filter((c) => c.startsWith('list_deal_emails')).length === 2, 'clearing the in-flight map (sign-out or View-as) starts a new list read');
}
// ---- Role access: one read in flight, reused by the module map ----
{
  const state = { reads: 0 };
  const sb = { from() { const q = { select() { state.reads += 1; return tick(10).then(() => ({ data: [{ role: 'Processor', module: 'crm', allowed: true }], error: null })); } }; return q; } };
  const ra = roleAccessSupabase({ sb, ok, me: async () => ({ id: 'A', role: 'Super admin' }) });
  const [a, b] = await Promise.all([ra.loadRoleAccess(), ra.loadRoleAccess()]);
  check(state.reads === 1 && a === b && a.length === 1, 'two role-access asks at the same time are one read');
  await ra.loadRoleAccess();
  check(state.reads === 1, 'the kept rows are used after it answered (as before)');
  await ra.loadRoleAccess(true);
  check(state.reads === 2, 'a forced read (after a Role access save) still reads again');
}
{
  const state = { reads: 0 };
  const sb = { from() { return { select() { state.reads += 1; return Promise.resolve({ data: [], error: null }); } }; } };
  const ra = roleAccessSupabase({ sb, ok, me: async () => null });
  await ra.loadRoleAccess(); await ra.loadRoleAccess();
  check(state.reads === 2, 'an empty answer (signed out, outside user) is still not kept');
}


{
  const state = { reads: 0, label: 'A' };
  let who = 'A';
  const sb = { from() { const q = { select() { const tag = who; state.reads += 1; return tick(10).then(() => ({ data: [{ role: 'Processor', module: 'crm', allowed: true, updated_by: tag }], error: null })); } }; return q; } };
  const ra = roleAccessSupabase({ sb, ok, me: async () => ({ id: who, role: 'Super admin' }), ownerKey: () => who });
  const p1 = ra.loadRoleAccess();
  who = 'B';   // sign-out then B, while A's read is still in flight
  const p2 = ra.loadRoleAccess();
  const [aRows, bRows] = await Promise.all([p1, p2]);
  check(state.reads === 2, 'sign-out then another person does not reuse the first role-access read');
  check(bRows[0].updatedBy === 'B' && aRows[0].updatedBy === 'A', "the second person gets their own rows, not the first person's");
  const kept = await ra.loadRoleAccess();
  check(state.reads === 2 && kept[0].updatedBy === 'B', "after that, the kept rows are the second person's");
  ra.dropRoleAccessFlight();
  await ra.loadRoleAccess();
  check(state.reads === 3, 'dropping the kept rows (sign-out or View-as) reads again');
}
{
  const state = { reads: 0 };
  let who = 'A';
  const sb = { from() { return { select() { const tag = who; state.reads += 1; return tick(15).then(() => ({ data: [{ role: 'Processor', module: 'crm', allowed: true, updated_by: tag }], error: null })); } }; } };
  const ra = roleAccessSupabase({ sb, ok, me: async () => ({ id: who }), ownerKey: () => who });
  const p1 = ra.loadRoleAccess();
  who = 'B';
  ra.dropRoleAccessFlight();
  const bRows = await ra.loadRoleAccess();
  await p1;
  const kept = await ra.loadRoleAccess();
  check(state.reads === 2 && bRows[0].updatedBy === 'B' && kept[0].updatedBy === 'B', "a late answer for the first person is not kept after a View-as or person change");
}
// ---- source checks for the order changes ----
const app = read('js/app.js');
check(/const extra = await hrP;/.test(app) && !/await Promise\.all\(\[hrP, voiceP\]\)/.test(app), 'the page no longer waits for the voice check before it reads and draws');
check(/const layoutReady = \(person, \.\.\.rest\) => applyHr\(\)\.then\(\(\) => voiceP\)\.then\(\(\) => layout\(/.test(app) && !/await layout\(/.test(app.slice(app.indexOf('const layoutReady'), app.indexOf('const layoutReady') + 20000)), 'the shell still waits for the voice check (and the HR role fields); the page read does not');
check(/if \(voiceCheckedFor === vid\) VOICE_OK/.test(app), 'a late voice answer only counts for the person it was asked for');
const adapter = read('js/data/supabase-adapter.js');
check(/a\.readModuleSettings = function \(\.\.\.args\) \{ a\.loadRoleAccess\(\)/.test(adapter), 'role access starts with the module switches');
check(/roleAccessSupabase\(\{ sb, ok, me, ownerKey: \(\) => ownerOf\(nav\.userId/.test(adapter) && /gmailSupabase\(\{ sb, ok, camel, confirmedId, ownerKey: \(\) => ownerOf\(confirmedId\(\)\), writeSerial: \(\) => writes \}/.test(adapter), 'the Gmail list and role-access share keys include the person, View-as and (for Gmail) the write count');
check(/dropEmailListFlight\(\); dropRoleAccessState\(\)/.test(adapter) && /wrote = \(\) => \{ writes \+= 1; carry\.clear\(\); dropEmailListFlight\(\)/.test(adapter), 'the in-flight Gmail list and role-access rows are dropped on View-as, sign-out and (for Gmail) writes');
check(/await Promise\.all\(\[\s*agsP,/.test(adapter), 'agreements, my acknowledgements and the staff status are read together');
const hr = read('js/data/supabase-hr.js');
check(/const mineP = forId \? mine\(forId\)/.test(hr) && /const e = r \?/.test(hr), 'the HR employee row is read with the role and used only when the role says HR');
const tasks = read('js/pages/dealtasks.js');
check(/feesP = user\.accountRole && isPureClient\(user\) \? null : agentFeesPanel\(ctx, deal\)/.test(tasks), 'agent fees start with the task list (not for a pure client)');
const deal = read('js/pages/deal.js');
check(/autoFillFees/.test(deal) && /after/.test(deal), 'the fee fill-in check runs after the file page is drawn');
const ov = read('js/data/supabase-order-overview.js');
check(/Promise\.all/.test(ov), 'update requests and shared access rows are read with the file check');

if (fail) { console.log(fail + ' failed'); process.exit(1); }
console.log('all passed');
