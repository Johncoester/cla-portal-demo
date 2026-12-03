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
console.log(fail ? fail + ' failed' : 'crm home speed passed');
if (fail) process.exit(1);
