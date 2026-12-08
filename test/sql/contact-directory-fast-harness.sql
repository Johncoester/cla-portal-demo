-- Disposable local Postgres for the Place Order contact directory. Not applied to TEST.
-- Helper bodies are the live pg_get_functiondef text from TEST (aqcervntopidtcazcmlv) on 2026-12-08.
-- Fake rows only. No network. RLS is on. The directory function is security definer, so it
-- bypasses RLS the same way it does on TEST.
set check_function_bodies = off;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nosuperuser nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nosuperuser nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nosuperuser nologin; end if;
end $$;
create schema if not exists auth;
create schema if not exists private;
create schema if not exists extensions;
grant usage on schema public, private, auth, extensions to authenticated, anon, service_role;

create or replace function auth.uid() returns uuid
language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
grant execute on function auth.uid() to authenticated, anon, service_role;

create table public.profiles (
  id uuid primary key,
  first_name text not null,
  last_name text not null default '',
  role text not null,
  status text not null default 'active',
  is_admin boolean not null default false,
  is_demo boolean not null default false
);
create table public.contacts (
  id uuid primary key,
  profile_id uuid unique,
  first_name text not null,
  last_name text not null default '',
  company text not null default '',
  email text not null default '',
  phone text not null default '',
  is_demo boolean not null default false
);
create table public.deals (
  id uuid primary key,
  is_demo boolean not null default false
);
create table public.deal_participants (
  id uuid primary key,
  deal_id uuid not null,
  contact_id uuid not null,
  role text not null,
  unique (deal_id, contact_id, role)
);
create index idx_participants_contact on public.deal_participants (contact_id);
create index idx_participants_deal on public.deal_participants (deal_id);
create index deal_participants_deal_role_idx on public.deal_participants (deal_id, role);
create table public.deal_sales_people (
  deal_id uuid not null,
  sales_id uuid not null,
  primary key (deal_id, sales_id)
);
create index deal_sales_people_sales_idx on public.deal_sales_people (sales_id);
create table public.agent_tc_links (
  tc_contact_id uuid not null,
  agent_contact_id uuid not null
);
create table private.view_as_sessions (
  actor_id uuid not null,
  target_id uuid not null,
  stopped_at timestamptz,
  expires_at timestamptz not null
);

-- Live bodies. The migration refuses to run unless md5(pg_get_functiondef) matches TEST.
CREATE OR REPLACE FUNCTION private.effective_uid()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  actor text;
  found uuid;
begin
  actor := coalesce(auth.uid()::text, '');
  if current_setting('cla.effective_uid_for', true) is not distinct from actor
     and current_setting('cla.effective_uid_for', true) is not null then
    return nullif(current_setting('cla.effective_uid', true), '')::uuid;
  end if;
  select coalesce(
    (select s.target_id
       from private.view_as_sessions s
       join public.profiles a on a.id = s.actor_id
      where s.actor_id = auth.uid()
        and a.role = 'Super admin' and a.is_admin and a.status = 'active'
        and s.stopped_at is null
        and s.expires_at > pg_catalog.now()),
    auth.uid())
  into found;
  perform set_config('cla.effective_uid_for', actor, true);
  perform set_config('cla.effective_uid', coalesce(found::text, ''), true);
  return found;
end
$function$;

CREATE OR REPLACE FUNCTION private.me_role()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select role from public.profiles where id = private.effective_uid() and status = 'active' $function$;

CREATE OR REPLACE FUNCTION private.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce((select is_admin from public.profiles where id = private.effective_uid() and status = 'active'), false) $function$;

CREATE OR REPLACE FUNCTION private.is_processor()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce(private.me_role() in ('Processor', 'Preprocessor'), false) or private.is_admin() $function$;

CREATE OR REPLACE FUNCTION private.is_staffish()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select private.is_admin() or coalesce(private.me_role() in ('Processor', 'Preprocessor', 'Preprocessor', 'Sales Person', 'Sales Team', 'Transaction Coordinator', 'Admin', 'Super admin'), false) $function$;

CREATE OR REPLACE FUNCTION private.viewer_is_demo()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce((select p.is_demo from public.profiles p where p.id = private.effective_uid() and p.status = 'active'), false)
$function$;

CREATE OR REPLACE FUNCTION private.my_contact_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select id from public.contacts where profile_id = private.effective_uid() $function$;

CREATE OR REPLACE FUNCTION private.side_of(r text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select case r
    when 'Buyer Agent' then 'buyer'
    when 'Client-Buyer' then 'buyer'
    when 'Buyer Agent TC' then 'buyer'
    when 'Listing Agent' then 'seller'
    when 'Client-Seller' then 'seller'
    when 'Listing Agent TC' then 'seller'
  end
$function$;

CREATE OR REPLACE FUNCTION private.my_side(d uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select case when private.is_staffish() then 'staff' else private.person_side(private.effective_uid(), d) end $function$;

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

CREATE OR REPLACE FUNCTION private.outside_roles(pid uuid, d uuid)
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce((
    select array_agg(x.role order by array_position(array['Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller'], x.role))
    from (
      select distinct p.role
      from public.deal_participants p
      join public.contacts c on c.id = p.contact_id
      where p.deal_id = d and c.profile_id = pid
        and p.role in ('Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller')
      union
      select unnest(private.linked_agent_roles(pid, d))
    ) x
  ), '{}'::text[])
$function$;

CREATE OR REPLACE FUNCTION private.file_role_of(pid uuid, d uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select case when pr.role is distinct from 'Outside user' then pr.role
    else coalesce((private.outside_roles(pid, d))[1], 'Outside user') end
  from (select (select role from public.profiles where id = pid) as role) pr
$function$;

CREATE OR REPLACE FUNCTION private.file_roles_of(pid uuid, d uuid)
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select case
    when pr.role is null then '{}'::text[]
    when pr.role <> 'Outside user' then
      coalesce((
        select array_agg(q.r order by q.ord, array_position(array['Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller'], q.r))
        from (
          select pr.role as r, 0 as ord
          union all
          select x.role, 1
          from (
            select distinct p.role
            from public.deal_participants p
            join public.contacts c on c.id = p.contact_id
            where p.deal_id = d and c.profile_id = pid
              and p.role in ('Buyer Agent', 'Listing Agent', 'Client-Buyer', 'Client-Seller')
          ) x
        ) q
      ), array[pr.role])
    else case when cardinality(private.outside_roles(pid, d)) = 0
      then array['Outside user']::text[]
      else private.outside_roles(pid, d) end
  end
  from (select (select role from public.profiles where id = pid) as role) pr
$function$;

CREATE OR REPLACE FUNCTION private.person_side(pid uuid, d uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select case when (select role from public.profiles where id = pid) is distinct from 'Outside user' then 'staff'
    else (select case when count(distinct s) = 1 then max(s) end from (select private.side_of(r) s from unnest(private.file_roles_of(pid, d)) r) x where s is not null) end $function$;

CREATE OR REPLACE FUNCTION private.person_pure_buyer(pid uuid, d uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select pid is not null and d is not null and coalesce(private.person_side(pid, d) <> 'staff', false)
     and 'Client-Buyer' = any (private.file_roles_of(pid, d)) and not (private.file_roles_of(pid, d) && array['Buyer Agent', 'Listing Agent']) $function$;

CREATE OR REPLACE FUNCTION private.person_pure_seller(pid uuid, d uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select pid is not null and d is not null and coalesce(private.person_side(pid, d) <> 'staff', false)
     and 'Client-Seller' = any (private.file_roles_of(pid, d)) and not ('Client-Buyer' = any (private.file_roles_of(pid, d)))
     and not (private.file_roles_of(pid, d) && array['Buyer Agent', 'Listing Agent']) $function$;

CREATE OR REPLACE FUNCTION private.deal_role(d uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select case when private.me_role() is null then null when private.me_role() <> 'Outside user' then private.me_role() else private.file_role_of(private.effective_uid(), d) end $function$;

CREATE OR REPLACE FUNCTION private.is_pure_buyer(d uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select private.effective_uid() is not null and not private.is_staffish() and private.person_pure_buyer(private.effective_uid(), d) $function$;

CREATE OR REPLACE FUNCTION private.is_pure_seller(d uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select private.effective_uid() is not null and not private.is_staffish() and private.person_pure_seller(private.effective_uid(), d) $function$;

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

CREATE OR REPLACE FUNCTION private.participant_visible(d uuid, prole text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select private.can_access_deal(d) and not (private.deal_role(d) in ('Client-Buyer', 'Client-Seller') and prole like 'Client-%' and prole <> private.deal_role(d))
     and not (prole = 'Listing Agent' and private.is_pure_buyer(d))
     and not (prole = 'Buyer Agent' and private.is_pure_seller(d)) $function$;

CREATE OR REPLACE FUNCTION private.contact_visible(c uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select private.is_processor() or private.is_admin() or c = private.my_contact_id()
      or exists (select 1 from public.deal_participants p where p.contact_id = c and private.participant_visible(p.deal_id, p.role)
                 and (private.is_staffish() or private.side_of(p.role) is null or private.side_of(p.role) = private.my_side(p.deal_id))) $function$;

CREATE OR REPLACE FUNCTION private.contact_info_visible(c uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select private.is_staffish() or c = private.my_contact_id() or exists (select 1 from public.deal_participants p where p.contact_id = c and private.participant_visible(p.deal_id, p.role)
      and (private.side_of(p.role) is null or private.side_of(p.role) = private.my_side(p.deal_id))) $function$;

CREATE OR REPLACE FUNCTION private.rpc_contact_directory(p_search text DEFAULT ''::text)
 RETURNS TABLE(id uuid, profile_id uuid, first_name text, last_name text, company text, email text, phone text, contact_hidden boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select c.id, c.profile_id, c.first_name, c.last_name, c.company, case when v then c.email else '' end, case when v then c.phone else '' end, not v
  from public.contacts c cross join lateral (select private.contact_info_visible(c.id) v) z
  where private.contact_visible(c.id) and (coalesce(p_search, '') = '' or (c.first_name || ' ' || c.last_name || ' ' || c.company || case when v then ' ' || c.email else '' end) ilike '%' || p_search || '%')
  order by c.first_name, c.last_name $function$;

CREATE OR REPLACE FUNCTION public.contact_directory(p_search text DEFAULT ''::text)
 RETURNS TABLE(id uuid, profile_id uuid, first_name text, last_name text, company text, email text, phone text, contact_hidden boolean)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$ BEGIN RETURN QUERY SELECT * FROM private.rpc_contact_directory(p_search); END; $function$;

revoke all on function private.rpc_contact_directory(text) from public, anon, service_role;
grant execute on function private.rpc_contact_directory(text) to authenticated;
revoke all on function public.contact_directory(text) from public, anon;
grant execute on function public.contact_directory(text) to authenticated, service_role;

grant select on public.contacts, public.deal_participants, public.deals, public.profiles to authenticated;
alter table public.contacts enable row level security;
alter table public.deal_participants enable row level security;
alter table public.deals enable row level security;
alter table public.profiles enable row level security;
create policy contacts_select on public.contacts for select to authenticated
  using (private.contact_visible(id));
create policy demo_scope on public.contacts as restrictive for all to authenticated
  using (is_demo = private.viewer_is_demo())
  with check (is_demo = private.viewer_is_demo());
create policy participants_select on public.deal_participants for select to authenticated
  using (private.participant_visible(deal_id, role));
create policy deals_select on public.deals for select to authenticated
  using (private.can_access_deal(id));
create policy profiles_select on public.profiles for select to authenticated
  using (true);
