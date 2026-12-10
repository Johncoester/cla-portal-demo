-- Rolls back 20261210130000_crm_email_template_deal.sql.
-- Restores the module check without 'deal'. Refuses when a Deals template exists,
-- because those rows would no longer fit the old check.
-- Does not change policies, grants, or RLS.

begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, public, extensions;

do $drift$
declare
  def text;
  n int;
begin
  if to_regclass('public.crm_email_templates') is null then
    raise exception 'drift: public.crm_email_templates is missing';
  end if;
  select pg_get_constraintdef(c.oid) into def
  from pg_constraint c
  where c.conname = 'crm_email_templates_module_check'
    and c.conrelid = 'public.crm_email_templates'::regclass
    and c.contype = 'c';
  if def is distinct from 'CHECK ((module = ANY (ARRAY[''lead''::text, ''contact''::text, ''account''::text, ''opportunity''::text, ''deal''::text])))' then
    raise exception 'drift: crm_email_templates_module_check is %', def;
  end if;
  select count(*) into n from public.crm_email_templates where module = 'deal';
  if n <> 0 then
    raise exception 'rollback refused: % Deals email template(s) exist. Retire or move them before removing Deals from the module check.', n;
  end if;
end
$drift$;

alter table public.crm_email_templates drop constraint crm_email_templates_module_check;
alter table public.crm_email_templates add constraint crm_email_templates_module_check
  check (module in ('lead', 'contact', 'account', 'opportunity'));

do $readback$
declare
  def text;
begin
  select pg_get_constraintdef(c.oid) into def
  from pg_constraint c
  where c.conname = 'crm_email_templates_module_check'
    and c.conrelid = 'public.crm_email_templates'::regclass
    and c.convalidated;
  if def is distinct from 'CHECK ((module = ANY (ARRAY[''lead''::text, ''contact''::text, ''account''::text, ''opportunity''::text])))' then
    raise exception 'readback: crm_email_templates_module_check is %', def;
  end if;
end
$readback$;

commit;
