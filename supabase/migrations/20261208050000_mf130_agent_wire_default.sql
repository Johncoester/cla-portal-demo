-- MF-130 (Matt Landsberg, Dec 6 2026; answer Dec 7: "saved default on their profile/preferences").
-- An agent can save their commission wire instructions once on their profile. On the Commission information
-- task, when they choose Wire, the saved bank name, name on the account, routing and account number fill in,
-- with the question "Send to the wire instructions previously provided?".
-- One new table, public.agent_wire_default, with RLS on and NO policy and no grant: nobody reads or writes it
-- directly. It is reached only through the three functions below, each of which uses private.effective_uid()
-- and works only for a signed-in real estate agent (an active outside login whose contact is a realtor, or who already has an agent profile).
-- They return or change the caller's own row only.
-- A staff member who is viewing as an agent (private.is_viewing_as) cannot save or clear: View as is read-only.
-- While viewing as an agent, get_my_wire_default returns masked routing and account numbers (last 4 only).
-- get_my_wire_default_masked always returns masked routing and account numbers (last 4 only). The profile page uses it,
-- so the full numbers are read only where the Commission task pre-fill needs them.
-- The agent must be active: private.is_agent_for_wire_default requires p.status = 'active' (a disabled agent gets nothing).
-- Staff, buyers, sellers and other agents get nothing from them. The numbers are never written to the activity log.
-- No existing table, policy, function or grant is changed. Not applied here: the lead applies this file once, TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261208050000_mf130_agent_wire_default.sql
begin;
set local lock_timeout = '3s';

do $guard$
begin
  if to_regclass('public.profiles') is null then raise exception 'drift: public.profiles is missing'; end if;
  if to_regclass('public.contacts') is null or to_regclass('public.agent_profiles') is null then raise exception 'drift: public.contacts or public.agent_profiles is missing'; end if;
  if to_regprocedure('private.effective_uid()') is null or to_regprocedure('private.is_viewing_as()') is null then raise exception 'drift: private.effective_uid() or private.is_viewing_as() is missing'; end if;
  if to_regclass('public.agent_wire_default') is not null then raise exception 'already applied: public.agent_wire_default exists. Do not apply this file twice.'; end if;
  if to_regprocedure('public.get_my_wire_default_masked()') is not null or to_regprocedure('public.get_my_wire_default()') is not null or to_regprocedure('public.save_my_wire_default(jsonb)') is not null or to_regprocedure('public.clear_my_wire_default()') is not null or to_regprocedure('private.is_agent_for_wire_default(uuid)') is not null then
    raise exception 'already applied: a wire default function exists. Do not apply this file twice.';
  end if;
end
$guard$;

create table public.agent_wire_default (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  bank_name text not null check (length(btrim(bank_name)) between 1 and 120),
  account_name text not null check (length(btrim(account_name)) between 1 and 120),
  routing text not null check (routing ~ '^[0-9]{9}$'),
  account text not null check (account ~ '^[0-9]{4,17}$'),
  updated_at timestamptz not null default now()
);
alter table public.agent_wire_default enable row level security;
revoke all on table public.agent_wire_default from public, anon, authenticated;

create or replace function private.is_agent_for_wire_default(pid uuid) returns boolean
language sql stable security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
  select exists (select 1 from public.profiles p where p.id = pid and p.role = 'Outside user' and p.removed_at is null and p.status = 'active')
     and (exists (select 1 from public.contacts c where c.profile_id = pid and c.contact_type = 'realtor')
          or exists (select 1 from public.agent_profiles a where a.profile_id = pid))
$function$;
revoke all on function private.is_agent_for_wire_default(uuid) from public, anon, authenticated;

create or replace function public.get_my_wire_default() returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare pid uuid := private.effective_uid(); r public.agent_wire_default;
begin
  if pid is null then raise exception 'Not available' using errcode = '42501'; end if;
  if not private.is_agent_for_wire_default(pid) then return null; end if;
  select * into r from public.agent_wire_default where profile_id = pid;
  if not found then return null; end if;
  if private.is_viewing_as() then
    return jsonb_build_object('bankName', r.bank_name, 'accountName', r.account_name,
      'routing', repeat(chr(8226), 4) || right(r.routing, 4), 'account', repeat(chr(8226), 4) || right(r.account, 4),
      'masked', true, 'updatedAt', r.updated_at);
  end if;
  return jsonb_build_object('bankName', r.bank_name, 'accountName', r.account_name, 'routing', r.routing, 'account', r.account, 'updatedAt', r.updated_at);
end $function$;

-- Masked read for the profile page: bank name, name on the account and the last 4 digits only. Never the full numbers.
create or replace function public.get_my_wire_default_masked() returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare pid uuid := private.effective_uid(); r public.agent_wire_default;
begin
  if pid is null then raise exception 'Not available' using errcode = '42501'; end if;
  if not private.is_agent_for_wire_default(pid) then return null; end if;
  select * into r from public.agent_wire_default where profile_id = pid;
  if not found then return null; end if;
  return jsonb_build_object('bankName', r.bank_name, 'accountName', r.account_name,
    'routing', repeat(chr(8226), 4) || right(r.routing, 4), 'account', repeat(chr(8226), 4) || right(r.account, 4),
    'masked', true, 'updatedAt', r.updated_at);
end $function$;

create or replace function public.save_my_wire_default(p jsonb) returns void
language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare
  pid uuid := private.effective_uid();
  bank text := btrim(coalesce(p ->> 'bankName', ''));
  nm text := btrim(coalesce(p ->> 'accountName', ''));
  rt text := regexp_replace(coalesce(p ->> 'routing', ''), '\s', '', 'g');
  ac text := regexp_replace(coalesce(p ->> 'account', ''), '\s', '', 'g');
  d int[];
begin
  if pid is null then raise exception 'Not available' using errcode = '42501'; end if;
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  if not private.is_agent_for_wire_default(pid) then raise exception 'Not available' using errcode = '42501'; end if;
  if bank = '' or length(bank) > 120 then raise exception 'Enter the bank name.' using errcode = '22023'; end if;
  if nm = '' or length(nm) > 120 then raise exception 'Enter the name on the account.' using errcode = '22023'; end if;
  if rt !~ '^[0-9]{9}$' then raise exception 'must be a valid 9-digit routing number' using errcode = '22023'; end if;
  d := regexp_split_to_array(rt, '')::int[];
  if (3 * (d[1] + d[4] + d[7]) + 7 * (d[2] + d[5] + d[8]) + (d[3] + d[6] + d[9])) % 10 <> 0 then
    raise exception 'must be a valid 9-digit routing number' using errcode = '22023';
  end if;
  if ac !~ '^[0-9]{4,17}$' then raise exception 'must be 4 to 17 digits' using errcode = '22023'; end if;
  insert into public.agent_wire_default (profile_id, bank_name, account_name, routing, account, updated_at)
  values (pid, bank, nm, rt, ac, now())
  on conflict (profile_id) do update
    set bank_name = excluded.bank_name, account_name = excluded.account_name, routing = excluded.routing, account = excluded.account, updated_at = now();
end $function$;

create or replace function public.clear_my_wire_default() returns void
language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare pid uuid := private.effective_uid();
begin
  if pid is null then raise exception 'Not available' using errcode = '42501'; end if;
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  delete from public.agent_wire_default where profile_id = pid;
end $function$;

revoke all on function public.get_my_wire_default() from public, anon;
revoke all on function public.save_my_wire_default(jsonb) from public, anon;
revoke all on function public.clear_my_wire_default() from public, anon;
revoke all on function public.get_my_wire_default_masked() from public, anon;
grant execute on function public.get_my_wire_default() to authenticated;
grant execute on function public.save_my_wire_default(jsonb) to authenticated;
grant execute on function public.clear_my_wire_default() to authenticated;
grant execute on function public.get_my_wire_default_masked() to authenticated;

do $verify$
begin
  if to_regclass('public.agent_wire_default') is null then raise exception 'verify: table missing'; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.agent_wire_default'::regclass) then raise exception 'verify: RLS is not on'; end if;
  if exists (select 1 from pg_policy where polrelid = 'public.agent_wire_default'::regclass) then raise exception 'verify: the table must have no policy'; end if;
  if has_table_privilege('authenticated', 'public.agent_wire_default', 'select') or has_table_privilege('anon', 'public.agent_wire_default', 'select') then raise exception 'verify: direct table access is open'; end if;
  if has_function_privilege('anon', 'public.get_my_wire_default()', 'execute') or has_function_privilege('anon', 'public.save_my_wire_default(jsonb)', 'execute') or has_function_privilege('anon', 'public.clear_my_wire_default()', 'execute') or has_function_privilege('anon', 'public.get_my_wire_default_masked()', 'execute') then raise exception 'verify: anon can run the functions'; end if;
  if not has_function_privilege('authenticated', 'public.get_my_wire_default()', 'execute') then raise exception 'verify: authenticated cannot run get_my_wire_default'; end if;
end
$verify$;
commit;
