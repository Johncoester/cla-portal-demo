-- Undo NG-11 (tracker row 688): removes the closing-attendance alert trigger and its function.
-- Notifications already sent stay in the bell.
begin;
set local lock_timeout = '3s';
drop trigger if exists tasks_closing_attendance_alert on public.tasks;
drop function if exists private.tasks_closing_attendance_alert();
commit;
