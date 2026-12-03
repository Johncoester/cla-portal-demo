#!/bin/bash
# Deal page meetings and one-deal reads. Disposable local Postgres only.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_deal_page_$$"
SCALE="cla_deal_page_scale_$$"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q)
HARNESS="$ROOT/test/sql/jn-crm-deal-shortcuts-harness.sql"
SETUP="$ROOT/test/sql/crm-deal-page-setup.sql"
PREV="$ROOT/supabase/migrations/20261203013000_crm_deal_related.sql"
MIG="$ROOT/supabase/migrations/20261203050000_crm_deal_page_open.sql"
RB="$ROOT/supabase/rollbacks/20261203050000_crm_deal_page_open.sql"
chmod a+rX "$ROOT" "$ROOT/supabase" "$ROOT/supabase/migrations" "$ROOT/supabase/rollbacks" "$ROOT/test" "$ROOT/test/sql" "$HARNESS" "$SETUP" "$PREV" "$MIG" "$RB" || true

cleanup() {
  sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true
  sudo -u postgres psql -d postgres -c "drop database if exists \"$SCALE\";" >/dev/null 2>&1 || true
}
trap cleanup EXIT

SUE=a6666666-6666-4666-8666-666666666666
ADA=a1111111-1111-4111-8111-111111111111
PAT=a2222222-2222-4222-8222-222222222222
SAM=a3333333-3333-4333-8333-333333333333
QUINN=a4444444-4444-4444-8444-444444444444
OLIVE=a5555555-5555-4555-8555-555555555555
DEAL=b1111111-1111-4111-8111-111111111111
LEAD=c1111111-1111-4111-8111-111111111111
CONTACT=c2222222-2222-4222-8222-222222222222
MISSING=cccccccc-cccc-4ccc-8ccc-cccccccccccc

q_as() {
  local db="$1" uid="$2" sql="$3"
  "${PSQL[@]}" -d "$db" -tAc "set request.jwt.claim.sub to '${uid}'; set role authenticated; ${sql}"
}
expect_fail() {
  local db="$1" uid="$2" sql="$3" needle="$4"
  set +e
  local out
  out=$("${PSQL[@]}" -d "$db" -c "set request.jwt.claim.sub to '${uid}'; set role authenticated; ${sql}" 2>&1)
  local code=$?
  set -e
  if [[ $code -eq 0 ]]; then echo "FAIL expected an error: $sql"; echo "$out"; exit 1; fi
  if ! grep -q "$needle" <<<"$out"; then echo "FAIL error did not mention [$needle]"; echo "$out"; exit 1; fi
  if grep -q 'Lender call' <<<"$out"; then echo "FAIL an error leaked the meeting title"; echo "$out"; exit 1; fi
}

prepare() {
  local db="$1"
  "${PSQL[@]}" -d postgres -c "drop database if exists \"$db\";"
  "${PSQL[@]}" -d postgres -c "create database \"$db\";"
  "${PSQL[@]}" -d "$db" -f "$HARNESS" >/tmp/crm-deal-page-harness.out
  "${PSQL[@]}" -d "$db" -f "$PREV" >/tmp/crm-deal-page-prev.out
  "${PSQL[@]}" -d "$db" -f "$SETUP" >/tmp/crm-deal-page-setup.out
}

echo "role database"
prepare "$DB"
live_md5=$("${PSQL[@]}" -d "$DB" -tAc "select md5(prosrc) from pg_proc where oid = 'private.rpc_crm_invited_meetings(text,uuid)'::regprocedure")
[[ "$live_md5" == "35b65ae63381bc1ee99410f362130939" ]] || { echo "FAIL live invited md5 $live_md5"; exit 1; }
expect_fail "$DB" "$SUE" "select public.crm_invited_meetings('deal', '$DEAL');" "Record not found"
lead_before=$(q_as "$DB" "$SUE" "select public.crm_invited_meetings('lead', '$LEAD');")
contact_before=$(q_as "$DB" "$SUE" "select public.crm_invited_meetings('contact', '$CONTACT');")
[[ "$lead_before" == "[]" && "$contact_before" == "[]" ]] || { echo "FAIL lead or contact meetings changed before the fix: $lead_before $contact_before"; exit 1; }
expect_fail "$DB" "$SUE" "select public.crm_invited_meetings('lead', '$MISSING');" "Record not found"
echo "before apply, a deal meetings call raises record not found"

"${PSQL[@]}" -d "$DB" -f "$MIG" >/tmp/crm-deal-page-mig.out
meet() {
  q_as "$DB" "$1" "select public.crm_invited_meetings('deal', '$DEAL')::text"
}
sue=$(meet "$SUE"); ada=$(meet "$ADA"); pat=$(meet "$PAT"); sam=$(meet "$SAM"); quinn=$(meet "$QUINN")
for who in "$sue" "$ada" "$pat" "$sam"; do
  grep -q 'Lender call' <<<"$who" || { echo "FAIL a person on the deal did not get the meeting: $who"; exit 1; }
done
[[ "$quinn" == "[]" ]] || { echo "FAIL quinn saw deal meetings: $quinn"; exit 1; }
expect_fail "$DB" "$OLIVE" "select public.crm_invited_meetings('deal', '$DEAL');" "CLA staff only"
lead_after=$(q_as "$DB" "$SUE" "select public.crm_invited_meetings('lead', '$LEAD');")
contact_after=$(q_as "$DB" "$SUE" "select public.crm_invited_meetings('contact', '$CONTACT');")
[[ "$lead_after" == "$lead_before" && "$contact_after" == "$contact_before" ]] || { echo "FAIL lead or contact meetings changed"; exit 1; }
expect_fail "$DB" "$SUE" "select public.crm_invited_meetings('lead', '$MISSING');" "Record not found"
expect_fail "$DB" "$QUINN" "select public.crm_invited_meetings('contact', '$MISSING');" "Record not found"
one=$(q_as "$DB" "$SUE" "select public.crm_deal_one('$DEAL')->>'fileNumber'")
[[ "$one" == "MD-26-97350" ]] || { echo "FAIL one deal read: $one"; exit 1; }
hidden=$(q_as "$DB" "$QUINN" "select public.crm_deal_one('$DEAL') is null")
[[ "$hidden" == "t" ]] || { echo "FAIL quinn can read the deal row"; exit 1; }
field=$(q_as "$DB" "$SUE" "select public.crm_deal_order_field('$DEAL')->>'id'")
[[ "$field" == "$DEAL" ]] || { echo "FAIL one order field: $field"; exit 1; }
echo "roles after apply ok"

"${PSQL[@]}" -d "$DB" -f "$RB" >/tmp/crm-deal-page-rb.out
expect_fail "$DB" "$SUE" "select public.crm_invited_meetings('deal', '$DEAL');" "Record not found"
[[ "$(q_as "$DB" "$SUE" "select to_regprocedure('public.crm_deal_one(uuid)') is null")" == "t" ]] || { echo "FAIL rollback left crm_deal_one"; exit 1; }
"${PSQL[@]}" -d "$DB" -f "$MIG" >/tmp/crm-deal-page-re.out
sam_back=$(meet "$SAM")
[[ "$(meet "$QUINN")" == "[]" ]] || { echo "FAIL re-apply quinn"; exit 1; }
grep -q 'Lender call' <<<"$sam_back" || { echo "FAIL re-apply sam: $sam_back"; exit 1; }
echo "apply, rollback, re-apply ok"

echo "scale database"
prepare "$SCALE"
"${PSQL[@]}" -d "$SCALE" -c "
insert into public.crm_leads (id, owner_id, first_name, last_name)
select gen_random_uuid(), '$SAM', 'Lead', g::text from generate_series(1, 110000) g;
insert into public.crm_activities (entity, entity_id, kind, subject, created_by)
select 'lead', id, 'task', 'Task', owner_id from public.crm_leads order by id limit 15000;
analyze public.crm_leads;
analyze public.crm_activities;
"
time_q() {
  local label="$1" uid="$2" sql="$3"
  local out
  out=$(q_as "$SCALE" "$uid" "select set_config('jn.t0', clock_timestamp()::text, true); ${sql}; select round(extract(epoch from clock_timestamp() - current_setting('jn.t0')::timestamptz) * 1000)::int;")
  echo "$label $(echo "$out" | tail -n 1) ms"
}
"${PSQL[@]}" -d "$SCALE" -c "grant select on public.deals, public.profiles, public.deal_participants, public.deal_sales_people, public.contacts, public.crm_leads, public.crm_accounts, public.crm_opportunities to authenticated;"
echo "before one-deal reads"
for n in 222 2000 10000; do
  have=$("${PSQL[@]}" -d "$SCALE" -tAc "select count(*) from public.deals where file_number like 'F%'")
  have=${have//[[:space:]]/}
  need=$((n - have))
  if (( need > 0 )); then
    "${PSQL[@]}" -d "$SCALE" -c "insert into public.deals (id, file_number) select gen_random_uuid(), 'F' || g from generate_series(${have} + 1, ${n}) g;"
  fi
  have=$("${PSQL[@]}" -d "$SCALE" -tAc "select count(*) from public.deals where file_number like 'F%'")
  echo "deals now $have (asked $n)"
  "${PSQL[@]}" -d "$SCALE" -c "analyze public.deals;" >/dev/null
  DEAL_ID=$("${PSQL[@]}" -d "$SCALE" -tAc "select id from public.deals where file_number = 'F1'")
  time_q "before all-deals visible at $n" "$SUE" "select count(*) from public.deals g where private.crm_deal_visible(g.id)"
  time_q "before visible-id list at $n" "$SUE" "select count(*) from private.crm_visible_deal_ids()"
  time_q "before insert note at $n" "$SUE" "insert into public.crm_activities (entity, entity_id, kind, subject, body, status) values ('deal', '$DEAL_ID', 'note', 'Saved note', 'Saved note', 'done')"
  time_q "before insert task at $n" "$SUE" "insert into public.crm_activities (entity, entity_id, kind, subject, body, status, due_date) values ('deal', '$DEAL_ID', 'task', 'Saved task', 'Call', 'Not Started', current_date)"
  time_q "before update task at $n" "$SUE" "update public.crm_activities set subject = 'Saved task again' where id = (select id from public.crm_activities where entity = 'deal' and kind = 'task' order by created_at desc limit 1)"
  time_q "before note-file guard at $n" "$SUE" "insert into public.crm_attachments (entity, entity_id, name, storage_path) values ('lead', (select id from public.crm_leads limit 1), 'a.txt', 'files/a.txt')"
done

echo "migration wall clock"
mig_t0=$(date +%s%3N)
"${PSQL[@]}" -d "$SCALE" -f "$MIG" >/tmp/crm-deal-page-scale-mig.out
mig_t1=$(date +%s%3N)
echo "migration_elapsed_ms $((mig_t1 - mig_t0))"

echo "after one-deal reads"
for n in 10000 2000 222; do
  "${PSQL[@]}" -d "$SCALE" -c "delete from public.deals where file_number like 'F%' and id not in (select id from public.deals where file_number like 'F%' order by file_number limit ${n});" >/dev/null
  have=$("${PSQL[@]}" -d "$SCALE" -tAc "select count(*) from public.deals where file_number like 'F%'")
  echo "deals now $have (asked $n)"
  "${PSQL[@]}" -d "$SCALE" -c "analyze public.deals;" >/dev/null
  DEAL_ID=$("${PSQL[@]}" -d "$SCALE" -tAc "select id from public.deals where file_number = 'F1'")
  time_q "after one deal at $n" "$SUE" "select public.crm_deal_one('$DEAL_ID')->>'id'"
  time_q "after one order field at $n" "$SUE" "select public.crm_deal_order_field('$DEAL_ID')->>'id'"
  time_q "after invited meetings at $n" "$SUE" "select public.crm_invited_meetings('deal', '$DEAL_ID')"
  time_q "after insert note at $n" "$SUE" "insert into public.crm_activities (entity, entity_id, kind, subject, body, status) values ('deal', '$DEAL_ID', 'note', 'Saved note', 'Saved note', 'done')"
  time_q "after insert task at $n" "$SUE" "insert into public.crm_activities (entity, entity_id, kind, subject, body, status, due_date) values ('deal', '$DEAL_ID', 'task', 'Saved task', 'Call', 'Not Started', current_date)"
  time_q "after update task at $n" "$SUE" "update public.crm_activities set subject = 'Saved task again' where id = (select id from public.crm_activities where entity = 'deal' and kind = 'task' order by created_at desc limit 1)"
  time_q "after open one deal activities at $n" "$SUE" "select count(*) from public.crm_activities where entity = 'deal' and entity_id = '$DEAL_ID'"
done
quinn_meet=$(q_as "$SCALE" "$QUINN" "select public.crm_invited_meetings('deal', '$DEAL_ID')")
[[ "$quinn_meet" == "[]" ]] || { echo "FAIL scale quinn saw a deal meeting: $quinn_meet"; exit 1; }

echo "sha256 migration $(sha256sum "$MIG" | awk '{print $1}')"
echo "sha256 rollback $(sha256sum "$RB" | awk '{print $1}')"
echo "crm deal page sql passed"
