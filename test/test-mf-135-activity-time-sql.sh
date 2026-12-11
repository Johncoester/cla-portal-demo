#!/bin/sh
# MF-135 (Matt Landsberg, Dec 9 2026): activity timer for Processors and Preprocessors, admin report.
# Disposable database only: a small stand-in schema, then supabase/migrations/20261211100000_mf135_staff_activity_time.sql, checks as role
# authenticated (one person per connection), then the rollback. Does not connect to the hosted TEST project.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_mf135_$$
psql_super() { sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
cleanup() { sudo -u postgres psql -X -q -d postgres -c "drop database if exists $DB;" >/dev/null 2>&1 || true; }
trap cleanup EXIT
sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB;" -c "create database $DB;"
fails=0
ok() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3 (got [$1], expected [$2])"; fails=$((fails + 1)); fi; }
as() { out=$(sudo -u postgres psql -X -q -t -A -d "$DB" -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false);" -c "$2" 2>&1) && printf '%s' "$out" | tail -n 1 || printf 'ERR:%s' "$(printf '%s' "$out" | grep -o 'ERROR: .*' | head -n 1 | sed 's/^ERROR:  *//')"; }
q() { sudo -u postgres psql -X -q -t -A -d "$DB" -c "$1"; }

psql_super <<'SQL'
create schema if not exists auth; create schema if not exists private;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
end $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public, private to authenticated;
grant execute on function auth.uid() to authenticated;
create table public.profiles (id uuid primary key, email text not null default '', first_name text not null, last_name text not null default '', role text not null, status text not null default 'active', is_admin boolean not null default false);
create table private.view_as (actor uuid primary key, target uuid);
-- stand-ins for what TEST already has (same meaning: Super admin "view as" swaps the effective person)
create function private.effective_uid() returns uuid language sql stable security definer set search_path = pg_catalog, public as $$ select coalesce((select target from private.view_as where actor = auth.uid()), auth.uid()) $$;
create function private.is_admin() returns boolean language sql stable security definer set search_path = pg_catalog, public as $$ select coalesce((select is_admin from public.profiles where id = private.effective_uid() and status = 'active'), false) $$;
grant execute on function private.effective_uid(), private.is_admin() to authenticated;
insert into public.profiles (id, first_name, role, is_admin) values
  ('00000000-0000-0000-0000-0000000000a1', 'Ada', 'Admin', true),
  ('00000000-0000-0000-0000-0000000000b1', 'Pat', 'Processor', false),
  ('00000000-0000-0000-0000-0000000000b2', 'Pre', 'Preprocessor', false),
  ('00000000-0000-0000-0000-0000000000c1', 'Sam', 'Sales Person', false),
  ('00000000-0000-0000-0000-0000000000d1', 'Bob', 'Outside user', false),
  ('00000000-0000-0000-0000-0000000000e1', 'Sue', 'Super admin', true);
insert into public.profiles (id, first_name, role, status) values ('00000000-0000-0000-0000-0000000000b3', 'Old', 'Processor', 'inactive');
SQL
psql_super -f "$ROOT/supabase/migrations/20261211100000_mf135_staff_activity_time.sql"
ADM=00000000-0000-0000-0000-0000000000a1; PAT=00000000-0000-0000-0000-0000000000b1; PRE=00000000-0000-0000-0000-0000000000b2
SAM=00000000-0000-0000-0000-0000000000c1; BOB=00000000-0000-0000-0000-0000000000d1; SUE=00000000-0000-0000-0000-0000000000e1; OLD=00000000-0000-0000-0000-0000000000b3

ok "$(sudo -u postgres psql -X -q -t -A -d "$DB" -f "$ROOT/supabase/migrations/20261211100000_mf135_staff_activity_time.sql" 2>&1 | grep -c 'already applied')" "1" "a second run is refused"
ok "$(as "$PAT" "select public.record_staff_activity()")" "t" "a Processor is recorded"
ok "$(as "$PAT" "select public.record_staff_activity()")" "t" "twice in a minute is fine"
ok "$(q "select count(*) from public.staff_activity_minutes where profile_id = '$PAT'")" "1" "one row per minute"
ok "$(as "$PRE" "select public.record_staff_activity()")" "t" "a Preprocessor is recorded"
for who in "$ADM" "$SAM" "$BOB" "$OLD"; do ok "$(as "$who" "select public.record_staff_activity()")" "f" "not processor-type ($who): nothing recorded"; done
ok "$(as "" "select public.record_staff_activity()")" "f" "signed out: nothing"
q "insert into private.view_as values ('$SUE', '$PAT')" >/dev/null
q "delete from public.staff_activity_minutes" >/dev/null
ok "$(as "$SUE" "select public.record_staff_activity()")" "f" "Super admin viewing as a processor is not counted"
ok "$(q "select count(*) from public.staff_activity_minutes")" "0" "no row from view as"
ok "$(as "$PAT" "select count(*) from public.staff_activity_minutes")" "ERR:permission denied for table staff_activity_minutes" "nobody reads the table directly"
ok "$(as "$PAT" "insert into public.staff_activity_minutes values ('$PAT', date_trunc('minute', now()))")" "ERR:permission denied for table staff_activity_minutes" "nobody writes the table directly"
ok "$(as "$PAT" "select count(*) from public.staff_activity_report()")" "ERR:Only an Admin or Super admin can see staff activity time." "a processor cannot read the report"
ok "$(as "$SAM" "select count(*) from public.staff_activity_report()")" "ERR:Only an Admin or Super admin can see staff activity time." "sales cannot read the report"
ok "$(as "$ADM" "select count(*) from public.staff_activity_report('Mars/Base')")" "ERR:Unknown time zone." "bad time zone refused"

# Pat: 3 minutes in a row 30 min ago (3), then 8 minutes later one more (8 + 1): 30-min-ago run = 3 stamps: t, t+1, t+2, then t+10 -> 1+1+8+1 = 11
q "insert into public.staff_activity_minutes select '$PAT', date_trunc('minute', now()) - interval '30 minutes' + make_interval(mins => m) from unnest(array[0,1,2,10]) m" >/dev/null
# a gap over 10 minutes: Pat 3 hours ago two stamps 11 minutes apart = 1 + 1
q "insert into public.staff_activity_minutes select '$PAT', date_trunc('minute', now()) - interval '200 minutes' + make_interval(mins => m) from unnest(array[0,11]) m where date_trunc('day', now() at time zone 'America/New_York') <= (now() - interval '200 minutes') at time zone 'America/New_York'" >/dev/null
# Pre: active one minute ago (active now)
q "insert into public.staff_activity_minutes values ('$PRE', date_trunc('minute', now()) - interval '1 minute')" >/dev/null
# last month: does not count in this month (unless today is the 1st... a month back is always outside this month)
q "insert into public.staff_activity_minutes values ('$PAT', date_trunc('minute', now()) - interval '40 days')" >/dev/null
EARLY=$(q "select count(*) from public.staff_activity_minutes where profile_id = '$PAT' and at > now() - interval '201 minutes' and at < now() - interval '100 minutes'")
WANT_TODAY=$(( 11 + EARLY ))
ok "$(as "$ADM" "select today_min from public.staff_activity_report() where first_name = 'Pat'")" "$(q "select case when date_trunc('day', now() at time zone 'America/New_York') <= (now() - interval '30 minutes') at time zone 'America/New_York' then $WANT_TODAY else 0 end")" "today: gaps of 10 minutes or less count, over 10 do not"
ok "$(as "$ADM" "select month_min >= today_min and week_min >= today_min from public.staff_activity_report() where first_name = 'Pat'")" "t" "week and month include today"
ok "$(as "$ADM" "select active_now from public.staff_activity_report() where first_name = 'Pat'")" "f" "Pat last active 20 minutes ago: not active now"
ok "$(as "$ADM" "select active_now from public.staff_activity_report() where first_name = 'Pre'")" "t" "Pre active a minute ago: active now"
ok "$(as "$ADM" "select string_agg(first_name, ',' order by first_name) from public.staff_activity_report()")" "Pat,Pre" "only active Processors and Preprocessors are listed"
ok "$(as "$ADM" "select first_name from public.staff_activity_report() limit 1")" "Pre" "who is active now is listed first"
ok "$(as "$SUE" "select count(*) from public.staff_activity_report()")" "ERR:Only an Admin or Super admin can see staff activity time." "Super admin viewing as a processor sees what that processor sees"
q "delete from private.view_as" >/dev/null
ok "$(as "$SUE" "select count(*) from public.staff_activity_report()")" "2" "Super admin reads the report"
ok "$(as "$ADM" "select month_min < 5000 from public.staff_activity_report() where first_name = 'Pat'")" "t" "the 40-day-old minute is outside this month"
ok "$(q "select count(*) from public.staff_activity_minutes where profile_id = '$PAT' and at < now() - interval '39 days'")" "1" "old rows are kept (report reads from the earlier of week and month start)"
psql_super -f "$ROOT/supabase/rollbacks/20261211100000_mf135_staff_activity_time.sql"
ok "$(q "select to_regclass('public.staff_activity_minutes') is null and to_regprocedure('public.record_staff_activity()') is null")" "t" "rollback removes it"
psql_super -f "$ROOT/supabase/migrations/20261211100000_mf135_staff_activity_time.sql"
ok "$(q "select to_regclass('public.staff_activity_minutes') is not null")" "t" "applies again after rollback"
[ "$fails" -eq 0 ] || { echo "$fails failure(s)"; exit 1; }
echo "mf-135 activity time sql: ok"
