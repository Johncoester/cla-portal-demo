-- Undo GMAIL-ONLY-A (20261131430000_mf090_gmail_not_connected_alert.sql): drop the alert triggers, the banner RPC, the helper
-- and the two indexes. Alerts already in public.notifications (kind gmail_not_connected) are kept.
begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog, public;
drop trigger if exists outbox_gmail_alert on public.outbox;
drop trigger if exists mail_account_connected_clear_alert on public.mail_accounts;
drop function if exists public.gmail_send_problem();
drop function if exists private.trg_outbox_gmail_alert();
drop function if exists private.trg_mail_account_connected();
drop function if exists private.outbox_gmail_not_connected(text);
drop index if exists public.outbox_failed_recent;
drop index if exists public.deals_processor_id;
commit;
