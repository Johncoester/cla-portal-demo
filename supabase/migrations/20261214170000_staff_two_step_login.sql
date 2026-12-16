-- MFA-1: two-step login for CLA staff with Google Authenticator (John Coester, Dec 14 2026: worried about hacking; "Let's use Google").
--
-- How it works
--   * Anyone can set up two-step login (Profile Setting > Two-step login): Supabase Auth's own authenticator-app codes (TOTP),
--     which Google Authenticator, Microsoft Authenticator and 1Password all read. Once set up, every sign-in asks for the 6-digit code.
--   * Admin > Two-Step Login lists every CLA staff member and whether they have set it up, and has the switch
--     "Require two-step login for all CLA staff". It starts OFF, so nobody is locked out on the day this is applied.
--   * When the switch is ON, a staff member whose sign-in has not passed the code check is treated by the database as signed out:
--     private.effective_uid() returns nothing for them, so every row rule and every function that checks who is calling refuses them.
--     They can still read their own profile, set up the authenticator and enter the code. Buyers, sellers and agents are not affected.
--   * An admin can only turn the switch on from a sign-in that passed the code check, so they cannot lock themselves out.
--   * Lost phone: an admin resets that person's two-step login (with a reason); they set it up again at their next sign-in.
--     Every switch change and reset is kept in private.mfa_audit, which cannot be changed or deleted.
--
-- New: private.mfa_policy (one row), private.mfa_audit, private.jwt_aal(), private.mfa_blocked(uuid),
--      public.mfa_status(), public.mfa_staff_list(), public.mfa_reset(uuid, text), public.mfa_set_staff_required(boolean).
-- Changed: private.effective_uid() (same body as 20261111170000_board_owner_names.sql, plus the two-step check).
-- Needs on TEST: the postgres role can read and delete rows in auth.mfa_factors (Supabase's documented way to remove a factor).
begin;

create table if not exists private.mfa_policy (
  id boolean primary key default true check (id),
  staff_required boolean not null default false,
  changed_at timestamptz,
  changed_by uuid);
insert into private.mfa_policy (id) values (true) on conflict (id) do nothing;
alter table private.mfa_policy enable row level security;
revoke all on table private.mfa_policy from public, anon, authenticated;

create table if not exists private.mfa_audit (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default clock_timestamp(),
  actor_id uuid,
  target_id uuid,
  action text not null,
  detail text not null default '');
alter table private.mfa_audit enable row level security;
revoke all on table private.mfa_audit from public, anon, authenticated;
create or replace function private.mfa_audit_frozen() returns trigger language plpgsql set search_path to pg_catalog, public as $fn$
begin raise exception 'The two-step login record is permanent. It is never changed or deleted.' using errcode = '42501'; end $fn$;
drop trigger if exists mfa_audit_frozen on private.mfa_audit;
create trigger mfa_audit_frozen before update or delete on private.mfa_audit for each row execute function private.mfa_audit_frozen();

-- the assurance level of this request's sign-in: 'aal2' once the code was entered, 'aal1' after the password only, '' with no sign-in
create or replace function private.jwt_aal() returns text language sql stable set search_path to pg_catalog, public as $fn$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', '') $fn$;

-- true when the switch is on, this person is CLA staff, and this sign-in has not passed the code check
create or replace function private.mfa_blocked(p_uid uuid) returns boolean
language sql stable security definer set search_path to pg_catalog, public as $fn$
  -- Blocked when the sign-in has not entered its code (aal1) AND either: the person turned two-step login on themselves
  -- (a verified factor; anyone, clients included, switch on or off), or the admin switch requires it of every CLA staff member.
  select p_uid is not null
     and private.jwt_aal() is distinct from 'aal2'
     and (exists (select 1 from auth.mfa_factors f where f.user_id = p_uid and f.status = 'verified')
          or (coalesce((select staff_required from private.mfa_policy where id), false)
              and exists (select 1 from public.profiles p where p.id = p_uid and p.role is distinct from 'Outside user'))) $fn$;

-- Same as 20261111170000_board_owner_names.sql, plus: a staff sign-in that still owes its two-step code is nobody to the database.
-- The answer is cached for the transaction as before (a sign-in's level cannot change inside one request).
create or replace function private.effective_uid()
returns uuid
language plpgsql
stable
security definer
set search_path to pg_catalog, public, extensions
as $uid$
declare
  actor text;
  found uuid;
begin
  actor := coalesce(auth.uid()::text, '');
  if current_setting('cla.effective_uid_for', true) is not distinct from actor
     and current_setting('cla.effective_uid_for', true) is not null then
    return nullif(current_setting('cla.effective_uid', true), '')::uuid;
  end if;
  if private.mfa_blocked(auth.uid()) then
    found := null;
  else
    select coalesce(
      (select s.target_id
         from private.view_as_sessions s
         join public.profiles a on a.id = s.actor_id
        where s.actor_id = auth.uid()
          and a.role = 'Super admin' and a.is_admin and a.status = 'active'
          and s.stopped_at is null
          and s.expires_at > pg_catalog.now()),
      auth.uid())
    into found;
  end if;
  perform set_config('cla.effective_uid_for', actor, true);
  perform set_config('cla.effective_uid', coalesce(found::text, ''), true);
  return found;
end
$uid$;

-- What the sign-in screen needs. Uses the login itself (auth.uid()), never effective_uid(), so it still answers while the code is owed.
create or replace function public.mfa_status() returns jsonb
language plpgsql stable security definer set search_path to pg_catalog, public, auth as $fn$
declare me uuid := auth.uid(); staff boolean; req boolean;
begin
  if me is null then return jsonb_build_object('signedIn', false); end if;
  select p.role is distinct from 'Outside user' into staff from public.profiles p where p.id = me;
  req := coalesce(staff, false) and coalesce((select staff_required from private.mfa_policy where id), false);
  return jsonb_build_object('signedIn', true, 'staff', coalesce(staff, false), 'required', req, 'level', private.jwt_aal(),
    'enrolled', exists (select 1 from auth.mfa_factors f where f.user_id = me and f.status = 'verified'));
end $fn$;

create or replace function public.mfa_staff_list()
returns table (profile_id uuid, first_name text, last_name text, email text, role text, enrolled boolean, enrolled_at timestamptz,
               last_reset_at timestamptz, staff_required boolean)
language plpgsql stable security definer set search_path to pg_catalog, public, auth as $fn$
begin
  if not private.is_admin() then raise exception 'Only Admins and Super admins can see two-step login status.' using errcode = '42501'; end if;
  return query
  select p.id, coalesce(p.first_name, ''), coalesce(p.last_name, ''), coalesce(p.email, ''), p.role,
         f.at is not null, f.at,
         (select max(a.at) from private.mfa_audit a where a.target_id = p.id and a.action = 'reset'),
         coalesce((select m.staff_required from private.mfa_policy m where m.id), false)
    from public.profiles p
    left join lateral (select min(x.updated_at) at from auth.mfa_factors x where x.user_id = p.id and x.status = 'verified') f on true
   where p.status = 'active' and p.role is distinct from 'Outside user'
   order by (f.at is not null), lower(coalesce(p.last_name, '')), lower(coalesce(p.first_name, ''));
end $fn$;

-- Lost or replaced phone: removes every authenticator of that person. They set one up again at their next sign-in.
create or replace function public.mfa_reset(p_profile uuid, p_reason text) returns integer
language plpgsql security definer set search_path to pg_catalog, public, auth as $fn$
declare why text := left(btrim(coalesce(p_reason, '')), 300); n integer;
begin
  if private.is_viewing_as() then raise exception 'View as is read-only. Go back to your account to make changes.' using errcode = '42501'; end if;
  if not private.is_admin() then raise exception 'Only Admins and Super admins can reset two-step login.' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = p_profile) then raise exception 'That person was not found.' using errcode = 'P0001'; end if;
  if why = '' then raise exception 'Say why you are resetting it (for example "new phone").' using errcode = 'P0001'; end if;
  delete from auth.mfa_factors where user_id = p_profile;
  get diagnostics n = row_count;
  insert into private.mfa_audit (actor_id, target_id, action, detail) values (auth.uid(), p_profile, 'reset', why || ' (' || n || ' authenticator(s) removed)');
  return n;
end $fn$;

create or replace function public.mfa_set_staff_required(p_on boolean) returns boolean
language plpgsql security definer set search_path to pg_catalog, public, auth as $fn$
declare missing integer;
begin
  if private.is_viewing_as() then raise exception 'View as is read-only. Go back to your account to make changes.' using errcode = '42501'; end if;
  if not private.is_admin() then raise exception 'Only Admins and Super admins can change this.' using errcode = '42501'; end if;
  if coalesce(p_on, false) and private.jwt_aal() is distinct from 'aal2' then
    raise exception 'Set up two-step login on your own account and sign in with the code first, so you cannot lock yourself out.' using errcode = 'P0001'; end if;
  update private.mfa_policy set staff_required = coalesce(p_on, false), changed_at = now(), changed_by = auth.uid() where id;
  select count(*) into missing from public.profiles p
   where p.status = 'active' and p.role is distinct from 'Outside user'
     and not exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified');
  insert into private.mfa_audit (actor_id, action, detail)
    values (auth.uid(), case when coalesce(p_on, false) then 'required_on' else 'required_off' end,
            case when coalesce(p_on, false) then missing || ' staff had not set it up yet' else '' end);
  return coalesce(p_on, false);
end $fn$;

revoke all on function private.mfa_audit_frozen() from public, anon, authenticated;
revoke all on function private.jwt_aal() from public, anon, authenticated;
revoke all on function private.mfa_blocked(uuid) from public, anon, authenticated;   -- only effective_uid() (security definer) calls it
revoke all on function public.mfa_status() from public, anon;
revoke all on function public.mfa_staff_list() from public, anon;
revoke all on function public.mfa_reset(uuid, text) from public, anon;
revoke all on function public.mfa_set_staff_required(boolean) from public, anon;
grant execute on function public.mfa_status(), public.mfa_staff_list(), public.mfa_reset(uuid, text), public.mfa_set_staff_required(boolean) to authenticated;
commit;
