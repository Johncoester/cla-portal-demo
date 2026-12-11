-- Undo 20261211110000_mf138_gmail_subject_routing.sql (MF-138). gmail-sync then treats subject routing as off (the call answers nothing). TEST only.
begin;
set local lock_timeout = '3s';
drop function if exists public.gmail_svc_files_by_number(uuid, text[]);
drop function if exists public.gmail_svc_subject_routing(uuid);
commit;
