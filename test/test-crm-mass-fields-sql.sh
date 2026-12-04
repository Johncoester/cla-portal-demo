#!/bin/bash
# Mass field update. Disposable local Postgres only. Does not connect to TEST or production.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_mass_fields_$$"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q)
MIG="$ROOT/supabase/migrations/20261204030000_crm_mass_update_fields.sql"
OLD="$ROOT/supabase/migrations/20261125330000_crm_visibility_edit_own.sql"
cleanup() { sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true; sudo -u postgres psql -d postgres -c "drop role if exists cla_mass_user;" >/dev/null 2>&1 || true; }
trap cleanup EXIT
chmod a+rX "$ROOT" "$ROOT/supabase" "$ROOT/supabase/migrations" "$MIG" "$OLD" || true
"${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\";"
"${PSQL[@]}" -d postgres -c "create database \"$DB\";"
"${PSQL[@]}" -d "$DB" <<'SQL'
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table public.profiles (id uuid primary key, email text default '', first_name text default '', last_name text default '', role text not null, status text default 'active', is_admin boolean default false);
create table public.crm_leads (id uuid primary key default gen_random_uuid(), first_name text not null default '', last_name text not null default '', company text not null default '', email text not null default '', phone text not null default '', source text not null default '', status text not null default 'Prospecting', owner_id uuid, notes text not null default '', role_in_company text not null default '', title text not null default '', mobile text not null default '', assistant text not null default '', asst_phone text not null default '', agent_split numeric(5,2), license_no text not null default '', sales_volume_last_year numeric(16,2), deals_closed_last_year integer, crm_street text not null default '', crm_city text not null default '', crm_state text not null default '', crm_zip text not null default '', crm_county text not null default '', modified_at timestamptz);
create table public.contacts (id uuid primary key default gen_random_uuid(), first_name text not null default '', last_name text not null default '', email text default '', phone text default '', company text default '', crm_owner_id uuid, crm_notes text not null default '', crm_stage text, relationship_status text, role_in_company text default '', title text default '', mobile text default '', assistant text default '', asst_phone text default '', license_no text default '', agent_split numeric(5,2), sales_volume_last_year numeric(16,2), deals_closed_last_year integer, modified_at timestamptz, modified_by uuid, constraint contacts_crm_stage_check check (crm_stage is null or crm_stage in ('prospect', 'active_partner', 'inactive')));
create table public.crm_accounts (id uuid primary key default gen_random_uuid(), name text not null default '', kind text not null default 'other', phone text default '', website text default '', city text default '', state text default '', owner_id uuid, notes text default '', modified_at timestamptz);
create table public.crm_opportunities (id uuid primary key default gen_random_uuid(), name text default '', stage text default '', notes text default '', owner_id uuid, est_volume numeric, expected_close date, modified_at timestamptz);
create table public.deals (id uuid primary key default gen_random_uuid(), notes text default '', street text default '', city text default '', state text default '', zip text default '', closing_date date, purchase_price numeric, loan_amount numeric, lender_name text default '');
create function public.crm_match_ids(p_module text, p_filter jsonb) returns setof uuid language sql stable as $$ select id from public.crm_leads $$;
insert into public.profiles (id, first_name, last_name, role, is_admin) values
  ('a1111111-1111-4111-8111-111111111111', 'Ada', 'Admin', 'Admin', true),
  ('a3333333-3333-4333-8333-333333333333', 'Sam', 'Sales', 'Sales Person', false);
SQL
# Install the live function body from the visibility migration (the create or replace through the next revoke).
python3 - << PY
from pathlib import Path
src = Path("$OLD").read_text()
start = src.index("create or replace function public.crm_mass_update")
end = src.index("revoke all on function public.crm_mass_update", start)
Path("/tmp/mass-old-fn.sql").write_text(src[start:end])
PY
"${PSQL[@]}" -d "$DB" -f /tmp/mass-old-fn.sql
before=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('public.crm_mass_update(text,jsonb,text,text,uuid[])'::regprocedure))")
echo "before md5 $before"
"${PSQL[@]}" -d "$DB" -c "insert into public.crm_leads (first_name, last_name, owner_id, status) select 'L', g::text, 'a3333333-3333-4333-8333-333333333333', 'Prospecting' from generate_series(1, 110000) g;"
"${PSQL[@]}" -d "$DB" -c "set request.jwt.claim.sub to 'a1111111-1111-4111-8111-111111111111';"
echo "apply"
"${PSQL[@]}" -d "$DB" -f "$MIG"
applied=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('public.crm_mass_update(text,jsonb,text,text,uuid[])'::regprocedure))")
echo "applied md5 $applied"
"${PSQL[@]}" -d "$DB" <<'SQL'
set request.jwt.claim.sub to 'a1111111-1111-4111-8111-111111111111';
insert into public.contacts (id, first_name, last_name, crm_owner_id, crm_stage, relationship_status)
  values ('c1111111-1111-4111-8111-111111111111', 'Casey', 'Client', 'a1111111-1111-4111-8111-111111111111', 'prospect', 'Prospecting');
select public.crm_mass_update('contact', null, 'relationshipStatus', 'Potential/Warm', array['c1111111-1111-4111-8111-111111111111']::uuid[]);
SQL
stage=$("${PSQL[@]}" -d "$DB" -tAc "select crm_stage || '|' || relationship_status from public.contacts where id = 'c1111111-1111-4111-8111-111111111111'")
[[ "$stage" == "prospect|Potential/Warm" ]] || { echo "FAIL relationship status wrote the wrong column ($stage)"; exit 1; }
echo "relationship status ok"
"${PSQL[@]}" -d "$DB" <<'SQL'
set request.jwt.claim.sub to 'a1111111-1111-4111-8111-111111111111';
insert into public.crm_opportunities (id, name, owner_id) values ('d2222222-2222-4222-8222-222222222222', 'Opp', 'a1111111-1111-4111-8111-111111111111');
insert into public.crm_accounts (id, name, owner_id) values ('e3333333-3333-4333-8333-333333333333', 'Harbor', 'a1111111-1111-4111-8111-111111111111');
insert into public.deals (id, lender_name) values ('f4444444-4444-4444-8444-444444444444', 'First Bank');
do $chk$
declare st text; lead_id uuid;
begin
  select id into lead_id from public.crm_leads limit 1;
  begin
    perform public.crm_mass_update('opportunity', null, 'expectedClose', '2026-02-31', array['d2222222-2222-4222-8222-222222222222']::uuid[]);
    raise exception 'a bad date was saved';
  exception when others then
    st := sqlstate;
    if st <> '22023' then raise exception 'bad date sqlstate %', st; end if;
  end;
  begin
    perform public.crm_mass_update('lead', null, 'dealsClosedLastYear', '99999999999', array[lead_id]);
    raise exception 'an oversized integer was saved';
  exception when others then
    if sqlstate <> '22023' then raise exception 'overflow sqlstate %', sqlstate; end if;
  end;
  begin
    perform public.crm_mass_update('account', null, 'kind', 'bogus', array['e3333333-3333-4333-8333-333333333333']::uuid[]);
    raise exception 'a bogus company type was saved';
  exception when others then
    if sqlstate <> '22023' then raise exception 'picklist sqlstate %', sqlstate; end if;
  end;
  begin
    perform public.crm_mass_update('deal', null, 'state', 'VA', array['f4444444-4444-4444-8444-444444444444']::uuid[]);
    raise exception 'deal state was saved';
  exception when others then
    if sqlstate <> '22023' then raise exception 'deal state sqlstate %', sqlstate; end if;
  end;
end
$chk$;
SQL
echo "validation ok"
# 110k update as a non-superuser, with row security and a row trigger, so the time is not a superuser bypass.
"${PSQL[@]}" -d "$DB" <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'cla_mass_user') then
    create role cla_mass_user nosuperuser noinherit;
  end if;
end $$;
grant usage on schema public, auth to cla_mass_user;
grant select, update on public.crm_leads to cla_mass_user;
grant select on public.profiles to cla_mass_user;
grant execute on function auth.uid() to cla_mass_user;
grant execute on function public.crm_match_ids(text, jsonb) to cla_mass_user;
grant execute on function public.crm_mass_update(text, jsonb, text, text, uuid[]) to cla_mass_user;
create or replace function public.mass_touch() returns trigger language plpgsql as $fn$ begin return new; end $fn$;
drop trigger if exists mass_touch on public.crm_leads;
create trigger mass_touch before update on public.crm_leads for each row execute function public.mass_touch();
alter table public.crm_leads enable row level security;
alter table public.crm_leads force row level security;
drop policy if exists leads_mass on public.crm_leads;
create policy leads_mass on public.crm_leads for all to cla_mass_user using (true) with check (true);
create table if not exists public.mass_timing (ms numeric, updated int);
grant insert, select on public.mass_timing to cla_mass_user;
SQL
"${PSQL[@]}" -d "$DB" <<'SQL'
set role cla_mass_user;
select set_config('request.jwt.claim.sub','a1111111-1111-4111-8111-111111111111', false);
do $time$
declare t0 timestamptz; t1 timestamptz; res jsonb;
begin
  t0 := clock_timestamp();
  res := public.crm_mass_update('lead', '{}'::jsonb, 'city', 'Baltimore');
  t1 := clock_timestamp();
  insert into public.mass_timing (ms, updated) values (round(extract(epoch from (t1 - t0)) * 1000), (res->>'updated')::int);
end
$time$;
reset role;
SQL
echo "authenticated timing"
"${PSQL[@]}" -d "$DB" -c "select ms, updated from public.mass_timing;"
count=$("${PSQL[@]}" -d "$DB" -tAc "select count(*) from public.crm_leads where crm_city = 'Baltimore'")
[[ "$count" == "110000" ]] || { echo "FAIL city count $count"; exit 1; }
"${PSQL[@]}" -d "$DB" <<'SQL'
set request.jwt.claim.sub to 'a3333333-3333-4333-8333-333333333333';
insert into public.crm_leads (id, first_name, last_name, owner_id) values ('b1111111-1111-4111-8111-111111111111', 'Other', 'Owner', 'a1111111-1111-4111-8111-111111111111');
select public.crm_mass_update('lead', null, 'phone', '4105550100', array['b1111111-1111-4111-8111-111111111111']::uuid[]);
SQL
skipped=$("${PSQL[@]}" -d "$DB" -tAc "set request.jwt.claim.sub to 'a3333333-3333-4333-8333-333333333333'; select (public.crm_mass_update('lead', null, 'phone', '4105550100', array['b1111111-1111-4111-8111-111111111111']::uuid[]))->>'skipped'")
[[ "$skipped" == "1" ]] || { echo "FAIL a sales person updated someone else's lead (skipped=$skipped)"; exit 1; }
echo "owner skip ok"
echo "rollback"
"${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/rollbacks/20261204030000_crm_mass_update_fields.sql"
back=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('public.crm_mass_update(text,jsonb,text,text,uuid[])'::regprocedure))")
[[ "$back" == "5df9b84db268bb8fed43b21100cacb78" ]] || { echo "FAIL rollback md5 $back"; exit 1; }
echo "re-apply"
"${PSQL[@]}" -d "$DB" -f "$MIG"
again=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('public.crm_mass_update(text,jsonb,text,text,uuid[])'::regprocedure))")
[[ "$again" == "$applied" ]] || { echo "FAIL re-apply fingerprint $again not $applied"; exit 1; }
echo "fingerprint $applied"
echo "sha256 migration $(sha256sum "$MIG" | awk '{print $1}')"
echo "sha256 rollback $(sha256sum "$ROOT/supabase/rollbacks/20261204030000_crm_mass_update_fields.sql" | awk '{print $1}')"
echo "crm mass fields sql passed"
