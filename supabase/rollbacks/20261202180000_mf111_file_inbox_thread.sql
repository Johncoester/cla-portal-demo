-- Rollback for 20261202180000_mf111_file_inbox_thread.sql.
-- Removes the file inbox functions, the Processor trigger and threads.file_inbox.
-- Conversations that were started in a file inbox stay as ordinary conversations with their one sender; nothing is deleted,
-- but the Processor trigger is gone, so no later Processor is added to them.
-- One transaction. lock_timeout 3s. TEST only. Never production.
begin;
set local lock_timeout = '3s';

drop trigger if exists deals_file_inbox_processor on public.deals;
drop function if exists private.trg_file_inbox_processor();
drop function if exists public.join_file_inbox_thread(uuid);
drop function if exists private.rpc_join_file_inbox_thread(uuid);
drop function if exists public.create_file_inbox_thread(uuid, text, text);
drop function if exists private.rpc_create_file_inbox_thread(uuid, text, text);
alter table public.threads drop column if exists file_inbox;

do $readback$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'threads' and column_name = 'file_inbox') then
    raise exception 'readback: threads.file_inbox is still there';
  end if;
  if to_regprocedure('public.create_file_inbox_thread(uuid,text,text)') is not null
     or to_regprocedure('public.join_file_inbox_thread(uuid)') is not null
     or to_regprocedure('private.rpc_create_file_inbox_thread(uuid,text,text)') is not null
     or to_regprocedure('private.rpc_join_file_inbox_thread(uuid)') is not null
     or to_regprocedure('private.trg_file_inbox_processor()') is not null then
    raise exception 'readback: an inbox function is still there';
  end if;
  if exists (select 1 from pg_trigger where tgname = 'deals_file_inbox_processor' and not tgisinternal) then
    raise exception 'readback: the Processor trigger is still there';
  end if;
end
$readback$;

commit;
