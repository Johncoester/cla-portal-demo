-- Undo MF-147: list agent_home_warranty again (the MF-145 definition).
CREATE OR REPLACE FUNCTION private.agent_task_defs()
 RETURNS TABLE(code text, title text, about text, due_days integer)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  values ('agent_client_contacts', 'Confirm Client Contact Information', 'Tell us which of the clients on this order you represent and confirm how to reach them (and their spouse, if married). Add anyone we are missing.', 3),
         ('agent_home_warranty', 'Confirm Home Warranty Information', 'Let us know whether you or someone else will be purchasing a home warranty for this property.', 5) $function$;

-- The open copies cancelled on TEST by the forward file (read-only list taken Dec 12 2026). Reopen only these.
update public.tasks set status = 'todo'
 where template_code = 'agent_home_warranty' and status = 'cancelled'
   and id::text in ('7f9d437a-dbcf-4f5b-9e2e-2e2e31c9ce01', '9067e31f-535e-42c2-922d-24bdeea377cc', 'af4e87e4-3119-4d45-aa04-0dc3c9b7c9b1', 'ce4f1624-1eec-4963-a27e-d30ac1784f69', 'd426aa01-d52b-4cf6-9179-5ff350c1c6a1', 'f76491e3-4dfb-45bb-98aa-256a9cae9a9e', 'f9322069-4a2f-4741-9505-4b8df5097062');
