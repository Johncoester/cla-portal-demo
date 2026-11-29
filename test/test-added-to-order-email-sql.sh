#!/bin/sh
# GMAIL-ONLY-E (John, chat 9:32 AM ET Nov 29 2026; Connect checklist #2): someone with a portal login added to another order gets ONE
# "You've been added to order X" email through the outbox, from the adding staff member's Gmail; A/B/C follow the row's sender.
# Disposable local database only.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_added_order_$$
q() { sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
val() { sudo -u postgres psql -X -q -tA -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
cleanup() { sudo -u postgres psql -X -q -d postgres -c "drop database if exists $DB;" >/dev/null 2>&1 || true; }
trap cleanup EXIT
fail=0
ok() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3 (got '$1', want '$2')"; fail=1; fi; }
err() { out=$(sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "$1" 2>&1 || true)
  case "$out" in *"$2"*) echo "ok $3";; *) echo "FAIL $3: $out"; fail=1;; esac; }
PROC=00000000-0000-0000-0000-0000000000a1; TC=00000000-0000-0000-0000-0000000000a2; SALES=00000000-0000-0000-0000-0000000000a3
AG=00000000-0000-0000-0000-0000000000b1; BUY=00000000-0000-0000-0000-0000000000b2; INV=00000000-0000-0000-0000-0000000000b3; OFF=00000000-0000-0000-0000-0000000000b4
D1=00000000-0000-0000-0000-0000000000d1; D2=00000000-0000-0000-0000-0000000000d2; D3=00000000-0000-0000-0000-0000000000d3
sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB;" -c "create database $DB;"
q <<SQL
do \$\$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
end \$\$;
create schema private; create schema auth;
create function auth.uid() returns uuid language sql stable as \$\$ select nullif(current_setting('t.uid', true), '')::uuid \$\$;
create function private.is_admin() returns boolean language sql stable as \$\$ select true \$\$;
create function private.gmail_roles() returns text[] language sql immutable as \$\$ select array['Processor','Preprocessor','Sales Person','Sales Team','Transaction Coordinator','Admin','Super admin']::text[] \$\$;
create table public.profiles (id uuid primary key, email text, first_name text, last_name text, role text, status text default 'active', removed_at timestamptz);
create table public.contacts (id uuid primary key default gen_random_uuid(), profile_id uuid, email text default '', first_name text default '', last_name text default '');
create table public.deals (id uuid primary key, processor_id uuid, file_number text, status text not null default 'Open');
create table public.deal_participants (id uuid primary key default gen_random_uuid(), deal_id uuid not null, contact_id uuid not null, role text not null, tc_only boolean default false);
create table public.agent_invites (id uuid primary key default gen_random_uuid(), contact_id uuid, email text not null, status text not null default 'pending', expires_at timestamptz not null default now() + interval '14 days');
create table public.mail_accounts (profile_id uuid primary key, email text, status text not null, connected_at timestamptz default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), profile_id uuid not null, kind text not null, deal_id uuid, title text not null,
  link text not null default '', created_at timestamptz not null default now(), read_at timestamptz);
create table public.outbox (id uuid primary key default gen_random_uuid(), status text not null default 'queued', status_reason text not null default '', kind text,
  deal_id uuid, to_profile_id uuid, to_email text not null, to_name text, cc_emails text[] not null default '{}', bcc_emails text[] not null default '{}', subject text not null default 's', body text,
  created_by uuid, sender_type text check (sender_type in ('hr','portal','processor','other')), template_key text, sender_profile_id uuid, from_email text, from_name text,
  send_blocked text not null default '', sent_at timestamptz, provider_message_id text, claimed_at timestamptz, next_attempt_at timestamptz,
  created_at timestamptz not null default now(), processed_at timestamptz default now());
create table private.outbox_send_settings (id boolean primary key default true, mode text not null default 'live',
  test_address_regex text not null default '^clatestportal\+[a-z0-9._-]+@gmail\.com$');
insert into private.outbox_send_settings default values;
-- the existing processor-sender fill-in (private.outbox_sender, simplified)
create function private.outbox_sender() returns trigger language plpgsql as \$f\$ begin
  if new.sender_type = 'processor' then new.sender_profile_id := (select processor_id from public.deals where id = new.deal_id); end if; return new; end \$f\$;
create trigger outbox_sender before insert on public.outbox for each row execute function private.outbox_sender();
insert into public.profiles values
  ('$PROC', 'clatestportal+proc@gmail.com', 'Pat', 'Processor', 'Processor', 'active', null),
  ('$TC', 'clatestportal+tc@gmail.com', 'Tia', 'Coord', 'Transaction Coordinator', 'active', null),
  ('$SALES', 'clatestportal+sales@gmail.com', 'Sam', 'Sales', 'Sales Person', 'active', null),
  ('$AG', 'clatestportal+agent@gmail.com', 'Ann', 'Agent', 'Outside user', 'active', null),
  ('$BUY', 'clatestportal+buyer@gmail.com', 'Bo', 'Buyer', 'Outside user', 'active', null),
  ('$INV', 'clatestportal+inv@gmail.com', 'Ivy', 'Invited', 'Outside user', 'active', null),
  ('$OFF', 'clatestportal+off@gmail.com', 'Oz', 'Gone', 'Outside user', 'inactive', null);
insert into public.deals values ('$D1', '$PROC', 'MD-26-90001'), ('$D2', '$PROC', 'MD-26-90002'), ('$D3', null, 'MD-26-90003');
insert into public.contacts (id, profile_id, email) values
  ('00000000-0000-0000-0000-0000000000c1', '$AG', 'clatestportal+agent@gmail.com'), ('00000000-0000-0000-0000-0000000000c2', '$BUY', 'clatestportal+buyer@gmail.com'),
  ('00000000-0000-0000-0000-0000000000c3', null, 'clatestportal+new@gmail.com'), ('00000000-0000-0000-0000-0000000000c4', '$INV', 'clatestportal+inv@gmail.com'),
  ('00000000-0000-0000-0000-0000000000c5', '$OFF', 'clatestportal+off@gmail.com'), ('00000000-0000-0000-0000-0000000000c6', '$SALES', 'clatestportal+sales@gmail.com'),
  ('00000000-0000-0000-0000-0000000000c7', '$TC', 'clatestportal+tc@gmail.com');
insert into public.agent_invites (contact_id, email) values ('00000000-0000-0000-0000-0000000000c4', 'clatestportal+inv@gmail.com');
SQL
q -f "$ROOT/supabase/migrations/20261131430000_mf090_gmail_not_connected_alert.sql" >/dev/null
q -f "$ROOT/supabase/migrations/20261131440000_mf091_gmail_retry_after_connect.sql" >/dev/null
q -f "$ROOT/supabase/migrations/20261131450000_mf092_gmail_status_admin.sql" >/dev/null
FN="select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.proname)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','private') and p.proname in ('trg_outbox_gmail_alert','gmail_send_problem','outbox_retry_after_connect','trg_outbox_failed_after_connect','admin_gmail_status','outbox_retry_unsafe')"
BEFORE=$(val "$FN")
q -f "$ROOT/supabase/migrations/20261131460000_mf094_added_to_order_email.sql" >/dev/null
err "\\i $ROOT/supabase/migrations/20261131460000_mf094_added_to_order_email.sql" "already exists" "a second run is refused"
add() { sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "set t.uid = '$1'; insert into public.deal_participants (deal_id, contact_id, role$5) values ('$2', '$3', '$4'$6);" >/dev/null; }
C=00000000-0000-0000-0000-0000000000c
add "$PROC" "$D1" ${C}1 'Buyer Agent' "" ""
ok "$(val "select count(*) from public.outbox where template_key = 'added_to_order' and to_profile_id = '$AG' and deal_id = '$D1'")" "1" "an existing agent added to an order gets one email queued"
ok "$(val "select subject from public.outbox where to_profile_id = '$AG'")" "You've been added to order MD-26-90001" "subject names the order"
ok "$(val "select (body like '%https://testportal.clatitle.com/#/deals/$D1%')::text from public.outbox where to_profile_id = '$AG'")" "true" "body has the file link"
ok "$(val "select sender_type || '/' || sender_profile_id || '/' || from_email || '/' || status from public.outbox where to_profile_id = '$AG'")" "other/$PROC/clatestportal+proc@gmail.com/queued" "sent from the adding staff member's Gmail, through the outbox queue"
add "$SALES" "$D2" ${C}1 'Listing Agent' "" ""
ok "$(val "select sender_profile_id from public.outbox where to_profile_id = '$AG' and deal_id = '$D2'")" "$SALES" "a different staff member adding: from that person (not the processor)"
q -c "delete from public.deal_participants where deal_id = '$D1' and contact_id = '${C}1';" >/dev/null
add "$PROC" "$D1" ${C}1 'Buyer Agent' "" ""
ok "$(val "select count(*) from public.outbox where to_profile_id = '$AG' and deal_id = '$D1'")" "1" "removed and added again: no second email"
add "$PROC" "$D1" ${C}2 'Client-Buyer' "" ""
add "$PROC" "$D1" ${C}2 'Other' "" ""
ok "$(val "select count(*) from public.outbox where to_profile_id = '$BUY'")" "1" "a second role on the same file: no second email"
add "$PROC" "$D1" ${C}3 'Client-Seller' "" ""
ok "$(val "select count(*) from public.outbox where to_email = 'clatestportal+new@gmail.com'")" "0" "a new person with no login (gets the portal invite): no email"
add "$PROC" "$D1" ${C}4 'Client-Seller' "" ""
ok "$(val "select count(*) from public.outbox where to_profile_id = '$INV'")" "0" "someone with a pending portal invite: no email"
add "$PROC" "$D1" ${C}5 'Other' "" ""
ok "$(val "select count(*) from public.outbox where to_profile_id = '$OFF'")" "0" "an inactive login: no email"
add "$PROC" "$D1" ${C}6 'Sales Person' "" ""
ok "$(val "select count(*) from public.outbox where to_profile_id = '$SALES'")" "0" "staff placed on a file: no email"
add "$PROC" "$D2" ${C}7 'Transaction Coordinator' "" ""
ok "$(val "select count(*) from public.outbox where to_profile_id = '$TC'")" "1" "a TC with a login added to another order: one email"
add "$PROC" "$D3" ${C}2 'Client-Buyer' ", tc_only" ", true"
ok "$(val "select count(*) from public.outbox where to_profile_id = '$BUY' and deal_id = '$D3'")" "0" "a TC-only contact: no email"
add "$AG" "$D2" ${C}2 'Client-Buyer' "" ""
ok "$(val "select sender_type || '/' || coalesce(sender_profile_id::text, '-') from public.outbox where to_profile_id = '$BUY' and deal_id = '$D2'")" "processor/$PROC" "added by a non-staff user: the file's processor sends it (existing rule)"
add "" "$D3" ${C}1 'Buyer Agent' "" ""
ok "$(val "select count(*) from public.outbox where to_profile_id = '$AG' and deal_id = '$D3'")" "0" "no signed-in user (system add): no email"
q -c "delete from public.deal_participants where deal_id = '$D3' and contact_id = '${C}1';" >/dev/null
add "$AG" "$D3" ${C}2 'Client-Seller' "" ""
q -c "set t.uid = '$TC'; insert into public.deal_participants (deal_id, contact_id, role) values ('$D3', '${C}7', 'Transaction Coordinator');" >/dev/null
ok "$(val "select count(*) from public.outbox where to_profile_id = '$TC' and deal_id = '$D3'")" "0" "adding yourself: no email"
# bulk job flag
q -c "set t.uid = '$PROC'; set cla.bulk_add = 'on'; insert into public.deal_participants (deal_id, contact_id, role) values ('$D3', '${C}7', 'Buyer Agent TC');" >/dev/null
ok "$(val "select count(*) from public.outbox where to_profile_id = '$TC' and deal_id = '$D3'")" "0" "a bulk job (cla.bulk_add = on): no email"
q -c "delete from public.deal_participants where deal_id = '$D3' and contact_id = '${C}7';" >/dev/null
# closed and cancelled files
q -c "insert into public.deals (id, processor_id, file_number, status) values ('00000000-0000-0000-0000-0000000000e1', '$PROC', 'MD-26-CLOSED', 'Closed'), ('00000000-0000-0000-0000-0000000000e2', '$PROC', 'MD-26-CANC', 'Cancelled');" >/dev/null
add "$PROC" "00000000-0000-0000-0000-0000000000e1" ${C}1 'Buyer Agent' "" ""
ok "$(val "select count(*) from public.outbox where deal_id = '00000000-0000-0000-0000-0000000000e1'")" "0" "a Closed file: no email"
add "$PROC" "00000000-0000-0000-0000-0000000000e2" ${C}1 'Buyer Agent' "" ""
ok "$(val "select count(*) from public.outbox where deal_id = '00000000-0000-0000-0000-0000000000e2'")" "0" "a Cancelled file: no email"
# cascade: linking a TC to an agent places the TC on every file the agent is on (agent_tc_place_on_link -> place_agent_tcs)
q <<SQL >/dev/null
create table public.agent_tc_links (agent_contact_id uuid, tc_contact_id uuid);
create function private.place_agent_tcs(p_agent uuid, p_tc uuid) returns void language plpgsql as \$f\$ begin
  insert into public.deal_participants (deal_id, contact_id, role)
  select distinct x.deal_id, p_tc, 'Buyer Agent TC' from public.deal_participants x where x.contact_id = p_agent
  on conflict do nothing; end \$f\$;
create function private.agent_tc_place_on_link() returns trigger language plpgsql as \$f\$ begin perform private.place_agent_tcs(new.agent_contact_id, new.tc_contact_id); return null; end \$f\$;
create trigger agent_tc_place_on_link after insert on public.agent_tc_links for each row execute function private.agent_tc_place_on_link();
SQL
q -c "set t.uid = '$PROC'; insert into public.agent_tc_links values ('${C}1', '${C}7');" >/dev/null
ok "$(val "select count(*) from public.deal_participants where contact_id = '${C}7' and role = 'Buyer Agent TC'")" "4" "the cascade placed the TC on each of the agent's files"
ok "$(val "select count(*) from public.outbox where to_profile_id = '$TC' and created_at >= now() - interval '1 second' and deal_id <> '$D2'")" "0" "the cascade (pg_trigger_depth > 1) sends no email"
# TEST guard at queue time: a real address is held with the reason; a test inbox is not
q -c "insert into public.profiles values ('00000000-0000-0000-0000-0000000000b9', 'real.agent@gmail.com', 'Rae', 'Real', 'Outside user', 'active', null); insert into public.contacts (id, profile_id) values ('${C}9', '00000000-0000-0000-0000-0000000000b9');" >/dev/null
add "$PROC" "$D2" ${C}9 'Listing Agent' "" ""
ok "$(val "select status || '|' || send_blocked from public.outbox where to_email = 'real.agent@gmail.com'")" "queued|Test portal: this \"added to order\" email was not sent because real.agent@gmail.com is not a test inbox (clatestportal+). On the test portal only test inboxes get these emails." "TEST: a real address is held at queue time with a plain reason"
ok "$(val "select count(*) from public.outbox where template_key = 'added_to_order' and to_email like 'clatestportal+%' and send_blocked <> ''")" "0" "TEST: test inboxes are not held"
q -c "update private.outbox_send_settings set test_address_regex = '.*';" >/dev/null
q -c "insert into public.profiles values ('00000000-0000-0000-0000-0000000000ba', 'staff.person@clatitle.com', 'Stu', 'Staffer', 'Transaction Coordinator', 'active', null); insert into public.contacts (id, profile_id) values ('${C}a', '00000000-0000-0000-0000-0000000000ba');" >/dev/null
add "$PROC" "$D2" ${C}a 'Transaction Coordinator' "" ""
ok "$(val "select (send_blocked like 'Test portal:%')::text from public.outbox where to_email = 'staff.person@clatitle.com'")" "true" "TEST: a widened test_address_regex can not let a real @clatitle.com address through"
q -c "update private.outbox_send_settings set test_address_regex = '^clatestportal\+[a-z0-9._-]+@gmail\.com\$', retry_safe_only = false;" >/dev/null
add "$PROC" "$D1" ${C}9 'Listing Agent' "" ""
ok "$(val "select send_blocked from public.outbox where to_email = 'real.agent@gmail.com' and deal_id = '$D1'")" "" "with retry_safe_only off (production), nothing is held"
q -c "update private.outbox_send_settings set retry_safe_only = true;" >/dev/null
# exception-safe: a broken outbox never blocks the add
q -c "create function public.t_boom() returns trigger language plpgsql as \$b\$ begin if new.template_key = 'added_to_order' and new.deal_id = '$D3' then raise exception 'boom'; end if; return new; end \$b\$; create trigger t_boom before insert on public.outbox for each row execute function public.t_boom();" >/dev/null
q -c "insert into public.deals values ('00000000-0000-0000-0000-0000000000d9', '$PROC', 'X');" >/dev/null
q -c "set t.uid = '$PROC'; delete from public.outbox where deal_id = '$D3' and to_profile_id = '$AG'; insert into public.deal_participants (deal_id, contact_id, role) values ('$D3', '${C}5', 'Other'), ('$D3', '${C}1', 'Listing Agent');" >/dev/null 2>&1 \
  && ok "$(val "select count(*) from public.deal_participants where deal_id = '$D3' and contact_id = '${C}1' and role = 'Listing Agent'")" "1" "an outbox error never stops the add" \
  || { echo "FAIL the add failed when the outbox insert failed"; fail=1; }
q -c "drop trigger t_boom on public.outbox;" >/dev/null
# A/B/C follow the row's sender: SALES sent the D2 email; the processor sent the other rows
NC="Not sent: Sam Sales's Gmail is not connected to the portal (Profile Setting > Gmail > Connect)."
q -c "update public.outbox set status = 'failed', status_reason = \$\$$NC\$\$ where to_profile_id = '$AG' and deal_id = '$D2';" >/dev/null
ok "$(val "select count(*) from public.notifications where kind = 'gmail_not_connected' and profile_id = '$SALES'")" "1" "A: the alert goes to the staff member who sent it"
ok "$(val "select count(*) from public.notifications where kind = 'gmail_not_connected' and profile_id = '$PROC'")" "0" "A: not to the file's processor"
ok "$(val "set t.uid = '$SALES'; select public.gmail_send_problem()->>'failed'")" "1" "A: the sender's banner counts it"
ok "$(val "set t.uid = '$PROC'; select public.gmail_send_problem()->>'failed'")" "0" "A: the processor's banner does not"
ok "$(val "select failed_7d from public.admin_gmail_status() where profile_id = '$SALES'")" "1" "C: Gmail Status counts it for the sender"
ok "$(val "select failed_7d from public.admin_gmail_status() where profile_id = '$PROC'")" "0" "C: and not for the processor"
q -c "insert into public.outbox (deal_id, to_email, subject, status, status_reason, sender_type) values ('$D2', 'clatestportal+x@gmail.com', 'PROCROW', 'failed', \$\$Not sent: Pat Processor's Gmail is not connected to the portal (Profile Setting > Gmail > Connect).\$\$, 'processor');" >/dev/null
ok "$(val "set t.uid = '$PROC'; select public.gmail_send_problem()->>'failed'")" "1" "A: an ordinary file email still counts for the processor"
ok "$(val "select private.outbox_retry_after_connect('$PROC')")" "1" "B: the processor's connect retries only the processor's row"
ok "$(val "select status from public.outbox where to_profile_id = '$AG' and deal_id = '$D2'")" "failed" "B: the sales person's email waits for their own connect"
ok "$(val "select private.outbox_retry_after_connect('$SALES')")" "1" "B: the sender's connect retries it"
ok "$(val "select status || '/' || (gmail_retry_at is not null)::text from public.outbox where to_profile_id = '$AG' and deal_id = '$D2'")" "queued/true" "B: queued again once, marked"
ok "$(val "select private.outbox_retry_after_connect('$SALES')")" "0" "B: never twice"
ok "$(val "select has_function_privilege('authenticated', 'private.trg_participant_added_email()', 'execute')::text || has_function_privilege('authenticated', 'private.outbox_sender_of(text, uuid, uuid)', 'execute')::text")" "falsefalse" "helpers are not callable by signed-in users"
# rollback restores A/B/C exactly and removes everything new; re-apply is clean
q -f "$ROOT/supabase/rollbacks/20261131460000_mf094_added_to_order_email.sql" >/dev/null
ok "$(val "$FN")" "$BEFORE" "rollback restores the A, B and C functions exactly"
ok "$(val "select count(*) from pg_trigger where tgname = 'participants_added_email'")$(val "select count(*) from pg_proc where proname in ('trg_participant_added_email','outbox_sender_of')")$(val "select count(*) from pg_class where relname in ('outbox_added_to_order_once','outbox_added_to_order_failed')")" "000" "rollback leaves no trigger, function or index"
q -f "$ROOT/supabase/migrations/20261131460000_mf094_added_to_order_email.sql" >/dev/null && echo "ok re-apply after rollback is clean"
exit $fail
