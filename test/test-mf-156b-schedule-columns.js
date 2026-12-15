/* MF-156b (John, Dec 15 2026, follow-up to MF-156 from Matt Landsberg's email Dec 14 2026 3:58 PM ET, Gmail 1a27659a51e4f60c; confirmed Gmail 1a2769b722dc05be).
 * The database stops sending the other side's scheduling columns to Client-Buyer / Client-Seller logins. This checks the client half:
 * deal reads list only the readable columns and get the scheduling ones from deal_schedule_fields. The SQL half is test-mf-156b-schedule-columns-sql.sh. Fake data only. */
import { readFileSync } from 'node:fs';
import { DEAL_READ_COLS, DEAL_SCHEDULE_COLS, withScheduleFields } from '../js/data/deal-columns.js';

let n = 0;
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exit(1); } n++; };
const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const camel = (o) => Array.isArray(o) ? o.map(camel) : o && typeof o === 'object'
  ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), camel(v)])) : o;

const read = DEAL_READ_COLS.split(',');
const mig = src('supabase/migrations/20261215100000_mf156b_deal_schedule_columns.sql');
ok(DEAL_SCHEDULE_COLS.length === 69 && !read.some((c) => DEAL_SCHEDULE_COLS.includes(c)), 'readable and scheduling columns do not overlap');
ok(DEAL_SCHEDULE_COLS.every((c) => mig.includes("'" + c + "'")), 'every scheduling column is one the migration hides');
ok(['id', 'closing_date', 'status', 'street', 'tc_user_id'].every((c) => read.includes(c)), 'the closing date and the usual columns stay readable');
const fixture = src('test/sql/mf156b-helpers.sql').match(/create table public\.deals \((.*?)\);/s)[1].replace(/numeric\(\d+, ?\d+\)/g, 'numeric').split(',').map((s) => s.trim().split(/\s+/)[0]);
ok(fixture.every((c) => read.includes(c) || DEAL_SCHEDULE_COLS.includes(c)), 'every column of the deals fixture is in one list or the other');

// the function answers: fields merged, camelCase, in place
const calls = [];
const sbOk = { rpc: async (name, args) => { calls.push([name, args.p_deals.length]); return { data: args.p_deals.map((id) => ({ deal_id: id, fields: { sched_buyer_date: '2027-01-12', closing_time: id === 'd1' ? '10:00' : null } })), error: null }; },
  from: () => { throw new Error('no table read expected'); } };
const rows = [{ id: 'd1', street: '1 Fake St' }, { id: 'd2' }];
await withScheduleFields(sbOk, camel, rows);
ok(rows[0].schedBuyerDate === '2027-01-12' && rows[0].closingTime === '10:00' && rows[0].street === '1 Fake St' && calls.length === 1 && calls[0][0] === 'deal_schedule_fields', 'fields merged from deal_schedule_fields');
const one = { id: 'd1' }; await withScheduleFields(sbOk, camel, one);
ok(one.schedBuyerDate === '2027-01-12', 'one row works too');
const own = [{ id: 'd3' }];
await withScheduleFields({ rpc: async () => ({ data: [{ deal_id: 'd3', fields: { sched_buyer_date: '2027-01-12' } }], error: null }) }, camel, own);
ok(own[0].schedBuyerDate && !('schedSellerDate' in own[0]), "a buyer's answer has no seller keys, and none are invented");

// 2500 files: three calls of at most 1000
calls.length = 0;
const many = Array.from({ length: 2500 }, (_, i) => ({ id: 'x' + i }));
await withScheduleFields(sbOk, camel, many);
ok(calls.length === 3 && calls.every(([, len]) => len <= 1000) && many.every((r) => r.schedBuyerDate), 'chunks of 1000');
ok(await withScheduleFields(sbOk, camel, []) && calls.length === 3, 'no rows: no call');

// before the database file is applied: the function is missing, the columns are read from deals as today
let sel = '';
const sbOld = { rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.deal_schedule_fields' } }),
  from: (t) => ({ select: (c) => { sel = t + ':' + c; return { in: async (_k, ids) => ({ data: ids.map((id) => ({ id, sched_seller_date: '2027-01-14' })), error: null }) }; } }) };
const pre = [{ id: 'd1' }]; await withScheduleFields(sbOld, camel, pre);
ok(pre[0].schedSellerDate === '2027-01-14' && sel.startsWith('deals:id,') && DEAL_SCHEDULE_COLS.every((c) => sel.includes(c)), 'function missing: falls back to the deals columns');
// any other error: nothing extra is shown (never falls back to the table, which a buyer can no longer read)
const sbErr = { rpc: async () => ({ data: null, error: { code: '42501', message: 'permission denied' } }), from: () => { throw new Error('must not read the table'); } };
const e1 = [{ id: 'd1' }]; await withScheduleFields(sbErr, camel, e1);
ok(Object.keys(e1[0]).length === 1, 'other errors: no scheduling fields, no table read');

// every hosted deal read lists its columns (select('*') would now be refused for every signed-in user)
const ad = src('js/data/supabase-adapter.js'), tc = src('js/data/supabase-tc.js');
ok(!/from\('deals'\)\.select\('\*'\)/.test(ad + tc) && !/from\('deals'\)\.insert\(row\)\.select\(\)/.test(ad), 'no deals select(*) left');
ok((ad.match(/withScheduleFields\(sb, camel,/g) || []).length === 4, 'file, shell, list and new-order reads add the scheduling fields');
ok(/grant execute on function public\.deal_schedule_fields\(uuid\[\]\) to authenticated/.test(mig) && /revoke all on function public\.deal_schedule_fields\(uuid\[\]\) from public, anon/.test(mig), 'migration: authenticated only');
console.log('mf-156b schedule columns: ' + n + ' checks passed');
