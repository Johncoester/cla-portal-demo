-- Rollback for 20261201193000_mf092_seller_wire_bank_address.sql.
-- seller_proceeds v4 (MF-095, no $5,000 wire note) becomes active again.
-- Untouched v5 to-do copies with no answers move back to v4.
-- A copy that already has a saved answer stays on v5, and the v5 row stays in the table (inactive)
-- so that copy still opens. Nothing already typed is deleted.
-- The notes label is not rewritten.
begin;
set local lock_timeout = '3s';
update public.tasks task
set template_id = prev.id, template_version = prev.version, title = prev.title, description = prev.description
from public.task_templates prev
where task.template_code = 'seller_proceeds' and prev.code = 'seller_proceeds' and prev.version = 4
  and task.template_version = 5
  and task.kind = 'form' and task.status = 'todo' and task.saved_at is null
  and coalesce(task.form_data, '{}'::jsonb) = '{}'::jsonb;
update public.task_templates set active = false where code = 'seller_proceeds' and version = 5;
update public.task_templates set active = true where code = 'seller_proceeds' and version = 4;
commit;
