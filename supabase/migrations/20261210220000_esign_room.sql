-- ESIGN-ROOM: signing that works like DocuSign (John Coester, Dec 10 2026, 4:33-4:54 PM ET: "the signing should act just like docusign or
-- any other signing system"; "when someone gets an email with the link, the link will take them where to sign"; "build that").
--
-- What changes:
--   email    The "please sign" email (ESIGN-2) now carries the signer's own access link https://testportal.clatitle.com/#/sign/<token>
--            instead of a link to the Sign task behind the portal login. The link opens the document with yellow Sign here tags.
--            The token is 32 random bytes (43 url-safe characters). Only its SHA-256 is stored (signature_evidence.access_hash).
--            It works for that one signer and that one request for 30 days, and stops working when they sign or decline, when anyone
--            declines, or when staff cancel the request. Like DocuSign's email authentication, the email itself is the check on this
--            path, so there is no 6-digit code.
--   portal   A signed-in signer who opens their Sign task gets a separate short link (portal_hash, 2 hours) and goes straight in too;
--            the emailed link keeps working.
--   fields   New table signature_fields: where each signer's Sign here / Initial here / Date boxes sit (page, x, y, w, h as fractions of
--            the page). PR 2 lets staff place them. When a signer has none, they get a signature box and a date box at the end of the
--            last page (page 0 = the last page).
--   record   Each signature keeps the adopted name, initials, style, signature and initials pictures, the value of every box, how the
--            signer got in (email link or portal sign-in), IP address and device, and the consent time; every step goes into
--            signature_events (permanent). Consent is given on the signing page (checkbox) and stored as the e_consent agreement.
--   copies   The link is a credential. If the TC-only rule sends the email to a TC instead of the signer, that copy gets the old
--            sign-in link to the Sign task, never the access link. After the email is sent (or skipped / blocked), the link in the
--            stored outbox copy is removed.
--
-- Who can call what:
--   service_esign_room_gate / _open / _doc / _finish / _decline   service role only (the esign-room edge function); signed-out visitors
--                                                                  never read a table or call these directly
--   esign_room_token(task)                                         signed-in signer, for their own Sign task (never "View as")
-- Rule 27: sign-in and who can see what. Reviewed in the PR. TEST only. Never production.
-- Rollback: supabase/rollbacks/20261210220000_esign_room.sql
begin;
set local lock_timeout = '3s';

do $chk$ begin
  if to_regclass('public.signature_evidence') is null or to_regclass('public.signature_events') is null
     or to_regprocedure('private.trg_esign_request_email()') is null or to_regprocedure('private.esign_mail_text(text)') is null
     or to_regprocedure('private.esign_portal_mailbox()') is null or to_regprocedure('private.esign_consented(uuid,uuid)') is null then
    raise exception 'drift: apply 20261209190000_esign_cla.sql and 20261210160000_esign_request_email.sql first'; end if;
end $chk$;

alter table public.signature_evidence
  add column if not exists access_hash text,
  add column if not exists access_expires_at timestamptz,
  add column if not exists portal_hash text,
  add column if not exists portal_expires_at timestamptz,
  add column if not exists signed_via text,
  add column if not exists initials text,
  add column if not exists initials_image text,
  add column if not exists signature_style text,
  add column if not exists field_values jsonb;
alter table public.signature_evidence drop constraint if exists signature_evidence_initials_image_check;
alter table public.signature_evidence add constraint signature_evidence_initials_image_check
  check (initials_image is null or (initials_image like 'data:image/png;base64,%' and char_length(initials_image) <= 200000));
create unique index if not exists signature_evidence_access_hash_key on public.signature_evidence (access_hash) where access_hash is not null;
create unique index if not exists signature_evidence_portal_hash_key on public.signature_evidence (portal_hash) where portal_hash is not null;

create table if not exists public.signature_fields (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.signature_requests (id) on delete cascade,
  profile_id uuid not null,
  kind text not null,
  page integer not null,
  x numeric(6, 4) not null,
  y numeric(6, 4) not null,
  w numeric(6, 4) not null,
  h numeric(6, 4) not null,
  required boolean not null default true,
  created_at timestamptz not null default now(),
  constraint signature_fields_kind_check check (kind in ('signature', 'initial', 'date')),
  constraint signature_fields_page_check check (page between 0 and 2000),
  constraint signature_fields_box_check check (x >= 0 and y >= 0 and w > 0 and h > 0 and x + w <= 1 and y + h <= 1));
create index if not exists signature_fields_request_idx on public.signature_fields (request_id, profile_id);
alter table public.signature_fields enable row level security;
revoke all on table public.signature_fields from public, anon, authenticated;

-- how often one address or one link may be tried: 60 per 15 minutes per key (a hash, never the token itself)
create table if not exists private.esign_room_attempts (bucket text primary key, attempts integer not null, window_start timestamptz not null);
revoke all on table private.esign_room_attempts from public, anon, authenticated;

-- the caller is the service role (the edge function) or the database operator; the request then acts as nobody until a signer is found
create or replace function private.assert_esign_service() returns void
language plpgsql security definer set search_path = pg_catalog as $fn$
declare jwt_role text := coalesce(auth.jwt() ->> 'role', '');
begin
  if jwt_role is distinct from 'service_role' and not (jwt_role = '' and session_user in ('postgres', 'supabase_admin')) then
    raise exception 'This signing link is not valid.' using errcode = '42501'; end if;
  perform set_config('request.jwt.claim.sub', '', true);
end $fn$;

-- act as the signer for the rest of this call (the activity log, notices, the task and the signing record name them)
create or replace function private.esign_act_as(p_profile uuid) returns void
language sql security definer set search_path = pg_catalog as $fn$
  select set_config('request.jwt.claim.sub', p_profile::text, true), set_config('request.jwt.claim.role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_profile, 'role', 'authenticated')::text, true) $fn$;

create or replace function private.esign_room_gate(p_key text) returns boolean
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare n integer;
begin
  perform private.assert_esign_service();
  if p_key is null or length(p_key) < 16 or length(p_key) > 128 then return false; end if;
  insert into private.esign_room_attempts as a (bucket, attempts, window_start) values (p_key, 1, now())
  on conflict (bucket) do update set
    attempts = case when a.window_start < now() - interval '15 minutes' then 1 else a.attempts + 1 end,
    window_start = case when a.window_start < now() - interval '15 minutes' then now() else a.window_start end
  returning attempts into n;
  return n <= 60;
end $fn$;

create or replace function private.esign_new_token() returns text language sql volatile set search_path = pg_catalog, extensions as $fn$
  select rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=') $fn$;
create or replace function private.esign_token_hash(p_token text) returns text language sql immutable set search_path = pg_catalog, extensions as $fn$
  select encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') $fn$;

-- a new emailed link for one signer (30 days); returns the token, which is never stored
create or replace function private.esign_room_issue(p_request uuid, p_profile uuid) returns text
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare tok text := private.esign_new_token();
begin
  update public.signature_evidence set access_hash = private.esign_token_hash(tok), access_expires_at = now() + interval '30 days'
   where request_id = p_request and profile_id = p_profile;
  if not found then return null; end if;
  return tok;
end $fn$;

-- which signer a link belongs to and whether it can still be used: ready, signed, declined, cancelled, expired or invalid
create or replace function private.esign_room_find(p_token text, out request_id uuid, out profile_id uuid, out via text, out state text)
language plpgsql stable security definer set search_path = pg_catalog, public as $fn$
declare th text; e public.signature_evidence; q public.signature_requests; s public.signature_signers; exp timestamptz;
begin
  state := 'invalid';
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{43}$' then return; end if;
  th := private.esign_token_hash(p_token);
  select * into e from public.signature_evidence x where x.access_hash = th;
  if found then via := 'email link'; exp := e.access_expires_at;
  else select * into e from public.signature_evidence x where x.portal_hash = th; if not found then return; end if; via := 'portal sign-in'; exp := e.portal_expires_at; end if;
  request_id := e.request_id; profile_id := e.profile_id;
  select * into q from public.signature_requests r where r.id = e.request_id;
  select * into s from public.signature_signers z where z.request_id = e.request_id and z.profile_id = e.profile_id;
  if q.id is null or s.request_id is null or q.provider <> 'cla' then state := 'invalid';
  elsif s.status = 'signed' then state := 'signed';
  elsif s.status = 'declined' then state := 'declined';
  elsif q.status <> 'requested' then state := 'cancelled';
  elsif exp is null or exp < now() then state := 'expired';
  else state := 'ready'; end if;
end $fn$;

-- the boxes one signer fills: the ones staff placed, or a signature and a date box at the end of the last page (one row per signer)
create or replace function private.esign_room_fields(p_request uuid, p_profile uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $fn$
declare res jsonb; n integer; i integer; row_h numeric; y numeric;
begin
  select jsonb_agg(jsonb_build_object('id', f.id::text, 'kind', f.kind, 'page', f.page, 'x', f.x, 'y', f.y, 'w', f.w, 'h', f.h, 'required', f.required)
                   order by f.page, f.y, f.x) into res
    from public.signature_fields f where f.request_id = p_request and f.profile_id = p_profile;
  if res is not null then return res; end if;
  select count(*), count(*) filter (where z.role_label < s.role_label or (z.role_label = s.role_label and z.profile_id < s.profile_id))
    into n, i from public.signature_signers z, public.signature_signers s
   where z.request_id = p_request and s.request_id = p_request and s.profile_id = p_profile;
  n := greatest(n, 1); row_h := least(0.1, 0.36 / n); y := round(least(0.9, 1 - 0.08 - (n - i) * row_h), 4);
  return jsonb_build_array(
    jsonb_build_object('id', 'default-signature', 'kind', 'signature', 'page', 0, 'x', 0.08, 'y', y, 'w', 0.30, 'h', 0.055, 'required', true),
    jsonb_build_object('id', 'default-date', 'kind', 'date', 'page', 0, 'x', 0.62, 'y', round(y + 0.015, 4), 'w', 0.18, 'h', 0.035, 'required', true));
end $fn$;

create or replace function private.esign_room_event(p_request uuid, p_profile uuid, p_event text, p_detail text, p_ip text, p_ua text) returns void
language sql security definer set search_path = pg_catalog, public as $fn$
  insert into public.signature_events (request_id, profile_id, event, detail, ip, user_agent)
  values (p_request, p_profile, p_event, left(coalesce(p_detail, ''), 500), left(coalesce(p_ip, ''), 64), left(coalesce(p_ua, ''), 300)) $fn$;

create or replace function private.esign_room_open(p_token text, p_ip text, p_ua text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare f record; q public.signature_requests; s public.signature_signers; e public.signature_evidence; dl public.deals; nm text;
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.state <> 'ready' then
    return jsonb_build_object('status', f.state, 'signedAt', case when f.state = 'signed' then (select signed_at from public.signature_signers z where z.request_id = f.request_id and z.profile_id = f.profile_id) end,
      'docName', case when f.state in ('signed', 'declined') then (select d.name from public.signature_requests r join public.documents d on d.id = r.document_id where r.id = f.request_id) end);
  end if;
  select * into q from public.signature_requests where id = f.request_id;
  select * into s from public.signature_signers z where z.request_id = q.id and z.profile_id = f.profile_id;
  select * into e from public.signature_evidence x where x.request_id = q.id and x.profile_id = f.profile_id;
  if not private.doc_visible_to(f.profile_id, q.document_id) then return jsonb_build_object('status', 'cancelled'); end if;
  select * into dl from public.deals where id = q.deal_id;
  nm := private.person_name(f.profile_id);
  -- one "opened" line per signer per 10 minutes is enough for the record
  if not exists (select 1 from public.signature_events v where v.request_id = q.id and v.profile_id = f.profile_id and v.event = 'link_opened' and v.at > now() - interval '10 minutes') then
    perform private.esign_room_event(q.id, f.profile_id, 'link_opened', nm || ' opened the signing page (' || f.via || ')', p_ip, p_ua); end if;
  return jsonb_build_object('status', 'ready', 'access', case when f.via = 'email link' then 'email' else 'portal' end,
    'docName', (select name from public.documents where id = q.document_id), 'docKind', q.doc_kind,
    'fileNumber', coalesce(dl.file_number, ''),
    'property', btrim(concat_ws(', ', nullif(dl.street, ''), nullif(dl.city, ''), nullif(btrim(concat_ws(' ', dl.state, dl.zip)), ''))),
    'requestedByName', private.person_name(q.requested_by), 'requestedAt', q.requested_at, 'message', q.message,
    'signer', jsonb_build_object('name', nm, 'initials', upper(left(regexp_replace(initcap(nm), '[^A-Z]', '', 'g'), 4)), 'roleLabel', s.role_label,
                                 'maskedEmail', private.esign_mask_email(e.signer_email), 'consentAt', private.esign_consented(q.deal_id, f.profile_id)),
    'fields', private.esign_room_fields(q.id, f.profile_id),
    'others', coalesce((select jsonb_agg(jsonb_build_object('name', private.person_name(z.profile_id), 'status', z.status) order by private.person_name(z.profile_id))
                          from public.signature_signers z where z.request_id = q.id and z.profile_id <> f.profile_id), '[]'::jsonb));
end $fn$;

-- the stored file of the document for a usable link (the edge function turns it into a 60-second download link)
create or replace function private.esign_room_doc(p_token text) returns text
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare f record; q public.signature_requests; d public.documents;
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.state <> 'ready' then return null; end if;
  select * into q from public.signature_requests where id = f.request_id;
  select * into d from public.documents where id = q.document_id;
  if d.id is null or coalesce(d.wire_instructions, false) or not private.doc_visible_to(f.profile_id, d.id) then return null; end if;
  return d.storage_path;
end $fn$;

create or replace function private.esign_room_finish(p_token text, p jsonb, p_ip text, p_ua text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, extensions as $fn$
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
  if exists (select 1 from jsonb_array_elements(fields) x where x ->> 'kind' = 'initial') then
    if ini = '' or inimg is null or inimg not like 'data:image/png;base64,%' or char_length(inimg) < 200 or char_length(inimg) > 200000 then
      raise exception 'Your initials did not come through. Press an Initial here tag and adopt them again.' using errcode = 'P0001'; end if;
  else inimg := null; end if;
  for fld in select * from jsonb_array_elements(fields) loop
    v := vals ->> (fld ->> 'id');
    if v is null or btrim(v) = '' then
      if (fld ->> 'required')::boolean then raise exception 'Some required fields are still empty. Press Next to go to them.' using errcode = 'P0001'; end if;
      continue; end if;
    if fld ->> 'kind' = 'date' then v := left(btrim(v), 20); else v := fld ->> 'kind'; end if;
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
end $fn$;

create or replace function private.esign_room_decline(p_token text, p_reason text, p_ip text, p_ua text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $fn$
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
end $fn$;

-- a signed-in signer on their own Sign task: a short link (2 hours) to the same signing page; the emailed link keeps working
create or replace function private.rpc_esign_room_token(p_task uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare me uuid := private.effective_uid(); s public.signature_signers; q public.signature_requests; tok text;
begin
  if me is null then raise exception 'Please sign in.' using errcode = '42501'; end if;
  if private.is_viewing_as() then raise exception 'View as is read-only. Only the signer can sign.' using errcode = '42501'; end if;
  select * into s from public.signature_signers where task_id = p_task and profile_id = me;
  if not found then raise exception 'Only the person asked to sign can open the signing page. Agents and CLA staff cannot sign for them.' using errcode = '42501'; end if;
  select * into q from public.signature_requests where id = s.request_id;
  if s.status <> 'requested' or q.status <> 'requested' then
    return jsonb_build_object('token', null, 'status', case when s.status in ('signed', 'declined') then s.status else 'cancelled' end); end if;
  tok := private.esign_new_token();
  update public.signature_evidence set portal_hash = private.esign_token_hash(tok), portal_expires_at = now() + interval '2 hours'
   where request_id = s.request_id and profile_id = me;
  if not found then raise exception 'Signature request not found.' using errcode = 'P0001'; end if;
  return jsonb_build_object('token', tok, 'status', 'ready');
end $fn$;

-- THE "PLEASE SIGN" EMAIL now carries the access link. It is queued when the signer's evidence row is made (esign_request adds the Sign task,
-- the signer row and then the evidence row), so the link's hash has somewhere to live. Same rules as ESIGN-2 otherwise.
create or replace function private.trg_esign_room_email() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, extensions as $fn$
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
end $fn$;
drop trigger if exists signature_signers_request_email on public.signature_signers;
drop trigger if exists signature_evidence_request_email on public.signature_evidence;
create trigger signature_evidence_request_email after insert on public.signature_evidence for each row execute function private.trg_esign_room_email();

-- the access link is only for the signer: a copy addressed to anyone else (the TC-only rule's copy to a TC) gets the sign-in link instead.
-- Named to run after outbox_tc_only (same-kind triggers run in name order).
create or replace function private.trg_esign_link_only_signer() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $fn$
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
end $fn$;
drop trigger if exists outbox_zz_esign_link_only_signer on public.outbox;
create trigger outbox_zz_esign_link_only_signer before insert on public.outbox for each row execute function private.trg_esign_link_only_signer();

-- once the email has gone out (or will not), the link is removed from the stored copy, so nobody reading the outbox later can use it
create or replace function private.esign_blank_sent_link() returns trigger language plpgsql set search_path to pg_catalog, public as $fn$
begin
  if new.template_key = 'esign_request' and new.status in ('sent', 'skipped', 'blocked') and new.status is distinct from old.status then
    new.body := regexp_replace(new.body, '#/sign/[A-Za-z0-9_-]{43}', '#/sign/(link removed from this copy after sending)', 'g');
  end if;
  return new;
end $fn$;
drop trigger if exists outbox_esign_blank_link on public.outbox;
create trigger outbox_esign_blank_link before update of status on public.outbox for each row execute function private.esign_blank_sent_link();

-- service-role wrappers (the esign-room edge function calls these)
create or replace function public.service_esign_room_gate(p_key text) returns boolean language plpgsql security invoker set search_path = pg_catalog as $fn$
begin return private.esign_room_gate(p_key); end $fn$;
create or replace function public.service_esign_room_open(p_token text, p_ip text default '', p_user_agent text default '') returns jsonb language plpgsql security invoker set search_path = pg_catalog as $fn$
begin return private.esign_room_open(p_token, p_ip, p_user_agent); end $fn$;
create or replace function public.service_esign_room_doc(p_token text) returns text language plpgsql security invoker set search_path = pg_catalog as $fn$
begin return private.esign_room_doc(p_token); end $fn$;
create or replace function public.service_esign_room_finish(p_token text, p jsonb, p_ip text default '', p_user_agent text default '') returns jsonb language plpgsql security invoker set search_path = pg_catalog as $fn$
begin return private.esign_room_finish(p_token, p, p_ip, p_user_agent); end $fn$;
create or replace function public.service_esign_room_decline(p_token text, p_reason text, p_ip text default '', p_user_agent text default '') returns jsonb language plpgsql security invoker set search_path = pg_catalog as $fn$
begin return private.esign_room_decline(p_token, p_reason, p_ip, p_user_agent); end $fn$;
-- signed-in wrapper
create or replace function public.esign_room_token(p_task uuid) returns jsonb language plpgsql set search_path = pg_catalog, public as $fn$
begin return private.rpc_esign_room_token(p_task); end $fn$;

revoke all on function private.assert_esign_service(), private.esign_act_as(uuid), private.esign_room_gate(text), private.esign_new_token(), private.esign_token_hash(text),
  private.esign_room_issue(uuid, uuid), private.esign_room_find(text), private.esign_room_fields(uuid, uuid), private.esign_room_event(uuid, uuid, text, text, text, text),
  private.esign_room_open(text, text, text), private.esign_room_doc(text), private.esign_room_finish(text, jsonb, text, text), private.esign_room_decline(text, text, text, text),
  private.rpc_esign_room_token(uuid), private.trg_esign_room_email(), private.trg_esign_link_only_signer(), private.esign_blank_sent_link() from public, anon, authenticated;
revoke all on function public.service_esign_room_gate(text), public.service_esign_room_open(text, text, text), public.service_esign_room_doc(text),
  public.service_esign_room_finish(text, jsonb, text, text), public.service_esign_room_decline(text, text, text, text) from public, anon, authenticated;
revoke all on function public.esign_room_token(uuid) from public, anon;
grant execute on function public.esign_room_token(uuid) to authenticated;
grant execute on function private.rpc_esign_room_token(uuid) to authenticated;
do $g$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant usage on schema private to service_role;
    grant execute on function private.assert_esign_service(), private.esign_room_gate(text), private.esign_room_open(text, text, text), private.esign_room_doc(text),
      private.esign_room_finish(text, jsonb, text, text), private.esign_room_decline(text, text, text, text) to service_role;
    grant execute on function public.service_esign_room_gate(text), public.service_esign_room_open(text, text, text), public.service_esign_room_doc(text),
      public.service_esign_room_finish(text, jsonb, text, text), public.service_esign_room_decline(text, text, text, text) to service_role;
  end if;
end $g$;

-- self-check: signed-out visitors cannot call anything new, signed-in users only get their own short link
do $self$ begin
  if has_function_privilege('anon', 'public.service_esign_room_open(text,text,text)', 'execute')
     or has_function_privilege('authenticated', 'public.service_esign_room_open(text,text,text)', 'execute')
     or has_function_privilege('authenticated', 'public.service_esign_room_finish(text,jsonb,text,text)', 'execute')
     or has_function_privilege('authenticated', 'public.service_esign_room_doc(text)', 'execute')
     or has_function_privilege('anon', 'public.esign_room_token(uuid)', 'execute')
     or has_function_privilege('authenticated', 'private.esign_room_open(text,text,text)', 'execute')
     or has_table_privilege('authenticated', 'public.signature_fields', 'select') or has_table_privilege('anon', 'public.signature_fields', 'select')
     or has_table_privilege('anon', 'public.signature_evidence', 'select') then
    raise exception 'self-check: a signed-out or signed-in user can reach an e-sign room function or table directly'; end if;
end $self$;

commit;
