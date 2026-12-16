-- Rollback for 20261214170000_staff_two_step_login.sql (MFA-1).
-- Puts private.effective_uid() back exactly as 20261111170000_board_owner_names.sql left it, and removes the two-step switch, the record
-- and the four functions. Authenticators people set up stay in Supabase Auth: sign-in still asks them for the code, nothing requires it.
begin;
set local lock_timeout = '3s';

do $guard$
begin
  if to_regprocedure('public.mfa_set_staff_required(boolean)') is null then
    raise exception 'drift: public.mfa_set_staff_required is not there, so 20261214170000_staff_two_step_login.sql is not applied';
  end if;
end
$guard$;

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
  perform set_config('cla.effective_uid_for', actor, true);
  perform set_config('cla.effective_uid', coalesce(found::text, ''), true);
  return found;
end
$uid$;

drop function if exists public.mfa_set_staff_required(boolean);
drop function if exists public.mfa_reset(uuid, text);
drop function if exists public.mfa_staff_list();
drop function if exists public.mfa_status();
drop function if exists private.mfa_blocked(uuid);
drop function if exists private.jwt_aal();
drop table if exists private.mfa_audit;
drop function if exists private.mfa_audit_frozen();
drop table if exists private.mfa_policy;
commit;
