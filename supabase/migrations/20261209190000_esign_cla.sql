-- ESIGN-1: CLA's own e-signing (John Coester, Dec 8-9 2026: "Create a esigning platform"; buyers and sellers sign the ALTA settlement statement).
-- Replaces the demo e-sign (Matt, Oct 31) that the portal had since migration 14. No outside e-sign service: the portal keeps the record.
--
-- What makes a signature count here (ESIGN Act / UETA):
--   consent   the signer accepted "Consent to Electronic Records and Signatures" on this file (agreement e_consent, latest version)
--   intent    they typed or drew a signature, ticked "I adopt this as my signature" and pressed Sign
--   identity  their own portal login (never "View as") plus a 6-digit code emailed to them, good for 15 minutes, 5 tries
--   record    the document's SHA-256 fingerprint is stored when the request is made; every step is written to signature_events,
--             which can never be changed or deleted; the signed copy (document + certificate page) is linked back to the request
--
-- Signers: buyers, sellers and agents on the file who have a portal login. An ALTA request (alta_buyer / alta_seller) takes only that
-- side's buyers or sellers. A buyer's ALTA on a financed file needs the processor to confirm the lender's closing instructions allow it.
-- Only PDFs can be sent. Wire instructions are never sent for signature.
--
-- New functions (all signed-in users; each checks who may use it):
--   esign_candidates(doc)            people who can be asked to sign a document           (processor, preprocessor, TC, admin)
--   esign_request(...)               open a request; one Sign task per signer             (processor, preprocessor, TC, admin)
--   esign_list(deal)                 the requests on a file                                (staff on the file; a signer sees their own)
--   esign_view(request, task)        what the signing page shows                           (staff on the file, or a signer)
--   esign_send_code(request)         email the signer a 6-digit code                       (the signer)
--   esign_sign(...)                  sign                                                  (the signer)
--   esign_decline(request, reason)   "something is wrong", tells the requester              (the signer)
--   esign_certificate(request)       the full audit record for the certificate page        (staff on the file, or a signer)
--   esign_attach_signed(request,doc) link the signed copy once it is saved to Documents     (processor, preprocessor, TC, admin)
-- cancel_signature_request keeps its name and now also cancels a declined request.
-- Removed: public.request_signature and public.sign_document (the demo). The rollback puts them back exactly.
-- Security (rule 27 review on PR 603, Dec 9 2026): what proves a signature (email, picture, consent, code hash, IP, device) is kept in
-- signature_evidence, which no signed-in user can read; signed-in users read only signature_signers' original columns; wrong-code
-- tries lock the signer's row so the 5-try limit holds; the code is blanked from the outbox once the email is sent.
-- (Renamed from 20261209120000, which PR 599 also used.)
begin;

alter table public.signature_requests
  add column if not exists doc_sha256 text,
  add column if not exists doc_kind text not null default 'document',
  add column if not exists alta_fingerprint text,
  add column if not exists lender_confirmed boolean not null default false,
  add column if not exists signed_document_id uuid,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid;
alter table public.signature_requests drop constraint if exists signature_requests_doc_kind_check;
alter table public.signature_requests add constraint signature_requests_doc_kind_check check (doc_kind in ('document', 'alta_buyer', 'alta_seller'));
alter table public.signature_requests drop constraint if exists signature_requests_status_check;
alter table public.signature_requests add constraint signature_requests_status_check check (status in ('requested', 'signed', 'cancelled', 'declined'));
alter table public.signature_requests drop constraint if exists signature_requests_sha_check;
alter table public.signature_requests add constraint signature_requests_sha_check check (doc_sha256 is null or doc_sha256 ~ '^[0-9a-f]{64}$');

alter table public.signature_signers drop constraint if exists signature_signers_status_check;
alter table public.signature_signers add constraint signature_signers_status_check check (status in ('requested', 'signed', 'declined'));

-- What proves each signature (email, signature picture, consent, code, IP address, device) lives in its own table that nobody can read
-- directly: only the functions below use it. signature_signers stays readable by the people its policy allows (the signer, staff, the
-- agents on that side), so nothing secret goes there. Rule 27 review on PR 603 (Grok, Dec 9 2026): on TEST, signed-in users can read
-- signature_signers, and a 6-digit code's hash in that table could be worked out in about a second.
create table if not exists public.signature_evidence (
  request_id uuid not null references public.signature_requests (id),
  profile_id uuid not null,
  signer_email text not null default '',
  method text,
  signature_image text,
  consent_at timestamptz,
  code_hash text,
  code_sent_at timestamptz,
  code_expires_at timestamptz,
  code_sends integer not null default 0,
  code_attempts integer not null default 0,
  code_verified_at timestamptz,
  signer_ip text not null default '',
  user_agent text not null default '',
  declined_at timestamptz,
  decline_reason text,
  primary key (request_id, profile_id),
  constraint signature_evidence_method_check check (method is null or method in ('typed', 'drawn')),
  constraint signature_evidence_image_check check (signature_image is null or (signature_image like 'data:image/png;base64,%' and char_length(signature_image) <= 200000)));
alter table public.signature_evidence enable row level security;
revoke all on table public.signature_evidence from public, anon, authenticated;

-- signature_signers: signed-in users may read only its original columns (the browser never reads the table itself; it uses esign_*),
-- and the leftover grants to signed-out visitors go
revoke select on table public.signature_signers from authenticated;
grant select (request_id, profile_id, role_label, task_id, status, signed_at, typed_name, certificate) on table public.signature_signers to authenticated;
revoke all on table public.signature_signers from anon;
revoke all on table public.signature_requests from anon;

-- The audit trail. Rows are added by the functions below only; nobody can change or delete one.
create table if not exists public.signature_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.signature_requests (id),
  profile_id uuid,
  event text not null,
  detail text not null default '',
  ip text not null default '',
  user_agent text not null default '',
  at timestamptz not null default clock_timestamp());
create index if not exists signature_events_request_idx on public.signature_events (request_id, at);
alter table public.signature_events enable row level security;
revoke all on table public.signature_events from public, anon, authenticated;
create or replace function private.signature_events_frozen() returns trigger language plpgsql as $fn$
begin raise exception 'The signing record is permanent. Signing events are never changed or deleted.' using errcode = '42501'; end $fn$;
drop trigger if exists signature_events_frozen on public.signature_events;
create trigger signature_events_frozen before update or delete on public.signature_events for each row execute function private.signature_events_frozen();

-- the caller's address as the hosting service saw it (first x-forwarded-for entry); '' when there is none (SQL editor, tests)
create or replace function private.esign_ip() returns text language plpgsql stable set search_path to pg_catalog, public as $fn$
declare h json;
begin
  begin h := nullif(current_setting('request.headers', true), '')::json; exception when others then h := null; end;
  if h is null then return ''; end if;
  return left(btrim(split_part(coalesce(h ->> 'x-forwarded-for', h ->> 'cf-connecting-ip', h ->> 'x-real-ip', ''), ',', 1)), 64);
end $fn$;

create or replace function private.esign_event(p_request uuid, p_event text, p_detail text default '', p_user_agent text default '') returns void
language sql security definer set search_path to pg_catalog, public as $fn$
  insert into public.signature_events (request_id, profile_id, event, detail, ip, user_agent)
  values (p_request, private.effective_uid(), p_event, left(coalesce(p_detail, ''), 500), private.esign_ip(), left(coalesce(p_user_agent, ''), 300)) $fn$;

create or replace function private.esign_mask_email(p_email text) returns text language sql immutable as $fn$
  select case when position('@' in coalesce(p_email, '')) < 2 then coalesce(p_email, '')
    else left(p_email, 1) || '***' || substr(p_email, position('@' in p_email)) end $fn$;

create or replace function private.esign_consented(p_deal uuid, p_profile uuid) returns timestamptz
language sql stable security definer set search_path to pg_catalog, public as $fn$
  select max(k.acknowledged_at) from public.agreement_acks k
   where k.deal_id = p_deal and k.profile_id = p_profile and k.agreement_code = 'e_consent'
     and k.version = (select max(a.version) from public.agreements a where a.code = 'e_consent') $fn$;

-- the outside people (with an active login) who hold a buyer, seller or agent role on this file, with their side
create or replace function private.esign_people(p_deal uuid)
returns table (profile_id uuid, role text, side text, email text)
language sql stable security definer set search_path to pg_catalog, public as $fn$
  select distinct on (c.profile_id) c.profile_id, dp.role,
         case when dp.role in ('Client-Buyer', 'Buyer Agent') then 'buyer' else 'seller' end, p.email
    from public.deal_participants dp
    join public.contacts c on c.id = dp.contact_id and c.profile_id is not null
    join public.profiles p on p.id = c.profile_id and p.status = 'active' and p.role = 'Outside user'
   where dp.deal_id = p_deal and dp.role in ('Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent')
   order by c.profile_id, (dp.role like 'Client-%') desc $fn$;

create or replace function private.rpc_esign_candidates(p_doc uuid)
returns table (profile_id uuid, name text, role_label text, side text, file_role text, can_see boolean, has_email boolean)
language plpgsql stable security definer set search_path to pg_catalog, public, extensions as $fn$
declare d public.documents;
begin
  select * into d from public.documents where id = p_doc;
  if not found or d.deal_id is null or not private.can_access_deal(d.deal_id) then raise exception 'Document not found.' using errcode = 'P0001'; end if;
  if not private.is_manager() then raise exception 'Only the processor, pre-processor or coordinator can ask for signatures.' using errcode = '42501'; end if;
  return query select x.profile_id, private.person_name(x.profile_id), private.role_text(private.file_roles_of(x.profile_id, d.deal_id)), x.side, x.role,
                      private.doc_visible_to(x.profile_id, p_doc), coalesce(btrim(x.email), '') <> ''
                 from private.esign_people(d.deal_id) x order by 2;
end $fn$;

create or replace function private.rpc_esign_request(p_doc uuid, p_signers uuid[], p_message text, p_doc_sha256 text, p_doc_kind text, p_alta_fingerprint text, p_lender_confirmed boolean)
returns uuid language plpgsql security definer set search_path to pg_catalog, public, extensions as $fn$
declare d public.documents; dl public.deals; r uuid; pid uuid; part public.deal_participants; t uuid; who record; kind text := coalesce(nullif(p_doc_kind, ''), 'document');
begin
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  select * into d from public.documents where id = p_doc;
  if not found or d.deal_id is null or not private.can_access_deal(d.deal_id) then raise exception 'Document not found.' using errcode = 'P0001'; end if;
  if not private.is_manager() then raise exception 'Only the processor, pre-processor or coordinator can ask for signatures.' using errcode = '42501'; end if;
  select * into dl from public.deals where id = d.deal_id;
  if kind not in ('document', 'alta_buyer', 'alta_seller') then raise exception 'Unknown kind of signing request.' using errcode = 'P0001'; end if;
  if coalesce(d.wire_instructions, false) then raise exception 'Wire instructions are never sent for signature. Share them with the buyer alone.' using errcode = 'P0001'; end if;
  if lower(coalesce(d.mime_type, '')) <> 'application/pdf' and lower(d.name) not like '%.pdf' then raise exception 'Only a PDF can be sent for signature. Save the document as a PDF and upload it first.' using errcode = 'P0001'; end if;
  if coalesce(p_doc_sha256, '') !~ '^[0-9a-f]{64}$' then raise exception 'The document could not be fingerprinted. Reload the page and try again.' using errcode = 'P0001'; end if;
  if kind = 'alta_buyer' and coalesce(dl.loan_amount, 0) > 0 and not coalesce(p_lender_confirmed, false) then
    raise exception 'Tick "The lender''s closing instructions allow the buyer to e-sign the ALTA" first. If they do not, the buyer signs at closing.' using errcode = 'P0001'; end if;
  if coalesce(cardinality(p_signers), 0) = 0 then raise exception 'Pick at least one person to sign.' using errcode = 'P0001'; end if;
  foreach pid in array p_signers loop
    select * into who from private.esign_people(d.deal_id) x where x.profile_id = pid;
    if not found then raise exception 'Signers must be buyers, sellers or agents on this file who have a portal login.' using errcode = 'P0001'; end if;
    if kind = 'alta_buyer' and who.role <> 'Client-Buyer' then raise exception 'Only the buyers sign the buyer''s ALTA. % is not a buyer on this file.', private.person_name(pid) using errcode = 'P0001'; end if;
    if kind = 'alta_seller' and who.role <> 'Client-Seller' then raise exception 'Only the sellers sign the seller''s ALTA. % is not a seller on this file.', private.person_name(pid) using errcode = 'P0001'; end if;
    if coalesce(btrim(who.email), '') = '' then raise exception '% has no email address, so the signing code cannot be sent. Add their email first.', private.person_name(pid) using errcode = 'P0001'; end if;
    if not private.doc_visible_to(pid, p_doc) then raise exception '% cannot see this document. Change "Who can see it" first.', private.person_name(pid) using errcode = 'P0001'; end if;
    if exists (select 1 from public.signature_signers s join public.signature_requests q on q.id = s.request_id
                where q.document_id = p_doc and q.status = 'requested' and s.profile_id = pid and s.status = 'requested') then
      raise exception '% already has an open signature request for this document.', private.person_name(pid) using errcode = 'P0001'; end if;
  end loop;
  insert into public.signature_requests (deal_id, document_id, provider, envelope_id, message, requested_by, doc_sha256, doc_kind, alta_fingerprint, lender_confirmed)
    values (d.deal_id, p_doc, 'cla', 'cla-' || encode(extensions.gen_random_bytes(6), 'hex'), left(coalesce(p_message, ''), 500), private.effective_uid(),
            p_doc_sha256, kind, nullif(left(coalesce(p_alta_fingerprint, ''), 128), ''), kind = 'alta_buyer' and coalesce(p_lender_confirmed, false))
    returning id into r;
  perform private.esign_event(r, 'requested', 'Sent ' || d.name || ' for signature (document fingerprint ' || p_doc_sha256 || ')'
    || case when kind = 'alta_buyer' and coalesce(p_lender_confirmed, false) then '. Processor confirmed the lender allows an e-signed buyer ALTA.' else '' end);
  foreach pid in array (select array_agg(distinct x) from unnest(p_signers) x) loop
    select dp.* into part from public.deal_participants dp join public.contacts c on c.id = dp.contact_id
     where dp.deal_id = d.deal_id and c.profile_id = pid and dp.role in ('Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent')
     order by (dp.role like 'Client-%') desc limit 1;   -- self-represented: signs as the client
    insert into public.tasks (deal_id, title, description, assigned_role, status, due_date, created_by, kind, participant_id, owner_profile_id, signature_request_id)
      values (d.deal_id, 'Sign: ' || d.name, coalesce(nullif(left(p_message, 500), ''), 'Please review and sign this document.'), part.role, 'todo', current_date + 5,
              private.effective_uid(), 'sign', part.id, pid, r) returning id into t;
    insert into public.signature_signers (request_id, profile_id, role_label, task_id)
      values (r, pid, private.role_text(private.file_roles_of(pid, d.deal_id)), t);
    insert into public.signature_evidence (request_id, profile_id, signer_email)
      values (r, pid, (select lower(btrim(email)) from public.profiles where id = pid));
    perform private.esign_event(r, 'signer_added', private.person_name(pid) || ' asked to sign');
    perform private.notify(array[pid], 'task', d.deal_id, 'Please sign: ' || d.name, '#/deals/' || d.deal_id || '/tasks/' || t);
  end loop;
  perform private.log_activity(d.deal_id, 'signature.requested', 'document', p_doc, 'Signature requested on ' || d.name);
  return r;
end $fn$;

-- one request, as the given person may see it
create or replace function private.esign_json(q public.signature_requests, p_me uuid, p_staff boolean) returns jsonb
language sql stable security definer set search_path to pg_catalog, public as $fn$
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
      where s.request_id = q.id), '[]'::jsonb)) $fn$;

create or replace function private.rpc_esign_list(p_deal uuid) returns jsonb
language plpgsql stable security definer set search_path to pg_catalog, public as $fn$
declare me uuid := private.effective_uid(); staff boolean;
begin
  if not private.can_access_deal(p_deal) then raise exception 'File not found.' using errcode = 'P0001'; end if;
  staff := private.is_staffish();
  return coalesce((select jsonb_agg(private.esign_json(q, me, staff) order by q.requested_at desc) from public.signature_requests q
                    where q.deal_id = p_deal and (staff or exists (select 1 from public.signature_signers s where s.request_id = q.id and s.profile_id = me))), '[]'::jsonb);
end $fn$;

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

create or replace function private.rpc_esign_send_code(p_request uuid, p_user_agent text) returns jsonb
language plpgsql security definer set search_path to pg_catalog, public, extensions as $fn$
declare me uuid := private.effective_uid(); q public.signature_requests; s public.signature_signers; e public.signature_evidence; code text; dl public.deals; docname text;
begin
  if private.is_viewing_as() then raise exception 'View as is read-only. Only the signer can ask for a signing code.' using errcode = '42501'; end if;
  select * into q from public.signature_requests where id = p_request;
  if not found or not private.can_access_deal(q.deal_id) then raise exception 'Signature request not found.' using errcode = 'P0001'; end if;
  select * into s from public.signature_signers where request_id = q.id and profile_id = me for update;
  if not found then raise exception 'Only the person asked to sign can get a signing code.' using errcode = '42501'; end if;
  select * into e from public.signature_evidence where request_id = q.id and profile_id = me for update;   -- one code at a time
  if q.status <> 'requested' or s.status <> 'requested' then raise exception 'This document is no longer waiting for your signature.' using errcode = 'P0001'; end if;
  if coalesce(e.signer_email, '') = '' then raise exception 'There is no email address for you on this file. Please call CLA Title.' using errcode = 'P0001'; end if;
  if e.code_sent_at is not null and e.code_sent_at > now() - interval '60 seconds' then
    raise exception 'A code was just sent. Please wait a minute before asking for another one.' using errcode = 'P0001'; end if;
  if e.code_sends >= 6 then raise exception 'Too many codes were sent for this document. Please call CLA Title.' using errcode = 'P0001'; end if;
  code := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
  update public.signature_evidence
     set code_hash = encode(extensions.digest(code || ':' || q.id::text || ':' || me::text, 'sha256'), 'hex'),
         code_sent_at = now(), code_expires_at = now() + interval '15 minutes', code_sends = code_sends + 1, code_attempts = 0
   where request_id = q.id and profile_id = me;
  select * into dl from public.deals where id = q.deal_id;
  select name into docname from public.documents where id = q.document_id;
  insert into public.outbox (to_profile_id, to_email, to_name, subject, body, deal_id, created_by, kind, template_key)
    values (me, e.signer_email, private.person_name(me), 'Your CLA Title signing code',
            'Your CLA Title signing code is ' || code || '.' || E'\n\n'
            || 'Enter it in the CLA Title portal to sign "' || coalesce(docname, 'your document') || '"'
            || coalesce(' for ' || nullif(btrim(concat_ws(', ', nullif(dl.street, ''), nullif(dl.city, ''))), ''), '') || '. The code works for 15 minutes.' || E'\n\n'
            || 'If you did not ask for this code, do not share it with anyone and call CLA Title at a phone number you already know.',
            q.deal_id, me, 'esign_code', 'esign_code');
  perform private.esign_event(q.id, 'code_sent', 'Signing code emailed to ' || private.esign_mask_email(e.signer_email), p_user_agent);
  return jsonb_build_object('maskedEmail', private.esign_mask_email(e.signer_email), 'expiresAt', now() + interval '15 minutes');
end $fn$;

-- Returns {ok:true, status} or {ok:false, error}. A wrong code is counted, so it is returned, not raised (a raise would undo the count).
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

create or replace function private.rpc_esign_decline(p_request uuid, p_reason text, p_user_agent text) returns void
language plpgsql security definer set search_path to pg_catalog, public as $fn$
declare me uuid := private.effective_uid(); q public.signature_requests; s public.signature_signers; full_name text; docname text; why text := left(btrim(coalesce(p_reason, '')), 500);
begin
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  select * into q from public.signature_requests where id = p_request;
  if not found or not private.can_access_deal(q.deal_id) then raise exception 'Signature request not found.' using errcode = 'P0001'; end if;
  select * into s from public.signature_signers where request_id = q.id and profile_id = me for update;
  if not found then raise exception 'Only the person asked to sign can decline.' using errcode = '42501'; end if;
  if q.status <> 'requested' or s.status <> 'requested' then raise exception 'This document is no longer waiting for your signature.' using errcode = 'P0001'; end if;
  if why = '' then raise exception 'Tell CLA Title what is wrong, so they can fix it.' using errcode = 'P0001'; end if;
  full_name := private.person_name(me);
  select name into docname from public.documents where id = q.document_id;
  update public.signature_signers set status = 'declined' where request_id = q.id and profile_id = me;
  update public.signature_evidence set declined_at = now(), decline_reason = why where request_id = q.id and profile_id = me;
  update public.signature_requests set status = 'declined' where id = q.id;
  perform set_config('cla.sign_rpc', 'on', true);
  update public.tasks set status = 'cancelled' where signature_request_id = q.id and status in ('todo', 'in_progress', 'blocked');
  perform set_config('cla.sign_rpc', 'off', true);
  perform private.esign_event(q.id, 'declined', full_name || ' did not sign: ' || why, p_user_agent);
  perform private.log_activity(q.deal_id, 'signature.declined', 'document', q.document_id, full_name || ' did not sign ' || coalesce(docname, 'a document') || ': ' || why);
  perform private.notify(array[q.requested_by], 'task', q.deal_id, full_name || ' did not sign ' || coalesce(docname, 'a document') || ': ' || left(why, 120), '#/deals/' || q.deal_id || '/documents');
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

create or replace function private.rpc_esign_attach_signed(p_request uuid, p_document uuid) returns void
language plpgsql security definer set search_path to pg_catalog, public as $fn$
declare q public.signature_requests; d public.documents;
begin
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  select * into q from public.signature_requests where id = p_request;
  if not found or not (private.can_access_deal(q.deal_id) and private.is_manager()) then raise exception 'Only the processor, pre-processor or coordinator can save the signed copy.' using errcode = '42501'; end if;
  if q.status <> 'signed' then raise exception 'Not everyone has signed yet.' using errcode = 'P0001'; end if;
  if q.signed_document_id is not null then raise exception 'The signed copy is already saved.' using errcode = 'P0001'; end if;
  select * into d from public.documents where id = p_document;
  if not found or d.deal_id is distinct from q.deal_id then raise exception 'The signed copy must be saved on the same file.' using errcode = 'P0001'; end if;
  update public.signature_requests set signed_document_id = p_document where id = q.id;
  perform private.esign_event(q.id, 'signed_copy_saved', 'Signed copy saved to Documents as ' || d.name);
end $fn$;

-- cancel: now also a declined request; records who and when
create or replace function private.rpc_cancel_signature_request(p_request uuid) returns void
language plpgsql security definer set search_path to pg_catalog, public, extensions as $fn$
declare q public.signature_requests;
begin
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  select * into q from public.signature_requests where id = p_request;
  if not found or not (private.can_access_deal(q.deal_id) and private.is_manager()) then raise exception 'Only the processor or coordinator can cancel a signature request.' using errcode = '42501'; end if;
  if q.status not in ('requested', 'declined') then raise exception 'Only an open or declined request can be cancelled.' using errcode = 'P0001'; end if;
  update public.signature_requests set status = 'cancelled', cancelled_at = now(), cancelled_by = private.effective_uid() where id = p_request;
  update public.tasks set status = 'cancelled' where signature_request_id = p_request and status in ('todo', 'in_progress', 'blocked');
  perform private.esign_event(p_request, 'cancelled', 'Request cancelled by ' || private.person_name(private.effective_uid()));
  perform private.log_activity(q.deal_id, 'signature.cancelled', 'document', q.document_id, 'Signature request cancelled');
end $fn$;

-- Once the signing-code email has gone out (or will not go out), the code in the stored copy is blanked, so nobody reading the
-- outbox later sees it (rule 27 review on PR 603, note 6). Codes also expire after 15 minutes.
create or replace function private.esign_blank_sent_code() returns trigger language plpgsql set search_path to pg_catalog, public as $fn$
begin
  if new.kind = 'esign_code' and new.status in ('sent', 'skipped', 'blocked') and new.status is distinct from old.status then
    new.body := regexp_replace(new.body, 'signing code is [0-9]{6}', 'signing code is ******');
  end if;
  return new;
end $fn$;
drop trigger if exists outbox_esign_blank_code on public.outbox;
create trigger outbox_esign_blank_code before update of status on public.outbox for each row execute function private.esign_blank_sent_code();

-- public wrappers (the browser calls these)
create or replace function public.esign_candidates(p_doc uuid)
returns table (profile_id uuid, name text, role_label text, side text, file_role text, can_see boolean, has_email boolean)
language sql set search_path to pg_catalog, public as $fn$ select * from private.rpc_esign_candidates(p_doc) $fn$;
create or replace function public.esign_request(p_doc uuid, p_signers uuid[], p_message text default '', p_doc_sha256 text default null, p_doc_kind text default 'document',
  p_alta_fingerprint text default null, p_lender_confirmed boolean default false) returns uuid
language plpgsql set search_path to pg_catalog, public as $fn$ begin return private.rpc_esign_request(p_doc, p_signers, p_message, p_doc_sha256, p_doc_kind, p_alta_fingerprint, p_lender_confirmed); end $fn$;
create or replace function public.esign_list(p_deal uuid) returns jsonb
language sql set search_path to pg_catalog, public as $fn$ select private.rpc_esign_list(p_deal) $fn$;
create or replace function public.esign_view(p_request uuid default null, p_task uuid default null) returns jsonb
language sql set search_path to pg_catalog, public as $fn$ select private.rpc_esign_view(p_request, p_task) $fn$;
create or replace function public.esign_send_code(p_request uuid, p_user_agent text default '') returns jsonb
language plpgsql set search_path to pg_catalog, public as $fn$ begin return private.rpc_esign_send_code(p_request, p_user_agent); end $fn$;
create or replace function public.esign_sign(p_request uuid, p_code text, p_typed_name text, p_method text, p_image text, p_adopt boolean, p_user_agent text default '') returns jsonb
language plpgsql set search_path to pg_catalog, public as $fn$ begin return private.rpc_esign_sign(p_request, p_code, p_typed_name, p_method, p_image, p_adopt, p_user_agent); end $fn$;
create or replace function public.esign_decline(p_request uuid, p_reason text, p_user_agent text default '') returns void
language plpgsql set search_path to pg_catalog, public as $fn$ begin perform private.rpc_esign_decline(p_request, p_reason, p_user_agent); end $fn$;
create or replace function public.esign_certificate(p_request uuid) returns jsonb
language sql set search_path to pg_catalog, public as $fn$ select private.rpc_esign_certificate(p_request) $fn$;
create or replace function public.esign_attach_signed(p_request uuid, p_document uuid) returns void
language plpgsql set search_path to pg_catalog, public as $fn$ begin perform private.rpc_esign_attach_signed(p_request, p_document); end $fn$;

-- the demo e-sign is retired (the rollback restores both)
drop function if exists public.request_signature(uuid, uuid[], text);
drop function if exists public.sign_document(uuid, text, boolean);
drop function if exists private.rpc_request_signature(uuid, uuid[], text);
drop function if exists private.rpc_sign_document(uuid, text, boolean);

revoke all on function private.esign_ip() from public, anon, authenticated;
revoke all on function private.esign_event(uuid, text, text, text) from public, anon, authenticated;
revoke all on function private.esign_mask_email(text) from public, anon, authenticated;
revoke all on function private.esign_consented(uuid, uuid) from public, anon, authenticated;
revoke all on function private.esign_people(uuid) from public, anon, authenticated;
revoke all on function private.esign_json(public.signature_requests, uuid, boolean) from public, anon, authenticated;
revoke all on function private.signature_events_frozen() from public, anon, authenticated;
revoke all on function private.esign_blank_sent_code() from public, anon, authenticated;
revoke all on function private.rpc_esign_candidates(uuid) from public, anon;
revoke all on function private.rpc_esign_request(uuid, uuid[], text, text, text, text, boolean) from public, anon;
revoke all on function private.rpc_esign_list(uuid) from public, anon;
revoke all on function private.rpc_esign_view(uuid, uuid) from public, anon;
revoke all on function private.rpc_esign_send_code(uuid, text) from public, anon;
revoke all on function private.rpc_esign_sign(uuid, text, text, text, text, boolean, text) from public, anon;
revoke all on function private.rpc_esign_decline(uuid, text, text) from public, anon;
revoke all on function private.rpc_esign_certificate(uuid) from public, anon;
revoke all on function private.rpc_esign_attach_signed(uuid, uuid) from public, anon;
revoke all on function public.esign_candidates(uuid) from public, anon;
revoke all on function public.esign_request(uuid, uuid[], text, text, text, text, boolean) from public, anon;
revoke all on function public.esign_list(uuid) from public, anon;
revoke all on function public.esign_view(uuid, uuid) from public, anon;
revoke all on function public.esign_send_code(uuid, text) from public, anon;
revoke all on function public.esign_sign(uuid, text, text, text, text, boolean, text) from public, anon;
revoke all on function public.esign_decline(uuid, text, text) from public, anon;
revoke all on function public.esign_certificate(uuid) from public, anon;
revoke all on function public.esign_attach_signed(uuid, uuid) from public, anon;
grant execute on function private.rpc_esign_candidates(uuid), private.rpc_esign_request(uuid, uuid[], text, text, text, text, boolean), private.rpc_esign_list(uuid),
  private.rpc_esign_view(uuid, uuid), private.rpc_esign_send_code(uuid, text), private.rpc_esign_sign(uuid, text, text, text, text, boolean, text),
  private.rpc_esign_decline(uuid, text, text), private.rpc_esign_certificate(uuid), private.rpc_esign_attach_signed(uuid, uuid) to authenticated;
grant execute on function public.esign_candidates(uuid), public.esign_request(uuid, uuid[], text, text, text, text, boolean), public.esign_list(uuid),
  public.esign_view(uuid, uuid), public.esign_send_code(uuid, text), public.esign_sign(uuid, text, text, text, text, boolean, text),
  public.esign_decline(uuid, text, text), public.esign_certificate(uuid), public.esign_attach_signed(uuid, uuid) to authenticated;
commit;
