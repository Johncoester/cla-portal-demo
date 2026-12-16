-- Rolls back 20261216140000_deal_parties_3_crm_company_link.sql.
-- Drops the link triggers, the flag guard, the link function, other_companies.crm_account_id,
-- and crm_accounts.created_by_link. Puts the state check back the way it was.
-- Companies already inserted by a link are left in place. Their blank state is not filled.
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

drop index public.other_companies_crm_account_idx;
alter table public.other_companies drop column crm_account_id;
alter table public.crm_accounts drop column created_by_link;

do $readback$
begin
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
