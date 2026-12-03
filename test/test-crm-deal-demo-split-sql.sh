#!/bin/bash
# Demo and real deals stay apart. Disposable local Postgres only.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_demo_split_$$"
SCALE="cla_demo_split_scale_$$"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q)
HARNESS="$ROOT/test/sql/jn-crm-deal-shortcuts-harness.sql"
SETUP="$ROOT/test/sql/crm-deal-page-setup.sql"
LIVE="$ROOT/test/sql/crm-deal-visible-live.sql"
PREV="$ROOT/supabase/migrations/20261203013000_crm_deal_related.sql"
PAGE="$ROOT/supabase/migrations/20261203050000_crm_deal_page_open.sql"
MIG="$ROOT/supabase/migrations/20261203060000_crm_deal_demo_split.sql"
RB="$ROOT/supabase/rollbacks/20261203060000_crm_deal_demo_split.sql"
chmod a+rX "$ROOT" "$ROOT/supabase" "$ROOT/supabase/migrations" "$ROOT/supabase/rollbacks" "$ROOT/test" "$ROOT/test/sql" \
  "$HARNESS" "$SETUP" "$LIVE" "$PREV" "$PAGE" "$MIG" "$RB" || true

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
DANA=a7777777-7777-4777-8777-777777777777
DREW=a8888888-8888-4888-8888-888888888888
REAL=b1111111-1111-4111-8111-111111111111
DEMO=b3333333-3333-4333-8333-333333333333
LEAD=c1111111-1111-4111-8111-111111111111

q_as() {
  local db="$1" uid="$2" sql="$3"
  "${PSQL[@]}" -d "$db" -tAc "set request.jwt.claim.sub to '${uid}'; set role authenticated; ${sql}"
}

prepare() {
  local db="$1"
  "${PSQL[@]}" -d postgres -c "drop database if exists \"$db\";"
  "${PSQL[@]}" -d postgres -c "create database \"$db\";"
  "${PSQL[@]}" -d "$db" -f "$HARNESS" >/tmp/crm-demo-harness.out
  "${PSQL[@]}" -d "$db" -f "$PREV" >/tmp/crm-demo-prev.out
  "${PSQL[@]}" -d "$db" -f "$SETUP" >/tmp/crm-demo-setup.out
  "${PSQL[@]}" -d "$db" -f "$PAGE" >/tmp/crm-demo-page.out
  "${PSQL[@]}" -d "$db" -f "$LIVE" >/tmp/crm-demo-live.out
}

seed_demo() {
  local db="$1"
  "${PSQL[@]}" -d "$db" -c "
  insert into public.profiles (id, email, first_name, last_name, role, is_admin, is_demo) values
    ('$DANA', 'dana.demo@example.test', 'Dana', 'Demo', 'Processor', false, true),
    ('$DREW', 'drew.demo@example.test', 'Drew', 'Demo', 'Sales Person', false, true);
  insert into public.deals (id, file_number, is_demo) values ('$DEMO', 'DEMO-1', true);
  insert into public.deal_sales_people (deal_id, sales_id) values
    ('$REAL', '$DREW'),
    ('$DEMO', '$DREW');
  set session_replication_role to replica;
  insert into public.crm_activities (id, entity, entity_id, kind, subject, body, status, owner_id, created_by, participants, starts_at) values
    ('d7777777-7777-4777-8777-777777777771', 'deal', '$REAL', 'note', 'Real note', 'Real note', 'done', '$SAM', '$SAM', '{}', null),
    ('d7777777-7777-4777-8777-777777777772', 'deal', '$REAL', 'task', 'Real task', 'Real task', 'Not Started', '$SAM', '$SAM', '{}', null),
    ('d7777777-7777-4777-8777-777777777773', 'deal', '$REAL', 'meeting', 'Real meeting', '', 'done', '$SAM', '$SAM', array['deal:$REAL'], now()),
    ('d7777777-7777-4777-8777-777777777774', 'deal', '$DEMO', 'note', 'Demo note', 'Demo note', 'done', '$DREW', '$DREW', '{}', null),
    ('d7777777-7777-4777-8777-777777777775', 'deal', '$DEMO', 'task', 'Demo task', 'Demo task', 'Not Started', '$DREW', '$DREW', '{}', null),
    ('d7777777-7777-4777-8777-777777777776', 'deal', '$DEMO', 'meeting', 'Demo meeting', '', 'done', '$DREW', '$DREW', array['deal:$DEMO'], now());
  set session_replication_role to origin;
  "
}

echo "role database"
prepare "$DB"
live_md5=$("${PSQL[@]}" -d "$DB" -tAc "select md5(prosrc) from pg_proc where oid = 'private.crm_deal_visible(uuid)'::regprocedure")
[[ "$live_md5" == "f4a3207a87afb40312b5eb82daf3d009" ]] || { echo "FAIL live visible md5 $live_md5"; exit 1; }
seed_demo "$DB"
lead_before=$(q_as "$DB" "$SAM" "select count(*) from public.crm_activities where entity = 'lead'")
lead_dana_before=$(q_as "$DB" "$DANA" "select count(*) from public.crm_activities where entity = 'lead'")
# Before the split, a demo processor can open the real deal.
before_one=$(q_as "$DB" "$DANA" "select public.crm_deal_one('$REAL')->>'fileNumber'")
[[ "$before_one" == "MD-26-97350" ]] || { echo "FAIL expected the hole before the split, got $before_one"; exit 1; }
echo "before split, a demo processor can open a real deal"

"${PSQL[@]}" -d "$DB" -f "$MIG" >/tmp/crm-demo-mig.out

one() { q_as "$DB" "$1" "select coalesce(public.crm_deal_one('$2')->>'fileNumber', 'none')"; }
field() { q_as "$DB" "$1" "select coalesce(public.crm_deal_order_field('$2')->>'id', 'none')"; }
meet() { q_as "$DB" "$1" "select public.crm_invited_meetings('deal', '$2')::text"; }
acts() { q_as "$DB" "$1" "select count(*) from public.crm_activities where entity = 'deal' and entity_id = '$2'"; }
follow_deals() { q_as "$DB" "$1" "select count(*) from jsonb_array_elements(public.crm_follow_ups(null, 'open', true)) e where e->>'entity' = 'deal'"; }

[[ "$(one "$DANA" "$REAL")" == "none" && "$(one "$DREW" "$REAL")" == "none" ]] || { echo "FAIL demo staff opened a real deal"; exit 1; }
[[ "$(one "$DANA" "$DEMO")" == "DEMO-1" && "$(one "$DREW" "$DEMO")" == "DEMO-1" ]] || { echo "FAIL demo staff missed the demo deal"; exit 1; }
[[ "$(one "$SUE" "$REAL")" == "MD-26-97350" && "$(one "$ADA" "$REAL")" == "MD-26-97350" && "$(one "$PAT" "$REAL")" == "MD-26-97350" && "$(one "$SAM" "$REAL")" == "MD-26-97350" ]] || { echo "FAIL real staff missed the real deal"; exit 1; }
[[ "$(one "$SUE" "$DEMO")" == "none" && "$(one "$ADA" "$DEMO")" == "none" && "$(one "$PAT" "$DEMO")" == "none" && "$(one "$SAM" "$DEMO")" == "none" && "$(one "$QUINN" "$DEMO")" == "none" ]] || { echo "FAIL real staff opened a demo deal"; exit 1; }
[[ "$(field "$DANA" "$REAL")" == "none" && "$(field "$SAM" "$DEMO")" == "none" && "$(field "$DANA" "$DEMO")" == "$DEMO" && "$(field "$SUE" "$REAL")" == "$REAL" ]] || { echo "FAIL order fields crossed the split"; exit 1; }
dana_real=$(meet "$DANA" "$REAL"); dana_demo=$(meet "$DANA" "$DEMO"); sam_real=$(meet "$SAM" "$REAL"); sam_demo=$(meet "$SAM" "$DEMO")
[[ "$dana_real" == "[]" && "$sam_demo" == "[]" ]] || { echo "FAIL meetings crossed the split: $dana_real $sam_demo"; exit 1; }
grep -q 'Demo meeting' <<<"$dana_demo" || { echo "FAIL demo processor missed the demo meeting: $dana_demo"; exit 1; }
grep -q 'Real meeting' <<<"$sam_real" || { echo "FAIL salesperson missed the real meeting: $sam_real"; exit 1; }
dana_real_n=$(acts "$DANA" "$REAL"); dana_demo_n=$(acts "$DANA" "$DEMO"); sam_real_n=$(acts "$SAM" "$REAL"); sam_demo_n=$(acts "$SAM" "$DEMO"); sue_demo_n=$(acts "$SUE" "$DEMO")
[[ "$dana_real_n" == "0" && "$dana_demo_n" == "3" && "$sam_real_n" == "4" && "$sam_demo_n" == "0" && "$sue_demo_n" == "0" ]] || { echo "FAIL activity counts dana real $dana_real_n demo $dana_demo_n sam real $sam_real_n demo $sam_demo_n sue demo $sue_demo_n"; exit 1; }
[[ "$(follow_deals "$DANA")" == "1" && "$(follow_deals "$SUE")" == "1" && "$(follow_deals "$DREW")" == "1" ]] || { echo "FAIL follow-ups crossed the split"; exit 1; }
# Drew is on the real deal and still must not see its task.
drew_real_tasks=$(q_as "$DB" "$DREW" "select count(*) from jsonb_array_elements(public.crm_follow_ups('$SAM', 'open', false)) e where e->>'entity' = 'deal' and e->>'subject' = 'Real task'")
[[ "$drew_real_tasks" == "0" ]] || { echo "FAIL drew saw Sam's real task"; exit 1; }
lead_after=$(q_as "$DB" "$SAM" "select count(*) from public.crm_activities where entity = 'lead'")
lead_dana_after=$(q_as "$DB" "$DANA" "select count(*) from public.crm_activities where entity = 'lead'")
[[ "$lead_after" == "$lead_before" && "$lead_dana_after" == "$lead_dana_before" ]] || { echo "FAIL lead visibility changed"; exit 1; }
contact_n=$(q_as "$DB" "$SAM" "select count(*) from public.crm_activities where entity = 'contact'")
[[ "$contact_n" == "1" ]] || { echo "FAIL contact activities changed: $contact_n"; exit 1; }
echo "roles after apply ok"

"${PSQL[@]}" -d "$DB" -f "$RB" >/tmp/crm-demo-rb.out
[[ "$(one "$DANA" "$REAL")" == "MD-26-97350" ]] || { echo "FAIL rollback still hides the real deal"; exit 1; }
"${PSQL[@]}" -d "$DB" -f "$MIG" >/tmp/crm-demo-re.out
[[ "$(one "$DANA" "$REAL")" == "none" && "$(one "$SUE" "$DEMO")" == "none" && "$(one "$DANA" "$DEMO")" == "DEMO-1" ]] || { echo "FAIL re-apply"; exit 1; }
echo "apply, rollback, re-apply ok"

echo "scale database"
prepare "$SCALE"
"${PSQL[@]}" -d "$SCALE" -c "grant select on public.deals, public.crm_activities to authenticated;"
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
echo "before demo split"
for n in 222 2000 10000; do
  have=$("${PSQL[@]}" -d "$SCALE" -tAc "select count(*) from public.deals where file_number like 'F%'")
  have=${have//[[:space:]]/}
  need=$((n - have))
  if (( need > 0 )); then
    "${PSQL[@]}" -d "$SCALE" -c "
    insert into public.deals (id, file_number) select gen_random_uuid(), 'F' || g from generate_series(${have} + 1, ${n}) g;
    insert into public.crm_activities (entity, entity_id, kind, subject, status, owner_id, created_by)
    select 'deal', id, 'task', 'Deal task', 'Not Started', '$SAM', '$SAM' from public.deals where file_number like 'F%'
      and not exists (select 1 from public.crm_activities a where a.entity = 'deal' and a.entity_id = deals.id and a.kind = 'task');
    "
  fi
  "${PSQL[@]}" -d "$SCALE" -c "analyze public.deals; analyze public.crm_activities;" >/dev/null
  DEAL_ID=$("${PSQL[@]}" -d "$SCALE" -tAc "select id from public.deals where file_number = 'F1'")
  echo "deals now $n"
  time_q "before open deal at $n" "$SUE" "select public.crm_deal_one('$DEAL_ID')->>'id'"
  time_q "before deals list at $n" "$SUE" "select count(*) from public.deals g where private.crm_deal_visible(g.id)"
  time_q "before deal activities at $n" "$SUE" "select count(*) from public.crm_activities where entity = 'deal' and entity_id = '$DEAL_ID'"
  time_q "before follow-ups at $n" "$SUE" "select octet_length(public.crm_follow_ups(null, 'open', true)::text)"
done

echo "migration wall clock"
mig_t0=$(date +%s%3N)
"${PSQL[@]}" -d "$SCALE" -f "$MIG" >/tmp/crm-demo-scale-mig.out
mig_t1=$(date +%s%3N)
echo "migration_elapsed_ms $((mig_t1 - mig_t0))"

echo "after demo split"
for n in 10000 2000 222; do
  "${PSQL[@]}" -d "$SCALE" -c "
  set session_replication_role to replica;
  delete from public.crm_activities a using public.deals d
    where a.entity = 'deal' and a.entity_id = d.id and d.file_number like 'F%'
      and d.id not in (select id from public.deals where file_number like 'F%' order by file_number limit ${n});
  delete from public.deals where file_number like 'F%'
    and id not in (select id from public.deals where file_number like 'F%' order by file_number limit ${n});
  set session_replication_role to origin;
  " >/dev/null
  "${PSQL[@]}" -d "$SCALE" -c "analyze public.deals; analyze public.crm_activities;" >/dev/null
  have=$("${PSQL[@]}" -d "$SCALE" -tAc "select count(*) from public.deals where file_number like 'F%'")
  echo "deals now ${have//[[:space:]]/} (asked $n)"
  DEAL_ID=$("${PSQL[@]}" -d "$SCALE" -tAc "select id from public.deals where file_number = 'F1'")
  time_q "after open deal at $n" "$SUE" "select public.crm_deal_one('$DEAL_ID')->>'id'"
  time_q "after deals list at $n" "$SUE" "select count(*) from public.deals g where private.crm_deal_visible(g.id)"
  time_q "after deal activities at $n" "$SUE" "select count(*) from public.crm_activities where entity = 'deal' and entity_id = '$DEAL_ID'"
  time_q "after follow-ups at $n" "$SUE" "select octet_length(public.crm_follow_ups(null, 'open', true)::text)"
done

echo "sha256 migration $(sha256sum "$MIG" | awk '{print $1}')"
echo "sha256 rollback $(sha256sum "$RB" | awk '{print $1}')"
echo "crm deal demo split sql passed"
