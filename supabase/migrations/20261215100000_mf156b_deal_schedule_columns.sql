-- MF-156b (Matt Landsberg, email Dec 14 2026 3:58 PM ET, Gmail 1a27659a51e4f60c; confirmed Dec 14 5:10 PM ET, Gmail 1a2769b722dc05be):
-- "For both buyer and seller users, do not show the scheduling details for the opposing sides." / "Final agreed closing date/time should
-- NOT show on both sides. Each side only sees their own details." MF-156 (PR 653) hides them on screen; this stops the database sending them.
--
-- How: signed-in users lose SELECT on 69 scheduling columns of public.deals (column privileges; every other column stays readable,
-- RLS on rows is unchanged). Those columns are read through one new function, public.deal_schedule_fields(deal ids):
--   * a Client-Buyer-only or Client-Seller-only viewer on that file gets their own side's columns only (sched_<side>_*, <side> signing
--     fields, their side's settlement agent / notary). Never the other side's, never the file's agreed closing (scheduled_*, closing_time,
--     closing_manual_*), never the processor's scheduling notes.
--   * everyone else who can open the file (agents, an agent who is also a client, agent TCs, CLA staff) gets all of them, as today.
-- Writes are unchanged (UPDATE privileges are not touched; the existing RPCs are SECURITY DEFINER).
-- Maintenance note: SELECT is now granted per column. A later migration that adds a column to deals must grant SELECT on it to
-- authenticated (the self-check below and test/test-mf-156b-*.sh list the hidden set).
-- Rollback: supabase/rollbacks/20261215100000_mf156b_deal_schedule_columns.sql.
begin;

create or replace function public.deal_schedule_fields(p_deals uuid[])
returns table (deal_id uuid, fields jsonb)
language sql
stable
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
as $fn$
  with me as (
    select private.me_role() as role, private.my_contact_id() as cid, private.effective_uid() as uid, private.viewer_is_demo() as demo,
           -- the roles can_access_deal lets open every file (checked once, not per file)
           coalesce(private.me_role() is not null and (private.is_admin() or private.me_role() in ('Processor', 'Sales Team', 'Transaction Coordinator')), false) as broad
  ),
  d as (
    select x.*
    from public.deals x
    where x.id = any (coalesce(p_deals[1:1000], '{}'::uuid[]))
      and x.is_demo is not distinct from (select demo from me)
      and ((select broad from me) or private.can_access_deal(x.id))
  ),
  s as (
    -- 'buyer' / 'seller' when every role the viewer holds on that file is that one client role (and no agent-TC link); otherwise null
    select d.id,
           case when (select role from me) = 'Outside user'
                 and cardinality(private.linked_agent_roles((select uid from me), d.id)) = 0 then (
             select case when count(*) > 0 and bool_and(p.role in ('Client-Buyer', 'Client-Seller')) and count(distinct p.role) = 1
                         then min(case p.role when 'Client-Buyer' then 'buyer' else 'seller' end) end
             from public.deal_participants p
             where p.deal_id = d.id and p.contact_id = (select cid from me))
           end as only_side
    from d
  )
  select d.id,
         case s.only_side
           when 'buyer' then jsonb_build_object('sched_buyer_ask', d.sched_buyer_ask, 'sched_buyer_date', d.sched_buyer_date, 'sched_buyer_time', d.sched_buyer_time, 'sched_buyer_place', d.sched_buyer_place, 'sched_buyer_office_id', d.sched_buyer_office_id, 'sched_buyer_office_name', d.sched_buyer_office_name, 'sched_buyer_street', d.sched_buyer_street, 'sched_buyer_city', d.sched_buyer_city, 'sched_buyer_state', d.sched_buyer_state, 'sched_buyer_zip', d.sched_buyer_zip, 'sched_buyer_notes', d.sched_buyer_notes, 'sched_buyer_ron', d.sched_buyer_ron, 'sched_buyer_by', d.sched_buyer_by, 'buyer_sign_status', d.buyer_sign_status, 'buyer_signed_on', d.buyer_signed_on, 'buyer_place_kind', d.buyer_place_kind, 'buyer_office_id', d.buyer_office_id, 'buyer_signing_date', d.buyer_signing_date, 'buyer_signing_time', d.buyer_signing_time, 'buyer_manual_street', d.buyer_manual_street, 'buyer_manual_city', d.buyer_manual_city, 'buyer_manual_state', d.buyer_manual_state, 'buyer_manual_zip', d.buyer_manual_zip, 'settlement_agent_name', d.settlement_agent_name, 'settlement_agent_profile_id', d.settlement_agent_profile_id, 'settlement_agent_confirmed', d.settlement_agent_confirmed, 'settlement_agent_phone', d.settlement_agent_phone, 'settlement_agent_email', d.settlement_agent_email)
           when 'seller' then jsonb_build_object('sched_seller_ask', d.sched_seller_ask, 'sched_seller_date', d.sched_seller_date, 'sched_seller_time', d.sched_seller_time, 'sched_seller_place', d.sched_seller_place, 'sched_seller_office_id', d.sched_seller_office_id, 'sched_seller_office_name', d.sched_seller_office_name, 'sched_seller_street', d.sched_seller_street, 'sched_seller_city', d.sched_seller_city, 'sched_seller_state', d.sched_seller_state, 'sched_seller_zip', d.sched_seller_zip, 'sched_seller_notes', d.sched_seller_notes, 'sched_seller_ron', d.sched_seller_ron, 'sched_seller_by', d.sched_seller_by, 'seller_sign_status', d.seller_sign_status, 'seller_signed_on', d.seller_signed_on, 'seller_place_kind', d.seller_place_kind, 'seller_office_id', d.seller_office_id, 'seller_signing_date', d.seller_signing_date, 'seller_signing_time', d.seller_signing_time, 'seller_manual_street', d.seller_manual_street, 'seller_manual_city', d.seller_manual_city, 'seller_manual_state', d.seller_manual_state, 'seller_manual_zip', d.seller_manual_zip, 'seller_settlement_agent_name', d.seller_settlement_agent_name, 'seller_settlement_agent_profile_id', d.seller_settlement_agent_profile_id, 'seller_settlement_agent_confirmed', d.seller_settlement_agent_confirmed, 'seller_settlement_agent_phone', d.seller_settlement_agent_phone, 'seller_settlement_agent_email', d.seller_settlement_agent_email)
           else jsonb_build_object('sched_buyer_ask', d.sched_buyer_ask, 'sched_buyer_date', d.sched_buyer_date, 'sched_buyer_time', d.sched_buyer_time, 'sched_buyer_place', d.sched_buyer_place, 'sched_buyer_office_id', d.sched_buyer_office_id, 'sched_buyer_office_name', d.sched_buyer_office_name, 'sched_buyer_street', d.sched_buyer_street, 'sched_buyer_city', d.sched_buyer_city, 'sched_buyer_state', d.sched_buyer_state, 'sched_buyer_zip', d.sched_buyer_zip, 'sched_buyer_notes', d.sched_buyer_notes, 'sched_buyer_ron', d.sched_buyer_ron, 'sched_buyer_by', d.sched_buyer_by, 'buyer_sign_status', d.buyer_sign_status, 'buyer_signed_on', d.buyer_signed_on, 'buyer_place_kind', d.buyer_place_kind, 'buyer_office_id', d.buyer_office_id, 'buyer_signing_date', d.buyer_signing_date, 'buyer_signing_time', d.buyer_signing_time, 'buyer_manual_street', d.buyer_manual_street, 'buyer_manual_city', d.buyer_manual_city, 'buyer_manual_state', d.buyer_manual_state, 'buyer_manual_zip', d.buyer_manual_zip, 'settlement_agent_name', d.settlement_agent_name, 'settlement_agent_profile_id', d.settlement_agent_profile_id, 'settlement_agent_confirmed', d.settlement_agent_confirmed, 'settlement_agent_phone', d.settlement_agent_phone, 'settlement_agent_email', d.settlement_agent_email)
             || jsonb_build_object('sched_seller_ask', d.sched_seller_ask, 'sched_seller_date', d.sched_seller_date, 'sched_seller_time', d.sched_seller_time, 'sched_seller_place', d.sched_seller_place, 'sched_seller_office_id', d.sched_seller_office_id, 'sched_seller_office_name', d.sched_seller_office_name, 'sched_seller_street', d.sched_seller_street, 'sched_seller_city', d.sched_seller_city, 'sched_seller_state', d.sched_seller_state, 'sched_seller_zip', d.sched_seller_zip, 'sched_seller_notes', d.sched_seller_notes, 'sched_seller_ron', d.sched_seller_ron, 'sched_seller_by', d.sched_seller_by, 'seller_sign_status', d.seller_sign_status, 'seller_signed_on', d.seller_signed_on, 'seller_place_kind', d.seller_place_kind, 'seller_office_id', d.seller_office_id, 'seller_signing_date', d.seller_signing_date, 'seller_signing_time', d.seller_signing_time, 'seller_manual_street', d.seller_manual_street, 'seller_manual_city', d.seller_manual_city, 'seller_manual_state', d.seller_manual_state, 'seller_manual_zip', d.seller_manual_zip, 'seller_settlement_agent_name', d.seller_settlement_agent_name, 'seller_settlement_agent_profile_id', d.seller_settlement_agent_profile_id, 'seller_settlement_agent_confirmed', d.seller_settlement_agent_confirmed, 'seller_settlement_agent_phone', d.seller_settlement_agent_phone, 'seller_settlement_agent_email', d.seller_settlement_agent_email)
             || jsonb_build_object('scheduled_at', d.scheduled_at, 'scheduled_location', d.scheduled_location, 'scheduled_note', d.scheduled_note, 'scheduled_by', d.scheduled_by, 'scheduled_confirmed_at', d.scheduled_confirmed_at, 'scheduled_office_id', d.scheduled_office_id, 'scheduled_by_role', d.scheduled_by_role, 'closing_time', d.closing_time, 'closing_manual_street', d.closing_manual_street, 'closing_manual_city', d.closing_manual_city, 'closing_manual_state', d.closing_manual_state, 'closing_manual_zip', d.closing_manual_zip, 'scheduling_processor_notes', d.scheduling_processor_notes)
         end
  from d join s on s.id = d.id
$fn$;

revoke all on function public.deal_schedule_fields(uuid[]) from public, anon;
grant execute on function public.deal_schedule_fields(uuid[]) to authenticated;

-- column privileges: SELECT on every deals column except the hidden set
do $cols$
declare hidden text[] := array['sched_buyer_ask', 'sched_buyer_date', 'sched_buyer_time', 'sched_buyer_place', 'sched_buyer_office_id', 'sched_buyer_office_name', 'sched_buyer_street', 'sched_buyer_city', 'sched_buyer_state', 'sched_buyer_zip', 'sched_buyer_notes', 'sched_buyer_ron', 'sched_buyer_by', 'buyer_sign_status', 'buyer_signed_on', 'buyer_place_kind', 'buyer_office_id', 'buyer_signing_date', 'buyer_signing_time', 'buyer_manual_street', 'buyer_manual_city', 'buyer_manual_state', 'buyer_manual_zip', 'settlement_agent_name', 'settlement_agent_profile_id', 'settlement_agent_confirmed', 'settlement_agent_phone', 'settlement_agent_email', 'sched_seller_ask', 'sched_seller_date', 'sched_seller_time', 'sched_seller_place', 'sched_seller_office_id', 'sched_seller_office_name', 'sched_seller_street', 'sched_seller_city', 'sched_seller_state', 'sched_seller_zip', 'sched_seller_notes', 'sched_seller_ron', 'sched_seller_by', 'seller_sign_status', 'seller_signed_on', 'seller_place_kind', 'seller_office_id', 'seller_signing_date', 'seller_signing_time', 'seller_manual_street', 'seller_manual_city', 'seller_manual_state', 'seller_manual_zip', 'seller_settlement_agent_name', 'seller_settlement_agent_profile_id', 'seller_settlement_agent_confirmed', 'seller_settlement_agent_phone', 'seller_settlement_agent_email', 'scheduled_at', 'scheduled_location', 'scheduled_note', 'scheduled_by', 'scheduled_confirmed_at', 'scheduled_office_id', 'scheduled_by_role', 'closing_time', 'closing_manual_street', 'closing_manual_city', 'closing_manual_state', 'closing_manual_zip', 'scheduling_processor_notes']::text[];
        missing text[];
        visible text;
begin
  select array_agg(h) into missing from unnest(hidden) h
   where not exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'deals' and c.column_name = h);
  if missing is not null then raise exception 'mf156b: deals has no column(s) %', missing; end if;
  select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position) into visible
    from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = 'deals' and c.column_name <> all (hidden);
  revoke select on public.deals from authenticated, anon;
  execute format('grant select (%s) on public.deals to authenticated', visible);
end $cols$;

do $chk$ begin
  if has_column_privilege('authenticated', 'public.deals', 'scheduled_at', 'select')
     or has_column_privilege('authenticated', 'public.deals', 'sched_seller_date', 'select')
     or has_column_privilege('authenticated', 'public.deals', 'seller_settlement_agent_name', 'select') then
    raise exception 'mf156b: hidden scheduling columns are still readable'; end if;
  if not has_column_privilege('authenticated', 'public.deals', 'file_number', 'select')
     or not has_column_privilege('authenticated', 'public.deals', 'closing_date', 'select') then
    raise exception 'mf156b: the other deals columns must stay readable'; end if;
  if has_table_privilege('anon', 'public.deals', 'select') or has_function_privilege('anon', 'public.deal_schedule_fields(uuid[])', 'execute') then
    raise exception 'mf156b: anon must not read deals'; end if;
  if not (select prosecdef from pg_proc where oid = 'public.deal_schedule_fields(uuid[])'::regprocedure) then
    raise exception 'mf156b: deal_schedule_fields must be security definer'; end if;
end $chk$;

commit;
