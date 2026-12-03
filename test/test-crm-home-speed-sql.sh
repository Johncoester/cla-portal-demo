#!/bin/bash
# CRM Home task list. Disposable local Postgres only. Does not connect to TEST or production.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_home_speed_$$"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q)
PRIOR="$ROOT/supabase/migrations/20261203013000_crm_deal_related.sql"
MIG="$ROOT/supabase/migrations/20261203080000_crm_home_task_list.sql"
RB="$ROOT/supabase/rollbacks/20261203080000_crm_home_task_list.sql"
HARNESS="$ROOT/test/sql/jn-crm-deal-shortcuts-harness.sql"
DEMO="$ROOT/test/sql/crm-home-speed-demo-body.sql"
SEED="$ROOT/test/sql/crm-home-speed-seed.sql"
chmod a+rX "$ROOT" "$ROOT/supabase" "$ROOT/supabase/migrations" "$ROOT/supabase/rollbacks" "$ROOT/test" "$ROOT/test/sql" "$PRIOR" "$MIG" "$RB" "$HARNESS" "$DEMO" "$SEED" || true

cleanup() { sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true; }
trap cleanup EXIT

SAM=a3333333-3333-4333-8333-333333333333
QUINN=a4444444-4444-4444-8444-444444444444
ADA=a1111111-1111-4111-8111-111111111111
DEMO_USER=a7777777-7777-4777-8777-777777777777
DEAL=b1111111-1111-4111-8111-111111111111
DEMO_DEAL=b3333333-3333-4333-8333-333333333333

count_as() {
  "${PSQL[@]}" -d "$DB" -tAc "set request.jwt.claim.sub to '$1'; set role authenticated; $2"
}
time_as() {
  local label="$1" uid="$2" q="$3"
  local out
  out=$("${PSQL[@]}" -d "$DB" -tAc "set request.jwt.claim.sub to '${uid}'; set role authenticated; select set_config('jn.t0', clock_timestamp()::text, true); ${q}; select round(extract(epoch from clock_timestamp() - current_setting('jn.t0')::timestamptz) * 1000)::int;")
  echo "$label $(echo "$out" | tail -n 1) ms"
}

echo "role database"
"${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\";"
"${PSQL[@]}" -d postgres -c "create database \"$DB\";"
"${PSQL[@]}" -d "$DB" -f "$HARNESS" >/tmp/home-speed-harness.out
"${PSQL[@]}" -d "$DB" -f "$PRIOR" >/tmp/home-speed-prior.out
"${PSQL[@]}" -d "$DB" -f "$DEMO" >/tmp/home-speed-demo.out
"${PSQL[@]}" -d "$DB" -f "$SEED" >/tmp/home-speed-seed.out
vis=$("${PSQL[@]}" -d "$DB" -tAc "select md5(prosrc) from pg_proc where oid = 'private.crm_deal_visible(uuid)'::regprocedure")
[[ "$vis" == "81e5020f9f5edf51f5513c7b288b0f9c" ]] || { echo "FAIL demo-split body md5 $vis"; exit 1; }

echo "scale rows"
"${PSQL[@]}" -d "$DB" -c "
insert into public.crm_leads (id, owner_id, first_name, last_name)
select gen_random_uuid(), '$SAM', 'Lead', g::text from generate_series(1, 110000) g;
insert into public.deals (id, file_number)
select gen_random_uuid(), 'F' || g from generate_series(1, 10000) g;
analyze public.crm_leads;
analyze public.deals;
"
echo "leads $(${PSQL[@]} -d "$DB" -tAc "select count(*) from public.crm_leads")"
echo "deals $(${PSQL[@]} -d "$DB" -tAc "select count(*) from public.deals")"

for n in 222 2000 10000; do
  have=$("${PSQL[@]}" -d "$DB" -tAc "select count(*) from public.crm_activities where entity = 'deal' and kind = 'task'")
  need=$((n - have))
  if (( need > 0 )); then
    "${PSQL[@]}" -d "$DB" -c "
    insert into public.crm_activities (entity, entity_id, kind, subject, status, owner_id, created_by)
    select 'deal', id, 'task', 'Deal task', 'Not Started', '$SAM', '$SAM' from public.deals d
    where d.is_demo = false and d.id <> '$DEAL'
      and not exists (select 1 from public.crm_activities a where a.entity = 'deal' and a.entity_id = d.id and a.kind = 'task')
    order by d.id limit ${need};"
  fi
  "${PSQL[@]}" -d "$DB" -c "analyze public.crm_activities;" >/dev/null
  echo "deal tasks now $(${PSQL[@]} -d "$DB" -tAc "select count(*) from public.crm_activities where entity = 'deal' and kind = 'task'") (asked $n)"
  time_as "before open deal at $n" "$SAM" "select count(*) from public.crm_activities where entity = 'deal' and entity_id = '$DEAL'"
  time_as "before note save at $n" "$SAM" "insert into public.crm_activities (entity, entity_id, kind, subject, status, owner_id, created_by) values ('deal', '$DEAL', 'note', 'speed note', 'done', '$SAM', '$SAM') returning 1"
  "${PSQL[@]}" -d "$DB" -c "delete from public.crm_activities where subject = 'speed note'" >/dev/null
  time_as "before own follow-ups at $n" "$ADA" "select octet_length(public.crm_follow_ups(null, 'open', false)::text)"
  time_as "before all follow-ups at $n" "$ADA" "select octet_length(public.crm_follow_ups(null, 'open', true)::text)"
done

echo "apply"
"${PSQL[@]}" -d "$DB" -f "$MIG" >/tmp/home-speed-migrate.out

quinn=$(count_as "$QUINN" "select count(*) from public.crm_activities where entity = 'deal' and kind = 'task'")
sam=$(count_as "$SAM" "select count(*) from public.crm_activities where entity = 'deal' and entity_id = '$DEAL' and kind = 'task'")
ada_demo=$(count_as "$ADA" "select count(*) from public.crm_activities where entity_id = '$DEMO_DEAL'")
demo_real=$(count_as "$DEMO_USER" "select count(*) from public.crm_activities where entity_id = '$DEAL'")
demo_own=$(count_as "$DEMO_USER" "select count(*) from public.crm_activities where entity_id = '$DEMO_DEAL'")
q_follow=$(count_as "$QUINN" "select count(*) from jsonb_array_elements(public.crm_follow_ups(null, 'open', true)) e where e->>'entity' = 'deal'")
[[ "$quinn" == "0" ]] || { echo "FAIL Quinn sees deal tasks ($quinn)"; exit 1; }
[[ "$sam" == "1" ]] || { echo "FAIL Sam cannot see the task on his deal ($sam)"; exit 1; }
[[ "$ada_demo" == "0" && "$demo_real" == "0" && "$demo_own" == "1" ]] || { echo "FAIL demo split ada_demo=$ada_demo demo_real=$demo_real demo_own=$demo_own"; exit 1; }
[[ "$q_follow" == "0" ]] || { echo "FAIL Quinn's all-owner follow-ups include a deal task ($q_follow)"; exit 1; }
page=$(count_as "$ADA" "select jsonb_array_length(public.crm_follow_ups(null, 'open', true))")
[[ "$page" == "50" ]] || { echo "FAIL the all-owner follow-up list is not a page of 50 ($page)"; exit 1; }
echo "roles ok quinn=$quinn sam=$sam page=$page"

time_after() {
  local n="$1"
  "${PSQL[@]}" -d "$DB" -c "analyze public.crm_activities;" >/dev/null
  time_as "after open deal at $n" "$SAM" "select count(*) from public.crm_activities where entity = 'deal' and entity_id = '$DEAL'"
  time_as "after note save at $n" "$SAM" "insert into public.crm_activities (entity, entity_id, kind, subject, status, owner_id, created_by) values ('deal', '$DEAL', 'note', 'speed note', 'done', '$SAM', '$SAM') returning 1"
  "${PSQL[@]}" -d "$DB" -c "delete from public.crm_activities where subject = 'speed note'" >/dev/null
  time_as "after own follow-ups at $n" "$ADA" "select octet_length(public.crm_follow_ups(null, 'open', false)::text)"
  time_as "after all follow-ups at $n" "$ADA" "select octet_length(public.crm_follow_ups(null, 'open', true)::text)"
}
time_after 10000
page_ms=$(time_as "check all follow-ups at 10000" "$ADA" "select octet_length(public.crm_follow_ups(null, 'open', true)::text)" | awk '{print $(NF-1)}')
own_ms=$(time_as "check own follow-ups at 10000" "$ADA" "select octet_length(public.crm_follow_ups(null, 'open', false)::text)" | awk '{print $(NF-1)}')
deal_ms=$(time_as "check open deal at 10000" "$SAM" "select count(*) from public.crm_activities where entity = 'deal' and entity_id = '$DEAL'" | awk '{print $(NF-1)}')
[[ "$page_ms" -lt 1000 ]] || { echo "FAIL all-owner page is ${page_ms} ms at 10k"; exit 1; }
[[ "$own_ms" -lt 50 && "$deal_ms" -lt 50 ]] || { echo "FAIL own or deal read is slow (own $own_ms deal $deal_ms)"; exit 1; }
"${PSQL[@]}" -d "$DB" -c "delete from public.crm_activities where id in (select id from public.crm_activities where entity = 'deal' and kind = 'task' and subject = 'Deal task' order by id offset 1999);"
time_after 2000
"${PSQL[@]}" -d "$DB" -c "delete from public.crm_activities where id in (select id from public.crm_activities where entity = 'deal' and kind = 'task' and subject = 'Deal task' order by id offset 221);"
time_after 222

echo "rollback"
"${PSQL[@]}" -d "$DB" -f "$RB" >/tmp/home-speed-rollback.out
back=$("${PSQL[@]}" -d "$DB" -tAc "select md5(prosrc) from pg_proc where oid = 'private.rpc_crm_follow_ups(uuid,text,boolean)'::regprocedure")
pol=$("${PSQL[@]}" -d "$DB" -tAc "select md5(coalesce(pg_get_expr(polqual, polrelid), '') || '|' || coalesce(pg_get_expr(polwithcheck, polrelid), '')) from pg_policy where polrelid = 'public.crm_activities'::regclass and polname = 'crm_acts_select'")
[[ "$back" == "3e08ef070a41f336879b8dbaa7ef4035" ]] || { echo "FAIL rollback follow-ups md5 $back"; exit 1; }
[[ "$pol" == "e2853799074ecea0d0334e2d5f1cca2c" ]] || { echo "FAIL rollback policy md5 $pol"; exit 1; }
echo "re-apply"
"${PSQL[@]}" -d "$DB" -f "$MIG" >/tmp/home-speed-reapply.out
echo "sha256 migration $(sha256sum "$MIG" | awk '{print $1}')"
echo "sha256 rollback $(sha256sum "$RB" | awk '{print $1}')"
echo "follow-ups md5 $(${PSQL[@]} -d "$DB" -tAc "select md5(prosrc) from pg_proc where oid = 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer)'::regprocedure")"
echo "policy md5 $(${PSQL[@]} -d "$DB" -tAc "select md5(coalesce(pg_get_expr(polqual, polrelid), '') || '|' || coalesce(pg_get_expr(polwithcheck, polrelid), '')) from pg_policy where polrelid = 'public.crm_activities'::regclass and polname = 'crm_acts_select'")"
echo "crm home speed sql passed"
