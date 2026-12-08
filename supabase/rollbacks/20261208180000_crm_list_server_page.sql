-- Rollback for 20261208180000_crm_list_server_page.sql.
-- Puts the Deals filters back, including the full client list, and drops the page reads.
-- Refuses if those reads were edited after this change.
begin;
set local lock_timeout = '3s';

do $guard$
declare got text;
begin
  got := md5(pg_get_functiondef('public.crm_deal_filters()'::regprocedure));
  if got is distinct from 'ab08584c2e3283d10d412f077d8a692d' then
    raise exception 'drift: public.crm_deal_filters() md5 %, expected ab08584c2e3283d10d412f077d8a692d (filters without the client list)', got;
  end if;
  got := md5(pg_get_functiondef('public.crm_deal_page(jsonb)'::regprocedure));
  if got is distinct from '4faa0edafb54db8218ceee8fdb577392' then
    raise exception 'drift: public.crm_deal_page(jsonb) md5 %, expected 4faa0edafb54db8218ceee8fdb577392', got;
  end if;
  got := md5(pg_get_functiondef('private.rpc_crm_contact_page(integer,integer,jsonb)'::regprocedure));
  if got is distinct from '49ce95ae3c19487343e80f7d2e90c269' then
    raise exception 'drift: private.rpc_crm_contact_page(integer,integer,jsonb) md5 %, expected 49ce95ae3c19487343e80f7d2e90c269', got;
  end if;
  got := md5(pg_get_functiondef('public.crm_contact_page(integer,integer,jsonb)'::regprocedure));
  if got is distinct from '2d20c21f45bcbac5db9b9fa6ea916b81' then
    raise exception 'drift: public.crm_contact_page(integer,integer,jsonb) md5 %, expected 2d20c21f45bcbac5db9b9fa6ea916b81', got;
  end if;
  got := md5(pg_get_functiondef('public.crm_deal_client_search(text)'::regprocedure));
  if got is distinct from '9ec0d8bc62a2b9dcb5cee39fa8c38b0f' then
    raise exception 'drift: public.crm_deal_client_search(text) md5 %, expected 9ec0d8bc62a2b9dcb5cee39fa8c38b0f', got;
  end if;
  got := md5(pg_get_functiondef('public.crm_deal_order_fields(uuid[])'::regprocedure));
  if got is distinct from 'c6a20e1cbc8021224a02c44117b80454' then
    raise exception 'drift: public.crm_deal_order_fields(uuid[]) md5 %, expected c6a20e1cbc8021224a02c44117b80454', got;
  end if;
  got := md5(pg_get_functiondef('public.crm_contact_facets()'::regprocedure));
  if got is distinct from 'cbc954462a0034a1c243bb8add5e984e' then
    raise exception 'drift: public.crm_contact_facets() md5 %, expected cbc954462a0034a1c243bb8add5e984e', got;
  end if;
end
$guard$;

drop function if exists public.crm_contact_page(integer, integer, jsonb);
drop function if exists private.rpc_crm_contact_page(integer, integer, jsonb);
drop function if exists public.crm_contact_facets();
drop function if exists public.crm_deal_page(jsonb);
drop function if exists public.crm_deal_client_search(text);
drop function if exists public.crm_deal_order_fields(uuid[]);
drop function if exists private.crm_contact_criteria(text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, timestamptz, timestamptz, date, numeric, numeric, timestamptz, jsonb, text, text, text, text, numeric, integer, numeric, boolean, jsonb, text);
drop function if exists private.crm_deal_criteria(text, text, text, text, text, text, numeric, numeric, date, date, timestamptz, text, text, text, text, text, text, text, text, text, timestamptz, jsonb, text);
drop function if exists private.crm_preset_span(text, date);

-- The live filters body, saved in docs/specs/crm-list-server-page-before.sql.
-- Live public.crm_deal_filters() on TEST (aqcervntopidtcazcmlv), read 2026-12-07.
-- md5(pg_get_functiondef) = 270259c7a57f347ab09ae0d64dba04eb
-- The paging change puts this body back on rollback. Nothing else in this file is applied.
CREATE OR REPLACE FUNCTION public.crm_deal_filters()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare everyone boolean;
begin
  if not private.crm_user() then raise exception 'The CRM is for CLA staff only.' using errcode = '42501'; end if;
  if not private.role_can('crm') then raise exception 'The CRM is turned off for your role. A Super admin can change this in Admin > Role access.' using errcode = '42501'; end if;
  everyone := private.crm_deal_scope_all();
  return jsonb_build_object('scope', case when everyone then 'all' else 'own' end, 'role', private.me_role(),
    'me', jsonb_build_object('id', auth.uid(), 'name', private.crm_name(auth.uid())),
    'owners', case when everyone then coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', btrim(p.first_name || ' ' || p.last_name), 'role', p.role) order by p.first_name, p.last_name)
      from public.profiles p where p.status = 'active' and (p.can_own_crm or p.role = 'Sales Person')), '[]') else '[]' end,
    'clients', case when everyone then coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', btrim(c.first_name || ' ' || c.last_name)) order by c.first_name, c.last_name)
      from public.contacts c where exists (select 1 from public.deal_participants p where p.contact_id = c.id and p.role in ('Client-Buyer', 'Client-Seller') and private.crm_deal_visible(p.deal_id))), '[]') else '[]' end,
    'sources', coalesce((select jsonb_agg(x order by x->>'position', x->>'value') from (
      select jsonb_build_object('value', v, 'label', l, 'position', p) as x from (values
        ('buyer', 'Buyer', '1'), ('seller', 'Seller', '2'), ('buyer_agent', 'Buyer''s agent', '3'), ('listing_agent', 'Listing agent', '4'), ('lender', 'Lender', '5'), ('homeowner', 'Homeowner', '6')) r(v, l, p)
      union all
      select jsonb_build_object('value', o.value, 'label', o.label || case when o.retired then ' (retired)' else '' end, 'position', (100 + o.position)::text)
      from public.crm_picklist_options o where o.list_key = 'leadSource' and (not o.retired or exists (select 1 from public.deal_business_sources b where b.source = o.value and private.crm_deal_visible(b.deal_id)))
    ) s), '[]'),
    'statuses', '["Open", "Closed", "On Hold", "Cancelled", "All"]'::jsonb);
end $function$;

do $readback$
declare got text;
begin
  got := md5(pg_get_functiondef('public.crm_deal_filters()'::regprocedure));
  if got is distinct from '270259c7a57f347ab09ae0d64dba04eb' then
    raise exception 'readback: filters md5 %, expected the live client list', got;
  end if;
  if to_regprocedure('public.crm_deal_page(jsonb)') is not null
     or to_regprocedure('public.crm_contact_page(integer,integer,jsonb)') is not null
     or to_regprocedure('public.crm_deal_client_search(text)') is not null
     or to_regprocedure('public.crm_deal_order_fields(uuid[])') is not null
     or to_regprocedure('public.crm_contact_facets()') is not null then
    raise exception 'readback: a page function is still present';
  end if;
  if md5(pg_get_functiondef('public.crm_deals(text,text,uuid,text)'::regprocedure)) is distinct from 'e293d4467041a23575fe23c48cf1d05e' then
    raise exception 'readback: rollback touched crm_deals';
  end if;
end
$readback$;

commit;
