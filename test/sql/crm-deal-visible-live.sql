-- Exact TEST body of private.crm_deal_visible, read Dec 3 2026.
-- prosrc md5 f4a3207a87afb40312b5eb82daf3d009. Scratch only.
create or replace function private.crm_deal_visible(d uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, extensions
as $crm_deal_visible$
  select private.crm_user() and private.can_access_deal(d) and (private.crm_deal_scope_all()
    or (coalesce(private.me_role() = 'Sales Person', false) and exists (select 1 from public.deal_sales_people s where s.deal_id = d and s.sales_id = private.effective_uid()))) $crm_deal_visible$;
