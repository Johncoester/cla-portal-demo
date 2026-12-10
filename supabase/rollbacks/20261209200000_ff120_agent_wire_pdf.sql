-- Rolls back FF-120: removes the three agent-wire-pdfs storage policies, the six wire PDF functions, their four private helpers and the
-- two tables. This DELETES the record of every saved agent wire PDF and every PDF attached to a Commission task; agents upload again.
-- The private agent-wire-pdfs bucket and the files in it stay: Supabase refuses direct deletes from storage tables, and with the read
-- policy gone nobody signed in can open them. Empty and delete the bucket through the Storage API (dashboard) only with John's approval.
-- No other table, policy or function is touched. TEST only; never production.
begin;
set local lock_timeout = '3s';
do $guard$
begin
  if to_regclass('public.agent_wire_pdf') is null then raise exception 'rollback: public.agent_wire_pdf is missing; nothing to roll back'; end if;
end
$guard$;
do $storage$
begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists agent_wire_pdf_read on storage.objects;
    drop policy if exists agent_wire_pdf_insert on storage.objects;
    drop policy if exists agent_wire_pdf_delete on storage.objects;
  end if;
end
$storage$;
drop function if exists public.get_my_wire_pdf();
drop function if exists public.save_my_wire_pdf(text, text);
drop function if exists public.clear_my_wire_pdf();
drop function if exists public.get_task_wire_pdf(uuid);
drop function if exists public.attach_my_wire_pdf_to_task(uuid, text);
drop function if exists public.detach_my_wire_pdf_from_task(uuid);
drop function if exists private.agent_wire_pdf_object_ok(text, text);
drop function if exists private.wire_pdf_task_ok(uuid, uuid);
drop function if exists private.wire_pdf_check_object(text);
drop function if exists private.wire_pdf_object_meta(text);
drop function if exists private.wire_pdf_clean_name(text);
drop table public.task_wire_pdf;
drop table public.agent_wire_pdf;
do $verify$
begin
  if to_regclass('public.agent_wire_pdf') is not null or to_regclass('public.task_wire_pdf') is not null then raise exception 'verify: a table still exists'; end if;
  if to_regprocedure('public.get_my_wire_pdf()') is not null or to_regprocedure('private.agent_wire_pdf_object_ok(text,text)') is not null then raise exception 'verify: a function still exists'; end if;
  if to_regclass('storage.objects') is not null and exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'agent_wire_pdf_%') then
    raise exception 'verify: a storage policy still exists';
  end if;
  if to_regclass('public.agent_wire_default') is null then raise exception 'verify: MF-130 agent_wire_default must stay'; end if;
end
$verify$;
commit;
