-- Undo NG-1: drop the Additional Deposit column. The Initial Deposit (deals.emd_amount) is not touched.
-- Any Additional Deposit amounts saved in the column are lost when it is dropped.
begin;
drop function if exists public.set_deal_emd_additional(uuid, numeric);
set local lock_timeout = '3s';
alter table public.deals drop constraint if exists deals_emd_additional_refi_check;
alter table public.deals drop constraint if exists deals_emd_additional_amount_check;
alter table public.deals drop column if exists emd_additional_amount;
commit;
