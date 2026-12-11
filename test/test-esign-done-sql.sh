#!/bin/sh
# ESIGN-DONE (John, Dec 10 2026: "the signing should act just like docusign"; part 3: the completed PDF, the Certificate of Completion and the
# "Completed" emails). Disposable database only: the same stand-in schema and migrations as test-esign-room-fields-sql.sh, then
# 20261211040000_esign_done.sql (twice). Checks: nothing before everyone signs, what the PDF gets, saving once, the new document, the emails
# from the portal mailbox with each person's own link, the completed-document link, the side list, who can reach what, and the rollback.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_esign_done_$$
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
fs() { printf '[%s]' "$1"; }
BOX_S="{\"signer\":\"$S\",\"kind\":\"signature\",\"page\":2,\"x\":0.1,\"y\":0.7,\"w\":0.3,\"h\":0.055}"
BOX_SD="{\"signer\":\"$S\",\"kind\":\"date\",\"page\":2,\"x\":0.6,\"y\":0.71,\"w\":0.18,\"h\":0.035}"
BOX_ST="{\"signer\":\"$S\",\"kind\":\"text\",\"page\":1,\"x\":0.1,\"y\":0.2,\"w\":0.28,\"h\":0.035,\"label\":\"Price\"}"
BOX_A="{\"signer\":\"$A\",\"kind\":\"signature\",\"page\":1,\"x\":0.5,\"y\":0.5,\"w\":0.3,\"h\":0.055}"
RQ=$(as "$P" "select public.esign_request_fields('$DOCS', array['$S', '$A']::uuid[], 'Please sign', '$SHA', 'document', null, false, '$(fs "$BOX_S,$BOX_SD,$BOX_ST,$BOX_A")'::jsonb)")
case "$RQ" in ERR:*) echo "FAIL request: $RQ"; exit 1;; esac
RQB=$(as "$P" "select public.esign_request_fields('$DOCB', array['$A']::uuid[], '', '$SHA', 'document', null, false, '[]'::jsonb)")
tok() { q "select substring(body from '#/sign/([A-Za-z0-9_-]{43})') from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.profile_id = '$1' and s.request_id = '$2'"; }
TS=$(tok "$S" "$RQ"); TA=$(tok "$A" "$RQ"); TAB=$(tok "$A" "$RQB")
SIG="data:image/png;base64,$(printf 'A%.0s' $(seq 1 300))"
fid() { q "select id from public.signature_fields where request_id = '$RQ' and profile_id = '$1' and kind = '$2'"; }
FS="{\"consent\":true,\"typedName\":\"Sam Seller\",\"method\":\"typed\",\"signatureImage\":\"$SIG\",\"values\":{\"$(fid "$S" signature)\":\"signature\",\"$(fid "$S" date)\":\"12/10/2026\",\"$(fid "$S" text)\":\"450,000\"}}"
FA="{\"consent\":true,\"typedName\":\"Lia Agent\",\"method\":\"drawn\",\"signatureImage\":\"$SIG\",\"values\":{\"$(fid "$A" signature)\":\"signature\"}}"

# nothing before everyone has signed
ok "$(svc "select public.service_esign_done_data('$TS') is null")" "t" "no completed data while the seller has not signed"
svc "select public.service_esign_room_finish('$TS', '$FS'::jsonb, '198.51.100.7', 'UA')" >/dev/null
ok "$(svc "select public.service_esign_done_data('$TS') is null")" "t" "no completed data while the agent has not signed"
case "$(svc "select public.service_esign_done_save('$TS', gen_random_uuid(), 'x', 10, '$SHA')")" in ERR:*not\ completed*) echo "ok saving before everyone signed is refused";; *) echo "FAIL saved early"; fails=$((fails + 1));; esac
ok "$(svc "select public.service_esign_room_open('$TS')->>'completePending'")" "false" "a signed link before the end: nothing pending"
svc "select public.service_esign_room_finish('$TA', '$FA'::jsonb, '203.0.113.5', 'UA2')" >/dev/null
ok "$(q "select status from public.signature_requests where id = '$RQ'")" "signed" "the request is signed by everyone"

# what the PDF gets
D=$(svc "select public.service_esign_done_data('$TA')")
ok "$(printf '%s' "$D" | python3 -c "import json,sys; d=json.load(sys.stdin); print(len(d['signers']), d['docPath'], d['consentTitle'], d['doneDocumentId'], d['fileNumber'])")" "2 deal/x/doc.pdf Consent to Electronic Records and Signatures None MD-26-1" "the PDF data: both signers, the original, the consent"
ok "$(printf '%s' "$D" | python3 -c "import json,sys; d=json.load(sys.stdin); s=[x for x in d['signers'] if x['name']=='Sam Seller'][0]; print(len(s['fields']), sorted(s['values'].values()), s['ip'], s['email'], s['role'], s['signedVia'], bool(s['signatureImage']), bool(s['consentAt']), bool(s['signedAt']), bool(s['sentAt']))")" "3 ['12/10/2026', '450,000', 'signature'] 198.51.100.7 clatestportal+seller@gmail.com Client-Seller email link True True True True" "each signer: boxes, values, IP, email, role, how, picture, consent and times"
ok "$(svc "select public.service_esign_room_open('$TS')->>'completePending'")" "true" "a signed link after the end: the completed copy is still to be made"

# saving: checked, once
DOC=11111111-1111-1111-1111-111111111111
case "$(svc "select public.service_esign_done_save('$TS', '$DOC', 'other/$DOC/completed.pdf', 10, '$SHA')")" in ERR:*could\ not\ be\ saved*) echo "ok a path outside the order is refused";; *) echo "FAIL bad path"; fails=$((fails + 1));; esac
case "$(svc "select public.service_esign_done_save('$TS', '$DOC', '$DEAL/$DOC/completed.pdf', 10, 'nothex')")" in ERR:*could\ not\ be\ saved*) echo "ok a bad fingerprint is refused";; *) echo "FAIL bad sha"; fails=$((fails + 1));; esac
R=$(svc "select public.service_esign_done_save('$TS', '$DOC', '$DEAL/$DOC/completed.pdf', 2048, '$SHA')")
ok "$(printf '%s' "$R" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['created'], d['name'], d['emails'])")" "True ALTA Seller - Completed.pdf 3" "saved once: the new name, 3 emails"
ok "$(q "select name || '|' || doc_type || '|' || visibility || '|' || size_bytes || '|' || uploaded_by from public.documents where id = '$DOC'")" "ALTA Seller - Completed.pdf|Completed|all|2048|$P" "the completed PDF is a new document on the order, type Completed, the original's visibility"
ok "$(q "select signed_document_id from public.signature_requests where id = '$RQ'")" "$DOC" "the request points at its completed copy"
R2=$(svc "select public.service_esign_done_save('$TA', gen_random_uuid(), '$DEAL/22222222-2222-2222-2222-222222222222/completed.pdf', 99, '$SHA')")
ok "$(printf '%s' "$R2" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['created'], d['documentId'])")" "False $DOC" "a second save returns the first one"
ok "$(q "select count(*) from public.documents where name like '%Completed%'")" "1" "only one completed document"

# the emails
ok "$(q "select count(*) from public.outbox where template_key = 'esign_completed'")" "3" "Completed emails: the two signers and the sender"
ok "$(q "select string_agg(distinct coalesce(from_email, '-') || '/' || sender_profile_id, ',') from public.outbox where template_key = 'esign_completed'")" "testportal@clatitle.com/$BOXER" "sent from the portal mailbox"
ok "$(q "select distinct subject from public.outbox where template_key = 'esign_completed'")" "Completed: ALTA Seller.pdf for MD-26-1" "subject Completed: <document> for <file#>"
ok "$(q "select count(*) from public.outbox where template_key = 'esign_completed' and body ~ '#/signed/[A-Za-z0-9_-]{43}' and body not like '%data:image%' and body not ilike '%wire instructions:%'")" "3" "each email has a link, never the document"
ok "$(q "select count(distinct substring(body from '#/signed/([A-Za-z0-9_-]{43})')) from public.outbox where template_key = 'esign_completed'")" "3" "each person has their own link"
ok "$(q "select count(*) from private.esign_done_links")" "3" "only the links' fingerprints are kept"
ok "$(q "select count(*) from private.esign_done_links l join public.outbox o on o.template_key = 'esign_completed' and o.body like '%' || l.token_hash || '%'")" "0" "the stored fingerprint is not the link"
ok "$(q "select private.outbox_sender_of('esign_completed', '$BOXER', '$DEAL')")" "$BOXER" "who sends a Completed email: the portal mailbox"
DS=$(q "select substring(body from '#/signed/([A-Za-z0-9_-]{43})') from public.outbox where template_key = 'esign_completed' and to_profile_id = '$S'")
DP=$(q "select substring(body from '#/signed/([A-Za-z0-9_-]{43})') from public.outbox where template_key = 'esign_completed' and to_profile_id = '$P'")

# the completed-document link: no sign-in, no code
ok "$(svc "select ((public.service_esign_done_open('$DS', '1.1.1.1', 'UA'))->>'status') || '|' || ((public.service_esign_done_open('$DS'))->>'path')")" "ready|$DEAL/$DOC/completed.pdf" "the seller's link opens the completed PDF"
ok "$(svc "select (public.service_esign_done_open('$DP'))->>'docName'")" "ALTA Seller - Completed.pdf" "the sender's link opens it too"
ok "$(q "select count(*) from public.signature_events where request_id = '$RQ' and event = 'completed_viewed'")" "2" "opening it is recorded (once per 10 minutes per person)"
ok "$(svc "select (public.service_esign_done_open('abcdefghijabcdefghijabcdefghijabcdefghijabc'))->>'status'")" "invalid" "a made-up link is not valid"
ok "$(svc "select (public.service_esign_done_open('$TS'))->>'status'")" "invalid" "a signing link is not a completed-document link"
q "update private.esign_done_links set expires_at = now() - interval '1 minute' where profile_id = '$P'" >/dev/null
ok "$(svc "select (public.service_esign_done_open('$DP'))->>'status'")" "expired" "after 30 days the link has expired"

# the signing page: Completed in the side list, the completed PDF from a signing link
ok "$(svc "select public.service_esign_room_open('$TS')->'completed'->>'name'")" "ALTA Seller - Completed.pdf" "a signed link shows the completed copy"
ok "$(svc "select public.service_esign_room_open('$TS')->>'completePending'")" "false" "nothing pending once saved"
ok "$(svc "select x->>'status' from jsonb_array_elements(public.service_esign_room_open('$TAB')->'myRequests') x where x->>'requestId' = '$RQ'")" "completed" "the agent's list on another request shows this one as Completed"
ok "$(svc "select public.service_esign_room_done_doc('$TAB', '$RQ')->>'path'")" "$DEAL/$DOC/completed.pdf" "from the list: the completed PDF of their own request on the same order"
case "$(svc "select public.service_esign_room_done_doc('$TS', '$RQB')")" in ERR:*not\ one\ of\ yours*) echo "ok not someone else's request";; *) echo "FAIL other request"; fails=$((fails + 1));; esac
case "$(svc "select public.service_esign_room_done_doc('$TAB', '$RQB')")" in ERR:*) echo "ok not a request still waiting";; *) echo "FAIL open request"; fails=$((fails + 1));; esac
case "$(svc "select public.service_esign_room_done_doc('abcdefghijabcdefghijabcdefghijabcdefghijabc', '$RQ')")" in ERR:*no\ longer\ works*) echo "ok not from a made-up link";; *) echo "FAIL junk link"; fails=$((fails + 1));; esac

# who can reach what
case "$(anon "select public.service_esign_done_open('$DS')")" in ERR:*denied*) echo "ok a signed-out visitor cannot call it directly";; *) echo "FAIL anon open"; fails=$((fails + 1));; esac
case "$(as "$S" "select public.service_esign_done_open('$DS')")" in ERR:*denied*) echo "ok a signed-in user cannot call it directly";; *) echo "FAIL authenticated open"; fails=$((fails + 1));; esac
case "$(as "$P" "select public.service_esign_done_save('$TS', gen_random_uuid(), 'x', 1, '$SHA')")" in ERR:*denied*) echo "ok staff cannot save a completed copy directly";; *) echo "FAIL staff save"; fails=$((fails + 1));; esac
case "$(as "$P" "select count(*) from private.esign_done_links")" in ERR:*denied*) echo "ok nobody signed in can read the links";; *) echo "FAIL links readable"; fails=$((fails + 1));; esac
case "$(as "$P" "select private.esign_done_emails('$RQ')")" in ERR:*denied*) echo "ok nobody signed in can queue the emails";; *) echo "FAIL emails"; fails=$((fails + 1));; esac

# a copy to someone else gets the portal link; the link is removed once sent
q "insert into public.outbox (to_profile_id, to_email, to_name, subject, body, deal_id, kind, template_key) select '$B', 'x@y.z', 'TC', subject, body, deal_id, kind, template_key from public.outbox where template_key = 'esign_completed' and to_profile_id = '$S'" >/dev/null
ok "$(q "select (body ~ '#/signed/[A-Za-z0-9_-]{43}')::text || '|' || (body like '%#/deals/$DEAL/documents%')::text from public.outbox where template_key = 'esign_completed' and to_profile_id = '$B'")" "false|true" "a copy to someone else gets the portal Documents link instead"
q "update public.outbox set status = 'sent' where template_key = 'esign_completed' and to_profile_id = '$S'" >/dev/null
ok "$(q "select (body ~ '#/signed/[A-Za-z0-9_-]{43}')::text from public.outbox where template_key = 'esign_completed' and to_profile_id = '$S'")" "false" "the link is removed from the stored copy once sent"

# rollback, then apply again
psql_super -f "$ROOT/supabase/rollbacks/20261211040000_esign_done.sql"
ok "$(q "select count(*) from pg_proc where proname like '%esign_done%'")" "0" "the rollback removes the completed-document functions"
ok "$(q "select count(*) from pg_class where relname = 'esign_done_links'")" "0" "the rollback removes the links"
ok "$(q "select private.outbox_sender_of('esign_completed', '$BOXER', '$DEAL')")" "$P" "the rollback puts the sender rule back"
ok "$(svc "select x->>'status' from jsonb_array_elements(public.service_esign_room_open('$TAB')->'myRequests') x where x->>'requestId' = '$RQ'")" "signed" "after the rollback the list says Signed again"
psql_super -f "$ROOT/supabase/migrations/20261211040000_esign_done.sql"
ok "$(q "select count(*) from pg_proc where proname = 'service_esign_done_open'")" "1" "applies again after the rollback"

[ "$fails" -eq 0 ] && echo "esign done sql passed" || { echo "$fails failed"; exit 1; }
