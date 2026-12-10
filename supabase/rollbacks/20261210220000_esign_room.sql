-- Rollback for 20261210220000_esign_room.sql (ESIGN-ROOM: DocuSign-style signing from the email link).
-- Puts the ESIGN-2 "please sign" email back (link to the Sign task behind the portal login, trigger on signature_signers), removes the
-- access-link functions, the edge-function wrappers, the placed-fields table and the new evidence columns. Every emailed access link stops
-- working at once (the hashes go). Signature requests, signers, Sign tasks and signature_events are not touched; signatures already made
-- through the signing page stay signed (their extra evidence columns - initials, box values, how they got in - are dropped).
-- A still-queued 'esign_request' email that carries an access link is marked skipped so a dead link is never sent.
-- The esign-room edge function should be deleted (or left: without these functions it answers "not valid").
-- TEST only. Never production.
begin;
set local lock_timeout = '3s';

drop trigger if exists signature_evidence_request_email on public.signature_evidence;
drop trigger if exists outbox_zz_esign_link_only_signer on public.outbox;
drop trigger if exists outbox_esign_blank_link on public.outbox;
update public.outbox set status = 'skipped', status_reason = 'Not sent: the e-sign signing link was rolled back.', processed_at = now()
 where template_key = 'esign_request' and status = 'queued' and body ~ '#/sign/';
drop trigger if exists signature_signers_request_email on public.signature_signers;
create trigger signature_signers_request_email after insert on public.signature_signers for each row execute function private.trg_esign_request_email();

drop function if exists public.service_esign_room_gate(text);
drop function if exists public.service_esign_room_open(text, text, text);
drop function if exists public.service_esign_room_doc(text);
drop function if exists public.service_esign_room_finish(text, jsonb, text, text);
drop function if exists public.service_esign_room_decline(text, text, text, text);
drop function if exists public.esign_room_token(uuid);
drop function if exists private.rpc_esign_room_token(uuid);
drop function if exists private.esign_room_open(text, text, text);
drop function if exists private.esign_room_doc(text);
drop function if exists private.esign_room_finish(text, jsonb, text, text);
drop function if exists private.esign_room_decline(text, text, text, text);
drop function if exists private.esign_room_event(uuid, uuid, text, text, text, text);
drop function if exists private.esign_room_fields(uuid, uuid);
drop function if exists private.esign_room_find(text);
drop function if exists private.esign_room_issue(uuid, uuid);
drop function if exists private.esign_token_hash(text);
drop function if exists private.esign_new_token();
drop function if exists private.esign_room_gate(text);
drop function if exists private.esign_act_as(uuid);
drop function if exists private.assert_esign_service();
drop function if exists private.trg_esign_room_email();
drop function if exists private.trg_esign_link_only_signer();
drop function if exists private.esign_blank_sent_link();
drop table if exists private.esign_room_attempts;
drop table if exists public.signature_fields;
drop index if exists public.signature_evidence_access_hash_key;
drop index if exists public.signature_evidence_portal_hash_key;
alter table public.signature_evidence drop constraint if exists signature_evidence_initials_image_check;
alter table public.signature_evidence
  drop column if exists access_hash, drop column if exists access_expires_at, drop column if exists portal_hash, drop column if exists portal_expires_at,
  drop column if exists signed_via, drop column if exists initials, drop column if exists initials_image, drop column if exists signature_style,
  drop column if exists field_values;

commit;
