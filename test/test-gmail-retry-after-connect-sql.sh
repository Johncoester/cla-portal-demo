#!/bin/sh
# GMAIL-ONLY-B (John, chat 9:32 AM ET Nov 29 2026): connecting Gmail puts that processor's Gmail-not-connected failures from the
# last 7 days back in the queue once each; on TEST only clatestportal+ test inboxes get a retried email; everything else (real staff @clatitle.com too) is held. Disposable local database only.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_gmail_retry_$$
q() { sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
val() { sudo -u postgres psql -X -q -tA -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
cleanup() { sudo -u postgres psql -X -q -d postgres -c "drop database if exists $DB;" >/dev/null 2>&1 || true; }
trap cleanup EXIT
fail=0
ok() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3 (got '$1', want '$2')"; fail=1; fi; }
err() { out=$(sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "$1" 2>&1 || true)
  case "$out" in *"$2"*) echo "ok $3";; *) echo "FAIL $3: $out"; fail=1;; esac; }
P1=00000000-0000-0000-0000-0000000000a1; P2=00000000-0000-0000-0000-0000000000a2
D1=00000000-0000-0000-0000-0000000000d1; D2=00000000-0000-0000-0000-0000000000d2

sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB;" -c "create database $DB;"
q <<SQL
do \$\$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
end \$\$;
create schema private; create schema auth;
create function auth.uid() returns uuid language sql stable as \$\$ select null::uuid \$\$;
create table public.profiles (id uuid primary key);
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
insert into public.profiles values ('$P1'), ('$P2');
insert into public.deals values ('$D1', '$P1'), ('$D2', '$P2');
SQL
q -f "$ROOT/supabase/migrations/20261131430000_mf090_gmail_not_connected_alert.sql" >/dev/null
q -f "$ROOT/supabase/migrations/20261131440000_mf091_gmail_retry_after_connect.sql" >/dev/null
err "\\i $ROOT/supabase/migrations/20261131440000_mf091_gmail_retry_after_connect.sql" "already exists" "a second run is refused"
NC="Not sent: Pat Processor's Gmail is not connected to the portal (Profile Setting > Gmail > Connect)."
RC="Not sent: Pat's Gmail needs to be connected again (Profile Setting > Gmail). Google access was revoked or expired."
q <<SQL
insert into public.outbox (deal_id, to_email, subject, status_reason) values
  ('$D1', 'clatestportal+buyer@gmail.com', 'TESTADDR', \$\$$NC\$\$),
  ('$D1', 'clatestportal+seller@gmail.com', 'TESTADDR2', \$\$$NC\$\$),
  ('$D1', 'clatestportal+agent@gmail.com', 'STAFFCC', \$\$$NC\$\$),
  ('$D1', 'matt@clatitle.com', 'TEAM', \$\$$RC\$\$),
  ('$D1', 'realbuyer@example.com', 'REAL', \$\$$NC\$\$),
  ('$D1', 'clatestportal+a@gmail.com', 'REALCC', \$\$$NC\$\$),
  ('$D1', 'clatestportal+old@gmail.com', 'OLD', \$\$$NC\$\$),
  ('$D1', 'clatestportal+other@gmail.com', 'OTHERREASON', 'The recipient email address is missing or not valid.'),
  ('$D1', 'clatestportal+sent@gmail.com', 'HASMSGID', \$\$$NC\$\$),
  ('$D2', 'clatestportal+p2@gmail.com', 'OTHERPROC', \$\$$NC\$\$);
update public.outbox set cc_emails = '{agent@realty.com}' where subject = 'REALCC';
update public.outbox set bcc_emails = '{francis@clatitle.com}' where subject = 'STAFFCC';
update public.outbox set created_at = now() - interval '8 days' where subject = 'OLD';
update public.outbox set provider_message_id = 'g-123' where subject = 'HASMSGID';
SQL
st() { val "select status || '|' || (gmail_retry_at is not null)::text || '|' || (send_blocked <> '')::text from public.outbox where subject = '$1'"; }
# connect P1
val "insert into public.mail_accounts values ('$P1', 'pat@clatitle.com', 'connected')" >/dev/null
ok "$(st TESTADDR)" "queued|true|false" "a test-address email is queued again"
ok "$(st TEAM)" "queued|true|true" "a retried email to a real @clatitle.com staff mailbox (reconnect reason) is held, never sent"
ok "$(val "select send_blocked from public.outbox where subject = 'TEAM'")" "Test portal: this email was not sent again after Gmail was connected because matt@clatitle.com is not a test inbox (clatestportal+). On the test portal only test inboxes get resent emails." "the staff hold says why in plain words"
ok "$(st REAL)" "queued|true|true" "a real-address email is held (send_blocked), so the claim marks it blocked and never sends it"
ok "$(val "select send_blocked from public.outbox where subject = 'REAL'")" "Test portal: this email was not sent again after Gmail was connected because realbuyer@example.com is not a test inbox (clatestportal+). On the test portal only test inboxes get resent emails." "the hold says why in plain words"
ok "$(st REALCC)" "queued|true|true" "a real cc address holds the whole email"
ok "$(st STAFFCC)" "queued|true|true" "a real staff @clatitle.com bcc holds the whole email"
ok "$(st TESTADDR2)" "queued|true|false" "a second test-inbox email is queued again"
ok "$(st OLD)" "failed|false|false" "older than 7 days: not retried"
ok "$(st OTHERREASON)" "failed|false|false" "a failure for another reason: not retried"
ok "$(st HASMSGID)" "failed|false|false" "a row Google already has a message id for: never retried"
ok "$(st OTHERPROC)" "failed|false|false" "another processor's emails are untouched"
ok "$(val "select status_reason from public.outbox where subject = 'TESTADDR'")" "Queued again after Gmail was connected." "the reason shows it was queued again"
# send once: it fails again, then a reconnect does not queue it a second time
val "update public.outbox set status = 'sending' where subject = 'TESTADDR'" >/dev/null
val "update public.outbox set status = 'failed', status_reason = \$\$$NC\$\$ where subject = 'TESTADDR'" >/dev/null
val "update public.mail_accounts set status = 'needs_reconnect' where profile_id = '$P1'" >/dev/null
val "update public.mail_accounts set status = 'connected', connected_at = now() where profile_id = '$P1'" >/dev/null
ok "$(st TESTADDR)" "failed|true|false" "an email already retried once is never queued again (send once)"
val "update public.outbox set status = 'sent', sent_at = now() where subject = 'TESTADDR2'" >/dev/null
val "update public.mail_accounts set status = 'connected' where profile_id = '$P1'" >/dev/null
ok "$(st TESTADDR2)" "sent|true|false" "a sent email stays sent after another connect"
# a failure from a send run that started before the connect is queued once
val "insert into public.outbox (deal_id, to_email, subject, status) values ('$D1', 'clatestportal+late@gmail.com', 'LATE', 'sending')" >/dev/null
val "update public.outbox set status = 'failed', status_reason = \$\$$NC\$\$ where subject = 'LATE'" >/dev/null
ok "$(st LATE)" "queued|true|false" "a not-connected failure just after the connect is queued once"
val "update public.outbox set status = 'failed', status_reason = \$\$$NC\$\$ where subject = 'LATE'" >/dev/null
ok "$(st LATE)" "failed|true|false" "and when it fails again it stays failed"
# the guard can be switched off only in the settings (production); then a real address is queued without a hold
val "update private.outbox_send_settings set retry_safe_only = false" >/dev/null
val "insert into public.mail_accounts values ('$P2', 'p2@clatitle.com', 'connected')" >/dev/null
ok "$(st OTHERPROC)" "queued|true|false" "connecting the second processor queues their own email"
val "update private.outbox_send_settings set retry_safe_only = true" >/dev/null
ok "$(val "select retry_safe_only::text from private.outbox_send_settings")" "true" "the guard is on by default"
val "update private.outbox_send_settings set test_address_regex = '.*'" >/dev/null
val "insert into public.outbox (deal_id, to_email, subject, status_reason) values ('$D2', 'janine@clatitle.com', 'WIDE', \$\$$NC\$\$)" >/dev/null
val "update public.mail_accounts set status = 'connected', connected_at = now() where profile_id = '$P2'" >/dev/null
ok "$(st WIDE)" "queued|true|true" "a wider Test mode pattern in the settings still never lets a retry reach a real staff mailbox"
val "update private.outbox_send_settings set test_address_regex = '^clatestportal\\+[a-z0-9._-]+@gmail\\.com\$'" >/dev/null
# exception-safe: a broken retry never rolls back a Gmail connect, nor stops an outbox row being marked failed
q <<SQL
create function public.boom() returns trigger language plpgsql as \$\$ begin if new.status = 'queued' then raise exception 'boom'; end if; return new; end \$\$;
create trigger boom before update on public.outbox for each row execute function public.boom();
insert into public.outbox (deal_id, to_email, subject, status_reason) values ('$D2', 'clatestportal+x@gmail.com', 'BOOM', \$\$$NC\$\$);
SQL
out=$(sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "update public.mail_accounts set status = 'connected', connected_at = now() where profile_id = '$P2'" 2>&1 || echo ERRORED)
case "$out" in *ERRORED*) echo "FAIL a retry error rolled back the Gmail connect: $out"; fail=1;; *) echo "ok a retry error only raises a warning on connect";; esac
ok "$(val "select (connected_at > now() - interval '1 minute')::text from public.mail_accounts where profile_id = '$P2'")" "true" "the Gmail connect is saved"
ok "$(st BOOM)" "failed|false|false" "and the email is left as it was (retried on a later connect)"
val "insert into public.outbox (deal_id, to_email, subject, status) values ('$D2', 'clatestportal+y@gmail.com', 'BOOM2', 'sending')" >/dev/null
out=$(sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "update public.outbox set status = 'failed', status_reason = \$\$$NC\$\$ where subject = 'BOOM2'" 2>&1 || echo ERRORED)
case "$out" in *ERRORED*) echo "FAIL a retry error failed the outbox update: $out"; fail=1;; *) echo "ok a retry error only raises a warning on a failed send";; esac
ok "$(st BOOM2)" "failed|false|false" "the outbox row is marked failed, not left sending"
q -c "drop trigger boom on public.outbox" >/dev/null
ok "$(val "select has_function_privilege('authenticated', 'private.outbox_retry_after_connect(uuid)', 'execute')::text || has_function_privilege('anon', 'private.trg_mail_account_connected_retry()', 'execute')::text")" "falsefalse" "nobody signed in can call the retry"
# rollback
q -f "$ROOT/supabase/rollbacks/20261131440000_mf091_gmail_retry_after_connect.sql" >/dev/null
ok "$(val "select count(*) from information_schema.columns where (table_name = 'outbox' and column_name = 'gmail_retry_at') or (table_name = 'outbox_send_settings' and column_name = 'retry_safe_only')")" "0" "the rollback removes the columns"
ok "$(val "select count(*) from pg_proc where proname in ('outbox_retry_after_connect', 'outbox_retry_unsafe', 'trg_mail_account_connected_retry', 'trg_outbox_failed_after_connect')")" "0" "and the functions"
ok "$(val "select count(*) from pg_trigger where tgname in ('mail_account_connected_retry', 'outbox_failed_after_connect')")" "0" "and the triggers"
ok "$(val "select count(*) from pg_proc where proname = 'gmail_send_problem'")" "1" "GMAIL-ONLY-A is left in place"
q -f "$ROOT/supabase/migrations/20261131440000_mf091_gmail_retry_after_connect.sql" >/dev/null && echo "ok it applies again after the rollback"
exit $fail
