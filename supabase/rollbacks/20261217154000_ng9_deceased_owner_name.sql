-- Undo 20261217154000_ng9_deceased_owner_name.sql (NG-9).
-- Removes "Deceased owner's full legal name" and the death certificate note from every personal_info version.
-- Copies are not moved. A name already saved on a task stays in its saved answers (nothing is deleted), but is no longer
-- shown or kept on the next save, because the question is no longer on the form. Who can read or write is unchanged.
-- A second run changes nothing.
begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog, public;

update public.task_templates t
set fields = (
  select coalesce(jsonb_agg(e.elem order by e.ord), '[]'::jsonb)
  from jsonb_array_elements(t.fields) with ordinality as e(elem, ord)
  where e.elem->>'k' not in ('deceased_owner_name', 'deceased_owner_note')
)
where t.code = 'personal_info'
  and jsonb_typeof(t.fields) = 'array'
  and exists (select 1 from jsonb_array_elements(t.fields) f where f->>'k' in ('deceased_owner_name', 'deceased_owner_note'));

do $readback$
begin
  if exists (select 1 from public.task_templates t cross join lateral jsonb_array_elements(t.fields) f
             where t.code = 'personal_info' and f->>'k' in ('deceased_owner_name', 'deceased_owner_note')) then
    raise exception 'readback: the NG-9 questions are still stored';
  end if;
end
$readback$;

commit;
