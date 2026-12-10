#!/bin/sh
# Sales Person convert of a lead they own. Fresh scratch Postgres only.
# Does not connect to hosted TEST or production.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
BIN=/usr/lib/postgresql/16/bin
if [ ! -x "$BIN/initdb" ]; then echo "postgresql 16 client is required"; exit 1; fi
PGDATA=$(mktemp -d /tmp/cla-convert-sql.XXXXXX)
PORT=55436
cleanup() { "$BIN/pg_ctl" -D "$PGDATA" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$PGDATA"; }
trap cleanup EXIT
"$BIN/initdb" -D "$PGDATA" --auth=trust --username=postgres >/tmp/cla-convert-sql-init.log
"$BIN/pg_ctl" -D "$PGDATA" -o "-p $PORT -k /tmp -c listen_addresses=" -l /tmp/cla-convert-sql-pg.log start >/dev/null
"$BIN/createdb" -h /tmp -p "$PORT" -U postgres cla_convert
PSQL="$BIN/psql -h /tmp -p $PORT -U postgres -d cla_convert -v ON_ERROR_STOP=1"
FN=$(mktemp /tmp/cla-convert-fn.XXXXXX.sql)
python3 - "$ROOT/supabase/baseline/test_schema.sql" "$FN" << 'PY'
import re, sys
sql = open(sys.argv[1]).read()
m = re.search(
    r"CREATE OR REPLACE FUNCTION private\.rpc_crm_convert_lead\(p_lead uuid, p jsonb DEFAULT '\{\}'::jsonb\)\n"
    r" RETURNS jsonb\n LANGUAGE plpgsql\n SECURITY DEFINER\n"
    r" SET search_path TO 'pg_catalog', 'public', 'extensions'\nAS \$function\$.*?\$function\$",
    sql, re.S)
if not m:
    raise SystemExit('baseline convert function not found')
body = m.group(0)
repls = [
    ("perform private.crm_need(true);", "perform private.crm_need();"),
    ("if l.id is null or not private.crm_owner_ok(l.owner_id) then raise exception 'Lead not found.' using errcode = 'P0002'; end if;",
     "if l.id is null then raise exception 'Lead not found.' using errcode = 'P0002'; end if; if coalesce(private.is_admin(), false) is not true and l.owner_id is distinct from auth.uid() then raise exception 'Only the owner or an admin can change this record.' using errcode = '42501'; end if;"),
    ("not private.crm_account_visible(v_acc)", "not exists (select 1 from public.crm_accounts a where a.id = v_acc)"),
]
for old, new in repls:
    n = body.count(old)
    if n != 1:
        raise SystemExit('needle count %s for %s' % (n, old[:40]))
    body = body.replace(old, new, 1)
open(sys.argv[2], 'w').write(body + ';\n')
PY

$PSQL << 'SQL' >/dev/null
create schema if not exists auth;
create schema if not exists private;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('app.uid', true), '')::uuid $$;
create or replace function private.effective_uid() returns uuid language sql stable security definer
  set search_path = pg_catalog, public, extensions as $$ select auth.uid() $$;
create or replace function private.is_admin() returns boolean language sql stable security definer
  set search_path = pg_catalog, public, extensions as $$
  select current_setting('app.role', true) in ('Admin', 'Super admin') $$;
create or replace function private.crm_in_pool(p uuid) returns boolean language sql stable
  set search_path = pg_catalog, public, extensions as $$ select true $$;
create or replace function private.crm_need(p_edit boolean default false) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, extensions as $$
begin
  if p_edit and current_setting('app.role', true) in ('Processor', 'Preprocessor') then
    raise exception 'The Processor has read-only access to the CRM.' using errcode = '42501';
  end if;
end $$;
create table public.profiles (id uuid primary key, email text not null default '', status text not null default 'active');
create table public.crm_accounts (id uuid primary key default gen_random_uuid(), name text not null default '', kind text, state text, owner_id uuid, created_by uuid);
create table public.crm_opportunities (id uuid primary key default gen_random_uuid(), name text not null, contact_id uuid, account_id uuid, owner_id uuid, created_by uuid);
create table public.crm_activities (id uuid primary key default gen_random_uuid(), entity text, entity_id uuid, kind text, subject text, system boolean not null default false, created_by uuid, owner_id uuid);
create table public.crm_leads (
  id uuid primary key default gen_random_uuid(), first_name text not null default '', last_name text not null default '',
  company text not null default '', email text not null default '', phone text not null default '', contact_type text,
  source text not null default '', status text not null default 'Prospecting', owner_id uuid, notes text not null default '',
  converted_at timestamptz, converted_contact_id uuid, converted_account_id uuid, archived_at timestamptz, account_id uuid,
  role_in_company text not null default '', title text not null default '', mobile text not null default '',
  assistant text not null default '', asst_phone text not null default '', agent_split numeric(5,2), license_no text not null default '',
  sales_volume_last_year numeric(16,2), deals_closed_last_year integer, zillow_url text not null default '', zillow_moved boolean,
  crm_street text not null default '', crm_city text not null default '', crm_state text not null default '', crm_zip text not null default '',
  crm_county text not null default '', links jsonb not null default '{}'::jsonb);
create table public.contacts (
  id uuid primary key default gen_random_uuid(), first_name text not null, last_name text not null default '',
  email text not null default '', phone text not null default '', company text not null default '', contact_type text,
  created_by uuid, account_id uuid, crm_stage text, crm_notes text not null default '', crm_lead_id uuid, crm_owner_id uuid,
  relationship_status text, lead_source text, role_in_company text not null default '', title text not null default '',
  mobile text not null default '', assistant text not null default '', asst_phone text not null default '', agent_split numeric(5,2),
  license_no text not null default '', sales_volume_last_year numeric(16,2), deals_closed_last_year integer,
  zillow_url text not null default '', zillow_moved boolean, crm_street text not null default '', crm_city text not null default '',
  crm_state text not null default '', crm_zip text not null default '', crm_county text not null default '',
  links jsonb not null default '{}'::jsonb, tags text[] not null default '{}'::text[], crm_archived_at timestamptz, custom jsonb);
create or replace function private.contacts_crm_guard() returns trigger language plpgsql security definer
  set search_path = pg_catalog, public, extensions as $fn$
begin
  if private.effective_uid() is not null and coalesce(private.is_admin(), false) is not true and old.crm_owner_id is distinct from auth.uid()
     and (new.crm_owner_id is distinct from old.crm_owner_id or new.relationship_status is distinct from old.relationship_status
          or new.lead_source is distinct from old.lead_source or new.role_in_company is distinct from old.role_in_company
          or new.title is distinct from old.title or new.links is distinct from old.links or new.crm_state is distinct from old.crm_state) then
    raise exception 'Only the owner or an admin can change this record.' using errcode = '42501';
  end if;
  return new;
end $fn$;
create trigger contacts_crm_guard before update on public.contacts for each row execute function private.contacts_crm_guard();
create or replace function private.crm_row_guard() returns trigger language plpgsql security definer
  set search_path = pg_catalog, public, extensions as $fn$
begin
  if tg_op = 'UPDATE' and coalesce(private.is_admin(), false) is not true and old.owner_id is distinct from auth.uid() then
    raise exception 'lead guard: only the owner or an admin can change this record.' using errcode = '42501';
  end if;
  return new;
end $fn$;
create trigger crm_leads_row_guard before update on public.crm_leads for each row execute function private.crm_row_guard();
insert into public.profiles (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'sam@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'ada@example.test'),
  ('33333333-3333-3333-3333-333333333333', 'pat@example.test'),
  ('44444444-4444-4444-4444-444444444444', 'paula@example.test'),
  ('55555555-5555-5555-5555-555555555555', 'pre@example.test'),
  ('66666666-6666-6666-6666-666666666666', 'team@example.test');
SQL
$PSQL -f "$FN" >/dev/null
rm -f "$FN"

BEFORE=$($PSQL -tAc "select md5(pg_get_functiondef('private.rpc_crm_convert_lead(uuid,jsonb)'::regprocedure))")
GUARD_BEFORE=$($PSQL -tAc "select md5(pg_get_functiondef('private.contacts_crm_guard()'::regprocedure))")
ROW_BEFORE=$($PSQL -tAc "select md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure))")

# The bug, before the migration: the owner is refused and no client is saved. An admin is not.
$PSQL << 'SQL' >/dev/null
do $t$
declare lid uuid; msg text; n int;
begin
  perform set_config('app.uid', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('app.role', 'Sales Person', true);
  insert into public.crm_leads (first_name, last_name, email, owner_id, title, status, source)
    values ('Sam', 'Seller', 'before.sam@example.test', '11111111-1111-1111-1111-111111111111', 'Agent', 'Prospecting', 'Referral')
    returning id into lid;
  begin
    perform private.rpc_crm_convert_lead(lid, '{}'::jsonb);
    raise exception 'sales owner converted before the fix';
  exception when others then msg := sqlerrm;
  end;
  if msg <> 'Only the owner or an admin can change this record.' then
    raise exception 'before sales message %', msg;
  end if;
  if msg like 'lead guard:%' then raise exception 'the lead update refused the owner'; end if;
  select count(*) into n from public.contacts where email = 'before.sam@example.test';
  if n <> 0 then raise exception 'before sales left a client'; end if;
  if (select converted_at from public.crm_leads where id = lid) is not null then
    raise exception 'before sales marked the lead converted';
  end if;
  perform set_config('app.uid', '22222222-2222-2222-2222-222222222222', true);
  perform set_config('app.role', 'Admin', true);
  insert into public.crm_leads (first_name, last_name, email, owner_id)
    values ('Ada', 'Lead', 'before.ada@example.test', '33333333-3333-3333-3333-333333333333')
    returning id into lid;
  perform private.rpc_crm_convert_lead(lid, '{}'::jsonb);
end $t$;
SQL

$PSQL -f "$ROOT/supabase/migrations/20261210140000_crm_convert_lead_owner.sql" >/dev/null
AFTER=$($PSQL -tAc "select md5(pg_get_functiondef('private.rpc_crm_convert_lead(uuid,jsonb)'::regprocedure))")
GUARD_AFTER=$($PSQL -tAc "select md5(pg_get_functiondef('private.contacts_crm_guard()'::regprocedure))")
ROW_AFTER=$($PSQL -tAc "select md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure))")

$PSQL << 'SQL' >/dev/null
do $t$
declare
  sales uuid := '11111111-1111-1111-1111-111111111111';
  admin uuid := '22222222-2222-2222-2222-222222222222';
  other uuid := '33333333-3333-3333-3333-333333333333';
  proc uuid := '44444444-4444-4444-4444-444444444444';
  prep uuid := '55555555-5555-5555-5555-555555555555';
  team uuid := '66666666-6666-6666-6666-666666666666';
  lid uuid; cid uuid; n int; msg text;
begin
  perform set_config('app.uid', sales::text, true);
  perform set_config('app.role', 'Sales Person', true);
  insert into public.crm_leads (first_name, last_name, email, owner_id, status, source, title, role_in_company, crm_state, notes)
    values ('Sam', 'Seller', 'sam.seller@example.test', sales, 'Prospecting', 'Referral', 'Agent', 'Buyer agent', 'MD', 'wants a closing')
    returning id into lid;
  perform private.rpc_crm_convert_lead(lid, '{}'::jsonb);
  select id into cid from public.contacts where email = 'sam.seller@example.test';
  if (select crm_owner_id from public.contacts where id = cid) is distinct from sales then raise exception 'sales client owner'; end if;
  if (select title from public.contacts where id = cid) is distinct from 'Agent' then raise exception 'sales client title'; end if;
  if (select relationship_status from public.contacts where id = cid) is distinct from 'Prospecting' then raise exception 'sales client status'; end if;
  if (select crm_state from public.contacts where id = cid) is distinct from 'MD' then raise exception 'sales client state'; end if;
  if (select status from public.crm_leads where id = lid) is distinct from 'Converted/Current Client' then raise exception 'lead status'; end if;
  if (select converted_contact_id from public.crm_leads where id = lid) is distinct from cid then raise exception 'lead link'; end if;
  begin
    perform private.rpc_crm_convert_lead(lid, '{}'::jsonb);
    raise exception 'second convert succeeded';
  exception when others then
    if sqlerrm is distinct from 'This lead was already converted.' then raise exception 'second convert %', sqlerrm; end if;
  end;

  insert into public.crm_leads (first_name, last_name, email, owner_id)
    values ('Other', 'Lead', 'other.lead@example.test', other) returning id into lid;
  begin
    perform private.rpc_crm_convert_lead(lid, '{}'::jsonb);
    raise exception 'non-owner succeeded';
  exception when others then
    if sqlerrm is distinct from 'Only the owner or an admin can change this record.' then raise exception 'non-owner %', sqlerrm; end if;
  end;
  select count(*) into n from public.contacts where email = 'other.lead@example.test';
  if n <> 0 then raise exception 'non-owner left a client'; end if;

  perform set_config('app.uid', admin::text, true);
  perform set_config('app.role', 'Admin', true);
  perform private.rpc_crm_convert_lead(lid, '{}'::jsonb);
  if (select crm_owner_id from public.contacts where email = 'other.lead@example.test') is distinct from other then
    raise exception 'admin did not keep the lead owner';
  end if;

  perform set_config('app.uid', proc::text, true);
  perform set_config('app.role', 'Processor', true);
  insert into public.crm_leads (first_name, last_name, email, owner_id)
    values ('Proc', 'Lead', 'proc.lead@example.test', proc) returning id into lid;
  begin
    perform private.rpc_crm_convert_lead(lid, '{}'::jsonb);
    raise exception 'processor succeeded';
  exception when others then
    if sqlerrm is distinct from 'The Processor has read-only access to the CRM.' then raise exception 'processor %', sqlerrm; end if;
  end;
  select count(*) into n from public.contacts where email = 'proc.lead@example.test';
  if n <> 0 then raise exception 'processor left a client'; end if;
  if (select converted_at from public.crm_leads where id = lid) is not null then raise exception 'processor converted the lead'; end if;

  perform set_config('app.uid', prep::text, true);
  perform set_config('app.role', 'Preprocessor', true);
  insert into public.crm_leads (first_name, last_name, email, owner_id)
    values ('Prep', 'Lead', 'prep.lead@example.test', prep) returning id into lid;
  begin
    perform private.rpc_crm_convert_lead(lid, '{}'::jsonb);
    raise exception 'preprocessor succeeded';
  exception when others then
    if sqlerrm is distinct from 'The Processor has read-only access to the CRM.' then raise exception 'preprocessor %', sqlerrm; end if;
  end;
  select count(*) into n from public.contacts where email = 'prep.lead@example.test';
  if n <> 0 then raise exception 'preprocessor left a client'; end if;

  perform set_config('app.uid', team::text, true);
  perform set_config('app.role', 'Sales Team', true);
  insert into public.crm_leads (first_name, last_name, email, owner_id)
    values ('Team', 'Lead', 'team.lead@example.test', team) returning id into lid;
  perform private.rpc_crm_convert_lead(lid, '{}'::jsonb);
  if (select crm_owner_id from public.contacts where email = 'team.lead@example.test') is distinct from team then
    raise exception 'sales team client owner';
  end if;

  perform set_config('app.uid', sales::text, true);
  perform set_config('app.role', 'Sales Person', true);
  insert into public.contacts (first_name, last_name, email, crm_owner_id, crm_stage, role_in_company)
    values ('Kept', 'Client', 'kept.client@example.test', sales, 'prospect', '');
  insert into public.crm_leads (first_name, last_name, email, owner_id, role_in_company)
    values ('Kept', 'Lead', 'kept.client@example.test', sales, 'Buyer agent') returning id into lid;
  perform private.rpc_crm_convert_lead(lid, '{"linkExisting": true}'::jsonb);
  if (select role_in_company from public.contacts where email = 'kept.client@example.test') is distinct from 'Buyer agent' then
    raise exception 'link existing did not fill the blank role';
  end if;

  insert into public.contacts (first_name, last_name, email, crm_owner_id, crm_stage, role_in_company)
    values ('Theirs', 'Client', 'theirs.client@example.test', other, 'prospect', '');
  insert into public.crm_leads (first_name, last_name, email, owner_id, role_in_company)
    values ('Theirs', 'Lead', 'theirs.client@example.test', sales, 'Buyer agent') returning id into lid;
  begin
    perform private.rpc_crm_convert_lead(lid, '{"linkExisting": true}'::jsonb);
    raise exception 'link to someone else''s client succeeded';
  exception when others then
    if sqlerrm is distinct from 'Only the owner or an admin can change this record.' then raise exception 'link other %', sqlerrm; end if;
  end;
end $t$;
SQL

$PSQL -f "$ROOT/supabase/rollbacks/20261210140000_crm_convert_lead_owner.sql" >/dev/null
RESTORED=$($PSQL -tAc "select md5(pg_get_functiondef('private.rpc_crm_convert_lead(uuid,jsonb)'::regprocedure))")
$PSQL << 'SQL' >/dev/null
do $t$
declare lid uuid; msg text; n int;
begin
  perform set_config('app.uid', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('app.role', 'Sales Person', true);
  insert into public.crm_leads (first_name, last_name, email, owner_id)
    values ('Back', 'Lead', 'rolled.back@example.test', '11111111-1111-1111-1111-111111111111')
    returning id into lid;
  begin
    perform private.rpc_crm_convert_lead(lid, '{}'::jsonb);
    raise exception 'rollback still converts';
  exception when others then msg := sqlerrm;
  end;
  if msg <> 'Only the owner or an admin can change this record.' then raise exception 'after rollback %', msg; end if;
  select count(*) into n from public.contacts where email = 'rolled.back@example.test';
  if n <> 0 then raise exception 'rollback left a client'; end if;
end $t$;
SQL
$PSQL -f "$ROOT/supabase/migrations/20261210140000_crm_convert_lead_owner.sql" >/dev/null
REAPPLIED=$($PSQL -tAc "select md5(pg_get_functiondef('private.rpc_crm_convert_lead(uuid,jsonb)'::regprocedure))")

fail=0
check() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3"; echo "  got: $1"; echo "  want: $2"; fail=1; fi; }
check "$BEFORE" "31455b01e2489f261659fd9d2607dd16" "the live convert function is the TEST body"
check "$AFTER" "3ddaf14fbee734ee99823fe93079ac2b" "the migration changes only that function"
check "$GUARD_BEFORE" "$GUARD_AFTER" "contacts_crm_guard is unchanged"
check "$ROW_BEFORE" "$ROW_AFTER" "crm_row_guard is unchanged"
check "$RESTORED" "31455b01e2489f261659fd9d2607dd16" "rollback restores the old function"
check "$REAPPLIED" "3ddaf14fbee734ee99823fe93079ac2b" "the migration applies again after rollback"
if [ "$fail" -ne 0 ]; then exit 1; fi
echo "crm lead convert sql passed"
