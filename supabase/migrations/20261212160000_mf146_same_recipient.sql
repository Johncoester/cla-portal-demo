-- MF-146 (Matt Landsberg, email "Portal Feedback Dec 11", Gmail 1a2666605af4483d, Dec 11 2026 1:37 PM ET, Agent User item 8; John approved Dec 12 2026).
-- On "How should we send your commission?", an agent can tick "Send to the same recipient as before". It fills the payout method and its
-- details (FedEx overnight check mailing address, or Wire bank details) from the agent's own most recent completed Commission information task.
-- Extends MF-130 (saved wire default on the profile), which stays as it is.
-- One new function, public.get_my_last_commission_payout(uuid). Security definer, uses private.effective_uid(), and answers only for a
-- signed-in active real estate agent (private.is_agent_for_wire_default, from MF-130) and only from tasks they own. It returns only the
-- ten payout keys, never other answers. During View as the routing and account numbers are masked (last 4) and masked = true.
-- No table, policy, existing function or grant is changed. Not applied here: the lead applies this file once, TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261212160000_mf146_same_recipient.sql
begin;
set local lock_timeout = '3s';

do $guard$
begin
  if to_regprocedure('private.effective_uid()') is null or to_regprocedure('private.is_viewing_as()') is null then raise exception 'drift: private.effective_uid() or private.is_viewing_as() is missing'; end if;
  if to_regprocedure('private.is_agent_for_wire_default(uuid)') is null then raise exception 'drift: private.is_agent_for_wire_default(uuid) (MF-130) is missing'; end if;
  if to_regprocedure('public.get_my_last_commission_payout(uuid)') is not null then raise exception 'already applied: public.get_my_last_commission_payout exists. Do not apply this file twice.'; end if;
end
$guard$;

create function public.get_my_last_commission_payout(p_exclude uuid default null) returns jsonb
language plpgsql stable security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare pid uuid := private.effective_uid(); d jsonb; r jsonb := '{}'::jsonb; k text;
begin
  if pid is null then raise exception 'Not available' using errcode = '42501'; end if;
  if not private.is_agent_for_wire_default(pid) then return null; end if;
  select t.form_data into d from public.tasks t
   where t.owner_profile_id = pid and t.template_code = 'commissions' and t.status = 'done'
     and t.assigned_role in ('Buyer Agent', 'Listing Agent')
     and (p_exclude is null or t.id <> p_exclude)
     and coalesce(t.form_data->>'payout_method', '') in ('At settlement', 'FedEx overnight', 'Wire')
   order by t.completed_at desc nulls last, t.created_at desc
   limit 1;
  if d is null then return null; end if;
  foreach k in array array['payout_method', 'mail_street', 'mail_unit', 'mail_city', 'mail_state', 'mail_zip', 'bank_name', 'account_name', 'routing', 'account'] loop
    if coalesce(d->>k, '') <> '' then r := r || jsonb_build_object(k, d->>k); end if;
  end loop;
  if private.is_viewing_as() then
    if r ? 'routing' then r := r || jsonb_build_object('routing', repeat(chr(8226), 4) || right(r->>'routing', 4)); end if;
    if r ? 'account' then r := r || jsonb_build_object('account', repeat(chr(8226), 4) || right(r->>'account', 4)); end if;
    r := r || jsonb_build_object('masked', true);
  end if;
  return r;
end $function$;
revoke all on function public.get_my_last_commission_payout(uuid) from public, anon;
grant execute on function public.get_my_last_commission_payout(uuid) to authenticated;

commit;
