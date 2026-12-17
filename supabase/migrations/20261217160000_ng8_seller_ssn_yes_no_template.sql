-- NG-8 (Nathaly Guerrero, SellerRegistration.mp4, Gmail 1a2847c7dea8a6af; confirmed Dec 17 2026 12:26 PM ET, Gmail 1a2850aa6ce2d098).
-- Tracker row NG-8 (Requests row 685).
-- Seller Personal information (seller questionnaire): the seller answers "Do you have an SSN or Tax ID?" with Yes or No.
-- Yes shows the existing SSN / Tax ID box (MF-110 separate encrypted storage, unchanged); No needs no number.
-- Why a database file: save_task_form keeps only answers whose key is on the copy's stored template
-- (private.validate_form), so without this the Yes/No answer is dropped on save and only remembered in the browser that answered.
-- Adds the seller-only question seller_has_tax_id (select Yes/No, not required in the database; the browser blocks Mark complete)
-- at the end of every stored personal_info version. On TEST today seller copies exist on v4, v6, v8, v9, v10 and v12,
-- so older seller copies keep their answer too. The question is roles ["Client-Seller"], so buyer copies never see it or save it
-- (save_task_form validates private.fields_for_role(fields, assigned_role)).
-- The form draws this question itself, right before the SSN box, so the stored question is not drawn a second time in the list.
-- Key name: seller_has_tax_id, not a name containing "ssn", because the mock adapter drops any answer whose key contains "ssn"
-- (withoutSsn) and template locks treat such keys as sensitive. The answer is only Yes or No; the number itself stays in MF-110 storage.
-- Copies are not moved, saved answers are not changed, no version is published or retired.
-- Who can read or write is unchanged. No new function, grant, policy or trigger.
-- Needs Rule 27 review (stored form templates).
-- Not applied by this pull request. TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261217160000_ng8_seller_ssn_yes_no_template.sql
begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog, public;

do $ng8$
declare
  v_q constant jsonb := '{"k":"seller_has_tax_id","label":"Do you have an SSN or Tax ID?","type":"select","req":false,"opts":["Yes","No"],"roles":["Client-Seller"]}'::jsonb;
begin
  if not exists (select 1 from public.task_templates t where t.code = 'personal_info') then
    raise exception 'drift: no personal_info template version is stored';
  end if;
  if exists (select 1 from public.task_templates t where t.code = 'personal_info' and jsonb_typeof(t.fields) is distinct from 'array') then
    raise exception 'drift: a personal_info version has no field list';
  end if;
  if exists (select 1 from public.task_templates t cross join lateral jsonb_array_elements(t.fields) f
             where t.code = 'personal_info' and f->>'k' = 'seller_has_tax_id' and f <> v_q) then
    raise exception 'drift: a personal_info version already has a different seller_has_tax_id question';
  end if;

  update public.task_templates t
  set fields = t.fields || jsonb_build_array(v_q)
  where t.code = 'personal_info'
    and jsonb_typeof(t.fields) = 'array'
    and not exists (select 1 from jsonb_array_elements(t.fields) f where f->>'k' = 'seller_has_tax_id');
end
$ng8$;

do $readback$
declare r record;
begin
  for r in select t.version, t.fields from public.task_templates t where t.code = 'personal_info' loop
    if (select count(*) from jsonb_array_elements(r.fields) f where f->>'k' = 'seller_has_tax_id') <> 1 then
      raise exception 'readback: personal_info v% does not have the SSN or Tax ID question exactly once', r.version;
    end if;
    if (r.fields -> -1) ->> 'k' is distinct from 'seller_has_tax_id' then
      raise exception 'readback: personal_info v% does not have the SSN or Tax ID question at the end', r.version;
    end if;
    if not exists (select 1 from jsonb_array_elements(r.fields) f where f->>'k' = 'seller_has_tax_id'
                   and f->'roles' = '["Client-Seller"]'::jsonb and f->'opts' = '["Yes","No"]'::jsonb and not coalesce((f->>'req')::boolean, false)) then
      raise exception 'readback: personal_info v% SSN or Tax ID question is not seller-only Yes/No, optional in the database', r.version;
    end if;
  end loop;
end
$readback$;

commit;
