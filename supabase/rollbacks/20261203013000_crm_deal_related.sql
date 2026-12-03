-- Rollback for 20261203013000_crm_deal_related.sql.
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
  if (select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || '|' || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''))
        from pg_policy pol where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_select')
      is distinct from 'e2853799074ecea0d0334e2d5f1cca2c' then
    raise exception 'drift: crm_acts_select is not the JN-CRM-DEAL-SHORTCUTS-1 policy';
  end if;
  if (select md5(p.prosrc) from pg_proc p where p.oid = 'private.rpc_crm_follow_ups(uuid,text,boolean)'::regprocedure)
      is distinct from '3e08ef070a41f336879b8dbaa7ef4035' then
    raise exception 'drift: rpc_crm_follow_ups is not the JN-CRM-DEAL-SHORTCUTS-1 body';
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

-- The three activity policies, byte for byte as read from TEST on Dec 2 2026.
drop policy if exists crm_acts_select on public.crm_activities;
create policy crm_acts_select on public.crm_activities for select to authenticated
  using (( SELECT private.crm_user() AS crm_user));
drop policy if exists crm_acts_insert on public.crm_activities;
create policy crm_acts_insert on public.crm_activities for insert to authenticated
  with check ((( SELECT private.crm_user() AS crm_user) AND (NOT system) AND (( SELECT private.crm_editor() AS crm_editor) OR (owner_id = ( SELECT auth.uid() AS uid)) OR (owner_id IS NULL))));
drop policy if exists crm_acts_update on public.crm_activities;
create policy crm_acts_update on public.crm_activities for update to authenticated
  using ((( SELECT private.crm_user() AS crm_user) AND (( SELECT private.is_admin() AS is_admin) OR (owner_id = ( SELECT auth.uid() AS uid)))))
  with check (( SELECT private.crm_user() AS crm_user));

-- The follow-up function, byte for byte as read from TEST on Dec 3 2026.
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
  if (select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || '|' || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''))
        from pg_policy pol where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_select')
      is distinct from '329c452607e60ab46b047aee095be44d' then
    raise exception 'rollback readback: crm_acts_select is not the live policy';
  end if;
  if (select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || '|' || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''))
        from pg_policy pol where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_insert')
      is distinct from 'f7b969c0a90b88afc5acf9c91bbaf96f' then
    raise exception 'rollback readback: crm_acts_insert is not the live policy';
  end if;
  if (select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || '|' || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''))
        from pg_policy pol where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_update')
      is distinct from 'a1afb37d3a77c0df897a5e5b1c33746f' then
    raise exception 'rollback readback: crm_acts_update is not the live policy';
  end if;
  if (select md5(p.prosrc) from pg_proc p where p.oid = 'private.rpc_crm_follow_ups(uuid,text,boolean)'::regprocedure)
      is distinct from '9c96f5fbe68526b60475b53eec6a7d14' then
    raise exception 'rollback readback: rpc_crm_follow_ups is not the live body';
  end if;
end
$readback$;

commit;
