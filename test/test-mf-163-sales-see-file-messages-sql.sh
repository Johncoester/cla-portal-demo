#!/bin/bash
# MF-163: Sales Person / Sales Team assigned to a file see the file's conversations (private.thread_member). Disposable local Postgres only.
# Does not connect to TEST and does not use its data. Tables and helper bodies: test/sql/mf163-helpers.sql (TEST columns and function
# bodies, read-only copy, Dec 15 2026). Fixture caveat: refresh it if reader_gate, reader_can_deal or thread_member change on TEST.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DATA="$(mktemp -d "${TMPDIR:-/tmp}/cla-mf163-XXXXXX")"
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
PGOPTIONS="-c check_function_bodies=off" q -f "$ROOT/test/sql/mf163-helpers.sql" >/dev/null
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
SQL
seen() { as "$1" "select count(*) from (values ('${A}e1'::uuid), ('${A}e2'::uuid), ('${A}e3'::uuid)) t(id) where private.thread_member(t.id)"; }

ok "$(seen ${A}a4)" "0" "before: Sales Person on d1 sees none of the processor's conversations"
ok "$(seen ${A}a1)" "3" "before: processor sees all"
q -f "$ROOT/supabase/migrations/20261215090000_mf163_sales_see_file_messages.sql"
q -f "$ROOT/supabase/migrations/20261215090000_mf163_sales_see_file_messages.sql"
ok "$(seen ${A}a4)" "2" "after: Sales Person assigned to d1 sees both d1 conversations (not d2)"
ok "$(as ${A}a4 "select private.thread_member('${A}e3')")" "f" "after: not the conversation on a file they are not assigned to"
ok "$(seen ${A}a9)" "2" "after: Sales Team login assigned to d1 sees the d1 conversations"
ok "$(seen ${A}a6)" "0" "Sales Team login not assigned to any file: no conversations"
ok "$(seen ${A}a8)" "1" "Sales Person assigned to d2 only: the d2 conversation only"
ok "$(seen ${A}a7)" "0" "inactive Sales Person on d1: none"
ok "$(seen ${A}a1)" "3" "processor: unchanged (all)"
ok "$(seen ${A}a2)" "3" "preprocessor: unchanged (all in scope)"
ok "$(seen ${A}a3)" "3" "TC: unchanged"
ok "$(seen ${A}a5)" "3" "admin: unchanged"
ok "$(seen ${A}b1)" "1" "buyer: still only their own conversation"
ok "$(seen ${A}b2)" "1" "seller: still only their own conversation"
ok "$(seen '')" "0" "no user id: none"
q -c "insert into private.view_as_sessions (actor_id, target_id, started_at, expires_at) values ('${A}a5', '${A}a8', now(), now() + interval '1 hour')"
ok "$(seen ${A}a5)" "1" "view-as Ada -> Otto (Sales Person on d2): only the d2 conversation"
q -c "update private.view_as_sessions set stopped_at = now()"
ok "$(seen ${A}a5)" "3" "after stop: admin sees all again"
ok "$(v -c "select prosecdef from pg_proc where oid = 'private.thread_member(uuid)'::regprocedure")" "t" "thread_member stays security definer"
ok "$(v -c "select pg_get_function_identity_arguments('private.thread_member(uuid)'::regprocedure)")" "t uuid" "signature unchanged"
q -f "$ROOT/supabase/rollbacks/20261215090000_mf163_sales_see_file_messages.sql"
ok "$(seen ${A}a4)" "0" "rollback: back to the Dec 15 behavior"
ok "$(v -c "select (select prosrc from pg_proc where oid = 'private.thread_member(uuid)'::regprocedure) ~ 'deal_sales_people'")" "f" "rollback: the clause is gone"
if [ "$fails" -ne 0 ]; then echo "mf-163 thread member sql: $fails failed"; exit 1; fi
echo "mf-163 thread member sql passed"
