-- Rollback for FF-137 (supabase/migrations/20261222193000_ff137_preprocessor_choice.sql).
-- Puts back the FF-133 trigger function exactly as 20261217152000 created it (live TEST md5 16b482afcec344012a9468db0cbcbbdc), and removes
-- the FF-137 functions (including preprocessor_reply) and the skip table.
-- After this, every new buyer, seller or agent conversation CC's the Preprocessor again (FF-133), and a Preprocessor who is not on a conversation
-- cannot reply in it again. Conversations already started, and Preprocessors already added by replying, are not changed.
-- Safe to run more than once.

drop function if exists public.preprocessor_reply(uuid, text, text);
drop function if exists private.rpc_preprocessor_reply(uuid, text, text);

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

drop function if exists public.create_thread_without_preprocessor(uuid, text, uuid[], text);
drop function if exists private.rpc_create_thread_without_preprocessor(uuid, text, uuid[], text);
drop table if exists private.ff137_skip_preprocessor_cc;
