-- MF-122 (Matt Landsberg, Dec 6 2026; answer Dec 7: "for an agent task, the agent can write notes and CLA can also see them").
-- An agent can keep a private note on each of their own tasks (the Tasks tab). The agent who owns the task writes it. They and CLA staff
-- who can open the file read it. Buyers, sellers, the other side's agent and anyone else get nothing.
-- One new table, public.agent_task_note, with RLS on and NO policy and no grant: it is reached only through the two functions below.
-- Read: the task's owner, or CLA staff (private.is_staffish) who pass private.can_access_deal for the file.
-- Write: only the task's owner, only on a task assigned to the Buyer Agent or Listing Agent role, and not on a cancelled task. An empty note removes it.
-- A staff member who is viewing as an agent (private.is_viewing_as) cannot write: View as is read-only.
-- The note text is never written to the activity log (only "agent note updated"). No existing table, policy, function or grant is changed.
-- Not applied here: the lead applies this file once, TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261208060000_mf122_agent_task_notes.sql
begin;
set local lock_timeout = '3s';

do $guard$
begin
  if to_regclass('public.tasks') is null then raise exception 'drift: public.tasks is missing'; end if;
  if to_regprocedure('private.effective_uid()') is null or to_regprocedure('private.is_staffish()') is null or to_regprocedure('private.can_access_deal(uuid)') is null
     or to_regprocedure('private.log_activity(uuid,text,text,uuid,text)') is null or to_regprocedure('private.is_viewing_as()') is null then
    raise exception 'drift: a private helper (effective_uid, is_staffish, can_access_deal, log_activity or is_viewing_as) is missing';
  end if;
  if to_regclass('public.agent_task_note') is not null then raise exception 'already applied: public.agent_task_note exists. Do not apply this file twice.'; end if;
  if to_regprocedure('public.get_agent_task_note(uuid)') is not null or to_regprocedure('public.save_agent_task_note(uuid,text)') is not null then
    raise exception 'already applied: an agent task note function exists. Do not apply this file twice.';
  end if;
end
$guard$;

create table public.agent_task_note (
  task_id uuid primary key references public.tasks(id) on delete cascade,
  note text not null check (length(btrim(note)) between 1 and 4000),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
alter table public.agent_task_note enable row level security;
revoke all on table public.agent_task_note from public, anon, authenticated;

create or replace function public.get_agent_task_note(p_task uuid) returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare pid uuid := private.effective_uid(); t public.tasks; n public.agent_task_note;
begin
  if pid is null then raise exception 'Not available' using errcode = '42501'; end if;
  select * into t from public.tasks where id = p_task;
  if not found or t.assigned_role not in ('Buyer Agent', 'Listing Agent') then return null; end if;
  if not (private.can_access_deal(t.deal_id) and (t.owner_profile_id is not distinct from pid or private.is_staffish())) then return null; end if;
  select * into n from public.agent_task_note where task_id = p_task;
  if not found then return jsonb_build_object('note', '', 'updatedAt', null); end if;
  return jsonb_build_object('note', n.note, 'updatedAt', n.updated_at);
end $function$;

create or replace function public.save_agent_task_note(p_task uuid, p_note text) returns void
language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare pid uuid := private.effective_uid(); t public.tasks; txt text := btrim(coalesce(p_note, ''));
begin
  if pid is null then raise exception 'Not available' using errcode = '42501'; end if;
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  select * into t from public.tasks where id = p_task;
  if not found or t.assigned_role not in ('Buyer Agent', 'Listing Agent') or t.status = 'cancelled'
     or t.owner_profile_id is distinct from pid or not private.can_access_deal(t.deal_id) then
    raise exception 'Not available' using errcode = '42501';
  end if;
  if length(txt) > 4000 then raise exception 'Notes can be up to 4,000 characters.' using errcode = '22023'; end if;
  if txt = '' then
    delete from public.agent_task_note where task_id = p_task;
  else
    insert into public.agent_task_note (task_id, note, updated_by, updated_at) values (p_task, txt, pid, now())
    on conflict (task_id) do update set note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
  end if;
  perform private.log_activity(t.deal_id, 'task.agent_note', 'task', t.id, 'Agent note updated');
end $function$;

revoke all on function public.get_agent_task_note(uuid) from public, anon;
revoke all on function public.save_agent_task_note(uuid, text) from public, anon;
grant execute on function public.get_agent_task_note(uuid) to authenticated;
grant execute on function public.save_agent_task_note(uuid, text) to authenticated;

do $verify$
begin
  if to_regclass('public.agent_task_note') is null then raise exception 'verify: table missing'; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.agent_task_note'::regclass) then raise exception 'verify: RLS is not on'; end if;
  if exists (select 1 from pg_policy where polrelid = 'public.agent_task_note'::regclass) then raise exception 'verify: the table must have no policy'; end if;
  if has_table_privilege('authenticated', 'public.agent_task_note', 'select') or has_table_privilege('anon', 'public.agent_task_note', 'select') then raise exception 'verify: direct table access is open'; end if;
  if has_function_privilege('anon', 'public.get_agent_task_note(uuid)', 'execute') or has_function_privilege('anon', 'public.save_agent_task_note(uuid,text)', 'execute') then raise exception 'verify: anon can run the functions'; end if;
end
$verify$;
commit;
