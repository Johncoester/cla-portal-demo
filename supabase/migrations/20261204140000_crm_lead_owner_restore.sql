-- TEST data only. Puts two CRM leads back under Sloan Demo.
-- Aaron Kowalski was cleared to Unassigned. Darius Cole was left on Sam Demo.
-- Touches those two rows only, and only while they still have that owner.
-- Does not change tables, permissions, or who can own CRM records.
-- Safe to run again: the second time updates 0 rows.
-- The live lead trigger calls private.crm_owner_check. That check refuses an
-- active Sales Team user who does not have Can own CRM records, which is Sloan
-- Demo on TEST. This file does not turn that tick on and does not disable the
-- trigger. On TEST the update raises and the transaction rolls back.
-- Rollback: supabase/rollbacks/20261204140000_crm_lead_owner_restore.sql
-- Not applied by this pull request. TEST only. Never production.

begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, public;

do $fix$
declare
  v_sloan uuid := '00000000-0000-4000-8d00-000000000004';
  v_sam uuid := '00000000-0000-4000-8d00-000000000003';
  v_aaron uuid := 'b54c15f4-2d18-4f77-8c1a-387e508b508d';
  v_darius uuid := '050a1ce4-cb16-416c-877a-637e29d50548';
  n_aaron int;
  n_darius int;
begin
  update public.crm_leads
     set owner_id = v_sloan
   where id = v_aaron
     and owner_id is null;
  get diagnostics n_aaron = row_count;

  update public.crm_leads
     set owner_id = v_sloan
   where id = v_darius
     and owner_id = v_sam;
  get diagnostics n_darius = row_count;

  raise notice 'crm_lead_owner_restore aaron % darius %', n_aaron, n_darius;
end
$fix$;

commit;
