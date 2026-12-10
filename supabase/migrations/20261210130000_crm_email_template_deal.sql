-- Deals email templates. Janine Santos, Dec 9 2026: Clone should offer Deals.
-- crm_email_templates.module gains 'deal' (the CRM Deals module, the portal's orders).
-- The read, insert, and update policies do not mention module. They stay as they are.
-- No RLS change. No grant change. NOT applied to hosted TEST by this commit. Never run on production.
-- Rollback: supabase/rollbacks/20261210130000_crm_email_template_deal.sql
-- Before (pg_get_constraintdef on PostgreSQL 16):
--   crm_email_templates_module_check
--   CHECK ((module = ANY (ARRAY['lead'::text, 'contact'::text, 'account'::text, 'opportunity'::text])))

begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, public, extensions;

do $drift$
declare
  def text;
  pol record;
begin
  if to_regclass('public.crm_email_templates') is null then
    raise exception 'drift: public.crm_email_templates is missing';
  end if;
  select pg_get_constraintdef(c.oid) into def
  from pg_constraint c
  where c.conname = 'crm_email_templates_module_check'
    and c.conrelid = 'public.crm_email_templates'::regclass
    and c.contype = 'c';
  if def is distinct from 'CHECK ((module = ANY (ARRAY[''lead''::text, ''contact''::text, ''account''::text, ''opportunity''::text])))' then
    raise exception 'drift: crm_email_templates_module_check is %', def;
  end if;
  for pol in
    select policyname, coalesce(qual, '') || ' ' || coalesce(with_check, '') as body
    from pg_policies
    where schemaname = 'public' and tablename = 'crm_email_templates'
  loop
    if pol.body ilike '%module%' then
      raise exception 'drift: policy % mentions module, so a new module value would need a policy change', pol.policyname;
    end if;
  end loop;
end
$drift$;

alter table public.crm_email_templates drop constraint crm_email_templates_module_check;
alter table public.crm_email_templates add constraint crm_email_templates_module_check
  check (module in ('lead', 'contact', 'account', 'opportunity', 'deal'));

do $readback$
declare
  def text;
begin
  select pg_get_constraintdef(c.oid) into def
  from pg_constraint c
  where c.conname = 'crm_email_templates_module_check'
    and c.conrelid = 'public.crm_email_templates'::regclass
    and c.convalidated;
  if def is distinct from 'CHECK ((module = ANY (ARRAY[''lead''::text, ''contact''::text, ''account''::text, ''opportunity''::text, ''deal''::text])))' then
    raise exception 'readback: crm_email_templates_module_check is %', def;
  end if;
end
$readback$;

commit;
