-- Rollback for 20261208160000_contact_directory_fast.sql.
-- Puts private.rpc_contact_directory back to the body read from TEST on 2026-12-08
-- (md5 of pg_get_functiondef ebe44b8bce9bb61319b5ab68b997004f).
-- Refuses unless the fast body is installed
-- (md5 of pg_get_functiondef 2f33a579854e031550287131cd0533c8), or this rollback already ran.
-- Not applied here. The lead applies it, TEST only. Never production.
begin;
set local lock_timeout = '3s';

do $guard$
declare got text := md5(pg_get_functiondef('private.rpc_contact_directory(text)'::regprocedure));
begin
  if got is distinct from '2f33a579854e031550287131cd0533c8'
     and got is distinct from 'ebe44b8bce9bb61319b5ab68b997004f' then
    raise exception 'drift: private.rpc_contact_directory(text) md5 %, expected 2f33a579854e031550287131cd0533c8 (the fast directory) or ebe44b8bce9bb61319b5ab68b997004f (already rolled back)', got;
  end if;
end
$guard$;

CREATE OR REPLACE FUNCTION private.rpc_contact_directory(p_search text DEFAULT ''::text)
 RETURNS TABLE(id uuid, profile_id uuid, first_name text, last_name text, company text, email text, phone text, contact_hidden boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select c.id, c.profile_id, c.first_name, c.last_name, c.company, case when v then c.email else '' end, case when v then c.phone else '' end, not v
  from public.contacts c cross join lateral (select private.contact_info_visible(c.id) v) z
  where private.contact_visible(c.id) and (coalesce(p_search, '') = '' or (c.first_name || ' ' || c.last_name || ' ' || c.company || case when v then ' ' || c.email else '' end) ilike '%' || p_search || '%')
  order by c.first_name, c.last_name $function$;

revoke all on function private.rpc_contact_directory(text) from public, anon;
do $svc$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    revoke all on function private.rpc_contact_directory(text) from service_role;
  end if;
end
$svc$;
grant execute on function private.rpc_contact_directory(text) to authenticated;

do $back$
declare got text := md5(pg_get_functiondef('private.rpc_contact_directory(text)'::regprocedure));
begin
  if got is distinct from 'ebe44b8bce9bb61319b5ab68b997004f' then
    raise exception 'rollback readback: private.rpc_contact_directory md5 %, expected ebe44b8bce9bb61319b5ab68b997004f', got;
  end if;
  if not has_function_privilege('authenticated', 'private.rpc_contact_directory(text)', 'execute')
     or has_function_privilege('anon', 'private.rpc_contact_directory(text)', 'execute')
     or has_function_privilege('public', 'private.rpc_contact_directory(text)', 'execute') then
    raise exception 'rollback readback: directory grants are not the live grants';
  end if;
end
$back$;

commit;
