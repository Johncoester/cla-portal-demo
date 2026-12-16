-- DEAL-PARTIES-3, tracker row 551. A saved file contact or other company is linked
-- to the CRM company with the same normalized name, or a new CRM company is added.
-- The contact guard is not changed. No policy is changed. No backfill.
-- A blank State is allowed only on rows this link inserts. That exemption is marked
-- in private.crm_account_rules. Janine confirmed it on Dec 16 2026 (Gmail msg 1a27ffba86c2ac0f).
-- Adds the company type mortgage_company ("Mortgage Company") to the kind check, the
-- Company Type list, and the mass update type check. Mortgage broker contacts link as
-- mortgage_company. Ground rent and other company do not link (item 5 pending Janine).
-- NOT applied by this commit. TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261216140000_deal_parties_3_crm_company_link.sql

begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, public;

create temp table deal_parties_3_freeze (
  guard_md5 text not null
);

insert into deal_parties_3_freeze (guard_md5)
select md5(pg_get_functiondef('private.contacts_crm_guard()'::regprocedure));

create temp table deal_parties_3_policies as
select schemaname, tablename, policyname,
       coalesce(qual, '') as qual, coalesce(with_check, '') as with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('contacts', 'crm_accounts', 'other_companies');

do $drift$
declare
  def text;
  src text;
  n int;
  needle text := $n$if coalesce(new.state, '') = '' then raise exception 'State is required: pick a US state (or DC).' using errcode = '23514'; end if;$n$;
begin
  if to_regclass('public.contacts') is null or to_regclass('public.crm_accounts') is null
     or to_regclass('public.other_companies') is null then
    raise exception 'drift: contacts, crm_accounts, or other_companies is missing';
  end if;
  if to_regprocedure('private.contacts_crm_guard()') is null then
    raise exception 'drift: private.contacts_crm_guard() is missing';
  end if;
  if to_regprocedure('private.crm_account_rules()') is null then
    raise exception 'drift: private.crm_account_rules() is missing';
  end if;
  if to_regprocedure('private.crm_company_key(text)') is null then
    raise exception 'drift: private.crm_company_key(text) is missing';
  end if;
  if to_regprocedure('private.is_processor()') is null
     or to_regprocedure('private.is_preprocessor()') is null
     or to_regprocedure('private.crm_editor()') is null
     or to_regprocedure('private.effective_uid()') is null then
    raise exception 'drift: a company link role helper is missing';
  end if;
  if to_regclass('public.crm_accounts_company_key_active_idx') is null then
    raise exception 'drift: crm_accounts_company_key_active_idx is missing';
  end if;
  if pg_get_indexdef('public.crm_accounts_company_key_active_idx'::regclass) not like '%crm_company_key%'
     or pg_get_indexdef('public.crm_accounts_company_key_active_idx'::regclass) not like '%archived_at IS NULL%' then
    raise exception 'drift: company key index is %', pg_get_indexdef('public.crm_accounts_company_key_active_idx'::regclass);
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'crm_accounts' and column_name = 'created_by_link'
  ) then
    raise exception 'drift: crm_accounts.created_by_link already exists';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'other_companies' and column_name = 'crm_account_id'
  ) then
    raise exception 'drift: other_companies.crm_account_id already exists';
  end if;
  if exists (
    select 1 from pg_trigger
    where not tgisinternal
      and (
        (tgrelid = 'public.contacts'::regclass and tgname = 'contacts_crm_link')
        or (tgrelid = 'public.other_companies'::regclass and tgname = 'other_companies_crm_link')
        or (tgrelid = 'public.crm_accounts'::regclass and tgname = 'crm_accounts_link_flag')
      )
  ) or to_regprocedure('private.crm_link_account(text,text)') is not null then
    raise exception 'drift: a company link object already exists';
  end if;
  perform 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'contacts' and column_name = 'company' and data_type = 'text';
  if not found then raise exception 'drift: contacts.company text is missing'; end if;
  perform 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'contacts' and column_name = 'contact_type' and data_type = 'text';
  if not found then raise exception 'drift: contacts.contact_type text is missing'; end if;
  perform 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'contacts' and column_name = 'lender_role' and data_type = 'text';
  if not found then raise exception 'drift: contacts.lender_role text is missing'; end if;
  perform 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'contacts' and column_name = 'account_id' and data_type = 'uuid';
  if not found then raise exception 'drift: contacts.account_id uuid is missing'; end if;
  perform 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'crm_accounts' and column_name = 'owner_id' and is_nullable = 'YES';
  if not found then raise exception 'drift: crm_accounts.owner_id is not nullable'; end if;
  perform 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'crm_accounts' and column_name = 'state' and is_nullable = 'NO';
  if not found then raise exception 'drift: crm_accounts.state must be not null'; end if;

  select pg_get_constraintdef(oid) into def from pg_constraint where conname = 'contacts_contact_type_check';
  if def is null or def not like '%realtor%' or def not like '%lender%'
     or def not like '%buyer_seller%' or def not like '%agent_tc%' then
    raise exception 'drift: contacts_contact_type_check is %', def;
  end if;
  select pg_get_constraintdef(oid) into def from pg_constraint where conname = 'contacts_lender_role_chk';
  if def is null or def not like '%loan_officer%' or def not like '%lender_tc%'
     or def not like '%mortgage_broker%' then
    raise exception 'drift: contacts_lender_role_chk is %', def;
  end if;
  select pg_get_constraintdef(oid) into def from pg_constraint where conname = 'other_companies_rules';
  if def is null or def not like '%payoffLender%' or def not like '%hoaMgmt%'
     or def not like '%grLeaseholder%' or def not like '%otherCompany%'
     or def not like '%utility%' then
    raise exception 'drift: other_companies_rules is %', def;
  end if;
  if exists (
    select 1 from pg_constraint c
    where c.conrelid = 'public.crm_accounts'::regclass and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ~* '\mkind\M'
      and (pg_get_constraintdef(c.oid) !~* 'brokerage'
        or pg_get_constraintdef(c.oid) !~* '''lender'''
        or pg_get_constraintdef(c.oid) !~* 'payoff_lender'
        or pg_get_constraintdef(c.oid) !~* '''hoa'''
        or pg_get_constraintdef(c.oid) !~* 'utility'
        or pg_get_constraintdef(c.oid) !~* '''other''')
  ) then
    raise exception 'drift: a crm_accounts kind check does not allow every link kind';
  end if;
  if to_regprocedure('private.crm_option_active(text,text)') is not null then
    if not private.crm_option_active('accountKind', 'brokerage')
       or not private.crm_option_active('accountKind', 'lender')
       or not private.crm_option_active('accountKind', 'payoff_lender')
       or not private.crm_option_active('accountKind', 'hoa')
       or not private.crm_option_active('accountKind', 'utility')
       or not private.crm_option_active('accountKind', 'other') then
      raise exception 'drift: a link company type is not an active CRM list value';
    end if;
  end if;

  src := pg_get_functiondef('private.crm_account_rules()'::regprocedure);
  if position('created_by_link' in src) > 0 then
    raise exception 'drift: crm_account_rules already mentions created_by_link';
  end if;
  n := (length(src) - length(replace(src, needle, ''))) / length(needle);
  if n <> 1 then
    raise exception 'drift: crm_account_rules state check occurs % times', n;
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgname = 'contacts_crm_guard' and tgrelid = 'public.contacts'::regclass and not tgisinternal
  ) then
    raise exception 'drift: trigger contacts_crm_guard is missing';
  end if;
end
$drift$;


-- Company type Mortgage Company (Janine, Dec 16 2026). Same pattern as the
-- company lookup migration: a simple allowed-value check gains the new value,
-- and the old definition is kept in the constraint comment for the rollback.
-- The Company Type list gains mortgage_company so the screens offer and filter it.
do $kinds$
declare
  r record;
  old_def text;
  old_cmt text;
  body text;
begin
  for r in
    select c.oid, c.conname, pg_get_constraintdef(c.oid) as def
    from pg_constraint c
    where c.conrelid = 'public.crm_accounts'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ~* '\mkind\M'
      and pg_get_constraintdef(c.oid) ~* '\m(any|in)\M'
  loop
    if r.def ~* 'mortgage_company' then
      continue;
    end if;
    -- A comment already on the check (for example ff030-kind-prev from the company
    -- lookup migration) is left alone. The rollback then removes the added clause.
    old_def := r.def;
    old_cmt := pg_catalog.obj_description(r.oid, 'pg_constraint');
    body := btrim(regexp_replace(old_def, '^\s*CHECK\s*', '', 'i'));
    execute format('alter table public.crm_accounts drop constraint %I', r.conname);
    execute format(
      'alter table public.crm_accounts add constraint %I check ((%s) or kind in (''mortgage_company''))',
      r.conname, body);
    if old_cmt is null then
      execute format(
        'comment on constraint %I on public.crm_accounts is %L',
        r.conname, 'dp3-kind-prev:' || old_def);
    else
      execute format(
        'comment on constraint %I on public.crm_accounts is %L',
        r.conname, old_cmt);
    end if;
  end loop;

  if exists (
    select 1 from pg_constraint c
    where c.conrelid = 'public.crm_accounts'::regclass and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ~* '\mkind\M'
      and pg_get_constraintdef(c.oid) !~* 'mortgage_company'
  ) then
    raise exception 'drift: a crm_accounts kind check is not a simple list and cannot gain mortgage_company';
  end if;

  if to_regclass('public.crm_picklist_options') is not null then
    -- On TEST the Company Type 'other' was renamed to "Mortgage Company" (Nov 6 2026).
    -- Janine confirmed on Dec 16 2026, 3:12 PM ET, that it goes back to "Other".
    -- Done before the insert below: crm_picklist_options_label_idx is unique on
    -- (list_key, lower(label)), so the new "Mortgage Company" option cannot be added
    -- while 'other' still carries that label. Only the label changes; retired and
    -- position stay, and the settings guard stamps modified_by/modified_at.
    -- A marker in the table comment records that this migration made the rename, so the
    -- rollback puts "Mortgage Company" back only in that case.
    if exists (
      select 1 from public.crm_picklist_options
      where list_key = 'accountKind' and value = 'other' and label = 'Mortgage Company'
    ) then
      update public.crm_picklist_options
      set label = 'Other'
      where list_key = 'accountKind' and value = 'other' and label = 'Mortgage Company';
      execute format('comment on table public.crm_picklist_options is %L',
        concat_ws(' ', obj_description('public.crm_picklist_options'::regclass, 'pg_class'), 'dp3-other-label-restored'));
    end if;
    insert into public.crm_picklist_options (list_key, value, label, retired, position)
    select 'accountKind', 'mortgage_company', 'Mortgage Company', false,
           coalesce((select max(o.position) from public.crm_picklist_options o where o.list_key = 'accountKind'), 0) + 1
    where not exists (
      select 1 from public.crm_picklist_options o
      where o.list_key = 'accountKind' and o.value = 'mortgage_company'
    );
    -- The rollback retires this option instead of deleting it (the settings guard refuses
    -- deletes). Re-applying after a rollback makes the kept row active again.
    update public.crm_picklist_options
    set retired = false
    where list_key = 'accountKind' and value = 'mortgage_company' and retired;
  end if;
end
$kinds$;

-- Mass update of Company type has its own fixed list. Add mortgage_company there too.
-- The function body is patched in place, so nothing else in it changes.
do $mass$
declare
  src text;
  n int;
  old_list text := $n$(field = 'kind' and val in ('brokerage', 'lender', 'payoff_lender', 'hoa', 'utility', 'other'))$n$;
  new_list text := $n$(field = 'kind' and val in ('brokerage', 'lender', 'mortgage_company', 'payoff_lender', 'hoa', 'utility', 'other'))$n$;
begin
  if to_regprocedure('public.crm_mass_update(text,jsonb,text,text,uuid[])') is null then
    return;
  end if;
  src := pg_get_functiondef('public.crm_mass_update(text,jsonb,text,text,uuid[])'::regprocedure);
  if position(new_list in src) > 0 then
    return;
  end if;
  n := (length(src) - length(replace(src, old_list, ''))) / length(old_list);
  if n <> 1 then
    raise exception 'drift: mass update company type list occurs % times', n;
  end if;
  execute replace(src, old_list, new_list);
end
$mass$;

-- Rows this link creates. Clients cannot set or change it (trigger below).
-- PENDING the CRM user's confirmation. Drop this column and the state exemption
-- together if they say a link must still pick a state. Existing rows are not updated.
alter table public.crm_accounts
  add column created_by_link boolean not null default false;

comment on column public.crm_accounts.created_by_link is
  'True only when DEAL-PARTIES-3 inserted the row from a portal contact or other company. Pending CRM confirmation. Clients cannot set or change it.';

-- DEAL-PARTIES-3 state exemption. Isolated so it can be removed with the column.
-- Blank State stays refused for every other signed-in write.
do $patch$
declare
  src text;
  needle text := $n$if coalesce(new.state, '') = '' then raise exception 'State is required: pick a US state (or DC).' using errcode = '23514'; end if;$n$;
  repl text := $n$if coalesce(new.state, '') = '' and coalesce(new.created_by_link, false) is not true then raise exception 'State is required: pick a US state (or DC).' using errcode = '23514'; end if; /* DEAL-PARTIES-3 state exemption: blank State only when created_by_link is true. Pending CRM confirmation. Remove with crm_accounts.created_by_link. Does not copy a property state. */$n$;
begin
  src := pg_get_functiondef('private.crm_account_rules()'::regprocedure);
  execute replace(src, needle, repl);
end
$patch$;

alter table public.other_companies
  add column crm_account_id uuid references public.crm_accounts (id);

comment on column public.other_companies.crm_account_id is
  'CRM company linked when this other company was saved. Null on rows saved before DEAL-PARTIES-3. No backfill.';

create index other_companies_crm_account_idx on public.other_companies (crm_account_id);

-- Find an active company by the partial key index, else an archived one.
-- Insert only when neither exists, so crm_account_rules' duplicate check does not raise.
-- SECURITY DEFINER so the insert is not the signed-in role. search_path is empty.
-- Execute is revoked from client roles. The triggers below call it.
create function private.crm_link_account(p_name text, p_kind text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_name text;
  v_kind text;
  v_key text;
  v_id uuid;
begin
  v_name := pg_catalog.btrim(coalesce(p_name, ''::text));
  v_kind := pg_catalog.btrim(coalesce(p_kind, ''::text));
  if v_name = '' or pg_catalog.char_length(v_name) > 160 then
    raise exception 'Company name cannot be linked.' using errcode = '22023';
  end if;
  if v_kind not in ('brokerage', 'lender', 'mortgage_company', 'payoff_lender', 'hoa', 'utility', 'other') then
    raise exception 'Company type cannot be linked.' using errcode = '22023';
  end if;
  v_key := private.crm_company_key(v_name);
  if v_key = '' then
    raise exception 'Company name cannot be linked.' using errcode = '22023';
  end if;

  -- Active match. The predicate matches crm_accounts_company_key_active_idx
  -- (private.crm_company_key(name) text_pattern_ops WHERE archived_at IS NULL).
  select a.id into v_id
  from public.crm_accounts a
  where a.archived_at is null
    and private.crm_company_key(a.name) = v_key
  order by a.id
  limit 1;

  if v_id is null then
    select a.id into v_id
    from public.crm_accounts a
    where a.archived_at is not null
      and private.crm_company_key(a.name) = v_key
    order by a.archived_at desc, a.id
    limit 1;
  end if;
  if v_id is not null then
    return v_id;
  end if;

  begin
    -- State is blank on purpose. The property state is not read and not copied.
    insert into public.crm_accounts (name, kind, state, owner_id, created_by, created_by_link)
    values (v_name, v_kind, '', null, private.effective_uid(), true)
    returning id into v_id;
  exception
    when unique_violation then
      select a.id into v_id
      from public.crm_accounts a
      where private.crm_company_key(a.name) = v_key
      order by a.archived_at nulls first, a.id
      limit 1;
      if v_id is null then
        raise;
      end if;
  end;
  return v_id;
end
$fn$;

comment on function private.crm_link_account(text, text) is
  'Active CRM company for the normalized name, else the archived one, else a new row with owner_id null, a blank state, and created_by_link true. Does not read a deal.';

create function private.contacts_crm_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_kind text;
begin
  if tg_op is null or tg_relid is distinct from 'public.contacts'::regclass then
    return null;
  end if;
  -- Once per save. Not a policy helper. A Preprocessor or a Transaction Coordinator
  -- is not a processor-who-can-add and is not a CRM editor, so their save is unchanged.
  if not (
    ((select private.is_processor()) and not (select private.is_preprocessor()))
    or (select private.crm_editor())
  ) then
    return new;
  end if;
  if pg_catalog.btrim(coalesce(new.company, ''::text)) = '' then
    return new;
  end if;
  -- realtor -> brokerage. mortgage_broker -> mortgage_company (Janine, Dec 16 2026).
  -- lender, and lender_role loan_officer / lender_tc, -> lender. Buyer/seller
  -- and agent_tc are not company-bearing.
  v_kind := case
    when new.contact_type in ('buyer_seller', 'agent_tc') then null
    when new.contact_type = 'realtor' then 'brokerage'
    when new.lender_role = 'mortgage_broker' then 'mortgage_company'
    when new.contact_type = 'lender'
      or new.lender_role in ('loan_officer', 'lender_tc') then 'lender'
    else null
  end;
  if v_kind is null then
    return new;
  end if;
  begin
    new.account_id := private.crm_link_account(pg_catalog.btrim(new.company), v_kind);
  exception
    when others then
      raise warning 'deal-parties-3: company link skipped (contacts %): %', new.id, sqlerrm;
  end;
  return new;
end
$fn$;

comment on function private.contacts_crm_link() is
  'BEFORE INSERT or UPDATE OF company, contact_type. Sets NEW.account_id. Named contacts_crm_link so it sorts after contacts_crm_guard. A failure warns and does not block the save.';

create function private.other_companies_crm_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_kind text;
begin
  if tg_op is distinct from 'INSERT' or tg_relid is distinct from 'public.other_companies'::regclass then
    if tg_op is null then return null; end if;
    return new;
  end if;
  if not (
    ((select private.is_processor()) and not (select private.is_preprocessor()))
    or (select private.crm_editor())
  ) then
    return new;
  end if;
  if pg_catalog.btrim(coalesce(new.name, ''::text)) = '' then
    return new;
  end if;
  -- grLeaseholder and otherCompany do not link or create a CRM company.
  -- Item 5 pending Janine's clarification (she said No to saving them as Other).
  v_kind := case new.company_type
    when 'payoffLender' then 'payoff_lender'
    when 'hoa' then 'hoa'
    when 'hoaMgmt' then 'hoa'
    when 'utility' then 'utility'
    else null
  end;
  if v_kind is null then
    return new;
  end if;
  begin
    new.crm_account_id := private.crm_link_account(pg_catalog.btrim(new.name), v_kind);
  exception
    when others then
      raise warning 'deal-parties-3: company link skipped (other_companies %): %', new.id, sqlerrm;
  end;
  return new;
end
$fn$;

comment on function private.other_companies_crm_link() is
  'BEFORE INSERT on other_companies. Sets NEW.crm_account_id from the same find-or-create. A failure warns and does not block the save.';

-- Invoker on purpose: current_user stays the role that issued the statement.
-- The link insert runs as the owner of private.crm_link_account, so it is allowed
-- to set the flag. A signed-in client (authenticated or anon) is not.
-- Table GRANT still covers the column, so a column revoke would not stop a client.
create function private.crm_account_link_flag()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
begin
  if tg_op is null or tg_relid is distinct from 'public.crm_accounts'::regclass then
    return null;
  end if;
  if pg_catalog.current_user() in ('authenticated', 'anon') then
    if tg_op = 'INSERT' and coalesce(new.created_by_link, false) then
      raise exception 'You cannot mark a company as created by a link.' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and new.created_by_link is distinct from old.created_by_link then
      raise exception 'You cannot change how a company was created.' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end
$fn$;

comment on function private.crm_account_link_flag() is
  'Refuses authenticated and anon setting or changing crm_accounts.created_by_link. Does not read a session setting.';

-- Sorts after contacts_crm_guard, so the guard never sees the account_id this sets.
create trigger contacts_crm_link
  before insert or update of company, contact_type
  on public.contacts
  for each row
  execute function private.contacts_crm_link();

create trigger other_companies_crm_link
  before insert
  on public.other_companies
  for each row
  execute function private.other_companies_crm_link();

create trigger crm_accounts_link_flag
  before insert or update
  on public.crm_accounts
  for each row
  execute function private.crm_account_link_flag();

revoke all on function private.crm_link_account(text, text) from public, anon, authenticated;
revoke all on function private.contacts_crm_link() from public, anon, authenticated;
revoke all on function private.other_companies_crm_link() from public, anon, authenticated;
revoke all on function private.crm_account_link_flag() from public, anon, authenticated;

do $readback$
declare
  src text;
  def text;
  got_md5 text;
  repl_mark text := 'DEAL-PARTIES-3 state exemption';
begin
  select f.guard_md5 into got_md5 from deal_parties_3_freeze f;
  if md5(pg_get_functiondef('private.contacts_crm_guard()'::regprocedure)) is distinct from got_md5 then
    raise exception 'readback: private.contacts_crm_guard() changed';
  end if;
  src := pg_get_functiondef('private.crm_account_rules()'::regprocedure);
  if position(repl_mark in src) = 0
     or position('coalesce(new.created_by_link, false) is not true' in src) = 0 then
    raise exception 'readback: state exemption is missing from crm_account_rules';
  end if;
  if position('if coalesce(new.state, '''') = '''' then raise exception ''State is required: pick a US state (or DC).''' in src) > 0 then
    raise exception 'readback: the old state check is still in crm_account_rules';
  end if;
  if (select prosecdef from pg_proc where oid = 'private.crm_link_account(text,text)'::regprocedure) is not true then
    raise exception 'readback: crm_link_account is not security definer';
  end if;
  if (select prosecdef from pg_proc where oid = 'private.contacts_crm_link()'::regprocedure) is not true
     or (select prosecdef from pg_proc where oid = 'private.other_companies_crm_link()'::regprocedure) is not true then
    raise exception 'readback: a link trigger function is not security definer';
  end if;
  if (select prosecdef from pg_proc where oid = 'private.crm_account_link_flag()'::regprocedure) is true then
    raise exception 'readback: the flag guard must stay security invoker';
  end if;
  if (select proconfig::text from pg_proc where oid = 'private.crm_link_account(text,text)'::regprocedure) not like '%search_path=%'
     or (select proconfig::text from pg_proc where oid = 'private.contacts_crm_link()'::regprocedure) not like '%search_path=%'
     or (select proconfig::text from pg_proc where oid = 'private.other_companies_crm_link()'::regprocedure) not like '%search_path=%'
     or (select proconfig::text from pg_proc where oid = 'private.crm_account_link_flag()'::regprocedure) not like '%search_path=%' then
    raise exception 'readback: a link function search_path is not pinned';
  end if;
  if has_function_privilege('public', 'private.crm_link_account(text,text)', 'execute')
     or has_function_privilege('anon', 'private.crm_link_account(text,text)', 'execute')
     or has_function_privilege('authenticated', 'private.crm_link_account(text,text)', 'execute') then
    raise exception 'readback: crm_link_account is still executable by a client role';
  end if;
  if has_function_privilege('public', 'private.contacts_crm_link()', 'execute')
     or has_function_privilege('anon', 'private.contacts_crm_link()', 'execute')
     or has_function_privilege('authenticated', 'private.contacts_crm_link()', 'execute')
     or has_function_privilege('authenticated', 'private.crm_account_link_flag()', 'execute') then
    raise exception 'readback: a trigger function is still executable by a client role';
  end if;
  if pg_get_functiondef('private.crm_link_account(text,text)'::regprocedure) ~* 'public\.deals'
     or pg_get_functiondef('private.contacts_crm_link()'::regprocedure) ~* 'set_config'
     or pg_get_functiondef('private.crm_link_account(text,text)'::regprocedure) ~* 'set_config'
     or pg_get_functiondef('private.crm_account_link_flag()'::regprocedure) ~* 'set_config' then
    raise exception 'readback: a link function reads a deal or a session setting';
  end if;

  select pg_get_triggerdef(t.oid) into def
  from pg_trigger t
  where t.tgname = 'contacts_crm_link' and t.tgrelid = 'public.contacts'::regclass and not t.tgisinternal;
  if def is null or def not ilike '%before insert or update of company, contact_type%'
     or def not ilike '%private.contacts_crm_link%' then
    raise exception 'readback: contacts_crm_link is %', def;
  end if;
  if exists (
    select 1 from pg_trigger t
    where t.tgrelid = 'public.contacts'::regclass and not t.tgisinternal
      and (t.tgtype & 2) = 2 and (t.tgtype & 16) = 16
      and t.tgname > 'contacts_crm_guard' and t.tgname < 'contacts_crm_link'
  ) then
    raise exception 'readback: a BEFORE UPDATE trigger sorts between the guard and the link';
  end if;
  select pg_get_triggerdef(t.oid) into def
  from pg_trigger t
  where t.tgname = 'other_companies_crm_link' and t.tgrelid = 'public.other_companies'::regclass and not t.tgisinternal;
  if def is null or def not ilike '%before insert%' or def not ilike '%private.other_companies_crm_link%' then
    raise exception 'readback: other_companies_crm_link is %', def;
  end if;

  if exists (
    select 1 from deal_parties_3_policies f
    full join (
      select schemaname, tablename, policyname, coalesce(qual, '') as qual, coalesce(with_check, '') as with_check
      from pg_policies
      where schemaname = 'public' and tablename in ('contacts', 'crm_accounts', 'other_companies')
    ) n using (schemaname, tablename, policyname, qual, with_check)
    where f.policyname is null or n.policyname is null
  ) then
    raise exception 'readback: a policy on contacts, crm_accounts, or other_companies changed';
  end if;

  if (select is_nullable from information_schema.columns
      where table_schema = 'public' and table_name = 'other_companies' and column_name = 'crm_account_id')
     is distinct from 'YES' then
    raise exception 'readback: other_companies.crm_account_id is not nullable';
  end if;
  if (select column_default from information_schema.columns
      where table_schema = 'public' and table_name = 'crm_accounts' and column_name = 'created_by_link')
     is distinct from 'false' then
    raise exception 'readback: created_by_link default is not false';
  end if;

  if exists (
    select 1 from pg_constraint c
    where c.conrelid = 'public.crm_accounts'::regclass and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ~* '\mkind\M'
      and pg_get_constraintdef(c.oid) !~* 'mortgage_company'
  ) then
    raise exception 'readback: a crm_accounts kind check does not allow mortgage_company';
  end if;
  if to_regclass('public.crm_picklist_options') is not null and not exists (
    select 1 from public.crm_picklist_options
    where list_key = 'accountKind' and value = 'mortgage_company' and not retired
  ) then
    raise exception 'readback: Mortgage Company is not an active Company Type';
  end if;
  if to_regclass('public.crm_picklist_options') is not null and exists (
    select 1 from public.crm_picklist_options
    where list_key = 'accountKind' and value = 'other' and label = 'Mortgage Company'
  ) then
    raise exception 'readback: Company Type other is still labeled Mortgage Company';
  end if;
  if to_regprocedure('public.crm_mass_update(text,jsonb,text,text,uuid[])') is not null
     and position($n$(field = 'kind' and val in ('brokerage', 'lender', 'mortgage_company', 'payoff_lender', 'hoa', 'utility', 'other'))$n$
                 in pg_get_functiondef('public.crm_mass_update(text,jsonb,text,text,uuid[])'::regprocedure)) = 0 then
    raise exception 'readback: mass update does not allow mortgage_company';
  end if;
  if pg_get_functiondef('private.other_companies_crm_link()'::regprocedure) ~* 'when ''(grLeaseholder|otherCompany)'''
     or pg_get_functiondef('private.other_companies_crm_link()'::regprocedure) ~* 'else ''other'''
     or pg_get_functiondef('private.other_companies_crm_link()'::regprocedure) !~* 'if v_kind is null then' then
    raise exception 'readback: ground rent or other company still maps to a CRM kind';
  end if;
end
$readback$;

commit;

notify pgrst, 'reload schema';
