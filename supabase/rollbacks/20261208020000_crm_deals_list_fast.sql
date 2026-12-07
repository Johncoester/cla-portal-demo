-- Rollback for 20261208020000_crm_deals_list_fast.sql.
-- Puts public.crm_deals back to the exact body read from TEST on 2026-12-07
-- (md5 of pg_get_functiondef 1ffe716e62a933e92d29ad42361f5fd2).
-- Refuses to run if the list has been changed since this speed fix
-- (md5 e293d4467041a23575fe23c48cf1d05e).
-- Not applied here. The lead applies it, TEST only. Never production.
begin;
set local lock_timeout = '3s';

do $guard$
declare got text;
begin
  got := md5(pg_get_functiondef('public.crm_deals(text,text,uuid,text)'::regprocedure));
  if got is distinct from 'e293d4467041a23575fe23c48cf1d05e' then
    raise exception 'drift: public.crm_deals(text,text,uuid,text) md5 %, expected e293d4467041a23575fe23c48cf1d05e (the fast Deals list from 20261208020000)', got;
  end if;
end
$guard$;

CREATE OR REPLACE FUNCTION public.crm_deals(p_status text DEFAULT NULL::text, p_owner text DEFAULT NULL::text, p_client uuid DEFAULT NULL::uuid, p_source text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare st text := nullif(btrim(coalesce(p_status, '')), ''); ow text := nullif(btrim(coalesce(p_owner, '')), ''); src text := nullif(btrim(coalesce(p_source, '')), '');
begin
  if not private.crm_user() then raise exception 'The CRM is for CLA staff only.' using errcode = '42501'; end if;
  if not private.role_can('crm') then raise exception 'The CRM is turned off for your role. A Super admin can change this in Admin > Role access.' using errcode = '42501'; end if;
  if st is not null and st <> 'All' and st not in ('Open', 'Closed', 'On Hold', 'Cancelled') then raise exception 'Unknown status.' using errcode = '22023'; end if;
  if ow is not null and ow <> 'none' and ow !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Unknown deal owner.' using errcode = '22023'; end if;
  if ow is not null and not private.crm_deal_scope_all() and ow <> auth.uid()::text then raise exception 'A Sales Person sees only their own deals.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(private.crm_deal_row(g) order by g.closing_date desc nulls last, g.file_number) from public.deals g
    where private.crm_deal_visible(g.id)
      and (st is null or st = 'All' or g.status = st)
      and (ow is null or (ow = 'none' and not exists (select 1 from public.deal_sales_people s where s.deal_id = g.id))
           or exists (select 1 from public.deal_sales_people s where s.deal_id = g.id and s.sales_id::text = ow))
      and (p_client is null or exists (select 1 from public.deal_participants p where p.deal_id = g.id and p.contact_id = p_client and p.role in ('Client-Buyer', 'Client-Seller')))
      and (src is null or (src = 'none' and coalesce((select b.source from public.deal_business_sources b where b.deal_id = g.id), '') = '')
           or exists (select 1 from public.deal_business_sources b where b.deal_id = g.id and (b.source = src or split_part(b.source, ':', 1) = src)))), '[]');
end $function$;

do $readback$
declare got text;
begin
  got := md5(pg_get_functiondef('public.crm_deals(text,text,uuid,text)'::regprocedure));
  if got is distinct from '1ffe716e62a933e92d29ad42361f5fd2' then
    raise exception 'readback: crm_deals was not restored (md5 %)', got;
  end if;
  if not has_function_privilege('authenticated', 'public.crm_deals(text,text,uuid,text)', 'execute') then
    raise exception 'readback: authenticated lost execute';
  end if;
end
$readback$;

commit;
