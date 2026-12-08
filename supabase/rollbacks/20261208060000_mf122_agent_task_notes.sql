-- Rolls back MF-122: removes the two agent task note functions and the table.
-- This DELETES every saved agent task note. No other table, policy or function is touched.
begin;
set local lock_timeout = '3s';
do $guard$
begin
  if to_regclass('public.agent_task_note') is null then raise exception 'rollback: public.agent_task_note is missing; nothing to roll back'; end if;
end
$guard$;
drop function if exists public.get_agent_task_note(uuid);
drop function if exists public.save_agent_task_note(uuid, text);
drop table public.agent_task_note;
do $verify$
begin
  if to_regclass('public.agent_task_note') is not null then raise exception 'verify: table still exists'; end if;
  if to_regprocedure('public.get_agent_task_note(uuid)') is not null then raise exception 'verify: function still exists'; end if;
end
$verify$;
commit;
