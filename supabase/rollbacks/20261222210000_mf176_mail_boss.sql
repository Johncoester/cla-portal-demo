-- Undo 20261222210000_mf176_mail_boss.sql (MF-176 Mail Boss).
-- No email, file or read row is changed.
begin;
set local lock_timeout = '3s';
drop function if exists public.mail_boss_list(integer, timestamptz, uuid);
drop function if exists private.mail_boss_allowed();
drop index if exists public.deal_emails_incoming_sent_idx;
commit;
