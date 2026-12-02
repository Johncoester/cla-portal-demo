-- Rollback for 20261202143000_mf108_seller_personal_no_forwarding.sql: personal_info v10 active again; untouched v11 copies move back.
-- Copies with answers on v11 keep them (nothing deleted); the v11 row stays inactive so those copies still open.
-- The forwarding_address task is not touched.
begin;
set local lock_timeout = '3s';
update public.tasks task set template_id = prev.id, template_version = prev.version, title = prev.title, description = prev.description
from public.task_templates prev
where task.template_code = 'personal_info' and prev.code = 'personal_info' and prev.version = 10 and task.template_version = 11
  and task.kind = 'form' and task.status = 'todo' and task.saved_at is null and coalesce(task.form_data, '{}'::jsonb) = '{}'::jsonb;
update public.task_templates set active = false where code = 'personal_info' and version = 11;
update public.task_templates set active = true where code = 'personal_info' and version = 10;
commit;
