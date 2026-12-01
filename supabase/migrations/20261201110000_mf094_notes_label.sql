-- MF-094 (Matt Landsberg, Portal Feedback Dec 1 2026, Gmail 1a2326dd12b46efb;
-- confirmed Dec 1 2026, 3:16 PM ET, Gmail 1a23340d083262bb, answer C: everywhere else also).
-- Tracker row MF-094 (Requests row 527).
-- The optional notes question on Personal information and How you want your proceeds
-- changes from "Anything else we should know?" to "Additional instructions or notes".
-- Same field key (notes), same type, still not required. Saved answers stay on notes.
-- Copies are not moved. Who can read or write is unchanged. No new function, grant, or policy.
-- Stamp 20261201110000 is after the files already applied on TEST (20261201015226)
-- and is not 20261131490000 (used by the HOA notes change) or
-- 20261131460000_mf094_added_to_order_email.sql (a different, already merged change).
-- Not applied by this pull request. TEST only. Never production.
-- Rollback: supabase/rollbacks/20261201110000_mf094_notes_label.sql
begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog, public;

update public.task_templates t
set fields = (
  select jsonb_agg(
    case
      when elem->>'k' = 'notes' and elem->>'label' = 'Anything else we should know?'
        then elem || jsonb_build_object('label', 'Additional instructions or notes')
      else elem
    end
    order by ord
  )
  from jsonb_array_elements(t.fields) with ordinality as x(elem, ord)
)
where t.code in ('personal_info', 'seller_proceeds')
  and jsonb_typeof(t.fields) = 'array'
  and exists (
    select 1 from jsonb_array_elements(t.fields) f
    where f->>'k' = 'notes' and f->>'label' = 'Anything else we should know?'
  );

do $readback$
declare n int;
begin
  select count(*) into n
  from public.task_templates t
  cross join lateral jsonb_array_elements(t.fields) f
  where f->>'label' = 'Anything else we should know?';
  if n <> 0 then
    raise exception 'readback: the previous notes question is still stored';
  end if;
  if exists (
    select 1 from public.task_templates t
    cross join lateral jsonb_array_elements(t.fields) f
    where t.code = 'personal_info' and f->>'k' = 'notes'
      and f->>'label' is distinct from 'Additional instructions or notes'
  ) then
    raise exception 'readback: personal information notes label';
  end if;
  if exists (
    select 1 from public.task_templates t
    cross join lateral jsonb_array_elements(t.fields) f
    where t.code = 'seller_proceeds' and f->>'k' = 'notes'
      and f->>'label' is distinct from 'Additional instructions or notes'
  ) then
    raise exception 'readback: seller proceeds notes label';
  end if;
  if exists (
    select 1 from public.task_templates t
    cross join lateral jsonb_array_elements(t.fields) f
    where t.code = 'commissions' and f->>'k' = 'notes'
      and f->>'label' is distinct from 'Notes'
  ) then
    raise exception 'readback: commission notes label changed';
  end if;
end
$readback$;

commit;
