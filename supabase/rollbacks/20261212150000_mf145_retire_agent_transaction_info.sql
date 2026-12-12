-- Undo MF-145: list agent_transaction_info again (TEST definition before 20261212150000).
CREATE OR REPLACE FUNCTION private.agent_task_defs()
 RETURNS TABLE(code text, title text, about text, due_days integer)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  values ('agent_client_contacts', 'Confirm Client Contact Information', 'Tell us which of the clients on this order you represent and confirm how to reach them (and their spouse, if married). Add anyone we are missing.', 3),
         ('agent_transaction_info', 'Confirm Your Transaction Information', 'Check the closing date and price we have, give your commission split, any fees or credits for the settlement statement, the earnest money, and the people on your team.', 3),
         ('agent_home_warranty', 'Confirm Home Warranty Information', 'Let us know whether you or someone else will be purchasing a home warranty for this property.', 5) $function$;

-- The open copies cancelled on TEST by the forward file (read-only list taken Dec 12 2026 before apply). Reopen only these.
update public.tasks set status = 'todo'
 where template_code = 'agent_transaction_info' and status = 'cancelled'
   and id::text in ('4d03785c-dccf-49cf-acb8-32c93615af60', '6e502af2-6886-481c-938f-e9a24b248d68', '9e9adbec-40f7-43e3-9ebf-7575bffaca82', 'b86d0a5e-a972-4f97-bb72-87352802b3bb', 'd7f95df7-0f0f-4ca9-af28-f6b99e880a53', 'dd5ee493-53d5-4ffb-b06f-cced7089c056', 'e5870b46-02e4-4dea-a0af-5e01b42b8789');
