-- Undo MF-146: drop the one new function. Nothing else was changed.
begin;
drop function if exists public.get_my_last_commission_payout(uuid);
commit;
