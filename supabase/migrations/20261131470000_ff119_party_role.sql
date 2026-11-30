-- FF-119 (Francis Santos, Nov 30 2026, 4:19 PM ET, confirmed 4:45 PM ET, Gmail 1a22e6b74a570a23).
-- Example file MD-26-97532 on TEST. Read-only check: the coordinator contact
-- (contact type agent_tc) was stored on deal_participants as Buyer Agent, while
-- another person was already the Buyer Agent. File Overview > Parties reads that
-- order role and labeled him Selling Agent. Contacts showed Transaction coordinator.
-- This file changes that stored role to Buyer Agent TC or Listing Agent TC, and
-- records the link to the agent on that side the same way an insert of that role does.
-- It runs only when another person already holds the agent role, so the only agent
-- on a side is left in place. It records each change so the rollback can undo it.
-- Changing the order role changes what that person can see once they have a login.
-- IMPORTANT: inserting the agent_tc_links row fires agent_tc_place_on_link then
-- place_agent_tcs, which places the TC on EVERY file that agent is on (including
-- Closed and demo files) and grants the TC access to all of that agent's current
-- and FUTURE files once the TC has a login. Those extra placed rows are recorded
-- in placed_ids so the rollback can remove them.
-- Skips Refinance files (a legacy agent pair would make participant_refi_guard
-- abort the whole migration) and staff TCs (matches the insert path).
-- Needs another builder's review before merge (AGENTS.md rule 27).
-- Not applied by this commit. Do not apply this file on production.
-- Rollback: supabase/rollbacks/20261131470000_ff119_party_role.sql
begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';

do $ff119_check$
begin
  if to_regclass('public.deal_participants') is null
     or to_regclass('public.contacts') is null
     or to_regclass('public.agent_tc_links') is null then
    raise exception 'drift: deal_participants, contacts, or agent_tc_links is missing';
  end if;
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'contacts' and column_name = 'contact_type'
  ) then
    raise exception 'drift: contacts.contact_type is missing';
  end if;
  if to_regprocedure('private.same_person(uuid,uuid)') is null then
    raise exception 'drift: private.same_person(uuid,uuid) is missing';
  end if;
end
$ff119_check$;

create table if not exists private.ff119_party_role_repair (
  participant_id uuid primary key,
  old_role text not null,
  new_role text not null,
  link_ids uuid[] not null default '{}',
  placed_ids uuid[] not null default '{}',
  repaired_at timestamptz not null default now()
);
revoke all on table private.ff119_party_role_repair from public, anon, authenticated;

do $ff119_repair$
declare
  r record;
  new_role text;
  new_links uuid[];
  before_ids uuid[];
  new_placed uuid[];
begin
  for r in
    select dp.id, dp.deal_id, dp.contact_id, dp.role
      from public.deal_participants dp
      join public.contacts c on c.id = dp.contact_id
      join public.deals d on d.id = dp.deal_id
     where c.contact_type = 'agent_tc'
       and d.transaction_type is distinct from 'Refinance'
       and not private.tc_is_staff(dp.contact_id)
       and dp.role in ('Buyer Agent', 'Listing Agent')
       and exists (
         select 1 from public.deal_participants other
          where other.deal_id = dp.deal_id
            and other.role = dp.role
            and other.id <> dp.id
            and not private.same_person(other.contact_id, dp.contact_id)
       )
       and not exists (
         select 1 from public.deal_participants already
          where already.deal_id = dp.deal_id
            and already.contact_id = dp.contact_id
            and already.role = dp.role || ' TC'
       )
       and not exists (
         select 1 from private.ff119_party_role_repair fixed
          where fixed.participant_id = dp.id
       )
  loop
    new_role := r.role || ' TC';
    update public.deal_participants
       set role = new_role
     where id = r.id
       and role = r.role;
    select coalesce(array_agg(id), '{}') into before_ids from public.deal_participants where contact_id = r.contact_id;
    with ins as (
      insert into public.agent_tc_links (agent_contact_id, tc_contact_id)
      select distinct a.contact_id, r.contact_id
        from public.deal_participants a
       where a.deal_id = r.deal_id
         and a.role = r.role
         and not private.same_person(a.contact_id, r.contact_id)
      on conflict (agent_contact_id, tc_contact_id) do nothing
      returning id
    )
    select coalesce(array_agg(id), '{}') into new_links from ins;
    -- rows the new link placed on the agent's other files (agent_tc_place_on_link -> place_agent_tcs)
    select coalesce(array_agg(id), '{}') into new_placed from public.deal_participants
     where contact_id = r.contact_id and not (id = any(before_ids));
    insert into private.ff119_party_role_repair (participant_id, old_role, new_role, link_ids, placed_ids)
    values (r.id, r.role, new_role, coalesce(new_links, '{}'), new_placed);
    raise notice 'FF-119: participant % % -> %, links added %, placed on % other file(s)', r.id, r.role, new_role, cardinality(new_links), cardinality(new_placed);
  end loop;
end
$ff119_repair$;

commit;
