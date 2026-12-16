-- Scratch schema for DEAL-PARTIES-3. Not applied to TEST or production.
-- The contact guard loaded after this file is the live post-604 body.
-- crm_account_rules is the TEST body (effective_uid), which is what the migration patches.

create schema if not exists auth;
create schema if not exists private;
create schema if not exists extensions;

do $roles$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end
$roles$;

create function auth.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table public.profiles (
  id uuid primary key,
  role text not null,
  status text not null default 'active',
  is_admin boolean not null default false
);

insert into public.profiles (id, role, is_admin) values
  ('11111111-1111-4111-8111-111111111111', 'Processor', false),
  ('22222222-2222-4222-8222-222222222222', 'Preprocessor', false),
  ('33333333-3333-4333-8333-333333333333', 'Transaction Coordinator', false),
  ('44444444-4444-4444-8444-444444444444', 'Admin', true),
  ('55555555-5555-4555-8555-555555555555', 'Outside user', false);

create function private.effective_uid() returns uuid
language sql stable security definer set search_path = public as $$
  select auth.uid()
$$;

create function private.me_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = private.effective_uid() and status = 'active'
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = private.effective_uid() and status = 'active'), false)
$$;

create function private.is_preprocessor() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(private.me_role() = 'Preprocessor', false)
$$;

create function private.is_processor() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(private.me_role() in ('Processor', 'Preprocessor'), false) or private.is_admin()
$$;

create function private.crm_editor() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin or role in ('Sales Person', 'Sales Team')
    from public.profiles where id = private.effective_uid() and status = 'active'), false)
$$;

create function private.office_today() returns date
language sql stable as $$ select current_date $$;

create function private.crm_required(text) returns boolean
language sql stable as $$ select false $$;

create function private.crm_owner_check(p_new uuid, p_old uuid, p_insert boolean) returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if p_insert and p_new is null and private.effective_uid() is not null and not private.is_admin()
     and coalesce(private.me_role() in ('Sales Person', 'Sales Team'), false) then
    p_new := private.effective_uid();
  end if;
  if p_new is not null and p_new is distinct from p_old and not exists (
    select 1 from public.profiles where id = p_new and status = 'active' and role in ('Sales Person', 'Sales Team')
  ) then
    raise exception 'The owner must be an active Sales Person or Sales Team user.' using errcode = 'P0001';
  end if;
  return p_new;
end $$;

create function private.us_state_ok(s text) returns boolean
language sql immutable as $$
  select s = any (array['AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT',
                        'NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY'])
$$;

create function private.crm_company_key(p text) returns text
language plpgsql immutable as $$
declare s text := lower(coalesce(p, '')); t text;
begin
  s := translate(s, 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy');
  s := replace(s, '&', ' and ');
  s := btrim(regexp_replace(regexp_replace(s, '[^a-z0-9]+', ' ', 'g'), '\s+', ' ', 'g'));
  s := regexp_replace(s, '(^| )l l (c|p)(?= |$)', '\1ll\2', 'g');
  s := regexp_replace(s, '^the ', '');
  s := regexp_replace(s, '( (inc|incorporated|llc|l l c|llp|ltd|limited|co|corp|corporation|company|pllc|pc|lp))+$', '');
  t := btrim(regexp_replace(regexp_replace(' ' || s || ' ', ' (inc|incorporated|llc|llp|ltd|corp|corporation|pllc)(?= )', '', 'g'), '\s+', ' ', 'g'));
  return coalesce(nullif(t, ''), s);
end $$;

create table public.crm_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  kind text not null default 'other' check ((kind in ('brokerage', 'lender', 'other')) or kind in ('payoff_lender', 'hoa', 'utility')),
  phone text not null default '',
  website text not null default '',
  city text not null default '',
  state text not null default '' check (state = '' or private.us_state_ok(state)),
  owner_id uuid references public.profiles (id),
  notes text not null default '',
  archived_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  modified_by uuid,
  modified_at timestamptz
);

create unique index crm_accounts_name_uq on public.crm_accounts (lower(btrim(name))) where archived_at is null;
create index crm_accounts_company_key_active_idx
  on public.crm_accounts (private.crm_company_key(name) text_pattern_ops)
  where archived_at is null;

create function private.crm_account_rules() returns trigger
language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $$
declare d public.crm_accounts;
begin
  -- State: required for every write by a signed-in user (the app, CRM functions such as convert); owner-run maintenance with no caller is exempt
  if private.effective_uid() is not null and (tg_op = 'INSERT' or new.state is distinct from old.state or new.name is distinct from old.name) then
    if coalesce(new.state, '') = '' then raise exception 'State is required: pick a US state (or DC).' using errcode = '23514'; end if; end if;
  if tg_op = 'INSERT' or private.crm_company_key(new.name) <> private.crm_company_key(old.name) then
    select * into d from public.crm_accounts a where a.id <> new.id and private.crm_company_key(a.name) = private.crm_company_key(new.name) order by a.archived_at nulls first limit 1;
    if d.id is not null then
      raise exception 'Already in the CRM: % (%)%. Duplicates are not allowed.', d.name, coalesce(nullif(d.state, ''), 'no state'), case when d.archived_at is not null then ' (archived: restore it instead)' else '' end
        using errcode = '23505', detail = 'crm_account:' || d.id::text; end if; end if;
  return new; end $$;

create trigger crm_accounts_janine_rules
  before insert or update on public.crm_accounts
  for each row execute function private.crm_account_rules();

create function private.crm_row_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'CRM records are never deleted; archive them instead.' using errcode = 'P0001';
  end if;
  if private.effective_uid() is not null and tg_table_name = 'crm_accounts' then
    if tg_op = 'INSERT' and coalesce(private.is_admin(), false) is not true and not private.crm_editor()
       and new.owner_id is not null and new.owner_id is distinct from auth.uid() then
      raise exception 'Only the owner or an admin can change this record.' using errcode = '42501';
    end if;
  end if;
  if tg_table_name = 'crm_accounts' then
    new.owner_id := private.crm_owner_check(new.owner_id, case when tg_op = 'UPDATE' then old.owner_id end, tg_op = 'INSERT');
    if tg_op = 'INSERT' then
      new.created_by := coalesce(private.effective_uid(), new.created_by);
    end if;
  end if;
  return new;
end $$;

create trigger crm_accounts_guard
  before insert or update or delete on public.crm_accounts
  for each row execute function private.crm_row_guard();

create function private.crm_readonly_guard() returns trigger
language plpgsql security definer
set search_path = pg_catalog, public, extensions as $$
begin
  if coalesce(current_setting('crm.spawn', true), '') = '1' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if private.effective_uid() is null or private.crm_editor() then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'INSERT' and tg_table_name = 'crm_accounts' and new.owner_id is null
     and coalesce(private.is_processor(), false) and not coalesce(private.is_preprocessor(), false) then
    return new;
  end if;
  raise exception 'You have read-only access to the CRM.' using errcode = '42501';
end $$;

create trigger crm_accounts_readonly
  before insert or update or delete on public.crm_accounts
  for each row execute function private.crm_readonly_guard();

create table public.crm_picklist_options (
  list_key text not null,
  value text not null,
  label text not null,
  retired boolean not null default false,
  position integer not null default 0,
  modified_by uuid references public.profiles (id),
  modified_at timestamptz not null default now(),
  primary key (list_key, value)
);
-- As on TEST (supabase/migrations/20261105222924_crm_settings.sql): labels are unique per list.
create unique index crm_picklist_options_label_idx on public.crm_picklist_options (list_key, lower(label));

-- TEST's settings guard on crm_picklist_options (crm_picklist_options_guard). It refuses every
-- delete, so a rollback that deletes an option fails here as it would on TEST.
-- Body: supabase/baseline/test_schema.sql (current TEST body, effective_uid); trigger:
-- supabase/migrations/20261105222924_crm_settings.sql.
create function private.crm_locked_option(k text, v text) returns boolean language sql immutable as $$
  select (k, v) in (('relationshipStatus', 'Converted/Current Client'), ('taskStatus', 'Not Started'), ('taskStatus', 'Completed'), ('oppStage', 'New'), ('accountKind', 'other')) $$;

create function private.crm_settings_guard() returns trigger
language plpgsql security definer set search_path = 'pg_catalog', 'public', 'extensions' as $$
declare v_field uuid;
begin
  if tg_op = 'DELETE' then raise exception 'CRM settings are never deleted; retire the option or delete (hide) the field instead.' using errcode = 'P0001'; end if;
  if tg_table_name = 'crm_picklist_options' then
    new.label := btrim(new.label); new.modified_by := coalesce(private.effective_uid(), new.modified_by); new.modified_at := now();
    if tg_op = 'INSERT' then
      if new.list_key like 'cf:%' then v_field := substr(new.list_key, 4)::uuid;
        if not exists (select 1 from public.crm_custom_fields where id = v_field and type in ('dropdown', 'multiselect', 'radio')) then raise exception 'That dropdown field does not exist.' using errcode = 'P0002'; end if; end if;
      if (select count(*) from public.crm_picklist_options where list_key = new.list_key) >= 100 then raise exception 'A list can have at most 100 options.' using errcode = 'P0001'; end if;
      if new.position = 0 then new.position := coalesce((select max(position) from public.crm_picklist_options where list_key = new.list_key), 0) + 10; end if;
    else
      if (new.list_key, new.value) is distinct from (old.list_key, old.value) then raise exception 'An option''s stored value never changes; rename its label instead.' using errcode = 'P0001'; end if;
      if new.retired and not old.retired then
        if private.crm_locked_option(new.list_key, new.value) then raise exception '"%" cannot be retired: the CRM depends on it.', old.label using errcode = 'P0001'; end if;
        if not exists (select 1 from public.crm_picklist_options where list_key = new.list_key and value <> new.value and not retired) then
          raise exception 'Each list keeps at least one active option.' using errcode = 'P0001'; end if; end if;
    end if;
  elsif tg_table_name = 'crm_custom_fields' then
    new.label := btrim(new.label); new.modified_by := coalesce(private.effective_uid(), new.modified_by); new.modified_at := now();
    if tg_op = 'INSERT' then new.created_by := coalesce(private.effective_uid(), new.created_by); new.created_at := now();
      if (select count(*) from public.crm_custom_fields where entity = new.entity) >= 50 then raise exception 'At most 50 custom fields per record type.' using errcode = 'P0001'; end if;
      if new.position = 0 then new.position := coalesce((select max(position) from public.crm_custom_fields where entity = new.entity), 0) + 10; end if;
    elsif (new.entity, new.type) is distinct from (old.entity, old.type) then raise exception 'A field''s record type and field type never change (stored values depend on them); add a new field instead.' using errcode = 'P0001'; end if;
  else
    new.modified_by := coalesce(private.effective_uid(), new.modified_by); new.modified_at := now();
  end if;
  return new; end $$;

create trigger crm_picklist_options_guard before insert or update or delete on public.crm_picklist_options
  for each row execute function private.crm_settings_guard();

insert into public.crm_picklist_options (list_key, value, label, position) values
  ('accountKind', 'brokerage', 'Brokerage', 10),
  ('accountKind', 'lender', 'Lender', 20),
  -- TEST's label: 'other' was renamed to 'Mortgage Company' on Nov 6 2026.
  ('accountKind', 'other', 'Mortgage Company', 30),
  ('accountKind', 'payoff_lender', 'Payoff lender', 40),
  ('accountKind', 'hoa', 'HOA', 50),
  ('accountKind', 'utility', 'Utility', 60);

create function private.crm_option_active(k text, v text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.crm_picklist_options
    where list_key = k and value = v and not retired
  )
$$;

-- Stand-in for public.crm_mass_update: only the company type list the migration patches.
create function public.crm_mass_update(p_module text, p_filter jsonb, p_field text, p_value text, p_ids uuid[] default null)
returns jsonb language plpgsql as $$
declare field text := p_field; val text := p_value; kind text := 'pick';
begin
  if kind = 'pick' and not (
    (field = 'state' and val in ('MD','VA','DC','FL'))
    or (field = 'kind' and val in ('brokerage', 'lender', 'payoff_lender', 'hoa', 'utility', 'other'))
  ) then raise exception 'Choose a value from the list.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;

create function private.zz_test_kind_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not private.crm_option_active('accountKind', new.kind) then
    raise exception 'Pick a Company Type from the list.' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger crm_accounts_zz_settings
  before insert or update on public.crm_accounts
  for each row execute function private.zz_test_kind_check();

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid,
  first_name text not null default '',
  last_name text not null default '',
  email text not null default '',
  phone text not null default '',
  company text not null default '',
  contact_type text,
  lender_role text,
  created_by uuid,
  created_at timestamptz not null default now(),
  account_id uuid references public.crm_accounts (id),
  crm_owner_id uuid,
  crm_stage text,
  last_contacted_on date,
  tags text[] not null default '{}',
  crm_notes text not null default '',
  crm_lead_id uuid,
  crm_archived_at timestamptz,
  role_in_company text not null default '',
  title text not null default '',
  mobile text not null default '',
  assistant text not null default '',
  asst_phone text not null default '',
  agent_split numeric(5,2),
  license_no text not null default '',
  sales_volume_last_year numeric(16,2),
  deals_closed_last_year integer,
  zillow_url text not null default '',
  crm_street text not null default '',
  crm_city text not null default '',
  crm_state text not null default '',
  crm_zip text not null default '',
  crm_county text not null default '',
  links jsonb not null default '{}',
  lead_source text not null default '',
  relationship_status text,
  custom jsonb not null default '{}',
  constraint contacts_contact_type_check check (contact_type is null or contact_type in ('realtor', 'lender', 'buyer_seller', 'agent_tc')),
  constraint contacts_lender_role_chk check (lender_role is null or lender_role in ('loan_officer', 'lender_tc', 'mortgage_broker'))
);

create table public.other_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  company_type text not null,
  phone text not null default '',
  fax text not null default '',
  address text not null default '',
  management_company_id uuid,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint other_companies_rules check (
    char_length(btrim(name)) between 1 and 120
    and company_type in ('hoa', 'hoaMgmt', 'utility', 'grLeaseholder', 'payoffLender', 'otherCompany')
    and char_length(phone) <= 40 and char_length(fax) <= 40 and char_length(address) <= 200
    and management_company_id is distinct from id
  )
);

create function private.company_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then raise exception 'Companies are never deleted.' using errcode = 'P0001'; end if;
  if tg_op = 'INSERT' then new.created_by := auth.uid(); new.created_at := now(); end if;
  if tg_op = 'UPDATE' and (new.created_by is distinct from old.created_by or new.created_at <> old.created_at or new.company_type <> old.company_type) then
    raise exception 'Who created a company, and its type, never change.' using errcode = 'P0001';
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;

create trigger other_companies_guard
  before insert or update or delete on public.other_companies
  for each row execute function private.company_guard();

grant usage on schema public to authenticated, anon;
grant select, insert, update on public.contacts, public.crm_accounts, public.other_companies to authenticated;
