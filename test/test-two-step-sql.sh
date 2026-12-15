#!/bin/sh
# MFA-1 (John, Dec 14 2026): two-step login for CLA staff. Disposable database only: a small stand-in schema (with Supabase's auth.mfa_factors
# and the sign-in level in request.jwt.claims), then supabase/migrations/20261214170000_staff_two_step_login.sql, then its rollback.
# Does not connect to the hosted TEST project.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_mfa_$$
psql_super() { sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
cleanup() { sudo -u postgres psql -X -q -d postgres -c "drop database if exists $DB;" >/dev/null 2>&1 || true; }
trap cleanup EXIT
sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB;" -c "create database $DB;"
fails=0
ok() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3 (got [$1], expected [$2])"; fails=$((fails + 1)); fi; }
# as <profile-uuid> <aal1|aal2> <sql>: one statement as that person at that sign-in level; prints the value or ERR:<message>
as() { out=$(sudo -u postgres psql -X -q -t -A -d "$DB" -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false); select set_config('request.jwt.claims', '{\"sub\": \"$1\", \"aal\": \"$2\"}', false);" -c "$3" 2>&1) && printf '%s' "$out" | tail -n 1 || printf 'ERR:%s' "$(printf '%s' "$out" | grep -o 'ERROR: .*' | head -n 1 | sed 's/^ERROR:  *//')"; }
q() { sudo -u postgres psql -X -q -t -A -d "$DB" -c "$1"; }

psql_super <<'SQL'
create schema if not exists auth; create schema if not exists private; create schema if not exists extensions;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
end $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null, friendly_name text, factor_type text not null default 'totp',
  status text not null default 'verified', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
grant usage on schema auth, public, private, extensions to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
create table public.profiles (id uuid primary key, email text not null default '', first_name text not null, last_name text not null default '', role text not null,
  status text not null default 'active', is_admin boolean not null default false);
create table private.view_as_sessions (actor_id uuid not null, target_id uuid not null, started_at timestamptz not null default now(), expires_at timestamptz not null, stopped_at timestamptz);
-- one protected table, guarded the way TEST guards its tables: through private.effective_uid()
create table public.deals (id uuid primary key default gen_random_uuid(), file_number text);
alter table public.deals enable row level security;
grant select on public.deals, public.profiles to authenticated;
-- the old effective_uid (as on TEST), the helpers that call it
create or replace function private.effective_uid() returns uuid language plpgsql stable security definer set search_path to pg_catalog, public, extensions as $uid$
declare actor text; found uuid;
begin
  actor := coalesce(auth.uid()::text, '');
  if current_setting('cla.effective_uid_for', true) is not distinct from actor and current_setting('cla.effective_uid_for', true) is not null then
    return nullif(current_setting('cla.effective_uid', true), '')::uuid; end if;
  select coalesce((select s.target_id from private.view_as_sessions s join public.profiles a on a.id = s.actor_id
    where s.actor_id = auth.uid() and a.role = 'Super admin' and a.is_admin and a.status = 'active' and s.stopped_at is null and s.expires_at > pg_catalog.now()), auth.uid()) into found;
  perform set_config('cla.effective_uid_for', actor, true); perform set_config('cla.effective_uid', coalesce(found::text, ''), true);
  return found;
end $uid$;
create or replace function private.is_admin() returns boolean language sql stable security definer set search_path to pg_catalog, public as $$
  select coalesce((select is_admin from public.profiles where id = private.effective_uid() and status = 'active'), false) $$;
create or replace function private.is_viewing_as() returns boolean language sql stable security definer set search_path to pg_catalog, public as $$
  select private.effective_uid() is distinct from auth.uid() and auth.uid() is not null and private.effective_uid() is not null $$;
grant execute on function private.effective_uid(), private.is_admin(), private.is_viewing_as() to authenticated;
create policy deals_read on public.deals for select to authenticated using (private.effective_uid() is not null);

insert into public.profiles (id, email, first_name, last_name, role, is_admin) values
  ('00000000-0000-0000-0000-0000000000a1', 'john@clatitle.com', 'John', 'Admin', 'Super admin', true),
  ('00000000-0000-0000-0000-0000000000a2', 'pat@clatitle.com', 'Pat', 'Processor', 'Processor', false),
  ('00000000-0000-0000-0000-0000000000a3', 'tia@clatitle.com', 'Tia', 'Coordinator', 'Transaction Coordinator', false),
  ('00000000-0000-0000-0000-0000000000c1', 'clatestportal+seller@gmail.com', 'Sam', 'Seller', 'Outside user', false);
insert into public.deals (file_number) values ('MD-26-1');
insert into auth.mfa_factors (user_id, friendly_name) values ('00000000-0000-0000-0000-0000000000a1', 'Google Authenticator'), ('00000000-0000-0000-0000-0000000000a2', 'Google Authenticator');
SQL
psql_super -f "$ROOT/supabase/migrations/20261214170000_staff_two_step_login.sql"

J=00000000-0000-0000-0000-0000000000a1; P=00000000-0000-0000-0000-0000000000a2; T=00000000-0000-0000-0000-0000000000a3; S=00000000-0000-0000-0000-0000000000c1

ok "$(q "select staff_required from private.mfa_policy")" "f" "the switch starts off, so nobody is locked out"
ok "$(as "$T" aal1 "select count(*) from public.deals")" "1" "switch off: staff without two-step still work"
ok "$(as "$P" aal1 "select count(*) from public.deals")" "0" "switch off: someone who turned two-step on sees nothing with only a password"
ok "$(as "$P" aal1 "select count(*) from public.profiles where id = '$P'")" "1" "they can still read their own profile (to reach the code screen)"
ok "$(as "$P" aal2 "select count(*) from public.deals")" "1" "switch off: after the code they work as normal"
q "insert into auth.mfa_factors (user_id, friendly_name) values ('$S', 'Google Authenticator'), ('$T', 'unfinished')" >/dev/null
q "update auth.mfa_factors set status = 'unverified' where friendly_name = 'unfinished'" >/dev/null
ok "$(as "$S" aal1 "select count(*) from public.deals")" "0" "a client who turned two-step on is protected too"
ok "$(as "$S" aal2 "select count(*) from public.deals")" "1" "the client works after the code"
ok "$(as "$T" aal1 "select count(*) from public.deals")" "1" "an unfinished set-up does not lock anyone out"
q "delete from auth.mfa_factors where user_id in ('$S', '$T')" >/dev/null
ok "$(as "$P" aal1 "select (public.mfa_status() ->> 'staff') || '/' || (public.mfa_status() ->> 'required') || '/' || (public.mfa_status() ->> 'enrolled')")" "true/false/true" "the status answers: staff, not required yet, set up"
r=$(as "$P" aal2 "select public.mfa_set_staff_required(true)"); case "$r" in ERR:*Only\ Admins*) echo "ok a processor cannot turn the switch on";; *) echo "FAIL processor turned it on: $r"; fails=$((fails + 1));; esac
r=$(as "$J" aal1 "select public.mfa_set_staff_required(true)"); case "$r" in ERR:*Only\ Admins*|ERR:*lock\ yourself\ out*) echo "ok an admin who has not entered a code cannot turn it on";; *) echo "FAIL admin at aal1 turned it on: $r"; fails=$((fails + 1));; esac
ok "$(as "$J" aal2 "select public.mfa_set_staff_required(true)")" "t" "an admin signed in with the code turns it on"
ok "$(q "select action || ': ' || detail from private.mfa_audit order by at desc limit 1")" "required_on: 1 staff had not set it up yet" "the change is recorded with how many staff still need it"

ok "$(as "$P" aal1 "select count(*) from public.deals")" "0" "switch on: staff who only typed a password see nothing"
ok "$(as "$P" aal1 "select coalesce(private.effective_uid()::text, 'nobody')")" "nobody" "to the database they are signed out"
ok "$(as "$P" aal1 "select count(*) from public.profiles where id = '$P'")" "1" "they can still read their own profile"
ok "$(as "$T" aal1 "select (public.mfa_status() ->> 'required') || '/' || (public.mfa_status() ->> 'enrolled')")" "true/false" "a staff member who never set it up is told it is required"
ok "$(as "$P" aal2 "select count(*) from public.deals")" "1" "after the code, staff work as normal"
ok "$(as "$S" aal1 "select count(*) from public.deals")" "1" "buyers, sellers and agents are not affected"
ok "$(as "$S" aal1 "select public.mfa_status() ->> 'required'")" "false" "a client is never told it is required"
r=$(as "$J" aal1 "select count(*) from public.mfa_staff_list()"); case "$r" in ERR:*Only\ Admins*) echo "ok an admin without the code cannot open the staff list";; *) echo "FAIL admin at aal1 read the list: $r"; fails=$((fails + 1));; esac
ok "$(as "$J" aal2 "select string_agg(first_name || ':' || enrolled, ',' order by first_name) from public.mfa_staff_list()")" "John:true,Pat:true,Tia:false" "the staff list shows who has set it up (clients are not listed)"
r=$(as "$P" aal2 "select count(*) from public.mfa_staff_list()"); case "$r" in ERR:*Only\ Admins*) echo "ok a processor cannot open the staff list";; *) echo "FAIL processor read the list: $r"; fails=$((fails + 1));; esac
r=$(as "$J" aal2 "select public.mfa_reset('$P', '  ')"); case "$r" in ERR:*Say\ why*) echo "ok a reset needs a reason";; *) echo "FAIL reset without reason: $r"; fails=$((fails + 1));; esac
ok "$(as "$J" aal2 "select public.mfa_reset('$P', 'new phone')")" "1" "an admin resets a lost phone"
ok "$(q "select count(*) from auth.mfa_factors where user_id = '$P'")" "0" "the old authenticator is gone"
ok "$(q "select detail from private.mfa_audit where action = 'reset'")" "new phone (1 authenticator(s) removed)" "the reset is recorded"
r=$(q "delete from private.mfa_audit" 2>&1 || true); case "$r" in *permanent*) echo "ok the record cannot be deleted";; *) echo "FAIL record deleted: $r"; fails=$((fails + 1));; esac
r=$(sudo -u postgres psql -X -q -t -A -d "$DB" -c "set role anon;" -c "select public.mfa_status()" 2>&1 || true); case "$r" in *permission\ denied*) echo "ok signed-out visitors cannot call it";; *) echo "FAIL anon called mfa_status: $r"; fails=$((fails + 1));; esac
r=$(as "$P" aal1 "select private.mfa_blocked('$P')"); case "$r" in ERR:*permission\ denied*) echo "ok the check itself is not callable directly";; *) echo "FAIL mfa_blocked callable: $r"; fails=$((fails + 1));; esac
# View as still works for the Super admin signed in with the code; and not without it
q "insert into private.view_as_sessions (actor_id, target_id, expires_at) values ('$J', '$S', now() + interval '1 hour')" >/dev/null
ok "$(as "$J" aal2 "select private.effective_uid()")" "$S" "View as works after the code"
ok "$(as "$J" aal1 "select coalesce(private.effective_uid()::text, 'nobody')")" "nobody" "View as needs the code too"
q "update private.view_as_sessions set stopped_at = now()" >/dev/null
ok "$(as "$J" aal2 "select public.mfa_set_staff_required(false)")" "f" "the switch can be turned off"
ok "$(as "$T" aal1 "select count(*) from public.deals")" "1" "switch off again: everyone works"

psql_super -f "$ROOT/supabase/rollbacks/20261214170000_staff_two_step_login.sql"
ok "$(q "select count(*) from pg_proc where proname in ('mfa_status', 'mfa_staff_list', 'mfa_reset', 'mfa_set_staff_required', 'mfa_blocked', 'jwt_aal')")" "0" "the rollback removes the functions"
ok "$(q "select to_regclass('private.mfa_policy') is null and to_regclass('private.mfa_audit') is null")" "t" "the rollback removes the switch and the record"
ok "$(q "select position('mfa_blocked' in prosrc) from pg_proc where proname = 'effective_uid'")" "0" "the rollback restores the old identity check"
ok "$(as "$T" aal1 "select count(*) from public.deals")" "1" "after the rollback staff work without the code"

if [ "$fails" -gt 0 ]; then echo "$fails failed"; exit 1; fi
echo "two-step sql passed"
