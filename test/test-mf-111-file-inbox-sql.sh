#!/bin/bash
# MF-111 (Matt, Dec 2 2026): a buyer, seller, buyer agent or listing agent can message CLA on a file with no Processor yet.
# Disposable local Postgres only. Does not connect to TEST or production and uses no real data.
# The thread, file and role helpers are the exact TEST bodies (test/sql/mf-111/test-helpers.sql); tables and rows are fake.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DATA="$(mktemp -d "${TMPDIR:-/tmp}/cla-file-inbox-XXXXXX")"
PORT=$(( 56000 + RANDOM % 4000 ))
cleanup() { "$BIN/pg_ctl" -D "$DATA/db" -m immediate -w stop >/dev/null 2>&1 || true; rm -rf "$DATA"; }
trap cleanup EXIT
"$BIN/initdb" -D "$DATA/db" --username=postgres --auth=trust --no-instructions >/dev/null
"$BIN/pg_ctl" -D "$DATA/db" -o "-p $PORT -k $DATA -c listen_addresses=''" -l "$DATA/server.log" -w start >/dev/null
export PGHOST="$DATA" PGPORT="$PORT" PGUSER=postgres PGDATABASE=postgres
q() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }
val() { psql -X -q -tA -v ON_ERROR_STOP=1 -c "$1"; }
fail=0
ok() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3 (got '$1', want '$2')"; fail=1; fi; }
# run SQL as a signed-in portal user (role authenticated); prints the last value, or ERR: and the message
as() { local uid="$1"; shift; local out; out=$(psql -X -q -tA -v ON_ERROR_STOP=1 -c "set app.uid = '$uid'; set role authenticated; $*" 2>&1) && printf '%s\n' "$out" | grep -v '^SET$' | tail -1 || printf 'ERR:%s\n' "$(printf '%s\n' "$out" | grep -m1 'ERROR' | sed 's/^ERROR:  //')"; }
asanon() { local out; out=$(psql -X -q -tA -v ON_ERROR_STOP=1 -c "set role anon; $*" 2>&1) && echo OK || printf 'ERR:%s\n' "$(printf '%s\n' "$out" | grep -m1 'ERROR' | sed 's/^ERROR:  //')"; }

PRO=10000000-0000-0000-0000-000000000001; PRO2=10000000-0000-0000-0000-000000000002; TC=10000000-0000-0000-0000-000000000003
ADM=10000000-0000-0000-0000-000000000004; SAL=10000000-0000-0000-0000-000000000005; PRE=10000000-0000-0000-0000-000000000006
BUY=20000000-0000-0000-0000-000000000001; SEL=20000000-0000-0000-0000-000000000002; BAG=20000000-0000-0000-0000-000000000003
LAG=20000000-0000-0000-0000-000000000004; OUT=20000000-0000-0000-0000-000000000005; DEMO=20000000-0000-0000-0000-000000000006
D1=40000000-0000-0000-0000-000000000001; D2=40000000-0000-0000-0000-000000000002; D3=40000000-0000-0000-0000-000000000003

q <<SQL
create schema private; create schema extensions; create schema auth;
create role authenticated nologin; create role anon nologin; create role service_role nologin;
grant usage on schema public, private, extensions, auth to authenticated, anon, service_role;
create function auth.uid() returns uuid language sql stable as \$\$ select nullif(current_setting('app.uid', true), '')::uuid \$\$;
create table public.profiles (id uuid primary key, email text, first_name text, last_name text, role text, status text not null default 'active', is_admin boolean not null default false, is_demo boolean not null default false);
create table public.contacts (id uuid primary key default gen_random_uuid(), profile_id uuid, first_name text, last_name text, email text);
create table public.deals (id uuid primary key, file_number text not null default '', processor_id uuid, preprocessor_user_id uuid, tc_user_id uuid, sales_person_id uuid, is_demo boolean not null default false);
create table public.deal_participants (id uuid primary key default gen_random_uuid(), deal_id uuid, contact_id uuid, role text);
create table public.deal_sales_people (deal_id uuid, sales_id uuid);
create table public.agent_tc_links (agent_contact_id uuid, tc_contact_id uuid);
create table public.threads (id uuid primary key default gen_random_uuid(), deal_id uuid not null references public.deals(id), subject text not null default 'New conversation', created_by uuid not null references public.profiles(id), created_at timestamptz not null default now(), staff_coordinated boolean not null default false, task_id uuid);
create table public.thread_participants (thread_id uuid not null references public.threads(id), profile_id uuid not null references public.profiles(id), last_read_at timestamptz, primary key (thread_id, profile_id));
create table public.messages (id uuid primary key default gen_random_uuid(), thread_id uuid not null references public.threads(id), author_id uuid not null, body text not null, body_html text not null default '', created_at timestamptz not null default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), profile_id uuid, kind text, deal_id uuid, title text, link text, read_at timestamptz);
create table public.activity_log (id uuid primary key default gen_random_uuid(), deal_id uuid, actor_id uuid, action text, entity text, entity_id uuid, detail text, created_at timestamptz default now());
create table private.view_as_sessions (actor_id uuid, target_id uuid, stopped_at timestamptz, expires_at timestamptz);
SQL
PGOPTIONS="-c check_function_bodies=off" q -f "$ROOT/test/sql/mf-111/test-helpers.sql"
q <<SQL
-- TEST's policies and grants on the three tables (read from pg_policies and the column grants on TEST)
alter table public.threads enable row level security; alter table public.thread_participants enable row level security; alter table public.messages enable row level security;
create policy threads_select on public.threads for select to authenticated using (private.thread_member(id));
create policy tp_select on public.thread_participants for select to authenticated using (private.thread_member(thread_id));
create policy tp_update on public.thread_participants for update to authenticated using (profile_id = private.effective_uid()) with check (profile_id = private.effective_uid());
create policy messages_select on public.messages for select to authenticated using (private.message_readable(id));
create policy messages_insert on public.messages for insert to authenticated with check ((author_id = private.effective_uid()) AND (NOT private.is_view_only()) AND (EXISTS (SELECT 1 FROM thread_participants tp WHERE ((tp.thread_id = messages.thread_id) AND (tp.profile_id = private.effective_uid())))) AND private.thread_member(thread_id) AND private.thread_postable(thread_id));
grant select (id, deal_id, subject, created_by, created_at, staff_coordinated, task_id) on public.threads to authenticated;
grant select, update on public.thread_participants to authenticated; grant select, insert on public.messages to authenticated;
grant select on public.profiles, public.contacts, public.deals, public.deal_participants to authenticated;
grant select on public.notifications to authenticated;
create trigger messages_notify after insert on public.messages for each row execute function private.trg_message();
create trigger messages_activity after insert on public.messages for each row execute function private.trg_message_log();
create trigger messages_wire before insert on public.messages for each row execute function private.trg_msg_wire();
create trigger deals_processor_activity after update of processor_id on public.deals for each row when (old.processor_id is distinct from new.processor_id) execute function private.trg_deal_processor();
grant execute on all functions in schema private to authenticated;
grant execute on all functions in schema public to authenticated;
insert into public.profiles (id, email, first_name, last_name, role, is_admin) values
 ('$PRO','p1@example.test','Pat','Processor','Processor',false), ('$PRO2','p2@example.test','Pia','Processor','Processor',false),
 ('$TC','tc@example.test','Tara','Coordinator','Transaction Coordinator',false), ('$ADM','adm@example.test','Adam','Admin','Admin',true),
 ('$SAL','sal@example.test','Sam','Sales','Sales Person',false), ('$PRE','pre@example.test','Pru','Pre','Preprocessor',false),
 ('$BUY','buy@example.test','Ben','Buyer','Outside user',false), ('$SEL','sel@example.test','Sue','Seller','Outside user',false),
 ('$BAG','bag@example.test','Bea','BuyerAgent','Outside user',false), ('$LAG','lag@example.test','Lou','ListingAgent','Outside user',false),
 ('$OUT','out@example.test','Ola','Outsider','Outside user',false);
insert into public.profiles (id, email, first_name, last_name, role, is_demo) values ('$DEMO','demo@example.test','Dee','Demo','Outside user',true);
insert into public.contacts (profile_id, first_name, last_name) select id, first_name, last_name from public.profiles where role = 'Outside user';
insert into public.deals (id, file_number, processor_id) values ('$D1','MD-26-00001',null), ('$D2','MD-26-00002','$PRO');
insert into public.deals (id, file_number, processor_id, is_demo) values ('$D3','MD-26-00003',null,true);
insert into public.deal_participants (deal_id, contact_id, role)
 select d.id, c.id, x.role from (values ('$BUY'::uuid,'Client-Buyer'),('$SEL','Client-Seller'),('$BAG','Buyer Agent'),('$LAG','Listing Agent')) x(pid, role)
 join public.contacts c on c.profile_id = x.pid cross join (select '$D1'::uuid id union all select '$D2') d;
insert into public.deal_participants (deal_id, contact_id, role) select '$D3', c.id, 'Client-Buyer' from public.contacts c where c.profile_id = '$DEMO';
insert into public.deal_sales_people values ('$D1', '$SAL');
SQL

echo '--- before the migration: a client with no Processor cannot start a conversation'
ok "$(as $BUY "select public.create_thread('$D1', 'Hello', array[]::uuid[], 'Hi CLA')")" "ERR:Pick at least one recipient on this order" 'create_thread with nobody to message is refused (the cause)'
ok "$(as $BUY "select count(*) from public.threads")" "0" 'a table select works before the migration'

q -f "$ROOT/supabase/migrations/20261202180000_mf111_file_inbox_thread.sql" >/dev/null
q -f "$ROOT/supabase/migrations/20261202180000_mf111_file_inbox_thread.sql" >/dev/null   # applying twice is harmless
ok "$(val "select count(*) from pg_trigger where tgname = 'deals_file_inbox_processor'")" "1" 'one Processor trigger after applying twice'
ok "$(as $BUY "select count(*) from public.threads")" "0" 'select * style reads still work: authenticated can read threads.file_inbox'

echo '--- starting a conversation in the file inbox'
T_BUY=$(as $BUY "select public.create_file_inbox_thread('$D1', 'Question about my closing', 'Hi CLA, when is my closing?')")
ok "$(val "select file_inbox::text||'/'||(select count(*) from public.thread_participants where thread_id = t.id)||'/'||(select count(*) from public.messages where thread_id = t.id) from public.threads t where id = '$T_BUY'")" "true/1/1" 'a buyer starts one: file_inbox, one participant, one message'
ok "$(as $BUY "select file_inbox from public.threads where id = '$T_BUY'")" "t" 'the buyer reads it, including the file_inbox column'
T_BAG=$(as $BAG "select public.create_file_inbox_thread('$D1', 'Agent question', 'Hello from the buyer agent')")
T_SEL=$(as $SEL "select public.create_file_inbox_thread('$D1', 'Seller question', 'Hello from the seller')")
T_LAG=$(as $LAG "select public.create_file_inbox_thread('$D1', 'Listing agent question', 'Hello from the listing agent')")
ok "$(val "select count(*) from public.threads where file_inbox")" "4" 'buyer, seller, buyer agent and listing agent each started one'

echo '--- who can read them'
for who in "$BUY:$T_BUY" "$SEL:$T_SEL" "$BAG:$T_BAG" "$LAG:$T_LAG"; do
  u=${who%%:*}; t=${who##*:}
  ok "$(as $u "select count(*) from public.threads where file_inbox")" "1" "$(val "select first_name from public.profiles where id='$u'") sees only their own inbox conversation"
  ok "$(as $u "select count(*) from public.messages")" "1" "$(val "select first_name from public.profiles where id='$u'") sees only their own message"
done
ok "$(as $OUT "select count(*) from public.threads")" "0" 'a person who is not on the file sees none'
for who in "$PRO:Processor" "$PRO2:Processor 2" "$TC:Transaction Coordinator" "$ADM:Admin" "$PRE:Preprocessor"; do
  u=${who%%:*}
  ok "$(as $u "select count(*) from public.threads where deal_id = '$D1' and file_inbox")" "4" "${who##*:} sees all four file inbox conversations on the file"
  ok "$(as $u "select count(*) from public.messages")" "4" "${who##*:} reads all four messages"
done
ok "$(as $SAL "select count(*) from public.threads")" "0" 'Sales Person does not read conversations they are not in (same as every other conversation today)'

echo '--- who can start one'
ok "$(as $BUY "select public.create_file_inbox_thread('$D2', 'x', 'y')")" "ERR:This file now has a Processor. Close this window and start the conversation again." 'refused once the file has a Processor'
ok "$(as $OUT "select public.create_file_inbox_thread('$D1', 'x', 'y')")" "ERR:Not allowed" 'refused for someone who is not on the file'
ok "$(as $PRO "select public.create_file_inbox_thread('$D1', 'x', 'y')")" "ERR:CLA Title staff pick who to message from the To list." 'refused for CLA staff (they use the To list)'
ok "$(as $SAL "select public.create_file_inbox_thread('$D1', 'x', 'y')")" "ERR:Not allowed" 'refused for a view-only Sales Person'
ok "$(as $BUY "select public.create_file_inbox_thread('$D1', 'x', '   ')")" "ERR:Write a message first" 'refused for a blank message'
ok "$(as $BUY "select public.create_file_inbox_thread('$D3', 'x', 'y')")" "ERR:Not allowed" 'a normal user cannot use a demo file'
ok "$(as $DEMO "select public.create_file_inbox_thread('$D3', 'Demo question', 'Hi')" | grep -c '^[0-9a-f-]\{36\}$')" "1" 'a demo user can on a demo file'
ok "$(asanon "select public.create_file_inbox_thread('$D1', 'x', 'y')")" "ERR:permission denied for function create_file_inbox_thread" 'signed-out visitors cannot call it'
ok "$(asanon "select public.join_file_inbox_thread('$T_BUY')")" "ERR:permission denied for function join_file_inbox_thread" 'signed-out visitors cannot join'
ok "$(val "select count(*) from public.notifications")" "0" 'starting a conversation notifies nobody (no new notification)'

echo '--- staff reply'
ok "$(as $PRO "insert into public.messages (thread_id, author_id, body) values ('$T_BUY', '$PRO', 'Your closing is Friday'); select 'sent'")" "ERR:new row violates row-level security policy for table \"messages\"" 'staff cannot reply until they join'
ok "$(as $PRO "select public.join_file_inbox_thread('$T_BUY')")" "" 'staff join'
ok "$(as $PRO "select public.join_file_inbox_thread('$T_BUY')")" "" 'joining twice is harmless'
ok "$(val "select count(*) from public.thread_participants where thread_id = '$T_BUY' and profile_id = '$PRO'")" "1" 'and they are in the conversation once'
ok "$(as $PRO "insert into public.messages (thread_id, author_id, body) values ('$T_BUY', '$PRO', 'Your closing is Friday'); select 'sent'")" "sent" 'then staff can reply'
ok "$(val "select count(*) from public.notifications where profile_id = '$BUY'")" "1" 'the buyer is notified of the reply, as for any conversation'
ok "$(as $BUY "insert into public.messages (thread_id, author_id, body) values ('$T_BUY', '$BUY', 'Thanks'); select 'sent'")" "sent" 'the buyer can answer'
ok "$(val "select count(*) from public.notifications where profile_id = '$PRO'")" "1" 'the staff member who joined is notified of the answer'
ok "$(as $SEL "select public.join_file_inbox_thread('$T_BUY')")" "ERR:Not allowed" 'the seller cannot join the buyer inbox conversation'
ok "$(as $BUY "select public.join_file_inbox_thread('$T_BUY')")" "ERR:Not allowed" 'a client cannot join'
ok "$(as $SAL "select public.join_file_inbox_thread('$T_BUY')")" "ERR:Not allowed" 'view-only Sales cannot join'
ok "$(as $SEL "select count(*) from public.messages where thread_id = '$T_BUY'")" "0" 'the seller still cannot read the buyer conversation after staff replied'
ok "$(as $BAG "select count(*) from public.messages where thread_id = '$T_BUY'")" "0" 'the buyer agent cannot read it either'
ok "$(as $PRO2 "select public.join_file_inbox_thread('$T_SEL')")" "" 'a second staff member joins another conversation'
ok "$(val "select count(*) from public.threads t where not t.file_inbox")" "0" 'no ordinary conversation was touched'

echo '--- a Processor is assigned'
q -c "insert into public.threads (id, deal_id, subject, created_by) values ('50000000-0000-0000-0000-000000000001', '$D1', 'Ordinary thread', '$BUY'); insert into public.thread_participants (thread_id, profile_id) values ('50000000-0000-0000-0000-000000000001', '$BUY');"
before=$(val "select count(*) from public.notifications")
q -c "update public.deals set processor_id = '$PRO2' where id = '$D1'"
ok "$(val "select count(*) from public.thread_participants tp join public.threads t on t.id = tp.thread_id where tp.profile_id = '$PRO2' and t.deal_id = '$D1' and t.file_inbox")" "4" 'the new Processor joins all four inbox conversations'
ok "$(val "select count(*) from public.thread_participants where thread_id = '50000000-0000-0000-0000-000000000001' and profile_id = '$PRO2'")" "0" 'and no ordinary conversation'
ok "$(val "select string_agg(kind, ',') from (select kind from public.notifications order by kind offset $before) z")" "processor" 'assignment adds only the existing "You are now the Processor" bell, no message notification'
ok "$(val "select last_read_at is null from public.thread_participants where thread_id = '$T_BAG' and profile_id = '$PRO2'")" "t" 'it is unread for the Processor'
ok "$(as $PRO2 "select count(*) from public.messages m join public.thread_participants tp on tp.thread_id = m.thread_id and tp.profile_id = '$PRO2' where m.author_id <> '$PRO2' and tp.last_read_at is null")" "6" 'the Processor sees the unread messages in their Inbox'
ok "$(as $BAG "insert into public.messages (thread_id, author_id, body) values ('$T_BAG', '$BAG', 'Any news?'); select 'sent'")" "sent" 'the agent can write again after assignment'
ok "$(val "select count(*) from public.notifications where profile_id = '$PRO2' and kind = 'message'")" "1" 'and the assigned Processor is notified like any conversation'
ok "$(as $PRO2 "insert into public.messages (thread_id, author_id, body) values ('$T_BAG', '$PRO2', 'On it'); select 'sent'")" "sent" 'the Processor replies in the same conversation'
ok "$(as $BAG "select count(*) from public.messages where thread_id = '$T_BAG'")" "3" 'the agent sees the whole thread, nothing lost'
ok "$(as $BUY "select public.create_file_inbox_thread('$D1', 'x', 'y')")" "ERR:This file now has a Processor. Close this window and start the conversation again." 'a new inbox conversation is refused now'
q -c "update public.deals set processor_id = '$PRO' where id = '$D1'"
ok "$(val "select count(*) from public.thread_participants tp join public.threads t on t.id = tp.thread_id where tp.profile_id = '$PRO' and t.deal_id = '$D1' and t.file_inbox")" "4" 'a changed Processor joins too'
q -c "update public.deals set processor_id = null where id = '$D1'"
q -c "update public.deals set file_number = 'MD-26-00001' where id = '$D1'"

echo '--- existing rules untouched'
ok "$(as $BUY "select public.create_thread('$D1', 'Hello', array[]::uuid[], 'Hi CLA')")" "ERR:Pick at least one recipient on this order" 'create_thread still needs a recipient'
ok "$(as $BUY "select public.create_thread('$D1', 'Hello', array['$SEL']::uuid[], 'Hi seller')")" "ERR:You can message CLA Title staff and people on your own side of this order only" 'a buyer still cannot start a conversation with the seller'

echo '--- rollback and reapply'
q -f "$ROOT/supabase/rollbacks/20261202180000_mf111_file_inbox_thread.sql" >/dev/null
ok "$(val "select count(*) from information_schema.columns where table_name = 'threads' and column_name = 'file_inbox'")" "0" 'rollback removes threads.file_inbox'
ok "$(val "select count(*) from pg_proc where proname like '%file_inbox%'")" "0" 'rollback removes the functions and the trigger function'
ok "$(val "select count(*) from public.threads")" "6" 'no conversation was deleted by the rollback'
ok "$(as $BUY "select count(*) from public.threads")" "2" 'reads still work after rollback'
q -f "$ROOT/supabase/migrations/20261202180000_mf111_file_inbox_thread.sql" >/dev/null
ok "$(val "select count(*) from public.threads where file_inbox")" "0" 'reapplied: earlier conversations are plain ones (the rollback dropped the flag)'

[ "$fail" = 0 ] && echo 'mf-111 sql: passed' || { echo 'mf-111 sql: FAILED'; exit 1; }
