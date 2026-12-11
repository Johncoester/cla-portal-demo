#!/bin/sh
# ESIGN-ROOM (John, Dec 10 2026: "the signing should act just like docusign"). Disposable database only: the same stand-in schema as
# test-esign-sql.sh, then 20261210220000_esign_room.sql. Checks the emailed access link, the service-role-only signing calls, the default
# boxes, finishing and declining by link, the signed-in short link, the TC copy and outbox clean-up, and the rollback. Never touches TEST.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_esign_room_$$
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
psql_super <<'SQL'
do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if; end $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant execute on function auth.jwt() to authenticated, service_role, anon;
grant usage on schema auth, public to service_role, anon;
create or replace function private.esign_mask_email(p_email text) returns text language sql immutable as $$ select p_email $$;
SQL
psql_super -c "select 1 from pg_proc where proname = 'esign_mask_email'" >/dev/null
psql_super -f "$ROOT/supabase/migrations/20261210220000_esign_room.sql"
P=00000000-0000-0000-0000-0000000000a1; B=00000000-0000-0000-0000-0000000000b1; S=00000000-0000-0000-0000-0000000000c1; A=00000000-0000-0000-0000-0000000000d1
DEAL=00000000-0000-0000-0000-000000000d00; DOCS=00000000-0000-0000-0000-0000000d0c01; DOCB=00000000-0000-0000-0000-0000000d0c02; DOCP=00000000-0000-0000-0000-0000000d0c04
SHA=$(printf 'a%.0s' $(seq 1 64))
# svc <sql>: one statement as the edge function (service role)
svc() { out=$(sudo -u postgres psql -X -q -t -A -d "$DB" -v ON_ERROR_STOP=1 -c "set role service_role; select set_config('request.jwt.claims', '{\"role\":\"service_role\"}', false);" -c "$1" 2>&1) && printf '%s' "$out" | tail -n 1 || printf 'ERR:%s' "$(printf '%s' "$out" | grep -o 'ERROR: .*' | head -n 1 | sed 's/^ERROR:  *//')"; }
anon() { out=$(sudo -u postgres psql -X -q -t -A -d "$DB" -v ON_ERROR_STOP=1 -c "set role anon;" -c "$1" 2>&1) && printf '%s' "$out" | tail -n 1 || printf 'ERR:%s' "$(printf '%s' "$out" | grep -o 'ERROR: .*' | head -n 1 | sed 's/^ERROR:  *//')"; }
q "insert into public.mail_accounts (profile_id, email) values ('00000000-0000-0000-0000-0000000000f1', 'testportal@clatitle.com')" >/dev/null

# a seller ALTA to the seller and the listing agent
RQ=$(as "$P" "select public.esign_request('$DOCS', array['$S', '$A']::uuid[], 'Please sign', '$SHA', 'document')")
case "$RQ" in ERR:*) echo "FAIL request: $RQ"; exit 1;; esac
ok "$(q "select count(*) from public.outbox where template_key = 'esign_request'")" "2" "one please-sign email per signer"
TOK=$(q "select substring(body from '#/sign/([A-Za-z0-9_-]{43})') from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.profile_id = '$S' and s.request_id = '$RQ'")
TOKA=$(q "select substring(body from '#/sign/([A-Za-z0-9_-]{43})') from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.profile_id = '$A' and s.request_id = '$RQ'")
ok "$(printf '%s' "$TOK" | wc -c | tr -d ' ')" "43" "the email carries a 43-character access link"
ok "$(q "select count(*) from public.outbox where template_key = 'esign_request' and body like '%https://testportal.clatitle.com/#/sign/%' and body not like '%/tasks/%' and body not like '%6-digit%'")" "2" "the link goes straight to the signing page (no task link, no code)"
ok "$([ "$TOK" != "$TOKA" ] && echo diff)" "diff" "each signer has their own link"
ok "$(q "select count(*) from public.signature_evidence where access_hash = encode(extensions.digest('$TOK', 'sha256'), 'hex') and access_expires_at > now() + interval '29 days'")" "1" "only the link's hash is stored, good for 30 days"
ok "$(q "select count(*) from public.signature_evidence where access_hash = '$TOK'")" "0" "the raw link is not stored"

# who can call what
case "$(anon "select public.service_esign_room_open('$TOK')")" in ERR:*denied*) echo "ok a signed-out visitor cannot call the signing functions directly";; *) echo "FAIL anon reached open"; fails=$((fails + 1));; esac
case "$(as "$S" "select public.service_esign_room_open('$TOK')")" in ERR:*denied*) echo "ok a signed-in user cannot call the edge-function-only functions";; *) echo "FAIL authenticated reached open"; fails=$((fails + 1));; esac
case "$(as "$S" "select count(*) from public.signature_fields")" in ERR:*denied*) echo "ok the placed fields table is closed to signed-in users";; *) echo "FAIL fields readable"; fails=$((fails + 1));; esac
case "$(as "$P" "select private.esign_room_open('$TOK', '', '')")" in ERR:*) echo "ok staff cannot open a signer's link through the private function";; *) echo "FAIL staff opened private"; fails=$((fails + 1));; esac

# open by link
V=$(svc "select public.service_esign_room_open('$TOK', '198.51.100.7', 'UA')")
ok "$(printf '%s' "$V" | grep -c '"status": "ready"')" "1" "the link opens the signing page"
ok "$(printf '%s' "$V" | grep -o '"access": "[a-z]*"')" '"access": "email"' "it says it came from the email"
ok "$(printf '%s' "$V" | grep -o '"name": "Sam Seller"' | head -1)" '"name": "Sam Seller"' "the signer's name is filled in"
ok "$(svc "select jsonb_array_length(public.service_esign_room_open('$TOK')->'fields')")" "2" "no boxes placed: a signature and a date box"
ok "$(svc "select string_agg((f->>'kind') || ':' || (f->>'page'), ',') from jsonb_array_elements(public.service_esign_room_open('$TOK')->'fields') f")" "signature:0,date:0" "both on the last page"
ok "$(svc "select (public.service_esign_room_open('$TOK')->'fields'->0->>'y') <> (public.service_esign_room_open('$TOKA')->'fields'->0->>'y')")" "t" "two signers get their own rows"
ok "$(q "select count(*) from public.signature_events where request_id = '$RQ' and event = 'link_opened' and ip = '198.51.100.7'")" "1" "opening is recorded once (with the address)"
ok "$(svc "select public.service_esign_room_open('bad')->>'status'")" "invalid" "a broken link says not valid"
ok "$(svc "select public.service_esign_room_open('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')->>'status'")" "invalid" "a made-up link says not valid"
ok "$(svc "select public.service_esign_room_doc('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA') is null")" "t" "a made-up link gets no document"
q "update public.documents set storage_path = 'deal/x/alta.pdf' where id = '$DOCS'" >/dev/null 2>&1 || q "alter table public.documents add column storage_path text; update public.documents set storage_path = 'deal/x/alta.pdf' where id = '$DOCS'" >/dev/null
ok "$(svc "select public.service_esign_room_doc('$TOK')")" "deal/x/alta.pdf" "a good link gets only its own document"
ok "$(svc "select public.service_esign_room_gate('k$(printf '0%.0s' $(seq 1 20))')")" "t" "the rate limit lets normal use through"
for i in $(seq 1 60); do svc "select public.service_esign_room_gate('flood-key-0123456789')" >/dev/null; done
ok "$(svc "select public.service_esign_room_gate('flood-key-0123456789')")" "f" "the 61st try in 15 minutes is refused"

# finish checks
SIG="data:image/png;base64,$(printf 'A%.0s' $(seq 1 300))"
F="{\"consent\":true,\"typedName\":\"Sam Seller\",\"method\":\"typed\",\"style\":\"script\",\"signatureImage\":\"$SIG\",\"values\":{\"default-signature\":\"signature\",\"default-date\":\"12/10/2026\"}}"
case "$(svc "select public.service_esign_room_finish('$TOK', '$(printf '%s' "$F" | sed 's/"consent":true/"consent":false/')'::jsonb)")" in ERR:*agree*) echo "ok no consent, no signature";; *) echo "FAIL signed without consent"; fails=$((fails + 1));; esac
case "$(svc "select public.service_esign_room_finish('$TOK', '$(printf '%s' "$F" | sed 's/,"default-date":"12\/10\/2026"//')'::jsonb)")" in ERR:*required*) echo "ok an empty required box stops Finish";; *) echo "FAIL finished with an empty box"; fails=$((fails + 1));; esac
case "$(svc "select public.service_esign_room_finish('$TOK', '$(printf '%s' "$F" | sed 's/data:image\/png/data:text\/html/')'::jsonb)")" in ERR:*signature\ did\ not*) echo "ok a bad signature picture is refused";; *) echo "FAIL bad picture"; fails=$((fails + 1));; esac
ok "$(q "select status from public.signature_signers where request_id = '$RQ' and profile_id = '$S'")" "requested" "nothing was signed by the refused tries"
R=$(svc "select public.service_esign_room_finish('$TOK', '$F'::jsonb, '198.51.100.7', 'UA')")
ok "$(printf '%s' "$R" | grep -o '"allSigned": [a-z]*')" '"allSigned": false' "the seller signs; the agent still has to"
ok "$(q "select s.status || '/' || s.typed_name || '/' || e.signed_via || '/' || (e.consent_at is not null) || '/' || (e.field_values->>'default-date') || '/' || e.signer_ip from public.signature_signers s join public.signature_evidence e using (request_id, profile_id) where s.request_id = '$RQ' and s.profile_id = '$S'")" "signed/Sam Seller/email link/true/12/10/2026/198.51.100.7" "the signing record keeps name, how they got in, consent, box values and address"
ok "$(q "select count(*) from public.agreement_acks where profile_id = '$S' and agreement_code = 'e_consent'")" "1" "consent on the signing page is stored as the e-sign agreement"
ok "$(q "select t.status from public.tasks t join public.signature_signers s on s.task_id = t.id where s.request_id = '$RQ' and s.profile_id = '$S'")" "done" "the seller's Sign task is done"
ok "$(q "select count(*) from public.notifications where profile_id = '$P' and title like 'Sam Seller signed%'")" "1" "the processor is told"
ok "$(q "select count(*) from public.signature_events where request_id = '$RQ' and event = 'signed' and profile_id = '$S'")" "1" "the signing record names the signer"
ok "$(svc "select public.service_esign_room_open('$TOK')->>'status'")" "signed" "the used link now says already signed"
case "$(svc "select public.service_esign_room_finish('$TOK', '$F'::jsonb)")" in ERR:*already\ signed*) echo "ok the link cannot sign twice";; *) echo "FAIL signed twice"; fails=$((fails + 1));; esac
ok "$(svc "select public.service_esign_room_doc('$TOK') is null")" "t" "a used link gets no document"

# signed-in short link: only the signer, for their own Sign task
TASKA=$(q "select task_id from public.signature_signers where request_id = '$RQ' and profile_id = '$A'")
case "$(as "$P" "select public.esign_room_token('$TASKA')")" in ERR:*Only\ the\ person*) echo "ok staff cannot get a signer's link";; *) echo "FAIL staff got a link"; fails=$((fails + 1));; esac
case "$(as "$B" "select public.esign_room_token('$TASKA')")" in ERR:*Only\ the\ person*) echo "ok another client cannot get it";; *) echo "FAIL other client"; fails=$((fails + 1));; esac
case "$(anon "select public.esign_room_token('$TASKA')")" in ERR:*denied*) echo "ok signed-out visitors cannot ask for one";; *) echo "FAIL anon token"; fails=$((fails + 1));; esac
PT=$(as "$A" "select public.esign_room_token('$TASKA')->>'token'")
ok "$(printf '%s' "$PT" | wc -c | tr -d ' ')" "43" "the signer gets a short link from their Sign task"
ok "$(svc "select public.service_esign_room_open('$PT')->>'access'")" "portal" "it opens the same page (from the portal)"
ok "$(svc "select public.service_esign_room_open('$TOKA')->>'status'")" "ready" "the emailed link still works too"
q "update public.signature_evidence set portal_expires_at = now() - interval '1 minute' where profile_id = '$A' and request_id = '$RQ'" >/dev/null
ok "$(svc "select public.service_esign_room_open('$PT')->>'status'")" "expired" "the short link expires"

# cancel: every link stops
q "select set_config('request.jwt.claim.sub', '$P', false)" >/dev/null
as "$P" "select public.cancel_signature_request('$RQ')" >/dev/null
ok "$(svc "select public.service_esign_room_open('$TOKA')->>'status'")" "cancelled" "after a cancel the link says cancelled"
case "$(svc "select public.service_esign_room_finish('$TOKA', '$F'::jsonb)")" in ERR:*no\ longer\ works*) echo "ok a cancelled link cannot sign";; *) echo "FAIL cancelled signed"; fails=$((fails + 1));; esac

# decline by link
RQ2=$(as "$P" "select public.esign_request('$DOCP', array['$S']::uuid[], '', '$SHA', 'document')")
TOK2=$(q "select substring(body from '#/sign/([A-Za-z0-9_-]{43})') from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.request_id = '$RQ2'")
case "$(svc "select public.service_esign_room_decline('$TOK2', '  ')")" in ERR:*why*) echo "ok decline needs a reason";; *) echo "FAIL blank decline"; fails=$((fails + 1));; esac
svc "select public.service_esign_room_decline('$TOK2', 'The price is wrong', '198.51.100.8', 'UA')" >/dev/null
ok "$(q "select status from public.signature_requests where id = '$RQ2'")" "declined" "declining by link declines the request"
ok "$(q "select count(*) from public.notifications where profile_id = '$P' and title like 'Sam Seller declined to sign%price is wrong%'")" "1" "the processor is told why"
ok "$(svc "select public.service_esign_room_open('$TOK2')->>'status'")" "declined" "the link then says declined"

# outbox copies
O2=$(q "select id from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.request_id = '$RQ2'")
q "update public.outbox set status = 'sent' where id = '$O2'" >/dev/null
ok "$(q "select (body ~ '#/sign/[A-Za-z0-9_-]{43}') || '/' || (body like '%link removed%') from public.outbox where id = '$O2'")" "false/true" "after sending, the link is removed from the stored copy"
q "insert into public.outbox (to_profile_id, to_email, subject, body, task_id, deal_id, kind, template_key) select '$P', 'tc@x.test', 'copy', 'Review and sign here: https://testportal.clatitle.com/#/sign/$TOK2 You do not need your portal password. The link is just for you and works for 30 days or until you sign.', s.task_id, '$DEAL', 'esign_request', 'esign_request' from public.signature_signers s where s.request_id = '$RQ2'" >/dev/null 2>&1 || true
ok "$(q "select (body ~ '#/sign/') || '/' || (body like '%/tasks/%') from public.outbox where to_email = 'tc@x.test'")" "false/true" "a copy to anyone but the signer (a TC) gets the sign-in task link, never the access link"

# rollback, then apply again
psql_super -f "$ROOT/supabase/rollbacks/20261210220000_esign_room.sql"
ok "$(q "select count(*) from pg_proc where proname like 'service_esign_room%' or proname like 'esign_room%'")" "0" "the rollback removes the signing-link functions"
ok "$(q "select to_regclass('public.signature_fields') is null")" "t" "the rollback removes the fields table"
ok "$(q "select count(*) from pg_trigger where tgname = 'signature_signers_request_email'")" "1" "the rollback puts the ESIGN-2 email back"
RQ3=$(as "$P" "select public.esign_request('$DOCB', array['$B']::uuid[], '', '$SHA', 'document')")
ok "$(q "select count(*) from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.request_id = '$RQ3' and o.body like '%/tasks/%'")" "1" "after the rollback the email links to the Sign task again"
psql_super -f "$ROOT/supabase/migrations/20261210220000_esign_room.sql"
psql_super -f "$ROOT/supabase/migrations/20261210220000_esign_room.sql"
ok "$(q "select count(*) from pg_trigger where tgname in ('signature_evidence_request_email', 'signature_signers_request_email')")" "1" "applied twice: one email trigger"

[ "$fails" -eq 0 ] && echo "esign room sql passed" || { echo "$fails failed"; exit 1; }
