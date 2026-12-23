-- MF-176 "Mail Boss" (Matt Landsberg, 'Portal Test Feedback Dec 22', Gmail 1a29eaf7466c95e0, 11:56 AM ET Dec 22 2026:
-- "create a \"Mail Boss\" tab so a processor can see all file-specific emails that have come in for a file (and others can also
-- see and assist in responding). This will be a tab/button at the My Orders Screen."). Answers: Gmail 1a29f1ce7245feea and
-- Gmail 1a29f389a8159007 (2:26 PM ET): only emails tied to a file; sales people left out for now; CLA transaction coordinators
-- yes, agents' transaction coordinators no.
--
-- Adds one read-only, paged list function, public.mail_boss_list, and one partial index for it.
-- Nothing existing changes: the deal_emails policy (deal_emails_staff_select), list_deal_emails and the file Email tab stay as they are.
-- Additive and idempotent. TEST only.

begin;
set local lock_timeout = '3s';

-- Newest-first list of incoming file email across files. Partial (incoming only) so the list reads straight down the index.
create index if not exists deal_emails_incoming_sent_idx
  on public.deal_emails (sent_at desc, id desc)
  where direction = 'in';

-- Who may use Mail Boss: Processor, Preprocessor, Transaction Coordinator (the CLA staff login role), Admin, Super admin,
-- and any other active login with Admin access (is_admin), except sales people and sales teams, which Matt left out for now.
-- Agents' transaction coordinators log in as 'Outside user', so they are refused here.
create or replace function private.mail_boss_allowed()
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
as $function$
  select coalesce((
    select p.status = 'active' and (
      p.role in ('Processor', 'Preprocessor', 'Transaction Coordinator', 'Admin', 'Super admin')
      or (p.is_admin and p.role not in ('Sales Person', 'Sales Team', 'Outside user', 'Employee')))
    from public.profiles p
    where p.id = private.effective_uid()), false)
$function$;
revoke all on function private.mail_boss_allowed() from public, anon, authenticated;

-- The list. Keyset paging: pass the last row's sent_at and id to get the next page.
-- Only incoming emails (direction 'in') that are on a file. Never returns body_html.
-- Files: only files the caller can already open (private.can_access_deal) in the caller's demo / real scope.
-- Unread uses the same per-person data as the file Email tab: deal_email_message_reads and the deal_email_reads cursor.
create or replace function public.mail_boss_list(
  p_limit integer default 50,
  p_before_sent_at timestamptz default null,
  p_before_id uuid default null)
returns table (
  id uuid, deal_id uuid, sent_at timestamptz, from_email text, from_name text, subject text, snippet text,
  mailbox_email text, file_number text, street text, city text, state text, zip text, file_status text, unread boolean)
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
as $function$
declare
  me uuid := private.effective_uid();
  n integer := least(greatest(coalesce(p_limit, 50), 1), 100);
begin
  if me is null or not private.mail_boss_allowed() then
    raise exception 'Mail Boss is for CLA operations: Processors, Preprocessors, CLA Transaction Coordinators and Admins.' using errcode = '42501';
  end if;
  return query
  with allowed as materialized (
    -- the files this person can open, worked out once per file (not once per email)
    select d.id, d.file_number, d.street, d.city, d.state, d.zip, d.status
    from public.deals d
    where d.is_demo is not distinct from (select private.viewer_is_demo())
      -- same answer as private.can_access_deal(d.id) for every role Mail Boss allows (they can open every file in their
      -- demo / real scope), without calling it once per file; any other allowed login still goes through can_access_deal
      and case when (select private.is_admin()) or (select private.me_role()) in ('Processor', 'Preprocessor', 'Transaction Coordinator')
               then true else private.can_access_deal(d.id) end
  ), page as materialized (
    select e.id, e.deal_id, e.sent_at, e.from_email, e.from_name, e.subject, e.snippet, e.mailbox_email
    from public.deal_emails e
    where e.direction = 'in'
      and e.deal_id = any (array(select a.id from allowed a))
      and (p_before_sent_at is null
           or (e.sent_at, e.id) < (p_before_sent_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
    order by e.sent_at desc, e.id desc
    limit n
  )
  select p.id, p.deal_id, p.sent_at, p.from_email, p.from_name, p.subject, left(p.snippet, 200), p.mailbox_email,
         a.file_number, a.street, a.city, a.state, a.zip, a.status,
         not exists (select 1 from public.deal_email_message_reads r where r.profile_id = me and r.email_id = p.id)
         and not exists (select 1 from public.deal_email_reads c where c.profile_id = me and c.deal_id = p.deal_id and p.sent_at <= c.read_at)
    from page p
    join allowed a on a.id = p.deal_id
   order by p.sent_at desc, p.id desc;
end
$function$;
revoke all on function public.mail_boss_list(integer, timestamptz, uuid) from public, anon;
grant execute on function public.mail_boss_list(integer, timestamptz, uuid) to authenticated, service_role;

commit;
