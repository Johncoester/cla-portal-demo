/* CRM Home should not read every lead, and a note save should not wait on staff names. */
import { crmSupabase } from '../js/data/supabase-crm.js';

let fail = 0;
const check = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };
const HOP = 120;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client() {
  const calls = [];
  const hop = async (name) => { calls.push(name); await sleep(HOP); };
  const from = (table) => {
    const filters = [];
    let limited = 0;
    const run = async () => {
      await hop(table + (limited ? ':page' : ''));
      if (table === 'crm_leads') return { data: [{ id: 'l1', first_name: 'Ada', last_name: 'Lead', company: 'Harbor', email: 'ada@example.test', source: 'Web', created_at: new Date().toISOString(), archived_at: null, owner_id: 'u1' }], error: null };
      if (table === 'crm_opportunities') return { data: [{ stage: 'Open', est_volume: 10, archived_at: null }], error: null };
      if (table === 'crm_activities') return { data: [{ id: 'n1', kind: 'note', entity: 'deal', entity_id: 'd1', subject: 'Hi', body: '', status: 'done', created_by: 'u1', owner_id: 'u1', participants: [] }], error: null };
      return { data: [], error: null };
    };
    const api = {
      select() { return api; }, eq() { return api; }, gte() { return api; }, is() { return api; }, in() { return api; },
      order() { return api; }, limit(n) { limited = n; return api; }, range(a, b) { limited = b - a + 1; return api; },
      insert() { return api; },
      single() { return run().then((r) => ({ data: Array.isArray(r.data) ? r.data[0] : r.data, error: r.error })); },
      then(res, rej) { return run().then(res, rej); },
    };
    return api;
  };
  const sb = { from, rpc: async (name) => { await hop('rpc:' + name); return { data: [{ id: 'u1', name: 'Ada Admin', role: 'Super admin' }], error: null }; } };
  const ok = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
  const camel = (o) => (Array.isArray(o) ? o.map(camel) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), camel(v)])) : o);
  const api = crmSupabase({ sb, ok, camel, me: async () => ({ id: 'u1', name: 'Ada Admin', role: 'Super admin', isAdmin: true }), flags: { crm: true } });
  return { api, calls };
}

const one = client();
const t0 = Date.now();
const [leads, stages, tasks] = await Promise.all([
  one.api.listCrmHomeLeads(),
  one.api.listCrmHomeStages(),
  one.api.listCrmTasks({ ownerId: 'u1', limit: 50, offset: 0 }),
]);
const homeMs = Date.now() - t0;
check(leads.length === 1 && leads[0].name === 'Ada Lead', 'today reads a lead without loading every lead');
check(stages.length === 1 && stages[0].estVolume === 10, 'stage amounts are a narrow read');
check(one.calls.filter((c) => c.startsWith('crm_leads')).length === 1 && one.calls.filter((c) => c.startsWith('crm_opportunities')).length === 1, 'home leads and stages are one read each');
check(!one.calls.some((c) => c.startsWith('crm_activities') && !c.endsWith(':page')), 'the home task page is a limited read');
check(homeMs < 350, 'the three home reads overlap (' + homeMs + ' ms)');

const save = client();
const t1 = Date.now();
const note = await save.api.addCrmNote('deal', 'd1', 'Called the lender');
const noteMs = Date.now() - t1;
check(note.subject === 'Hi' && note.createdByName === 'Ada Admin', 'a note save names the signed-in person without waiting for the staff list');
check(noteMs < 350, 'a note save is one hop when staff names are cold (' + noteMs + ' ms)');

console.log('home-ms', homeMs, 'note-ms', noteMs, 'hop-ms', HOP);

const { parseHTML } = await import('/tmp/domtest/node_modules/linkedom/worker.js');
const { window, document } = parseHTML('<!doctype html><html><body><div id="app"></div></body></html>');
globalThis.window = window; globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement; globalThis.Node = window.Node;
const selectValue = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value');
Object.defineProperty(window.HTMLSelectElement.prototype, 'value', { configurable: true, get() { return selectValue.get.call(this); },
  set(v) { const want = String(v); [...this.options].forEach((o) => { if (o.getAttribute('value') === want || o.value === want) o.setAttribute('selected', ''); else o.removeAttribute('selected'); }); } });
globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.sessionStorage = globalThis.localStorage;
const stored = [];
for (let i = 0; i < 55; i += 1) stored.push({ id: 'c' + String(i).padStart(3, '0'), kind: 'task', owner_id: 'u1', status: 'Completed', due_date: '2020-01-02', subject: 'Old ' + i, entity: 'lead', entity_id: 'l1', reminder: false, participants: [] });
for (let i = 0; i < 5; i += 1) stored.push({ id: 'o' + i, kind: 'task', owner_id: 'u1', status: 'Not Started', due_date: '2026-12-0' + (i + 1), subject: 'Open ' + i, entity: 'lead', entity_id: 'l1', reminder: i === 0, reminder_at: '2020-01-01T00:00:00Z', participants: [] });
function pageClient() {
  const from = () => {
    const pred = [];
    const orders = [];
    let win = null;
    const api = {
      select() { return api; },
      eq(k, v) { pred.push((r) => r[k] === v); return api; },
      neq(k, v) { pred.push((r) => r[k] !== v); return api; },
      in() { return api; },
      order(k, opts) { orders.push([k, !(opts && opts.ascending === false)]); return api; },
      range(a, b) { win = [a, b]; return api; },
      gte() { return api; }, is() { return api; }, limit() { return api; },
      then(res, rej) {
        let rows = stored.filter((r) => pred.every((f) => f(r)));
        rows.sort((a, b) => {
          for (const [k, asc] of orders) {
            const c = String(a[k] == null ? '' : a[k]).localeCompare(String(b[k] == null ? '' : b[k]));
            if (c) return asc ? c : -c;
          }
          return 0;
        });
        if (win) rows = rows.slice(win[0], win[1] + 1);
        return Promise.resolve({ data: rows, error: null }).then(res, rej);
      },
    };
    return api;
  };
  const sb = { from, rpc: async () => ({ data: [{ id: 'u1', name: 'Ada Admin', role: 'Super admin' }], error: null }) };
  const okFn = (r) => r.data;
  const camel = (o) => (Array.isArray(o) ? o.map(camel) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), camel(v)])) : o);
  return crmSupabase({ sb, ok: okFn, camel, me: async () => ({ id: 'u1', name: 'Ada Admin', isAdmin: true }), flags: { crm: true } });
}
const paged = pageClient();
const first = await paged.listCrmTasks({ ownerId: 'u1', limit: 50, offset: 0 });
check(first.filter((t) => t.status !== 'Completed').length === 5 && first.slice(0, 5).every((t) => t.status !== 'Completed'), 'the first page leads with the open tasks');
check(first.some((t) => t.reminderDue), 'an open reminder is on the first page');
check(first.length === 50 && first.more === true, 'the first page is 50 rows and offers another page');
const ids = new Set(first.map((t) => t.id));
const second = await paged.listCrmTasks({ ownerId: 'u1', limit: 50, offset: 50 });
check(second.length === 10 && second.every((t) => !ids.has(t.id)) && second.every((t) => t.status === 'Completed'), 'the next page is the remaining completed tasks, with no repeats');
const { homePage } = await import('../js/pages/crm-home.js');
const { toText } = await import('../js/ui.js');
const me = { id: 'u1', name: 'Ada Admin', isAdmin: true, canEdit: true };
const view = await homePage({
  api: { listCrmTasks: (opts) => paged.listCrmTasks(opts), listCrmLeads: async () => [], listCrmOpportunities: async () => [], listCrmCallReminders: async () => [] },
  me, params: {}, cfg: null, refresh() {}, assignees: [],
});
const host = document.getElementById('app');
host.innerHTML = toText(view.body);
view.mount(host);
const shown = [...host.querySelectorAll('#home-tasks tbody tr[data-task]')].map((tr) => tr.getAttribute('data-task'));
check(shown.length === 5 && shown.every((id) => id.startsWith('o')), 'My Open Tasks shows the five open tasks, not the old completed ones');
check(!!host.querySelector('[data-reminders]'), 'the reminder banner is on the first screen');

function taskRows(openN, closedN) {
  const rows = [];
  for (let i = 0; i < openN; i += 1) rows.push({ id: 'o' + String(i).padStart(4, '0'), kind: 'task', owner_id: 'u1', status: 'Not Started', due_date: '2026-06-01', subject: 'Open ' + i, entity: '', entity_id: '', participants: [] });
  for (let i = 0; i < closedN; i += 1) rows.push({ id: 'c' + String(i).padStart(4, '0'), kind: 'task', owner_id: 'u1', status: 'Completed', due_date: '2020-01-01', subject: 'Done ' + i, entity: '', entity_id: '', participants: [] });
  return rows;
}
function pagingApi(rows, hop) {
  const spans = [];
  const from = () => {
    const pred = [];
    const orders = [];
    let win = null;
    let status = '';
    const api = {
      select() { return api; },
      eq(k, v) { if (k === 'status') status = 'eq:' + v; pred.push((r) => r[k] === v); return api; },
      neq(k, v) { if (k === 'status') status = 'neq:' + v; pred.push((r) => r[k] !== v); return api; },
      in() { return api; },
      order(k, opts) { orders.push([k, !(opts && opts.ascending === false)]); return api; },
      range(a, b) { win = [a, b]; return api; },
      gte() { return api; }, is() { return api; }, limit() { return api; },
      then(res, rej) {
        const start = Date.now();
        const predNow = pred.slice();
        const ordersNow = orders.slice();
        const winNow = win;
        const statusNow = status;
        const run = () => {
          let out = rows.filter((r) => predNow.every((f) => f(r)));
          out.sort((a, b) => {
            for (const [k, asc] of ordersNow) {
              const cmp = String(a[k] == null ? '' : a[k]).localeCompare(String(b[k] == null ? '' : b[k]));
              if (cmp) return asc ? cmp : -cmp;
            }
            return 0;
          });
          if (winNow) out = out.slice(winNow[0], winNow[1] + 1);
          spans.push({ status: statusNow, start, end: Date.now() });
          return { data: out, error: null };
        };
        const pending = hop ? sleep(hop).then(run) : Promise.resolve(run());
        return pending.then(res, rej);
      },
    };
    return api;
  };
  const sb = { from, rpc: async () => ({ data: [{ id: 'u1', name: 'Ada Admin', role: 'Super admin' }], error: null }) };
  const camel = (o) => (Array.isArray(o) ? o.map(camel) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), camel(v)])) : o);
  const api = crmSupabase({ sb, ok: (r) => r.data, camel, me: async () => ({ id: 'u1', name: 'Ada Admin', isAdmin: true }), flags: { crm: true } });
  return { api, spans };
}
async function walkTasks(api, openN, closedN) {
  const expect = taskRows(openN, closedN).map((r) => r.id);
  const got = [];
  const seen = new Set();
  let offset = 0;
  let firstMore = null;
  for (let guard = 0; guard < 20; guard += 1) {
    const page = await api.listCrmTasks({ ownerId: 'u1', limit: 50, offset });
    if (firstMore == null) firstMore = page.more === true;
    if (page.length > 50) return { ok: false, why: 'a page is longer than 50' };
    for (const t of page) {
      if (seen.has(t.id)) return { ok: false, why: 'repeat ' + t.id };
      seen.add(t.id);
      got.push(t.id);
    }
    if (!page.more) {
      const same = got.length === expect.length && got.every((id, i) => id === expect[i]);
      return { ok: same, why: same ? '' : 'got ' + got.length + ' want ' + expect.length, firstMore, got };
    }
    if (!page.length) return { ok: false, why: 'Show more with an empty page' };
    offset += page.length;
  }
  return { ok: false, why: 'the pages did not finish' };
}
const sweepRows = [];
const sweep = pagingApi(sweepRows, 0);
let sweepLost = 0;
let sweepFirst = '';
for (let openN = 0; openN <= 129; openN += 1) {
  for (let closedN = 0; closedN <= 129; closedN += 1) {
    sweepRows.length = 0;
    taskRows(openN, closedN).forEach((r) => sweepRows.push(r));
    const walked = await walkTasks(sweep.api, openN, closedN);
    if (!walked.ok) {
      sweepLost += 1;
      if (!sweepFirst) sweepFirst = openN + ' open / ' + closedN + ' completed: ' + walked.why;
    }
  }
}
check(sweepLost === 0, 'pages from 0 to 129 open tasks and 0 to 129 completed tasks keep every row (' + (sweepFirst || (130 * 130) + ' cases') + ')');
async function oneCase(openN, closedN) {
  sweepRows.length = 0;
  taskRows(openN, closedN).forEach((r) => sweepRows.push(r));
  return walkTasks(sweep.api, openN, closedN);
}
const exact50 = await oneCase(50, 3);
check(exact50.ok && exact50.firstMore === true && exact50.got.slice(0, 50).every((id) => id.startsWith('o')) && exact50.got.slice(50).join(',') === 'c0000,c0001,c0002', '50 open tasks and 3 completed tasks offer Show more, then the completed tasks');
const page2 = await oneCase(100, 4);
check(page2.ok && page2.got.filter((id) => id.startsWith('o')).length === 100 && page2.got.slice(100).join(',') === 'c0000,c0001,c0002,c0003', '100 open tasks still reach the completed tasks on a later page');
const around = await oneCase(49, 51);
check(around.ok && around.got.filter((id) => id.startsWith('o')).length === 49 && around.got.filter((id) => id.startsWith('c')).length === 51, '49 open tasks and 51 completed tasks are all shown');
const justOver = await oneCase(51, 49);
check(justOver.ok && justOver.got.length === 100, '51 open tasks and 49 completed tasks are all shown');
sweepRows.length = 0;
taskRows(50, 1).forEach((r) => sweepRows.push(r));
const filled = await homePage({
  api: { listCrmTasks: (opts) => sweep.api.listCrmTasks(opts), listCrmLeads: async () => [], listCrmOpportunities: async () => [], listCrmCallReminders: async () => [] },
  me, params: {}, cfg: null, refresh() {}, assignees: [],
});
host.innerHTML = toText(filled.body);
filled.mount(host);
const moreBox = host.querySelector('[data-home-more]');
check(!!moreBox && !moreBox.hasAttribute('hidden'), 'Show more stays on Home when 50 open tasks fill the page and a completed task remains');

const parallelRows = taskRows(50, 3);
const parallel = pagingApi(parallelRows, HOP);
parallel.spans.length = 0;
const parallelStart = Date.now();
const parallelPage = await parallel.api.listCrmTasks({ ownerId: 'u1', limit: 50, offset: 0 });
const parallelMs = Date.now() - parallelStart;
const openSpan = parallel.spans.find((s) => s.status === 'neq:Completed');
const closedSpan = parallel.spans.find((s) => s.status === 'eq:Completed');
check(parallelPage.length === 50 && parallelPage.more === true && parallelPage.every((t) => t.status !== 'Completed'), 'the parallel read still leads with 50 open tasks and offers Show more');
check(!!openSpan && !!closedSpan && closedSpan.start < openSpan.end && openSpan.start < closedSpan.end, 'the open-task read and the completed-task read run at the same time');
check(parallel.spans.filter((s) => s.status === 'eq:Completed').length === 1, 'a full page of open tasks asks for the completed list once');
check(parallelMs < HOP * 1.6, 'the two task reads finish in one hop (' + parallelMs + ' ms)');
const parallelRest = await walkTasks(parallel.api, 50, 3);
check(parallelRest.ok, 'the parallel read still returns the completed tasks on the next page');
console.log(fail ? fail + ' failed' : 'crm home speed passed');
if (fail) process.exit(1);
