-- ESIGN-2: tell each signer by email that there is something to sign (John Coester, verbal on a call, Dec 10 2026 ~1:05 PM ET).
-- Source: John's request on that call. Before this file, "Send for signature" made a Sign task and an in-portal notice and nothing else;
-- the only email in the flow was the 6-digit code, sent when the signer pressed "Email me a code" (ESIGN-1, 20261209190000_esign_cla.sql).
--
-- What it does: when a signer is added to a CLA signature request, ONE email is queued in public.outbox for that signer.
--   subject  You have a document to sign for <file number>
--   body     hello, who asked, file number, property address, document name, the link to the Sign task
--            https://testportal.clatitle.com/#/deals/<file id>/tasks/<Sign task id> (the same link the in-portal notice uses),
--            a plain note of what happens next. NEVER the document, wire details, the staff message or any code.
--   to       the signer's own portal login email (the address the 6-digit code goes to); only people esign_request already accepted:
--            a buyer, seller or agent on the file with an active login who can see the document. Nobody else gets one.
--   sender   the portal mailbox testportal@clatitle.com (rule 8) when its Gmail is connected to the portal (it is on TEST); the row
--            names it as the sender (from_email / from_name) and sender_profile_id = the profile that holds that connection, so the outbox
--            sender sends it from that Gmail and NOT from the file's processor's Gmail. If that mailbox is not connected the row falls
--            back to the file's processor's Gmail (as every other file email does) and says so in sender_fallback_reason.
--            The outbox-send edge function (supabase/functions/_shared/outbox-core.mjs) must be deployed for the portal mailbox to be used;
--            until then the same row is sent from the processor's Gmail, exactly as before.
--   once     a unique index on outbox (task_id, to_profile_id) for these rows, and one Sign task per signer per request, so one email per signer per request.
--            A request already open for that person and document is refused by esign_request, so pressing Send twice never sends twice.
--            A new request after a cancel or decline is a new task and so a new email, on purpose (a new link).
--   cancel   if the request is cancelled or declined, or the signer signs or declines, before the email has gone out, the queued email
--            is marked skipped ("no longer needed") so a dead link is never sent. An email already sent cannot be taken back.
--   safe     queueing the email never stops a request: an error is logged as a warning and the Sign task and notice still exist.
--   record   the outbox row is the record of what was queued and when; the signing record and the certificate are not changed.
-- No function ESIGN-1 made is replaced. Added: 3 helpers (portal mailbox, skip, text clean-up), 3 trigger functions, 3 triggers, 1 index.
-- Changed: private.outbox_sender_of (who sends a row) also honours sender_profile_id for template 'esign_request', like 'added_to_order'.
-- Rule 27: new SECURITY DEFINER functions and triggers; reviewed in the PR. TEST only. Never production.
-- Rollback: supabase/rollbacks/20261210160000_esign_request_email.sql
begin;
set local lock_timeout = '3s';

do $chk$ begin
  if to_regprocedure('private.rpc_esign_request(uuid,uuid[],text,text,text,text,boolean)') is null
     or to_regprocedure('private.esign_event(uuid,text,text,text)') is null
     or to_regclass('public.outbox') is null or to_regclass('public.mail_accounts') is null then
    raise exception 'drift: apply 20261209190000_esign_cla.sql and the outbox files first'; end if;
end $chk$;

-- who sends an outbox row: the adder ('added_to_order') or the portal mailbox ('esign_request') when the row names one, else the file's processor
create or replace function private.outbox_sender_of(p_template text, p_sender uuid, p_deal uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public as $$
  select case when p_template in ('added_to_order', 'esign_request') and p_sender is not null then p_sender
              else (select d.processor_id from public.deals d where d.id = p_deal) end $$;

-- the profile whose connected Gmail is the portal mailbox (testportal@clatitle.com, rule 8); null when it is not connected
create or replace function private.esign_portal_mailbox() returns uuid
language sql stable security definer set search_path = pg_catalog, public as $$
  select a.profile_id from public.mail_accounts a join public.profiles p on p.id = a.profile_id
   where lower(btrim(a.email)) = 'testportal@clatitle.com' and a.status = 'connected' and p.status = 'active'
   order by a.connected_at desc limit 1 $$;
revoke all on function private.esign_portal_mailbox() from public, anon, authenticated;

-- one row per Sign task per recipient. (Per recipient, not per task alone: when a TC-only agent is a signer the TC-only rule copies the row to
-- each of the agent's TCs with the same task; a task-only index would reject those copies and the agent's whole email would be lost.)
create unique index if not exists outbox_esign_request_once on public.outbox (task_id, to_profile_id) where template_key = 'esign_request';

-- text that comes from people (document, street, names) goes into the email with line breaks and control characters flattened and link
-- schemes removed, so a document or street name cannot add lines to the email or put a clickable link in the portal's mouth
create or replace function private.esign_mail_text(p_text text) returns text language sql immutable set search_path = pg_catalog as $fn$
  select btrim(regexp_replace(regexp_replace(coalesce(p_text, ''), '[[:cntrl:]]+', ' ', 'g'), '((https?|ftp|file|mailto|javascript|data):|//|www\.)', '', 'gi')) $fn$;
revoke all on function private.esign_mail_text(text) from public, anon, authenticated;

-- a signer was added to a request: queue the email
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
revoke all on function private.trg_esign_request_email() from public, anon, authenticated;
drop trigger if exists signature_signers_request_email on public.signature_signers;
create trigger signature_signers_request_email after insert on public.signature_signers
  for each row execute function private.trg_esign_request_email();

-- the request was cancelled or declined, or this signer signed or declined, before the email went out: it is no longer needed
create or replace function private.esign_skip_queued_email(p_request uuid, p_profile uuid, p_why text) returns void
language sql security definer set search_path = pg_catalog, public as $fn$
  update public.outbox o set status = 'skipped', status_reason = left(p_why, 500), processed_at = now()
   where o.template_key = 'esign_request' and o.status = 'queued'
     and o.task_id in (select s.task_id from public.signature_signers s where s.request_id = p_request and (p_profile is null or s.profile_id = p_profile)) $fn$;
revoke all on function private.esign_skip_queued_email(uuid, uuid, text) from public, anon, authenticated;

create or replace function private.trg_esign_request_closed() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $fn$
begin
  begin
    perform private.esign_skip_queued_email(new.id, null, 'Not sent: the signature request was ' || new.status || ' before this email went out.');
  exception when others then
    raise warning 'esign queued email not skipped for request %: %', new.id, sqlerrm;
  end;
  return null;
end $fn$;
revoke all on function private.trg_esign_request_closed() from public, anon, authenticated;
drop trigger if exists signature_requests_skip_email on public.signature_requests;
create trigger signature_requests_skip_email after update of status on public.signature_requests
  for each row when (new.status in ('cancelled', 'declined') and old.status is distinct from new.status) execute function private.trg_esign_request_closed();

create or replace function private.trg_esign_signer_done() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $fn$
begin
  begin
    perform private.esign_skip_queued_email(new.request_id, new.profile_id, 'Not sent: the signer had already ' || new.status || ' before this email went out.');
  exception when others then
    raise warning 'esign queued email not skipped for request % signer %: %', new.request_id, new.profile_id, sqlerrm;
  end;
  return null;
end $fn$;
revoke all on function private.trg_esign_signer_done() from public, anon, authenticated;
drop trigger if exists signature_signers_skip_email on public.signature_signers;
create trigger signature_signers_skip_email after update of status on public.signature_signers
  for each row when (new.status in ('signed', 'declined') and old.status is distinct from new.status) execute function private.trg_esign_signer_done();

-- self-check: nobody signed in can call the new functions
do $self$ begin
  if has_function_privilege('authenticated', 'private.trg_esign_request_email()', 'execute')
     or has_function_privilege('authenticated', 'private.esign_portal_mailbox()', 'execute')
     or has_function_privilege('authenticated', 'private.esign_skip_queued_email(uuid,uuid,text)', 'execute')
     or has_function_privilege('authenticated', 'private.esign_mail_text(text)', 'execute') then
    raise exception 'self-check: a signed-in user can run an e-sign email function'; end if;
end $self$;

commit;
