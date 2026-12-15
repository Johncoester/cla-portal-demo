#!/bin/bash
# MF-156b: the database no longer sends the other side's scheduling columns, the file's agreed closing or the other side's settlement agent
# to a Client-Buyer-only or Client-Seller-only login. Disposable local Postgres only; does not connect to TEST and uses no TEST data.
# Fixture: test/sql/mf156b-helpers.sql (TEST columns and helper bodies, read-only copy, Dec 15 2026). Refresh it if can_access_deal,
# linked_agent_roles, my_contact_id, effective_uid, viewer_is_demo or the deals columns change on TEST.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DATA="$(mktemp -d "${TMPDIR:-/tmp}/cla-mf156b-XXXXXX")"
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
D1=${A}d1; D2=${A}d2; D4=${A}d4
as() { v -c "begin; set local role authenticated; set local request.jwt.claim.sub = '$1'; $2; commit;" 2>&1 | sed -n '1p'; }
asanon() { v -c "begin; set local role anon; $1; commit;" 2>&1 | sed -n '1p'; }

q <<'SQL'
create schema auth; create schema private; create schema extensions;
create role authenticated nologin; create role anon nologin;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to authenticated, anon;
SQL
PGOPTIONS="-c check_function_bodies=off" q -f "$ROOT/test/sql/mf156b-helpers.sql" >/dev/null
q <<'SQL'
-- as on TEST: authenticated has the table privileges, RLS decides the rows
alter table public.deals enable row level security;
grant select, insert, update on public.deals to authenticated;
create policy deals_select on public.deals for select to authenticated using (private.can_access_deal(id));
create policy deals_update on public.deals for update to authenticated using (private.me_role() in ('Processor', 'Preprocessor') or private.is_admin());
insert into public.profiles (id, role, status, is_admin, is_demo, first_name, last_name) values
 ('00000000-0000-4000-8000-0000000000a1', 'Processor', 'active', false, false, 'Paula', 'Processor'),
 ('00000000-0000-4000-8000-0000000000a4', 'Sales Person', 'active', false, false, 'Sam', 'Sales'),
 ('00000000-0000-4000-8000-0000000000a5', 'Super admin', 'active', true, false, 'Ada', 'Admin'),
 ('00000000-0000-4000-8000-0000000000a8', 'Processor', 'active', false, true, 'Dee', 'Demo'),
 ('00000000-0000-4000-8000-0000000000b1', 'Outside user', 'active', false, false, 'Ben', 'Buyer'),
 ('00000000-0000-4000-8000-0000000000b2', 'Outside user', 'active', false, false, 'Sally', 'Seller'),
 ('00000000-0000-4000-8000-0000000000b3', 'Outside user', 'active', false, false, 'Bob', 'Buyeragent'),
 ('00000000-0000-4000-8000-0000000000b4', 'Outside user', 'active', false, false, 'Lia', 'Listingagent'),
 ('00000000-0000-4000-8000-0000000000b5', 'Outside user', 'active', false, false, 'Sid', 'Selfrep'),
 ('00000000-0000-4000-8000-0000000000b9', 'Outside user', 'active', false, false, 'Nora', 'Notonfile');
insert into public.contacts (id, profile_id, first_name, last_name) values
 ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000b1', 'Ben', 'Buyer'),
 ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000b2', 'Sally', 'Seller'),
 ('00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000b3', 'Bob', 'Buyeragent'),
 ('00000000-0000-4000-8000-0000000000c4', '00000000-0000-4000-8000-0000000000b4', 'Lia', 'Listingagent'),
 ('00000000-0000-4000-8000-0000000000c5', '00000000-0000-4000-8000-0000000000b5', 'Sid', 'Selfrep'),
 ('00000000-0000-4000-8000-0000000000c9', '00000000-0000-4000-8000-0000000000b9', 'Nora', 'Notonfile');
insert into public.deals (id, status, is_demo, processor_id, file_number, closing_date, closing_time, scheduled_at, scheduled_location, closing_manual_street,
   scheduling_processor_notes, sched_buyer_date, sched_buyer_time, sched_buyer_street, sched_seller_date, sched_seller_time, sched_seller_street,
   buyer_signing_date, seller_signing_date, settlement_agent_name, seller_settlement_agent_name, seller_settlement_agent_phone) values
 ('00000000-0000-4000-8000-0000000000d1', 'Open', false, '00000000-0000-4000-8000-0000000000a1', 'MD-26-00156', '2027-01-15', '11:00', '2027-01-15 11:00', 'CLA office', '1 Agreed Way',
   'call the seller first', '2027-01-12', '10:00', '1 Buyer Way', '2027-01-14', '15:30', '9 Seller Ct',
   '2027-01-12', '2027-01-14', 'Nora Notary', 'Sam Seller-Notary', '301-555-0199'),
 ('00000000-0000-4000-8000-0000000000d2', 'Open', false, '00000000-0000-4000-8000-0000000000a1', 'MD-26-00157', null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null),
 ('00000000-0000-4000-8000-0000000000d4', 'Open', true, '00000000-0000-4000-8000-0000000000a8', 'MD-26-00199', null, '09:00', null, null, null, null, null, null, null, null, null, null, null, null, null, null, null);
insert into public.deal_participants (id, deal_id, contact_id, role) values
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c1', 'Client-Buyer'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c2', 'Client-Seller'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c3', 'Buyer Agent'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c4', 'Listing Agent'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c5', 'Client-Buyer'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c5', 'Buyer Agent'),
 (gen_random_uuid(), '00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000c2', 'Client-Buyer');
SQL
# before: a buyer reads the seller's date and the agreed closing straight from deals
ok "$(as ${A}b1 "select sched_seller_date || '|' || scheduled_at from public.deals where id = '$D1'")" "2027-01-14|2027-01-15 11:00:00" "before: the buyer can read the seller's date and the agreed closing"
q -f "$ROOT/supabase/migrations/20261215100000_mf156b_deal_schedule_columns.sql"
q -f "$ROOT/supabase/migrations/20261215100000_mf156b_deal_schedule_columns.sql"
keys() { as "$1" "select coalesce(string_agg(k, ',' order by k), '') from public.deal_schedule_fields(array['$2']::uuid[]) f, jsonb_object_keys(f.fields) k"; }
nkeys() { as "$1" "select count(*) from public.deal_schedule_fields(array['$2']::uuid[]) f, jsonb_object_keys(f.fields) k"; }
val() { as "$1" "select coalesce(f.fields->>'$3', '-') from public.deal_schedule_fields(array['$2']::uuid[]) f"; }
for who in b1 b2 b3 b4 a1; do
  ok "$(as ${A}$who "select count(*) from public.deals where id = '$D1' and scheduled_at is not null" | grep -c 'permission denied')" "1" "$who: reading deals.scheduled_at directly is refused"
  ok "$(as ${A}$who "select sched_seller_date from public.deals where id = '$D1'" | grep -c 'permission denied')" "1" "$who: reading deals.sched_seller_date directly is refused"
done
ok "$(as ${A}b1 "select file_number || '|' || closing_date from public.deals where id = '$D1'")" "MD-26-00156|2027-01-15" "buyer: the other deals columns still read"
ok "$(as ${A}b1 "select * from public.deals" | grep -c 'permission denied')" "1" "select * on deals is refused (the client lists its columns)"
# buyer
ok "$(nkeys ${A}b1 $D1)" "28" "buyer: 28 own-side columns"
ok "$(keys ${A}b1 $D1 | tr ',' '\n' | grep -c 'seller\|scheduled\|closing_\|processor_notes')" "0" "buyer: no seller, agreed-closing or processor-notes keys"
ok "$(val ${A}b1 $D1 sched_buyer_date)|$(val ${A}b1 $D1 sched_buyer_street)|$(val ${A}b1 $D1 settlement_agent_name)" "2027-01-12|1 Buyer Way|Nora Notary" "buyer: own date, place and settlement agent"
ok "$(val ${A}b1 $D1 sched_seller_date)|$(val ${A}b1 $D1 scheduled_at)|$(val ${A}b1 $D1 closing_time)|$(val ${A}b1 $D1 seller_settlement_agent_phone)" "-|-|-|-" "buyer: no seller date, agreed closing, closing time or seller notary phone"
# seller
ok "$(nkeys ${A}b2 $D1)" "28" "seller: 28 own-side columns"
ok "$(keys ${A}b2 $D1 | tr ',' '\n' | grep -v '^seller_' | grep -c 'buyer\|scheduled\|closing_\|processor_notes\|^settlement_agent')" "0" "seller: no buyer, agreed-closing or buyer notary keys"
ok "$(val ${A}b2 $D1 sched_seller_date)|$(val ${A}b2 $D1 seller_settlement_agent_name)|$(val ${A}b2 $D1 sched_buyer_date)|$(val ${A}b2 $D1 settlement_agent_name)" "2027-01-14|Sam Seller-Notary|-|-" "seller: own details only"
ok "$(val ${A}b2 $D2 sched_buyer_date)|$(nkeys ${A}b2 $D2)" "-|28" "seller is the buyer on d2: buyer-side columns there (per file)"
ok "$(keys ${A}b2 $D2 | tr ',' '\n' | grep -c '^sched_buyer_')" "13" "seller-as-buyer on d2: the buyer's sched columns"
# agents, self-rep, staff
for who in b3:buyer-agent b4:listing-agent b5:client-and-agent a1:processor a5:admin; do
  id="${A}${who%%:*}"; label="${who#*:}"
  ok "$(nkeys $id $D1)" "69" "$label: all 69 scheduling columns, as today"
  ok "$(val $id $D1 scheduled_at)|$(val $id $D1 sched_seller_date)|$(val $id $D1 sched_buyer_date)" "2027-01-15T11:00:00|2027-01-14|2027-01-12" "$label: agreed closing and both sides"
done
ok "$(nkeys ${A}a4 $D1)" "0" "Sales Person not on the file: nothing"
ok "$(nkeys ${A}b9 $D1)" "0" "user not on the file: nothing"
ok "$(nkeys '' $D1)" "0" "no user id: nothing"
ok "$(nkeys ${A}a8 $D1)|$(nkeys ${A}a8 $D4)|$(nkeys ${A}a1 $D4)" "0|69|0" "demo scope both ways"
ok "$(as ${A}b1 "select count(*) from public.deal_schedule_fields(null)")" "0" "null ids: nothing"
# view-as
q -c "insert into private.view_as_sessions (actor_id, target_id, started_at, expires_at) values ('${A}a5', '${A}b1', now(), now() + interval '1 hour')"
ok "$(nkeys ${A}a5 $D1)|$(val ${A}a5 $D1 sched_seller_date)" "28|-" "view-as Ada -> buyer Ben: the buyer's columns only"
q -c "update private.view_as_sessions set stopped_at = now()"
ok "$(nkeys ${A}a5 $D1)" "69" "after stop: all again"
# writes are unchanged
ok "$(as ${A}a1 "update public.deals set sched_seller_time = '16:00', closing_time = '12:00' where id = '$D1'" | grep -c 'denied')" "0" "processor still updates the hidden columns"
ok "$(v -c "select sched_seller_time || '|' || closing_time from public.deals where id = '$D1'")" "16:00|12:00" "the update landed"
# anon
ok "$(asanon "select public.deal_schedule_fields(array['$D1']::uuid[])" | grep -c 'permission denied')" "1" "anon cannot call the read"
ok "$(asanon "select file_number from public.deals" | grep -c 'permission denied')" "1" "anon cannot read deals"
ok "$(v -c "select prosecdef from pg_proc where oid = 'public.deal_schedule_fields(uuid[])'::regprocedure")" "t" "security definer"
# timing: 1,000 files read by a processor (the list view)
q -c "insert into public.deals (id, status, is_demo, processor_id, file_number, scheduled_at) select gen_random_uuid(), 'Open', false, '${A}a1', 'T-' || g, now() from generate_series(1, 3000) g"
ids=$(v -c "select '{' || string_agg(id::text, ',') || '}' from (select id from public.deals where file_number like 'T-%' limit 1000) z")
ms=$(as ${A}a1 "select round(extract(epoch from (clock_timestamp() - s)) * 1000, 1) from (select clock_timestamp() s) x, lateral (select count(*) from public.deal_schedule_fields('$ids'::uuid[])) y")
echo "timing processor, 1000 files: $ms ms"
ms=$(as ${A}b1 "select round(extract(epoch from (clock_timestamp() - s)) * 1000, 1) from (select clock_timestamp() s) x, lateral (select count(*) from public.deal_schedule_fields(array['$D1','$D2']::uuid[])) y")
echo "timing buyer, own files: $ms ms"
q -f "$ROOT/supabase/rollbacks/20261215100000_mf156b_deal_schedule_columns.sql"
ok "$(as ${A}b1 "select sched_seller_date from public.deals where id = '$D1'")" "2027-01-14" "rollback: columns readable again"
ok "$(v -c "select count(*) from pg_proc where proname = 'deal_schedule_fields'")" "0" "rollback: the read is gone"
if [ "$fails" -ne 0 ]; then echo "mf-156b sql: $fails failed"; exit 1; fi
echo "mf-156b schedule columns sql passed"
