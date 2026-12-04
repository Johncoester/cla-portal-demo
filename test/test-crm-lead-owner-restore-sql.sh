#!/bin/bash
# TEST data fixture for two CRM lead owners. Scratch Postgres only.
# Does not connect to hosted TEST or production.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_lead_owner_restore_$$"
MIG="$ROOT/supabase/migrations/20261204140000_crm_lead_owner_restore.sql"
RB="$ROOT/supabase/rollbacks/20261204140000_crm_lead_owner_restore.sql"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q)
cleanup() { sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true; }
trap cleanup EXIT

"${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\";"
"${PSQL[@]}" -d postgres -c "create database \"$DB\";"
"${PSQL[@]}" -d "$DB" <<'SQL'
create schema if not exists private;
create schema if not exists auth;
create table public.profiles (
  id uuid primary key,
  role text,
  status text default 'active',
  can_own_crm boolean not null default false
);
create table public.contacts (id uuid primary key default gen_random_uuid(), email text not null default '');
create table public.crm_leads (
  id uuid primary key,
  first_name text not null default '',
  last_name text not null default '',
  email text not null default '',
  owner_id uuid,
  status text not null default 'Prospecting',
  role_in_company text not null default '',
  crm_state text not null default '',
  converted_at timestamptz,
  archived_at timestamptz,
  created_by uuid,
  modified_by uuid,
  modified_at timestamptz
);
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create function private.effective_uid() returns uuid language sql stable as $$ select auth.uid() $$;
create function private.is_admin() returns boolean language sql stable as $$ select false $$;
create function private.crm_editor() returns boolean language sql stable as $$ select false $$;
create function private.crm_required(text) returns boolean language sql stable as $$ select false $$;
create function private.me_role() returns text language sql stable as $$ select null::text $$;
insert into public.profiles (id, role, can_own_crm) values
  ('00000000-0000-4000-8d00-000000000003', 'Sales Person', false),
  ('00000000-0000-4000-8d00-000000000004', 'Sales Team', false);
insert into public.crm_leads (id, first_name, last_name, owner_id) values
  ('b54c15f4-2d18-4f77-8c1a-387e508b508d', 'Aaron', 'Kowalski', null),
  ('050a1ce4-cb16-416c-877a-637e29d50548', 'Darius', 'Cole', '00000000-0000-4000-8d00-000000000003'),
  ('11111111-1111-4111-8111-111111111111', 'Other', 'Unassigned', null),
  ('22222222-2222-4222-8222-222222222222', 'Other', 'Sam', '00000000-0000-4000-8d00-000000000003'),
  ('33333333-3333-4333-8333-333333333333', 'Already', 'Sloan', '00000000-0000-4000-8d00-000000000004');
SQL

# The data file updates the two leads. A second run and the rollback are idempotent.
# Triggers are not installed yet, so this checks the WHERE clauses only.
"${PSQL[@]}" -d "$DB" -f "$MIG" > /tmp/lead-owner-restore-1.out 2>&1
grep -q 'crm_lead_owner_restore aaron 1 darius 1' /tmp/lead-owner-restore-1.out
"${PSQL[@]}" -d "$DB" -tAc "select owner_id::text from public.crm_leads where id = 'b54c15f4-2d18-4f77-8c1a-387e508b508d'" | grep -qx '00000000-0000-4000-8d00-000000000004'
"${PSQL[@]}" -d "$DB" -tAc "select owner_id::text from public.crm_leads where id = '050a1ce4-cb16-416c-877a-637e29d50548'" | grep -qx '00000000-0000-4000-8d00-000000000004'
"${PSQL[@]}" -d "$DB" -tAc "select count(*) from public.crm_leads where id = '11111111-1111-4111-8111-111111111111' and owner_id is null" | grep -qx 1
"${PSQL[@]}" -d "$DB" -tAc "select count(*) from public.crm_leads where id = '22222222-2222-4222-8222-222222222222' and owner_id = '00000000-0000-4000-8d00-000000000003'" | grep -qx 1
"${PSQL[@]}" -d "$DB" -tAc "select can_own_crm::text from public.profiles where id = '00000000-0000-4000-8d00-000000000004'" | grep -qx false

"${PSQL[@]}" -d "$DB" -f "$MIG" > /tmp/lead-owner-restore-2.out 2>&1
grep -q 'crm_lead_owner_restore aaron 0 darius 0' /tmp/lead-owner-restore-2.out

"${PSQL[@]}" -d "$DB" -f "$RB" > /tmp/lead-owner-restore-rb.out 2>&1
grep -q 'crm_lead_owner_restore_rollback aaron 1 darius 1' /tmp/lead-owner-restore-rb.out
"${PSQL[@]}" -d "$DB" -tAc "select count(*) from public.crm_leads where id = 'b54c15f4-2d18-4f77-8c1a-387e508b508d' and owner_id is null" | grep -qx 1
"${PSQL[@]}" -d "$DB" -tAc "select count(*) from public.crm_leads where id = '050a1ce4-cb16-416c-877a-637e29d50548' and owner_id = '00000000-0000-4000-8d00-000000000003'" | grep -qx 1
"${PSQL[@]}" -d "$DB" -tAc "select count(*) from public.crm_leads where id = '33333333-3333-4333-8333-333333333333' and owner_id = '00000000-0000-4000-8d00-000000000004'" | grep -qx 1
"${PSQL[@]}" -d "$DB" -f "$RB" > /tmp/lead-owner-restore-rb2.out 2>&1
grep -q 'crm_lead_owner_restore_rollback aaron 0 darius 0' /tmp/lead-owner-restore-rb2.out

# Put the two leads back, then install the live row guard and the live owner check.
# Sloan is Sales Team with Can own CRM records off, so the guard refuses the write.
# The trigger stays enabled and the profiles row is not changed.
"${PSQL[@]}" -d "$DB" -f "$MIG" >/dev/null
"${PSQL[@]}" -d "$DB" -f "$RB" >/dev/null
"${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/migrations/20261127020000_crm_sales_person_owners.sql" >/dev/null
"${PSQL[@]}" -d "$DB" <<'SQL'
create or replace function private.crm_row_guard() returns trigger
language plpgsql security definer
set search_path = pg_catalog, public, extensions
as $fn$
begin
  if tg_op = 'DELETE' then raise exception 'CRM records are never deleted; archive them instead.' using errcode = 'P0001'; end if;
  if private.effective_uid() is not null then
    if tg_table_name in ('crm_leads', 'crm_accounts', 'crm_opportunities', 'crm_activities') then
      if tg_op = 'UPDATE' and coalesce(private.is_admin(), false) is not true and old.owner_id is distinct from auth.uid() then
        raise exception 'Only the owner or an admin can change this record.' using errcode = '42501';
      end if;
    elsif not private.crm_editor() then
      raise exception 'You cannot change CRM records.' using errcode = '42501';
    end if;
  end if;
  new.owner_id := private.crm_owner_check(new.owner_id, case when tg_op = 'UPDATE' then old.owner_id end, tg_op = 'INSERT');
  if tg_op = 'INSERT' then new.created_by := coalesce(private.effective_uid(), new.created_by);
  else new.modified_by := coalesce(private.effective_uid(), new.modified_by); new.modified_at := now(); end if;
  if tg_table_name = 'crm_leads' then
    if new.email <> '' and (tg_op = 'INSERT' or lower(new.email) <> lower(old.email)) and exists (select 1 from public.contacts c where lower(c.email) = lower(new.email)) then
      raise exception 'This person is already a client (one person per email).' using errcode = '23505'; end if;
    if tg_op = 'INSERT' or new.last_name is distinct from old.last_name then
      if btrim(new.last_name) = '' then raise exception 'Last Name is required.' using errcode = 'P0001'; end if;
    end if;
  end if;
  return new;
end
$fn$;
create trigger crm_leads_guard before insert or update or delete on public.crm_leads
  for each row execute function private.crm_row_guard();
SQL
# The sales-person owners file may replace the check. Confirm it is the live rule, then apply the fixture with the trigger enabled.
"${PSQL[@]}" -d "$DB" -tAc "select position('can_own_crm or role = ''Sales Person''' in pg_get_functiondef('private.crm_owner_check(uuid,uuid,boolean)'::regprocedure)) > 0" | grep -qx t
before=$("${PSQL[@]}" -d "$DB" -tAc "select count(*) from pg_trigger where tgname = 'crm_leads_guard' and tgenabled = 'O'")
[[ "$before" == "1" ]]
set +e
"${PSQL[@]}" -d "$DB" -f "$MIG" > /tmp/lead-owner-restore-live.out 2>&1
live_ec=$?
set -e
[[ "$live_ec" -ne 0 ]]
grep -q 'The owner must be an active user who can own CRM records.' /tmp/lead-owner-restore-live.out
"${PSQL[@]}" -d "$DB" -tAc "select count(*) from public.crm_leads where id = 'b54c15f4-2d18-4f77-8c1a-387e508b508d' and owner_id is null" | grep -qx 1
"${PSQL[@]}" -d "$DB" -tAc "select count(*) from public.crm_leads where id = '050a1ce4-cb16-416c-877a-637e29d50548' and owner_id = '00000000-0000-4000-8d00-000000000003'" | grep -qx 1
after=$("${PSQL[@]}" -d "$DB" -tAc "select count(*) from pg_trigger where tgname = 'crm_leads_guard' and tgenabled = 'O'")
[[ "$after" == "1" ]]
"${PSQL[@]}" -d "$DB" -tAc "select can_own_crm::text from public.profiles where id = '00000000-0000-4000-8d00-000000000004'" | grep -qx false
echo "crm lead owner restore passed"
