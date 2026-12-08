#!/bin/sh
# MF-122 agent task notes. Disposable database only: applies supabase/migrations/20261208060000_mf122_agent_task_notes.sql on a small
# stand-in schema and checks who can read and write a note. Then runs the rollback. Does not connect to the hosted TEST project.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_mf122_$$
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
create table public.profiles (id uuid primary key, role text not null);
create table public.tasks (id uuid primary key, deal_id uuid not null, assigned_role text not null, status text not null default 'todo', owner_profile_id uuid);
create table public.activity_log (id bigserial primary key, deal_id uuid, actor_id uuid, action text, entity text, entity_id uuid, detail text);
create table public.deal_access (deal_id uuid, profile_id uuid);
create or replace function private.effective_uid() returns uuid language sql stable as $$ select auth.uid() $$;
create or replace function private.is_viewing_as() returns boolean language sql stable as $$ select coalesce(current_setting('test.viewing_as', true), '') = 'on' $$;
create or replace function private.is_staffish() returns boolean language sql stable security definer set search_path to pg_catalog, public as $$
  select coalesce((select role in ('Processor', 'Admin', 'Sales Person', 'Transaction Coordinator') from public.profiles where id = auth.uid()), false) $$;
create or replace function private.can_access_deal(d uuid) returns boolean language sql stable security definer set search_path to pg_catalog, public as $$
  select exists (select 1 from public.deal_access a where a.deal_id = d and a.profile_id = auth.uid()) $$;
create or replace function private.log_activity(p_deal uuid, p_action text, p_entity text, p_id uuid, p_detail text) returns void language sql security definer set search_path to pg_catalog, public as $$
  insert into public.activity_log (deal_id, actor_id, action, entity, entity_id, detail) values (p_deal, auth.uid(), p_action, p_entity, p_id, left(p_detail, 300)) $$;
grant execute on function private.effective_uid(), private.is_viewing_as(), private.is_staffish(), private.can_access_deal(uuid), private.log_activity(uuid, text, text, uuid, text) to authenticated;
insert into public.profiles values
  ('00000000-0000-0000-0000-0000000000a1', 'Outside user'), ('00000000-0000-0000-0000-0000000000a2', 'Outside user'),
  ('00000000-0000-0000-0000-0000000000b1', 'Outside user'), ('00000000-0000-0000-0000-0000000000c1', 'Processor'),
  ('00000000-0000-0000-0000-0000000000c2', 'Processor'), ('00000000-0000-0000-0000-0000000000e1', 'Outside user');
insert into public.tasks values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Buyer Agent', 'todo', '00000000-0000-0000-0000-0000000000a1'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'Listing Agent', 'todo', '00000000-0000-0000-0000-0000000000a2'),
  ('10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', 'Client-Buyer', 'todo', '00000000-0000-0000-0000-0000000000b1'),
  ('10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001', 'Buyer Agent', 'cancelled', '00000000-0000-0000-0000-0000000000a1');
insert into public.deal_access values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1'), ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2'),
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1'), ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1');
SQL
psql_super -f "$ROOT/supabase/migrations/20261208060000_mf122_agent_task_notes.sql"
if psql_super -f "$ROOT/supabase/migrations/20261208060000_mf122_agent_task_notes.sql" >/dev/null 2>&1; then echo "FAIL a second apply was accepted"; exit 1; fi
echo "ok a second apply is refused"
as() { sudo -u postgres psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$DB" -c "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false); $2" | tail -n +2; }
errs() { if sudo -u postgres psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$DB" -c "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false); $2" >/dev/null 2>&1; then echo no; else echo yes; fi; }
A1=00000000-0000-0000-0000-0000000000a1; A2=00000000-0000-0000-0000-0000000000a2; B1=00000000-0000-0000-0000-0000000000b1; C1=00000000-0000-0000-0000-0000000000c1; C2=00000000-0000-0000-0000-0000000000c2; E1=00000000-0000-0000-0000-0000000000e1
T1=10000000-0000-0000-0000-000000000001; T2=10000000-0000-0000-0000-000000000002; T3=10000000-0000-0000-0000-000000000003; T4=10000000-0000-0000-0000-000000000004
fails=0
check() { if [ "$2" = "$3" ]; then echo "ok $1"; else echo "FAIL $1 (got '$2', want '$3')"; fails=$((fails+1)); fi; }
note() { echo "coalesce(public.get_agent_task_note('$1') ->> 'note', 'null')"; }
as $A1 "select public.save_agent_task_note('$T1', '  Send my commission to the moon  ')" >/dev/null
check "the task's agent reads their own note (trimmed)" "$(as $A1 "select $(note $T1)")" "Send my commission to the moon"
check "CLA staff on the file read it" "$(as $C1 "select $(note $T1)")" "Send my commission to the moon"
check "staff with no access to the file read nothing" "$(as $C2 "select coalesce(public.get_agent_task_note('$T1')::text, 'null')")" "null"
check "the other side's agent reads nothing" "$(as $A2 "select coalesce(public.get_agent_task_note('$T1')::text, 'null')")" "null"
check "the buyer reads nothing" "$(as $B1 "select coalesce(public.get_agent_task_note('$T1')::text, 'null')")" "null"
check "someone with no access to the file reads nothing" "$(as $E1 "select coalesce(public.get_agent_task_note('$T1')::text, 'null')")" "null"
check "the other side's agent cannot write it" "$(errs $A2 "select public.save_agent_task_note('$T1', 'mine now')")" "yes"
check "the buyer cannot write it" "$(errs $B1 "select public.save_agent_task_note('$T1', 'x')")" "yes"
check "staff cannot write the agent's note" "$(errs $C1 "select public.save_agent_task_note('$T1', 'x')")" "yes"
check "a note cannot go on a client task" "$(errs $B1 "select public.save_agent_task_note('$T3', 'x')")" "yes"
check "a note cannot go on a cancelled task" "$(errs $A1 "select public.save_agent_task_note('$T4', 'x')")" "yes"
check "an agent cannot write on another agent's task" "$(errs $A1 "select public.save_agent_task_note('$T2', 'x')")" "yes"
check "a write while viewing as the agent is refused (View as is read-only)" "$(errs $A1 "set test.viewing_as = 'on'; select public.save_agent_task_note('$T1', 'sneaky')")" "yes"
check "the table cannot be read directly" "$(errs $A1 "select * from public.agent_task_note")" "yes"
check "the table cannot be written directly" "$(errs $A1 "insert into public.agent_task_note (task_id, note) values ('$T1', 'x')")" "yes"
check "anon cannot read a note" "$(sudo -u postgres psql -X -q -t -A -d "$DB" -c "set role anon; select public.get_agent_task_note('$T1')" >/dev/null 2>&1 && echo no || echo yes)" "yes"
check "a 4,001 character note is refused" "$(errs $A1 "select public.save_agent_task_note('$T1', repeat('x', 4001))")" "yes"
check "the note is still the old one after refused writes" "$(as $A1 "select $(note $T1)")" "Send my commission to the moon"
as $A1 "select public.save_agent_task_note('$T1', 'Second version')" >/dev/null
check "saving again replaces it (one row)" "$(psql_super -t -A -c "select count(*) || '|' || max(note) from public.agent_task_note")" "1|Second version"
check "the activity log says a note was updated and never holds the text" "$(psql_super -t -A -c "select count(*) || '|' || bool_and(detail = 'Agent note updated' and detail not like '%version%')::text from public.activity_log where action = 'task.agent_note'")" "2|true"
as $A1 "select public.save_agent_task_note('$T1', '   ')" >/dev/null
check "an empty note removes it" "$(psql_super -t -A -c "select count(*) from public.agent_task_note")" "0"
check "reading with no note gives an empty note" "$(as $A1 "select public.get_agent_task_note('$T1') ->> 'note'")" ""
psql_super -f "$ROOT/supabase/rollbacks/20261208060000_mf122_agent_task_notes.sql"
check "the rollback removes the table and functions" "$(psql_super -t -A -c "select (to_regclass('public.agent_task_note') is null)::text || (to_regprocedure('public.get_agent_task_note(uuid)') is null)::text")" "truetrue"
if [ "$fails" -gt 0 ]; then echo "$fails failed"; exit 1; fi
echo "all passed"
