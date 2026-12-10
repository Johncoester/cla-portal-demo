-- FF-121 (Francis Santos, Dec 9 2026 6:28 PM ET, Gmail 1a25d2326bf0e5eb; confirmed Dec 10 2026 9:10 AM ET, Gmail 1a2604aa805ad7bb,
-- "Yes please thanks" to the question whether the listing agent's task changes the same way). Tracker row 607.
-- On the agent's "Commission information" task (template code 'commissions'), Brokerage and License ID become optional,
-- for the buyer agent and the listing agent alike (one shared template; neither question is limited to a role).
-- The required flag ('req') of those two questions is set to false in EVERY commissions template version, so copies that stay on an
-- older version (finished copies) behave the same. No new template version, no task is moved, no answers change.
-- Everything else is unchanged: "How should we send your commission?" and its FedEx / Wire follow-ups stay required.
-- Both checks read the flag from the template: the page (js/data/templates.js validateForm, the * marker in js/pages/dealtaskform.js)
-- and the database (private.validate_form, called by save_task_form and the tasks_guard trigger).
-- Does not change who can read or write, and adds no functions. Not applied by this pull request.
-- Rollback: supabase/rollbacks/20261210180000_ff121_commission_brokerage_license_optional.sql
begin;
set local lock_timeout = '3s';

do $$
begin
  if not exists (select 1 from public.task_templates where code = 'commissions') then
    raise exception 'drift: there is no commissions task template';
  end if;
end $$;

update public.task_templates t
   set fields = (
     select jsonb_agg(
              case when x ->> 'k' in ('brokerage', 'license_id') and coalesce((x ->> 'req')::boolean, false)
                   then jsonb_set(x, '{req}', 'false'::jsonb)
                   else x end
              order by ord)
       from jsonb_array_elements(t.fields) with ordinality as e(x, ord)
   )
 where t.code = 'commissions'
   and exists (
     select 1 from jsonb_array_elements(t.fields) x
      where x ->> 'k' in ('brokerage', 'license_id') and coalesce((x ->> 'req')::boolean, false)
   );

do $readback$
declare n_versions int; n_required int; n_other_required int;
begin
  select count(*) into n_versions from public.task_templates where code = 'commissions';
  select count(*) into n_required
    from public.task_templates t cross join lateral jsonb_array_elements(t.fields) x
   where t.code = 'commissions' and x ->> 'k' in ('brokerage', 'license_id') and coalesce((x ->> 'req')::boolean, false);
  if n_required <> 0 then
    raise exception 'readback: Brokerage or License ID is still required on a commissions template (% versions checked)', n_versions;
  end if;
  if not exists (
    select 1 from public.task_templates t cross join lateral jsonb_array_elements(t.fields) x
     where t.code = 'commissions' and t.active and x ->> 'k' = 'brokerage'
  ) or not exists (
    select 1 from public.task_templates t cross join lateral jsonb_array_elements(t.fields) x
     where t.code = 'commissions' and t.active and x ->> 'k' = 'license_id'
  ) then
    raise exception 'readback: the active commissions template lost Brokerage or License ID';
  end if;
  -- payout method stays required on the active version (FF-101b)
  select count(*) into n_other_required
    from public.task_templates t cross join lateral jsonb_array_elements(t.fields) x
   where t.code = 'commissions' and t.active and x ->> 'k' = 'payout_method' and coalesce((x ->> 'req')::boolean, false);
  if n_other_required <> 1 then
    raise exception 'readback: the payout method question on the active commissions template is no longer required';
  end if;
end
$readback$;

commit;
