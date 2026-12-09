-- Blank client names and other empty text sort keys sort last.
-- A blank name was lower(btrim(first || ' ' || last)), which is '' when both names are blank.
-- An empty string sorts before every letter. The list puts blanks last.
-- Recreates only the two page reads. No table, policy, or permission change.
-- Rollback: supabase/rollbacks/20261208230000_crm_list_blank_name.sql

begin;
set local lock_timeout = '3s';

do $guard$
declare got text;
begin
  got := md5(pg_get_functiondef('private.rpc_crm_contact_page(integer,integer,jsonb)'::regprocedure));
  if got is distinct from '49ce95ae3c19487343e80f7d2e90c269' then
    raise exception 'drift: private.rpc_crm_contact_page(integer,integer,jsonb) md5 %, expected the list page from 20261208180000', got;
  end if;
  got := md5(pg_get_functiondef('public.crm_deal_page(jsonb)'::regprocedure));
  if got is distinct from '4faa0edafb54db8218ceee8fdb577392' then
    raise exception 'drift: public.crm_deal_page(jsonb) md5 %, expected the list page from 20261208180000', got;
  end if;
end
$guard$;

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
             nullif(lower(btrim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, ''))), '') as nm,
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
             nullif(lower(btrim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, ''))), '') as nm,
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
        case when sort = 'fileNumber' and dir = 'asc' then nullif(btrim(v.file_number), '') end asc nulls last,
        case when sort = 'fileNumber' and dir = 'desc' then nullif(btrim(v.file_number), '') end desc nulls last,
        case when sort = 'status' and dir = 'asc' then nullif(btrim(v.status), '') end asc nulls last,
        case when sort = 'status' and dir = 'desc' then nullif(btrim(v.status), '') end desc nulls last,
        case when sort = 'county' and dir = 'asc' then nullif(lower(btrim(v.county)), '') end asc nulls last,
        case when sort = 'county' and dir = 'desc' then nullif(lower(btrim(v.county)), '') end desc nulls last,
        case when sort = 'name' and dir = 'asc' then nullif(lower(btrim(v.street)), '') end asc nulls last,
        case when sort = 'name' and dir = 'desc' then nullif(lower(btrim(v.street)), '') end desc nulls last,
        case when sort = 'city' and dir = 'asc' then nullif(lower(btrim(v.city)), '') end asc nulls last,
        case when sort = 'city' and dir = 'desc' then nullif(lower(btrim(v.city)), '') end desc nulls last,
        case when sort = 'state' and dir = 'asc' then nullif(lower(btrim(v.state)), '') end asc nulls last,
        case when sort = 'state' and dir = 'desc' then nullif(lower(btrim(v.state)), '') end desc nulls last,
        case when sort = 'transactionType' and dir = 'asc' then nullif(lower(btrim(v.transaction_type)), '') end asc nulls last,
        case when sort = 'transactionType' and dir = 'desc' then nullif(lower(btrim(v.transaction_type)), '') end desc nulls last,
        case when sort = 'stage' and dir = 'asc' then nullif(btrim(case v.status when 'Open' then 'Opened' when 'Active' then 'Opened' when 'Cancelled' then 'Canceled' else v.status end), '') end asc nulls last,
        case when sort = 'stage' and dir = 'desc' then nullif(btrim(case v.status when 'Open' then 'Opened' when 'Active' then 'Opened' when 'Cancelled' then 'Canceled' else v.status end), '') end desc nulls last,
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

revoke all on function private.rpc_crm_contact_page(integer, integer, jsonb) from public, anon;
revoke all on function public.crm_deal_page(jsonb) from public, anon;
grant execute on function private.rpc_crm_contact_page(integer, integer, jsonb) to postgres, authenticated;
grant execute on function public.crm_deal_page(jsonb) to postgres, authenticated;
commit;
