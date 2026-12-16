-- Rolls back 20261216140000_deal_parties_3_crm_company_link.sql.
-- Drops the link triggers, the flag guard, the link function, other_companies.crm_account_id,
-- and crm_accounts.created_by_link. Puts the state check back the way it was.
-- Companies already inserted by a link are left in place. Their blank state is not filled.
-- Removes the Mortgage Company type from the kind check and the mass update type check,
-- and retires it in the Company Type list (the settings guard never allows a delete).
-- It stops if a company still uses Mortgage Company, so no row is left
-- with a type the check refuses.
-- Contacts and other companies already linked keep no account id once the columns are gone.
-- No contact rows are rewritten. NOT applied by this commit. Never production.

begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, public;

do $pre$
declare
  src text;
  n int;
  old_check text := $n$if coalesce(new.state, '') = '' then raise exception 'State is required: pick a US state (or DC).' using errcode = '23514'; end if;$n$;
  new_check text := $n$if coalesce(new.state, '') = '' and coalesce(new.created_by_link, false) is not true then raise exception 'State is required: pick a US state (or DC).' using errcode = '23514'; end if; /* DEAL-PARTIES-3 state exemption: blank State only when created_by_link is true. Pending CRM confirmation. Remove with crm_accounts.created_by_link. Does not copy a property state. */$n$;
begin
  if to_regprocedure('private.crm_link_account(text,text)') is null
     or to_regprocedure('private.contacts_crm_link()') is null
     or to_regprocedure('private.other_companies_crm_link()') is null
     or to_regprocedure('private.crm_account_link_flag()') is null then
    raise exception 'rollback: a company link function is missing';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'contacts_crm_link' and tgrelid = 'public.contacts'::regclass and not tgisinternal)
     or not exists (select 1 from pg_trigger where tgname = 'other_companies_crm_link' and tgrelid = 'public.other_companies'::regclass and not tgisinternal)
     or not exists (select 1 from pg_trigger where tgname = 'crm_accounts_link_flag' and tgrelid = 'public.crm_accounts'::regclass and not tgisinternal) then
    raise exception 'rollback: a company link trigger is missing';
  end if;
  if to_regclass('public.other_companies_crm_account_idx') is null then
    raise exception 'rollback: other_companies_crm_account_idx is missing';
  end if;
  src := pg_get_functiondef('private.crm_account_rules()'::regprocedure);
  n := (length(src) - length(replace(src, new_check, ''))) / length(new_check);
  if n <> 1 then
    raise exception 'rollback: state exemption occurs % times', n;
  end if;
  if position(old_check in src) > 0 then
    raise exception 'rollback: the old state check is already present';
  end if;
  execute replace(src, new_check, old_check);
  src := pg_get_functiondef('private.crm_account_rules()'::regprocedure);
  if position(old_check in src) = 0 or position('created_by_link' in src) > 0 then
    raise exception 'rollback: crm_account_rules still mentions the link flag';
  end if;
end
$pre$;

drop trigger contacts_crm_link on public.contacts;
drop trigger other_companies_crm_link on public.other_companies;
drop trigger crm_accounts_link_flag on public.crm_accounts;

drop function private.contacts_crm_link();
drop function private.other_companies_crm_link();
drop function private.crm_account_link_flag();
drop function private.crm_link_account(text, text);

-- If this migration renamed Company Type 'other' from "Mortgage Company" back to "Other"
-- (recorded in the crm_picklist_options table comment), put "Mortgage Company" back, but only while the
-- label is still "Other". After a rollback the retired mortgage_company option still
-- carries "Mortgage Company", so where labels are unique per list (crm_picklist_options_label_idx)
-- the old label cannot go back without renaming or deleting that option; the rollback then
-- leaves "Other" and says so. An update only, never a delete. Read before the column is dropped.
do $other_label$
declare
  prev text;
  changed boolean := false;
begin
  if to_regclass('public.crm_picklist_options') is not null then
    prev := obj_description('public.crm_picklist_options'::regclass, 'pg_class');
    changed := coalesce(prev, '') like '%dp3-other-label-restored%';
  end if;
  if changed and to_regclass('public.crm_picklist_options') is not null
     and exists (select 1 from public.crm_picklist_options
                 where list_key = 'accountKind' and value = 'other' and label = 'Other') then
    -- The retired mortgage_company option still carries "Mortgage Company", so a unique
    -- label index refuses this. Catch only that and leave "Other"; anything else still fails.
    begin
      update public.crm_picklist_options
      set label = 'Mortgage Company'
      where list_key = 'accountKind' and value = 'other' and label = 'Other';
    exception when unique_violation then
      raise warning 'rollback: Company Type other stays "Other"; another Company Type option already uses the label "Mortgage Company"';
    end;
  end if;
  if changed then
    prev := nullif(btrim(replace(prev, 'dp3-other-label-restored', '')), '');
    execute format('comment on table public.crm_picklist_options is %L', prev);
  end if;
end
$other_label$;

drop index public.other_companies_crm_account_idx;
alter table public.other_companies drop column crm_account_id;
alter table public.crm_accounts drop column created_by_link;


do $kinds$
declare
  r record;
  prev text;
  src text;
  n int;
  old_list text := $n$(field = 'kind' and val in ('brokerage', 'lender', 'payoff_lender', 'hoa', 'utility', 'other'))$n$;
  new_list text := $n$(field = 'kind' and val in ('brokerage', 'lender', 'mortgage_company', 'payoff_lender', 'hoa', 'utility', 'other'))$n$;
begin
  if exists (select 1 from public.crm_accounts where kind = 'mortgage_company') then
    raise exception 'rollback: a company uses Mortgage Company; change its type first';
  end if;
  for r in
    select c.oid, c.conname, pg_get_constraintdef(c.oid) as def,
           pg_catalog.obj_description(c.oid, 'pg_constraint') as cmt
    from pg_constraint c
    where c.conrelid = 'public.crm_accounts'::regclass and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ~* '\mkind\M'
      and pg_get_constraintdef(c.oid) ~* 'mortgage_company'
  loop
    if r.cmt like 'dp3-kind-prev:%' then
      prev := substr(r.cmt, length('dp3-kind-prev:') + 1);
    else
      -- The check already had a comment, so the migration left it. Remove only the clause it added.
      prev := regexp_replace(r.def, '\s+OR\s+\(kind = ''mortgage_company''::text\)', '');
      if prev = r.def or prev ~* 'mortgage_company' then
        raise exception 'rollback: cannot remove mortgage_company from kind check %: %', r.conname, r.def;
      end if;
    end if;
    execute format('alter table public.crm_accounts drop constraint %I', r.conname);
    execute format('alter table public.crm_accounts add constraint %I %s', r.conname, prev);
    if r.cmt is not null and r.cmt not like 'dp3-kind-prev:%' then
      execute format('comment on constraint %I on public.crm_accounts is %L', r.conname, r.cmt);
    end if;
  end loop;
  if to_regclass('public.crm_picklist_options') is not null then
    -- crm_picklist_options_guard refuses every delete ("CRM settings are never deleted;
    -- retire the option ..."), so retire the option instead of deleting it. The row stays,
    -- retired. Re-applying the migration makes it active again.
    update public.crm_picklist_options
    set retired = true
    where list_key = 'accountKind' and value = 'mortgage_company' and not retired;
  end if;
  if to_regprocedure('public.crm_mass_update(text,jsonb,text,text,uuid[])') is not null then
    src := pg_get_functiondef('public.crm_mass_update(text,jsonb,text,text,uuid[])'::regprocedure);
    n := (length(src) - length(replace(src, new_list, ''))) / length(new_list);
    if n = 1 then
      execute replace(src, new_list, old_list);
    elsif position(old_list in src) = 0 then
      raise exception 'rollback: mass update company type list not found';
    end if;
  end if;
end
$kinds$;

do $readback$
begin
  if exists (
    select 1 from pg_constraint c
    where c.conrelid = 'public.crm_accounts'::regclass and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ~* 'mortgage_company'
  ) then
    raise exception 'rollback: a kind check still allows mortgage_company';
  end if;
  if to_regprocedure('private.crm_link_account(text,text)') is not null
     or to_regprocedure('private.contacts_crm_link()') is not null then
    raise exception 'rollback: a link function is still there';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'crm_accounts' and column_name = 'created_by_link'
  ) or exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'other_companies' and column_name = 'crm_account_id'
  ) then
    raise exception 'rollback: a link column is still there';
  end if;
  if exists (
    select 1 from pg_trigger
    where not tgisinternal
      and tgrelid in ('public.contacts'::regclass, 'public.other_companies'::regclass, 'public.crm_accounts'::regclass)
      and tgname in ('contacts_crm_link', 'other_companies_crm_link', 'crm_accounts_link_flag')
  ) then
    raise exception 'rollback: a link trigger is still there';
  end if;
end
$readback$;

commit;

notify pgrst, 'reload schema';
