-- CRM-CONTACT-LIST-TIMEOUT. Disposable local Postgres only. Not applied to TEST.
-- Tables are the columns the contact list reads. Function bodies are the live text
-- (pg_get_functiondef) whose md5 the migration guard expects. The list body is the
-- live in-pool list, not the older visible-list copy in the baseline dump.
-- Fake rows only. No network.
set check_function_bodies = off;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;
create schema if not exists auth;
create schema if not exists private;
create schema if not exists extensions;
grant usage on schema public, private, auth to authenticated, anon;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to authenticated, anon;

create table public.profiles (
  id uuid primary key, email text not null default '', first_name text not null default '', last_name text not null default '',
  role text not null, status text not null default 'active', is_admin boolean not null default false);
create table public.role_module_access (role text not null, module text not null, allowed boolean not null, primary key (role, module));
create table private.features (name text primary key, enabled boolean not null default false);
insert into private.features values ('crm', true);
create table public.crm_accounts (id uuid primary key, name text not null default '');
create table public.contacts (
  id uuid primary key, first_name text not null default '', last_name text not null default '', email text not null default '',
  phone text not null default '', company text not null default '', contact_type text, profile_id uuid, crm_owner_id uuid,
  account_id uuid, crm_stage text, last_contacted_on date, tags text[] not null default '{}', crm_notes text not null default '',
  crm_archived_at timestamptz, crm_lead_id uuid, lead_source text, relationship_status text, custom jsonb not null default '{}',
  created_at timestamptz not null default '2026-01-15 12:00:00+00', modified_at timestamptz,
  role_in_company text not null default '', title text not null default '', mobile text not null default '',
  assistant text not null default '', asst_phone text not null default '', agent_split numeric, license_no text not null default '',
  sales_volume_last_year numeric, deals_closed_last_year integer, zillow_url text not null default '',
  crm_street text not null default '', crm_city text not null default '', crm_state text not null default '',
  crm_zip text not null default '', crm_county text not null default '', links jsonb not null default '{}');
create table public.client_sales_reps (client_id uuid not null, sales_id uuid not null);
create table public.deals (id uuid primary key, status text not null default 'Open', purchase_price numeric);
create table public.deal_participants (deal_id uuid not null, contact_id uuid not null);
create table public.deal_sales_people (deal_id uuid not null, sales_id uuid not null);

create or replace function private.effective_uid() returns uuid language sql stable security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $$ select auth.uid() $$;

CREATE OR REPLACE FUNCTION private.crm_contact_json(p_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select jsonb_build_object('id', c.id, 'name', btrim(c.first_name || ' ' || c.last_name), 'firstName', c.first_name, 'lastName', c.last_name, 'email', c.email, 'phone', c.phone, 'company', c.company,
    'contactType', c.contact_type, 'hasLogin', c.profile_id is not null, 'ownerId', c.crm_owner_id, 'ownerName', coalesce(private.crm_name(c.crm_owner_id), ''),
    'accountId', c.account_id, 'accountName', coalesce((select name from public.crm_accounts where id = c.account_id), ''), 'stage', c.crm_stage, 'lastContactedOn', c.last_contacted_on,
    'companyName', coalesce((select name from public.crm_accounts where id = c.account_id), c.company),
    'tags', to_jsonb(c.tags), 'notes', c.crm_notes, 'description', c.crm_notes, 'archived', c.crm_archived_at is not null, 'fromLeadId', c.crm_lead_id, 'linked', private.crm_linked(c.id), 'canEdit', private.crm_editor(),
    'leadSource', c.lead_source, 'relationshipStatus', coalesce(c.relationship_status, ''), 'custom', c.custom,
    'salesReps', coalesce((select jsonb_agg(jsonb_build_object('id', l.sales_id, 'name', private.crm_name(l.sales_id))) from public.client_sales_reps l where l.client_id = c.profile_id), '[]'::jsonb),
    'orders', (select count(distinct dp.deal_id) from public.deal_participants dp where dp.contact_id = c.id),
    'volume', coalesce((select sum(d.purchase_price) from public.deals d where d.status <> 'Cancelled' and exists (select 1 from public.deal_participants dp where dp.deal_id = d.id and dp.contact_id = c.id)), 0),
    'createdAt', c.created_at, 'modifiedAt', c.modified_at)
    || private.crm_person_json(to_jsonb(c))
  from public.contacts c where c.id = p_id $function$;


CREATE OR REPLACE FUNCTION private.crm_in_pool(p_contact uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select exists (select 1 from public.contacts c where c.id = p_contact)
    and not exists (select 1 from public.contacts c join public.profiles p on p.id = c.profile_id where c.id = p_contact and p.role <> 'Outside user' and p.status <> 'removed') $function$;


CREATE OR REPLACE FUNCTION private.crm_linked(p_contact uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce(private.me_role() in ('Sales Person', 'Sales Team'), false) and (
    exists (select 1 from public.contacts c join public.client_sales_reps l on l.client_id = c.profile_id where c.id = p_contact and l.sales_id = private.effective_uid())
    or exists (select 1 from public.deal_participants dp join public.deal_sales_people s on s.deal_id = dp.deal_id where dp.contact_id = p_contact and s.sales_id = private.effective_uid())) $function$;


CREATE OR REPLACE FUNCTION private.crm_name(p uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select btrim(first_name || ' ' || last_name) || case when status = 'removed' then ' (removed)' else '' end from public.profiles where id = p $function$;


CREATE OR REPLACE FUNCTION private.crm_editor()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select private.crm_user() and coalesce((select p.is_admin or (p.role in ('Sales Person', 'Sales Team')
      and coalesce((select r.allowed from public.role_module_access r where r.role = p.role and r.module = 'crm'), false))
    from public.profiles p where p.id = private.effective_uid() and p.status = 'active'), false) $function$;


CREATE OR REPLACE FUNCTION private.crm_person_json(r jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select jsonb_build_object('roleInCompany', r->>'role_in_company', 'title', r->>'title', 'mobile', r->>'mobile', 'assistant', r->>'assistant', 'asstPhone', r->>'asst_phone',
    'agentSplit', (r->>'agent_split')::numeric, 'licenseNo', r->>'license_no', 'salesVolumeLastYear', (r->>'sales_volume_last_year')::numeric, 'dealsClosedLastYear', (r->>'deals_closed_last_year')::int,
    'zillowUrl', r->>'zillow_url', 'street', r->>'crm_street', 'city', r->>'crm_city', 'state', r->>'crm_state', 'zip', r->>'crm_zip', 'county', r->>'crm_county', 'links', r->'links') $function$;


CREATE OR REPLACE FUNCTION private.crm_need(p_edit boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
begin
  if not private.crm_on() then raise exception 'The CRM is turned off on this portal.' using errcode = '42501'; end if;
  if not private.crm_user() then raise exception 'The CRM is for CLA staff only.' using errcode = '42501'; end if;
  if not private.role_can('crm') then raise exception 'The CRM is turned off for your role. A Super admin can change this in Admin > Role access.' using errcode = '42501'; end if;
  if p_edit and not private.crm_editor() then raise exception 'The Processor has read-only access to the CRM.' using errcode = '42501'; end if;
end $function$;


CREATE OR REPLACE FUNCTION private.crm_on()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce((select enabled from private.features where name = 'crm'), false) $function$;


CREATE OR REPLACE FUNCTION private.crm_user()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select private.crm_on() and (private.is_admin() or coalesce(private.me_role() in ('Processor', 'Preprocessor', 'Sales Person', 'Sales Team'), false)) $function$;


CREATE OR REPLACE FUNCTION private.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce((select is_admin from public.profiles where id = private.effective_uid() and status = 'active'), false) $function$;


CREATE OR REPLACE FUNCTION private.me_role()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select role from public.profiles where id = private.effective_uid() and status = 'active' $function$;


CREATE OR REPLACE FUNCTION private.role_can(p_module text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  select coalesce((
    select p.is_admin or coalesce((select bool_and(r.allowed) and count(*) = case when p_module = 'crm_all_deals' then 2 else 1 end
                                     from public.role_module_access r
                                    where r.role = p.role and r.module in (p_module, case when p_module = 'crm_all_deals' then 'crm' end)), false)
      from public.profiles p where p.id = private.effective_uid() and p.status = 'active'), false) $function$;



CREATE OR REPLACE FUNCTION private.rpc_crm_contact_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
begin perform private.crm_need();
  return coalesce((select jsonb_agg(private.crm_contact_json(c.id)) from public.contacts c where private.crm_in_pool(c.id)), '[]'::jsonb); end $function$;

CREATE OR REPLACE FUNCTION public.crm_contact_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$ BEGIN RETURN private.rpc_crm_contact_list(); END; $function$;


-- Fake staff and clients. Roles match js/data/constants.js (ROLES plus Employee).
insert into public.profiles (id, email, first_name, last_name, role, status, is_admin) values
  ('11111111-1111-4111-8111-111111111111', 'super@example.test', 'Sue', 'Super', 'Super admin', 'active', true),
  ('22222222-2222-4222-8222-222222222222', 'admin@example.test', 'Ada', 'Admin', 'Admin', 'active', true),
  ('33333333-3333-4333-8333-333333333333', 'proc@example.test', 'Pat', 'Proc', 'Processor', 'active', false),
  ('44444444-4444-4444-8444-444444444444', 'pre@example.test', 'Pre', 'Proc', 'Preprocessor', 'active', false),
  ('55555555-5555-4555-8555-555555555555', 'sam@example.test', 'Sam', 'Sales', 'Sales Person', 'active', false),
  ('66666666-6666-4666-8666-666666666666', 'tea@example.test', 'Tea', 'Team', 'Sales Team', 'active', false),
  ('77777777-7777-4777-8777-777777777777', 'tc@example.test', 'Terry', 'Coord', 'Transaction Coordinator', 'active', false),
  ('88888888-8888-4888-8888-888888888888', 'emp@example.test', 'Eve', 'Employee', 'Employee', 'active', false),
  ('99999999-9999-4999-8999-999999999999', 'out@example.test', 'Ollie', 'Outside', 'Outside user', 'active', false),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'patgone@example.test', 'Pat', 'Gone', 'Sales Person', 'removed', false),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'stafflogin@example.test', 'Staff', 'Login', 'Processor', 'active', false),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'gonelogin@example.test', 'Gone', 'Login', 'Processor', 'removed', false),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'adalogin@example.test', 'Ada', 'Login', 'Outside user', 'active', false),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'outlogin@example.test', 'Out', 'Login', 'Outside user', 'active', false),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'twologin@example.test', 'Two', 'Login', 'Outside user', 'active', false);
insert into public.role_module_access (role, module, allowed) values
  ('Processor', 'crm', true), ('Preprocessor', 'crm', true), ('Sales Person', 'crm', true), ('Sales Team', 'crm', true);
insert into public.crm_accounts (id, name) values ('a0a0a0a0-a0a0-40a0-80a0-a0a0a0a0a0a0', 'Harbor Realty (fake)');
insert into public.deals (id, status, purchase_price) values
  ('d0d0d0d0-d0d0-40d0-80d0-d0d0d0d0d0d0', 'Open', 250000),
  ('d1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1', 'Cancelled', 900000);
insert into public.contacts (
  id, first_name, last_name, email, phone, company, contact_type, profile_id, crm_owner_id, account_id,
  tags, crm_notes, crm_archived_at, lead_source, relationship_status, custom, role_in_company, title, mobile,
  crm_city, crm_state, links) values
  ('c1000000-0000-4000-8000-000000000001', 'Ada', 'Buyer', 'ada.buyer@example.test', '3015550101', 'Harbor Realty (fake)', 'realtor', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', '55555555-5555-4555-8555-555555555555', 'a0a0a0a0-a0a0-40a0-80a0-a0a0a0a0a0a0', array['vip'], 'Note', null, 'Referral', 'Prospecting', '{"k":"v"}', 'Realtor', 'Agent', '3015550199', 'Rockville', 'MD', '{"website":"https://ada.example.test"}'),
  ('c1000000-0000-4000-8000-000000000002', 'Bea', 'Archived', 'bea@example.test', '', '', null, null, '22222222-2222-4222-8222-222222222222', null, '{}', '', '2026-02-01 00:00:00+00', '', '', '{}', '', '', '', '', '', '{}'),
  ('c1000000-0000-4000-8000-000000000003', 'Staff', 'Person', 'staff.person@example.test', '', '', null, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, null, '{}', '', null, '', '', '{}', '', '', '', '', '', '{}'),
  ('c1000000-0000-4000-8000-000000000004', 'Gone', 'Staff', 'gone.staff@example.test', '', '', null, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', null, null, '{}', '', null, '', '', '{}', '', '', '', '', '', '{}'),
  ('c1000000-0000-4000-8000-000000000005', 'Out', 'Client', 'out.client@example.test', '', '', null, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '66666666-6666-4666-8666-666666666666', null, '{}', '', null, '', '', '{}', '', '', '', '', '', '{}'),
  ('c1000000-0000-4000-8000-000000000006', 'No', 'Owner', 'no.owner@example.test', '', '', null, null, null, null, '{}', '', null, '', '', '{}', '', '', '', '', '', '{}'),
  ('c1000000-0000-4000-8000-000000000007', 'Rem', 'Owner', 'rem.owner@example.test', '', '', null, null, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, '{}', '', null, '', '', '{}', '', '', '', '', '', '{}'),
  ('c1000000-0000-4000-8000-000000000008', 'Two', 'Reps', 'two.reps@example.test', '', '', null, 'ffffffff-ffff-4fff-8fff-ffffffffffff', '55555555-5555-4555-8555-555555555555', null, '{}', '', null, '', '', '{}', '', '', '', '', '', '{}'),
  ('c1000000-0000-4000-8000-000000000009', 'Deal', 'Person', 'deal.person@example.test', '', '', null, null, '22222222-2222-4222-8222-222222222222', null, '{}', '', null, '', '', '{}', '', '', '', '', '', '{}'),
  ('c1000000-0000-4000-8000-000000000010', 'Linked', 'Deal', 'linked.deal@example.test', '', '', null, null, null, null, '{}', '', null, '', '', '{}', '', '', '', '', '', '{}'),
  ('c1000000-0000-4000-8000-000000000011', 'Percent', '100%', 'percent@example.test', '', '', null, null, null, null, '{}', '', null, '', '', '{}', '', '', '', '', '', '{}'),
  ('c1000000-0000-4000-8000-000000000012', 'Emile', 'Agent', 'emile@example.test', '', '', null, null, null, null, '{}', '', null, '', '', '{}', '', '', '', '', '', '{}');
insert into public.client_sales_reps (client_id, sales_id) values
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '55555555-5555-4555-8555-555555555555'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '66666666-6666-4666-8666-666666666666'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', '55555555-5555-4555-8555-555555555555'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into public.deal_participants (deal_id, contact_id) values
  ('d0d0d0d0-d0d0-40d0-80d0-d0d0d0d0d0d0', 'c1000000-0000-4000-8000-000000000009'),
  ('d1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1', 'c1000000-0000-4000-8000-000000000009'),
  ('d0d0d0d0-d0d0-40d0-80d0-d0d0d0d0d0d0', 'c1000000-0000-4000-8000-000000000010');
insert into public.deal_sales_people (deal_id, sales_id) values
  ('d0d0d0d0-d0d0-40d0-80d0-d0d0d0d0d0d0', '55555555-5555-4555-8555-555555555555');
create table public.list_before (role text primary key, body jsonb);
