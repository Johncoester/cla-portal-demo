#!/bin/bash
# MF-153 + MF-160: public.file_cla_team(p_deal) and public.file_doc_senders(p_deal, p_uploaders). Disposable local Postgres only. Does not connect to TEST and does not use its data.
# Tables and private helpers come from test/sql/mf153-helpers.sql (TEST columns and function bodies, Dec 15 2026). Checks who gets
# rows: buyer, seller, buyer's agent, listing agent, CLA processor, a Sales Person and a Preprocessor not on the file, demo scope, View-as,
# a signed-in person not on the file, and anon. Ends with a timing run on one large file (fake rows).
# Fixture caveat: test/sql/mf153-helpers.sql is a read-only copy of TEST's can_access_deal, readable_document_ids, document_readable and
# their helpers. Refresh it if any of those change on TEST.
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
-- Rule 27 review additions: Rita (removed) is also a sales person on d1 (a team row); a demo file d4 with a demo processor; Dee, demo.
insert into public.deal_sales_people (deal_id, sales_id) values ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000a7');
insert into public.profiles (id, role, status, is_admin, is_demo, first_name, last_name, email, phone) values
 ('00000000-0000-4000-8000-0000000000a8', 'Processor', 'active', false, true, 'Dee', 'Demo', 'dee@clatitle.test', '301-555-0108');
insert into public.deals (id, status, is_demo, processor_id, file_number) values
 ('00000000-0000-4000-8000-0000000000d4', 'Open', true, '00000000-0000-4000-8000-0000000000a8', 'MD-26-00199');
SQL
q -f "$ROOT/supabase/migrations/20261215080000_mf153_file_cla_team.sql"
q -f "$ROOT/supabase/migrations/20261215080000_mf153_file_cla_team.sql"   # running it again is fine

fail=0
ok() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3 (got '$1', want '$2')"; fail=1; fi; }
sub() { local who="$1"; shift; v -c "set request.jwt.claim.sub = '$who'; $*"; }
as() { local who="$1"; shift; v -c "set role authenticated; set request.jwt.claim.sub = '$who'; $*"; }
A=00000000-0000-4000-8000-0000000000
D1=${A}d1; D2=${A}d2; D4=${A}d4
ASK="array['${A}e1','${A}e2','${A}e3','${A}e4','${A}a9']::uuid[]"   # the documents on d1 (plus one id that is not a document)
STAFF="'${A}a5','${A}a6','${A}a7'"
TEAM="preprocessor=Pete Preproc|pete@clatitle.test|301-555-0102;processor=Paula Processor|paula@clatitle.test|301-555-0101;sales=Rita Removed||;sales=Sam Sales|sam@clatitle.test|301-555-0104;tc=Tina Coordinator|tina@clatitle.test|301-555-0103"
team() { as "$1" "select coalesce(string_agg(team_role || '=' || first_name || ' ' || last_name || '|' || coalesce(work_email,'') || '|' || coalesce(work_phone,''), ';' order by team_role, first_name), '') from public.file_cla_team('$2')"; }

ok "$(v -c "select array_to_string(proargnames, ',') from pg_proc where proname = 'file_cla_team'")" "p_deal,profile_id,first_name,last_name,team_role,work_email,work_phone" "team read returns only id, name, team role, work email and work phone"
ok "$(v -c "select array_to_string(proargnames, ',') from pg_proc where proname = 'file_doc_senders'")" "p_deal,p_documents,profile_id,first_name,last_name,team_role" "sender read returns names only (no email or phone)"
ok "$(v -c "select count(*) from pg_proc where proname = 'file_cla_team' and prosrc ~ '(readable_document_ids|document_readable|documents)'")" "0" "the Overview read never walks documents"

for who in b1:buyer b2:seller b3:buyer-agent b4:listing-agent; do
  id="${A}${who%%:*}"; label="${who#*:}"
  ok "$(as "$id" "select count(*) from public.profiles where role <> 'Outside user'")" "0" "$label cannot read staff profiles directly"
  ok "$(team "$id" "$D1")" "$TEAM" "$label gets the processor, pre-processor, CLA TC and sales reps with work contact details (removed sales rep: name, no contact)"
  ok "$(as "$id" "select count(*) from public.file_cla_team('$D1') where first_name in ('Ben','Sally','Bob','Lia','Nora','Ada','Steve')")" "0" "$label: team read has no outside users and no document senders"
  ok "$(as "$id" "select coalesce(string_agg(profile_id::text, ',' order by profile_id::text), '') from public.file_doc_senders('$D1', $ASK)")" \
     "$(sub "$id" "select coalesce(string_agg(distinct d.uploaded_by::text, ',' order by d.uploaded_by::text), '') from public.documents d where d.deal_id = '$D1' and d.id in (select private.readable_document_ids()) and d.uploaded_by in ($STAFF)")" \
     "$label: sender names are exactly the CLA uploaders of documents they can already read (same answer as readable_document_ids)"
  ok "$(as "$id" "select count(*) from public.file_doc_senders('$D1', $ASK) where first_name in ('Steve','Lia')")" "0" "$label: no staff-only uploader, no outside user"
  ok "$(as "$id" "select count(*) from public.file_doc_senders('$D1', array['${A}e2']::uuid[])")" "0" "$label: asking about the staff-only document by id gives nothing"
  ok "$(as "$id" "select count(*) from public.file_doc_senders('$D1', null)")" "0" "$label: no document ids, nothing"
  ok "$(as "$id" "select count(*) from public.file_cla_team('$D2')") $(as "$id" "select count(*) from public.file_doc_senders('$D2', $ASK)")" "0 0" "$label gets nothing for a file they are not on"
done
ok "$(as ${A}b1 "select string_agg(first_name || ':' || team_role, ',' order by first_name) from public.file_doc_senders('$D1', $ASK)")" "Ada:sender,Rita:sales" "buyer: sender names with their role on the file (Rita is also a sales rep)"
ok "$(as ${A}b9 "select count(*) from public.file_cla_team('$D1')") $(as ${A}b9 "select count(*) from public.file_doc_senders('$D1', $ASK)")" "0 0" "a signed-in person not on the file gets nothing"
ok "$(as ${A}b9 "select count(*) from public.file_cla_team(null)")" "0" "no file id: nothing"
ok "$(as ${A}a4 "select count(*) from public.file_cla_team('$D2')") $(as ${A}a4 "select count(*) from public.file_doc_senders('$D2', $ASK)")" "0 0" "a Sales Person not on the file gets nothing"
ok "$(as ${A}a4 "select count(*) from public.file_cla_team('$D1')")" "5" "the Sales Person on the file gets the team"
ok "$(as ${A}a2 "select count(*) from public.file_cla_team('$D4')")" "0" "a Preprocessor (not demo) gets nothing for a demo file"
ok "$(as ${A}a2 "select count(*) from public.file_cla_team('$D2')")" "1" "a Preprocessor not on a real file gets its team, the same as the file page (Preprocessors open every file in their demo scope)"
ok "$(as ${A}a1 "select count(*) from public.file_cla_team('$D4')") $(as ${A}a1 "select count(*) from public.file_doc_senders('$D4', $ASK)")" "0 0" "demo scope: a real processor gets nothing for a demo file"
ok "$(as ${A}a8 "select count(*) from public.file_cla_team('$D1')")" "0" "demo scope: a demo processor gets nothing for a real file"
ok "$(as ${A}a8 "select string_agg(first_name, ',') from public.file_cla_team('$D4')")" "Dee" "demo scope: the demo processor gets the demo file's team"
ok "$(as ${A}a1 "select count(*) from public.file_doc_senders('$D1', $ASK) where first_name = 'Steve'")" "1" "the processor (staff) gets the staff-only uploader's name"
# View-as: Ada (Super admin) views as Ben (buyer). The reads answer for Ben: his file's team, nothing for a file Ben is not on, and no staff-only uploader.
q -c "insert into private.view_as_sessions (actor_id, target_id, expires_at) values ('${A}a5', '${A}b1', now() + interval '1 hour')"
ok "$(as ${A}a5 "select count(*) from public.file_cla_team('$D2')")" "0" "View-as Ben: nothing for a file Ben is not on (Ada alone would see it)"
ok "$(team ${A}a5 "$D1")" "$TEAM" "View-as Ben: Ben's file team"
ok "$(as ${A}a5 "select count(*) from public.file_doc_senders('$D1', $ASK) where first_name = 'Steve'")" "0" "View-as Ben: no staff-only uploader"
q -c "update private.view_as_sessions set stopped_at = now()"
ok "$(as ${A}a5 "select count(*) from public.file_cla_team('$D2')")" "1" "after View-as stops, Ada (admin) gets the team again"
ok "$(v -c "set role authenticated; select count(*) from public.file_cla_team('$D1')")" "0" "signed in with no user id: nothing"
if v -c "set role anon; select count(*) from public.file_cla_team('$D1')" >/dev/null 2>&1; then echo "FAIL anon can call file_cla_team"; fail=1; else echo "ok anon cannot call file_cla_team"; fi
if v -c "set role anon; select count(*) from public.file_doc_senders('$D1', $ASK)" >/dev/null 2>&1; then echo "FAIL anon can call file_doc_senders"; fail=1; else echo "ok anon cannot call file_doc_senders"; fi

# Timing (fake rows, local Postgres, basic indexes only; TEST will differ): one file with 6,000 documents (5,000 from the buyer's agent,
# 900 CLA-staff-only from Steve, 100 for everyone from Ada; plus 4,000 CLA-staff-only from Ada first, the worst case for the 50-document cap) and 20,000 documents on 400 other files.
if [ "${MF153_TIMING:-1}" = 1 ]; then
q <<'SQL' >/dev/null
create index on public.documents (deal_id, uploaded_by); create index on public.documents (deal_id); create index on public.deal_participants (deal_id);
create index on public.deal_participants (contact_id); create index on public.contacts (profile_id); create index on public.deal_sales_people (deal_id);
insert into public.documents (id, deal_id, name, visibility, uploaded_by, created_at, wire_instructions, shared_with_client, shared_with_seller)
select gen_random_uuid(), '00000000-0000-4000-8000-0000000000d1', 'big-' || g, case when g <= 900 then 'staff' else 'all' end,
       case when g <= 900 then '00000000-0000-4000-8000-0000000000a6'::uuid when g <= 1000 then '00000000-0000-4000-8000-0000000000a5'::uuid else '00000000-0000-4000-8000-0000000000b3'::uuid end,
       now() - (g || ' minutes')::interval, false, false, false from generate_series(1, 6000) g;
insert into public.documents (id, deal_id, name, visibility, uploaded_by, created_at, wire_instructions, shared_with_client, shared_with_seller)
select gen_random_uuid(), '00000000-0000-4000-8000-0000000000d1', 'ada-staff-' || g, 'staff', '00000000-0000-4000-8000-0000000000a5', now() + interval '1 day', false, false, false from generate_series(1, 4000) g;
insert into public.deals (id, status, is_demo, processor_id, file_number)
select ('00000000-0000-4000-9000-' || lpad(g::text, 12, '0'))::uuid, 'Open', false, '00000000-0000-4000-8000-0000000000a1', 'MD-26-9' || g from generate_series(1, 400) g;
insert into public.documents (id, deal_id, name, visibility, uploaded_by, created_at, wire_instructions, shared_with_client, shared_with_seller)
select gen_random_uuid(), ('00000000-0000-4000-9000-' || lpad((1 + g % 400)::text, 12, '0'))::uuid, 'other-' || g, 'all', '00000000-0000-4000-8000-0000000000a1', now(), false, false, false from generate_series(1, 20000) g;
analyze;
SQL
  t() { "$PSQL" -X -q -t -A -v ON_ERROR_STOP=1 -c "set role ${3:-authenticated}; set request.jwt.claim.sub = '$1'; explain (analyze, format json) $2" | python3 -c 'import json,sys; print(round(json.load(sys.stdin)[0]["Execution Time"], 1))'; }
  PAGE=$(v -c "select '{' || string_agg(id::text, ',') || '}' from (select id from public.documents where deal_id = '$D1' order by created_at desc limit 100) z")
  for who in b1:buyer b3:buyer-agent a1:processor; do id="${A}${who%%:*}"; label="${who#*:}"
    t "$id" "select * from public.file_cla_team('$D1')" >/dev/null   # warm
    echo "timing $label: file_cla_team $(t "$id" "select * from public.file_cla_team('$D1')") ms; file_doc_senders (a 100-row Documents page) $(t "$id" "select * from public.file_doc_senders('$D1', '$PAGE'::uuid[])") ms; old shape (team plus document walk) $(t "$id" "select count(*) from private.readable_document_ids() r join public.documents x on x.id = r where x.deal_id = '$D1'" postgres) ms"
  done
fi
q -f "$ROOT/supabase/rollbacks/20261215080000_mf153_file_cla_team.sql"
ok "$(v -c "select count(*) from pg_proc where proname in ('file_cla_team', 'file_doc_senders')")" "0" "the rollback removes both"
if [ "$fail" = 0 ]; then echo "mf-153 file cla team sql passed"; else echo "mf-153 file cla team sql FAILED"; exit 1; fi
