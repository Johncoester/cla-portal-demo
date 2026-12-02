-- MF-111 (Matt Perez, confirmed Dec 2 2026 11:20 AM ET, Gmail 1a2378f2929feda0; answer 12:23 PM ET, Gmail 1a237c8bc03146e6).
-- A buyer, seller, buyer agent or listing agent can message CLA Title on a file that has no Processor yet.
-- Matt: "Can the message just go to a general file inbox - not assigned to a particular processor?"
--
-- Why it was blocked: nothing in the database forbids it by name. Starting a conversation needs at least one CLA
-- person to put in the conversation. private.rpc_create_thread refuses with "Pick at least one recipient on this order"
-- when it ends with only the sender, and the To list (private.rpc_message_recipients) has no Processor to offer.
-- The Start conversation window also stopped a buyer or seller up front (MF-087: "This file has no Processor yet").
--
-- What this adds (nothing existing is replaced, so no drift check is needed; the create / reply / read rules
-- private.rpc_create_thread, private.thread_member, private.message_readable and private.thread_postable are unchanged):
--   1. public.threads.file_inbox: true on a conversation that is addressed to the file's general inbox, not to a person.
--   2. create_file_inbox_thread(deal, subject, body): a buyer, seller, buyer agent or listing agent on the file starts
--      one, only while the file has no Processor. The sender is the only participant, so nobody else on either side of the
--      order can read it. CLA staff who already read every conversation on a file (Processor, Preprocessor, Admin,
--      Transaction Coordinator, through private.thread_member) see it as before.
--   3. join_file_inbox_thread(thread): CLA staff who can read a file inbox conversation join it so they can reply.
--   4. A trigger on public.deals: when a Processor is assigned, the Processor joins the file's inbox conversations, so they
--      see the same conversation in their Inbox, with its unread count, and replies notify them like any conversation.
-- No new notification is added: the existing message trigger still notifies only people in a conversation.
-- Rollback: supabase/rollbacks/20261202180000_mf111_file_inbox_thread.sql
begin;
set local lock_timeout = '3s';

alter table public.threads add column if not exists file_inbox boolean not null default false;
-- threads is read through column grants, so the page's select('*') needs this one too.
grant select (file_inbox) on public.threads to authenticated;

create or replace function private.rpc_create_file_inbox_thread(p_deal uuid, p_subject text, p_body text)
returns uuid
language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare tid uuid; me uuid := private.effective_uid();
begin
  if me is null or p_deal is null or not private.can_access_deal(p_deal) or private.is_view_only() then
    raise exception 'Not allowed' using errcode = '42501'; end if;
  if private.is_staffish() then
    raise exception 'CLA Title staff pick who to message from the To list.' using errcode = '42501'; end if;
  if not (private.file_roles_of(me, p_deal) && array['Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent']::text[]) then
    raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.deals d where d.id = p_deal and d.is_demo is not distinct from private.viewer_is_demo()) then
    raise exception 'Not allowed' using errcode = '42501'; end if;
  if exists (select 1 from public.deals d where d.id = p_deal and d.processor_id is not null) then
    raise exception 'This file now has a Processor. Close this window and start the conversation again.' using errcode = 'P0001'; end if;
  if char_length(trim(coalesce(p_body, ''))) = 0 then raise exception 'Write a message first' using errcode = 'P0001'; end if;
  insert into public.threads (deal_id, subject, created_by, file_inbox)
    values (p_deal, left(coalesce(nullif(trim(p_subject), ''), 'New conversation'), 150), me, true) returning id into tid;
  insert into public.thread_participants (thread_id, profile_id, last_read_at) values (tid, me, now());
  insert into public.messages (thread_id, author_id, body) values (tid, me, left(trim(p_body), 4000));
  return tid;
end $function$;

create or replace function public.create_file_inbox_thread(p_deal uuid, p_subject text, p_body text)
returns uuid
language plpgsql
set search_path to 'pg_catalog', 'public', 'extensions' as $function$ begin return private.rpc_create_file_inbox_thread(p_deal, p_subject, p_body); end; $function$;

create or replace function private.rpc_join_file_inbox_thread(p_thread uuid)
returns void
language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
declare me uuid := private.effective_uid();
begin
  if me is null or not private.is_staffish() or private.is_view_only() then
    raise exception 'Not allowed' using errcode = '42501'; end if;
  -- the same rule as reading the conversation: private.thread_member checks the file and the reader's role
  if not exists (select 1 from public.threads t where t.id = p_thread and t.file_inbox and private.thread_member(t.id)) then
    raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into public.thread_participants (thread_id, profile_id) values (p_thread, me) on conflict do nothing;
end $function$;

create or replace function public.join_file_inbox_thread(p_thread uuid)
returns void
language plpgsql
set search_path to 'pg_catalog', 'public', 'extensions' as $function$ begin perform private.rpc_join_file_inbox_thread(p_thread); end; $function$;

create or replace function private.trg_file_inbox_processor()
returns trigger
language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'extensions' as $function$
begin
  if new.processor_id is null or new.processor_id is not distinct from old.processor_id then return new; end if;
  insert into public.thread_participants (thread_id, profile_id)
    select t.id, new.processor_id from public.threads t where t.deal_id = new.id and t.file_inbox
    on conflict do nothing;
  return new;
end $function$;

drop trigger if exists deals_file_inbox_processor on public.deals;
create trigger deals_file_inbox_processor after update of processor_id on public.deals
  for each row when (old.processor_id is distinct from new.processor_id)
  execute function private.trg_file_inbox_processor();

revoke all on function private.rpc_create_file_inbox_thread(uuid, text, text) from public, anon;
grant execute on function private.rpc_create_file_inbox_thread(uuid, text, text) to authenticated;
revoke all on function public.create_file_inbox_thread(uuid, text, text) from public, anon;
grant execute on function public.create_file_inbox_thread(uuid, text, text) to authenticated;
revoke all on function private.rpc_join_file_inbox_thread(uuid) from public, anon;
grant execute on function private.rpc_join_file_inbox_thread(uuid) to authenticated;
revoke all on function public.join_file_inbox_thread(uuid) from public, anon;
grant execute on function public.join_file_inbox_thread(uuid) to authenticated;
revoke all on function private.trg_file_inbox_processor() from public, anon, authenticated;

do $readback$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'threads' and column_name = 'file_inbox' and is_nullable = 'NO') then
    raise exception 'readback: threads.file_inbox is missing';
  end if;
  if not has_column_privilege('authenticated', 'public.threads', 'file_inbox', 'select') then
    raise exception 'readback: authenticated cannot read threads.file_inbox';
  end if;
  if has_function_privilege('anon', 'public.create_file_inbox_thread(uuid, text, text)', 'execute')
     or has_function_privilege('anon', 'public.join_file_inbox_thread(uuid)', 'execute')
     or has_function_privilege('anon', 'private.rpc_create_file_inbox_thread(uuid, text, text)', 'execute')
     or has_function_privilege('anon', 'private.rpc_join_file_inbox_thread(uuid)', 'execute') then
    raise exception 'readback: anon can run an inbox function';
  end if;
  if not has_function_privilege('authenticated', 'public.create_file_inbox_thread(uuid, text, text)', 'execute')
     or not has_function_privilege('authenticated', 'public.join_file_inbox_thread(uuid)', 'execute') then
    raise exception 'readback: signed-in users cannot run an inbox function';
  end if;
  if not (select prosecdef from pg_proc where oid = 'private.rpc_create_file_inbox_thread(uuid, text, text)'::regprocedure)
     or not (select prosecdef from pg_proc where oid = 'private.rpc_join_file_inbox_thread(uuid)'::regprocedure) then
    raise exception 'readback: the inbox functions must be security definer';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'deals_file_inbox_processor' and tgrelid = 'public.deals'::regclass and not tgisinternal) then
    raise exception 'readback: the Processor trigger is missing';
  end if;
end
$readback$;

commit;
