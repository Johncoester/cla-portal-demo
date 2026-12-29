#!/bin/bash
# MF-189 Mail Boss search (Matt Landsberg, Dec 27 2026). Checks public.mail_boss_search under real RLS roles on a disposable local Postgres.
# Does not connect to TEST or production and uses fake data only.
# Run: bash test/test-mf-189-mail-boss-search-sql.sh
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
DATA="$(mktemp -d "${TMPDIR:-/tmp}/cla-mf189-XXXXXX")"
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
psql -X -q -d scratch -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261222210000_mf176_mail_boss.sql" >/dev/null 2>&1
MIG="$ROOT/supabase/migrations/20261229120000_mf189_mail_boss_search.sql"
RB="$ROOT/supabase/rollbacks/20261229120000_mf189_mail_boss_search.sql"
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

U=00000000-0000-0000-0000-00000000000
R() { echo "(select jsonb_array_elements(public.mail_boss_search($1)->'rows') r)"; }
Q() { as authenticated ${U}1 "select $1"; }
C() { Q "(select count(*) from $(R "200, $1") x)"; }
SAME="(public.mail_boss_search(200)->'rows') = (select jsonb_agg(to_jsonb(l) order by l.sent_at desc, l.id desc) from public.mail_boss_list(200) l)"
val "set session_replication_role = replica; update public.deals set processor_id='${U}1' where file_number='MD-26-90001'" >/dev/null

for i in 1 2 3 4 5; do
  ok "$(as authenticated $U$i "select $SAME")" "t" "allowed role $i gets exactly the same rows as mail_boss_list"
done
ok "$(as authenticated ${U}c "select count(*) || '/' || count(*) filter (where r->>'file_number' like 'DM-%') from $(R 200) x")" "7/7" "a demo Processor sees only demo-file emails"
ok "$(as authenticated ${U}c "select public.mail_boss_search(p_with_processors=>true)->'processors'")" "[]" "a demo Processor is not offered real processors"
for i in 6 7 8 9 a b d; do
  got="$(as authenticated $U$i "select public.mail_boss_search(p_search=>'Subject', p_with_processors=>true)")"
  case "$got" in *"Mail Boss is for CLA operations"*) echo "ok refused role $i is refused by the server";; *) echo "FAIL refused role $i got '$got'"; fail=1;; esac
done
got="$(psql -X -q -tA -c "set role anon; select public.mail_boss_search(5);" 2>&1 | head -1)"
case "$got" in *"permission denied"*) echo "ok anon cannot call it";; *) echo "FAIL anon got '$got'"; fail=1;; esac
ok "$(Q "public.mail_boss_search(5)::text like '%body%'")" "f" "the email body is never returned"
ok "$(val "select prosecdef and provolatile = 's' from pg_proc where proname = 'mail_boss_search'")" "t" "security definer and stable (read-only)"

CLOSED="$(val "select count(*) from deal_emails where direction='in' and deal_id='10000000-0000-0000-0000-000000000002'")"
OPEN=$((91 - CLOSED))
ok "$(C "p_status=>'Closed'")" "$CLOSED" "filter by file status"
ok "$(C "p_processor=>'${U}1'")" "$OPEN" "filter by assigned processor"
ok "$(C "p_unassigned=>true")" "$CLOSED" "filter by no processor"
ok "$(C "p_status=>'Closed', p_processor=>'${U}1'")" "0" "filters combine"
ok "$(Q "public.mail_boss_search(p_with_processors=>true)->'processors'->0->>'name'")" "Proc" "processor choices come with the list"
ok "$(Q "public.mail_boss_search()->'processors'")" "null" "processor choices only when asked for"
ok "$(C "p_search=>'va-26-90002'")" "$CLOSED" "search by file number"
ok "$(C "p_search=>'oak ave'")" "$CLOSED" "search by street"
ok "$(C "p_search=>'2 Oak Ave, Arlington VA'")" "$CLOSED" "search by the address as shown"
ok "$(C "p_search=>'sender129@'")" "1" "search by sender email"
ok "$(C "p_search=>'Sender 129'")" "1" "search by sender name"
ok "$(C "p_search=>'subject 129'")" "1" "search by subject"
ok "$(C "p_search=>'%'")" "0" "a % is matched literally"
ok "$(C "p_search=>'DM-26'")" "0" "search never reaches files out of scope"
ok "$(C "p_search=>'sender4@'")" "0" "search never returns sent emails"
ok "$(Q "public.mail_boss_search(p_sort=>'oldest')->'rows'->0->>'subject'")" "Subject 1" "oldest first"
ok "$(Q "public.mail_boss_search(200, p_sort=>'file')->'rows'->0->>'file_number'")" "MD-26-90001" "file number order starts with the first file"
ok "$(Q "public.mail_boss_search(200, p_sort=>'file')->'rows'->90->>'file_number'")" "VA-26-90002" "file number order ends with the last file"
ok "$(Q "(select count(distinct r->>'id') from (select * from $(R "50, 0, p_sort=>'file'") a union all select * from $(R "50, 50, p_sort=>'file'") b) z)")" "91" "paging repeats nothing"
ok "$(Q "jsonb_array_length(public.mail_boss_search(0, -5, p_sort=>'bogus')->'rows')")" "1" "odd limits and an unknown sort are handled"

val "insert into public.deal_email_message_reads(profile_id,email_id,deal_id) select '${U}1', id, deal_id from deal_emails where gmail_message_id='m127'" >/dev/null
val "insert into public.deal_email_reads(profile_id,deal_id,read_at) values ('${U}1','10000000-0000-0000-0000-000000000002','2026-12-03 00:00Z')" >/dev/null
ok "$(C "p_unread=>true")" "$((OPEN - 1))" "unread filter uses the same read data"
ok "$(Q "$SAME")" "t" "unread marks match mail_boss_list"
ok "$(as authenticated ${U}2 "select jsonb_array_length(public.mail_boss_search(200, p_unread=>true)->'rows')")" "91" "another person still sees all 91 as unread"

psql -X -q -d scratch -v ON_ERROR_STOP=1 -f "$RB" >/dev/null && echo "ok rollback applies" || { echo "FAIL rollback"; fail=1; }
ok "$(val "select string_agg(proname, ',') from pg_proc where proname in ('mail_boss_search','mail_boss_list')")" "mail_boss_list" "rollback removes only the new function"
[ "$fail" = 0 ] && echo "all MF-189 SQL checks passed" || { echo "some MF-189 SQL checks failed"; exit 1; }
