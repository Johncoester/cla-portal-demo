/* MF-163 (Matt Landsberg, email Dec 14 2026 3:58 PM ET, Gmail 1a27659a51e4f60c; confirmed Dec 14 5:10 PM ET, Gmail 1a2769b722dc05be:
 * "all CLA users assigned to the file and messages or emails"). Mock parity and migration text. The SQL behavior is checked on a disposable
 * Postgres by test/test-mf-163-sales-see-file-messages-sql.sh. Fake data only. */
import { readFileSync } from 'node:fs';
let n = 0;
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exit(1); } n++; };
const src = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const mock = src('js/data/mock-adapter.js');
ok(/\(u\.role === 'Sales Person' \|\| u\.role === 'Sales Team'\) && \(load\(\)\.dealSalesPeople \|\| \[\]\)\.some\(\(s\) => s\.dealId === t\.dealId && s\.salesId === u\.id\)/.test(mock), 'mock: an assigned Sales Person / Sales Team sees the file conversations');
const mig = src('supabase/migrations/20261215090000_mf163_sales_see_file_messages.sql');
ok(/CREATE OR REPLACE FUNCTION private\.thread_member\(t uuid\)/.test(mig) && /STABLE SECURITY DEFINER/.test(mig), 'migration: same function, still security definer');
ok(/or \(g\.role in \('Sales Person', 'Sales Team'\) and exists \(\s*select 1 from public\.deal_sales_people s\s*where s\.deal_id = x\.deal_id and s\.sales_id = g\.uid/.test(mig), 'migration: only sales people assigned to that file');
ok(/private\.reader_can_deal\(x\.deal_id/.test(mig), 'migration: the file check still runs first');
ok(!/grant |create policy|alter table|drop policy/i.test(mig.replace(/^--.*$/gm, '')), 'migration: no grant, policy or table change');
const rb = src('supabase/rollbacks/20261215090000_mf163_sales_see_file_messages.sql');
ok(/CREATE OR REPLACE FUNCTION private\.thread_member\(t uuid\)/.test(rb) && !/deal_sales_people/.test(rb), 'rollback restores the Dec 15 body');
console.log('mf-163 sales see file messages: ' + n + ' checks passed');
