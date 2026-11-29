#!/bin/sh
# GMAIL-ONLY-A (John, chat 9:32 AM ET Nov 29 2026): a Gmail-not-connected failure gives one bell alert per burst, the banner
# RPC answers only for the signed-in processor, and connecting clears it. Disposable local database only (no hosted TEST).
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_gmail_alert_$$
q() { sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
val() { sudo -u postgres psql -X -q -tA -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
cleanup() { sudo -u postgres psql -X -q -d postgres -c "drop database if exists $DB;" >/dev/null 2>&1 || true; }
trap cleanup EXIT
fail=0
ok() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3 (got '$1', want '$2')"; fail=1; fi; }
err() { out=$(sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "$1" 2>&1 || true)
  case "$out" in *"$2"*) echo "ok $3";; *) echo "FAIL $3: $out"; fail=1;; esac; }

sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB;" -c "create database $DB;"
q <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
end $$;
create schema private; create schema auth;
create table auth.me (id uuid);
create function auth.uid() returns uuid language sql stable as $$ select id from auth.me limit 1 $$;
create table public.profiles (id uuid primary key);
create table public.deals (id uuid primary key, processor_id uuid);
create table public.mail_accounts (profile_id uuid primary key, email text, status text not null, connected_at timestamptz default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), profile_id uuid not null, kind text not null, deal_id uuid, title text not null,
  link text not null default '', created_at timestamptz not null default now(), read_at timestamptz);
create table public.outbox (id uuid primary key default gen_random_uuid(), status text not null default 'queued', status_reason text not null default '',
  deal_id uuid, to_email text not null default 'clatestportal+x@gmail.com', created_at timestamptz not null default now(), processed_at timestamptz);
insert into public.profiles values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000a2');
insert into public.deals values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000a2'), ('00000000-0000-0000-0000-0000000000d3', null);
insert into public.mail_accounts values ('00000000-0000-0000-0000-0000000000a2', 'b@clatitle.com', 'connected');
insert into public.outbox (deal_id) select '00000000-0000-0000-0000-0000000000d1' from generate_series(1, 5);
insert into public.outbox (deal_id) values ('00000000-0000-0000-0000-0000000000d2'), ('00000000-0000-0000-0000-0000000000d3');
SQL
q -f "$ROOT/supabase/migrations/20261131430000_mf090_gmail_not_connected_alert.sql" >/dev/null
err "\\i $ROOT/supabase/migrations/20261131430000_mf090_gmail_not_connected_alert.sql" "already exists" "a second run is refused"
NC="Not sent: Pat Processor's Gmail is not connected to the portal (Profile Setting > Gmail > Connect)."
val "update public.outbox set status = 'sending' where true" >/dev/null
val "update public.outbox set status = 'failed', processed_at = now(), status_reason = \$\$$NC\$\$ where deal_id = '00000000-0000-0000-0000-0000000000d1'" >/dev/null
ok "$(val "select count(*) from public.notifications where kind = 'gmail_not_connected' and profile_id = '00000000-0000-0000-0000-0000000000a1'")" "1" "5 failures in one burst give one bell alert"
ok "$(val "select title || '|' || link from public.notifications where kind = 'gmail_not_connected'")" "Your emails aren't sending. Connect your Gmail (Profile Setting > Gmail > Connect).|#/profile" "the alert has John's wording and opens Profile Setting"
val "update public.outbox set status = 'failed', status_reason = \$\$$NC\$\$ where deal_id <> '00000000-0000-0000-0000-0000000000d1'" >/dev/null
ok "$(val "select count(*) from public.notifications")" "1" "a connected processor and a file with no processor get no alert"
val "update public.outbox set status = 'failed', status_reason = 'The recipient email address is missing or not valid.' where false" >/dev/null
# another failure while the alert is unread: still one
val "insert into public.outbox (deal_id, status) values ('00000000-0000-0000-0000-0000000000d1', 'sending')" >/dev/null
val "update public.outbox set status = 'failed', status_reason = 'Not sent: Pat''s Gmail needs to be connected again (Profile Setting > Gmail). Google access was revoked or expired.' where status = 'sending'" >/dev/null
ok "$(val "select count(*) from public.notifications")" "1" "a reconnect failure while the alert is unread does not add a second"
# a failure for another reason never alerts
val "update public.notifications set read_at = now(), created_at = now() - interval '13 hours'" >/dev/null
val "insert into public.outbox (deal_id, status) values ('00000000-0000-0000-0000-0000000000d1', 'sending')" >/dev/null
val "update public.outbox set status = 'failed', status_reason = 'Test mode: x is not a clatestportal+ test address, so nothing was sent.' where status = 'sending'" >/dev/null
ok "$(val "select count(*) from public.notifications")" "1" "a failure for another reason gives no alert"
# a new burst after the alert was read and 12 hours passed: a new alert
val "insert into public.outbox (deal_id, status) values ('00000000-0000-0000-0000-0000000000d1', 'sending')" >/dev/null
val "update public.outbox set status = 'failed', status_reason = \$\$$NC\$\$ where status = 'sending'" >/dev/null
ok "$(val "select count(*) from public.notifications where read_at is null")" "1" "a later burst (old alert read, over 12 hours) gives one new alert"
# the banner
val "insert into auth.me values ('00000000-0000-0000-0000-0000000000a1')" >/dev/null
ok "$(val "select (public.gmail_send_problem()->>'notSending') || ':' || (public.gmail_send_problem()->>'failed')")" "true:7" "the processor's banner shows with 7 failed emails"
val "update public.outbox set created_at = now() - interval '8 days' where deal_id = '00000000-0000-0000-0000-0000000000d1' and status_reason like '%revoked%'" >/dev/null
ok "$(val "select public.gmail_send_problem()->>'failed'")" "6" "emails older than 7 days are not counted"
val "update auth.me set id = '00000000-0000-0000-0000-0000000000a2'" >/dev/null
ok "$(val "select public.gmail_send_problem()->>'notSending'")" "false" "a connected processor gets no banner"
# a Gmail marked connected over 15 minutes ago whose token is stale: the failure still alerts and shows the banner
val "update public.mail_accounts set connected_at = now() - interval '1 hour' where profile_id = '00000000-0000-0000-0000-0000000000a2'" >/dev/null
val "insert into public.outbox (deal_id, status) values ('00000000-0000-0000-0000-0000000000d2', 'sending')" >/dev/null
val "update public.outbox set status = 'failed', processed_at = now(), status_reason = \$\$$NC\$\$ where status = 'sending'" >/dev/null
ok "$(val "select count(*) from public.notifications where profile_id = '00000000-0000-0000-0000-0000000000a2'")" "1" "a stale token (connected over 15 minutes ago) still gets the alert"
ok "$(val "select (public.gmail_send_problem()->>'notSending') || ':' || (public.gmail_send_problem()->>'failed')")" "true:1" "and the banner counts only failures after that connect"
# a broken alert never breaks the send: the outbox row is still marked failed, and a Gmail connect still saves
val "alter table public.notifications add constraint no_gmail_alert check (kind <> 'gmail_not_connected') not valid" >/dev/null
val "delete from public.notifications where profile_id = '00000000-0000-0000-0000-0000000000a2'" >/dev/null
val "insert into public.outbox (deal_id, status) values ('00000000-0000-0000-0000-0000000000d2', 'sending')" >/dev/null
out=$(sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "update public.outbox set status = 'failed', processed_at = now(), status_reason = \$\$$NC\$\$ where status = 'sending'" 2>&1 || echo "ERRORED")
case "$out" in *ERRORED*) echo "FAIL a notification error failed the outbox update: $out"; fail=1;; *) echo "ok a notification insert error only raises a warning";; esac
ok "$(val "select count(*) from public.outbox where status = 'sending'")" "0" "the outbox row is marked failed, not left sending"
val "alter table public.notifications drop constraint no_gmail_alert" >/dev/null
q <<'SQL'
create function public.boom() returns trigger language plpgsql as $$ begin raise exception 'boom'; end $$;
create trigger boom before update on public.notifications for each row execute function public.boom();
insert into public.notifications (profile_id, kind, title) values ('00000000-0000-0000-0000-0000000000a2', 'gmail_not_connected', 't');
SQL
out=$(sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "update public.mail_accounts set status = 'connected', connected_at = now() where profile_id = '00000000-0000-0000-0000-0000000000a2'" 2>&1 || echo "ERRORED")
case "$out" in *ERRORED*) echo "FAIL a notification error rolled back the Gmail connect: $out"; fail=1;; *) echo "ok a notification update error only raises a warning";; esac
ok "$(val "select (connected_at > now() - interval '1 minute')::text from public.mail_accounts where profile_id = '00000000-0000-0000-0000-0000000000a2'")" "true" "the Gmail connect is saved"
q -c "drop trigger boom on public.notifications" >/dev/null
val "update auth.me set id = '00000000-0000-0000-0000-0000000000a1'" >/dev/null
# connecting clears the alert and the banner
val "insert into public.mail_accounts values ('00000000-0000-0000-0000-0000000000a1', 'a@clatitle.com', 'connected')" >/dev/null
ok "$(val "select count(*) from public.notifications where read_at is null and profile_id = '00000000-0000-0000-0000-0000000000a1'")" "0" "connecting Gmail marks the alert read"
ok "$(val "select public.gmail_send_problem()->>'notSending'")" "false" "and the banner goes away"
ok "$(val "select has_function_privilege('anon', 'public.gmail_send_problem()', 'execute')::text || has_function_privilege('authenticated', 'public.gmail_send_problem()', 'execute')::text || has_function_privilege('authenticated', 'private.trg_outbox_gmail_alert()', 'execute')::text")" "falsetruefalse" "only signed-in users can ask; the trigger functions are not callable"
exit $fail
