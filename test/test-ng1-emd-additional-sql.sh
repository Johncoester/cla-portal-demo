#!/bin/bash
# NG-1 (Nathaly Guerrero, 12/16/2026): deals.emd_additional_amount (Additional Deposit). Disposable local Postgres only;
# does not connect to TEST or production and uses no TEST data.
# Fixture: test/sql/mf156b-helpers.sql (TEST columns, read-only copy, Dec 15 2026) + MF-156b column grants, as on TEST today.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DATA="$(mktemp -d "${TMPDIR:-/tmp}/cla-ng1-XXXXXX")"
PORT=$(( 52000 + RANDOM % 3000 ))
cleanup() { "$BIN/pg_ctl" -D "$DATA/db" -m immediate -w stop >/dev/null 2>&1 || true; rm -rf "$DATA"; }
trap cleanup EXIT
"$BIN/initdb" -D "$DATA/db" --username=postgres --auth=trust --no-instructions >/dev/null
"$BIN/pg_ctl" -D "$DATA/db" -o "-p $PORT -k $DATA -c listen_addresses=''" -l "$DATA/server.log" -w start >/dev/null
export PGHOST="$DATA" PGPORT="$PORT" PGUSER=postgres PGDATABASE=postgres
PSQL="$BIN/psql"; [ -x "$PSQL" ] || PSQL=psql
q() { "$PSQL" -X -q -v ON_ERROR_STOP=1 "$@"; }
v() { "$PSQL" -X -q -t -A -v ON_ERROR_STOP=1 "$@"; }
fails=0
ok() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3 (got '$1', want '$2')"; fails=$((fails+1)); fi; }
refused() { if q -c "$1" >/dev/null 2>&1; then echo "FAIL $2 (was accepted)"; fails=$((fails+1)); else echo "ok $2"; fi; }
A=00000000-0000-4000-8000-0000000000
D1=${A}d1
MIG="$ROOT/supabase/migrations/20261216130000_ng1_emd_additional_deposit.sql"
RB="$ROOT/supabase/rollbacks/20261216130000_ng1_emd_additional_deposit.sql"

q <<'SQL'
create schema auth; create schema private; create schema extensions;
create role authenticated nologin; create role anon nologin;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
SQL
PGOPTIONS="-c check_function_bodies=off" q -f "$ROOT/test/sql/mf156b-helpers.sql" >/dev/null
q <<SQL
grant usage on schema public to authenticated, anon;
grant select, insert, update on public.deals to authenticated;
-- an existing file with an EMD, as before NG-1
insert into public.deals (id, status, is_demo, file_number, transaction_type, emd_amount) values ('$D1', 'Open', false, 'MD-26-00001', 'Purchase', 10000);
SQL
q -f "$ROOT/supabase/migrations/20261215100000_mf156b_deal_schedule_columns.sql" >/dev/null
ok "$(v -c "select has_table_privilege('authenticated', 'public.deals', 'select')")" "f" "before: SELECT on deals is per column (MF-156b)"

q -f "$MIG" >/dev/null
q -f "$MIG" >/dev/null
echo "ok the NG-1 file applies twice without error"
ok "$(v -c "select coalesce(emd_amount::text, 'null') || '|' || coalesce(emd_additional_amount::text, 'null') from public.deals where id = '$D1'")" "10000.00|null" "an existing file keeps its EMD as the Initial Deposit; Additional Deposit is blank"
ok "$(v -c "select has_column_privilege('authenticated', 'public.deals', 'emd_additional_amount', 'select')")" "t" "signed-in users can read Additional Deposit"
ok "$(v -c "select has_column_privilege('authenticated', 'public.deals', 'emd_additional_amount', 'select') = has_column_privilege('authenticated', 'public.deals', 'emd_amount', 'select')")" "t" "Additional Deposit is readable exactly like the EMD amount"
ok "$(v -c "select has_column_privilege('anon', 'public.deals', 'emd_additional_amount', 'select')")" "f" "anon cannot read Additional Deposit"
ok "$(v -c "select has_column_privilege('authenticated', 'public.deals', 'scheduled_at', 'select')")" "f" "the MF-156b hidden scheduling columns stay hidden"
q -c "update public.deals set emd_additional_amount = 2500 where id = '$D1'"
ok "$(v -c "select (emd_amount + coalesce(emd_additional_amount, 0))::text from public.deals where id = '$D1'")" "12500.00" "total EMD = Initial + Additional"
refused "update public.deals set emd_additional_amount = -1 where id = '$D1'" "a negative Additional Deposit is refused"
q -c "insert into public.deals (id, status, is_demo, file_number, transaction_type) values ('${A}d2', 'Open', false, 'MD-26-00002', 'Refinance')"
refused "update public.deals set emd_additional_amount = 100 where id = '${A}d2'" "a refinance cannot hold an Additional Deposit"
ok "$(v -c "select has_function_privilege('authenticated', 'public.set_deal_emd_additional(uuid, numeric)', 'execute')")" "t" "signed-in users can call the TC save function"
ok "$(v -c "select has_function_privilege('anon', 'public.set_deal_emd_additional(uuid, numeric)', 'execute')")" "f" "anon cannot call the TC save function"
ok "$(v -c "select prosecdef from pg_proc where oid = 'public.set_deal_emd_additional(uuid, numeric)'::regprocedure")" "t" "the TC save function runs with its owner's rights, like update_tc_contract"

q -f "$RB" >/dev/null
ok "$(v -c "select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'deals' and column_name = 'emd_additional_amount'")" "0" "rollback drops Additional Deposit"
ok "$(v -c "select emd_amount::text from public.deals where id = '$D1'")" "10000.00" "rollback leaves the Initial Deposit alone"
ok "$(v -c "select count(*) from pg_proc where proname = 'set_deal_emd_additional'")" "0" "rollback drops the TC save function"
q -f "$MIG" >/dev/null
ok "$(v -c "select has_column_privilege('authenticated', 'public.deals', 'emd_additional_amount', 'select')")" "t" "the file applies again after rollback"

if [ "$fails" -gt 0 ]; then echo "$fails failed"; exit 1; fi
echo "NG-1 SQL checks passed"
