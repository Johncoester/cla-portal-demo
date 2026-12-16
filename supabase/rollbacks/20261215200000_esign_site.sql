-- Rollback for 20261215200000_esign_site.sql (ESIGN-SITE-1: the CLA e-sign site). Puts the shared e-sign and invite functions back exactly
-- as they were, removes the site's functions, row rules and invite trigger. Documents and signing records made on the site are kept
-- (nothing signed is deleted); the "no order" rules come back only where no such rows exist, otherwise as NOT VALID. Safe to run twice.
begin;
set local lock_timeout = '3s';

drop policy if exists documents_esign_site_owner on public.documents;
drop policy if exists documents_esign_site_update on public.documents;
drop policy if exists documents_esign_site_delete on public.documents;
drop policy if exists documents_esign_site_insert on public.documents;
drop trigger if exists documents_esign_site_guard on public.documents;
drop function if exists private.esign_site_doc_guard();
drop policy if exists esign_site_objects_read on storage.objects;
drop policy if exists esign_site_objects_insert on storage.objects;
drop policy if exists signature_requests_esign_site on public.signature_requests;
drop policy if exists signature_signers_esign_site on public.signature_signers;
do $al$ begin if to_regclass('public.activity_log') is not null then execute 'drop policy if exists activity_log_esign_site on public.activity_log'; end if; end $al$;
drop trigger if exists outbox_esign_site_blank_invite on public.outbox;
drop function if exists private.esign_site_blank_invite_link();
drop function if exists public.esign_site_me(), public.esign_site_add_document(uuid, text, text, bigint, text), public.esign_site_send(uuid, jsonb, text, text, jsonb, boolean),
  public.esign_site_overview(boolean), public.esign_site_cancel(uuid), public.esign_site_certificate(uuid), public.esign_site_users(),
  public.esign_site_invite(text, text, text), public.esign_site_remove_user(uuid), public.esign_site_revoke_invite(uuid);
drop function if exists private.rpc_esign_site_me(), private.rpc_esign_site_add_document(uuid, text, text, bigint, text), private.rpc_esign_site_send(uuid, jsonb, text, text, jsonb, boolean),
  private.rpc_esign_site_overview(boolean), private.rpc_esign_site_cancel(uuid), private.rpc_esign_site_certificate(uuid), private.rpc_esign_site_users(),
  private.rpc_esign_site_invite(text, text, text), private.rpc_esign_site_remove_user(uuid), private.rpc_esign_site_revoke_invite(uuid);
drop function if exists private.esign_site_uid(), private.esign_site_signers_ok(uuid), private.esign_site_request_ok(uuid), private.esign_site_upload_ok(text), private.esign_site_object_ok(text), private.esign_site_doc_ok(uuid),
  private.esign_site_member(uuid), private.esign_site_admin(), private.esign_site_doc(uuid);

-- the document rule: the portal's own again
do $dr$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname = 'document_readable_portal') then
    drop function if exists private.document_readable(uuid);
    alter function private.document_readable_portal(uuid) rename to document_readable;
  end if;
end $dr$;
drop function if exists public.esign_site_set_admin(uuid, boolean), private.rpc_esign_site_set_admin(uuid, boolean);

-- the invite functions: the portal's own again
do $mv$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname = 'invite_service_email_portal') then
    drop function if exists private.invite_service_email(text, text);
    alter function private.invite_service_email_portal(text, text) rename to invite_service_email;
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname = 'invite_service_accept_portal') then
    drop function if exists private.invite_service_accept(text, text, uuid, jsonb);
    alter function private.invite_service_accept_portal(text, text, uuid, jsonb) rename to invite_service_accept;
  end if;
end $mv$;
drop table if exists private.esign_site_invites;
drop table if exists private.esign_site_users;

-- the outbox recipient rule without the invite
do $ob$ declare def text; begin
  select pg_get_constraintdef(c.oid) into def from pg_constraint c where c.conrelid = 'public.outbox'::regclass and c.conname = 'outbox_recipient_check';
  if def is not null and position('esign_site_invite' in def) > 0 then
    def := replace(regexp_replace(def, ' NOT VALID$', ''),
      ' OR ((template_key = ''esign_site_invite''::text) AND (to_profile_id IS NULL) AND (char_length(to_email) > 3) AND (char_length(to_name) > 0))', '');
    execute 'alter table public.outbox drop constraint outbox_recipient_check, add constraint outbox_recipient_check check ('
      || substring(def from '^CHECK \((.*)\)$') || ') not valid';
  end if;
end $ob$;

-- documents and requests with no order: the old rules (NOT VALID when site rows exist, so nothing is deleted)
alter table public.documents drop constraint if exists documents_library_needs_folder;
alter table public.documents add constraint documents_library_needs_folder check (deal_id is not null or folder_id is not null) not valid;
do $nn$ begin
  if not exists (select 1 from public.signature_requests where deal_id is null) then
    alter table public.signature_requests alter column deal_id set not null;
  end if;
end $nn$;

-- the portal's request functions as they were (pg_get_functiondef from TEST, Dec 15 2026)
CREATE OR REPLACE FUNCTION public.cancel_signature_request(p_request uuid) RETURNS void LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$ BEGIN PERFORM private.rpc_cancel_signature_request(p_request); END; $function$;
CREATE OR REPLACE FUNCTION public.esign_attach_signed(p_request uuid, p_document uuid) RETURNS void LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public'
AS $function$ begin perform private.rpc_esign_attach_signed(p_request, p_document); end $function$;
CREATE OR REPLACE FUNCTION public.esign_certificate(p_request uuid) RETURNS jsonb LANGUAGE sql SET search_path TO 'pg_catalog', 'public'
AS $function$ select private.rpc_esign_certificate(p_request) $function$;
CREATE OR REPLACE FUNCTION public.esign_view(p_request uuid DEFAULT NULL::uuid, p_task uuid DEFAULT NULL::uuid) RETURNS jsonb LANGUAGE sql SET search_path TO 'pg_catalog', 'public'
AS $function$ select private.rpc_esign_view(p_request, p_task) $function$;
drop function if exists private.esign_portal_request(uuid);

-- the shared e-sign functions as they were (20261214180000_ff123_esign_recipients.sql, 20261211040000_esign_done.sql)
create or replace function private.esign_queue_sign_email(p_request uuid, p_profile uuid) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, extensions as $fn$
declare q public.signature_requests; s public.signature_signers; pr public.profiles; g public.signature_guests; e public.signature_evidence; dl public.deals;
        docname text; prop text; fno text; boxer uuid; nm text; asker text; tok text; to_email text; to_name text;
begin
  begin
    select * into q from public.signature_requests where id = p_request;
    if not found or q.provider <> 'cla' or q.status <> 'requested' then return false; end if;
    select * into s from public.signature_signers where request_id = p_request and profile_id = p_profile;
    if s.request_id is null or s.status <> 'requested' then return false; end if;
    select * into e from public.signature_evidence where request_id = p_request and profile_id = p_profile;
    if e.request_id is null or e.access_hash is not null then return false; end if;   -- one email per signer
    if s.is_guest then
      select * into g from public.signature_guests where id = p_profile and request_id = p_request;
      if g.id is null or coalesce(btrim(e.signer_email), '') = '' then return false; end if;
      to_email := lower(btrim(e.signer_email)); to_name := btrim(g.name);
      nm := coalesce(nullif(left(private.esign_mail_text(split_part(btrim(g.name), ' ', 1)), 60), ''), 'there');
    else
      if s.task_id is null then return false; end if;
      select * into pr from public.profiles where id = p_profile;
      if pr.id is null or pr.status is distinct from 'active' or coalesce(btrim(pr.email), '') = '' then return false; end if;
      to_email := lower(btrim(pr.email)); to_name := btrim(concat_ws(' ', pr.first_name, pr.last_name));
      nm := coalesce(nullif(left(private.esign_mail_text(pr.first_name), 60), ''), 'there');
    end if;
    tok := private.esign_room_issue(p_request, p_profile);
    if tok is null then return false; end if;
    select * into dl from public.deals where id = q.deal_id;
    select left(private.esign_mail_text(name), 150) into docname from public.documents where id = q.document_id;
    prop := nullif(left(private.esign_mail_text(concat_ws(', ', nullif(btrim(dl.street), ''), nullif(btrim(dl.city), ''), nullif(btrim(concat_ws(' ', nullif(btrim(dl.state), ''), nullif(btrim(dl.zip), ''))), ''))), 200), '');
    fno := nullif(left(private.esign_mail_text(dl.file_number), 60), '');
    asker := nullif(left(private.esign_mail_text(private.person_name(q.requested_by)), 80), '');
    boxer := private.esign_portal_mailbox();
    insert into public.outbox (to_profile_id, to_email, to_name, subject, body, task_id, deal_id, created_by, kind, template_key,
                               sender_type, sender_profile_id, from_email, from_name, sender_fallback, sender_fallback_reason)
    values (case when s.is_guest then null else pr.id end, to_email, to_name,
            'You have a document to sign for ' || coalesce(fno, prop, 'your order'),
            'Hello ' || nm || E',\n\n'
              || case when asker is null then 'C.L.A. Title & Escrow' else asker || ' at C.L.A. Title & Escrow' end
              || E' has asked you to sign a document for this order:\n\n'
              || 'File number: ' || coalesce(fno, '-') || E'\n'
              || 'Property: ' || coalesce(prop, '-') || E'\n'
              || 'Document: ' || coalesce(nullif(docname, ''), 'a document') || E'\n\n'
              || E'Review and sign here:\n'
              || 'https://testportal.clatitle.com/#/sign/' || tok || E'\n\n'
              || case when s.is_guest
                   then E'The link opens the document with yellow Sign here tags. You do not need a portal account. The link is just for you and works for 30 days or until you sign. Please do not forward this email.\n\n'
                   else E'The link opens the document with yellow Sign here tags. You do not need your portal password. The link is just for you and works for 30 days or until you sign. Please do not forward this email.\n\n' end
              || E'For your security this email does not include the document or any wire details. If you were not expecting it, do not open the link: call C.L.A. Title & Escrow at a phone number you already know.\n\n'
              || 'C.L.A. Title & Escrow',
            s.task_id, q.deal_id, q.requested_by, 'esign_request', 'esign_request',
            case when boxer is not null then 'other' else 'processor' end, boxer,
            case when boxer is not null then 'testportal@clatitle.com' end, case when boxer is not null then 'CLA Title Portal' end,
            boxer is null,
            case when boxer is null then 'The portal mailbox (testportal@clatitle.com) is not connected, so this goes from the file processor''s Gmail.' end)
    on conflict (task_id, to_profile_id) where template_key = 'esign_request' do nothing;
    return true;
  exception when others then
    raise warning 'esign request email skipped for request % signer %: %', p_request, p_profile, sqlerrm;
    return false;
  end;
end $fn$;

create or replace function private.esign_done_emails(p_request uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, extensions as $fn$
declare q public.signature_requests; dl public.deals; w record; docname text; prop text; fno text; boxer uuid; tok text; n integer := 0; nm text;
begin
  select * into q from public.signature_requests where id = p_request;
  select * into dl from public.deals where id = q.deal_id;
  select left(private.esign_mail_text(name), 150) into docname from public.documents where id = q.document_id;
  prop := nullif(left(private.esign_mail_text(concat_ws(', ', nullif(btrim(dl.street), ''), nullif(btrim(dl.city), ''), nullif(btrim(concat_ws(' ', nullif(btrim(dl.state), ''), nullif(btrim(dl.zip), ''))), ''))), 200), '');
  fno := nullif(left(private.esign_mail_text(dl.file_number), 60), '');
  boxer := private.esign_portal_mailbox();
  -- portal people (the signers with a login and the sender), then the guests
  for w in select p.id, false as guest, lower(btrim(p.email)) as email, btrim(concat_ws(' ', p.first_name, p.last_name)) as full_name, p.first_name as first
             from public.profiles p
            where p.id in (select s.profile_id from public.signature_signers s where s.request_id = q.id and not s.is_guest union select q.requested_by)
              and p.status = 'active' and coalesce(btrim(p.email), '') <> ''
           union all
           select g.id, true, lower(btrim(g.email)), btrim(g.name), split_part(btrim(g.name), ' ', 1)
             from public.signature_guests g join public.signature_signers s on s.request_id = g.request_id and s.profile_id = g.id
            where g.request_id = q.id and s.is_guest
           order by 2, 1 loop
    begin
      tok := private.esign_new_token();
      insert into private.esign_done_links (token_hash, request_id, profile_id, expires_at)
        values (private.esign_token_hash(tok), q.id, w.id, now() + interval '30 days')
        on conflict (request_id, profile_id) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at, created_at = now();
      nm := coalesce(nullif(left(private.esign_mail_text(w.first), 60), ''), 'there');
      insert into public.outbox (to_profile_id, to_email, to_name, subject, body, deal_id, created_by, kind, template_key,
                                 sender_type, sender_profile_id, from_email, from_name, sender_fallback, sender_fallback_reason)
      values (case when w.guest then null else w.id end, w.email, w.full_name,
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
      raise warning 'esign completed email skipped for request % person %: %', q.id, w.id, sqlerrm;
    end;
  end loop;
  return n;
end $fn$;

create or replace function private.esign_done_payload(p_request uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select jsonb_build_object('requestId', q.id, 'envelopeId', q.envelope_id, 'dealId', q.deal_id, 'docName', d.name, 'docPath', d.storage_path, 'docSha256', q.doc_sha256,
    'visibility', d.visibility, 'fileNumber', coalesce(dl.file_number, ''),
    'property', btrim(concat_ws(', ', nullif(dl.street, ''), nullif(dl.city, ''), nullif(btrim(concat_ws(' ', dl.state, dl.zip)), ''))),
    'requestedByName', private.person_name(q.requested_by), 'requestedByEmail', (select lower(btrim(p.email)) from public.profiles p where p.id = q.requested_by),
    'requestedAt', q.requested_at, 'completedAt', q.completed_at, 'doneDocumentId', q.signed_document_id, 'signingOrder', q.signing_order,
    'donePath', (select x.storage_path from public.documents x where x.id = q.signed_document_id), 'doneName', (select x.name from public.documents x where x.id = q.signed_document_id),
    'consentTitle', (select a.title from public.agreements a where a.code = 'e_consent' order by a.version desc limit 1),
    'consentVersion', (select a.version from public.agreements a where a.code = 'e_consent' order by a.version desc limit 1),
    'consentText', (select left(a.body, 6000) from public.agreements a where a.code = 'e_consent' order by a.version desc limit 1),
    'signers', coalesce((select jsonb_agg(jsonb_build_object('profileId', s.profile_id, 'name', private.esign_name(s.profile_id), 'email', e.signer_email, 'role', s.role_label,
        'sentAt', coalesce((select min(v.at) from public.signature_events v where v.request_id = q.id and v.profile_id = s.profile_id and v.event = 'turn'), q.requested_at),
        'viewedAt', (select min(v.at) from public.signature_events v where v.request_id = q.id and v.profile_id = s.profile_id and v.event in ('link_opened', 'viewed', 'opened')),
        'signedAt', s.signed_at, 'ip', nullif(e.signer_ip, ''), 'signedVia', e.signed_via, 'typedName', s.typed_name, 'initials', e.initials, 'method', e.method,
        'consentAt', e.consent_at, 'signatureImage', e.signature_image, 'initialsImage', e.initials_image, 'values', coalesce(e.field_values, '{}'::jsonb),
        'signOrder', s.sign_order, 'guest', s.is_guest,
        'fields', private.esign_room_fields(q.id, s.profile_id)) order by s.signed_at, s.profile_id)
      from public.signature_signers s left join public.signature_evidence e on e.request_id = s.request_id and e.profile_id = s.profile_id
     where s.request_id = q.id), '[]'::jsonb))
  from public.signature_requests q join public.documents d on d.id = q.document_id left join public.deals dl on dl.id = q.deal_id
  where q.id = p_request $fn$;

create or replace function private.esign_done_save(p_token text, p_doc uuid, p_path text, p_size bigint, p_sha256 text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare f record; q public.signature_requests; src public.documents; nm text; base text; sent integer;
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.request_id is null or f.state <> 'signed' then raise exception 'This document is not completed yet.' using errcode = 'P0001'; end if;
  select * into q from public.signature_requests where id = f.request_id for update;
  if q.status <> 'signed' or q.provider <> 'cla' then raise exception 'This document is not completed yet.' using errcode = 'P0001'; end if;
  if q.signed_document_id is not null then
    return jsonb_build_object('documentId', q.signed_document_id, 'created', false,
      'name', (select name from public.documents where id = q.signed_document_id), 'path', (select storage_path from public.documents where id = q.signed_document_id)); end if;
  if p_doc is null or coalesce(p_path, '') <> q.deal_id::text || '/' || p_doc::text || '/completed.pdf' or coalesce(p_size, 0) <= 0 or coalesce(p_size, 0) > 52428800
     or coalesce(p_sha256, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'The completed document could not be saved.' using errcode = 'P0001'; end if;
  select * into src from public.documents where id = q.document_id;
  base := regexp_replace(coalesce(src.name, 'Document'), '\.pdf$', '', 'i');
  nm := left(regexp_replace(base, '[\\/]', '-', 'g'), 170) || ' - Completed.pdf';
  perform private.esign_act_as(q.requested_by);
  insert into public.documents (id, deal_id, name, description, mime_type, size_bytes, storage_path, visibility, uploaded_by, doc_type)
  values (p_doc, q.deal_id, nm,
          left('Completed: signed by everyone with CLA Title e-sign, with the Certificate of Completion at the end. Request ' || coalesce(q.envelope_id, q.id::text)
               || '. Completed PDF fingerprint SHA-256 ' || p_sha256 || '.', 500),
          'application/pdf', p_size, p_path, coalesce(src.visibility, 'staff'), q.requested_by, 'Completed');
  update public.signature_requests set signed_document_id = p_doc where id = q.id;
  perform private.esign_room_event(q.id, null, 'completed_pdf', 'Completed PDF saved to Documents as ' || nm || ' (SHA-256 ' || p_sha256 || ')', '', '');
  sent := private.esign_done_emails(q.id);
  perform private.esign_room_event(q.id, null, 'completed_emails', sent || ' "Completed" email(s) queued from the portal mailbox', '', '');
  return jsonb_build_object('documentId', p_doc, 'name', nm, 'path', p_path, 'created', true, 'emails', sent);
end $fn$;

commit;
