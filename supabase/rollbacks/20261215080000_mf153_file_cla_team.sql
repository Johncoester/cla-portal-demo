-- Rollback for 20261215080000_mf153_file_cla_team.sql (MF-153 + MF-160). Removes the read; nothing else changed.
begin;
drop function if exists public.file_cla_team(uuid);
commit;
