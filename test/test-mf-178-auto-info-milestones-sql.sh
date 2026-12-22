#!/bin/bash
# MF-178 (Matt, Dec 22 2026): all buyer tasks done -> Buyer Info Received (index 2) checked automatically; all seller tasks done ->
# Seller Info Received (index 3). Disposable local Postgres only. Does not connect to TEST or production and uses no real data.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DATA="$(mktemp -d "${TMPDIR:-/tmp}/cla-mf178-XXXXXX")"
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
MIG="$ROOT/supabase/migrations/20261222190000_mf178_auto_info_milestones.sql"
RB="$ROOT/supabase/rollbacks/20261222190000_mf178_auto_info_milestones.sql"

q <<'SQL'
create schema private; create schema auth;
create role authenticated nologin; create role anon nologin;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
create function private.effective_uid() returns uuid language sql stable as $$ select auth.uid() $$;
create table public.deals (id uuid primary key default gen_random_uuid(), file_number text not null default '', transaction_type text not null default 'Purchase',
  stage smallint not null default 0 check (stage >= 0 and stage <= 10), status text not null default 'Open' check (status in ('Open','Closed','On Hold','Cancelled')),
  milestones_done jsonb,
  constraint deals_milestones_done_shape check (milestones_done is null or (jsonb_typeof(milestones_done) = 'array' and jsonb_array_length(milestones_done) = 11 and not jsonb_path_exists(milestones_done, '$[*]?(@.type() != "boolean")'))));
create table public.tasks (id uuid primary key default gen_random_uuid(), deal_id uuid not null references public.deals(id), title text not null default 't',
  assigned_role text not null default 'Processor' check (assigned_role in ('Processor','Preprocessor','Sales Person','Sales Team','Transaction Coordinator','Buyer Agent','Listing Agent','Client-Buyer','Client-Seller')),
  status text not null default 'todo' check (status in ('todo','in_progress','blocked','done','cancelled')));
create index idx_tasks_deal on public.tasks(deal_id);
create table public.activity_log (id uuid primary key default gen_random_uuid(), deal_id uuid, actor_id uuid, action text not null, entity text, entity_id uuid, detail text not null default '', created_at timestamptz default clock_timestamp());
create table public.notifications (id uuid primary key default gen_random_uuid());
create table public.outbox (id uuid primary key default gen_random_uuid());
create function private.log_activity(p_deal uuid, p_action text, p_entity text, p_id uuid, p_detail text) returns void language sql security definer as $$
  insert into public.activity_log (deal_id, actor_id, action, entity, entity_id, detail) values (p_deal, private.effective_uid(), p_action, p_entity, p_id, left(p_detail, 300)) $$;
create function private.trg_deal() returns trigger language plpgsql security definer as $$
begin
  if tg_op <> 'INSERT' then
    if new.stage <> old.stage then perform private.log_activity(new.id, 'stage.changed', 'deal', new.id, 'Stage set to ' || new.stage); end if;
  end if; return new; end $$;
create trigger deals_activity after insert or update on public.deals for each row execute function private.trg_deal();
-- a client cannot update the file (deals_update needs private.can_run_deal on TEST)
alter table public.deals enable row level security;
create policy deals_update on public.deals for update to authenticated using (false);
grant usage on schema public to authenticated; grant select on public.deals to authenticated; grant select, update on public.tasks to authenticated;
SQL

# an existing file whose buyer tasks are already all done, created BEFORE the migration: must not be backfilled
q -c "insert into public.deals(id, file_number) values ('40000000-0000-0000-0000-000000000900','OLD')" \
  -c "insert into public.tasks(deal_id, assigned_role, status) values ('40000000-0000-0000-0000-000000000900','Client-Buyer','done')"

q -f "$MIG" >/dev/null
q -f "$MIG" >/dev/null   # idempotent
ok "$(val "select coalesce(milestones_done::text,'null') from public.deals where file_number='OLD'")" "null" "no backfill: an existing file with all buyer tasks done is unchanged"

n=0
mk() { n=$((n+1)); D="40000000-0000-0000-0000-$(printf '%012d' $n)"; q -c "insert into public.deals(id, file_number, status, milestones_done, stage) values ('$D','F$n','${3:-Open}',${4:-null},${5:-0})";
  for s in ${1:-}; do q -c "insert into public.tasks(deal_id, assigned_role, status) values ('$D','Client-Buyer','$s')"; done
  for s in ${2:-}; do q -c "insert into public.tasks(deal_id, assigned_role, status) values ('$D','Client-Seller','$s')"; done; }
bs() { val "select coalesce((milestones_done->2)::text,'null') || '/' || coalesce((milestones_done->3)::text,'null') from public.deals where id='$D'"; }
auto() { val "select count(*) from public.activity_log where deal_id='$D' and detail like '%checked automatically%'"; }
done_open() { q -c "update public.tasks set status='done' where deal_id='$D' and assigned_role='$1' and status in ('todo','in_progress','blocked')"; }

mk "todo todo" "todo"
q -c "update public.tasks set status='done' where id=(select id from public.tasks where deal_id='$D' and assigned_role='Client-Buyer' limit 1)"
ok "$(bs)" "null/null" "one of two buyer tasks done: nothing checked"
# the client themself completes the last task (clients cannot update deals)
q -c "set role authenticated; update public.tasks set status='done' where deal_id='$D' and assigned_role='Client-Buyer' and status='todo'; reset role;"
ok "$(bs)" "true/false" "client completes the last buyer task: Buyer Info Received checked, Seller Info not"
ok "$(val "select stage from public.deals where id='$D'")" "2" "derived stage moves to Buyer Info Received"
ok "$(auto)" "1" "one automatic log line"
ok "$(val "select detail from public.activity_log where deal_id='$D' and detail like '%automatically%'")" "Buyer Info Received checked automatically: all buyer tasks are completed" "the log says it was automatic"
done_open Client-Seller
ok "$(bs)" "true/true" "all seller tasks done: Seller Info Received checked"
q -c "update public.tasks set status='todo' where deal_id='$D' and assigned_role='Client-Buyer' and id=(select id from public.tasks where deal_id='$D' and assigned_role='Client-Buyer' limit 1)"
ok "$(bs)" "true/true" "a buyer task reopened later: Buyer Info Received stays checked"

mk "done todo" ""
q -c "update public.tasks set status='cancelled' where deal_id='$D' and status='todo'"
ok "$(bs)" "true/false" "last open buyer task cancelled (cancelled not outstanding): checked"

mk "todo" ""
q -c "update public.tasks set status='cancelled' where deal_id='$D'"
ok "$(bs)" "null/null" "only cancelled buyer tasks: not checked"

mk "done" ""
ok "$(bs)" "true/false" "no seller tasks: Seller Info Received not checked"

mk "done blocked" ""
ok "$(bs)" "true/false" "a blocked task is still incomplete"

mk "done todo" ""
done_open Client-Buyer
q -c "update public.deals set milestones_done=jsonb_set(milestones_done,'{2}','false'), stage=0 where id='$D'"
q -c "update public.tasks set title='renamed' where deal_id='$D'"
q -c "update public.tasks set status='todo' where deal_id='$D' and assigned_role='Client-Buyer' and id=(select id from public.tasks where deal_id='$D' and assigned_role='Client-Buyer' limit 1)"
ok "$(bs)" "false/false" "processor unchecks it: not re-checked until another task completion"
done_open Client-Buyer
ok "$(bs)" "true/false" "the next task completion checks it again"

mk "done todo" "" Open "'[false,false,false,false,false,false,true,false,false,false,false]'::jsonb" 6
done_open Client-Buyer
ok "$(bs)" "true/false" "independent milestones kept"
ok "$(val "select stage from public.deals where id='$D'")" "6" "stage stays the highest checked step"
ok "$(val "select milestones_done::text from public.deals where id='$D'")" "[false, false, true, false, false, false, true, false, false, false, false]" "other steps unchanged"

mk "done todo" "" Open null 1
done_open Client-Buyer
ok "$(val "select milestones_done::text from public.deals where id='$D'")" "[true, true, true, false, false, false, false, false, false, false, false]" "a file with no saved set keeps its derived steps (Opened, EMD Receipt)"

mk "done todo" "" Closed
done_open Client-Buyer
ok "$(bs)" "null/null" "a Closed file is not changed"

mk "done" "done todo"
q -c "delete from public.tasks where deal_id='$D' and assigned_role='Client-Seller' and status='todo'"
ok "$(val "select coalesce((milestones_done->3)::text,'null') from public.deals where id='$D'")" "true" "removing the last open seller task checks Seller Info Received"

# two buyer tasks completed at the same moment
mk "todo todo" ""
T1=$(val "select id from public.tasks where deal_id='$D' order by id limit 1"); T2=$(val "select id from public.tasks where deal_id='$D' order by id desc limit 1")
( psql -X -q -c "begin; update public.tasks set status='done' where id='$T1'; select pg_sleep(2); commit;" >/dev/null & )
sleep 0.5
q -c "update public.tasks set status='done' where id='$T2'"
sleep 2.5
ok "$(bs)" "true/false" "two tasks completed at the same moment: milestone checked"
ok "$(auto)" "1" "...and checked once (one automatic log line)"

ok "$(val "select count(*) from public.notifications")" "0" "no notification added"
ok "$(val "select count(*) from public.outbox")" "0" "no email queued"

q -f "$RB" >/dev/null
q -f "$RB" >/dev/null
ok "$(val "select count(*) from pg_trigger where tgname='zz_mf178_auto_info_milestones'")" "0" "rollback drops the trigger"

if [ "$fail" = 0 ]; then echo "mf-178 auto info milestones sql passed"; else echo "mf-178 sql failed"; exit 1; fi
