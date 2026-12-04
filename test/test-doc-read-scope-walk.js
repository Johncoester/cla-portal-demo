/* DOCS-READABLE-IDS-TIMEOUT: readable_document_ids() scoped to the reader's files, with roles worked out once per file.
   Throwaway local Postgres only, fake data at TEST volume (fixture shared with PORTAL-DOC-READ-FAST-1) plus a 5,000-document file.
   No hosted database and no secrets. The result for every viewer must be exactly the same before and after. */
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
const data = mkdtempSync(join(tmpdir(), 'cla-doc-scope-'));
const port = '55493';
const buyer = '10000000-0000-4000-8000-00000000000d';
const noFile = () => viewers.find((v) => v.label === 'Outside user on no file').id;
const busyDeal = '20000000-0000-4000-8000-000000000002';
const stressDeal = '2f000000-0000-4000-8000-000000000001';
const fastMigration = join(root, 'supabase/migrations/20261204010000_document_read_staff_fast.sql');
const migration = join(root, 'supabase/migrations/20261204201500_document_read_scope_walk.sql');
const rollback = join(root, 'supabase/rollbacks/20261204201500_document_read_scope_walk.sql');
const OLD_MD5 = 'bca75c77ab9bde3926d8680d6e2ab03f';
let fail = 0;
let viewers = [];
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
const psqlArgs = ['-h', data, '-p', port, '-U', 'postgres', '-d', 'docscope', '-v', 'ON_ERROR_STOP=1', '-X', '-q'];
const psql = (sql, opts = {}) => run([`${bin}/psql`, ...psqlArgs, '-t', '-A', '-c', sql], opts);
const psqlFile = (file, opts = {}) => run([`${bin}/psql`, ...psqlArgs, '-f', file], opts);
const as = (id, body) => psql(`
  begin;
  select set_config('request.jwt.claim.sub', '${id}', true);
  set local role authenticated;
  ${body};
  rollback;
`).stdout.trim().split('\n').filter((line) => line.startsWith('|')).join('\n');
// what a viewer reads through the documents rule, and what the function itself returns
const shot = (id) => as(id, `select '|' || count(*) || ':' || md5(coalesce(string_agg(id::text, ',' order by id), '')) from public.documents
  union all select '|deal ' || count(*) || ':' || md5(coalesce(string_agg(id::text, ',' order by id), '')) from public.documents where deal_id = '${busyDeal}'
  union all select '|stress ' || count(*) || ':' || md5(coalesce(string_agg(id::text, ',' order by id), '')) from public.documents where deal_id = '${stressDeal}'
  union all select '|fn ' || count(*) || ':' || md5(coalesce(string_agg(i::text, ',' order by i), '')) from private.readable_document_ids() i`);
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
const fileRead = (deal) => `select * from public.documents where deal_id = '${deal}' order by created_at desc limit 100`;
const reads = (id, sql) => {
  const out = psql(`
    begin;
    select set_config('request.jwt.claim.sub', '${id}', true);
    set local role authenticated;
    explain (analyze, buffers, costs off, timing off, summary off) ${sql};
    rollback;
  `).stdout;
  const m = out.match(/Buffers: shared hit=(\d+)/);
  return m ? Number(m[1]) : NaN;
};

run([`${bin}/initdb`, '-D', data, '-U', 'postgres', '--auth-local=trust', '--no-instructions']);
const start = spawnSync(`${bin}/pg_ctl`, ['-D', data, '-o', `-p ${port} -k ${data}`, '-w', 'start'], { encoding: 'utf8', timeout: 60000 });
if (start.status !== 0) throw new Error(start.stderr || 'pg_ctl start failed');

try {
  const created = spawnSync(`${bin}/psql`, ['-h', data, '-p', port, '-U', 'postgres', '-d', 'postgres', '-c', 'create database docscope'], { encoding: 'utf8' });
  if (created.status !== 0) throw new Error(created.stderr || 'create database failed');
  psqlFile(join(root, 'test/sql/doc-read-staff-fast/fixture.sql'));
  psqlFile(fastMigration);   // TEST already has the staff fast path
  // the indexes TEST has on the two tables this change reads (the shared fixture has none)
  psql('create index idx_participants_contact on public.deal_participants (contact_id); create index deal_sales_people_sales_idx on public.deal_sales_people (sales_id); analyze');
  ok(psql(`select md5(prosrc) from pg_proc where oid = 'private.readable_document_ids()'::regprocedure`).stdout.trim() === OLD_MD5, 'the fixture has the live readable_document_ids body');

  // a 5,000-document file like TEST's bulk-upload file: the buyer and buyer agent are on it, everyone else is not.
  // Mixed visibility, wire documents, uploaders from every kind of person, some shared and some in folders.
  psql(`
    insert into public.deals (id) values ('${stressDeal}');
    insert into public.deal_participants (deal_id, contact_id, role)
      select '${stressDeal}', c.id, case p.id when '${buyer}' then 'Client-Buyer' else 'Buyer Agent' end
        from public.contacts c join public.profiles p on p.id = c.profile_id
       where p.id in ('${buyer}', '10000000-0000-4000-8000-00000000000f');
    insert into public.documents (deal_id, name, visibility, uploaded_by, created_at, doc_type, wire_instructions, shared_with_client, shared_with_seller, title_doc_kind)
      select '${stressDeal}', 'stress ' || g, (array['all', 'buyer', 'seller', 'staff'])[1 + g % 4],
             (select id from public.profiles order by id offset (g % (select count(*) from public.profiles)) limit 1), now() - (g || ' minutes')::interval,
             case when g % 17 = 0 then 'payoff' else '' end, g % 23 = 0, g % 3 = 0, g % 5 = 0,
             case when g % 29 = 0 then 'title_commitment' else null end
        from generate_series(1, 5000) g;
    analyze`);
  console.log('seed', psql(`select (select count(*) from public.deals) || ' orders, ' || (select count(*) from public.documents) || ' documents, ' || (select count(*) from public.documents where deal_id = '${stressDeal}') || ' on the 5,000-document file'`).stdout.trim());

  viewers = psql(`select id::text || ' ' || label from public.viewer_case order by label`).stdout.trim().split('\n').filter(Boolean).map((line) => {
    const space = line.indexOf(' ');
    return { id: line.slice(0, space), label: line.slice(space + 1) };
  });
  const before = new Map(viewers.map((v) => [v.label, shot(v.id)]));
  const nonEmpty = [...before.values()].filter((s) => !/^\|0:/.test(s)).length;
  ok(viewers.length >= 28, `every kind of viewer is covered (${viewers.length})`);
  ok(nonEmpty >= 15 && nonEmpty < viewers.length, `the viewers see different sets (${nonEmpty} of ${viewers.length} see some documents)`);
  ok(new Set(before.values()).size >= 8, 'at least 8 different document sets across the viewers');
  const stressSeen = viewers.filter((v) => !/\|stress 0:/.test(before.get(v.label))).length;
  ok(stressSeen >= 10, `the 5,000-document file is read by staff, the buyer and the buyer agent and others (${stressSeen} viewers see some of it)`);
  const buyerStress = Number((before.get('Client-Buyer').match(/\|stress (\d+):/) || [])[1]);
  ok(buyerStress > 500 && buyerStress < 5000, `the Client-Buyer reads part of the 5,000-document file (${buyerStress})`);

  const noFileId = noFile();
  const cases = [
    ['Client-Buyer reads one file (22 documents)', buyer, fileRead(busyDeal)],
    ['outside user on no file reads one file', noFileId, fileRead(busyDeal)],
    ['outside user on no file reads the 5,000-document file', noFileId, fileRead(stressDeal)],
    ['Client-Buyer reads the 5,000-document file', buyer, fileRead(stressDeal)],
  ];
  const oldMs = cases.map(([, id, sql]) => best(id, sql));
  const oldReads = cases.map(([, id, sql]) => reads(id, sql));

  psqlFile(migration);
  let mismatches = 0;
  for (const v of viewers) {
    const next = shot(v.id);
    if (next !== before.get(v.label)) { mismatches += 1; console.log('MISMATCH', v.label, before.get(v.label), '=>', next); }
  }
  ok(mismatches === 0, `every viewer reads exactly the same documents as before, through the rule and through the function (${mismatches}/${viewers.length} differ)`);

  const newMs = cases.map(([, id, sql]) => best(id, sql));
  const newReads = cases.map(([, id, sql]) => reads(id, sql));
  cases.forEach(([name], i) => console.log(`timing: ${name}: ${oldMs[i].toFixed(1)} ms / ${oldReads[i]} page reads before, ${newMs[i].toFixed(1)} ms / ${newReads[i]} page reads after`));
  ok(newReads[0] * 8 < oldReads[0], `a client reading one file does at least 8x fewer page reads (${oldReads[0]} -> ${newReads[0]})`);
  ok(newReads[1] * 20 < oldReads[1], `an outside user on no file does at least 20x fewer page reads (${oldReads[1]} -> ${newReads[1]})`);
  ok(newReads[2] * 20 < oldReads[2], `an outside user on no file reading the 5,000-document file does at least 20x fewer page reads (${oldReads[2]} -> ${newReads[2]})`);
  ok(newReads[3] * 2 < oldReads[3], `the Client-Buyer on the 5,000-document file does at least 2x fewer page reads (${oldReads[3]} -> ${newReads[3]})`);
  ok(newMs[0] < oldMs[0] && newMs[1] < oldMs[1] && newMs[2] < oldMs[2] && newMs[3] < oldMs[3], 'every timed read is faster');

  const def = psql(`select p.prosecdef::text || ',' || p.provolatile::text || ',' || p.prorows || ',' || p.proconfig::text from pg_proc p where p.oid = 'private.readable_document_ids()'::regprocedure`).stdout.trim();
  ok(def === 'true,s,300,{"search_path=pg_catalog, public, extensions",jit=off}', 'the function is still security definer, stable, rows 300, with its search_path and jit off: ' + def);
  const q = psql(`select pg_get_expr(pol.polqual, pol.polrelid) from pg_policy pol where pol.polrelid = 'public.documents'::regclass and pol.polname = 'documents_select'`).stdout;
  ok(/document_reader_sees_all/.test(q) && /readable_document_ids/.test(q), 'the documents_select policy is unchanged (staff fast path plus the full read)');

  const again = psqlFile(migration, { allowFail: true });
  ok(again.status !== 0 && /drift:/.test(again.stderr), 'a second apply refuses (drift check)');
  // the all-zero key guard
  psql(`insert into public.deals (id) values ('00000000-0000-0000-0000-000000000000')`);
  psqlFile(rollback);   // back to the old body so the guard is what refuses next
  const nil = psqlFile(migration, { allowFail: true });
  ok(nil.status !== 0 && /all-zero id/.test(nil.stderr), 'the migration refuses if a deal has the all-zero id');
  psql(`delete from public.deals where id = '00000000-0000-0000-0000-000000000000'`);
  psqlFile(migration);

  psqlFile(rollback);
  let rolled = 0;
  for (const v of viewers) if (shot(v.id) !== before.get(v.label)) rolled += 1;
  ok(rolled === 0, `rollback restores every viewer (${rolled}/${viewers.length} differ)`);
  ok(psql(`select md5(prosrc) from pg_proc where oid = 'private.readable_document_ids()'::regprocedure`).stdout.trim() === OLD_MD5, 'rollback restores the exact live function body (md5 bca75c77...)');
  const twice = psqlFile(rollback, { allowFail: true });
  ok(twice.status !== 0 && /rollback refused/.test(twice.stderr), 'a second rollback refuses');
  psqlFile(migration);
  let reapplied = 0;
  for (const v of viewers) if (shot(v.id) !== before.get(v.label)) reapplied += 1;
  ok(reapplied === 0, `the migration applies again after a rollback with the same result for every viewer (${reapplied}/${viewers.length} differ)`);

  // inactive and changed people: the result follows the profile, not a cached answer
  psql(`update public.profiles set status = 'inactive' where id = '${buyer}'`);
  ok(/^\|0:/.test(shot(buyer)), 'a client who is made inactive reads nothing');
  psql(`update public.profiles set status = 'active' where id = '${buyer}'`);
  ok(shot(buyer) === before.get('Client-Buyer'), 'and reads the same documents again when active');
} finally {
  spawnSync(`${bin}/pg_ctl`, ['-D', data, '-m', 'fast', '-w', 'stop'], { encoding: 'utf8' });
  rmSync(data, { recursive: true, force: true });
}
if (fail) {
  console.log(fail + ' failed');
  process.exit(1);
}
console.log('document read scope walk passed');
