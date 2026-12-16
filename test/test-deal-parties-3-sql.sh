#!/bin/bash
# DEAL-PARTIES-3. Scratch Postgres only. Does not connect to hosted TEST or production.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_deal_parties_3_$$"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q)
MIG="$ROOT/supabase/migrations/20261216140000_deal_parties_3_crm_company_link.sql"
RB="$ROOT/supabase/rollbacks/20261216140000_deal_parties_3_crm_company_link.sql"
cleanup() { sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true; }
trap cleanup EXIT
chmod a+rX "$ROOT" "$ROOT/supabase" "$ROOT/supabase/migrations" "$ROOT/supabase/rollbacks" "$ROOT/test" "$ROOT/test/sql" "$ROOT/test/fixtures" || true
chmod a+r "$MIG" "$RB" "$ROOT/test/sql/deal-parties-3-harness.sql" "$ROOT/test/sql/deal-parties-3-pre.sql" "$ROOT/test/sql/deal-parties-3-checks.sql" "$ROOT/test/fixtures/post604-contacts-crm-guard.sql" || true

echo "static"
python3 - "$MIG" "$RB" << 'PY'
import pathlib, sys
mig, rb = (pathlib.Path(p).read_text() for p in sys.argv[1:])
body = "\n".join(line for line in mig.splitlines() if not line.strip().startswith("--"))
fail = []
def need(cond, msg):
    if not cond:
        fail.append(msg)
need("create policy" not in body.lower() and "alter policy" not in body.lower(), "migration changes a policy")
need("set_config(" not in body, "migration calls set_config")
need("create or replace function private.contacts_crm_guard" not in body.lower(), "migration replaces the guard function")
need("update public.contacts" not in body.lower() and "update public.other_companies" not in body.lower(), "migration backfills")
need("contacts_crm_link" in mig and "other_companies_crm_link" in mig and "crm_accounts_link_flag" in mig, "trigger names")
need("security definer" in body.lower() and "set search_path = ''" in body, "definer and empty search_path")
need("revoke all on function private.crm_link_account(text, text) from public, anon, authenticated" in mig, "worker revoke")
need("DEAL-PARTIES-3 state exemption" in mig and "DEAL-PARTIES-3 state exemption" in rb, "state exemption is marked in both files")
need("public.deals" not in body, "migration reads a deal")
need("drop function private.crm_link_account(text, text)" in rb and "drop column created_by_link" in rb and "drop column crm_account_id" in rb, "rollback drops the link objects")
need("delete from public.crm_picklist_options" not in rb.lower() and "delete from crm_picklist_options" not in rb.lower(), "rollback deletes a picklist option (the settings guard refuses deletes)")
if fail:
    print("FAIL static " + "; ".join(fail))
    sys.exit(1)
print("ok static")
PY

echo "database"
sudo -u postgres psql -d postgres -q -c "drop database if exists \"$DB\";"
sudo -u postgres psql -d postgres -q -c "create database \"$DB\";"
"${PSQL[@]}" -d "$DB" -f "$ROOT/test/sql/deal-parties-3-harness.sql"
"${PSQL[@]}" -d "$DB" -f "$ROOT/test/fixtures/post604-contacts-crm-guard.sql"
"${PSQL[@]}" -d "$DB" -c "create trigger contacts_crm_guard before update on public.contacts for each row execute function private.contacts_crm_guard();"
"${PSQL[@]}" -d "$DB" -f "$ROOT/test/sql/deal-parties-3-pre.sql"
echo "apply migration"
"${PSQL[@]}" -d "$DB" -f "$MIG"
echo "trigger order on contacts"
"${PSQL[@]}" -d "$DB" -c "select tgname || ' ' || case when (tgtype & 2) = 2 then 'BEFORE' else 'AFTER' end || ' ' || case when (tgtype & 4) = 4 then 'INSERT ' else '' end || case when (tgtype & 16) = 16 then 'UPDATE' else '' end from pg_trigger where tgrelid = 'public.contacts'::regclass and not tgisinternal order by case when (tgtype & 2) = 2 then 0 else 1 end, tgname;"
echo "checks"
"${PSQL[@]}" -d "$DB" -f "$ROOT/test/sql/deal-parties-3-checks.sql" > /tmp/deal-parties-3-checks.out 2> /tmp/deal-parties-3-checks.err || { echo "FAIL checks"; cat /tmp/deal-parties-3-checks.err; exit 1; }
cat /tmp/deal-parties-3-checks.err
warns=$(grep -c 'deal-parties-3: company link skipped' /tmp/deal-parties-3-checks.err || true)
[[ "$warns" == "1" ]] || { echo "FAIL expected one link warning, got $warns"; exit 1; }
grep -q 'Company name cannot be linked' /tmp/deal-parties-3-checks.err || { echo "FAIL warning was not the long name"; exit 1; }
echo "ok one link warning for the long name"
echo "rollback refuses while a company uses Mortgage Company"
if "${PSQL[@]}" -d "$DB" -f "$RB" > /tmp/deal-parties-3-rb.out 2>&1; then echo "FAIL rollback ran while a Mortgage Company exists"; exit 1; fi
grep -q 'a company uses Mortgage Company' /tmp/deal-parties-3-rb.out || { echo "FAIL rollback stopped for another reason"; cat /tmp/deal-parties-3-rb.out; exit 1; }
still=$("${PSQL[@]}" -d "$DB" -tAc "select count(*) from pg_trigger where tgname = 'contacts_crm_link' and tgrelid = 'public.contacts'::regclass and not tgisinternal")
[[ "$still" == "1" ]] || { echo "FAIL refused rollback still removed the link"; exit 1; }
echo "ok rollback refuses while a company uses Mortgage Company, and changes nothing"
"${PSQL[@]}" -d "$DB" -c "update public.crm_accounts set kind = 'lender' where kind = 'mortgage_company';"
echo "rollback"
"${PSQL[@]}" -d "$DB" -f "$RB"
left=$("${PSQL[@]}" -d "$DB" -tAc "select count(*) from pg_trigger where tgname = 'contacts_crm_link' and tgrelid = 'public.contacts'::regclass and not tgisinternal")
[[ "$left" == "0" ]] || { echo "FAIL link trigger still present"; exit 1; }
"${PSQL[@]}" -d "$DB" -c "select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111', false); insert into public.contacts (id, first_name, last_name, company, contact_type) values ('f1111111-1111-4111-8111-111111111111', 'After', 'Rollback', 'Fake Rollback Realty', 'realtor');"
unlinked=$("${PSQL[@]}" -d "$DB" -tAc "select account_id is null from public.contacts where id = 'f1111111-1111-4111-8111-111111111111'")
[[ "$unlinked" == "t" ]] || { echo "FAIL rollback still linked a contact"; exit 1; }
kindcheck=$("${PSQL[@]}" -d "$DB" -tAc "select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.crm_accounts'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~* '\\mkind\\M'")
[[ "$kindcheck" != *mortgage_company* && "$kindcheck" == *payoff_lender* ]] || { echo "FAIL rollback kind check is $kindcheck"; exit 1; }
mc=$("${PSQL[@]}" -d "$DB" -tAc "select coalesce((select retired::text from public.crm_picklist_options where list_key = 'accountKind' and value = 'mortgage_company'), 'missing')")
[[ "$mc" == "true" ]] || { echo "FAIL rollback Company Type Mortgage Company is $mc, expected retired (row kept)"; exit 1; }
mu=$("${PSQL[@]}" -d "$DB" -tAc "select pg_get_functiondef('public.crm_mass_update(text,jsonb,text,text,uuid[])'::regprocedure) like '%''lender'', ''payoff_lender''%'")
[[ "$mu" == "t" ]] || { echo "FAIL rollback left mortgage_company in mass update"; exit 1; }
echo "ok rollback restores the kind check and mass update, and retires Mortgage Company in the Company Type list"
echo "ok rollback leaves the next save unlinked"
echo "reapply"
"${PSQL[@]}" -d "$DB" -f "$MIG"
"${PSQL[@]}" -d "$DB" -c "select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111', false); set role authenticated; insert into public.contacts (id, first_name, last_name, company, contact_type) values ('f1111111-1111-4111-8111-111111111112', 'After', 'Reapply', 'Fake Reapply Realty', 'realtor'); reset role;"
relinked=$("${PSQL[@]}" -d "$DB" -tAc "select (c.account_id is not null and a.created_by_link and a.state = '' and a.owner_id is null and a.kind = 'brokerage') from public.contacts c join public.crm_accounts a on a.id = c.account_id where c.id = 'f1111111-1111-4111-8111-111111111112'")
[[ "$relinked" == "t" ]] || { echo "FAIL reapply did not link"; exit 1; }
re_mc=$("${PSQL[@]}" -d "$DB" -tAc "select (select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.crm_accounts'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~* '\\mkind\\M') like '%mortgage_company%' and exists (select 1 from public.crm_picklist_options where list_key = 'accountKind' and value = 'mortgage_company' and not retired)")
[[ "$re_mc" == "t" ]] || { echo "FAIL reapply did not restore Mortgage Company"; exit 1; }
echo "ok reapply links again"
echo "PASS deal-parties-3"
