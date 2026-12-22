-- FF-137 (Francis Santos, Dec 21 2026; Gmail 1a29a1dc074a6c06, confirmed option B in Gmail 1a29ae7aaf913580).
-- Revised Dec 22 2026 for Francis's decision, 1:23 PM ET (Gmail 1a29efef24648e16):
--   "Let's proceed with Option B, with one adjustment. We would like Preprocessors to retain the ability to view, read, and reply to all file
--   conversations in case the assigned Processor is out of the office or unavailable."
--
-- A buyer or seller starting a conversation in Messages > Start a conversation can choose whether the file's assigned Preprocessor is notified.
-- Unticked: the Preprocessor is not added to the conversation and gets no notification. Read access is not changed: every Preprocessor can already
-- read every conversation on the files in their scope (private.thread_member), and nothing here hides anything.
-- New: a user with the Preprocessor role can reply in any file conversation they can already read, even when they are not on it.
-- Assumption (not decided by Francis): a Preprocessor who replies without being on the conversation is added to it, so later replies notify them.
-- Reading never adds them.
--
-- Why a database change: FF-133 (20261217152000) adds the Preprocessor with a BEFORE INSERT trigger on public.messages, whatever the browser sends.
-- So the choice has to reach the database. The existing public.create_thread keeps its signature and behaviour, so every other caller
-- (agents, their TCs, staff, older cached pages) still gets the FF-133 automatic CC. Replying today needs a thread_participants row
-- (messages_insert), so a Preprocessor who is not on the conversation needs a narrow database path to reply.
--
-- What this adds or changes:
--   1. private.ff137_skip_preprocessor_cc: one row per conversation a buyer or seller started with the Preprocessor not notified.
--      It is in the private schema, which the portal cannot read or write directly.
--   2. public.create_thread_without_preprocessor(deal, subject, participants, body): same checks and result as public.create_thread
--      (its body is a copy of private.rpc_create_thread from CONNECT-7, 20261131280000). When the caller is a buyer or seller on the file,
--      it records the conversation in the skip table before saving the first message, and it leaves the file's Preprocessor out of the
--      participants even if the caller listed them in p_participants (review note on PR 701).
--   3. The FF-133 trigger function is replaced so it does not add the Preprocessor to a conversation in the skip table. Everything else in it is unchanged.
--   4. public.preprocessor_reply(thread, body, body_html): SECURITY DEFINER path, only for an active user whose role is Preprocessor, only for a
--      conversation private.thread_member lets them read. It adds the caller to the conversation (if not already on it) and saves the reply as the
--      caller in the same statement, so every messages trigger (view-as read-only, wire check, FF-133, notifications, activity) runs as usual.
--      The messages INSERT policy is not changed.
-- Idempotent: safe to run more than once. No change to RLS policies or to table grants. Rollback: supabase/rollbacks/20261222193000_ff137_preprocessor_choice.sql

create table if not exists private.ff137_skip_preprocessor_cc (
  thread_id uuid primary key references public.threads(id) on delete cascade,
  created_at timestamptz not null default now()
);
revoke all on table private.ff137_skip_preprocessor_cc from public, anon, authenticated;

create or replace function private.rpc_create_thread_without_preprocessor(p_deal uuid, p_subject text, p_participants uuid[], p_body text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
as $function$
declare tid uuid; pid uuid; members uuid[]; ok_sides boolean; pre uuid;
begin
  if not private.can_access_deal(p_deal) or private.is_view_only() then raise exception 'Not allowed'; end if;
  if coalesce(array_length(p_participants, 1), 0) = 0 then raise exception 'Pick at least one recipient on this order'; end if;
  if char_length(trim(coalesce(p_body, ''))) = 0 then raise exception 'Write a message first'; end if;
  members := array[private.effective_uid()];
  foreach pid in array p_participants loop
    if pid = private.effective_uid() then continue; end if;
    -- only people who are on this deal (or its processor)
    if not (exists (select 1 from public.deal_participants dp join public.contacts c on c.id = dp.contact_id where dp.deal_id = p_deal and c.profile_id = pid)
            or pid in (select private.deal_cla_staff(p_deal))) then continue; end if;
    if private.can_message(pid, p_deal) is not true then
      raise exception 'You can message CLA Title staff and people on your own side of this order only' using errcode = '42501'; end if;
    members := array_append(members, pid);
  end loop;
  -- FF-137 (review note on PR 701): when a buyer or seller chooses not to notify the Preprocessor, the file's Preprocessor is left out even if the
  -- caller listed them in p_participants. Only when the Preprocessor is not also the Processor (the Processor is who the conversation goes to).
  if not private.is_staffish()
     and private.file_roles_of(private.effective_uid(), p_deal) && array['Client-Buyer', 'Client-Seller']::text[] then
    select d.preprocessor_user_id into pre from public.deals d where d.id = p_deal and d.preprocessor_user_id is distinct from d.processor_id;
    if pre is not null then members := array(select m from unnest(members) m where m <> pre); end if;
  end if;
  if coalesce(array_length(members, 1), 0) < 2 then raise exception 'Pick at least one recipient on this order'; end if;
  -- CONNECT-7: a Lender on this file counts as buyer for conversation membership only when the
  -- viewer is staff or already buyer-side. The lender themselves keep person_side null, so they
  -- cannot start or join a buyer-side thread. private.one_side and private.person_side stay unchanged.
  select case when bool_or(s is null) then count(*) <= 1 else count(distinct s) <= 1 end
    into ok_sides
    from (
      select case
        when (private.is_staffish() or private.my_side(p_deal) = 'buyer')
         and exists (
          select 1 from public.deal_participants dp
          join public.contacts c on c.id = dp.contact_id
          where dp.deal_id = p_deal and c.profile_id = p and dp.role = 'Lender'
        ) then 'buyer'
        else private.person_side(p, p_deal)
      end as s
      from unnest(members) p
    ) x
    where s is distinct from 'staff';
  if not coalesce(ok_sides, true) then
    raise exception 'A conversation can include CLA Title staff and ONE side of the order, not both' using errcode = '42501'; end if;
  insert into public.threads (deal_id, subject, created_by) values (p_deal, left(coalesce(nullif(trim(p_subject), ''), 'New conversation'), 150), private.effective_uid()) returning id into tid;
  insert into public.thread_participants (thread_id, profile_id, last_read_at) select tid, m, case when m = private.effective_uid() then now() end from (select distinct unnest(members) m) z;
  -- FF-137: remember, before the first message is saved, that a buyer or seller chose not to include the Preprocessor.
  -- Only a buyer or seller on this file can make that choice; for anyone else (agents, their TCs, staff) this works exactly like create_thread.
  if not private.is_staffish()
     and private.file_roles_of(private.effective_uid(), p_deal) && array['Client-Buyer', 'Client-Seller']::text[] then
    insert into private.ff137_skip_preprocessor_cc (thread_id) values (tid) on conflict do nothing;
  end if;
  insert into public.messages (thread_id, author_id, body) values (tid, private.effective_uid(), left(trim(p_body), 4000));
  return tid; end $function$;

revoke all on function private.rpc_create_thread_without_preprocessor(uuid, text, uuid[], text) from public, anon;
grant execute on function private.rpc_create_thread_without_preprocessor(uuid, text, uuid[], text) to authenticated;

create or replace function public.create_thread_without_preprocessor(p_deal uuid, p_subject text, p_participants uuid[], p_body text)
returns uuid
language plpgsql
set search_path to 'pg_catalog', 'public', 'extensions'
as $function$ begin return private.rpc_create_thread_without_preprocessor(p_deal, p_subject, p_participants, p_body); end; $function$;

revoke all on function public.create_thread_without_preprocessor(uuid, text, uuid[], text) from public, anon;
grant execute on function public.create_thread_without_preprocessor(uuid, text, uuid[], text) to authenticated;

-- FF-133 trigger function, unchanged except the FF-137 skip check.
create or replace function private.ff133_cc_preprocessor()
returns trigger
language plpgsql
security definer
set search_path to pg_catalog, public, extensions
as $ff133$
declare
  t record;
  pre uuid;
  starter_role text;
begin
  select x.id, x.deal_id, x.created_by, x.staff_coordinated, x.file_inbox into t from public.threads x where x.id = new.thread_id;
  if not found or coalesce(t.staff_coordinated, false) or coalesce(t.file_inbox, false) then return new; end if;
  -- FF-137: a buyer or seller started this conversation and chose not to include the Preprocessor.
  if exists (select 1 from private.ff137_skip_preprocessor_cc s where s.thread_id = new.thread_id) then return new; end if;
  -- only the first message of the conversation (the one that starts it)
  if exists (select 1 from public.messages m where m.thread_id = new.thread_id) then return new; end if;
  select d.preprocessor_user_id into pre from public.deals d where d.id = t.deal_id;
  if pre is null or pre = t.created_by then return new; end if;
  if exists (select 1 from public.deals d where d.id = t.deal_id and d.processor_id = pre) then return new; end if;
  if not exists (select 1 from public.profiles p where p.id = pre and p.status = 'active') then return new; end if;
  -- the person who started it must be a buyer, seller or agent (or an agent's TC) on this file, not CLA staff
  select p.role into starter_role from public.profiles p where p.id = t.created_by;
  if starter_role is distinct from 'Outside user' then return new; end if;
  if not (private.file_roles_of(t.created_by, t.deal_id) && array['Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent']::text[])
     and not exists (select 1 from public.deal_participants dp join public.contacts c on c.id = dp.contact_id
                     where dp.deal_id = t.deal_id and c.profile_id = t.created_by and dp.role in ('Buyer Agent TC', 'Listing Agent TC')) then
    return new;
  end if;
  insert into public.thread_participants (thread_id, profile_id) values (new.thread_id, pre) on conflict do nothing;
  return new;
end
$ff133$;

revoke all on function private.ff133_cc_preprocessor() from public, anon, authenticated;

-- FF-137 (Francis, Dec 22 2026): a Preprocessor can reply in any file conversation they can already read, even when not on it.
-- Checks, in order: signed in and not blocked by two-step login (effective_uid), not a view-as session, not view-only (Sales),
-- the caller's active profile role is exactly 'Preprocessor', a message was written, and private.thread_member(thread) is true
-- (the same read rule as threads_select: file access, demo/real scope, active). Then the caller is added to the conversation if missing,
-- and the reply is saved as the caller. The messages INSERT policy, its triggers and grants are unchanged, so a direct insert by a
-- Preprocessor who is not on the conversation is still refused, and no other role gains anything.
create or replace function private.rpc_preprocessor_reply(p_thread uuid, p_body text, p_body_html text)
returns uuid
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
as $function$
declare me uuid := private.effective_uid(); mid uuid;
begin
  if me is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if private.is_viewing_as() then raise exception 'View as is read-only. Go back to your account to make changes.' using errcode = '42501'; end if;
  if private.is_view_only() then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles p where p.id = me and p.status = 'active' and p.role = 'Preprocessor') then
    raise exception 'Not allowed' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p_body, ''))) = 0 then raise exception 'Write a message first'; end if;
  if p_thread is null or not exists (select 1 from public.threads t where t.id = p_thread) or not private.thread_member(p_thread) then
    raise exception 'Conversation not found' using errcode = '42501'; end if;
  -- assumption: replying adds the Preprocessor to the conversation, so later replies notify them. Reading never adds them.
  insert into public.thread_participants (thread_id, profile_id, last_read_at) values (p_thread, me, now()) on conflict do nothing;
  insert into public.messages (thread_id, author_id, body, body_html)
    values (p_thread, me, left(trim(p_body), 4000), left(coalesce(p_body_html, ''), 200000)) returning id into mid;
  return mid;
end $function$;

revoke all on function private.rpc_preprocessor_reply(uuid, text, text) from public, anon;
grant execute on function private.rpc_preprocessor_reply(uuid, text, text) to authenticated;

create or replace function public.preprocessor_reply(p_thread uuid, p_body text, p_body_html text default '')
returns uuid
language plpgsql
set search_path to 'pg_catalog', 'public', 'extensions'
as $function$ begin return private.rpc_preprocessor_reply(p_thread, p_body, p_body_html); end; $function$;

revoke all on function public.preprocessor_reply(uuid, text, text) from public, anon;
grant execute on function public.preprocessor_reply(uuid, text, text) to authenticated;

do $chk$
begin
  if to_regclass('private.ff137_skip_preprocessor_cc') is null then raise exception 'ff137: skip table missing'; end if;
  if to_regprocedure('public.create_thread_without_preprocessor(uuid,text,uuid[],text)') is null then raise exception 'ff137: function missing'; end if;
  if position('ff137_skip_preprocessor_cc' in pg_get_functiondef('private.ff133_cc_preprocessor()'::regprocedure)) = 0 then
    raise exception 'ff137: trigger function does not check the skip table';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'ff133_cc_preprocessor' and tgrelid = 'public.messages'::regclass) then
    raise exception 'ff137: ff133 trigger missing';
  end if;
  if to_regprocedure('public.preprocessor_reply(uuid,text,text)') is null then raise exception 'ff137: preprocessor_reply missing'; end if;
end
$chk$;
