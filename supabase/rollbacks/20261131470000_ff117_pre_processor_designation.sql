-- Rollback of 20261131470000_ff117_pre_processor_designation.sql.
-- Archives the Pre-Processor designation when no active employee uses it
-- (hr_designations cannot be deleted; archiving is HR's own remove).
-- Restores the portal-role map from before FF-117. Refuses to do that while an
-- active employee still has the designation, because the next save of that
-- profile would treat Pre-Processor as Employee. Logins already set to
-- Preprocessor keep that role. Does not touch production.
begin;
set local lock_timeout = '3s';

do $$
begin
  if to_regclass('public.hr_employees') is not null and exists (
    select 1
      from public.hr_employees e
      join public.hr_designations g on g.id = e.designation_id
     where e.archived_at is null
       and lower(regexp_replace(btrim(g.name), '\s+', ' ', 'g')) in ('pre-processor', 'pre processor')
  ) then
    raise exception 'Change that employee off Pre-Processor before rolling this back.';
  end if;
end $$;

update public.hr_designations g
   set archived_at = now()
 where g.archived_at is null
   and lower(regexp_replace(btrim(g.name), '\s+', ' ', 'g')) in ('pre-processor', 'pre processor');

create or replace function private.hr_portal_role_for(p_designation uuid) returns text
language sql stable security definer
set search_path to pg_catalog, public, extensions
as $function$
  select coalesce((select case lower(regexp_replace(btrim(g.name), '\s+', ' ', 'g'))
      when 'processor' then 'Processor'
      when 'sales person' then 'Sales Person'
      when 'preprocessor' then 'Preprocessor'
      when 'transaction coordinator' then 'Transaction Coordinator'
    end from public.hr_designations g where g.id = p_designation), 'Employee')
$function$;

revoke all on function private.hr_portal_role_for(uuid) from public, anon, authenticated;

commit;
