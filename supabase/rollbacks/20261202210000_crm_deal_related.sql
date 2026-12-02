-- Rollback for 20261202210000_crm_deal_related.sql.
-- Puts the activity and attachment checks, private.crm_entity_visible and
-- private.crm_note_file_guard back to the TEST definitions read on Dec 2 2026.
-- A deal note or file saved after the change is removed first, because the old
-- checks cannot hold entity 'deal'. Lead, client, company, opportunity, template
-- and email rows stay. One transaction. lock_timeout 3s. TEST only. Never production.
begin;
set local lock_timeout = '3s';

do $guard$
declare
  vis text;
  grd text;
begin
  select md5(p.prosrc) into vis from pg_proc p where p.oid = 'private.crm_entity_visible(text,uuid)'::regprocedure;
  if vis is distinct from '6836e672e2eb7157c09619b94ce6e6cf' then
    raise exception 'drift: crm_entity_visible is not the JN-CRM-DEAL-SHORTCUTS-1 body (md5 %)', vis;
  end if;
  select md5(p.prosrc) into grd from pg_proc p where p.oid = 'private.crm_note_file_guard()'::regprocedure;
  if grd is distinct from '7218894798d67b2ffcaba68000b07e44' then
    raise exception 'drift: crm_note_file_guard is not the JN-CRM-DEAL-SHORTCUTS-1 body (md5 %)', grd;
  end if;
end
$guard$;

delete from public.crm_attachments where entity = 'deal';
delete from public.crm_activities where entity = 'deal';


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

alter table public.crm_activities drop constraint crm_activities_entity_check;
alter table public.crm_activities add constraint crm_activities_entity_check
  check (entity in ('lead', 'contact', 'account', 'opportunity')) not valid;
alter table public.crm_activities validate constraint crm_activities_entity_check;

alter table public.crm_attachments drop constraint crm_attachments_entity_check;
alter table public.crm_attachments add constraint crm_attachments_entity_check
  check (entity in ('lead', 'contact', 'account', 'template', 'email')) not valid;
alter table public.crm_attachments validate constraint crm_attachments_entity_check;

do $readback$
declare
  vis text;
  grd text;
  act_def text;
  att_def text;
  src text;
begin
  select p.prosrc, md5(p.prosrc) into src, vis from pg_proc p where p.oid = 'private.crm_entity_visible(text,uuid)'::regprocedure;
  if vis is distinct from 'ee567364afe251645b8274d2c89c16ff' then
    raise exception 'rollback readback: crm_entity_visible md5 %', vis;
  end if;
  if position('when ''deal''' in src) > 0 then
    raise exception 'rollback readback: deal is still a branch';
  end if;
  select md5(p.prosrc) into grd from pg_proc p where p.oid = 'private.crm_note_file_guard()'::regprocedure;
  if grd is distinct from 'ff4a5c73b870772f4b0fe915fbf2a9be' then
    raise exception 'rollback readback: crm_note_file_guard md5 %', grd;
  end if;
  select md5(pg_get_constraintdef(c.oid)) into act_def from pg_constraint c
    where c.conname = 'crm_activities_entity_check' and c.conrelid = 'public.crm_activities'::regclass;
  if act_def is distinct from '0ba1dd9f71d8fe0df3e4b6d950826e25' then
    raise exception 'rollback readback: activities check md5 %', act_def;
  end if;
  select md5(pg_get_constraintdef(c.oid)) into att_def from pg_constraint c
    where c.conname = 'crm_attachments_entity_check' and c.conrelid = 'public.crm_attachments'::regclass;
  if att_def is distinct from '6c93426a0bb4c84715834631b6b0c46c' then
    raise exception 'rollback readback: attachments check md5 %', att_def;
  end if;
end
$readback$;

commit;
