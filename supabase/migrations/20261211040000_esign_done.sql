-- ESIGN-DONE (John Coester, Dec 10 2026: "the signing should act just like docusign"; part 3 of 3): when every signer has signed, the
-- completed PDF is made and kept on the order, and everyone gets it, like DocuSign's "Completed" email.
--   * The esign-room edge function draws each signer's signature, initials, dates and text into their boxes and adds a Certificate of
--     Completion page (js/data/esign-done-pdf.js), uploads it to deal-documents and calls service_esign_done_save.
--   * service_esign_done_data(link): what the PDF needs, only when the link's request is fully signed: the original's storage path, every
--     signer's boxes, values, signature pictures, name, email, role, sent / first viewed / signed times, IP, and the consent they accepted.
--   * service_esign_done_save(link, document id, path, size, sha256): once per request (row lock): saves the completed PDF as a new document
--     on the order ("<name> - Completed.pdf", type Completed, the original's visibility), records it as the request's signed copy
--     (signature_requests.signed_document_id, the column ESIGN-1's "Save signed copy" used), and queues a "Completed: <document> for <file#>"
--     email to every signer and the staff sender, from testportal@clatitle.com, each with their own link.
--   * The completed-document link (#/signed/<token>) opens the completed PDF with no portal sign-in and no code, like the signing link.
--     Only the SHA-256 of the token is kept (private.esign_done_links); 30 days. Copies addressed to anyone else (the TC-only rule) get the
--     portal Documents link instead, and the link is removed from the stored copy once the email is sent.
--   * service_esign_done_open(link): the completed document's path for a valid completed-document link (the edge function returns a
--     60-second download link); service_esign_room_done_doc(signing link, request): the same for one of the link holder's own completed
--     requests on the same order (the side list's Completed items and the done screen).
--   * esign_room_open / esign_room_mine: the side list shows Completed when a request is done; a signed link says if the completed copy is ready.
-- No table is opened to anon or signed-in users: everything goes through security definer functions called by the edge function (service role).
-- Rollback: supabase/rollbacks/20261211040000_esign_done.sql. Safe to apply twice.
begin;
set local lock_timeout = '3s';

create table if not exists private.esign_done_links (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  request_id uuid not null references public.signature_requests(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (request_id, profile_id));
revoke all on table private.esign_done_links from public, anon, authenticated;

-- who sends an outbox row: the adder ('added_to_order') or the portal mailbox ('esign_request', 'esign_completed') when the row names one,
-- else the file's processor
create or replace function private.outbox_sender_of(p_template text, p_sender uuid, p_deal uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public as $$
  select case when p_template in ('added_to_order', 'esign_request', 'esign_completed') and p_sender is not null then p_sender
              else (select d.processor_id from public.deals d where d.id = p_deal) end $$;

-- everything the completed PDF needs for one fully signed request
create or replace function private.esign_done_payload(p_request uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public as $fn$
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
  where q.id = p_request $fn$;

-- the link's request, only when everyone has signed (null otherwise)
create or replace function private.esign_done_data(p_token text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $fn$
declare f record; q public.signature_requests;
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.request_id is null or f.state <> 'signed' then return null; end if;
  select * into q from public.signature_requests where id = f.request_id;
  if q.status <> 'signed' or q.provider <> 'cla' then return null; end if;
  return private.esign_done_payload(q.id);
end $fn$;

-- the "Completed" emails: every signer and the staff sender, each with their own completed-document link, from the portal mailbox
create or replace function private.esign_done_emails(p_request uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, extensions as $fn$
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
end $fn$;

-- save the completed PDF the edge function uploaded (once per request; a second call returns the first one)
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

-- a completed-document link: the completed PDF's path (the edge function hands out a 60-second download link)
create or replace function private.esign_done_open(p_token text, p_ip text, p_ua text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $fn$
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
end $fn$;

-- from a signing link: the completed PDF of one of the link holder's own requests on the same order (the side list and the done screen)
create or replace function private.esign_room_done_doc(p_token text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $fn$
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
end $fn$;

-- the side list: Completed once the completed PDF is saved
create or replace function private.esign_room_mine(p_request uuid, p_profile uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public as $fn$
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
     order by r.requested_at, r.id limit 50) x $fn$;

-- a used (signed) link also says whether the completed copy is ready, or still to be made ('completePending': the edge function makes it)
create or replace function private.esign_room_open(p_token text, p_ip text, p_ua text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $fn$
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
end $fn$;

-- the completed-document link is only for the person it was made for: a copy addressed to anyone else (the TC-only rule's copy to a TC)
-- gets the portal Documents link instead. Named to run after outbox_tc_only.
create or replace function private.trg_esign_done_link_owner() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $fn$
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
end $fn$;
drop trigger if exists outbox_zz_esign_done_link_owner on public.outbox;
create trigger outbox_zz_esign_done_link_owner before insert on public.outbox for each row execute function private.trg_esign_done_link_owner();

-- once the email has gone out (or will not), the link is removed from the stored copy
create or replace function private.esign_done_blank_sent_link() returns trigger language plpgsql set search_path to pg_catalog, public as $fn$
begin
  if new.template_key = 'esign_completed' and new.status in ('sent', 'skipped', 'blocked') and new.status is distinct from old.status then
    new.body := regexp_replace(new.body, '#/signed/[A-Za-z0-9_-]{43}', '#/signed/(link removed from this copy after sending)', 'g');
  end if;
  return new;
end $fn$;
drop trigger if exists outbox_esign_done_blank_link on public.outbox;
create trigger outbox_esign_done_blank_link before update of status on public.outbox for each row execute function private.esign_done_blank_sent_link();

-- service-role wrappers (the esign-room edge function calls these)
create or replace function public.service_esign_done_data(p_token text) returns jsonb language plpgsql security invoker set search_path = pg_catalog as $fn$
begin return private.esign_done_data(p_token); end $fn$;
create or replace function public.service_esign_done_save(p_token text, p_doc uuid, p_path text, p_size bigint, p_sha256 text) returns jsonb language plpgsql security invoker set search_path = pg_catalog as $fn$
begin return private.esign_done_save(p_token, p_doc, p_path, p_size, p_sha256); end $fn$;
create or replace function public.service_esign_done_open(p_token text, p_ip text default '', p_user_agent text default '') returns jsonb language plpgsql security invoker set search_path = pg_catalog as $fn$
begin return private.esign_done_open(p_token, p_ip, p_user_agent); end $fn$;
create or replace function public.service_esign_room_done_doc(p_token text, p_request uuid) returns jsonb language plpgsql security invoker set search_path = pg_catalog as $fn$
begin return private.esign_room_done_doc(p_token, p_request); end $fn$;

revoke all on function private.esign_done_payload(uuid), private.esign_done_data(text), private.esign_done_emails(uuid), private.esign_done_save(text, uuid, text, bigint, text),
  private.esign_done_open(text, text, text), private.esign_room_done_doc(text, uuid), private.esign_room_mine(uuid, uuid), private.esign_room_open(text, text, text),
  private.trg_esign_done_link_owner(), private.esign_done_blank_sent_link(), private.outbox_sender_of(text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.service_esign_done_data(text), public.service_esign_done_save(text, uuid, text, bigint, text), public.service_esign_done_open(text, text, text),
  public.service_esign_room_done_doc(text, uuid) from public, anon, authenticated;
do $g$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function private.esign_done_data(text), private.esign_done_save(text, uuid, text, bigint, text), private.esign_done_open(text, text, text),
      private.esign_room_done_doc(text, uuid), private.esign_room_open(text, text, text) to service_role;
    grant execute on function public.service_esign_done_data(text), public.service_esign_done_save(text, uuid, text, bigint, text), public.service_esign_done_open(text, text, text),
      public.service_esign_room_done_doc(text, uuid) to service_role;
  end if;
end $g$;

do $self$ begin
  if has_function_privilege('anon', 'public.service_esign_done_open(text,text,text)', 'execute')
     or has_function_privilege('authenticated', 'public.service_esign_done_open(text,text,text)', 'execute')
     or has_function_privilege('anon', 'public.service_esign_done_save(text,uuid,text,bigint,text)', 'execute')
     or has_function_privilege('authenticated', 'public.service_esign_done_save(text,uuid,text,bigint,text)', 'execute')
     or has_function_privilege('authenticated', 'public.service_esign_done_data(text)', 'execute')
     or has_function_privilege('authenticated', 'public.service_esign_room_done_doc(text,uuid)', 'execute')
     or has_function_privilege('authenticated', 'private.esign_done_emails(uuid)', 'execute')
     or has_table_privilege('anon', 'private.esign_done_links', 'select') or has_table_privilege('authenticated', 'private.esign_done_links', 'select') then
    raise exception 'self-check: a signed-out or signed-in user can reach the completed-document functions or links directly'; end if;
end $self$;

commit;
