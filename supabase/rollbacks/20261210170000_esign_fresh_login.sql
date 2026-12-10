-- Rollback for 20261210170000_esign_fresh_login.sql (ESIGN-SIMPLE: no emailed code for a sign-in within 30 minutes).
-- Puts rpc_esign_view, rpc_esign_sign and rpc_esign_certificate back to their 20261209190000 versions (the emailed code is needed again
-- every time) and drops private.esign_fresh_login. The two new columns on signature_evidence (identity_method, login_at) and their check
-- are KEPT on purpose: a signature made without a code during the 30-minute rule has no code on record, and these columns are the only
-- record of how that signer was identified. They are nullable and nothing reads them after the rollback except the new certificate.
-- Signing requests, tasks and the permanent signing record are not touched. TEST only. Never production.
begin;
set local lock_timeout = '3s';

create or replace function private.rpc_esign_view(p_request uuid, p_task uuid) returns jsonb
language plpgsql stable security definer set search_path to pg_catalog, public as $fn$
declare me uuid := private.effective_uid(); q public.signature_requests; s public.signature_signers; e public.signature_evidence; staff boolean; out jsonb; dl public.deals;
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
    out := out || jsonb_build_object('mine', jsonb_build_object(
      'status', s.status, 'signedAt', s.signed_at, 'typedName', s.typed_name, 'method', e.method,
      'consentAt', private.esign_consented(q.deal_id, me), 'codeSentAt', e.code_sent_at, 'codeExpiresAt', e.code_expires_at,
      'codeSends', coalesce(e.code_sends, 0), 'maskedEmail', private.esign_mask_email(e.signer_email)),
      'expectedName', private.person_name(me), 'canSign', s.status = 'requested' and q.status = 'requested');
  else
    out := out || jsonb_build_object('mine', null, 'expectedName', '', 'canSign', false);
  end if;
  return out;
end $fn$;

create or replace function private.rpc_esign_sign(p_request uuid, p_code text, p_typed_name text, p_method text, p_image text, p_adopt boolean, p_user_agent text) returns jsonb
language plpgsql security definer set search_path to pg_catalog, public, extensions as $fn$
declare me uuid := private.effective_uid(); q public.signature_requests; s public.signature_signers; e public.signature_evidence; full_name text; consent timestamptz; docname text; left_tries int;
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
  if e.code_hash is null then raise exception 'Press "Email me a code" first.' using errcode = 'P0001'; end if;
  if e.code_expires_at < now() then raise exception 'That code has expired. Press "Email me a new code".' using errcode = 'P0001'; end if;
  if e.code_attempts >= 5 then raise exception 'Too many wrong codes. Press "Email me a new code".' using errcode = 'P0001'; end if;
  if encode(extensions.digest(regexp_replace(coalesce(p_code, ''), '\D', '', 'g') || ':' || q.id::text || ':' || me::text, 'sha256'), 'hex') <> e.code_hash then
    update public.signature_evidence set code_attempts = code_attempts + 1 where request_id = q.id and profile_id = me;
    perform private.esign_event(q.id, 'code_wrong', 'A wrong signing code was entered', p_user_agent);
    left_tries := 4 - e.code_attempts;
    return jsonb_build_object('ok', false, 'error', case when left_tries > 0 then 'That code is not right. ' || left_tries || ' tries left.'
                                                   else 'That code is not right. Press "Email me a new code".' end);
  end if;
  select name into docname from public.documents where id = q.document_id;
  update public.signature_signers
     set status = 'signed', signed_at = now(), typed_name = left(btrim(p_typed_name), 120),
         certificate = 'CLA-' || q.envelope_id || '-' || encode(extensions.gen_random_bytes(4), 'hex')
   where request_id = q.id and profile_id = me;
  update public.signature_evidence
     set method = p_method, signature_image = p_image, consent_at = consent, code_verified_at = now(), code_hash = null,
         signer_ip = private.esign_ip(), user_agent = left(coalesce(p_user_agent, ''), 300)
   where request_id = q.id and profile_id = me;
  perform private.esign_event(q.id, 'code_verified', 'Signing code entered correctly', p_user_agent);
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
        'codeSentAt', e.code_sent_at, 'codeVerifiedAt', e.code_verified_at, 'ip', e.signer_ip, 'userAgent', e.user_agent,
        'certificate', s.certificate, 'declinedAt', e.declined_at, 'declineReason', e.decline_reason)
      else jsonb_build_object('name', private.person_name(s.profile_id), 'roleLabel', s.role_label, 'status', s.status, 'signedAt', s.signed_at, 'typedName', s.typed_name)
      end order by private.person_name(s.profile_id))
      from public.signature_signers s left join public.signature_evidence e on e.request_id = s.request_id and e.profile_id = s.profile_id
      where s.request_id = q.id), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', ev.at, 'event', ev.event, 'detail', ev.detail, 'who', case when ev.profile_id is null then '' else private.person_name(ev.profile_id) end,
        'ip', case when staff or ev.profile_id = me then ev.ip else '' end) order by ev.at, ev.id) from public.signature_events ev where ev.request_id = q.id), '[]'::jsonb));
end $fn$;

-- the "please sign" email says again that everyone gets an emailed code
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
              || E'You will read the document, agree to sign electronically, and confirm it is you with a 6-digit code that we email you when you press "Email me a code". Nothing is signed until you finish those steps.\n\n'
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

drop function if exists private.esign_fresh_login(uuid);

commit;
