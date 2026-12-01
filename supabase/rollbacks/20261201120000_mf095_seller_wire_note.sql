-- Rollback for 20261201120000_mf095_seller_wire_note.sql:
-- seller_proceeds v3 becomes active again. Untouched v4 copies move back to v3.
-- Copies with answers on v4 keep them (nothing deleted). The v4 row stays, inactive, so those copies still open.
-- Buyer forms, the notes label, and bank fields are not touched.
begin;
set local lock_timeout = '3s';
update public.tasks task set template_id = prev.id, template_version = prev.version, title = prev.title, description = prev.description
from public.task_templates prev
where task.template_code = 'seller_proceeds' and prev.code = 'seller_proceeds' and prev.version = 3 and task.template_version = 4
  and task.kind = 'form' and task.status = 'todo' and task.saved_at is null and coalesce(task.form_data, '{}'::jsonb) = '{}'::jsonb;
update public.task_templates set active = false where code = 'seller_proceeds' and version = 4;
update public.task_templates set active = true where code = 'seller_proceeds' and version = 3;
commit;
