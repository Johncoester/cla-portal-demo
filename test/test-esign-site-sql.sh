#!/bin/sh
# ESIGN-SITE-1 (John Coester, Dec 15 2026): the CLA e-sign site. Invited users (by email) upload a PDF to their own folder, place boxes,
# email it for signature to anyone; documents are kept per user; Admins see everyone's. Disposable database only: the stand-in schema
# and every ESIGN migration of test-ff123-esign-recipients-sql.sh, then 20261215200000_esign_site.sql (twice), the rollback, and again.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_esite_$$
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
create table public.deals (id uuid primary key, file_number text, street text, city text, state text, zip text, loan_amount numeric, processor_id uuid, transaction_type text);
create table public.documents (id uuid primary key default gen_random_uuid(), deal_id uuid, name text not null, mime_type text not null default 'application/pdf', wire_instructions boolean not null default false, visibility text default 'all');
create table public.contacts (id uuid primary key default gen_random_uuid(), profile_id uuid, first_name text, last_name text, email text, company text);
create table public.spouse_info (participant_id uuid primary key, deal_id uuid, full_name text, email text);
create table public.deal_participants (id uuid primary key default gen_random_uuid(), deal_id uuid, contact_id uuid, role text);
create table public.tasks (id uuid primary key default gen_random_uuid(), deal_id uuid, title text, description text, assigned_role text, status text, due_date date, created_by uuid,
  kind text, participant_id uuid, owner_profile_id uuid, signature_request_id uuid, completed_at timestamptz, completed_by uuid);
create table public.notifications (id uuid primary key default gen_random_uuid(), profile_id uuid, kind text, deal_id uuid, title text, link text);
create table public.activity (id uuid primary key default gen_random_uuid(), deal_id uuid, action text, detail text);
create table public.outbox (id uuid primary key default gen_random_uuid(), to_profile_id uuid, to_email text, to_name text, subject text, body text, deal_id uuid, created_by uuid,
  kind text not null default '', template_key text not null default '', status text not null default 'queued', created_at timestamptz default now(),
  task_id uuid, sender_type text not null default 'other', sender_profile_id uuid, from_email text, from_name text, sender_fallback boolean not null default false,
  sender_fallback_reason text, status_reason text, processed_at timestamptz, title_package boolean not null default false, post_closing_type text);
-- the recipient rule TEST has (read Dec 14 2026)
alter table public.outbox add constraint outbox_recipient_check check (((to_profile_id IS NOT NULL) OR (title_package AND (char_length(to_email) > 3) AND (char_length(to_name) > 0)) OR ((post_closing_type IS NOT NULL) AND (char_length(to_email) > 3)) OR ((kind = 'scheduling'::text) AND (char_length(to_email) > 3) AND (char_length(to_name) > 0)) OR ((kind = 'task_flow_email'::text) AND (char_length(to_email) > 3) AND (char_length(to_name) > 0))));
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
alter table public.signature_signers add constraint signature_signers_profile_id_fkey foreign key (profile_id) references public.profiles (id);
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
psql_super <<'SQL'
do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if; end $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant execute on function auth.jwt() to authenticated, service_role, anon;
grant usage on schema auth, public to service_role, anon;
create or replace function private.esign_mask_email(p_email text) returns text language sql immutable as $$ select p_email $$;
SQL
psql_super -c "select 1 from pg_proc where proname = 'esign_mask_email'" >/dev/null
psql_super -f "$ROOT/supabase/migrations/20261210220000_esign_room.sql"
psql_super -f "$ROOT/supabase/migrations/20261211010000_esign_back.sql"
psql_super -f "$ROOT/supabase/migrations/20261211020000_esign_list.sql"
P=00000000-0000-0000-0000-0000000000a1; B=00000000-0000-0000-0000-0000000000b1; S=00000000-0000-0000-0000-0000000000c1; A=00000000-0000-0000-0000-0000000000d1
DEAL=00000000-0000-0000-0000-000000000d00; DOCS=00000000-0000-0000-0000-0000000d0c01; DOCB=00000000-0000-0000-0000-0000000d0c02; DOCP=00000000-0000-0000-0000-0000000d0c04
SHA=$(printf 'a%.0s' $(seq 1 64))
# svc <sql>: one statement as the edge function (service role)
svc() { out=$(sudo -u postgres psql -X -q -t -A -d "$DB" -v ON_ERROR_STOP=1 -c "set role service_role; select set_config('request.jwt.claims', '{\"role\":\"service_role\"}', false);" -c "$1" 2>&1) && printf '%s' "$out" | tail -n 1 || printf 'ERR:%s' "$(printf '%s' "$out" | grep -o 'ERROR: .*' | head -n 1 | sed 's/^ERROR:  *//')"; }
anon() { out=$(sudo -u postgres psql -X -q -t -A -d "$DB" -v ON_ERROR_STOP=1 -c "set role anon;" -c "$1" 2>&1) && printf '%s' "$out" | tail -n 1 || printf 'ERR:%s' "$(printf '%s' "$out" | grep -o 'ERROR: .*' | head -n 1 | sed 's/^ERROR:  *//')"; }
q "insert into public.mail_accounts (profile_id, email) values ('00000000-0000-0000-0000-0000000000f1', 'testportal@clatitle.com')" >/dev/null
psql_super -f "$ROOT/supabase/migrations/20261211030000_esign_room_fields.sql"
psql_super -f "$ROOT/supabase/migrations/20261211030000_esign_room_fields.sql"
q "update public.documents set storage_path = 'deal/x/doc.pdf'" >/dev/null 2>&1 || q "alter table public.documents add column storage_path text; update public.documents set storage_path = 'deal/x/doc.pdf'" >/dev/null
psql_super -c "alter table public.documents add column if not exists description text not null default '', add column if not exists size_bytes bigint not null default 0, add column if not exists uploaded_by uuid, add column if not exists doc_type text not null default ''"
psql_super -f "$ROOT/supabase/migrations/20261211040000_esign_done.sql"
psql_super -f "$ROOT/supabase/migrations/20261211040000_esign_done.sql"
ok "$(q "select count(*) from pg_proc where proname in ('service_esign_done_data', 'service_esign_done_save', 'service_esign_done_open', 'service_esign_room_done_doc')")" "4" "applies twice"
BOXER=00000000-0000-0000-0000-0000000000f1

TC=00000000-0000-0000-0000-0000000000a2; NB=00000000-0000-0000-0000-0000000000b2
L=00000000-0000-0000-0000-00000000c0e1; NOM=00000000-0000-0000-0000-00000000c0e2; LOGC=00000000-0000-0000-0000-00000000c0e3
DOCW=00000000-0000-0000-0000-0000000d0c08; DOCN=00000000-0000-0000-0000-0000000d0c03; DOC1=00000000-0000-0000-0000-0000000d0c05; DOC2=00000000-0000-0000-0000-0000000d0c06; DOC3=00000000-0000-0000-0000-0000000d0c07
psql_super <<'SQL'
insert into public.profiles (id, email, first_name, last_name, role) values ('00000000-0000-0000-0000-0000000000a2', 'tc@clatitle.com', 'Tia', 'Coordinator', 'Transaction Coordinator');
update public.contacts set first_name = 'Bea', last_name = 'Buyer', email = 'clatestportal+buyer@gmail.com' where id = '00000000-0000-0000-0000-00000000c0b1';
insert into public.contacts (id, profile_id, first_name, last_name, email, company) values
  ('00000000-0000-0000-0000-00000000c0e1', null, 'Lou', 'Lender', 'Lou.Lender@Example.test', 'Fake Bank'),
  ('00000000-0000-0000-0000-00000000c0e2', null, 'Nora', 'Nomail', null, null),
  ('00000000-0000-0000-0000-00000000c0e3', null, '', '', 'office@example.test', 'Fake Escrow Office');
insert into public.deal_participants (deal_id, contact_id, role) values
  ('00000000-0000-0000-0000-000000000d00', '00000000-0000-0000-0000-00000000c0e1', 'Lender'),
  ('00000000-0000-0000-0000-000000000d00', '00000000-0000-0000-0000-00000000c0e2', 'Client-Seller'),
  ('00000000-0000-0000-0000-000000000d00', '00000000-0000-0000-0000-00000000c0e3', 'Other');
insert into public.spouse_info (participant_id, deal_id, full_name, email)
  select dp.id, dp.deal_id, 'Bo Buyer', 'bo.spouse@example.test' from public.deal_participants dp where dp.contact_id = '00000000-0000-0000-0000-00000000c0b1';
insert into public.documents (id, deal_id, name, mime_type, wire_instructions, storage_path) values
  ('00000000-0000-0000-0000-0000000d0c08', '00000000-0000-0000-0000-000000000d00', 'Wire instructions.pdf', 'application/pdf', true, 'deal/x/wire.pdf');
SQL
psql_super -f "$ROOT/supabase/migrations/20261214180000_ff123_esign_recipients.sql"
psql_super -f "$ROOT/supabase/migrations/20261214180000_ff123_esign_recipients.sql"
ok "$(q "select count(*) from pg_proc where proname in ('esign_send', 'esign_recipients', 'rpc_esign_send', 'rpc_esign_recipients', 'esign_turn_ok', 'esign_queue_sign_email', 'esign_send_next')")" "7" "FF-123 applies twice"
box() { printf '{"signer":"%s","kind":"%s","page":%s,"x":%s,"y":%s,"w":0.3,"h":0.05}' "$1" "$2" "$3" "$4" "$5"; }
gtok() { q "select substring(body from '#/sign/([A-Za-z0-9_-]{43})') from public.outbox where template_key = 'esign_request' and to_email = '$1' and body ~ '#/sign/' order by created_at desc limit 1"; }
SIG="data:image/png;base64,$(printf 'A%.0s' $(seq 1 300))"
fv() { q "select coalesce(jsonb_object_agg(id::text, case kind when 'date' then '12/14/2026' when 'text' then 'x' else kind end), '{}'::jsonb) from public.signature_fields where request_id = '$1' and profile_id = (select profile_id from public.signature_evidence where request_id = '$1' and access_hash = private.esign_token_hash('$2'))"; }
fin() { printf '{"consent":true,"typedName":"%s","method":"typed","signatureImage":"%s","initials":"XX","initialsImage":"%s","values":%s}' "$3" "$SIG" "$SIG" "$(fv "$1" "$2")"; }

# ---- ESIGN-SITE-1 stand-ins for what TEST has and the stand-in schema above lacks
psql_super <<'SQL'
alter table public.profiles add column if not exists is_admin boolean not null default false;
alter table public.documents add column if not exists folder_id uuid, add column if not exists created_at timestamptz not null default now();
alter table public.documents add constraint documents_library_needs_folder check (deal_id is not null or folder_id is not null) not valid;
create or replace function private.is_admin() returns boolean language sql stable security definer set search_path to pg_catalog, public as $$
  select coalesce((select is_admin from public.profiles where id = private.effective_uid() and status = 'active'), false) $$;
grant execute on function private.is_admin() to authenticated;
-- the portal's document rule (simplified: staff read everything, which is why site documents need their own restrictive rule)
create or replace function private.document_readable(doc uuid) returns boolean language sql stable security definer set search_path to pg_catalog, public as $$
  select exists (select 1 from public.documents d where d.id = doc and (private.is_staffish() or d.uploaded_by = private.effective_uid())) $$;
grant execute on function private.document_readable(uuid) to authenticated;
alter table public.documents enable row level security;
create policy documents_read on public.documents for select to authenticated using (private.document_readable(id));
-- Re-review on PR 662: writes on documents, as on TEST (read-only check Dec 15 2026). Signed-in users may add documents and update five of
-- their columns; the portal's update rule lets staff through via private.document_readable (bound here, before the migration renames it);
-- the insert rule lets a Processor add a document with no order and visibility 'all'.
grant insert on public.documents to authenticated;
grant update (folder_id, visibility, doc_type, description, wire_instructions) on public.documents to authenticated;
create policy documents_update on public.documents for update to authenticated
  using (private.document_readable(id) and (private.is_staffish() or uploaded_by = private.effective_uid()));
create policy documents_insert on public.documents for insert to authenticated
  with check (uploaded_by = private.effective_uid() and ((deal_id is not null and private.can_access_deal(deal_id)) or (deal_id is null and private.is_staffish() and visibility = 'all')));
-- as on TEST: signed-in users read signature_requests through private.sig_visible (staff: every request), and activity_log has no-order rows for processors
alter table public.signature_requests enable row level security;
create policy signature_requests_select on public.signature_requests for select to authenticated using (private.sig_visible(id));
create table public.activity_log (id uuid primary key default gen_random_uuid(), deal_id uuid, actor_id uuid, action text, entity text, entity_id uuid, detail text);
alter table public.activity_log enable row level security; grant select on public.activity_log to authenticated;
create policy activity_select on public.activity_log for select to authenticated using (private.is_staffish());
create schema if not exists storage;
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text not null, name text not null);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated; grant select, insert on storage.objects to authenticated;
create policy deal_docs_read on storage.objects for select to authenticated using (bucket_id = 'deal-documents' and exists (select 1 from public.documents d where d.storage_path = objects.name and private.document_readable(d.id)));
create policy deal_docs_insert on storage.objects for insert to authenticated with check (bucket_id = 'deal-documents' and split_part(name, '/', 1) ~ '^[0-9a-f-]{36}$' and private.is_staffish());
-- the accept-invite service functions the portal has (stand-ins with the same names and arguments)
create or replace function private.assert_invite_service() returns void language plpgsql as $$
begin if coalesce(current_setting('request.jwt.claims', true), '') not like '%service_role%' then raise exception 'service only' using errcode = '42501'; end if; end $$;
create or replace function private.invite_service_email(p_kind text, p_token text) returns text language plpgsql security definer set search_path = pg_catalog, public as $$
begin perform private.assert_invite_service(); return case when p_kind = 'hr' then 'hr-person@example.test' end; end $$;
create or replace function private.invite_service_accept(p_kind text, p_token text, p_user uuid, p jsonb default '{}'::jsonb) returns uuid language plpgsql security definer set search_path = pg_catalog, public as $$
begin perform private.assert_invite_service(); if p_kind = 'hr' then return '99999999-9999-9999-9999-999999999999'::uuid; end if;
  raise exception 'This invite link is not valid or has expired.' using errcode = 'P0001'; end $$;
create or replace function public.service_invite_email(p_kind text, p_token text) returns text language plpgsql security invoker set search_path = pg_catalog as $$
begin return private.invite_service_email(p_kind, p_token); end $$;
create or replace function public.service_accept_invite(p_kind text, p_token text, p_user uuid, p jsonb default '{}'::jsonb) returns uuid language plpgsql security invoker set search_path = pg_catalog as $$
begin return private.invite_service_accept(p_kind, p_token, p_user, p); end $$;
revoke all on function private.invite_service_email(text, text), private.invite_service_accept(text, text, uuid, jsonb), public.service_invite_email(text, text), public.service_accept_invite(text, text, uuid, jsonb) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.assert_invite_service(), private.invite_service_email(text, text), private.invite_service_accept(text, text, uuid, jsonb), public.service_invite_email(text, text), public.service_accept_invite(text, text, uuid, jsonb) to service_role;
-- Rule 27 review on PR 662: who may read e-sign requests, as on TEST (private.sig_visible, can_access_deal and is_staffish copied
-- read-only from TEST on Dec 15 2026; only sig_visible's argument keeps this schema's name p_request), not the simplified stand-ins above. On TEST can_access_deal(null) is true for Processor,
-- Sales Team and TC, so a request with no order was readable by portal staff until the restrictive rules in the migration.
-- Only the pieces TEST's functions call and this schema lacks are stand-ins (no demo files, no agent links, no sides).
alter table public.deals add column if not exists is_demo boolean not null default false;
create table if not exists public.deal_sales_people (deal_id uuid not null, sales_id uuid not null);
create or replace function private.viewer_is_demo() returns boolean language sql stable security definer set search_path to pg_catalog, public as $$ select false $$;
create or replace function private.my_contact_id() returns uuid language sql stable security definer set search_path to pg_catalog, public as $$
  select c.id from public.contacts c where c.profile_id = private.effective_uid() order by c.id limit 1 $$;
create or replace function private.linked_agent_roles(p uuid, d uuid) returns text[] language sql stable security definer set search_path to pg_catalog, public as $$ select '{}'::text[] $$;
create or replace function private.deal_role(d uuid) returns text language sql stable security definer set search_path to pg_catalog, public as $$
  select dp.role from public.deal_participants dp where dp.deal_id = d and dp.contact_id = private.my_contact_id() limit 1 $$;
create or replace function private.person_side(p uuid, d uuid) returns text language sql stable security definer set search_path to pg_catalog, public as $$ select null::text $$;
create or replace function private.my_side(d uuid) returns text language sql stable security definer set search_path to pg_catalog, public as $$ select null::text $$;
create or replace function private.is_staffish() returns boolean language sql stable security definer set search_path to pg_catalog, public as $$
  select private.is_admin() or coalesce(private.me_role() in ('Processor', 'Preprocessor', 'Preprocessor', 'Sales Person', 'Sales Team', 'Transaction Coordinator', 'Admin', 'Super admin'), false) $$;
create or replace function private.can_access_deal(d uuid) returns boolean language sql stable security definer set search_path to pg_catalog, public as $$
  select private.me_role() is not null and (
    private.is_admin() or private.me_role() in ('Processor', 'Sales Team', 'Transaction Coordinator')
    or (private.me_role() = 'Preprocessor' and exists (select 1 from public.deals x where x.id = d and x.is_demo is not distinct from private.viewer_is_demo()))
    or (private.me_role() in ('Sales Person', 'Sales Team') and exists (select 1 from public.deal_sales_people s where s.deal_id = d and s.sales_id = private.effective_uid()))
    or exists (select 1 from public.deal_participants p where p.deal_id = d and p.contact_id = private.my_contact_id())
    or cardinality(private.linked_agent_roles(private.effective_uid(), d)) > 0) $$;
create or replace function private.sig_visible(p_request uuid) returns boolean language sql stable security definer set search_path to pg_catalog, public as $$
  select exists (select 1 from public.signature_requests q where q.id = p_request and private.can_access_deal(q.deal_id) and (private.is_staffish()
    or exists (select 1 from public.signature_signers s where s.request_id = q.id and (s.profile_id = private.effective_uid()
      or (private.deal_role(q.deal_id) in ('Buyer Agent', 'Listing Agent') and private.person_side(s.profile_id, q.deal_id) = private.my_side(q.deal_id)))))) $$;
grant execute on function private.viewer_is_demo(), private.my_contact_id(), private.linked_agent_roles(uuid, uuid), private.deal_role(uuid),
  private.person_side(uuid, uuid), private.my_side(uuid), private.is_staffish(), private.can_access_deal(uuid), private.sig_visible(uuid) to authenticated;
-- the row rules TEST has on the two tables (RLS on; the select rule and the demo rule; signers readable column by column)
alter table public.signature_requests enable row level security;
drop policy if exists signature_requests_select on public.signature_requests;
create policy signature_requests_select on public.signature_requests for select to authenticated using (private.sig_visible(id));
drop policy if exists demo_scope on public.signature_requests;
create policy demo_scope on public.signature_requests as restrictive for all to authenticated using (case when deal_id is null then not private.viewer_is_demo()
  else (select d.is_demo from public.deals d where d.id = signature_requests.deal_id) = private.viewer_is_demo() end);
revoke select on public.signature_signers from authenticated;
grant select (certificate, profile_id, request_id, role_label, signed_at, status, task_id, typed_name) on public.signature_signers to authenticated;
insert into public.profiles (id, email, first_name, last_name, role, is_admin) values
  ('00000000-0000-0000-0000-0000000005a1', 'sales@clatitle.com', 'Sid', 'Sales', 'Sales Person', false),
  ('00000000-0000-0000-0000-0000000005b1', 'salesteam@clatitle.com', 'Tara', 'Team', 'Sales Team', false),
  ('00000000-0000-0000-0000-00000000ad01', 'JCoester@clatitle.com', 'John', 'Coester', 'Super admin', true),
  ('00000000-0000-0000-0000-00000000ad02', 'matt@clatitle.com', 'Matt', 'Superadmin', 'Super admin', true),
  ('00000000-0000-0000-0000-00000000aa01', 'hr@clatitle.com', 'Hana', 'Hr', 'Processor', false);
SQL
psql_super -f "$ROOT/supabase/migrations/20261215200000_esign_site.sql"
psql_super -f "$ROOT/supabase/migrations/20261215200000_esign_site.sql"
ok "$(q "select count(*) from pg_proc where proname like 'esign_site_%' and pronamespace = 'public'::regnamespace")" "11" "the site's 11 functions exist (applies twice)"
J=00000000-0000-0000-0000-00000000ad01; H=00000000-0000-0000-0000-00000000aa01; M=00000000-0000-0000-0000-00000000ad02
# view <actor> <target> <sql>: the actor using the portal's "View as" (stand-in: is_viewing_as() true and effective_uid() the target)
view() { out=$(sudo -u postgres psql -X -q -t -A -d "$DB" -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub', '$2', false); select set_config('cla.test_view_as', 'on', false);" -c "$3" 2>&1) && printf '%s' "$out" | tail -n 1 || printf 'ERR:%s' "$(printf '%s' "$out" | grep -o 'ERROR: .*' | head -n 1 | sed 's/^ERROR:  *//')"; }
svcj() { out=$(sudo -u postgres psql -X -q -t -A -d "$DB" -v ON_ERROR_STOP=1 -c "set role service_role; select set_config('request.jwt.claims', '{\"role\":\"service_role\"}', false);" -c "$1" 2>&1) && printf '%s' "$out" | tail -n 1 || printf 'ERR:%s' "$(printf '%s' "$out" | grep -o 'ERROR: .*' | head -n 1 | sed 's/^ERROR:  *//')"; }

# A. who may use the site
ok "$(as "$J" "select (public.esign_site_me()->>'member') || '/' || (public.esign_site_me()->>'admin')")" "true/true" "A: John is the first e-sign admin"
ok "$(as "$M" "select (public.esign_site_me()->>'member') || '/' || (public.esign_site_me()->>'admin')")" "false/false" "A: a portal Super admin is not an e-sign user until added (HR files, NDAs)"
ok "$(as "$H" "select (public.esign_site_me()->>'member') || '/' || (public.esign_site_me()->>'admin')")" "false/false" "A: portal staff need to be added first"
case "$(as "$H" "select public.esign_site_overview()")" in ERR:*ask\ an\ administrator*|ERR:*Ask\ an\ administrator*) echo "ok A: someone not added is refused";; *) echo "FAIL not member overview"; fails=$((fails + 1));; esac
case "$(as "$H" "select public.esign_site_invite('x@example.test', 'X')")" in ERR:*Only\ an\ administrator*) echo "ok A: only an Admin invites";; *) echo "FAIL non-admin invite"; fails=$((fails + 1));; esac
ok "$(as "$J" "select public.esign_site_invite('HR@clatitle.com', '', '')->>'added'")" "true" "A: an existing portal login is added at once"
ok "$(as "$H" "select public.esign_site_me()->>'member'")" "true" "A: and can use the site"
ok "$(q "select count(*) from public.outbox where template_key = 'esign_site_access' and to_profile_id = '$H' and body like '%https://testportal.clatitle.com/esign.html%'")" "1" "A: they are emailed where to sign in"
case "$(as "$J" "select public.esign_site_invite('hr@clatitle.com', '', '')")" in ERR:*already\ use*) echo "ok A: adding twice says so";; *) echo "FAIL add twice"; fails=$((fails + 1));; esac
INV=$(as "$J" "select public.esign_site_invite('New.Person@Example.test', 'Nia', 'New')->>'inviteId'")
ok "$(q "select count(*) from public.outbox where template_key = 'esign_site_invite' and to_profile_id is null and to_email = 'new.person@example.test' and body ~ '#/invite/[0-9a-f]{64}' and from_email = 'testportal@clatitle.com'")" "1" "A: a new person gets a one-time invite link from the portal mailbox"
ITOK=$(q "select substring(body from '#/invite/([0-9a-f]{64})') from public.outbox where template_key = 'esign_site_invite' and to_email = 'new.person@example.test'")
ok "$(q "select count(*) from private.esign_site_invites where token_hash = encode(extensions.digest('$ITOK', 'sha256'), 'hex')")" "1" "A: the database keeps only the link's fingerprint"
ok "$(q "select count(*) from private.esign_site_invites where token_hash = '$ITOK'")" "0" "A: never the link itself"
ok "$(svcj "select public.service_invite_email('esign', '$ITOK')")" "new.person@example.test" "A: the invite link is recognised"
ok "$(svcj "select public.service_invite_email('hr', 'whatever')")" "hr-person@example.test" "A: HR invites still go to the portal's own function"
N=55555555-5555-5555-5555-555555555555
ok "$(svcj "select public.service_accept_invite('esign', '$ITOK', '$N')")" "$N" "A: accepting makes the login"
ok "$(q "select role || '|' || first_name || '|' || email from public.profiles where id = '$N'")" "Outside user|Nia|new.person@example.test" "A: as an outside user with the invited name and email"
ok "$(as "$N" "select public.esign_site_me()->>'member'")" "true" "A: who can use the site"
case "$(svcj "select public.service_accept_invite('esign', '$ITOK', gen_random_uuid())")" in ERR:*not\ valid*) echo "ok A: the link works once";; *) echo "FAIL invite twice"; fails=$((fails + 1));; esac
ok "$(svcj "select public.service_accept_invite('hr', 't', gen_random_uuid())")" "99999999-9999-9999-9999-999999999999" "A: HR invites are accepted by the portal's own function"
case "$(as "$J" "select public.service_invite_email('esign', '$ITOK')")" in ERR:*denied*) echo "ok A: nobody signed in can read invites";; *) echo "FAIL invite read"; fails=$((fails + 1));; esac
q "update public.outbox set status = 'sent', sent_at = now() where template_key = 'esign_site_invite'" >/dev/null 2>&1 || q "update public.outbox set status = 'sent' where template_key = 'esign_site_invite'" >/dev/null
ok "$(q "select (body ~ '#/invite/[0-9a-f]{64}')::text from public.outbox where template_key = 'esign_site_invite'")" "false" "A: the stored copy loses the link once sent"
INV2=$(as "$J" "select public.esign_site_invite('later@example.test', 'Lee')->>'inviteId'")
as "$J" "select public.esign_site_revoke_invite('$INV2')" >/dev/null
LTOK=$(q "select substring(body from '#/invite/([0-9a-f]{64})') from public.outbox where to_email = 'later@example.test'")
ok "$(svcj "select coalesce(public.service_invite_email('esign', '$LTOK'), 'none')")" "none" "A: a cancelled invite no longer works"
ok "$(as "$J" "select string_agg((x->>'name') || ':' || (x->>'admin'), ',' order by x->>'name') from jsonb_array_elements(public.esign_site_users()->'users') x")" "Hana Hr:false,John Coester:true,Nia New:false" "A: the users list: John (admin), Hana and Nia"

# B. upload: only into your own folder; the document is yours
D1=11111111-1111-1111-1111-111111111111; D2=22222222-2222-2222-2222-222222222222
ok "$(as "$H" "insert into storage.objects (bucket_id, name) values ('deal-documents', 'esign/$H/$D1/Offer letter.pdf') returning 1")" "1" "B: a user uploads into their own folder"
case "$(as "$H" "insert into storage.objects (bucket_id, name) values ('deal-documents', 'esign/$N/$D2/x.pdf')")" in ERR:*row-level\ security*) echo "ok B: not into someone else's";; *) echo "FAIL other folder"; fails=$((fails + 1));; esac
case "$(as "$B" "insert into storage.objects (bucket_id, name) values ('deal-documents', 'esign/$B/$D2/x.pdf')")" in ERR:*row-level\ security*) echo "ok B: someone not added cannot upload";; *) echo "FAIL non-member upload"; fails=$((fails + 1));; esac
ok "$(as "$H" "select public.esign_site_add_document('$D1', 'Offer letter.pdf', 'esign/$H/$D1/Offer letter.pdf', 2048, '$SHA')->>'name'")" "Offer letter.pdf" "B: the document is saved under the user"
case "$(as "$H" "select public.esign_site_add_document('$D2', 'x.pdf', 'esign/$N/$D2/x.pdf', 10, '$SHA')")" in ERR:*could\ not\ be\ saved*) echo "ok B: a path outside your folder is refused";; *) echo "FAIL path"; fails=$((fails + 1));; esac
case "$(as "$H" "select public.esign_site_add_document('$D2', 'x.docx', 'esign/$H/$D2/x.docx', 10, '$SHA')")" in ERR:*Only\ a\ PDF*) echo "ok B: only a PDF";; *) echo "FAIL pdf"; fails=$((fails + 1));; esac
ok "$(q "select coalesce(deal_id::text, 'none') || '|' || coalesce(folder_id::text, 'none') || '|' || uploaded_by || '|' || doc_type from public.documents where id = '$D1'")" "none|none|$H|E-sign" "B: no order, no folder, owned by the uploader"
ok "$(as "$H" "select count(*) from public.documents where id = '$D1'")" "1" "B: the owner can read it"
ok "$(as "$J" "select count(*) from public.documents where id = '$D1'")" "1" "B: an Admin can read it"
ok "$(as "$P" "select count(*) from public.documents where id = '$D1'")" "0" "B: other portal staff cannot, although the portal lets staff read documents"
ok "$(as "$M" "select count(*) from public.documents where id = '$D1'")" "0" "B: nor a portal Super admin who is not an e-sign admin"
ok "$(as "$P" "select private.document_readable('$D1')::text || '/' || private.document_readable('$DOCS')::text")" "false/true" "B: every portal lookup by document id refuses a site document (order documents as before)"
ok "$(view "$M" "$H" "select count(*) from public.documents where id = '$D1'")" "0" "B: \"View as\" the owner does not reach their document"
ok "$(view "$M" "$H" "select coalesce(public.esign_site_me()->>'member', 'none')")" "none" "B: nor the site"
ok "$(as "$N" "select count(*) from public.documents where id = '$D1'")" "0" "B: another e-sign user cannot"
ok "$(as "$P" "select count(*) from storage.objects where name like 'esign/%'")" "0" "B: nor download the file"
ok "$(as "$H" "select count(*) from storage.objects where name like 'esign/%'")" "1" "B: the owner can download it"
ok "$(as "$P" "select count(*) from public.documents where id = '$DOCS'")" "1" "B: portal documents read as before"

# C. send to anyone by email; the shared signing room; the completed copy in the sender's folder
RECS="[{\"ref\":\"r1\",\"name\":\"Gail Guest\",\"email\":\"Gail@Example.test\"},{\"ref\":\"r2\",\"name\":\"Otto Other\",\"email\":\"otto@example.test\"}]"
FLDS="[$(box r1 signature 1 0.1 0.1),$(box r2 signature 1 0.1 0.4),$(box r2 date 1 0.5 0.4)]"
case "$(as "$N" "select public.esign_site_send('$D1', '$RECS'::jsonb, '', '$SHA', '$FLDS'::jsonb, false)")" in ERR:*Document\ not\ found*) echo "ok C: only the owner sends their document";; *) echo "FAIL other sends"; fails=$((fails + 1));; esac
case "$(as "$H" "select public.esign_site_send('$DOCS', '$RECS'::jsonb, '', '$SHA', '$FLDS'::jsonb, false)")" in ERR:*Document\ not\ found*) echo "ok C: an order's document cannot be sent from the site";; *) echo "FAIL order doc"; fails=$((fails + 1));; esac
case "$(as "$H" "select public.esign_site_send('$D1', '[{\"ref\":\"r1\",\"name\":\"Gail Guest\",\"email\":\"gail@example.test\"}]'::jsonb, '', '$SHA', '[$(box r1 date 1 0.1 0.1)]'::jsonb, false)")" in ERR:*Sign\ here\ box*) echo "ok C: everyone needs a Sign here box";; *) echo "FAIL no sign box"; fails=$((fails + 1));; esac
RS=$(as "$H" "select public.esign_site_send('$D1', '$RECS'::jsonb, 'Please sign', '$SHA', '$FLDS'::jsonb, false)")
case "$RS" in ERR:*) echo "FAIL site send: $RS"; exit 1;; esac
ok "$(q "select coalesce(deal_id::text, 'none') || '|' || requested_by from public.signature_requests where id = '$RS'")" "none|$H" "C: a request with no order, sent by the user"
ok "$(q "select count(*) from public.outbox where template_key = 'esign_request' and to_email in ('gail@example.test', 'otto@example.test') and subject = 'Please sign: Offer letter.pdf' and body not like '%File number%' and body ~ '#/sign/[A-Za-z0-9_-]{43}'")" "2" "C: each recipient gets their own link, with no file number or property"
ok "$(q "select count(*) from public.tasks where signature_request_id = '$RS'")" "0" "C: no portal tasks"
TG=$(gtok gail@example.test); TO=$(gtok otto@example.test)
ok "$(svc "select public.service_esign_room_open('$TG')->>'status'")" "ready" "C: the link opens the signing room"
ok "$(svc "select public.service_esign_room_doc('$TG')")" "esign/$H/$D1/Offer letter.pdf" "C: on the user's document"
ok "$(svc "select public.service_esign_room_finish('$TG', '$(fin "$RS" "$TG" "Gail Guest")'::jsonb)->>'ok'")" "true" "C: Gail signs"
ok "$(svc "select public.service_esign_room_finish('$TO', '$(fin "$RS" "$TO" "Otto Other")'::jsonb)->>'allSigned'")" "true" "C: Otto signs; all signed"
DD=$(svc "select public.service_esign_done_data('$TG')")
ok "$(printf '%s' "$DD" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['dealId'], d['siteFolder'])")" "None esign/$H" "C: the completed copy goes in the sender's folder"
CD=44444444-4444-4444-4444-444444444444
case "$(svc "select public.service_esign_done_save('$TG', '$CD', '$DEAL/$CD/completed.pdf', 4096, '$SHA')")" in ERR:*could\ not\ be\ saved*) echo "ok C: not into an order's folder";; *) echo "FAIL done path"; fails=$((fails + 1));; esac
ok "$(svc "select public.service_esign_done_save('$TG', '$CD', 'esign/$H/$CD/completed.pdf', 4096, '$SHA')->>'emails'")" "3" "C: completed copy saved; Completed emails to both signers and the sender"
ok "$(q "select count(*) from public.outbox where template_key = 'esign_completed' and subject = 'Completed: Offer letter.pdf' and body not like '%File number%'")" "3" "C: the Completed email has no order lines"
ok "$(as "$H" "select count(*) from public.documents where id = '$CD' and uploaded_by = '$H'")" "1" "C: the completed copy is the sender's document"
ok "$(as "$P" "select count(*) from public.documents where id = '$CD'")" "0" "C: other portal staff cannot read the completed copy"
OV=$(as "$H" "select public.esign_site_overview()")
ok "$(printf '%s' "$OV" | python3 -c "import json,sys; d=json.load(sys.stdin); r=d['requests'][0]; print(len(d['documents']), r['status'], r['signedDocumentPath'], sorted(x['email'] for x in r['recipients']))")" "2 signed esign/$H/$CD/completed.pdf ['gail@example.test', 'otto@example.test']" "C: My documents: the original, the completed copy and the request"
ok "$(as "$N" "select jsonb_array_length(public.esign_site_overview()->'requests')")" "0" "C: another user does not see it"
case "$(as "$N" "select public.esign_site_overview(true)")" in ERR:*Only\ an\ administrator*) echo "ok C: only Admins see everyone's";; *) echo "FAIL all for user"; fails=$((fails + 1));; esac
ok "$(as "$J" "select jsonb_array_length(public.esign_site_overview(true)->'documents')")" "2" "C: an Admin sees everyone's documents"
ok "$(as "$J" "select jsonb_array_length(public.esign_site_certificate('$RS')->'evidence')")" "2" "C: Admin opens the certificate"
case "$(as "$N" "select public.esign_site_certificate('$RS')")" in ERR:*not\ found*) echo "ok C: another user cannot";; *) echo "FAIL cert other"; fails=$((fails + 1));; esac
case "$(as "$P" "select public.esign_certificate('$RS')")" in ERR:*not\ found*) echo "ok C: nor through the portal's certificate";; *) echo "FAIL portal cert"; fails=$((fails + 1));; esac
ok "$(as "$P" "select count(*) from public.signature_requests where id = '$RS'")" "0" "C: other portal staff cannot see the request (Grok's review)"
ok "$(as "$P" "select count(*) from public.signature_signers where request_id = '$RS'")" "0" "C: nor who signs it"
ok "$(as "$H" "select count(*) from public.signature_signers where request_id = '$RS'")" "2" "C: the sender can"
ok "$(as "$J" "select count(*) from public.signature_requests where id = '$RS'")" "1" "C: and an e-sign admin"
ok "$(as "$M" "select count(*) from public.signature_requests where id = '$RS'")" "0" "C: not a portal Super admin"
as "$J" "select public.esign_site_invite('matt@clatitle.com')" >/dev/null; as "$J" "select public.esign_site_set_admin('$M', true)" >/dev/null
ok "$(as "$M" "select count(*) from public.signature_requests where id = '$RS'")" "1" "C: once John makes Matt an e-sign admin, Matt sees it"
as "$J" "select public.esign_site_set_admin('$M', false)" >/dev/null
ok "$(as "$M" "select count(*) from public.signature_requests where id = '$RS'")" "0" "C: and not after John takes it away"
ok "$(as "$P" "select count(*) from public.signature_requests where deal_id is not null")" "$(q "select count(*) from public.signature_requests where deal_id is not null")" "C: portal staff still see every order's requests"
q "insert into public.activity_log (deal_id, entity, entity_id, detail) values (null, 'document', '$D1', 'Gail Guest signed Offer letter.pdf'), ('$DEAL', 'document', '$DOCS', 'order line')" >/dev/null
ok "$(as "$P" "select string_agg(detail, ',') from public.activity_log")" "order line" "C: a site document's activity is hidden from portal staff"
ok "$(as "$H" "select count(*) from public.activity_log where entity_id = '$D1'")" "1" "C: the sender still sees it"
case "$(as "$P" "select public.cancel_signature_request('$RS')")" in ERR:*not\ found*) echo "ok C: nor cancel it through the portal";; *) echo "FAIL portal cancel"; fails=$((fails + 1));; esac

# D. cancel; remove a user
q "insert into storage.objects (bucket_id, name) values ('deal-documents', 'esign/$H/$D2/Second.pdf')" >/dev/null
as "$H" "select public.esign_site_add_document('$D2', 'Second.pdf', 'esign/$H/$D2/Second.pdf', 10, '$SHA')" >/dev/null
R4=$(as "$H" "select public.esign_site_send('$D2', '[{\"ref\":\"r1\",\"name\":\"Gail Guest\",\"email\":\"gail@example.test\"}]'::jsonb, '', '$SHA', '[]'::jsonb, false)")
case "$(as "$N" "select public.esign_site_cancel('$R4')")" in ERR:*not\ found*) echo "ok D: another user cannot cancel";; *) echo "FAIL cancel other"; fails=$((fails + 1));; esac
as "$H" "select public.esign_site_cancel('$R4')" >/dev/null
ok "$(q "select status from public.signature_requests where id = '$R4'")" "cancelled" "D: the sender cancels"
ok "$(svc "select public.service_esign_room_open('$(gtok gail@example.test)')->>'status'")" "cancelled" "D: the cancelled link says so"
case "$(as "$J" "select public.esign_site_remove_user('$J')")" in ERR:*cannot\ remove\ yourself*) echo "ok D: nobody removes themselves";; *) echo "FAIL remove self"; fails=$((fails + 1));; esac
case "$(as "$J" "select public.esign_site_set_admin('$J', false)")" in ERR:*your\ own*) echo "ok D: nobody takes away their own admin access";; *) echo "FAIL unadmin self"; fails=$((fails + 1));; esac
case "$(as "$H" "select public.esign_site_set_admin('$H', true)")" in ERR:*Only\ an\ e-sign\ administrator*) echo "ok D: a user cannot make themselves admin";; *) echo "FAIL self admin"; fails=$((fails + 1));; esac
as "$J" "select public.esign_site_remove_user('$N')" >/dev/null
ok "$(as "$N" "select public.esign_site_me()->>'member'")" "false" "D: a removed user loses the site"
case "$(as "$N" "insert into storage.objects (bucket_id, name) values ('deal-documents', 'esign/$N/$D2/y.pdf')")" in ERR:*row-level\ security*) echo "ok D: and cannot upload";; *) echo "FAIL removed upload"; fails=$((fails + 1));; esac
case "$(anon "select public.esign_site_me()")" in ERR:*denied*) echo "ok signed-out visitors cannot call the site";; *) echo "FAIL anon site"; fails=$((fails + 1));; esac
case "$(as "$H" "select private.esign_site_member('$H')")" in ERR:*denied*|t|true) echo "ok helper callable only as a rule helper";; *) echo "FAIL helper"; fails=$((fails + 1));; esac

# E. the portal's own e-sign still works (an order's request, the order lines in its email)
RP=$(as "$P" "select public.esign_send('$DOC2', '[{\"ref\":\"z\",\"key\":\"\",\"name\":\"Pia Portal\",\"email\":\"pia@example.test\"}]'::jsonb, '', '$SHA', 'document', null, false, '[]'::jsonb, false)")
ok "$(q "select count(*) from public.outbox where template_key = 'esign_request' and to_email = 'pia@example.test' and subject = 'You have a document to sign for MD-26-1' and body like '%File number: MD-26-1%'")" "1" "E: an order's request reads as before"

# H. re-review on PR 662 (blocker): changing documents. Staff cannot move a site document into a folder (which once made it readable) or
# change it, and nobody signed in can add a row under esign/; the owner and an e-sign admin still change their own; portal documents as before
FOLDER=00000000-0000-0000-0000-0000000f0001
q "create table public.zz_docs_before as select id, folder_id, description from public.documents" >/dev/null
siteState() { q "select string_agg(id || ':' || coalesce(folder_id::text, '-') || ':' || description, ',' order by id) from public.documents where storage_path like 'esign/%'"; }
SITE_BEFORE=$(siteState)
as "$P" "update public.documents set folder_id = '$FOLDER', description = 'staff was here'" >/dev/null
ok "$(q "select count(*) from public.documents where folder_id = '$FOLDER' and description = 'staff was here'")" "$(q "select count(*) from public.documents where storage_path is null or storage_path not like 'esign/%'")" "H: a Processor's update of every document's folder runs on portal documents"
ok "$(siteState)" "$SITE_BEFORE" "H: and leaves every site document untouched (no folder, same description)"
ok "$(as "$P" "select count(*) from public.documents where storage_path like 'esign/%'")" "0" "H: the Processor still reads 0 site documents afterwards"
q "update public.documents d set folder_id = b.folder_id, description = b.description from public.zz_docs_before b where b.id = d.id; drop table public.zz_docs_before" >/dev/null
case "$(as "$P" "insert into public.documents (id, deal_id, name, storage_path, uploaded_by, visibility) values (gen_random_uuid(), null, 'x.pdf', 'esign/$H/$D2/x.pdf', '$P', 'all')")" in ERR:*row-level\ security*) echo "ok H: a Processor cannot add a document under esign/";; *) echo "FAIL esign insert"; fails=$((fails + 1));; esac
ok "$(as "$H" "with u as (update public.documents set description = 'Signed offer' where id = '$D1' returning 1) select count(*) from u")" "1" "H: the owner still changes their own site document"
ok "$(as "$J" "with u as (update public.documents set description = 'Offer letter' where id = '$D1' returning 1) select count(*) from u")" "1" "H: an e-sign admin still can too"
case "$(as "$H" "update public.documents set folder_id = '$FOLDER' where id = '$D1'")" in ERR:*cannot\ be\ moved*) echo "ok H: even the owner cannot move a site document into a folder";; *) echo "FAIL owner move"; fails=$((fails + 1));; esac
case "$(as "$J" "update public.documents set folder_id = '$FOLDER' where id = '$D1'")" in ERR:*cannot\ be\ moved*) echo "ok H: nor an e-sign admin";; *) echo "FAIL admin move"; fails=$((fails + 1));; esac
case "$(q "update public.documents set storage_path = 'esign/$H/$D2/y.pdf' where id = '$DOCS'" 2>&1)" in *cannot\ be\ moved\ there*) echo "ok H: no document's path is changed into esign/, not even by the service";; *) echo "FAIL path into esign"; fails=$((fails + 1));; esac
case "$(q "insert into public.documents (id, deal_id, name, storage_path) values (gen_random_uuid(), '$DEAL', 'z.pdf', 'esign/$H/$D2/z.pdf')" 2>&1)" in *cannot\ be\ added*) echo "ok H: an esign/ row is never on an order";; *) echo "FAIL esign row on order"; fails=$((fails + 1));; esac
ok "$(as "$P" "with u as (update public.documents set description = 'portal note' where id = '$DOCS' returning 1) select count(*) from u")" "1" "H: a Processor still changes an order's document as before"
ok "$(q "select count(*) from pg_policy where polrelid = 'public.documents'::regclass and polname in ('documents_esign_site_update', 'documents_esign_site_delete', 'documents_esign_site_insert') and not polpermissive")" "3" "H: restrictive update, delete and insert rules on documents"

# G. rule 27 review on PR 662: a site request (no order) is readable only by its sender and Admins; a file's request reads as before
SP=00000000-0000-0000-0000-0000000005a1; ST=00000000-0000-0000-0000-0000000005b1
NS=$(q "select count(*) from public.signature_signers where request_id = '$RS'"); NP=$(q "select count(*) from public.signature_signers where request_id = '$RP'")
ok "$(as "$P" "select private.sig_visible('$RS')")" "t" "G: TEST's own rule (sig_visible) alone would let a Processor see a site request"
for who in "$P:a Processor" "$SP:a Sales Person" "$ST:a Sales Team login" "$N:another e-sign user"; do
  id=$(printf '%s' "$who" | cut -d: -f1); nm=$(printf '%s' "$who" | cut -d: -f2-)
  ok "$(as "$id" "select count(*) from public.signature_requests where id = '$RS'")" "0" "G: $nm cannot read a site request"
  ok "$(as "$id" "select count(*) from public.signature_signers where request_id = '$RS'")" "0" "G: $nm cannot read its signers (names, typed names, status)"
  ok "$(as "$id" "select count(*) from public.signature_requests where deal_id is null")" "0" "G: $nm sees no request with no order at all"
done
ok "$(as "$H" "select count(*) from public.signature_requests where id = '$RS'")" "1" "G: the sender reads their request"
ok "$(as "$H" "select count(*) from public.signature_signers where request_id = '$RS'")" "$NS" "G: and its signers"
ok "$(as "$J" "select count(*) from public.signature_requests where id = '$RS'")" "1" "G: an Admin reads it"
ok "$(as "$J" "select count(*) from public.signature_signers where request_id = '$RS'")" "$NS" "G: and its signers"
ok "$(as "$P" "select count(*) from public.signature_requests where id = '$RP'")" "1" "G: a Processor still reads a file's request"
ok "$(as "$P" "select count(*) from public.signature_signers where request_id = '$RP'")" "$NP" "G: and its signers"
ok "$(as "$ST" "select count(*) from public.signature_requests where id = '$RP'")" "1" "G: a Sales Team login still reads a file's request"
ok "$(as "$SP" "select count(*) from public.signature_requests where id = '$RP'")" "0" "G: a Sales Person not on the file still does not (as before)"
ok "$(as "$H" "select count(*) from public.signature_requests where id = '$RP'")" "1" "G: the sender (a Processor) still reads file requests as staff"

# F. rollback, and the migration again
psql_super -f "$ROOT/supabase/rollbacks/20261215200000_esign_site.sql"
psql_super -f "$ROOT/supabase/rollbacks/20261215200000_esign_site.sql"
ok "$(q "select count(*) from pg_proc where proname like '%esign_site%' or proname like '%_portal' and proname like 'invite_service%'")" "0" "F: the rollback removes the site's functions and restores the invite functions' names"
ok "$(svcj "select public.service_invite_email('hr', 'whatever')")" "hr-person@example.test" "F: the portal's invite functions work after the rollback"
ok "$(q "select position('esign_site_invite' in pg_get_constraintdef(oid)) from pg_constraint where conname = 'outbox_recipient_check'")" "0" "F: the outbox rule is as before"
ok "$(q "select count(*) from pg_policy where polname in ('documents_esign_site_update', 'documents_esign_site_delete', 'documents_esign_site_insert')")|$(q "select count(*) from pg_trigger where tgname = 'documents_esign_site_guard'")" "0|0" "F: the rollback removes the documents write rules and the guard"
ok "$(q "select count(*) from public.documents where storage_path like 'esign/%'")" "3" "F: nothing made on the site is deleted"
psql_super -f "$ROOT/supabase/migrations/20261215200000_esign_site.sql"
ok "$(q "select count(*) from pg_proc where proname like 'esign_site_%' and pronamespace = 'public'::regnamespace")" "11" "F: applies again after the rollback"

[ "$fails" -eq 0 ] && echo "esign site sql passed" || { echo "$fails failed"; exit 1; }
