#!/bin/bash
# Scratch Postgres only. Does not connect to hosted TEST.
# MF-143: private.agent_validate lets Confirm Client Contact Information complete with alreadyProvided; everything else unchanged.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="${CLA_MF143_DB:-cla_mf143_scratch}"
SQL="$ROOT/supabase/migrations/20261212140000_mf143_agent_contacts_already_provided.sql"
BACK="$ROOT/supabase/rollbacks/20261212140000_mf143_agent_contacts_already_provided.sql"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q -t -A)
"${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\";"
"${PSQL[@]}" -d postgres -c "create database \"$DB\";"
"${PSQL[@]}" -d "$DB" <<'SQL'
create schema if not exists extensions;
create schema if not exists private;
-- Same shape as the hosted helper: first, last, (email), (10-digit phone).
create or replace function private.agent_person_ok(p jsonb, need_email boolean, need_phone boolean) returns boolean language sql immutable as $$
  select coalesce(trim(p->>'firstName'), '') <> '' and coalesce(trim(p->>'lastName'), '') <> ''
    and (not need_email or coalesce(p->>'email', '') ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
    and (not need_phone or length(regexp_replace(coalesce(p->>'phone', ''), '\D', '', 'g')) = 10) $$;
SQL
fail=0
check() { if [ "$2" = "$3" ]; then echo "ok $1"; else echo "FAIL $1 (got $2, want $3)"; fail=$((fail+1)); fi; }
try() { if "${PSQL[@]}" -d "$DB" -c "select private.agent_validate('$1', '$2'::jsonb);" >/dev/null 2>&1; then echo pass; else echo refused; fi; }
"${PSQL[@]}" -d "$DB" -f "$BACK" >/dev/null
check "before: a represent-less client row is refused" "$(try agent_client_contacts '{"clients":[{"participantId":"p1"}]}')" refused
check "before: alreadyProvided alone is refused" "$(try agent_client_contacts '{"alreadyProvided":true,"clients":[{"participantId":"p1"}]}')" refused
"${PSQL[@]}" -d "$DB" -f "$SQL" >/dev/null
check "Already provided completes the task" "$(try agent_client_contacts '{"alreadyProvided":true,"clients":[{"participantId":"p1"}]}')" pass
check "Already provided as yes completes the task" "$(try agent_client_contacts '{"alreadyProvided":"yes"}')" pass
check "unticked (false) still needs each client answered" "$(try agent_client_contacts '{"alreadyProvided":false,"clients":[{"participantId":"p1"}]}')" refused
check "a normal full answer still passes" "$(try agent_client_contacts '{"clients":[{"participantId":"p1","represent":"No"}]}')" pass
check "a Yes client without email still refused" "$(try agent_client_contacts '{"clients":[{"participantId":"p1","represent":"Yes","firstName":"A","lastName":"B","maritalStatus":"Single","phone":"3015550100"}]}')" refused
check "alreadyProvided does not skip other agent tasks" "$(try agent_home_warranty '{"alreadyProvided":true}')" refused
check "unknown task still refused" "$(try nope '{"alreadyProvided":true}')" refused
"${PSQL[@]}" -d "$DB" -f "$BACK" >/dev/null
check "rollback restores the old rule" "$(try agent_client_contacts '{"alreadyProvided":true,"clients":[{"participantId":"p1"}]}')" refused
"${PSQL[@]}" -d "$DB" -f "$SQL" >/dev/null
"${PSQL[@]}" -d "$DB" -f "$SQL" >/dev/null
check "applying twice is safe" "$(try agent_client_contacts '{"alreadyProvided":true}')" pass
"${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\";"
if [ $fail -ne 0 ]; then echo "$fail failed"; exit 1; fi
echo "all passed"
