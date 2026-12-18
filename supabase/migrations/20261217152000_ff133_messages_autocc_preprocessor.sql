-- FF-133 (Francis Santos, Dec 17 2026; Gmail 1a2851a79cc9e12d, confirmed 1a28542a12042a09):
-- when a buyer, seller or agent (or an agent's TC) starts a conversation on a file, the file's Preprocessor is CC'd automatically.
--
-- Why a trigger: buyers and sellers can only address the Processor (pure buyers/sellers do not even get the Preprocessor in their
-- To list), so the portal cannot add the Preprocessor from the browser. This runs inside the database when the first message of a
-- new conversation is saved, before any notification for that message, and adds the Preprocessor to thread_participants.
-- Being on the conversation is what lets the Preprocessor see it as a participant, reply to it, see it as unread, and get any
-- new-message notification sent to the conversation's participants.
--
-- Skipped when: no Preprocessor is assigned; the Preprocessor is the Processor (already on it) or is the sender; the Preprocessor
-- login is not active; the starter is CLA staff; the conversation is staff-coordinated ("Message all parties"); or the conversation
-- is a CLA Title file inbox conversation (MF-111, file has no Processor yet), which CLA staff already read.
-- Only new conversations are affected; conversations started before this migration are not changed.
-- Idempotent: safe to run twice.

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

drop trigger if exists ff133_cc_preprocessor on public.messages;
-- Name sorts before messages_activity, and BEFORE INSERT runs before any AFTER INSERT trigger.
create trigger ff133_cc_preprocessor before insert on public.messages
  for each row execute function private.ff133_cc_preprocessor();

do $chk$
begin
  if not exists (select 1 from pg_trigger where tgname = 'ff133_cc_preprocessor' and tgrelid = 'public.messages'::regclass) then
    raise exception 'ff133: trigger missing';
  end if;
  if not (select prosecdef from pg_proc where oid = 'private.ff133_cc_preprocessor()'::regprocedure) then
    raise exception 'ff133: trigger function must be security definer';
  end if;
end
$chk$;
