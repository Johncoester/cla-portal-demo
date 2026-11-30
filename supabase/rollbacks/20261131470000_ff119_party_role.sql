-- Rollback for 20261131470000_ff119_party_role.sql
-- Removes the coordinator rows the link placed on the agent's other files (and the
-- tasks those rows created), then the links this file added, then puts the rewritten
-- order row back to Buyer Agent or Listing Agent.
--
-- Links are deleted by the id this file stored. If staff later add the same agent and
-- coordinator through the screen, the database keeps this link id (on conflict do
-- nothing). Rolling this file back would remove that later link too.
-- Not applied by this commit. Do not apply this file on production.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';

do $ff119_rb_check$
begin
  if to_regclass('private.ff119_party_role_repair') is null then
    raise exception 'drift: private.ff119_party_role_repair is missing; nothing to roll back';
  end if;
  if to_regclass('public.deal_participants') is null
     or to_regclass('public.agent_tc_links') is null
     or to_regclass('public.tasks') is null then
    raise exception 'drift: deal_participants, agent_tc_links, or tasks is missing';
  end if;
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'private' and table_name = 'ff119_party_role_repair' and column_name = 'placed_ids'
  ) then
    raise exception 'drift: private.ff119_party_role_repair.placed_ids is missing';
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
    delete from public.tasks where participant_id = any(coalesce(r.placed_ids, '{}'));
    delete from public.deal_participants where id = any(coalesce(r.placed_ids, '{}'));
    delete from public.agent_tc_links where id = any(coalesce(r.link_ids, '{}'));
    update public.deal_participants
       set role = r.old_role
     where id = r.participant_id
       and role = r.new_role;
  end loop;
end
$ff119_rb$;

drop table private.ff119_party_role_repair;

commit;
