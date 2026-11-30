-- Rollback for 20261131470000_ff119_party_role.sql
-- Puts each repaired order row back to the role it had, removes only the agent
-- links this file added, and removes the participant rows (and their tasks) that
-- those new links placed on the agent's other files. Caveat: if staff later reuse
-- one of those added links, this rollback would still delete it.
-- Not applied by this commit.
begin;
set local lock_timeout = '3s';

do $ff119_rb_check$
begin
  if to_regclass('private.ff119_party_role_repair') is null then
    raise exception 'drift: private.ff119_party_role_repair is missing; nothing to roll back';
  end if;
  if to_regclass('public.deal_participants') is null or to_regclass('public.agent_tc_links') is null then
    raise exception 'drift: deal_participants or agent_tc_links is missing';
  end if;
end
$ff119_rb_check$;

do $ff119_rb$
declare
  r record;
begin
  for r in
    select participant_id, old_role, new_role, link_ids, placed_ids
      from private.ff119_party_role_repair
  loop
    delete from public.tasks where participant_id = any(r.placed_ids);
    delete from public.deal_participants where id = any(r.placed_ids);
    delete from public.agent_tc_links where id = any(r.link_ids);
    update public.deal_participants
       set role = r.old_role
     where id = r.participant_id
       and role = r.new_role;
  end loop;
end
$ff119_rb$;

drop table private.ff119_party_role_repair;

commit;
