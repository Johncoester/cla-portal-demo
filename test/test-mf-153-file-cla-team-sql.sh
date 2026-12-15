#!/bin/bash
# MF-153 + MF-160: public.file_cla_team(p_deal). Disposable local Postgres only. Does not connect to TEST and does not use its data.
# Tables and private helpers come from test/sql/mf153-helpers.sql (TEST columns and function bodies, Dec 15 2026). Checks who gets
# rows: buyer, seller, buyer's agent, listing agent, CLA processor, a signed-in person not on the file, and anon.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DATA="$(mktemp -d "${TMPDIR:-/tmp}/cla-mf153-XXXXXX")"
PORT=$(( 56000 + RANDOM % 4000 ))
cleanup() { "$BIN/pg_ctl" -D "$DATA/db" -m immediate -w stop >/dev/null 2>&1 || true; rm -rf "$DATA"; }
trap cleanup EXIT
"$BIN/initdb" -D "$DATA/db" --username=postgres --auth=trust --no-instructions >/dev/null
"$BIN/pg_ctl" -D "$DATA/db" -o "-p $PORT -k $DATA -c listen_addresses=''" -l "$DATA/server.log" -w start >/dev/null
export PGHOST="$DATA" PGPORT="$PORT" PGUSER=postgres PGDATABASE=postgres
PSQL="$BIN/psql"; [ -x "$PSQL" ] || PSQL=psql
q() { "$PSQL" -X -q -v ON_ERROR_STOP=1 "$@"; }
v() { "$PSQL" -X -q -t -A -v ON_ERROR_STOP=1 "$@"; }

q <<'SQL'
create schema auth; create schema private; create schema extensions;
create role authenticated nologin; create role anon nologin;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to authenticated, anon;
SQL
PGOPTIONS="-c check_function_bodies=off" q -f "$ROOT/test/sql/mf153-helpers.sql" >/dev/null
q <<'SQL'
-- Staff profiles stay unreadable to outside users, as on TEST: the read is the only way to their names.
alter table public.profiles enable row level security;
grant select on public.profiles to authenticated;
create policy own_profile on public.profiles for select to authenticated using (id = auth.uid());
insert into public.profiles (id, role, status, is_admin, is_demo, first_name, last_name, email, phone) values
 ('00000000-0000-4000-8000-0000000000a1', 'Processor', 'active', false, false, 'Paula', 'Processor', 'paula@clatitle.test', '301-555-0101'),
 ('00000000-0000-4000-8000-0000000000a2', 'Preprocessor', 'active', false, false, 'Pete', 'Preproc', 'pete@clatitle.test', '301-555-0102'),
 ('00000000-0000-4000-8000-0000000000a3', 'Transaction Coordinator', 'active', false, false, 'Tina', 'Coordinator', 'tina@clatitle.test', '301-555-0103'),
 ('00000000-0000-4000-8000-0000000000a4', 'Sales Person', 'active', false, false, 'Sam', 'Sales', 'sam@clatitle.test', '301-555-0104'),
 ('00000000-0000-4000-8000-0000000000a5', 'Super admin', 'active', true, false, 'Ada', 'Admin', 'ada@clatitle.test', '301-555-0105'),
 ('00000000-0000-4000-8000-0000000000a6', 'Processor', 'active', false, false, 'Steve', 'Staffonly', 'steve@clatitle.test', '301-555-0106'),
 ('00000000-0000-4000-8000-0000000000a7', 'Processor', 'inactive', false, false, 'Rita', 'Removed', 'rita@clatitle.test', '301-555-0107'),
 ('00000000-0000-4000-8000-0000000000b1', 'Outside user', 'active', false, false, 'Ben', 'Buyer', 'ben@example.test', '240-555-0001'),
 ('00000000-0000-4000-8000-0000000000b2', 'Outside user', 'active', false, false, 'Sally', 'Seller', 'sally@example.test', '240-555-0002'),
 ('00000000-0000-4000-8000-0000000000b3', 'Outside user', 'active', false, false, 'Bob', 'Buyeragent', 'bob@example.test', '240-555-0003'),
 ('00000000-0000-4000-8000-0000000000b4', 'Outside user', 'active', false, false, 'Lia', 'Listingagent', 'lia@example.test', '240-555-0004'),
 ('00000000-0000-4000-8000-0000000000b9', 'Outside user', 'active', false, false, 'Nora', 'Notonfile', 'nora@example.test', '240-555-0009');
update public.profiles set removed_at = now() where id = '00000000-0000-4000-8000-0000000000a7';
insert into public.contacts (id, profile_id, first_name, last_name) values
 ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000b1', 'Ben', 'Buyer'),
 ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000b2', 'Sally', 'Seller'),
 ('00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000b3', 'Bob', 'Buyeragent'),
 ('00000000-0000-4000-8000-0000000000c4', '00000000-0000-4000-8000-0000000000b4', 'Lia', 'Listingagent'),
 ('00000000-0000-4000-8000-0000000000c9', '00000000-0000-4000-8000-0000000000b9', 'Nora', 'Notonfile');
insert into public.deals (id, status, is_demo, processor_id, preprocessor_user_id, tc_user_id, file_number) values
 ('00000000-0000-4000-8000-0000000000d1', 'Open', false, '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000a3', 'MD-26-00153'),
 ('00000000-0000-4000-8000-0000000000d2', 'Open', false, '00000000-0000-4000-8000-0000000000a6', null, null, 'MD-26-00154');
insert into public.deal_sales_people (deal_id, sales_id) values ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000a4');
insert into public.deal_participants (id, deal_id, contact_id, role) values
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c1', 'Client-Buyer'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c2', 'Client-Seller'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c3', 'Buyer Agent'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c4', 'Listing Agent'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000c9', 'Client-Buyer');
-- Documents on file d1: one for everyone from the admin, one CLA staff only from Steve, one for everyone from the removed processor,
-- one from the listing agent (an outside user: never returned).
insert into public.documents (id, deal_id, name, visibility, uploaded_by, created_at, wire_instructions, shared_with_client, shared_with_seller) values
 ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000d1', 'commitment.pdf', 'all', '00000000-0000-4000-8000-0000000000a5', now(), false, false, false),
 ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000d1', 'internal.pdf', 'staff', '00000000-0000-4000-8000-0000000000a6', now(), false, false, false),
 ('00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000d1', 'old.pdf', 'all', '00000000-0000-4000-8000-0000000000a7', now(), false, false, false),
 ('00000000-0000-4000-8000-0000000000e4', '00000000-0000-4000-8000-0000000000d1', 'listing.pdf', 'all', '00000000-0000-4000-8000-0000000000b4', now(), false, false, false);
SQL
q -f "$ROOT/supabase/migrations/20261215080000_mf153_file_cla_team.sql"
q -f "$ROOT/supabase/migrations/20261215080000_mf153_file_cla_team.sql"   # running it again is fine

fail=0
ok() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3 (got '$1', want '$2')"; fail=1; fi; }
sub() { local who="$1"; shift; v -c "set request.jwt.claim.sub = '$who'; $*"; }
as() { local who="$1"; shift; v -c "set role authenticated; set request.jwt.claim.sub = '$who'; $*"; }
D1=00000000-0000-4000-8000-0000000000d1; D2=00000000-0000-4000-8000-0000000000d2
STAFF="'00000000-0000-4000-8000-0000000000a5','00000000-0000-4000-8000-0000000000a6','00000000-0000-4000-8000-0000000000a7'"

ok "$(v -c "select array_to_string(proargnames, ',') from pg_proc where proname = 'file_cla_team'")" "p_deal,profile_id,first_name,last_name,team_role,work_email,work_phone" "returns only id, name, team role, work email and work phone"

for who in b1:buyer b2:seller b3:buyer-agent b4:listing-agent; do
  id="00000000-0000-4000-8000-0000000000${who%%:*}"; label="${who#*:}"
  ok "$(as "$id" "select count(*) from public.profiles where role <> 'Outside user'")" "0" "$label cannot read staff profiles directly"
  ok "$(as "$id" "select string_agg(team_role || '=' || first_name || ' ' || last_name || '|' || coalesce(work_email,'') || '|' || coalesce(work_phone,''), ';' order by team_role) from public.file_cla_team('$D1') where team_role <> 'sender'")" \
     "preprocessor=Pete Preproc|pete@clatitle.test|301-555-0102;processor=Paula Processor|paula@clatitle.test|301-555-0101;sales=Sam Sales|sam@clatitle.test|301-555-0104;tc=Tina Coordinator|tina@clatitle.test|301-555-0103" "$label gets the processor, pre-processor, CLA TC and sales rep with work contact details"
  ok "$(as "$id" "select count(*) from public.file_cla_team('$D1') where first_name in ('Ben','Sally','Bob','Lia','Nora')")" "0" "$label never gets an outside user (agents, buyers, sellers)"
  ok "$(as "$id" "select count(*) from public.file_cla_team('$D1') where first_name = 'Steve'")" "0" "$label does not learn who uploaded a CLA-staff-only document"
  ok "$(as "$id" "select coalesce(string_agg(profile_id::text, ',' order by profile_id::text), '') from public.file_cla_team('$D1') where team_role = 'sender'")" \
     "$(sub "$id" "select coalesce(string_agg(distinct d.uploaded_by::text, ',' order by d.uploaded_by::text), '') from public.documents d where d.deal_id = '$D1' and d.id in (select private.readable_document_ids()) and d.uploaded_by in ($STAFF)")" \
     "$label: sender names only for documents they can already read"
  echo "info: $label sender rows: $(as "$id" "select coalesce(string_agg(first_name, ', ' order by first_name), 'none') from public.file_cla_team('$D1') where team_role = 'sender'")"
  ok "$(as "$id" "select count(*) from public.file_cla_team('$D2')")" "0" "$label gets nothing for a file they are not on"
done
ok "$(as 00000000-0000-4000-8000-0000000000b1 "select count(*) from public.file_cla_team('$D1') where first_name = 'Ada'")" "1" "the buyer sees the name of the CLA staff member who shared a document with them"
ok "$(as 00000000-0000-4000-8000-0000000000b1 "select count(*) from public.file_cla_team('$D1') where first_name = 'Rita' and (work_email is not null or work_phone is not null)")" "0" "a removed login has no contact details"
ok "$(as 00000000-0000-4000-8000-0000000000b9 "select count(*) from public.file_cla_team('$D1')")" "0" "a signed-in person not on the file gets nothing"
ok "$(as 00000000-0000-4000-8000-0000000000b9 "select count(*) from public.file_cla_team(null)")" "0" "no file id: nothing"
ok "$(as 00000000-0000-4000-8000-0000000000a1 "select count(*) from public.file_cla_team('$D1') where team_role = 'sender' and first_name = 'Steve'")" "1" "the processor (staff) sees who uploaded the staff-only document"
ok "$(v -c "set role authenticated; select count(*) from public.file_cla_team('$D1')")" "0" "signed in with no user id: nothing"
if v -c "set role anon; select count(*) from public.file_cla_team('$D1')" >/dev/null 2>&1; then echo "FAIL anon can call file_cla_team"; fail=1; else echo "ok anon cannot call file_cla_team"; fi
q -f "$ROOT/supabase/rollbacks/20261215080000_mf153_file_cla_team.sql"
ok "$(v -c "select count(*) from pg_proc where proname = 'file_cla_team'")" "0" "the rollback removes it"
if [ "$fail" = 0 ]; then echo "mf-153 file cla team sql passed"; else echo "mf-153 file cla team sql FAILED"; exit 1; fi
