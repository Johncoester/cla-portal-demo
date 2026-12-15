-- MF-163 (Matt Landsberg, email Dec 14 2026 3:58 PM ET, Gmail 1a27659a51e4f60c; confirmed Dec 14 5:10 PM ET, Gmail 1a2769b722dc05be):
-- "Any CLA Processing-type user, including the admins, should be able to see messages directed to the processor on the file. We consider
-- that file relevant, not specific to a person." Matt's correction: "all CLA users assigned to the file and messages or emails."
--
-- Today (TEST, Dec 15 2026): admins, Processors and Preprocessors (reader_gate.is_processor) and Transaction Coordinators already see every
-- conversation on a file they can open. File emails (deal_emails_staff_select) are readable by all CLA staff already. The gap is the
-- Sales Person / Sales Team assigned to the file: they only see conversations they were added to.
-- This adds one clause to private.thread_member: a Sales Person or Sales Team login listed in deal_sales_people for the thread's file is a
-- member. The file check (private.reader_can_deal) still runs first. Nothing else changes: no table, grant or policy change, and
-- thread_member keeps its signature, so threads_select, tp_select and private.message_readable follow automatically.
-- Rollback: supabase/rollbacks/20261215090000_mf163_sales_see_file_messages.sql (restores the Dec 15 body).
begin;

CREATE OR REPLACE FUNCTION private.thread_member(t uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
 SET jit TO 'off'
AS $function$
  select exists (
    select 1
    from private.reader_gate() g
    join public.threads x on x.id = t
    where private.reader_can_deal(x.deal_id, g.uid, g.role, g.is_admin, g.contact_id, g.active)
      and (
        g.is_processor
        or coalesce(g.role = 'Transaction Coordinator', false)
        -- MF-163: a Sales Person / Sales Team assigned to the file (deal_sales_people) sees the file's conversations, like the processor
        or (g.role in ('Sales Person', 'Sales Team') and exists (
          select 1 from public.deal_sales_people s
          where s.deal_id = x.deal_id and s.sales_id = g.uid
        ))
        or exists (
          select 1 from public.thread_participants tp
          where tp.thread_id = t and tp.profile_id = g.uid
        )
      )
  )
$function$;

do $chk$ begin
  if (select prosrc from pg_proc where oid = 'private.thread_member(uuid)'::regprocedure) !~ 'deal_sales_people' then
    raise exception 'mf163: thread_member must include the assigned sales clause'; end if;
  if not (select prosecdef from pg_proc where oid = 'private.thread_member(uuid)'::regprocedure) then
    raise exception 'mf163: thread_member must stay security definer'; end if;
end $chk$;

commit;
