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
echo "picklists through the real settings check"
python3 - << PY
from pathlib import Path
text = Path("$ROOT/supabase/baseline/test_schema.sql").read_text()
start = text.index("CREATE OR REPLACE FUNCTION private.crm_row_guard()")
end = text.index("CREATE OR REPLACE FUNCTION private.crm_sales_profile", start)
src = text[start:end]
needle = "if private.effective_uid() is not null and not private.crm_editor() then raise exception 'You cannot change CRM records.' using errcode = '42501'; end if;"
repl = "if private.effective_uid() is not null then if tg_table_name in ('crm_leads', 'crm_accounts', 'crm_opportunities', 'crm_activities') then if tg_op = 'UPDATE' and coalesce(private.is_admin(), false) is not true and old.owner_id is distinct from auth.uid() then raise exception 'Only the owner or an admin can change this record.' using errcode = '42501'; end if; if tg_op = 'INSERT' and tg_table_name = 'crm_activities' and coalesce(new.system, false) is not true and coalesce(private.is_admin(), false) is not true and not private.crm_editor() and new.owner_id is not null and new.owner_id is distinct from auth.uid() then raise exception 'Only the owner or an admin can change this record.' using errcode = '42501'; end if; if tg_op = 'INSERT' and tg_table_name <> 'crm_activities' and coalesce(private.is_admin(), false) is not true and not private.crm_editor() and new.owner_id is not null and new.owner_id is distinct from auth.uid() then raise exception 'Only the owner or an admin can change this record.' using errcode = '42501'; end if; elsif not private.crm_editor() then raise exception 'You cannot change CRM records.' using errcode = '42501'; end if; end if;"
Path("/tmp/crm-row-guard-live.sql").write_text(src.replace(needle, repl, 1))
PY
"${PSQL[@]}" -d "$DB" <<'SQL'
create schema if not exists private;
create function private.effective_uid() returns uuid language sql stable as $$ select auth.uid() $$;
create function private.is_admin() returns boolean language sql stable as $$ select coalesce((select is_admin from public.profiles where id = auth.uid()), false) $$;
create function private.crm_editor() returns boolean language sql stable as $$ select false $$;
create function private.crm_required(text) returns boolean language sql stable as $$ select false $$;
create function private.crm_owner_check(p_new uuid, p_old uuid, p_insert boolean) returns uuid language sql stable as $$ select coalesce(p_new, p_old, auth.uid()) $$;
alter table public.crm_leads add column if not exists converted_at timestamptz, add column if not exists archived_at timestamptz, add column if not exists modified_by uuid;
alter table public.crm_accounts add column if not exists created_by uuid, add column if not exists modified_by uuid;
alter table public.crm_opportunities add column if not exists created_by uuid, add column if not exists modified_by uuid;
alter table public.contacts add column if not exists crm_state text default '';
create table if not exists public.crm_activities (id uuid primary key default gen_random_uuid(), entity text, entity_id uuid, kind text, system boolean default false, owner_id uuid);
SQL
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 -f /tmp/crm-row-guard-live.sql
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261204100000_crm_row_guard_system_field.sql"
echo "configured-list function timing"
"${PSQL[@]}" -d "$DB" <<'SQL'
delete from public.crm_leads where id = 'b1111111-1111-4111-8111-111111111111';
delete from public.mass_timing;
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
"${PSQL[@]}" -d "$DB" -c "select ms, updated from public.mass_timing;"
timed=$("${PSQL[@]}" -d "$DB" -tAc "select updated from public.mass_timing")
[[ "$timed" == "110000" ]] || { echo "FAIL configured-list timing updated $timed"; exit 1; }
"${PSQL[@]}" -d "$DB" -c "insert into public.crm_leads (id, first_name, last_name, owner_id) values ('b1111111-1111-4111-8111-111111111111', 'Other', 'Owner', 'a1111111-1111-4111-8111-111111111111');"
newmass=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('public.crm_mass_update(text,jsonb,text,text,uuid[])'::regprocedure))")
[[ "$newmass" == "fd5a7c04d7750bf06671558ec1c6f947" ]] || { echo "FAIL configured-list mass update md5 $newmass"; exit 1; }
"${PSQL[@]}" -d "$DB" <<'SQL'
drop trigger if exists crm_leads_guard on public.crm_leads;
drop trigger if exists crm_accounts_guard on public.crm_accounts;
drop trigger if exists crm_opportunities_guard on public.crm_opportunities;
drop trigger if exists crm_activities_guard on public.crm_activities;
create trigger crm_leads_guard before insert or update or delete on public.crm_leads for each row execute function private.crm_row_guard();
create trigger crm_accounts_guard before insert or update or delete on public.crm_accounts for each row execute function private.crm_row_guard();
create trigger crm_opportunities_guard before insert or update or delete on public.crm_opportunities for each row execute function private.crm_row_guard();
create trigger crm_activities_guard before insert or update or delete on public.crm_activities for each row execute function private.crm_row_guard();
alter table public.crm_leads add column if not exists account_id uuid, add column if not exists custom jsonb not null default '{}';
alter table public.contacts add column if not exists lead_source text not null default '', add column if not exists crm_lead_id uuid, add column if not exists custom jsonb not null default '{}';
alter table public.crm_accounts add column if not exists custom jsonb not null default '{}';
alter table public.crm_opportunities add column if not exists custom jsonb not null default '{}';
create table if not exists public.crm_picklist_options (
  list_key text not null, value text not null, label text not null, position int not null default 0, retired boolean not null default false,
  primary key (list_key, value));
create table if not exists public.crm_field_settings (
  scope text not null, key text not null, required boolean not null default false, primary key (scope, key));
create table if not exists public.crm_custom_fields (
  id uuid primary key default gen_random_uuid(), entity text, label text, type text, position int default 0,
  archived_at timestamptz, required boolean default false, unique_values boolean default false,
  perm_edit text[], config jsonb not null default '{}');
SQL
python3 - << PY
from pathlib import Path
root = Path("$ROOT")
def grab(path, start, stop):
    out, on = [], False
    for line in Path(path).read_text().splitlines(keepends=True):
        if not on:
            if line.startswith(start):
                on = True
                out.append(line)
            continue
        if line.startswith(stop):
            break
        out.append(line)
    if not out:
        raise SystemExit("missing " + start + " in " + str(path))
    return "".join(out)
def live_path(sql):
    return sql.replace("set search_path = public", "set search_path = pg_catalog, public, extensions")
parts = [
    live_path(grab(root / "supabase/migrations/20261105222924_crm_settings.sql", "create or replace function private.crm_required", "create or replace function private.crm_custom_in")),
    grab(root / "supabase/migrations/20261105223011_crm_janine_nov3.sql", "create or replace function private.crm_list_label", "insert into").replace(
        "create or replace function private.crm_list_label(k text) returns text language sql immutable as \$\$",
        "create or replace function private.crm_list_label(k text) returns text language sql immutable set search_path = pg_catalog, public, extensions as \$\$"),
    # The live custom-in body is not in the repo. TEST uses effective_uid and includes Preprocessor.
    grab(root / "supabase/migrations/20261105222939_crm_nov3b.sql", "create or replace function private.crm_custom_in", "create or replace function private.crm_dup_key"),
    live_path(grab(root / "supabase/migrations/20261105223011_crm_janine_nov3.sql", "create or replace function private.crm_settings_row", "create or replace function public.crm_convert_lead")),
]
Path("/tmp/crm-settings-live.sql").write_text("\n".join(parts))
PY
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 -f /tmp/crm-settings-live.sql
settings_md5=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('private.crm_settings_row()'::regprocedure))")
list_md5=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('private.crm_list_check(text,text,text,text,boolean,text)'::regprocedure))")
label_md5=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('private.crm_list_label(text)'::regprocedure))")
active_md5=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('private.crm_option_active(text,text)'::regprocedure))")
custom_md5=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('private.crm_custom_in(text,jsonb,jsonb,boolean,boolean)'::regprocedure))")
# settings row, list check, list label, and option active match TEST once the search path is pg_catalog, public, extensions.
# custom in stays the latest body in the repo. TEST's body is not in the repo (it uses effective_uid and includes Preprocessor).
[[ "$settings_md5" == "ed84988d2e5bb759e26c090f4d73b98d" ]] || { echo "FAIL settings row md5 $settings_md5"; exit 1; }
[[ "$list_md5" == "0aa05d8c82dd0e113dd84dee3f1a41be" ]] || { echo "FAIL list check md5 $list_md5"; exit 1; }
[[ "$label_md5" == "17c092dc1e7b795c2b65c011744f8ef6" ]] || { echo "FAIL list label md5 $label_md5"; exit 1; }
[[ "$active_md5" == "19235465f62bb1123c065245c7e8a705" ]] || { echo "FAIL option active md5 $active_md5"; exit 1; }
[[ "$custom_md5" == "eaa98cdd3759b7e04a68645fef281325" ]] || { echo "FAIL custom in md5 $custom_md5"; exit 1; }
echo "settings row $settings_md5"
echo "list check $list_md5"
"${PSQL[@]}" -d "$DB" <<'SQL'
drop trigger if exists contacts_zz_settings on public.contacts;
drop trigger if exists crm_leads_zz_settings on public.crm_leads;
drop trigger if exists crm_accounts_zz_settings on public.crm_accounts;
drop trigger if exists crm_opportunities_zz_settings on public.crm_opportunities;
create trigger contacts_zz_settings before insert or update on public.contacts for each row execute function private.crm_settings_row();
create trigger crm_leads_zz_settings before insert or update on public.crm_leads for each row execute function private.crm_settings_row();
create trigger crm_accounts_zz_settings before insert or update on public.crm_accounts for each row execute function private.crm_settings_row();
create trigger crm_opportunities_zz_settings before insert or update on public.crm_opportunities for each row execute function private.crm_settings_row();
SQL
# DEAL-PARTIES-3 (20261216140000) adds company type mortgage_company. Bring the mass update
# function and the crm_accounts kind check to the state that migration leaves, so every value
# the screens offer is saved against the live rules. The fingerprint checks above are unchanged.
DP3="$ROOT/supabase/migrations/20261216140000_deal_parties_3_crm_company_link.sql"
chmod a+r "$DP3" || true
python3 - "$DP3" << 'PY'
import sys
from pathlib import Path
src = Path(sys.argv[1]).read_text()
def block(tag):
    start = src.index("do " + tag)
    end = src.index(tag + ";", start) + len(tag) + 1
    return src[start:end]
Path("/tmp/crm-mass-dp3-kinds.sql").write_text(block("$kinds$") + "\n" + block("$mass$") + "\n")
PY
"${PSQL[@]}" -d "$DB" <<'SQL'
alter table public.crm_accounts add constraint crm_accounts_kind_check
  check (kind in ('brokerage', 'lender', 'payoff_lender', 'hoa', 'utility', 'other'));
SQL
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 -f /tmp/crm-mass-dp3-kinds.sql
# The kinds block also adds mortgage_company to the accountKind list. Remove that row so the
# seed below inserts the screen's own list, as it does today.
"${PSQL[@]}" -d "$DB" -c "delete from public.crm_picklist_options where list_key = 'accountKind' and value = 'mortgage_company';"
kindcheck=$("${PSQL[@]}" -d "$DB" -tAc "select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.crm_accounts'::regclass and conname = 'crm_accounts_kind_check'")
[[ "$kindcheck" == *mortgage_company* ]] || { echo "FAIL kind check did not gain mortgage_company ($kindcheck)"; exit 1; }
masskind=$("${PSQL[@]}" -d "$DB" -tAc "select position(\$n\$(field = 'kind' and val in ('brokerage', 'lender', 'mortgage_company', 'payoff_lender', 'hoa', 'utility', 'other'))\$n\$ in pg_get_functiondef('public.crm_mass_update(text,jsonb,text,text,uuid[])'::regprocedure)) > 0")
[[ "$masskind" == "t" ]] || { echo "FAIL mass update did not gain mortgage_company"; exit 1; }
echo "deal-parties-3 company type applied"
node --input-type=module -e "
import { writeFileSync } from 'node:fs';
import { bulkFieldsFor } from './js/data/crm-bulk.js';
import { defaultSettings } from './js/data/crm-config.js';
const cfg = defaultSettings();
cfg.picklists.relationshipStatus = cfg.picklists.relationshipStatus.map((o) => {
  if (o.value === 'Churn') return { ...o, retired: true };
  if (o.value === 'Prospecting') return { ...o, label: 'New Client - 2nd Deal' };
  return o;
});
for (const value of ['Loan Processor', 'Loan Closer', 'Loan Originator', 'Mortgage Processor']) {
  if (!cfg.picklists.roleInCompany.some((o) => o.value === value)) cfg.picklists.roleInCompany.push({ value, label: value, retired: false });
}
if (cfg.picklists.roleInCompany.filter((o) => !o.retired).length !== 10) throw new Error('expected TEST\\'s 10 roles');
if (cfg.picklists.leadSource.filter((o) => !o.retired).length !== 17) throw new Error('expected TEST\\'s 17 lead sources');
const q = (s) => \"'\" + String(s).replace(/'/g, \"''\") + \"'\";
let pos = 0;
const seed = ['set request.jwt.claim.sub to \\'a1111111-1111-4111-8111-111111111111\\';'];
for (const [key, list] of Object.entries(cfg.picklists)) {
  for (const o of list) {
    pos += 10;
    seed.push('insert into public.crm_picklist_options (list_key, value, label, position, retired) values (' + [q(key), q(o.value), q(o.label), String(pos), o.retired ? 'true' : 'false'].join(', ') + ');');
  }
}
const ids = { lead: 'b1111111-1111-4111-8111-111111111111', contact: 'c1111111-1111-4111-8111-111111111111', account: 'e3333333-3333-4333-8333-333333333333', opportunity: 'd2222222-2222-4222-8222-222222222222' };
const saves = [\"do \$saves\$\", \"begin\", \"perform set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);\", \"update public.crm_opportunities set stage = 'New' where id = 'd2222222-2222-4222-8222-222222222222';\"];
let offered = 0;
for (const m of ['lead', 'contact', 'account', 'opportunity']) {
  for (const f of bulkFieldsFor(m, cfg)) {
    if (f.type !== 'picklist') continue;
    for (const o of f.options) {
      const v = o && typeof o === 'object' ? o.value : o;
      offered += 1;
      saves.push('perform public.crm_mass_update(' + [q(m), 'null', q(f.key), q(v), \"array['\" + ids[m] + \"']::uuid[]\"].join(', ') + ');');
    }
  }
}
if (offered !== 224) throw new Error('offered ' + offered + ' values, expected 224');
saves.push('end \$saves\$;');
writeFileSync('/tmp/crm-picklist-seed.sql', seed.join('\n'));
writeFileSync('/tmp/crm-picklist-saves.sql', saves.join('\n'));
"
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 -f /tmp/crm-picklist-seed.sql
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 -f /tmp/crm-picklist-saves.sql
"${PSQL[@]}" -d "$DB" <<'SQL'
do $chk$
begin
  perform set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);
  begin
    perform public.crm_mass_update('lead', null, 'relationshipStatus', 'Potential/Warm', array['b1111111-1111-4111-8111-111111111111']::uuid[]);
    raise exception 'saved Potential/Warm';
  exception when check_violation then
    if sqlstate <> '23514' then raise exception 'Potential/Warm sqlstate %', sqlstate; end if;
  end;
  begin
    perform public.crm_mass_update('lead', null, 'relationshipStatus', 'Unresponsive', array['b1111111-1111-4111-8111-111111111111']::uuid[]);
    raise exception 'saved Unresponsive';
  exception when check_violation then
    if sqlstate <> '23514' then raise exception 'Unresponsive sqlstate %', sqlstate; end if;
  end;
  begin
    perform public.crm_mass_update('lead', null, 'relationshipStatus', 'Converted/Current Client', array['b1111111-1111-4111-8111-111111111111']::uuid[]);
    raise exception 'saved Converted/Current Client';
  exception when check_violation then
    if sqlstate <> '23514' then raise exception 'Converted/Current Client sqlstate %', sqlstate; end if;
  end;
  begin
    perform public.crm_mass_update('lead', null, 'relationshipStatus', 'Churn', array['b1111111-1111-4111-8111-111111111111']::uuid[]);
    raise exception 'saved Churn on a lead';
  exception when check_violation then
    if sqlstate <> '23514' then raise exception 'lead Churn sqlstate %', sqlstate; end if;
  end;
  begin
    perform public.crm_mass_update('contact', null, 'relationshipStatus', 'Churn', array['c1111111-1111-4111-8111-111111111111']::uuid[]);
    raise exception 'saved retired Churn';
  exception when check_violation then
    if sqlstate <> '23514' then raise exception 'client Churn sqlstate %', sqlstate; end if;
  end;
end $chk$;
SQL
echo "picklists ok"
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
