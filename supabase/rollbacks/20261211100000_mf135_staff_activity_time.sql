-- Undo 20261211100000_mf135_staff_activity_time.sql (MF-135). Drops the activity minutes (the recorded time is lost). TEST only.
begin;
set local lock_timeout = '3s';
drop function if exists public.staff_activity_report(text);
drop function if exists public.record_staff_activity();
drop table if exists public.staff_activity_minutes;
commit;
