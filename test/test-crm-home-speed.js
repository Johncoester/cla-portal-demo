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
console.log(fail ? fail + ' failed' : 'crm home speed passed');
if (fail) process.exit(1);
