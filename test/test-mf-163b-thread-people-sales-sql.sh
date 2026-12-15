#!/bin/bash
# MF-163b: public.thread_people uses the MF-163 rule, so an assigned Sales Person / Sales Team sees the names in the file's conversations. Disposable local Postgres only.
# Does not connect to TEST and does not use its data. Tables and helper bodies: test/sql/mf163b-helpers.sql (TEST columns and function
# bodies, read-only copy, Dec 15 2026). Fixture caveat: refresh it if reader_gate, reader_can_deal or thread_member change on TEST.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DATA="$(mktemp -d "${TMPDIR:-/tmp}/cla-mf163b-XXXXXX")"
PORT=$(( 56000 + RANDOM % 4000 ))
cleanup() { "$BIN/pg_ctl" -D "$DATA/db" -m immediate -w stop >/dev/null 2>&1 || true; rm -rf "$DATA"; }
trap cleanup EXIT
"$BIN/initdb" -D "$DATA/db" --username=postgres --auth=trust --no-instructions >/dev/null
"$BIN/pg_ctl" -D "$DATA/db" -o "-p $PORT -k $DATA -c listen_addresses=''" -l "$DATA/server.log" -w start >/dev/null
export PGHOST="$DATA" PGPORT="$PORT" PGUSER=postgres PGDATABASE=postgres
PSQL="$BIN/psql"; [ -x "$PSQL" ] || PSQL=psql
q() { "$PSQL" -X -q -v ON_ERROR_STOP=1 "$@"; }
v() { "$PSQL" -X -q -t -A -v ON_ERROR_STOP=1 "$@"; }
fails=0
ok() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3 (got '$1', want '$2')"; fails=$((fails+1)); fi; }
A=00000000-0000-4000-8000-0000000000
as() { v -c "begin; set local role authenticated; set local request.jwt.claim.sub = '$1'; $2; commit;" | sed -n '1p'; }
q <<'SQL'
create schema auth; create schema private; create schema extensions;
create role authenticated nologin; create role anon nologin;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public, private to authenticated, anon;
SQL
PGOPTIONS="-c check_function_bodies=off" q -f "$ROOT/test/sql/mf163b-helpers.sql" >/dev/null
q <<'SQL'
grant execute on function private.thread_member(uuid) to authenticated;
insert into public.profiles (id, role, status, is_admin, is_demo, first_name, last_name) values
 ('00000000-0000-4000-8000-0000000000a1', 'Processor', 'active', false, false, 'Paula', 'Processor'),
 ('00000000-0000-4000-8000-0000000000a2', 'Preprocessor', 'active', false, false, 'Pete', 'Preproc'),
 ('00000000-0000-4000-8000-0000000000a3', 'Transaction Coordinator', 'active', false, false, 'Tina', 'Coordinator'),
 ('00000000-0000-4000-8000-0000000000a4', 'Sales Person', 'active', false, false, 'Sam', 'Sales'),
 ('00000000-0000-4000-8000-0000000000a5', 'Super admin', 'active', true, false, 'Ada', 'Admin'),
 ('00000000-0000-4000-8000-0000000000a6', 'Sales Team', 'active', false, false, 'Stan', 'Team'),
 ('00000000-0000-4000-8000-0000000000a7', 'Sales Person', 'inactive', false, false, 'Ivy', 'Inactive'),
 ('00000000-0000-4000-8000-0000000000a8', 'Sales Person', 'active', false, false, 'Otto', 'Otherfile'),
 ('00000000-0000-4000-8000-0000000000a9', 'Sales Team', 'active', false, false, 'Tess', 'Teamassigned'),
 ('00000000-0000-4000-8000-0000000000b1', 'Outside user', 'active', false, false, 'Ben', 'Buyer'),
 ('00000000-0000-4000-8000-0000000000b2', 'Outside user', 'active', false, false, 'Sally', 'Seller');
insert into public.contacts (id, profile_id, first_name, last_name) values
 ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000b1', 'Ben', 'Buyer'),
 ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000b2', 'Sally', 'Seller');
insert into public.deals (id, status, is_demo, processor_id, file_number) values
 ('00000000-0000-4000-8000-0000000000d1', 'Open', false, '00000000-0000-4000-8000-0000000000a1', 'MD-26-00163'),
 ('00000000-0000-4000-8000-0000000000d2', 'Open', false, '00000000-0000-4000-8000-0000000000a1', 'MD-26-00164');
insert into public.deal_sales_people (deal_id, sales_id) values
 ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000a4'),
 ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000a7'),
 ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000a9'),
 ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000a8');
insert into public.deal_participants (id, deal_id, contact_id, role) values
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c1', 'Client-Buyer'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c2', 'Client-Seller');
insert into public.threads (id, deal_id, subject, created_by) values
 ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000d1', 'To the processor', '00000000-0000-4000-8000-0000000000b1'),
 ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000d1', 'Seller question', '00000000-0000-4000-8000-0000000000b2'),
 ('00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000d2', 'Other file', '00000000-0000-4000-8000-0000000000a1');
insert into public.thread_participants (thread_id, profile_id) values
 ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000b1'), ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000a1'),
 ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000b2'), ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000a1'),
 ('00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000a1');
insert into public.messages (thread_id, author_id, body) values ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000a3', 'TC note (fake)');
SQL
# TEST's Dec 15 thread_people (the rollback body) and MF-163's thread_member, as they will be on TEST before this applies
q -f "$ROOT/supabase/rollbacks/20261215110000_mf163b_thread_people_sales.sql" >/dev/null
q -f "$ROOT/supabase/migrations/20261215090000_mf163_sales_see_file_messages.sql" >/dev/null
ok "$(v -c "select md5(prosrc) from pg_proc where oid = 'public.thread_people(uuid[])'::regprocedure")" "e72c840b120d5d68e2ecdb6140ec898c" "fixture: thread_people is TEST's Dec 15 body"
ALLT="array['${A}e1', '${A}e2', '${A}e3']::uuid[]"
ppl() { as "$1" "select count(*) from public.thread_people($ALLT)"; }
ok "$(ppl ${A}a4)" "0" "before: assigned Sales Person gets no names (the gap)"
ok "$(ppl ${A}a1)" "4" "before: processor gets the 4 people"
q -f "$ROOT/supabase/migrations/20261215110000_mf163b_thread_people_sales.sql" >/dev/null
q -f "$ROOT/supabase/migrations/20261215110000_mf163b_thread_people_sales.sql" >/dev/null
ok "$(ppl ${A}a4)" "4" "after: Sales Person assigned to d1: buyer, seller, processor and the TC who wrote a message"
ok "$(as ${A}a4 "select display_name || '/' || role from public.thread_people(array['${A}e1']::uuid[]) where profile_id = '${A}b1'")" "Ben Buyer/Client-Buyer" "after: names and file roles show"
ok "$(as ${A}a4 "select count(*) from public.thread_people(array['${A}e3']::uuid[])")" "0" "after: nothing for a file they are not assigned to"
ok "$(ppl ${A}a9)" "4" "Sales Team assigned to d1: same"
ok "$(ppl ${A}a6)" "0" "Sales Team not assigned: nothing"
ok "$(ppl ${A}a8)" "1" "Sales Person on d2 only: the d2 conversation's person only"
ok "$(ppl ${A}a7)" "0" "inactive Sales Person on d1: nothing"
ok "$(ppl ${A}a1)" "4" "processor unchanged"
ok "$(ppl ${A}a2)" "4" "preprocessor unchanged"
ok "$(ppl ${A}a3)" "4" "TC unchanged"
ok "$(ppl ${A}a5)" "4" "admin unchanged"
ok "$(ppl ${A}b1)" "3" "buyer unchanged: own conversation only (self, processor, TC writer)"
ok "$(ppl ${A}b2)" "2" "seller unchanged: own conversation only"
ok "$(ppl '')" "0" "no user id: nothing"
ok "$(v -c "select has_function_privilege('anon', 'public.thread_people(uuid[])', 'execute')")" "f" "anon cannot call it"
ok "$(v -c "select has_function_privilege('authenticated', 'public.thread_people(uuid[])', 'execute')")" "t" "authenticated still can"
q -c "insert into private.view_as_sessions (actor_id, target_id, started_at, expires_at) values ('${A}a5', '${A}a4', now(), now() + interval '1 hour')"
ok "$(as ${A}a5 "select count(*) from public.thread_people(array['${A}e3']::uuid[])")" "0" "view-as Ada -> Sam (Sales Person on d1): not d2"
q -c "update private.view_as_sessions set stopped_at = now()"
ok "$(as ${A}a5 "select count(*) from public.thread_people(array['${A}e3']::uuid[])")" "1" "after stop: admin sees d2 again"
ok "$(v -c "select prosecdef from pg_proc where oid = 'public.thread_people(uuid[])'::regprocedure")" "t" "still security definer"
q -c "create or replace function public.thread_people(p_threads uuid[]) returns table (profile_id uuid, display_name text, role text) language sql as 'select null::uuid, null::text, null::text where false'"
ok "$(q -f "$ROOT/supabase/migrations/20261215110000_mf163b_thread_people_sales.sql" 2>&1 | grep -c 'drift')" "1" "refuses to apply over an unexpected body"
q -f "$ROOT/supabase/rollbacks/20261215110000_mf163b_thread_people_sales.sql" >/dev/null
q -f "$ROOT/supabase/migrations/20261215110000_mf163b_thread_people_sales.sql" >/dev/null
q -f "$ROOT/supabase/rollbacks/20261215110000_mf163b_thread_people_sales.sql" >/dev/null
ok "$(v -c "select md5(prosrc) from pg_proc where oid = 'public.thread_people(uuid[])'::regprocedure")" "e72c840b120d5d68e2ecdb6140ec898c" "rollback: TEST's Dec 15 body exactly"
ok "$(ppl ${A}a4)" "0" "rollback: back to before"
if [ "$fails" -ne 0 ]; then echo "mf-163b thread people sql: $fails failed"; exit 1; fi
echo "mf-163b thread people sql passed"
