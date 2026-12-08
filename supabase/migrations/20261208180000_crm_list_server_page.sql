-- CRM Clients and Deals lists at real scale (fix D).
-- Clients already have crm_contact_page(limit, offset, search, archived). The Clients
-- screen did not use it, so it still asked for every client (about 10-14 s and 110 MB
-- at 110,000 clients). This adds a filter page on the same name: sort, the list
-- filters, search, and a saved view's criteria, one page at a time.
-- Deals get crm_deal_page. It uses the same visibility as the set-based crm_deals
-- from fix C (20261208020000), reads the caller once, and returns one page plus a total.
-- The Deals client drop-down is replaced by crm_deal_client_search (at most 20 names).
-- Order fields for the rows on the page come from crm_deal_order_fields(uuid[]).
-- The old full-list functions stay, so a screen that still needs every row keeps working.
-- No table, policy, or shared helper is changed. No index: a page does not build JSON
-- for every row, which is what made the full list slow.
-- Read from TEST (aqcervntopidtcazcmlv) on 2026-12-07. Not applied here.
-- The lead applies this file, TEST only, after merge. Never production.
-- Depends on fix C (crm_deals md5 e293d4467041a23575fe23c48cf1d05e) and on
-- crm_contact_page from 20261204120000.
-- Rollback: supabase/rollbacks/20261208180000_crm_list_server_page.sql
-- Before-definition: docs/specs/crm-list-server-page-before.sql
begin;
set local lock_timeout = '3s';

do $guard$
declare got text;
begin
  got := md5(pg_get_functiondef('public.crm_deals(text,text,uuid,text)'::regprocedure));
  if got is distinct from 'e293d4467041a23575fe23c48cf1d05e' then
    raise exception 'drift: public.crm_deals(text,text,uuid,text) md5 %, expected e293d4467041a23575fe23c48cf1d05e (fix C, the set-based Deals list)', got;
  end if;
  got := md5(pg_get_functiondef('public.crm_deal_filters()'::regprocedure));
  if got is distinct from '270259c7a57f347ab09ae0d64dba04eb' then
    raise exception 'drift: public.crm_deal_filters() md5 %, expected 270259c7a57f347ab09ae0d64dba04eb (the live Deals filters)', got;
  end if;
  got := md5(pg_get_functiondef('public.crm_contact_page(integer,integer,text,boolean)'::regprocedure));
  if got is distinct from '9f839fe19e406b393922f32af12401e3' then
    raise exception 'drift: public.crm_contact_page(integer,integer,text,boolean) md5 %, expected 9f839fe19e406b393922f32af12401e3', got;
  end if;
  got := md5(pg_get_functiondef('private.rpc_crm_contact_page(integer,integer,text,boolean)'::regprocedure));
  if got is distinct from '346917e659844eab9857dc949a914137' then
    raise exception 'drift: private.rpc_crm_contact_page(integer,integer,text,boolean) md5 %, expected 346917e659844eab9857dc949a914137', got;
  end if;
  got := md5(pg_get_functiondef('public.crm_deal_order_fields()'::regprocedure));
  if got is distinct from 'e0d77e25bf98e21ae51b4409f831fd6d' then
    raise exception 'drift: public.crm_deal_order_fields() md5 %, expected e0d77e25bf98e21ae51b4409f831fd6d (the full order-field list, left in place)', got;
  end if;
  if to_regprocedure('private.crm_contact_rows(uuid[])') is null then
    raise exception 'drift: private.crm_contact_rows(uuid[]) is missing';
  end if;
  if to_regprocedure('public.crm_contact_page(integer,integer,jsonb)') is not null
     or to_regprocedure('private.rpc_crm_contact_page(integer,integer,jsonb)') is not null then
    raise exception 'drift: the filtered client page already exists';
  end if;
  if to_regprocedure('public.crm_deal_page(jsonb)') is not null then
    raise exception 'drift: crm_deal_page already exists';
  end if;
  if to_regprocedure('public.crm_deal_client_search(text)') is not null then
    raise exception 'drift: crm_deal_client_search already exists';
  end if;
  if to_regprocedure('public.crm_deal_order_fields(uuid[])') is not null then
    raise exception 'drift: crm_deal_order_fields(uuid[]) already exists';
  end if;
  if to_regprocedure('public.crm_contact_facets()') is not null then
    raise exception 'drift: crm_contact_facets already exists';
  end if;
end
$guard$;
-- Inclusive local dates for a saved-view preset. The same words the list uses in the browser.
create or replace function private.crm_preset_span(p_key text, p_today date, out lo date, out hi date)
language plpgsql immutable
set search_path to 'pg_catalog', 'public'
as $pre$
declare
  k text := case p_key when 'prev_fy' then 'prev_year' when 'cur_fy' then 'cur_year' when 'next_fy' then 'next_year' else coalesce(p_key, '') end;
  y int := extract(year from p_today)::int;
begin
  if k = 'today' then lo := p_today; hi := p_today;
  elsif k = 'yesterday' then lo := p_today - 1; hi := p_today - 1;
  elsif k = 'prev_month' then lo := (date_trunc('month', p_today) - interval '1 month')::date; hi := (date_trunc('month', p_today)::date - 1);
  elsif k = 'cur_month' then lo := date_trunc('month', p_today)::date; hi := (date_trunc('month', p_today) + interval '1 month')::date - 1;
  elsif k = 'next_month' then lo := (date_trunc('month', p_today) + interval '1 month')::date; hi := (date_trunc('month', p_today) + interval '2 month')::date - 1;
  elsif k in ('cur_year', 'this_year') then lo := make_date(y, 1, 1); hi := make_date(y, 12, 31);
  elsif k = 'prev_year' then lo := make_date(y - 1, 1, 1); hi := make_date(y - 1, 12, 31);
  elsif k = 'next_year' then lo := make_date(y + 1, 1, 1); hi := make_date(y + 1, 12, 31);
  else lo := null; hi := null;
  end if;
end
$pre$;
revoke all on function private.crm_preset_span(text, date) from public, anon, authenticated;

create or replace function private.crm_contact_criteria(
  p_name text, p_email text, p_phone text, p_mobile text, p_company text,
  p_county text, p_city text, p_state text, p_status text, p_source text,
  p_role text, p_type text, p_owner text, p_owner_name text, p_notes text,
  p_tags text, p_created timestamptz, p_modified timestamptz, p_contacted date,
  p_orders numeric, p_volume numeric, p_activity timestamptz, p_custom jsonb,
  p_first text, p_last text, p_title text, p_zip text,
  p_sales numeric, p_closed integer, p_split numeric, p_archived boolean,
  p_criteria jsonb, p_logic text)
returns boolean
language plpgsql
stable
set search_path to 'pg_catalog', 'public'
as $crit$
declare
  item jsonb;
  n int := 0;
  hits int := 0;
  field text;
  op text;
  have text;
  want text;
  want2 text;
  num_have numeric;
  num_a numeric;
  num_b numeric;
  day date;
  day_a date;
  day_b date;
  span_lo date;
  span_hi date;
  span2_lo date;
  span2_hi date;
  today date := (now() at time zone 'America/New_York')::date;
  phone_q boolean;
  ok boolean;
  cfk text;
begin
  if p_criteria is null or jsonb_typeof(p_criteria) <> 'array' or jsonb_array_length(p_criteria) = 0 then
    return true;
  end if;
  for item in select value from jsonb_array_elements(p_criteria) loop
    n := n + 1;
    if n > 20 then exit; end if;
    field := coalesce(item->>'field', '');
    op := coalesce(item->>'op', '');
    want := btrim(coalesce(item->>'value', ''));
    want2 := btrim(coalesce(item->>'value2', ''));
    cfk := case when left(field, 3) = 'cf_' then case
      when substr(field, 4) ~ '^[0-9a-fA-F]{8}_[0-9a-fA-F]{4}_[0-9a-fA-F]{4}_[0-9a-fA-F]{4}_[0-9a-fA-F]{12}$' then replace(substr(field, 4), '_', '-')
      else substr(field, 4) end else '' end;
    if field in ('createdAt', 'modifiedAt', 'lastContactedOn', 'lastActivityAt') then
      day := case field
        when 'createdAt' then (p_created at time zone 'America/New_York')::date
        when 'modifiedAt' then (p_modified at time zone 'America/New_York')::date
        when 'lastContactedOn' then p_contacted
        else (p_activity at time zone 'America/New_York')::date
      end;
      select s.lo, s.hi into span_lo, span_hi from private.crm_preset_span(want, today) s;
      if span_lo is null then
        begin span_lo := nullif(left(want, 10), '')::date; exception when others then span_lo := null; end;
        span_hi := span_lo;
      end if;
      select s.lo, s.hi into span2_lo, span2_hi from private.crm_preset_span(want2, today) s;
      if span2_lo is null then
        begin span2_lo := nullif(left(want2, 10), '')::date; exception when others then span2_lo := null; end;
        span2_hi := span2_lo;
      end if;
      if span2_lo is null then span2_lo := span_lo; span2_hi := span_hi; end if;
      day_a := least(span_lo, span2_lo);
      day_b := greatest(span_hi, span2_hi);
      ok := case
        when op = 'empty' then day is null
        when op = 'not_empty' then day is not null
        when day is null then op in ('isnt', 'not_between')
        when op = 'is' then span_lo is not null and day between span_lo and span_hi
        when op = 'isnt' then span_lo is null or day < span_lo or day > span_hi
        when op = 'before' then span_lo is not null and day < span_lo
        when op = 'after' then span_hi is not null and day > span_hi
        when op = 'between' then day_a is not null and day_b is not null and day between day_a and day_b
        when op = 'not_between' then day_a is null or day_b is null or day < day_a or day > day_b
        else false
      end;
    elsif field in ('orders', 'volume') then
      num_have := case when field = 'orders' then p_orders else p_volume end;
      begin
        num_a := nullif(want, '')::numeric;
        num_b := nullif(want2, '')::numeric;
      exception when others then num_a := null; num_b := null; end;
      ok := case
        when op = 'empty' then num_have is null
        when op = 'not_empty' then num_have is not null
        when num_have is null then op in ('neq', 'not_between')
        when op = 'eq' then num_a is not null and num_have = num_a
        when op = 'neq' then num_a is null or num_have is distinct from num_a
        when op = 'lt' then num_a is not null and num_have < num_a
        when op = 'lte' then num_a is not null and num_have <= num_a
        when op = 'gt' then num_a is not null and num_have > num_a
        when op = 'gte' then num_a is not null and num_have >= num_a
        when op = 'between' then num_a is not null and num_b is not null and num_have between least(num_a, num_b) and greatest(num_a, num_b)
        when op = 'not_between' then num_a is not null and num_b is not null and (num_have < least(num_a, num_b) or num_have > greatest(num_a, num_b))
        else false
      end;
    else
      if field = 'archived' then
        ok := case
          when op = 'empty' then not coalesce(p_archived, false)
          when op = 'not_empty' then coalesce(p_archived, false)
          when op = 'is' then (coalesce(p_archived, false) and lower(want) in ('yes', 'true')) or (not coalesce(p_archived, false) and lower(want) in ('no', 'false'))
          when op = 'isnt' then not ((coalesce(p_archived, false) and lower(want) in ('yes', 'true')) or (not coalesce(p_archived, false) and lower(want) in ('no', 'false')))
          else false end;
      elsif field in ('salesVolumeLastYear', 'dealsClosedLastYear', 'agentSplit') then
        num_have := case field when 'salesVolumeLastYear' then p_sales when 'dealsClosedLastYear' then p_closed::numeric else p_split end;
        begin num_a := nullif(want, '')::numeric; num_b := nullif(want2, '')::numeric; exception when others then num_a := null; num_b := null; end;
        ok := case
          when op = 'empty' then num_have is null
          when op = 'not_empty' then num_have is not null
          when num_have is null then op in ('neq', 'not_between')
          when op in ('eq', 'is') then num_a is not null and num_have = num_a
          when op in ('neq', 'isnt') then num_a is null or num_have is distinct from num_a
          when op = 'lt' then num_a is not null and num_have < num_a
          when op = 'lte' then num_a is not null and num_have <= num_a
          when op = 'gt' then num_a is not null and num_have > num_a
          when op = 'gte' then num_a is not null and num_have >= num_a
          when op = 'between' then num_a is not null and num_b is not null and num_have between least(num_a, num_b) and greatest(num_a, num_b)
          when op = 'not_between' then num_a is not null and num_b is not null and (num_have < least(num_a, num_b) or num_have > greatest(num_a, num_b))
          else false end;
      else
      have := case field
        when 'name' then p_name
        when 'firstName' then p_first
        when 'lastName' then p_last
        when 'email' then p_email
        when 'phone' then p_phone
        when 'mobile' then p_mobile
        when 'company' then p_company
        when 'companyName' then p_company
        when 'county' then p_county
        when 'city' then p_city
        when 'state' then p_state
        when 'zip' then p_zip
        when 'title' then p_title
        when 'relationshipStatus' then p_status
        when 'leadSource' then p_source
        when 'roleInCompany' then p_role
        when 'contactType' then p_type
        when 'ownerId' then p_owner
        when 'ownerName' then p_owner_name
        when 'notes' then p_notes
        when 'description' then p_notes
        when 'tags' then p_tags
        else case when left(field, 3) = 'cf_' then case when op in ('empty', 'not_empty') then nullif(p_custom->>cfk, '') else p_custom->>cfk end else null end
      end;
      phone_q := field in ('phone', 'mobile') and want ~ '^[\d\s().+-]+$';
      if phone_q then
        have := regexp_replace(coalesce(have, ''), '\D', '', 'g');
        want := regexp_replace(want, '\D', '', 'g');
      end if;
      ok := case
        when have is null and left(field, 3) <> 'cf_' and field not in (
          'name', 'firstName', 'lastName', 'email', 'phone', 'mobile', 'company', 'companyName', 'county', 'city', 'state', 'zip', 'title',
          'relationshipStatus', 'leadSource', 'roleInCompany', 'contactType', 'ownerId', 'ownerName', 'notes', 'description', 'tags') then false
        when op = 'empty' then coalesce(have, '') = ''
        when op = 'not_empty' then coalesce(have, '') <> ''
        when op = 'is' and position('|' in want) > 0 then lower(coalesce(have, '')) = any (select lower(btrim(x)) from unnest(string_to_array(want, '|')) x where btrim(x) <> '')
        when op = 'isnt' and position('|' in want) > 0 then lower(coalesce(have, '')) <> all (select lower(btrim(x)) from unnest(string_to_array(want, '|')) x where btrim(x) <> '')
        when op = 'is' then lower(coalesce(have, '')) = lower(want)
        when op = 'isnt' then lower(coalesce(have, '')) <> lower(want)
        when op = 'contains' then position(lower(want) in lower(coalesce(have, ''))) > 0
        when op = 'not_contains' then position(lower(want) in lower(coalesce(have, ''))) = 0
        when op = 'starts' then lower(coalesce(have, '')) like lower(replace(replace(replace(want, '\', '\\'), '%', '\%'), '_', '\_')) || '%' escape '\'
        when op = 'ends' then lower(coalesce(have, '')) like '%' || lower(replace(replace(replace(want, '\', '\\'), '%', '\%'), '_', '\_')) escape '\'
        else false
      end;
      end if;
    end if;
    if ok then hits := hits + 1; end if;
  end loop;
  if n = 0 then return true; end if;
  if lower(coalesce(p_logic, 'and')) = 'or' then return hits > 0; end if;
  return hits = n;
end
$crit$;

revoke all on function private.crm_contact_criteria(text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, timestamptz, timestamptz, date, numeric, numeric, timestamptz, jsonb, text, text, text, text, numeric, integer, numeric, boolean, jsonb, text) from public, anon, authenticated;
create or replace function private.rpc_crm_contact_page(p_limit integer, p_offset integer, p_filter jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
set jit = off
set work_mem to '32MB'
as $fn$
declare
  f jsonb := coalesce(p_filter, '{}'::jsonb);
  lim integer := least(greatest(coalesce(p_limit, 100), 1), case when coalesce(f->>'idsOnly', '') = 'true' then 5000 else 500 end);
  off integer := greatest(coalesce(p_offset, 0), 0);
  v_arch text := coalesce(f->>'archived', '');
  v_owner text := nullif(f->>'ownerId', '');
  v_rel text := nullif(f->>'relationshipStatus', '');
  v_src text := nullif(f->>'leadSource', '');
  v_roleco text := nullif(f->>'roleInCompany', '');
  ctype text := nullif(f->>'contactType', '');
  v_state text := nullif(f->>'state', '');
  v_county text := nullif(f->>'county', '');
  v_tag text := nullif(f->>'tag', '');
  v_sort text := coalesce(nullif(f->>'sort', ''), 'name');
  v_dir text := case when lower(coalesce(f->>'dir', 'asc')) = 'desc' then 'desc' else 'asc' end;
  -- A column this page cannot order is refused. The screen does not offer it, so the arrow cannot claim a sort the rows do not have.
  v_logic text := case when lower(coalesce(f->>'logic', 'and')) = 'or' then 'or' else 'and' end;
  v_crit jsonb := case when jsonb_typeof(f->'criteria') = 'array' then f->'criteria' else '[]'::jsonb end;
  v_custom jsonb := case when jsonb_typeof(f->'custom') = 'object' then f->'custom' else '{}'::jsonb end;
  v_words text[];
  v_cf text[];
  heavy boolean;
  total bigint;
  ids uuid[];
  c_mode text := 'none'; c_lo timestamptz; c_hi timestamptz;
  m_mode text := 'none'; m_lo timestamptz; m_hi timestamptz;
  a_mode text := 'none'; a_lo timestamptz; a_hi timestamptz;
begin
  perform private.crm_need();
  if v_sort not like 'cf_%' and v_sort not in (
       'name', 'companyName', 'relationshipStatus', 'county', 'email', 'ownerName', 'createdAt', 'modifiedAt', 'lastContactedOn',
       'orders', 'volume', 'lastActivityAt', 'roleInCompany', 'mobile', 'leadSource', 'phone', 'city', 'state', 'tags', 'title', 'zip') then
    raise exception 'That column cannot be sorted from this list.' using errcode = '22023';
  end if;
  if off > 200000 then raise exception 'That page is too far down the list. Narrow the filters first.' using errcode = '22023'; end if;
  if v_arch not in ('', 'all', 'only') then v_arch := ''; end if;
  v_words := array(select w from unnest(regexp_split_to_array(lower(btrim(coalesce(f->>'q', ''))), '\s+')) w where w <> '');
  if cardinality(v_words) = 0 then v_words := null; end if;
  -- Only the custom fields the list searches: active, not encrypted, text-like. A number or date value is not in the box.
  v_cf := case when jsonb_typeof(f->'cfSearch') = 'array' then (
    select coalesce(array_agg(cf.id::text), '{}')
      from public.crm_custom_fields cf
     where cf.entity = 'contact'
       and cf.archived_at is null
       and cf.encrypted is not true
       and cf.type in ('text', 'textarea', 'email', 'phone', 'url')
       and cf.id::text in (select jsonb_array_elements_text(f->'cfSearch'))
  ) else '{}'::text[] end;
  heavy := v_sort in ('orders', 'volume', 'lastActivityAt')
    or exists (select 1 from jsonb_array_elements(v_crit) c where c->>'field' in ('orders', 'volume', 'lastActivityAt', 'lastActivityBy'));
  if f->'dates' is not null and jsonb_typeof(f->'dates') = 'array' and jsonb_array_length(f->'dates') > 0 then
    select b.mode, b.lo, b.hi into c_mode, c_lo, c_hi from public.crm_date_bounds(coalesce((select s from jsonb_array_elements(f->'dates') s where s->>'field' = 'createdAt' limit 1), '{}'::jsonb)) b;
    select b.mode, b.lo, b.hi into m_mode, m_lo, m_hi from public.crm_date_bounds(coalesce((select s from jsonb_array_elements(f->'dates') s where s->>'field' = 'modifiedAt' limit 1), '{}'::jsonb)) b;
    select b.mode, b.lo, b.hi into a_mode, a_lo, a_hi from public.crm_date_bounds(coalesce((select s from jsonb_array_elements(f->'dates') s where s->>'field' = 'lastActivityAt' limit 1), '{}'::jsonb)) b;
    if a_mode is distinct from 'none' then heavy := true; end if;
  end if;

  if not heavy then
    with base as materialized (
      select c.id,
             lower(btrim(c.first_name || ' ' || c.last_name)) as nm,
             nullif(lower(btrim(coalesce(a.name, c.company, ''))), '') as company,
             nullif(lower(btrim(coalesce(c.relationship_status, ''))), '') as st,
             nullif(lower(btrim(coalesce(c.crm_county, ''))), '') as county_key,
             nullif(lower(btrim(coalesce(ow.first_name || ' ' || ow.last_name, ''))), '') as owner_key,
             nullif(lower(btrim(coalesce(c.email, ''))), '') as email_key,
             case v_sort
               when 'roleInCompany' then nullif(lower(btrim(coalesce(c.role_in_company, ''))), '')
               when 'mobile' then nullif(lower(btrim(coalesce(c.mobile, ''))), '')
               when 'leadSource' then nullif(lower(btrim(coalesce(c.lead_source, ''))), '')
               when 'phone' then nullif(lower(btrim(coalesce(c.phone, ''))), '')
               when 'city' then nullif(lower(btrim(coalesce(c.crm_city, ''))), '')
               when 'state' then nullif(lower(btrim(coalesce(c.crm_state, ''))), '')
               when 'title' then nullif(lower(btrim(coalesce(c.title, ''))), '')
               when 'zip' then nullif(lower(btrim(coalesce(c.crm_zip, ''))), '')
               when 'tags' then nullif(lower(btrim(coalesce(array_to_string(c.tags, ','), ''))), '')
               else case when v_sort like 'cf_%' then nullif(lower(btrim(coalesce(c.custom->>case when substr(v_sort, 4) ~ '^[0-9a-fA-F]{8}_[0-9a-fA-F]{4}_[0-9a-fA-F]{4}_[0-9a-fA-F]{4}_[0-9a-fA-F]{12}$' then replace(substr(v_sort, 4), '_', '-') else substr(v_sort, 4) end, ''))), '') else null end
             end as extra_key,
             c.created_at, c.modified_at, c.last_contacted_on
        from public.contacts c
        left join public.crm_accounts a on a.id = c.account_id
        left join public.profiles ow on ow.id = c.crm_owner_id
       where not exists (
               select 1 from public.profiles p
                where p.id = c.profile_id and p.role <> 'Outside user' and p.status <> 'removed')
         and (v_arch = 'all' or (v_arch = 'only' and c.crm_archived_at is not null) or (v_arch = '' and c.crm_archived_at is null))
         and (v_owner is null or (v_owner = 'none' and c.crm_owner_id is null) or c.crm_owner_id::text = v_owner)
         and (v_rel is null or (v_rel = 'none' and btrim(coalesce(c.relationship_status, '')) = '') or c.relationship_status = v_rel)
         and (v_src is null or (v_src = 'none' and btrim(coalesce(c.lead_source, '')) = '') or c.lead_source = v_src)
         and (v_roleco is null or (v_roleco = 'none' and btrim(coalesce(c.role_in_company, '')) = '') or c.role_in_company = v_roleco)
         and (ctype is null or (ctype = 'none' and btrim(coalesce(c.contact_type, '')) = '') or c.contact_type = ctype)
         and (v_state is null or (v_state = 'none' and btrim(coalesce(c.crm_state, '')) = '') or c.crm_state = v_state)
         and (v_county is null or (v_county = 'none' and btrim(coalesce(c.crm_county, '')) = '') or lower(c.crm_county) = lower(v_county))
         and (v_tag is null or lower(v_tag) = any (c.tags))
         and (v_custom = '{}'::jsonb or not exists (
               select 1 from jsonb_each_text(v_custom) e
                where case when e.value = 'none' then nullif(btrim(coalesce(c.custom->>e.key, '')), '') is not null
                           else coalesce(c.custom->>e.key, '') is distinct from e.value end))
         and (v_words is null or not exists (
               select 1 from unnest(v_words) w
                where lower(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '') || ' ' || coalesce(c.email, '') || ' ' || coalesce(c.company, '') || ' ' || coalesce(a.name, '') || ' ' || coalesce(c.phone, '') || ' ' || coalesce(c.mobile, '') || ' ' || coalesce(c.crm_county, '') || ' ' || coalesce(c.crm_city, '') || ' ' || coalesce(c.role_in_company, '') || ' ' || coalesce(array_to_string(c.tags, ' '), '') || ' ' || coalesce((select string_agg(e.value, ' ') from jsonb_each_text(c.custom) e where v_cf is not null and e.key = any(v_cf)), ''))
                      not like '%' || replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') || '%' escape '\'))
         and (c_mode = 'none' or (c_mode = 'empty' and c.created_at is null) or (c_mode = 'present' and c.created_at is not null)
              or (c_mode = 'outside' and c.created_at is not null and ((c_lo is not null and c.created_at < c_lo) or (c_hi is not null and c.created_at >= c_hi)))
              or (c_mode = 'range' and (c_lo is null or c.created_at >= c_lo) and (c_hi is null or c.created_at < c_hi)))
         and (m_mode = 'none' or (m_mode = 'empty' and c.modified_at is null) or (m_mode = 'present' and c.modified_at is not null)
              or (m_mode = 'outside' and c.modified_at is not null and ((m_lo is not null and c.modified_at < m_lo) or (m_hi is not null and c.modified_at >= m_hi)))
              or (m_mode = 'range' and (m_lo is null or c.modified_at >= m_lo) and (m_hi is null or c.modified_at < m_hi)))
         and case when jsonb_array_length(v_crit) = 0 then true else private.crm_contact_criteria(
               btrim(c.first_name || ' ' || c.last_name), c.email, c.phone, c.mobile, coalesce(a.name, c.company),
               c.crm_county, c.crm_city, c.crm_state, c.relationship_status, c.lead_source, c.role_in_company, c.contact_type,
               c.crm_owner_id::text, btrim(ow.first_name || ' ' || ow.last_name), c.crm_notes, array_to_string(c.tags, ', '),
               c.created_at, c.modified_at, c.last_contacted_on, null, null, null, c.custom,
               c.first_name, c.last_name, c.title, c.crm_zip, c.sales_volume_last_year, c.deals_closed_last_year, c.agent_split,
               c.crm_archived_at is not null, v_crit, v_logic) end
    )
    select c.n, p.ids into total, ids
      from (select count(*)::bigint as n from base) c
      cross join (
        select coalesce(array_agg(s.id order by s.ord), '{}') as ids
          from (
            select id, row_number() over () as ord
              from (
                select id from base
                 order by
                   case when v_sort = 'createdAt' and v_dir = 'asc' then created_at end asc nulls last,
                   case when v_sort = 'createdAt' and v_dir = 'desc' then created_at end desc nulls last,
                   case when v_sort = 'modifiedAt' and v_dir = 'asc' then modified_at end asc nulls last,
                   case when v_sort = 'modifiedAt' and v_dir = 'desc' then modified_at end desc nulls last,
                   case when v_sort = 'lastContactedOn' and v_dir = 'asc' then last_contacted_on end asc nulls last,
                   case when v_sort = 'lastContactedOn' and v_dir = 'desc' then last_contacted_on end desc nulls last,
                   case when v_sort = 'companyName' and v_dir = 'desc' then company end desc nulls last,
                   case when v_sort = 'companyName' and v_dir = 'asc' then company end asc nulls last,
                   case when v_sort = 'relationshipStatus' and v_dir = 'desc' then st end desc nulls last,
                   case when v_sort = 'relationshipStatus' and v_dir = 'asc' then st end asc nulls last,
                   case when v_sort = 'county' and v_dir = 'desc' then county_key end desc nulls last,
                   case when v_sort = 'county' and v_dir = 'asc' then county_key end asc nulls last,
                   case when v_sort = 'ownerName' and v_dir = 'desc' then owner_key end desc nulls last,
                   case when v_sort = 'ownerName' and v_dir = 'asc' then owner_key end asc nulls last,
                   case when v_sort = 'email' and v_dir = 'desc' then email_key end desc nulls last,
                   case when v_sort = 'email' and v_dir = 'asc' then email_key end asc nulls last,
                   case when v_sort = 'name' and v_dir = 'desc' then nm end desc nulls last,
                   case when v_sort = 'name' and v_dir = 'asc' then nm end asc nulls last,
                   case when v_sort in ('roleInCompany', 'mobile', 'leadSource', 'phone', 'city', 'state', 'title', 'zip', 'tags') and v_dir = 'asc' then extra_key end asc nulls last,
                   case when v_sort in ('roleInCompany', 'mobile', 'leadSource', 'phone', 'city', 'state', 'title', 'zip', 'tags') and v_dir = 'desc' then extra_key end desc nulls last,
                   case when v_sort like 'cf_%' and v_dir = 'asc' then extra_key end asc nulls last,
                   case when v_sort like 'cf_%' and v_dir = 'desc' then extra_key end desc nulls last,
                   id
                 limit lim offset off
              ) limited
          ) s
      ) p;
  else
    with base as materialized (
      select c.id,
             lower(btrim(c.first_name || ' ' || c.last_name)) as nm,
             nullif(lower(btrim(coalesce(a.name, c.company, ''))), '') as company,
             nullif(lower(btrim(coalesce(c.relationship_status, ''))), '') as st,
             nullif(lower(btrim(coalesce(c.crm_county, ''))), '') as county_key,
             nullif(lower(btrim(coalesce(ow.first_name || ' ' || ow.last_name, ''))), '') as owner_key,
             nullif(lower(btrim(coalesce(c.email, ''))), '') as email_key,
             nullif(lower(btrim(coalesce(c.role_in_company, ''))), '') as role_key,
             nullif(lower(btrim(coalesce(c.mobile, ''))), '') as mobile_key,
             nullif(lower(btrim(coalesce(c.lead_source, ''))), '') as source_key,
             nullif(lower(btrim(coalesce(c.phone, ''))), '') as phone_key,
             nullif(lower(btrim(coalesce(c.crm_city, ''))), '') as city_key,
             nullif(lower(btrim(coalesce(c.crm_state, ''))), '') as state_key,
             nullif(lower(btrim(coalesce(c.title, ''))), '') as title_key,
             nullif(lower(btrim(coalesce(c.crm_zip, ''))), '') as zip_key,
             nullif(lower(btrim(coalesce(array_to_string(c.tags, ','), ''))), '') as tags_key,
             case when v_sort like 'cf_%' then nullif(lower(btrim(coalesce(c.custom->>case when substr(v_sort, 4) ~ '^[0-9a-fA-F]{8}_[0-9a-fA-F]{4}_[0-9a-fA-F]{4}_[0-9a-fA-F]{4}_[0-9a-fA-F]{12}$' then replace(substr(v_sort, 4), '_', '-') else substr(v_sort, 4) end, ''))), '') else null end as cf_key,
             c.created_at, c.modified_at, c.last_contacted_on,
             ov.orders, ov.volume, lastact.last_at
        from public.contacts c
        left join public.crm_accounts a on a.id = c.account_id
        left join public.profiles ow on ow.id = c.crm_owner_id
        left join lateral (
          select count(*)::numeric as orders,
                 coalesce(sum(u.purchase_price) filter (where u.status is distinct from 'Cancelled'), 0)::numeric as volume
            from (
              select distinct dp.deal_id, d.purchase_price, d.status
                from public.deal_participants dp
                left join public.deals d on d.id = dp.deal_id
               where dp.contact_id = c.id
            ) u
        ) ov on true
        left join lateral (
          select max(coalesce(act.occurred_on, act.created_at)) as last_at
            from public.crm_activities act
           where act.entity = 'contact' and act.entity_id = c.id
        ) lastact on true
       where not exists (
               select 1 from public.profiles p
                where p.id = c.profile_id and p.role <> 'Outside user' and p.status <> 'removed')
         and (v_arch = 'all' or (v_arch = 'only' and c.crm_archived_at is not null) or (v_arch = '' and c.crm_archived_at is null))
         and (v_owner is null or (v_owner = 'none' and c.crm_owner_id is null) or c.crm_owner_id::text = v_owner)
         and (v_rel is null or (v_rel = 'none' and btrim(coalesce(c.relationship_status, '')) = '') or c.relationship_status = v_rel)
         and (v_src is null or (v_src = 'none' and btrim(coalesce(c.lead_source, '')) = '') or c.lead_source = v_src)
         and (v_roleco is null or (v_roleco = 'none' and btrim(coalesce(c.role_in_company, '')) = '') or c.role_in_company = v_roleco)
         and (ctype is null or (ctype = 'none' and btrim(coalesce(c.contact_type, '')) = '') or c.contact_type = ctype)
         and (v_state is null or (v_state = 'none' and btrim(coalesce(c.crm_state, '')) = '') or c.crm_state = v_state)
         and (v_county is null or (v_county = 'none' and btrim(coalesce(c.crm_county, '')) = '') or lower(c.crm_county) = lower(v_county))
         and (v_tag is null or lower(v_tag) = any (c.tags))
         and (v_custom = '{}'::jsonb or not exists (
               select 1 from jsonb_each_text(v_custom) e
                where case when e.value = 'none' then nullif(btrim(coalesce(c.custom->>e.key, '')), '') is not null
                           else coalesce(c.custom->>e.key, '') is distinct from e.value end))
         and (v_words is null or not exists (
               select 1 from unnest(v_words) w
                where lower(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '') || ' ' || coalesce(c.email, '') || ' ' || coalesce(c.company, '') || ' ' || coalesce(a.name, '') || ' ' || coalesce(c.phone, '') || ' ' || coalesce(c.mobile, '') || ' ' || coalesce(c.crm_county, '') || ' ' || coalesce(c.crm_city, '') || ' ' || coalesce(c.role_in_company, '') || ' ' || coalesce(array_to_string(c.tags, ' '), '') || ' ' || coalesce((select string_agg(e.value, ' ') from jsonb_each_text(c.custom) e where v_cf is not null and e.key = any(v_cf)), ''))
                      not like '%' || replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') || '%' escape '\'))
         and (c_mode = 'none' or (c_mode = 'empty' and c.created_at is null) or (c_mode = 'present' and c.created_at is not null)
              or (c_mode = 'outside' and c.created_at is not null and ((c_lo is not null and c.created_at < c_lo) or (c_hi is not null and c.created_at >= c_hi)))
              or (c_mode = 'range' and (c_lo is null or c.created_at >= c_lo) and (c_hi is null or c.created_at < c_hi)))
         and (m_mode = 'none' or (m_mode = 'empty' and c.modified_at is null) or (m_mode = 'present' and c.modified_at is not null)
              or (m_mode = 'outside' and c.modified_at is not null and ((m_lo is not null and c.modified_at < m_lo) or (m_hi is not null and c.modified_at >= m_hi)))
              or (m_mode = 'range' and (m_lo is null or c.modified_at >= m_lo) and (m_hi is null or c.modified_at < m_hi)))
         and (a_mode = 'none' or (a_mode = 'empty' and lastact.last_at is null) or (a_mode = 'present' and lastact.last_at is not null)
              or (a_mode = 'outside' and lastact.last_at is not null and ((a_lo is not null and lastact.last_at < a_lo) or (a_hi is not null and lastact.last_at >= a_hi)))
              or (a_mode = 'range' and lastact.last_at is not null and (a_lo is null or lastact.last_at >= a_lo) and (a_hi is null or lastact.last_at < a_hi)))
         and case when jsonb_array_length(v_crit) = 0 then true else private.crm_contact_criteria(
               btrim(c.first_name || ' ' || c.last_name), c.email, c.phone, c.mobile, coalesce(a.name, c.company),
               c.crm_county, c.crm_city, c.crm_state, c.relationship_status, c.lead_source, c.role_in_company, c.contact_type,
               c.crm_owner_id::text, btrim(ow.first_name || ' ' || ow.last_name), c.crm_notes, array_to_string(c.tags, ', '),
               c.created_at, c.modified_at, c.last_contacted_on, ov.orders, ov.volume, lastact.last_at, c.custom,
               c.first_name, c.last_name, c.title, c.crm_zip, c.sales_volume_last_year, c.deals_closed_last_year, c.agent_split,
               c.crm_archived_at is not null, v_crit, v_logic) end
    )
    select c.n, p.ids into total, ids
      from (select count(*)::bigint as n from base) c
      cross join (
        select coalesce(array_agg(s.id order by s.ord), '{}') as ids
          from (
            select id, row_number() over (
              order by
                case when v_sort = 'orders' and v_dir = 'asc' then orders end asc nulls last,
                case when v_sort = 'orders' and v_dir = 'desc' then orders end desc nulls last,
                case when v_sort = 'volume' and v_dir = 'asc' then volume end asc nulls last,
                case when v_sort = 'volume' and v_dir = 'desc' then volume end desc nulls last,
                case when v_sort = 'lastActivityAt' and v_dir = 'asc' then last_at end asc nulls last,
                case when v_sort = 'lastActivityAt' and v_dir = 'desc' then last_at end desc nulls last,
                case when v_sort = 'name' and v_dir = 'desc' then nm end desc nulls last,
                case when v_sort = 'name' and v_dir = 'asc' then nm end asc nulls last,
                case when v_sort = 'companyName' and v_dir = 'desc' then company end desc nulls last,
                case when v_sort = 'companyName' and v_dir = 'asc' then company end asc nulls last,
                case when v_sort = 'relationshipStatus' and v_dir = 'desc' then st end desc nulls last,
                case when v_sort = 'relationshipStatus' and v_dir = 'asc' then st end asc nulls last,
                case when v_sort = 'county' and v_dir = 'desc' then county_key end desc nulls last,
                case when v_sort = 'county' and v_dir = 'asc' then county_key end asc nulls last,
                case when v_sort = 'ownerName' and v_dir = 'desc' then owner_key end desc nulls last,
                case when v_sort = 'ownerName' and v_dir = 'asc' then owner_key end asc nulls last,
                case when v_sort = 'email' and v_dir = 'desc' then email_key end desc nulls last,
                case when v_sort = 'email' and v_dir = 'asc' then email_key end asc nulls last,
                case when v_sort = 'createdAt' and v_dir = 'asc' then created_at end asc nulls last,
                case when v_sort = 'createdAt' and v_dir = 'desc' then created_at end desc nulls last,
                case when v_sort = 'modifiedAt' and v_dir = 'asc' then modified_at end asc nulls last,
                case when v_sort = 'modifiedAt' and v_dir = 'desc' then modified_at end desc nulls last,
                case when v_sort = 'lastContactedOn' and v_dir = 'asc' then last_contacted_on end asc nulls last,
                case when v_sort = 'lastContactedOn' and v_dir = 'desc' then last_contacted_on end desc nulls last,
                case when v_sort = 'roleInCompany' and v_dir = 'asc' then role_key end asc nulls last,
                case when v_sort = 'roleInCompany' and v_dir = 'desc' then role_key end desc nulls last,
                case when v_sort = 'mobile' and v_dir = 'asc' then mobile_key end asc nulls last,
                case when v_sort = 'mobile' and v_dir = 'desc' then mobile_key end desc nulls last,
                case when v_sort = 'leadSource' and v_dir = 'asc' then source_key end asc nulls last,
                case when v_sort = 'leadSource' and v_dir = 'desc' then source_key end desc nulls last,
                case when v_sort = 'phone' and v_dir = 'asc' then phone_key end asc nulls last,
                case when v_sort = 'phone' and v_dir = 'desc' then phone_key end desc nulls last,
                case when v_sort = 'city' and v_dir = 'asc' then city_key end asc nulls last,
                case when v_sort = 'city' and v_dir = 'desc' then city_key end desc nulls last,
                case when v_sort = 'state' and v_dir = 'asc' then state_key end asc nulls last,
                case when v_sort = 'state' and v_dir = 'desc' then state_key end desc nulls last,
                case when v_sort = 'title' and v_dir = 'asc' then title_key end asc nulls last,
                case when v_sort = 'title' and v_dir = 'desc' then title_key end desc nulls last,
                case when v_sort = 'zip' and v_dir = 'asc' then zip_key end asc nulls last,
                case when v_sort = 'zip' and v_dir = 'desc' then zip_key end desc nulls last,
                case when v_sort = 'tags' and v_dir = 'asc' then tags_key end asc nulls last,
                case when v_sort = 'tags' and v_dir = 'desc' then tags_key end desc nulls last,
                case when v_sort like 'cf_%' and v_dir = 'asc' then cf_key end asc nulls last,
                case when v_sort like 'cf_%' and v_dir = 'desc' then cf_key end desc nulls last,
                id
            ) as ord
            from base
          ) s
         where s.ord > off and s.ord <= off + lim
      ) p;
  end if;

  if coalesce(f->>'idsOnly', '') = 'true' then
    return jsonb_build_object(
      'total', coalesce(total, 0), 'limit', lim, 'offset', off,
      'rows', coalesce((select jsonb_agg(jsonb_build_object('id', u.id) order by u.ord) from unnest(ids) with ordinality u(id, ord)), '[]'::jsonb));
  end if;
  return jsonb_build_object(
    'total', coalesce(total, 0),
    'limit', lim,
    'offset', off,
    'rows', coalesce((
      select jsonb_agg(r.j order by u.ord)
        from unnest(ids) with ordinality u(id, ord)
        join private.crm_contact_rows(ids) r on r.id = u.id
    ), '[]'::jsonb));
end
$fn$;

create or replace function public.crm_contact_page(p_limit integer, p_offset integer, p_filter jsonb)
returns jsonb
language plpgsql
stable
set search_path to 'pg_catalog', 'public', 'extensions'
as $wrap$
begin
  return private.rpc_crm_contact_page(p_limit, p_offset, p_filter);
end
$wrap$;

create or replace function public.crm_contact_facets()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
set jit = off
as $fac$
begin
  perform private.crm_need();
  return jsonb_build_object(
    'counties', coalesce((
      select jsonb_agg(x order by x) from (
        select distinct btrim(c.crm_county) as x
          from public.contacts c
         where btrim(coalesce(c.crm_county, '')) <> ''
           and c.crm_archived_at is null
           and not exists (select 1 from public.profiles p where p.id = c.profile_id and p.role <> 'Outside user' and p.status <> 'removed')
      ) s), '[]'::jsonb),
    'states', coalesce((
      select jsonb_agg(x order by x) from (
        select distinct c.crm_state as x
          from public.contacts c
         where btrim(coalesce(c.crm_state, '')) <> ''
           and c.crm_archived_at is null
           and not exists (select 1 from public.profiles p where p.id = c.profile_id and p.role <> 'Outside user' and p.status <> 'removed')
      ) s), '[]'::jsonb));
end
$fac$;

create or replace function private.crm_deal_criteria(
  p_name text, p_file text, p_status text, p_county text, p_city text, p_client text,
  p_amount numeric, p_loan numeric, p_close date, p_open date, p_created timestamptz,
  p_stage text, p_txn text, p_address text, p_contact text, p_owner text, p_owner_name text,
  p_sales text, p_state text, p_source text, p_activity timestamptz,
  p_criteria jsonb, p_logic text)
returns boolean
language plpgsql stable
set search_path to 'pg_catalog', 'public'
as $crit$
declare
  item jsonb; n int := 0; hits int := 0; field text; op text; have text; want text; want2 text; ok boolean;
  day date; day_a date; day_b date; num_a numeric; num_b numeric; num_have numeric;
  span_lo date; span_hi date; span2_lo date; span2_hi date;
  today date := (now() at time zone 'America/New_York')::date;
begin
  if p_criteria is null or jsonb_typeof(p_criteria) <> 'array' or jsonb_array_length(p_criteria) = 0 then return true; end if;
  for item in select value from jsonb_array_elements(p_criteria) loop
    n := n + 1; if n > 20 then exit; end if;
    field := coalesce(item->>'field', ''); op := coalesce(item->>'op', '');
    want := btrim(coalesce(item->>'value', '')); want2 := btrim(coalesce(item->>'value2', ''));
    -- Stage words match the list: Open and Active are Opened, Cancelled is Canceled.
    if field = 'stage' then
      want := (select string_agg(case lower(btrim(x))
        when 'open' then 'Opened' when 'active' then 'Opened' when 'opened' then 'Opened'
        when 'cancelled' then 'Canceled' when 'canceled' then 'Canceled'
        when 'closed' then 'Closed' when 'on hold' then 'On Hold'
        else btrim(x) end, '|' order by ord)
        from unnest(string_to_array(want, '|')) with ordinality u(x, ord));
    end if;
    if field in ('closingDate', 'openDate', 'createdAt', 'lastActivityAt') then
      day := case field when 'closingDate' then p_close when 'openDate' then p_open
        when 'createdAt' then (p_created at time zone 'America/New_York')::date
        else (p_activity at time zone 'America/New_York')::date end;
      select s.lo, s.hi into span_lo, span_hi from private.crm_preset_span(want, today) s;
      if span_lo is null then begin span_lo := nullif(left(want, 10), '')::date; exception when others then span_lo := null; end; span_hi := span_lo; end if;
      select s.lo, s.hi into span2_lo, span2_hi from private.crm_preset_span(want2, today) s;
      if span2_lo is null then begin span2_lo := nullif(left(want2, 10), '')::date; exception when others then span2_lo := null; end; span2_hi := span2_lo; end if;
      if span2_lo is null then span2_lo := span_lo; span2_hi := span_hi; end if;
      day_a := least(span_lo, span2_lo); day_b := greatest(span_hi, span2_hi);
      ok := case
        when op = 'empty' then day is null when op = 'not_empty' then day is not null
        when day is null then op in ('isnt', 'not_between')
        when op = 'is' then span_lo is not null and day between span_lo and span_hi
        when op = 'isnt' then span_lo is null or day < span_lo or day > span_hi
        when op = 'before' then span_lo is not null and day < span_lo
        when op = 'after' then span_hi is not null and day > span_hi
        when op = 'between' then day_a is not null and day_b is not null and day between day_a and day_b
        when op = 'not_between' then day_a is null or day_b is null or day < day_a or day > day_b
        else false end;
    elsif field in ('amount', 'loanAmount') then
      num_have := case when field = 'loanAmount' then p_loan else p_amount end;
      begin num_a := nullif(want, '')::numeric; num_b := nullif(want2, '')::numeric; exception when others then num_a := null; num_b := null; end;
      ok := case
        when op in ('eq', 'is') then num_a is not null and num_have = num_a
        when op in ('neq', 'isnt') then num_a is null or num_have is distinct from num_a
        when op = 'lt' then num_a is not null and num_have < num_a
        when op = 'lte' then num_a is not null and num_have <= num_a
        when op = 'gt' then num_a is not null and num_have > num_a
        when op = 'gte' then num_a is not null and num_have >= num_a
        when op = 'between' then num_a is not null and num_b is not null and num_have between least(num_a, num_b) and greatest(num_a, num_b)
        when op = 'not_between' then num_a is not null and num_b is not null and (num_have is null or num_have < least(num_a, num_b) or num_have > greatest(num_a, num_b))
        when op = 'empty' then num_have is null when op = 'not_empty' then num_have is not null
        else false end;
    else
      have := case field
        when 'name' then p_name when 'propertyAddress' then p_address when 'fileNumber' then p_file
        when 'status' then p_status when 'stage' then p_stage
        when 'county' then p_county when 'city' then p_city when 'state' then p_state
        when 'clientName' then p_client when 'contactName' then p_contact
        when 'transactionType' then p_txn when 'ownerId' then p_owner when 'ownerName' then p_owner_name
        when 'salesReps' then p_sales when 'source' then p_source when 'sourceText' then p_source
        else null end;
      ok := case
        when have is null and field not in ('name', 'propertyAddress', 'fileNumber', 'status', 'stage', 'county', 'city', 'state', 'clientName', 'contactName', 'transactionType', 'ownerId', 'ownerName', 'salesReps', 'source', 'sourceText') then false
        when op = 'empty' then coalesce(have, '') = ''
        when op = 'not_empty' then coalesce(have, '') <> ''
        when op in ('is', 'eq') and position('|' in want) > 0 then lower(coalesce(have, '')) = any (select lower(btrim(x)) from unnest(string_to_array(want, '|')) x where btrim(x) <> '')
        when op in ('isnt', 'neq') and position('|' in want) > 0 then lower(coalesce(have, '')) <> all (select lower(btrim(x)) from unnest(string_to_array(want, '|')) x where btrim(x) <> '')
        when op in ('is', 'eq') then lower(coalesce(have, '')) = lower(want)
        when op in ('isnt', 'neq') then lower(coalesce(have, '')) <> lower(want)
        when op = 'contains' then position(lower(want) in lower(coalesce(have, ''))) > 0
        when op = 'not_contains' then position(lower(want) in lower(coalesce(have, ''))) = 0
        when op = 'starts' then lower(coalesce(have, '')) like lower(replace(replace(replace(want, '\', '\\'), '%', '\%'), '_', '\_')) || '%' escape '\'
        when op = 'ends' then lower(coalesce(have, '')) like '%' || lower(replace(replace(replace(want, '\', '\\'), '%', '\%'), '_', '\_')) escape '\'
        else false end;
    end if;
    if ok then hits := hits + 1; end if;
  end loop;
  if n = 0 then return true; end if;
  if lower(coalesce(p_logic, 'and')) = 'or' then return hits > 0; end if;
  return hits = n;
end
$crit$;
revoke all on function private.crm_deal_criteria(text, text, text, text, text, text, numeric, numeric, date, date, timestamptz, text, text, text, text, text, text, text, text, text, timestamptz, jsonb, text) from public, anon, authenticated;

create or replace function public.crm_deal_page(p_filter jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
set jit = off
set work_mem to '32MB'
as $fn$
declare
  f jsonb := coalesce(p_filter, '{}'::jsonb);
  st text := nullif(btrim(coalesce(f->>'status', '')), '');
  ow text := nullif(btrim(coalesce(f->>'ownerId', '')), '');
  src text := nullif(btrim(coalesce(f->>'source', '')), '');
  p_client uuid := null;
  lim integer := least(greatest(coalesce((f->>'limit')::int, 100), 1), case when coalesce(f->>'idsOnly', '') = 'true' then 5000 else 500 end);
  off integer := greatest(coalesce((f->>'offset')::int, 0), 0);
  sort text := coalesce(nullif(f->>'sort', ''), 'closingDate');
  dir text := case when lower(coalesce(f->>'dir', 'desc')) = 'asc' then 'asc' else 'desc' end;
  v_logic text := case when lower(coalesce(f->>'logic', 'and')) = 'or' then 'or' else 'and' end;
  v_crit jsonb := case when jsonb_typeof(f->'criteria') = 'array' then f->'criteria' else '[]'::jsonb end;
  v_words text[];
  v_uid uuid; v_auth text; v_role text; v_admin boolean; v_crm boolean; v_can boolean; v_scope boolean; v_demo boolean; v_contact uuid;
  c_mode text := 'none'; c_lo timestamptz; c_hi timestamptz;
  o_mode text := 'none'; o_lo date; o_hi date;
  k_mode text := 'none'; k_lo date; k_hi date;
  a_mode text := 'none'; a_lo timestamptz; a_hi timestamptz;
  total bigint; ids uuid[]; v_out jsonb;
begin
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
  if nullif(f->>'clientId', '') is not null then
    if f->>'clientId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Unknown client.' using errcode = '22023'; end if;
    p_client := (f->>'clientId')::uuid;
  end if;
  if off > 200000 then raise exception 'That page is too far down the list. Narrow the filters first.' using errcode = '22023'; end if;
  if sort not in ('amount', 'loanAmount', 'closingDate', 'openDate', 'createdAt', 'fileNumber', 'status', 'county', 'name', 'city', 'state', 'transactionType', 'stage') then
    raise exception 'That column cannot be sorted from this list.' using errcode = '22023';
  end if;
  v_words := array(select w from unnest(regexp_split_to_array(lower(btrim(coalesce(f->>'q', ''))), '\s+')) w where w <> '');
  if cardinality(v_words) = 0 then v_words := null; end if;
  if f->'dates' is not null and jsonb_typeof(f->'dates') = 'array' and jsonb_array_length(f->'dates') > 0 then
    select b.mode, b.lo, b.hi into c_mode, c_lo, c_hi from public.crm_date_bounds(coalesce((select s from jsonb_array_elements(f->'dates') s where s->>'field' = 'createdAt' limit 1), '{}'::jsonb)) b;
    select b.mode, b.lo_date, b.hi_date into o_mode, o_lo, o_hi from public.crm_date_bounds(coalesce((select s from jsonb_array_elements(f->'dates') s where s->>'field' = 'openDate' limit 1), '{}'::jsonb)) b;
    select b.mode, b.lo_date, b.hi_date into k_mode, k_lo, k_hi from public.crm_date_bounds(coalesce((select s from jsonb_array_elements(f->'dates') s where s->>'field' = 'closingDate' limit 1), '{}'::jsonb)) b;
    select b.mode, b.lo, b.hi into a_mode, a_lo, a_hi from public.crm_date_bounds(coalesce((select s from jsonb_array_elements(f->'dates') s where s->>'field' = 'lastActivityAt' limit 1), '{}'::jsonb)) b;
  end if;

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

       -- The same words the list searches, in the same order as dealHay, after the order fields are filled in.
       -- The raw source code is not one of those words. % and _ are typed characters, not wildcards.
       and case when v_words is null then true else (
             select bool_and(hay ilike '%' || w || '%' escape '\')
               from (
                 select lower(concat_ws(' ',
                   btrim(g.street || ', ' || g.city || ', ' || g.state || ' ' || g.zip),
                   nullif(g.file_number, ''),
                   g.street || ', ' || g.city || ', ' || g.state || ' ' || g.zip,
                   (select string_agg(distinct btrim(c.first_name || ' ' || c.last_name), ', ')
                      from public.deal_participants dp join public.contacts c on c.id = dp.contact_id
                     where dp.deal_id = g.id and dp.role in ('Client-Buyer', 'Client-Seller')),
                   (select string_agg(distinct btrim(c.first_name || ' ' || c.last_name), ', ')
                      from public.deal_participants dp join public.contacts c on c.id = dp.contact_id
                     where dp.deal_id = g.id and dp.role in ('Buyer Agent', 'Listing Agent')),
                   (select case when pr.id is null then null else btrim(pr.first_name || ' ' || pr.last_name) || case when pr.status = 'removed' then ' (removed)' else '' end end
                      from public.deal_sales_people s left join public.profiles pr on pr.id = s.sales_id
                     where s.deal_id = g.id order by s.added_at, s.sales_id limit 1),
                   (select string_agg(case when pr.id is null then null else btrim(pr.first_name || ' ' || pr.last_name) || case when pr.status = 'removed' then ' (removed)' else '' end end, ', ' order by s.added_at, s.sales_id)
                      from public.deal_sales_people s left join public.profiles pr on pr.id = s.sales_id
                     where s.deal_id = g.id),
                   (select case when coalesce(b.source, '') = '' then '' else
                      case split_part(btrim(b.source), ':', 1)
                        when 'buyer' then 'Buyer' when 'seller' then 'Seller' when 'buyer_agent' then 'Buyer''s agent'
                        when 'listing_agent' then 'Listing agent' when 'lender' then 'Lender' when 'homeowner' then 'Homeowner'
                        else coalesce(opt.label, btrim(b.source)) end
                      || case when split_part(btrim(b.source), ':', 1) in ('buyer', 'seller', 'buyer_agent', 'listing_agent', 'lender')
                               and split_part(btrim(b.source), ':', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                              then coalesce(' — ' || nullif(btrim(sc.first_name || ' ' || sc.last_name), ''), '') else '' end
                    end
                      from public.deal_business_sources b
                      left join public.contacts sc on sc.id = case when split_part(btrim(coalesce(b.source, '')), ':', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then split_part(btrim(b.source), ':', 2)::uuid end
                      left join public.crm_picklist_options opt on opt.list_key = 'leadSource' and opt.value = btrim(b.source)
                     where b.deal_id = g.id),
                   nullif(g.state, ''),
                   coalesce(nullif(btrim(g.lender_name), ''), (
                     select nullif(btrim(c.company), '')
                       from public.deal_participants p join public.contacts c on c.id = p.contact_id and c.is_demo = v_demo
                      where p.deal_id = g.id and p.role = 'Lender'
                      order by case when c.lender_role = 'loan_officer' then 1 else 0 end, p.created_at, p.id limit 1)),
                   coalesce((
                     select nullif(btrim(c.first_name || ' ' || c.last_name), '')
                       from public.deal_participants p join public.contacts c on c.id = p.contact_id and c.is_demo = v_demo
                      where p.deal_id = g.id and p.role = 'Lender' and c.lender_role = 'loan_officer'
                      order by p.created_at, p.id limit 1),
                     case when lower(btrim(g.lender_contact)) = lower(btrim(coalesce(nullif(btrim(g.lender_name), ''), (
                            select nullif(btrim(c.company), '') from public.deal_participants p join public.contacts c on c.id = p.contact_id and c.is_demo = v_demo
                             where p.deal_id = g.id and p.role = 'Lender'
                             order by case when c.lender_role = 'loan_officer' then 1 else 0 end, p.created_at, p.id limit 1), '')))
                            or lower(btrim(g.lender_contact)) = lower(btrim(g.lender_name))
                          then '' else nullif(btrim(g.lender_contact), '') end),
                   (select btrim(c.first_name || ' ' || c.last_name)
                      from public.deal_participants p join public.contacts c on c.id = p.contact_id and c.is_demo = v_demo
                     where p.deal_id = g.id and p.role = 'Buyer Agent TC' order by p.created_at, p.id limit 1),
                   (select btrim(c.first_name || ' ' || c.last_name)
                      from public.deal_participants p join public.contacts c on c.id = p.contact_id and c.is_demo = v_demo
                     where p.deal_id = g.id and p.role = 'Listing Agent TC' order by p.created_at, p.id limit 1),
                   case when g.processor_id is not null then (
                          select btrim(pr.first_name || ' ' || pr.last_name) || case when pr.status = 'removed' then ' (removed)' else '' end
                            from public.profiles pr where pr.id = g.processor_id)
                        else (
                          select btrim(c.first_name || ' ' || c.last_name)
                            from public.deal_participants p join public.contacts c on c.id = p.contact_id and c.is_demo = v_demo
                           where p.deal_id = g.id and p.role = 'Processor' order by p.created_at, p.id limit 1)
                   end)) as hay,
                        replace(replace(replace(x, '\', '\\'), '%', '\%'), '_', '\_') as w
                   from unnest(v_words) x) s) end
       and case when c_mode = 'none' then true
                when c_mode = 'empty' then g.created_at is null
                when c_mode = 'present' then g.created_at is not null
                when c_mode = 'outside' then g.created_at is not null and ((c_lo is not null and g.created_at < c_lo) or (c_hi is not null and g.created_at >= c_hi))
                else (c_lo is null or g.created_at >= c_lo) and (c_hi is null or g.created_at < c_hi) end
       and case when o_mode = 'none' then true
                when o_mode = 'empty' then g.open_date is null
                when o_mode = 'present' then g.open_date is not null
                when o_mode = 'outside' then g.open_date is not null and ((o_lo is not null and g.open_date < o_lo) or (o_hi is not null and g.open_date >= o_hi))
                else (o_lo is null or g.open_date >= o_lo) and (o_hi is null or g.open_date < o_hi) end
       and case when k_mode = 'none' then true
                when k_mode = 'empty' then g.closing_date is null
                when k_mode = 'present' then g.closing_date is not null
                when k_mode = 'outside' then g.closing_date is not null and ((k_lo is not null and g.closing_date < k_lo) or (k_hi is not null and g.closing_date >= k_hi))
                else (k_lo is null or g.closing_date >= k_lo) and (k_hi is null or g.closing_date < k_hi) end
       and case when a_mode = 'none' then true else (
             a_mode = 'empty' and not exists (select 1 from public.crm_activities act where act.entity = 'deal' and act.entity_id = g.id)
             or a_mode = 'present' and exists (select 1 from public.crm_activities act where act.entity = 'deal' and act.entity_id = g.id)
             or a_mode in ('range', 'outside') and exists (
                  select 1 from (select max(coalesce(act.occurred_on, act.created_at)) as last_at from public.crm_activities act where act.entity = 'deal' and act.entity_id = g.id) z
                   where z.last_at is not null and (
                     (a_mode = 'range' and (a_lo is null or z.last_at >= a_lo) and (a_hi is null or z.last_at < a_hi))
                     or (a_mode = 'outside' and ((a_lo is not null and z.last_at < a_lo) or (a_hi is not null and z.last_at >= a_hi)))))) end
       and case when jsonb_array_length(v_crit) = 0 then true else private.crm_deal_criteria(
             btrim(g.street || ', ' || g.city || ', ' || g.state || ' ' || g.zip), g.file_number, g.status, g.county, g.city,
             (select string_agg(distinct btrim(c.first_name || ' ' || c.last_name), ', ')
                from public.deal_participants dp join public.contacts c on c.id = dp.contact_id
               where dp.deal_id = g.id and dp.role in ('Client-Buyer', 'Client-Seller')),
             g.purchase_price, g.loan_amount, g.closing_date, g.open_date, g.created_at,
             case g.status when 'Open' then 'Opened' when 'Active' then 'Opened' when 'Cancelled' then 'Canceled' else g.status end,
             g.transaction_type, g.street || ', ' || g.city || ', ' || g.state || ' ' || g.zip,
             (select string_agg(distinct btrim(c.first_name || ' ' || c.last_name), ', ')
                from public.deal_participants dp join public.contacts c on c.id = dp.contact_id
               where dp.deal_id = g.id and dp.role in ('Buyer Agent', 'Listing Agent')),
             (select s.sales_id::text from public.deal_sales_people s where s.deal_id = g.id order by s.added_at, s.sales_id limit 1),
             (select case when pr.id is null then null else btrim(pr.first_name || ' ' || pr.last_name) || case when pr.status = 'removed' then ' (removed)' else '' end end
                from public.deal_sales_people s left join public.profiles pr on pr.id = s.sales_id where s.deal_id = g.id order by s.added_at, s.sales_id limit 1),
             (select string_agg(case when pr.id is null then null else btrim(pr.first_name || ' ' || pr.last_name) || case when pr.status = 'removed' then ' (removed)' else '' end end, ', ' order by s.added_at, s.sales_id)
                from public.deal_sales_people s left join public.profiles pr on pr.id = s.sales_id where s.deal_id = g.id),
             g.state,
             (select case when coalesce(b.source, '') = '' then '' else
                       case split_part(btrim(b.source), ':', 1)
                         when 'buyer' then 'Buyer' when 'seller' then 'Seller' when 'buyer_agent' then 'Buyer''s agent'
                         when 'listing_agent' then 'Listing agent' when 'lender' then 'Lender' when 'homeowner' then 'Homeowner'
                         else coalesce(opt.label, btrim(b.source)) end
                       || case when split_part(btrim(b.source), ':', 1) in ('buyer', 'seller', 'buyer_agent', 'listing_agent', 'lender')
                                and split_part(btrim(b.source), ':', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                               then coalesce(' — ' || nullif(btrim(sc.first_name || ' ' || sc.last_name), ''), '') else '' end
                     end
                from public.deal_business_sources b
                left join public.contacts sc on sc.id = case when split_part(btrim(coalesce(b.source, '')), ':', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then split_part(btrim(b.source), ':', 2)::uuid end
                left join public.crm_picklist_options opt on opt.list_key = 'leadSource' and opt.value = btrim(b.source)
               where b.deal_id = g.id),
             (select max(coalesce(act.occurred_on, act.created_at)) from public.crm_activities act where act.entity = 'deal' and act.entity_id = g.id),
             v_crit, v_logic) end

  ),
  counted as (select count(*)::bigint as n from vis),
  page as (
    select v.*, row_number() over (
      order by
        case when sort = 'amount' and dir = 'asc' then v.purchase_price end asc nulls last,
        case when sort = 'amount' and dir = 'desc' then v.purchase_price end desc nulls last,
        case when sort = 'loanAmount' and dir = 'asc' then v.loan_amount end asc nulls last,
        case when sort = 'loanAmount' and dir = 'desc' then v.loan_amount end desc nulls last,
        case when sort = 'closingDate' and dir = 'asc' then v.closing_date end asc nulls last,
        case when sort = 'closingDate' and dir = 'desc' then v.closing_date end desc nulls last,
        case when sort = 'openDate' and dir = 'asc' then v.open_date end asc nulls last,
        case when sort = 'openDate' and dir = 'desc' then v.open_date end desc nulls last,
        case when sort = 'createdAt' and dir = 'asc' then v.created_at end asc nulls last,
        case when sort = 'createdAt' and dir = 'desc' then v.created_at end desc nulls last,
        case when sort = 'fileNumber' and dir = 'asc' then v.file_number end asc nulls last,
        case when sort = 'fileNumber' and dir = 'desc' then v.file_number end desc nulls last,
        case when sort = 'status' and dir = 'asc' then v.status end asc nulls last,
        case when sort = 'status' and dir = 'desc' then v.status end desc nulls last,
        case when sort = 'county' and dir = 'asc' then nullif(lower(btrim(v.county)), '') end asc nulls last,
        case when sort = 'county' and dir = 'desc' then nullif(lower(btrim(v.county)), '') end desc nulls last,
        case when sort = 'name' and dir = 'asc' then lower(v.street) end asc nulls last,
        case when sort = 'name' and dir = 'desc' then lower(v.street) end desc nulls last,
        case when sort = 'city' and dir = 'asc' then nullif(lower(btrim(v.city)), '') end asc nulls last,
        case when sort = 'city' and dir = 'desc' then nullif(lower(btrim(v.city)), '') end desc nulls last,
        case when sort = 'state' and dir = 'asc' then lower(v.state) end asc nulls last,
        case when sort = 'state' and dir = 'desc' then lower(v.state) end desc nulls last,
        case when sort = 'transactionType' and dir = 'asc' then lower(v.transaction_type) end asc nulls last,
        case when sort = 'transactionType' and dir = 'desc' then lower(v.transaction_type) end desc nulls last,
        case when sort = 'stage' and dir = 'asc' then case v.status when 'Open' then 'Opened' when 'Active' then 'Opened' when 'Cancelled' then 'Canceled' else v.status end end asc nulls last,
        case when sort = 'stage' and dir = 'desc' then case v.status when 'Open' then 'Opened' when 'Active' then 'Opened' when 'Cancelled' then 'Canceled' else v.status end end desc nulls last,
        v.closing_date desc nulls last, v.file_number, v.id
    ) as ord
    from vis v
  )
  select (select n from counted),
         coalesce((select array_agg(p.id order by p.ord) from page p where p.ord > off and p.ord <= off + lim), '{}')
    into total, ids
  from counted;

  if coalesce(f->>'idsOnly', '') = 'true' then
    return jsonb_build_object(
      'total', coalesce(total, 0), 'limit', lim, 'offset', off,
      'rows', coalesce((select jsonb_agg(jsonb_build_object('id', u.id) order by u.ord) from unnest(ids) with ordinality u(id, ord)), '[]'::jsonb));
  end if;

  with page as (
    select u.id, u.ord from unnest(ids) with ordinality u(id, ord)
  ),
  client_agg as (
    select p.deal_id,
           string_agg(distinct btrim(c.first_name || ' ' || c.last_name), ', ') as client_name,
           jsonb_agg(distinct p.contact_id) as client_ids
      from public.deal_participants p
      join page v on v.id = p.deal_id
      join public.contacts c on c.id = p.contact_id
     where p.role in ('Client-Buyer', 'Client-Seller')
     group by p.deal_id
  ),
  agent_agg as (
    select p.deal_id,
           string_agg(distinct btrim(c.first_name || ' ' || c.last_name), ', ') as contact_name
      from public.deal_participants p
      join page v on v.id = p.deal_id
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
      join page v on v.id = s.deal_id
      left join public.profiles pr on pr.id = s.sales_id
     group by s.deal_id
  ),
  owner_one as (
    select distinct on (s.deal_id)
           s.deal_id, s.sales_id,
           case when pr.id is null then null
                else btrim(pr.first_name || ' ' || pr.last_name)
                     || case when pr.status = 'removed' then ' (removed)' else '' end
           end as owner_name
      from public.deal_sales_people s
      join page v on v.id = s.deal_id
      left join public.profiles pr on pr.id = s.sales_id
     order by s.deal_id, s.added_at, s.sales_id
  )
  select coalesce(jsonb_agg(
           jsonb_build_object(
             'id', g.id,
             'name', btrim(g.street || ', ' || g.city || ', ' || g.state || ' ' || g.zip),
             'fileNumber', g.file_number,
             'propertyAddress', g.street || ', ' || g.city || ', ' || g.state || ' ' || g.zip,
             'amount', g.purchase_price,
             'loanAmount', g.loan_amount,
             'stage', case g.status when 'Open' then 'Opened' when 'Active' then 'Opened' when 'Cancelled' then 'Canceled' else g.status end,
             'status', g.status,
             'closingDate', g.closing_date,
             'openDate', g.open_date,
             'county', coalesce(g.county, ''),
             'city', g.city,
             'transactionType', g.transaction_type,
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
             'createdAt', g.created_at)
           order by pg.ord), '[]'::jsonb)
    into v_out
    from page pg
    join public.deals g on g.id = pg.id
    left join client_agg cl on cl.deal_id = g.id
    left join agent_agg ag on ag.deal_id = g.id
    left join sales_agg sa on sa.deal_id = g.id
    left join owner_one ow1 on ow1.deal_id = g.id
    left join public.deal_business_sources b on b.deal_id = g.id
    left join public.contacts sc
      on sc.id = case
           when split_part(btrim(coalesce(b.source, '')), ':', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           then split_part(btrim(b.source), ':', 2)::uuid
         end
    left join public.crm_picklist_options opt
      on opt.list_key = 'leadSource' and opt.value = btrim(b.source);
  return jsonb_build_object('total', coalesce(total, 0), 'limit', lim, 'offset', off, 'rows', coalesce(v_out, '[]'::jsonb));
end
$fn$;

create or replace function public.crm_deal_client_search(p_q text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
set jit = off
as $fn$
declare
  q text := nullif(btrim(coalesce(p_q, '')), '');
  pat text;
  v_uid uuid; v_role text; v_admin boolean; v_crm boolean; v_can boolean; v_scope boolean; v_demo boolean; v_contact uuid;
  v_out jsonb;
begin
  v_uid := private.effective_uid();
  v_role := private.me_role();
  v_admin := coalesce(private.is_admin(), false);
  v_crm := coalesce(private.crm_user(), false);
  v_can := coalesce(private.role_can('crm'), false);
  v_scope := coalesce(private.crm_deal_scope_all(), false);
  v_demo := private.viewer_is_demo();
  v_contact := private.my_contact_id();
  if not v_crm then raise exception 'The CRM is for CLA staff only.' using errcode = '42501'; end if;
  if not v_can then raise exception 'The CRM is turned off for your role. A Super admin can change this in Admin > Role access.' using errcode = '42501'; end if;
  if not v_scope or q is null then return '[]'::jsonb; end if;
  if q ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    pat := null;
  else
    pat := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.name, s.id), '[]'::jsonb)
    into v_out
    from (
      select c.id, btrim(c.first_name || ' ' || c.last_name) as name
        from public.contacts c
       where (pat is null and c.id = q::uuid
              or pat is not null and btrim(c.first_name || ' ' || c.last_name) ilike pat escape '\')
         and exists (
           select 1 from public.deal_participants dp
             join public.deals g on g.id = dp.deal_id
            where dp.contact_id = c.id
              and dp.role in ('Client-Buyer', 'Client-Seller')
              and g.is_demo = v_demo
              and case
                    when v_admin or v_role in ('Processor', 'Sales Team', 'Transaction Coordinator', 'Preprocessor') then true
                    when v_role = 'Sales Person' then
                      exists (select 1 from public.deal_sales_people s where s.deal_id = g.id and s.sales_id = v_uid)
                      or (v_contact is not null and exists (select 1 from public.deal_participants p where p.deal_id = g.id and p.contact_id = v_contact))
                    else v_contact is not null and exists (select 1 from public.deal_participants p where p.deal_id = g.id and p.contact_id = v_contact)
                  end)
       order by 2, 1
       limit 20
    ) s;
  return v_out;
end
$fn$;

create or replace function public.crm_deal_order_fields(p_ids uuid[])
returns jsonb
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
set jit = off
as $fn$
declare
  v_uid uuid; v_role text; v_admin boolean; v_crm boolean; v_can boolean; v_scope boolean; v_demo boolean; v_contact uuid;
  v_out jsonb;
begin
  v_uid := private.effective_uid();
  v_role := private.me_role();
  v_admin := coalesce(private.is_admin(), false);
  v_crm := coalesce(private.crm_user(), false);
  v_can := coalesce(private.role_can('crm'), false);
  v_scope := coalesce(private.crm_deal_scope_all(), false);
  v_demo := private.viewer_is_demo();
  v_contact := private.my_contact_id();
  if not v_crm then raise exception 'The CRM is for CLA staff only.' using errcode = '42501'; end if;
  if not v_can then raise exception 'The CRM is turned off for your role. A Super admin can change this in Admin > Role access.' using errcode = '42501'; end if;
  if p_ids is null or cardinality(p_ids) = 0 then return '[]'::jsonb; end if;
  if cardinality(p_ids) > 500 then raise exception 'Ask for order fields one page at a time.' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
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
      end)), '[]'::jsonb)
    into v_out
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
   where g.id = any(p_ids)
     and g.is_demo = v_demo
     and case
           when v_admin or v_role in ('Processor', 'Sales Team', 'Transaction Coordinator', 'Preprocessor') then true
           when v_role = 'Sales Person' then
             exists (select 1 from public.deal_sales_people s where s.deal_id = g.id and s.sales_id = v_uid)
             or (v_contact is not null and exists (select 1 from public.deal_participants p where p.deal_id = g.id and p.contact_id = v_contact))
           else v_contact is not null and exists (select 1 from public.deal_participants p where p.deal_id = g.id and p.contact_id = v_contact)
         end
     and (v_scope or (coalesce(v_role = 'Sales Person', false) and exists (
           select 1 from public.deal_sales_people s where s.deal_id = g.id and s.sales_id = v_uid)));
  return v_out;
end
$fn$;

create or replace function public.crm_deal_filters()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
as $fn$
declare everyone boolean;
begin
  if not private.crm_user() then raise exception 'The CRM is for CLA staff only.' using errcode = '42501'; end if;
  if not private.role_can('crm') then raise exception 'The CRM is turned off for your role. A Super admin can change this in Admin > Role access.' using errcode = '42501'; end if;
  everyone := private.crm_deal_scope_all();
  return jsonb_build_object('scope', case when everyone then 'all' else 'own' end, 'role', private.me_role(),
    'me', jsonb_build_object('id', auth.uid(), 'name', private.crm_name(auth.uid())),
    'owners', case when everyone then coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', btrim(p.first_name || ' ' || p.last_name), 'role', p.role) order by p.first_name, p.last_name)
      from public.profiles p where p.status = 'active' and (p.can_own_crm or p.role = 'Sales Person')), '[]') else '[]' end,
    'clients', '[]'::jsonb,
    'sources', coalesce((select jsonb_agg(x order by x->>'position', x->>'value') from (
      select jsonb_build_object('value', v, 'label', l, 'position', p) as x from (values
        ('buyer', 'Buyer', '1'), ('seller', 'Seller', '2'), ('buyer_agent', 'Buyer''s agent', '3'), ('listing_agent', 'Listing agent', '4'), ('lender', 'Lender', '5'), ('homeowner', 'Homeowner', '6')) r(v, l, p)
      union all
      select jsonb_build_object('value', o.value, 'label', o.label || case when o.retired then ' (retired)' else '' end, 'position', (100 + o.position)::text)
      from public.crm_picklist_options o where o.list_key = 'leadSource' and (not o.retired or exists (select 1 from public.deal_business_sources b where b.source = o.value and private.crm_deal_visible(b.deal_id)))
    ) s), '[]'),
    'statuses', '["Open", "Closed", "On Hold", "Cancelled", "All"]'::jsonb);
end
$fn$;

revoke all on function private.rpc_crm_contact_page(integer, integer, jsonb) from public, anon;
revoke all on function public.crm_contact_page(integer, integer, jsonb) from public, anon;
revoke all on function public.crm_contact_facets() from public, anon;
revoke all on function public.crm_deal_page(jsonb) from public, anon;
revoke all on function public.crm_deal_client_search(text) from public, anon;
revoke all on function public.crm_deal_order_fields(uuid[]) from public, anon;
grant execute on function private.rpc_crm_contact_page(integer, integer, jsonb) to postgres, authenticated;
grant execute on function public.crm_contact_page(integer, integer, jsonb) to postgres, authenticated;
grant execute on function public.crm_contact_facets() to postgres, authenticated;
grant execute on function public.crm_deal_page(jsonb) to postgres, authenticated;
grant execute on function public.crm_deal_client_search(text) to postgres, authenticated;
grant execute on function public.crm_deal_order_fields(uuid[]) to postgres, authenticated;
do $svc$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.crm_contact_page(integer, integer, jsonb) to service_role;
    grant execute on function public.crm_contact_facets() to service_role;
    grant execute on function public.crm_deal_page(jsonb) to service_role;
    grant execute on function public.crm_deal_client_search(text) to service_role;
    grant execute on function public.crm_deal_order_fields(uuid[]) to service_role;
  end if;
end $svc$;

do $readback$
declare
  src text;
  n int;
  definer boolean;
  vol "char";
begin
  if md5(pg_get_functiondef('public.crm_deals(text,text,uuid,text)'::regprocedure)) is distinct from 'e293d4467041a23575fe23c48cf1d05e' then
    raise exception 'readback: crm_deals was rewritten';
  end if;
  if md5(pg_get_functiondef('public.crm_deal_order_fields()'::regprocedure)) is distinct from 'e0d77e25bf98e21ae51b4409f831fd6d' then
    raise exception 'readback: the full order-field list was rewritten';
  end if;
  if md5(pg_get_functiondef('public.crm_contact_page(integer,integer,text,boolean)'::regprocedure)) is distinct from '9f839fe19e406b393922f32af12401e3' then
    raise exception 'readback: the original client page was rewritten';
  end if;
  src := pg_get_functiondef('public.crm_deal_filters()'::regprocedure);
  if position('crm_deal_visible(p.deal_id)' in src) > 0 then
    raise exception 'readback: deal filters still build the client list one deal at a time';
  end if;
  if position('''clients'', ''[]''::jsonb' in src) = 0 and position('''clients'', ''[]''' in src) = 0 then
    raise exception 'readback: deal filters did not clear the client list';
  end if;
  select p.prosecdef, p.provolatile into definer, vol from pg_proc p where p.oid = 'public.crm_deal_page(jsonb)'::regprocedure;
  if not coalesce(definer, false) or vol is distinct from 's' then
    raise exception 'readback: crm_deal_page is not a stable security definer';
  end if;
  src := pg_get_functiondef('public.crm_deal_page(jsonb)'::regprocedure);
  if position('crm_deal_row' in src) > 0 or position('crm_deal_visible' in src) > 0 or position('can_access_deal' in src) > 0 then
    raise exception 'readback: crm_deal_page still calls a per-row helper';
  end if;
  foreach src in array array['private.effective_uid()', 'private.me_role()', 'private.is_admin()',
                             'private.crm_user()', 'private.role_can(', 'private.crm_deal_scope_all()',
                             'private.viewer_is_demo()', 'private.my_contact_id()'] loop
    n := (length(pg_get_functiondef('public.crm_deal_page(jsonb)'::regprocedure))
          - length(replace(pg_get_functiondef('public.crm_deal_page(jsonb)'::regprocedure), src, '')))
         / length(src);
    if n <> 1 then raise exception 'readback: crm_deal_page reads % % times', src, n; end if;
  end loop;
  src := pg_get_functiondef('private.rpc_crm_contact_page(integer,integer,jsonb)'::regprocedure);
  if position('crm_contact_rows' in src) = 0 then raise exception 'readback: the client page does not use crm_contact_rows'; end if;
  if position('crm_contact_json' in src) > 0 or position('crm_in_pool' in src) > 0 then
    raise exception 'readback: the client page calls a per-row helper';
  end if;
  n := (length(src) - length(replace(src, 'private.crm_need()', ''))) / length('private.crm_need()');
  if n <> 1 then raise exception 'readback: the client page reads crm_need % times', n; end if;
  if has_function_privilege('authenticated', 'private.crm_contact_criteria(text,text,text,text,text,text,text,text,text,text,text,text,text,text,text,text,timestamptz,timestamptz,date,numeric,numeric,timestamptz,jsonb,text,text,text,text,numeric,integer,numeric,boolean,jsonb,text)', 'execute') then
    raise exception 'readback: the criteria helper is callable by the browser';
  end if;
  if not has_function_privilege('authenticated', 'public.crm_contact_page(integer,integer,jsonb)', 'execute')
     or not has_function_privilege('authenticated', 'public.crm_deal_page(jsonb)', 'execute')
     or not has_function_privilege('authenticated', 'public.crm_deal_client_search(text)', 'execute')
     or not has_function_privilege('authenticated', 'public.crm_contact_facets()', 'execute')
     or not has_function_privilege('authenticated', 'public.crm_deal_order_fields(uuid[])', 'execute') then
    raise exception 'readback: authenticated cannot execute a new list function';
  end if;
  if has_function_privilege('anon', 'public.crm_contact_page(integer,integer,jsonb)', 'execute')
     or has_function_privilege('anon', 'public.crm_deal_page(jsonb)', 'execute')
     or has_function_privilege('anon', 'public.crm_deal_client_search(text)', 'execute') then
    raise exception 'readback: anon can execute a new list function';
  end if;
end
$readback$;

commit;
