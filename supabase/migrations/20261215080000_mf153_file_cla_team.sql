-- MF-153 + MF-160 (Matt Landsberg, email Dec 14 2026 3:58 PM ET, Gmail 1a27659a51e4f60c; confirmed Dec 14 5:10 PM ET, Gmail 1a2769b722dc05be).
-- MF-153: buyers, sellers and agents see "CLA Title & Escrow" as the sender of a document a CLA staff member shared, because they cannot
--         read staff profiles. They should see the person's name.
-- MF-160: "Your Closing Team" on the buyer, seller and agent Overview shows the processor and pre-processor with contact details.
-- One read for both: public.file_cla_team(p_deal) returns the file's CLA team: the processor, the pre-processor, the CLA transaction
-- coordinator, the CLA sales people on the file, and CLA staff who shared a document on the file that the caller can read.
-- Only for a signed-in person who can already open the file (private.can_access_deal). Columns: profile id, first and last name, team
-- role, work email and work phone (the staff profile's email and phone). Nothing else. Contact details are blank for a removed or
-- inactive login. Outside users (agents, buyers, sellers) are never returned. No table, policy or grant on a table changes.
-- Not applied by this pull request. Rollback: supabase/rollbacks/20261215080000_mf153_file_cla_team.sql
begin;
set local lock_timeout = '3s';

create or replace function public.file_cla_team(p_deal uuid)
returns table (profile_id uuid, first_name text, last_name text, team_role text, work_email text, work_phone text)
language sql
stable
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
as $fn$
  with d as (
    select x.id, x.processor_id, x.preprocessor_user_id, x.tc_user_id
    from public.deals x
    where p_deal is not null and x.id = p_deal and private.can_access_deal(p_deal)
  ),
  want as (
    select d.processor_id as id, 'processor'::text as team_role, 1 as rank from d where d.processor_id is not null
    union all select d.preprocessor_user_id, 'preprocessor', 2 from d where d.preprocessor_user_id is not null
    union all select d.tc_user_id, 'tc', 3 from d where d.tc_user_id is not null
    union all select s.sales_id, 'sales', 4 from public.deal_sales_people s join d on d.id = s.deal_id
    union all select doc.uploaded_by, 'sender', 5
      from public.documents doc join d on d.id = doc.deal_id
      where doc.uploaded_by is not null and doc.id in (select private.readable_document_ids())
  )
  select distinct on (p.id) p.id, coalesce(p.first_name, ''), coalesce(p.last_name, ''), w.team_role,
         case when p.status = 'active' and p.removed_at is null then p.email end,
         case when p.status = 'active' and p.removed_at is null then p.phone end
  from want w
  join public.profiles p on p.id = w.id
  where p.role is distinct from 'Outside user'
  order by p.id, w.rank
$fn$;

revoke all on function public.file_cla_team(uuid) from public, anon;
grant execute on function public.file_cla_team(uuid) to authenticated;

do $chk$ begin
  if has_function_privilege('anon', 'public.file_cla_team(uuid)', 'execute') then raise exception 'mf153: anon must not read the CLA team'; end if;
  if not has_function_privilege('authenticated', 'public.file_cla_team(uuid)', 'execute') then raise exception 'mf153: signed-in people need the read'; end if;
  if not exists (select 1 from pg_proc p where p.oid = 'public.file_cla_team(uuid)'::regprocedure and p.prosecdef
                   and exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')) then
    raise exception 'mf153: file_cla_team must be security definer with a pinned search_path'; end if;
end $chk$;

commit;
