-- GMAIL-ONLY-B (John Coester, chat 9:32 AM ET Nov 29 2026, t2137u): once a staff member connects (or reconnects) their Gmail,
-- the portal emails on their files that failed in the last 7 days because that Gmail was not connected go out again, once each.
-- Send once: outbox.gmail_retry_at marks a row that was put back in the queue; a row with that mark, a sent time or a Google
-- message id is never put back again, so a second connect (or a second run of this code) never sends an email twice.
-- TEST guard: while private.outbox_send_settings.retry_safe_only is on (the default), a retried email goes out only when every
-- address (to, cc, bcc) is a test inbox: the existing Test mode pattern private.outbox_send_settings.test_address_regex (clatestportal+)
-- AND the built-in clatestportal+ pattern. Anything else, including real staff @clatitle.com mailboxes, is held (send_blocked, so
-- outbox_claim_batch marks it blocked with the reason) and never sent. Non-retry sends keep their current live-mode behavior.
-- Rule 27: new SECURITY DEFINER functions and triggers, a new outbox column and settings columns. CRM Bot review before merge.
-- Apply once on TEST after 20261131430000. A second run is refused. Undo: supabase/rollbacks/20261131440000_mf091_gmail_retry_after_connect.sql
begin;
set local lock_timeout = '3s';

alter table public.outbox add column gmail_retry_at timestamptz;
comment on column public.outbox.gmail_retry_at is 'GMAIL-ONLY-B: when this email was put back in the queue after its sender connected Gmail. Set once; never retried again.';
alter table private.outbox_send_settings add column retry_safe_only boolean not null default true;

-- the addresses on a row that a retry may not send to (null when every address is a test inbox). Same rule as outbox-core.mjs
-- testModeProblem: the stored Test mode pattern AND the built-in clatestportal+ one, so widening the setting can not widen the retry.
create function private.outbox_retry_unsafe(r public.outbox) returns text
language sql stable security definer set search_path = pg_catalog, public as $$
  select string_agg(a, ', ')
    from unnest(array[r.to_email] || coalesce(r.cc_emails, '{}') || coalesce(r.bcc_emails, '{}')) a, private.outbox_send_settings s
   where s.id and not (lower(btrim(a)) ~ s.test_address_regex and lower(btrim(a)) ~ '^clatestportal\+[a-z0-9._-]+@gmail\.com$') $$;
revoke all on function private.outbox_retry_unsafe(public.outbox) from public, anon, authenticated;

-- put one processor's Gmail-not-connected failures from the last 7 days back in the queue, once each. Returns how many.
create function private.outbox_retry_after_connect(p_profile uuid) returns integer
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
revoke all on function private.outbox_retry_after_connect(uuid) from public, anon, authenticated;

-- connecting Gmail queues the failures again. Exception-safe: a problem here never rolls back the Gmail connect.
create function private.trg_mail_account_connected_retry() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  begin
    perform private.outbox_retry_after_connect(new.profile_id);
  exception when others then
    raise warning 'gmail retry after connect skipped for %: %', new.profile_id, sqlerrm;
  end;
  return null;
end $$;
revoke all on function private.trg_mail_account_connected_retry() from public, anon, authenticated;
create trigger mail_account_connected_retry after insert or update of status on public.mail_accounts
  for each row when (new.status = 'connected') execute function private.trg_mail_account_connected_retry();

-- an email from a send run that started just before the connect fails with "not connected" right after it: queue it once too.
-- Exception-safe: a problem here never stops the outbox row from being marked failed.
create function private.trg_outbox_failed_after_connect() returns trigger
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
revoke all on function private.trg_outbox_failed_after_connect() from public, anon, authenticated;
create trigger outbox_failed_after_connect after update of status on public.outbox
  for each row when (new.status = 'failed' and old.status is distinct from 'failed' and new.gmail_retry_at is null)
  execute function private.trg_outbox_failed_after_connect();

commit;
