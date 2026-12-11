-- MF-113 (Matt Landsberg, confirmed Dec 9 2026 5:39 PM ET, Gmail 1a25cf69c1565146; repeat of his Dec 2 item #2; tracker row 620):
-- "Ok, I don't see it on newly opened files. Add it." File > Contacts needs "Resend portal invite" on every buyer, seller, agent and
-- agent TC row, even when an invite was already sent.
-- Why it was missing: "Invite to portal" / "Resend portal invite" (MF-081, PR 474) only shows for a person with NO portal login, because
-- create_portal_invite refuses anyone who already has one. On a newly opened file most agents (and repeat clients) already have a login,
-- so their rows had no button at all.
-- What this adds: public.resend_portal_access(p_deal, p_contact, p_role). For a person on the file who already has an active portal login
-- it queues ONE email in public.outbox: "Your CLA Title portal link for order <file number>", with the file's link and how to sign in.
--   who may   CLA staff who may invite (private.can_invite_agents: Processor, Preprocessor, Sales Person, Sales Team, Admin) on a file
--             they can open (private.can_access_deal). Anyone else is refused.
--   who gets  only a Client-Buyer, Client-Seller, Buyer Agent, Listing Agent, Buyer Agent TC or Listing Agent TC on THAT file whose contact
--             has an active login with an email. Staff, removed people and people with no login are refused in plain words.
--   sender    the portal mailbox testportal@clatitle.com (rule 8) when its Gmail is connected (private.esign_portal_mailbox); otherwise the
--             file processor's Gmail, and the row says so (sender_fallback_reason), the same as the e-sign emails.
--   twice     a second press within 60 seconds for the same person and file is refused ("was just sent"), so a double click sends once.
--   TEST      like the e-sign emails and the account invites (both go from testportal@clatitle.com), this invite is NOT held by
--             private.outbox_send_settings.retry_safe_only. That guard is why Matt's logins never saw the "added to order" email on TEST
--             (held: "... is not a test inbox"). Recipients are only people on the file with an active portal login.
--   once      an "added to order" email (MF-094) for the same person and file that has not gone out yet is marked skipped, so they
--             get one email, not two.
--   never     the email has no password, code, document or wire details. Closed and Cancelled files are refused.
-- Changed: private.outbox_sender_of also honours sender_profile_id for template 'portal_access' (outbox-send's senderIdFor matches,
-- supabase/functions/_shared/outbox-core.mjs; redeploy outbox-send on TEST after merge).
-- Rule 27: new SECURITY DEFINER function, a re-created sender rule and one index. Review before merge. TEST only. Never production.
-- Apply once on TEST. A second run is refused. Undo: supabase/rollbacks/20261211070000_mf113_portal_access_resend.sql
begin;
set local lock_timeout = '3s';

do $chk$ begin
  if to_regprocedure('private.can_invite_agents()') is null or to_regprocedure('private.can_access_deal(uuid)') is null
     or to_regprocedure('private.esign_portal_mailbox()') is null or to_regprocedure('private.esign_mail_text(text)') is null
     or to_regprocedure('private.outbox_sender_of(text,uuid,uuid)') is null or to_regclass('public.outbox') is null then
    raise exception 'drift: apply the invite, outbox and e-sign files first'; end if;
  if to_regprocedure('public.resend_portal_access(uuid,uuid,text)') is not null then
    raise exception 'already applied: 20261211070000_mf113_portal_access_resend.sql'; end if;
end $chk$;

-- who sends an outbox row: the adder ('added_to_order') or the portal mailbox (e-sign, portal access) when the row names one, else the processor
create or replace function private.outbox_sender_of(p_template text, p_sender uuid, p_deal uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public as $$
  select case when p_template in ('added_to_order', 'esign_request', 'esign_completed', 'portal_access') and p_sender is not null then p_sender
              else (select d.processor_id from public.deals d where d.id = p_deal) end $$;
revoke all on function private.outbox_sender_of(text, uuid, uuid) from public, anon, authenticated;

create index if not exists outbox_portal_access_recent on public.outbox (deal_id, to_profile_id, created_at desc) where template_key = 'portal_access';

create function private.portal_role_label(p_role text) returns text language sql immutable set search_path = pg_catalog as $$
  select case p_role when 'Client-Buyer' then 'Buyer' when 'Client-Seller' then 'Seller' when 'Buyer Agent' then 'Buyer''s agent'
    when 'Listing Agent' then 'Listing agent' when 'Buyer Agent TC' then 'Buyer''s agent transaction coordinator'
    when 'Listing Agent TC' then 'Listing agent transaction coordinator' else coalesce(p_role, '') end $$;
revoke all on function private.portal_role_label(text) from public, anon, authenticated;

create function private.rpc_resend_portal_access(p_deal uuid, p_contact uuid, p_role text default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, extensions as $fn$
declare v_uid uuid := private.effective_uid(); c public.contacts; pr public.profiles; d public.deals; r text; boxer uuid; v_to text; v_block text := '';
        v_id uuid; fno text; prop text; nm text; v_link text;
begin
  if not private.can_invite_agents() then
    raise exception 'Only CLA staff (Processor, Preprocessor, Sales Person, Sales Team, Admin) can send portal invites.' using errcode = '42501'; end if;
  if p_deal is null or not private.can_access_deal(p_deal) then raise exception 'Order not found.' using errcode = '42501'; end if;
  select * into c from public.contacts x where x.id = p_contact;
  if not found then raise exception 'Contact not found.' using errcode = 'P0001'; end if;
  select dp.role into r from public.deal_participants dp where dp.deal_id = p_deal and dp.contact_id = p_contact
     and dp.role in ('Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent', 'Buyer Agent TC', 'Listing Agent TC')
     and (p_role is null or dp.role = p_role)
   order by case when dp.role in ('Buyer Agent', 'Listing Agent') then 0 else 1 end limit 1;
  if r is null then raise exception 'Only a buyer, seller, buyer agent or listing agent on this file, or an agent''s transaction coordinator, can get a portal invite.' using errcode = 'P0001'; end if;
  select * into pr from public.profiles p where p.id = c.profile_id;
  if pr.id is null or pr.status is distinct from 'active' then
    raise exception 'This person has no portal login yet. Use Invite to portal.' using errcode = 'P0001'; end if;
  v_to := lower(btrim(coalesce(pr.email, '')));
  if v_to !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'This person''s portal login has no email address, so nothing was sent.' using errcode = 'P0001'; end if;
  select * into d from public.deals x where x.id = p_deal;
  if d.status in ('Closed', 'Cancelled') then raise exception 'This order is % so no portal invite was sent.', lower(d.status) using errcode = 'P0001'; end if;
  if exists (select 1 from public.outbox o where o.template_key = 'portal_access' and o.deal_id = p_deal and o.to_profile_id = pr.id
              and o.created_at > now() - interval '60 seconds') then
    raise exception 'A portal invite was just sent to this person. Wait a minute before sending another.' using errcode = 'P0001'; end if;
  fno := nullif(left(private.esign_mail_text(d.file_number), 60), '');
  prop := nullif(left(private.esign_mail_text(concat_ws(', ', nullif(btrim(d.street), ''), nullif(btrim(d.city), ''), nullif(btrim(concat_ws(' ', nullif(btrim(d.state), ''), nullif(btrim(d.zip), ''))), ''))), 200), '');
  nm := coalesce(nullif(left(private.esign_mail_text(pr.first_name), 60), ''), 'there');
  v_link := 'https://testportal.clatitle.com/#/deals/' || d.id;
  boxer := private.esign_portal_mailbox();
  insert into public.outbox (to_profile_id, to_email, to_name, subject, body, deal_id, created_by, kind, template_key,
                             sender_type, sender_profile_id, from_email, from_name, sender_fallback, sender_fallback_reason, send_blocked)
  values (pr.id, v_to, btrim(concat_ws(' ', pr.first_name, pr.last_name)),
          'Your CLA Title portal link for ' || coalesce(fno, prop, 'your order'),
          'Hello ' || nm || E',\n\n'
            || 'You are on this order on the CLA Title portal as ' || private.portal_role_label(r) || E':\n\n'
            || 'File number: ' || coalesce(fno, '-') || E'\n'
            || 'Property: ' || coalesce(prop, '-') || E'\n\n'
            || E'Open the order here:\n' || v_link || E'\n\n'
            || 'Sign in with your email (' || v_to || E') and your portal password. If you forgot it, press "Forgot password?" on the sign-in page.\n\n'
            || E'For your security this email has no password, code or wire instructions. If you were not expecting it, call C.L.A. Title & Escrow at a phone number you already know.\n\n'
            || 'C.L.A. Title & Escrow',
          p_deal, v_uid, 'portal_access', 'portal_access',
          case when boxer is not null then 'other' else 'processor' end, boxer,
          case when boxer is not null then 'testportal@clatitle.com' end,
          case when boxer is not null then 'CLA Title Portal' end,
          boxer is null,
          case when boxer is null then 'The portal mailbox (testportal@clatitle.com) is not connected, so this goes from the file processor''s Gmail.' end,
          v_block)
  returning id into v_id;
  -- one email per person: an "added to order" email for the same person and file that has not gone out yet is replaced by this one
  update public.outbox o set status = 'skipped', status_reason = 'Not sent: replaced by the portal invite from testportal@clatitle.com.', processed_at = now()
   where o.template_key = 'added_to_order' and o.deal_id = p_deal and o.to_profile_id = pr.id and o.status in ('queued', 'blocked');
  if to_regprocedure('private.log_activity(uuid,text,text,uuid,text)') is not null then
    perform private.log_activity(p_deal, 'portal.access_resent', 'outbox', v_id,
      left(btrim(concat_ws(' ', c.first_name, c.last_name)) || ' (' || r || ') was emailed a portal invite (already has a login)', 300));
  end if;
  return jsonb_build_object('queued', v_block = '', 'outboxId', v_id, 'to', v_to, 'from', case when boxer is not null then 'testportal@clatitle.com' else '' end,
                            'blocked', v_block, 'role', r);
end $fn$;
revoke all on function private.rpc_resend_portal_access(uuid, uuid, text) from public, anon;
grant execute on function private.rpc_resend_portal_access(uuid, uuid, text) to authenticated;

create function public.resend_portal_access(p_deal uuid, p_contact uuid, p_role text default null) returns jsonb
language plpgsql set search_path = pg_catalog, public as $fn$
begin return private.rpc_resend_portal_access(p_deal, p_contact, p_role); end $fn$;
revoke all on function public.resend_portal_access(uuid, uuid, text) from public, anon;
grant execute on function public.resend_portal_access(uuid, uuid, text) to authenticated;

commit;
