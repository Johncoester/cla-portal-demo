-- FF-119 (Francis Santos, Nov 30 2026, 4:19 PM ET, confirmed 4:45 PM ET, Gmail 1a22e6b74a570a23).
-- Example file MD-26-97532 on TEST. Read-only check: the coordinator contact
-- (contact type agent_tc) was stored on deal_participants as Buyer Agent, while
-- another person was already the Buyer Agent. File Overview > Parties reads that
-- order role and labeled him Selling Agent. Contacts showed Transaction coordinator.
--
-- What this file changes
-- It rewrites that order row to Buyer Agent TC or Listing Agent TC, only when:
--   * the contact type is agent_tc (Transaction coordinator),
--   * the row is Buyer Agent or Listing Agent,
--   * a different person (not the same contact and not the same email) already holds that agent role,
--   * the file is not a Refinance,
--   * the contact is not a CLA staff login.
-- The only agent on a side is left in place. A staff login is not linked.
--
-- What the link grants
-- Saving the link is the same as adding a Buyer Agent TC or Listing Agent TC in the portal.
-- The existing link trigger then places this coordinator on EVERY file that agent is on,
-- including Closed files and demo files, and on any file that agent is added to later.
-- That is file access, not only the one example file. On TEST today the buyer agent on
-- MD-26-97532 is not on another file, so applying this there places no extra rows.
-- The file is generic. Whoever applies it should read the notice at the end: how many
-- links were added, and how many coordinator rows were placed on the agent's other files.
-- This update does not send the "added to order" email. A person placed by the link
-- trigger is a system add, and that email is skipped.
--
-- Jim's open "Commission information" task on MD-26-97532 stays assigned_role Buyer Agent.
-- This file does not cancel it. Once he has a login, that task still names the agent role.
--
-- The repair table records the old role, the link ids, and the participant ids the link
-- placed, so the rollback can put the file back. Needs another builder's review before
-- merge (AGENTS.md rule 27). Not applied by this commit. Do not apply this file on production.
-- Rollback: supabase/rollbacks/20261131470000_ff119_party_role.sql
begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';

do $ff119_check$
begin
  if to_regclass('public.deal_participants') is null
     or to_regclass('public.contacts') is null
     or to_regclass('public.deals') is null
     or to_regclass('public.agent_tc_links') is null
     or to_regclass('public.tasks') is null then
    raise exception 'drift: deal_participants, contacts, deals, agent_tc_links, or tasks is missing';
  end if;
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'contacts' and column_name = 'contact_type'
  ) or not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'deals' and column_name = 'transaction_type'
  ) then
    raise exception 'drift: contacts.contact_type or deals.transaction_type is missing';
  end if;
  if to_regprocedure('private.same_person(uuid,uuid)') is null
     or to_regprocedure('private.tc_is_staff(uuid)') is null then
    raise exception 'drift: private.same_person(uuid,uuid) or private.tc_is_staff(uuid) is missing';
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
alter table private.ff119_party_role_repair add column if not exists placed_ids uuid[] not null default '{}';
revoke all on table private.ff119_party_role_repair from public, anon, authenticated;

do $ff119_repair$
declare
  r record;
  new_role text;
  before_ids uuid[];
  new_links uuid[];
  placed uuid[];
  link_total integer := 0;
  placed_total integer := 0;
begin
  for r in
    select dp.id, dp.deal_id, dp.contact_id, dp.role
      from public.deal_participants dp
      join public.contacts c on c.id = dp.contact_id
      join public.deals d on d.id = dp.deal_id
     where c.contact_type = 'agent_tc'
       and dp.role in ('Buyer Agent', 'Listing Agent')
       and d.transaction_type is distinct from 'Refinance'
       and not private.tc_is_staff(dp.contact_id)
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
    select coalesce(array_agg(id), '{}') into before_ids
      from public.deal_participants
     where contact_id = r.contact_id;
    update public.deal_participants
       set role = new_role
     where id = r.id
       and role = r.role;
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
    -- The link insert places this coordinator on every file that agent is on.
    -- Those new rows are not the rewritten row. Record them so the rollback can remove them.
    select coalesce(array_agg(id), '{}') into placed
      from public.deal_participants
     where contact_id = r.contact_id
       and not (id = any(before_ids));
    insert into private.ff119_party_role_repair (participant_id, old_role, new_role, link_ids, placed_ids)
    values (r.id, r.role, new_role, coalesce(new_links, '{}'), coalesce(placed, '{}'));
    link_total := link_total + coalesce(cardinality(new_links), 0);
    placed_total := placed_total + coalesce(cardinality(placed), 0);
  end loop;
  raise notice 'FF-119: % link(s) added. % coordinator row(s) placed on the agent''s other files (open, closed, and demo).', link_total, placed_total;
end
$ff119_repair$;

commit;
