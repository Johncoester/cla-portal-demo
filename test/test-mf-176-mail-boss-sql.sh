#!/bin/bash
# MF-176 Mail Boss (Matt Landsberg, Dec 22 2026). Checks public.mail_boss_list under real RLS roles on a disposable local Postgres.
# Does not connect to TEST or production and uses fake data only.
# Run: bash test/test-mf-176-mail-boss-sql.sh
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
DATA="$(mktemp -d "${TMPDIR:-/tmp}/cla-mf176-XXXXXX")"
PORT=$(( 56000 + RANDOM % 4000 ))
cleanup() { "$BIN/pg_ctl" -D "$DATA/db" -m immediate -w stop >/dev/null 2>&1 || true; rm -rf "$DATA"; }
trap cleanup EXIT
"$BIN/initdb" -D "$DATA/db" --username=postgres --auth=trust --no-instructions >/dev/null
"$BIN/pg_ctl" -D "$DATA/db" -o "-p $PORT -k $DATA -c listen_addresses=''" -l "$DATA/server.log" -w start >/dev/null
export PGHOST="$DATA" PGPORT="$PORT" PGUSER=postgres PGDATABASE=scratch
psql -X -q -d postgres -c "create database scratch" >/dev/null
psql -X -q -d scratch -f "$ROOT/supabase/baseline/test_precondition.sql" >/dev/null 2>&1
psql -X -q -d scratch -f "$ROOT/supabase/baseline/test_schema.sql" >/dev/null 2>&1
for f in "$ROOT"/supabase/migrations/*.sql; do psql -X -q -d scratch -v ON_ERROR_STOP=1 -f "$f" >/dev/null 2>&1; done
psql -X -q -d scratch -c "alter table public.deal_emails add primary key (id)" >/dev/null 2>&1
psql -X -q -d scratch -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261131420000_mf079_email_message_reads.sql" >/dev/null 2>&1
MIG="$ROOT/supabase/migrations/20261222210000_mf176_mail_boss.sql"
RB="$ROOT/supabase/rollbacks/20261222210000_mf176_mail_boss.sql"
fail=0
ok() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3 (got '$1', want '$2')"; fail=1; fi; }
val() { psql -X -q -tA -v ON_ERROR_STOP=1 -c "$1"; }
as() { psql -X -q -tA -c "begin; set local role $1; select set_config('request.jwt.claim.sub', '$2', true);" -c "$3" 2>&1 | grep -v '^SET$' | grep -v '^BEGIN$' | grep -v '^00000000' | grep -v '^$' | head -1; }

POLQ="select md5(string_agg(policyname || cmd || coalesce(qual,'') || coalesce(with_check,''), '|' order by tablename, policyname)) from pg_policies where tablename in ('deal_emails','deals','deal_email_reads','deal_email_message_reads')"
POL_BEFORE="$(val "$POLQ")"
psql -X -q -d scratch -v ON_ERROR_STOP=1 -f "$MIG" >/dev/null || { echo "FAIL migration did not apply"; exit 1; }
psql -X -q -d scratch -v ON_ERROR_STOP=1 -f "$MIG" >/dev/null 2>&1 && echo "ok migration applies twice (idempotent)" || { echo "FAIL migration not idempotent"; fail=1; }
POL_AFTER="$(val "$POLQ")"
ok "$POL_AFTER" "$POL_BEFORE" "existing policies on deal_emails, deals and the read tables are unchanged"

psql -X -q -d scratch -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
insert into public.profiles (id, email, first_name, role, is_admin, status, is_demo) values
 ('00000000-0000-0000-0000-000000000001','proc@example.test','Proc','Processor',false,'active',false),
 ('00000000-0000-0000-0000-000000000002','pre@example.test','Pre','Preprocessor',false,'active',false),
 ('00000000-0000-0000-0000-000000000003','tc@example.test','TC','Transaction Coordinator',false,'active',false),
 ('00000000-0000-0000-0000-000000000004','adm@example.test','Adm','Admin',true,'active',false),
 ('00000000-0000-0000-0000-000000000005','sup@example.test','Sup','Super admin',true,'active',false),
 ('00000000-0000-0000-0000-000000000006','sp@example.test','SP','Sales Person',false,'active',false),
 ('00000000-0000-0000-0000-000000000007','st@example.test','ST','Sales Team',false,'active',false),
 ('00000000-0000-0000-0000-000000000008','emp@example.test','Emp','Employee',false,'active',false),
 ('00000000-0000-0000-0000-000000000009','agenttc@example.test','AgentTC','Outside user',false,'active',false),
 ('00000000-0000-0000-0000-00000000000a','spadm@example.test','SPAdm','Sales Person',true,'active',false),
 ('00000000-0000-0000-0000-00000000000b','dis@example.test','Dis','Processor',false,'disabled',false),
 ('00000000-0000-0000-0000-00000000000c','demo@example.test','Demo','Processor',false,'active',true),
 ('00000000-0000-0000-0000-00000000000d','buyer@example.test','Buyer','Outside user',false,'active',false);
insert into public.deals (id, file_number, street, city, state, zip, status, is_demo) values
 ('10000000-0000-0000-0000-000000000001','MD-26-90001','1 Main St','Rockville','MD','20850','Open',false),
 ('10000000-0000-0000-0000-000000000002','VA-26-90002','2 Oak Ave','Arlington','VA','22201','Closed',false),
 ('10000000-0000-0000-0000-000000000003','DM-26-90003','3 Demo Rd','Demo','DC','20001','Open',true);
insert into public.deal_sales_people (deal_id, sales_id) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000006') on conflict do nothing;
insert into public.deal_emails (id, deal_id, mailbox_email, direction, gmail_message_id, gmail_thread_id, from_email, from_name, subject, snippet, body_html, sent_at)
select ('20000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid,
  case when g % 10 = 0 then '10000000-0000-0000-0000-000000000003'::uuid when g % 3 = 0 then '10000000-0000-0000-0000-000000000002'::uuid else '10000000-0000-0000-0000-000000000001'::uuid end,
  'proc@example.test', case when g % 4 = 0 then 'out' else 'in' end, 'm' || g, 't' || g, 'sender' || g || '@example.test', 'Sender ' || g,
  'Subject ' || g, 'Preview ' || g, '<p>body</p>', timestamptz '2026-12-01 00:00Z' + (g || ' minutes')::interval
from generate_series(1, 130) g;
SQL
INS_SP="$(val "select count(*) from public.deal_sales_people where sales_id = '00000000-0000-0000-0000-000000000006'")"
ok "$INS_SP" "1" "fake sales person is assigned to a file"

for i in 1 2 3 4 5; do
  got="$(as authenticated 00000000-0000-0000-0000-00000000000$i "select count(*) || '/' || count(*) filter (where file_number like 'DM-%') from public.mail_boss_list(200)")"
  ok "$got" "91/0" "allowed role $i sees the 91 incoming emails on real files, no demo files"
done
got="$(as authenticated 00000000-0000-0000-0000-00000000000c "select count(*) || '/' || count(*) filter (where file_number like 'DM-%') from public.mail_boss_list(200)")"
ok "$got" "7/7" "a demo Processor sees only demo-file emails"
for i in 6 7 8 9 a b d; do
  got="$(as authenticated 00000000-0000-0000-0000-00000000000$i "select count(*) from public.mail_boss_list(200)")"
  case "$got" in *"Mail Boss is for CLA operations"*) echo "ok refused role $i is refused by the server";; *) echo "FAIL refused role $i got '$got'"; fail=1;; esac
done
IDS="$(as authenticated 00000000-0000-0000-0000-000000000001 "select string_agg(quote_literal(id::text), ',') from public.mail_boss_list(200)")"
got="$(val "select count(*) from public.deal_emails where id::text in ($IDS) and direction <> 'in'")"
ok "$got" "0" "sent emails are not listed"
got="$(val "select count(*) from public.deal_emails where id::text in ($IDS)")"
ok "$got" "91" "every listed row is a stored file email"
got="$(psql -X -q -tA -c "set role anon; select public.mail_boss_list(5);" 2>&1 | head -1)"
case "$got" in *"permission denied"*) echo "ok anon cannot call the list";; *) echo "FAIL anon got '$got'"; fail=1;; esac
got="$(val "select pg_get_function_result('public.mail_boss_list(integer,timestamptz,uuid)'::regprocedure) like '%body_html%'")"
ok "$got" "f" "the list does not return body_html"
got="$(as authenticated 00000000-0000-0000-0000-000000000001 "select string_agg(right(id::text, 3), ',' order by sent_at desc, id desc) = string_agg(right(id::text, 3), ',') from public.mail_boss_list(200)")"
ok "$got" "t" "newest first"
got="$(as authenticated 00000000-0000-0000-0000-000000000001 "select count(*) from public.mail_boss_list(0)")"
ok "$got" "1" "a zero limit returns one row, not an error"
got="$(val "select prosecdef and provolatile = 's' from pg_proc where oid = 'public.mail_boss_list(integer,timestamptz,uuid)'::regprocedure")"
ok "$got" "t" "security definer and stable (read-only)"
got="$(val "select count(*) from pg_indexes where indexname = 'deal_emails_incoming_sent_idx'")"
ok "$got" "1" "partial index for incoming email exists"

P2="$(psql -X -q -tA -d scratch <<'SQL' | grep -E '^[0-9]+/[0-9]+$'
begin; set local role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
create temp table p1 on commit drop as select * from public.mail_boss_list(50);
grant select on p1 to authenticated;
create temp table p2 on commit drop as select * from public.mail_boss_list(50, (select sent_at from p1 order by sent_at, id limit 1), (select id from p1 order by sent_at, id limit 1));
select (select count(*) from p2) || '/' || (select count(*) from p1 join p2 using (id));
commit;
SQL
)"
ok "$P2" "41/0" "second page has the other 41 rows, none repeated"

val "insert into public.deal_email_message_reads(profile_id,email_id,deal_id) select '00000000-0000-0000-0000-000000000001', id, deal_id from deal_emails where gmail_message_id='m129'" >/dev/null
val "insert into public.deal_email_reads(profile_id,deal_id,read_at) values ('00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','2026-12-03 00:00Z')" >/dev/null
got="$(as authenticated 00000000-0000-0000-0000-000000000001 "select count(*) filter (where unread) from public.mail_boss_list(200)")"
got2="$(as authenticated 00000000-0000-0000-0000-000000000002 "select count(*) filter (where unread) from public.mail_boss_list(200)")"
ok "$got2" "91" "another person still sees all 91 as unread"
if [ "$got" -lt 91 ] 2>/dev/null; then echo "ok read marks and the file cursor make opened emails read for that person ($got unread)"; else echo "FAIL unread not applied ($got)"; fail=1; fi

psql -X -q -d scratch -v ON_ERROR_STOP=1 -f "$RB" >/dev/null && echo "ok rollback applies" || { echo "FAIL rollback"; fail=1; }
got="$(val "select coalesce(to_regprocedure('public.mail_boss_list(integer,timestamptz,uuid)')::text, 'gone') || '/' || coalesce(to_regclass('public.deal_emails_incoming_sent_idx')::text, 'gone')")"
ok "$got" "gone/gone" "rollback removes the function and the index"
got="$(val "select count(*) from public.deal_emails")"
ok "$got" "130" "rollback leaves every email row"
[ "$fail" = 0 ] && echo "all MF-176 SQL checks passed" || { echo "some MF-176 SQL checks failed"; exit 1; }
