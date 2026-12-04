-- Scratch objects for JN-CRM-DEAL-SHORTCUTS-1. Not applied to TEST or production.
-- The two functions and the two checks start as the TEST definitions. The
-- migration's drift guard requires those exact bodies.
create schema if not exists auth;
create schema if not exists private;
create schema if not exists public;
create schema if not exists extensions;

do $roles$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end
$roles$;

create or replace function auth.uid() returns uuid
language sql stable as $fn$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$fn$;

create table if not exists public.profiles (
  id uuid primary key,
  email text not null default '',
  first_name text not null default '',
  last_name text not null default '',
  role text not null,
  status text not null default 'active',
  is_admin boolean not null default false,
  is_demo boolean not null default false
);

create table if not exists public.role_module_access (
  role text not null,
  module text not null,
  allowed boolean not null,
  primary key (role, module)
);

create table if not exists public.crm_leads (
  id uuid primary key,
  owner_id uuid,
  first_name text not null default '',
  last_name text not null default ''
);

create table if not exists public.contacts (
  id uuid primary key,
  crm_owner_id uuid,
  account_id uuid,
  first_name text not null default '',
  last_name text not null default ''
);

create table if not exists public.crm_accounts (
  id uuid primary key,
  owner_id uuid,
  name text not null default ''
);

create table if not exists public.crm_opportunities (
  id uuid primary key,
  owner_id uuid,
  contact_id uuid,
  account_id uuid,
  name text not null default ''
);

create table if not exists public.deals (
  id uuid primary key,
  file_number text not null default '',
  is_demo boolean not null default false
);

create table if not exists public.deal_sales_people (
  deal_id uuid not null,
  sales_id uuid not null,
  primary key (deal_id, sales_id)
);

create table if not exists public.deal_participants (
  deal_id uuid not null,
  contact_id uuid,
  role text
);

create table if not exists public.crm_activities (
  id uuid primary key default gen_random_uuid(),
  entity text not null check (entity in ('lead', 'contact', 'account', 'opportunity')),
  entity_id uuid not null,
  kind text not null,
  subject text not null default 'Note',
  body text not null default '',
  status text not null default 'done',
  due_date date,
  reminder boolean not null default false,
  reminder_at timestamptz,
  cancelled boolean not null default false,
  system boolean not null default false,
  owner_id uuid,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists crm_activities_entity_idx on public.crm_activities (entity, entity_id);
-- Same owner index TEST already has. A Sales Person's own-tasks call uses it.
create index if not exists crm_activities_owner_idx on public.crm_activities (owner_id, status);

create table if not exists public.crm_attachments (
  id uuid primary key default gen_random_uuid(),
  entity text not null,
  entity_id uuid not null,
  note_id uuid,
  name text not null default 'file.txt',
  mime_type text not null default 'text/plain',
  size bigint not null default 1,
  storage_path text not null default '',
  uploaded_by uuid,
  created_at timestamptz not null default now()
);
alter table public.crm_attachments drop constraint if exists crm_attachments_entity_check;
alter table public.crm_attachments add constraint crm_attachments_entity_check
  check (entity in ('lead', 'contact', 'account', 'template', 'email'));
create index if not exists crm_attachments_entity_idx on public.crm_attachments (entity, entity_id);

create table if not exists private.view_as_sessions (
  actor_id uuid not null,
  target_id uuid not null,
  stopped_at timestamptz,
  expires_at timestamptz not null
);

-- The scratch copies of these helpers follow the TEST rules the deal page
-- depends on. crm_on stays on so the test is about who can see a record.
create or replace function private.effective_uid() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public as $fn$
declare found uuid;
begin
  select coalesce(
    (select s.target_id from private.view_as_sessions s
      join public.profiles a on a.id = s.actor_id
      where s.actor_id = auth.uid() and a.role = 'Super admin' and a.is_admin and a.status = 'active'
        and s.stopped_at is null and s.expires_at > pg_catalog.now()),
    auth.uid()) into found;
  return found;
end
$fn$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select coalesce((select is_admin from public.profiles where id = private.effective_uid() and status = 'active'), false)
$fn$;

create or replace function private.me_role() returns text
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select role from public.profiles where id = private.effective_uid() and status = 'active'
$fn$;

create or replace function private.crm_on() returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select true
$fn$;

create or replace function private.crm_user() returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select private.crm_on() and (private.is_admin() or coalesce(private.me_role() in ('Processor', 'Preprocessor', 'Sales Person', 'Sales Team'), false))
$fn$;

create or replace function private.crm_editor() returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select private.crm_user() and coalesce((select p.is_admin or (p.role in ('Sales Person', 'Sales Team')
      and coalesce((select r.allowed from public.role_module_access r where r.role = p.role and r.module = 'crm'), false))
    from public.profiles p where p.id = private.effective_uid() and p.status = 'active'), false)
$fn$;

create or replace function private.crm_all() returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select private.crm_user() and coalesce((select p.is_admin or (p.role in ('Processor', 'Preprocessor')
      and coalesce((select r.allowed from public.role_module_access r where r.role = p.role and r.module = 'crm'), false))
    from public.profiles p where p.id = private.effective_uid() and p.status = 'active'), false)
$fn$;

create or replace function private.crm_sales_profile(p_owner uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select exists (select 1 from public.profiles where id = p_owner and status = 'active' and role in ('Sales Person', 'Sales Team'))
$fn$;

create or replace function private.crm_owner_ok(p_owner uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select private.crm_user() and (private.crm_all() or p_owner = private.effective_uid()
    or (coalesce(private.me_role() = 'Sales Team', false) and (p_owner is null or private.crm_sales_profile(p_owner))))
$fn$;

create or replace function private.crm_contact_visible(p_contact uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select private.crm_user() and exists (select 1 from public.contacts c where c.id = p_contact)
    and private.crm_owner_ok((select crm_owner_id from public.contacts where id = p_contact))
$fn$;

create or replace function private.crm_account_visible(p_account uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select private.crm_user() and exists (select 1 from public.crm_accounts a where a.id = p_account)
    and private.crm_owner_ok((select owner_id from public.crm_accounts where id = p_account))
$fn$;

create or replace function private.crm_opp_visible(p_opp uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select private.crm_user() and exists (select 1 from public.crm_opportunities o where o.id = p_opp and private.crm_owner_ok(o.owner_id))
$fn$;

create or replace function private.viewer_is_demo() returns boolean
language sql stable security definer set search_path = pg_catalog, public, extensions as $fn$
  select coalesce((select p.is_demo from public.profiles p where p.id = private.effective_uid() and p.status = 'active'), false)
$fn$;

create or replace function private.my_contact_id() returns uuid
language sql stable security definer set search_path = pg_catalog, public, extensions as $fn$
  select null::uuid
$fn$;

create or replace function private.linked_agent_roles(pid uuid, d uuid) returns text[]
language sql stable security definer set search_path = pg_catalog, public, extensions as $fn$
  select '{}'::text[]
$fn$;

-- TEST body of private.can_access_deal, read Dec 2 2026. The contact and
-- linked-agent lookups stay empty in this scratch database.
create or replace function private.can_access_deal(d uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, extensions as $fn$
  select private.me_role() is not null and (
    private.is_admin() or private.me_role() in ('Processor', 'Sales Team', 'Transaction Coordinator')
    or (private.me_role() = 'Preprocessor' and exists (select 1 from public.deals x where x.id = d and x.is_demo is not distinct from private.viewer_is_demo()))
    or (private.me_role() in ('Sales Person', 'Sales Team') and exists (select 1 from public.deal_sales_people s where s.deal_id = d and s.sales_id = private.effective_uid()))
    or exists (select 1 from public.deal_participants p where p.deal_id = d and p.contact_id = private.my_contact_id())
    or cardinality(private.linked_agent_roles(private.effective_uid(), d)) > 0)
$fn$;

create or replace function private.crm_deal_scope_all() returns boolean
language sql stable security definer set search_path to 'pg_catalog', 'public', 'extensions' as $function$
  select private.crm_user() and coalesce((select p.is_admin or (p.role in ('Processor', 'Preprocessor', 'Sales Person', 'Sales Team')
      and coalesce((select bool_and(r.allowed) and count(*) = 2 from public.role_module_access r where r.role = p.role and r.module in ('crm', 'crm_all_deals')), false))
    from public.profiles p where p.id = private.effective_uid() and p.status = 'active'), false) $function$;

create or replace function private.crm_deal_visible(d uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select private.crm_user() and private.can_access_deal(d) and (private.crm_deal_scope_all()
    or (coalesce(private.me_role() = 'Sales Person', false) and exists (
      select 1 from public.deal_sales_people s where s.deal_id = d and s.sales_id = private.effective_uid())))
$fn$;

-- TEST body of private.crm_visible_deal_ids, read Dec 2 2026.
create or replace function private.crm_visible_deal_ids()
returns setof uuid
language sql stable security definer set search_path = pg_catalog, public, extensions as $fn$
  -- Caller's flags once; demo/real files separated here so a later DEFINER caller cannot skip it.
  with who as (
    select
      private.crm_user() as crm_user,
      private.crm_deal_scope_all() as scope_all,
      private.me_role() as role,
      private.effective_uid() as uid,
      private.viewer_is_demo() as is_demo
  )
  select d.id
  from public.deals d
  cross join who w
  where w.crm_user
    and d.is_demo = w.is_demo
    and private.can_access_deal(d.id)
    and (w.scope_all or (coalesce(w.role = 'Sales Person', false)
      and exists (select 1 from public.deal_sales_people s where s.deal_id = d.id and s.sales_id = w.uid)))
$fn$;
revoke all on function private.crm_visible_deal_ids() from public, anon;
grant execute on function private.crm_visible_deal_ids() to authenticated;

create or replace function private.crm_need() returns void
language plpgsql stable security definer set search_path = pg_catalog, public, extensions as $fn$
begin
  if not private.crm_user() then
    raise exception 'The CRM is for CLA staff only.' using errcode = '42501';
  end if;
end
$fn$;

create or replace function private.crm_name(p_id uuid) returns text
language sql stable security definer set search_path = pg_catalog, public, extensions as $fn$
  select ''
$fn$;

create or replace function private.crm_today() returns date
language sql stable security definer set search_path = pg_catalog, public, extensions as $fn$
  select current_date
$fn$;

-- TEST body of private.rpc_crm_follow_ups, read Dec 3 2026. No deal gate yet.
create or replace function private.rpc_crm_follow_ups(p_owner uuid default null, p_status text default 'open', p_all boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, extensions
as $rpc_crm_follow_ups$
begin perform private.crm_need();
  return coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('ownerName', coalesce(private.crm_name(a.owner_id), ''), 'open', a.status <> 'Completed', 'overdue', a.status <> 'Completed' and a.due_date < private.crm_today(),
      'reminderDue', a.status <> 'Completed' and a.reminder and a.reminder_at <= (now() at time zone 'America/New_York'),
      'parentName', case a.entity when 'lead' then (select btrim(first_name || ' ' || last_name) from public.crm_leads where id = a.entity_id) when 'contact' then (select btrim(first_name || ' ' || last_name) from public.contacts where id = a.entity_id)
        when 'account' then (select name from public.crm_accounts where id = a.entity_id) else (select name from public.crm_opportunities where id = a.entity_id) end)
    order by (a.status <> 'Completed' and a.due_date < private.crm_today()) desc, a.due_date)
    from public.crm_activities a where a.kind = 'task'
      and (p_status = 'all' or (p_status = 'open' and a.status <> 'Completed') or (p_status = 'done' and a.status = 'Completed' and not a.cancelled) or (p_status = 'cancelled' and a.cancelled))
      and (p_all or a.owner_id = coalesce(p_owner, private.effective_uid()))), '[]'::jsonb); end $rpc_crm_follow_ups$;

create or replace function public.crm_follow_ups(p_owner uuid default null, p_status text default 'open', p_all boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, extensions
as $fn$
begin
  return private.rpc_crm_follow_ups(p_owner, p_status, p_all);
end
$fn$;
revoke all on function private.rpc_crm_follow_ups(uuid, text, boolean) from public, anon;
revoke all on function public.crm_follow_ups(uuid, text, boolean) from public, anon;
grant execute on function private.rpc_crm_follow_ups(uuid, text, boolean) to authenticated;
grant execute on function public.crm_follow_ups(uuid, text, boolean) to authenticated;

create or replace function private.is_viewing_as() returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select exists (select 1 from private.view_as_sessions s
    where s.actor_id = auth.uid() and s.stopped_at is null and s.expires_at > pg_catalog.now())
$fn$;

create or replace function private.view_as_readonly() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $fn$
begin
  if private.is_viewing_as() then
    raise exception 'View as is read-only. Go back to your account to make changes.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end
$fn$;

-- The TEST bodies of crm_entity_visible and crm_note_file_guard are appended
-- by the test script so the bytes match the drift guard.

-- People. Sales Person Pat is on one deal. Sales Person Quinn is on none.
insert into public.profiles (id, email, first_name, last_name, role, is_admin) values
  ('a1111111-1111-4111-8111-111111111111', 'ada@example.test', 'Ada', 'Admin', 'Admin', true),
  ('a2222222-2222-4222-8222-222222222222', 'pat.proc@example.test', 'Pat', 'Processor', 'Processor', false),
  ('a3333333-3333-4333-8333-333333333333', 'sam.sales@example.test', 'Sam', 'Sales', 'Sales Person', false),
  ('a4444444-4444-4444-8444-444444444444', 'quinn.sales@example.test', 'Quinn', 'Sales', 'Sales Person', false),
  ('a5555555-5555-4555-8555-555555555555', 'out@example.test', 'Olive', 'Outside', 'Outside user', false),
  ('a6666666-6666-4666-8666-666666666666', 'sue@example.test', 'Sue', 'Super', 'Super admin', true);
insert into public.role_module_access (role, module, allowed) values
  ('Processor', 'crm', true),
  ('Processor', 'crm_all_deals', true),
  ('Sales Person', 'crm', true),
  ('Sales Team', 'crm', true),
  ('Sales Team', 'crm_all_deals', true);

insert into public.crm_leads (id, owner_id, first_name, last_name) values
  ('c1111111-1111-4111-8111-111111111111', 'a3333333-3333-4333-8333-333333333333', 'Casey', 'Lead');
insert into public.contacts (id, crm_owner_id, first_name, last_name) values
  ('c2222222-2222-4222-8222-222222222222', 'a3333333-3333-4333-8333-333333333333', 'Casey', 'Client');
insert into public.crm_accounts (id, owner_id, name) values
  ('c3333333-3333-4333-8333-333333333333', 'a3333333-3333-4333-8333-333333333333', 'Harbor Realty');
insert into public.deals (id, file_number) values
  ('b1111111-1111-4111-8111-111111111111', 'MD-26-97350'),
  ('b2222222-2222-4222-8222-222222222222', 'MD-26-00000');
insert into public.deal_sales_people (deal_id, sales_id) values
  ('b1111111-1111-4111-8111-111111111111', 'a3333333-3333-4333-8333-333333333333');

insert into public.crm_activities (id, entity, entity_id, kind, subject, body, created_by) values
  ('d1111111-1111-4111-8111-111111111111', 'lead', 'c1111111-1111-4111-8111-111111111111', 'note', 'Lead note', 'Lead note', 'a3333333-3333-4333-8333-333333333333'),
  ('d5555555-5555-4555-8555-555555555555', 'lead', 'c1111111-1111-4111-8111-111111111111', 'task', 'Lead task', 'Call Casey', 'a3333333-3333-4333-8333-333333333333'),
  ('d2222222-2222-4222-8222-222222222222', 'contact', 'c2222222-2222-4222-8222-222222222222', 'note', 'Client note', 'Client note', 'a3333333-3333-4333-8333-333333333333'),
  ('d3333333-3333-4333-8333-333333333333', 'account', 'c3333333-3333-4333-8333-333333333333', 'note', 'Company note', 'Company note', 'a3333333-3333-4333-8333-333333333333');
insert into public.crm_attachments (id, entity, entity_id, name, storage_path, uploaded_by) values
  ('e1111111-1111-4111-8111-111111111111', 'lead', 'c1111111-1111-4111-8111-111111111111', 'lead.txt', 'files/lead.txt', 'a3333333-3333-4333-8333-333333333333'),
  ('e2222222-2222-4222-8222-222222222222', 'contact', 'c2222222-2222-4222-8222-222222222222', 'client.txt', 'files/client.txt', 'a3333333-3333-4333-8333-333333333333'),
  ('e3333333-3333-4333-8333-333333333333', 'account', 'c3333333-3333-4333-8333-333333333333', 'company.txt', 'files/company.txt', 'a3333333-3333-4333-8333-333333333333');

create or replace function private.crm_entity_visible(p_entity text, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, extensions
as $crm_entity_visible_body$
  select case p_entity when 'lead' then private.crm_owner_ok((select owner_id from public.crm_leads where id = p_id)) and exists (select 1 from public.crm_leads where id = p_id)
    when 'contact' then private.crm_contact_visible(p_id) when 'account' then private.crm_account_visible(p_id) when 'opportunity' then private.crm_opp_visible(p_id) else false end $crm_entity_visible_body$;

create or replace function private.crm_note_file_guard()
returns trigger
language plpgsql
volatile
security definer
set search_path = pg_catalog, public, extensions
as $crm_note_file_guard_body$
declare
  note_entity text;
  note_record uuid;
  note_author uuid;
  note_system boolean;
  admin_ok boolean;
begin
  if tg_op <> 'INSERT' then
    raise exception 'Attachments are kept as uploaded; they cannot be changed or deleted.'
      using errcode = 'P0001';
  end if;
  if new.note_id is null then
    if new.storage_path like 'notes/%' then
      raise exception 'A record attachment cannot use a note file path.'
        using errcode = '23514';
    end if;
    return new;
  end if;
  if new.entity not in ('lead', 'contact', 'account') then
    raise exception 'A file on a note belongs to a lead, client, or company.'
      using errcode = 'P0001';
  end if;
  select n.entity, n.entity_id, n.created_by, n.system
    into note_entity, note_record, note_author, note_system
  from public.crm_activities n
  where n.id = new.note_id and n.kind = 'note';
  if note_entity is null or note_entity is distinct from new.entity or note_record is distinct from new.entity_id then
    raise exception 'That file has to be attached to a note on this record.'
      using errcode = 'P0001';
  end if;
  if coalesce(note_system, false) then
    raise exception 'This note was added by the CRM and cannot be changed.'
      using errcode = 'P0001';
  end if;
  if auth.uid() is not null and auth.uid() is distinct from note_author then
    select coalesce(p.is_admin, false) and p.status = 'active' and p.role in ('Admin', 'Super admin')
      into admin_ok
    from public.profiles p
    where p.id = auth.uid();
    if not coalesce(admin_ok, false) then
      raise exception 'Only the person who wrote this note, or an admin, can attach a file to it.'
        using errcode = '42501';
    end if;
  end if;
  if new.storage_path !~ ('^notes/' || new.entity || '/' || new.entity_id::text || '/' || new.note_id::text || '/' || new.id::text || '/[^/]+$') then
    raise exception 'That file was not stored with the note.'
      using errcode = '23514';
  end if;
  return new;
end
$crm_note_file_guard_body$;

drop trigger if exists aaa_view_as_readonly on public.crm_activities;
drop trigger if exists aaa_view_as_readonly on public.crm_attachments;

alter table public.crm_activities enable row level security;
alter table public.crm_attachments enable row level security;
revoke all on public.crm_activities from public, anon, authenticated;
revoke all on public.crm_attachments from public, anon, authenticated;
grant select, insert, update on public.crm_activities to authenticated;
grant select, insert on public.crm_attachments to authenticated;

drop policy if exists crm_acts_select on public.crm_activities;
drop policy if exists crm_acts_insert on public.crm_activities;
drop policy if exists crm_acts_update on public.crm_activities;
drop policy if exists crm_att_select on public.crm_attachments;
drop policy if exists crm_att_insert on public.crm_attachments;
-- Live TEST policies, read on Dec 2 2026. A deal row is not gated here.
-- The migration adds the deal gate. Lead, client, company, and opportunity stay on crm_user().
create policy crm_acts_select on public.crm_activities for select to authenticated
  using (( SELECT private.crm_user() AS crm_user));
create policy crm_acts_insert on public.crm_activities for insert to authenticated
  with check ((( SELECT private.crm_user() AS crm_user) AND (NOT system) AND (( SELECT private.crm_editor() AS crm_editor) OR (owner_id = ( SELECT auth.uid() AS uid)) OR (owner_id IS NULL))));
create policy crm_acts_update on public.crm_activities for update to authenticated
  using ((( SELECT private.crm_user() AS crm_user) AND (( SELECT private.is_admin() AS is_admin) OR (owner_id = ( SELECT auth.uid() AS uid)))))
  with check (( SELECT private.crm_user() AS crm_user));
create policy crm_att_select on public.crm_attachments for select to authenticated
  using (private.crm_entity_visible(entity, entity_id));
create policy crm_att_insert on public.crm_attachments for insert to authenticated
  with check (private.crm_editor() and private.crm_entity_visible(entity, entity_id));


create trigger aaa_view_as_readonly before insert or update or delete on public.crm_activities
  for each row execute function private.view_as_readonly();
create trigger aaa_view_as_readonly before insert or update or delete on public.crm_attachments
  for each row execute function private.view_as_readonly();
create trigger crm_note_file_guard before insert on public.crm_attachments
  for each row execute function private.crm_note_file_guard();
