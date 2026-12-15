-- Rollback for 20261214180000_ff123_esign_recipients.sql (FF-123: Send for signature recipients per field, no-login signers, signing order).
-- Puts back the e-sign functions exactly as they were on TEST before FF-123, removes the new send / recipients functions and the turn
-- triggers, and puts the profile foreign keys and the outbox recipient rule back (NOT VALID, so signing records made by no-login signers
-- are kept: public.signature_guests and the new columns stay, nothing that was signed is deleted). Safe to run twice.
begin;
set local lock_timeout = '3s';

drop trigger if exists signature_signers_who on public.signature_signers;
drop trigger if exists signature_signers_turn_guard on public.signature_signers;
drop trigger if exists signature_signers_next_turn on public.signature_signers;
drop trigger if exists profiles_esign_done_links_gone on public.profiles;
drop function if exists public.esign_send(uuid, jsonb, text, text, text, text, boolean, jsonb, boolean);
drop function if exists public.esign_recipients(uuid);
drop function if exists private.rpc_esign_send(uuid, jsonb, text, text, text, text, boolean, jsonb, boolean);
drop function if exists private.rpc_esign_recipients(uuid);

-- the functions as they were (pg_get_functiondef from TEST, Dec 14 2026)
CREATE OR REPLACE FUNCTION private.esign_room_find(p_token text, OUT request_id uuid, OUT profile_id uuid, OUT via text, OUT state text)
 RETURNS record
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare th text; e public.signature_evidence; q public.signature_requests; s public.signature_signers; exp timestamptz;
begin
  state := 'invalid';
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{43}$' then return; end if;
  th := private.esign_token_hash(p_token);
  select * into e from public.signature_evidence x where x.access_hash = th;
  if found then via := 'email link'; exp := e.access_expires_at;
  else select * into e from public.signature_evidence x where x.portal_hash = th;
    if found then via := 'portal sign-in'; exp := e.portal_expires_at;
    else select * into e from public.signature_evidence x where x.hop_hash = th; if not found then return; end if;
      via := coalesce(e.hop_via, 'email link'); exp := e.hop_expires_at; end if;
  end if;
  request_id := e.request_id; profile_id := e.profile_id;
  select * into q from public.signature_requests r where r.id = e.request_id;
  select * into s from public.signature_signers z where z.request_id = e.request_id and z.profile_id = e.profile_id;
  if q.id is null or s.request_id is null or q.provider <> 'cla' then state := 'invalid';
  elsif s.status = 'signed' then state := 'signed';
  elsif s.status = 'declined' then state := 'declined';
  elsif q.status <> 'requested' then state := 'cancelled';
  elsif exp is null or exp < now() then state := 'expired';
  else state := 'ready'; end if;
end $function$;

CREATE OR REPLACE FUNCTION private.esign_room_mine(p_request uuid, p_profile uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select coalesce(jsonb_agg(x.j order by x.at, x.id), '[]'::jsonb) from (
    select r.requested_at as at, r.id, jsonb_build_object('requestId', r.id, 'docName', d.name, 'requestedAt', r.requested_at, 'current', r.id = p_request,
             'status', case when z.status = 'signed' and r.status = 'signed' and r.signed_document_id is not null then 'completed'
                            when z.status = 'signed' then 'signed' when z.status = 'declined' then 'declined' when r.status <> 'requested' then 'cancelled' else 'needs' end) as j
      from public.signature_requests c
      join public.signature_requests r on r.deal_id = c.deal_id and r.provider = 'cla'
      join public.signature_signers z on z.request_id = r.id and z.profile_id = p_profile
      join public.documents d on d.id = r.document_id
     where c.id = p_request and (z.status in ('signed', 'declined') or r.status = 'requested' or r.id = p_request)
       and private.doc_visible_to(p_profile, r.document_id)
     order by r.requested_at, r.id limit 50) x $function$;

CREATE OR REPLACE FUNCTION private.esign_room_open(p_token text, p_ip text, p_ua text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare f record; q public.signature_requests; s public.signature_signers; e public.signature_evidence; dl public.deals; nm text;
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.state <> 'ready' then
    select * into q from public.signature_requests r where r.id = f.request_id;
    return jsonb_build_object('status', f.state, 'requestId', case when f.state = 'signed' then f.request_id end,
      'signedAt', case when f.state = 'signed' then (select signed_at from public.signature_signers z where z.request_id = f.request_id and z.profile_id = f.profile_id) end,
      'docName', case when f.state in ('signed', 'declined') then (select d.name from public.documents d where d.id = q.document_id) end,
      'dealId', q.deal_id,
      'completed', case when f.state = 'signed' and q.status = 'signed' and q.signed_document_id is not null and private.esign_room_live(p_token)
                        then jsonb_build_object('name', (select d.name from public.documents d where d.id = q.signed_document_id)) end,
      'completePending', f.state = 'signed' and q.status = 'signed' and q.signed_document_id is null,
      'myRequests', case when f.state in ('signed', 'declined', 'cancelled') and private.esign_room_live(p_token) then private.esign_room_mine(f.request_id, f.profile_id) else '[]'::jsonb end);
  end if;
  select * into q from public.signature_requests where id = f.request_id;
  select * into s from public.signature_signers z where z.request_id = q.id and z.profile_id = f.profile_id;
  select * into e from public.signature_evidence x where x.request_id = q.id and x.profile_id = f.profile_id;
  if not private.doc_visible_to(f.profile_id, q.document_id) then return jsonb_build_object('status', 'cancelled'); end if;
  select * into dl from public.deals where id = q.deal_id;
  nm := private.person_name(f.profile_id);
  if not exists (select 1 from public.signature_events v where v.request_id = q.id and v.profile_id = f.profile_id and v.event = 'link_opened' and v.at > now() - interval '10 minutes') then
    perform private.esign_room_event(q.id, f.profile_id, 'link_opened', nm || ' opened the signing page (' || f.via || ')', p_ip, p_ua); end if;
  return jsonb_build_object('status', 'ready', 'access', case when f.via = 'email link' then 'email' else 'portal' end, 'dealId', q.deal_id, 'requestId', q.id,
    'docName', (select name from public.documents where id = q.document_id), 'docKind', q.doc_kind,
    'fileNumber', coalesce(dl.file_number, ''),
    'property', btrim(concat_ws(', ', nullif(dl.street, ''), nullif(dl.city, ''), nullif(btrim(concat_ws(' ', dl.state, dl.zip)), ''))),
    'requestedByName', private.person_name(q.requested_by), 'requestedAt', q.requested_at, 'message', q.message,
    'signer', jsonb_build_object('name', nm, 'initials', upper(left(regexp_replace(initcap(nm), '[^A-Z]', '', 'g'), 4)), 'roleLabel', s.role_label,
                                 'maskedEmail', private.esign_mask_email(e.signer_email), 'consentAt', private.esign_consented(q.deal_id, f.profile_id)),
    'fields', private.esign_room_fields(q.id, f.profile_id),
    'myRequests', private.esign_room_mine(q.id, f.profile_id),
    'others', coalesce((select jsonb_agg(jsonb_build_object('name', private.person_name(z.profile_id), 'status', z.status) order by private.person_name(z.profile_id))
                          from public.signature_signers z where z.request_id = q.id and z.profile_id <> f.profile_id), '[]'::jsonb));
end $function$;

CREATE OR REPLACE FUNCTION private.esign_room_doc(p_token text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare f record; q public.signature_requests; d public.documents;
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.state <> 'ready' then return null; end if;
  select * into q from public.signature_requests where id = f.request_id;
  select * into d from public.documents where id = q.document_id;
  if d.id is null or coalesce(d.wire_instructions, false) or not private.doc_visible_to(f.profile_id, d.id) then return null; end if;
  return d.storage_path;
end $function$;

CREATE OR REPLACE FUNCTION private.esign_room_finish(p_token text, p jsonb, p_ip text, p_ua text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare f record; q public.signature_requests; s public.signature_signers; e public.signature_evidence; fields jsonb; fld jsonb; vals jsonb; kept jsonb := '{}'::jsonb;
        nm text := left(btrim(coalesce(p ->> 'typedName', '')), 80); ini text := left(btrim(coalesce(p ->> 'initials', '')), 4); v_method text := coalesce(p ->> 'method', '');
        sig text := coalesce(p ->> 'signatureImage', ''); inimg text := nullif(coalesce(p ->> 'initialsImage', ''), ''); consent timestamptz; docname text; full_name text; v text; all_done boolean;
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.state = 'signed' then raise exception 'You already signed this document.' using errcode = 'P0001'; end if;
  if f.state <> 'ready' then raise exception 'This signing link no longer works. Please call C.L.A. Title & Escrow at a phone number you already know.' using errcode = 'P0001'; end if;
  -- row locks: a double press or a second tab is checked one after the other
  select * into s from public.signature_signers z where z.request_id = f.request_id and z.profile_id = f.profile_id for update;
  select * into e from public.signature_evidence x where x.request_id = f.request_id and x.profile_id = f.profile_id for update;
  select * into q from public.signature_requests where id = f.request_id for update;
  if s.status = 'signed' then raise exception 'You already signed this document.' using errcode = 'P0001'; end if;
  if q.status <> 'requested' or s.status <> 'requested' then raise exception 'This document is no longer waiting for your signature.' using errcode = 'P0001'; end if;
  if not private.doc_visible_to(f.profile_id, q.document_id) then raise exception 'This document is no longer available. Please call C.L.A. Title & Escrow.' using errcode = 'P0001'; end if;
  if coalesce(p ->> 'consent', '') <> 'true' then raise exception 'Tick "I agree to use electronic records and signatures" first.' using errcode = 'P0001'; end if;
  if char_length(nm) < 2 then raise exception 'Adopt your signature first: press a Sign here tag.' using errcode = 'P0001'; end if;
  if v_method not in ('typed', 'drawn') then raise exception 'Adopt your signature first: press a Sign here tag.' using errcode = 'P0001'; end if;
  if sig not like 'data:image/png;base64,%' or char_length(sig) < 200 or char_length(sig) > 200000 then
    raise exception 'Your signature did not come through. Press a Sign here tag and adopt it again.' using errcode = 'P0001'; end if;
  fields := private.esign_room_fields(q.id, f.profile_id);
  vals := case when jsonb_typeof(p -> 'values') = 'object' then p -> 'values' else '{}'::jsonb end;
  if exists (select 1 from jsonb_array_elements(fields) x where x ->> 'kind' = 'initial' and ((x ->> 'required')::boolean or coalesce(btrim(vals ->> (x ->> 'id')), '') <> '')) then
    if ini = '' or inimg is null or inimg not like 'data:image/png;base64,%' or char_length(inimg) < 200 or char_length(inimg) > 200000 then
      raise exception 'Your initials did not come through. Press an Initial here tag and adopt them again.' using errcode = 'P0001'; end if;
  else inimg := null; end if;
  for fld in select * from jsonb_array_elements(fields) loop
    v := vals ->> (fld ->> 'id');
    if v is null or btrim(v) = '' then
      if (fld ->> 'required')::boolean then raise exception 'Some required fields are still empty. Press Next to go to them.' using errcode = 'P0001'; end if;
      continue; end if;
    if fld ->> 'kind' = 'date' then v := left(btrim(v), 20); elsif fld ->> 'kind' = 'text' then v := left(btrim(v), 100); else v := fld ->> 'kind'; end if;
    kept := kept || jsonb_build_object(fld ->> 'id', v);
  end loop;
  perform private.esign_act_as(f.profile_id);
  consent := private.esign_consented(q.deal_id, f.profile_id);
  if consent is null then
    insert into public.agreement_acks (deal_id, agreement_code, version, profile_id, role_label)
      values (q.deal_id, 'e_consent', (select max(version) from public.agreements where code = 'e_consent'), f.profile_id, s.role_label);
    consent := now();
    perform private.esign_room_event(q.id, f.profile_id, 'consent', 'Agreed to use electronic records and signatures on the signing page', p_ip, p_ua);
  end if;
  full_name := private.person_name(f.profile_id);
  select name into docname from public.documents where id = q.document_id;
  update public.signature_signers
     set status = 'signed', signed_at = now(), typed_name = nm, certificate = 'CLA-' || q.envelope_id || '-' || encode(extensions.gen_random_bytes(4), 'hex')
   where request_id = q.id and profile_id = f.profile_id;
  update public.signature_evidence
     set method = v_method, signature_image = sig, signature_style = case when v_method = 'typed' then left(coalesce(p ->> 'style', ''), 20) end,
         initials = nullif(ini, ''), initials_image = inimg, field_values = kept, consent_at = consent, signed_via = f.via, code_hash = null,
         signer_ip = left(coalesce(p_ip, ''), 64), user_agent = left(coalesce(p_ua, ''), 300)
   where request_id = q.id and profile_id = f.profile_id;
  perform private.esign_room_event(q.id, f.profile_id, 'signed', full_name || ' (' || s.role_label || ') signed ' || jsonb_array_length(fields) || ' box(es) as "' || nm || '" by '
    || case when v_method = 'drawn' then 'drawing' else 'adopting a typed' end || ' signature, opened from the ' || f.via
    || ' (consent given ' || to_char(consent at time zone 'America/New_York', 'Mon DD, YYYY HH12:MI AM') || ' ET)', p_ip, p_ua);
  perform set_config('cla.sign_rpc', 'on', true);
  update public.tasks set status = 'done', completed_at = now(), completed_by = f.profile_id where id = s.task_id;
  perform set_config('cla.sign_rpc', 'off', true);
  all_done := not exists (select 1 from public.signature_signers where request_id = q.id and status <> 'signed');
  if all_done then
    update public.signature_requests set status = 'signed', completed_at = now() where id = q.id;
    perform private.esign_room_event(q.id, null, 'completed', 'Every signer has signed', '', '');
  end if;
  perform private.log_activity(q.deal_id, 'signature.signed', 'document', q.document_id, full_name || ' (' || s.role_label || ') signed ' || coalesce(docname, 'a document'));
  perform private.notify(array[q.requested_by], 'task', q.deal_id, full_name || ' signed ' || coalesce(docname, 'a document') || case when all_done then ' - all signatures in' else '' end,
    '#/deals/' || q.deal_id || '/documents');
  return jsonb_build_object('ok', true, 'allSigned', all_done, 'status', case when all_done then 'signed' else 'requested' end);
end $function$;

CREATE OR REPLACE FUNCTION private.esign_room_decline(p_token text, p_reason text, p_ip text, p_ua text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare f record; q public.signature_requests; s public.signature_signers; full_name text; docname text; why text := left(btrim(coalesce(p_reason, '')), 500);
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.state <> 'ready' then raise exception 'This signing link no longer works. Please call C.L.A. Title & Escrow at a phone number you already know.' using errcode = 'P0001'; end if;
  if why = '' then raise exception 'Tell CLA Title why you are not signing, so they can fix it.' using errcode = 'P0001'; end if;
  select * into s from public.signature_signers z where z.request_id = f.request_id and z.profile_id = f.profile_id for update;
  select * into q from public.signature_requests where id = f.request_id for update;
  if q.status <> 'requested' or s.status <> 'requested' then raise exception 'This document is no longer waiting for your signature.' using errcode = 'P0001'; end if;
  perform private.esign_act_as(f.profile_id);
  full_name := private.person_name(f.profile_id);
  select name into docname from public.documents where id = q.document_id;
  update public.signature_signers set status = 'declined' where request_id = q.id and profile_id = f.profile_id;
  update public.signature_evidence set declined_at = now(), decline_reason = why, signer_ip = left(coalesce(p_ip, ''), 64), user_agent = left(coalesce(p_ua, ''), 300)
   where request_id = q.id and profile_id = f.profile_id;
  update public.signature_requests set status = 'declined' where id = q.id;
  perform set_config('cla.sign_rpc', 'on', true);
  update public.tasks set status = 'cancelled' where signature_request_id = q.id and status in ('todo', 'in_progress', 'blocked');
  perform set_config('cla.sign_rpc', 'off', true);
  perform private.esign_room_event(q.id, f.profile_id, 'declined', full_name || ' declined to sign (' || f.via || '): ' || why, p_ip, p_ua);
  perform private.log_activity(q.deal_id, 'signature.declined', 'document', q.document_id, full_name || ' declined to sign ' || coalesce(docname, 'a document') || ': ' || why);
  perform private.notify(array[q.requested_by], 'task', q.deal_id, full_name || ' declined to sign ' || coalesce(docname, 'a document') || ': ' || left(why, 120), '#/deals/' || q.deal_id || '/documents');
  return jsonb_build_object('ok', true);
end $function$;

CREATE OR REPLACE FUNCTION private.esign_room_hop(p_token text, p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare f record; src public.signature_requests; q public.signature_requests; s public.signature_signers; tok text;
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.state in ('invalid', 'expired') or f.request_id is null or not private.esign_room_live(p_token) then
    raise exception 'This signing link no longer works. Open the newest email from C.L.A. Title & Escrow.' using errcode = 'P0001'; end if;
  if p_request = f.request_id then return jsonb_build_object('token', p_token); end if;
  select * into src from public.signature_requests where id = f.request_id;
  select * into q from public.signature_requests where id = p_request;
  select * into s from public.signature_signers where request_id = p_request and profile_id = f.profile_id;
  if q.id is null or s.request_id is null or q.deal_id <> src.deal_id or q.provider <> 'cla' or not private.doc_visible_to(f.profile_id, q.document_id) then
    raise exception 'That document is not one of yours to sign.' using errcode = 'P0001'; end if;
  if s.status = 'signed' then raise exception 'You already signed that document.' using errcode = 'P0001'; end if;
  if s.status = 'declined' then raise exception 'You declined that document.' using errcode = 'P0001'; end if;
  if q.status <> 'requested' then raise exception 'That signing request was cancelled.' using errcode = 'P0001'; end if;
  tok := private.esign_new_token();
  update public.signature_evidence set hop_hash = private.esign_token_hash(tok), hop_expires_at = now() + interval '2 hours', hop_via = f.via
   where request_id = p_request and profile_id = f.profile_id;
  if not found then raise exception 'That document cannot be opened from here. Use the link in its own email.' using errcode = 'P0001'; end if;
  return jsonb_build_object('token', tok);
end $function$;

CREATE OR REPLACE FUNCTION private.esign_room_done_doc(p_token text, p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare f record; src public.signature_requests; q public.signature_requests; s public.signature_signers; d public.documents;
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.state in ('invalid', 'expired') or f.request_id is null or not private.esign_room_live(p_token) then
    raise exception 'This signing link no longer works. Open the newest email from C.L.A. Title & Escrow.' using errcode = 'P0001'; end if;
  select * into src from public.signature_requests where id = f.request_id;
  select * into q from public.signature_requests where id = coalesce(p_request, f.request_id);
  select * into s from public.signature_signers where request_id = q.id and profile_id = f.profile_id;
  if q.id is null or s.request_id is null or q.deal_id <> src.deal_id or q.provider <> 'cla' or s.status <> 'signed' then
    raise exception 'That document is not one of yours.' using errcode = 'P0001'; end if;
  select * into d from public.documents where id = q.signed_document_id;
  if q.status <> 'signed' or d.id is null or d.storage_path is null then raise exception 'The completed document is not ready yet. Try again in a minute.' using errcode = 'P0001'; end if;
  if not private.doc_visible_to(f.profile_id, d.id) then raise exception 'That document is not one of yours.' using errcode = 'P0001'; end if;
  return jsonb_build_object('name', d.name, 'path', d.storage_path);
end $function$;

CREATE OR REPLACE FUNCTION private.trg_esign_room_email()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare q public.signature_requests; s public.signature_signers; pr public.profiles; dl public.deals; docname text; prop text; fno text; boxer uuid; nm text; asker text; tok text;
begin
  begin
    select * into q from public.signature_requests where id = new.request_id;
    if not found or q.provider <> 'cla' or q.status <> 'requested' then return null; end if;
    select * into s from public.signature_signers where request_id = new.request_id and profile_id = new.profile_id;
    if s.task_id is null then return null; end if;
    select * into pr from public.profiles where id = new.profile_id;
    if pr.id is null or pr.status is distinct from 'active' or coalesce(btrim(pr.email), '') = '' then return null; end if;
    tok := private.esign_room_issue(new.request_id, new.profile_id);
    if tok is null then return null; end if;
    select * into dl from public.deals where id = q.deal_id;
    select left(private.esign_mail_text(name), 150) into docname from public.documents where id = q.document_id;
    prop := nullif(left(private.esign_mail_text(concat_ws(', ', nullif(btrim(dl.street), ''), nullif(btrim(dl.city), ''), nullif(btrim(concat_ws(' ', nullif(btrim(dl.state), ''), nullif(btrim(dl.zip), ''))), ''))), 200), '');
    fno := nullif(left(private.esign_mail_text(dl.file_number), 60), '');
    nm := coalesce(nullif(left(private.esign_mail_text(pr.first_name), 60), ''), 'there');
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
              || E'Review and sign here:\n'
              || 'https://testportal.clatitle.com/#/sign/' || tok || E'\n\n'
              || E'The link opens the document with yellow Sign here tags. You do not need your portal password. The link is just for you and works for 30 days or until you sign. Please do not forward this email.\n\n'
              || E'For your security this email does not include the document or any wire details. If you were not expecting it, do not open the link: call C.L.A. Title & Escrow at a phone number you already know.\n\n'
              || 'C.L.A. Title & Escrow',
            s.task_id, q.deal_id, q.requested_by, 'esign_request', 'esign_request',
            case when boxer is not null then 'other' else 'processor' end, boxer,
            case when boxer is not null then 'testportal@clatitle.com' end, case when boxer is not null then 'CLA Title Portal' end,
            boxer is null,
            case when boxer is null then 'The portal mailbox (testportal@clatitle.com) is not connected, so this goes from the file processor''s Gmail.' end)
    on conflict (task_id, to_profile_id) where template_key = 'esign_request' do nothing;
  exception when others then
    raise warning 'esign request email skipped for request % signer %: %', new.request_id, new.profile_id, sqlerrm;
  end;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION private.trg_esign_link_only_signer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare signer uuid;
begin
  if new.template_key = 'esign_request' and coalesce(new.body, '') ~ '#/sign/[A-Za-z0-9_-]{43}' then
    select profile_id into signer from public.signature_signers where task_id = new.task_id;
    if signer is null or new.to_profile_id is distinct from signer then
      new.body := regexp_replace(regexp_replace(new.body, 'https://testportal\.clatitle\.com/#/sign/[A-Za-z0-9_-]{43}',
                    'https://testportal.clatitle.com/#/deals/' || coalesce(new.deal_id::text, '') || '/tasks/' || coalesce(new.task_id::text, '') || ' (the signer signs in with their own portal login)'),
                    'You do not need your portal password\. The link is just for you and works for 30 days or until you sign\.', 'Only the signer can sign.');
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.esign_skip_queued_email(p_request uuid, p_profile uuid, p_why text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  update public.outbox o set status = 'skipped', status_reason = left(p_why, 500), processed_at = now()
   where o.template_key = 'esign_request' and o.status = 'queued'
     and o.task_id in (select s.task_id from public.signature_signers s where s.request_id = p_request and (p_profile is null or s.profile_id = p_profile)) $function$;

CREATE OR REPLACE FUNCTION private.trg_esign_done_link_owner()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare tok text; owner uuid;
begin
  if new.template_key = 'esign_completed' then
    tok := substring(coalesce(new.body, '') from '#/signed/([A-Za-z0-9_-]{43})');
    if tok is not null then
      select profile_id into owner from private.esign_done_links where token_hash = private.esign_token_hash(tok);
      if owner is null or new.to_profile_id is distinct from owner then
        new.body := replace(regexp_replace(new.body, 'https://testportal\.clatitle\.com/#/signed/[A-Za-z0-9_-]{43}',
                      'https://testportal.clatitle.com/#/deals/' || coalesce(new.deal_id::text, '') || '/documents (sign in with your own portal login)'),
                      'It opens straight away. You do not need your portal password or a code.', 'Sign in to the portal to open it.');
      end if;
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.esign_done_emails(p_request uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare q public.signature_requests; dl public.deals; pr public.profiles; docname text; prop text; fno text; boxer uuid; tok text; n integer := 0; nm text;
begin
  select * into q from public.signature_requests where id = p_request;
  select * into dl from public.deals where id = q.deal_id;
  select left(private.esign_mail_text(name), 150) into docname from public.documents where id = q.document_id;
  prop := nullif(left(private.esign_mail_text(concat_ws(', ', nullif(btrim(dl.street), ''), nullif(btrim(dl.city), ''), nullif(btrim(concat_ws(' ', nullif(btrim(dl.state), ''), nullif(btrim(dl.zip), ''))), ''))), 200), '');
  fno := nullif(left(private.esign_mail_text(dl.file_number), 60), '');
  boxer := private.esign_portal_mailbox();
  for pr in select p.* from public.profiles p
             where p.id in (select s.profile_id from public.signature_signers s where s.request_id = q.id union select q.requested_by)
               and p.status = 'active' and coalesce(btrim(p.email), '') <> ''
             order by p.id loop
    begin
      tok := private.esign_new_token();
      insert into private.esign_done_links (token_hash, request_id, profile_id, expires_at)
        values (private.esign_token_hash(tok), q.id, pr.id, now() + interval '30 days')
        on conflict (request_id, profile_id) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at, created_at = now();
      nm := coalesce(nullif(left(private.esign_mail_text(pr.first_name), 60), ''), 'there');
      insert into public.outbox (to_profile_id, to_email, to_name, subject, body, deal_id, created_by, kind, template_key,
                                 sender_type, sender_profile_id, from_email, from_name, sender_fallback, sender_fallback_reason)
      values (pr.id, lower(btrim(pr.email)), btrim(concat_ws(' ', pr.first_name, pr.last_name)),
              'Completed: ' || coalesce(nullif(docname, ''), 'your document') || ' for ' || coalesce(fno, prop, 'your order'),
              'Hello ' || nm || E',\n\n'
                || E'Everyone has signed this document. The completed copy is ready:\n\n'
                || 'File number: ' || coalesce(fno, '-') || E'\n'
                || 'Property: ' || coalesce(prop, '-') || E'\n'
                || 'Document: ' || coalesce(nullif(docname, ''), 'a document') || E'\n'
                || 'Completed: ' || to_char(coalesce(q.completed_at, now()) at time zone 'America/New_York', 'Mon DD, YYYY HH12:MI AM') || E' ET\n\n'
                || E'Open the completed document here:\n'
                || 'https://testportal.clatitle.com/#/signed/' || tok || E'\n\n'
                || E'It opens straight away. You do not need your portal password or a code. The completed PDF ends with the Certificate of Completion (who signed and when). The link is just for you and works for 30 days. Please do not forward this email.\n\n'
                || E'For your security this email does not include the document or any wire details. If you were not expecting it, do not open the link: call C.L.A. Title & Escrow at a phone number you already know.\n\n'
                || 'C.L.A. Title & Escrow',
              q.deal_id, q.requested_by, 'esign_completed', 'esign_completed',
              case when boxer is not null then 'other' else 'processor' end, boxer,
              case when boxer is not null then 'testportal@clatitle.com' end, case when boxer is not null then 'CLA Title Portal' end,
              boxer is null,
              case when boxer is null then 'The portal mailbox (testportal@clatitle.com) is not connected, so this goes from the file processor''s Gmail.' end);
      n := n + 1;
    exception when others then
      raise warning 'esign completed email skipped for request % person %: %', q.id, pr.id, sqlerrm;
    end;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION private.esign_done_open(p_token text, p_ip text, p_ua text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare l private.esign_done_links; q public.signature_requests; d public.documents; dl public.deals;
begin
  perform private.assert_esign_service();
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{43}$' then return jsonb_build_object('status', 'invalid'); end if;
  select * into l from private.esign_done_links where token_hash = private.esign_token_hash(p_token);
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  if l.expires_at < now() then return jsonb_build_object('status', 'expired'); end if;
  select * into q from public.signature_requests where id = l.request_id;
  select * into d from public.documents where id = q.signed_document_id;
  if q.id is null or d.id is null or d.storage_path is null then return jsonb_build_object('status', 'invalid'); end if;
  select * into dl from public.deals where id = q.deal_id;
  if not exists (select 1 from public.signature_events v where v.request_id = q.id and v.profile_id = l.profile_id and v.event = 'completed_viewed' and v.at > now() - interval '10 minutes') then
    perform private.esign_room_event(q.id, l.profile_id, 'completed_viewed', private.person_name(l.profile_id) || ' opened the completed document from the email link', p_ip, p_ua); end if;
  return jsonb_build_object('status', 'ready', 'docName', d.name, 'path', d.storage_path, 'dealId', q.deal_id, 'completedAt', q.completed_at,
    'fileNumber', coalesce(dl.file_number, ''), 'property', btrim(concat_ws(', ', nullif(dl.street, ''), nullif(dl.city, ''), nullif(btrim(concat_ws(' ', dl.state, dl.zip)), ''))));
end $function$;

CREATE OR REPLACE FUNCTION private.esign_done_payload(p_request uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select jsonb_build_object('requestId', q.id, 'envelopeId', q.envelope_id, 'dealId', q.deal_id, 'docName', d.name, 'docPath', d.storage_path, 'docSha256', q.doc_sha256,
    'visibility', d.visibility, 'fileNumber', coalesce(dl.file_number, ''),
    'property', btrim(concat_ws(', ', nullif(dl.street, ''), nullif(dl.city, ''), nullif(btrim(concat_ws(' ', dl.state, dl.zip)), ''))),
    'requestedByName', private.person_name(q.requested_by), 'requestedByEmail', (select lower(btrim(p.email)) from public.profiles p where p.id = q.requested_by),
    'requestedAt', q.requested_at, 'completedAt', q.completed_at, 'doneDocumentId', q.signed_document_id,
    'donePath', (select x.storage_path from public.documents x where x.id = q.signed_document_id), 'doneName', (select x.name from public.documents x where x.id = q.signed_document_id),
    'consentTitle', (select a.title from public.agreements a where a.code = 'e_consent' order by a.version desc limit 1),
    'consentVersion', (select a.version from public.agreements a where a.code = 'e_consent' order by a.version desc limit 1),
    'consentText', (select left(a.body, 6000) from public.agreements a where a.code = 'e_consent' order by a.version desc limit 1),
    'signers', coalesce((select jsonb_agg(jsonb_build_object('profileId', s.profile_id, 'name', private.person_name(s.profile_id), 'email', e.signer_email, 'role', s.role_label,
        'sentAt', q.requested_at, 'viewedAt', (select min(v.at) from public.signature_events v where v.request_id = q.id and v.profile_id = s.profile_id and v.event in ('link_opened', 'viewed', 'opened')),
        'signedAt', s.signed_at, 'ip', nullif(e.signer_ip, ''), 'signedVia', e.signed_via, 'typedName', s.typed_name, 'initials', e.initials, 'method', e.method,
        'consentAt', e.consent_at, 'signatureImage', e.signature_image, 'initialsImage', e.initials_image, 'values', coalesce(e.field_values, '{}'::jsonb),
        'fields', private.esign_room_fields(q.id, s.profile_id)) order by s.signed_at, s.profile_id)
      from public.signature_signers s left join public.signature_evidence e on e.request_id = s.request_id and e.profile_id = s.profile_id
     where s.request_id = q.id), '[]'::jsonb))
  from public.signature_requests q join public.documents d on d.id = q.document_id left join public.deals dl on dl.id = q.deal_id
  where q.id = p_request $function$;

CREATE OR REPLACE FUNCTION private.esign_json(q public.signature_requests, p_me uuid, p_staff boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select jsonb_build_object(
    'id', q.id, 'dealId', q.deal_id, 'docId', q.document_id, 'docName', coalesce((select name from public.documents where id = q.document_id), 'document'),
    'docKind', q.doc_kind, 'docSha256', q.doc_sha256, 'altaFingerprint', case when p_staff then q.alta_fingerprint end, 'lenderConfirmed', q.lender_confirmed,
    'provider', q.provider, 'status', q.status, 'message', q.message, 'requestedBy', q.requested_by, 'requestedByName', private.person_name(q.requested_by),
    'requestedAt', q.requested_at, 'completedAt', q.completed_at, 'cancelledAt', q.cancelled_at, 'signedDocumentId', q.signed_document_id,
    'signedDocumentName', (select name from public.documents where id = q.signed_document_id),
    'signers', coalesce((select jsonb_agg(jsonb_build_object(
        'profileId', s.profile_id, 'name', private.person_name(s.profile_id), 'roleLabel', s.role_label, 'taskId', s.task_id, 'status', s.status,
        'signedAt', s.signed_at, 'typedName', s.typed_name, 'method', e.method, 'declinedAt', e.declined_at, 'declineReason', e.decline_reason,
        'isMe', s.profile_id = p_me,
        'canSign', s.profile_id = p_me and s.status = 'requested' and q.status = 'requested') order by private.person_name(s.profile_id))
      from public.signature_signers s left join public.signature_evidence e on e.request_id = s.request_id and e.profile_id = s.profile_id
      where s.request_id = q.id), '[]'::jsonb)) $function$;

CREATE OR REPLACE FUNCTION private.rpc_esign_certificate(p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
end $function$;

drop function if exists private.esign_send_next(uuid);
drop function if exists private.esign_queue_sign_email(uuid, uuid);
drop function if exists private.trg_esign_turn_guard();
drop function if exists private.trg_esign_next_turn();
drop function if exists private.trg_esign_signer_who();
drop function if exists private.trg_esign_done_links_gone();
drop function if exists private.esign_turn_ok(uuid, uuid);
drop function if exists private.esign_can_see(uuid, uuid);
drop function if exists private.esign_name(uuid);
drop function if exists private.esign_role_tag(text, boolean);

do $fk$ begin
  if not exists (select 1 from pg_constraint where conname = 'signature_signers_profile_id_fkey' and conrelid = 'public.signature_signers'::regclass) then
    alter table public.signature_signers add constraint signature_signers_profile_id_fkey foreign key (profile_id) references public.profiles (id) not valid; end if;
  if not exists (select 1 from pg_constraint where conname = 'esign_done_links_profile_id_fkey' and conrelid = 'private.esign_done_links'::regclass) then
    alter table private.esign_done_links add constraint esign_done_links_profile_id_fkey foreign key (profile_id) references public.profiles (id) on delete cascade not valid; end if;
  if exists (select 1 from pg_constraint where conname = 'outbox_recipient_check' and conrelid = 'public.outbox'::regclass
              and position('esign_request' in pg_get_constraintdef(oid)) > 0) then
    alter table public.outbox drop constraint outbox_recipient_check;
    alter table public.outbox add constraint outbox_recipient_check check (((to_profile_id IS NOT NULL) OR (title_package AND (char_length(to_email) > 3) AND (char_length(to_name) > 0)) OR ((post_closing_type IS NOT NULL) AND (char_length(to_email) > 3)) OR ((kind = 'scheduling'::text) AND (char_length(to_email) > 3) AND (char_length(to_name) > 0)) OR ((kind = 'task_flow_email'::text) AND (char_length(to_email) > 3) AND (char_length(to_name) > 0)))) not valid;
  end if;
end $fk$;

commit;
