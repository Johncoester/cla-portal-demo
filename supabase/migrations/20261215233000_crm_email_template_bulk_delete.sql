-- JN-CRM-TEMPLATES-2. Permanent delete of CRM email templates a person may already edit.
-- Move to Folder uses the existing update. That policy is already there:
--   crm_email_templates_update
--   USING (private.crm_editor() AND (personal_owner IS NULL OR personal_owner = auth.uid())
--          AND (created_by = auth.uid() OR private.is_admin()))
-- The live USING text is copied onto the new DELETE policy when this file runs, so delete
-- allows the same rows an edit already allows. No new helper. private.crm_template_editable(uuid)
-- is not used: that function reads the template row again for every id.
-- Also required, because a policy alone cannot delete a row today:
--   authenticated has no DELETE grant
--   private.crm_email_guard() raises on every DELETE
--   file links, favorites, and a drafted email's template_id would block the delete
-- File links and favorites are removed only while that template delete is in progress.
-- A drafted email stays. Its template_id is cleared. The stored file row is not deleted.
-- Folders, signatures, and a file link on its own still cannot be deleted.
-- No other policy, grant, or setting is changed.
-- NOT applied by this commit. TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261215233000_crm_email_template_bulk_delete.sql

begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, public, extensions;

do $drift$
declare
  qual text;
  src text;
  n int;
begin
  if to_regclass('public.crm_email_templates') is null then
    raise exception 'drift: public.crm_email_templates is missing';
  end if;
  if to_regprocedure('private.crm_email_guard()') is null or to_regprocedure('private.crm_emails_guard()') is null then
    raise exception 'drift: the email template guard is missing';
  end if;
  if to_regprocedure('private.effective_uid()') is null then
    raise exception 'drift: private.effective_uid() is missing';
  end if;
  select p.qual into qual
  from pg_policies p
  where p.schemaname = 'public' and p.tablename = 'crm_email_templates'
    and p.policyname = 'crm_email_templates_update' and p.cmd = 'UPDATE';
  if qual is null or qual !~ 'crm_editor' or qual !~ 'created_by' or qual !~ 'is_admin' or qual ~ ';' then
    raise exception 'drift: crm_email_templates_update USING is %', qual;
  end if;
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'crm_email_templates' and policyname = 'crm_email_templates_delete'
  ) then
    raise exception 'drift: crm_email_templates_delete already exists';
  end if;
  src := pg_get_functiondef('private.crm_email_guard()'::regprocedure);
  if position('Email templates, folders, files and signatures are never deleted (retire or detach instead).' in src) = 0
     or position('private.effective_uid()' in src) = 0
     or position('A template stays tied to its module' in src) = 0 then
    raise exception 'drift: private.crm_email_guard() is not the current never-delete guard';
  end if;
  src := pg_get_functiondef('private.crm_emails_guard()'::regprocedure);
  if position('A saved email is never changed or deleted (and never sent).' in src) = 0
     or position('private.effective_uid()' in src) = 0 then
    raise exception 'drift: private.crm_emails_guard() is not the current never-change guard';
  end if;
  select count(*) into n
  from pg_constraint c
  where c.confrelid = 'public.crm_email_templates'::regclass and c.contype = 'f';
  if n is distinct from 3 then
    raise exception 'drift: expected 3 foreign keys to crm_email_templates, found %', n;
  end if;
end
$drift$;

create or replace function private.crm_email_guard()
returns trigger
language plpgsql
security definer
set search_path to pg_catalog, public, extensions
as $function$
begin
  if tg_op = 'DELETE' then
    -- A template delete sets the flag. File links and favorites may go only because of that delete.
    if tg_table_name = 'crm_email_templates' then
      perform set_config('crm.template_delete', '1', true);
      return old;
    end if;
    if current_setting('crm.template_delete', true) = '1'
       and tg_table_name in ('crm_email_template_files', 'crm_email_favorites') then
      return old;
    end if;
    raise exception 'Email folders, file links, favorites and signatures are never deleted on their own.' using errcode = 'P0001';
  end if;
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
  -- A template delete clears template_id and leaves the drafted email. Nothing else on the email may change.
  if tg_op = 'UPDATE' and current_setting('crm.template_delete', true) = '1'
     and new.template_id is null and old.template_id is not null
     and new.id is not distinct from old.id
     and new.entity is not distinct from old.entity
     and new.entity_id is not distinct from old.entity_id
     and new.from_email is not distinct from old.from_email
     and new.to_emails is not distinct from old.to_emails
     and new.cc_emails is not distinct from old.cc_emails
     and new.bcc_emails is not distinct from old.bcc_emails
     and new.subject is not distinct from old.subject
     and new.body_html is not distinct from old.body_html
     and new.status is not distinct from old.status
     and new.scheduled_at is not distinct from old.scheduled_at
     and new.created_by is not distinct from old.created_by
     and new.created_at is not distinct from old.created_at
  then
    return new;
  end if;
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

do $fk$
declare
  r record;
  files int := 0;
  favs int := 0;
  emails int := 0;
begin
  for r in
    select c.conname, c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1] and not a.attisdropped
    where c.confrelid = 'public.crm_email_templates'::regclass
      and c.contype = 'f'
      and array_length(c.conkey, 1) = 1
  loop
    if r.tbl = 'public.crm_email_template_files'::regclass and r.col = 'template_id' then
      execute format('alter table %s drop constraint %I', r.tbl, r.conname);
      execute format('alter table %s add constraint %I foreign key (template_id) references public.crm_email_templates (id) on delete cascade', r.tbl, r.conname);
      files := files + 1;
    elsif r.tbl = 'public.crm_email_favorites'::regclass and r.col = 'template_id' then
      execute format('alter table %s drop constraint %I', r.tbl, r.conname);
      execute format('alter table %s add constraint %I foreign key (template_id) references public.crm_email_templates (id) on delete cascade', r.tbl, r.conname);
      favs := favs + 1;
    elsif r.tbl = 'public.crm_emails'::regclass and r.col = 'template_id' then
      execute format('alter table %s drop constraint %I', r.tbl, r.conname);
      execute format('alter table %s add constraint %I foreign key (template_id) references public.crm_email_templates (id) on delete set null', r.tbl, r.conname);
      emails := emails + 1;
    else
      raise exception 'drift: unexpected foreign key % on % (%)', r.conname, r.tbl, r.col;
    end if;
  end loop;
  if files <> 1 or favs <> 1 or emails <> 1 then
    raise exception 'drift: foreign keys files % favorites % emails %', files, favs, emails;
  end if;
end
$fk$;

do $pol$
declare
  qual text;
  upd text;
  del text;
begin
  select p.qual into qual
  from pg_policies p
  where p.schemaname = 'public' and p.tablename = 'crm_email_templates'
    and p.policyname = 'crm_email_templates_update' and p.cmd = 'UPDATE';
  execute 'create policy crm_email_templates_delete on public.crm_email_templates for delete to authenticated using (' || qual || ')';
  select p.qual into upd
  from pg_policies p
  where p.schemaname = 'public' and p.tablename = 'crm_email_templates'
    and p.policyname = 'crm_email_templates_update' and p.cmd = 'UPDATE';
  select p.qual into del
  from pg_policies p
  where p.schemaname = 'public' and p.tablename = 'crm_email_templates'
    and p.policyname = 'crm_email_templates_delete' and p.cmd = 'DELETE';
  if upd is distinct from qual or del is distinct from qual then
    raise exception 'readback: delete USING % update USING %', del, upd;
  end if;
end
$pol$;

revoke delete on table public.crm_email_templates from public, anon;
grant delete on table public.crm_email_templates to authenticated;

do $grant$
begin
  if not has_table_privilege('authenticated', 'public.crm_email_templates', 'DELETE') then
    raise exception 'readback: authenticated cannot delete crm_email_templates';
  end if;
  if has_table_privilege('anon', 'public.crm_email_templates', 'DELETE') then
    raise exception 'readback: anon can delete crm_email_templates';
  end if;
  if position('crm.template_delete' in pg_get_functiondef('private.crm_email_guard()'::regprocedure)) = 0 then
    raise exception 'readback: the template guard still blocks every delete';
  end if;
end
$grant$;

commit;
