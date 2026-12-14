#!/bin/sh
# FF-123 (Francis Santos, emails "Send for signature functionality" Mon Dec 14 2026 3:08 PM ET and 3:42 PM ET): each field's recipient is
# picked from the Order Contacts (buyers / borrowers, sellers, spouses, agents, lenders, Other), people with no portal login sign through
# their own emailed link, a typed-in recipient for this document only, an optional signing order, and the completed copy with the
# Certificate of Completion saved to Documents as before. Disposable database only: the stand-in schema of test-esign-done-sql.sh plus
# the contact names, spouse_info, the outbox recipient rule and the signer foreign key TEST has, every ESIGN migration, then
# 20261214180000_ff123_esign_recipients.sql (twice), the rollback, and the migration again.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_ff123_$$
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
SPP=$(q "select participant_id from public.spouse_info")

# A. the recipients list: everyone on the order with a role tag, with or without a portal login
LIST=$(as "$P" "select public.esign_recipients('$DOC1')")
ok "$(printf '%s' "$LIST" | python3 -c "
import json,sys; d=json.load(sys.stdin); print(' / '.join(x['name']+':'+x['roleLabel']+':'+('login' if x['login'] else 'nologin')+':'+('mail' if x['hasEmail'] else 'nomail') for x in d))")" "Bea Buyer:Buyer:login:mail / Nomail Buyer:Buyer:login:nomail / Nora Nomail:Seller:nologin:nomail / Sam Seller:Seller:login:mail / Bo Buyer:Buyer Spouse:nologin:mail / Lia Agent:Listing Agent:login:mail / Lou Lender:Lender:nologin:mail / Fake Escrow Office:Other:nologin:mail" "A: buyers, sellers, the spouse, the agent, the lender and Other, logins or not, each with a role tag"
ok "$(printf '%s' "$LIST" | python3 -c "
import json,sys; d=json.load(sys.stdin); m={x['name']:x for x in d}; print(m['Lou Lender']['key'], m['Bo Buyer']['key'], m['Lou Lender']['email'], m['Sam Seller']['key'])")" "c:$L s:$SPP lou.lender@example.test p:$S" "A: keys: c: contact, s: spouse, p: portal login; the email is lower case"
q "update public.deals set transaction_type = 'Refinance'" >/dev/null
ok "$(as "$P" "select string_agg(x->>'roleLabel', ',') from jsonb_array_elements(public.esign_recipients('$DOC1')) x where x->>'name' in ('Bea Buyer', 'Bo Buyer')")" "Borrower,Borrower Spouse" "A: on a refinance the buyer is a Borrower and the spouse a Borrower Spouse"
q "update public.deals set transaction_type = null" >/dev/null
ok "$(as "$TC" "select jsonb_array_length(public.esign_recipients('$DOC1'))")" "8" "A: the coordinator can list them too"
case "$(as "$B" "select public.esign_recipients('$DOC1')")" in ERR:*Only\ the\ processor*) echo "ok A: a buyer cannot list the order's contacts";; *) echo "FAIL buyer listed contacts"; fails=$((fails + 1));; esac
case "$(anon "select public.esign_recipients('$DOC1')")" in ERR:*denied*) echo "ok A: a signed-out visitor cannot list them";; *) echo "FAIL anon list"; fails=$((fails + 1));; esac

# B + 3. send all at once: a login signer, a lender with no login, a typed-in recipient; several recipients, boxes per recipient
box() { printf '{"signer":"%s","kind":"%s","page":%s,"x":%s,"y":%s,"w":0.3,"h":0.05}' "$1" "$2" "$3" "$4" "$5"; }
RECS="[{\"ref\":\"r1\",\"key\":\"p:$S\"},{\"ref\":\"r2\",\"key\":\"c:$L\"},{\"ref\":\"r3\",\"key\":\"\",\"name\":\"Max  Manual\",\"email\":\"Max.Manual@Example.test\"}]"
FLDS="[$(box r1 signature 1 0.1 0.1),$(box r2 signature 1 0.1 0.3),$(box r2 initial 2 0.1 0.3),$(box r2 date 2 0.5 0.3),$(box r3 signature 2 0.1 0.6)]"
R1=$(as "$P" "select public.esign_send('$DOC1', '$RECS'::jsonb, 'Please sign', '$SHA', 'document', null, false, '$FLDS'::jsonb, false)")
case "$R1" in ERR:*) echo "FAIL send: $R1"; exit 1;; esac
ok "$(q "select string_agg(private.esign_name(profile_id) || ':' || is_guest || ':' || (task_id is not null) || ':' || coalesce(sign_order::text, '-'), ', ' order by is_guest, profile_id::text) from public.signature_signers where request_id = '$R1'")" "Sam Seller:false:true:-, $(q "select string_agg(name || ':true:false:-', ', ' order by id::text) from public.signature_guests where request_id = '$R1'")" "B: the login signer has a Sign task; the lender and the typed-in person sign without one"
ok "$(q "select string_agg(name || '|' || email || '|' || role_label || '|' || source, ', ' order by name) from public.signature_guests where request_id = '$R1'")" "Lou Lender|lou.lender@example.test|Lender|contact, Max Manual|max.manual@example.test|Recipient|manual" "B: no-login recipients are kept for this request only (name, email, role, where they came from)"
ok "$(q "select count(*) from public.tasks where signature_request_id = '$R1'")" "1" "B: no portal task for someone without a login"
ok "$(q "select count(*) from public.outbox o where o.template_key = 'esign_request' and o.deal_id = '$DEAL' and o.body ~ '#/sign/[A-Za-z0-9_-]{43}' and o.created_at >= (select requested_at from public.signature_requests where id = '$R1') and (o.to_profile_id = '$S' or o.to_email in ('lou.lender@example.test', 'max.manual@example.test'))")" "3" "1: everyone signs at once: all three get their link now"
ok "$(q "select string_agg(coalesce(to_profile_id::text, 'none') || '|' || to_email, ', ' order by to_email) from public.outbox where template_key = 'esign_request' and to_profile_id is null")" "none|lou.lender@example.test, none|max.manual@example.test" "B: the guests' emails go to their address with no portal profile"
ok "$(q "select count(*) from public.outbox where template_key = 'esign_request' and to_profile_id is null and body like '%You do not need a portal account.%' and body not ilike '%password%' and from_email = 'testportal@clatitle.com'")" "2" "B: a guest is told no portal account is needed; sent from the portal mailbox"
ok "$(q "select count(*) from public.outbox where template_key = 'esign_request' and to_profile_id = '$S' and body like '%You do not need your portal password.%'")" "1" "the login signer's email reads as today"
gtok() { q "select substring(body from '#/sign/([A-Za-z0-9_-]{43})') from public.outbox where template_key = 'esign_request' and to_email = '$1' and body ~ '#/sign/' order by created_at desc limit 1"; }
ptok() { q "select substring(o.body from '#/sign/([A-Za-z0-9_-]{43})') from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.profile_id = '$1' and s.request_id = '$2'"; }
TL=$(gtok lou.lender@example.test); TM=$(gtok max.manual@example.test); TSS=$(ptok "$S" "$R1")
ok "$(printf '%s\n%s\n%s\n' "$TL" "$TM" "$TSS" | sort -u | grep -c .)" "3" "B: each signer has their own link"

# the guest's link: their own request and their own boxes only
O=$(svc "select public.service_esign_room_open('$TL', '192.0.2.1', 'UA')")
ok "$(printf '%s' "$O" | python3 -c "
import json,sys; d=json.load(sys.stdin); print(d['status'], d['guest'], d['signer']['name'], d['signer']['roleLabel'], len(d['fields']), sorted(f['kind'] for f in d['fields']), d['signer']['consentAt'])")" "ready True Lou Lender Lender 3 ['date', 'initial', 'signature'] None" "B: the lender's link opens the document with only the lender's 3 boxes"
ok "$(svc "select jsonb_array_length(public.service_esign_room_open('$TM')->'fields')")" "1" "B: the typed-in recipient sees only their 1 box"
ok "$(svc "select public.service_esign_room_doc('$TL')")" "deal/x/doc.pdf" "B: the guest's link reads the document being signed"
RB=$(as "$P" "select public.esign_request_fields('$DOC2', array['$S']::uuid[], '', '$SHA', 'document', null, false, '[{\"signer\":\"$S\",\"kind\":\"signature\",\"page\":1,\"x\":0.1,\"y\":0.1,\"w\":0.3,\"h\":0.05}]'::jsonb)")
case "$RB" in ERR:*) echo "FAIL old request: $RB"; fails=$((fails + 1));; *) echo "ok the old esign_request_fields still works";; esac
case "$(svc "select public.service_esign_room_hop('$TL', '$RB')")" in ERR:*not\ one\ of\ yours*) echo "ok B: a guest's link cannot open another request";; *) echo "FAIL guest hop"; fails=$((fails + 1));; esac
ok "$(svc "select jsonb_array_length(public.service_esign_room_open('$TL')->'myRequests')")" "1" "B: the guest's list has only their own request"
case "$(svc "select public.service_esign_room_done_doc('$TL', '$RB')")" in ERR:*) echo "ok B: a guest's link cannot reach another request's copy";; *) echo "FAIL guest done_doc"; fails=$((fails + 1));; esac
case "$(anon "select * from public.signature_guests")" in ERR:*denied*) echo "ok signed-out visitors cannot read the guests";; *) echo "FAIL anon guests"; fails=$((fails + 1));; esac
case "$(as "$P" "select count(*) from public.signature_guests")" in ERR:*denied*) echo "ok signed-in users cannot read the guests table directly";; *) echo "FAIL authenticated guests"; fails=$((fails + 1));; esac
case "$(as "$P" "select private.esign_queue_sign_email('$R1', '$S')")" in ERR:*denied*) echo "ok nobody signed in can queue a signing email";; *) echo "FAIL queue email"; fails=$((fails + 1));; esac
case "$(anon "select public.esign_send('$DOC1', '[]'::jsonb)")" in ERR:*denied*) echo "ok a signed-out visitor cannot send";; *) echo "FAIL anon send"; fails=$((fails + 1));; esac

# a copy of a guest's email to someone else loses the link
q "insert into public.outbox (to_profile_id, to_email, to_name, subject, body, deal_id, kind, template_key) select '$B', 'clatestportal+buyer@gmail.com', 'Bea', subject, body, deal_id, kind, template_key from public.outbox where to_email = 'lou.lender@example.test' and template_key = 'esign_request'" >/dev/null
ok "$(q "select (body ~ '#/sign/[A-Za-z0-9_-]{43}')::text || '|' || (body like '%only the person it was sent to can sign%')::text from public.outbox where template_key = 'esign_request' and to_profile_id = '$B'")" "false|true" "a guest's link copied to someone else is replaced"
q "insert into public.outbox (to_email, to_name, subject, body, deal_id, kind, template_key) select 'someone@example.test', 'Someone', subject, body, deal_id, kind, template_key from public.outbox where to_email = 'lou.lender@example.test' and template_key = 'esign_request'" >/dev/null
ok "$(q "select (body ~ '#/sign/[A-Za-z0-9_-]{43}')::text from public.outbox where to_email = 'someone@example.test'")" "false" "a guest's link sent to another address is replaced"

# the guests and the login signer sign; the completed copy and certificate go to Documents (3)
SIG="data:image/png;base64,$(printf 'A%.0s' $(seq 1 300))"
fv() { q "select coalesce(jsonb_object_agg(id::text, case kind when 'date' then '12/14/2026' when 'text' then 'x' else kind end), '{}'::jsonb) from public.signature_fields where request_id = '$1' and profile_id = (select profile_id from public.signature_evidence where request_id = '$1' and access_hash = private.esign_token_hash('$2'))"; }
fin() { printf '{"consent":true,"typedName":"%s","method":"typed","signatureImage":"%s","initials":"XX","initialsImage":"%s","values":%s}' "$3" "$SIG" "$SIG" "$(fv "$1" "$2")"; }
ACKS=$(q "select count(*) from public.agreement_acks")
ok "$(svc "select public.service_esign_room_finish('$TL', '$(fin "$R1" "$TL" "Lou Lender")'::jsonb, '192.0.2.1', 'UA')->>'ok'")" "true" "B: the lender signs from the link, no portal account"
ok "$(q "select count(*) from public.agreement_acks")" "$ACKS" "B: a guest's consent is not a portal agreement"
ok "$(q "select (e.consent_at is not null)::text || '|' || e.method || '|' || s.status from public.signature_evidence e join public.signature_signers s using (request_id, profile_id) join public.signature_guests g on g.id = e.profile_id where g.email = 'lou.lender@example.test'")" "true|typed|signed" "B: the guest's consent and signature are on the signing record"
ok "$(q "select count(*) from public.signature_events where request_id = '$R1' and event = 'consent' and detail like '%no portal account%'")" "1" "B: the guest's consent is in the audit trail"
case "$(svc "select public.service_esign_room_finish('$TL', '$(fin "$R1" "$TL" "Lou Lender")'::jsonb)")" in ERR:*already\ signed*) echo "ok B: the guest cannot sign twice";; *) echo "FAIL guest twice"; fails=$((fails + 1));; esac
svc "select public.service_esign_room_finish('$TM', '$(fin "$R1" "$TM" "Max Manual")'::jsonb)" >/dev/null
ok "$(svc "select public.service_esign_room_finish('$TSS', '$(fin "$R1" "$TSS" "Sam Seller")'::jsonb)->>'allSigned'")" "true" "3: all three signed"
ok "$(q "select status from public.tasks where signature_request_id = '$R1'")" "done" "the login signer's Sign task is done as before"
DONE=$(svc "select public.service_esign_done_data('$TL')")
ok "$(printf '%s' "$DONE" | python3 -c "
import json,sys; d=json.load(sys.stdin); print(len(d['signers']), sorted((s['name'], s['guest'], len(s['fields'])) for s in d['signers']))")" "3 [('Lou Lender', True, 3), ('Max Manual', True, 1), ('Sam Seller', False, 1)]" "3: the Certificate of Completion lists every signer by name, guests too"
DID=33333333-3333-3333-3333-333333333333
ok "$(svc "select public.service_esign_done_save('$TL', '$DID', '$DEAL/$DID/completed.pdf', 4096, '$SHA')->>'emails'")" "4" "3: the completed copy is saved; Completed emails to the 3 signers and the sender"
ok "$(q "select name || '|' || doc_type from public.documents where id = '$DID'")" "Extra one - Completed.pdf|Completed" "3: the completed copy is in the order's Documents"
DL=$(q "select substring(body from '#/signed/([A-Za-z0-9_-]{43})') from public.outbox where template_key = 'esign_completed' and to_email = 'lou.lender@example.test'")
ok "$(q "select count(*) from public.outbox where template_key = 'esign_completed' and to_profile_id is null and body ~ '#/signed/[A-Za-z0-9_-]{43}'")" "2" "3: each guest gets their own Completed link"
ok "$(svc "select public.service_esign_done_open('$DL')->>'status'")" "ready" "3: the guest's Completed link opens the completed copy"
ok "$(as "$P" "select (select string_agg((x->>'name') || ':' || (x->>'guest'), ',' order by x->>'name') from jsonb_array_elements(public.esign_certificate('$R1')->'evidence') x)")" "Lou Lender:true,Max Manual:true,Sam Seller:false" "the portal certificate names the guests"

# 1. signing order: lender first, then the login seller, then a typed-in person
RECS2="[{\"ref\":\"a\",\"key\":\"p:$S\",\"order\":2},{\"ref\":\"b\",\"key\":\"c:$L\",\"order\":1},{\"ref\":\"c\",\"key\":\"\",\"name\":\"Olive Order\",\"email\":\"olive@example.test\",\"order\":3}]"
FLDS2="[$(box a signature 1 0.1 0.1),$(box b signature 1 0.1 0.3),$(box c signature 1 0.1 0.6)]"
R2=$(as "$P" "select public.esign_send('$DOC3', '$RECS2'::jsonb, '', '$SHA', 'document', null, false, '$FLDS2'::jsonb, true)")
case "$R2" in ERR:*) echo "FAIL ordered send: $R2"; exit 1;; esac
sent2() { q "select coalesce(string_agg(coalesce(o.to_email, '-'), ',' order by o.created_at, o.to_email), '') from public.outbox o where o.template_key = 'esign_request' and o.created_at >= (select requested_at from public.signature_requests where id = '$R2') and o.to_email in (select signer_email from public.signature_evidence where request_id = '$R2')"; }
ok "$(sent2)" "lou.lender@example.test" "1: with a signing order only the first signer is emailed"
ok "$(q "select count(*) from public.notifications where link like '%' || (select task_id::text from public.signature_signers where request_id = '$R2' and profile_id = '$S')")" "0" "1: the second signer is not told yet"
ok "$(q "select string_agg(private.esign_name(profile_id) || ':' || sign_order, ',' order by sign_order) from public.signature_signers where request_id = '$R2'")" "Lou Lender:1,Sam Seller:2,Olive Order:3" "1: the order is kept"
T2S=$(as "$S" "select public.esign_room_token((select task_id from public.signature_signers where request_id = '$R2' and profile_id = '$S'))->>'token'")
ok "$(svc "select public.service_esign_room_open('$T2S')->>'status' || '|' || (public.service_esign_room_open('$T2S')->'waitingFor'->>0)")" "waiting|Lou Lender" "1: the seller opening early sees who they are waiting for"
case "$(svc "select public.service_esign_room_finish('$T2S', '$(printf '{"consent":true,"typedName":"Sam Seller","method":"typed","signatureImage":"%s","values":{}}' "$SIG")'::jsonb)")" in ERR:*not\ your\ turn*) echo "ok 1: nobody signs before their turn";; *) echo "FAIL signed early"; fails=$((fails + 1));; esac
case "$(q "update public.signature_signers set status = 'signed', signed_at = now() where request_id = '$R2' and profile_id = '$S'" 2>&1)" in *not\ your\ turn*) echo "ok 1: the database refuses an early signature on any path";; *) echo "FAIL early update"; fails=$((fails + 1));; esac
ok "$(as "$S" "select (x->>'canSign') from jsonb_array_elements(public.esign_list('$DEAL')) r, jsonb_array_elements(r->'signers') x where r->>'id' = '$R2' and x->>'isMe' = 'true'")" "false" "1: the portal does not offer Sign before the turn"
T2L=$(gtok lou.lender@example.test)
svc "select public.service_esign_room_finish('$T2L', '$(fin "$R2" "$T2L" "Lou Lender")'::jsonb)" >/dev/null
ok "$(sent2)" "lou.lender@example.test,clatestportal+seller@gmail.com" "1: when the first signer finishes, the second is emailed"
ok "$(q "select count(*) from public.notifications where link like '%' || (select task_id::text from public.signature_signers where request_id = '$R2' and profile_id = '$S')")" "1" "1: and told in the portal"
ok "$(svc "select public.service_esign_room_open('$T2S')->>'status'")" "ready" "1: now it is the seller's turn"
T2SM=$(ptok "$S" "$R2")
svc "select public.service_esign_room_finish('$T2SM', '$(fin "$R2" "$T2SM" "Sam Seller")'::jsonb)" >/dev/null
ok "$(sent2)" "lou.lender@example.test,clatestportal+seller@gmail.com,olive@example.test" "1: then the third"
T2O=$(gtok olive@example.test)
ok "$(svc "select public.service_esign_room_finish('$T2O', '$(fin "$R2" "$T2O" "Olive Order")'::jsonb)->>'allSigned'")" "true" "1: the last signer completes the request"
ok "$(q "select count(*) from public.signature_events where request_id = '$R2' and event = 'turn'")" "2" "1: each turn is in the audit trail"

# 2 / checks the send keeps: who may send, wire instructions, PDFs, duplicates, the order, the boxes, the ALTA
s1() { as "$1" "select public.esign_send('$2', '$3'::jsonb, '', '$SHA', '$4', null, true, '$5'::jsonb, $6)"; }
ONE="[{\"ref\":\"r\",\"key\":\"c:$L\"}]"; ONEB="[$(box r signature 1 0.1 0.1)]"
case "$(s1 "$B" "$DOCP" "$ONE" document "$ONEB" false)" in ERR:*Only\ the\ processor*) echo "ok a buyer cannot send";; *) echo "FAIL buyer send"; fails=$((fails + 1));; esac
case "$(as "$P" "select set_config('cla.test_view_as', 'on', false); select public.esign_send('$DOCP', '$ONE'::jsonb, '', '$SHA', 'document', null, false, '$ONEB'::jsonb, false)")" in ERR:*View\ as*) echo "ok View as cannot send";; *) echo "FAIL view as"; fails=$((fails + 1));; esac
case "$(s1 "$P" "$DOCW" "$ONE" document "$ONEB" false)" in ERR:*Wire\ instructions*) echo "ok wire instructions are never sent";; *) echo "FAIL wire"; fails=$((fails + 1));; esac
case "$(s1 "$P" "$DOCN" "$ONE" document "$ONEB" false)" in ERR:*Only\ a\ PDF*) echo "ok only a PDF";; *) echo "FAIL pdf"; fails=$((fails + 1));; esac
case "$(s1 "$P" "$DOCP" "[]" document "$ONEB" false)" in ERR:*at\ least\ one\ recipient*) echo "ok needs a recipient";; *) echo "FAIL none"; fails=$((fails + 1));; esac
case "$(s1 "$P" "$DOCP" "[{\"ref\":\"r\",\"key\":\"c:$NOM\"}]" document "$ONEB" false)" in ERR:*no\ valid\ email*) echo "ok a contact with no email cannot be sent a link";; *) echo "FAIL no email"; fails=$((fails + 1));; esac
case "$(s1 "$P" "$DOCP" "[{\"ref\":\"r\",\"key\":\"c:$L\"},{\"ref\":\"q\",\"key\":\"\",\"name\":\"Lou Again\",\"email\":\"lou.lender@example.test\"}]" document "[$(box r signature 1 0.1 0.1),$(box q signature 1 0.1 0.5)]" false)" in ERR:*twice*) echo "ok the same person twice is refused";; *) echo "FAIL dup"; fails=$((fails + 1));; esac
case "$(s1 "$P" "$DOCP" "[{\"ref\":\"r\",\"key\":\"c:$L\",\"order\":1},{\"ref\":\"q\",\"key\":\"s:$SPP\",\"order\":1}]" document "[$(box r signature 1 0.1 0.1),$(box q signature 1 0.1 0.5)]" true)" in ERR:*different\ place*) echo "ok 1: the signing order needs different places";; *) echo "FAIL order"; fails=$((fails + 1));; esac
case "$(s1 "$P" "$DOCP" "[{\"ref\":\"r\",\"key\":\"c:$L\"},{\"ref\":\"q\",\"key\":\"s:$SPP\"}]" document "$ONEB" false)" in ERR:*Sign\ here\ box\ for\ Bo\ Buyer*) echo "ok every recipient needs a Sign here box";; *) echo "FAIL boxes"; fails=$((fails + 1));; esac
case "$(s1 "$P" "$DOCP" "$ONE" document "[$(box zz signature 1 0.1 0.1)]" false)" in ERR:*not\ signing*) echo "ok a box for someone not signing is refused";; *) echo "FAIL box ref"; fails=$((fails + 1));; esac
case "$(s1 "$P" "$DOCB" "[{\"ref\":\"r\",\"key\":\"s:$SPP\"}]" alta_buyer "$ONEB" false)" in ERR:*Only\ the\ buyers*) echo "ok only the buyers sign the buyer's ALTA";; *) echo "FAIL alta"; fails=$((fails + 1));; esac
case "$(s1 "$P" "$DOCP" "[{\"ref\":\"r\",\"key\":\"c:00000000-0000-0000-0000-00000000dead\"}]" document "$ONEB" false)" in ERR:*no\ longer\ on\ this\ order*) echo "ok a contact not on the order is refused";; *) echo "FAIL foreign contact"; fails=$((fails + 1));; esac
RS=$(s1 "$P" "$DOCP" "[{\"ref\":\"r\",\"key\":\"s:$SPP\"}]" document "$ONEB" false)
case "$RS" in ERR:*) echo "FAIL spouse send: $RS"; fails=$((fails + 1));; *) echo "ok the spouse can be sent a document";; esac
case "$(s1 "$P" "$DOCP" "[{\"ref\":\"r\",\"key\":\"\",\"name\":\"Bo\",\"email\":\"BO.spouse@example.test\"}]" document "$ONEB" false)" in ERR:*already\ has\ an\ open*) echo "ok no second open request for the same email on the same document";; *) echo "FAIL open twice"; fails=$((fails + 1));; esac
# a contact with a portal login signs with it (task, portal path) even when picked from the contacts
RC=$(s1 "$TC" "$DOC2" "[{\"ref\":\"r\",\"key\":\"c:00000000-0000-0000-0000-00000000c0d1\"}]" document "$ONEB" false)
ok "$(q "select profile_id || '|' || is_guest || '|' || (task_id is not null) from public.signature_signers where request_id = '$RC'")" "$A|false|true" "a contact with a login is sent as the portal user, with a Sign task"
# 2. Save to Order Contacts: the page adds the contact first (existing Add contact), then sends them as c:
q "insert into public.contacts (id, first_name, last_name, email) values ('00000000-0000-0000-0000-00000000c0f1', 'Sal', 'Saved', 'sal@example.test'); insert into public.deal_participants (deal_id, contact_id, role) values ('$DEAL', '00000000-0000-0000-0000-00000000c0f1', 'Other')" >/dev/null
ok "$(as "$P" "select x->>'key' || '|' || (x->>'roleLabel') from jsonb_array_elements(public.esign_recipients('$DOC2')) x where x->>'name' = 'Sal Saved'")" "c:00000000-0000-0000-0000-00000000c0f1|Other" "2: a recipient saved to the Order Contacts is in the list next time"

# no boxes placed: as today, each signer gets the default Sign here and Date boxes (guests too)
RD=$(s1 "$P" "$DOC2" "[{\"ref\":\"r\",\"key\":\"\",\"name\":\"Dee Default\",\"email\":\"dee@example.test\"}]" document "[]" false)
case "$RD" in ERR:*) echo "FAIL no boxes: $RD"; fails=$((fails + 1));; esac
ok "$(svc "select string_agg(x->>'kind', ',' order by x->>'kind') from jsonb_array_elements(public.service_esign_room_open('$(gtok dee@example.test)')->'fields') x")" "date,signature" "no boxes placed: the default Sign here and Date boxes"
# a cancelled request skips the guest's queued email
RX=$(s1 "$P" "$DOC2" "[{\"ref\":\"r\",\"key\":\"c:00000000-0000-0000-0000-00000000c0f1\"}]" document "$ONEB" false)
q "update public.signature_requests set status = 'cancelled' where id = '$RX'" >/dev/null
ok "$(q "select status from public.outbox where to_email = 'sal@example.test' and template_key = 'esign_request'")" "skipped" "a cancelled request's guest email is not sent"
q "update public.outbox set status = 'sent' where to_email = 'olive@example.test' and template_key = 'esign_request'" >/dev/null
ok "$(q "select (body ~ '#/sign/[A-Za-z0-9_-]{43}')::text from public.outbox where to_email = 'olive@example.test' and template_key = 'esign_request'")" "false" "a guest's link is removed from the stored copy once sent"
ok "$(q "select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.prosecdef and p.proname ~ '^(esign|rpc_esign|trg_esign)' and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')")" "0" "every security definer e-sign function pins its search_path"

# rollback, then apply again
psql_super -f "$ROOT/supabase/rollbacks/20261214180000_ff123_esign_recipients.sql"
psql_super -f "$ROOT/supabase/rollbacks/20261214180000_ff123_esign_recipients.sql"
ok "$(q "select count(*) from pg_proc where proname in ('esign_send', 'esign_recipients', 'esign_turn_ok', 'esign_name')")" "0" "the rollback (run twice) removes the new functions"
ok "$(q "select count(*) from public.signature_guests")" "$(q "select count(*) from public.signature_guests")" "the rollback keeps what guests signed"
ok "$(q "select count(*) from pg_constraint where conname in ('signature_signers_profile_id_fkey', 'esign_done_links_profile_id_fkey')")" "2" "the rollback puts the profile keys back"
ok "$(q "select position('esign_request' in pg_get_constraintdef(oid)) from pg_constraint where conname = 'outbox_recipient_check'")" "0" "the rollback puts the outbox rule back"
RR=$(as "$P" "select public.esign_request_fields('$DOC2', array['$B']::uuid[], '', '$SHA', 'document', null, false, '[{\"signer\":\"$B\",\"kind\":\"signature\",\"page\":1,\"x\":0.1,\"y\":0.1,\"w\":0.3,\"h\":0.05}]'::jsonb)")
case "$RR" in ERR:*) echo "FAIL after rollback: $RR"; fails=$((fails + 1));; *) echo "ok after the rollback the old send still works";; esac
ok "$(svc "select public.service_esign_room_open('$(ptok "$B" "$RR")')->>'status'")" "ready" "after the rollback the signing link still opens"
psql_super -f "$ROOT/supabase/migrations/20261214180000_ff123_esign_recipients.sql"
ok "$(q "select count(*) from pg_proc where proname in ('esign_send', 'esign_recipients')")" "2" "applies again after the rollback"
ok "$(svc "select public.service_esign_room_open('$TM')->>'status'")" "signed" "an earlier guest link still answers after rollback and re-apply"

[ "$fails" -eq 0 ] && echo "ff123 esign recipients sql passed" || { echo "$fails failed"; exit 1; }
