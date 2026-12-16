-- Rollback for 20261215090000_mf163_sales_see_file_messages.sql (MF-163): restores TEST's Dec 15 2026 body of private.thread_member.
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
        or exists (
          select 1 from public.thread_participants tp
          where tp.thread_id = t and tp.profile_id = g.uid
        )
      )
  )
$function$;

commit;
