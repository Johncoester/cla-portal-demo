-- Undo GMAIL-ONLY-B (20261131440000_mf091_gmail_retry_after_connect.sql): drop the retry triggers and functions, the settings
-- columns and the outbox.gmail_retry_at mark. Emails already queued again stay as they are (sent, failed or blocked).
begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog, public;
drop trigger if exists mail_account_connected_retry on public.mail_accounts;
drop trigger if exists outbox_failed_after_connect on public.outbox;
drop function if exists private.trg_mail_account_connected_retry();
drop function if exists private.trg_outbox_failed_after_connect();
drop function if exists private.outbox_retry_after_connect(uuid);
drop function if exists private.outbox_retry_unsafe(public.outbox);
alter table private.outbox_send_settings drop column if exists retry_safe_only, drop column if exists team_address_regex;
alter table public.outbox drop column if exists gmail_retry_at;
commit;
