/* The Tasks tab pages every visible task, and a note save does not wait on a cold sign-in check. */
import { crmSupabase } from '../js/data/supabase-crm.js';

let fail = 0;
const check = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };

function harness(rows, me) {
  const rpc = async (name, args) => {
    if (name !== 'crm_follow_ups') return [];
    const status = args.p_status || 'open';
    let list = rows.filter((r) => r.kind === 'task' && (status === 'all' || (status === 'open' ? r.status !== 'Completed' : r.status === 'Completed')));
    list.sort((a, b) => (b.overdue - a.overdue) || String(a.due_date || '').localeCompare(String(b.due_date || '')) || String(a.id).localeCompare(String(b.id)));
    const cursor = args.p_cursor;
    if (cursor && cursor.id) {
      const at = list.findIndex((r) => r.id === cursor.id);
      list = at >= 0 ? list.slice(at + 1) : list;
    } else if (args.p_offset) list = list.slice(args.p_offset);
    const lim = args.p_limit > 0 ? args.p_limit : list.length;
    return list.slice(0, lim);
  };
  const sb = { rpc: async (name, args) => ({ data: await rpc(name, args || {}), error: null }), from() { return {}; } };
  const ok = (r) => r.data;
  const camel = (o) => (Array.isArray(o) ? o.map(camel) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), camel(v)])) : o);
  return crmSupabase({ sb, ok, camel, me, flags: { crm: true } });
}

const stored = [];
for (let i = 0; i < 129; i += 1) {
  stored.push({ id: 't' + String(i).padStart(4, '0'), kind: 'task', status: i < 50 ? 'Not Started' : 'Completed', overdue: i < 50, due_date: '2026-06-' + String((i % 28) + 1).padStart(2, '0'), subject: 'Task ' + i, entity: 'lead', entity_id: 'l1', owner_id: 'u1' });
}
const api = harness(stored, async () => ({ id: 'u1', name: 'Ada Admin', role: 'Super admin', isAdmin: true }));
async function walk(status) {
  const expect = stored.filter((r) => status === 'all' || (status === 'open' ? r.status !== 'Completed' : r.status === 'Completed'))
    .sort((a, b) => (b.overdue - a.overdue) || String(a.due_date).localeCompare(String(b.due_date)) || String(a.id).localeCompare(String(b.id)))
    .map((r) => r.id);
  const got = [];
  const seen = new Set();
  let cursor = null;
  for (let guard = 0; guard < 20; guard += 1) {
    const page = await api.listCrmFollowUps({ ownerId: 'all', status, limit: 50, cursor });
    if (page.length > 50) return { ok: false, why: 'page longer than 50' };
    for (const row of page) {
      if (seen.has(row.id)) return { ok: false, why: 'repeat ' + row.id };
      seen.add(row.id);
      got.push(row.id);
    }
    if (!page.more) {
      const same = got.length === expect.length && got.every((id, i) => id === expect[i]);
      return { ok: same, why: same ? '' : 'got ' + got.length + ' want ' + expect.length, firstMore: guard === 0 ? page.more === true : null };
    }
    if (!page.length) return { ok: false, why: 'empty Show more' };
    const last = page[page.length - 1];
    cursor = { id: last.id, overdue: last.overdue, dueDate: last.dueDate };
  }
  return { ok: false, why: 'did not finish' };
}
const all = await walk('all');
check(all.ok, 'all tasks page through every row (' + (all.why || '129 rows') + ')');
const exact = await harness(stored.slice(0, 50), async () => ({ id: 'u1', name: 'Ada Admin', isAdmin: true })).listCrmFollowUps({ ownerId: 'all', status: 'all', limit: 50 });
check(exact.length === 50 && exact.more !== true, 'exactly 50 tasks does not offer an empty next page');
const oneMore = await harness(stored.slice(0, 51), async () => ({ id: 'u1', name: 'Ada Admin', isAdmin: true })).listCrmFollowUps({ ownerId: 'all', status: 'all', limit: 50 });
check(oneMore.length === 50 && oneMore.more === true, '51 tasks offers Show more');

const insert = {
  select() { return insert; }, eq() { return insert; },
  insert() { return insert; },
  single() { return Promise.resolve({ data: { id: 'n1', kind: 'note', entity: 'deal', entity_id: 'd1', subject: 'Hi', body: '', status: 'done', created_by: 'u1', owner_id: 'u1', participants: [] }, error: null }); },
};
const camel = (o) => (Array.isArray(o) ? o.map(camel) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), camel(v)])) : o);
let sent = null;
const spy = crmSupabase({
  sb: { rpc: async (_name, args) => { sent = args; return { data: [], error: null }; }, from() { return {}; } },
  ok: (r) => r.data,
  camel,
  me: async () => ({ id: 'u1', name: 'Ada Admin', role: 'Admin', isAdmin: true }),
  flags: { crm: true },
});
await spy.listCrmFollowUps({ ownerId: 'all', status: 'open', limit: 50, cursor: { id: 't-blank', overdue: null, dueDate: null } });
check(sent && sent.p_cursor && sent.p_cursor.overdue === false && sent.p_cursor.due === null && sent.p_cursor.id === 't-blank', 'a task with no due date is not overdue in the next cursor');
const saveApi = crmSupabase({
  sb: { from() { return insert; }, rpc: async () => ({ data: [], error: null }) },
  ok: (r) => { if (r.error) throw new Error(r.error.message); return r.data; },
  camel,
  me: () => new Promise((r) => setTimeout(() => r({ id: 'u1', name: 'Ada Admin', role: 'Super admin', isAdmin: true }), 800)),
  flags: { crm: true },
});
const t0 = Date.now();
const note = await saveApi.addCrmNote('deal', 'd1', 'Called the lender');
const noteMs = Date.now() - t0;
check(note && note.subject === 'Hi', 'a note save still returns the saved row');
check(noteMs < 400, 'a note save does not wait on a cold sign-in check (' + noteMs + ' ms)');
console.log(fail ? fail + ' failed' : 'crm all tasks paging passed');
if (fail) process.exit(1);
