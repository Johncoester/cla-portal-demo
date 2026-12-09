-- Rollback for 20261209120000_esign_cla.sql (ESIGN-1).
-- Puts the demo e-sign back exactly as TEST had it before ESIGN-1 (bodies copied from supabase/baseline/test_schema.sql)
-- and removes the CLA e-sign functions, the signing-events table and the added columns.
-- Signing records made with ESIGN-1 are removed with the columns and the events table: export them first if they matter.
begin;
set local lock_timeout = '3s';

do $guard$
begin
  if to_regprocedure('public.esign_sign(uuid,text,text,text,text,boolean,text)') is null then
    raise exception 'drift: public.esign_sign is not there, so 20261209120000_esign_cla.sql is not applied';
  end if;
end
$guard$;

drop function if exists public.esign_candidates(uuid);
drop function if exists public.esign_request(uuid, uuid[], text, text, text, text, boolean);
drop function if exists public.esign_list(uuid);
drop function if exists public.esign_view(uuid, uuid);
drop function if exists public.esign_send_code(uuid, text);
drop function if exists public.esign_sign(uuid, text, text, text, text, boolean, text);
drop function if exists public.esign_decline(uuid, text, text);
drop function if exists public.esign_certificate(uuid);
drop function if exists public.esign_attach_signed(uuid, uuid);
drop function if exists private.rpc_esign_candidates(uuid);
drop function if exists private.rpc_esign_request(uuid, uuid[], text, text, text, text, boolean);
drop function if exists private.rpc_esign_list(uuid);
drop function if exists private.rpc_esign_view(uuid, uuid);
drop function if exists private.rpc_esign_send_code(uuid, text);
drop function if exists private.rpc_esign_sign(uuid, text, text, text, text, boolean, text);
drop function if exists private.rpc_esign_decline(uuid, text, text);
drop function if exists private.rpc_esign_certificate(uuid);
drop function if exists private.rpc_esign_attach_signed(uuid, uuid);
drop function if exists private.esign_json(public.signature_requests, uuid, boolean);
drop function if exists private.esign_people(uuid);
drop function if exists private.esign_consented(uuid, uuid);
drop function if exists private.esign_mask_email(text);
drop function if exists private.esign_event(uuid, text, text, text);
drop function if exists private.esign_ip();
drop table if exists public.signature_events;
drop function if exists private.signature_events_frozen();

-- requests made with ESIGN-1 that ended declined go back to the demo's cancelled
update public.signature_requests set status = 'cancelled' where status = 'declined';
update public.signature_signers set status = 'requested' where status = 'declined';
alter table public.signature_requests drop constraint if exists signature_requests_doc_kind_check;
alter table public.signature_requests drop constraint if exists signature_requests_status_check;
alter table public.signature_requests drop constraint if exists signature_requests_sha_check;
alter table public.signature_requests
  drop column if exists doc_sha256, drop column if exists doc_kind, drop column if exists alta_fingerprint, drop column if exists lender_confirmed,
  drop column if exists signed_document_id, drop column if exists cancelled_at, drop column if exists cancelled_by;
alter table public.signature_signers drop constraint if exists signature_signers_method_check;
alter table public.signature_signers drop constraint if exists signature_signers_status_check;
alter table public.signature_signers drop constraint if exists signature_signers_image_check;
alter table public.signature_signers
  drop column if exists signer_email, drop column if exists method, drop column if exists signature_image, drop column if exists consent_at,
  drop column if exists code_hash, drop column if exists code_sent_at, drop column if exists code_expires_at, drop column if exists code_sends,
  drop column if exists code_attempts, drop column if exists code_verified_at, drop column if exists signer_ip, drop column if exists user_agent,
  drop column if exists declined_at, drop column if exists decline_reason;

CREATE OR REPLACE FUNCTION private.rpc_request_signature(p_doc uuid, p_signers uuid[], p_message text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare d public.documents; r uuid; pid uuid; part public.deal_participants; t uuid;
begin
  select * into d from public.documents where id = p_doc; if not found or d.deal_id is null then raise exception 'Document not found' using errcode = 'P0001'; end if;
  if not (private.can_access_deal(d.deal_id) and private.is_manager()) then raise exception 'Only the processor or coordinator can request signatures.' using errcode = '42501'; end if;
  if coalesce(cardinality(p_signers), 0) = 0 then raise exception 'Pick at least one person to sign.' using errcode = 'P0001'; end if;
  foreach pid in array p_signers loop
    if coalesce(private.person_side(pid, d.deal_id), 'none') not in ('buyer', 'seller') then raise exception 'Signers must be agents or clients on this file.' using errcode = 'P0001'; end if;
    if not private.doc_visible_to(pid, p_doc) then raise exception '% cannot see this document. Change "Who can see it" first.', private.person_name(pid) using errcode = 'P0001'; end if;
    if exists (select 1 from public.signature_signers s join public.signature_requests q on q.id = s.request_id where q.document_id = p_doc and q.status = 'requested' and s.profile_id = pid and s.status = 'requested') then
      raise exception '% already has an open signature request for this document.', private.person_name(pid) using errcode = 'P0001'; end if;
  end loop;
  insert into public.signature_requests (deal_id, document_id, provider, envelope_id, message, requested_by) values (d.deal_id, p_doc, 'demo', 'demo-' || substr(md5(random()::text), 1, 10), left(coalesce(p_message, ''), 500), private.effective_uid()) returning id into r;
  foreach pid in array (select array_agg(distinct x) from unnest(p_signers) x) loop
    select dp.* into part from public.deal_participants dp join public.contacts c on c.id = dp.contact_id where dp.deal_id = d.deal_id and c.profile_id = pid
      and dp.role in ('Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent') order by (dp.role like 'Client-%') desc limit 1;   -- self-represented: signs as the client
    insert into public.tasks (deal_id, title, description, assigned_role, status, due_date, created_by, kind, participant_id, owner_profile_id, signature_request_id)
      values (d.deal_id, 'Sign: ' || d.name, coalesce(nullif(left(p_message, 500), ''), 'Please review and sign this document.'), part.role, 'todo', current_date + 5, private.effective_uid(), 'sign', part.id, pid, r) returning id into t;
    insert into public.signature_signers (request_id, profile_id, role_label, task_id) values (r, pid, private.role_text(private.file_roles_of(pid, d.deal_id)), t);
    perform private.notify(array[pid], 'task', d.deal_id, 'Please sign: ' || d.name, '#/deals/' || d.deal_id || '/tasks/' || t);
  end loop;
  perform private.log_activity(d.deal_id, 'signature.requested', 'document', p_doc, 'Signature requested on ' || d.name || ' (demo e-sign)');
  return r; end $function$;

CREATE OR REPLACE FUNCTION private.rpc_sign_document(p_request uuid, p_typed_name text, p_adopt boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare q public.signature_requests; s public.signature_signers; full_name text;
begin
  select * into q from public.signature_requests where id = p_request; if not found or not private.can_access_deal(q.deal_id) then raise exception 'Signature request not found' using errcode = 'P0001'; end if;
  select * into s from public.signature_signers where request_id = p_request and profile_id = private.effective_uid();
  if not found then raise exception 'Only the person asked to sign can sign. An agent cannot sign for a client.' using errcode = '42501'; end if;
  if q.status = 'cancelled' then raise exception 'This signature request was cancelled.' using errcode = 'P0001'; end if;
  if s.status = 'signed' then raise exception 'You already signed this document.' using errcode = 'P0001'; end if;
  if not private.doc_visible_to(private.effective_uid(), q.document_id) then raise exception 'You cannot see this document any more.' using errcode = '42501'; end if;
  if not coalesce(p_adopt, false) then raise exception 'Tick "I adopt this as my signature" to sign.' using errcode = 'P0001'; end if;
  full_name := private.person_name(private.effective_uid());
  if lower(regexp_replace(btrim(coalesce(p_typed_name, '')), '\s+', ' ', 'g')) <> lower(full_name) then raise exception 'Type your full name exactly as shown: %.', full_name using errcode = 'P0001'; end if;
  update public.signature_signers set status = 'signed', signed_at = now(), typed_name = left(btrim(p_typed_name), 120), certificate = 'DEMO-' || q.envelope_id || '-' || substr(md5(random()::text), 1, 8)
    where request_id = p_request and profile_id = private.effective_uid();
  perform set_config('cla.sign_rpc', 'on', true);
  update public.tasks set status = 'done', completed_at = now(), completed_by = private.effective_uid() where id = s.task_id;
  perform set_config('cla.sign_rpc', 'off', true);
  if not exists (select 1 from public.signature_signers where request_id = p_request and status <> 'signed') then update public.signature_requests set status = 'signed', completed_at = now() where id = p_request; end if;
  perform private.log_activity(q.deal_id, 'signature.signed', 'document', q.document_id, full_name || ' (' || s.role_label || ') signed (demo e-sign)');
  perform private.notify(array[q.requested_by], 'task', q.deal_id, full_name || ' signed a document', '#/deals/' || q.deal_id || '/documents');
  return (select status from public.signature_requests where id = p_request); end $function$;

CREATE OR REPLACE FUNCTION private.rpc_cancel_signature_request(p_request uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare q public.signature_requests;
begin
  select * into q from public.signature_requests where id = p_request; if not found or not (private.can_access_deal(q.deal_id) and private.is_manager()) then raise exception 'Only the processor or coordinator can cancel a signature request.' using errcode = '42501'; end if;
  if q.status <> 'requested' then raise exception 'Only an open request can be cancelled.' using errcode = 'P0001'; end if;
  update public.signature_requests set status = 'cancelled' where id = p_request;
  update public.tasks set status = 'cancelled' where signature_request_id = p_request and status in ('todo', 'in_progress', 'blocked');
  perform private.log_activity(q.deal_id, 'signature.cancelled', 'document', q.document_id, 'Signature request cancelled'); end $function$;

CREATE OR REPLACE FUNCTION public.request_signature(p_doc uuid, p_signers uuid[], p_message text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$ BEGIN RETURN private.rpc_request_signature(p_doc, p_signers, p_message); END; $function$;

CREATE OR REPLACE FUNCTION public.sign_document(p_request uuid, p_typed_name text, p_adopt boolean)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$ BEGIN RETURN private.rpc_sign_document(p_request, p_typed_name, p_adopt); END; $function$;


revoke all on function private.rpc_request_signature(uuid, uuid[], text) from public, anon;
revoke all on function private.rpc_sign_document(uuid, text, boolean) from public, anon;
revoke all on function public.request_signature(uuid, uuid[], text) from public, anon;
revoke all on function public.sign_document(uuid, text, boolean) from public, anon;
grant execute on function private.rpc_request_signature(uuid, uuid[], text), private.rpc_sign_document(uuid, text, boolean),
  public.request_signature(uuid, uuid[], text), public.sign_document(uuid, text, boolean) to authenticated;
commit;
