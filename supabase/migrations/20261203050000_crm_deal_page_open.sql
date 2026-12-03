-- A CRM deal page was calling invited meetings, and that call answered
-- "Record not found" because the function only looks up a lead, client,
-- company, or opportunity. A deal now returns that deal's meetings when the
-- caller can see the deal, and an empty list otherwise. It does not raise.
-- Opening one deal also gets one row, not every deal. The deals list is unchanged.
-- Stamp 20261203050000 sorts after the version TEST recorded for the deal
-- shortcuts file, 20261203034949.
-- lock_timeout is 3 seconds.
-- Not applied by this pull request. TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261203050000_crm_deal_page_open.sql
begin;
set local lock_timeout = '3s';

do $guard$
declare
  definer boolean;
  vol "char";
  conf text[];
  owner_name text;
  body_md5 text;
begin
  if to_regprocedure('private.rpc_crm_invited_meetings(text,uuid)') is null then
    raise exception 'drift: private.rpc_crm_invited_meetings(text,uuid) is missing';
  end if;
  if to_regprocedure('private.crm_deal_visible(uuid)') is null then
    raise exception 'drift: private.crm_deal_visible(uuid) is missing';
  end if;
  if to_regprocedure('private.crm_deal_row(public.deals)') is null then
    raise exception 'drift: private.crm_deal_row(public.deals) is missing';
  end if;
  if to_regprocedure('public.crm_deal_one(uuid)') is not null then
    raise exception 'drift: public.crm_deal_one(uuid) already exists';
  end if;
  if to_regprocedure('public.crm_deal_order_field(uuid)') is not null then
    raise exception 'drift: public.crm_deal_order_field(uuid) already exists';
  end if;
  select p.prosecdef, p.provolatile, p.proconfig, r.rolname, md5(p.prosrc)
    into definer, vol, conf, owner_name, body_md5
  from pg_proc p
  join pg_roles r on r.oid = p.proowner
  where p.oid = 'private.rpc_crm_invited_meetings(text,uuid)'::regprocedure;
  if not coalesce(definer, false) or vol is distinct from 's' or owner_name is distinct from 'postgres'
     or coalesce(array_to_string(conf, ','), '') !~ 'search_path=' then
    raise exception 'drift: invited meetings is not the live security-definer function';
  end if;
  if body_md5 is distinct from '35b65ae63381bc1ee99410f362130939' then
    raise exception 'drift: invited meetings is not the TEST body (md5 %)', body_md5;
  end if;
end
$guard$;

create or replace function private.rpc_crm_invited_meetings(p_entity text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, extensions
as $rpc_crm_invited_meetings$
begin perform private.crm_need();
  if p_entity = 'deal' then
    if not private.crm_deal_visible(p_id) then return '[]'::jsonb; end if;
  elsif not exists (select 1 from public.crm_leads where p_entity = 'lead' and id = p_id union all select 1 from public.contacts where p_entity = 'contact' and id = p_id union all select 1 from public.crm_accounts where p_entity = 'account' and id = p_id union all select 1 from public.crm_opportunities where p_entity = 'opportunity' and id = p_id) then raise exception 'Record not found.' using errcode = 'P0002'; end if;
  return coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('hostName', coalesce(private.crm_name(a.host_id), '')) order by a.starts_at)
    from public.crm_activities a where a.kind = 'meeting' and (p_entity || ':' || p_id::text) = any (a.participants) and private.crm_entity_visible(a.entity, a.entity_id)), '[]'::jsonb); end $rpc_crm_invited_meetings$;

create or replace function public.crm_deal_one(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, extensions
as $crm_deal_one$
begin
  if not private.crm_user() then raise exception 'The CRM is for CLA staff only.' using errcode = '42501'; end if;
  if not private.role_can('crm') then raise exception 'The CRM is turned off for your role. A Super admin can change this in Admin > Role access.' using errcode = '42501'; end if;
  if p_id is null or not private.crm_deal_visible(p_id) then return null; end if;
  return (select private.crm_deal_row(g) from public.deals g where g.id = p_id);
end
$crm_deal_one$;

create or replace function public.crm_deal_order_field(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $crm_deal_order_field$
declare v_demo boolean;
begin
  if not private.crm_user() then raise exception 'The CRM is for CLA staff only.' using errcode = '42501'; end if;
  if p_id is null or not private.crm_deal_visible(p_id) then return null; end if;
  v_demo := private.viewer_is_demo();
  return (
    select jsonb_build_object(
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
      end)
    from public.deals g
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
      limit 1) pr on true
    where g.id = p_id);
end
$crm_deal_order_field$;

revoke all on function public.crm_deal_one(uuid) from public, anon;
revoke all on function public.crm_deal_order_field(uuid) from public, anon;
grant execute on function public.crm_deal_one(uuid) to authenticated;
grant execute on function public.crm_deal_order_field(uuid) to authenticated;
do $grant_service$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.crm_deal_one(uuid) to service_role;
    grant execute on function public.crm_deal_order_field(uuid) to service_role;
  end if;
end
$grant_service$;

do $readback$
declare
  body_md5 text;
  definer boolean;
  vol "char";
  conf text;
  owner_name text;
begin
  select p.prosecdef, p.provolatile, coalesce(array_to_string(p.proconfig, ','), ''), r.rolname, md5(p.prosrc)
    into definer, vol, conf, owner_name, body_md5
  from pg_proc p
  join pg_roles r on r.oid = p.proowner
  where p.oid = 'private.rpc_crm_invited_meetings(text,uuid)'::regprocedure;
  if not coalesce(definer, false) or vol is distinct from 's' or owner_name is distinct from 'postgres'
     or conf !~ 'search_path=' then
    raise exception 'readback: invited meetings lost its security definer settings';
  end if;
  if body_md5 is distinct from 'f61b1335966978c39a6efcb02a277685' then
    raise exception 'readback: invited meetings md5 %', body_md5;
  end if;
  select p.prosecdef, p.provolatile, coalesce(array_to_string(p.proconfig, ','), '')
    into definer, vol, conf
  from pg_proc p where p.oid = 'public.crm_deal_one(uuid)'::regprocedure;
  if not coalesce(definer, false) or vol is distinct from 's' or conf !~ 'search_path=' then
    raise exception 'readback: crm_deal_one is not a stable security-definer function';
  end if;
  select p.prosecdef, p.provolatile, coalesce(array_to_string(p.proconfig, ','), '')
    into definer, vol, conf
  from pg_proc p where p.oid = 'public.crm_deal_order_field(uuid)'::regprocedure;
  if not coalesce(definer, false) or vol is distinct from 's' or conf !~ 'search_path=' then
    raise exception 'readback: crm_deal_order_field is not a stable security-definer function';
  end if;
end
$readback$;

commit;
