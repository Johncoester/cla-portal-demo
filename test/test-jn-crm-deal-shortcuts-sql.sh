#!/bin/bash
# JN-CRM-DEAL-SHORTCUTS-1. Disposable local Postgres only. Does not connect to TEST or production.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_jn_deal_$$"
SCALE="cla_jn_deal_scale_$$"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q)
MIG="$ROOT/supabase/migrations/20261203013000_crm_deal_related.sql"
RB="$ROOT/supabase/rollbacks/20261203013000_crm_deal_related.sql"
HARNESS="$ROOT/test/sql/jn-crm-deal-shortcuts-harness.sql"
# postgres must be able to read the SQL files
chmod a+rX "$ROOT" "$ROOT/supabase" "$ROOT/supabase/migrations" "$ROOT/supabase/rollbacks" "$ROOT/test" "$ROOT/test/sql" "$MIG" "$RB" "$HARNESS" || true

cleanup() {
  sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true
  sudo -u postgres psql -d postgres -c "drop database if exists \"$SCALE\";" >/dev/null 2>&1 || true
}
trap cleanup EXIT

SAM=a3333333-3333-4333-8333-333333333333
QUINN=a4444444-4444-4444-8444-444444444444
ADA=a1111111-1111-4111-8111-111111111111
PAT=a2222222-2222-4222-8222-222222222222
OLIVE=a5555555-5555-4555-8555-555555555555
SUE=a6666666-6666-4666-8666-666666666666
DEAL=b1111111-1111-4111-8111-111111111111
DEAL2=b2222222-2222-4222-8222-222222222222
NOTE=d4444444-4444-4444-8444-444444444444
FILE=e4444444-4444-4444-8444-444444444444
ATT=e5555555-5555-4555-8555-555555555555

count_as() {
  local db="$1" uid="$2" q="$3"
  "${PSQL[@]}" -d "$db" -tAc "set request.jwt.claim.sub to '${uid}'; set role authenticated; ${q}"
}
expect_fail() {
  local db="$1" uid="$2" q="$3" needle="$4"
  set +e
  local out
  out=$("${PSQL[@]}" -d "$db" -c "set request.jwt.claim.sub to '${uid}'; set role authenticated; ${q}" 2>&1)
  local code=$?
  set -e
  if [[ $code -eq 0 ]]; then echo "FAIL expected an error for: $q"; echo "$out"; exit 1; fi
  if ! grep -q "$needle" <<<"$out"; then echo "FAIL error did not mention [$needle]"; echo "$out"; exit 1; fi
}
snap() {
  local db="$1"
  echo "samL=$(count_as "$db" "$SAM" "select count(*) from public.crm_activities where entity='lead'") samC=$(count_as "$db" "$SAM" "select count(*) from public.crm_activities where entity='contact'") samA=$(count_as "$db" "$SAM" "select count(*) from public.crm_activities where entity='account'") quinnL=$(count_as "$db" "$QUINN" "select count(*) from public.crm_activities where entity='lead'") adaL=$(count_as "$db" "$ADA" "select count(*) from public.crm_activities where entity='lead'") oliveL=$(count_as "$db" "$OLIVE" "select count(*) from public.crm_activities where entity='lead'") samF=$(count_as "$db" "$SAM" "select count(*) from public.crm_attachments where entity='lead'") quinnF=$(count_as "$db" "$QUINN" "select count(*) from public.crm_attachments where entity='lead'")"
}

echo "role database"
"${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\";"
"${PSQL[@]}" -d postgres -c "create database \"$DB\";"
"${PSQL[@]}" -d "$DB" -f "$HARNESS" >/tmp/jn-deal-harness.out

set +e
before_ins=$("${PSQL[@]}" -d "$DB" -c "insert into public.crm_activities (entity, entity_id, kind, subject) values ('deal', '$DEAL', 'note', 'too soon');" 2>&1)
before_code=$?
set -e
if [[ $before_code -eq 0 ]]; then echo "FAIL a deal activity was accepted before the migration"; exit 1; fi
grep -q 'crm_activities_entity_check' <<<"$before_ins"

BEFORE="$(snap "$DB")"
follow_n() {
  local db="$1" uid="$2" owner="$3" all="$4" entity="$5"
  count_as "$db" "$uid" "select count(*) from jsonb_array_elements(public.crm_follow_ups(${owner}, 'open', ${all})) e where e->>'entity' = '${entity}'"
}
FOLLOW_BEFORE="qL=$(follow_n "$DB" "$QUINN" null true lead) qC=$(follow_n "$DB" "$QUINN" null true contact) sL=$(follow_n "$DB" "$SAM" null true lead) sC=$(follow_n "$DB" "$SAM" null true contact)"
echo "follow-ups before $FOLLOW_BEFORE"
echo "before $BEFORE"

"${PSQL[@]}" -d "$DB" -f "$MIG" >/tmp/jn-deal-migrate.out

seed_deal() {
  local db="$1"
  "${PSQL[@]}" -d "$db" -c "set request.jwt.claim.sub to '${SAM}'; set role authenticated;
    insert into public.crm_activities (id, entity, entity_id, kind, subject, body, created_by)
      values ('$NOTE', 'deal', '$DEAL', 'note', 'Deal note', 'Called the lender', '$SAM');
    insert into public.crm_activities (entity, entity_id, kind, subject, body, owner_id, created_by)
      values ('deal', '$DEAL', 'task', 'Call the lender', 'Open task', '$SAM', '$SAM');
    insert into public.crm_attachments (id, entity, entity_id, note_id, name, storage_path, uploaded_by)
      values ('$FILE', 'deal', '$DEAL', '$NOTE', 'lender.txt', 'notes/deal/$DEAL/$NOTE/$FILE/lender.txt', '$SAM');
    insert into public.crm_attachments (id, entity, entity_id, name, storage_path, uploaded_by)
      values ('$ATT', 'deal', '$DEAL', 'record.pdf', 'files/deal/$DEAL/record.pdf', '$SAM');"
}

check_roles() {
  local db="$1"
  local sam_note quinn_note pat_note ada_note olive_note sam_file quinn_file sam_other
  sam_note=$(count_as "$db" "$SAM" "select count(*) from public.crm_activities where entity='deal' and entity_id='$DEAL'")
  quinn_note=$(count_as "$db" "$QUINN" "select count(*) from public.crm_activities where entity='deal' and entity_id='$DEAL'")
  pat_note=$(count_as "$db" "$PAT" "select count(*) from public.crm_activities where entity='deal' and entity_id='$DEAL'")
  ada_note=$(count_as "$db" "$ADA" "select count(*) from public.crm_activities where entity='deal' and entity_id='$DEAL'")
  olive_note=$(count_as "$db" "$OLIVE" "select count(*) from public.crm_activities where entity='deal' and entity_id='$DEAL'")
  sam_file=$(count_as "$db" "$SAM" "select count(*) from public.crm_attachments where entity='deal' and entity_id='$DEAL'")
  quinn_file=$(count_as "$db" "$QUINN" "select count(*) from public.crm_attachments where entity='deal' and entity_id='$DEAL'")
  sam_other=$(count_as "$db" "$SAM" "select count(*) from public.crm_activities where id='$NOTE' and entity_id='$DEAL2'")
  [[ "$sam_note" == "2" ]] || { echo "FAIL Sam should see the deal note and task ($sam_note)"; exit 1; }
  [[ "$sam_file" == "2" ]] || { echo "FAIL Sam should see the deal files ($sam_file)"; exit 1; }
  [[ "$quinn_note" == "0" && "$quinn_file" == "0" ]] || { echo "FAIL Quinn can see a deal they are not on ($quinn_note $quinn_file)"; exit 1; }
  local quinn_tasks quinn_board sam_tasks
  quinn_tasks=$(count_as "$db" "$QUINN" "select count(*) from public.crm_activities where kind='task' and entity='deal'")
  quinn_board=$(count_as "$db" "$QUINN" "select count(*) from public.crm_activities where kind='task'")
  sam_tasks=$(count_as "$db" "$SAM" "select count(*) from public.crm_activities where kind='task'")
  [[ "$quinn_tasks" == "0" && "$quinn_board" == "1" ]] || { echo "FAIL Quinn's task list includes a deal task ($quinn_tasks board $quinn_board)"; exit 1; }
  [[ "$sam_tasks" == "2" ]] || { echo "FAIL Sam should see the lead task and the deal task ($sam_tasks)"; exit 1; }
  [[ "$pat_note" == "2" ]] || { echo "FAIL the processor should see the deal ($pat_note)"; exit 1; }
  [[ "$ada_note" == "2" ]] || { echo "FAIL the admin should see the deal ($ada_note)"; exit 1; }
  [[ "$olive_note" == "0" ]] || { echo "FAIL a non-staff person can see the deal ($olive_note)"; exit 1; }
  [[ "$sam_other" == "0" ]] || { echo "FAIL the note was stored on the wrong deal"; exit 1; }
  expect_fail "$db" "$QUINN" "insert into public.crm_activities (entity, entity_id, kind, subject, created_by) values ('deal', '$DEAL', 'note', 'nope', '$QUINN');" "row-level security"
  expect_fail "$db" "$OLIVE" "insert into public.crm_activities (entity, entity_id, kind, subject, created_by) values ('deal', '$DEAL', 'note', 'nope', '$OLIVE');" "row-level security"
  expect_fail "$db" "$QUINN" "insert into public.crm_attachments (entity, entity_id, name, storage_path, uploaded_by) values ('deal', '$DEAL', 'x.txt', 'files/x.txt', '$QUINN');" "row-level security"
  set +e
  anon_out=$("${PSQL[@]}" -d "$db" -c "set role anon; select count(*) from public.crm_activities;" 2>&1)
  anon_code=$?
  set -e
  [[ $anon_code -ne 0 ]] || { echo "FAIL anon could read activities"; exit 1; }
  grep -q 'permission denied' <<<"$anon_out"
  "${PSQL[@]}" -d "$db" -c "insert into private.view_as_sessions (actor_id, target_id, expires_at) values ('$SUE', '$SAM', now() + interval '1 hour');"
  local view_note
  view_note=$(count_as "$db" "$SUE" "select count(*) from public.crm_activities where entity='deal' and entity_id='$DEAL'")
  [[ "$view_note" == "2" ]] || { echo "FAIL view-as could not see the deal ($view_note)"; exit 1; }
  expect_fail "$db" "$SUE" "insert into public.crm_activities (entity, entity_id, kind, subject, created_by) values ('deal', '$DEAL', 'note', 'while viewing', '$SUE');" "View as is read-only"
  "${PSQL[@]}" -d "$db" -c "delete from private.view_as_sessions;"
  local after q_all q_own s_all p_all a_all follow_after
  q_all=$(follow_n "$db" "$QUINN" null true deal)
  q_own=$(follow_n "$db" "$QUINN" "'$SAM'" false deal)
  s_all=$(follow_n "$db" "$SAM" null true deal)
  p_all=$(follow_n "$db" "$PAT" null true deal)
  a_all=$(follow_n "$db" "$ADA" null true deal)
  [[ "$q_all" == "0" && "$q_own" == "0" ]] || { echo "FAIL Quinn's follow-ups include a deal task (all $q_all owner $q_own)"; exit 1; }
  [[ "$s_all" == "1" && "$p_all" == "1" && "$a_all" == "1" ]] || { echo "FAIL a person on the deal cannot see it in follow-ups ($s_all $p_all $a_all)"; exit 1; }
  follow_after="qL=$(follow_n "$db" "$QUINN" null true lead) qC=$(follow_n "$db" "$QUINN" null true contact) sL=$(follow_n "$db" "$SAM" null true lead) sC=$(follow_n "$db" "$SAM" null true contact)"
  [[ "$follow_after" == "$FOLLOW_BEFORE" ]] || { echo "FAIL lead or client follow-ups changed"; echo "before $FOLLOW_BEFORE"; echo "after  $follow_after"; exit 1; }
  after="$(snap "$db")"
  [[ "$after" == "$BEFORE" ]] || { echo "FAIL lead, client or company visibility changed"; echo "before $BEFORE"; echo "after  $after"; exit 1; }
}

seed_deal "$DB"
check_roles "$DB"
echo "roles after apply ok"

"${PSQL[@]}" -d "$DB" -f "$RB" >/tmp/jn-deal-rollback.out
set +e
rb_ins=$("${PSQL[@]}" -d "$DB" -c "insert into public.crm_activities (entity, entity_id, kind, subject) values ('deal', '$DEAL', 'note', 'after rollback');" 2>&1)
rb_code=$?
set -e
[[ $rb_code -ne 0 ]] || { echo "FAIL rollback still accepts a deal activity"; exit 1; }
grep -q 'crm_activities_entity_check' <<<"$rb_ins"
vis_md5=$("${PSQL[@]}" -d "$DB" -tAc "select md5(prosrc) from pg_proc where oid = 'private.crm_entity_visible(text,uuid)'::regprocedure")
guard_md5=$("${PSQL[@]}" -d "$DB" -tAc "select md5(prosrc) from pg_proc where oid = 'private.crm_note_file_guard()'::regprocedure")
[[ "$vis_md5" == "ee567364afe251645b8274d2c89c16ff" ]] || { echo "FAIL rollback visibility md5 $vis_md5"; exit 1; }
[[ "$guard_md5" == "ff4a5c73b870772f4b0fe915fbf2a9be" ]] || { echo "FAIL rollback guard md5 $guard_md5"; exit 1; }
AFTER_RB="$(snap "$DB")"
[[ "$AFTER_RB" == "$BEFORE" ]] || { echo "FAIL rollback changed lead, client or company visibility"; echo "$AFTER_RB"; exit 1; }

"${PSQL[@]}" -d "$DB" -f "$MIG" >/tmp/jn-deal-reapply.out
seed_deal "$DB"
check_roles "$DB"
echo "apply, rollback, re-apply ok"

echo "scale database"
"${PSQL[@]}" -d postgres -c "drop database if exists \"$SCALE\";"
"${PSQL[@]}" -d postgres -c "create database \"$SCALE\";"
"${PSQL[@]}" -d "$SCALE" -f "$HARNESS" >/tmp/jn-deal-scale-harness.out
"${PSQL[@]}" -d "$SCALE" -c "
insert into public.crm_leads (id, owner_id, first_name, last_name)
select gen_random_uuid(), '$SAM', 'Lead', g::text from generate_series(1, 110000) g;
insert into public.crm_activities (entity, entity_id, kind, subject, created_by)
select 'lead', id, 'note', 'Note', owner_id from public.crm_leads;
insert into public.crm_activities (entity, entity_id, kind, subject, created_by)
select 'lead', id, 'task', 'Task', owner_id from public.crm_leads order by id limit 15000;
insert into public.crm_attachments (entity, entity_id, name, storage_path, uploaded_by)
select 'lead', id, 'a.txt', 'files/' || id::text || '.txt', owner_id from public.crm_leads order by id limit 25000;
insert into public.deals (id, file_number)
select gen_random_uuid(), 'F' || g from generate_series(1, 10000) g;
analyze public.crm_activities;
analyze public.crm_attachments;
analyze public.crm_leads;
analyze public.deals;
"
LEAD_ID=$("${PSQL[@]}" -d "$SCALE" -tAc "select id from public.crm_leads where last_name = '1' limit 1")

time_select() {
  local label="$1" uid="$2" q="$3"
  local out
  out=$("${PSQL[@]}" -d "$SCALE" -tAc "set request.jwt.claim.sub to '${uid}'; set role authenticated; select set_config('jn.t0', clock_timestamp()::text, true); ${q}; select round(extract(epoch from clock_timestamp() - current_setting('jn.t0')::timestamptz) * 1000)::int;")
  echo "$label $(echo "$out" | tail -n 1) ms"
}

echo "before staff/non-staff"
time_select "before staff lead activity" "$SAM" "select count(*) from public.crm_activities where entity = 'lead' and entity_id = '$LEAD_ID'"
time_select "before non-staff lead activity" "$OLIVE" "select count(*) from public.crm_activities where entity = 'lead' and entity_id = '$LEAD_ID'"
time_select "before staff task list" "$SAM" "select count(*) from public.crm_activities where kind = 'task'"
time_select "before non-staff task list" "$OLIVE" "select count(*) from public.crm_activities where kind = 'task'"
time_select "before staff lead file" "$SAM" "select count(*) from public.crm_attachments where entity = 'lead' and entity_id = '$LEAD_ID'"
time_select "before non-staff lead file" "$OLIVE" "select count(*) from public.crm_attachments where entity = 'lead' and entity_id = '$LEAD_ID'"

echo "migration wall clock"
mig_t0=$(date +%s%3N)
"${PSQL[@]}" -d "$SCALE" -f "$MIG" >/tmp/jn-deal-scale-migrate.out
mig_t1=$(date +%s%3N)
echo "migration_elapsed_ms $((mig_t1 - mig_t0))"

time_follow() {
  local label="$1" uid="$2" q="$3"
  time_select "$label" "$uid" "$q"
}
echo "follow-ups by deal-task count"
for n in 222 2000 10000; do
  have=$("${PSQL[@]}" -d "$SCALE" -tAc "select count(*) from public.crm_activities where entity = 'deal' and kind = 'task'")
  need=$((n - have))
  if (( need > 0 )); then
    "${PSQL[@]}" -d "$SCALE" -c "
    insert into public.crm_activities (entity, entity_id, kind, subject, created_by)
    select 'deal', id, 'task', 'Deal task', '$SAM' from public.deals d
    where d.id <> '$DEAL'
      and not exists (select 1 from public.crm_activities a where a.entity = 'deal' and a.entity_id = d.id and a.kind = 'task')
    order by d.id limit ${need};
    "
  fi
  have=$("${PSQL[@]}" -d "$SCALE" -tAc "select count(*) from public.crm_activities where entity = 'deal' and kind = 'task'")
  echo "deal tasks now $have (asked $n)"
  "${PSQL[@]}" -d "$SCALE" -c "analyze public.crm_activities;" >/dev/null
  time_follow "follow-ups quinn own at $n" "$QUINN" "select octet_length(public.crm_follow_ups(null, 'open', false)::text)"
  time_follow "follow-ups admin all at $n" "$ADA" "select octet_length(public.crm_follow_ups(null, 'open', true)::text)"
  time_follow "follow-ups quinn all at $n" "$QUINN" "select octet_length(public.crm_follow_ups(null, 'open', true)::text)"
done
echo "explain quinn own follow-ups"
"${PSQL[@]}" -d "$SCALE" -c "set request.jwt.claim.sub to '${QUINN}'; set role authenticated; explain select public.crm_follow_ups(null, 'open', false);"
echo "explain quinn own inner filter"
"${PSQL[@]}" -d "$SCALE" -c "explain (analyze, buffers) select * from public.crm_activities where kind = 'task' and status <> 'Completed' and owner_id = '${QUINN}' offset 0;"

echo "after staff/non-staff"
"${PSQL[@]}" -d "$SCALE" -c "
insert into public.deal_sales_people (deal_id, sales_id)
select a.entity_id, '$SAM' from public.crm_activities a
where a.entity = 'deal' and a.kind = 'task'
  and not exists (select 1 from public.deal_sales_people s where s.deal_id = a.entity_id and s.sales_id = '$SAM')
limit 1;
analyze public.crm_activities;
"
DEAL_ID=$("${PSQL[@]}" -d "$SCALE" -tAc "select s.deal_id from public.deal_sales_people s where s.sales_id = '$SAM' and s.deal_id <> '$DEAL' limit 1")
time_select "after staff lead activity" "$SAM" "select count(*) from public.crm_activities where entity = 'lead' and entity_id = '$LEAD_ID'"
time_select "after non-staff lead activity" "$OLIVE" "select count(*) from public.crm_activities where entity = 'lead' and entity_id = '$LEAD_ID'"
time_select "after staff deal activity" "$SAM" "select count(*) from public.crm_activities where entity = 'deal' and entity_id = '$DEAL_ID'"
time_select "after quinn deal activity" "$QUINN" "select count(*) from public.crm_activities where entity = 'deal' and entity_id = '$DEAL_ID'"
time_select "after admin task list" "$ADA" "select count(*) from public.crm_activities where kind = 'task'"
time_select "after sam task list" "$SAM" "select count(*) from public.crm_activities where kind = 'task'"
time_select "after non-staff task list" "$OLIVE" "select count(*) from public.crm_activities where kind = 'task'"
time_select "after quinn task list" "$QUINN" "select count(*) from public.crm_activities where kind = 'task'"
time_select "after staff lead file" "$SAM" "select count(*) from public.crm_attachments where entity = 'lead' and entity_id = '$LEAD_ID'"
time_select "after non-staff lead file" "$OLIVE" "select count(*) from public.crm_attachments where entity = 'lead' and entity_id = '$LEAD_ID'"

echo "explain admin task list"
"${PSQL[@]}" -d "$SCALE" -c "set request.jwt.claim.sub to '${ADA}'; set role authenticated; explain (analyze, buffers) select count(*) from public.crm_activities where kind = 'task';"
TASK_PLAN=$("${PSQL[@]}" -d "$SCALE" -tAc "set request.jwt.claim.sub to '${ADA}'; set role authenticated; explain (analyze) select count(*) from public.crm_activities where kind = 'task';")
if ! grep -q 'crm_deal_visible' <<<"$TASK_PLAN"; then echo "FAIL the task list does not check each deal row"; echo "$TASK_PLAN"; exit 1; fi
if grep -q 'crm_visible_deal_ids' <<<"$TASK_PLAN"; then echo "FAIL the task list still scans every visible deal"; echo "$TASK_PLAN"; exit 1; fi
if grep -q 'hashed SubPlan' <<<"$TASK_PLAN"; then echo "FAIL the task list still hashes a deal list"; echo "$TASK_PLAN"; exit 1; fi

# Put the checks back, then time the same ALTER the migration uses, with a read running during VALIDATE.
"${PSQL[@]}" -d "$SCALE" -c "
delete from public.crm_activities where entity = 'deal';
alter table public.crm_activities drop constraint crm_activities_entity_check;
alter table public.crm_activities add constraint crm_activities_entity_check
  check (entity in ('lead', 'contact', 'account', 'opportunity')) not valid;
alter table public.crm_activities validate constraint crm_activities_entity_check;
alter table public.crm_attachments drop constraint crm_attachments_entity_check;
alter table public.crm_attachments add constraint crm_attachments_entity_check
  check (entity in ('lead', 'contact', 'account', 'template', 'email')) not valid;
alter table public.crm_attachments validate constraint crm_attachments_entity_check;
"

echo "alter split (lock vs validate)"
"${PSQL[@]}" -d "$SCALE" -c "
create table public.jn_timing (step text primary key, at timestamptz not null default clock_timestamp());
insert into public.jn_timing (step) values ('act_drop_start');
alter table public.crm_activities drop constraint crm_activities_entity_check;
insert into public.jn_timing (step) values ('act_not_valid_start');
alter table public.crm_activities add constraint crm_activities_entity_check
  check (entity in ('lead', 'contact', 'account', 'opportunity', 'deal')) not valid;
insert into public.jn_timing (step) values ('act_validate_start');
"
# A read during VALIDATE. SHARE UPDATE EXCLUSIVE does not block it.
"${PSQL[@]}" -d "$SCALE" -c "
insert into public.jn_timing (step) values ('act_validate_go');
alter table public.crm_activities validate constraint crm_activities_entity_check;
insert into public.jn_timing (step) values ('act_validate_done');
" >/tmp/jn-deal-validate.out &
READ_PID=$!
sleep 0.05
"${PSQL[@]}" -d "$SCALE" -c "select count(*) from public.crm_activities where entity = 'lead' and entity_id = '$LEAD_ID';" >/tmp/jn-deal-concurrent-read.out
wait "$READ_PID"
"${PSQL[@]}" -d "$SCALE" -c "
alter table public.crm_attachments drop constraint crm_attachments_entity_check;
insert into public.jn_timing (step) values ('att_not_valid_start');
alter table public.crm_attachments add constraint crm_attachments_entity_check
  check (entity in ('lead', 'contact', 'account', 'template', 'email', 'deal')) not valid;
insert into public.jn_timing (step) values ('att_validate_start');
alter table public.crm_attachments validate constraint crm_attachments_entity_check;
insert into public.jn_timing (step) values ('att_validate_done');
"
wait "$READ_PID"
"${PSQL[@]}" -d "$SCALE" -c "
select step, round(extract(epoch from (at - first_value(at) over (order by at))) * 1000)::int as ms_from_start
from public.jn_timing order by at;
"

echo "explain staff lead activity"
"${PSQL[@]}" -d "$SCALE" -c "set request.jwt.claim.sub to '${SAM}'; set role authenticated; explain (analyze, buffers) select count(*) from public.crm_activities where entity = 'lead' and entity_id = '$LEAD_ID';"
echo "explain non-staff lead activity"
"${PSQL[@]}" -d "$SCALE" -c "set request.jwt.claim.sub to '${OLIVE}'; set role authenticated; explain (analyze, buffers) select count(*) from public.crm_activities where entity = 'lead' and entity_id = '$LEAD_ID';"
echo "explain staff attachment"
"${PSQL[@]}" -d "$SCALE" -c "set request.jwt.claim.sub to '${SAM}'; set role authenticated; explain (analyze, buffers) select count(*) from public.crm_attachments where entity = 'lead' and entity_id = '$LEAD_ID';"

PLAN=$("${PSQL[@]}" -d "$SCALE" -tAc "set request.jwt.claim.sub to '${SAM}'; set role authenticated; explain select count(*) from public.crm_activities where entity = 'lead' and entity_id = '$LEAD_ID';")
if grep -q 'Nested Loop' <<<"$PLAN"; then echo "FAIL explain nested a loop"; echo "$PLAN"; exit 1; fi
if ! grep -q 'Index' <<<"$PLAN"; then echo "FAIL explain did not use an index"; echo "$PLAN"; exit 1; fi

echo "sha256 migration $(sha256sum "$MIG" | awk '{print $1}')"
echo "sha256 rollback $(sha256sum "$RB" | awk '{print $1}')"
echo "jn crm deal shortcuts sql passed"
