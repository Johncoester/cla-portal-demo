-- ESIGN-SITE-1: the CLA e-sign site (esign.clatitle.com), a stand-alone signing site on the portal's own e-sign engine.
-- Asked by John Coester, Dec 15 2026 (chat with Claude): "Can we build a separate portal ... used for signing outside of the portal";
-- then "Users will be set up through their email addresses. Documents will be sent through their emails. I will invite users ...
-- Example would be HR ... Documents will be saved at their user level. Admins should be able to see all documents."
--
-- What it adds:
--   * E-sign users: an e-sign admin invites a person by email (a new login, role Outside user) or adds an existing portal login.
--     E-sign admins are their own list (John Dec 15 2026: "Only me, plus anyone I add"), NOT the portal's admins: HR files, hiring
--     papers and NDAs. It starts with John (jcoester@clatitle.com). "View as" never reaches the site.
--     private.esign_site_users (who may use the site), private.esign_site_invites (one-time invite links, hashed).
--   * Documents with no order: public.documents rows with deal_id and folder_id empty and storage_path 'esign/<owner>/<id>/<file>.pdf'
--     in the deal-documents bucket. Only the owner (the user who uploaded or sent it) and Admins can read them: a RESTRICTIVE policy
--     on public.documents and on storage.objects, so the portal's own document rules (staff read everything) never reach them.
--   * Signing requests with no order: signature_requests.deal_id may be empty. Every signer is an outside recipient (name + email)
--     who signs through their own emailed link, the same signing room, consent, evidence, certificate and completed copy as the portal.
--   * The "please sign" and "completed" emails leave out the file number and property when there is no order. The completed copy is
--     saved to esign/<sender>/<id>/completed.pdf (the esign-room edge function reads 'siteFolder' from service_esign_done_data).
--   * The invite email (template esign_site_invite) and the accept-invite edge function's new kind 'esign'.
-- Functions for the site (signed in, role authenticated): esign_site_me, esign_site_add_document, esign_site_send, esign_site_overview,
-- esign_site_cancel, esign_site_certificate, esign_site_users, esign_site_invite, esign_site_remove_user, esign_site_revoke_invite.
-- Portal requests (with an order) work exactly as before: every changed function keeps its body for them.
begin;
set local lock_timeout = '3s';   -- Grok's rule 27 review: never queue behind long reads on documents, outbox or signature_requests

-- 1. requests and documents with no order
alter table public.signature_requests alter column deal_id drop not null;
alter table public.documents drop constraint if exists documents_library_needs_folder;
alter table public.documents add constraint documents_library_needs_folder
  check (deal_id is not null or folder_id is not null or (storage_path like 'esign/%' and deal_id is null and folder_id is null)) not valid;
alter table public.documents validate constraint documents_library_needs_folder;   -- checked under a lighter lock than the add

-- 2. who may use the site, and the invites
create table if not exists private.esign_site_users (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  added_by uuid,
  added_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid);
alter table private.esign_site_users add column if not exists is_admin boolean not null default false;
alter table private.esign_site_users enable row level security;
revoke all on table private.esign_site_users from public, anon, authenticated;

create table if not exists private.esign_site_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and char_length(email) <= 254),
  first_name text not null check (char_length(btrim(first_name)) between 1 and 60),
  last_name text not null default '' check (char_length(last_name) <= 60),
  token_hash text unique,
  invited_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz,
  accepted_profile uuid,
  revoked_at timestamptz);
create index if not exists esign_site_invites_email_idx on private.esign_site_invites (lower(email));
alter table private.esign_site_invites enable row level security;
revoke all on table private.esign_site_invites from public, anon, authenticated;

-- 3. helpers
-- a CLA e-sign site document: no order, kept under esign/. Re-review on PR 662: told apart by its path and the missing order only, never by
-- folder_id (a signed-in user may change folder_id, which used to turn a site document back into an ordinary one); the guard trigger below
-- also refuses moving a site document into a folder or an order.
create or replace function private.esign_site_doc(p_doc uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select exists (select 1 from public.documents d where d.id = p_doc and d.deal_id is null and d.storage_path like 'esign/%') $fn$;

-- who is asking: the signed-in person, never someone shown through the portal's "View as" (a Super admin viewing as John must not see
-- John's NDAs). While a two-step code is owed, private.effective_uid() is itself null (it checks private.mfa_blocked), so this is null too.
create or replace function private.esign_site_uid() returns uuid
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select case when private.is_viewing_as() then null else private.effective_uid() end $fn$;

create or replace function private.esign_site_member(p_profile uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select p_profile is not null and exists (select 1 from private.esign_site_users u join public.profiles p on p.id = u.profile_id
     where u.profile_id = p_profile and u.removed_at is null and p.status = 'active') $fn$;

-- e-sign admins (their own list, not the portal's admins) see everyone's documents and manage users
create or replace function private.esign_site_admin() returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select exists (select 1 from private.esign_site_users u join public.profiles p on p.id = u.profile_id
     where u.profile_id = private.esign_site_uid() and u.is_admin and u.removed_at is null and p.status = 'active') $fn$;

-- the first e-sign admin: John
insert into private.esign_site_users (profile_id, is_admin)
  select p.id, true from public.profiles p where lower(btrim(p.email)) = 'jcoester@clatitle.com' and p.status = 'active'
  order by p.id limit 1
on conflict (profile_id) do update set is_admin = true, removed_at = null, removed_by = null;

-- a site document is readable by the person who owns it and by Admins; any other document is left to the portal's own rules
create or replace function private.esign_site_doc_ok(p_doc uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select not private.esign_site_doc(p_doc)
      or private.esign_site_admin()
      or exists (select 1 from public.documents d where d.id = p_doc and d.uploaded_by = private.esign_site_uid()) $fn$;

create or replace function private.esign_site_object_ok(p_name text) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select private.esign_site_admin()
      or exists (select 1 from public.documents d where d.storage_path = p_name and d.deal_id is null
                  and d.uploaded_by = private.esign_site_uid()) $fn$;

-- a site upload goes in the uploader's own folder: esign/<me>/<new id>/<file>.pdf
create or replace function private.esign_site_upload_ok(p_name text) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select not private.is_viewing_as() and private.esign_site_member(private.esign_site_uid())
     and split_part(p_name, '/', 1) = 'esign' and split_part(p_name, '/', 2) = private.esign_site_uid()::text
     and split_part(p_name, '/', 3) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and split_part(p_name, '/', 4) ~* '^[^/]{1,200}\.pdf$' and split_part(p_name, '/', 5) = '' $fn$;

create or replace function private.esign_site_request_ok(p_request uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select exists (select 1 from public.signature_requests q where q.id = p_request and q.deal_id is null and private.esign_site_doc(q.document_id)
                  and (q.requested_by = private.esign_site_uid() or private.esign_site_admin())) $fn$;

-- 4. row rules: the portal's document rules never open a site document to anyone but its owner and Admins
-- the cheap tests come first, so an order's document never calls the function (Grok's review: speed)
drop policy if exists documents_esign_site_owner on public.documents;
create policy documents_esign_site_owner on public.documents as restrictive for select to authenticated
  using (deal_id is not null or storage_path is null or storage_path not like 'esign/%' or private.esign_site_doc_ok(id));
-- Re-review on PR 662 (blocker): changes too, not only reads. Signed-in users may update some documents columns (folder_id, visibility,
-- doc_type, description, wire_instructions) and the portal's documents_update rule lets staff through, so: only the owner or an e-sign
-- admin may change or delete a site document, and nobody signed in may add a row under esign/ (only the site's own SECURITY DEFINER
-- functions do that; they run as the table owner, which these rules do not cover). Plain column tests first, the person once per query.
drop policy if exists documents_esign_site_update on public.documents;
create policy documents_esign_site_update on public.documents as restrictive for update to authenticated
  using (deal_id is not null or storage_path is null or storage_path not like 'esign/%'
         or uploaded_by = (select private.esign_site_uid()) or (select private.esign_site_admin()))
  with check (deal_id is not null or storage_path is null or storage_path not like 'esign/%'
         or uploaded_by = (select private.esign_site_uid()) or (select private.esign_site_admin()));
drop policy if exists documents_esign_site_delete on public.documents;
create policy documents_esign_site_delete on public.documents as restrictive for delete to authenticated
  using (deal_id is not null or storage_path is null or storage_path not like 'esign/%'
         or uploaded_by = (select private.esign_site_uid()) or (select private.esign_site_admin()));
drop policy if exists documents_esign_site_insert on public.documents;
create policy documents_esign_site_insert on public.documents as restrictive for insert to authenticated
  with check (storage_path is null or storage_path not like 'esign/%');
-- and for everyone (the owner, Admins, the service role, the functions): a site document never moves into a folder or an order, and no
-- document's path is changed into esign/. A new esign/ row has no order and no folder.
create or replace function private.esign_site_doc_guard() returns trigger
language plpgsql set search_path = pg_catalog, public as $fn$
begin
  if tg_op = 'UPDATE' then
    if old.deal_id is null and old.storage_path like 'esign/%'
       and (new.folder_id is distinct from old.folder_id or new.deal_id is distinct from old.deal_id or new.storage_path is distinct from old.storage_path) then
      raise exception 'A CLA e-sign document cannot be moved to a file or a folder.' using errcode = '42501';
    end if;
    if new.storage_path like 'esign/%' and new.storage_path is distinct from old.storage_path then
      raise exception 'This document cannot be moved there.' using errcode = '42501';
    end if;
  elsif new.storage_path like 'esign/%' and (new.deal_id is not null or new.folder_id is not null) then
    raise exception 'A CLA e-sign document cannot be added to a file or a folder.' using errcode = '42501';
  end if;
  return new;
end $fn$;
revoke all on function private.esign_site_doc_guard() from public, anon, authenticated;
drop trigger if exists documents_esign_site_guard on public.documents;
create trigger documents_esign_site_guard before insert or update of folder_id, deal_id, storage_path on public.documents
  for each row execute function private.esign_site_doc_guard();
-- a site request, its signers and its activity lines are no one's but the sender's and Admins' (Grok's rule 27 review: portal staff could
-- otherwise read who signs what through signature_requests / signature_signers / activity_log, because can_access_deal(null) is true for staff)
create or replace function private.esign_site_signers_ok(p_request uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select exists (select 1 from public.signature_requests q where q.id = p_request and q.deal_id is not null) or private.esign_site_request_ok(p_request) $fn$;
drop policy if exists signature_requests_esign_site on public.signature_requests;
create policy signature_requests_esign_site on public.signature_requests as restrictive for select to authenticated
  using (deal_id is not null or private.esign_site_request_ok(id));
drop policy if exists signature_signers_esign_site on public.signature_signers;
create policy signature_signers_esign_site on public.signature_signers as restrictive for select to authenticated
  using (private.esign_site_signers_ok(request_id));
do $al$ begin
  if to_regclass('public.activity_log') is not null then
    execute 'drop policy if exists activity_log_esign_site on public.activity_log';
    execute 'create policy activity_log_esign_site on public.activity_log as restrictive for select to authenticated
      using (deal_id is not null or entity is distinct from ''document'' or entity_id is null or private.esign_site_doc_ok(entity_id))';
  end if;
end $al$;
drop policy if exists esign_site_objects_read on storage.objects;
create policy esign_site_objects_read on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'deal-documents' or split_part(name, '/', 1) <> 'esign' or private.esign_site_object_ok(name));
drop policy if exists esign_site_objects_insert on storage.objects;
create policy esign_site_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'deal-documents' and private.esign_site_upload_ok(name));

-- 5. the site's own functions
create or replace function private.rpc_esign_site_me() returns jsonb
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select jsonb_build_object('member', private.esign_site_member(private.esign_site_uid()), 'admin', private.esign_site_admin(),
    'id', p.id, 'firstName', p.first_name, 'lastName', p.last_name, 'email', lower(p.email), 'viewingAs', private.is_viewing_as())
  from public.profiles p where p.id = private.esign_site_uid() $fn$;

-- after the PDF is uploaded to esign/<me>/<id>/<file>.pdf: the document row, owned by the uploader
create or replace function private.rpc_esign_site_add_document(p_id uuid, p_name text, p_path text, p_size bigint, p_sha256 text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare me uuid := private.esign_site_uid(); nm text;
begin
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  if not private.esign_site_member(me) then raise exception 'You do not have access to CLA e-sign. Ask an administrator to invite you.' using errcode = '42501'; end if;
  nm := left(regexp_replace(btrim(coalesce(p_name, '')), '[\\/[:cntrl:]]', '-', 'g'), 200);
  if nm = '' or nm !~* '\.pdf$' then raise exception 'Only a PDF can be sent for signature. Save the document as a PDF first.' using errcode = 'P0001'; end if;
  if p_id is null or coalesce(p_path, '') !~ ('^esign/' || me::text || '/' || p_id::text || '/[^/]{1,200}\.[Pp][Dd][Ff]$') then
    raise exception 'The document could not be saved. Try the upload again.' using errcode = 'P0001'; end if;
  if coalesce(p_size, 0) <= 0 or p_size > 52428800 then raise exception 'The PDF must be smaller than 50 MB.' using errcode = 'P0001'; end if;
  if coalesce(p_sha256, '') !~ '^[0-9a-f]{64}$' then raise exception 'The document could not be fingerprinted. Try the upload again.' using errcode = 'P0001'; end if;
  insert into public.documents (id, deal_id, folder_id, name, description, mime_type, size_bytes, storage_path, visibility, uploaded_by, doc_type)
    values (p_id, null, null, nm, left('CLA e-sign document. SHA-256 ' || p_sha256 || '.', 500), 'application/pdf', p_size, p_path, 'staff', me, 'E-sign');
  return jsonb_build_object('id', p_id, 'name', nm, 'path', p_path);
end $fn$;

-- send a site document for signature: every recipient is a name and an email, each signs through their own emailed link
create or replace function private.rpc_esign_site_send(p_doc uuid, p_recipients jsonb, p_message text, p_doc_sha256 text, p_fields jsonb, p_signing_order boolean) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, extensions as $fn$
declare me uuid := private.esign_site_uid(); d public.documents; ordered boolean := coalesce(p_signing_order, false);
        r uuid; rec jsonb; fld jsonb; n integer; v_ref text; v_nm text; v_em text; v_ord integer; sid uuid;
        recs jsonb := '[]'::jsonb; refs text[] := '{}'; emails text[] := '{}'; ords integer[] := '{}'; idmap jsonb := '{}'::jsonb;
        boxes jsonb := '[]'::jsonb; k text; pg integer; bx numeric; by_ numeric; bw numeric; bh numeric; lbl text; req boolean; missing text;
begin
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  if not private.esign_site_member(me) then raise exception 'You do not have access to CLA e-sign. Ask an administrator to invite you.' using errcode = '42501'; end if;
  select * into d from public.documents where id = p_doc;
  if not found or not private.esign_site_doc(p_doc) or d.uploaded_by is distinct from me then raise exception 'Document not found.' using errcode = 'P0001'; end if;
  if coalesce(d.wire_instructions, false) then raise exception 'Wire instructions are never sent for signature.' using errcode = 'P0001'; end if;
  if coalesce(p_doc_sha256, '') !~ '^[0-9a-f]{64}$' then raise exception 'The document could not be fingerprinted. Reload the page and try again.' using errcode = 'P0001'; end if;
  if p_recipients is null or jsonb_typeof(p_recipients) <> 'array' or jsonb_array_length(p_recipients) = 0 then
    raise exception 'Add at least one recipient: place a Sign here box and pick who signs it.' using errcode = 'P0001'; end if;
  n := jsonb_array_length(p_recipients);
  if n > 20 then raise exception 'Use at most 20 recipients on one document.' using errcode = 'P0001'; end if;
  for rec in select * from jsonb_array_elements(p_recipients) loop
    if jsonb_typeof(rec) <> 'object' then raise exception 'A recipient could not be read. Add them again.' using errcode = 'P0001'; end if;
    v_ref := left(btrim(coalesce(rec ->> 'ref', '')), 40);
    if v_ref = '' or v_ref = any (refs) then raise exception 'A recipient could not be read. Add them again.' using errcode = 'P0001'; end if;
    v_nm := left(regexp_replace(btrim(coalesce(rec ->> 'name', '')), '\s+', ' ', 'g'), 80); v_em := lower(btrim(coalesce(rec ->> 'email', '')));
    if char_length(v_nm) < 2 then raise exception 'Every recipient needs a name of at least 2 letters.' using errcode = 'P0001'; end if;
    if v_em !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_em) > 254 then
      raise exception '% has no valid email address, so the signing link cannot be sent. Add their email first.', v_nm using errcode = 'P0001'; end if;
    if v_em = any (emails) then raise exception '% is on this document twice. Use one recipient per person.', v_nm using errcode = 'P0001'; end if;
    if exists (select 1 from public.signature_evidence e join public.signature_signers s on s.request_id = e.request_id and s.profile_id = e.profile_id
                 join public.signature_requests q on q.id = e.request_id
                where q.document_id = p_doc and q.status = 'requested' and s.status = 'requested' and e.signer_email = v_em) then
      raise exception '% already has an open signature request for this document.', v_nm using errcode = 'P0001'; end if;
    v_ord := null;
    if ordered then
      begin v_ord := (rec ->> 'order')::integer; exception when others then v_ord := null; end;
      if v_ord is null or v_ord < 1 or v_ord > n or v_ord = any (ords) then
        raise exception 'Give everyone a different place in the signing order, from 1 to %.', n using errcode = 'P0001'; end if;
      ords := ords || v_ord;
    end if;
    refs := refs || v_ref; emails := emails || v_em;
    recs := recs || jsonb_build_array(jsonb_build_object('ref', v_ref, 'name', v_nm, 'email', v_em, 'ord', v_ord, 'i', jsonb_array_length(recs)));
  end loop;

  -- the boxes: the same rules as the portal's Send for signature
  if p_fields is not null and jsonb_typeof(p_fields) <> 'array' then raise exception 'A field could not be read. Place it again.' using errcode = 'P0001'; end if;
  p_fields := coalesce(p_fields, '[]'::jsonb);
  if jsonb_array_length(p_fields) > 60 then raise exception 'Use at most 60 fields.' using errcode = 'P0001'; end if;
  for fld in select * from jsonb_array_elements(p_fields) loop
    begin
      v_ref := fld ->> 'signer'; k := fld ->> 'kind'; pg := (fld ->> 'page')::integer;
      bx := (fld ->> 'x')::numeric; by_ := (fld ->> 'y')::numeric; bw := (fld ->> 'w')::numeric; bh := (fld ->> 'h')::numeric;
      req := coalesce((fld ->> 'required')::boolean, true);
    exception when others then raise exception 'A field could not be read. Place it again.' using errcode = 'P0001';
    end;
    if v_ref is null or not (v_ref = any (refs)) then raise exception 'A field belongs to someone who is not signing. Remove it or pick them again.' using errcode = 'P0001'; end if;
    if k is null or k not in ('signature', 'initial', 'date', 'text') then raise exception 'A field could not be read. Place it again.' using errcode = 'P0001'; end if;
    if pg is null or pg < 1 or pg > 2000 then raise exception 'A field is not on a page of the document. Place it again.' using errcode = 'P0001'; end if;
    if bx is null or by_ is null or bw is null or bh is null or bx < 0 or by_ < 0 or bw < 0.02 or bh < 0.015 or bw > 0.95 or bh > 0.3 or bx + bw > 1 or by_ + bh > 1 then
      raise exception 'A field is off the edge of the page. Move it back onto the page.' using errcode = 'P0001'; end if;
    if k in ('signature', 'date') then req := true; end if;
    lbl := case when k = 'text' then nullif(left(btrim(coalesce(fld ->> 'label', '')), 60), '') end;
    boxes := boxes || jsonb_build_array(jsonb_build_object('ref', v_ref, 'kind', k, 'page', pg, 'x', round(bx, 4), 'y', round(by_, 4), 'w', round(bw, 4), 'h', round(bh, 4), 'required', req, 'label', lbl));
  end loop;
  select string_agg(x ->> 'name', ', ' order by (x ->> 'i')::integer) into missing from jsonb_array_elements(recs) x
   where jsonb_array_length(boxes) > 0 and not exists (select 1 from jsonb_array_elements(boxes) b where b ->> 'ref' = x ->> 'ref' and b ->> 'kind' = 'signature');
  if missing is not null then raise exception 'Place a Sign here box for %.', missing using errcode = 'P0001'; end if;

  insert into public.signature_requests (deal_id, document_id, provider, envelope_id, message, requested_by, doc_sha256, doc_kind, lender_confirmed, signing_order)
    values (null, p_doc, 'cla', 'cla-' || encode(extensions.gen_random_bytes(6), 'hex'), left(coalesce(p_message, ''), 500), me, p_doc_sha256, 'document', false, ordered)
    returning id into r;
  perform private.esign_event(r, 'requested', 'Sent ' || d.name || ' for signature from CLA e-sign (document fingerprint ' || p_doc_sha256 || ')'
    || case when ordered then '. Signing order: one after another.' else '. Everyone signs at the same time.' end);
  for rec in select x from jsonb_array_elements(recs) x order by (x ->> 'ord')::integer nulls last, (x ->> 'i')::integer loop
    v_ord := (rec ->> 'ord')::integer; sid := gen_random_uuid();
    insert into public.signature_guests (id, request_id, name, email, role_label, source, contact_id, participant_id, created_by)
      values (sid, r, rec ->> 'name', rec ->> 'email', 'Recipient', 'manual', null, null, me);
    insert into public.signature_signers (request_id, profile_id, role_label, task_id, sign_order, is_guest) values (r, sid, 'Recipient', null, v_ord, true);
    insert into public.signature_evidence (request_id, profile_id, signer_email) values (r, sid, rec ->> 'email');
    perform private.esign_event(r, 'signer_added', (rec ->> 'name') || ' asked to sign by email link' || coalesce(' (signs #' || v_ord || ')', ''));
    idmap := idmap || jsonb_build_object(rec ->> 'ref', sid);
  end loop;
  insert into public.signature_fields (request_id, profile_id, kind, page, x, y, w, h, required, label)
    select r, (idmap ->> (b ->> 'ref'))::uuid, b ->> 'kind', (b ->> 'page')::integer, (b ->> 'x')::numeric, (b ->> 'y')::numeric, (b ->> 'w')::numeric, (b ->> 'h')::numeric,
           (b ->> 'required')::boolean, b ->> 'label'
      from jsonb_array_elements(boxes) b;
  return r;
end $fn$;

-- my documents and requests (p_all: every user's, Admins only)
create or replace function private.rpc_esign_site_overview(p_all boolean) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $fn$
declare me uuid := private.esign_site_uid(); everyone boolean := coalesce(p_all, false);
begin
  if not private.esign_site_member(me) then raise exception 'You do not have access to CLA e-sign. Ask an administrator to invite you.' using errcode = '42501'; end if;
  if everyone and not private.esign_site_admin() then raise exception 'Only an administrator can see everyone''s documents.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'documents', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'path', d.storage_path, 'size', d.size_bytes, 'uploadedAt', d.created_at,
        'ownerId', d.uploaded_by, 'ownerName', private.person_name(d.uploaded_by), 'completed', d.doc_type = 'Completed',
        'requests', (select count(*) from public.signature_requests q where q.document_id = d.id)) order by d.created_at desc)
      from public.documents d
     where d.deal_id is null and d.storage_path like 'esign/%' and (everyone or d.uploaded_by = me)), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(private.esign_json(q, me, true) || jsonb_build_object(
        'ownerName', private.person_name(q.requested_by), 'docPath', (select storage_path from public.documents where id = q.document_id),
        'signedDocumentPath', (select storage_path from public.documents where id = q.signed_document_id),
        'recipients', coalesce((select jsonb_agg(jsonb_build_object('name', g.name, 'email', g.email) order by g.created_at) from public.signature_guests g where g.request_id = q.id), '[]'::jsonb))
        order by q.requested_at desc)
      from public.signature_requests q
     where q.deal_id is null and private.esign_site_doc(q.document_id) and (everyone or q.requested_by = me)), '[]'::jsonb));
end $fn$;

create or replace function private.rpc_esign_site_cancel(p_request uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare q public.signature_requests;
begin
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  if not private.esign_site_member(private.esign_site_uid()) or not private.esign_site_request_ok(p_request) then
    raise exception 'Signature request not found.' using errcode = 'P0001'; end if;
  select * into q from public.signature_requests where id = p_request for update;
  if q.status not in ('requested', 'declined') then raise exception 'Only an open or declined request can be cancelled.' using errcode = 'P0001'; end if;
  update public.signature_requests set status = 'cancelled', cancelled_at = now(), cancelled_by = private.esign_site_uid() where id = p_request;
  perform private.esign_event(p_request, 'cancelled', 'Request cancelled by ' || private.person_name(private.esign_site_uid()));
end $fn$;

-- the full signing record (the same shape the portal's Certificate uses)
create or replace function private.rpc_esign_site_certificate(p_request uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $fn$
declare me uuid := private.esign_site_uid(); q public.signature_requests;
begin
  if not private.esign_site_member(me) or not private.esign_site_request_ok(p_request) then raise exception 'Signature request not found.' using errcode = 'P0001'; end if;
  select * into q from public.signature_requests where id = p_request;
  return private.esign_json(q, me, true) || jsonb_build_object('fileNumber', '', 'property', '', 'envelopeId', q.envelope_id,
    'evidence', coalesce((select jsonb_agg(jsonb_build_object(
        'name', private.esign_name(s.profile_id), 'roleLabel', s.role_label, 'email', e.signer_email, 'status', s.status,
        'signedAt', s.signed_at, 'typedName', s.typed_name, 'method', e.method, 'image', e.signature_image, 'consentAt', e.consent_at,
        'codeSentAt', e.code_sent_at, 'codeVerifiedAt', e.code_verified_at, 'ip', e.signer_ip, 'userAgent', e.user_agent,
        'certificate', s.certificate, 'declinedAt', e.declined_at, 'declineReason', e.decline_reason, 'guest', s.is_guest, 'signOrder', s.sign_order)
        order by s.sign_order nulls last, private.esign_name(s.profile_id))
      from public.signature_signers s left join public.signature_evidence e on e.request_id = s.request_id and e.profile_id = s.profile_id
      where s.request_id = q.id), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', ev.at, 'event', ev.event, 'detail', ev.detail,
        'who', case when ev.profile_id is null then '' else private.esign_name(ev.profile_id) end, 'ip', ev.ip) order by ev.at, ev.id)
      from public.signature_events ev where ev.request_id = q.id), '[]'::jsonb));
end $fn$;

-- 6. users (Admins only): list, invite or add, remove, revoke an invite
create or replace function private.rpc_esign_site_users() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $fn$
begin
  if not private.esign_site_admin() then raise exception 'Only an administrator can manage CLA e-sign users.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'users', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', private.person_name(p.id), 'email', lower(p.email), 'admin', u.is_admin,
        'addedAt', u.added_at, 'addedBy', private.person_name(u.added_by), 'portalRole', p.role,
        'documents', (select count(*) from public.documents d where d.deal_id is null and d.storage_path like 'esign/%' and d.uploaded_by = p.id))
        order by lower(p.first_name), lower(p.last_name))
      from public.profiles p join private.esign_site_users u on u.profile_id = p.id and u.removed_at is null
     where p.status = 'active'), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'name', btrim(i.first_name || ' ' || i.last_name),
        'invitedAt', i.created_at, 'invitedBy', private.person_name(i.invited_by), 'expiresAt', i.expires_at) order by i.created_at desc)
      from private.esign_site_invites i where i.accepted_at is null and i.revoked_at is null and i.expires_at > now()), '[]'::jsonb));
end $fn$;

-- invite by email. Someone who already has a portal login is added at once and told to sign in with it; anyone else gets a
-- one-time link (14 days) to choose a password. The link is only in the email (the database keeps its SHA-256).
create or replace function private.rpc_esign_site_invite(p_email text, p_first text, p_last text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, extensions as $fn$
declare me uuid := private.esign_site_uid(); em text := lower(btrim(coalesce(p_email, ''))); f text := left(btrim(coalesce(p_first, '')), 60);
        l text := left(btrim(coalesce(p_last, '')), 60); pr public.profiles; tok text; inv uuid; boxer uuid; asker text;
begin
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  if not private.esign_site_admin() then raise exception 'Only an administrator can invite CLA e-sign users.' using errcode = '42501'; end if;
  if em !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(em) > 254 then raise exception 'Enter a valid email address.' using errcode = 'P0001'; end if;
  boxer := private.esign_portal_mailbox();
  asker := coalesce(nullif(private.esign_mail_text(private.person_name(me)), ''), 'C.L.A. Title & Escrow');
  select * into pr from public.profiles p where lower(btrim(p.email)) = em order by (p.status = 'active') desc limit 1;
  if pr.id is not null then
    if pr.status <> 'active' then raise exception 'That login is switched off in the portal. Turn it back on first.' using errcode = 'P0001'; end if;
    if private.esign_site_member(pr.id) then raise exception '% can already use CLA e-sign.', private.person_name(pr.id) using errcode = 'P0001'; end if;
    insert into private.esign_site_users (profile_id, added_by) values (pr.id, me)
      on conflict (profile_id) do update set added_by = excluded.added_by, added_at = now(), removed_at = null, removed_by = null;
    insert into public.outbox (to_profile_id, to_email, to_name, subject, body, deal_id, created_by, kind, template_key,
                               sender_type, sender_profile_id, from_email, from_name, sender_fallback, sender_fallback_reason)
    values (pr.id, em, private.person_name(pr.id), 'You can now use CLA e-sign',
            'Hello ' || coalesce(nullif(private.esign_mail_text(pr.first_name), ''), 'there') || E',\n\n'
              || asker || E' has given you access to CLA e-sign, C.L.A. Title & Escrow''s signing site. Upload a PDF, place the Sign here boxes and email it for signature.\n\n'
              || E'Sign in with your portal email and password here:\nhttps://testportal.clatitle.com/esign.html\n\n'
              || E'If you were not expecting this, call C.L.A. Title & Escrow at a phone number you already know.\n\nC.L.A. Title & Escrow',
            null, me, 'esign_site_access', 'esign_site_access',
            case when boxer is not null then 'other' else 'processor' end, coalesce(boxer, me),
            case when boxer is not null then 'testportal@clatitle.com' end, case when boxer is not null then 'CLA Title Portal' end,
            boxer is null, case when boxer is null then 'The portal mailbox (testportal@clatitle.com) is not connected, so this goes from the sender''s Gmail.' end);
    return jsonb_build_object('added', true, 'invited', false, 'name', private.person_name(pr.id));
  end if;
  if char_length(f) < 1 then raise exception 'Enter the person''s first name.' using errcode = 'P0001'; end if;
  update private.esign_site_invites set revoked_at = now(), token_hash = null where lower(email) = em and accepted_at is null and revoked_at is null;
  tok := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.esign_site_invites (email, first_name, last_name, token_hash, invited_by)
    values (em, f, l, encode(extensions.digest(tok, 'sha256'), 'hex'), me) returning id into inv;
  insert into public.outbox (to_profile_id, to_email, to_name, subject, body, deal_id, created_by, kind, template_key,
                             sender_type, sender_profile_id, from_email, from_name, sender_fallback, sender_fallback_reason)
  values (null, em, btrim(f || ' ' || l), 'You are invited to CLA e-sign',
          'Hello ' || coalesce(nullif(private.esign_mail_text(f), ''), 'there') || E',\n\n'
            || asker || E' has invited you to CLA e-sign, C.L.A. Title & Escrow''s signing site. Upload a PDF, place the Sign here boxes and email it for signature.\n\n'
            || E'Choose your password here (the link works for 14 days and only once):\n'
            || 'https://testportal.clatitle.com/esign.html#/invite/' || tok || E'\n\n'
            || E'Please do not forward this email. If you were not expecting it, do not open the link: call C.L.A. Title & Escrow at a phone number you already know.\n\nC.L.A. Title & Escrow',
          null, me, 'esign_site_invite', 'esign_site_invite',
          case when boxer is not null then 'other' else 'processor' end, coalesce(boxer, me),
          case when boxer is not null then 'testportal@clatitle.com' end, case when boxer is not null then 'CLA Title Portal' end,
          boxer is null, case when boxer is null then 'The portal mailbox (testportal@clatitle.com) is not connected, so this goes from the sender''s Gmail.' end);
  return jsonb_build_object('added', false, 'invited', true, 'inviteId', inv, 'name', btrim(f || ' ' || l));
end $fn$;

create or replace function private.rpc_esign_site_remove_user(p_profile uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public as $fn$
begin
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  if not private.esign_site_admin() then raise exception 'Only an administrator can remove CLA e-sign users.' using errcode = '42501'; end if;
  if p_profile = private.esign_site_uid() then raise exception 'You cannot remove yourself.' using errcode = 'P0001'; end if;
  update private.esign_site_users set removed_at = now(), removed_by = private.esign_site_uid(), is_admin = false where profile_id = p_profile and removed_at is null;
  if not found then raise exception 'That person does not use CLA e-sign.' using errcode = 'P0001'; end if;
end $fn$;

create or replace function private.rpc_esign_site_revoke_invite(p_invite uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public as $fn$
begin
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  if not private.esign_site_admin() then raise exception 'Only an administrator can cancel an invite.' using errcode = '42501'; end if;
  update private.esign_site_invites set revoked_at = now(), token_hash = null where id = p_invite and accepted_at is null and revoked_at is null;
  if not found then raise exception 'That invite was already used or cancelled.' using errcode = 'P0001'; end if;
end $fn$;

-- make a user an e-sign admin (sees everyone's documents, manages users) or take it away; nobody takes it from themselves
create or replace function private.rpc_esign_site_set_admin(p_profile uuid, p_on boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public as $fn$
begin
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  if not private.esign_site_admin() then raise exception 'Only an e-sign administrator can change who is an administrator.' using errcode = '42501'; end if;
  if p_profile = private.esign_site_uid() and not coalesce(p_on, false) then raise exception 'You cannot take away your own administrator access.' using errcode = 'P0001'; end if;
  update private.esign_site_users set is_admin = coalesce(p_on, false) where profile_id = p_profile and removed_at is null;
  if not found then raise exception 'That person does not use CLA e-sign.' using errcode = 'P0001'; end if;
end $fn$;

-- 7. the invite link: the accept-invite edge function's new kind 'esign'. The portal's own kinds (hr, agent) are untouched:
-- their functions are kept under a new name and called as before.
do $mv$ begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname = 'invite_service_email_portal') then
    alter function private.invite_service_email(text, text) rename to invite_service_email_portal;
  end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname = 'invite_service_accept_portal') then
    alter function private.invite_service_accept(text, text, uuid, jsonb) rename to invite_service_accept_portal;
  end if;
end $mv$;

create or replace function private.invite_service_email(p_kind text, p_token text) returns text
language plpgsql security definer set search_path = pg_catalog, public, extensions as $fn$
declare th text := encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex'); em text;
begin
  perform private.assert_invite_service();
  if p_kind = 'esign' then
    select i.email into em from private.esign_site_invites i
     where i.token_hash = th and i.accepted_at is null and i.revoked_at is null and i.expires_at >= now();
    return em;
  end if;
  return private.invite_service_email_portal(p_kind, p_token);
end $fn$;

create or replace function private.invite_service_accept(p_kind text, p_token text, p_user uuid, p jsonb default '{}'::jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, extensions as $fn$
declare th text := encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex'); i private.esign_site_invites; n integer;
begin
  perform private.assert_invite_service();
  if p_kind <> 'esign' then return private.invite_service_accept_portal(p_kind, p_token, p_user, p); end if;
  if p_user is null then raise exception 'This invite link is not valid or has expired.' using errcode = 'P0001'; end if;
  select * into i from private.esign_site_invites where token_hash = th for update;
  if i.id is null or i.accepted_at is not null or i.revoked_at is not null or i.expires_at < now() then
    raise exception 'This invite link is not valid or has expired.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.profiles where id = p_user or (lower(email) = lower(i.email) and status = 'active')) then
    raise exception 'This invite link is not valid or has expired.' using errcode = 'P0001'; end if;
  insert into public.profiles (id, email, first_name, last_name, role) values (p_user, lower(i.email), i.first_name, i.last_name, 'Outside user');
  insert into private.esign_site_users (profile_id, added_by) values (p_user, i.invited_by)
    on conflict (profile_id) do update set removed_at = null, removed_by = null, added_at = now(), added_by = excluded.added_by;
  update private.esign_site_invites set accepted_at = now(), accepted_profile = p_user, token_hash = null where id = i.id and accepted_at is null;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'This invite link is not valid or has expired.' using errcode = 'P0001'; end if;
  return p_user;
exception when unique_violation then
  raise exception 'This invite link is not valid or has expired.' using errcode = 'P0001';
end $fn$;

-- 8. the outbox takes the invite (an address with no login yet), and the invite link leaves the stored copy once it is sent
do $ob$ declare def text; begin
  select pg_get_constraintdef(c.oid) into def from pg_constraint c where c.conrelid = 'public.outbox'::regclass and c.conname = 'outbox_recipient_check';
  if def is not null and position('esign_site_invite' in def) = 0 then
    execute 'alter table public.outbox drop constraint outbox_recipient_check, add constraint outbox_recipient_check check (('
      || substring(regexp_replace(def, ' NOT VALID$', '') from '^CHECK \((.*)\)$')
      || ') or ((template_key = ''esign_site_invite''::text) and (to_profile_id is null) and (char_length(to_email) > 3) and (char_length(to_name) > 0))) not valid';
    execute 'alter table public.outbox validate constraint outbox_recipient_check';
  end if;
end $ob$;

create or replace function private.esign_site_blank_invite_link() returns trigger language plpgsql set search_path to pg_catalog, public as $fn$
begin
  if new.template_key = 'esign_site_invite' and new.status in ('sent', 'skipped', 'blocked') and new.status is distinct from old.status then
    new.body := regexp_replace(new.body, '#/invite/[0-9a-f]{64}', '#/invite/(link removed from this copy after sending)', 'g');
  end if;
  return new;
end $fn$;
drop trigger if exists outbox_esign_site_blank_invite on public.outbox;
create trigger outbox_esign_site_blank_invite before update of status on public.outbox for each row execute function private.esign_site_blank_invite_link();

-- 9. the shared e-sign functions: an order-less (CLA e-sign) request gets its own email wording and completed-copy folder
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
            case when q.deal_id is null then 'Please sign: ' || coalesce(nullif(docname, ''), 'a document')
                 else 'You have a document to sign for ' || coalesce(fno, prop, 'your order') end,
            'Hello ' || nm || E',\n\n'
              || case when asker is null then 'C.L.A. Title & Escrow' else asker || ' at C.L.A. Title & Escrow' end
              || case when q.deal_id is null   -- CLA e-sign site (ESIGN-SITE-1): a document that belongs to no order
                   then E' has asked you to sign a document:\n\n'
                     || 'Document: ' || coalesce(nullif(docname, ''), 'a document') || E'\n\n'
                   else E' has asked you to sign a document for this order:\n\n'
                     || 'File number: ' || coalesce(fno, '-') || E'\n'
                     || 'Property: ' || coalesce(prop, '-') || E'\n'
                     || 'Document: ' || coalesce(nullif(docname, ''), 'a document') || E'\n\n' end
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
              'Completed: ' || coalesce(nullif(docname, ''), 'your document') || case when q.deal_id is null then '' else ' for ' || coalesce(fno, prop, 'your order') end,
              'Hello ' || nm || E',\n\n'
                || E'Everyone has signed this document. The completed copy is ready:\n\n'
                || case when q.deal_id is null then '' else 'File number: ' || coalesce(fno, '-') || E'\n' || 'Property: ' || coalesce(prop, '-') || E'\n' end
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
  select jsonb_build_object('requestId', q.id, 'envelopeId', q.envelope_id, 'dealId', q.deal_id,
    -- ESIGN-SITE-1: a CLA e-sign site document (no order) keeps its completed copy in the sender's own folder
    'siteFolder', case when q.deal_id is null then 'esign/' || q.requested_by::text end, 'docName', d.name, 'docPath', d.storage_path, 'docSha256', q.doc_sha256,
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
  if p_doc is null or coalesce(p_path, '') <> coalesce(q.deal_id::text, 'esign/' || q.requested_by::text) || '/' || p_doc::text || '/completed.pdf' or coalesce(p_size, 0) <= 0 or coalesce(p_size, 0) > 52428800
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

-- 9b. the portal's own request functions (certificate, view, cancel, attach) answer only for requests on an order. Portal staff may read
-- every order (private.can_access_deal), and a request with no order would otherwise pass that check.
create or replace function private.esign_portal_request(p_request uuid) returns void
language plpgsql stable security definer set search_path = pg_catalog, public as $fn$
begin
  if p_request is not null and exists (select 1 from public.signature_requests q where q.id = p_request and q.deal_id is null) then
    raise exception 'Signature request not found.' using errcode = 'P0001'; end if;
end $fn$;
revoke all on function private.esign_portal_request(uuid) from public, anon;
grant execute on function private.esign_portal_request(uuid) to authenticated;
create or replace function public.cancel_signature_request(p_request uuid) returns void language plpgsql set search_path to pg_catalog, public, extensions as $fn$
begin perform private.esign_portal_request(p_request); perform private.rpc_cancel_signature_request(p_request); end $fn$;
create or replace function public.esign_attach_signed(p_request uuid, p_document uuid) returns void language plpgsql set search_path to pg_catalog, public as $fn$
begin perform private.esign_portal_request(p_request); perform private.rpc_esign_attach_signed(p_request, p_document); end $fn$;
create or replace function public.esign_certificate(p_request uuid) returns jsonb language plpgsql set search_path to pg_catalog, public as $fn$
begin perform private.esign_portal_request(p_request); return private.rpc_esign_certificate(p_request); end $fn$;
create or replace function public.esign_view(p_request uuid default null, p_task uuid default null) returns jsonb language plpgsql set search_path to pg_catalog, public as $fn$
begin perform private.esign_portal_request(p_request); return private.rpc_esign_view(p_request, p_task); end $fn$;

-- 9c. every portal lookup of a document by its id (private.document_readable, called by name from the portal's functions) answers for a
-- site document only to its owner and e-sign admins. The portal's own rule is kept under a new name; the row rules that already point at
-- it keep using it, and the restrictive rules above cover them.
do $dr$ begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname = 'document_readable_portal') then
    alter function private.document_readable(uuid) rename to document_readable_portal;
  end if;
end $dr$;
create or replace function private.document_readable(doc uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select case when private.esign_site_doc(doc) then private.esign_site_doc_ok(doc) else private.document_readable_portal(doc) end $fn$;
revoke all on function private.document_readable(uuid) from public, anon;
grant execute on function private.document_readable(uuid) to authenticated;

-- 10. who may call what
create or replace function public.esign_site_me() returns jsonb language plpgsql set search_path = pg_catalog, public as $fn$
begin return private.rpc_esign_site_me(); end $fn$;
create or replace function public.esign_site_add_document(p_id uuid, p_name text, p_path text, p_size bigint, p_sha256 text) returns jsonb language plpgsql set search_path = pg_catalog, public as $fn$
begin return private.rpc_esign_site_add_document(p_id, p_name, p_path, p_size, p_sha256); end $fn$;
create or replace function public.esign_site_send(p_doc uuid, p_recipients jsonb, p_message text default '', p_doc_sha256 text default null, p_fields jsonb default '[]'::jsonb,
  p_signing_order boolean default false) returns uuid language plpgsql set search_path = pg_catalog, public as $fn$
begin return private.rpc_esign_site_send(p_doc, p_recipients, p_message, p_doc_sha256, p_fields, p_signing_order); end $fn$;
create or replace function public.esign_site_overview(p_all boolean default false) returns jsonb language plpgsql set search_path = pg_catalog, public as $fn$
begin return private.rpc_esign_site_overview(p_all); end $fn$;
create or replace function public.esign_site_cancel(p_request uuid) returns void language plpgsql set search_path = pg_catalog, public as $fn$
begin perform private.rpc_esign_site_cancel(p_request); end $fn$;
create or replace function public.esign_site_certificate(p_request uuid) returns jsonb language plpgsql set search_path = pg_catalog, public as $fn$
begin return private.rpc_esign_site_certificate(p_request); end $fn$;
create or replace function public.esign_site_users() returns jsonb language plpgsql set search_path = pg_catalog, public as $fn$
begin return private.rpc_esign_site_users(); end $fn$;
create or replace function public.esign_site_invite(p_email text, p_first text default '', p_last text default '') returns jsonb language plpgsql set search_path = pg_catalog, public as $fn$
begin return private.rpc_esign_site_invite(p_email, p_first, p_last); end $fn$;
create or replace function public.esign_site_remove_user(p_profile uuid) returns void language plpgsql set search_path = pg_catalog, public as $fn$
begin perform private.rpc_esign_site_remove_user(p_profile); end $fn$;
create or replace function public.esign_site_revoke_invite(p_invite uuid) returns void language plpgsql set search_path = pg_catalog, public as $fn$
begin perform private.rpc_esign_site_revoke_invite(p_invite); end $fn$;
create or replace function public.esign_site_set_admin(p_profile uuid, p_on boolean) returns void language plpgsql set search_path = pg_catalog, public as $fn$
begin perform private.rpc_esign_site_set_admin(p_profile, p_on); end $fn$;
revoke all on function private.rpc_esign_site_set_admin(uuid, boolean), public.esign_site_set_admin(uuid, boolean) from public, anon;
grant execute on function private.rpc_esign_site_set_admin(uuid, boolean), public.esign_site_set_admin(uuid, boolean) to authenticated;
revoke all on function private.esign_site_uid() from public, anon;
grant execute on function private.esign_site_uid() to authenticated;

revoke all on function private.esign_site_doc(uuid), private.esign_site_admin(), private.esign_site_member(uuid), private.esign_site_doc_ok(uuid),
  private.esign_site_object_ok(text), private.esign_site_upload_ok(text), private.esign_site_request_ok(uuid), private.esign_site_signers_ok(uuid),
  private.rpc_esign_site_me(), private.rpc_esign_site_add_document(uuid, text, text, bigint, text), private.rpc_esign_site_send(uuid, jsonb, text, text, jsonb, boolean),
  private.rpc_esign_site_overview(boolean), private.rpc_esign_site_cancel(uuid), private.rpc_esign_site_certificate(uuid), private.rpc_esign_site_users(),
  private.rpc_esign_site_invite(text, text, text), private.rpc_esign_site_remove_user(uuid), private.rpc_esign_site_revoke_invite(uuid),
  private.invite_service_email(text, text), private.invite_service_accept(text, text, uuid, jsonb), private.esign_site_blank_invite_link() from public, anon, authenticated;
-- the row rules call these as the signed-in person
grant execute on function private.esign_site_doc(uuid), private.esign_site_admin(), private.esign_site_member(uuid), private.esign_site_doc_ok(uuid),
  private.esign_site_object_ok(text), private.esign_site_upload_ok(text), private.esign_site_request_ok(uuid), private.esign_site_signers_ok(uuid) to authenticated;
grant execute on function private.rpc_esign_site_me(), private.rpc_esign_site_add_document(uuid, text, text, bigint, text), private.rpc_esign_site_send(uuid, jsonb, text, text, jsonb, boolean),
  private.rpc_esign_site_overview(boolean), private.rpc_esign_site_cancel(uuid), private.rpc_esign_site_certificate(uuid), private.rpc_esign_site_users(),
  private.rpc_esign_site_invite(text, text, text), private.rpc_esign_site_remove_user(uuid), private.rpc_esign_site_revoke_invite(uuid) to authenticated;
revoke all on function public.esign_site_me(), public.esign_site_add_document(uuid, text, text, bigint, text), public.esign_site_send(uuid, jsonb, text, text, jsonb, boolean),
  public.esign_site_overview(boolean), public.esign_site_cancel(uuid), public.esign_site_certificate(uuid), public.esign_site_users(),
  public.esign_site_invite(text, text, text), public.esign_site_remove_user(uuid), public.esign_site_revoke_invite(uuid) from public, anon;
grant execute on function public.esign_site_me(), public.esign_site_add_document(uuid, text, text, bigint, text), public.esign_site_send(uuid, jsonb, text, text, jsonb, boolean),
  public.esign_site_overview(boolean), public.esign_site_cancel(uuid), public.esign_site_certificate(uuid), public.esign_site_users(),
  public.esign_site_invite(text, text, text), public.esign_site_remove_user(uuid), public.esign_site_revoke_invite(uuid) to authenticated;
do $g$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function private.invite_service_email(text, text), private.invite_service_accept(text, text, uuid, jsonb) to service_role;
  end if;
end $g$;
revoke all on function private.esign_queue_sign_email(uuid, uuid), private.esign_done_emails(uuid), private.esign_done_payload(uuid),
  private.esign_done_save(text, uuid, text, bigint, text) from public, anon, authenticated;

commit;
