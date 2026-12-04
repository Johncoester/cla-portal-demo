#!/bin/bash
# The live row guard reads new.system for every CRM table. Scratch Postgres only. Not TEST.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_row_guard_$$"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q)
cleanup() { sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true; }
trap cleanup EXIT
chmod a+rX "$ROOT" "$ROOT/supabase" "$ROOT/supabase/baseline" "$ROOT/supabase/migrations" || true
python3 - << PY
from pathlib import Path
text = Path("$ROOT/supabase/baseline/test_schema.sql").read_text()
start = text.index("CREATE OR REPLACE FUNCTION private.crm_row_guard()")
end = text.index("CREATE OR REPLACE FUNCTION private.crm_sales_profile", start)
src = text[start:end]
needle = "if private.effective_uid() is not null and not private.crm_editor() then raise exception 'You cannot change CRM records.' using errcode = '42501'; end if;"
repl = "if private.effective_uid() is not null then if tg_table_name in ('crm_leads', 'crm_accounts', 'crm_opportunities', 'crm_activities') then if tg_op = 'UPDATE' and coalesce(private.is_admin(), false) is not true and old.owner_id is distinct from auth.uid() then raise exception 'Only the owner or an admin can change this record.' using errcode = '42501'; end if; if tg_op = 'INSERT' and tg_table_name = 'crm_activities' and coalesce(new.system, false) is not true and coalesce(private.is_admin(), false) is not true and not private.crm_editor() and new.owner_id is not null and new.owner_id is distinct from auth.uid() then raise exception 'Only the owner or an admin can change this record.' using errcode = '42501'; end if; if tg_op = 'INSERT' and tg_table_name <> 'crm_activities' and coalesce(private.is_admin(), false) is not true and not private.crm_editor() and new.owner_id is not null and new.owner_id is distinct from auth.uid() then raise exception 'Only the owner or an admin can change this record.' using errcode = '42501'; end if; elsif not private.crm_editor() then raise exception 'You cannot change CRM records.' using errcode = '42501'; end if; end if;"
if src.count(needle) != 1:
    raise SystemExit('baseline guard needle missing')
Path("/tmp/crm-row-guard-live.sql").write_text(src.replace(needle, repl, 1))
PY
"${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\";"
"${PSQL[@]}" -d postgres -c "create database \"$DB\";"
"${PSQL[@]}" -d "$DB" <<'SQL'
create schema if not exists auth;
create schema if not exists private;
create table public.profiles (id uuid primary key, role text, status text default 'active', is_admin boolean default false);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function private.effective_uid() returns uuid language sql stable as $$ select auth.uid() $$;
create function private.is_admin() returns boolean language sql stable as $$ select coalesce((select is_admin from public.profiles where id = auth.uid()), false) $$;
create function private.crm_editor() returns boolean language sql stable as $$ select false $$;
create function private.crm_required(text) returns boolean language sql stable as $$ select false $$;
create function private.office_today() returns date language sql stable as $$ select current_date $$;
create function private.crm_owner_check(p_new uuid, p_old uuid, p_insert boolean) returns uuid language sql stable as $$ select coalesce(p_new, p_old, auth.uid()) $$;
create table public.contacts (id uuid primary key default gen_random_uuid(), email text default '');
create table public.crm_leads (id uuid primary key default gen_random_uuid(), first_name text default '', last_name text default '', email text default '', owner_id uuid, status text default 'Prospecting', role_in_company text default 'Realtor', crm_state text default 'MD', converted_at timestamptz, archived_at timestamptz, created_by uuid, modified_by uuid, modified_at timestamptz, crm_city text default '');
create table public.crm_accounts (id uuid primary key default gen_random_uuid(), name text default '', owner_id uuid, created_by uuid, modified_by uuid, modified_at timestamptz);
create table public.crm_opportunities (id uuid primary key default gen_random_uuid(), name text default '', owner_id uuid, created_by uuid, modified_by uuid, modified_at timestamptz);
create table public.crm_activities (id uuid primary key default gen_random_uuid(), entity text, entity_id uuid, kind text, system boolean default false, owner_id uuid, status text default '', reminder boolean default false, repeat_every text default '', created_by uuid, modified_by uuid, modified_at timestamptz, occurred_on date);
insert into public.profiles (id, role, is_admin) values
  ('a1111111-1111-4111-8111-111111111111', 'Admin', true),
  ('a3333333-3333-4333-8333-333333333333', 'Sales Person', false);
SQL
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 -f /tmp/crm-row-guard-live.sql
"${PSQL[@]}" -d "$DB" <<'SQL'
create trigger crm_leads_guard before insert or update or delete on public.crm_leads for each row execute function private.crm_row_guard();
create trigger crm_accounts_guard before insert or update or delete on public.crm_accounts for each row execute function private.crm_row_guard();
create trigger crm_opportunities_guard before insert or update or delete on public.crm_opportunities for each row execute function private.crm_row_guard();
create trigger crm_activities_guard before insert or update or delete on public.crm_activities for each row execute function private.crm_row_guard();
alter table public.crm_leads disable trigger crm_leads_guard;
alter table public.crm_accounts disable trigger crm_accounts_guard;
alter table public.crm_opportunities disable trigger crm_opportunities_guard;
alter table public.crm_activities disable trigger crm_activities_guard;
insert into public.crm_leads (id, first_name, last_name, owner_id) values ('b1111111-1111-4111-8111-111111111111', 'Ada', 'Lead', 'a3333333-3333-4333-8333-333333333333');
insert into public.crm_accounts (id, name, owner_id) values ('c1111111-1111-4111-8111-111111111111', 'Harbor', 'a3333333-3333-4333-8333-333333333333');
insert into public.crm_opportunities (id, name, owner_id) values ('d1111111-1111-4111-8111-111111111111', 'Opp', 'a3333333-3333-4333-8333-333333333333');
insert into public.crm_activities (id, entity, entity_id, kind, system, owner_id, occurred_on) values ('e1111111-1111-4111-8111-111111111111', 'lead', 'b1111111-1111-4111-8111-111111111111', 'note', true, 'a1111111-1111-4111-8111-111111111111', current_date);
alter table public.crm_leads enable trigger crm_leads_guard;
alter table public.crm_accounts enable trigger crm_accounts_guard;
alter table public.crm_opportunities enable trigger crm_opportunities_guard;
alter table public.crm_activities enable trigger crm_activities_guard;
create function public.crm_match_ids(p_module text, p_filter jsonb) returns setof uuid language sql stable as $$ select id from public.crm_leads where false $$;
SQL
python3 - << PY
from pathlib import Path
src = Path("$ROOT/supabase/migrations/20261125330000_crm_visibility_edit_own.sql").read_text()
start = src.index("create or replace function public.crm_mass_update")
end = src.index("revoke all on function public.crm_mass_update", start)
Path("/tmp/mass-old-fn.sql").write_text(src[start:end])
PY
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 -f /tmp/mass-old-fn.sql
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261204030000_crm_mass_update_fields.sql"
massmd5=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('public.crm_mass_update(text,jsonb,text,text,uuid[])'::regprocedure))")
[[ "$massmd5" == "33942056a9e7ddfa7fc76e2c0a679e04" ]] || { echo "FAIL real mass update md5 $massmd5"; exit 1; }
echo "real mass update $massmd5"
before=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure))")
[[ "$before" == "d6097de0bbe7cdf95b77ed3a32e6f932" ]] || { echo "FAIL live md5 $before"; exit 1; }
echo "before md5 $before"
set +e
"${PSQL[@]}" -d "$DB" -c "set request.jwt.claim.sub to 'a1111111-1111-4111-8111-111111111111'; update public.crm_leads set crm_city = 'X' where id = 'b1111111-1111-4111-8111-111111111111';" >/tmp/row-guard-before.out 2>&1
code=$?
set -e
grep -q 'no field "system"' /tmp/row-guard-before.out || { echo "FAIL expected 42703 without the fix"; cat /tmp/row-guard-before.out; exit 1; }
[[ "$code" != "0" ]] || { echo "FAIL the broken guard saved a lead"; exit 1; }
echo "broken guard refuses a lead"
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261204100000_crm_row_guard_system_field.sql"
after=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure))")
[[ "$after" == "bf376cb3c0c3a7dba142aa9539ad774b" ]] || { echo "FAIL fixed md5 $after"; exit 1; }
massafter=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('public.crm_mass_update(text,jsonb,text,text,uuid[])'::regprocedure))")
[[ "$massafter" == "fd5a7c04d7750bf06671558ec1c6f947" ]] || { echo "FAIL configured-list mass update md5 $massafter"; exit 1; }
echo "after md5 $after"
echo "configured-list mass update $massafter"
"${PSQL[@]}" -d "$DB" <<'SQL'
set request.jwt.claim.sub to 'a1111111-1111-4111-8111-111111111111';
update public.crm_leads set crm_city = 'Baltimore' where id = 'b1111111-1111-4111-8111-111111111111';
update public.crm_accounts set name = 'Harbor Realty' where id = 'c1111111-1111-4111-8111-111111111111';
update public.crm_opportunities set name = 'Opp 2' where id = 'd1111111-1111-4111-8111-111111111111';
insert into public.crm_leads (first_name, last_name, owner_id) values ('New', 'Lead', 'a1111111-1111-4111-8111-111111111111');
select public.crm_mass_update('lead', '{}'::jsonb, 'city', 'Rockville', array['b1111111-1111-4111-8111-111111111111']::uuid[]);
select set_config('request.jwt.claim.sub','a3333333-3333-4333-8333-333333333333', false);
update public.crm_leads set crm_city = 'Owner City' where id = 'b1111111-1111-4111-8111-111111111111';
SQL
echo "admin and owner writes ok"
set +e
"${PSQL[@]}" -d "$DB" -c "set request.jwt.claim.sub to 'a1111111-1111-4111-8111-111111111111'; update public.crm_leads set crm_city = 'Nope' where id = 'b1111111-1111-4111-8111-111111111111';" >/tmp/row-guard-nonowner.out 2>&1
# admin can update someone else's lead. Non-owner is the salesperson.
"${PSQL[@]}" -d "$DB" -c "set request.jwt.claim.sub to 'a3333333-3333-4333-8333-333333333333'; update public.crm_accounts set name = 'Stolen' where id = 'c1111111-1111-4111-8111-111111111111';" >/tmp/row-guard-nonowner.out 2>&1
code=$?
set -e
# account owner IS the salesperson, so that succeeds. Use a lead owned by the admin.
"${PSQL[@]}" -d "$DB" -c "set request.jwt.claim.sub to 'a1111111-1111-4111-8111-111111111111'; insert into public.crm_leads (id, first_name, last_name, owner_id) values ('b2222222-2222-4222-8222-222222222222', 'Mine', 'Admin', 'a1111111-1111-4111-8111-111111111111');"
set +e
"${PSQL[@]}" -d "$DB" -c "set request.jwt.claim.sub to 'a3333333-3333-4333-8333-333333333333'; update public.crm_leads set crm_city = 'Stolen' where id = 'b2222222-2222-4222-8222-222222222222';" >/tmp/row-guard-nonowner.out 2>&1
code=$?
set -e
grep -q 'Only the owner or an admin' /tmp/row-guard-nonowner.out || { echo "FAIL non-owner was not refused"; cat /tmp/row-guard-nonowner.out; exit 1; }
[[ "$code" != "0" ]] || { echo "FAIL non-owner update saved"; exit 1; }
echo "non-owner refused"
set +e
"${PSQL[@]}" -d "$DB" -c "set request.jwt.claim.sub to 'a1111111-1111-4111-8111-111111111111'; update public.crm_activities set kind = 'note' where id = 'e1111111-1111-4111-8111-111111111111';" >/tmp/row-guard-system.out 2>&1
code=$?
set -e
grep -q 'cannot be changed' /tmp/row-guard-system.out || { echo "FAIL system activity was editable"; cat /tmp/row-guard-system.out; exit 1; }
[[ "$code" != "0" ]] || { echo "FAIL system activity saved"; exit 1; }
echo "system activity unchanged"
set +e
"${PSQL[@]}" -d "$DB" -c "set request.jwt.claim.sub to 'a3333333-3333-4333-8333-333333333333'; insert into public.crm_activities (entity, entity_id, kind, system, owner_id, occurred_on) values ('lead', 'b1111111-1111-4111-8111-111111111111', 'note', false, 'a1111111-1111-4111-8111-111111111111', current_date);" >/tmp/row-guard-act.out 2>&1
code=$?
set -e
grep -q 'Only the owner or an admin' /tmp/row-guard-act.out || { echo "FAIL non-owner activity insert was allowed"; cat /tmp/row-guard-act.out; exit 1; }
[[ "$code" != "0" ]] || { echo "FAIL non-owner activity saved"; exit 1; }
echo "activity rules unchanged"
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/rollbacks/20261204100000_crm_row_guard_system_field.sql"
rolled=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure))")
[[ "$rolled" == "d6097de0bbe7cdf95b77ed3a32e6f932" ]] || { echo "FAIL rollback md5 $rolled"; exit 1; }
massrolled=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('public.crm_mass_update(text,jsonb,text,text,uuid[])'::regprocedure))")
[[ "$massrolled" == "33942056a9e7ddfa7fc76e2c0a679e04" ]] || { echo "FAIL mass update rollback md5 $massrolled"; exit 1; }
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261204100000_crm_row_guard_system_field.sql"
again=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure))")
[[ "$again" == "bf376cb3c0c3a7dba142aa9539ad774b" ]] || { echo "FAIL re-apply md5 $again"; exit 1; }
massagain=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('public.crm_mass_update(text,jsonb,text,text,uuid[])'::regprocedure))")
[[ "$massagain" == "fd5a7c04d7750bf06671558ec1c6f947" ]] || { echo "FAIL mass update re-apply md5 $massagain"; exit 1; }
echo "sha256 migration $(sha256sum "$ROOT/supabase/migrations/20261204100000_crm_row_guard_system_field.sql" | awk '{print $1}')"
echo "sha256 rollback $(sha256sum "$ROOT/supabase/rollbacks/20261204100000_crm_row_guard_system_field.sql" | awk '{print $1}')"
echo "crm row guard live sql passed"
