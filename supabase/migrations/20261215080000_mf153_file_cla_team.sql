-- MF-153 + MF-160 (Matt Landsberg, email Dec 14 2026 3:58 PM ET, Gmail 1a27659a51e4f60c; confirmed Dec 14 5:10 PM ET, Gmail 1a2769b722dc05be).
-- MF-153: buyers, sellers and agents see "CLA Title & Escrow" as the sender of a document a CLA staff member shared, because they cannot
--         read staff profiles. They should see the person's name.
-- MF-160: "Your Closing Team" on the buyer, seller and agent Overview shows the processor and pre-processor with contact details.
-- Two reads (rule 27 review, Dec 15 2026: split so the Overview never pays for the document check):
--   public.file_cla_team(p_deal)                 the file's CLA team: processor, pre-processor, CLA transaction coordinator, CLA sales people.
--                                                Name, team role, work email and work phone. Used by the Overview and the agent box.
--   public.file_doc_senders(p_deal, p_documents) names only (no email or phone) of the CLA staff who uploaded the given documents on this
--                                                file, for documents the caller can read (private.document_readable, one document per uploader).
--                                                Used by the Documents page, only for the rows it shows (at most 200 ids).
-- Both: only for a signed-in person who can already open the file (private.can_access_deal) and only in their demo scope (the same
-- restrictive demo_scope rule the deals table has). Outside users (agents, buyers, sellers) are never returned. Contact details are blank
-- for an inactive or removed login. No table, policy or grant on a table changes.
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
    where p_deal is not null and x.id = p_deal
      and x.is_demo is not distinct from private.viewer_is_demo()
      and private.can_access_deal(p_deal)
  ),
  want as (
    select d.processor_id as id, 'processor'::text as team_role, 1 as rank from d where d.processor_id is not null
    union all select d.preprocessor_user_id, 'preprocessor', 2 from d where d.preprocessor_user_id is not null
    union all select d.tc_user_id, 'tc', 3 from d where d.tc_user_id is not null
    union all select s.sales_id, 'sales', 4 from public.deal_sales_people s join d on d.id = s.deal_id
  )
  select distinct on (p.id) p.id, coalesce(p.first_name, ''), coalesce(p.last_name, ''), w.team_role,
         case when p.status = 'active' and p.removed_at is null then p.email end,
         case when p.status = 'active' and p.removed_at is null then p.phone end
  from want w
  join public.profiles p on p.id = w.id
  where p.role is distinct from 'Outside user'
  order by p.id, w.rank
$fn$;

create or replace function public.file_doc_senders(p_deal uuid, p_documents uuid[])
returns table (profile_id uuid, first_name text, last_name text, team_role text)
language sql
stable
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
as $fn$
  with d as (
    select x.id, x.processor_id, x.preprocessor_user_id, x.tc_user_id
    from public.deals x
    where p_deal is not null and x.id = p_deal
      and x.is_demo is not distinct from private.viewer_is_demo()
      and private.can_access_deal(p_deal)
  ),
  -- the documents the page is showing (at most 200), on this file, uploaded by CLA staff: one per uploader is checked
  one_per_uploader as (
    select distinct on (doc.uploaded_by) doc.id, doc.uploaded_by
    from d
    join public.documents doc on doc.deal_id = d.id
    join public.profiles up on up.id = doc.uploaded_by and up.role is distinct from 'Outside user'
    where doc.id = any (coalesce(p_documents[1:200], '{}'::uuid[]))
    order by doc.uploaded_by, doc.id
  )
  select p.id, coalesce(p.first_name, ''), coalesce(p.last_name, ''),
         case when p.id = d.processor_id then 'processor' when p.id = d.preprocessor_user_id then 'preprocessor'
              when p.id = d.tc_user_id then 'tc'
              when exists (select 1 from public.deal_sales_people s where s.deal_id = d.id and s.sales_id = p.id) then 'sales'
              else 'sender' end
  from d
  join one_per_uploader o on true
  join public.profiles p on p.id = o.uploaded_by
  where private.document_readable(o.id)   -- the caller can read that document (the same rule as the Documents page, one document at a time)
$fn$;

revoke all on function public.file_cla_team(uuid) from public, anon;
grant execute on function public.file_cla_team(uuid) to authenticated;
revoke all on function public.file_doc_senders(uuid, uuid[]) from public, anon;
grant execute on function public.file_doc_senders(uuid, uuid[]) to authenticated;

do $chk$ begin
  if has_function_privilege('anon', 'public.file_cla_team(uuid)', 'execute') or has_function_privilege('anon', 'public.file_doc_senders(uuid, uuid[])', 'execute') then
    raise exception 'mf153: anon must not read the CLA team or document senders'; end if;
  if not has_function_privilege('authenticated', 'public.file_cla_team(uuid)', 'execute') or not has_function_privilege('authenticated', 'public.file_doc_senders(uuid, uuid[])', 'execute') then
    raise exception 'mf153: signed-in people need the reads'; end if;
  if exists (select 1 from pg_proc p where p.oid in ('public.file_cla_team(uuid)'::regprocedure, 'public.file_doc_senders(uuid, uuid[])'::regprocedure)
               and (not p.prosecdef or not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%'))) then
    raise exception 'mf153: both reads must be security definer with a pinned search_path'; end if;
  if (select prosrc from pg_proc where oid = 'public.file_cla_team(uuid)'::regprocedure) ~ '(readable_document_ids|document_readable|documents)' then
    raise exception 'mf153: the Overview read must not walk documents'; end if;
  if (select prosrc from pg_proc where oid = 'public.file_doc_senders(uuid, uuid[])'::regprocedure) ~ 'readable_document_ids' then
    raise exception 'mf153: the Documents read checks one document at a time, never the unscoped walk'; end if;
end $chk$;

commit;
