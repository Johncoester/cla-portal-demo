-- Scratch only. The demo-split body of crm_deal_visible, and the live
-- invoker wrapper of crm_follow_ups, so the home-speed migration's drift
-- guard sees the same functions TEST has after PR 518.
create or replace function private.crm_deal_visible(d uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, extensions
as $crm_deal_visible$
  select private.crm_user() and private.can_access_deal(d)
    and (select x.is_demo from public.deals x where x.id = d) = (select private.viewer_is_demo())
    and (private.crm_deal_scope_all()
    or (coalesce(private.me_role() = 'Sales Person', false) and exists (select 1 from public.deal_sales_people s where s.deal_id = d and s.sales_id = private.effective_uid()))) $crm_deal_visible$;

drop function if exists public.crm_follow_ups(uuid, text, boolean);
create function public.crm_follow_ups(p_owner uuid default null, p_status text default 'open', p_all boolean default false)
returns jsonb
language plpgsql
stable
set search_path = pg_catalog, public, extensions
as $crm_follow_ups$ BEGIN RETURN private.rpc_crm_follow_ups(p_owner, p_status, p_all); END; $crm_follow_ups$;
revoke all on function public.crm_follow_ups(uuid, text, boolean) from public, anon;
grant execute on function public.crm_follow_ups(uuid, text, boolean) to postgres, authenticated;
do $svc$
begin
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin;
  end if;
  grant execute on function public.crm_follow_ups(uuid, text, boolean) to service_role;
end
$svc$;
grant usage on schema private to authenticated;
