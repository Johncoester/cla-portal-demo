-- Undo GMAIL-ONLY-C (20261131450000_mf092_gmail_status_admin.sql): drop the admin Gmail status function and put the retry
-- guard back to its 20261131440000 text (N1 undone: a NULL cc/bcc element is skipped again).
begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog, public;
drop function if exists public.admin_gmail_status();
create or replace function private.outbox_retry_unsafe(r public.outbox) returns text
language sql stable security definer set search_path = pg_catalog, public as $$
  select string_agg(a, ', ')
    from unnest(array[r.to_email] || coalesce(r.cc_emails, '{}') || coalesce(r.bcc_emails, '{}')) a, private.outbox_send_settings s
   where s.id and not (lower(btrim(a)) ~ s.test_address_regex and lower(btrim(a)) ~ '^clatestportal\+[a-z0-9._-]+@gmail\.com$') $$;
revoke all on function private.outbox_retry_unsafe(public.outbox) from public, anon, authenticated;
commit;
