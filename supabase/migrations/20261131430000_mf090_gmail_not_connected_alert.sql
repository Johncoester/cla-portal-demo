-- GMAIL-ONLY-A (John Coester, chat 9:32 AM ET Nov 29 2026, t2137u): there is no fallback sender. Every portal email goes out
-- from the staff member's own connected Gmail. When the outbox sender marks an email failed because that Gmail is not
-- connected (or needs to be connected again), the staff member gets ONE bell alert per failure burst and a banner:
-- "Your emails aren't sending. Connect your Gmail (Profile Setting > Gmail > Connect)." Connecting clears both.
-- Rule 27: new SECURITY DEFINER functions and triggers; reviewed by the CRM Bot before merge.
-- Apply once on TEST. A second run is refused (create function / create trigger without "or replace").

-- the outbox-send reasons for "the sender's Gmail is not usable" (supabase/functions/_shared/outbox-core.mjs REASONS.notConnected / .reconnect)
create function private.outbox_gmail_not_connected(p_reason text) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select coalesce(p_reason, '') like 'Not sent: %Gmail is not connected to the portal%'
      or coalesce(p_reason, '') like 'Not sent: %Gmail needs to be connected again%' $$;
revoke all on function private.outbox_gmail_not_connected(text) from public, anon, authenticated;

-- the staff member who sends a file's email: the file's processor (same rule outbox-send uses)
create function private.trg_outbox_gmail_alert() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_proc uuid;
begin
  if not private.outbox_gmail_not_connected(new.status_reason) or new.deal_id is null then return null; end if;
  select d.processor_id into v_proc from public.deals d where d.id = new.deal_id;
  if v_proc is null then return null; end if;
  if exists (select 1 from public.mail_accounts a where a.profile_id = v_proc and a.status = 'connected') then return null; end if;
  perform pg_advisory_xact_lock(hashtext('gmail_not_connected:' || v_proc::text));
  -- one alert per burst: none while an earlier alert is unread, or was made in the last 12 hours
  if exists (select 1 from public.notifications n where n.profile_id = v_proc and n.kind = 'gmail_not_connected'
              and (n.read_at is null or n.created_at > now() - interval '12 hours')) then return null; end if;
  insert into public.notifications (profile_id, kind, deal_id, title, link)
  values (v_proc, 'gmail_not_connected', null, 'Your emails aren''t sending. Connect your Gmail (Profile Setting > Gmail > Connect).', '#/profile');
  return null;
end $$;
revoke all on function private.trg_outbox_gmail_alert() from public, anon, authenticated;
create trigger outbox_gmail_alert after update of status on public.outbox
  for each row when (new.status = 'failed' and old.status is distinct from 'failed')
  execute function private.trg_outbox_gmail_alert();

-- connecting (or reconnecting) Gmail clears the unread alert, so the bell and the banner both go away
create function private.trg_mail_account_connected() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  update public.notifications set read_at = now()
   where profile_id = new.profile_id and kind = 'gmail_not_connected' and read_at is null;
  return null;
end $$;
revoke all on function private.trg_mail_account_connected() from public, anon, authenticated;
create trigger mail_account_connected_clear_alert after insert or update of status on public.mail_accounts
  for each row when (new.status = 'connected') execute function private.trg_mail_account_connected();

-- the banner: is the signed-in staff member's Gmail not usable while emails on their files failed for that reason (last 7 days)?
create index if not exists outbox_failed_recent on public.outbox (deal_id, created_at desc) where status = 'failed';
create index if not exists deals_processor_id on public.deals (processor_id);
create function public.gmail_send_problem() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_me uuid := auth.uid(); v_conn boolean; v_n int; v_last timestamptz;
begin
  if v_me is null then return jsonb_build_object('notSending', false, 'failed', 0); end if;
  select exists (select 1 from public.mail_accounts a where a.profile_id = v_me and a.status = 'connected') into v_conn;
  if v_conn then return jsonb_build_object('notSending', false, 'failed', 0); end if;
  select count(*), max(o.processed_at) into v_n, v_last
    from public.deals d join public.outbox o on o.deal_id = d.id
   where d.processor_id = v_me and o.status = 'failed' and o.created_at >= now() - interval '7 days'
     and private.outbox_gmail_not_connected(o.status_reason);
  return jsonb_build_object('notSending', v_n > 0, 'failed', v_n, 'lastFailedAt', v_last);
end $$;
revoke all on function public.gmail_send_problem() from public, anon;
grant execute on function public.gmail_send_problem() to authenticated;
