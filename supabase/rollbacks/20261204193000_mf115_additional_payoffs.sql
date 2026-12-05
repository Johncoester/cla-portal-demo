-- Rollback for 20261204193000_mf115_additional_payoffs.sql: mortgage_info v3 active again; untouched v4 copies move back.
-- Copies with answers on v4 keep them (nothing deleted); the v4 row stays inactive so those copies still open.
-- No other task is touched.
-- Guard (rule 27 review, Dec 4 2026): it runs only when mortgage_info v3 exists and v4 exists and v4 is the one active version.
--   If anything else is active (for example a later v5, or v4 was never applied), it stops with an error and changes nothing.
-- Second run: if it was already rolled back (v3 is the one active version and v4 exists but is inactive) it does nothing and says so. Safe to run twice.
-- Readback: it ends by checking that exactly one mortgage_info version is active and that it is v3, and that no untouched copy is left on v4.
begin;
set local lock_timeout = '3s';

do $rb$
declare v3 boolean; v4 boolean; n_active integer;
begin
  select active into v3 from public.task_templates where code = 'mortgage_info' and version = 3;
  select active into v4 from public.task_templates where code = 'mortgage_info' and version = 4;
  select count(*) into n_active from public.task_templates where code = 'mortgage_info' and active;

  if v3 is null then
    raise exception 'drift: mortgage_info v3 does not exist, so there is nothing to go back to';
  end if;
  if v4 is null then
    raise exception 'drift: mortgage_info v4 does not exist (the MF-115 file was never applied); rollback refused';
  end if;
  if v4 = false and v3 = true and n_active = 1 then
    raise notice 'already rolled back: mortgage_info v3 is the active version and v4 is inactive; nothing changed';
    return;
  end if;
  if v4 is not true or v3 is true or n_active <> 1 then
    raise exception 'drift: expected mortgage_info v4 to be the only active version (v3 inactive); found v3 active=%, v4 active=%, active versions=%; rollback refused', v3, v4, n_active;
  end if;

  update public.tasks task set template_id = prev.id, template_version = prev.version, title = prev.title, description = prev.description
  from public.task_templates prev
  where task.template_code = 'mortgage_info' and prev.code = 'mortgage_info' and prev.version = 3 and task.template_version = 4
    and task.kind = 'form' and task.status = 'todo' and task.saved_at is null and coalesce(task.form_data, '{}'::jsonb) = '{}'::jsonb;
  update public.task_templates set active = false where code = 'mortgage_info' and version = 4;
  update public.task_templates set active = true where code = 'mortgage_info' and version = 3;

  -- readback
  if (select count(*) from public.task_templates where code = 'mortgage_info' and active) <> 1
     or (select version from public.task_templates where code = 'mortgage_info' and active) is distinct from 3 then
    raise exception 'readback: exactly one mortgage_info version must be active and it must be v3';
  end if;
  if exists (select 1 from public.task_templates where code = 'mortgage_info' and version = 4 and active) then
    raise exception 'readback: mortgage_info v4 is still active';
  end if;
  if exists (select 1 from public.tasks task where task.template_code = 'mortgage_info' and task.template_version = 4
    and task.kind = 'form' and task.status = 'todo' and task.saved_at is null and coalesce(task.form_data, '{}'::jsonb) = '{}'::jsonb) then
    raise exception 'readback: an untouched copy is still on v4';
  end if;
end
$rb$;

commit;
