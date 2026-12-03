-- JN-CRM-DEAL-SHORTCUTS-1, tracker row 546.
-- A CRM deal can keep notes, tasks, meetings, calls and files the same way a
-- client does. Emails already could. This file does three things:
-- 1. public.crm_activities and public.crm_attachments may use entity 'deal'.
-- 2. private.crm_entity_visible('deal', id) uses private.crm_deal_visible, the
--    same check emails already use. The lead, client, company and opportunity
--    branches are unchanged.
-- 3. A file on a note may belong to a deal.
-- The three activity policies on TEST let any CRM user read every activity.
-- This file keeps those predicates and adds a deal-only gate. A deal read,
-- insert, or update uses private.crm_deal_visible for that one row. Lead,
-- client, company, and opportunity rows stay on the live predicate. No new
-- helper is added. Deals, tasks, and profiles policies are not touched.
-- lock_timeout is 3 seconds.
-- Not applied by this pull request. TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261203013000_crm_deal_related.sql
begin;
set local lock_timeout = '3s';

do $guard$
declare
  vis text;
  grd text;
  act_def text;
  att_def text;
  definer boolean;
  conf text[];
  follow_owner text;
  follow_md5 text;
begin
  if to_regprocedure('private.crm_entity_visible(text,uuid)') is null then
    raise exception 'drift: private.crm_entity_visible(text,uuid) is missing';
  end if;
  if to_regprocedure('private.crm_note_file_guard()') is null then
    raise exception 'drift: private.crm_note_file_guard() is missing';
  end if;
  if to_regprocedure('private.crm_deal_visible(uuid)') is null then
    raise exception 'drift: private.crm_deal_visible(uuid) is missing';
  end if;
  select p.prosecdef, p.proconfig, md5(p.prosrc) into definer, conf, vis
    from pg_proc p where p.oid = 'private.crm_entity_visible(text,uuid)'::regprocedure;
  if not coalesce(definer, false) or coalesce(array_to_string(conf, ','), '') !~ 'search_path=' then
    raise exception 'drift: crm_entity_visible is not security definer with a pinned search_path';
  end if;
  if vis is distinct from 'ee567364afe251645b8274d2c89c16ff' then
    raise exception 'drift: crm_entity_visible is not the TEST body (md5 %)', vis;
  end if;
  select p.prosecdef, p.proconfig, md5(p.prosrc) into definer, conf, grd
    from pg_proc p where p.oid = 'private.crm_note_file_guard()'::regprocedure;
  if not coalesce(definer, false) or coalesce(array_to_string(conf, ','), '') !~ 'search_path=' then
    raise exception 'drift: crm_note_file_guard is not security definer with a pinned search_path';
  end if;
  if grd is distinct from 'ff4a5c73b870772f4b0fe915fbf2a9be' then
    raise exception 'drift: crm_note_file_guard is not the TEST body (md5 %)', grd;
  end if;
  select md5(pg_get_constraintdef(c.oid)) into act_def from pg_constraint c
    where c.conname = 'crm_activities_entity_check' and c.conrelid = 'public.crm_activities'::regclass;
  if act_def is distinct from '0ba1dd9f71d8fe0df3e4b6d950826e25' then
    raise exception 'drift: crm_activities_entity_check is not the TEST check (md5 %)', act_def;
  end if;
  select md5(pg_get_constraintdef(c.oid)) into att_def from pg_constraint c
    where c.conname = 'crm_attachments_entity_check' and c.conrelid = 'public.crm_attachments'::regclass;
  if att_def is distinct from '6c93426a0bb4c84715834631b6b0c46c' then
    raise exception 'drift: crm_attachments_entity_check is not the TEST check (md5 %)', att_def;
  end if;
  if (select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || '|' || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''))
        from pg_policy pol where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_select')
      is distinct from '329c452607e60ab46b047aee095be44d' then
    raise exception 'drift: crm_acts_select is not the live TEST policy';
  end if;
  if (select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || '|' || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''))
        from pg_policy pol where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_insert')
      is distinct from 'f7b969c0a90b88afc5acf9c91bbaf96f' then
    raise exception 'drift: crm_acts_insert is not the live TEST policy';
  end if;
  if (select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || '|' || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''))
        from pg_policy pol where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_update')
      is distinct from 'a1afb37d3a77c0df897a5e5b1c33746f' then
    raise exception 'drift: crm_acts_update is not the live TEST policy';
  end if;
  if to_regprocedure('private.rpc_crm_follow_ups(uuid,text,boolean)') is null then
    raise exception 'drift: private.rpc_crm_follow_ups(uuid,text,boolean) is missing';
  end if;
  select p.prosecdef, p.proconfig, p.proowner::regrole::text, md5(p.prosrc)
    into definer, conf, follow_owner, follow_md5
    from pg_proc p where p.oid = 'private.rpc_crm_follow_ups(uuid,text,boolean)'::regprocedure;
  if not coalesce(definer, false) or coalesce(array_to_string(conf, ','), '') !~ 'search_path=' then
    raise exception 'drift: rpc_crm_follow_ups is not security definer with a pinned search_path';
  end if;
  if follow_owner is distinct from 'postgres' then
    raise exception 'drift: rpc_crm_follow_ups owner is %', follow_owner;
  end if;
  if follow_md5 is distinct from '9c96f5fbe68526b60475b53eec6a7d14' then
    raise exception 'drift: rpc_crm_follow_ups is not the TEST body (md5 %)', follow_md5;
  end if;
end
$guard$;

create temp table jn_deal_shortcut_policies as
select c.relname, pol.polname,
       coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') as using_expr,
       coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), '') as check_expr
  from pg_policy pol
  join pg_class c on c.oid = pol.polrelid
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public'
   and c.relname in ('crm_activities', 'crm_attachments', 'deals', 'tasks', 'profiles');


create or replace function private.crm_entity_visible(p_entity text, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, extensions
as $crm_entity_visible_body$
  select case p_entity when 'lead' then private.crm_owner_ok((select owner_id from public.crm_leads where id = p_id)) and exists (select 1 from public.crm_leads where id = p_id)
    when 'contact' then private.crm_contact_visible(p_id) when 'account' then private.crm_account_visible(p_id) when 'opportunity' then private.crm_opp_visible(p_id) when 'deal' then private.crm_deal_visible(p_id) else false end $crm_entity_visible_body$;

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
  if new.entity not in ('lead', 'contact', 'account', 'deal') then
    raise exception 'A file on a note belongs to a lead, client, company, or deal.'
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
  check (entity in ('lead', 'contact', 'account', 'opportunity', 'deal')) not valid;
alter table public.crm_activities validate constraint crm_activities_entity_check;

alter table public.crm_attachments drop constraint crm_attachments_entity_check;
alter table public.crm_attachments add constraint crm_attachments_entity_check
  check (entity in ('lead', 'contact', 'account', 'template', 'email', 'deal')) not valid;
alter table public.crm_attachments validate constraint crm_attachments_entity_check;

-- Live text, plus a deal-only gate. A deal row asks crm_deal_visible once.
drop policy crm_acts_select on public.crm_activities;
create policy crm_acts_select on public.crm_activities for select to authenticated
  using (((SELECT private.crm_user() AS crm_user) AND ((entity IS DISTINCT FROM 'deal'::text) OR private.crm_deal_visible(entity_id))));
drop policy crm_acts_insert on public.crm_activities;
create policy crm_acts_insert on public.crm_activities for insert to authenticated
  with check (((( SELECT private.crm_user() AS crm_user) AND (NOT system) AND (( SELECT private.crm_editor() AS crm_editor) OR (owner_id = ( SELECT auth.uid() AS uid)) OR (owner_id IS NULL))) AND ((entity IS DISTINCT FROM 'deal'::text) OR private.crm_deal_visible(entity_id))));
drop policy crm_acts_update on public.crm_activities;
create policy crm_acts_update on public.crm_activities for update to authenticated
  using (((( SELECT private.crm_user() AS crm_user) AND (( SELECT private.is_admin() AS is_admin) OR (owner_id = ( SELECT auth.uid() AS uid)))) AND ((entity IS DISTINCT FROM 'deal'::text) OR private.crm_deal_visible(entity_id))))
  with check (( SELECT private.crm_user() AS crm_user));


-- Follow-ups run as the database owner, so the activity policy does not apply.
-- Filter by owner and status first. The deal check runs only on those rows.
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
    from (
      select * from public.crm_activities
      where kind = 'task'
        and (p_status = 'all' or (p_status = 'open' and status <> 'Completed') or (p_status = 'done' and status = 'Completed' and not cancelled) or (p_status = 'cancelled' and cancelled))
        and (p_all or owner_id = coalesce(p_owner, private.effective_uid()))
      offset 0
    ) a
    where a.entity is distinct from 'deal' or private.crm_deal_visible(a.entity_id)), '[]'::jsonb); end $rpc_crm_follow_ups$;
do $readback$
declare
  src text;
  grd text;
  act_def text;
  att_def text;
  drifted text;
begin
  select p.prosrc into src from pg_proc p where p.oid = 'private.crm_entity_visible(text,uuid)'::regprocedure;
  if md5(src) is distinct from '6836e672e2eb7157c09619b94ce6e6cf' then
    raise exception 'readback: crm_entity_visible md5 %', md5(src);
  end if;
  if position('when ''lead'' then private.crm_owner_ok((select owner_id from public.crm_leads where id = p_id)) and exists (select 1 from public.crm_leads where id = p_id)' in src) = 0
     or position('when ''contact'' then private.crm_contact_visible(p_id)' in src) = 0
     or position('when ''account'' then private.crm_account_visible(p_id)' in src) = 0
     or position('when ''opportunity'' then private.crm_opp_visible(p_id)' in src) = 0
     or position('when ''deal'' then private.crm_deal_visible(p_id)' in src) = 0
     or position('else false end' in src) = 0 then
    raise exception 'readback: a crm_entity_visible branch moved';
  end if;
  select p.prosrc into grd from pg_proc p where p.oid = 'private.crm_note_file_guard()'::regprocedure;
  if md5(grd) is distinct from '7218894798d67b2ffcaba68000b07e44' then
    raise exception 'readback: crm_note_file_guard md5 %', md5(grd);
  end if;
  if position('not in (''lead'', ''contact'', ''account'', ''deal'')' in grd) = 0 then
    raise exception 'readback: a note file on a deal is still refused';
  end if;
  select pg_get_constraintdef(c.oid) into act_def from pg_constraint c
    where c.conname = 'crm_activities_entity_check' and c.conrelid = 'public.crm_activities'::regclass;
  if act_def not like '%deal%' or act_def not like '%opportunity%' then
    raise exception 'readback: activities check is %', act_def;
  end if;
  select pg_get_constraintdef(c.oid) into att_def from pg_constraint c
    where c.conname = 'crm_attachments_entity_check' and c.conrelid = 'public.crm_attachments'::regclass;
  if att_def not like '%deal%' or att_def not like '%template%' or att_def not like '%email%' then
    raise exception 'readback: attachments check is %', att_def;
  end if;
  if (select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || '|' || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''))
        from pg_policy pol where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_select')
      is distinct from 'e2853799074ecea0d0334e2d5f1cca2c' then
    raise exception 'readback: crm_acts_select is not the deal gate';
  end if;
  if (select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || '|' || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''))
        from pg_policy pol where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_insert')
      is distinct from '42d26ed690fcbc913bfcd84374a1cefe' then
    raise exception 'readback: crm_acts_insert is not the deal gate';
  end if;
  if (select md5(coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') || '|' || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''))
        from pg_policy pol where pol.polrelid = 'public.crm_activities'::regclass and pol.polname = 'crm_acts_update')
      is distinct from '2c58709b151824b04f26ce22d91577de' then
    raise exception 'readback: crm_acts_update is not the deal gate';
  end if;
  if (select md5(p.prosrc) from pg_proc p where p.oid = 'private.rpc_crm_follow_ups(uuid,text,boolean)'::regprocedure)
      is distinct from '3e08ef070a41f336879b8dbaa7ef4035' then
    raise exception 'readback: rpc_crm_follow_ups is not the deal gate';
  end if;
  select string_agg(c.relname || '.' || pol.polname, ', ' order by c.relname, pol.polname) into drifted
    from pg_policy pol
    join pg_class c on c.oid = pol.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    join jn_deal_shortcut_policies before on before.relname = c.relname and before.polname = pol.polname
   where n.nspname = 'public'
     and not (c.relname = 'crm_activities' and pol.polname in ('crm_acts_select', 'crm_acts_insert', 'crm_acts_update'))
     and (coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') is distinct from before.using_expr
       or coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), '') is distinct from before.check_expr);
  if drifted is not null then
    raise exception 'readback: a policy changed: %', drifted;
  end if;
  if (select count(*) from jn_deal_shortcut_policies) is distinct from (
       select count(*) from pg_policy pol
         join pg_class c on c.oid = pol.polrelid
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname in ('crm_activities', 'crm_attachments', 'deals', 'tasks', 'profiles')) then
    raise exception 'readback: the number of policies on activities, attachments, deals, tasks or profiles changed';
  end if;
end
$readback$;

commit;
