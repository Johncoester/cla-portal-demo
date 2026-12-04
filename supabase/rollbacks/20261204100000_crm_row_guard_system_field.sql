-- Rollback: restore the exact live body (md5 d6097de0...).
-- private.crm_row_guard(): the crm_activities INSERT owner rule read new.system inside one IF that
-- also runs for crm_leads, crm_accounts and crm_opportunities. PL/pgSQL resolves every record field
-- in an IF expression before evaluating it, so any signed-in INSERT/UPDATE on those tables raised
-- 42703 record "new" has no field "system" (since 20261125330000_crm_visibility_edit_own).
-- The rule now sits in a nested IF that only runs for crm_activities. Nothing else changes.
do $mig$
declare src text; got text; n int;
  needle text := 'if tg_op = ''INSERT'' and tg_table_name = ''crm_activities'' then if coalesce(new.system, false) is not true and coalesce(private.is_admin(), false) is not true and not private.crm_editor() and new.owner_id is not null and new.owner_id is distinct from auth.uid() then raise exception ''Only the owner or an admin can change this record.'' using errcode = ''42501''; end if; end if;';
  repl text := 'if tg_op = ''INSERT'' and tg_table_name = ''crm_activities'' and coalesce(new.system, false) is not true and coalesce(private.is_admin(), false) is not true and not private.crm_editor() and new.owner_id is not null and new.owner_id is distinct from auth.uid() then raise exception ''Only the owner or an admin can change this record.'' using errcode = ''42501''; end if;';
begin
  src := pg_get_functiondef('private.crm_row_guard()'::regprocedure);
  got := md5(src);
  if got is distinct from 'bf376cb3c0c3a7dba142aa9539ad774b' then raise exception 'drift: private.crm_row_guard() md5 % (expected bf376cb3c0c3a7dba142aa9539ad774b)', got; end if;
  n := (length(src) - length(replace(src, needle, ''))) / length(needle);
  if n <> 1 then raise exception 'drift: needle occurs % times', n; end if;
  execute replace(src, needle, repl);
  got := md5(pg_get_functiondef('private.crm_row_guard()'::regprocedure));
  if got is distinct from 'd6097de0bbe7cdf95b77ed3a32e6f932' then raise exception 'result md5 % (expected d6097de0bbe7cdf95b77ed3a32e6f932)', got; end if;
end
$mig$;
