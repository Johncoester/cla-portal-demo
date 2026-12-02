-- Rollback for 20261202215000_mf109_personal_no_leaving_town.sql: personal_info v11 active again; untouched v12 copies move back.
-- Copies with answers on v12 keep them (nothing deleted); the v12 row stays inactive so those copies still open.
begin;
set local lock_timeout = '3s';
update public.tasks task set template_id = prev.id, template_version = prev.version, title = prev.title, description = prev.description
from public.task_templates prev
where task.template_code = 'personal_info' and prev.code = 'personal_info' and prev.version = 11 and task.template_version = 12
  and task.kind = 'form' and task.status = 'todo' and task.saved_at is null and coalesce(task.form_data, '{}'::jsonb) = '{}'::jsonb;
update public.task_templates set active = false where code = 'personal_info' and version = 12;
update public.task_templates set active = true where code = 'personal_info' and version = 11;
commit;
