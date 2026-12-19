-- Undo FF-135 (20261218160000_ff135_file_email_bell_notifications.sql).
-- Removes the file-email bell trigger and puts private.trg_message back to linking '#/deals/<file>/messages/<conversation>'.
-- Bell notifications already written stay (the portal opens both the old and the new link).
begin;
set local lock_timeout = '3s';
drop trigger if exists ff135_deal_email_bell on public.deal_emails;
drop function if exists private.ff135_deal_email_bell();
drop function if exists private.ff135_uri_encode(text);

create or replace function private.trg_message() returns trigger
language plpgsql security definer
set search_path to pg_catalog, public, extensions
as $$
declare d uuid; s text;
begin
  select deal_id, subject into d, s from public.threads where id = new.thread_id;
  perform private.notify(array(select profile_id from public.thread_participants where thread_id = new.thread_id), 'message', d, 'New message: ' || s, '#/deals/' || d || '/messages/' || new.thread_id);
  return new; end $$;
commit;
