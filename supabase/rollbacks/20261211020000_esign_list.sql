-- Rollback for 20261211020000_esign_list.sql: puts back esign_room_find (20261210220000) and esign_room_open (20261211010000), drops
-- the list and hop functions and the hop columns. Links already handed out by "open the next one" stop working; emailed links are untouched.
begin;
drop function if exists public.service_esign_room_hop(text, uuid);
drop function if exists private.esign_room_hop(text, uuid);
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

create or replace function private.esign_room_open(p_token text, p_ip text, p_ua text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare f record; q public.signature_requests; s public.signature_signers; e public.signature_evidence; dl public.deals; nm text;
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.state <> 'ready' then
    return jsonb_build_object('status', f.state, 'signedAt', case when f.state = 'signed' then (select signed_at from public.signature_signers z where z.request_id = f.request_id and z.profile_id = f.profile_id) end,
      'docName', case when f.state in ('signed', 'declined') then (select d.name from public.signature_requests r join public.documents d on d.id = r.document_id where r.id = f.request_id) end,
      'dealId', case when f.request_id is not null then (select r.deal_id from public.signature_requests r where r.id = f.request_id) end);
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
    'others', coalesce((select jsonb_agg(jsonb_build_object('name', private.person_name(z.profile_id), 'status', z.status) order by private.person_name(z.profile_id))
                          from public.signature_signers z where z.request_id = q.id and z.profile_id <> f.profile_id), '[]'::jsonb));
end $fn$;

drop function if exists private.esign_room_mine(uuid, uuid);
drop function if exists private.esign_room_live(text);
drop index if exists public.signature_evidence_hop_hash_key;
alter table public.signature_evidence drop column if exists hop_hash, drop column if exists hop_expires_at, drop column if exists hop_via;
revoke all on function private.esign_room_find(text), private.esign_room_open(text, text, text) from public, anon, authenticated;
commit;
