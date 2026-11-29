-- GMAIL-ONLY-E (John Coester, chat 9:32 AM ET Nov 29 2026, t2137u; Connect checklist #2, row 1.4): when someone who already has a
-- portal login (an agent, agent TC, buyer, seller or other outside party, or a TC) is added to another order, queue ONE email
-- "You've been added to order {file number}" with the link to the file. It goes through the outbox like every other file email,
-- sent from the Gmail of the staff member who added them, so the Gmail-not-connected alert (A), the retry after connecting (B),
-- Admin > Gmail Status (C) and the "Not sent" display (D) all apply to it.
-- * Never twice for the same person and file: a unique index on (deal_id, to_profile_id) for these rows (removing and re-adding
--   someone does not send again).
-- * Not for someone new who is getting a portal invite: no login yet (contact has no active profile) or a pending invite.
-- * Not for staff placed on the file (Processor, Sales and so on), TC-only contacts, or the person who added themselves.
-- * Sender: the signed-in staff member (auth.uid(), a Gmail role, active). Someone else adding (an agent, a system job): the
--   file's processor, the existing rule (only when a staff member did not add them, so in practice rare).
-- * The add itself never fails because of this email (exception-safe trigger).
-- * System and bulk adds send nothing: pg_trigger_depth() > 1 (placed by another trigger), no signed-in user, or
--   current_setting('cla.bulk_add', true) = 'on' (set it in any future job that adds people in bulk). Closed and Cancelled files: none.
-- * TEST guard at queue time: while private.outbox_send_settings.retry_safe_only is on, a recipient that is not a test inbox
--   (test_address_regex AND the built-in clatestportal+ pattern, as B) is held with a plain reason (send_blocked).
-- Rows carry template_key 'added_to_order' and sender_profile_id = the adder. private.outbox_sender_of() is the one rule for
-- "who sends this row"; the A, B and C functions are re-created here to use it (same logic otherwise), and outbox-send's fileFor
-- uses the same rule (supabase/functions/outbox-send/index.ts). Every other email still goes from the file's processor.
-- Rule 27: new SECURITY DEFINER functions and a trigger, re-created A/B/C functions, two indexes. CRM Bot review before merge.
-- Apply once on TEST after 20261131450000. A second run is refused. Undo: supabase/rollbacks/20261131460000_mf094_added_to_order_email.sql
begin;
set local lock_timeout = '3s';

-- who sends an outbox row: the adder for "added to order" emails, else the file's processor
create function private.outbox_sender_of(p_template text, p_sender uuid, p_deal uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public as $$
  select case when p_template = 'added_to_order' and p_sender is not null then p_sender
              else (select d.processor_id from public.deals d where d.id = p_deal) end $$;
revoke all on function private.outbox_sender_of(text, uuid, uuid) from public, anon, authenticated;

create unique index outbox_added_to_order_once on public.outbox (deal_id, to_profile_id) where template_key = 'added_to_order';
create index outbox_added_to_order_failed on public.outbox (sender_profile_id, created_at desc) where status = 'failed' and template_key = 'added_to_order';

create function private.trg_participant_added_email() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_uid uuid := auth.uid(); c public.contacts; p public.profiles; me public.profiles; d public.deals; v_sender uuid; v_link text; v_name text;
        st private.outbox_send_settings; v_to text; v_block text := '';
begin
  begin
    -- system and bulk adds send nothing: a person placed by another trigger (for example agent_tc_place_on_link ->
    -- place_agent_tcs putting a newly linked TC on every file of the agent), no signed-in user, or a job that sets cla.bulk_add
    if pg_trigger_depth() > 1 or v_uid is null or coalesce(current_setting('cla.bulk_add', true), '') = 'on' then return null; end if;
    if coalesce(new.tc_only, false) then return null; end if;
    select * into c from public.contacts where id = new.contact_id;
    if c.profile_id is null then return null; end if;                                   -- no login: the portal invite covers them
    select * into p from public.profiles where id = c.profile_id;
    if p.id is null or p.status is distinct from 'active' or p.removed_at is not null or coalesce(btrim(p.email), '') = '' then return null; end if;
    if p.role not in ('Outside user', 'Transaction Coordinator') then return null; end if;  -- staff placed on a file get no email
    if p.id = v_uid then return null; end if;
    -- a pending invite (index agent_invites_one_pending on lower(email)), by email or by this contact
    if exists (select 1 from public.agent_invites i where i.status = 'pending' and lower(i.email) = lower(btrim(p.email)) and i.expires_at > now())
       or exists (select 1 from public.agent_invites i where i.status = 'pending' and i.contact_id = c.id and i.expires_at > now()) then return null; end if;
    -- already on this file in another role: not newly added
    if exists (select 1 from public.deal_participants x join public.contacts xc on xc.id = x.contact_id
                where x.deal_id = new.deal_id and x.id <> new.id and xc.profile_id = p.id) then return null; end if;
    select * into d from public.deals where id = new.deal_id;
    if d.id is null or d.status in ('Closed', 'Cancelled') then return null; end if;   -- no email for a closed or cancelled file
    v_to := lower(btrim(p.email));
    -- TEST guard (same rule as B's retry): while retry_safe_only is on, an address that is not a test inbox (the stored
    -- test_address_regex AND the built-in clatestportal+ pattern) is held at queue time and never sent
    select * into st from private.outbox_send_settings where id;
    if found and st.retry_safe_only and not (v_to ~ st.test_address_regex and v_to ~ '^clatestportal\+[a-z0-9._-]+@gmail\.com$') then
      v_block := left('Test portal: this "added to order" email was not sent because ' || v_to || ' is not a test inbox (clatestportal+). On the test portal only test inboxes get these emails.', 400);
    end if;
    select * into me from public.profiles where id = v_uid;
    if me.id is not null and me.status = 'active' and me.removed_at is null and me.role = any (private.gmail_roles()) then v_sender := me.id; end if;
    v_name := coalesce(nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), lower(btrim(p.email)));
    v_link := 'https://testportal.clatitle.com/#/deals/' || d.id;
    insert into public.outbox (kind, to_profile_id, to_email, to_name, subject, body, deal_id, created_by, sender_type, template_key, sender_profile_id, from_email, from_name, send_blocked)
    values ('added_to_order', p.id, v_to, v_name,
            'You''ve been added to order ' || coalesce(nullif(d.file_number, ''), 'a new order'),
            'Hello ' || coalesce(nullif(btrim(p.first_name), ''), v_name) || E',\n\nYou''ve been added to order '
              || coalesce(nullif(d.file_number, ''), '') || ' as ' || new.role || E' on the CLA Title portal.\n\nOpen the order: ' || v_link
              || E'\n\nSign in with your existing portal login.' || case when me.id is not null and v_sender is not null
                 then E'\n\n' || btrim(concat_ws(' ', me.first_name, me.last_name)) || E'\nCLA Title & Escrow' else '' end,
            d.id, v_uid, case when v_sender is not null then 'other' else 'processor' end, 'added_to_order', v_sender,
            case when v_sender is not null then lower(btrim(me.email)) end,
            case when v_sender is not null then btrim(concat_ws(' ', me.first_name, me.last_name)) end, v_block)
    on conflict (deal_id, to_profile_id) where template_key = 'added_to_order' do nothing;
  exception when others then
    -- the email is extra: it must never stop someone being added to the file
    raise warning 'added_to_order email skipped for participant %: %', new.id, sqlerrm;
  end;
  return null;
end $$;
revoke all on function private.trg_participant_added_email() from public, anon, authenticated;
create trigger participants_added_email after insert on public.deal_participants
  for each row execute function private.trg_participant_added_email();

-- A: the alert goes to the row's sender (was: the file's processor)
create or replace function private.trg_outbox_gmail_alert() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_proc uuid;
begin
  begin
    if not private.outbox_gmail_not_connected(new.status_reason) or new.deal_id is null then return null; end if;
    v_proc := private.outbox_sender_of(new.template_key, new.sender_profile_id, new.deal_id);
    if v_proc is null then return null; end if;
    if exists (select 1 from public.mail_accounts a where a.profile_id = v_proc and a.status = 'connected'
                and a.connected_at > now() - interval '15 minutes') then return null; end if;
    perform pg_advisory_xact_lock(hashtext('gmail_not_connected:' || v_proc::text));
    if exists (select 1 from public.notifications n where n.profile_id = v_proc and n.kind = 'gmail_not_connected'
                and (n.read_at is null or n.created_at > now() - interval '12 hours')) then return null; end if;
    insert into public.notifications (profile_id, kind, deal_id, title, link)
    values (v_proc, 'gmail_not_connected', null, 'Your emails aren''t sending. Connect your Gmail (Profile Setting > Gmail > Connect).', '#/profile');
  exception when others then
    raise warning 'gmail_not_connected alert skipped for outbox %: %', new.id, sqlerrm;
  end;
  return null;
end $$;

-- A: the banner counts the signed-in person's failures: files they process (not "added to order" rows) plus "added to order" rows they sent
create or replace function public.gmail_send_problem() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v_me uuid := auth.uid(); v_since timestamptz; v_n int; v_last timestamptz;
begin
  if v_me is null then return jsonb_build_object('notSending', false, 'failed', 0); end if;
  select a.connected_at + interval '15 minutes' into v_since from public.mail_accounts a where a.profile_id = v_me and a.status = 'connected';
  select count(*), max(f.processed_at) into v_n, v_last from (
    select o.processed_at, o.status_reason from public.deals d join public.outbox o on o.deal_id = d.id
     where d.processor_id = v_me and o.status = 'failed' and o.created_at >= now() - interval '7 days'
       and (o.template_key is distinct from 'added_to_order' or o.sender_profile_id is null)
    union all
    select o.processed_at, o.status_reason from public.outbox o
     where o.template_key = 'added_to_order' and o.sender_profile_id = v_me and o.status = 'failed' and o.created_at >= now() - interval '7 days'
  ) f where (v_since is null or f.processed_at > v_since) and private.outbox_gmail_not_connected(f.status_reason);
  return jsonb_build_object('notSending', v_n > 0, 'failed', v_n, 'lastFailedAt', v_last);
end $$;

-- B: retry the connecting person's failures: files they process (not "added to order" rows) plus "added to order" rows they sent
create or replace function private.outbox_retry_after_connect(p_profile uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public as $$
declare s private.outbox_send_settings; r public.outbox; v_bad text; n int := 0;
begin
  select * into s from private.outbox_send_settings where id;
  if not found or p_profile is null then return 0; end if;
  for r in select o.* from public.outbox o
            where o.id in (select o2.id from public.outbox o2 join public.deals d on d.id = o2.deal_id
                            where d.processor_id = p_profile and o2.status = 'failed' and o2.created_at >= now() - interval '7 days'
                              and (o2.template_key is distinct from 'added_to_order' or o2.sender_profile_id is null)
                           union all
                           select o3.id from public.outbox o3
                            where o3.template_key = 'added_to_order' and o3.sender_profile_id = p_profile and o3.status = 'failed'
                              and o3.created_at >= now() - interval '7 days')
              and o.status = 'failed' and o.gmail_retry_at is null and o.sent_at is null and coalesce(o.provider_message_id, '') = ''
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

-- B: a failure just after a connect is retried for the row's sender
create or replace function private.trg_outbox_failed_after_connect() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_proc uuid;
begin
  begin
    if new.gmail_retry_at is not null or not private.outbox_gmail_not_connected(new.status_reason) or new.deal_id is null then return null; end if;
    v_proc := private.outbox_sender_of(new.template_key, new.sender_profile_id, new.deal_id);
    if v_proc is null or not exists (select 1 from public.mail_accounts a where a.profile_id = v_proc and a.status = 'connected'
                                      and a.connected_at > now() - interval '15 minutes') then return null; end if;
    perform private.outbox_retry_after_connect(v_proc);
  exception when others then
    raise warning 'gmail retry for outbox % skipped: %', new.id, sqlerrm;
  end;
  return null;
end $$;

-- C: failed_7d counts the same rows as the banner
create or replace function public.admin_gmail_status()
returns table (profile_id uuid, first_name text, last_name text, email text, role text, gmail text, gmail_email text, connected_at timestamptz, failed_7d integer)
language plpgsql stable security definer set search_path = pg_catalog, public as $$
begin
  if not private.is_admin() then raise exception 'Only Admins and Super admins can see Gmail status.' using errcode = '42501'; end if;
  return query
  select p.id, coalesce(p.first_name, ''), coalesce(p.last_name, ''), coalesce(p.email, ''), p.role,
         case when a.profile_id is null then 'not_connected' when a.status = 'connected' then 'connected' else 'needs_reconnect' end,
         coalesce(a.email, ''), a.connected_at, (coalesce(f.n, 0) + coalesce(g.n, 0))::int
    from public.profiles p
    left join public.mail_accounts a on a.profile_id = p.id
    left join lateral (select count(*) n from public.deals d join public.outbox o on o.deal_id = d.id
                        where d.processor_id = p.id and o.status = 'failed' and o.created_at >= now() - interval '7 days'
                          and (o.template_key is distinct from 'added_to_order' or o.sender_profile_id is null)
                          and private.outbox_gmail_not_connected(o.status_reason)) f on true
    left join lateral (select count(*) n from public.outbox o
                        where o.template_key = 'added_to_order' and o.sender_profile_id = p.id and o.status = 'failed'
                          and o.created_at >= now() - interval '7 days' and private.outbox_gmail_not_connected(o.status_reason)) g on true
   where p.status = 'active' and p.role = any (private.gmail_roles())
   order by (a.status is distinct from 'connected') desc, lower(coalesce(p.last_name, '')), lower(coalesce(p.first_name, ''));
end $$;

commit;
