-- MF-145: retire the agent task "Confirm Your Transaction Information" (agent_transaction_info).
-- Source: Matt Landsberg, email "Portal Feedback Dec 11" (Gmail 1a2666605af4483d, Dec 11 2026 1:37 PM ET), Agent User item 7
-- ("this is already provided in multiple other places"); John approved Dec 12 2026.
-- 1) private.agent_task_defs() no longer lists it, so private.make_agent_tasks does not create it on new files and
--    rpc_set_task_template_enabled no longer offers it. Body = TEST definition read Dec 12 2026 (md5 8355ed735b2df02f3e8c4d6e16458158) minus that row.
-- 2) Open copies on existing files are cancelled (done answers stay readable; private.agent_validate is unchanged).
CREATE OR REPLACE FUNCTION private.agent_task_defs()
 RETURNS TABLE(code text, title text, about text, due_days integer)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  values ('agent_client_contacts', 'Confirm Client Contact Information', 'Tell us which of the clients on this order you represent and confirm how to reach them (and their spouse, if married). Add anyone we are missing.', 3),
         ('agent_home_warranty', 'Confirm Home Warranty Information', 'Let us know whether you or someone else will be purchasing a home warranty for this property.', 5) $function$;

update public.tasks set status = 'cancelled'
 where template_code = 'agent_transaction_info' and status in ('todo', 'in_progress', 'blocked');
