-- Rollback for 20261210180000_ff121_commission_brokerage_license_optional.sql (FF-121).
-- Makes Brokerage and License ID required again on every commissions template version (as they were before FF-121).
-- No template version or task is added, removed or moved.
begin;
set local lock_timeout = '3s';

update public.task_templates t
   set fields = (
     select jsonb_agg(
              case when x ->> 'k' in ('brokerage', 'license_id') and not coalesce((x ->> 'req')::boolean, false)
                   then jsonb_set(x, '{req}', 'true'::jsonb)
                   else x end
              order by ord)
       from jsonb_array_elements(t.fields) with ordinality as e(x, ord)
   )
 where t.code = 'commissions'
   and exists (
     select 1 from jsonb_array_elements(t.fields) x
      where x ->> 'k' in ('brokerage', 'license_id') and not coalesce((x ->> 'req')::boolean, false)
   );

commit;
