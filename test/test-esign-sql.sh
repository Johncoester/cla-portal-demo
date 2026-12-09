#!/bin/sh
# ESIGN-1 (John, Dec 9 2026): CLA's own e-signing. Disposable database only: builds a small stand-in schema, applies
# supabase/migrations/20261209120000_esign_cla.sql, signs in as role authenticated (one person per connection) and checks the rules.
# Then applies the rollback and checks the demo functions are back. Does not connect to the hosted TEST project.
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
q() { sudo -u postgres psql -X -q -t -A -d "$DB" -c "$1"; }

psql_super <<'SQL'
create schema if not exists auth; create schema if not exists private; create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
end $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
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
  kind text not null default '', template_key text not null default '', status text not null default 'queued', created_at timestamptz default now());
create table public.agreements (code text not null, version integer not null default 1, title text not null, body text not null);
create table public.agreement_acks (id uuid not null default gen_random_uuid(), deal_id uuid not null, agreement_code text not null, version integer not null, profile_id uuid not null, role_label text not null, acknowledged_at timestamptz not null default now());
-- the same shape the precondition (and TEST) has
create table public.signature_requests (id uuid not null default gen_random_uuid() primary key, deal_id uuid not null, document_id uuid not null, provider text not null default 'demo'::text, envelope_id text not null default ''::text, message text not null default ''::text, status text not null default 'requested'::text, requested_by uuid not null, requested_at timestamp with time zone not null default now(), completed_at timestamp with time zone);
create table public.signature_signers (request_id uuid not null, profile_id uuid not null, role_label text not null, task_id uuid, status text not null default 'requested'::text, signed_at timestamp with time zone, typed_name text, certificate text, primary key (request_id, profile_id));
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

insert into public.agreements values ('e_consent', 1, 'Consent to Electronic Records and Signatures', 'text');
insert into public.profiles (id, email, first_name, last_name, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'pat@clatitle.com', 'Pat', 'Processor', 'Processor'),
  ('00000000-0000-0000-0000-0000000000b1', 'clatestportal+buyer@gmail.com', 'Bea', 'Buyer', 'Outside user'),
  ('00000000-0000-0000-0000-0000000000b2', '', 'Nomail', 'Buyer', 'Outside user'),
  ('00000000-0000-0000-0000-0000000000c1', 'clatestportal+seller@gmail.com', 'Sam', 'Seller', 'Outside user'),
  ('00000000-0000-0000-0000-0000000000d1', 'clatestportal+agent@gmail.com', 'Lia', 'Agent', 'Outside user');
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
  ('00000000-0000-0000-0000-0000000d0c04', '00000000-0000-0000-0000-000000000d00', 'Payoff authorization.pdf', 'application/pdf');
SQL
psql_super -f "$ROOT/supabase/migrations/20261209120000_esign_cla.sql"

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
ok "$(q "select provider || '/' || doc_kind || '/' || doc_sha256 from public.signature_requests where id = '$RQ'")" "cla/alta_seller/$SHA" "the request keeps the kind and the fingerprint"
r=$(as "$P" "select public.esign_request('$DOCS', array['$S']::uuid[], '', '$SHA', 'alta_seller')"); case "$r" in ERR:*already\ has*) echo "ok no second open request for the same person";; *) echo "FAIL duplicate request: $r"; fails=$((fails + 1));; esac

ok "$(as "$S" "select (public.esign_view('$RQ') ->> 'canSign') || '/' || (public.esign_view('$RQ') -> 'mine' ->> 'maskedEmail')")" "true/c***@gmail.com" "the seller's view: can sign, masked email"
r=$(as "$B" "select public.esign_view('$RQ')"); case "$r" in ERR:*not\ found*) echo "ok the buyer cannot open the seller's request";; *) echo "FAIL buyer opened seller request: $r"; fails=$((fails + 1));; esac
r=$(as "$S" "select public.esign_sign('$RQ', '000000', 'Sam Seller', 'typed', 'data:image/png;base64,' || repeat('A', 300), true)"); case "$r" in ERR:*Consent*) echo "ok signing waits for the e-consent";; *) echo "FAIL signed without consent: $r"; fails=$((fails + 1));; esac
q "insert into public.agreement_acks (deal_id, agreement_code, version, profile_id, role_label) values ('$DEAL', 'e_consent', 1, '$S', 'Seller')" >/dev/null
r=$(as "$S" "select public.esign_sign('$RQ', '000000', 'Sam Seller', 'typed', 'data:image/png;base64,' || repeat('A', 300), true)"); case "$r" in ERR:*Email\ me\ a\ code*) echo "ok signing needs a code";; *) echo "FAIL signed without a code: $r"; fails=$((fails + 1));; esac
r=$(as "$S" "select public.esign_send_code('$RQ', 'TestAgent/1') ->> 'maskedEmail'"); ok "$r" "c***@gmail.com" "the seller gets a code by email"
CODE=$(q "select substring(body from 'code is ([0-9]{6})') from public.outbox where to_profile_id = '$S' and kind = 'esign_code' order by created_at desc limit 1")
ok "$(printf '%s' "$CODE" | grep -c '^[0-9]\{6\}$')" "1" "the email holds a 6-digit code"
ok "$(q "select count(*) from public.signature_signers where request_id = '$RQ' and code_hash is not null and code_hash <> '$CODE'")" "1" "only a hash of the code is stored"
r=$(as "$S" "select public.esign_send_code('$RQ')"); case "$r" in ERR:*wait\ a\ minute*) echo "ok no second code within a minute";; *) echo "FAIL second code at once: $r"; fails=$((fails + 1));; esac
r=$(as "$A" "select public.esign_sign('$RQ', '$CODE', 'Sam Seller', 'typed', 'data:image/png;base64,' || repeat('A', 300), true)"); case "$r" in ERR:*agent\ cannot*) echo "ok an agent cannot sign for the client";; *) echo "FAIL agent signed: $r"; fails=$((fails + 1));; esac
WRONG=$( [ "$CODE" = "111111" ] && echo 222222 || echo 111111 )
ok "$(as "$S" "select public.esign_sign('$RQ', '$WRONG', 'Sam Seller', 'typed', 'data:image/png;base64,' || repeat('A', 300), true) ->> 'error'")" "That code is not right. 4 tries left." "a wrong code is refused and counted"
ok "$(q "select code_attempts from public.signature_signers where request_id = '$RQ'")" "1" "the wrong try is kept"
r=$(as "$S" "select public.esign_sign('$RQ', '$CODE', 'Somebody Else', 'typed', 'data:image/png;base64,' || repeat('A', 300), true)"); case "$r" in ERR:*exactly\ as\ shown*) echo "ok the typed name must match";; *) echo "FAIL wrong name accepted: $r"; fails=$((fails + 1));; esac
r=$(sudo -u postgres psql -X -q -t -A -d "$DB" -c "set role authenticated; select set_config('request.jwt.claim.sub', '$S', false); select set_config('cla.test_view_as', 'on', false);" -c "select public.esign_sign('$RQ', '$CODE', 'Sam Seller', 'typed', 'data:image/png;base64,' || repeat('A', 300), true)" 2>&1 || true)
case "$r" in *View\ as*) echo "ok View as cannot sign";; *) echo "FAIL View as signed: $r"; fails=$((fails + 1));; esac
ok "$(as "$S" "select public.esign_sign('$RQ', '$CODE', 'sam  seller', 'drawn', 'data:image/png;base64,' || repeat('A', 300), true, 'TestAgent/1') ->> 'status'")" "signed" "the seller signs with the right code"
ok "$(q "select status || '/' || method || '/' || signer_ip || '/' || (consent_at is not null) || '/' || (code_hash is null) from public.signature_signers where request_id = '$RQ'")" "signed/drawn/203.0.113.9/true/true" "the signature keeps method, address and consent; the code is cleared"
ok "$(q "select status from public.tasks where signature_request_id = '$RQ'")" "done" "the Sign task is done"
ok "$(q "select string_agg(event, ',' order by at, id) from public.signature_events where request_id = '$RQ'")" "requested,signer_added,code_sent,code_wrong,code_verified,signed,completed" "every step is in the signing record"
r=$(sudo -u postgres psql -X -q -t -A -d "$DB" -c "update public.signature_events set detail = 'x' where request_id = '$RQ'" 2>&1 || true); case "$r" in *permanent*) echo "ok the signing record cannot be changed";; *) echo "FAIL signing record changed: $r"; fails=$((fails + 1));; esac
r=$(as "$S" "select public.esign_sign('$RQ', '$CODE', 'Sam Seller', 'typed', 'data:image/png;base64,' || repeat('A', 300), true)"); case "$r" in ERR:*already\ signed*) echo "ok no second signature";; *) echo "FAIL signed twice: $r"; fails=$((fails + 1));; esac
ok "$(as "$P" "select (public.esign_certificate('$RQ') -> 'evidence' -> 0 ->> 'ip') || '/' || jsonb_array_length(public.esign_certificate('$RQ') -> 'events')")" "203.0.113.9/7" "staff read the certificate"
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

psql_super -f "$ROOT/supabase/rollbacks/20261209120000_esign_cla.sql"
ok "$(q "select count(*) from pg_proc where proname in ('request_signature', 'sign_document', 'rpc_request_signature', 'rpc_sign_document')")" "4" "the rollback brings the demo back"
ok "$(q "select count(*) from pg_proc where proname like '%esign%'")" "0" "the rollback removes the CLA e-sign functions"
ok "$(q "select to_regclass('public.signature_events') is null")" "t" "the rollback removes the signing record table"

if [ "$fails" -gt 0 ]; then echo "$fails failed"; exit 1; fi
echo "esign sql passed"
