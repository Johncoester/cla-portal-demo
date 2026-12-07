-- CRM Deals list (fix C). public.crm_deals reads the caller's identity once and builds
-- every row in one pass. The old body called private.crm_deal_visible and private.crm_deal_row
-- on each deal. Those helpers re-read the caller and run about 11 subqueries per row.
-- On TEST (270 deals) that was about 0.45 s. At 22,000 deals it was about 20 s.
-- The JSON, the arguments, who can see a deal, and the grants stay the same.
-- No table, index, policy, or shared helper is changed. Paging is a later change.
-- Read from TEST (aqcervntopidtcazcmlv) on 2026-12-07. Not applied here.
-- The lead applies this file, TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261208020000_crm_deals_list_fast.sql
-- Before-definition: docs/specs/crm-deals-list-fast-before.sql
begin;
set local lock_timeout = '3s';

do $guard$
declare got text;
begin
  got := md5(pg_get_functiondef('public.crm_deals(text,text,uuid,text)'::regprocedure));
  if got is distinct from '1ffe716e62a933e92d29ad42361f5fd2' then
    raise exception 'drift: public.crm_deals(text,text,uuid,text) md5 %, expected 1ffe716e62a933e92d29ad42361f5fd2 (the live Deals list)', got;
  end if;
  got := md5(pg_get_functiondef('private.crm_deal_row(public.deals)'::regprocedure));
  if got is distinct from '9419fb931008e699a2d888917f137f5a' then
    raise exception 'drift: private.crm_deal_row(public.deals) md5 %, expected 9419fb931008e699a2d888917f137f5a (row JSON this list copies)', got;
  end if;
  got := md5(pg_get_functiondef('private.crm_deal_visible(uuid)'::regprocedure));
  if got is distinct from 'b623240207552315d4d581ec7585973a' then
    raise exception 'drift: private.crm_deal_visible(uuid) md5 %, expected b623240207552315d4d581ec7585973a (visibility this list copies)', got;
  end if;
  got := md5(pg_get_functiondef('private.can_access_deal(uuid)'::regprocedure));
  if got is distinct from 'fa58c7601f4abfe643f7ced756ea5802' then
    raise exception 'drift: private.can_access_deal(uuid) md5 %, expected fa58c7601f4abfe643f7ced756ea5802 (file access this list copies)', got;
  end if;
  got := md5(pg_get_functiondef('private.linked_agent_roles(uuid,uuid)'::regprocedure));
  if got is distinct from '286a729f5ac4690eef63ee8313d926cf' then
    raise exception 'drift: private.linked_agent_roles(uuid,uuid) md5 %, expected 286a729f5ac4690eef63ee8313d926cf (linked coordinator rule this list copies)', got;
  end if;
  got := md5(pg_get_functiondef('private.business_source_label(text)'::regprocedure));
  if got is distinct from '3dc6278dbfc35f3231f7588b5ca2ebd1' then
    raise exception 'drift: private.business_source_label(text) md5 %, expected 3dc6278dbfc35f3231f7588b5ca2ebd1 (source label this list copies)', got;
  end if;
  got := md5(pg_get_functiondef('private.crm_name(uuid)'::regprocedure));
  if got is distinct from 'c0cf40a9f8f6955b75d137c5a65cce33' then
    raise exception 'drift: private.crm_name(uuid) md5 %, expected c0cf40a9f8f6955b75d137c5a65cce33 (person name this list copies)', got;
  end if;
  got := md5(pg_get_functiondef('private.crm_option_label(text,text)'::regprocedure));
  if got is distinct from '6a57d9af0de7e66791fb1544ebe8ee3b' then
    raise exception 'drift: private.crm_option_label(text,text) md5 %, expected 6a57d9af0de7e66791fb1544ebe8ee3b (lead-source label this list copies)', got;
  end if;
end
$guard$;

create or replace function public.crm_deals(p_status text default null, p_owner text default null, p_client uuid default null, p_source text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
set jit = off
set work_mem to '16MB'
as $function$
-- Visibility in this list is copied from private.can_access_deal and private.crm_deal_visible.
-- A later change to those helpers does not reach this list.
declare
  st text := nullif(btrim(coalesce(p_status, '')), '');
  ow text := nullif(btrim(coalesce(p_owner, '')), '');
  src text := nullif(btrim(coalesce(p_source, '')), '');
  v_uid uuid;
  v_auth text;
  v_role text;
  v_admin boolean;
  v_crm boolean;
  v_can boolean;
  v_scope boolean;
  v_demo boolean;
  v_contact uuid;
  v_out jsonb;
begin
  -- Once per call. The old list asked these again on every deal.
  v_uid := private.effective_uid();
  v_auth := auth.uid()::text;
  v_role := private.me_role();
  v_admin := coalesce(private.is_admin(), false);
  v_crm := coalesce(private.crm_user(), false);
  v_can := coalesce(private.role_can('crm'), false);
  v_scope := coalesce(private.crm_deal_scope_all(), false);
  v_demo := private.viewer_is_demo();
  v_contact := private.my_contact_id();

  if not v_crm then raise exception 'The CRM is for CLA staff only.' using errcode = '42501'; end if;
  if not v_can then raise exception 'The CRM is turned off for your role. A Super admin can change this in Admin > Role access.' using errcode = '42501'; end if;
  if st is not null and st <> 'All' and st not in ('Open', 'Closed', 'On Hold', 'Cancelled') then raise exception 'Unknown status.' using errcode = '22023'; end if;
  if ow is not null and ow <> 'none' and ow !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Unknown deal owner.' using errcode = '22023'; end if;
  if ow is not null and not v_scope and ow <> v_auth then raise exception 'A Sales Person sees only their own deals.' using errcode = '42501'; end if;

  with vis as materialized (
    select g.id, g.street, g.city, g.state, g.zip, g.file_number, g.purchase_price, g.loan_amount,
           g.status, g.closing_date, g.open_date, g.county, g.transaction_type, g.created_at
      from public.deals g
     where g.is_demo = v_demo
       and case
             when v_admin or v_role in ('Processor', 'Sales Team', 'Transaction Coordinator', 'Preprocessor') then true
             when v_role = 'Sales Person' then
               exists (select 1 from public.deal_sales_people s where s.deal_id = g.id and s.sales_id = v_uid)
               or (v_contact is not null and exists (
                     select 1 from public.deal_participants p
                      where p.deal_id = g.id and p.contact_id = v_contact))
             when v_role = 'Outside user' then
               (v_contact is not null and exists (
                  select 1 from public.deal_participants p
                   where p.deal_id = g.id and p.contact_id = v_contact))
               or exists (
                  select 1
                    from (
                      select p.role
                        from public.agent_tc_links l
                        join public.contacts tc on tc.id = l.tc_contact_id and tc.profile_id = v_uid
                        join public.deal_participants p on p.deal_id = g.id and p.contact_id = l.agent_contact_id
                       where p.role in ('Buyer Agent', 'Listing Agent')
                      union
                      select a.role
                        from public.deal_participants x
                        join public.contacts tc on tc.id = x.contact_id and tc.profile_id = v_uid
                        join public.deal_participants a
                          on a.deal_id = x.deal_id
                         and a.role = case x.role when 'Buyer Agent TC' then 'Buyer Agent' else 'Listing Agent' end
                       where x.deal_id = g.id and x.role in ('Buyer Agent TC', 'Listing Agent TC')
                    ) s
                   where exists (
                     select 1 from public.profiles pr
                      where pr.id = v_uid and pr.role = 'Outside user' and pr.status = 'active'))
             else v_contact is not null and exists (
               select 1 from public.deal_participants p
                where p.deal_id = g.id and p.contact_id = v_contact)
           end
       and (v_scope or (coalesce(v_role = 'Sales Person', false) and exists (
             select 1 from public.deal_sales_people s where s.deal_id = g.id and s.sales_id = v_uid)))
       and (st is null or st = 'All' or g.status = st)
       and (ow is null or (ow = 'none' and not exists (select 1 from public.deal_sales_people s where s.deal_id = g.id))
            or exists (select 1 from public.deal_sales_people s where s.deal_id = g.id and s.sales_id::text = ow))
       and (p_client is null or exists (
             select 1 from public.deal_participants p
              where p.deal_id = g.id and p.contact_id = p_client and p.role in ('Client-Buyer', 'Client-Seller')))
       and (src is null or (src = 'none' and coalesce((select b.source from public.deal_business_sources b where b.deal_id = g.id), '') = '')
            or exists (select 1 from public.deal_business_sources b where b.deal_id = g.id and (b.source = src or split_part(b.source, ':', 1) = src)))
  ),
  client_agg as (
    select p.deal_id,
           string_agg(distinct btrim(c.first_name || ' ' || c.last_name), ', ') as client_name,
           jsonb_agg(distinct p.contact_id) as client_ids
      from public.deal_participants p
      join vis v on v.id = p.deal_id
      join public.contacts c on c.id = p.contact_id
     where p.role in ('Client-Buyer', 'Client-Seller')
     group by p.deal_id
  ),
  agent_agg as (
    select p.deal_id,
           string_agg(distinct btrim(c.first_name || ' ' || c.last_name), ', ') as contact_name
      from public.deal_participants p
      join vis v on v.id = p.deal_id
      join public.contacts c on c.id = p.contact_id
     where p.role in ('Buyer Agent', 'Listing Agent')
     group by p.deal_id
  ),
  sales_agg as (
    select s.deal_id,
           jsonb_agg(s.sales_id order by s.added_at, s.sales_id) as sales_ids,
           string_agg(
             case when pr.id is null then null
                  else btrim(pr.first_name || ' ' || pr.last_name)
                       || case when pr.status = 'removed' then ' (removed)' else '' end
             end,
             ', ' order by s.added_at, s.sales_id) as sales_reps
      from public.deal_sales_people s
      join vis v on v.id = s.deal_id
      left join public.profiles pr on pr.id = s.sales_id
     group by s.deal_id
  ),
  owner_one as (
    select distinct on (s.deal_id)
           s.deal_id,
           s.sales_id,
           case when pr.id is null then null
                else btrim(pr.first_name || ' ' || pr.last_name)
                     || case when pr.status = 'removed' then ' (removed)' else '' end
           end as owner_name
      from public.deal_sales_people s
      join vis v on v.id = s.deal_id
      left join public.profiles pr on pr.id = s.sales_id
     order by s.deal_id, s.added_at, s.sales_id
  )
  select coalesce(jsonb_agg(
           jsonb_build_object(
             'id', v.id,
             'name', btrim(v.street || ', ' || v.city || ', ' || v.state || ' ' || v.zip),
             'fileNumber', v.file_number,
             'propertyAddress', v.street || ', ' || v.city || ', ' || v.state || ' ' || v.zip,
             'amount', v.purchase_price,
             'loanAmount', v.loan_amount,
             'stage', case v.status when 'Open' then 'Opened' when 'Active' then 'Opened' when 'Cancelled' then 'Canceled' else v.status end,
             'status', v.status,
             'closingDate', v.closing_date,
             'openDate', v.open_date,
             'county', coalesce(v.county, ''),
             'city', v.city,
             'transactionType', v.transaction_type,
             'clientName', coalesce(cl.client_name, ''),
             'clientIds', coalesce(cl.client_ids, '[]'::jsonb),
             'contactName', coalesce(ag.contact_name, ''),
             'ownerId', ow1.sales_id,
             'ownerName', coalesce(ow1.owner_name, ''),
             'salesIds', coalesce(sa.sales_ids, '[]'::jsonb),
             'salesReps', coalesce(sa.sales_reps, ''),
             'source', coalesce(b.source, ''),
             'sourceText', case when coalesce(b.source, '') = '' then '' else
               case split_part(btrim(b.source), ':', 1)
                 when 'buyer' then 'Buyer'
                 when 'seller' then 'Seller'
                 when 'buyer_agent' then 'Buyer''s agent'
                 when 'listing_agent' then 'Listing agent'
                 when 'lender' then 'Lender'
                 when 'homeowner' then 'Homeowner'
                 else coalesce(opt.label, btrim(b.source))
               end
               || case
                    when split_part(btrim(b.source), ':', 1) in ('buyer', 'seller', 'buyer_agent', 'listing_agent', 'lender')
                     and split_part(btrim(b.source), ':', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                    then coalesce(' — ' || nullif(btrim(sc.first_name || ' ' || sc.last_name), ''), '')
                    else ''
                  end
             end,
             'createdAt', v.created_at)
           order by v.closing_date desc nulls last, v.file_number), '[]'::jsonb)
    into v_out
    from vis v
    left join client_agg cl on cl.deal_id = v.id
    left join agent_agg ag on ag.deal_id = v.id
    left join sales_agg sa on sa.deal_id = v.id
    left join owner_one ow1 on ow1.deal_id = v.id
    left join public.deal_business_sources b on b.deal_id = v.id
    left join public.contacts sc
      on sc.id = case
           when split_part(btrim(coalesce(b.source, '')), ':', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           then split_part(btrim(b.source), ':', 2)::uuid
         end
    left join public.crm_picklist_options opt
      on opt.list_key = 'leadSource' and opt.value = btrim(b.source);
  return v_out;
end
$function$;

do $readback$
declare
  src text;
  definer boolean;
  vol "char";
  conf text;
  owner_name text;
  n int;
begin
  select p.prosecdef, p.provolatile, coalesce(array_to_string(p.proconfig, ','), ''), r.rolname
    into definer, vol, conf, owner_name
    from pg_proc p
    join pg_roles r on r.oid = p.proowner
   where p.oid = 'public.crm_deals(text,text,uuid,text)'::regprocedure;
  if not coalesce(definer, false) or vol is distinct from 's' or owner_name is distinct from 'postgres'
     or position('search_path=pg_catalog, public, extensions' in conf) = 0
     or position('jit=off' in conf) = 0
     or position('work_mem=16MB' in conf) = 0 then
    raise exception 'readback: crm_deals lost its security definer settings (% % % %)', definer, vol, owner_name, conf;
  end if;
  if pg_get_function_identity_arguments('public.crm_deals(text,text,uuid,text)'::regprocedure)
     is distinct from 'p_status text, p_owner text, p_client uuid, p_source text' then
    raise exception 'readback: crm_deals arguments changed';
  end if;
  src := pg_get_functiondef('public.crm_deals(text,text,uuid,text)'::regprocedure);
  if md5(src) is distinct from '1cb4379626985fccd20ddc99562349f6' then
    raise exception 'readback: crm_deals md5 %', md5(src);
  end if;
  if position('private.crm_deal_row(' in src) > 0 or position('private.crm_deal_visible(' in src) > 0
     or position('private.can_access_deal(' in src) > 0 or position('private.crm_name(' in src) > 0
     or position('private.business_source_label(' in src) > 0 or position('private.linked_agent_roles(' in src) > 0 then
    raise exception 'readback: crm_deals still calls a per-row helper';
  end if;
  foreach src in array array['private.effective_uid()', 'private.me_role()', 'private.is_admin()',
                             'private.crm_user()', 'private.role_can(', 'private.crm_deal_scope_all()',
                             'private.viewer_is_demo()', 'private.my_contact_id()'] loop
    n := (length(pg_get_functiondef('public.crm_deals(text,text,uuid,text)'::regprocedure))
          - length(replace(pg_get_functiondef('public.crm_deals(text,text,uuid,text)'::regprocedure), src, '')))
         / length(src);
    if n <> 1 then raise exception 'readback: % is read % times (expected once)', src, n; end if;
  end loop;
  if not has_function_privilege('authenticated', 'public.crm_deals(text,text,uuid,text)', 'execute') then
    raise exception 'readback: authenticated lost execute on crm_deals';
  end if;
  if has_function_privilege('public', 'public.crm_deals(text,text,uuid,text)', 'execute') then
    raise exception 'readback: public can execute crm_deals';
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon')
     and has_function_privilege('anon', 'public.crm_deals(text,text,uuid,text)', 'execute') then
    raise exception 'readback: anon can execute crm_deals';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role')
     and not has_function_privilege('service_role', 'public.crm_deals(text,text,uuid,text)', 'execute') then
    raise exception 'readback: service_role lost execute on crm_deals';
  end if;
end
$readback$;

commit;
