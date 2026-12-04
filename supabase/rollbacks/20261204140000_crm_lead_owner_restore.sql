-- Rolls back supabase/migrations/20261204140000_crm_lead_owner_restore.sql.
-- Aaron Kowalski returns to Unassigned only while Sloan Demo is still the owner.
-- Darius Cole returns to Sam Demo only while Sloan Demo is still the owner.
-- No other lead is changed. Safe to run again.
-- TEST only. Never production.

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
     set owner_id = null
   where id = v_aaron
     and owner_id = v_sloan;
  get diagnostics n_aaron = row_count;

  update public.crm_leads
     set owner_id = v_sam
   where id = v_darius
     and owner_id = v_sloan;
  get diagnostics n_darius = row_count;

  raise notice 'crm_lead_owner_restore_rollback aaron % darius %', n_aaron, n_darius;
end
$fix$;

commit;
