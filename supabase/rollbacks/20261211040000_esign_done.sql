-- Rollback for 20261211040000_esign_done.sql (ESIGN-DONE). Puts esign_room_open, esign_room_mine and outbox_sender_of back as they were
-- (20261211020000_esign_list.sql and 20261210160000_esign_request_email.sql) and removes the completed-document functions, triggers and links.
-- Completed PDFs already saved stay in Documents (documents are permanent); queued "Completed" emails are left as they are.
begin;
drop trigger if exists outbox_zz_esign_done_link_owner on public.outbox;
drop trigger if exists outbox_esign_done_blank_link on public.outbox;
drop function if exists public.service_esign_done_data(text);
drop function if exists public.service_esign_done_save(text, uuid, text, bigint, text);
drop function if exists public.service_esign_done_open(text, text, text);
drop function if exists public.service_esign_room_done_doc(text, uuid);
drop function if exists private.esign_done_data(text);
drop function if exists private.esign_done_save(text, uuid, text, bigint, text);
drop function if exists private.esign_done_open(text, text, text);
drop function if exists private.esign_room_done_doc(text, uuid);
drop function if exists private.esign_done_emails(uuid);
drop function if exists private.esign_done_payload(uuid);
drop function if exists private.trg_esign_done_link_owner();
drop function if exists private.esign_done_blank_sent_link();
drop table if exists private.esign_done_links;

create or replace function private.outbox_sender_of(p_template text, p_sender uuid, p_deal uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public as $$
  select case when p_template in ('added_to_order', 'esign_request') and p_sender is not null then p_sender
              else (select d.processor_id from public.deals d where d.id = p_deal) end $$;

-- esign_room_mine and esign_room_open as in 20261211020000_esign_list.sql
-- one signer's signature requests on the order of p_request: their own only, documents they may see, oldest first (at most 50)
create or replace function private.esign_room_mine(p_request uuid, p_profile uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select coalesce(jsonb_agg(x.j order by x.at, x.id), '[]'::jsonb) from (
    select r.requested_at as at, r.id, jsonb_build_object('requestId', r.id, 'docName', d.name, 'requestedAt', r.requested_at, 'current', r.id = p_request,
             'status', case when z.status = 'signed' then 'signed' when z.status = 'declined' then 'declined' when r.status <> 'requested' then 'cancelled' else 'needs' end) as j
      from public.signature_requests c
      join public.signature_requests r on r.deal_id = c.deal_id and r.provider = 'cla'
      join public.signature_signers z on z.request_id = r.id and z.profile_id = p_profile
      join public.documents d on d.id = r.document_id
     where c.id = p_request and (z.status in ('signed', 'declined') or r.status = 'requested' or r.id = p_request)
       and private.doc_visible_to(p_profile, r.document_id)
     order by r.requested_at, r.id limit 50) x $fn$;

create or replace function private.esign_room_open(p_token text, p_ip text, p_ua text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare f record; q public.signature_requests; s public.signature_signers; e public.signature_evidence; dl public.deals; nm text;
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.state <> 'ready' then
    return jsonb_build_object('status', f.state, 'signedAt', case when f.state = 'signed' then (select signed_at from public.signature_signers z where z.request_id = f.request_id and z.profile_id = f.profile_id) end,
      'docName', case when f.state in ('signed', 'declined') then (select d.name from public.signature_requests r join public.documents d on d.id = r.document_id where r.id = f.request_id) end,
      'dealId', case when f.request_id is not null then (select r.deal_id from public.signature_requests r where r.id = f.request_id) end,
      'myRequests', case when f.state in ('signed', 'declined', 'cancelled') and private.esign_room_live(p_token) then private.esign_room_mine(f.request_id, f.profile_id) else '[]'::jsonb end);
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
  return jsonb_build_object('status', 'ready', 'access', case when f.via = 'email link' then 'email' else 'portal' end, 'dealId', q.deal_id,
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

revoke all on function private.esign_room_mine(uuid, uuid), private.esign_room_open(text, text, text) from public, anon, authenticated;
commit;
