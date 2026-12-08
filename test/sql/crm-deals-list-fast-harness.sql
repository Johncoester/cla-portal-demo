-- Disposable local Postgres for the Deals list speed fix. Not applied to TEST.
-- Helper bodies that the migration's drift guard hashes are the live pg_get_functiondef
-- text from TEST on Dec 7 2026. Other helpers are the same rules, short enough to run here.
-- Fake rows only. No network.
set check_function_bodies = off;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nosuperuser nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nosuperuser nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nosuperuser nologin; end if;
end $$;
create schema if not exists auth;
create schema if not exists private;
create schema if not exists extensions;
grant usage on schema public, private, auth, extensions to authenticated, anon;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant execute on function auth.uid() to authenticated, anon, service_role;

create table public.profiles (
  id uuid primary key,
  email text not null default '',
  first_name text not null default '',
  last_name text not null default '',
  role text not null,
  status text not null default 'active',
  is_admin boolean not null default false,
  is_demo boolean not null default false
);
create table public.role_module_access (
  role text not null,
  module text not null,
  allowed boolean not null,
  primary key (role, module)
);
create table private.features (
  name text primary key,
  enabled boolean not null default false
);
insert into private.features values ('crm', true);
create table public.crm_picklist_options (
  list_key text not null,
  value text not null,
  label text not null,
  position integer not null default 0,
  retired boolean not null default false,
  primary key (list_key, value)
);
create table public.contacts (
  id uuid primary key,
  first_name text not null default '',
  last_name text not null default '',
  profile_id uuid unique,
  is_demo boolean not null default false
);
create table public.deals (
  id uuid primary key,
  street text not null,
  city text not null,
  state text not null,
  zip text not null default '',
  file_number text not null unique,
  purchase_price numeric,
  loan_amount numeric,
  status text not null default 'Open',
  closing_date date,
  open_date date not null,
  county text not null default '',
  transaction_type text not null default 'Purchase',
  created_at timestamptz not null,
  is_demo boolean not null default false
);
create index deals_is_demo_idx on public.deals (is_demo);
create index crm_match_deals_closing_idx on public.deals (closing_date);
create table public.deal_participants (
  id uuid primary key,
  deal_id uuid not null,
  contact_id uuid not null,
  role text not null,
  unique (deal_id, contact_id, role)
);
create index deal_participants_deal_role_idx on public.deal_participants (deal_id, role);
create index idx_participants_contact on public.deal_participants (contact_id);
create table public.deal_sales_people (
  deal_id uuid not null,
  sales_id uuid not null,
  added_at timestamptz not null,
  primary key (deal_id, sales_id)
);
create index deal_sales_people_sales_idx on public.deal_sales_people (sales_id);
create table public.deal_business_sources (
  deal_id uuid primary key,
  source text not null default ''
);
create table public.agent_tc_links (
  tc_contact_id uuid not null,
  agent_contact_id uuid not null
);

create or replace function private.effective_uid() returns uuid
language sql stable security definer set search_path to 'pg_catalog', 'public', 'extensions' as $$
  select auth.uid()
$$;
create or replace function private.me_role() returns text
language sql stable security definer set search_path to 'pg_catalog', 'public', 'extensions' as $$
  select role from public.profiles where id = private.effective_uid() and status = 'active'
$$;
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path to 'pg_catalog', 'public', 'extensions' as $$
  select coalesce((select is_admin from public.profiles where id = private.effective_uid() and status = 'active'), false)
$$;
create or replace function private.viewer_is_demo() returns boolean
language sql stable security definer set search_path to 'pg_catalog', 'public', 'extensions' as $$
  select coalesce((select p.is_demo from public.profiles p where p.id = private.effective_uid() and p.status = 'active'), false)
$$;
create or replace function private.my_contact_id() returns uuid
language sql stable security definer set search_path to 'pg_catalog', 'public', 'extensions' as $$
  select id from public.contacts where profile_id = private.effective_uid()
$$;
create or replace function private.crm_on() returns boolean
language sql stable security definer set search_path to 'pg_catalog', 'public', 'extensions' as $$
  select coalesce((select enabled from private.features where name = 'crm'), false)
$$;
create or replace function private.crm_user() returns boolean
language sql stable security definer set search_path to 'pg_catalog', 'public', 'extensions' as $$
  select private.crm_on() and (private.is_admin() or coalesce(private.me_role() in ('Processor', 'Preprocessor', 'Sales Person', 'Sales Team'), false))
$$;
create or replace function private.role_can(p_module text) returns boolean
language sql stable security definer set search_path to 'pg_catalog', 'public', 'extensions' as $$
  select coalesce((
    select p.is_admin or coalesce((select bool_and(r.allowed) and count(*) = case when p_module = 'crm_all_deals' then 2 else 1 end
                                     from public.role_module_access r
                                    where r.role = p.role and r.module in (p_module, case when p_module = 'crm_all_deals' then 'crm' end)), false)
      from public.profiles p where p.id = private.effective_uid() and p.status = 'active'), false)
$$;
create or replace function private.crm_deal_scope_all() returns boolean
language sql stable security definer set search_path to 'pg_catalog', 'public', 'extensions' as $$
  select private.crm_user() and coalesce((select p.is_admin or (p.role in ('Processor', 'Preprocessor', 'Sales Person', 'Sales Team')
      and coalesce((select bool_and(r.allowed) and count(*) = 2 from public.role_module_access r where r.role = p.role and r.module in ('crm', 'crm_all_deals')), false))
    from public.profiles p where p.id = private.effective_uid() and p.status = 'active'), false)
$$;

-- Live bodies. The migration refuses to run if md5(pg_get_functiondef) is not these.
CREATE OR REPLACE FUNCTION private.crm_name(p uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select btrim(first_name || ' ' || last_name) || case when status = 'removed' then ' (removed)' else '' end from public.profiles where id = p $function$;

CREATE OR REPLACE FUNCTION private.crm_option_label(k text, v text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce((select label from public.crm_picklist_options where list_key = k and value = v), v) $function$;

CREATE OR REPLACE FUNCTION private.business_source_label(p_source text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select case split_part(btrim(coalesce(p_source, '')), ':', 1)
    when 'buyer' then 'Buyer'
    when 'seller' then 'Seller'
    when 'buyer_agent' then 'Buyer''s agent'
    when 'listing_agent' then 'Listing agent'
    when 'lender' then 'Lender'
    when 'homeowner' then 'Homeowner'
    else private.crm_option_label('leadSource', btrim(coalesce(p_source, '')))
  end
  || case
    when split_part(btrim(coalesce(p_source, '')), ':', 1) in ('buyer', 'seller', 'buyer_agent', 'listing_agent', 'lender')
     and split_part(btrim(coalesce(p_source, '')), ':', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then coalesce(' — ' || nullif((select btrim(c.first_name || ' ' || c.last_name) from public.contacts c where c.id = split_part(btrim(p_source), ':', 2)::uuid), ''), '')
    else ''
  end $function$;

CREATE OR REPLACE FUNCTION private.linked_agent_roles(pid uuid, d uuid)
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
-- plpgsql keeps its query plan between calls. This runs once per file for every list of files and tasks.
begin
  return coalesce((
    select array_agg(s.role order by s.role)
    from (
      select p.role
      from public.agent_tc_links l
      join public.contacts tc on tc.id = l.tc_contact_id and tc.profile_id = pid
      join public.deal_participants p on p.deal_id = d and p.contact_id = l.agent_contact_id
      where p.role in ('Buyer Agent', 'Listing Agent')
      union
      select a.role
      from public.deal_participants x
      join public.contacts tc on tc.id = x.contact_id and tc.profile_id = pid
      join public.deal_participants a
        on a.deal_id = x.deal_id
       and a.role = case x.role when 'Buyer Agent TC' then 'Buyer Agent' else 'Listing Agent' end
      where x.deal_id = d and x.role in ('Buyer Agent TC', 'Listing Agent TC')
    ) s
    where exists (
      select 1 from public.profiles pr
      where pr.id = pid and pr.role = 'Outside user' and pr.status = 'active'
    )
  ), '{}'::text[]);
end
$function$;

CREATE OR REPLACE FUNCTION private.can_access_deal(d uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select private.me_role() is not null and (
    private.is_admin() or private.me_role() in ('Processor', 'Sales Team', 'Transaction Coordinator')
    or (private.me_role() = 'Preprocessor' and exists (select 1 from public.deals x where x.id = d and x.is_demo is not distinct from private.viewer_is_demo()))
    or (private.me_role() in ('Sales Person', 'Sales Team') and exists (select 1 from public.deal_sales_people s where s.deal_id = d and s.sales_id = private.effective_uid()))
    or exists (select 1 from public.deal_participants p where p.deal_id = d and p.contact_id = private.my_contact_id())
    or cardinality(private.linked_agent_roles(private.effective_uid(), d)) > 0)
$function$;

CREATE OR REPLACE FUNCTION private.crm_deal_visible(d uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select private.crm_user() and private.can_access_deal(d)
    and (select x.is_demo from public.deals x where x.id = d) = (select private.viewer_is_demo())
    and (private.crm_deal_scope_all()
    or (coalesce(private.me_role() = 'Sales Person', false) and exists (select 1 from public.deal_sales_people s where s.deal_id = d and s.sales_id = private.effective_uid()))) $function$;

CREATE OR REPLACE FUNCTION private.crm_deal_row(g deals)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select jsonb_build_object('id', g.id, 'name', btrim(g.street || ', ' || g.city || ', ' || g.state || ' ' || g.zip), 'fileNumber', g.file_number, 'propertyAddress', g.street || ', ' || g.city || ', ' || g.state || ' ' || g.zip,
    'amount', g.purchase_price, 'loanAmount', g.loan_amount, 'stage', case g.status when 'Open' then 'Opened' when 'Active' then 'Opened' when 'Cancelled' then 'Canceled' else g.status end, 'status', g.status,
    'closingDate', g.closing_date, 'openDate', g.open_date, 'county', coalesce(g.county, ''), 'city', g.city, 'transactionType', g.transaction_type,
    'clientName', coalesce((select string_agg(distinct btrim(c.first_name || ' ' || c.last_name), ', ') from public.deal_participants p join public.contacts c on c.id = p.contact_id where p.deal_id = g.id and p.role in ('Client-Buyer', 'Client-Seller')), ''),
    'clientIds', coalesce((select jsonb_agg(distinct p.contact_id) from public.deal_participants p where p.deal_id = g.id and p.role in ('Client-Buyer', 'Client-Seller')), '[]'),
    'contactName', coalesce((select string_agg(distinct btrim(c.first_name || ' ' || c.last_name), ', ') from public.deal_participants p join public.contacts c on c.id = p.contact_id where p.deal_id = g.id and p.role in ('Buyer Agent', 'Listing Agent')), ''),
    'ownerId', (select s.sales_id from public.deal_sales_people s where s.deal_id = g.id order by s.added_at, s.sales_id limit 1),
    'ownerName', coalesce((select private.crm_name(s.sales_id) from public.deal_sales_people s where s.deal_id = g.id order by s.added_at, s.sales_id limit 1), ''),
    'salesIds', coalesce((select jsonb_agg(s.sales_id order by s.added_at, s.sales_id) from public.deal_sales_people s where s.deal_id = g.id), '[]'),
    'salesReps', coalesce((select string_agg(private.crm_name(s.sales_id), ', ' order by s.added_at, s.sales_id) from public.deal_sales_people s where s.deal_id = g.id), ''),
    'source', coalesce((select b.source from public.deal_business_sources b where b.deal_id = g.id), ''),
    'sourceText', coalesce((select private.business_source_label(b.source) from public.deal_business_sources b where b.deal_id = g.id and b.source <> ''), ''),
    'createdAt', g.created_at) $function$;

alter table public.profiles enable row level security;
alter table public.role_module_access enable row level security;
alter table public.crm_picklist_options enable row level security;
alter table public.contacts enable row level security;
alter table public.deals enable row level security;
alter table public.deal_participants enable row level security;
alter table public.deal_sales_people enable row level security;
alter table public.deal_business_sources enable row level security;
alter table public.agent_tc_links enable row level security;
alter table private.features enable row level security;
-- A signed-in caller who reads the tables directly sees nothing. The list function
-- is security definer, owned by postgres, so it still sees the rows. Same as TEST.
create policy harness_none on public.profiles for select to authenticated using (false);
create policy harness_none on public.role_module_access for select to authenticated using (false);
create policy harness_none on public.crm_picklist_options for select to authenticated using (false);
create policy harness_none on public.contacts for select to authenticated using (false);
create policy harness_none on public.deals for select to authenticated using (false);
create policy harness_none on public.deal_participants for select to authenticated using (false);
create policy harness_none on public.deal_sales_people for select to authenticated using (false);
create policy harness_none on public.deal_business_sources for select to authenticated using (false);
create policy harness_none on public.agent_tc_links for select to authenticated using (false);
create policy harness_none on private.features for select to authenticated using (false);
grant select on public.profiles, public.role_module_access, public.crm_picklist_options, public.contacts,
  public.deals, public.deal_participants, public.deal_sales_people, public.deal_business_sources,
  public.agent_tc_links to authenticated;
grant select on private.features to authenticated;

create table public.list_before (
  label text primary key,
  ok boolean not null,
  sqlstate text,
  message text,
  body jsonb
);
grant select, insert, update, delete on public.list_before to authenticated;
