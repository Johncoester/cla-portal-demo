-- Undo FF-132: put back the 5-argument propose_closing functions and drop closing_proposals.signing_address.
-- Signing addresses saved on proposals are lost when the column is dropped.
begin;
set local lock_timeout = '3s';

drop function if exists public.propose_closing(uuid, timestamp without time zone, text, text, text, text);
drop function if exists private.rpc_propose_closing(uuid, timestamp without time zone, text, text, text, text);

CREATE OR REPLACE FUNCTION private.rpc_propose_closing(p_deal uuid, p_at timestamp without time zone, p_location text, p_note text DEFAULT ''::text, p_office text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare s text; r uuid; off text;
begin
  if not private.can_access_deal(p_deal) then raise exception 'Order not found' using errcode = '42501'; end if;
  if private.is_staffish() then raise exception 'CLA staff confirm the closing directly.' using errcode = '42501'; end if;
  s := private.my_side(p_deal); if s is null or s not in ('buyer', 'seller') then raise exception 'Only the agents and clients on this file can propose a closing time.' using errcode = '42501'; end if;
  if p_at is null or p_at < (now() at time zone 'America/New_York') then raise exception 'The proposed closing must be in the future.' using errcode = 'P0001'; end if;
  if p_location is null or p_location not in ('CLA Title office', 'Mobile notary', 'Remote (online)') then raise exception 'Pick where to sign.' using errcode = 'P0001'; end if;
  off := private.closing_office_for(p_deal, p_location, p_office);
  insert into public.closing_proposals (deal_id, side, proposed_by, role_label, proposed_at, location, office_id, note)
    values (p_deal, s, private.effective_uid(), private.role_text(private.deal_roles(p_deal)), p_at, p_location, off, left(coalesce(p_note, ''), 500)) returning id into r;
  perform private.log_activity(p_deal, 'closing.proposed', 'closing', r, private.person_name(private.effective_uid()) || ' proposed closing ' || p_at || ' - ' || private.closing_place(p_location, off));
  perform private.notify(array[(select processor_id from public.deals where id = p_deal)], 'settlement', p_deal, private.person_name(private.effective_uid()) || ' proposed a closing time', '#/deals/' || p_deal || '/closing');
  return r; end $function$;

CREATE OR REPLACE FUNCTION public.propose_closing(p_deal uuid, p_at timestamp without time zone, p_location text, p_note text DEFAULT ''::text, p_office text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$ BEGIN RETURN private.rpc_propose_closing(p_deal, p_at, p_location, p_note, p_office); END; $function$;

revoke all on function private.rpc_propose_closing(uuid, timestamp without time zone, text, text, text) from public, anon;
grant execute on function private.rpc_propose_closing(uuid, timestamp without time zone, text, text, text) to authenticated;
revoke all on function public.propose_closing(uuid, timestamp without time zone, text, text, text) from public, anon;
grant execute on function public.propose_closing(uuid, timestamp without time zone, text, text, text) to authenticated, service_role;

alter table public.closing_proposals drop constraint if exists closing_proposals_signing_address_check;
alter table public.closing_proposals drop column if exists signing_address;

commit;
