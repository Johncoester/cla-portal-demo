-- NG-1 (Nathaly Guerrero, CLA processor, video 12/16/2026; confirmed by email "Yes, this is correct", Dec 16 2026 11:01 AM ET, Gmail 1a27f96413c61b79):
-- the one EMD amount is split into Initial Deposit and Additional Deposit.
--
-- deals.emd_amount stays the Initial Deposit, so every existing file keeps its value.
-- deals.emd_additional_amount is the new Additional Deposit (blank = none).
-- Wherever a total EMD is used (TC dashboard, settlement / accounting deposit) the portal adds the two.
-- Column privileges: MF-156b grants SELECT on deals per column, so the new column is granted to authenticated
-- the same way emd_amount is. anon gets nothing. Row rules (RLS) and UPDATE / INSERT privileges are unchanged.
-- A refinance has no EMD: the new column must stay empty there, like emd_amount (private.deal_refi_guard is not changed).
-- Rollback: supabase/rollbacks/20261216130000_ng1_emd_additional_deposit.sql
begin;
set local lock_timeout = '3s';

alter table public.deals add column if not exists emd_additional_amount numeric(14, 2);

alter table public.deals drop constraint if exists deals_emd_additional_amount_check;
alter table public.deals add constraint deals_emd_additional_amount_check
  check (emd_additional_amount is null or (emd_additional_amount >= 0 and emd_additional_amount <= 100000000));

alter table public.deals drop constraint if exists deals_emd_additional_refi_check;
alter table public.deals add constraint deals_emd_additional_refi_check
  check (transaction_type <> 'Refinance' or emd_additional_amount is null);

comment on column public.deals.emd_additional_amount is
  'NG-1: Additional Deposit (earnest money). deals.emd_amount is the Initial Deposit. Total EMD = emd_amount + emd_additional_amount.';

grant select (emd_additional_amount) on public.deals to authenticated;
revoke all (emd_additional_amount) on public.deals from anon;

do $chk$ begin
  if not has_column_privilege('authenticated', 'public.deals', 'emd_additional_amount', 'select') then
    raise exception 'ng1: authenticated must be able to read emd_additional_amount'; end if;
  if has_column_privilege('authenticated', 'public.deals', 'emd_additional_amount', 'select')
     is distinct from has_column_privilege('authenticated', 'public.deals', 'emd_amount', 'select') then
    raise exception 'ng1: emd_additional_amount must be readable exactly like emd_amount'; end if;
  if has_column_privilege('anon', 'public.deals', 'emd_additional_amount', 'select') then
    raise exception 'ng1: anon must not read emd_additional_amount'; end if;
end $chk$;

-- The TC Contract info window saves through public.update_tc_contract (a TC cannot update deals directly).
-- Additional Deposit is saved the same way, with the same checks, by public.set_deal_emd_additional.
-- p_amount null clears it.
create or replace function public.set_deal_emd_additional(p_deal uuid, p_amount numeric)
returns numeric
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
as $fn$
declare d public.deals;
begin
  if private.effective_uid() is null or not private.can_access_deal(p_deal) then raise exception 'Order not found' using errcode = 'P0001'; end if;
  if not private.is_manager() or private.is_view_only() then raise exception 'Only the CLA Title processor or coordinator can edit contract info.' using errcode = '42501'; end if;
  select * into d from public.deals where id = p_deal for update;
  if not found then raise exception 'Order not found' using errcode = 'P0001'; end if;
  if p_amount is not null and p_amount < 0 then raise exception 'Additional Deposit must be a number of 0 or more.' using errcode = 'P0001'; end if;
  if d.transaction_type = 'Refinance' and p_amount is not null then raise exception 'A refinance has no EMD amount. Leave it empty.' using errcode = '23514'; end if;
  update public.deals set emd_additional_amount = p_amount where id = p_deal;
  if d.emd_additional_amount is distinct from p_amount then
    perform private.log_activity(p_deal, 'deal.contract_updated', 'deal', p_deal, 'Additional Deposit updated');
  end if;
  return p_amount;
end $fn$;

revoke all on function public.set_deal_emd_additional(uuid, numeric) from public, anon;
grant execute on function public.set_deal_emd_additional(uuid, numeric) to authenticated;

commit;
