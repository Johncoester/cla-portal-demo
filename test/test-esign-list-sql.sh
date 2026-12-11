#!/bin/sh
# ESIGN-LIST (John Coester, test video Dec 10 2026 7:04 PM ET: a side panel of this signer's other documents on the file). Disposable database
# only: the same stand-in schema as test-esign-room-sql.sh, then 20261210220000_esign_room.sql, 20261211010000_esign_back.sql and
# 20261211020000_esign_list.sql. Checks the list shows only the link holder's own requests on that one order, "open the next one" is
# server-checked (same signer, same order, still open), the emailed links keep working, signing through it, and the rollback. Never touches TEST.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_esign_list_$$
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
DEAL2=00000000-0000-0000-0000-000000000d02; DOC5=00000000-0000-0000-0000-0000000d0c05; DOC6=00000000-0000-0000-0000-0000000d0c06; DOCX=00000000-0000-0000-0000-0000000d0c99
q "insert into public.deals values ('$DEAL2', 'MD-26-2', '2 Oak St', 'Bethesda', 'MD', '20814', 1, '$P'); insert into public.deal_participants (deal_id, contact_id, role) values ('$DEAL2', '00000000-0000-0000-0000-00000000c0c1', 'Client-Seller'); insert into public.documents (id, deal_id, name) values ('$DOCX', '$DEAL2', 'Other order.pdf')" >/dev/null
tok_of() { q "select substring(body from '#/sign/([A-Za-z0-9_-]{43})') from public.outbox o join public.signature_signers s on s.task_id = o.task_id where s.profile_id = '$1' and s.request_id = '$2'"; }
mine() { svc "select string_agg((m->>'docName') || ':' || (m->>'status') || case when (m->>'current')::boolean then '*' else '' end, ',') from jsonb_array_elements(public.service_esign_room_open('$1')->'myRequests') m"; }

R1=$(as "$P" "select public.esign_request('$DOCS', array['$S', '$A']::uuid[], '', '$SHA', 'document')")
R2=$(as "$P" "select public.esign_request('$DOCP', array['$S']::uuid[], '', '$SHA', 'document')")
R3=$(as "$P" "select public.esign_request('$DOC5', array['$A']::uuid[], '', '$SHA', 'document')")
R4=$(as "$P" "select public.esign_request('$DOCX', array['$S']::uuid[], '', '$SHA', 'document')")
R5=$(as "$P" "select public.esign_request('$DOC6', array['$S']::uuid[], '', '$SHA', 'document')")
for r in "$R1" "$R2" "$R3" "$R4" "$R5"; do case "$r" in ERR:*|'') echo "FAIL request: $r"; exit 1;; esac; done
as "$P" "select public.cancel_signature_request('$R5')" >/dev/null
T1=$(tok_of "$S" "$R1"); T2=$(tok_of "$S" "$R2"); TA1=$(tok_of "$A" "$R1"); T4=$(tok_of "$S" "$R4")

ok "$(mine "$T1")" "ALTA Seller.pdf:needs*,Payoff authorization.pdf:needs" "the seller sees only their own documents on this order (not the agent's, not another order's, not a cancelled one)"
ok "$(mine "$TA1")" "ALTA Seller.pdf:needs*,Extra one.pdf:needs" "the listing agent sees theirs"
ok "$(mine "$T4")" "Other order.pdf:needs*" "the other order lists only its own"
ok "$(svc "select jsonb_array_length(public.service_esign_room_open('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')->'myRequests')")" "0" "a made-up link gets no list"
ok "$(svc "select public.service_esign_room_open('$T1')::text like '%Extra one%' or public.service_esign_room_open('$T1')::text like '%Other order%'")" "f" "nothing about other people's or other orders' documents in the answer"

# open the next one
case "$(anon "select public.service_esign_room_hop('$T1', '$R2')")" in ERR:*denied*) echo "ok signed-out visitors cannot call it directly";; *) echo "FAIL anon hop"; fails=$((fails + 1));; esac
case "$(as "$S" "select public.service_esign_room_hop('$T1', '$R2')")" in ERR:*denied*) echo "ok signed-in users cannot call it directly";; *) echo "FAIL authenticated hop"; fails=$((fails + 1));; esac
case "$(svc "select public.service_esign_room_hop('$T1', '$R3')")" in ERR:*not\ one\ of\ yours*) echo "ok another signer's document is refused";; *) echo "FAIL hop to another signer's doc"; fails=$((fails + 1));; esac
case "$(svc "select public.service_esign_room_hop('$T1', '$R4')")" in ERR:*not\ one\ of\ yours*) echo "ok a document on another order is refused";; *) echo "FAIL hop to another order"; fails=$((fails + 1));; esac
case "$(svc "select public.service_esign_room_hop('$T1', '$R5')")" in ERR:*cancelled*) echo "ok a cancelled request is refused";; *) echo "FAIL hop to cancelled"; fails=$((fails + 1));; esac
case "$(svc "select public.service_esign_room_hop('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', '$R2')")" in ERR:*no\ longer\ works*) echo "ok a made-up link cannot open anything";; *) echo "FAIL made-up hop"; fails=$((fails + 1));; esac
ok "$(svc "select public.service_esign_room_hop('$T1', '$R1')->>'token'")" "$T1" "picking the document already open keeps the same link"
H2=$(svc "select public.service_esign_room_hop('$T1', '$R2')->>'token'")
ok "$(printf '%s' "$H2" | wc -c | tr -d ' ')" "43" "the next document gets its own link"
ok "$([ "$H2" != "$T2" ] && echo diff)" "diff" "different from the emailed one"
ok "$(q "select count(*) from public.signature_evidence where hop_hash = '$H2'")" "0" "the raw link is not stored"
ok "$(svc "select (v->>'status') || '/' || (v->>'docName') || '/' || (v->>'access') from (select public.service_esign_room_open('$H2') v) x")" "ready/Payoff authorization.pdf/email" "it opens the payoff authorization for the seller"
ok "$(mine "$H2")" "ALTA Seller.pdf:needs,Payoff authorization.pdf:needs*" "and the list marks it as open now"
ok "$(svc "select public.service_esign_room_open('$T2')->>'status'")" "ready" "the emailed link for that document still works"
q "update public.documents set storage_path = 'deal/x/payoff.pdf' where id = '$DOCP'" >/dev/null 2>&1 || q "alter table public.documents add column storage_path text; update public.documents set storage_path = 'deal/x/payoff.pdf' where id = '$DOCP'" >/dev/null
ok "$(svc "select public.service_esign_room_doc('$H2')")" "deal/x/payoff.pdf" "its PDF comes through the new link"

# sign the first, then the list shows it signed and the next one opens from the used link
SIG="data:image/png;base64,$(printf 'A%.0s' $(seq 1 300))"
F="{\"consent\":true,\"typedName\":\"Sam Seller\",\"method\":\"typed\",\"style\":\"script\",\"signatureImage\":\"$SIG\",\"values\":{\"default-signature\":\"signature\",\"default-date\":\"12/10/2026\"}}"
svc "select public.service_esign_room_finish('$T1', '$F'::jsonb, '198.51.100.7', 'UA')" >/dev/null
ok "$(mine "$T1")" "ALTA Seller.pdf:signed*,Payoff authorization.pdf:needs" "after signing, the used link lists it as Signed"
H2B=$(svc "select public.service_esign_room_hop('$T1', '$R2')->>'token'")
ok "$(svc "select public.service_esign_room_open('$H2B')->>'status'")" "ready" "the next one opens from the signed link"
ok "$(svc "select public.service_esign_room_open('$H2')->>'status'")" "invalid" "the earlier next-document link is replaced"
case "$(svc "select public.service_esign_room_hop('$H2B', '$R1')")" in ERR:*already\ signed*) echo "ok a signed one cannot be opened to sign again";; *) echo "FAIL hop to signed"; fails=$((fails + 1));; esac
R=$(svc "select public.service_esign_room_finish('$H2B', '$F'::jsonb, '198.51.100.8', 'UA')")
ok "$(q "select s.status || '/' || e.signed_via from public.signature_signers s join public.signature_evidence e using (request_id, profile_id) where s.request_id = '$R2' and s.profile_id = '$S'")" "signed/email link" "signing through it records the email link"
ok "$(mine "$T1")" "ALTA Seller.pdf:signed*,Payoff authorization.pdf:signed" "both signed"
ok "$(svc "select public.service_esign_room_open('$T2')->>'status'")" "signed" "the payoff email link now says already signed"
q "update public.signature_evidence set access_expires_at = now() - interval '1 minute' where request_id = '$R1' and profile_id = '$S'" >/dev/null
ok "$(svc "select jsonb_array_length(public.service_esign_room_open('$T1')->'myRequests')")" "0" "an out-of-time link no longer lists anything"
case "$(svc "select public.service_esign_room_hop('$T1', '$R2')")" in ERR:*no\ longer\ works*) echo "ok an out-of-time link cannot open the next one";; *) echo "FAIL expired hop"; fails=$((fails + 1));; esac

# rollback, then apply again
psql_super -f "$ROOT/supabase/rollbacks/20261211020000_esign_list.sql"
ok "$(q "select count(*) from pg_proc where proname in ('esign_room_hop', 'service_esign_room_hop', 'esign_room_mine', 'esign_room_live')")" "0" "the rollback removes the list and next-document functions"
ok "$(q "select count(*) from information_schema.columns where table_name = 'signature_evidence' and column_name like 'hop_%'")" "0" "and the columns"
ok "$(svc "select (public.service_esign_room_open('$TA1')->>'status') || '/' || coalesce(public.service_esign_room_open('$TA1')->>'myRequests', 'none') || '/' || (public.service_esign_room_open('$TA1')->>'dealId')")" "ready/none/$DEAL" "links work as after ESIGN-BACK"
psql_super -f "$ROOT/supabase/migrations/20261211020000_esign_list.sql"
psql_super -f "$ROOT/supabase/migrations/20261211020000_esign_list.sql"
ok "$(mine "$TA1")" "ALTA Seller.pdf:needs*,Extra one.pdf:needs" "applied twice: the list works"

[ "$fails" -eq 0 ] && echo "esign list sql passed" || { echo "$fails failed"; exit 1; }
