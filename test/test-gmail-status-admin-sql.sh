#!/bin/sh
# GMAIL-ONLY-C (John, chat 9:32 AM ET Nov 29 2026): admin_gmail_status lists active Gmail-role staff for Admins only; N1 (CRM Bot,
# PR 481 review): a NULL cc/bcc element is held by the retry guard. Disposable local database only (no hosted TEST).
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_gmail_status_$$
q() { sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
val() { sudo -u postgres psql -X -q -tA -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
cleanup() { sudo -u postgres psql -X -q -d postgres -c "drop database if exists $DB;" >/dev/null 2>&1 || true; }
trap cleanup EXIT
fail=0
ok() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3 (got '$1', want '$2')"; fail=1; fi; }
err() { out=$(sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "$1" 2>&1 || true)
  case "$out" in *"$2"*) echo "ok $3";; *) echo "FAIL $3: $out"; fail=1;; esac; }
A=00000000-0000-0000-0000-0000000000aa; P1=00000000-0000-0000-0000-0000000000a1; P2=00000000-0000-0000-0000-0000000000a2
P3=00000000-0000-0000-0000-0000000000a3; C1=00000000-0000-0000-0000-0000000000c1; X1=00000000-0000-0000-0000-0000000000e1
D1=00000000-0000-0000-0000-0000000000d1

sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB;" -c "create database $DB;"
q <<SQL
do \$\$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
end \$\$;
create schema private; create schema auth;
create table auth.me (id uuid);
create function auth.uid() returns uuid language sql stable as \$\$ select id from auth.me limit 1 \$\$;
create table public.profiles (id uuid primary key, first_name text, last_name text, email text, role text, status text, is_admin boolean default false);
create function private.effective_uid() returns uuid language sql stable as \$\$ select auth.uid() \$\$;
create function private.is_admin() returns boolean language sql stable security definer set search_path = pg_catalog, public as
  \$\$ select coalesce((select is_admin from public.profiles where id = private.effective_uid() and status = 'active'), false) \$\$;
create function private.gmail_roles() returns text[] language sql immutable as
  \$\$ select array['Processor', 'Preprocessor', 'Sales Person', 'Sales Team', 'Transaction Coordinator', 'Admin', 'Super admin']::text[] \$\$;
create table public.deals (id uuid primary key, processor_id uuid);
create table public.mail_accounts (profile_id uuid primary key, email text, status text not null, connected_at timestamptz default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), profile_id uuid not null, kind text not null, deal_id uuid, title text not null,
  link text not null default '', created_at timestamptz not null default now(), read_at timestamptz);
create table public.outbox (id uuid primary key default gen_random_uuid(), status text not null default 'failed', status_reason text not null default '',
  deal_id uuid, to_email text not null, cc_emails text[] not null default '{}', bcc_emails text[] not null default '{}', subject text not null default 's',
  send_blocked text not null default '', sent_at timestamptz, provider_message_id text, claimed_at timestamptz, next_attempt_at timestamptz,
  created_at timestamptz not null default now(), processed_at timestamptz default now());
create table private.outbox_send_settings (id boolean primary key default true, mode text not null default 'live',
  test_address_regex text not null default '^clatestportal\+[a-z0-9._-]+@gmail\.com$');
insert into private.outbox_send_settings default values;
insert into public.profiles values
  ('$A', 'Ada', 'Admin', 'ada@clatitle.com', 'Admin', 'active', true),
  ('$P1', 'Pat', 'Processor', 'pat@clatitle.com', 'Processor', 'active', false),
  ('$P2', 'Sam', 'Sales', 'sam@clatitle.com', 'Sales Person', 'active', false),
  ('$P3', 'Old', 'Staff', 'old@clatitle.com', 'Processor', 'inactive', false),
  ('$C1', 'Cal', 'Client', 'clatestportal+cal@gmail.com', 'Outside', 'active', false),
  ('$X1', 'Tia', 'TC', 'tia@clatitle.com', 'Transaction Coordinator', 'active', false);
insert into public.deals values ('$D1', '$P1');
insert into public.mail_accounts values ('$P2', 'sam@clatitle.com', 'connected'), ('$X1', 'tia@clatitle.com', 'needs_reconnect');
SQL
q -f "$ROOT/supabase/migrations/20261131430000_mf090_gmail_not_connected_alert.sql" >/dev/null
q -f "$ROOT/supabase/migrations/20261131440000_mf091_gmail_retry_after_connect.sql" >/dev/null
# N1 before the fix: a NULL bcc element slips through
NC="Not sent: Pat Processor's Gmail is not connected to the portal (Profile Setting > Gmail > Connect)."
val "insert into public.outbox (deal_id, to_email, bcc_emails, subject, status_reason) values ('$D1', 'clatestportal+a@gmail.com', array[null]::text[], 'NULLBCC', \$\$$NC\$\$)" >/dev/null
ok "$(val "select coalesce(private.outbox_retry_unsafe(o), 'none') from public.outbox o where subject = 'NULLBCC'")" "none" "before the fix a NULL bcc element passes the guard (N1)"
q -f "$ROOT/supabase/migrations/20261131450000_mf092_gmail_status_admin.sql" >/dev/null
err "\\i $ROOT/supabase/migrations/20261131450000_mf092_gmail_status_admin.sql" "already exists" "a second run is refused"
ok "$(val "select private.outbox_retry_unsafe(o) from public.outbox o where subject = 'NULLBCC'")" "(blank address)" "after the fix a NULL bcc element is caught"
val "insert into public.mail_accounts values ('$P1', 'pat@clatitle.com', 'connected')" >/dev/null
ok "$(val "select status || '|' || (send_blocked <> '')::text from public.outbox where subject = 'NULLBCC'")" "queued|true" "so the retried email is held, not sent"
val "delete from public.mail_accounts where profile_id = '$P1'" >/dev/null
val "insert into public.outbox (deal_id, to_email, status_reason) select '$D1', 'clatestportal+b@gmail.com', \$\$$NC\$\$ from generate_series(1, 3)" >/dev/null
# admins only
err "select * from public.admin_gmail_status()" "Only Admins and Super admins" "nobody signed in is refused"
val "insert into auth.me values ('$P1')" >/dev/null
err "select * from public.admin_gmail_status()" "Only Admins and Super admins" "a processor is refused"
val "update auth.me set id = '$X1'" >/dev/null
err "select * from public.admin_gmail_status()" "Only Admins and Super admins" "a TC is refused"
val "update auth.me set id = '$C1'" >/dev/null
err "select * from public.admin_gmail_status()" "Only Admins and Super admins" "a client is refused"
val "update auth.me set id = '$A'" >/dev/null
ok "$(val "select string_agg(last_name || ':' || gmail || ':' || failed_7d, ',' order by last_name) from public.admin_gmail_status()")" "Admin:not_connected:0,Processor:not_connected:3,Sales:connected:0,TC:needs_reconnect:0" "an admin sees every active staff member with Connected / Not connected and the failed count"
ok "$(val "select count(*) from public.admin_gmail_status() where last_name in ('Staff', 'Client')")" "0" "inactive staff and clients are not listed"
ok "$(val "select string_agg(last_name, ',') from (select last_name from public.admin_gmail_status() limit 2) x")" "Admin,Processor" "not connected staff are listed first"
ok "$(val "select has_function_privilege('anon', 'public.admin_gmail_status()', 'execute')::text || has_function_privilege('authenticated', 'private.outbox_retry_unsafe(public.outbox)', 'execute')::text")" "falsefalse" "anon can not call it and the guard stays private"
# rollback
q -f "$ROOT/supabase/rollbacks/20261131450000_mf092_gmail_status_admin.sql" >/dev/null
ok "$(val "select count(*) from pg_proc where proname = 'admin_gmail_status'")" "0" "the rollback drops the admin function"
ok "$(val "select coalesce(private.outbox_retry_unsafe(o), 'none') from public.outbox o where subject = 'NULLBCC'")" "none" "and puts the PR 481 guard text back"
q -f "$ROOT/supabase/migrations/20261131450000_mf092_gmail_status_admin.sql" >/dev/null && echo "ok it applies again after the rollback"
exit $fail
