-- FF-120 (Francis, Dec 9 2026 5:59 PM ET; confirmed 6:28 PM ET: "A. Yes B. Yes C. Additional").
-- An agent can upload their commission wire instructions as a PDF on My Agent Profile, next to the typed bank fields (MF-130).
-- When they choose Wire on the Commission information task and answer Yes to "Send to the wire instructions previously provided?",
-- a copy of the PDF is attached to that task, so CLA staff see it with the task.
--
-- Who can see what (the same rule as the typed fields):
--  * The profile PDF: only the agent who owns it. Nobody else, staff included, reads the profile copy (staff never read the typed
--    profile default either). It lives at agent-wire-pdfs/<agent id>/profile/<random id>.pdf.
--  * The task copy: the agent who owns the task, and CLA staff (private.is_staffish) who can open the file (private.can_access_deal),
--    the same rule as the MF-122 agent task note. Buyers, sellers, other agents, outside TCs and signed-out users get nothing.
--    It lives at agent-wire-pdfs/<agent id>/tasks/<task id>/<random id>.pdf and is kept when the agent later replaces or removes
--    their profile PDF (it is what they sent on that task).
--
-- What this file adds:
--  1. A private storage bucket agent-wire-pdfs (not public, PDF only, 10 MB). No public URL: files are read through short-lived signed URLs.
--  2. Two tables, public.agent_wire_pdf (one row per agent) and public.task_wire_pdf (one row per task), RLS on, NO policy, no grant.
--     They are reached only through the six functions below.
--  3. Three policies on storage.objects for this bucket only: read, upload and delete. They call one private helper,
--     private.agent_wire_pdf_object_ok(name, op). Upload and delete are refused while viewing as someone (View as is read-only).
--     There is no update policy (files are never overwritten; a replacement is a new file).
-- No existing table, policy, function or grant is changed. Not applied here: the lead applies this file once, TEST only,
-- after merge and review (rule 27). Never production.
-- Rollback: supabase/rollbacks/20261209200000_ff120_agent_wire_pdf.sql
begin;
set local lock_timeout = '3s';

do $guard$
begin
  if to_regclass('public.profiles') is null or to_regclass('public.tasks') is null then raise exception 'drift: public.profiles or public.tasks is missing'; end if;
  if to_regclass('public.agent_wire_default') is null or to_regprocedure('private.is_agent_for_wire_default(uuid)') is null then
    raise exception 'drift: MF-130 (agent_wire_default) is not applied. Apply 20261208050000_mf130_agent_wire_default.sql first.';
  end if;
  if to_regprocedure('private.effective_uid()') is null or to_regprocedure('private.is_viewing_as()') is null or to_regprocedure('private.is_staffish()') is null
     or to_regprocedure('private.can_access_deal(uuid)') is null or to_regprocedure('private.log_activity(uuid,text,text,uuid,text)') is null then
    raise exception 'drift: a private helper (effective_uid, is_viewing_as, is_staffish, can_access_deal or log_activity) is missing';
  end if;
  if to_regclass('public.agent_wire_pdf') is not null or to_regclass('public.task_wire_pdf') is not null then
    raise exception 'already applied: public.agent_wire_pdf or public.task_wire_pdf exists. Do not apply this file twice.';
  end if;
  if to_regprocedure('private.agent_wire_pdf_object_ok(text,text)') is not null or to_regprocedure('public.get_my_wire_pdf()') is not null then
    raise exception 'already applied: a wire PDF function exists. Do not apply this file twice.';
  end if;
  if to_regclass('storage.objects') is not null then
    if exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'agent_wire_pdf_%') then
      raise exception 'drift: an agent_wire_pdf storage policy already exists';
    end if;
    if exists (select 1 from storage.buckets where id = 'agent-wire-pdfs') then raise exception 'drift: storage bucket agent-wire-pdfs already exists'; end if;
  end if;
end
$guard$;

create table public.agent_wire_pdf (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null check (length(btrim(file_name)) between 1 and 200),
  size_bytes bigint not null default 0 check (size_bytes between 0 and 10485760),
  uploaded_at timestamptz not null default now()
);
alter table public.agent_wire_pdf enable row level security;
revoke all on table public.agent_wire_pdf from public, anon, authenticated;

create table public.task_wire_pdf (
  task_id uuid primary key references public.tasks(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null unique,
  source_path text not null,
  file_name text not null check (length(btrim(file_name)) between 1 and 200),
  size_bytes bigint not null default 0 check (size_bytes between 0 and 10485760),
  attached_at timestamptz not null default now()
);
alter table public.task_wire_pdf enable row level security;
revoke all on table public.task_wire_pdf from public, anon, authenticated;

-- The agent's own Commission information task that they may attach to: a commissions task for the Buyer Agent or Listing Agent role,
-- not cancelled, on a file they can open, and theirs (they own it, or nobody owns it yet and it is their own party copy).
create or replace function private.wire_pdf_task_ok(p_task uuid, pid uuid) returns boolean
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare t public.tasks;
begin
  if p_task is null or pid is null then return false; end if;
  select * into t from public.tasks where id = p_task;
  if not found or t.template_code is distinct from 'commissions' or t.assigned_role not in ('Buyer Agent', 'Listing Agent') or t.status = 'cancelled' then return false; end if;
  if not private.can_access_deal(t.deal_id) then return false; end if;
  return t.owner_profile_id = pid
      or (t.owner_profile_id is null and t.participant_id is not null and exists (
            select 1 from public.deal_participants dp join public.contacts c on c.id = dp.contact_id
            where dp.id = t.participant_id and c.profile_id = pid));
end $function$;
revoke all on function private.wire_pdf_task_ok(uuid, uuid) from public, anon, authenticated;

-- The one check the storage policies call. op is 'read', 'insert' or 'delete'. auth.uid() is the person signed in (not the person viewed as).
--  read:   the owner reads anything in their own folder; CLA staff on the file read a task copy that is attached to a task.
--  insert: an active agent, not viewing as, writes <own id>/profile/<uuid>.pdf, or <own id>/tasks/<task>/<uuid>.pdf for their own Commission task.
--  delete: an active agent, not viewing as, deletes a file in their own profile folder (an old or removed profile PDF). Task copies are kept.
create or replace function private.agent_wire_pdf_object_ok(p_name text, p_op text) returns boolean
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare
  me uuid := auth.uid();
  uid_re constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  w public.task_wire_pdf;
  d uuid;
begin
  if me is null or p_name is null then return false; end if;
  if p_op = 'read' then
    if split_part(p_name, '/', 1) = me::text and p_name ~ ('^' || uid_re || '/(profile/' || uid_re || '|tasks/' || uid_re || '/' || uid_re || ')\.pdf$')
       and private.is_agent_for_wire_default(me) then
      return true;
    end if;
    select * into w from public.task_wire_pdf where storage_path = p_name;
    if not found then return false; end if;
    select deal_id into d from public.tasks where id = w.task_id;
    return d is not null and private.is_staffish() and private.can_access_deal(d);
  end if;
  if p_op not in ('insert', 'delete') then return false; end if;
  if private.is_viewing_as() or private.effective_uid() is distinct from me or not private.is_agent_for_wire_default(me) then return false; end if;
  if p_name ~ ('^' || me::text || '/profile/' || uid_re || '\.pdf$') then return true; end if;
  if p_op = 'insert' and p_name ~ ('^' || me::text || '/tasks/' || uid_re || '/' || uid_re || '\.pdf$') then
    return private.wire_pdf_task_ok(split_part(p_name, '/', 3)::uuid, me);
  end if;
  return false;
end $function$;
revoke all on function private.agent_wire_pdf_object_ok(text, text) from public, anon;
grant execute on function private.agent_wire_pdf_object_ok(text, text) to authenticated;

-- The uploaded file's size and type as storage recorded them (null when this database has no storage schema).
create or replace function private.wire_pdf_object_meta(p_name text) returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare m jsonb;
begin
  if to_regclass('storage.objects') is null then return null; end if;
  execute 'select coalesce(metadata, ''{}''::jsonb) from storage.objects where bucket_id = $1 and name = $2' into m using 'agent-wire-pdfs', p_name;
  return m;
end $function$;
revoke all on function private.wire_pdf_object_meta(text) from public, anon, authenticated;

create or replace function private.wire_pdf_check_object(p_name text) returns bigint
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare m jsonb; sz bigint;
begin
  if to_regclass('storage.objects') is null then return 0; end if;
  m := private.wire_pdf_object_meta(p_name);
  if m is null then raise exception 'The PDF did not finish uploading. Choose the file again.' using errcode = '22023'; end if;
  if coalesce(m ->> 'mimetype', '') <> 'application/pdf' then raise exception 'Only PDF files can be saved here.' using errcode = '22023'; end if;
  sz := coalesce(nullif(m ->> 'size', ''), '0')::bigint;
  if sz > 10485760 then raise exception 'The PDF is larger than 10 MB. Save a smaller PDF.' using errcode = '22023'; end if;
  return sz;
end $function$;
revoke all on function private.wire_pdf_check_object(text) from public, anon, authenticated;

create or replace function private.wire_pdf_clean_name(p_name text) returns text
language sql immutable
set search_path to 'pg_catalog' as $function$
  select left(coalesce(nullif(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]/\\]', '', 'g')), ''), 'Wire instructions.pdf'), 200)
$function$;
revoke all on function private.wire_pdf_clean_name(text) from public, anon, authenticated;

-- The agent's saved PDF (name, size, date). Agents only, their own only. While viewing as an agent the path is left out,
-- so nothing can be opened from it (the file policy refuses anyway).
create or replace function public.get_my_wire_pdf() returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare pid uuid := private.effective_uid(); r public.agent_wire_pdf;
begin
  if pid is null then raise exception 'Not available' using errcode = '42501'; end if;
  if not private.is_agent_for_wire_default(pid) then return null; end if;
  select * into r from public.agent_wire_pdf where profile_id = pid;
  if not found then return null; end if;
  if private.is_viewing_as() then
    return jsonb_build_object('fileName', r.file_name, 'sizeBytes', r.size_bytes, 'uploadedAt', r.uploaded_at, 'viewAs', true);
  end if;
  return jsonb_build_object('path', r.storage_path, 'fileName', r.file_name, 'sizeBytes', r.size_bytes, 'uploadedAt', r.uploaded_at);
end $function$;

-- Save (or replace) the agent's PDF after the browser uploaded it to <own id>/profile/<uuid>.pdf.
-- Returns the previous path, so the browser can delete the old file.
create or replace function public.save_my_wire_pdf(p_path text, p_name text) returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare pid uuid := private.effective_uid(); prev text; sz bigint; nm text := private.wire_pdf_clean_name(p_name);
begin
  if pid is null then raise exception 'Not available' using errcode = '42501'; end if;
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  if not private.is_agent_for_wire_default(pid) then raise exception 'Not available' using errcode = '42501'; end if;
  if coalesce(p_path, '') !~ ('^' || pid::text || '/profile/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$') then
    raise exception 'Not available' using errcode = '42501';
  end if;
  if lower(nm) !~ '\.pdf$' then nm := left(nm, 196) || '.pdf'; end if;
  sz := private.wire_pdf_check_object(p_path);
  select storage_path into prev from public.agent_wire_pdf where profile_id = pid for update;
  insert into public.agent_wire_pdf (profile_id, storage_path, file_name, size_bytes, uploaded_at)
  values (pid, p_path, nm, sz, now())
  on conflict (profile_id) do update set storage_path = excluded.storage_path, file_name = excluded.file_name, size_bytes = excluded.size_bytes, uploaded_at = now();
  return jsonb_build_object('previousPath', case when prev is distinct from p_path then prev end);
end $function$;

-- Remove the agent's saved PDF. Returns the path so the browser can delete the file. Copies already attached to tasks stay.
create or replace function public.clear_my_wire_pdf() returns text
language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare pid uuid := private.effective_uid(); prev text;
begin
  if pid is null then raise exception 'Not available' using errcode = '42501'; end if;
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  delete from public.agent_wire_pdf where profile_id = pid returning storage_path into prev;
  return prev;
end $function$;

-- The PDF attached to a Commission task, and (for the agent who owns the task) their saved profile PDF.
-- task: the task's owner, or CLA staff who can open the file. mine: the task's owner only. Anyone else: null.
create or replace function public.get_task_wire_pdf(p_task uuid) returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare pid uuid := private.effective_uid(); t public.tasks; w public.task_wire_pdf; r public.agent_wire_pdf; owner boolean; staff boolean; va boolean;
begin
  if pid is null then raise exception 'Not available' using errcode = '42501'; end if;
  select * into t from public.tasks where id = p_task;
  if not found or t.template_code is distinct from 'commissions' or t.assigned_role not in ('Buyer Agent', 'Listing Agent') then return null; end if;
  if not private.can_access_deal(t.deal_id) then return null; end if;
  owner := private.wire_pdf_task_ok(p_task, pid) and private.is_agent_for_wire_default(pid);
  staff := private.is_staffish();
  if not (owner or staff) then return null; end if;
  va := private.is_viewing_as();
  select * into w from public.task_wire_pdf where task_id = p_task;
  if owner then select * into r from public.agent_wire_pdf where profile_id = pid; end if;
  return jsonb_build_object(
    'task', case when w.task_id is null then null else jsonb_strip_nulls(jsonb_build_object('path', case when not va then w.storage_path end, 'fileName', w.file_name,
              'sizeBytes', w.size_bytes, 'attachedAt', w.attached_at, 'sourcePath', case when owner and not va then w.source_path end)) end,
    'mine', case when not owner or r.profile_id is null then null else jsonb_strip_nulls(jsonb_build_object('path', case when not va then r.storage_path end,
              'fileName', r.file_name, 'sizeBytes', r.size_bytes, 'uploadedAt', r.uploaded_at, 'viewAs', case when va then true end)) end);
end $function$;

-- Attach the agent's saved PDF to their own Commission task. The browser has copied it to <own id>/tasks/<task>/<uuid>.pdf.
-- Replaces an earlier attachment on the same task (the earlier copy is kept in storage but no longer shown).
create or replace function public.attach_my_wire_pdf_to_task(p_task uuid, p_path text) returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare pid uuid := private.effective_uid(); r public.agent_wire_pdf; t public.tasks; sz bigint;
begin
  if pid is null then raise exception 'Not available' using errcode = '42501'; end if;
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  if not private.is_agent_for_wire_default(pid) or not private.wire_pdf_task_ok(p_task, pid) then raise exception 'Not available' using errcode = '42501'; end if;
  if coalesce(p_path, '') !~ ('^' || pid::text || '/tasks/' || p_task::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$') then
    raise exception 'Not available' using errcode = '42501';
  end if;
  select * into r from public.agent_wire_pdf where profile_id = pid;
  if not found then raise exception 'You have no wire instructions PDF saved on your profile.' using errcode = '22023'; end if;
  sz := private.wire_pdf_check_object(p_path);
  select * into t from public.tasks where id = p_task;
  insert into public.task_wire_pdf (task_id, profile_id, storage_path, source_path, file_name, size_bytes, attached_at)
  values (p_task, pid, p_path, r.storage_path, r.file_name, coalesce(nullif(sz, 0), r.size_bytes), now())
  on conflict (task_id) do update set profile_id = excluded.profile_id, storage_path = excluded.storage_path, source_path = excluded.source_path,
    file_name = excluded.file_name, size_bytes = excluded.size_bytes, attached_at = now();
  perform private.log_activity(t.deal_id, 'task.wire_pdf', 'task', t.id, 'Wire instructions PDF attached');
  return jsonb_build_object('fileName', r.file_name, 'sourcePath', r.storage_path);
end $function$;

-- The agent no longer sends to the saved instructions on this task (picked No, or not Wire): the PDF is no longer shown with the task.
create or replace function public.detach_my_wire_pdf_from_task(p_task uuid) returns void
language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare pid uuid := private.effective_uid(); t public.tasks;
begin
  if pid is null then raise exception 'Not available' using errcode = '42501'; end if;
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  if not private.wire_pdf_task_ok(p_task, pid) then raise exception 'Not available' using errcode = '42501'; end if;
  delete from public.task_wire_pdf where task_id = p_task;
  if found then
    select * into t from public.tasks where id = p_task;
    perform private.log_activity(t.deal_id, 'task.wire_pdf', 'task', t.id, 'Wire instructions PDF removed from the task');
  end if;
end $function$;

revoke all on function public.get_my_wire_pdf() from public, anon;
revoke all on function public.save_my_wire_pdf(text, text) from public, anon;
revoke all on function public.clear_my_wire_pdf() from public, anon;
revoke all on function public.get_task_wire_pdf(uuid) from public, anon;
revoke all on function public.attach_my_wire_pdf_to_task(uuid, text) from public, anon;
revoke all on function public.detach_my_wire_pdf_from_task(uuid) from public, anon;
grant execute on function public.get_my_wire_pdf() to authenticated;
grant execute on function public.save_my_wire_pdf(text, text) to authenticated;
grant execute on function public.clear_my_wire_pdf() to authenticated;
grant execute on function public.get_task_wire_pdf(uuid) to authenticated;
grant execute on function public.attach_my_wire_pdf_to_task(uuid, text) to authenticated;
grant execute on function public.detach_my_wire_pdf_from_task(uuid) to authenticated;

-- Storage: Supabase always has it. A scratch database without the storage schema (test-migrations-apply-clean) skips this part.
do $storage$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'storage is not here: the agent-wire-pdfs bucket and its policies are skipped';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('agent-wire-pdfs', 'agent-wire-pdfs', false, 10485760, array['application/pdf']::text[]);
  create policy agent_wire_pdf_read on storage.objects for select to authenticated
    using (bucket_id = 'agent-wire-pdfs' and private.agent_wire_pdf_object_ok(name, 'read'));
  create policy agent_wire_pdf_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'agent-wire-pdfs' and private.agent_wire_pdf_object_ok(name, 'insert'));
  create policy agent_wire_pdf_delete on storage.objects for delete to authenticated
    using (bucket_id = 'agent-wire-pdfs' and private.agent_wire_pdf_object_ok(name, 'delete'));
end
$storage$;

do $verify$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.agent_wire_pdf'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.task_wire_pdf'::regclass) then raise exception 'verify: RLS is not on'; end if;
  if exists (select 1 from pg_policy where polrelid in ('public.agent_wire_pdf'::regclass, 'public.task_wire_pdf'::regclass)) then raise exception 'verify: the tables must have no policy'; end if;
  if has_table_privilege('authenticated', 'public.agent_wire_pdf', 'select') or has_table_privilege('anon', 'public.agent_wire_pdf', 'select')
     or has_table_privilege('authenticated', 'public.task_wire_pdf', 'select') or has_table_privilege('anon', 'public.task_wire_pdf', 'select') then
    raise exception 'verify: direct table access is open';
  end if;
  if has_function_privilege('anon', 'public.get_my_wire_pdf()', 'execute') or has_function_privilege('anon', 'public.save_my_wire_pdf(text,text)', 'execute')
     or has_function_privilege('anon', 'public.clear_my_wire_pdf()', 'execute') or has_function_privilege('anon', 'public.get_task_wire_pdf(uuid)', 'execute')
     or has_function_privilege('anon', 'public.attach_my_wire_pdf_to_task(uuid,text)', 'execute') or has_function_privilege('anon', 'public.detach_my_wire_pdf_from_task(uuid)', 'execute')
     or has_function_privilege('anon', 'private.agent_wire_pdf_object_ok(text,text)', 'execute') then
    raise exception 'verify: anon can run a wire PDF function';
  end if;
  if has_function_privilege('authenticated', 'private.wire_pdf_task_ok(uuid,uuid)', 'execute') or has_function_privilege('authenticated', 'private.wire_pdf_check_object(text)', 'execute') then
    raise exception 'verify: a private wire PDF helper is open to signed-in users';
  end if;
  if to_regclass('storage.objects') is not null then
    if (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'agent_wire_pdf_%') <> 3 then raise exception 'verify: expected 3 storage policies'; end if;
    if exists (select 1 from storage.buckets where id = 'agent-wire-pdfs' and (public or file_size_limit is distinct from 10485760 or allowed_mime_types is distinct from array['application/pdf']::text[])) then
      raise exception 'verify: the bucket must be private, 10 MB, PDF only';
    end if;
  end if;
end
$verify$;
commit;
