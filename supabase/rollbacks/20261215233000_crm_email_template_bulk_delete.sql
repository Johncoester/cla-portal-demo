-- Rolls back 20261215233000_crm_email_template_bulk_delete.sql.
-- Templates already deleted are not put back. A drafted email whose template_id was cleared stays cleared.
-- After this file, a template delete is refused again, and the delete policy and grant are gone.
-- The update policy is not changed. NOT applied by this commit. Never production.

begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, public, extensions;

do $drift$
declare
  src text;
begin
  if to_regclass('public.crm_email_templates') is null then
    raise exception 'drift: public.crm_email_templates is missing';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'crm_email_templates' and policyname = 'crm_email_templates_delete'
  ) then
    raise exception 'drift: crm_email_templates_delete is already gone';
  end if;
  src := pg_get_functiondef('private.crm_email_guard()'::regprocedure);
  if position('crm.template_delete' in src) = 0 then
    raise exception 'drift: private.crm_email_guard() is not the bulk-delete guard';
  end if;
end
$drift$;

drop policy crm_email_templates_delete on public.crm_email_templates;
revoke delete on table public.crm_email_templates from authenticated;

do $fk$
declare
  r record;
begin
  for r in
    select c.conname, c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1] and not a.attisdropped
    where c.confrelid = 'public.crm_email_templates'::regclass
      and c.contype = 'f'
      and array_length(c.conkey, 1) = 1
      and (
        (c.conrelid = 'public.crm_email_template_files'::regclass and a.attname = 'template_id')
        or (c.conrelid = 'public.crm_email_favorites'::regclass and a.attname = 'template_id')
        or (c.conrelid = 'public.crm_emails'::regclass and a.attname = 'template_id')
      )
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I foreign key (%I) references public.crm_email_templates (id)', r.tbl, r.conname, r.col);
  end loop;
end
$fk$;

create or replace function private.crm_email_guard()
returns trigger
language plpgsql
security definer
set search_path to pg_catalog, public, extensions
as $function$
begin
  if tg_op = 'DELETE' then raise exception 'Email templates, folders, files and signatures are never deleted (retire or detach instead).' using errcode = 'P0001'; end if;
  if tg_table_name = 'crm_email_folders' then
    new.name := btrim(new.name); new.modified_by := coalesce(private.effective_uid(), new.modified_by); new.modified_at := now();
    if tg_op = 'INSERT' then new.created_by := coalesce(private.effective_uid(), new.created_by); new.created_at := now(); end if;
  elsif tg_table_name = 'crm_email_templates' then
    new.name := btrim(new.name); new.subject := btrim(new.subject); new.modified_by := coalesce(private.effective_uid(), new.modified_by); new.modified_at := now();
    if tg_op = 'INSERT' then new.created_by := coalesce(private.effective_uid(), new.created_by); new.created_at := now(); new.retired_at := null; new.retired_by := null;
    else
      if new.module is distinct from old.module then raise exception 'A template stays tied to its module; use Save As to make one for another module.' using errcode = 'P0001'; end if;
      if new.kind is distinct from old.kind then raise exception 'A written template cannot turn into a builder one (or back); use Save As.' using errcode = 'P0001'; end if;
      if (new.created_by, new.created_at) is distinct from (old.created_by, old.created_at) then raise exception 'Who made a template never changes.' using errcode = 'P0001'; end if;
      if new.retired_at is not null and old.retired_at is null then new.retired_by := coalesce(private.effective_uid(), new.retired_by); elsif new.retired_at is null then new.retired_by := null; end if;
    end if;
    if private.effective_uid() is not null and new.personal_owner is not null and new.personal_owner <> private.effective_uid() and (tg_op = 'INSERT' or new.personal_owner is distinct from old.personal_owner) then
      raise exception 'You can only save into shared folders or your own folder.' using errcode = '42501'; end if;
  elsif tg_table_name = 'crm_email_template_files' then
    if tg_op = 'INSERT' then
      if not exists (select 1 from public.crm_attachments a where a.id = new.attachment_id and a.entity = 'template' and a.entity_id = new.template_id) then
        raise exception 'That file was not uploaded to this template.' using errcode = 'P0001'; end if;
      new.attached_by := coalesce(private.effective_uid(), new.attached_by); new.attached_at := now(); new.detached_at := null; new.detached_by := null;
    else
      if (new.template_id, new.attachment_id) is distinct from (old.template_id, old.attachment_id) then raise exception 'A file link cannot move.' using errcode = 'P0001'; end if;
      new.detached_by := case when new.detached_at is null then null else coalesce(private.effective_uid(), new.detached_by) end;
    end if;
  else
    new.modified_at := now();
  end if;
  return new; end
$function$;

create or replace function private.crm_emails_guard()
returns trigger
language plpgsql
security definer
set search_path to pg_catalog, public, extensions
as $function$
declare mine text;
begin
  if tg_op <> 'INSERT' then raise exception 'A saved email is never changed or deleted (and never sent).' using errcode = 'P0001'; end if;
  new.created_by := private.effective_uid(); new.created_at := now();
  if not private.crm_editor() then raise exception 'The Processor has read-only access to the CRM.' using errcode = '42501'; end if;
  mine := lower((select email from public.profiles where id = private.effective_uid()));
  if new.from_email is distinct from mine and not exists (select 1 from public.crm_email_aliases where user_id = private.effective_uid() and email = new.from_email and retired_at is null) then
    raise exception 'Send from your own address or one of your aliases.' using errcode = '42501'; end if;
  if new.status = 'scheduled' and new.scheduled_at <= now() then raise exception 'Pick a time in the future to schedule.' using errcode = '23514'; end if;
  if not private.crm_html_safe(new.body_html) then raise exception 'The email body has content that is not allowed (scripts or event handlers).' using errcode = '23514'; end if;
  if new.template_id is not null and not private.crm_template_visible(new.template_id) then raise exception 'That template is not available.' using errcode = '42501'; end if;
  return new; end
$function$;

do $readback$
declare src text;
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'crm_email_templates' and policyname = 'crm_email_templates_delete'
  ) then
    raise exception 'readback: crm_email_templates_delete is still there';
  end if;
  if has_table_privilege('authenticated', 'public.crm_email_templates', 'DELETE') then
    raise exception 'readback: authenticated can still delete crm_email_templates';
  end if;
  src := pg_get_functiondef('private.crm_email_guard()'::regprocedure);
  if position('Email templates, folders, files and signatures are never deleted (retire or detach instead).' in src) = 0 then
    raise exception 'readback: the never-delete guard was not restored';
  end if;
end
$readback$;

commit;
