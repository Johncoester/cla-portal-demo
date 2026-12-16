-- MF-163b (John, Dec 15 2026 9:14 AM ET: follow-up to MF-163 / PR 654; source Matt Landsberg's email Dec 14 2026 3:58 PM ET, Gmail 1a27659a51e4f60c,
-- confirmed Dec 14 5:10 PM ET, Gmail 1a2769b722dc05be: "all CLA users assigned to the file and messages or emails").
-- MF-163 let a Sales Person / Sales Team login assigned to the file (deal_sales_people) see the file's conversations (private.thread_member).
-- public.thread_people, which gives the names and roles of the people in those conversations, still used the old rule
-- (processor, Transaction Coordinator or a participant), so an assigned sales login saw the messages with blank names.
-- This adds the same clause to thread_people. Same signature, same grants (authenticated only), still SECURITY DEFINER, same search_path.
-- The file check (private.reader_can_deal via okdeal) still runs first. No table, grant or policy change.
-- Refuses to run unless thread_people is TEST's Dec 15 2026 body (md5 e72c840b120d5d68e2ecdb6140ec898c) or already this version.
-- Rollback: supabase/rollbacks/20261215110000_mf163b_thread_people_sales.sql (restores the Dec 15 body exactly).
begin;
set local lock_timeout = '3s';

do $drift$
begin
  if (select md5(prosrc) from pg_proc where proname = 'thread_people' and pronamespace = 'public'::regnamespace)
     not in ('e72c840b120d5d68e2ecdb6140ec898c', 'cc5f74d9c81913237081c88bc22085aa') then
    raise exception 'drift: public.thread_people is not the Dec 15 2026 version';
  end if;
end
$drift$;

CREATE OR REPLACE FUNCTION public.thread_people(p_threads uuid[])
 RETURNS TABLE(profile_id uuid, display_name text, role text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  with g as (select * from private.reader_gate()),
  want as (select th.id, th.deal_id from public.threads th where p_threads is not null and th.id = any (p_threads[1:200])),
  okdeal as (select d.deal_id from (select distinct deal_id from want) d cross join g
             where private.reader_can_deal(d.deal_id, g.uid, g.role, g.is_admin, g.contact_id, g.active)),
  t as (select w.id, w.deal_id from want w join okdeal o on o.deal_id = w.deal_id cross join g
        where g.is_processor or coalesce(g.role = 'Transaction Coordinator', false)
           -- MF-163b: a Sales Person / Sales Team assigned to the file (deal_sales_people), the same rule as private.thread_member (MF-163)
           or (g.role in ('Sales Person', 'Sales Team') and exists (select 1 from public.deal_sales_people s where s.deal_id = w.deal_id and s.sales_id = g.uid))
           or exists (select 1 from public.thread_participants tp where tp.thread_id = w.id and tp.profile_id = g.uid)),
  ids as (
    select tp.thread_id, tp.profile_id from public.thread_participants tp join t on t.id = tp.thread_id
    union
    select m.thread_id, m.author_id from public.messages m join t on t.id = m.thread_id where m.author_id is not null
  ),
  ppl as (select distinct on (ids.profile_id) ids.profile_id, t.deal_id from ids join t on t.id = ids.thread_id order by ids.profile_id, t.deal_id)
  select p.id,
         nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
         case when p.role = 'Outside user' then coalesce((
                select dp.role from public.deal_participants dp join public.contacts c on c.id = dp.contact_id
                where c.profile_id = p.id and dp.deal_id = ppl.deal_id order by dp.role limit 1), 'Outside user')
              else p.role end
  from ppl join public.profiles p on p.id = ppl.profile_id
$function$;

revoke all on function public.thread_people(uuid[]) from public;
revoke all on function public.thread_people(uuid[]) from anon;
grant execute on function public.thread_people(uuid[]) to authenticated;

do $check$
begin
  if (select md5(prosrc) from pg_proc where oid = 'public.thread_people(uuid[])'::regprocedure) <> 'cc5f74d9c81913237081c88bc22085aa' then
    raise exception 'mf163b: thread_people body is not the expected one'; end if;
  if not (select prosecdef from pg_proc where oid = 'public.thread_people(uuid[])'::regprocedure) then
    raise exception 'mf163b: thread_people must stay security definer'; end if;
end
$check$;

commit;
