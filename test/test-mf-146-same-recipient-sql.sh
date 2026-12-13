#!/bin/sh
# MF-146 same recipient as before. Scratch Postgres only: applies supabase/migrations/20261212160000_mf146_same_recipient.sql on a small
# stand-in schema and checks who gets which answers. Then runs the rollback. Does not connect to hosted TEST.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_mf146_$$
q() { sudo -u postgres psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
cleanup() { sudo -u postgres psql -X -q -d postgres -c "drop database if exists $DB;" >/dev/null 2>&1 || true; }
trap cleanup EXIT
sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB;" -c "create database $DB;"
sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" <<'SQL'
create schema private; create schema extensions;
do $$ begin if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if; end $$;
create function private.effective_uid() returns uuid language sql stable as $f$ select nullif(current_setting('t.uid', true), '')::uuid $f$;
create function private.is_viewing_as() returns boolean language sql stable as $f$ select coalesce(current_setting('t.viewas', true), '') = 'on' $f$;
create table private.agents (id uuid primary key);
create function private.is_agent_for_wire_default(pid uuid) returns boolean language sql stable as $f$ select exists (select 1 from private.agents where id = pid) $f$;
grant usage on schema private to authenticated, anon;
create table public.tasks (id uuid primary key default gen_random_uuid(), owner_profile_id uuid, template_code text, status text, assigned_role text,
  form_data jsonb, completed_at timestamptz, created_at timestamptz default now());
insert into private.agents values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into public.tasks (id, owner_profile_id, template_code, status, assigned_role, form_data, completed_at) values
 ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'commissions', 'done', 'Buyer Agent',
  '{"payout_method":"Wire","bank_name":"Old Bank","account_name":"A Agent","routing":"011000015","account":"123456789","broker_fee":"100"}', now() - interval '9 days'),
 ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'commissions', 'done', 'Listing Agent',
  '{"payout_method":"FedEx overnight","mail_street":"1 Fake St","mail_city":"Rockville","mail_state":"MD","mail_zip":"20850","notes":"private"}', now() - interval '1 day'),
 ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'commissions', 'todo', 'Buyer Agent', '{"payout_method":"Wire","bank_name":"Draft"}', null),
 ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000c', 'commissions', 'done', 'Buyer Agent', '{"payout_method":"Wire","bank_name":"Not an agent"}', now());
SQL
sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$ROOT/supabase/migrations/20261212160000_mf146_same_recipient.sql" >/dev/null
fail=0
check() { if [ "$2" = "$3" ]; then echo "ok $1"; else echo "FAIL $1 (got $2, want $3)"; fail=$((fail+1)); fi; }
as() { q "set t.uid = '$1'; set t.viewas = '$2'; select coalesce(public.get_my_last_commission_payout($3)::text, 'null');" | tail -1; }
A=00000000-0000-0000-0000-00000000000a
check "newest done task wins (FedEx address from either side)" "$(as $A off null)" '{"mail_zip": "20850", "mail_city": "Rockville", "mail_state": "MD", "mail_street": "1 Fake St", "payout_method": "FedEx overnight"}'
check "the open task itself is skipped and other answers (notes, broker fee) are never returned" "$(as $A off "'10000000-0000-0000-0000-000000000002'")" '{"account": "123456789", "routing": "011000015", "bank_name": "Old Bank", "account_name": "A Agent", "payout_method": "Wire"}'
check "View as masks the numbers" "$(as $A on "'10000000-0000-0000-0000-000000000002'")" '{"masked": true, "account": "••••6789", "routing": "••••0015", "bank_name": "Old Bank", "account_name": "A Agent", "payout_method": "Wire"}'
check "an agent with no earlier task gets null" "$(as 00000000-0000-0000-0000-00000000000b off null)" null
check "someone who is not an agent gets null" "$(as 00000000-0000-0000-0000-00000000000c off null)" null
check "anon cannot call it" "$(q "select has_function_privilege('anon', 'public.get_my_last_commission_payout(uuid)', 'execute')")" f
check "signed-in users can call it" "$(q "select has_function_privilege('authenticated', 'public.get_my_last_commission_payout(uuid)', 'execute')")" t
if sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$ROOT/supabase/migrations/20261212160000_mf146_same_recipient.sql" >/dev/null 2>&1; then check "a second apply is refused" applied refused; else check "a second apply is refused" refused refused; fi
sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$ROOT/supabase/rollbacks/20261212160000_mf146_same_recipient.sql" >/dev/null
check "rollback drops it" "$(q "select to_regprocedure('public.get_my_last_commission_payout(uuid)') is null")" t
if [ $fail -ne 0 ]; then echo "$fail failed"; exit 1; fi
echo "all passed"
