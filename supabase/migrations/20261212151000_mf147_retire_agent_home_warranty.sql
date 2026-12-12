-- MF-147: retire the agent task "Confirm Home Warranty Information" (agent_home_warranty). The buyer/seller task home_warranty stays.
-- Source: Matt Landsberg, email "Portal Feedback Dec 11" (Gmail 1a2666605af4483d, Dec 11 2026 1:37 PM ET), Agent User item 9; John approved Dec 12 2026.
-- Builds on MF-145 (20261212150000): body = that version minus the home warranty row.
CREATE OR REPLACE FUNCTION private.agent_task_defs()
 RETURNS TABLE(code text, title text, about text, due_days integer)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  values ('agent_client_contacts', 'Confirm Client Contact Information', 'Tell us which of the clients on this order you represent and confirm how to reach them (and their spouse, if married). Add anyone we are missing.', 3) $function$;

update public.tasks set status = 'cancelled'
 where template_code = 'agent_home_warranty' and status in ('todo', 'in_progress', 'blocked');
