#!/bin/sh
# FF-117. Pre-Processor designation maps to the Preprocessor portal role.
# Disposable database only. Does not connect to TEST and does not use its data.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_ff117_pre_$$
psql_super() { sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
val() { sudo -u postgres psql -X -q -tA -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
cleanup() { sudo -u postgres psql -X -q -d postgres -c "drop database if exists $DB;" >/dev/null 2>&1 || true; }
trap cleanup EXIT
sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB;" -c "create database $DB;"
psql_super <<'SQL'
create schema if not exists private;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  role text
);
alter table public.profiles add constraint profiles_role_check
  check (role in ('Processor', 'Preprocessor', 'Sales Person', 'Transaction Coordinator', 'Employee', 'Admin', 'Super admin', 'Outside user'));
create table public.hr_designations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  archived_at timestamptz
);
create table public.hr_employees (
  id uuid primary key default gen_random_uuid(),
  designation_id uuid,
  archived_at timestamptz
);
insert into public.hr_designations (name, sort) values ('Processor', 10), ('Administrator', 20);
create function private.hr_portal_role_for(p_designation uuid) returns text
language sql stable security definer
set search_path to pg_catalog, public, extensions
as $$
  select coalesce((select case lower(regexp_replace(btrim(g.name), '\s+', ' ', 'g'))
      when 'processor' then 'Processor'
      when 'sales person' then 'Sales Person'
      when 'preprocessor' then 'Preprocessor'
      when 'transaction coordinator' then 'Transaction Coordinator'
    end from public.hr_designations g where g.id = p_designation), 'Employee')
$$;
SQL

psql_super -f "$ROOT/supabase/migrations/20261131480000_ff117_pre_processor_designation.sql"
# A second apply does not add a second row.
psql_super -f "$ROOT/supabase/migrations/20261131480000_ff117_pre_processor_designation.sql"
test "$(val "select count(*) from public.hr_designations where name = 'Pre-Processor' and archived_at is null;")" = "1"
test "$(val "select private.hr_portal_role_for(id) from public.hr_designations where name = 'Pre-Processor';")" = "Preprocessor"
test "$(val "select private.hr_portal_role_for(id) from public.hr_designations where name = 'Processor';")" = "Processor"
test "$(val "select private.hr_portal_role_for(id) from public.hr_designations where name = 'Administrator';")" = "Employee"

psql_super -c "insert into public.hr_designations (name) values ('Pre Processor');"
SPACE=$(val "select id from public.hr_designations where name = 'Pre Processor' and archived_at is null;")
test "$(val "select private.hr_portal_role_for('$SPACE');")" = "Preprocessor"

DES=$(val "select id from public.hr_designations where name = 'Pre-Processor' and archived_at is null;")
psql_super -c "insert into public.hr_employees (designation_id) values ('$DES');"
if psql_super -f "$ROOT/supabase/rollbacks/20261131480000_ff117_pre_processor_designation.sql" >/tmp/cla-ff117-undo.out 2>/tmp/cla-ff117-undo.err; then
  echo "FAIL undo ran while an employee still has Pre-Processor" >&2
  exit 1
fi
grep -q 'Pre-Processor' /tmp/cla-ff117-undo.err
psql_super -c "delete from public.hr_employees;"
psql_super -f "$ROOT/supabase/rollbacks/20261131480000_ff117_pre_processor_designation.sql"
test "$(val "select count(*) from public.hr_designations where name = 'Pre-Processor' and archived_at is null;")" = "0"
test "$(val "select private.hr_portal_role_for(id) from public.hr_designations where name = 'Pre-Processor';")" = "Employee"
test "$(val "select private.hr_portal_role_for(id) from public.hr_designations where name = 'Processor';")" = "Processor"
echo "ff-117 pre-processor designation passed"
