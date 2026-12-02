-- Rollback for 20261202120000_crm_deal_order_fields.sql: removes the one function it added.
-- The CRM Deals list and the deal record keep working. State, lender, loan officer,
-- the two agent transaction coordinators, and the processor show blank.
begin;
set local lock_timeout = '3s';
drop function if exists public.crm_deal_order_fields();
commit;
