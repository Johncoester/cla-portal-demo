#!/bin/sh
# Deals email templates. Fresh scratch Postgres only. Does not connect to hosted TEST or production.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
BIN=/usr/lib/postgresql/16/bin
if [ ! -x "$BIN/initdb" ]; then echo "postgresql 16 client is required"; exit 1; fi
PGDATA=$(mktemp -d /tmp/cla-deal-tpl-sql.XXXXXX)
PORT=55433
cleanup() { "$BIN/pg_ctl" -D "$PGDATA" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$PGDATA"; }
trap cleanup EXIT
"$BIN/initdb" -D "$PGDATA" --auth=trust --username=postgres >/tmp/cla-deal-tpl-init.log
"$BIN/pg_ctl" -D "$PGDATA" -o "-p $PORT -k /tmp -c listen_addresses=" -l /tmp/cla-deal-tpl-pg.log start >/dev/null
"$BIN/createdb" -h /tmp -p "$PORT" -U postgres cla_deal_tpl
PSQL="$BIN/psql -h /tmp -p $PORT -U postgres -d cla_deal_tpl -v ON_ERROR_STOP=1"
$PSQL << 'SQL'
create table public.crm_email_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  module text not null check (module in ('lead', 'contact', 'account', 'opportunity')),
  subject text not null
);
alter table public.crm_email_templates enable row level security;
create policy crm_email_templates_read on public.crm_email_templates for select using (true);
SQL
BEFORE=$($PSQL -tAc "select pg_get_constraintdef(oid) from pg_constraint where conname = 'crm_email_templates_module_check'")
$PSQL -f "$ROOT/supabase/migrations/20261210130000_crm_email_template_deal.sql" >/dev/null
AFTER=$($PSQL -tAc "select pg_get_constraintdef(oid) from pg_constraint where conname = 'crm_email_templates_module_check'")
POL=$($PSQL -tAc "select count(*) from pg_policies where schemaname = 'public' and tablename = 'crm_email_templates'")
$PSQL -c "insert into public.crm_email_templates (name, module, subject) values ('Kept', 'lead', 'Hi');" >/dev/null
$PSQL -f "$ROOT/supabase/rollbacks/20261210130000_crm_email_template_deal.sql" >/dev/null
RESTORED=$($PSQL -tAc "select pg_get_constraintdef(oid) from pg_constraint where conname = 'crm_email_templates_module_check'")
$PSQL -f "$ROOT/supabase/migrations/20261210130000_crm_email_template_deal.sql" >/dev/null
$PSQL -c "insert into public.crm_email_templates (name, module, subject) values ('Order note', 'deal', 'Hello');" >/dev/null
set +e
REFUSAL=$($PSQL -f "$ROOT/supabase/rollbacks/20261210130000_crm_email_template_deal.sql" 2>&1)
set -e
STILL=$($PSQL -tAc "select pg_get_constraintdef(oid) from pg_constraint where conname = 'crm_email_templates_module_check'")
$PSQL -c "delete from public.crm_email_templates where module = 'deal';" >/dev/null
$PSQL -f "$ROOT/supabase/rollbacks/20261210130000_crm_email_template_deal.sql" >/dev/null
FINAL=$($PSQL -tAc "select pg_get_constraintdef(oid) from pg_constraint where conname = 'crm_email_templates_module_check'")
OLD="CHECK ((module = ANY (ARRAY['lead'::text, 'contact'::text, 'account'::text, 'opportunity'::text])))"
NEW="CHECK ((module = ANY (ARRAY['lead'::text, 'contact'::text, 'account'::text, 'opportunity'::text, 'deal'::text])))"
fail=0
check() { if [ "$1" = "$2" ]; then echo "ok $3"; else echo "FAIL $3"; echo "  got: $1"; fail=1; fi; }
check "$BEFORE" "$OLD" "the module check starts without Deals"
check "$AFTER" "$NEW" "the migration adds Deals"
check "$POL" "1" "the read policy is unchanged"
check "$RESTORED" "$OLD" "rollback removes Deals when no Deals template exists"
echo "$REFUSAL" | grep -q "rollback refused" && echo "ok rollback refuses while a Deals template exists" || { echo "FAIL rollback refuses while a Deals template exists"; echo "$REFUSAL"; fail=1; }
check "$STILL" "$NEW" "a refused rollback leaves the Deals check in place"
check "$FINAL" "$OLD" "rollback works after the Deals template is gone"
if [ "$fail" -ne 0 ]; then exit 1; fi
echo "crm template deal sql passed"
