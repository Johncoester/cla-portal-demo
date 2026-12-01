-- Undo 20261131490000_mf094_notes_label.sql (MF-094).
-- Puts the optional notes question back to "Anything else we should know?"
-- on every stored template field that uses "Additional instructions or notes".
-- Does not move copies, rewrite saved answers, or change who can read or write.
-- A second run changes nothing. Commission "Notes" is left alone.
begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog, public;

update public.task_templates t
set fields = (
  select jsonb_agg(
    case
      when elem->>'label' = 'Additional instructions or notes'
        then elem || jsonb_build_object('label', 'Anything else we should know?')
      else elem
    end
    order by ord
  )
  from jsonb_array_elements(t.fields) with ordinality as x(elem, ord)
)
where jsonb_typeof(t.fields) = 'array'
  and exists (
    select 1 from jsonb_array_elements(t.fields) f
    where f->>'label' = 'Additional instructions or notes'
  );

do $readback$
declare n int;
begin
  select count(*) into n
  from public.task_templates t
  cross join lateral jsonb_array_elements(t.fields) f
  where f->>'label' = 'Additional instructions or notes';
  if n <> 0 then
    raise exception 'readback: the new notes question is still stored';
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
