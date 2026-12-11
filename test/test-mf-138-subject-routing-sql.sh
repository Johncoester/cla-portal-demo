#!/bin/sh
# MF-138 (Matt Landsberg, Dec 9 2026): file number in the subject -> file Email tab. Disposable database only: a small stand-in schema,
# then supabase/migrations/20261211110000_mf138_gmail_subject_routing.sql, checks, then the rollback. Never the hosted TEST project.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_mf138_$$
psql_super() { sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
cleanup() { sudo -u postgres psql -X -q -d postgres -c "drop database if exists $DB;" >/dev/null 2>&1 || true; }
trap cleanup EXIT
sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB;" -c "create database $DB;"
fails=0
ok() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3 (got [$1], expected [$2])"; fails=$((fails + 1)); fi; }
q() { sudo -u postgres psql -X -q -t -A -d "$DB" -c "$1" 2>&1 | tail -n 1; }
as() { out=$(sudo -u postgres psql -X -q -t -A -d "$DB" -v ON_ERROR_STOP=1 -c "set role $1;" -c "$2" 2>&1) && printf '%s' "$out" | tail -n 1 || printf 'ERR:%s' "$(printf '%s' "$out" | grep -o 'ERROR: .*' | head -n 1 | sed 's/^ERROR:  *//')"; }
psql_super <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
grant usage on schema public to authenticated, anon, service_role;
create table public.profiles (id uuid primary key, role text not null, status text not null default 'active', is_admin boolean not null default false);
create table public.deals (id uuid primary key, file_number text unique, status text not null default 'Open');
create function public.gmail_svc_record(p jsonb) returns uuid language sql as $$ select null::uuid $$;
insert into public.profiles values ('00000000-0000-0000-0000-0000000000b1', 'Processor', 'active', false), ('00000000-0000-0000-0000-0000000000b2', 'Preprocessor', 'active', false),
  ('00000000-0000-0000-0000-0000000000a1', 'Admin', 'active', true), ('00000000-0000-0000-0000-0000000000c1', 'Sales Person', 'active', false),
  ('00000000-0000-0000-0000-0000000000d1', 'Outside user', 'active', false), ('00000000-0000-0000-0000-0000000000b3', 'Processor', 'inactive', false);
insert into public.deals values ('00000000-0000-0000-0000-00000000f001', 'MD-26-97207', 'Open'), ('00000000-0000-0000-0000-00000000f002', 'FL-26-12345', 'Closed');
SQL
psql_super -f "$ROOT/supabase/migrations/20261211110000_mf138_gmail_subject_routing.sql"
PROC=00000000-0000-0000-0000-0000000000b1
ok "$(sudo -u postgres psql -X -q -t -A -d "$DB" -f "$ROOT/supabase/migrations/20261211110000_mf138_gmail_subject_routing.sql" 2>&1 | grep -c 'already applied')" "1" "a second run is refused"
for id in b1 b2 a1; do ok "$(as service_role "select public.gmail_svc_subject_routing('00000000-0000-0000-0000-0000000000$id')")" "t" "routing on for processor-type / admin ($id)"; done
for id in c1 d1 b3 ff; do ok "$(as service_role "select public.gmail_svc_subject_routing('00000000-0000-0000-0000-0000000000$id')")" "f" "routing off ($id)"; done
ok "$(as service_role "select string_agg(file_number, ',' order by file_number) from public.gmail_svc_files_by_number('$PROC', array['md-26-97207', 'FL-26-12345 ', 'VA-26-00000'])")" "FL-26-12345,MD-26-97207" "existing files only (case and spaces ignored; closed files included)"
ok "$(as service_role "select count(*) from public.gmail_svc_files_by_number('00000000-0000-0000-0000-0000000000c1', array['MD-26-97207'])")" "0" "a sales mailbox gets no file"
ok "$(as service_role "select count(*) from public.gmail_svc_files_by_number('$PROC', array['A','B','C','D','E','F','G','H','I','J','MD-26-97207'])")" "0" "at most 10 numbers are looked at"
ok "$(as service_role "select count(*) from public.gmail_svc_files_by_number('$PROC', null)")" "0" "no numbers: nothing"
ok "$(as authenticated "select public.gmail_svc_subject_routing('$PROC')")" "ERR:permission denied for function gmail_svc_subject_routing" "a signed-in person cannot call it"
ok "$(as anon "select count(*) from public.gmail_svc_files_by_number('$PROC', array['MD-26-97207'])")" "ERR:permission denied for function gmail_svc_files_by_number" "anon cannot call it"
psql_super -f "$ROOT/supabase/rollbacks/20261211110000_mf138_gmail_subject_routing.sql"
ok "$(q "select to_regprocedure('public.gmail_svc_subject_routing(uuid)') is null and to_regprocedure('public.gmail_svc_files_by_number(uuid,text[])') is null")" "t" "rollback removes both"
psql_super -f "$ROOT/supabase/migrations/20261211110000_mf138_gmail_subject_routing.sql"
ok "$(q "select to_regprocedure('public.gmail_svc_subject_routing(uuid)') is not null")" "t" "applies again after rollback"
[ "$fails" -eq 0 ] || { echo "$fails failure(s)"; exit 1; }
echo "mf-138 subject routing sql: ok"
