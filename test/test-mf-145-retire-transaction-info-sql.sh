#!/bin/bash
# Scratch Postgres only. Does not connect to hosted TEST.
# MF-145: agent_task_defs no longer lists agent_transaction_info; open copies are cancelled; rollback reopens only the listed ids.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="${CLA_MF145_DB:-cla_mf145_scratch}"
SQL="$ROOT/supabase/migrations/20261212150000_mf145_retire_agent_transaction_info.sql"
BACK="$ROOT/supabase/rollbacks/20261212150000_mf145_retire_agent_transaction_info.sql"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q -t -A)
"${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\";"
"${PSQL[@]}" -d postgres -c "create database \"$DB\";"
"${PSQL[@]}" -d "$DB" <<'SQL'
create schema if not exists extensions;
create schema if not exists private;
create table public.tasks (id uuid primary key default gen_random_uuid(), template_code text, status text not null default 'todo');
insert into public.tasks (template_code, status) values ('agent_transaction_info', 'todo'), ('agent_transaction_info', 'done'), ('agent_client_contacts', 'todo'), ('agent_home_warranty', 'todo'), ('home_warranty', 'todo');
SQL
fail=0
check() { if [ "$2" = "$3" ]; then echo "ok $1"; else echo "FAIL $1 (got $2, want $3)"; fail=$((fail+1)); fi; }
q() { "${PSQL[@]}" -d "$DB" -c "$1"; }
"${PSQL[@]}" -d "$DB" -f "$SQL" >/dev/null
check "new files no longer get Confirm Your Transaction Information" "$(q "select string_agg(code, ',' order by code) from private.agent_task_defs()")" "agent_client_contacts,agent_home_warranty"
check "the open copy is cancelled" "$(q "select count(*) from public.tasks where template_code = 'agent_transaction_info' and status = 'cancelled'")" 1
check "a done copy stays done" "$(q "select count(*) from public.tasks where template_code = 'agent_transaction_info' and status = 'done'")" 1
check "other agent tasks and the buyer/seller home warranty are untouched" "$(q "select count(*) from public.tasks where template_code <> 'agent_transaction_info' and status = 'todo'")" 3
"${PSQL[@]}" -d "$DB" -f "$SQL" >/dev/null
check "applying twice is safe" "$(q "select count(*) from private.agent_task_defs()")" 2
"${PSQL[@]}" -d "$DB" -f "$BACK" >/dev/null
check "rollback lists it again" "$(q "select count(*) from private.agent_task_defs() where code = 'agent_transaction_info'")" 1
check "rollback reopens only the TEST ids it lists (none here)" "$(q "select count(*) from public.tasks where template_code = 'agent_transaction_info' and status = 'todo'")" 0
"${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\";"
if [ $fail -ne 0 ]; then echo "$fail failed"; exit 1; fi
echo "all passed"
