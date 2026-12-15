-- FF-123: Send for Signature picks each field's recipient from the Order Contacts (Francis Santos, emails "Send for signature functionality"
-- Mon Dec 14 2026 3:08 PM ET and her answers 3:42 PM ET: "Please proceed with the implementation and ensure the existing workflows and
-- security permissions are maintained").
--
-- What changes:
--   recipients  public.esign_recipients(doc): everyone on the order who can be asked to sign, with a role tag: buyers / borrowers, sellers,
--               buyer and listing agents, lenders, Other contacts and the buyers' and sellers' spouses (spouse_info), including people with
--               no portal login. Keys: 'p:<profile>' (portal login, as today), 'c:<contact>' (on the order, no login), 's:<participant>' (spouse).
--   send        public.esign_send(doc, recipients, message, sha, kind, alta fingerprint, lender confirmed, fields, signing order): one call
--               makes the request, the signers and the boxes. A recipient is a key above, or a name and email typed by the processor
--               (Add Recipient; used for this document only. "Save to Order Contacts" is done by the page with the existing Add contact path
--               first, so the person then comes in as 'c:'). Once boxes are placed, every recipient needs at least one Sign here box
--               (no boxes at all still gives everyone the default Sign here and Date boxes, as today).
--   no login    A signer with no portal login is a "guest": public.signature_guests keeps their name, email and role for that one request.
--               Their id (a new random uuid, never a profile) is what signature_signers / signature_evidence / signature_fields use, so the
--               emailed token reaches only their own request and their own boxes. They get no portal task and no notification; the email
--               link is the only way in, exactly like the DocuSign-style link signers with a login already get.
--   order       Everyone signs at once (default, as today), or one after another when "Set signing order" is on
--               (signature_requests.signing_order, signature_signers.sign_order). Only the first signer is emailed; each next signer is
--               emailed when the one before finishes. A signer whose turn has not come sees "waiting" and cannot sign (checked in the
--               database for every signing path).
--   completed   Unchanged: when the last signer finishes, the completed PDF with the Certificate of Completion is saved to the order's
--               Documents and the "Completed" emails go out; guests get theirs too.
--
-- Kept: only the processor, pre-processor, TC or admin (private.is_manager) can send, never in View as; wire instructions are never sent;
-- a signer with a login must still be able to see the document; links are removed from the stored outbox copies once sent; signers with a
-- login keep their Sign task and their portal path. esign_request / esign_request_fields / esign_candidates keep working unchanged.
-- Security: signature_guests is closed to every role (row level security on, no grants); only security definer functions with a pinned
-- search_path read it. anon gets nothing new; the signing link still goes through the esign-room edge function (service role).
-- Rule 27: sign-in and who can see what. TEST only. Never production.
-- Rollback: supabase/rollbacks/20261214180000_ff123_esign_recipients.sql. Safe to apply twice.
begin;
set local lock_timeout = '3s';

do $chk$ begin
  if to_regclass('public.signature_fields') is null or to_regclass('private.esign_done_links') is null
     or to_regprocedure('private.esign_room_mine(uuid,uuid)') is null or to_regprocedure('private.esign_done_emails(uuid)') is null then
    raise exception 'drift: apply the ESIGN migrations through 20261211040000_esign_done.sql first'; end if;
end $chk$;

-- 1. who signs: guests (no portal login), the signing order
create table if not exists public.signature_guests (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.signature_requests (id) on delete cascade,
  name text not null,
  email text not null,
  role_label text not null default 'Recipient',
  source text not null,
  contact_id uuid,
  participant_id uuid,
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint signature_guests_name_check check (char_length(btrim(name)) between 2 and 120),
  constraint signature_guests_email_check check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and char_length(email) <= 254),
  constraint signature_guests_role_check check (char_length(role_label) between 1 and 60),
  constraint signature_guests_source_check check (source in ('contact', 'spouse', 'manual')));
create index if not exists signature_guests_request_idx on public.signature_guests (request_id);
alter table public.signature_guests enable row level security;
revoke all on table public.signature_guests from public, anon, authenticated;

alter table public.signature_requests add column if not exists signing_order boolean not null default false;
alter table public.signature_signers
  add column if not exists sign_order integer,
  add column if not exists is_guest boolean not null default false;
alter table public.signature_signers drop constraint if exists signature_signers_sign_order_check;
alter table public.signature_signers add constraint signature_signers_sign_order_check check (sign_order is null or sign_order between 1 and 20);

-- a signer is a portal profile, or a guest of that same request (replaces the foreign key to profiles, which a guest cannot meet)
create or replace function private.trg_esign_signer_who() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $fn$
begin
  if new.is_guest then
    if not exists (select 1 from public.signature_guests g where g.id = new.profile_id and g.request_id = new.request_id) then
      raise exception 'A signer without a portal login must be a recipient of this request.' using errcode = '23503'; end if;
  elsif not exists (select 1 from public.profiles p where p.id = new.profile_id) then
    raise exception 'A signer must be a portal user or a recipient of this request.' using errcode = '23503';
  end if;
  return new;
end $fn$;
drop trigger if exists signature_signers_who on public.signature_signers;
create trigger signature_signers_who before insert or update of profile_id, is_guest, request_id on public.signature_signers
  for each row execute function private.trg_esign_signer_who();
alter table public.signature_signers drop constraint if exists signature_signers_profile_id_fkey;
-- the "Completed" email link of a guest belongs to the guest's id (only definer functions write this table); a removed portal user's
-- links still go with them (what the old ON DELETE CASCADE did)
alter table private.esign_done_links drop constraint if exists esign_done_links_profile_id_fkey;
create or replace function private.trg_esign_done_links_gone() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $fn$
begin delete from private.esign_done_links where profile_id = old.id; return old; end $fn$;
drop trigger if exists profiles_esign_done_links_gone on public.profiles;
create trigger profiles_esign_done_links_gone after delete on public.profiles for each row execute function private.trg_esign_done_links_gone();

-- the outbox takes an e-sign email to an address with no portal profile (a guest), like the title package and scheduling emails already do
do $ob$ declare def text; begin
  select pg_get_constraintdef(c.oid) into def from pg_constraint c where c.conrelid = 'public.outbox'::regclass and c.conname = 'outbox_recipient_check';
  if def is not null and position('esign_request' in def) = 0 then
    execute 'alter table public.outbox drop constraint outbox_recipient_check, add constraint outbox_recipient_check check (('
      || substring(regexp_replace(def, ' NOT VALID$', '') from '^CHECK \((.*)\)$')
      || ') or ((template_key = any (array[''esign_request''::text, ''esign_completed''::text])) and (to_profile_id is null) and (char_length(to_email) > 3) and (char_length(to_name) > 0))) not valid';
    execute 'alter table public.outbox validate constraint outbox_recipient_check';
  end if;
end $ob$;

-- 2. small helpers
-- the name of a signer: their profile, else the guest name
create or replace function private.esign_name(p_id uuid) returns text
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select coalesce((select trim(p.first_name || ' ' || p.last_name) from public.profiles p where p.id = p_id),
                  (select g.name from public.signature_guests g where g.id = p_id), 'Unknown') $fn$;

-- can this signer see this document on the signing page? A guest: only the document of their own request (and its completed copy),
-- never wire instructions. Anyone else: the portal's own rule, unchanged.
create or replace function private.esign_can_see(p_id uuid, p_doc uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select case when exists (select 1 from public.signature_guests g where g.id = p_id)
    then exists (select 1 from public.signature_guests g join public.signature_requests r on r.id = g.request_id
                  join public.documents d on d.id = p_doc
                 where g.id = p_id and (r.document_id = p_doc or r.signed_document_id = p_doc) and not coalesce(d.wire_instructions, false))
    else private.doc_visible_to(p_id, p_doc) end $fn$;

-- is it this signer's turn? Always, unless the request has a signing order and someone earlier has not signed yet
create or replace function private.esign_turn_ok(p_request uuid, p_profile uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select not coalesce((select q.signing_order from public.signature_requests q where q.id = p_request), false)
      or coalesce((select s.sign_order from public.signature_signers s where s.request_id = p_request and s.profile_id = p_profile), 0)
         <= coalesce((select min(z.sign_order) from public.signature_signers z where z.request_id = p_request and z.status = 'requested'), 2147483647) $fn$;

-- the role tag shown next to a name (Borrower on a refinance)
create or replace function private.esign_role_tag(p_role text, p_refi boolean) returns text
language sql immutable set search_path = pg_catalog as $fn$
  select case p_role when 'Client-Buyer' then case when p_refi then 'Borrower' else 'Buyer' end when 'Client-Seller' then 'Seller'
    when 'Buyer Agent' then 'Buyer''s Agent' when 'Listing Agent' then 'Listing Agent' when 'Lender' then 'Lender' else 'Other' end $fn$;

-- 3. the recipients list for the Send for signature popup
create or replace function private.rpc_esign_recipients(p_doc uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $fn$
declare d public.documents; refi boolean;
begin
  select * into d from public.documents where id = p_doc;
  if not found or d.deal_id is null or not private.can_access_deal(d.deal_id) then raise exception 'Document not found.' using errcode = 'P0001'; end if;
  if not private.is_manager() then raise exception 'Only the processor, pre-processor or coordinator can ask for signatures.' using errcode = '42501'; end if;
  select coalesce(x.transaction_type, '') = 'Refinance' into refi from public.deals x where x.id = d.deal_id;
  return coalesce((select jsonb_agg(z.j order by z.grp, lower(z.j ->> 'name')) from (
    -- people with a portal login (the same people as today)
    select case x.role when 'Client-Buyer' then 1 when 'Client-Seller' then 2 when 'Buyer Agent' then 4 when 'Listing Agent' then 5 else 7 end as grp,
           jsonb_build_object('key', 'p:' || x.profile_id, 'name', private.person_name(x.profile_id), 'roleLabel', private.esign_role_tag(x.role, refi),
             'fileRole', x.role, 'side', x.side, 'login', true, 'email', lower(btrim(coalesce(x.email, ''))), 'hasEmail', coalesce(btrim(x.email), '') <> '',
             'canSee', private.doc_visible_to(x.profile_id, p_doc)) as j
      from private.esign_people(d.deal_id) x
    union all
    -- on the order with no portal login (or a login that is not active): buyers, sellers, agents, lenders, Other
    select case c.role when 'Client-Buyer' then 1 when 'Client-Seller' then 2 when 'Buyer Agent' then 4 when 'Listing Agent' then 5 when 'Lender' then 6 else 7 end,
           jsonb_build_object('key', 'c:' || c.contact_id, 'name', c.nm, 'roleLabel', private.esign_role_tag(c.role, refi), 'fileRole', c.role,
             'side', case when c.role in ('Client-Buyer', 'Buyer Agent') then 'buyer' when c.role in ('Client-Seller', 'Listing Agent') then 'seller' when c.role = 'Lender' then 'lender' else 'other' end,
             'login', false, 'email', c.em, 'hasEmail', c.em <> '', 'canSee', not coalesce(d.wire_instructions, false))
      from (select distinct on (dp.contact_id) dp.contact_id, dp.role, lower(btrim(coalesce(ct.email, ''))) as em,
                   coalesce(nullif(btrim(coalesce(ct.first_name, '') || ' ' || coalesce(ct.last_name, '')), ''), nullif(btrim(coalesce(ct.company, '')), ''), 'Unnamed contact') as nm
              from public.deal_participants dp join public.contacts ct on ct.id = dp.contact_id
             where dp.deal_id = d.deal_id and dp.role in ('Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent', 'Lender', 'Other')
               and not exists (select 1 from private.esign_people(d.deal_id) y where y.profile_id = ct.profile_id)
             order by dp.contact_id, case dp.role when 'Client-Buyer' then 1 when 'Client-Seller' then 2 when 'Buyer Agent' then 3 when 'Listing Agent' then 4 when 'Lender' then 5 else 6 end) c
    union all
    -- the buyers' and sellers' spouses from their Personal Information
    select 3, jsonb_build_object('key', 's:' || s.participant_id, 'name', btrim(s.full_name), 'roleLabel', private.esign_role_tag(dp.role, refi) || ' Spouse', 'fileRole', dp.role,
             'side', case when dp.role = 'Client-Buyer' then 'buyer' else 'seller' end, 'login', false, 'email', lower(btrim(coalesce(s.email, ''))),
             'hasEmail', btrim(coalesce(s.email, '')) <> '', 'canSee', not coalesce(d.wire_instructions, false))
      from public.spouse_info s join public.deal_participants dp on dp.id = s.participant_id
     where dp.deal_id = d.deal_id and dp.role in ('Client-Buyer', 'Client-Seller') and char_length(btrim(coalesce(s.full_name, ''))) >= 2) z), '[]'::jsonb);
end $fn$;

create or replace function public.esign_recipients(p_doc uuid) returns jsonb
language plpgsql stable set search_path = pg_catalog, public as $fn$ begin return private.rpc_esign_recipients(p_doc); end $fn$;

-- 4. the "please sign" email for one signer (a profile or a guest). Used when the signer is added and, with a signing order, when their turn comes.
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
            'You have a document to sign for ' || coalesce(fno, prop, 'your order'),
            'Hello ' || nm || E',\n\n'
              || case when asker is null then 'C.L.A. Title & Escrow' else asker || ' at C.L.A. Title & Escrow' end
              || E' has asked you to sign a document for this order:\n\n'
              || 'File number: ' || coalesce(fno, '-') || E'\n'
              || 'Property: ' || coalesce(prop, '-') || E'\n'
              || 'Document: ' || coalesce(nullif(docname, ''), 'a document') || E'\n\n'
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

-- the email goes out when the signer's evidence row is made, unless a signing order says someone else signs first
create or replace function private.trg_esign_room_email() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, extensions as $fn$
begin
  begin
    if private.esign_turn_ok(new.request_id, new.profile_id) then perform private.esign_queue_sign_email(new.request_id, new.profile_id); end if;
  exception when others then
    raise warning 'esign request email skipped for request % signer %: %', new.request_id, new.profile_id, sqlerrm;
  end;
  return null;
end $fn$;

-- with a signing order: email (and, with a login, notify) whoever's turn it is now and has not had their email yet
create or replace function private.esign_send_next(p_request uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare q public.signature_requests; s record; n integer := 0; docname text;
begin
  select * into q from public.signature_requests where id = p_request;
  if not found or not q.signing_order or q.status <> 'requested' or q.provider <> 'cla' then return 0; end if;
  select name into docname from public.documents where id = q.document_id;
  for s in select z.profile_id, z.is_guest, z.task_id, z.role_label from public.signature_signers z
             join public.signature_evidence e on e.request_id = z.request_id and e.profile_id = z.profile_id
            where z.request_id = p_request and z.status = 'requested' and e.access_hash is null and private.esign_turn_ok(p_request, z.profile_id)
            order by z.sign_order loop
    if private.esign_queue_sign_email(p_request, s.profile_id) then
      n := n + 1;
      perform private.esign_room_event(p_request, s.profile_id, 'turn', private.esign_name(s.profile_id) || ' (' || s.role_label || ') was emailed the signing link: it is their turn to sign', '', '');
      if not s.is_guest and s.task_id is not null then
        perform private.notify(array[s.profile_id], 'task', q.deal_id, 'Please sign: ' || coalesce(docname, 'a document'), '#/deals/' || q.deal_id || '/tasks/' || s.task_id); end if;
    end if;
  end loop;
  return n;
end $fn$;

-- nobody signs before their turn (every signing path updates signature_signers)
create or replace function private.trg_esign_turn_guard() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $fn$
begin
  if not private.esign_turn_ok(new.request_id, new.profile_id) then
    raise exception 'It is not your turn to sign yet. You will get an email when the signers before you have finished.' using errcode = 'P0001'; end if;
  return new;
end $fn$;
drop trigger if exists signature_signers_turn_guard on public.signature_signers;
create trigger signature_signers_turn_guard before update of status on public.signature_signers
  for each row when (new.status = 'signed' and old.status = 'requested') execute function private.trg_esign_turn_guard();

create or replace function private.trg_esign_next_turn() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $fn$
begin
  begin perform private.esign_send_next(new.request_id);
  exception when others then raise warning 'esign next signer not emailed for request %: %', new.request_id, sqlerrm; end;
  return null;
end $fn$;
drop trigger if exists signature_signers_next_turn on public.signature_signers;
create trigger signature_signers_next_turn after update of status on public.signature_signers
  for each row when (new.status = 'signed' and old.status is distinct from 'signed') execute function private.trg_esign_next_turn();

-- 5. send: recipients picked per field (Order Contacts, spouses, typed in), optional signing order, all in one transaction
create or replace function private.rpc_esign_send(p_doc uuid, p_recipients jsonb, p_message text, p_doc_sha256 text, p_doc_kind text,
  p_alta_fingerprint text, p_lender_confirmed boolean, p_fields jsonb, p_signing_order boolean) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, extensions as $fn$
declare d public.documents; dl public.deals; kind text := coalesce(nullif(p_doc_kind, ''), 'document'); ordered boolean := coalesce(p_signing_order, false);
        r uuid; rec jsonb; fld jsonb; who record; part public.deal_participants; ct public.contacts; sp record; refi boolean;
        n integer; v_ref text; v_key text; v_login boolean; v_pid uuid; v_nm text; v_em text; v_role text; v_file text; v_src text; v_cid uuid; v_part uuid; v_ord integer;
        recs jsonb := '[]'::jsonb; refs text[] := '{}'; emails text[] := '{}'; ords integer[] := '{}'; idmap jsonb := '{}'::jsonb;
        boxes jsonb := '[]'::jsonb; k text; pg integer; bx numeric; by_ numeric; bw numeric; bh numeric; lbl text; req boolean; missing text; t uuid; sid uuid;
begin
  if private.is_viewing_as() then raise exception 'View as is read-only.' using errcode = '42501'; end if;
  select * into d from public.documents where id = p_doc;
  if not found or d.deal_id is null or not private.can_access_deal(d.deal_id) then raise exception 'Document not found.' using errcode = 'P0001'; end if;
  if not private.is_manager() then raise exception 'Only the processor, pre-processor or coordinator can ask for signatures.' using errcode = '42501'; end if;
  select * into dl from public.deals where id = d.deal_id;
  refi := coalesce(dl.transaction_type, '') = 'Refinance';
  if kind not in ('document', 'alta_buyer', 'alta_seller') then raise exception 'Unknown kind of signing request.' using errcode = 'P0001'; end if;
  if coalesce(d.wire_instructions, false) then raise exception 'Wire instructions are never sent for signature. Share them with the buyer alone.' using errcode = 'P0001'; end if;
  if lower(coalesce(d.mime_type, '')) <> 'application/pdf' and lower(d.name) not like '%.pdf' then raise exception 'Only a PDF can be sent for signature. Save the document as a PDF and upload it first.' using errcode = 'P0001'; end if;
  if coalesce(p_doc_sha256, '') !~ '^[0-9a-f]{64}$' then raise exception 'The document could not be fingerprinted. Reload the page and try again.' using errcode = 'P0001'; end if;
  if kind = 'alta_buyer' and coalesce(dl.loan_amount, 0) > 0 and not coalesce(p_lender_confirmed, false) then
    raise exception 'Tick "The lender''s closing instructions allow the buyer to e-sign the ALTA" first. If they do not, the buyer signs at closing.' using errcode = 'P0001'; end if;
  if p_recipients is null or jsonb_typeof(p_recipients) <> 'array' or jsonb_array_length(p_recipients) = 0 then
    raise exception 'Add at least one recipient: place a Sign here box and pick who signs it.' using errcode = 'P0001'; end if;
  n := jsonb_array_length(p_recipients);
  if n > 20 then raise exception 'Use at most 20 recipients on one document.' using errcode = 'P0001'; end if;

  -- each recipient: who they are, checked against the order
  for rec in select * from jsonb_array_elements(p_recipients) loop
    if jsonb_typeof(rec) <> 'object' then raise exception 'A recipient could not be read. Add them again.' using errcode = 'P0001'; end if;
    v_ref := left(btrim(coalesce(rec ->> 'ref', '')), 40); v_key := btrim(coalesce(rec ->> 'key', ''));
    if v_ref = '' or v_ref = any (refs) then raise exception 'A recipient could not be read. Add them again.' using errcode = 'P0001'; end if;
    v_login := false; v_pid := null; v_cid := null; v_part := null; v_src := null; v_file := null;
    begin
      if v_key like 'p:%' then v_pid := substr(v_key, 3)::uuid;
      elsif v_key like 'c:%' then v_cid := substr(v_key, 3)::uuid;
      elsif v_key like 's:%' then v_part := substr(v_key, 3)::uuid;
      elsif v_key <> '' then raise exception 'bad key'; end if;
    exception when others then raise exception 'A recipient could not be read. Add them again.' using errcode = 'P0001';
    end;
    if v_cid is not null then
      select dp.* into part from public.deal_participants dp where dp.deal_id = d.deal_id and dp.contact_id = v_cid
         and dp.role in ('Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent', 'Lender', 'Other')
       order by case dp.role when 'Client-Buyer' then 1 when 'Client-Seller' then 2 when 'Buyer Agent' then 3 when 'Listing Agent' then 4 when 'Lender' then 5 else 6 end limit 1;
      if part.id is null then raise exception 'One of the recipients is no longer on this order. Pick them again.' using errcode = 'P0001'; end if;
      select * into ct from public.contacts where id = v_cid;
      -- a contact who has a portal login signs with it (Sign task, portal path), as today
      if ct.profile_id is not null and exists (select 1 from private.esign_people(d.deal_id) y where y.profile_id = ct.profile_id) then v_pid := ct.profile_id; v_cid := null;
      else
        v_nm := coalesce(nullif(btrim(coalesce(ct.first_name, '') || ' ' || coalesce(ct.last_name, '')), ''), nullif(btrim(coalesce(ct.company, '')), ''), '');
        v_em := lower(btrim(coalesce(ct.email, ''))); v_role := private.esign_role_tag(part.role, refi); v_file := part.role; v_src := 'contact'; v_part := part.id;
      end if;
    end if;
    if v_pid is not null then
      select * into who from private.esign_people(d.deal_id) x where x.profile_id = v_pid;
      if not found then raise exception 'Signers with a portal login must be buyers, sellers or agents on this file.' using errcode = 'P0001'; end if;
      if not private.doc_visible_to(v_pid, p_doc) then raise exception '% cannot see this document. Change "Who can see it" first.', private.person_name(v_pid) using errcode = 'P0001'; end if;
      if exists (select 1 from public.signature_signers s join public.signature_requests q on q.id = s.request_id
                  where q.document_id = p_doc and q.status = 'requested' and s.profile_id = v_pid and s.status = 'requested') then
        raise exception '% already has an open signature request for this document.', private.person_name(v_pid) using errcode = 'P0001'; end if;
      v_login := true; v_nm := private.person_name(v_pid); v_em := lower(btrim(coalesce(who.email, ''))); v_file := who.role;
      v_role := private.role_text(private.file_roles_of(v_pid, d.deal_id));
    elsif v_part is not null and v_src is null then
      select s.full_name, s.email, dp.role, dp.id into sp from public.spouse_info s join public.deal_participants dp on dp.id = s.participant_id
       where s.participant_id = v_part and dp.deal_id = d.deal_id and dp.role in ('Client-Buyer', 'Client-Seller');
      if not found then raise exception 'One of the recipients is no longer on this order. Pick them again.' using errcode = 'P0001'; end if;
      v_nm := btrim(coalesce(sp.full_name, '')); v_em := lower(btrim(coalesce(sp.email, ''))); v_role := private.esign_role_tag(sp.role, refi) || ' Spouse'; v_file := sp.role; v_src := 'spouse';
    elsif v_key = '' then
      v_nm := left(regexp_replace(btrim(coalesce(rec ->> 'name', '')), '\s+', ' ', 'g'), 80); v_em := lower(btrim(coalesce(rec ->> 'email', ''))); v_role := 'Recipient'; v_file := 'Other'; v_src := 'manual';
    end if;
    if char_length(coalesce(v_nm, '')) < 2 then raise exception 'Every recipient needs a name of at least 2 letters.' using errcode = 'P0001'; end if;
    if v_em !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_em) > 254 then
      raise exception '% has no valid email address, so the signing link cannot be sent. Add their email first.', v_nm using errcode = 'P0001'; end if;
    if v_em = any (emails) then raise exception '% is on this document twice. Use one recipient per person.', v_nm using errcode = 'P0001'; end if;
    if kind = 'alta_buyer' and (v_file is distinct from 'Client-Buyer' or v_src in ('spouse', 'manual')) then
      raise exception 'Only the buyers sign the buyer''s ALTA. % is not a buyer on this file.', v_nm using errcode = 'P0001'; end if;
    if kind = 'alta_seller' and (v_file is distinct from 'Client-Seller' or v_src in ('spouse', 'manual')) then
      raise exception 'Only the sellers sign the seller''s ALTA. % is not a seller on this file.', v_nm using errcode = 'P0001'; end if;
    if not v_login and exists (select 1 from public.signature_evidence e join public.signature_signers s on s.request_id = e.request_id and s.profile_id = e.profile_id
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
    recs := recs || jsonb_build_array(jsonb_build_object('ref', v_ref, 'login', v_login, 'pid', v_pid, 'name', v_nm, 'email', v_em, 'role', v_role, 'src', v_src,
              'cid', v_cid, 'part', v_part, 'ord', v_ord, 'i', jsonb_array_length(recs)));
  end loop;

  -- the boxes (same rules as esign_request_fields): at most 60, on the page, each for one of the recipients, a Sign here for everyone.
  -- No boxes at all is still fine, as today: each signer then gets a Sign here and a Date box at the end of the last page.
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

  insert into public.signature_requests (deal_id, document_id, provider, envelope_id, message, requested_by, doc_sha256, doc_kind, alta_fingerprint, lender_confirmed, signing_order)
    values (d.deal_id, p_doc, 'cla', 'cla-' || encode(extensions.gen_random_bytes(6), 'hex'), left(coalesce(p_message, ''), 500), private.effective_uid(),
            p_doc_sha256, kind, nullif(left(coalesce(p_alta_fingerprint, ''), 128), ''), kind = 'alta_buyer' and coalesce(p_lender_confirmed, false), ordered)
    returning id into r;
  perform private.esign_event(r, 'requested', 'Sent ' || d.name || ' for signature (document fingerprint ' || p_doc_sha256 || ')'
    || case when kind = 'alta_buyer' and coalesce(p_lender_confirmed, false) then '. Processor confirmed the lender allows an e-signed buyer ALTA.' else '' end
    || case when ordered then '. Signing order: one after another.' else '. Everyone signs at the same time.' end);
  -- signers in their signing order (the first one's email goes out now; with an order, the others' when their turn comes)
  for rec in select x from jsonb_array_elements(recs) x order by (x ->> 'ord')::integer nulls last, (x ->> 'i')::integer loop
    v_ord := (rec ->> 'ord')::integer;
    if (rec ->> 'login')::boolean then
      sid := (rec ->> 'pid')::uuid;
      select dp.* into part from public.deal_participants dp join public.contacts c on c.id = dp.contact_id
       where dp.deal_id = d.deal_id and c.profile_id = sid and dp.role in ('Client-Buyer', 'Client-Seller', 'Buyer Agent', 'Listing Agent')
       order by (dp.role like 'Client-%') desc limit 1;   -- self-represented: signs as the client
      insert into public.tasks (deal_id, title, description, assigned_role, status, due_date, created_by, kind, participant_id, owner_profile_id, signature_request_id)
        values (d.deal_id, 'Sign: ' || d.name, coalesce(nullif(left(p_message, 500), ''), 'Please review and sign this document.'), part.role, 'todo', current_date + 5,
                private.effective_uid(), 'sign', part.id, sid, r) returning id into t;
      insert into public.signature_signers (request_id, profile_id, role_label, task_id, sign_order, is_guest) values (r, sid, rec ->> 'role', t, v_ord, false);
      insert into public.signature_evidence (request_id, profile_id, signer_email) values (r, sid, rec ->> 'email');
      perform private.esign_event(r, 'signer_added', (rec ->> 'name') || ' asked to sign' || coalesce(' (signs #' || v_ord || ')', ''));
      if v_ord is null or v_ord = 1 then perform private.notify(array[sid], 'task', d.deal_id, 'Please sign: ' || d.name, '#/deals/' || d.deal_id || '/tasks/' || t); end if;
    else
      sid := gen_random_uuid();
      insert into public.signature_guests (id, request_id, name, email, role_label, source, contact_id, participant_id, created_by)
        values (sid, r, rec ->> 'name', rec ->> 'email', rec ->> 'role', rec ->> 'src', (rec ->> 'cid')::uuid, (rec ->> 'part')::uuid, private.effective_uid());
      insert into public.signature_signers (request_id, profile_id, role_label, task_id, sign_order, is_guest) values (r, sid, rec ->> 'role', null, v_ord, true);
      insert into public.signature_evidence (request_id, profile_id, signer_email) values (r, sid, rec ->> 'email');
      perform private.esign_event(r, 'signer_added', (rec ->> 'name') || ' (' || (rec ->> 'role') || ', no portal account) asked to sign by email link' || coalesce(' (signs #' || v_ord || ')', ''));
    end if;
    idmap := idmap || jsonb_build_object(rec ->> 'ref', sid);
  end loop;
  insert into public.signature_fields (request_id, profile_id, kind, page, x, y, w, h, required, label)
    select r, (idmap ->> (b ->> 'ref'))::uuid, b ->> 'kind', (b ->> 'page')::integer, (b ->> 'x')::numeric, (b ->> 'y')::numeric, (b ->> 'w')::numeric, (b ->> 'h')::numeric,
           (b ->> 'required')::boolean, b ->> 'label'
      from jsonb_array_elements(boxes) b;
  perform private.log_activity(d.deal_id, 'signature.requested', 'document', p_doc, 'Signature requested on ' || d.name);
  return r;
end $fn$;

create or replace function public.esign_send(p_doc uuid, p_recipients jsonb, p_message text default '', p_doc_sha256 text default null, p_doc_kind text default 'document',
  p_alta_fingerprint text default null, p_lender_confirmed boolean default false, p_fields jsonb default '[]'::jsonb, p_signing_order boolean default false) returns uuid
language plpgsql set search_path = pg_catalog, public as $fn$
begin return private.rpc_esign_send(p_doc, p_recipients, p_message, p_doc_sha256, p_doc_kind, p_alta_fingerprint, p_lender_confirmed, p_fields, p_signing_order); end $fn$;

-- 6. the signing link: guests, waiting for their turn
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
  elsif not private.esign_turn_ok(e.request_id, e.profile_id) then state := 'waiting';
  else state := 'ready'; end if;
end $fn$;

create or replace function private.esign_room_mine(p_request uuid, p_profile uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select coalesce(jsonb_agg(x.j order by x.at, x.id), '[]'::jsonb) from (
    select r.requested_at as at, r.id, jsonb_build_object('requestId', r.id, 'docName', d.name, 'requestedAt', r.requested_at, 'current', r.id = p_request,
             'status', case when z.status = 'signed' and r.status = 'signed' and r.signed_document_id is not null then 'completed'
                            when z.status = 'signed' then 'signed' when z.status = 'declined' then 'declined' when r.status <> 'requested' then 'cancelled'
                            when not private.esign_turn_ok(r.id, p_profile) then 'waiting' else 'needs' end) as j
      from public.signature_requests c
      join public.signature_requests r on r.deal_id = c.deal_id and r.provider = 'cla'
      join public.signature_signers z on z.request_id = r.id and z.profile_id = p_profile
      join public.documents d on d.id = r.document_id
     where c.id = p_request and (z.status in ('signed', 'declined') or r.status = 'requested' or r.id = p_request)
       and private.esign_can_see(p_profile, r.document_id)
     order by r.requested_at, r.id limit 50) x $fn$;

create or replace function private.esign_room_open(p_token text, p_ip text, p_ua text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare f record; q public.signature_requests; s public.signature_signers; e public.signature_evidence; dl public.deals; nm text; consent timestamptz;
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.state <> 'ready' then
    select * into q from public.signature_requests r where r.id = f.request_id;
    return jsonb_build_object('status', f.state, 'requestId', case when f.state = 'signed' then f.request_id end,
      'signedAt', case when f.state = 'signed' then (select signed_at from public.signature_signers z where z.request_id = f.request_id and z.profile_id = f.profile_id) end,
      'docName', case when f.state in ('signed', 'declined', 'waiting') then (select d.name from public.documents d where d.id = q.document_id) end,
      'dealId', q.deal_id,
      'waitingFor', case when f.state = 'waiting' then (select jsonb_agg(private.esign_name(z.profile_id) order by z.sign_order) from public.signature_signers z
                          where z.request_id = f.request_id and z.status = 'requested'
                            and z.sign_order < (select y.sign_order from public.signature_signers y where y.request_id = f.request_id and y.profile_id = f.profile_id)) end,
      'completed', case when f.state = 'signed' and q.status = 'signed' and q.signed_document_id is not null and private.esign_room_live(p_token)
                        then jsonb_build_object('name', (select d.name from public.documents d where d.id = q.signed_document_id)) end,
      'completePending', f.state = 'signed' and q.status = 'signed' and q.signed_document_id is null,
      'myRequests', case when f.state in ('signed', 'declined', 'cancelled', 'waiting') and private.esign_room_live(p_token) then private.esign_room_mine(f.request_id, f.profile_id) else '[]'::jsonb end);
  end if;
  select * into q from public.signature_requests where id = f.request_id;
  select * into s from public.signature_signers z where z.request_id = q.id and z.profile_id = f.profile_id;
  select * into e from public.signature_evidence x where x.request_id = q.id and x.profile_id = f.profile_id;
  if not private.esign_can_see(f.profile_id, q.document_id) then return jsonb_build_object('status', 'cancelled'); end if;
  select * into dl from public.deals where id = q.deal_id;
  nm := private.esign_name(f.profile_id);
  consent := case when s.is_guest then e.consent_at else private.esign_consented(q.deal_id, f.profile_id) end;
  if not exists (select 1 from public.signature_events v where v.request_id = q.id and v.profile_id = f.profile_id and v.event = 'link_opened' and v.at > now() - interval '10 minutes') then
    perform private.esign_room_event(q.id, f.profile_id, 'link_opened', nm || ' opened the signing page (' || f.via || ')', p_ip, p_ua); end if;
  return jsonb_build_object('status', 'ready', 'access', case when f.via = 'email link' then 'email' else 'portal' end, 'dealId', q.deal_id, 'requestId', q.id,
    'docName', (select name from public.documents where id = q.document_id), 'docKind', q.doc_kind,
    'fileNumber', coalesce(dl.file_number, ''),
    'property', btrim(concat_ws(', ', nullif(dl.street, ''), nullif(dl.city, ''), nullif(btrim(concat_ws(' ', dl.state, dl.zip)), ''))),
    'requestedByName', private.person_name(q.requested_by), 'requestedAt', q.requested_at, 'message', q.message,
    'guest', s.is_guest,
    'signer', jsonb_build_object('name', nm, 'initials', upper(left(regexp_replace(initcap(nm), '[^A-Z]', '', 'g'), 4)), 'roleLabel', s.role_label,
                                 'maskedEmail', private.esign_mask_email(e.signer_email), 'consentAt', consent),
    'fields', private.esign_room_fields(q.id, f.profile_id),
    'myRequests', private.esign_room_mine(q.id, f.profile_id),
    'others', coalesce((select jsonb_agg(jsonb_build_object('name', private.esign_name(z.profile_id), 'status', z.status) order by z.sign_order nulls last, private.esign_name(z.profile_id))
                          from public.signature_signers z where z.request_id = q.id and z.profile_id <> f.profile_id), '[]'::jsonb));
end $fn$;

create or replace function private.esign_room_doc(p_token text) returns text
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare f record; q public.signature_requests; d public.documents;
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.state <> 'ready' then return null; end if;
  select * into q from public.signature_requests where id = f.request_id;
  select * into d from public.documents where id = q.document_id;
  if d.id is null or coalesce(d.wire_instructions, false) or not private.esign_can_see(f.profile_id, d.id) then return null; end if;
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
  if f.state = 'waiting' then raise exception 'It is not your turn to sign yet. You will get an email when the signers before you have finished.' using errcode = 'P0001'; end if;
  if f.state <> 'ready' then raise exception 'This signing link no longer works. Please call C.L.A. Title & Escrow at a phone number you already know.' using errcode = 'P0001'; end if;
  -- row locks: a double press or a second tab is checked one after the other
  select * into s from public.signature_signers z where z.request_id = f.request_id and z.profile_id = f.profile_id for update;
  select * into e from public.signature_evidence x where x.request_id = f.request_id and x.profile_id = f.profile_id for update;
  select * into q from public.signature_requests where id = f.request_id for update;
  if s.status = 'signed' then raise exception 'You already signed this document.' using errcode = 'P0001'; end if;
  if q.status <> 'requested' or s.status <> 'requested' then raise exception 'This document is no longer waiting for your signature.' using errcode = 'P0001'; end if;
  if not private.esign_can_see(f.profile_id, q.document_id) then raise exception 'This document is no longer available. Please call C.L.A. Title & Escrow.' using errcode = 'P0001'; end if;
  if coalesce(p ->> 'consent', '') <> 'true' then raise exception 'Tick "I agree to use electronic records and signatures" first.' using errcode = 'P0001'; end if;
  if char_length(nm) < 2 then raise exception 'Adopt your signature first: press a Sign here tag.' using errcode = 'P0001'; end if;
  if v_method not in ('typed', 'drawn') then raise exception 'Adopt your signature first: press a Sign here tag.' using errcode = 'P0001'; end if;
  if sig not like 'data:image/png;base64,%' or char_length(sig) < 200 or char_length(sig) > 200000 then
    raise exception 'Your signature did not come through. Press a Sign here tag and adopt it again.' using errcode = 'P0001'; end if;
  fields := private.esign_room_fields(q.id, f.profile_id);
  vals := case when jsonb_typeof(p -> 'values') = 'object' then p -> 'values' else '{}'::jsonb end;
  if exists (select 1 from jsonb_array_elements(fields) x where x ->> 'kind' = 'initial' and ((x ->> 'required')::boolean or coalesce(btrim(vals ->> (x ->> 'id')), '') <> '')) then
    if ini = '' or inimg is null or inimg not like 'data:image/png;base64,%' or char_length(inimg) < 200 or char_length(inimg) > 200000 then
      raise exception 'Your initials did not come through. Press an Initial here tag and adopt them again.' using errcode = 'P0001'; end if;
  else inimg := null; end if;
  for fld in select * from jsonb_array_elements(fields) loop
    v := vals ->> (fld ->> 'id');
    if v is null or btrim(v) = '' then
      if (fld ->> 'required')::boolean then raise exception 'Some required fields are still empty. Press Next to go to them.' using errcode = 'P0001'; end if;
      continue; end if;
    if fld ->> 'kind' = 'date' then v := left(btrim(v), 20); elsif fld ->> 'kind' = 'text' then v := left(btrim(v), 100); else v := fld ->> 'kind'; end if;
    kept := kept || jsonb_build_object(fld ->> 'id', v);
  end loop;
  if s.is_guest then
    -- no portal account: the consent is kept on the signing record (agreement_acks belong to portal profiles)
    consent := coalesce(e.consent_at, now());
    if e.consent_at is null then
      perform private.esign_room_event(q.id, f.profile_id, 'consent', 'Agreed to use electronic records and signatures on the signing page (no portal account)', p_ip, p_ua); end if;
  else
    perform private.esign_act_as(f.profile_id);
    consent := private.esign_consented(q.deal_id, f.profile_id);
    if consent is null then
      insert into public.agreement_acks (deal_id, agreement_code, version, profile_id, role_label)
        values (q.deal_id, 'e_consent', (select max(version) from public.agreements where code = 'e_consent'), f.profile_id, s.role_label);
      consent := now();
      perform private.esign_room_event(q.id, f.profile_id, 'consent', 'Agreed to use electronic records and signatures on the signing page', p_ip, p_ua);
    end if;
  end if;
  full_name := private.esign_name(f.profile_id);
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
  if s.task_id is not null then
    perform set_config('cla.sign_rpc', 'on', true);
    update public.tasks set status = 'done', completed_at = now(), completed_by = f.profile_id where id = s.task_id;
    perform set_config('cla.sign_rpc', 'off', true);
  end if;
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
  if not s.is_guest then perform private.esign_act_as(f.profile_id); end if;
  full_name := private.esign_name(f.profile_id);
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
  if q.id is null or s.request_id is null or q.deal_id <> src.deal_id or q.provider <> 'cla' or not private.esign_can_see(f.profile_id, q.document_id) then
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

create or replace function private.esign_room_done_doc(p_token text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare f record; src public.signature_requests; q public.signature_requests; s public.signature_signers; d public.documents;
begin
  perform private.assert_esign_service();
  f := private.esign_room_find(p_token);
  if f.state in ('invalid', 'expired') or f.request_id is null or not private.esign_room_live(p_token) then
    raise exception 'This signing link no longer works. Open the newest email from C.L.A. Title & Escrow.' using errcode = 'P0001'; end if;
  select * into src from public.signature_requests where id = f.request_id;
  select * into q from public.signature_requests where id = coalesce(p_request, f.request_id);
  select * into s from public.signature_signers where request_id = q.id and profile_id = f.profile_id;
  if q.id is null or s.request_id is null or q.deal_id <> src.deal_id or q.provider <> 'cla' or s.status <> 'signed' then
    raise exception 'That document is not one of yours.' using errcode = 'P0001'; end if;
  select * into d from public.documents where id = q.signed_document_id;
  if q.status <> 'signed' or d.id is null or d.storage_path is null then raise exception 'The completed document is not ready yet. Try again in a minute.' using errcode = 'P0001'; end if;
  if not private.esign_can_see(f.profile_id, d.id) then raise exception 'That document is not one of yours.' using errcode = 'P0001'; end if;
  return jsonb_build_object('name', d.name, 'path', d.storage_path);
end $fn$;

-- 7. the outbox: the link only for its own signer (a guest: the guest's own address), skipped when no longer needed
create or replace function private.trg_esign_link_only_signer() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare tok text; e public.signature_evidence; guest boolean; ok boolean := false;
begin
  if new.template_key = 'esign_request' and coalesce(new.body, '') ~ '#/sign/[A-Za-z0-9_-]{43}' then
    tok := substring(new.body from '#/sign/([A-Za-z0-9_-]{43})');
    select * into e from public.signature_evidence x where x.access_hash = private.esign_token_hash(tok);
    if e.request_id is not null then
      select s.is_guest into guest from public.signature_signers s where s.request_id = e.request_id and s.profile_id = e.profile_id;
      ok := case when coalesce(guest, false) then new.to_profile_id is null and lower(btrim(coalesce(new.to_email, ''))) = e.signer_email
                 else new.to_profile_id is not distinct from e.profile_id and new.task_id is not distinct from (select s.task_id from public.signature_signers s where s.request_id = e.request_id and s.profile_id = e.profile_id) end;
    end if;
    if not ok then
      new.body := regexp_replace(regexp_replace(new.body, 'https://testportal\.clatitle\.com/#/sign/[A-Za-z0-9_-]{43}',
                    case when new.task_id is null then 'https://testportal.clatitle.com/#/deals/' || coalesce(new.deal_id::text, '') || '/documents (only the person it was sent to can sign)'
                         else 'https://testportal.clatitle.com/#/deals/' || coalesce(new.deal_id::text, '') || '/tasks/' || coalesce(new.task_id::text, '') || ' (the signer signs in with their own portal login)' end),
                    'You do not need (your portal password|a portal account)\. The link is just for you and works for 30 days or until you sign\.', 'Only the signer can sign.');
    end if;
  end if;
  return new;
end $fn$;

create or replace function private.esign_skip_queued_email(p_request uuid, p_profile uuid, p_why text) returns void
language sql security definer set search_path = pg_catalog, public as $fn$
  update public.outbox o set status = 'skipped', status_reason = left(p_why, 500), processed_at = now()
   where o.template_key = 'esign_request' and o.status = 'queued'
     and (o.task_id in (select s.task_id from public.signature_signers s where s.request_id = p_request and (p_profile is null or s.profile_id = p_profile))
          or (o.task_id is null and o.deal_id = (select q.deal_id from public.signature_requests q where q.id = p_request)
              and private.esign_token_hash(substring(o.body from '#/sign/([A-Za-z0-9_-]{43})')) in
                  (select e.access_hash from public.signature_evidence e where e.request_id = p_request and e.access_hash is not null and (p_profile is null or e.profile_id = p_profile)))) $fn$;

-- 8. completed: guests get the Completed email too; names everywhere come from esign_name
create or replace function private.trg_esign_done_link_owner() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare tok text; l private.esign_done_links; g public.signature_guests;
begin
  if new.template_key = 'esign_completed' then
    tok := substring(coalesce(new.body, '') from '#/signed/([A-Za-z0-9_-]{43})');
    if tok is not null then
      select * into l from private.esign_done_links where token_hash = private.esign_token_hash(tok);
      select * into g from public.signature_guests where id = l.profile_id;
      if l.profile_id is null or (g.id is null and new.to_profile_id is distinct from l.profile_id)
         or (g.id is not null and (new.to_profile_id is not null or lower(btrim(coalesce(new.to_email, ''))) <> g.email)) then
        new.body := replace(regexp_replace(new.body, 'https://testportal\.clatitle\.com/#/signed/[A-Za-z0-9_-]{43}',
                      'https://testportal.clatitle.com/#/deals/' || coalesce(new.deal_id::text, '') || '/documents (sign in with your own portal login)'),
                      'It opens straight away. You do not need your portal password or a code.', 'Sign in to the portal to open it.');
      end if;
    end if;
  end if;
  return new;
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
              'Completed: ' || coalesce(nullif(docname, ''), 'your document') || ' for ' || coalesce(fno, prop, 'your order'),
              'Hello ' || nm || E',\n\n'
                || E'Everyone has signed this document. The completed copy is ready:\n\n'
                || 'File number: ' || coalesce(fno, '-') || E'\n'
                || 'Property: ' || coalesce(prop, '-') || E'\n'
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

create or replace function private.esign_done_open(p_token text, p_ip text, p_ua text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $fn$
declare l private.esign_done_links; q public.signature_requests; d public.documents; dl public.deals;
begin
  perform private.assert_esign_service();
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{43}$' then return jsonb_build_object('status', 'invalid'); end if;
  select * into l from private.esign_done_links where token_hash = private.esign_token_hash(p_token);
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  if l.expires_at < now() then return jsonb_build_object('status', 'expired'); end if;
  select * into q from public.signature_requests where id = l.request_id;
  select * into d from public.documents where id = q.signed_document_id;
  if q.id is null or d.id is null or d.storage_path is null then return jsonb_build_object('status', 'invalid'); end if;
  select * into dl from public.deals where id = q.deal_id;
  if not exists (select 1 from public.signature_events v where v.request_id = q.id and v.profile_id = l.profile_id and v.event = 'completed_viewed' and v.at > now() - interval '10 minutes') then
    perform private.esign_room_event(q.id, l.profile_id, 'completed_viewed', private.esign_name(l.profile_id) || ' opened the completed document from the email link', p_ip, p_ua); end if;
  return jsonb_build_object('status', 'ready', 'docName', d.name, 'path', d.storage_path, 'dealId', q.deal_id, 'completedAt', q.completed_at,
    'fileNumber', coalesce(dl.file_number, ''), 'property', btrim(concat_ws(', ', nullif(dl.street, ''), nullif(dl.city, ''), nullif(btrim(concat_ws(' ', dl.state, dl.zip)), ''))));
end $fn$;

create or replace function private.esign_done_payload(p_request uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select jsonb_build_object('requestId', q.id, 'envelopeId', q.envelope_id, 'dealId', q.deal_id, 'docName', d.name, 'docPath', d.storage_path, 'docSha256', q.doc_sha256,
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

-- 9. the portal's Signatures list and certificate: guest names, the signing order
create or replace function private.esign_json(q public.signature_requests, p_me uuid, p_staff boolean) returns jsonb
language sql stable security definer set search_path = pg_catalog, public as $fn$
  select jsonb_build_object(
    'id', q.id, 'dealId', q.deal_id, 'docId', q.document_id, 'docName', coalesce((select name from public.documents where id = q.document_id), 'document'),
    'docKind', q.doc_kind, 'docSha256', q.doc_sha256, 'altaFingerprint', case when p_staff then q.alta_fingerprint end, 'lenderConfirmed', q.lender_confirmed,
    'provider', q.provider, 'status', q.status, 'message', q.message, 'requestedBy', q.requested_by, 'requestedByName', private.person_name(q.requested_by),
    'requestedAt', q.requested_at, 'completedAt', q.completed_at, 'cancelledAt', q.cancelled_at, 'signedDocumentId', q.signed_document_id,
    'signedDocumentName', (select name from public.documents where id = q.signed_document_id), 'signingOrder', q.signing_order,
    'signers', coalesce((select jsonb_agg(jsonb_build_object(
        'profileId', s.profile_id, 'name', private.esign_name(s.profile_id), 'roleLabel', s.role_label, 'taskId', s.task_id, 'status', s.status,
        'signedAt', s.signed_at, 'typedName', s.typed_name, 'method', e.method, 'declinedAt', e.declined_at, 'declineReason', e.decline_reason,
        'isMe', s.profile_id = p_me, 'guest', s.is_guest, 'signOrder', s.sign_order,
        'canSign', s.profile_id = p_me and s.status = 'requested' and q.status = 'requested' and private.esign_turn_ok(q.id, s.profile_id)) order by s.sign_order nulls last, private.esign_name(s.profile_id))
      from public.signature_signers s left join public.signature_evidence e on e.request_id = s.request_id and e.profile_id = s.profile_id
      where s.request_id = q.id), '[]'::jsonb)) $fn$;

create or replace function private.rpc_esign_certificate(p_request uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $fn$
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
        'name', private.esign_name(s.profile_id), 'roleLabel', s.role_label, 'email', e.signer_email, 'status', s.status,
        'signedAt', s.signed_at, 'typedName', s.typed_name, 'method', e.method, 'image', e.signature_image, 'consentAt', e.consent_at,
        'codeSentAt', e.code_sent_at, 'codeVerifiedAt', e.code_verified_at, 'ip', e.signer_ip, 'userAgent', e.user_agent,
        'certificate', s.certificate, 'declinedAt', e.declined_at, 'declineReason', e.decline_reason, 'guest', s.is_guest, 'signOrder', s.sign_order)
      else jsonb_build_object('name', private.esign_name(s.profile_id), 'roleLabel', s.role_label, 'status', s.status, 'signedAt', s.signed_at, 'typedName', s.typed_name)
      end order by s.sign_order nulls last, private.esign_name(s.profile_id))
      from public.signature_signers s left join public.signature_evidence e on e.request_id = s.request_id and e.profile_id = s.profile_id
      where s.request_id = q.id), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', ev.at, 'event', ev.event, 'detail', ev.detail, 'who', case when ev.profile_id is null then '' else private.esign_name(ev.profile_id) end,
        'ip', case when staff or ev.profile_id = me then ev.ip else '' end) order by ev.at, ev.id) from public.signature_events ev where ev.request_id = q.id), '[]'::jsonb));
end $fn$;

-- 10. who can call what
revoke all on function private.trg_esign_signer_who() from public, anon, authenticated;
revoke all on function private.trg_esign_done_links_gone() from public, anon, authenticated;
revoke all on function private.esign_name(uuid) from public, anon, authenticated;
revoke all on function private.esign_can_see(uuid, uuid) from public, anon, authenticated;
revoke all on function private.esign_turn_ok(uuid, uuid) from public, anon, authenticated;
revoke all on function private.esign_role_tag(text, boolean) from public, anon, authenticated;
revoke all on function private.esign_queue_sign_email(uuid, uuid) from public, anon, authenticated;
revoke all on function private.esign_send_next(uuid) from public, anon, authenticated;
revoke all on function private.trg_esign_turn_guard() from public, anon, authenticated;
revoke all on function private.trg_esign_next_turn() from public, anon, authenticated;
revoke all on function private.rpc_esign_recipients(uuid) from public, anon;
revoke all on function private.rpc_esign_send(uuid, jsonb, text, text, text, text, boolean, jsonb, boolean) from public, anon;
revoke all on function public.esign_recipients(uuid) from public, anon;
revoke all on function public.esign_send(uuid, jsonb, text, text, text, text, boolean, jsonb, boolean) from public, anon;
grant execute on function private.rpc_esign_recipients(uuid) to authenticated;
grant execute on function private.rpc_esign_send(uuid, jsonb, text, text, text, text, boolean, jsonb, boolean) to authenticated;
grant execute on function public.esign_recipients(uuid) to authenticated;
grant execute on function public.esign_send(uuid, jsonb, text, text, text, text, boolean, jsonb, boolean) to authenticated;

-- self-check
do $chk$ begin
  if has_table_privilege('authenticated', 'public.signature_guests', 'select') or has_table_privilege('anon', 'public.signature_guests', 'select') then
    raise exception 'ff123: signature_guests must stay closed'; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.signature_guests'::regclass) then raise exception 'ff123: signature_guests needs row level security'; end if;
  if has_function_privilege('anon', 'public.esign_send(uuid, jsonb, text, text, text, text, boolean, jsonb, boolean)', 'execute')
     or has_function_privilege('anon', 'public.esign_recipients(uuid)', 'execute') then raise exception 'ff123: anon must not send or list'; end if;
  if has_function_privilege('authenticated', 'private.esign_queue_sign_email(uuid, uuid)', 'execute') then raise exception 'ff123: the email helper is not for signed-in users'; end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'private' and p.prosecdef and (p.proname like 'esign%' or p.proname like 'rpc_esign%' or p.proname like 'trg_esign%')
                and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')) then
    raise exception 'ff123: every security definer e-sign function pins its search_path'; end if;
end $chk$;

commit;
