-- Rollback for 20261215100000_mf156b_deal_schedule_columns.sql (MF-156b): signed-in users read every deals column again
-- (table-level SELECT, as before), and the read function is removed. Apply only together with a client that selects '*' again or
-- tolerates the function missing (the MF-156b client falls back to the columns on the row).
begin;
revoke select on public.deals from authenticated;
grant select on public.deals to authenticated;
drop function if exists public.deal_schedule_fields(uuid[]);
commit;
