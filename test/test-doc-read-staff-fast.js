/* PORTAL-DOC-READ-FAST-1: the staff fast path on documents_select versus the full document read.
   Throwaway local Postgres only, fake data at TEST volume. No hosted database and no secrets. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const pick = () => {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  const base = '/usr/lib/postgresql';
  const vers = existsSync(base) ? readdirSync(base).filter((v) => existsSync(join(base, v, 'bin/initdb'))).sort((a, b) => Number(a) - Number(b)) : [];
  return vers.length ? join(base, vers[vers.length - 1], 'bin') : '/usr/lib/postgresql/16/bin';
};
const bin = pick();
const data = mkdtempSync(join(tmpdir(), 'cla-doc-fast-'));
const port = '55491';
const superAdmin = '10000000-0000-4000-8000-000000000001';
const buyer = '10000000-0000-4000-8000-00000000000d';
const busyDeal = '20000000-0000-4000-8000-000000000002';
const migration = join(root, 'supabase/migrations/20261204010000_document_read_staff_fast.sql');
const rollback = join(root, 'supabase/rollbacks/20261204010000_document_read_staff_fast.sql');
let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };

function run(args, { allowFail = false, timeout = 240000 } = {}) {
  const p = spawnSync(args[0], args.slice(1), { encoding: 'utf8', timeout });
  if (!allowFail && p.status !== 0) {
    console.error(p.stdout);
    console.error(p.stderr);
    throw new Error(args.slice(0, 2).join(' ') + ' failed');
  }
  return p;
}
const psqlArgs = ['-h', data, '-p', port, '-U', 'postgres', '-d', 'docfast', '-v', 'ON_ERROR_STOP=1', '-X', '-q'];
const psql = (sql, opts = {}) => run([`${bin}/psql`, ...psqlArgs, '-t', '-A', '-c', sql], opts);
const psqlFile = (file, opts = {}) => run([`${bin}/psql`, ...psqlArgs, '-f', file], opts);
const as = (id, body) => psql(`
  begin;
  select set_config('request.jwt.claim.sub', '${id}', true);
  set local role authenticated;
  ${body};
  rollback;
`).stdout.trim().split('\n').filter((line) => line.startsWith('|')).join('\n');
const shot = (id) => as(id, `select '|' || count(*) || ':' || md5(coalesce(string_agg(id::text, ',' order by id), '')) from public.documents
  union all select '|deal ' || count(*) || ':' || md5(coalesce(string_agg(id::text, ',' order by id), '')) from public.documents where deal_id = '${busyDeal}'`);
const span = (id, sql) => {
  const lines = psql(`
    begin;
    select set_config('request.jwt.claim.sub', '${id}', true);
    set local role authenticated;
    select (extract(epoch from clock_timestamp()) * 1000000)::bigint;
    ${sql};
    select (extract(epoch from clock_timestamp()) * 1000000)::bigint;
    rollback;
  `).stdout.trim().split('\n').filter((line) => /^\d{12,}$/.test(line));
  return (Number(lines[lines.length - 1]) - Number(lines[0])) / 1000;
};
const best = (id, sql) => Math.min(span(id, sql), span(id, sql), span(id, sql), span(id, sql), span(id, sql));
const fileRead = `select * from public.documents where deal_id = '${busyDeal}' order by created_at desc`;
const plan = (id) => psql(`
  begin;
  select set_config('request.jwt.claim.sub', '${id}', true);
  set local role authenticated;
  explain (analyze, costs off, timing off, summary off) ${fileRead};
  rollback;
`).stdout;

run([`${bin}/initdb`, '-D', data, '-U', 'postgres', '--auth-local=trust', '--no-instructions']);
const start = spawnSync(`${bin}/pg_ctl`, ['-D', data, '-o', `-p ${port} -k ${data}`, '-w', 'start'], { encoding: 'utf8', timeout: 60000 });
if (start.status !== 0) throw new Error(start.stderr || 'pg_ctl start failed');

try {
  const created = spawnSync(`${bin}/psql`, ['-h', data, '-p', port, '-U', 'postgres', '-d', 'postgres', '-c', 'create database docfast'], { encoding: 'utf8' });
  if (created.status !== 0) throw new Error(created.stderr || 'create database failed');
  psqlFile(join(root, 'test/sql/doc-read-staff-fast/fixture.sql'));
  const src = psql(`select md5(prosrc) from pg_proc where oid = 'private.readable_document_ids()'::regprocedure`).stdout.trim();
  ok(src === 'bca75c77ab9bde3926d8680d6e2ab03f', 'the fixture has the live readable_document_ids body');
  console.log('seed', psql(`select (select count(*) from public.deals) || ' orders, ' || (select count(*) from public.documents) || ' documents, ' || (select count(*) from public.documents where folder_id is not null) || ' in folders'`).stdout.trim());

  const viewers = psql(`select id::text || ' ' || label from public.viewer_case order by label`).stdout.trim().split('\n').filter(Boolean).map((line) => {
    const space = line.indexOf(' ');
    return { id: line.slice(0, space), label: line.slice(space + 1) };
  });
  const before = new Map(viewers.map((v) => [v.label, shot(v.id)]));
  const nonEmpty = [...before.values()].filter((s) => !/^\|0:/.test(s)).length;
  ok(nonEmpty >= 15 && nonEmpty < viewers.length, `the viewers see different sets (${nonEmpty} of ${viewers.length} see some documents)`);
  ok(new Set(before.values()).size >= 8, 'at least 8 different document sets across the viewers');
  const oldMs = best(superAdmin, fileRead);
  const oldBuyerMs = best(buyer, fileRead);

  psqlFile(migration);
  let mismatches = 0;
  for (const v of viewers) {
    const next = shot(v.id);
    if (next !== before.get(v.label)) { mismatches += 1; console.log('MISMATCH', v.label, before.get(v.label), '=>', next); }
  }
  ok(mismatches === 0, `every viewer reads the same documents as before (${mismatches}/${viewers.length} differ)`);
  const fast = (id) => psql(`begin; select set_config('request.jwt.claim.sub', '${id}', true); set local role authenticated; select private.document_reader_sees_all()::text; rollback;`).stdout.trim().split('\n').filter((l) => l === 'true' || l === 'false').pop();
  const fastFor = viewers.filter((v) => fast(v.id) === 'true').map((v) => v.label).sort();
  ok(JSON.stringify(fastFor) === JSON.stringify(['Admin with is_admin', 'Processor', 'Processor with is_admin', 'Sales Team', 'Sales Team demo', 'Super admin', 'Super admin viewing as Processor',
    'Super admin with a stopped View-as of Client-Buyer', 'Super admin with an expired View-as of Client-Buyer', 'Transaction Coordinator'].sort()),
  'the fast path is on only for active admins (is_admin), Processors, Sales Team and Transaction Coordinators, as the View-as person while View-as is on: ' + fastFor.join(', '));
  ok(fast(buyer) === 'false' && fast('10000000-0000-4000-8000-000000000013') === 'false', 'a client, and a Super admin viewing as that client, still take the full read');
  const newMs = best(superAdmin, fileRead);
  const newBuyerMs = best(buyer, fileRead);
  console.log(`timing: Super admin file documents ${oldMs.toFixed(1)} ms before, ${newMs.toFixed(1)} ms after; Client-Buyer ${oldBuyerMs.toFixed(1)} ms before, ${newBuyerMs.toFixed(1)} ms after`);
  ok(newMs < 15 && newMs * 4 < oldMs, `a Super admin's file documents read is under 15 ms and at least 4x faster (${oldMs.toFixed(1)} -> ${newMs.toFixed(1)} ms)`);
  ok(newBuyerMs < oldBuyerMs * 1.5 + 5, `a client's read is not slower (${oldBuyerMs.toFixed(1)} -> ${newBuyerMs.toFixed(1)} ms)`);
  const pa = plan(superAdmin);
  ok(/never executed/.test(pa), 'for a Super admin the full document read is never run');
  const pb = plan(buyer);
  ok(/ProjectSet \(actual rows=[1-9]/.test(pb), 'for a client the full document read still runs');
  const grants = psql(`select has_function_privilege('authenticated', 'private.document_reader_sees_all()', 'execute')::text || ',' || has_function_privilege('anon', 'private.document_reader_sees_all()', 'execute')::text`).stdout.trim();
  ok(grants === 'true,false', 'authenticated can run the fast path check and anon cannot');
  const definer = psql(`select prosecdef::text || ',' || provolatile::text from pg_proc where oid = 'private.document_reader_sees_all()'::regprocedure`).stdout.trim();
  ok(definer === 'true,s', 'the check is stable and security definer, like readable_document_ids');

  const again = psqlFile(migration, { allowFail: true });
  ok(again.status !== 0 && /drift:/.test(again.stderr), 'a second apply refuses (drift check)');

  psqlFile(rollback);
  let rolled = 0;
  for (const v of viewers) if (shot(v.id) !== before.get(v.label)) rolled += 1;
  ok(rolled === 0, `rollback restores every viewer (${rolled}/${viewers.length} differ)`);
  const gone = psql(`select coalesce(to_regprocedure('private.document_reader_sees_all()')::text, 'gone')`).stdout.trim();
  ok(gone === 'gone', 'rollback drops the fast path check');
  const twice = psqlFile(rollback, { allowFail: true });
  ok(twice.status !== 0 && /rollback refused/.test(twice.stderr), 'a second rollback refuses');
  psqlFile(migration);
  ok(shot(superAdmin) === before.get('Super admin'), 'the migration applies again after a rollback');
} finally {
  spawnSync(`${bin}/pg_ctl`, ['-D', data, '-m', 'fast', '-w', 'stop'], { encoding: 'utf8' });
  rmSync(data, { recursive: true, force: true });
}
if (fail) {
  console.log(fail + ' failed');
  process.exit(1);
}
console.log('document read staff fast path passed');
