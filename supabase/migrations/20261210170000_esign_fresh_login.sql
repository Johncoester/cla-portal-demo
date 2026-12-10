-- ESIGN-SIMPLE: simpler signing for someone who just signed in (John Coester, Dec 10 2026 3:50-3:53 PM ET, chat: "The signing code and asking for type
-- your name. Seems a little redundant since you're already logged into the portal." ... "do it").
--
-- What changes:
--   1. A signer who signed in to the portal in the last 30 minutes no longer needs the emailed 6-digit code. An older sign-in still does,
--      exactly as before (Email me a code, 15 minutes, 5 tries).
--   2. How each person was identified is written to the signing record: signature_evidence.identity_method ('portal_login' or 'email_code')
--      and, for a portal sign-in, login_at (when that sign-in started). The audit trail gets one event either way (login_verified or
--      code_verified) and the certificate shows it.
--   3. rpc_esign_view tells the signing page whether the code step can be skipped (mine.freshLogin / loginAt / freshMinutes).
--   (The typed name coming already filled in, and one tap to adopt, are screen changes only: the typed name must still match the profile name.)
--
-- Rule 27 (sign-in): the 30-minute test is made by the database, never by the browser.
--   - private.esign_fresh_login(profile) reads the session_id claim of the JWT that PostgREST verified for this very request, finds that row in
--     auth.sessions and takes its created_at (the moment this sign-in began). It counts only when the session belongs to the same person who is
--     signing (auth.uid() = the signer), has not ended (not_after) and has not been signed out (the row is deleted then). No claim, no row, a
--     claim that is not a uuid, or another user's session: no fresh login, so the code is required (it fails closed).
--   - Nothing the signer's browser passes in is used for this decision: the function arguments carry no time, no flag and no "skip the code".
--     A person who sends a code anyway while their sign-in is fresh is not penalised; while their sign-in is old, the code is checked as before.
--   - A refreshed access token keeps the same session, so a refresh does not make an old sign-in look new. Signing out and in again does.
--   - "View as" still cannot sign (unchanged), and the fresh check also needs auth.uid() = the signer, so staff cannot borrow a signer's
--     freshness.
--   - What this gives up: someone sitting at a signer's unlocked computer within 30 minutes of the sign-in could sign without the email code.
--     The signer still has to open their own Sign task, accept the consent, and the record shows the sign-in time, IP address and device.
--     (After 30 minutes the code returns.)
-- Rollback: supabase/rollbacks/20261210170000_esign_fresh_login.sql (puts the three functions back; the two new columns stay so no record is lost).
begin;
set local lock_timeout = '3s';

alter table public.signature_evidence
  add column if not exists identity_method text,
  add column if not exists login_at timestamptz;
alter table public.signature_evidence drop constraint if exists signature_evidence_identity_check;
alter table public.signature_evidence add constraint signature_evidence_identity_check check (identity_method is null or identity_method in ('email_code', 'portal_login'));

-- when the signer's current portal sign-in began, if it began in the last 30 minutes and is theirs; otherwise null
create or replace function private.esign_fresh_login(p_profile uuid) returns timestamptz
language plpgsql stable security definer set search_path to pg_catalog, public as $fn$
declare claims jsonb; sid uuid; started timestamptz;
begin
  if p_profile is null or auth.uid() is distinct from p_profile then return null; end if;
  begin
    claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    sid := (claims ->> 'session_id')::uuid;
  exception when others then return null; end;
  if sid is null then return null; end if;
  select s.created_at into started from auth.sessions s
   where s.id = sid and s.user_id = p_profile and (s.not_after is null or s.not_after > now());
  if started is not null and started > now() - interval '30 minutes' then return started; end if;
  return null;
end $fn$;
revoke all on function private.esign_fresh_login(uuid) from public, anon, authenticated;

create or replace function private.rpc_esign_view(p_request uuid, p_task uuid) returns jsonb
language plpgsql stable security definer set search_path to pg_catalog, public as $fn$
declare me uuid := private.effective_uid(); q public.signature_requests; s public.signature_signers; e public.signature_evidence; staff boolean; out jsonb; dl public.deals; fresh_at timestamptz;
begin
  if p_request is null and p_task is not null then select signature_request_id into p_request from public.tasks where id = p_task; end if;
  select * into q from public.signature_requests where id = p_request;
  if not found or not private.can_access_deal(q.deal_id) then raise exception 'Signature request not found.' using errcode = 'P0001'; end if;
  staff := private.is_staffish();
  select * into s from public.signature_signers where request_id = q.id and profile_id = me;
  if not staff and s.profile_id is null then raise exception 'Signature request not found.' using errcode = 'P0001'; end if;
  select * into e from public.signature_evidence where request_id = q.id and profile_id = me;
  select * into dl from public.deals where id = q.deal_id;
  out := private.esign_json(q, me, staff) || jsonb_build_object(
    'property', btrim(concat_ws(', ', nullif(dl.street, ''), nullif(dl.city, ''), nullif(btrim(concat_ws(' ', dl.state, dl.zip)), ''))),
    'fileNumber', dl.file_number);
  if s.profile_id is not null then
    fresh_at := private.esign_fresh_login(me);
    out := out || jsonb_build_object('mine', jsonb_build_object(
      'status', s.status, 'signedAt', s.signed_at, 'typedName', s.typed_name, 'method', e.method,
      'consentAt', private.esign_consented(q.deal_id, me), 'codeSentAt', e.code_sent_at, 'codeExpiresAt', e.code_expires_at,
      'codeSends', coalesce(e.code_sends, 0), 'maskedEmail', private.esign_mask_email(e.signer_email),
      'freshLogin', fresh_at is not null, 'loginAt', fresh_at, 'freshMinutes', 30),
      'expectedName', private.person_name(me), 'canSign', s.status = 'requested' and q.status = 'requested');
  else
    out := out || jsonb_build_object('mine', null, 'expectedName', '', 'canSign', false);
  end if;
  return out;
end $fn$;

create or replace function private.rpc_esign_sign(p_request uuid, p_code text, p_typed_name text, p_method text, p_image text, p_adopt boolean, p_user_agent text) returns jsonb
language plpgsql security definer set search_path to pg_catalog, public, extensions as $fn$
declare me uuid := private.effective_uid(); q public.signature_requests; s public.signature_signers; e public.signature_evidence; full_name text; consent timestamptz; docname text; left_tries int; fresh_at timestamptz;
begin
  if private.is_viewing_as() then raise exception 'View as is read-only. Only the signer can sign.' using errcode = '42501'; end if;
  select * into q from public.signature_requests where id = p_request;
  if not found or not private.can_access_deal(q.deal_id) then raise exception 'Signature request not found.' using errcode = 'P0001'; end if;
  -- row locks: two tries sent at the same moment are checked one after the other, so the 5-try limit holds
  select * into s from public.signature_signers where request_id = q.id and profile_id = me for update;
  if not found then raise exception 'Only the person asked to sign can sign. An agent cannot sign for a client.' using errcode = '42501'; end if;
  select * into e from public.signature_evidence where request_id = q.id and profile_id = me for update;
  if q.status = 'cancelled' then raise exception 'This signature request was cancelled.' using errcode = 'P0001'; end if;
  if s.status = 'signed' then raise exception 'You already signed this document.' using errcode = 'P0001'; end if;
  if q.status <> 'requested' or s.status <> 'requested' then raise exception 'This document is no longer waiting for your signature.' using errcode = 'P0001'; end if;
  if not private.doc_visible_to(me, q.document_id) then raise exception 'You cannot see this document any more. Please call CLA Title.' using errcode = '42501'; end if;
  consent := private.esign_consented(q.deal_id, me);
  if consent is null then raise exception 'Please accept the Consent to Electronic Records and Signatures first.' using errcode = 'P0001'; end if;
  full_name := private.person_name(me);
  if lower(regexp_replace(btrim(coalesce(p_typed_name, '')), '\s+', ' ', 'g')) <> lower(full_name) then
    raise exception 'Type your full name exactly as shown: %.', full_name using errcode = 'P0001'; end if;
  if coalesce(p_method, '') not in ('typed', 'drawn') then raise exception 'Type or draw your signature.' using errcode = 'P0001'; end if;
  if coalesce(p_image, '') not like 'data:image/png;base64,%' or char_length(p_image) > 200000 or char_length(p_image) < 200 then
    raise exception 'Your signature did not come through. Type or draw it again.' using errcode = 'P0001'; end if;
  if not coalesce(p_adopt, false) then raise exception 'Tick "I adopt this as my signature" to sign.' using errcode = 'P0001'; end if;
  -- How the signer proves who they are. A portal sign-in in the last 30 minutes counts (the database reads the session behind this very
  -- request; nothing the browser sends is believed). An older sign-in needs the emailed 6-digit code, exactly as before.
  fresh_at := private.esign_fresh_login(me);
  if fresh_at is null then
    if e.code_hash is null then return jsonb_build_object('ok', false, 'needCode', true, 'error', 'For your security, please get a code by email first. Press "Email me a code".'); end if;
    if e.code_expires_at < now() then raise exception 'That code has expired. Press "Email me a new code".' using errcode = 'P0001'; end if;
    if e.code_attempts >= 5 then raise exception 'Too many wrong codes. Press "Email me a new code".' using errcode = 'P0001'; end if;
    if encode(extensions.digest(regexp_replace(coalesce(p_code, ''), '\D', '', 'g') || ':' || q.id::text || ':' || me::text, 'sha256'), 'hex') <> e.code_hash then
      update public.signature_evidence set code_attempts = code_attempts + 1 where request_id = q.id and profile_id = me;
      perform private.esign_event(q.id, 'code_wrong', 'A wrong signing code was entered', p_user_agent);
      left_tries := 4 - e.code_attempts;
      return jsonb_build_object('ok', false, 'error', case when left_tries > 0 then 'That code is not right. ' || left_tries || ' tries left.'
                                                     else 'That code is not right. Press "Email me a new code".' end);
    end if;
  end if;
  select name into docname from public.documents where id = q.document_id;
  update public.signature_signers
     set status = 'signed', signed_at = now(), typed_name = left(btrim(p_typed_name), 120),
         certificate = 'CLA-' || q.envelope_id || '-' || encode(extensions.gen_random_bytes(4), 'hex')
   where request_id = q.id and profile_id = me;
  update public.signature_evidence
     set method = p_method, signature_image = p_image, consent_at = consent, code_hash = null,
         code_verified_at = case when fresh_at is null then now() end,
         identity_method = case when fresh_at is null then 'email_code' else 'portal_login' end, login_at = fresh_at,
         signer_ip = private.esign_ip(), user_agent = left(coalesce(p_user_agent, ''), 300)
   where request_id = q.id and profile_id = me;
  if fresh_at is null then perform private.esign_event(q.id, 'code_verified', 'Identity confirmed: signing code from email entered correctly', p_user_agent);
  else perform private.esign_event(q.id, 'login_verified', 'Identity confirmed: signed in to the portal at ' || to_char(fresh_at at time zone 'America/New_York', 'Mon DD, YYYY HH12:MI AM')
    || ' ET, ' || greatest(0, floor(extract(epoch from (now() - fresh_at)) / 60))::int || ' minutes before signing (no emailed code needed)', p_user_agent); end if;
  perform private.esign_event(q.id, 'signed', full_name || ' (' || s.role_label || ') signed by ' || case when p_method = 'drawn' then 'drawing' else 'typing' end
    || ' their signature and adopting it (consent given ' || to_char(consent at time zone 'America/New_York', 'Mon DD, YYYY HH12:MI AM') || ' ET)', p_user_agent);
  perform set_config('cla.sign_rpc', 'on', true);
  update public.tasks set status = 'done', completed_at = now(), completed_by = me where id = s.task_id;
  perform set_config('cla.sign_rpc', 'off', true);
  if not exists (select 1 from public.signature_signers where request_id = q.id and status <> 'signed') then
    update public.signature_requests set status = 'signed', completed_at = now() where id = q.id;
    perform private.esign_event(q.id, 'completed', 'Every signer has signed');
  end if;
  perform private.log_activity(q.deal_id, 'signature.signed', 'document', q.document_id, full_name || ' (' || s.role_label || ') signed ' || coalesce(docname, 'a document'));
  perform private.notify(array[q.requested_by], 'task', q.deal_id, full_name || ' signed ' || coalesce(docname, 'a document'), '#/deals/' || q.deal_id || '/documents');
  return jsonb_build_object('ok', true, 'status', (select status from public.signature_requests where id = q.id));
end $fn$;

create or replace function private.rpc_esign_certificate(p_request uuid) returns jsonb
language plpgsql stable security definer set search_path to pg_catalog, public as $fn$
declare me uuid := private.effective_uid(); q public.signature_requests; staff boolean; dl public.deals;
begin
  select * into q from public.signature_requests where id = p_request;
  if not found or not private.can_access_deal(q.deal_id) then raise exception 'Signature request not found.' using errcode = 'P0001'; end if;
  staff := private.is_staffish();
  if not staff and not exists (select 1 from public.signature_signers where request_id = q.id and profile_id = me) then
    raise exception 'Signature request not found.' using errcode = 'P0001'; end if;
  select * into dl from public.deals where id = q.deal_id;
  return private.esign_json(q, me, staff) || jsonb_build_object(
    'fileNumber', dl.file_number,
    'property', btrim(concat_ws(', ', nullif(dl.street, ''), nullif(dl.city, ''), nullif(btrim(concat_ws(' ', dl.state, dl.zip)), ''))),
    'envelopeId', q.envelope_id,
    -- staff see everyone's evidence; a signer sees their own in full and only the name, status and time of anyone else
    'evidence', coalesce((select jsonb_agg(case when staff or s.profile_id = me then jsonb_build_object(
        'name', private.person_name(s.profile_id), 'roleLabel', s.role_label, 'email', e.signer_email, 'status', s.status,
        'signedAt', s.signed_at, 'typedName', s.typed_name, 'method', e.method, 'image', e.signature_image, 'consentAt', e.consent_at,
        'codeSentAt', e.code_sent_at, 'codeVerifiedAt', e.code_verified_at,
        'identityMethod', coalesce(e.identity_method, case when e.code_verified_at is not null then 'email_code' end), 'loginAt', e.login_at, 'ip', e.signer_ip, 'userAgent', e.user_agent,
        'certificate', s.certificate, 'declinedAt', e.declined_at, 'declineReason', e.decline_reason)
      else jsonb_build_object('name', private.person_name(s.profile_id), 'roleLabel', s.role_label, 'status', s.status, 'signedAt', s.signed_at, 'typedName', s.typed_name)
      end order by private.person_name(s.profile_id))
      from public.signature_signers s left join public.signature_evidence e on e.request_id = s.request_id and e.profile_id = s.profile_id
      where s.request_id = q.id), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', ev.at, 'event', ev.event, 'detail', ev.detail, 'who', case when ev.profile_id is null then '' else private.person_name(ev.profile_id) end,
        'ip', case when staff or ev.profile_id = me then ev.ip else '' end) order by ev.at, ev.id) from public.signature_events ev where ev.request_id = q.id), '[]'::jsonb));
end $fn$;

-- The "please sign" email (ESIGN-2) used to say every signer confirms it is them with an emailed code. That is no longer true for someone who
-- just signed in, so the one sentence about it changes. Nothing else in the function changes (same recipient, link, sender and safety rules).
create or replace function private.trg_esign_request_email() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, extensions as $fn$
declare q public.signature_requests; pr public.profiles; dl public.deals; docname text; prop text; fno text; boxer uuid; nm text; asker text;
begin
  begin
    select * into q from public.signature_requests where id = new.request_id;
    if not found or q.provider <> 'cla' or q.status <> 'requested' or new.task_id is null then return null; end if;
    select * into pr from public.profiles where id = new.profile_id;
    if pr.id is null or pr.status is distinct from 'active' or coalesce(btrim(pr.email), '') = '' then return null; end if;
    select * into dl from public.deals where id = q.deal_id;
    select left(private.esign_mail_text(name), 150) into docname from public.documents where id = q.document_id;
    prop := nullif(left(private.esign_mail_text(concat_ws(', ', nullif(btrim(dl.street), ''), nullif(btrim(dl.city), ''), nullif(btrim(concat_ws(' ', nullif(btrim(dl.state), ''), nullif(btrim(dl.zip), ''))), ''))), 200), '');
    fno := nullif(left(private.esign_mail_text(dl.file_number), 60), '');
    nm := coalesce(nullif(left(private.esign_mail_text(pr.first_name), 60), ''), nullif(left(private.esign_mail_text(concat_ws(' ', pr.first_name, pr.last_name)), 80), ''), 'there');
    asker := nullif(left(private.esign_mail_text(private.person_name(q.requested_by)), 80), '');
    boxer := private.esign_portal_mailbox();
    insert into public.outbox (to_profile_id, to_email, to_name, subject, body, task_id, deal_id, created_by, kind, template_key,
                               sender_type, sender_profile_id, from_email, from_name, sender_fallback, sender_fallback_reason)
    values (pr.id, lower(btrim(pr.email)), btrim(concat_ws(' ', pr.first_name, pr.last_name)),
            'You have a document to sign for ' || coalesce(fno, prop, 'your order'),
            'Hello ' || nm || E',\n\n'
              || case when asker is null then 'C.L.A. Title & Escrow' else asker || ' at C.L.A. Title & Escrow' end
              || E' has asked you to sign a document for this order:\n\n'
              || 'File number: ' || coalesce(fno, '-') || E'\n'
              || 'Property: ' || coalesce(prop, '-') || E'\n'
              || 'Document: ' || coalesce(nullif(docname, ''), 'a document') || E'\n\n'
              || E'Open your Sign task here (sign in with your portal login):\n'
              || 'https://testportal.clatitle.com/#/deals/' || q.deal_id || '/tasks/' || new.task_id || E'\n\n'
              || E'You will read the document, agree to sign electronically and adopt your signature. If you signed in to the portal more than 30 minutes before, we will also ask for a 6-digit code that we email you. Nothing is signed until you finish those steps.\n\n'
              || E'For your security this email does not include the document or any code, and the link only works for you after you sign in. Please do not forward it. If you were not expecting it, do not open the link: call C.L.A. Title & Escrow at a phone number you already know.\n\n'
              || 'C.L.A. Title & Escrow',
            new.task_id, q.deal_id, q.requested_by, 'esign_request', 'esign_request',
            case when boxer is not null then 'other' else 'processor' end,
            boxer,
            case when boxer is not null then 'testportal@clatitle.com' end,
            case when boxer is not null then 'CLA Title Portal' end,
            boxer is null,
            case when boxer is null then 'The portal mailbox (testportal@clatitle.com) is not connected, so this goes from the file processor''s Gmail.' end)
    on conflict (task_id, to_profile_id) where template_key = 'esign_request' do nothing;
  exception when others then
    -- the email is extra: it must never stop a request or its Sign task
    raise warning 'esign request email skipped for request % signer %: %', new.request_id, new.profile_id, sqlerrm;
  end;
  return null;
end $fn$;

commit;
