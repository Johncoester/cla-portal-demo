-- ESIGN-LIST (John Coester, test video Dec 10 2026 7:04 PM ET): the signing page (#/sign/<link>) gets a side panel listing this signer's
-- signature requests on the same order, each Signed or Needs signing, and a click opens the next one, still with no portal sign-in.
--   * esign_room_open adds 'myRequests': only the link holder's own requests on that one order (never other signers' documents, never
--     another order), and only documents that person may see (doc_visible_to). Cancelled requests are left out unless it is this one.
--     A used link (signed, declined, cancelled) still shows the list while the link itself is within its time; an expired or made-up link gets none.
--   * esign_room_hop(link, request): from a working link, open another of the SAME signer's open requests on the SAME order. The database
--     checks all of that and hands back a fresh 2-hour link for that one request (only its SHA-256 is stored, in signature_evidence.hop_hash,
--     so the emailed link for that request keeps working). It records how the signer first came in (email link or portal sign-in).
--   * service-role only, called by the esign-room edge function (action 'hop', rate-limited like every action).
-- Everything else is as in 20261210220000_esign_room.sql and 20261211010000_esign_back.sql.
-- Rollback: supabase/rollbacks/20261211020000_esign_list.sql. Safe to apply twice.
begin;

alter table public.signature_evidence
  add column if not exists hop_hash text,
  add column if not exists hop_expires_at timestamptz,
  add column if not exists hop_via text;
create unique index if not exists signature_evidence_hop_hash_key on public.signature_evidence (hop_hash) where hop_hash is not null;

create or replace function private.esign_room_find(p_token text, out request_id uuid, out profile_id uuid, out via text, out state text)
language plpgsql stable security definer set search_path = pg_catalog, public as $fn$
declare th text; e public.signature_evidence; q public.signature_requests; s public.signature_signers; exp timestamptz;
begin
  state := 'invalid';
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{43}$' then return; end if;
  th := private.esign_token_hash(p_token);
  select * into e from public.signature_evidence x where x.access_hash = th;
  if found then via := 'email link'; exp := e.access_expires_at;
  else select * into e from public.signature_evidence x where x.portal_hash = th;
    if found then via := 'portal sign-in'; exp := e.portal_expires_at;
    else select * into e from public.signature_evidence x where x.hop_hash = th; if not found then return; end if;
      via := coalesce(e.hop_via, 'email link'); exp := e.hop_expires_at; end if;
  end if;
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

-- is the link itself still within its time (a used link still lists the signer's other requests; an expired one does not)
create or replace function private.esign_room_live(p_token text) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select coalesce(p_token, '') ~ '^[A-Za-z0-9_-]{43}$' and exists (
    select 1 from public.signature_evidence x where (x.access_hash = private.esign_token_hash(p_token) and x.access_expires_at > now())
       or (x.portal_hash = private.esign_token_hash(p_token) and x.portal_expires_at > now())
       or (x.hop_hash = private.esign_token_hash(p_token) and x.hop_expires_at > now())) $fn$;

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

-- from a working link, open another of the same signer's open requests on the same order: a fresh 2-hour link for that one request
create or replace function private.esign_room_hop(p_token text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare f record; src public.signature_requests; q public.signature_requests; s public.signature_signers; tok text;
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.state in ('invalid', 'expired') or f.request_id is null or not private.esign_room_live(p_token) then
    raise exception 'This signing link no longer works. Open the newest email from C.L.A. Title & Escrow.' using errcode = 'P0001'; end if;
  if p_request = f.request_id then return jsonb_build_object('token', p_token); end if;
  select * into src from public.signature_requests where id = f.request_id;
  select * into q from public.signature_requests where id = p_request;
  select * into s from public.signature_signers where request_id = p_request and profile_id = f.profile_id;
  if q.id is null or s.request_id is null or q.deal_id <> src.deal_id or q.provider <> 'cla' or not private.doc_visible_to(f.profile_id, q.document_id) then
    raise exception 'That document is not one of yours to sign.' using errcode = 'P0001'; end if;
  if s.status = 'signed' then raise exception 'You already signed that document.' using errcode = 'P0001'; end if;
  if s.status = 'declined' then raise exception 'You declined that document.' using errcode = 'P0001'; end if;
  if q.status <> 'requested' then raise exception 'That signing request was cancelled.' using errcode = 'P0001'; end if;
  tok := private.esign_new_token();
  update public.signature_evidence set hop_hash = private.esign_token_hash(tok), hop_expires_at = now() + interval '2 hours', hop_via = f.via
   where request_id = p_request and profile_id = f.profile_id;
  if not found then raise exception 'That document cannot be opened from here. Use the link in its own email.' using errcode = 'P0001'; end if;
  return jsonb_build_object('token', tok);
end $fn$;

create or replace function public.service_esign_room_hop(p_token text, p_request uuid) returns jsonb language plpgsql security invoker set search_path = pg_catalog as $fn$
begin return private.esign_room_hop(p_token, p_request); end $fn$;

revoke all on function private.esign_room_find(text), private.esign_room_live(text), private.esign_room_mine(uuid, uuid), private.esign_room_open(text, text, text),
  private.esign_room_hop(text, uuid) from public, anon, authenticated;
revoke all on function public.service_esign_room_hop(text, uuid) from public, anon, authenticated;
do $g$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function private.esign_room_open(text, text, text), private.esign_room_hop(text, uuid) to service_role;
    grant execute on function public.service_esign_room_hop(text, uuid) to service_role;
  end if;
end $g$;

do $self$ begin
  if has_function_privilege('anon', 'public.service_esign_room_hop(text,uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.service_esign_room_hop(text,uuid)', 'execute')
     or has_function_privilege('authenticated', 'private.esign_room_hop(text,uuid)', 'execute')
     or has_function_privilege('authenticated', 'private.esign_room_mine(uuid,uuid)', 'execute')
     or has_table_privilege('anon', 'public.signature_evidence', 'select') or has_table_privilege('authenticated', 'public.signature_evidence', 'select') then
    raise exception 'self-check: a signed-out or signed-in user can reach the signing list or hop directly'; end if;
end $self$;

commit;
