-- GMAIL-ONLY-C (John Coester, chat 9:32 AM ET Nov 29 2026, t2137u): an admin screen listing every staff member as Gmail
-- Connected or Not connected. Plus N1 from the CRM Bot's rule 27 review of PR 481: a NULL cc/bcc element must not pass
-- private.outbox_retry_unsafe (it is now treated as an address that is not a test inbox, so the retry is held).
-- Rule 27: a new SECURITY DEFINER function (Admin / Super admin only) and a changed retry guard. CRM Bot review before merge.
-- Apply once on TEST after 20261131440000. A second run is refused. Undo: supabase/rollbacks/20261131450000_mf092_gmail_status_admin.sql
begin;
set local lock_timeout = '3s';

-- N1: coalesce each address so a NULL element is checked (and held) instead of skipped
create or replace function private.outbox_retry_unsafe(r public.outbox) returns text
language sql stable security definer set search_path = pg_catalog, public as $$
  select string_agg(coalesce(a, '(blank address)'), ', ')
    from unnest(array[r.to_email] || coalesce(r.cc_emails, '{}') || coalesce(r.bcc_emails, '{}')) a, private.outbox_send_settings s
   where s.id and not (lower(btrim(coalesce(a, ''))) ~ s.test_address_regex and lower(btrim(coalesce(a, ''))) ~ '^clatestportal\+[a-z0-9._-]+@gmail\.com$') $$;
revoke all on function private.outbox_retry_unsafe(public.outbox) from public, anon, authenticated;

-- every active staff member who sends portal email (the Gmail roles), with their Gmail state. Admins only.
-- gmail: 'connected' | 'needs_reconnect' | 'not_connected'. failed_7d: emails on files they process that failed in the last
-- 7 days because their Gmail was not connected. No tokens, no error text.
create function public.admin_gmail_status()
returns table (profile_id uuid, first_name text, last_name text, email text, role text, gmail text, gmail_email text, connected_at timestamptz, failed_7d integer)
language plpgsql stable security definer set search_path = pg_catalog, public as $$
begin
  if not private.is_admin() then raise exception 'Only Admins and Super admins can see Gmail status.' using errcode = '42501'; end if;
  return query
  select p.id, coalesce(p.first_name, ''), coalesce(p.last_name, ''), coalesce(p.email, ''), p.role,
         case when a.profile_id is null then 'not_connected' when a.status = 'connected' then 'connected' else 'needs_reconnect' end,
         coalesce(a.email, ''), a.connected_at, coalesce(f.n, 0)::int
    from public.profiles p
    left join public.mail_accounts a on a.profile_id = p.id
    left join lateral (select count(*) n from public.deals d join public.outbox o on o.deal_id = d.id
                        where d.processor_id = p.id and o.status = 'failed' and o.created_at >= now() - interval '7 days'
                          and private.outbox_gmail_not_connected(o.status_reason)) f on true
   where p.status = 'active' and p.role = any (private.gmail_roles())
   order by (a.status is distinct from 'connected') desc, lower(coalesce(p.last_name, '')), lower(coalesce(p.first_name, ''));
end $$;
revoke all on function public.admin_gmail_status() from public, anon;
grant execute on function public.admin_gmail_status() to authenticated;

commit;
