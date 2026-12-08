-- Rolls back MF-130: removes the four wire default functions (including the masked read), their one private helper and the table.
-- This DELETES every saved agent wire default. Agents type their wire instructions on the task again.
-- No other table, policy or function is touched.
begin;
set local lock_timeout = '3s';
do $guard$
begin
  if to_regclass('public.agent_wire_default') is null then raise exception 'rollback: public.agent_wire_default is missing; nothing to roll back'; end if;
end
$guard$;
drop function if exists public.get_my_wire_default();
drop function if exists public.get_my_wire_default_masked();
drop function if exists public.save_my_wire_default(jsonb);
drop function if exists public.clear_my_wire_default();
drop function if exists private.is_agent_for_wire_default(uuid);
drop table public.agent_wire_default;
do $verify$
begin
  if to_regclass('public.agent_wire_default') is not null then raise exception 'verify: table still exists'; end if;
  if to_regprocedure('public.get_my_wire_default()') is not null then raise exception 'verify: function still exists'; end if;
end
$verify$;
commit;
