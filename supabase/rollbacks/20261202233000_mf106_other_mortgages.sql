-- Rollback for 20261202233000_mf106_other_mortgages.sql: mortgage_info v2 active again; untouched v3 copies move back.
-- Copies with answers on v3 keep them (nothing deleted); the v3 row stays inactive so those copies still open.
-- No other task is touched.
begin;
set local lock_timeout = '3s';
update public.tasks task set template_id = prev.id, template_version = prev.version, title = prev.title, description = prev.description
from public.task_templates prev
where task.template_code = 'mortgage_info' and prev.code = 'mortgage_info' and prev.version = 2 and task.template_version = 3
  and task.kind = 'form' and task.status = 'todo' and task.saved_at is null and coalesce(task.form_data, '{}'::jsonb) = '{}'::jsonb;
update public.task_templates set active = false where code = 'mortgage_info' and version = 3;
update public.task_templates set active = true where code = 'mortgage_info' and version = 2;
commit;
