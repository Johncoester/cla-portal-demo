-- Rollback for 20261210160000_esign_request_email.sql (ESIGN-2: the "please sign" email).
-- Removes the three triggers, their functions, the portal-mailbox helper and the unique index, and puts private.outbox_sender_of back to
-- its 20261131460000 definition (only 'added_to_order' rows name their own sender). Signature requests, Sign tasks and the signing record
-- are not touched. Email rows already queued or sent stay in public.outbox as the history of what was queued; a still-queued
-- 'esign_request' row is marked skipped so nothing goes out after the rollback.
-- TEST only. Never production.
begin;
set local lock_timeout = '3s';

drop trigger if exists signature_signers_request_email on public.signature_signers;
drop trigger if exists signature_signers_skip_email on public.signature_signers;
drop trigger if exists signature_requests_skip_email on public.signature_requests;

update public.outbox set status = 'skipped', status_reason = 'Not sent: the e-sign "please sign" email was rolled back.', processed_at = now()
 where template_key = 'esign_request' and status = 'queued';

drop function if exists private.trg_esign_request_email();
drop function if exists private.trg_esign_request_closed();
drop function if exists private.trg_esign_signer_done();
drop function if exists private.esign_skip_queued_email(uuid, uuid, text);
drop function if exists private.esign_portal_mailbox();
drop function if exists private.esign_mail_text(text);
drop index if exists public.outbox_esign_request_once;

create or replace function private.outbox_sender_of(p_template text, p_sender uuid, p_deal uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public as $$
  select case when p_template = 'added_to_order' and p_sender is not null then p_sender
              else (select d.processor_id from public.deals d where d.id = p_deal) end $$;

commit;
