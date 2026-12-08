#!/bin/sh
# MF-130 agent wire default. Disposable database only: applies supabase/migrations/20261208050000_mf130_agent_wire_default.sql
# on a small stand-in schema and checks who can read and write the saved default. Then runs the rollback.
# Does not connect to the hosted TEST project and does not use its data.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_mf130_$$
psql_super() { sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
cleanup() { sudo -u postgres psql -X -q -d postgres -c "drop database if exists $DB;" >/dev/null 2>&1 || true; }
trap cleanup EXIT
sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB;" -c "create database $DB;"
psql_super <<'SQL'
create schema if not exists auth;
create schema if not exists private;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
end $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public, private to authenticated;
grant execute on function auth.uid() to authenticated;
create or replace function private.effective_uid() returns uuid language sql stable as $$ select auth.uid() $$;
create or replace function private.is_viewing_as() returns boolean language sql stable as $$ select coalesce(current_setting('test.viewing_as', true), '') = 'on' $$;
grant execute on function private.is_viewing_as() to authenticated;
grant execute on function private.effective_uid() to authenticated;
create table public.profiles (id uuid primary key, role text not null, removed_at timestamptz, status text not null default 'active');
create table public.contacts (id uuid primary key default gen_random_uuid(), profile_id uuid, contact_type text);
create table public.agent_profiles (profile_id uuid primary key);
insert into public.profiles (id, role, removed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'Outside user', null),
  ('00000000-0000-0000-0000-0000000000a2', 'Outside user', null),
  ('00000000-0000-0000-0000-0000000000b1', 'Outside user', null),
  ('00000000-0000-0000-0000-0000000000b2', 'Outside user', null),
  ('00000000-0000-0000-0000-0000000000c1', 'Processor', null),
  ('00000000-0000-0000-0000-0000000000d1', 'Outside user', now()),
  ('00000000-0000-0000-0000-0000000000d2', 'Outside user', null);
insert into public.contacts (profile_id, contact_type) values
  ('00000000-0000-0000-0000-0000000000a1', 'realtor'), ('00000000-0000-0000-0000-0000000000b1', 'buyer_seller'),
  ('00000000-0000-0000-0000-0000000000d1', 'realtor');
insert into public.contacts (profile_id, contact_type) values ('00000000-0000-0000-0000-0000000000d2', 'realtor');
update public.profiles set status = 'disabled' where id = '00000000-0000-0000-0000-0000000000d2';
insert into public.agent_profiles (profile_id) values ('00000000-0000-0000-0000-0000000000a2');
SQL
psql_super -f "$ROOT/supabase/migrations/20261208050000_mf130_agent_wire_default.sql"
if psql_super -f "$ROOT/supabase/migrations/20261208050000_mf130_agent_wire_default.sql" >/dev/null 2>&1; then echo "FAIL a second apply was accepted"; exit 1; fi
echo "ok a second apply is refused"
as() { # as <uid> <sql>
  sudo -u postgres psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$DB" -c "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false); $2" | tail -n +2
}
A1=00000000-0000-0000-0000-0000000000a1; A2=00000000-0000-0000-0000-0000000000a2; B1=00000000-0000-0000-0000-0000000000b1; B2=00000000-0000-0000-0000-0000000000b2; C1=00000000-0000-0000-0000-0000000000c1; D1=00000000-0000-0000-0000-0000000000d1; D2=00000000-0000-0000-0000-0000000000d2
fails=0
check() { if [ "$2" = "$3" ]; then echo "ok $1"; else echo "FAIL $1 (got '$2', want '$3')"; fails=$((fails+1)); fi; }
errs() { # errs <uid> <sql> -> yes if it raised
  if sudo -u postgres psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$DB" -c "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false); $2" >/dev/null 2>&1; then echo no; else echo yes; fi; }
GOOD="select public.save_my_wire_default('{\"bankName\":\"First Bank\",\"accountName\":\"Pat Agent\",\"routing\":\"021000021\",\"account\":\"123456789\"}'::jsonb)"
check "nothing saved yet reads as nothing" "$(as $A1 "select coalesce(public.get_my_wire_default()::text, 'null')")" "null"
as $A1 "$GOOD" >/dev/null
check "the agent reads their own saved default" "$(as $A1 "select public.get_my_wire_default() ->> 'bankName' || '|' || (public.get_my_wire_default() ->> 'account')")" "First Bank|123456789"
as $A2 "$GOOD" >/dev/null; as $A2 "select public.clear_my_wire_default()" >/dev/null
check "an agent known only by an agent profile can save and clear"  "ok" "ok"
check "another agent sees nothing" "$(as $A2 "select coalesce(public.get_my_wire_default()::text, 'null')")" "null"
check "a buyer (outside login, buyer contact) sees nothing" "$(as $B1 "select coalesce(public.get_my_wire_default()::text, 'null')")" "null"
check "an outside login with no contact and no agent profile cannot save one" "$(errs $B2 "$GOOD")" "yes"
check "a processor sees nothing" "$(as $C1 "select coalesce(public.get_my_wire_default()::text, 'null')")" "null"
check "a buyer (outside login, buyer contact) cannot save one" "$(errs $B1 "$GOOD")" "yes"
check "a processor cannot save one" "$(errs $C1 "$GOOD")" "yes"
check "a removed agent cannot save one" "$(errs $D1 "$GOOD")" "yes"
check "a disabled agent cannot save one" "$(errs $D2 "$GOOD")" "yes"
check "a disabled agent reads nothing" "$(as $D2 "select coalesce(public.get_my_wire_default()::text, 'null')")" "null"
check "a disabled agent reads nothing from the masked read" "$(as $D2 "select coalesce(public.get_my_wire_default_masked()::text, 'null')")" "null"
check "the agent reads their own saved default in full" "$(as $A1 "select (public.get_my_wire_default() ->> 'routing') || '|' || (public.get_my_wire_default() ->> 'account') || '|' || coalesce(public.get_my_wire_default() ->> 'masked', 'none')")" "021000021|123456789|none"
check "while viewing as the agent, the read is masked (last 4 only)" "$(as $A1 "set test.viewing_as = 'on'; select (public.get_my_wire_default() ->> 'routing') || '|' || (public.get_my_wire_default() ->> 'account') || '|' || (public.get_my_wire_default() ->> 'masked')")" "••••0021|••••6789|true"
check "the masked read (profile page) is masked" "$(as $A1 "select (public.get_my_wire_default_masked() ->> 'bankName') || '|' || (public.get_my_wire_default_masked() ->> 'routing') || '|' || (public.get_my_wire_default_masked() ->> 'account')")" "First Bank|••••0021|••••6789"
check "the masked read gives another agent nothing" "$(as $A2 "select coalesce(public.get_my_wire_default_masked()::text, 'null')")" "null"
check "the masked read gives a processor nothing" "$(as $C1 "select coalesce(public.get_my_wire_default_masked()::text, 'null')")" "null"
check "saving while viewing as the agent is refused (View as is read-only)" "$(errs $A1 "set test.viewing_as = 'on'; $GOOD")" "yes"
check "clearing while viewing as the agent is refused" "$(errs $A1 "set test.viewing_as = 'on'; select public.clear_my_wire_default()")" "yes"
check "the table cannot be read directly" "$(errs $A1 "select * from public.agent_wire_default")" "yes"
check "the table cannot be written directly" "$(errs $A1 "insert into public.agent_wire_default (profile_id, bank_name, account_name, routing, account) values ('$A1', 'x', 'y', '021000021', '1234')")" "yes"
check "anon cannot run the read function" "$(sudo -u postgres psql -X -q -t -A -d "$DB" -c "set role anon; select public.get_my_wire_default()" >/dev/null 2>&1 && echo no || echo yes)" "yes"
check "anon cannot run the masked read" "$(sudo -u postgres psql -X -q -t -A -d "$DB" -c "set role anon; select public.get_my_wire_default_masked()" >/dev/null 2>&1 && echo no || echo yes)" "yes"
check "anon cannot run clear" "$(sudo -u postgres psql -X -q -t -A -d "$DB" -c "set role anon; select public.clear_my_wire_default()" >/dev/null 2>&1 && echo no || echo yes)" "yes"
check "a bad routing number is refused" "$(errs $A2 "select public.save_my_wire_default('{\"bankName\":\"B\",\"accountName\":\"N\",\"routing\":\"021000022\",\"account\":\"123456789\"}'::jsonb)")" "yes"
check "a short account number is refused" "$(errs $A2 "select public.save_my_wire_default('{\"bankName\":\"B\",\"accountName\":\"N\",\"routing\":\"021000021\",\"account\":\"123\"}'::jsonb)")" "yes"
check "a blank bank name is refused" "$(errs $A2 "select public.save_my_wire_default('{\"bankName\":\"  \",\"accountName\":\"N\",\"routing\":\"021000021\",\"account\":\"123456789\"}'::jsonb)")" "yes"
check "nothing was stored by the refused saves" "$(psql_super -t -A -c "select count(*) from public.agent_wire_default")" "1"
as $A1 "select public.save_my_wire_default('{\"bankName\":\"Second Bank\",\"accountName\":\"Pat Agent\",\"routing\":\"021000021\",\"account\":\"987654321\"}'::jsonb)" >/dev/null
check "saving again replaces the default (still one row)" "$(psql_super -t -A -c "select count(*) || '|' || max(bank_name) from public.agent_wire_default")" "1|Second Bank"
as $A1 "select public.clear_my_wire_default()" >/dev/null
check "clearing removes it" "$(as $A1 "select coalesce(public.get_my_wire_default()::text, 'null')")" "null"
psql_super -f "$ROOT/supabase/rollbacks/20261208050000_mf130_agent_wire_default.sql"
check "the rollback removes the table and functions" "$(psql_super -t -A -c "select (to_regclass('public.agent_wire_default') is null)::text || (to_regprocedure('public.get_my_wire_default()') is null)::text || (to_regprocedure('private.is_agent_for_wire_default(uuid)') is null)::text || (to_regprocedure('public.get_my_wire_default_masked()') is null)::text")" "truetruetruetrue"
if [ "$fails" -gt 0 ]; then echo "$fails failed"; exit 1; fi
echo "all passed"
