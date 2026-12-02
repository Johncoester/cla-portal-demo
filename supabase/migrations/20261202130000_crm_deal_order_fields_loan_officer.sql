-- JN-CRM-FIELDS-1b. Loan Officer never shows the lender company.
-- Follow-up to JN-CRM-FIELDS-1 (PR 498, migration 20261202120000), already applied on TEST.
-- The lead's report: of the TEST deals that have a lender_contact, 3 of 12 store the same
-- text there as lender_name. Two of them are MD-26-97386 ('123 Test lender') and
-- VA-26-97492 ('TowneBank Mortgage'). public.crm_deal_order_fields() used that column
-- as the Loan Officer when the file had no loan officer party, so the CRM showed the
-- company as the Loan Officer.
-- This replaces only that fallback. deals.lender_contact is ignored when lower(btrim())
-- equals the resolved Lender (the order lender name, or the lender company's name when
-- that is blank), and also when it equals deals.lender_name. The Loan Officer is then blank.
-- A named loan officer on the file is unchanged. Staff check, visible files, the single
-- private.viewer_is_demo() read, the profiles join for the processor, SECURITY DEFINER,
-- search_path pg_catalog, public, and the grants (authenticated only) stay as they are.
-- Not applied by this pull request. TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261202130000_crm_deal_order_fields_loan_officer.sql
begin;
set local lock_timeout = '3s';

do $guard$
declare
  got text;
  definer boolean;
  conf text[];
begin
  if to_regprocedure('public.crm_deal_order_fields()') is null then
    raise exception 'drift: public.crm_deal_order_fields() is missing (JN-CRM-FIELDS-1 must be applied first)';
  end if;
  if pg_get_function_result('public.crm_deal_order_fields()'::regprocedure) is distinct from 'jsonb' then
    raise exception 'drift: crm_deal_order_fields does not return jsonb';
  end if;
  select p.prosecdef, p.proconfig, md5(p.prosrc)
    into definer, conf, got
  from pg_proc p
  where p.oid = 'public.crm_deal_order_fields()'::regprocedure;
  if not coalesce(definer, false) or coalesce(array_to_string(conf, ','), '') !~ 'search_path=' then
    raise exception 'drift: crm_deal_order_fields is not security definer with a pinned search_path';
  end if;
  if got is distinct from '6760e96799b8f853fe6b3426417326a3' then
    raise exception 'drift: crm_deal_order_fields is not the JN-CRM-FIELDS-1 body (md5 %)', got;
  end if;
end
$guard$;

create or replace function public.crm_deal_order_fields()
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
      'loanOfficerName', coalesce(nullif(btrim(lo.name), ''), case
        when lower(btrim(g.lender_contact)) = lower(btrim(coalesce(nullif(btrim(g.lender_name), ''), nullif(btrim(ln.company), ''), '')))
          or lower(btrim(g.lender_contact)) = lower(btrim(g.lender_name))
        then ''
        else nullif(btrim(g.lender_contact), '')
      end, ''),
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
declare
  src text;
  body text;
  got text;
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'public' and p.proname = 'crm_deal_order_fields' and p.prosecdef) then
    raise exception 'readback: crm_deal_order_fields is not SECURITY DEFINER';
  end if;
  select pg_get_functiondef('public.crm_deal_order_fields()'::regprocedure) into src;
  select p.prosrc into body from pg_proc p where p.oid = 'public.crm_deal_order_fields()'::regprocedure;
  got := md5(body);
  if got is distinct from 'f29bfdd8eb1f75d22fdd07e0ddd4991e' then
    raise exception 'readback: crm_deal_order_fields body md5 %', got;
  end if;
  if position('private.crm_user()' in src) = 0 or position('private.crm_visible_deal_ids()' in src) = 0 then
    raise exception 'readback: the staff-only check or the visible-files helper is missing';
  end if;
  if position('Buyer Agent TC' in src) = 0 or position('Listing Agent TC' in src) = 0 then
    raise exception 'readback: the agent transaction coordinator roles are missing';
  end if;
  if position('loan_officer' in src) = 0 or position('lender_contact' in src) = 0 or position('processor_id' in src) = 0 then
    raise exception 'readback: loan officer, lender contact, or processor is missing';
  end if;
  if position('lower(btrim(g.lender_contact)) = lower(btrim(g.lender_name))' in body) = 0
     or position('lower(btrim(g.lender_contact)) = lower(btrim(coalesce(nullif(btrim(g.lender_name)' in body) = 0 then
    raise exception 'readback: the loan officer fallback does not skip a contact that is the lender';
  end if;
  if position('tc_user_id' in src) > 0 or position('Transaction Coordinator' in src) > 0 then
    raise exception 'readback: CLA''s transaction coordinator must not fill these fields';
  end if;
  if (select count(*) from regexp_matches(body, 'c.is_demo = v_demo', 'g')) < 5 then
    raise exception 'readback: not every contacts join filters c.is_demo = v_demo';
  end if;
  if (select count(*) from regexp_matches(body, 'private\.viewer_is_demo\(\)', 'g')) <> 1 then
    raise exception 'readback: viewer_is_demo() must be read once';
  end if;
  if position('private.crm_name(' in body) > 0 then
    raise exception 'readback: the processor name must stay on the profiles join';
  end if;
  if position('create policy' in lower(src)) > 0 or position('alter policy' in lower(src)) > 0 then
    raise exception 'readback: this function must not change a policy';
  end if;
  if has_function_privilege('anon', 'public.crm_deal_order_fields()', 'execute') then
    raise exception 'readback: anon can call crm_deal_order_fields';
  end if;
  if has_function_privilege('authenticated', 'public.crm_deal_order_fields()', 'execute') is not true then
    raise exception 'readback: authenticated cannot call crm_deal_order_fields';
  end if;
end
$readback$;
commit;
