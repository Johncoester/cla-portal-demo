-- FF-132 (Francis Santos, Processor, email Dec 17 2026 12:52 PM ET, Gmail 1a2852264d1785d1; confirmed with answers
-- Dec 17 1:27 PM ET, Gmail 1a28542a12042a09): Closing Appointment > "Propose a closing time".
-- When Where = Mobile notary, the buyer, seller or agent enters a separate, required Signing address (starts blank).
-- The processor sees it on the proposal on the file and in the "proposed a closing time" notification.
--
-- closing_proposals.signing_address: the address typed on a Mobile notary proposal ('' for every other place and for older rows).
-- propose_closing gets an optional p_signing_address (default ''), so an older page that does not send it still works for
-- CLA Title office and Remote (online). A Mobile notary proposal without an address is refused.
-- Table grants are table-wide on closing_proposals (no column grants), and reads go through the existing row rules, so the
-- new column is readable exactly by the people who can already read the proposal (CLA staff, and the proposal's own side).
-- Rollback: supabase/rollbacks/20261217150000_ff132_mobile_notary_signing_address.sql
begin;
set local lock_timeout = '3s';

alter table public.closing_proposals add column if not exists signing_address text not null default '';

alter table public.closing_proposals drop constraint if exists closing_proposals_signing_address_check;
alter table public.closing_proposals add constraint closing_proposals_signing_address_check
  check (char_length(signing_address) <= 150);

comment on column public.closing_proposals.signing_address is
  'FF-132: where the buyer, seller or agent wants the mobile notary to meet them. Required on a Mobile notary proposal; empty otherwise.';

-- The old 5-argument functions are replaced by 6-argument ones (a new default argument would otherwise leave two overloads,
-- which makes the named-argument rpc('propose_closing', ...) call ambiguous).
drop function if exists public.propose_closing(uuid, timestamp without time zone, text, text, text);
drop function if exists private.rpc_propose_closing(uuid, timestamp without time zone, text, text, text);

create or replace function private.rpc_propose_closing(p_deal uuid, p_at timestamp without time zone, p_location text, p_note text default ''::text, p_office text default null::text, p_signing_address text default ''::text)
returns uuid
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
as $function$
declare s text; r uuid; off text; addr text;
begin
  if not private.can_access_deal(p_deal) then raise exception 'Order not found' using errcode = '42501'; end if;
  if private.is_staffish() then raise exception 'CLA staff confirm the closing directly.' using errcode = '42501'; end if;
  s := private.my_side(p_deal); if s is null or s not in ('buyer', 'seller') then raise exception 'Only the agents and clients on this file can propose a closing time.' using errcode = '42501'; end if;
  if p_at is null or p_at < (now() at time zone 'America/New_York') then raise exception 'The proposed closing must be in the future.' using errcode = 'P0001'; end if;
  if p_location is null or p_location not in ('CLA Title office', 'Mobile notary', 'Remote (online)') then raise exception 'Pick where to sign.' using errcode = 'P0001'; end if;
  addr := left(btrim(coalesce(p_signing_address, '')), 150);
  if p_location = 'Mobile notary' then
    if addr = '' then raise exception 'Enter the signing address: where the mobile notary should meet you to sign.' using errcode = 'P0001'; end if;
  else
    addr := '';
  end if;
  off := private.closing_office_for(p_deal, p_location, p_office);
  insert into public.closing_proposals (deal_id, side, proposed_by, role_label, proposed_at, location, office_id, note, signing_address)
    values (p_deal, s, private.effective_uid(), private.role_text(private.deal_roles(p_deal)), p_at, p_location, off, left(coalesce(p_note, ''), 500), addr) returning id into r;
  perform private.log_activity(p_deal, 'closing.proposed', 'closing', r, private.person_name(private.effective_uid()) || ' proposed closing ' || p_at || ' - ' || private.closing_place(p_location, off) || case when addr <> '' then ' - Signing address: ' || addr else '' end);
  perform private.notify(array[(select processor_id from public.deals where id = p_deal)], 'settlement', p_deal,
    private.person_name(private.effective_uid()) || ' proposed a closing time' || case when addr <> '' then ' - Signing address: ' || addr else '' end, '#/deals/' || p_deal || '/closing');
  return r; end $function$;

create or replace function public.propose_closing(p_deal uuid, p_at timestamp without time zone, p_location text, p_note text default ''::text, p_office text default null::text, p_signing_address text default ''::text)
returns uuid
language plpgsql
set search_path to 'pg_catalog', 'public', 'extensions'
as $function$ begin return private.rpc_propose_closing(p_deal, p_at, p_location, p_note, p_office, p_signing_address); end; $function$;

revoke all on function private.rpc_propose_closing(uuid, timestamp without time zone, text, text, text, text) from public, anon;
grant execute on function private.rpc_propose_closing(uuid, timestamp without time zone, text, text, text, text) to authenticated;
revoke all on function public.propose_closing(uuid, timestamp without time zone, text, text, text, text) from public, anon;
grant execute on function public.propose_closing(uuid, timestamp without time zone, text, text, text, text) to authenticated, service_role;

do $chk$ begin
  if to_regprocedure('public.propose_closing(uuid, timestamp without time zone, text, text, text)') is not null then
    raise exception 'ff132: the old 5-argument propose_closing is still there'; end if;
  if not has_function_privilege('authenticated', 'public.propose_closing(uuid, timestamp without time zone, text, text, text, text)', 'execute') then
    raise exception 'ff132: authenticated must be able to call propose_closing'; end if;
  if has_function_privilege('anon', 'public.propose_closing(uuid, timestamp without time zone, text, text, text, text)', 'execute') then
    raise exception 'ff132: anon must not call propose_closing'; end if;
end $chk$;

commit;
