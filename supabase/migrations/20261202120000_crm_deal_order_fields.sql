-- JN-CRM-FIELDS-1 (Janine Santos, Nov 27 2026, Gmail 1a21e44825d25e5b;
-- Dec 1 2026, Gmail 1a2338e0c896d16d). One read for the CRM Deals list and the deal record.
-- State is deals.state. Lender is deals.lender_name, then the lender company's name.
-- Loan officer is a Lender party with contacts.lender_role = loan_officer, then deals.lender_contact.
-- Buyer Agent TC and Listing Agent TC are those file roles (not deals.tc_user_id).
-- Processor is deals.processor_id. A Processor party is used only when that id is empty.
-- Same visibility as the Deals report fields: staff only, files the caller may see, demo with demo.
-- Not applied by this pull request. TEST only, after merge. Never production.
-- Does not change RLS, policies, grants on tables, or shared helpers.
-- Rollback: supabase/rollbacks/20261202120000_crm_deal_order_fields.sql
begin;
set local lock_timeout = '3s';

do $$
begin
  if to_regprocedure('private.crm_user()') is null
     or to_regprocedure('private.crm_visible_deal_ids()') is null
     or to_regprocedure('private.crm_name(uuid)') is null
     or to_regprocedure('private.viewer_is_demo()') is null then
    raise exception 'drift: the CRM deal helpers are missing';
  end if;
  if to_regprocedure('public.crm_deal_order_fields()') is not null then
    raise exception 'drift: public.crm_deal_order_fields() already exists';
  end if;
  if to_regclass('public.deals') is null or to_regclass('public.deal_participants') is null or to_regclass('public.contacts') is null then
    raise exception 'drift: deals, deal_participants, or contacts is missing';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'deals'
      and column_name in ('state', 'lender_name', 'lender_contact', 'processor_id', 'is_demo')
    having count(*) = 5
  ) then
    raise exception 'drift: a deals column this read needs is missing';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'contacts' and column_name = 'lender_role'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'contacts' and column_name = 'is_demo'
  ) then
    raise exception 'drift: contacts.lender_role or contacts.is_demo is missing';
  end if;
end $$;

create function public.crm_deal_order_fields()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare v_demo boolean;
begin
  if not private.crm_user() then raise exception 'The CRM is for CLA staff only.' using errcode = '42501'; end if;
  v_demo := private.viewer_is_demo();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', g.id,
      'state', coalesce(g.state, ''),
      'lenderName', coalesce(nullif(btrim(g.lender_name), ''), nullif(btrim(ln.company), ''), ''),
      'loanOfficerName', coalesce(nullif(btrim(lo.name), ''), nullif(btrim(g.lender_contact), ''), ''),
      'buyerAgentTcName', coalesce(btc.name, ''),
      'listingAgentTcName', coalesce(ltc.name, ''),
      'processorName', case
        when g.processor_id is not null then coalesce(btrim(ppf.first_name || ' ' || ppf.last_name) || case when ppf.status = 'removed' then ' (removed)' else '' end, '')
        else coalesce(pr.name, '')
      end))
    from public.deals g
    join private.crm_visible_deal_ids() v(id) on v.id = g.id
    left join public.profiles ppf on ppf.id = g.processor_id
    left join lateral (
      select coalesce(nullif(btrim(c.company), ''), '') as company
      from public.deal_participants p
      join public.contacts c on c.id = p.contact_id and c.is_demo = v_demo
      where p.deal_id = g.id and p.role = 'Lender'
      order by case when c.lender_role = 'loan_officer' then 1 else 0 end, p.created_at, p.id
      limit 1) ln on true
    left join lateral (
      select btrim(c.first_name || ' ' || c.last_name) as name
      from public.deal_participants p
      join public.contacts c on c.id = p.contact_id and c.is_demo = v_demo
      where p.deal_id = g.id and p.role = 'Lender' and c.lender_role = 'loan_officer'
      order by p.created_at, p.id
      limit 1) lo on true
    left join lateral (
      select btrim(c.first_name || ' ' || c.last_name) as name
      from public.deal_participants p
      join public.contacts c on c.id = p.contact_id and c.is_demo = v_demo
      where p.deal_id = g.id and p.role = 'Buyer Agent TC'
      order by p.created_at, p.id
      limit 1) btc on true
    left join lateral (
      select btrim(c.first_name || ' ' || c.last_name) as name
      from public.deal_participants p
      join public.contacts c on c.id = p.contact_id and c.is_demo = v_demo
      where p.deal_id = g.id and p.role = 'Listing Agent TC'
      order by p.created_at, p.id
      limit 1) ltc on true
    left join lateral (
      select btrim(c.first_name || ' ' || c.last_name) as name
      from public.deal_participants p
      join public.contacts c on c.id = p.contact_id and c.is_demo = v_demo
      where g.processor_id is null and p.deal_id = g.id and p.role = 'Processor'
      order by p.created_at, p.id
      limit 1) pr on true)
    , '[]'::jsonb);
end $$;

revoke all on function public.crm_deal_order_fields() from public, anon;
grant execute on function public.crm_deal_order_fields() to authenticated;

do $readback$
declare src text;
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = 'crm_deal_order_fields' and p.prosecdef) then
    raise exception 'readback: crm_deal_order_fields is not SECURITY DEFINER';
  end if;
  select pg_get_functiondef('public.crm_deal_order_fields()'::regprocedure) into src;
  if position('private.crm_user()' in src) = 0 or position('private.crm_visible_deal_ids()' in src) = 0 then
    raise exception 'readback: the staff-only check or the visible-files helper is missing';
  end if;
  if position('Buyer Agent TC' in src) = 0 or position('Listing Agent TC' in src) = 0 then
    raise exception 'readback: the agent transaction coordinator roles are missing';
  end if;
  if position('loan_officer' in src) = 0 or position('lender_contact' in src) = 0 or position('processor_id' in src) = 0 then
    raise exception 'readback: loan officer, lender contact, or processor is missing';
  end if;
  if position('tc_user_id' in src) > 0 or position('Transaction Coordinator' in src) > 0 then
    raise exception 'readback: CLA''s transaction coordinator must not fill these fields';
  end if;
  if (select count(*) from regexp_matches(src, 'c.is_demo = v_demo', 'g')) < 5 then
    raise exception 'readback: not every contacts join filters c.is_demo = v_demo';
  end if;
  if position('create policy' in lower(src)) > 0 or position('alter policy' in lower(src)) > 0 then
    raise exception 'readback: this function must not change a policy';
  end if;
  if has_function_privilege('anon', 'public.crm_deal_order_fields()', 'execute') then
    raise exception 'readback: anon can call crm_deal_order_fields';
  end if;
end
$readback$;
commit;
