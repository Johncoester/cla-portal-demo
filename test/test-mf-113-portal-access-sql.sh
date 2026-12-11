#!/bin/sh
# MF-113 (Matt Landsberg, Dec 9 2026): "Resend portal invite" on File > Contacts for people who already have a portal login.
# Disposable database only: a small stand-in schema, then supabase/migrations/20261211070000_mf113_portal_access_resend.sql, then checks
# as role authenticated (one person per connection), then the rollback. Does not connect to the hosted TEST project.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_mf113_$$
psql_super() { sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
cleanup() { sudo -u postgres psql -X -q -d postgres -c "drop database if exists $DB;" >/dev/null 2>&1 || true; }
trap cleanup EXIT
sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB;" -c "create database $DB;"
fails=0
ok() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3 (got [$1], expected [$2])"; fails=$((fails + 1)); fi; }
as() { out=$(sudo -u postgres psql -X -q -t -A -d "$DB" -v ON_ERROR_STOP=1 -c "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false);" -c "$2" 2>&1) && printf '%s' "$out" | tail -n 1 || printf 'ERR:%s' "$(printf '%s' "$out" | grep -o 'ERROR: .*' | head -n 1 | sed 's/^ERROR:  *//')"; }
q() { sudo -u postgres psql -X -q -t -A -d "$DB" -c "$1"; }

psql_super <<'SQL'
create schema if not exists auth; create schema if not exists private; create schema if not exists extensions;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
end $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public, private, extensions to authenticated;
grant execute on function auth.uid() to authenticated;
create table public.profiles (id uuid primary key, email text not null default '', first_name text not null, last_name text not null default '', role text not null, status text not null default 'active');
create table public.deals (id uuid primary key, file_number text, street text, city text, state text, zip text, status text not null default 'Open', processor_id uuid);
create table public.contacts (id uuid primary key default gen_random_uuid(), profile_id uuid, first_name text, last_name text, email text);
create table public.deal_participants (id uuid primary key default gen_random_uuid(), deal_id uuid, contact_id uuid, role text);
create table public.activity (id uuid primary key default gen_random_uuid(), deal_id uuid, action text, detail text);
create table public.outbox (id uuid primary key default gen_random_uuid(), to_profile_id uuid, to_email text, to_name text, subject text, body text, deal_id uuid, created_by uuid,
  kind text not null default '', template_key text not null default '', status text not null default 'queued', created_at timestamptz default now(),
  task_id uuid, sender_type text not null default 'other', sender_profile_id uuid, from_email text, from_name text, sender_fallback boolean not null default false,
  sender_fallback_reason text, status_reason text, processed_at timestamptz, send_blocked text not null default '');
create table public.mail_accounts (profile_id uuid not null, email text not null, status text not null default 'connected', connected_at timestamptz not null default now());
create table private.outbox_send_settings (id boolean primary key default true, retry_safe_only boolean not null default false, test_address_regex text not null default '^clatestportal\+');
insert into private.outbox_send_settings default values;
-- stand-ins for what TEST already has
create function private.effective_uid() returns uuid language sql stable as $$ select auth.uid() $$;
create function private.can_invite_agents() returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'active' and role in ('Processor', 'Preprocessor', 'Sales Person', 'Sales Team', 'Admin')) $$;
create function private.can_access_deal(p uuid) returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (select 1 from public.deals where id = p) and private.can_invite_agents() $$;
create function private.esign_portal_mailbox() returns uuid language sql stable security definer set search_path = pg_catalog, public as $$
  select a.profile_id from public.mail_accounts a where lower(a.email) = 'testportal@clatitle.com' and a.status = 'connected' limit 1 $$;
create function private.esign_mail_text(p_text text) returns text language sql immutable set search_path = pg_catalog as $$ select btrim(regexp_replace(coalesce(p_text, ''), '[[:cntrl:]]+', ' ', 'g')) $$;
create function private.outbox_sender_of(p_template text, p_sender uuid, p_deal uuid) returns uuid language sql stable security definer set search_path = pg_catalog, public as $$
  select case when p_template in ('added_to_order', 'esign_request', 'esign_completed') and p_sender is not null then p_sender
              else (select d.processor_id from public.deals d where d.id = p_deal) end $$;
create function private.log_activity(p_deal uuid, p_action text, p_kind text, p_id uuid, p_detail text) returns void language sql security definer set search_path = pg_catalog, public as $$
  insert into public.activity (deal_id, action, detail) values (p_deal, p_action, p_detail) $$;
grant execute on all functions in schema private to authenticated;
grant select on public.outbox to authenticated;
-- people (fake)
insert into public.profiles values
  ('00000000-0000-0000-0000-0000000000a1', 'proc@example.test', 'Pat', 'Processor', 'Processor', 'active'),
  ('00000000-0000-0000-0000-0000000000a2', 'testportal@clatitle.com', 'Portal', 'Mailbox', 'Admin', 'active'),
  ('00000000-0000-0000-0000-0000000000b1', 'agent.fake@example.test', 'Ann', 'Agent', 'Outside user', 'active'),
  ('00000000-0000-0000-0000-0000000000b2', 'buyer.fake@example.test', 'Ben', 'Buyer', 'Outside user', 'active'),
  ('00000000-0000-0000-0000-0000000000b3', 'gone.fake@example.test', 'Gus', 'Gone', 'Outside user', 'disabled'),
  ('00000000-0000-0000-0000-0000000000b4', 'clatestportal+matt@gmail.com', 'Tia', 'Tester', 'Outside user', 'active');
insert into public.deals values ('00000000-0000-0000-0000-0000000000d1', 'MD-26-90113', '1 Fake St', 'Rockville', 'MD', '20850', 'Open', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000d2', 'MD-26-90114', '2 Fake St', 'Rockville', 'MD', '20850', 'Closed', '00000000-0000-0000-0000-0000000000a1');
insert into public.contacts values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', 'Ann', 'Agent', 'agent.fake@example.test'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b2', 'Ben', 'Buyer', 'buyer.fake@example.test'),
  ('00000000-0000-0000-0000-0000000000c3', null, 'Nora', 'Nologin', 'nora.fake@example.test'),
  ('00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000b3', 'Gus', 'Gone', 'gone.fake@example.test'),
  ('00000000-0000-0000-0000-0000000000c5', '00000000-0000-0000-0000-0000000000a1', 'Pat', 'Processor', 'proc@example.test'),
  ('00000000-0000-0000-0000-0000000000c6', '00000000-0000-0000-0000-0000000000b4', 'Tia', 'Tester', 'clatestportal+matt@gmail.com');
insert into public.deal_participants (deal_id, contact_id, role) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Buyer Agent'),
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c2', 'Client-Buyer'),
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c3', 'Client-Seller'),
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c4', 'Client-Seller'),
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c5', 'Processor'),
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c6', 'Client-Buyer'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'Client-Buyer');
SQL
psql_super -f "$ROOT/supabase/migrations/20261211070000_mf113_portal_access_resend.sql"
P=00000000-0000-0000-0000-0000000000a1; D=00000000-0000-0000-0000-0000000000d1
call() { as "$1" "select public.resend_portal_access('$2', '$3'${4:+, '$4'})"; }
r=$(call "$P" "$D" 00000000-0000-0000-0000-0000000000c1)
ok "$(printf '%s' "$r" | grep -c '"to": "agent.fake@example.test"')" 1 'the processor sends the buyer agent (already has a login) a portal invite'
ok "$(q "select count(*) from public.outbox where template_key = 'portal_access' and to_profile_id = '00000000-0000-0000-0000-0000000000b1'")" 1 'one outbox row queued for that agent'
ok "$(q "select sender_type || '|' || coalesce(from_email, '') || '|' || sender_fallback from public.outbox where template_key = 'portal_access'")" 'processor||true' 'portal mailbox not connected: falls back to the processor and says so'
ok "$(q "select (body like '%https://testportal.clatitle.com/#/deals/$D%') and (body like '%Buyer''s agent%') and subject = 'Your CLA Title portal link for MD-26-90113' from public.outbox where template_key = 'portal_access'")" t 'subject names the file; body has the file link and the role'
ok "$(q "select body !~* '(password:|code:|wire instructions:|account number)' from public.outbox where template_key = 'portal_access'")" t 'no password, code or wire details in the email'
ok "$(call "$P" "$D" 00000000-0000-0000-0000-0000000000c1)" 'ERR:A portal invite was just sent to this person. Wait a minute before sending another.' 'a double click within a minute sends once'
q "insert into public.mail_accounts (profile_id, email) values ('00000000-0000-0000-0000-0000000000a2', 'testportal@clatitle.com')" >/dev/null
q "insert into public.outbox (to_profile_id, to_email, to_name, subject, body, deal_id, template_key, status) values ('00000000-0000-0000-0000-0000000000b2', 'buyer.fake@example.test', 'Ben', 'You''ve been added to order', 'x', '$D', 'added_to_order', 'blocked')" >/dev/null
r=$(call "$P" "$D" 00000000-0000-0000-0000-0000000000c2 Client-Buyer)
ok "$(q "select status || '|' || status_reason from public.outbox where template_key = 'added_to_order'")" 'skipped|Not sent: replaced by the portal invite from testportal@clatitle.com.' 'the unsent added-to-order email for the same person is replaced (one email, not two)'
ok "$(q "select sender_type || '|' || from_email || '|' || sender_profile_id from public.outbox where template_key = 'portal_access' and to_profile_id = '00000000-0000-0000-0000-0000000000b2'")" 'other|testportal@clatitle.com|00000000-0000-0000-0000-0000000000a2' 'with the portal mailbox connected it goes from testportal@clatitle.com'
ok "$(q "select private.outbox_sender_of('portal_access', '00000000-0000-0000-0000-0000000000a2', '$D')")" 00000000-0000-0000-0000-0000000000a2 'the sender rule names the portal mailbox for portal_access rows'
ok "$(call "$P" "$D" 00000000-0000-0000-0000-0000000000c3)" 'ERR:This person has no portal login yet. Use Invite to portal.' 'no login: points to Invite to portal'
ok "$(call "$P" "$D" 00000000-0000-0000-0000-0000000000c4)" 'ERR:This person has no portal login yet. Use Invite to portal.' 'a disabled login gets nothing'
ok "$(call "$P" "$D" 00000000-0000-0000-0000-0000000000c5)" "ERR:Only a buyer, seller, buyer agent or listing agent on this file, or an agent's transaction coordinator, can get a portal invite." 'staff on the file get nothing'
ok "$(call "$P" "$D" 00000000-0000-0000-0000-0000000000c1 Client-Seller)" "ERR:Only a buyer, seller, buyer agent or listing agent on this file, or an agent's transaction coordinator, can get a portal invite." 'a role the person does not hold on the file is refused'
ok "$(call "$P" 00000000-0000-0000-0000-0000000000d2 00000000-0000-0000-0000-0000000000c2)" 'ERR:This order is closed so no portal invite was sent.' 'closed file refused'
ok "$(call 00000000-0000-0000-0000-0000000000b1 "$D" 00000000-0000-0000-0000-0000000000c2)" 'ERR:Only CLA staff (Processor, Preprocessor, Sales Person, Sales Team, Admin) can send portal invites.' 'an agent cannot send portal invites'
ok "$(as 00000000-0000-0000-0000-0000000000a1 "set role anon; select public.resend_portal_access('$D', '00000000-0000-0000-0000-0000000000c2')" | grep -c 'permission denied')" 1 'anon cannot call it'
q "update private.outbox_send_settings set retry_safe_only = true" >/dev/null
q "delete from public.outbox" >/dev/null
call "$P" "$D" 00000000-0000-0000-0000-0000000000c1 >/dev/null
ok "$(q "select send_blocked from public.outbox where to_profile_id = '00000000-0000-0000-0000-0000000000b1'")" '' 'like e-sign and account invites, the retry-safe guard does not hold a portal invite'
call "$P" "$D" 00000000-0000-0000-0000-0000000000c6 >/dev/null
ok "$(q "select send_blocked from public.outbox where to_profile_id = '00000000-0000-0000-0000-0000000000b4'")" '' 'Test mode lets a clatestportal+ inbox through'
ok "$(q "select count(*) from public.activity where action = 'portal.access_resent'")" 4 'each invite is in the activity log'
ok "$(sudo -u postgres psql -X -q -d "$DB" -f "$ROOT/supabase/migrations/20261211070000_mf113_portal_access_resend.sql" 2>&1 | grep -c 'already applied')" 1 'a second run is refused'
psql_super -f "$ROOT/supabase/rollbacks/20261211070000_mf113_portal_access_resend.sql"
ok "$(q "select to_regprocedure('public.resend_portal_access(uuid,uuid,text)') is null and private.outbox_sender_of('portal_access', '00000000-0000-0000-0000-0000000000a2', '$D') = '00000000-0000-0000-0000-0000000000a1'")" t 'rollback removes the function and restores the sender rule'
if [ "$fails" -ne 0 ]; then echo "mf-113 sql: $fails failed"; exit 1; fi
echo 'mf-113 sql: all passed'
