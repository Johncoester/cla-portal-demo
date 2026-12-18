-- Undo 20261217160000_ng8_seller_ssn_yes_no_template.sql (NG-8).
-- Removes the seller question "Do you have an SSN or Tax ID?" (seller_has_tax_id) from every personal_info version.
-- Copies are not moved. A Yes/No answer already saved on a task stays in its saved answers (nothing is deleted), but is no longer
-- kept on the next save, because the question is no longer on the form. Who can read or write is unchanged.
-- A second run changes nothing.
begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog, public;

update public.task_templates t
set fields = (
  select coalesce(jsonb_agg(e.elem order by e.ord), '[]'::jsonb)
  from jsonb_array_elements(t.fields) with ordinality as e(elem, ord)
  where e.elem->>'k' is distinct from 'seller_has_tax_id'
)
where t.code = 'personal_info'
  and jsonb_typeof(t.fields) = 'array'
  and exists (select 1 from jsonb_array_elements(t.fields) f where f->>'k' = 'seller_has_tax_id');

do $readback$
begin
  if exists (select 1 from public.task_templates t cross join lateral jsonb_array_elements(t.fields) f
             where t.code = 'personal_info' and f->>'k' = 'seller_has_tax_id') then
    raise exception 'readback: the NG-8 SSN or Tax ID question is still stored';
  end if;
end
$readback$;

commit;
