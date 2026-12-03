-- Puts private.crm_deal_visible back to the TEST body read on Dec 3 2026.
-- The one-deal functions and invited meetings are left as 20261203050000
-- installed them. They call crm_deal_visible, so they follow this restore.
begin;
set local lock_timeout = '3s';

do $guard$
declare
  body_md5 text;
begin
  select md5(p.prosrc) into body_md5 from pg_proc p
    where p.oid = 'private.crm_deal_visible(uuid)'::regprocedure;
  if body_md5 is distinct from '81e5020f9f5edf51f5513c7b288b0f9c' then
    raise exception 'drift: crm_deal_visible is not the demo-split body (md5 %)', body_md5;
  end if;
end
$guard$;

create or replace function private.crm_deal_visible(d uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, extensions
as $crm_deal_visible$
  select private.crm_user() and private.can_access_deal(d) and (private.crm_deal_scope_all()
    or (coalesce(private.me_role() = 'Sales Person', false) and exists (select 1 from public.deal_sales_people s where s.deal_id = d and s.sales_id = private.effective_uid()))) $crm_deal_visible$;

do $readback$
declare
  definer boolean;
  vol "char";
  conf text;
  owner_name text;
  body_md5 text;
begin
  select p.prosecdef, p.provolatile, coalesce(array_to_string(p.proconfig, ','), ''), r.rolname, md5(p.prosrc)
    into definer, vol, conf, owner_name, body_md5
  from pg_proc p
  join pg_roles r on r.oid = p.proowner
  where p.oid = 'private.crm_deal_visible(uuid)'::regprocedure;
  if not coalesce(definer, false) or vol is distinct from 's' or owner_name is distinct from 'postgres'
     or conf !~ 'search_path=' then
    raise exception 'rollback readback: crm_deal_visible lost its security definer settings';
  end if;
  if body_md5 is distinct from 'f4a3207a87afb40312b5eb82daf3d009' then
    raise exception 'rollback readback: crm_deal_visible md5 %', body_md5;
  end if;
end
$readback$;

commit;
