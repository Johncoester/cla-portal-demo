-- Scratch only. The demo-split body of crm_deal_visible, so the home-speed
-- migration's drift guard sees the same function TEST has after PR 518.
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
