-- FF-117 (Francis Santos, Gmail 1a22e3ad93af96d3, 3:52 PM ET Nov 30 2026,
-- confirmed Gmail 1a22e6b74a570a23, 4:45 PM ET Nov 30). Tracker row 520.
-- Work information > Designation has Processor but not Pre-Processor, so Francis
-- cannot give Ellen Ahern that designation and then assign her on an order.
-- This adds the designation and teaches the existing map that Pre-Processor
-- (hyphen or a space) is the Preprocessor portal role. The order field
-- deals.preprocessor_user_id already exists. It is updated through the same
-- deals update as processor_id. This file does not add a policy, a column,
-- or a grant, and it does not change any existing login (Ellen stays as she is
-- until someone saves the new designation on her employee profile).
-- Rule 27: replacing hr_portal_role_for changes which portal role a designation
-- gives, and that role decides which files the person can open. CRM Bot review
-- before merge. TEST only. Do not apply on production.
-- Rollback: supabase/rollbacks/20261131480000_ff117_pre_processor_designation.sql
begin;
set local lock_timeout = '3s';

do $$
begin
  if to_regclass('public.hr_designations') is null then
    raise exception 'drift: public.hr_designations is missing';
  end if;
  if to_regprocedure('private.hr_portal_role_for(uuid)') is null then
    raise exception 'drift: private.hr_portal_role_for(uuid) is missing';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass and conname = 'profiles_role_check'
      and pg_get_constraintdef(oid) like '%''Preprocessor''%'
  ) then
    raise exception 'drift: profiles_role_check no longer allows Preprocessor';
  end if;
end $$;

insert into public.hr_designations (name, sort)
select 'Pre-Processor', coalesce((
  select g.sort from public.hr_designations g
  where lower(btrim(g.name)) = 'processor' and g.archived_at is null
  order by g.sort, g.created_at
  limit 1
), 0)
where not exists (
  select 1 from public.hr_designations g
  where g.archived_at is null
    and lower(regexp_replace(btrim(g.name), '\s+', ' ', 'g')) in ('pre-processor', 'pre processor')
);

create or replace function private.hr_portal_role_for(p_designation uuid) returns text
language sql stable security definer
set search_path to pg_catalog, public, extensions
as $function$
  select coalesce((select case lower(regexp_replace(btrim(g.name), '\s+', ' ', 'g'))
      when 'processor' then 'Processor'
      when 'sales person' then 'Sales Person'
      when 'preprocessor' then 'Preprocessor'
      when 'pre-processor' then 'Preprocessor'
      when 'pre processor' then 'Preprocessor'
      when 'transaction coordinator' then 'Transaction Coordinator'
    end from public.hr_designations g where g.id = p_designation), 'Employee')
$function$;

revoke all on function private.hr_portal_role_for(uuid) from public, anon, authenticated;

do $$
declare des uuid; other uuid;
begin
  select id into des from public.hr_designations
  where lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) = 'pre-processor' and archived_at is null
  order by created_at
  limit 1;
  if des is null then
    raise exception 'self-check: Pre-Processor designation missing after insert';
  end if;
  if private.hr_portal_role_for(des) is distinct from 'Preprocessor' then
    raise exception 'self-check: Pre-Processor maps to %', private.hr_portal_role_for(des);
  end if;
  if private.hr_portal_role_for(null) is distinct from 'Employee' then
    raise exception 'self-check: a blank designation must stay Employee';
  end if;
  select id into other from public.hr_designations
  where lower(btrim(name)) in ('administrator', 'ceo', 'manager', 'vice-president') and archived_at is null
  limit 1;
  if other is not null and private.hr_portal_role_for(other) is distinct from 'Employee' then
    raise exception 'self-check: % must stay Employee', other;
  end if;
  if exists (
    select 1 from public.hr_designations g
    where private.hr_portal_role_for(g.id) in ('Admin', 'Super admin')
  ) then
    raise exception 'self-check: a designation maps to an Admin role';
  end if;
end $$;

commit;
