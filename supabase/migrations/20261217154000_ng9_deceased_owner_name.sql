-- NG-9 (Nathaly Guerrero, SellerRegistration.mp4, Gmail 1a2847c7dea8a6af; confirmed Dec 17 2026 12:26 PM ET, Gmail 1a2850aa6ce2d098).
-- Tracker row NG-9 (Requests row 686).
-- Seller Personal information ("Any vested owners deceased?"): when the seller answers Yes, the form shows a required
-- "Deceased owner's full legal name" box and a note "Please upload a copy of the death certificate in Documents." right under it.
-- Both show only when the answer is Yes (when: ["deceased_owners","Yes"]); No or blank hides them and the name is not required.
-- Why a database file: save_task_form keeps only answers whose key is on the copy's stored template
-- (private.validate_form), so without this the typed name would be dropped on save.
-- Adds the two questions right after "deceased_owners" on every stored personal_info version that asks it
-- (on TEST today: v6, v7, v8, v9, v10, v11 and v12), so seller copies already started on an older version get them too.
-- Copies are not moved, saved answers are not changed, no version is published or retired.
-- Who can read or write is unchanged. No new function, grant, policy or trigger.
-- Needs Rule 27 review (stored form templates).
-- Not applied by this pull request. TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261217154000_ng9_deceased_owner_name.sql
begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog, public;

do $ng9$
declare
  v_name constant jsonb := '{"k":"deceased_owner_name","label":"Deceased owner''s full legal name","type":"text","req":true,"roles":["Client-Seller"],"when":["deceased_owners","Yes"]}'::jsonb;
  v_note constant jsonb := '{"k":"deceased_owner_note","label":"","type":"info","req":false,"roles":["Client-Seller"],"when":["deceased_owners","Yes"],"text":"Please upload a copy of the death certificate in Documents."}'::jsonb;
begin
  if not exists (select 1 from public.task_templates t where t.code = 'personal_info'
                 and exists (select 1 from jsonb_array_elements(t.fields) f where f->>'k' = 'deceased_owners')) then
    raise exception 'drift: no personal_info version asks "Any vested owners deceased?"';
  end if;
  if exists (select 1 from public.task_templates t where t.code = 'personal_info'
             and exists (select 1 from jsonb_array_elements(t.fields) f where f->>'k' in ('deceased_owner_name', 'deceased_owner_note'))
             and not exists (select 1 from jsonb_array_elements(t.fields) f where f->>'k' = 'deceased_owners')) then
    raise exception 'drift: a personal_info version has the NG-9 questions but not "deceased_owners"';
  end if;

  update public.task_templates t
  set fields = (
    select jsonb_agg(x.elem order by x.ord, x.sub)
    from (
      select e.ord, 0 as sub, e.elem
      from jsonb_array_elements(t.fields) with ordinality as e(elem, ord)
      union all
      select e.ord, 1, v_name
      from jsonb_array_elements(t.fields) with ordinality as e(elem, ord)
      where e.elem->>'k' = 'deceased_owners'
      union all
      select e.ord, 2, v_note
      from jsonb_array_elements(t.fields) with ordinality as e(elem, ord)
      where e.elem->>'k' = 'deceased_owners'
    ) x
  )
  where t.code = 'personal_info'
    and jsonb_typeof(t.fields) = 'array'
    and exists (select 1 from jsonb_array_elements(t.fields) f where f->>'k' = 'deceased_owners')
    and not exists (select 1 from jsonb_array_elements(t.fields) f where f->>'k' in ('deceased_owner_name', 'deceased_owner_note'));
end
$ng9$;

do $readback$
declare r record; ks text[]; i int;
begin
  for r in select t.version, t.fields from public.task_templates t where t.code = 'personal_info'
           and exists (select 1 from jsonb_array_elements(t.fields) f where f->>'k' = 'deceased_owners') loop
    select array_agg(f->>'k' order by ord) into ks from jsonb_array_elements(r.fields) with ordinality x(f, ord);
    i := array_position(ks, 'deceased_owners');
    if ks[i + 1] is distinct from 'deceased_owner_name' or ks[i + 2] is distinct from 'deceased_owner_note' then
      raise exception 'readback: personal_info v% does not have the NG-9 questions right after deceased_owners', r.version;
    end if;
    if (select count(*) from unnest(ks) k where k in ('deceased_owner_name', 'deceased_owner_note')) <> 2 then
      raise exception 'readback: personal_info v% has the NG-9 questions more than once', r.version;
    end if;
    if not exists (select 1 from jsonb_array_elements(r.fields) f where f->>'k' = 'deceased_owner_name'
                   and (f->>'req')::boolean and f->'when' = '["deceased_owners","Yes"]'::jsonb and f->'roles' = '["Client-Seller"]'::jsonb) then
      raise exception 'readback: personal_info v% deceased owner name is not required, seller-only, shown on Yes', r.version;
    end if;
  end loop;
  if exists (select 1 from public.task_templates t where t.code = 'personal_info'
             and not exists (select 1 from jsonb_array_elements(t.fields) f where f->>'k' = 'deceased_owners')
             and exists (select 1 from jsonb_array_elements(t.fields) f where f->>'k' in ('deceased_owner_name', 'deceased_owner_note'))) then
    raise exception 'readback: NG-9 questions added to a version without deceased_owners';
  end if;
end
$readback$;

commit;
