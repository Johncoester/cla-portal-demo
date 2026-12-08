#!/bin/bash
# JN-CRM-MASS-OWNER (tracker row 570). Disposable local Postgres only.
# Does not connect to TEST or production.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_jn_crm_owner_$$"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q)
MIG="$ROOT/supabase/migrations/20261207230000_crm_owner_crm_access.sql"
RB="$ROOT/supabase/rollbacks/20261207230000_crm_owner_crm_access.sql"
cleanup() { sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true; sudo -u postgres dropuser cla_jn_owner_$$ >/dev/null 2>&1 || true; }
trap cleanup EXIT
chmod a+rX "$ROOT" "$ROOT/supabase" "$ROOT/supabase/migrations" "$ROOT/supabase/rollbacks" "$MIG" "$RB" || true
"${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\";"
"${PSQL[@]}" -d postgres -c "create database \"$DB\";"
"${PSQL[@]}" -d "$DB" -c "create extension if not exists pgcrypto;" >/dev/null
"${PSQL[@]}" -d "$DB" <<'SQL'
create schema if not exists auth;
create schema if not exists private;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create table public.profiles (
  id uuid primary key,
  email text not null,
  first_name text not null default '',
  last_name text not null default '',
  role text not null,
  status text not null default 'active',
  is_admin boolean not null default false,
  can_own_crm boolean not null default false
);
create table public.role_module_access (
  role text not null,
  module text not null,
  allowed boolean not null,
  primary key (role, module)
);
create table public.crm_leads (
  id uuid primary key default gen_random_uuid(),
  first_name text not null default '',
  last_name text not null default '',
  owner_id uuid,
  modified_at timestamptz
);
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  first_name text not null default '',
  last_name text not null default '',
  crm_owner_id uuid,
  modified_at timestamptz,
  modified_by uuid
);
create table public.crm_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  owner_id uuid,
  modified_at timestamptz
);
create function private.effective_uid() returns uuid language sql stable as $$ select auth.uid() $$;
create function private.is_admin() returns boolean language sql stable as $$
  select coalesce((select is_admin from public.profiles where id = private.effective_uid() and status = 'active'), false) $$;
create function private.me_role() returns text language sql stable as $$
  select role from public.profiles where id = private.effective_uid() and status = 'active' $$;
create function private.crm_need(p_edit boolean default false) returns void language sql as $$ select null::void $$;
create function public.crm_match_ids(p_module text, p_filter jsonb) returns setof uuid
language plpgsql stable as $$
begin
  if p_module = 'lead' then return query select id from public.crm_leads;
  elsif p_module = 'contact' then return query select id from public.contacts;
  elsif p_module = 'account' then return query select id from public.crm_accounts;
  end if;
end $$;
SQL
# Live bodies, the same text the forward file's drift guard expects.
python3 - << PY
from pathlib import Path
src = Path("$ROOT/supabase/migrations/20261127020000_crm_sales_person_owners.sql").read_text()
a = src.index("create or replace function private.crm_owner_check")
b = src.index("-- The screen calls public.crm_owners")
Path("/tmp/jn-owners-before.sql").write_text(src[a:b])
src = Path("$ROOT/supabase/migrations/20261204100000_crm_row_guard_system_field.sql").read_text()
a = src.index("create or replace function public.crm_mass_update")
b = src.index("revoke all on function public.crm_mass_update", a)
Path("/tmp/jn-mass-before.sql").write_text(src[a:b])
PY
"${PSQL[@]}" -d "$DB" -f /tmp/jn-owners-before.sql >/dev/null
"${PSQL[@]}" -d "$DB" -f /tmp/jn-mass-before.sql >/dev/null
"${PSQL[@]}" -d "$DB" <<'SQL'
create or replace function public.crm_owners()
returns table(id uuid, name text, role text)
language plpgsql stable
set search_path = pg_catalog, public, extensions
as $function$ BEGIN RETURN QUERY SELECT * FROM private.rpc_crm_owners(); END; $function$;
insert into public.role_module_access (role, module, allowed) values
  ('Processor', 'crm', true),
  ('Preprocessor', 'crm', true),
  ('Sales Person', 'crm', true),
  ('Sales Team', 'crm', true);
insert into public.profiles (id, email, first_name, last_name, role, status, is_admin, can_own_crm) values
  ('10000000-0000-4000-8000-000000000001', 'pat.proc@example.test', 'Pat', 'Proc', 'Processor', 'active', false, false),
  ('10000000-0000-4000-8000-000000000002', 'pre.proc@example.test', 'Pre', 'Proc', 'Preprocessor', 'active', false, false),
  ('10000000-0000-4000-8000-000000000003', 'sam.on@example.test', 'Sam', 'On', 'Sales Person', 'active', false, false),
  ('10000000-0000-4000-8000-000000000004', 'sam.disabled@example.test', 'Sam', 'Off', 'Sales Person', 'disabled', false, true),
  ('10000000-0000-4000-8000-000000000005', 'sam.removed@example.test', 'Sam', 'Gone', 'Sales Person', 'removed', false, true),
  ('10000000-0000-4000-8000-000000000006', 'tina.team@example.test', 'Tina', 'Team', 'Sales Team', 'active', false, false),
  ('10000000-0000-4000-8000-000000000007', 'tina.tick@example.test', 'Tina', 'Tick', 'Sales Team', 'active', false, true),
  ('10000000-0000-4000-8000-000000000008', 'terry.tc@example.test', 'Terry', 'Coord', 'Transaction Coordinator', 'active', false, false),
  ('10000000-0000-4000-8000-000000000009', 'terry.tick@example.test', 'Terry', 'Tick', 'Transaction Coordinator', 'active', false, true),
  ('10000000-0000-4000-8000-000000000010', 'ada.admin@example.test', 'Ada', 'Admin', 'Admin', 'active', true, false),
  ('10000000-0000-4000-8000-000000000011', 'adam.plain@example.test', 'Adam', 'Plain', 'Admin', 'active', false, false),
  ('10000000-0000-4000-8000-000000000012', 'sue.super@example.test', 'Sue', 'Super', 'Super admin', 'active', true, false),
  ('10000000-0000-4000-8000-000000000013', 'eli.emp@example.test', 'Eli', 'Emp', 'Employee', 'active', false, false),
  ('10000000-0000-4000-8000-000000000014', 'olivia.out@example.test', 'Olivia', 'Out', 'Outside user', 'active', false, false),
  ('10000000-0000-4000-8000-000000000015', 'olivia.tick@example.test', 'Olivia', 'Tick', 'Outside user', 'active', false, true);
create table public.owner_snap (phase text, email text, in_list boolean, accepted boolean);
create function public.snap_owners(p_phase text) returns void language plpgsql as $fn$
declare r record;
begin
  delete from public.owner_snap where phase = p_phase;
  for r in select id, email from public.profiles order by email loop
    begin
      perform private.crm_owner_check(r.id, null, false);
      insert into public.owner_snap values (p_phase, r.email, exists (select 1 from private.rpc_crm_owners() o where o.id = r.id), true);
    exception when sqlstate 'P0001' then
      insert into public.owner_snap values (p_phase, r.email, exists (select 1 from private.rpc_crm_owners() o where o.id = r.id), false);
    end;
  end loop;
end $fn$;
select public.snap_owners('before');
SQL
"${PSQL[@]}" -d "$DB" -f "$MIG" >/dev/null
"${PSQL[@]}" -d "$DB" -c "select public.snap_owners('after');" >/dev/null
"${PSQL[@]}" -d "$DB" <<'SQL'
do $chk$
declare
  added text;
  removed text;
  mismatch text;
  want_add text := 'ada.admin@example.test,pat.proc@example.test,pre.proc@example.test,sue.super@example.test,tina.team@example.test';
begin
  if exists (select 1 from public.owner_snap where in_list is distinct from accepted) then
    select string_agg(phase || ' ' || email, ', ') into mismatch from public.owner_snap where in_list is distinct from accepted;
    raise exception 'FAIL list and owner check disagree: %', mismatch;
  end if;
  select string_agg(a.email, ',' order by a.email) into removed
  from public.owner_snap b
  join public.owner_snap a on a.email = b.email and a.phase = 'after' and b.phase = 'before'
  where b.accepted and not a.accepted;
  if removed is not null then
    raise exception 'FAIL someone who could own a record was removed: %', removed;
  end if;
  select string_agg(a.email, ',' order by a.email) into added
  from public.owner_snap b
  join public.owner_snap a on a.email = b.email and a.phase = 'after' and b.phase = 'before'
  where a.accepted and not b.accepted;
  if added is distinct from want_add then
    raise exception 'FAIL added owners % wanted %', added, want_add;
  end if;
  if (select count(*) from public.crm_owners()) <> (select count(*) from private.rpc_crm_owners()) then
    raise exception 'FAIL the screen owner list does not match the shared list';
  end if;
end
$chk$;
SQL
echo "parity ok"
"${PSQL[@]}" -d "$DB" <<'SQL'
update public.role_module_access set allowed = false where role = 'Processor' and module = 'crm';
do $chk$
begin
  if exists (select 1 from private.rpc_crm_owners() where id = '10000000-0000-4000-8000-000000000001') then
    raise exception 'FAIL a processor whose role lost CRM access stayed in the list';
  end if;
  if not exists (select 1 from private.rpc_crm_owners() where id = '10000000-0000-4000-8000-000000000003') then
    raise exception 'FAIL the salesperson dropped out while their role still has CRM access';
  end if;
  update public.role_module_access set allowed = false where role = 'Sales Person' and module = 'crm';
  if not exists (select 1 from private.rpc_crm_owners() where id = '10000000-0000-4000-8000-000000000003') then
    raise exception 'FAIL the previous Sales Person rule was removed';
  end if;
  update public.role_module_access set allowed = false where role = 'Sales Team' and module = 'crm';
  if exists (select 1 from private.rpc_crm_owners() where id = '10000000-0000-4000-8000-000000000006') then
    raise exception 'FAIL an unticked Sales Team user stayed in the list after CRM was turned off';
  end if;
  if not exists (select 1 from private.rpc_crm_owners() where id = '10000000-0000-4000-8000-000000000007') then
    raise exception 'FAIL a ticked Sales Team user was removed when CRM was turned off';
  end if;
  update public.role_module_access set allowed = true where module = 'crm';
end
$chk$;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', false);
do $chk$
declare kept uuid;
begin
  kept := private.crm_owner_check(null, null, true);
  if kept is distinct from '10000000-0000-4000-8000-000000000003' then
    raise exception 'FAIL a new record did not default to the salesperson';
  end if;
  begin
    perform private.crm_owner_check('10000000-0000-4000-8000-000000000010', '10000000-0000-4000-8000-000000000003', false);
    raise exception 'FAIL a salesperson assigned a record to someone else';
  exception when sqlstate 'P0001' then
    if position('only assign records to themselves' in sqlerrm) = 0 then
      raise exception 'FAIL assign-to-self message was %', sqlerrm;
    end if;
  end;
end
$chk$;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000006', false);
do $chk$
declare kept uuid;
begin
  kept := private.crm_owner_check(null, null, true);
  if kept is distinct from '10000000-0000-4000-8000-000000000006' then
    raise exception 'FAIL a Sales Team user with CRM access was not the default owner';
  end if;
end
$chk$;
select set_config('request.jwt.claim.sub', '', false);
do $chk$
declare kept uuid;
begin
  kept := private.crm_owner_check('10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000004', false);
  if kept is distinct from '10000000-0000-4000-8000-000000000004' then
    raise exception 'FAIL keeping the current inactive owner was refused';
  end if;
end
$chk$;
SQL
echo "rules ok"
"${PSQL[@]}" -d "$DB" <<'SQL'
insert into public.crm_leads (id, first_name, owner_id) values
  ('20000000-0000-4000-8000-000000000001', 'Lead', '10000000-0000-4000-8000-000000000010'),
  ('20000000-0000-4000-8000-000000000002', 'SamLead', '10000000-0000-4000-8000-000000000003');
insert into public.contacts (id, first_name, crm_owner_id) values
  ('20000000-0000-4000-8000-000000000011', 'Client', '10000000-0000-4000-8000-000000000010');
insert into public.crm_accounts (id, name, owner_id) values
  ('20000000-0000-4000-8000-000000000021', 'Company', '10000000-0000-4000-8000-000000000010');
create function public.mass_owner_touch() returns trigger language plpgsql as $fn$
begin
  if tg_table_name = 'contacts' then
    new.crm_owner_id := private.crm_owner_check(new.crm_owner_id, old.crm_owner_id, false);
  else
    new.owner_id := private.crm_owner_check(new.owner_id, old.owner_id, false);
  end if;
  return new;
end $fn$;
create trigger mass_owner_touch before update on public.crm_leads for each row execute function public.mass_owner_touch();
create trigger mass_owner_touch before update on public.contacts for each row execute function public.mass_owner_touch();
create trigger mass_owner_touch before update on public.crm_accounts for each row execute function public.mass_owner_touch();
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000010', false);
select public.crm_mass_update('leads', null, 'ownerId', '10000000-0000-4000-8000-000000000001', array['20000000-0000-4000-8000-000000000001']::uuid[]);
select public.crm_mass_update('clients', null, 'ownerId', '10000000-0000-4000-8000-000000000002', array['20000000-0000-4000-8000-000000000011']::uuid[]);
select public.crm_mass_update('companies', null, 'ownerId', '10000000-0000-4000-8000-000000000006', array['20000000-0000-4000-8000-000000000021']::uuid[]);
SQL
lead_owner=$("${PSQL[@]}" -d "$DB" -tAc "select owner_id from public.crm_leads where id = '20000000-0000-4000-8000-000000000001'")
client_owner=$("${PSQL[@]}" -d "$DB" -tAc "select crm_owner_id from public.contacts where id = '20000000-0000-4000-8000-000000000011'")
company_owner=$("${PSQL[@]}" -d "$DB" -tAc "select owner_id from public.crm_accounts where id = '20000000-0000-4000-8000-000000000021'")
[[ "$lead_owner" == "10000000-0000-4000-8000-000000000001" ]] || { echo "FAIL lead owner $lead_owner"; exit 1; }
[[ "$client_owner" == "10000000-0000-4000-8000-000000000002" ]] || { echo "FAIL client owner $client_owner"; exit 1; }
[[ "$company_owner" == "10000000-0000-4000-8000-000000000006" ]] || { echo "FAIL company owner $company_owner"; exit 1; }
echo "mass update owners ok"
"${PSQL[@]}" -d "$DB" <<'SQL'
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000010', false);
do $chk$
begin
  perform public.crm_mass_update('leads', null, 'ownerId', '10000000-0000-4000-8000-000000000008', array['20000000-0000-4000-8000-000000000001']::uuid[]);
  raise exception 'FAIL a coordinator was saved as the owner';
exception when sqlstate 'P0001' then
  if position('can own CRM records' in sqlerrm) = 0 then
    raise exception 'FAIL non-CRM message was %', sqlerrm;
  end if;
end
$chk$;
do $chk$
begin
  perform public.crm_mass_update('companies', null, 'ownerId', 'not-a-person', array['20000000-0000-4000-8000-000000000021']::uuid[]);
  raise exception 'FAIL a bad owner id was saved';
exception when sqlstate '22023' then
  if position('Choose an owner from the list' in sqlerrm) = 0 then
    raise exception 'FAIL bad id message was %', sqlerrm;
  end if;
end
$chk$;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', false);
do $chk$
begin
  perform public.crm_mass_update('leads', null, 'ownerId', '10000000-0000-4000-8000-000000000001', array['20000000-0000-4000-8000-000000000002']::uuid[]);
  raise exception 'FAIL a salesperson reassigned a lead';
exception when sqlstate 'P0001' then
  if position('only assign records to themselves' in sqlerrm) = 0 then
    raise exception 'FAIL salesperson mass message was %', sqlerrm;
  end if;
end
$chk$;
SQL
still=$("${PSQL[@]}" -d "$DB" -tAc "select owner_id from public.crm_leads where id = '20000000-0000-4000-8000-000000000001'")
[[ "$still" == "10000000-0000-4000-8000-000000000001" ]] || { echo "FAIL refused owner was saved ($still)"; exit 1; }
echo "refusals ok"
# 110k leads, non-superuser, row security, and the owner trigger.
ROLE="cla_jn_owner_$$"
"${PSQL[@]}" -d "$DB" <<SQL
do \$\$ begin
  if not exists (select 1 from pg_roles where rolname = '${ROLE}') then
    create role ${ROLE} nosuperuser noinherit;
  end if;
end \$\$;
grant usage on schema public, auth, private to ${ROLE};
grant select, update on public.crm_leads to ${ROLE};
grant select on public.profiles, public.role_module_access to ${ROLE};
grant execute on function auth.uid() to ${ROLE};
grant execute on function public.crm_match_ids(text, jsonb) to ${ROLE};
grant execute on function public.crm_mass_update(text, jsonb, text, text, uuid[]) to ${ROLE};
grant execute on function public.crm_owners() to ${ROLE};
grant execute on function private.crm_owner_check(uuid, uuid, boolean) to ${ROLE};
grant execute on function private.rpc_crm_owners() to ${ROLE};
grant execute on function private.crm_need(boolean) to ${ROLE};
alter table public.crm_leads enable row level security;
alter table public.crm_leads force row level security;
drop policy if exists leads_owner on public.crm_leads;
create policy leads_owner on public.crm_leads for all to ${ROLE} using (true) with check (true);
insert into public.crm_leads (first_name, owner_id)
select 'L', '10000000-0000-4000-8000-000000000010' from generate_series(1, 110000);
create table public.mass_timing (what text, ms numeric, updated int);
grant insert, select on public.mass_timing to ${ROLE};
SQL
"${PSQL[@]}" -d "$DB" <<SQL
set role ${ROLE};
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000010', false);
do \$time\$
declare t0 timestamptz; t1 timestamptz; n int;
begin
  t0 := clock_timestamp();
  select count(*) into n from public.crm_owners();
  t1 := clock_timestamp();
  insert into public.mass_timing values ('crm_owners', round(extract(epoch from (t1 - t0)) * 1000), n);
  t0 := clock_timestamp();
  perform public.crm_mass_update('leads', '{}'::jsonb, 'ownerId', '10000000-0000-4000-8000-000000000001');
  t1 := clock_timestamp();
  insert into public.mass_timing values ('mass_owner', round(extract(epoch from (t1 - t0)) * 1000), (select count(*) from public.crm_leads where owner_id = '10000000-0000-4000-8000-000000000001'));
end
\$time\$;
reset role;
SQL
"${PSQL[@]}" -d "$DB" -c "select what, ms, updated from public.mass_timing;"
owned=$("${PSQL[@]}" -d "$DB" -tAc "select count(*) from public.crm_leads where owner_id = '10000000-0000-4000-8000-000000000001'")
# both sample leads plus the 110000 generated rows; the admin update covers every lead
[[ "$owned" == "110002" ]] || { echo "FAIL owned count $owned"; exit 1; }
echo "timing ok"
"${PSQL[@]}" -d "$DB" -c "select public.snap_owners('live');" >/dev/null
"${PSQL[@]}" -d "$DB" -f "$RB" >/dev/null
"${PSQL[@]}" -d "$DB" -c "select public.snap_owners('rolled');" >/dev/null
"${PSQL[@]}" -d "$DB" <<'SQL'
do $chk$
begin
  if exists (
    select 1 from public.owner_snap b
    join public.owner_snap r on r.email = b.email and r.phase = 'rolled' and b.phase = 'before'
    where b.accepted is distinct from r.accepted or b.in_list is distinct from r.in_list
  ) then
    raise exception 'FAIL rollback did not restore who can own a record';
  end if;
  if exists (select 1 from private.rpc_crm_owners() where id = '10000000-0000-4000-8000-000000000001') then
    raise exception 'FAIL rollback left the processor in the owner list';
  end if;
end
$chk$;
SQL
"${PSQL[@]}" -d "$DB" -f "$MIG" >/dev/null
"${PSQL[@]}" -d "$DB" -c "select public.snap_owners('again');" >/dev/null
"${PSQL[@]}" -d "$DB" <<'SQL'
do $chk$
begin
  if exists (
    select 1 from public.owner_snap a
    join public.owner_snap g on g.email = a.email and g.phase = 'again' and a.phase = 'after'
    where a.accepted is distinct from g.accepted or a.in_list is distinct from g.in_list
  ) then
    raise exception 'FAIL applying the file again did not match the widened list';
  end if;
end
$chk$;
SQL
echo "round trip ok"
echo "jn crm mass owner sql passed"
