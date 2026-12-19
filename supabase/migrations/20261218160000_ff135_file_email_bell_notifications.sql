-- FF-135 (tracker row 693). Francis Santos, Dec 18 2026 12:34 PM ET (Gmail 1a28a389e0135abc); confirmed 1:41 PM ET
-- (Gmail 1a28a7562f93a4d0, "Number 1- yes"): both Processor-sent file emails and in-portal message replies should
-- trigger the top-right Notifications bell for the Buyer, Seller, Buyer Agent and Listing Agent, and clicking the
-- notification opens that thread in Messages.
--
-- Why the bell stayed at 0: a file email is stored in public.deal_emails (gmail-send / gmail-sync), and the Messages
-- tab shows it as an "Email" conversation. The only bell writer for deal_emails is gmail_svc_record, which alerts the
-- mailbox owner (CLA staff) for INCOMING mail only. Nothing ever wrote a bell notification for the buyer, seller or
-- agents a Processor emailed. In-portal messages do write bell notifications (messages_notify -> private.trg_message),
-- but with the link '#/deals/<file>/messages/<conversation>', and the portal has no 'messages' file tab (the Messages
-- tab is 'inbox'), so clicking such a notification lands on "That page does not exist." instead of the conversation.
--
-- What this file does:
--   1. Adds an AFTER INSERT trigger on public.deal_emails. For each new file email it writes one bell notification
--      (kind 'message', the same kind in-portal messages use, so marking read behaves the same) for every active
--      outside login (Buyer, Seller, Buyer Agent, Listing Agent, or an agent's TC who sees the file) whose profile
--      email is on that email's From, To, Cc or Bcc, who is on that file, in the same demo / real scope, and who is
--      not the sender. One set-based INSERT ... SELECT; no per-recipient loop.
--      A person who already has an unread bell notification for that same email conversation gets no second one.
--      CLA staff are not added here: staff already get their own email alerts (incoming reply to the mailbox owner).
--   2. Changes private.trg_message so new in-portal message notifications link to '#/deals/<file>/inbox/<conversation>'.
--      Existing rows are not rewritten; the portal reads the old '/messages/' link as the Messages tab.
-- No table, column, policy or grant is changed. No backfill.
-- Needs Rule 27 review (who can see what: new notifications, and who receives them).
-- NOT applied by this commit. TEST only, after merge. Never production.
-- Rollback: supabase/rollbacks/20261218160000_ff135_file_email_bell_notifications.sql

begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';

do $$
begin
  if to_regclass('public.deal_emails') is null then raise exception 'drift: public.deal_emails is missing'; end if;
  if to_regclass('public.notifications') is null then raise exception 'drift: public.notifications is missing'; end if;
  if to_regprocedure('private.outside_roles(uuid, uuid)') is null then raise exception 'drift: private.outside_roles(uuid, uuid) is missing'; end if;
  if to_regprocedure('private.trg_message()') is null then raise exception 'drift: private.trg_message() is missing'; end if;
end $$;

-- Same result as JavaScript encodeURIComponent (the Messages tab builds email conversation ids with it).
create or replace function private.ff135_uri_encode(p text) returns text
language plpgsql immutable
set search_path to pg_catalog, public, extensions
as $$
declare
  b bytea := convert_to(coalesce(p, ''), 'UTF8');
  i int;
  v int;
  res text := '';
begin
  for i in 0 .. octet_length(b) - 1 loop
    v := get_byte(b, i);
    if (v between 48 and 57) or (v between 65 and 90) or (v between 97 and 122) or v in (45, 95, 46, 33, 126, 42, 39, 40, 41) then
      res := res || chr(v);
    else
      res := res || '%' || upper(lpad(to_hex(v), 2, '0'));
    end if;
  end loop;
  return res;
end $$;

revoke all on function private.ff135_uri_encode(text) from public, anon, authenticated;

create or replace function private.ff135_deal_email_bell() returns trigger
language plpgsql security definer
set search_path to pg_catalog, public, extensions
as $$
declare
  v_deal public.deals;
  v_link text;
  v_addrs text[];
  v_from text := lower(btrim(coalesce(new.from_email, '')));
begin
  if coalesce(new.mailbox_email, '') = '' or coalesce(new.gmail_thread_id, '') = '' then return null; end if;
  select * into v_deal from public.deals where id = new.deal_id;
  if not found then return null; end if;
  select array_agg(distinct a) into v_addrs from (
    select lower(btrim(x)) as a
      from unnest(array[coalesce(new.from_email, '')] || coalesce(new.to_emails, '{}'::text[])
                       || coalesce(new.cc_emails, '{}'::text[]) || coalesce(new.bcc_emails, '{}'::text[])) as x
  ) s where a <> '';
  if v_addrs is null then return null; end if;
  -- the same id the Messages tab uses: 'gmail:' + encodeURIComponent(mailbox_email + '|' + gmail_thread_id)
  v_link := '#/deals/' || new.deal_id::text || '/inbox/gmail:' || private.ff135_uri_encode(new.mailbox_email || '|' || new.gmail_thread_id);

  insert into public.notifications (profile_id, kind, deal_id, title, link)
  select distinct p.id, 'message', new.deal_id,
         left('New email: ' || coalesce(nullif(btrim(new.subject), ''), '(no subject)'), 200), v_link
    from public.profiles p
   where p.status = 'active'
     and p.role = 'Outside user'
     and p.is_demo is not distinct from v_deal.is_demo
     and coalesce(nullif(lower(btrim(p.email)), ''), '') <> ''
     and lower(btrim(p.email)) = any (v_addrs)
     and lower(btrim(p.email)) <> v_from
     and p.id is distinct from new.sent_by
     and (new.direction is distinct from 'out' or p.id is distinct from new.mailbox_profile_id)
     and private.outside_roles(p.id, new.deal_id) && array['Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent']::text[]
     and not exists (select 1 from public.notifications n
                      where n.profile_id = p.id and n.kind = 'message' and n.read_at is null and n.link = v_link);
  return null;
end $$;

revoke all on function private.ff135_deal_email_bell() from public, anon, authenticated;

drop trigger if exists ff135_deal_email_bell on public.deal_emails;
create trigger ff135_deal_email_bell after insert on public.deal_emails
for each row execute function private.ff135_deal_email_bell();

-- In-portal messages: same notification as before, linked to the Messages tab ('inbox') and the conversation.
create or replace function private.trg_message() returns trigger
language plpgsql security definer
set search_path to pg_catalog, public, extensions
as $$
declare d uuid; s text;
begin
  select deal_id, subject into d, s from public.threads where id = new.thread_id;
  perform private.notify(array(select profile_id from public.thread_participants where thread_id = new.thread_id), 'message', d, 'New message: ' || s, '#/deals/' || d || '/inbox/' || new.thread_id);
  return new; end $$;

commit;
