-- Undo 20261131460000_mf094_added_to_order_email.sql (GMAIL-ONLY-E). Restores the A, B and C functions exactly as
-- 20261131430000 / 20261131440000 / 20261131450000 made them (every email from the file's processor), then drops the trigger,
-- the helper and the two indexes. Queued or sent 'added_to_order' outbox rows are kept (history); outbox-send then sends any
-- still queued from the file's processor. Roll the outbox-send function back to the previous commit at the same time.
begin;
set local lock_timeout = '3s';

create or replace function private.trg_outbox_gmail_alert() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_proc uuid;
begin
  begin
    if not private.outbox_gmail_not_connected(new.status_reason) or new.deal_id is null then return null; end if;
    select d.processor_id into v_proc from public.deals d where d.id = new.deal_id;
    if v_proc is null then return null; end if;
    -- connected in the last 15 minutes: this failure is from a send run that started before the (re)connect. A Gmail marked
    -- connected longer ago whose token is gone or stale still alerts: the failure itself is the proof.
    if exists (select 1 from public.mail_accounts a where a.profile_id = v_proc and a.status = 'connected'
                and a.connected_at > now() - interval '15 minutes') then return null; end if;
    perform pg_advisory_xact_lock(hashtext('gmail_not_connected:' || v_proc::text));
    -- one alert per burst: none while an earlier alert is unread, or was made in the last 12 hours
    if exists (select 1 from public.notifications n where n.profile_id = v_proc and n.kind = 'gmail_not_connected'
                and (n.read_at is null or n.created_at > now() - interval '12 hours')) then return null; end if;
    insert into public.notifications (profile_id, kind, deal_id, title, link)
    values (v_proc, 'gmail_not_connected', null, 'Your emails aren''t sending. Connect your Gmail (Profile Setting > Gmail > Connect).', '#/profile');
  exception when others then
    -- the alert is extra: it must never stop the outbox row from being marked failed
    raise warning 'gmail_not_connected alert skipped for outbox %: %', new.id, sqlerrm;
  end;
  return null;
end $$;

create or replace function public.gmail_send_problem() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_me uuid := auth.uid(); v_since timestamptz; v_n int; v_last timestamptz;
begin
  if v_me is null then return jsonb_build_object('notSending', false, 'failed', 0); end if;
  -- connected: only failures more than 15 minutes after the latest connect count (a stale token); not connected: the last 7 days
  select a.connected_at + interval '15 minutes' into v_since from public.mail_accounts a where a.profile_id = v_me and a.status = 'connected';
  select count(*), max(o.processed_at) into v_n, v_last
    from public.deals d join public.outbox o on o.deal_id = d.id
   where d.processor_id = v_me and o.status = 'failed' and o.created_at >= now() - interval '7 days'
     and (v_since is null or o.processed_at > v_since)
     and private.outbox_gmail_not_connected(o.status_reason);
  return jsonb_build_object('notSending', v_n > 0, 'failed', v_n, 'lastFailedAt', v_last);
end $$;

create or replace function private.outbox_retry_after_connect(p_profile uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public as $$
declare s private.outbox_send_settings; r public.outbox; v_bad text; n int := 0;
begin
  select * into s from private.outbox_send_settings where id;
  if not found or p_profile is null then return 0; end if;
  for r in select o.* from public.outbox o join public.deals d on d.id = o.deal_id
            where d.processor_id = p_profile and o.status = 'failed' and o.created_at >= now() - interval '7 days'
              and o.gmail_retry_at is null and o.sent_at is null and coalesce(o.provider_message_id, '') = ''
              and private.outbox_gmail_not_connected(o.status_reason)
            order by o.created_at, o.id for update of o skip locked loop
    v_bad := case when s.retry_safe_only then private.outbox_retry_unsafe(r) end;
    update public.outbox set status = 'queued', claimed_at = null, next_attempt_at = null, processed_at = null, gmail_retry_at = now(),
           send_blocked = case when v_bad is null then send_blocked
                               else left('Test portal: this email was not sent again after Gmail was connected because ' || v_bad || ' is not a test inbox (clatestportal+). On the test portal only test inboxes get resent emails.', 400) end,
           status_reason = 'Queued again after Gmail was connected.'
     where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function private.trg_outbox_failed_after_connect() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_proc uuid;
begin
  begin
    if new.gmail_retry_at is not null or not private.outbox_gmail_not_connected(new.status_reason) or new.deal_id is null then return null; end if;
    select d.processor_id into v_proc from public.deals d where d.id = new.deal_id;
    if v_proc is null or not exists (select 1 from public.mail_accounts a where a.profile_id = v_proc and a.status = 'connected'
                                      and a.connected_at > now() - interval '15 minutes') then return null; end if;
    perform private.outbox_retry_after_connect(v_proc);
  exception when others then
    raise warning 'gmail retry for outbox % skipped: %', new.id, sqlerrm;
  end;
  return null;
end $$;

create or replace function public.admin_gmail_status()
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

drop trigger if exists participants_added_email on public.deal_participants;
drop function if exists private.trg_participant_added_email();
drop function if exists private.outbox_sender_of(text, uuid, uuid);
drop index if exists public.outbox_added_to_order_failed;
drop index if exists public.outbox_added_to_order_once;

commit;
