-- Undo 20261222190000_mf178_auto_info_milestones.sql (MF-178).
-- Drops the trigger and its functions. Milestones already checked automatically stay checked (they are ordinary
-- checked milestones afterwards). No task or file row is changed.
begin;
set local lock_timeout = '3s';
drop trigger if exists zz_mf178_auto_info_milestones on public.tasks;
drop function if exists private.mf178_auto_info_milestones();
drop function if exists private.mf178_check_side(uuid, text, integer, text, text, boolean[]);
drop function if exists private.mf178_milestones(jsonb, integer, text);
commit;
