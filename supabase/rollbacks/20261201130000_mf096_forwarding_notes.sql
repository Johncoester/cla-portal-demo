-- Rollback for 20261201130000_mf096_forwarding_notes.sql.
-- forwarding_address v1 becomes active again. Untouched v2 copies move back.
-- A copy that already has answers stays on v2 (nothing is deleted). Confirm HOA is not touched.
begin;
set local lock_timeout = '3s';
update public.tasks task
set template_id = prev.id, template_version = prev.version, title = prev.title, description = prev.description
from public.task_templates prev
where task.template_code = 'forwarding_address' and prev.code = 'forwarding_address' and prev.version = 1
  and task.template_version = 2
  and task.kind = 'form' and task.status = 'todo' and task.saved_at is null
  and coalesce(task.form_data, '{}'::jsonb) = '{}'::jsonb;
update public.task_templates set active = false where code = 'forwarding_address' and version = 2;
update public.task_templates set active = true where code = 'forwarding_address' and version = 1;
commit;
