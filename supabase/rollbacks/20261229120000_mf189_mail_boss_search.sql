-- Undo 20261229120000_mf189_mail_boss_search.sql (MF-189). public.mail_boss_list stays; no email, file or read row is changed.
begin;
set local lock_timeout = '3s';
drop function if exists public.mail_boss_search(integer, integer, text, boolean, text, uuid, boolean, text, boolean);
commit;
