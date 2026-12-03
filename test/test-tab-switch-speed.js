/* Tab speed (Dec 3 2026, PORTAL-TAB-SPEED-1): a tab switch inside a file reuses the file's reads instead of reading them all again.
 * Real adapter, fake client. No hosted project and no secrets.
 * Run: node --import ./test/register-supabase-fake.mjs test/test-tab-switch-speed.js */
import { readFileSync } from 'node:fs';
import { createSupabaseAdapter } from '../js/data/supabase-adapter.js';
import { warmDealTabs, useDealTabLoader } from '../js/pages/deal-tab.js';

let fail = 0;
const check = (cond, msg) => { if (cond) console.log('ok', msg); else { fail += 1; console.log('FAIL', msg); } };

function makeClient(state) {
  const query = (table) => {
    const q = { table, filters: [] };
    const rows = () => (state.tables[table] || []).filter((x) => q.filters.every(([col, val]) => x[col] === val));
    Object.assign(q, {
      select() { return q; }, order() { return q; }, limit() { return q; }, is() { return q; },
      eq(col, val) { q.filters.push([col, val]); return q; },
      async single() { state.reads.push(`${table}:single:${state.who}`); const r = rows()[0]; return { data: r || null, error: r ? null : { message: 'none' } }; },
      async maybeSingle() { state.reads.push(`${table}:maybe:${state.who}`); return { data: rows()[0] || null, error: null }; },
      then(res, rej) { state.reads.push(`${table}:${state.who}`); return Promise.resolve({ data: rows(), error: null }).then(res, rej); },
    });
    return q;
  };
  return {
    auth: { onAuthStateChange(fn) { state.cb = fn; }, async getUser() { return { data: { user: state.who ? { id: state.who } : null } }; }, async signOut() { state.who = ''; return { error: null }; } },
    from: query,
    async rpc(name, args) {
      state.rpcs.push(name);
      if (name === 'my_profile') return { data: { id: state.who, role: state.role || 'Processor', is_demo: false }, error: null };
      if (name === 'demo_view_status') return { data: { active: false }, error: null };
      if (name === 'accounting_access') return state.accessError ? { data: null, error: { message: state.accessError } } : { data: state.access || 'view', error: null };
      if (name === 'gmail_send_problem') return { data: { notSending: false, failed: 0 }, error: null };
      if (name === 'agreement_status') return { data: [], error: null };
      if (name === 'acknowledge_agreement') return { data: 'ack-1', error: null };
      return { data: [], error: null };
    },
    channel() { return { on() { return this; }, subscribe() { return this; } }; }, removeChannel() {},
    functions: {},
  };
}
const deal = (id) => ({ id, file_number: 'F-' + id, street: 'S', city: 'C', state: 'MD', zip: '1', status: 'Open', created_at: '2026-01-01' });

async function setup(extra = {}) {
  const state = { who: 'A', reads: [], rpcs: [], tables: { deals: [deal('f1')], agreements: [{ code: 'wire_fraud', title: 'Wire fraud' }], agreement_acks: [],
    folders: [{ id: 'fo1', scope: 'deal', deal_id: 'f1', name: 'Title' }],
    documents: [{ id: 'd1', deal_id: 'f1', folder_id: 'fo1', name: 'a.pdf', created_at: '2026-01-01' }, { id: 'd2', deal_id: 'f1', folder_id: null, name: 'b.pdf', created_at: '2026-01-02' }] }, ...extra };
  globalThis.__fakeSB = makeClient(state);
  const api = await createSupabaseAdapter({ url: 'https://fake.invalid', anonKey: 'FAKE-NOT-A-KEY', features: { accounting: true } });
  state.cb('INITIAL_SESSION', { user: { id: state.who } });
  const go = async (tab) => { const nav = await api.beginNavigation({ dealId: 'f1', tab }); await nav.hr; await nav.demo; return nav; };
  return { state, api, go };
}
const count = (state, prefix) => state.reads.filter((r) => r.startsWith(prefix)).length;

// ---- reads that were counted as writes no longer drop the file's carried reads ----
{
  const { state, api, go } = await setup();
  await go('overview'); await api.readFileShell('f1'); await new Promise((r) => setTimeout(r, 20));
  const n0 = count(state, 'deals:single'); const w0 = api.writeSerial();
  await api.fileEmailUnreadCount('f1');
  await api.gmailSendProblem();
  check(api.writeSerial() === w0, 'the email badge count and the Gmail banner check are reads (no write counted)');
  await go('tasks'); await api.readFileShell('f1');
  check(count(state, 'deals:single') === n0, 'so the next tab still reuses the file read');
}

// ---- the fee fill-in check counts as a write only when it changed something or failed for another reason ----
{
  const { state, api, go } = await setup({ access: 'view' });
  await go('overview'); await api.readFileShell('f1'); await new Promise((r) => setTimeout(r, 20));
  const n0 = count(state, 'deals:single'); const w0 = api.writeSerial();
  let refused = '';
  try { await api.autoFillFees('f1'); } catch (e) { refused = e.message; }
  check(/read-only/.test(refused), 'a person who can only read the ledger is still refused (' + refused + ')');
  await null; await null;
  check(api.writeSerial() === w0, 'a refused fill-in is not a write: the carried file reads stay');
  await go('documents'); await api.readFileShell('f1');
  check(count(state, 'deals:single') === n0, 'the next tab reuses the file read after a refused fill-in');
  state.accessError = 'network went away';
  try { await api.autoFillFees('f1'); } catch (e) { /* expected */ }
  await null; await null; await null;
  check(api.writeSerial() > w0, 'a fill-in that failed for another reason still counts as a write (reads again, the safe side)');
}

// ---- agreements: one read per person and file, carried across tabs, read again after acknowledging or for another person ----
{
  const { state, api, go } = await setup({ role: 'Outside user' });
  await go('tasks');
  const [a1, a2] = await Promise.all([api.listAgreements('f1'), api.listAgreements('f1')]);
  check(count(state, 'agreements:') === 1 && count(state, 'agreement_acks:') === 1, 'two callers on one page share one agreements read');
  check(a1.needed === true && a1.pending === 1 && a2.pending === 1, 'an outside user still has to acknowledge');
  await go('overview'); await api.listAgreements('f1');
  check(count(state, 'agreements:') === 1, 'the next tab of the same file reuses it');
  await api.acknowledgeAgreement('f1', 'wire_fraud');
  state.tables.agreement_acks.push({ deal_id: 'f1', profile_id: 'A', agreement_code: 'wire_fraud', acknowledged_at: '2026-12-03T10:00:00Z' });
  await go('tasks'); await api.listAgreements('f1');
  check(count(state, 'agreement_acks:') === 2, 'acknowledging reads the agreements again');
  state.who = 'B'; state.cb('SIGNED_IN', { user: { id: 'B' } });
  await go('tasks'); await api.listAgreements('f1');
  check(count(state, 'agreement_acks:B') === 1, 'another person never gets the first person\'s agreements');
}

// ---- folders: the counts come from the same documents read as the Documents list ----
{
  const { state, api, go } = await setup();
  await go('documents');
  const [docs, folders] = await Promise.all([api.listDocuments('f1'), api.listDealFolders('f1')]);
  check(docs.length === 2, 'the documents list is unchanged');
  check(count(state, 'documents:') === 1, 'the folder counts do not read the documents a second time');
  const fo1 = folders.find((f) => f.id === 'fo1'); const unfiled = folders.find((f) => f.virtual);
  check(fo1 && fo1.count === 1 && unfiled && unfiled.count === 1, 'the folder counts are still right (1 in Title, 1 unfiled)');
}

// ---- tab code warm-up: code only, skipped outside a browser and when a test swaps the loader ----
{
  const seen = [];
  const undo = useDealTabLoader((spec) => { seen.push(spec); return Promise.resolve({}); });
  check(warmDealTabs('overview') === false && seen.length === 0, 'no warm-up when the loader is swapped');
  undo();
  check(warmDealTabs('overview') === false, 'no warm-up outside a browser');
  const src = readFileSync('js/pages/deal-tab.js', 'utf8');
  const block = src.slice(src.indexOf('export function warmDealTabs'));
  check(!/api\.|sb\.|fetch\(/.test(block), 'the warm-up only loads code; it reads nothing');
}

// ---- page wiring (source checks) ----
{
  const deal = readFileSync('js/pages/deal.js', 'utf8');
  check(/const chromeWithTab = \(tab\) => tab !== 'inbox' && tab !== 'email';/.test(deal), 'Messages and Email still count after the tab draws (opening a conversation marks it read)');
  check(/autoFillDue\(api, user\.id, deal\.id\)/.test(deal) && /q\.user === userId && q\.deal === dealId && q\.w === api\.writeSerial\(\)/.test(deal), 'the fee check is skipped only for the same person, file and write count');
  const app = readFileSync('js/app.js', 'utf8');
  check(/bellKnown\.who === u\.id/.test(app), 'the last bell count is only reused for the same person');
  check(/known === null \? unreadSrc : known/.test(app), 'the first page for a person still waits for the bell count');
}

console.log(fail ? fail + ' failed' : 'tab switch speed passed');
if (fail) process.exit(1);
