-- Rollback for 20261201193000_mf092_seller_wire_bank_address.sql.
-- seller_proceeds v3 becomes active again. Untouched v4 to-do copies with no answers move back.
-- A copy that already has a saved answer stays on v4, and the v4 row stays in the table (inactive)
-- so that copy still opens. Nothing already typed is deleted.
-- The $5,000 wire note and the notes label are not changed.
begin;
update public.tasks task
set template_id = prev.id, template_version = prev.version, title = prev.title, description = prev.description
from public.task_templates prev
where task.template_code = 'seller_proceeds' and prev.code = 'seller_proceeds' and prev.version = 3
  and task.template_version = 4
  and task.kind = 'form' and task.status = 'todo' and task.saved_at is null
  and coalesce(task.form_data, '{}'::jsonb) = '{}'::jsonb;
update public.task_templates set active = false where code = 'seller_proceeds' and version = 4;
update public.task_templates set active = true where code = 'seller_proceeds' and version = 3;
commit;
