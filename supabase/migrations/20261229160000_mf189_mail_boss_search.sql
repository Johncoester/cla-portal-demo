-- MF-189 Mail Boss filters, sorting and search (Matt Landsberg, Dec 27 2026, Gmail 1a2b92feffe1acbc; confirmed Dec 28 2026,
-- Gmail 1a2bd7392f282a76; tracker row 734).
-- Adds one read-only function, public.mail_boss_search. Access is exactly MF-176's: the same private.mail_boss_allowed() check,
-- the same set of files, incoming emails only, and the same per-person unread rule.
-- public.mail_boss_list and every existing policy are unchanged. Additive and idempotent. TEST only.

begin;
set local lock_timeout = '3s';

-- Returns {"rows": [...], "processors": [...]} in one call. "processors" (the choices for the Assigned processor filter) is filled
-- only when p_with_processors is true. Rows have the same fields as public.mail_boss_list; the email body is never returned.
create or replace function public.mail_boss_search(
  p_limit integer default 50,
  p_offset integer default 0,
  p_search text default null,
  p_unread boolean default false,
  p_status text default null,
  p_processor uuid default null,
  p_unassigned boolean default false,
  p_sort text default 'newest',
  p_with_processors boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public', 'extensions'
set plan_cache_mode to 'force_custom_plan'
as $function$
declare
  me uuid := private.effective_uid();
  n integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  skip integer := least(greatest(coalesce(p_offset, 0), 0), 100000);
  srt text := case when p_sort in ('oldest', 'file') then p_sort else 'newest' end;
  q text := nullif(btrim(left(coalesce(p_search, ''), 100)), '');
  pat text;
  st text := nullif(btrim(coalesce(p_status, '')), '');
  only_unread boolean := coalesce(p_unread, false);
  files uuid[];
  hit_files uuid[] := '{}';
  ids uuid[];
  out_rows jsonb;
  out_procs jsonb := null;
begin
  if me is null or not private.mail_boss_allowed() then
    raise exception 'Mail Boss is for CLA operations: Processors, Preprocessors, CLA Transaction Coordinators and Admins.' using errcode = '42501';
  end if;
  -- what was typed is matched literally
  if q is not null then pat := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%'; end if;

  -- the files this person can open: the same rule as public.mail_boss_list, worked out once per file
  select coalesce(array_agg(d.id), '{}') into files
  from public.deals d
  where d.is_demo is not distinct from (select private.viewer_is_demo())
    and case when (select private.is_admin()) or (select private.me_role()) in ('Processor', 'Preprocessor', 'Transaction Coordinator')
             then true else private.can_access_deal(d.id) end;

  if coalesce(p_with_processors, false) then
    select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by lower(x.name), x.id), '[]'::jsonb) into out_procs
    from (
      select p.id, coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), 'Unnamed processor') as name
      from public.profiles p
      where p.id in (select d.processor_id from public.deals d
                     where d.id = any (files) and d.processor_id is not null
                       and exists (select 1 from public.deal_emails e where e.deal_id = d.id and e.direction = 'in'))
    ) x;
  end if;

  if st is not null or p_processor is not null or coalesce(p_unassigned, false) then
    select coalesce(array_agg(d.id), '{}') into files
    from public.deals d
    where d.id = any (files)
      and (st is null or d.status = st)
      and (p_processor is null or d.processor_id = p_processor)
      and (not coalesce(p_unassigned, false) or d.processor_id is null);
  end if;

  if pat is not null then
    select coalesce(array_agg(d.id), '{}') into hit_files
    from public.deals d
    where d.id = any (files)
      and (d.file_number ilike pat
           or concat_ws(' ', d.street, d.city, d.state, d.zip) ilike pat
           or concat_ws(', ', nullif(d.street, ''), nullif(concat_ws(' ', nullif(d.city, ''), nullif(d.state, ''), nullif(d.zip, '')), '')) ilike pat);
  end if;

  -- pick this page's email ids, in order; newest and oldest walk deal_emails_incoming_sent_idx
  if srt = 'file' then
    select array_agg(s.id order by s.file_number asc nulls last, s.sent_at desc, s.id desc) into ids from (
      select e.id, e.sent_at, d.file_number
      from public.deal_emails e join public.deals d on d.id = e.deal_id
      where e.direction = 'in'
        and e.deal_id = any (files)
        and (pat is null or e.deal_id = any (hit_files)
             or e.from_name ilike pat or e.from_email ilike pat or e.subject ilike pat)
        and (not only_unread or (
              not exists (select 1 from public.deal_email_message_reads r where r.profile_id = me and r.email_id = e.id)
              and not exists (select 1 from public.deal_email_reads c where c.profile_id = me and c.deal_id = e.deal_id and e.sent_at <= c.read_at)))
      order by d.file_number asc nulls last, e.sent_at desc, e.id desc
      limit n offset skip) s;
  elsif srt = 'oldest' then
    select array_agg(s.id order by s.sent_at asc, s.id asc) into ids from (
      select e.id, e.sent_at from public.deal_emails e
      where e.direction = 'in'
        and e.deal_id = any (files)
        and (pat is null or e.deal_id = any (hit_files)
             or e.from_name ilike pat or e.from_email ilike pat or e.subject ilike pat)
        and (not only_unread or (
              not exists (select 1 from public.deal_email_message_reads r where r.profile_id = me and r.email_id = e.id)
              and not exists (select 1 from public.deal_email_reads c where c.profile_id = me and c.deal_id = e.deal_id and e.sent_at <= c.read_at)))
      order by e.sent_at asc, e.id asc
      limit n offset skip) s;
  else
    select array_agg(s.id order by s.sent_at desc, s.id desc) into ids from (
      select e.id, e.sent_at from public.deal_emails e
      where e.direction = 'in'
        and e.deal_id = any (files)
        and (pat is null or e.deal_id = any (hit_files)
             or e.from_name ilike pat or e.from_email ilike pat or e.subject ilike pat)
        and (not only_unread or (
              not exists (select 1 from public.deal_email_message_reads r where r.profile_id = me and r.email_id = e.id)
              and not exists (select 1 from public.deal_email_reads c where c.profile_id = me and c.deal_id = e.deal_id and e.sent_at <= c.read_at)))
      order by e.sent_at desc, e.id desc
      limit n offset skip) s;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id, 'deal_id', e.deal_id, 'sent_at', e.sent_at, 'from_email', e.from_email, 'from_name', e.from_name,
           'subject', e.subject, 'snippet', left(e.snippet, 200), 'mailbox_email', e.mailbox_email,
           'file_number', d.file_number, 'street', d.street, 'city', d.city, 'state', d.state, 'zip', d.zip, 'file_status', d.status,
           'unread', not exists (select 1 from public.deal_email_message_reads r where r.profile_id = me and r.email_id = e.id)
                     and not exists (select 1 from public.deal_email_reads c where c.profile_id = me and c.deal_id = e.deal_id and e.sent_at <= c.read_at))
         order by picked.ord), '[]'::jsonb)
    into out_rows
    from unnest(coalesce(ids, '{}'::uuid[])) with ordinality picked(id, ord)
    join public.deal_emails e on e.id = picked.id
    join public.deals d on d.id = e.deal_id;

  return jsonb_build_object('rows', out_rows, 'processors', out_procs);
end
$function$;
revoke all on function public.mail_boss_search(integer, integer, text, boolean, text, uuid, boolean, text, boolean) from public, anon;
grant execute on function public.mail_boss_search(integer, integer, text, boolean, text, uuid, boolean, text, boolean) to authenticated, service_role;

commit;
