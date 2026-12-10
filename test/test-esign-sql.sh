#!/bin/sh
# ESIGN-1 (John, Dec 9 2026): CLA's own e-signing. Disposable database only: builds a small stand-in schema, applies
# supabase/migrations/20261209190000_esign_cla.sql, signs in as role authenticated (one person per connection) and checks the rules.
# Then applies the rollback and checks the demo functions are back. Does not connect to the hosted TEST project.
# ESIGN-2 (John, verbal on a call, Dec 10 2026): also applies 20261210160000_esign_request_email.sql and checks the "please sign" email queued
# for each signer (recipient, subject, link, sender), none for non-signers, one per signer per request, skipped on cancel / decline / sign,
# never blocking a request, and its rollback.
# ESIGN-SIMPLE (John, chat Dec 10 2026 3:50-3:53 PM ET): also applies 20261210170000_esign_fresh_login.sql and checks that a portal sign-in from the last
# 30 minutes (read from auth.sessions through the verified JWT's session_id, never from anything the browser sends) replaces the emailed code,
# that an older, missing, ended, foreign or made-up session still needs the code, who was verified how, every signer role, and its rollback.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_esign_$$
psql_super() { sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
cleanup() { sudo -u postgres psql -X -q -d postgres -c "drop database if exists $DB;" >/dev/null 2>&1 || true; }
trap cleanup EXIT
sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB;" -c "create database $DB;"
fails=0
ok() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3 (got [$1], expected [$2])"; fails=$((fails + 1)); fi; }
# as <profile-uuid> <sql> : one statement as that person (role authenticated), prints the value or ERR:<message>
as() { out=$(sudo -u postgres psql -X -q -t -A -d "$DB" -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false); select set_config('request.headers', '{\"x-forwarded-for\": \"203.0.113.9, 10.0.0.1\"}', false);" -c "$2" 2>&1) && printf '%s' "$out" | tail -n 1 || printf 'ERR:%s' "$(printf '%s' "$out" | grep -o 'ERROR: .*' | head -n 1 | sed 's/^ERROR:  *//')"; }
# as_s <profile-uuid> <session-id> <sql> : the same, with the session_id claim a verified Supabase JWT carries
as_s() { out=$(sudo -u postgres psql -X -q -t -A -d "$DB" -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false); select set_config('request.jwt.claims', '{\"sub\": \"$1\", \"role\": \"authenticated\", \"session_id\": \"$2\"}', false); select set_config('request.headers', '{\"x-forwarded-for\": \"203.0.113.9, 10.0.0.1\"}', false);" -c "$3" 2>&1) && printf '%s' "$out" | tail -n 1 || printf 'ERR:%s' "$(printf '%s' "$out" | grep -o 'ERROR: .*' | head -n 1 | sed 's/^ERROR:  *//')"; }
q() { sudo -u postgres psql -X -q -t -A -d "$DB" -c "$1"; }

psql_super <<'SQL'
create schema if not exists auth; create schema if not exists private; create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
end $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
-- the slice of Supabase's auth.sessions the ESIGN-SIMPLE sign-in test reads (id, user, when this sign-in began, optional end time)
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null, created_at timestamptz not null default now(), not_after timestamptz);
grant usage on schema auth, public, private, extensions to authenticated;
grant execute on function auth.uid() to authenticated;
create table public.profiles (id uuid primary key, email text not null default '', first_name text not null, last_name text not null default '', role text not null, status text not null default 'active', is_admin boolean default false);
create table public.deals (id uuid primary key, file_number text, street text, city text, state text, zip text, loan_amount numeric, processor_id uuid);
create table public.documents (id uuid primary key default gen_random_uuid(), deal_id uuid, name text not null, mime_type text not null default 'application/pdf', wire_instructions boolean not null default false, visibility text default 'all');
create table public.contacts (id uuid primary key default gen_random_uuid(), profile_id uuid);
create table public.deal_participants (id uuid primary key default gen_random_uuid(), deal_id uuid, contact_id uuid, role text);
create table public.tasks (id uuid primary key default gen_random_uuid(), deal_id uuid, title text, description text, assigned_role text, status text, due_date date, created_by uuid,
  kind text, participant_id uuid, owner_profile_id uuid, signature_request_id uuid, completed_at timestamptz, completed_by uuid);
create table public.notifications (id uuid primary key default gen_random_uuid(), profile_id uuid, kind text, deal_id uuid, title text, link text);
create table public.activity (id uuid primary key default gen_random_uuid(), deal_id uuid, action text, detail text);
create table public.outbox (id uuid primary key default gen_random_uuid(), to_profile_id uuid, to_email text, to_name text, subject text, body text, deal_id uuid, created_by uuid,
  kind text not null default '', template_key text not null default '', status text not null default 'queued', created_at timestamptz default now(),
  task_id uuid, sender_type text not null default 'other', sender_profile_id uuid, from_email text, from_name text, sender_fallback boolean not null default false,
  sender_fallback_reason text, status_reason text, processed_at timestamptz);
-- ESIGN-2 stand-ins for what TEST already has: the connected Gmail accounts, "who sends a row" (20261131460000) and the outbox_sender trigger's processor rule
create table public.mail_accounts (profile_id uuid not null, email text not null, status text not null default 'connected', connected_at timestamptz not null default now());
create or replace function private.outbox_sender_of(p_template text, p_sender uuid, p_deal uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public as $$
  select case when p_template = 'added_to_order' and p_sender is not null then p_sender
              else (select d.processor_id from public.deals d where d.id = p_deal) end $$;
revoke all on function private.outbox_sender_of(text, uuid, uuid) from public, anon, authenticated;
create or replace function private.outbox_sender() returns trigger language plpgsql as $$
declare p public.profiles;
begin
  if new.sender_type = 'processor' then
    select pr.* into p from public.deals d join public.profiles pr on pr.id = d.processor_id where d.id = new.deal_id;
    if found then new.from_email := p.email; new.from_name := trim(p.first_name || ' ' || p.last_name); new.sender_profile_id := p.id; end if;
  end if;
  return new;
end $$;
create trigger outbox_sender before insert on public.outbox for each row execute function private.outbox_sender();
create table public.agreements (code text not null, version integer not null default 1, title text not null, body text not null);
create table public.agreement_acks (id uuid not null default gen_random_uuid(), deal_id uuid not null, agreement_code text not null, version integer not null, profile_id uuid not null, role_label text not null, acknowledged_at timestamptz not null default now());
-- the same shape the precondition has, plus the constraints TEST has on these tables (read from TEST Dec 10 2026).
-- signature_requests_provider_check is the one that refused John's "Send for signature" on Dec 10 2026 (provider 'cla').
create table public.signature_requests (id uuid not null default gen_random_uuid() primary key, deal_id uuid not null, document_id uuid not null, provider text not null default 'demo'::text, envelope_id text not null default ''::text, message text not null default ''::text, status text not null default 'requested'::text, requested_by uuid not null, requested_at timestamp with time zone not null default now(), completed_at timestamp with time zone);
create table public.signature_signers (request_id uuid not null, profile_id uuid not null, role_label text not null, task_id uuid, status text not null default 'requested'::text, signed_at timestamp with time zone, typed_name text, certificate text, primary key (request_id, profile_id));
alter table public.signature_requests add constraint signature_requests_provider_check check (provider = any (array['demo'::text, 'docusign'::text, 'dropbox_sign'::text]));
alter table public.signature_signers add constraint signature_signers_check check ((status = 'signed'::text) = (signed_at is not null));
alter table public.tasks add constraint tasks_kind_check check (kind = any (array['simple'::text, 'form'::text, 'sign'::text, 'agent'::text]));
alter table public.tasks add constraint tasks_status_check check (status = any (array['todo'::text, 'in_progress'::text, 'done'::text, 'blocked'::text, 'cancelled'::text]));
alter table public.tasks add constraint tasks_assigned_role_check check (assigned_role = any (array['Processor'::text, 'Preprocessor'::text, 'Sales Person'::text, 'Sales Team'::text, 'Transaction Coordinator'::text, 'Buyer Agent'::text, 'Listing Agent'::text, 'Client-Buyer'::text, 'Client-Seller'::text]));
create or replace function private.effective_uid() returns uuid language sql stable as $$ select auth.uid() $$;
create or replace function private.is_viewing_as() returns boolean language sql stable as $$ select coalesce(current_setting('cla.test_view_as', true), '') = 'on' $$;
create or replace function private.me_role() returns text language sql stable security definer set search_path to pg_catalog, public as $$ select role from public.profiles where id = private.effective_uid() and status = 'active' $$;
create or replace function private.is_manager() returns boolean language sql stable security definer set search_path to pg_catalog, public as $$ select coalesce(private.me_role() in ('Processor', 'Preprocessor', 'Transaction Coordinator', 'Admin', 'Super admin'), false) $$;
create or replace function private.is_staffish() returns boolean language sql stable security definer set search_path to pg_catalog, public as $$ select coalesce(private.me_role() <> 'Outside user', false) $$;
create or replace function private.can_access_deal(d uuid) returns boolean language sql stable security definer set search_path to pg_catalog, public as $$
  select private.is_staffish() or exists (select 1 from public.deal_participants dp join public.contacts c on c.id = dp.contact_id where dp.deal_id = d and c.profile_id = private.effective_uid()) $$;
create or replace function private.person_name(pid uuid) returns text language sql stable security definer set search_path to pg_catalog, public as $$ select coalesce((select trim(first_name || ' ' || last_name) from public.profiles where id = pid), 'Unknown') $$;
create or replace function private.file_roles_of(pid uuid, d uuid) returns text[] language sql stable security definer set search_path to pg_catalog, public as $$
  select array_agg(dp.role) from public.deal_participants dp join public.contacts c on c.id = dp.contact_id where dp.deal_id = d and c.profile_id = pid $$;
create or replace function private.role_text(r text[]) returns text language sql immutable as $$ select array_to_string(r, ' / ') $$;
create or replace function private.doc_visible_to(pid uuid, doc uuid) returns boolean language sql stable security definer set search_path to pg_catalog, public as $$
  select (select visibility from public.documents where id = doc) = 'all' $$;
create or replace function private.notify(p_ids uuid[], p_kind text, p_deal uuid, p_title text, p_link text) returns void language sql security definer set search_path to pg_catalog, public as $$
  insert into public.notifications (profile_id, kind, deal_id, title, link) select x, p_kind, p_deal, p_title, p_link from unnest(p_ids) x $$;
create or replace function private.log_activity(p_deal uuid, p_action text, p_entity text, p_id uuid, p_detail text) returns void language sql security definer set search_path to pg_catalog, public as $$
  insert into public.activity (deal_id, action, detail) values (p_deal, p_action, p_detail) $$;
-- the demo functions TEST has today (the migration drops them; the rollback brings them back)
create or replace function private.rpc_request_signature(p_doc uuid, p_signers uuid[], p_message text default '') returns uuid language sql as $$ select null::uuid $$;
create or replace function private.rpc_sign_document(p_request uuid, p_typed_name text, p_adopt boolean) returns text language sql as $$ select ''::text $$;
create or replace function public.request_signature(p_doc uuid, p_signers uuid[], p_message text default '') returns uuid language sql as $$ select null::uuid $$;
create or replace function public.sign_document(p_request uuid, p_typed_name text, p_adopt boolean) returns text language sql as $$ select ''::text $$;
create or replace function public.cancel_signature_request(p_request uuid) returns void language plpgsql set search_path to pg_catalog, public as $$ begin perform private.rpc_cancel_signature_request(p_request); end $$;
grant select on all tables in schema public to authenticated;
-- as on TEST: signed-in (and signed-out) users hold table grants on the signature tables, and a row policy decides which rows they see
-- (private.sig_visible: the signer, staff, and the agents on the file). Rule 27 review on PR 603 found the code hash readable through this.
grant select on public.signature_signers, public.signature_requests to anon;
create or replace function private.sig_visible(p_request uuid) returns boolean language sql stable security definer set search_path to pg_catalog, public as $$
  select private.is_staffish() or exists (select 1 from public.signature_signers s where s.request_id = p_request and s.profile_id = private.effective_uid())
      or exists (select 1 from public.signature_requests q join public.deal_participants dp on dp.deal_id = q.deal_id join public.contacts c on c.id = dp.contact_id
                  where q.id = p_request and c.profile_id = private.effective_uid() and dp.role in ('Buyer Agent', 'Listing Agent')) $$;
alter table public.signature_signers enable row level security;
create policy signature_signers_select on public.signature_signers for select to authenticated using (private.sig_visible(request_id));

insert into public.agreements values ('e_consent', 1, 'Consent to Electronic Records and Signatures', 'text');
insert into public.profiles (id, email, first_name, last_name, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'pat@clatitle.com', 'Pat', 'Processor', 'Processor'),
  ('00000000-0000-0000-0000-0000000000b1', 'clatestportal+buyer@gmail.com', 'Bea', 'Buyer', 'Outside user'),
  ('00000000-0000-0000-0000-0000000000b2', '', 'Nomail', 'Buyer', 'Outside user'),
  ('00000000-0000-0000-0000-0000000000c1', 'clatestportal+seller@gmail.com', 'Sam', 'Seller', 'Outside user'),
  ('00000000-0000-0000-0000-0000000000d1', 'clatestportal+agent@gmail.com', 'Lia', 'Agent', 'Outside user'),
  ('00000000-0000-0000-0000-0000000000e1', 'clatestportal+buyeragent@gmail.com', 'Ben', 'Buyeragent', 'Outside user'),
  ('00000000-0000-0000-0000-0000000000f1', 'clatestportal+processor@gmail.com', 'Portal', 'Mailbox', 'Processor');
insert into public.deals values ('00000000-0000-0000-0000-000000000d00', 'MD-26-1', '1 Main St', 'Rockville', 'MD', '20850', 300000, '00000000-0000-0000-0000-0000000000a1');
insert into public.contacts (id, profile_id) values
  ('00000000-0000-0000-0000-00000000c0b1', '00000000-0000-0000-0000-0000000000b1'), ('00000000-0000-0000-0000-00000000c0b2', '00000000-0000-0000-0000-0000000000b2'),
  ('00000000-0000-0000-0000-00000000c0c1', '00000000-0000-0000-0000-0000000000c1'), ('00000000-0000-0000-0000-00000000c0d1', '00000000-0000-0000-0000-0000000000d1');
insert into public.deal_participants (deal_id, contact_id, role) values
  ('00000000-0000-0000-0000-000000000d00', '00000000-0000-0000-0000-00000000c0b1', 'Client-Buyer'),
  ('00000000-0000-0000-0000-000000000d00', '00000000-0000-0000-0000-00000000c0b2', 'Client-Buyer'),
  ('00000000-0000-0000-0000-000000000d00', '00000000-0000-0000-0000-00000000c0c1', 'Client-Seller'),
  ('00000000-0000-0000-0000-000000000d00', '00000000-0000-0000-0000-00000000c0d1', 'Listing Agent');
insert into public.documents (id, deal_id, name, mime_type) values
  ('00000000-0000-0000-0000-0000000d0c01', '00000000-0000-0000-0000-000000000d00', 'ALTA Seller.pdf', 'application/pdf'),
  ('00000000-0000-0000-0000-0000000d0c02', '00000000-0000-0000-0000-000000000d00', 'ALTA Buyer.pdf', 'application/pdf'),
  ('00000000-0000-0000-0000-0000000d0c03', '00000000-0000-0000-0000-000000000d00', 'notes.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
  ('00000000-0000-0000-0000-0000000d0c04', '00000000-0000-0000-0000-000000000d00', 'Payoff authorization.pdf', 'application/pdf'),
  ('00000000-0000-0000-0000-0000000d0c05', '00000000-0000-0000-0000-000000000d00', 'Extra one.pdf', 'application/pdf'),
  ('00000000-0000-0000-0000-0000000d0c06', '00000000-0000-0000-0000-000000000d00', 'Extra two.pdf', 'application/pdf'),
  ('00000000-0000-0000-0000-0000000d0c07', '00000000-0000-0000-0000-000000000d00', 'Extra three.pdf', 'application/pdf');
SQL
psql_super -f "$ROOT/supabase/migrations/20261209190000_esign_cla.sql"
# the provider fix (Dec 10 2026): without it the request below fails with signature_requests_provider_check, as on TEST
psql_super -f "$ROOT/supabase/migrations/20261210150000_esign_provider_cla.sql"
ok "$(q "select pg_get_constraintdef(oid) from pg_constraint where conname = 'signature_requests_provider_check'")" "CHECK ((provider = ANY (ARRAY['demo'::text, 'docusign'::text, 'dropbox_sign'::text, 'cla'::text])))" "the provider check allows cla"

# ESIGN-2: the "please sign" email (applied once, after ESIGN-1 and the provider fix)
psql_super -f "$ROOT/supabase/migrations/20261210160000_esign_request_email.sql"
# ESIGN-SIMPLE: a recent portal sign-in replaces the emailed code (applied once, after ESIGN-2)
psql_super -f "$ROOT/supabase/migrations/20261210170000_esign_fresh_login.sql"

P=00000000-0000-0000-0000-0000000000a1; B=00000000-0000-0000-0000-0000000000b1; B2=00000000-0000-0000-0000-0000000000b2; S=00000000-0000-0000-0000-0000000000c1; A=00000000-0000-0000-0000-0000000000d1
DEAL=00000000-0000-0000-0000-000000000d00; DOCS=00000000-0000-0000-0000-0000000d0c01; DOCB=00000000-0000-0000-0000-0000000d0c02; DOCX=00000000-0000-0000-0000-0000000d0c03; DOCP=00000000-0000-0000-0000-0000000d0c04
SHA=$(printf 'a%.0s' $(seq 1 64))

r=$(as "$S" "select public.esign_request('$DOCS', array['$S']::uuid[], '', '$SHA', 'alta_seller')"); case "$r" in ERR:*processor*) echo "ok a seller cannot send for signature";; *) echo "FAIL seller sent for signature: $r"; fails=$((fails + 1));; esac
r=$(as "$P" "select public.esign_request('$DOCS', array['$B']::uuid[], '', '$SHA', 'alta_seller')"); case "$r" in ERR:*Only\ the\ sellers*) echo "ok a buyer is refused on the seller's ALTA";; *) echo "FAIL buyer on seller ALTA: $r"; fails=$((fails + 1));; esac
r=$(as "$P" "select public.esign_request('$DOCB', array['$B']::uuid[], '', '$SHA', 'alta_buyer', null, false)"); case "$r" in ERR:*closing\ instructions*) echo "ok a financed buyer ALTA needs the lender check";; *) echo "FAIL buyer ALTA without lender check: $r"; fails=$((fails + 1));; esac
r=$(as "$P" "select public.esign_request('$DOCX', array['$S']::uuid[], '', '$SHA', 'document')"); case "$r" in ERR:*Only\ a\ PDF*) echo "ok only a PDF can be sent";; *) echo "FAIL non-PDF accepted: $r"; fails=$((fails + 1));; esac
r=$(as "$P" "select public.esign_request('$DOCS', array['$S']::uuid[], '', 'nothex', 'alta_seller')"); case "$r" in ERR:*fingerprint*) echo "ok a bad fingerprint is refused";; *) echo "FAIL bad fingerprint accepted: $r"; fails=$((fails + 1));; esac
r=$(as "$P" "select public.esign_request('$DOCB', array['$B2']::uuid[], '', '$SHA', 'alta_buyer', null, true)"); case "$r" in ERR:*no\ email*) echo "ok a signer with no email is refused";; *) echo "FAIL signer without email: $r"; fails=$((fails + 1));; esac

RQ=$(as "$P" "select public.esign_request('$DOCS', array['$S']::uuid[], 'Please sign', '$SHA', 'alta_seller', 'fp1', false)")
case "$RQ" in ERR:*) echo "FAIL processor request: $RQ"; fails=$((fails + 1));; *) echo "ok the processor sends the seller's ALTA";; esac
ok "$(q "select count(*) from public.tasks where signature_request_id = '$RQ' and kind = 'sign' and owner_profile_id = '$S'")" "1" "the seller gets one Sign task"
# ESIGN-2: the seller is emailed that there is something to sign
TASK=$(q "select task_id from public.signature_signers where request_id = '$RQ' and profile_id = '$S'")
ok "$(q "select count(*) from public.outbox where kind = 'esign_request'")" "1" "one 'please sign' email is queued for the one signer"
ok "$(q "select to_email || '|' || to_profile_id || '|' || subject || '|' || template_key || '|' || (task_id = '$TASK') || '|' || (deal_id = '$DEAL') || '|' || (created_by = '$P') || '|' || status from public.outbox where kind = 'esign_request'")" "clatestportal+seller@gmail.com|$S|You have a document to sign for MD-26-1|esign_request|true|true|true|queued" "the email goes to the signer's own login address with the file number in the subject"
ok "$(q "select body like '%https://testportal.clatitle.com/#/deals/$DEAL/tasks/$TASK' || chr(10) || '%' from public.outbox where kind = 'esign_request'")" "t" "the email links straight to the signer's Sign task"
ok "$(q "select (body like '%File number: MD-26-1%') and (body like '%Property: 1 Main St, Rockville, MD 20850%') and (body like '%Document: ALTA Seller.pdf%') and (body like 'Hello Sam,%') and (body like '%Pat Processor at C.L.A. Title & Escrow%') from public.outbox where kind = 'esign_request'")" "t" "the email names the file, the property, the document and who asked"
ok "$(q "select count(*) from public.outbox where kind = 'esign_request' and (regexp_replace(body, 'https://[^ ]*', '') ~ '[0-9]{6}' or body ~* 'wire|routing|password' or body like '%Please sign%')")" "0" "the email holds no code, no wire words and not the staff message"
ok "$(q "select count(*) from public.outbox where kind = 'esign_request' and to_profile_id in ('$B', '$A', '$P')")" "0" "nobody who is not a signer is emailed"
ok "$(q "select sender_type || '|' || coalesce(sender_profile_id::text, '-') || '|' || from_email || '|' || sender_fallback from public.outbox where kind = 'esign_request'")" "processor|$P|pat@clatitle.com|true" "no portal mailbox connected: falls back to the file's processor Gmail and says so"
ok "$(q "select sender_fallback_reason from public.outbox where kind = 'esign_request'")" "The portal mailbox (testportal@clatitle.com) is not connected, so this goes from the file processor's Gmail." "the fallback reason is plain"
r=$(q "insert into public.outbox (to_profile_id, to_email, subject, body, task_id, kind, template_key) values ('$S', 'x@example.test', 's', 'b', '$TASK', 'esign_request', 'esign_request')" 2>&1 || true); case "$r" in *outbox_esign_request_once*) echo "ok a second email for the same Sign task is refused";; *) echo "FAIL duplicate email for one task: $r"; fails=$((fails + 1));; esac
ok "$(q "select provider || '/' || doc_kind || '/' || doc_sha256 from public.signature_requests where id = '$RQ'")" "cla/alta_seller/$SHA" "the request keeps the kind and the fingerprint"
r=$(as "$P" "select public.esign_request('$DOCS', array['$S']::uuid[], '', '$SHA', 'alta_seller')"); case "$r" in ERR:*already\ has*) echo "ok no second open request for the same person";; *) echo "FAIL duplicate request: $r"; fails=$((fails + 1));; esac

ok "$(as "$S" "select (public.esign_view('$RQ') ->> 'canSign') || '/' || (public.esign_view('$RQ') -> 'mine' ->> 'maskedEmail')")" "true/c***@gmail.com" "the seller's view: can sign, masked email"
r=$(as "$B" "select public.esign_view('$RQ')"); case "$r" in ERR:*not\ found*) echo "ok the buyer cannot open the seller's request";; *) echo "FAIL buyer opened seller request: $r"; fails=$((fails + 1));; esac
r=$(as "$S" "select public.esign_sign('$RQ', '000000', 'Sam Seller', 'typed', 'data:image/png;base64,' || repeat('A', 300), true)"); case "$r" in ERR:*Consent*) echo "ok signing waits for the e-consent";; *) echo "FAIL signed without consent: $r"; fails=$((fails + 1));; esac
q "insert into public.agreement_acks (deal_id, agreement_code, version, profile_id, role_label) values ('$DEAL', 'e_consent', 1, '$S', 'Seller')" >/dev/null
# ESIGN-SIMPLE (rule 5): this one used to expect an error. With no recent sign-in the database now answers {ok:false, needCode:true, error:'...Email me a code'} (not an error) so the page can show the code box; the rule it checks is the same.
ok "$(as "$S" "select (public.esign_sign('$RQ', '000000', 'Sam Seller', 'typed', 'data:image/png;base64,' || repeat('A', 300), true) ->> 'needCode') || '/' || (public.esign_sign('$RQ', '000000', 'Sam Seller', 'typed', 'data:image/png;base64,' || repeat('A', 300), true) ->> 'error')")" 'true/For your security, please get a code by email first. Press "Email me a code".' "signing needs a code when there is no recent sign-in"
r=$(as "$S" "select public.esign_send_code('$RQ', 'TestAgent/1') ->> 'maskedEmail'"); ok "$r" "c***@gmail.com" "the seller gets a code by email"
CODE=$(q "select substring(body from 'code is ([0-9]{6})') from public.outbox where to_profile_id = '$S' and kind = 'esign_code' order by created_at desc limit 1")
ok "$(printf '%s' "$CODE" | grep -c '^[0-9]\{6\}$')" "1" "the email holds a 6-digit code"
ok "$(q "select count(*) from public.signature_evidence where request_id = '$RQ' and code_hash is not null and code_hash <> '$CODE'")" "1" "only a hash of the code is stored"
r=$(as "$S" "select public.esign_send_code('$RQ')"); case "$r" in ERR:*wait\ a\ minute*) echo "ok no second code within a minute";; *) echo "FAIL second code at once: $r"; fails=$((fails + 1));; esac
r=$(as "$A" "select public.esign_sign('$RQ', '$CODE', 'Sam Seller', 'typed', 'data:image/png;base64,' || repeat('A', 300), true)"); case "$r" in ERR:*agent\ cannot*) echo "ok an agent cannot sign for the client";; *) echo "FAIL agent signed: $r"; fails=$((fails + 1));; esac
WRONG=$( [ "$CODE" = "111111" ] && echo 222222 || echo 111111 )
ok "$(as "$S" "select public.esign_sign('$RQ', '$WRONG', 'Sam Seller', 'typed', 'data:image/png;base64,' || repeat('A', 300), true) ->> 'error'")" "That code is not right. 4 tries left." "a wrong code is refused and counted"
ok "$(q "select code_attempts from public.signature_evidence where request_id = '$RQ'")" "1" "the wrong try is kept"
r=$(as "$S" "select public.esign_sign('$RQ', '$CODE', 'Somebody Else', 'typed', 'data:image/png;base64,' || repeat('A', 300), true)"); case "$r" in ERR:*exactly\ as\ shown*) echo "ok the typed name must match";; *) echo "FAIL wrong name accepted: $r"; fails=$((fails + 1));; esac
r=$(sudo -u postgres psql -X -q -t -A -d "$DB" -c "set role authenticated; select set_config('request.jwt.claim.sub', '$S', false); select set_config('cla.test_view_as', 'on', false);" -c "select public.esign_sign('$RQ', '$CODE', 'Sam Seller', 'typed', 'data:image/png;base64,' || repeat('A', 300), true)" 2>&1 || true)
case "$r" in *View\ as*) echo "ok View as cannot sign";; *) echo "FAIL View as signed: $r"; fails=$((fails + 1));; esac
ok "$(as "$S" "select public.esign_sign('$RQ', '$CODE', 'sam  seller', 'drawn', 'data:image/png;base64,' || repeat('A', 300), true, 'TestAgent/1') ->> 'status'")" "signed" "the seller signs with the right code"
ok "$(q "select s.status || '/' || e.method || '/' || e.signer_ip || '/' || (e.consent_at is not null) || '/' || (e.code_hash is null) from public.signature_signers s join public.signature_evidence e using (request_id, profile_id) where request_id = '$RQ'")" "signed/drawn/203.0.113.9/true/true" "the signature keeps method, address and consent; the code is cleared"
ok "$(q "select status from public.tasks where signature_request_id = '$RQ'")" "done" "the Sign task is done"
ok "$(q "select status || '|' || status_reason from public.outbox where kind = 'esign_request' and task_id = '$TASK'")" "skipped|Not sent: the signer had already signed before this email went out." "a signer who signed before the email went out is not emailed"
ok "$(q "select string_agg(event, ',' order by at, id) from public.signature_events where request_id = '$RQ'")" "requested,signer_added,code_sent,code_wrong,code_verified,signed,completed" "every step is in the signing record"
r=$(sudo -u postgres psql -X -q -t -A -d "$DB" -c "update public.signature_events set detail = 'x' where request_id = '$RQ'" 2>&1 || true); case "$r" in *permanent*) echo "ok the signing record cannot be changed";; *) echo "FAIL signing record changed: $r"; fails=$((fails + 1));; esac
r=$(as "$S" "select public.esign_sign('$RQ', '$CODE', 'Sam Seller', 'typed', 'data:image/png;base64,' || repeat('A', 300), true)"); case "$r" in ERR:*already\ signed*) echo "ok no second signature";; *) echo "FAIL signed twice: $r"; fails=$((fails + 1));; esac
ok "$(as "$P" "select (public.esign_certificate('$RQ') -> 'evidence' -> 0 ->> 'ip') || '/' || jsonb_array_length(public.esign_certificate('$RQ') -> 'events')")" "203.0.113.9/7" "staff read the certificate"

# rule 27 review on PR 603: nothing that proves a signature can be read directly by a signed-in user
r=$(as "$S" "select count(*) from public.signature_evidence"); case "$r" in ERR:*permission\ denied*) echo "ok the signer cannot read the evidence table";; *) echo "FAIL signer read evidence: $r"; fails=$((fails + 1));; esac
r=$(as "$A" "select count(*) from public.signature_evidence"); case "$r" in ERR:*permission\ denied*) echo "ok the agent cannot read the evidence table";; *) echo "FAIL agent read evidence: $r"; fails=$((fails + 1));; esac
ok "$(q "select has_table_privilege('authenticated', 'public.signature_signers', 'select')")" "f" "signed-in users keep only column reads on the signers table"
ok "$(as "$A" "select status from public.signature_signers where request_id = '$RQ'")" "signed" "the original signer columns stay readable under the row policy"
ok "$(q "select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'signature_signers' and column_name ~ '(code|email|ip|image|agent)'")" "0" "no secret column is added to the signers table"
r=$(sudo -u postgres psql -X -q -t -A -d "$DB" -c "set role anon;" -c "select count(*) from public.signature_requests" 2>&1 || true); case "$r" in *permission\ denied*) echo "ok signed-out visitors cannot read signature requests";; *) echo "FAIL anon read signature requests: $r"; fails=$((fails + 1));; esac
q "update public.outbox set status = 'sent' where to_profile_id = '$S' and kind = 'esign_code'" >/dev/null
ok "$(q "select count(*) from public.outbox where kind = 'esign_code' and body ~ 'code is [0-9]{6}'")" "0" "the code is blanked from the outbox once sent"
ok "$(as "$P" "select jsonb_array_length(public.esign_list('$DEAL'))")" "1" "staff list the file's requests"
ok "$(as "$B" "select jsonb_array_length(public.esign_list('$DEAL'))")" "0" "the buyer sees none of the seller's requests"
ok "$(as "$P" "select count(*) from public.esign_candidates('$DOCS')")" "4" "candidates: the outside people on the file"

RQ2=$(as "$P" "select public.esign_request('$DOCP', array['$S']::uuid[], '', '$SHA', 'document')")
r=$(as "$S" "select public.esign_decline('$RQ2', '')"); case "$r" in ERR:*what\ is\ wrong*) echo "ok declining needs a reason";; *) echo "FAIL decline without a reason: $r"; fails=$((fails + 1));; esac
as "$S" "select public.esign_decline('$RQ2', 'The payoff amount is wrong')" >/dev/null
ok "$(q "select status from public.signature_requests where id = '$RQ2'")" "declined" "the seller declines with a reason"
ok "$(q "select count(*) from public.notifications where profile_id = '$P' and title like '%did not sign%'")" "1" "the processor is told"
as "$P" "select public.cancel_signature_request('$RQ2')" >/dev/null
ok "$(q "select status from public.signature_requests where id = '$RQ2'")" "cancelled" "a declined request can be cancelled"
as "$P" "select public.esign_attach_signed('$RQ', '$DOCP')" >/dev/null
ok "$(q "select signed_document_id from public.signature_requests where id = '$RQ'")" "$DOCP" "the signed copy is linked"
r=$(as "$P" "select public.esign_attach_signed('$RQ', '$DOCP')"); case "$r" in ERR:*already\ saved*) echo "ok the signed copy is linked once";; *) echo "FAIL linked twice: $r"; fails=$((fails + 1));; esac
ok "$(q "select count(*) from pg_proc where proname in ('request_signature', 'sign_document')")" "0" "the demo functions are gone"

# two signers on one request: each sees only their own evidence on the certificate
RQ3=$(as "$P" "select public.esign_request('$DOCP', array['$S', '$A']::uuid[], '', '$SHA', 'document')")
ok "$(as "$A" "select coalesce((select string_agg(coalesce(x ->> 'email', '-'), ',') from jsonb_array_elements(public.esign_certificate('$RQ3') -> 'evidence') x), '')")" "clatestportal+agent@gmail.com,-" "a co-signer's email is hidden on the certificate"
# 8 wrong codes sent at the same moment: the 5-try limit still holds
q "insert into public.agreement_acks (deal_id, agreement_code, version, profile_id, role_label) values ('$DEAL', 'e_consent', 1, '$A', 'Listing Agent')" >/dev/null
as "$A" "select public.esign_send_code('$RQ3')" >/dev/null
CODE3=$(q "select substring(body from 'code is ([0-9]{6})') from public.outbox where to_profile_id = '$A' and kind = 'esign_code' order by created_at desc limit 1")
W3=$( [ "$CODE3" = "111111" ] && echo 222222 || echo 111111 )
# one wrong try holds its transaction open for 2 seconds while 7 more arrive; without the row lock they would all see 0 tries
sudo -u postgres psql -X -q -t -A -d "$DB" -c "set role authenticated; select set_config('request.jwt.claim.sub', '$A', false); begin; select public.esign_sign('$RQ3', '$W3', 'Lia Agent', 'typed', 'data:image/png;base64,' || repeat('A', 300), true); select pg_sleep(2); commit;" >/dev/null 2>&1 &
sleep 0.7
for i in 1 2 3 4 5 6 7; do as "$A" "select public.esign_sign('$RQ3', '$W3', 'Lia Agent', 'typed', 'data:image/png;base64,' || repeat('A', 300), true)" >/dev/null & done; wait
ok "$(q "select count(*) from public.signature_events where request_id = '$RQ3' and event = 'code_wrong'")" "5" "parallel wrong codes stop at 5"
r=$(as "$A" "select public.esign_sign('$RQ3', '$CODE3', 'Lia Agent', 'typed', 'data:image/png;base64,' || repeat('A', 300), true)"); case "$r" in ERR:*Too\ many\ wrong*) echo "ok the right code is refused after 5 wrong tries";; *) echo "FAIL signed after 5 wrong tries: $r"; fails=$((fails + 1));; esac

# John's path on Dec 10 2026: Send for signature on the buyer's ALTA (lender confirmed)
RQB=$(as "$P" "select public.esign_request('$DOCB', array['$B']::uuid[], '', '$SHA', 'alta_buyer', null, true)")
case "$RQB" in ERR:*) echo "FAIL processor sends the buyer's ALTA: $RQB"; fails=$((fails + 1));; *) echo "ok the processor sends the buyer's ALTA";; esac
ok "$(q "select provider || '/' || doc_kind from public.signature_requests where id = '$RQB'")" "cla/alta_buyer" "the buyer's ALTA request is saved with provider cla"

# ESIGN-2: sender path, every kind of signer, one email each, cancel, never blocking, rollback
ok "$(q "select sender_type || '|' || coalesce(sender_profile_id::text, '-') || '|' || sender_fallback from public.outbox where kind = 'esign_request' and to_profile_id = '$B'")" "processor|$P|true" "the buyer's ALTA email also falls back to the processor while no portal mailbox is connected"
M=00000000-0000-0000-0000-0000000000f1; BA=00000000-0000-0000-0000-0000000000e1
q "insert into public.mail_accounts (profile_id, email, status) values ('$M', 'testportal@clatitle.com', 'connected')" >/dev/null
q "insert into public.contacts (id, profile_id) values ('00000000-0000-0000-0000-00000000c0e1', '$BA'); insert into public.deal_participants (deal_id, contact_id, role) values ('$DEAL', '00000000-0000-0000-0000-00000000c0e1', 'Buyer Agent')" >/dev/null
DOC1=00000000-0000-0000-0000-0000000d0c05; DOC2=00000000-0000-0000-0000-0000000d0c06; DOC3=00000000-0000-0000-0000-0000000d0c07
# all four signer roles on one request: Client-Buyer, Client-Seller, Listing Agent, Buyer Agent
RQ4=$(as "$P" "select public.esign_request('$DOC2', array['$B', '$S', '$A', '$BA']::uuid[], 'Please look', '$SHA', 'document')")
case "$RQ4" in ERR:*) echo "FAIL four signers: $RQ4"; fails=$((fails + 1));; *) echo "ok the processor sends one document to a buyer, a seller, a listing agent and a buyer agent";; esac
ok "$(q "select count(*) from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.request_id = '$RQ4' and o.kind = 'esign_request'")" "4" "four signers, four emails"
ok "$(q "select string_agg(o.to_email, ',' order by o.to_email) from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.request_id = '$RQ4'")" "clatestportal+agent@gmail.com,clatestportal+buyer@gmail.com,clatestportal+buyeragent@gmail.com,clatestportal+seller@gmail.com" "each signer gets it at their own login address, nobody else"
ok "$(q "select count(distinct o.body) || '/' || count(distinct o.task_id) || '/' || bool_and(o.body like '%/tasks/' || o.task_id || chr(10) || '%') from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.request_id = '$RQ4'")" "4/4/true" "each email has its own link to that person's Sign task"
ok "$(q "select count(*) from public.outbox o join public.signature_signers s on s.task_id = o.task_id join public.tasks t on t.id = o.task_id where s.request_id = '$RQ4' and t.owner_profile_id = o.to_profile_id and t.kind = 'sign'")" "4" "every link is to a Sign task owned by the person emailed"
ok "$(q "select distinct sender_type || '|' || sender_profile_id || '|' || from_email || '|' || from_name || '|' || sender_fallback from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.request_id = '$RQ4'")" "other|$M|testportal@clatitle.com|CLA Title Portal|false" "with the portal mailbox connected every email is from testportal@clatitle.com, not the processor"
ok "$(q "select private.outbox_sender_of('esign_request', '$M', '$DEAL') || '/' || private.outbox_sender_of('esign_request', null, '$DEAL') || '/' || private.outbox_sender_of('task_flow_email', '$M', '$DEAL')")" "$M/$P/$P" "the sender rule: the portal mailbox for these emails, the processor for the rest"
ok "$(q "select has_function_privilege('authenticated', 'private.trg_esign_request_email()', 'execute')::text || has_function_privilege('authenticated', 'private.esign_portal_mailbox()', 'execute')::text || has_function_privilege('authenticated', 'private.esign_skip_queued_email(uuid, uuid, text)', 'execute')::text || has_function_privilege('anon', 'private.esign_portal_mailbox()', 'execute')::text || has_function_privilege('authenticated', 'private.esign_mail_text(text)', 'execute')::text")" "falsefalsefalsefalsefalse" "signed-in and signed-out users cannot run the e-sign email functions"
# text that people typed (document name, street) cannot add lines or links to the email
q "update public.documents set name = E'Evil\nBcc: x@example.test https://evil.example/login www.evil.example mailto:a@b.test.pdf' where id = '$DOC3'" >/dev/null
q "update public.deals set street = E'1 Main St\r\nSubject: hacked', file_number = E'MD-26-1\r\nBcc: x@example.test' where id = '$DEAL'" >/dev/null
RQ8=$(as "$P" "select public.esign_request('$DOC3', array['$B']::uuid[], '', '$SHA', 'document')")
ok "$(q "select subject like E'%\n%' or subject like E'%\r%' or subject <> 'You have a document to sign for MD-26-1 Bcc: x@example.test' from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.request_id = '$RQ8'")" "f" "a line break in the file number cannot split the subject"
ok "$(q "select count(*) from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.request_id = '$RQ8' and (body ~* '(https?:|www\\.|//evil|mailto)' and regexp_replace(body, 'https://testportal.clatitle.com/[^ ]*', '') ~* '(https?:|www\\.|//|mailto)')")" "0" "typed text carries no link scheme into the body, only the portal's own link"
ok "$(q "select count(*) from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.request_id = '$RQ8' and body ~ E'\nBcc:' ")" "0" "a document name cannot add a header-looking line"
q "update public.deals set street = '1 Main St', file_number = 'MD-26-1' where id = '$DEAL'" >/dev/null
as "$P" "select public.cancel_signature_request('$RQ8')" >/dev/null
# the TC-only rule copies a row to each of an agent's TCs with the same task: those copies must not be lost
r=$(q "insert into public.outbox (to_profile_id, to_email, subject, body, task_id, kind, template_key) select '$P', 'tc@example.test', 's', 'b', task_id, 'esign_request', 'esign_request' from public.signature_signers where request_id = '$RQB' and profile_id = '$B'" 2>&1 || true)
case "$r" in *ERROR*) echo "FAIL a copy for another recipient was refused: $r"; fails=$((fails + 1));; *) echo "ok a copy of the email to another recipient (a TC) is allowed, only the same recipient twice is not";; esac
# sending again changes nothing
r=$(as "$P" "select public.esign_request('$DOC2', array['$B']::uuid[], '', '$SHA', 'document')"); case "$r" in ERR:*already\ has\ an\ open*) echo "ok pressing Send again is refused";; *) echo "FAIL second open request: $r"; fails=$((fails + 1));; esac
ok "$(q "select count(*) from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.request_id = '$RQ4'")" "4" "so there is still one email per signer"
# one email already went out, then the request is cancelled: only the emails still waiting are skipped
q "update public.outbox set status = 'sent' where kind = 'esign_request' and to_profile_id = '$B' and task_id in (select task_id from public.signature_signers where request_id = '$RQ4')" >/dev/null
as "$P" "select public.cancel_signature_request('$RQ4')" >/dev/null
ok "$(q "select string_agg(o.status, ',' order by o.to_email) from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.request_id = '$RQ4'")" "skipped,sent,skipped,skipped" "cancelling skips the emails still waiting and cannot recall one that went out"
ok "$(q "select count(*) from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.request_id = '$RQ4' and o.status = 'skipped' and o.status_reason = 'Not sent: the signature request was cancelled before this email went out.'")" "3" "the skipped emails say why"
# a new request after a cancel is a new task and a new email
RQ5=$(as "$P" "select public.esign_request('$DOC2', array['$B']::uuid[], '', '$SHA', 'document')")
ok "$(q "select count(*) from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.request_id = '$RQ5' and o.status = 'queued'")" "1" "a new request after a cancel sends one new email with a new link"
# a signer declines: the request closes and the other signers' waiting emails go with it
RQ6=$(as "$P" "select public.esign_request('$DOC1', array['$S', '$A']::uuid[], '', '$SHA', 'document')")
as "$S" "select public.esign_decline('$RQ6', 'The figures are wrong')" >/dev/null
ok "$(q "select string_agg(o.status, ',') from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.request_id = '$RQ6'")" "skipped,skipped" "a declined request skips every email still waiting"
# a failure while queueing the email never stops the request or its Sign task
q "alter table public.outbox add constraint tmp_no_esign_request check (kind <> 'esign_request') not valid" >/dev/null
RQ7=$(as "$P" "select public.esign_request('$DOC3', array['$A']::uuid[], '', '$SHA', 'document')")
q "alter table public.outbox drop constraint tmp_no_esign_request" >/dev/null
case "$RQ7" in ERR:*) echo "FAIL an email error stopped the request: $RQ7"; fails=$((fails + 1));; *) echo "ok an email that cannot be queued does not stop the request";; esac
ok "$(q "select count(*) from public.tasks where signature_request_id = '$RQ7' and kind = 'sign'")" "1" "the Sign task is still made"
ok "$(q "select count(*) from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.request_id = '$RQ7'")" "0" "and no email was queued"
# a signer without a usable login email gets no email (esign_request refuses them first)
r=$(as "$P" "select public.esign_request('$DOC1', array['$B2']::uuid[], '', '$SHA', 'document')"); case "$r" in ERR:*no\ email*) echo "ok a person with no email cannot be asked to sign, so none is queued";; *) echo "FAIL no-email signer: $r"; fails=$((fails + 1));; esac


# ---- ESIGN-SIMPLE: a portal sign-in from the last 30 minutes replaces the emailed code --------------------------------------------------
IMG="'data:image/png;base64,' || repeat('A', 300)"
SF=00000000-0000-0000-0000-00000000e5f1   # a session that began 5 minutes ago (the seller's)
SO=00000000-0000-0000-0000-00000000e5f2   # a session that began 31 minutes ago
SB=00000000-0000-0000-0000-00000000e5f3   # the buyer's, 2 minutes ago
SA=00000000-0000-0000-0000-00000000e5f4   # the listing agent's, 10 minutes ago
SBA=00000000-0000-0000-0000-00000000e5f5  # the buyer agent's, 45 minutes ago
SEND=00000000-0000-0000-0000-00000000e5f6 # the seller's, began 3 minutes ago but already ended
q "insert into auth.sessions (id, user_id, created_at, not_after) values
   ('$SF', '$S', now() - interval '5 minutes', null), ('$SO', '$S', now() - interval '31 minutes', null),
   ('$SB', '$B', now() - interval '2 minutes', null), ('$SA', '$A', now() - interval '10 minutes', now() + interval '1 day'),
   ('$SBA', '$BA', now() - interval '45 minutes', null), ('$SEND', '$S', now() - interval '3 minutes', now() - interval '1 minute')" >/dev/null
for who in "$B:Client-Buyer" "$S:Client-Seller" "$A:Listing Agent" "$BA:Buyer Agent"; do
  q "insert into public.agreement_acks (deal_id, agreement_code, version, profile_id, role_label) values ('$DEAL', 'e_consent', 1, '${who%%:*}', '${who#*:}')" >/dev/null
done
# one document to all four signer roles: Client-Buyer, Client-Seller, Listing Agent, Buyer Agent
q "insert into public.documents (id, deal_id, name, mime_type) values ('00000000-0000-0000-0000-0000000d0c08', '$DEAL', 'Fresh one.pdf', 'application/pdf'), ('00000000-0000-0000-0000-0000000d0c09', '$DEAL', 'Fresh two.pdf', 'application/pdf'), ('00000000-0000-0000-0000-0000000d0c0a', '$DEAL', 'Fresh three.pdf', 'application/pdf')" >/dev/null
DOCN1=00000000-0000-0000-0000-0000000d0c08; DOCN2=00000000-0000-0000-0000-0000000d0c09; DOCN3=00000000-0000-0000-0000-0000000d0c0a
RQN=$(as "$P" "select public.esign_request('$DOCN1', array['$B', '$S', '$A', '$BA']::uuid[], 'Please sign', '$SHA', 'document')")
case "$RQN" in ERR:*) echo "FAIL four signers for ESIGN-SIMPLE: $RQN"; fails=$((fails + 1));; *) echo "ok one document goes to a buyer, a seller, a listing agent and a buyer agent";; esac
ok "$(as_s "$S" "$SF" "select (public.esign_view('$RQN') -> 'mine' ->> 'freshLogin') || '/' || (public.esign_view('$RQN') -> 'mine' ->> 'freshMinutes') || '/' || ((public.esign_view('$RQN') -> 'mine' ->> 'loginAt') is not null)")" "true/30/true" "a sign-in 5 minutes old: the page is told the code is not needed"
ok "$(as_s "$S" "$SO" "select (public.esign_view('$RQN') -> 'mine' ->> 'freshLogin') || '/' || ((public.esign_view('$RQN') -> 'mine' ->> 'loginAt') is null)")" "false/true" "a sign-in 31 minutes old: the code is still needed"
ok "$(as "$S" "select (public.esign_view('$RQN') -> 'mine' ->> 'freshLogin')")" "false" "no session claim at all: the code is needed (fails closed)"
ok "$(as_s "$S" "not-a-uuid" "select (public.esign_view('$RQN') -> 'mine' ->> 'freshLogin')")" "false" "a session claim that is not a uuid: the code is needed"
ok "$(as_s "$S" "00000000-0000-0000-0000-00000000dead" "select (public.esign_view('$RQN') -> 'mine' ->> 'freshLogin')")" "false" "a session id the database never issued: the code is needed"
ok "$(as_s "$S" "$SB" "select (public.esign_view('$RQN') -> 'mine' ->> 'freshLogin')")" "false" "another person's fresh session cannot make the seller fresh"
ok "$(as_s "$S" "$SEND" "select (public.esign_view('$RQN') -> 'mine' ->> 'freshLogin')")" "false" "a session that already ended does not count"
ok "$(as_s "$A" "$SA" "select (public.esign_view('$RQN') -> 'mine' ->> 'freshLogin')")" "true" "a session with a future end time still counts"
ok "$(as_s "$P" "$SF" "select coalesce((public.esign_view('$RQN') -> 'mine' ->> 'freshLogin'), 'none')")" "none" "staff open the page but have no signing state of their own"
ok "$(q "select has_function_privilege('authenticated', 'private.esign_fresh_login(uuid)', 'execute')::text || has_function_privilege('anon', 'private.esign_fresh_login(uuid)', 'execute')::text")" "falsefalse" "nobody can call the sign-in check directly"
ok "$(q "select count(*) from pg_proc p where p.proname in ('esign_sign', 'rpc_esign_sign') and pg_get_function_arguments(p.oid) ~* '(fresh|login|skip|session)'")" "0" "the signing functions take no sign-in time or skip flag from the browser"

# no sign-in info or an old one: refused, nothing recorded, and a wrong code is counted as before
ok "$(as_s "$S" "$SO" "select public.esign_sign('$RQN', '', 'Sam Seller', 'typed', $IMG, true) ->> 'needCode'")" "true" "an old sign-in and no code: the database asks for the code"
ok "$(as "$S" "select public.esign_sign('$RQN', '123456', 'Sam Seller', 'typed', $IMG, true) ->> 'needCode'")" "true" "no session claim and a made-up code: still asks for the code"
ok "$(q "select count(*) from public.signature_signers where request_id = '$RQN' and status = 'signed'")" "0" "nobody is recorded as signed after those refusals"
ok "$(as_s "$S" "$SEND" "select public.esign_sign('$RQN', '', 'Sam Seller', 'typed', $IMG, true) ->> 'needCode'")" "true" "an ended sign-in cannot sign without the code"
ok "$(as_s "$S" "$SB" "select public.esign_sign('$RQN', '', 'Sam Seller', 'typed', $IMG, true) ->> 'needCode'")" "true" "the buyer's fresh session id presented by the seller cannot sign without the code"

ok "$(q "select count(*) || '/' || bool_and(body like '%If you signed in to the portal more than 30 minutes before, we will also ask for a 6-digit code%' and body not like '%Email me a code%') from public.outbox where kind = 'esign_request' and task_id in (select task_id from public.signature_signers where request_id = '$RQN')")" "4/true" "the please-sign email no longer says everyone needs a code (4 signers)"
# a fresh sign-in signs without a code: one tap, and the record says how the person was identified
r=$(as_s "$S" "$SF" "select public.esign_sign('$RQN', '', 'sam  seller', 'typed', $IMG, true, 'TestAgent/9') ->> 'status'"); ok "$r" "requested" "the seller (Client-Seller, sign-in 5 minutes old) signs with no code"
ok "$(q "select identity_method || '/' || (login_at is not null) || '/' || (code_verified_at is null) || '/' || (code_hash is null) || '/' || (login_at > now() - interval '30 minutes') from public.signature_evidence where request_id = '$RQN' and profile_id = '$S'")" "portal_login/true/true/true/true" "the record keeps the sign-in method, the sign-in time and no code time"
ok "$(q "select detail like 'Identity confirmed: signed in to the portal at % ET, 5 minutes before signing (no emailed code needed)' from public.signature_events where request_id = '$RQN' and event = 'login_verified'")" "t" "the audit trail says it was a portal sign-in, with the time"
ok "$(q "select count(*) from public.signature_events where request_id = '$RQN' and event = 'code_verified'")" "0" "no code was recorded for the seller"
ok "$(as_s "$P" "$SF" "select (c ->> 'identityMethod') || '/' || (c ->> 'loginAt' is not null) || '/' || (c ->> 'codeVerifiedAt' is null) from jsonb_array_elements(public.esign_certificate('$RQN') -> 'evidence') c where c ->> 'name' = 'Sam Seller'")" "portal_login/true/true" "staff see how the seller was identified on the certificate"
ok "$(as_s "$S" "$SF" "select count(*) from jsonb_array_elements(public.esign_certificate('$RQN') -> 'evidence') c where c ->> 'name' = 'Sam Seller' and c ? 'loginAt'")" "1" "the seller sees their own record"
# the buyer (Client-Buyer) signs, fresh
ok "$(as_s "$B" "$SB" "select public.esign_sign('$RQN', '', 'Bea Buyer', 'drawn', $IMG, true) ->> 'ok'")" "true" "the buyer (Client-Buyer) signs with a 2-minute-old sign-in"
# the listing agent signs, fresh with an end time
ok "$(as_s "$A" "$SA" "select public.esign_sign('$RQN', '', 'Lia Agent', 'typed', $IMG, true) ->> 'ok'")" "true" "the listing agent signs with a 10-minute-old sign-in"
# the buyer agent's sign-in is 45 minutes old: needs the code, gets it, signs with it
ok "$(as_s "$BA" "$SBA" "select public.esign_sign('$RQN', '', 'Ben Buyeragent', 'typed', $IMG, true) ->> 'needCode'")" "true" "the buyer agent (45-minute-old sign-in) is asked for the code"
as_s "$BA" "$SBA" "select public.esign_send_code('$RQN', 'TestAgent/2')" >/dev/null
CODEBA=$(q "select substring(body from 'signing code is ([0-9]{6})') from public.outbox where kind = 'esign_code' and to_profile_id = '$BA' order by created_at desc limit 1")
WRONGBA=$([ "$CODEBA" = "000000" ] && echo 111111 || echo 000000)
ok "$(as_s "$BA" "$SBA" "select public.esign_sign('$RQN', '$WRONGBA', 'Ben Buyeragent', 'typed', $IMG, true) ->> 'error'")" "That code is not right. 4 tries left." "an old sign-in with a wrong code: counted as before"
ok "$(as_s "$BA" "$SBA" "select public.esign_sign('$RQN', '$CODEBA', 'Ben Buyeragent', 'typed', $IMG, true) ->> 'status'")" "signed" "an old sign-in with the right code signs, as before (and everyone has now signed)"
ok "$(q "select s.role_label || ':' || e.identity_method || ':' || (e.login_at is not null) || ':' || (e.code_verified_at is not null) from public.signature_evidence e join public.signature_signers s using (request_id, profile_id) where e.request_id = '$RQN' order by s.role_label")" "Buyer Agent:email_code:false:true
Client-Buyer:portal_login:true:false
Client-Seller:portal_login:true:false
Listing Agent:portal_login:true:false" "all four roles are on the record: sign-in for three of them, the emailed code for the one with an old sign-in"
ok "$(q "select string_agg(event, ',' order by at, id) from public.signature_events where request_id = '$RQN' and event in ('login_verified', 'code_verified', 'signed', 'completed')")" "login_verified,signed,login_verified,signed,login_verified,signed,code_verified,signed,completed" "the signing record lists each person's identity check right before their signature"
ok "$(q "select count(*) from public.tasks t join public.signature_signers s on s.task_id = t.id where s.request_id = '$RQN' and t.status = 'done'")" "4" "all four Sign tasks are done"
r=$(sudo -u postgres psql -X -q -t -A -d "$DB" -c "set role authenticated; select set_config('request.jwt.claim.sub', '$A', false); select set_config('request.jwt.claims', '{\"sub\": \"$A\", \"session_id\": \"$SA\"}', false); select set_config('cla.test_view_as', 'on', false);" -c "select public.esign_sign('$RQN', '', 'Lia Agent', 'typed', 'data:image/png;base64,' || repeat('A', 300), true)" 2>&1 | grep -o 'ERROR: .*' | head -n 1); case "$r" in *View\ as*) echo "ok View as still cannot sign, even with a fresh sign-in";; *) echo "FAIL view-as signed: $r"; fails=$((fails + 1));; esac
# a person who is fresh but sends a wrong code is not blocked or counted (the code is not looked at)
RQF=$(as "$P" "select public.esign_request('$DOCN2', array['$S']::uuid[], '', '$SHA', 'document')")
ok "$(as_s "$S" "$SF" "select public.esign_sign('$RQF', '999999', 'Sam Seller', 'typed', $IMG, true) ->> 'ok'")" "true" "a fresh sign-in signs even if a stray code was typed in"
ok "$(q "select code_attempts from public.signature_evidence where request_id = '$RQF' and profile_id = '$S'")" "0" "no wrong-code try is counted on the fresh path"

# rollback of ESIGN-SIMPLE: the code is needed again for everyone; the columns stay; the record of who used a sign-in stays
psql_super -f "$ROOT/supabase/rollbacks/20261210170000_esign_fresh_login.sql"
ok "$(q "select to_regprocedure('private.esign_fresh_login(uuid)') is null")" "t" "the ESIGN-SIMPLE rollback drops the sign-in check"
ok "$(q "select count(*) from information_schema.columns where table_name = 'signature_evidence' and column_name in ('identity_method', 'login_at')")" "2" "the ESIGN-SIMPLE rollback keeps the two record columns"
ok "$(q "select count(*) from public.signature_evidence where identity_method = 'portal_login'")" "4" "the ESIGN-SIMPLE rollback keeps the record of who was identified by sign-in"
RQG=$(as "$P" "select public.esign_request('$DOCN3', array['$S']::uuid[], '', '$SHA', 'document')")
ok "$(q "select bool_and(body like '%confirm it is you with a 6-digit code that we email you when you press \"Email me a code\"%') from public.outbox where kind = 'esign_request' and task_id in (select task_id from public.signature_signers where request_id = '$RQG')")" "t" "after the ESIGN-SIMPLE rollback the please-sign email has its old sentence back"
r=$(as_s "$S" "$SF" "select public.esign_sign('$RQG', '', 'Sam Seller', 'typed', $IMG, true)"); case "$r" in ERR:*Email\ me\ a\ code*) echo "ok after the ESIGN-SIMPLE rollback a fresh sign-in no longer replaces the code";; *) echo "FAIL fresh sign-in signed after rollback: $r"; fails=$((fails + 1));; esac
ok "$(as_s "$S" "$SF" "select (public.esign_view('$RQG') -> 'mine') ? 'freshLogin'")" "f" "after the ESIGN-SIMPLE rollback the page is not told about a sign-in shortcut"
# it can be applied again, twice
psql_super -f "$ROOT/supabase/migrations/20261210170000_esign_fresh_login.sql"
psql_super -f "$ROOT/supabase/migrations/20261210170000_esign_fresh_login.sql"
ok "$(as_s "$S" "$SF" "select public.esign_sign('$RQG', '', 'Sam Seller', 'typed', $IMG, true) ->> 'ok'")" "true" "re-applied: the fresh sign-in signs again with no code"

# last in, first out: ESIGN-SIMPLE comes off before ESIGN-2 does
psql_super -f "$ROOT/supabase/rollbacks/20261210170000_esign_fresh_login.sql"
# rollback of ESIGN-2: the triggers, helpers and index go; waiting emails are skipped; later requests queue no email; the old sender rule is back
q "update public.outbox set status = 'queued', status_reason = null where task_id in (select task_id from public.signature_signers where request_id = '$RQ5')" >/dev/null
psql_super -f "$ROOT/supabase/rollbacks/20261210160000_esign_request_email.sql"
ok "$(q "select count(*) from pg_trigger where tgname in ('signature_signers_request_email', 'signature_signers_skip_email', 'signature_requests_skip_email')")$(q "select count(*) from pg_proc where proname in ('trg_esign_request_email', 'trg_esign_request_closed', 'trg_esign_signer_done', 'esign_skip_queued_email', 'esign_portal_mailbox')")$(q "select count(*) from pg_indexes where indexname = 'outbox_esign_request_once'")" "000" "the ESIGN-2 rollback removes every trigger, function and the index"
ok "$(q "select count(*) from public.outbox where kind = 'esign_request' and status = 'queued'")" "0" "the ESIGN-2 rollback leaves no email waiting to go out"
ok "$(q "select private.outbox_sender_of('esign_request', '$M', '$DEAL')")" "$P" "the ESIGN-2 rollback puts the old sender rule back"
before=$(q "select count(*) from public.outbox where kind = 'esign_request'")
as "$P" "select public.esign_request('$DOC3', array['$S']::uuid[], '', '$SHA', 'document')" >/dev/null
ok "$(q "select count(*) from public.outbox where kind = 'esign_request'")" "$before" "after the ESIGN-2 rollback a request queues no email"
# applying it again works (the file can be re-run on a database that already has it)
psql_super -f "$ROOT/supabase/migrations/20261210160000_esign_request_email.sql"
psql_super -f "$ROOT/supabase/migrations/20261210160000_esign_request_email.sql"
ok "$(q "select count(*) from pg_trigger where tgname in ('signature_signers_request_email', 'signature_signers_skip_email', 'signature_requests_skip_email')")" "3" "the ESIGN-2 file can be applied again"
psql_super -f "$ROOT/supabase/rollbacks/20261210160000_esign_request_email.sql"

# rollback of the provider fix while 'cla' rows exist: must not fail, keeps those rows, refuses new 'cla' rows
ok "$(q "select count(*) > 0 from public.signature_requests where provider = 'cla'")" "t" "there are CLA requests before the provider rollback"
psql_super -f "$ROOT/supabase/rollbacks/20261210150000_esign_provider_cla.sql"
ok "$(q "select pg_get_constraintdef(oid) from pg_constraint where conname = 'signature_requests_provider_check'")" "CHECK ((provider = ANY (ARRAY['demo'::text, 'docusign'::text, 'dropbox_sign'::text]))) NOT VALID" "the provider rollback puts back the old check, not validated"
ok "$(q "select count(*) > 0 from public.signature_requests where provider = 'cla'")" "t" "the provider rollback keeps the CLA requests"
r=$(q "insert into public.signature_requests (deal_id, document_id, provider, requested_by) values ('$DEAL', '$DOCS', 'cla', '$P')" 2>&1 || true); case "$r" in *signature_requests_provider_check*) echo "ok after the provider rollback a new CLA request is refused again";; *) echo "FAIL new cla row after rollback: $r"; fails=$((fails + 1));; esac
# rollback of the provider fix with no 'cla' rows: the old check is put back and validated
# (the signing record cannot be deleted, so the CLA requests are relabelled 'demo' for this scratch check only)
q "update public.signature_requests set provider = 'demo' where provider = 'cla'" >/dev/null
psql_super -f "$ROOT/supabase/rollbacks/20261210150000_esign_provider_cla.sql"
ok "$(q "select pg_get_constraintdef(oid) || '/' || convalidated from pg_constraint where conname = 'signature_requests_provider_check'")" "CHECK ((provider = ANY (ARRAY['demo'::text, 'docusign'::text, 'dropbox_sign'::text])))/true" "with no CLA requests the provider rollback validates the old check"

psql_super -f "$ROOT/supabase/rollbacks/20261209190000_esign_cla.sql"
ok "$(q "select count(*) from pg_proc where proname in ('request_signature', 'sign_document', 'rpc_request_signature', 'rpc_sign_document')")" "4" "the rollback brings the demo back"
ok "$(q "select count(*) from pg_proc where proname like '%esign%'")" "0" "the rollback removes the CLA e-sign functions"
ok "$(q "select to_regclass('public.signature_events') is null and to_regclass('public.signature_evidence') is null")" "t" "the rollback removes the signing record and evidence tables"
ok "$(as "$S" "select count(*) from public.signature_signers where request_id = '$RQ'")" "1" "the rollback gives back the signers table read"

if [ "$fails" -gt 0 ]; then echo "$fails failed"; exit 1; fi
echo "esign sql passed"
