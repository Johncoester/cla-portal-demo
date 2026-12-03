#!/bin/bash
# All Tasks page and all-owner follow-ups. Disposable local Postgres only. Does not connect to TEST or production.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_all_tasks_$$"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q)
PRIOR="$ROOT/supabase/migrations/20261203013000_crm_deal_related.sql"
BASE="$ROOT/supabase/migrations/20261203080000_crm_home_task_list.sql"
MIG="$ROOT/supabase/migrations/20261203100000_crm_all_tasks_page.sql"
RB="$ROOT/supabase/rollbacks/20261203100000_crm_all_tasks_page.sql"
HARNESS="$ROOT/test/sql/jn-crm-deal-shortcuts-harness.sql"
DEMO="$ROOT/test/sql/crm-home-speed-demo-body.sql"
SEED="$ROOT/test/sql/crm-home-speed-seed.sql"
chmod a+rX "$ROOT" "$ROOT/supabase" "$ROOT/supabase/migrations" "$ROOT/supabase/rollbacks" "$ROOT/test" "$ROOT/test/sql" "$PRIOR" "$BASE" "$MIG" "$RB" "$HARNESS" "$DEMO" "$SEED" || true

cleanup() { sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true; }
trap cleanup EXIT

SAM=a3333333-3333-4333-8333-333333333333
QUINN=a4444444-4444-4444-8444-444444444444
ADA=a1111111-1111-4111-8111-111111111111
SUE=a6666666-6666-4666-8666-666666666666
DEMO_USER=a7777777-7777-4777-8777-777777777777
PRE=a5151515-5151-4151-8151-515151515151
MANY=a6161616-6161-4161-8161-616161616161
DEMO_PROC=a7171717-7171-4171-8171-717171717171
DEAL=b1111111-1111-4111-8111-111111111111
DEMO_DEAL=b3333333-3333-4333-8333-333333333333
declare -A MAIN_P1 MAIN_P2

count_as() { "${PSQL[@]}" -d "$DB" -tAc "set request.jwt.claim.sub to '$1'; set role authenticated; $2"; }
time_as() {
  local label="$1" uid="$2" q="$3" out
  out=$("${PSQL[@]}" -d "$DB" -tAc "set request.jwt.claim.sub to '${uid}'; set role authenticated; select set_config('jn.t0', clock_timestamp()::text, true); ${q}; select round(extract(epoch from clock_timestamp() - current_setting('jn.t0')::timestamptz) * 1000)::int;")
  echo "$label $(echo "$out" | tail -n 1) ms"
}
ms_of() { time_as "$1" "$2" "$3" | awk '{print $(NF-1)}'; }

echo "role database"
"${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\";"
"${PSQL[@]}" -d postgres -c "create database \"$DB\";"
"${PSQL[@]}" -d "$DB" -f "$HARNESS" >/tmp/all-tasks-harness.out
"${PSQL[@]}" -d "$DB" -f "$PRIOR" >/tmp/all-tasks-prior.out
"${PSQL[@]}" -d "$DB" -f "$DEMO" >/tmp/all-tasks-demo.out
"${PSQL[@]}" -d "$DB" -f "$SEED" >/tmp/all-tasks-seed.out
"${PSQL[@]}" -d "$DB" -f "$BASE" >/tmp/all-tasks-base.out
base_md5=$("${PSQL[@]}" -d "$DB" -tAc "select md5(prosrc) from pg_proc where oid = 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer)'::regprocedure")
[[ "$base_md5" == "9d657f8b14ccfbcb12611335f00119ce" ]] || { echo "FAIL base follow-ups md5 $base_md5"; exit 1; }

echo "scale rows"
"${PSQL[@]}" -d "$DB" -c "
insert into public.crm_leads (id, owner_id, first_name, last_name)
select gen_random_uuid(), '$SAM', 'Lead', g::text from generate_series(1, 110000) g;
insert into public.deals (id, file_number)
select gen_random_uuid(), 'F' || g from generate_series(1, 10000) g;
insert into public.crm_activities (entity, entity_id, kind, subject, status, due_date, owner_id, created_by)
select 'lead', id, 'task', 'Lead task', 'Not Started', date '2026-12-01', '$SAM', '$SAM'
from public.crm_leads where first_name = 'Lead' order by id limit 30;
analyze public.crm_leads; analyze public.deals; analyze public.crm_activities;
"

for n in 222 2000 10000; do
  have=$("${PSQL[@]}" -d "$DB" -tAc "select count(*) from public.crm_activities where entity = 'deal' and kind = 'task' and subject = 'Deal task'")
  need=$((n - have))
  if (( need > 0 )); then
    "${PSQL[@]}" -d "$DB" -c "
    insert into public.crm_activities (entity, entity_id, kind, subject, status, due_date, owner_id, created_by)
    select 'deal', id, 'task', 'Deal task', 'Not Started', date '2020-01-01', '$SAM', '$SAM' from public.deals d
    where d.is_demo = false and d.id <> '$DEAL'
      and not exists (select 1 from public.crm_activities a where a.entity = 'deal' and a.entity_id = d.id and a.kind = 'task' and a.subject = 'Deal task')
    order by d.id limit ${need};"
  fi
done
"${PSQL[@]}" -d "$DB" -c "analyze public.crm_activities;" >/dev/null

echo "shapes"
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 <<SQL
insert into public.profiles (id, email, first_name, last_name, role, is_admin, is_demo) values
  ('$PRE', 'pre@example.test', 'Pat', 'Prep', 'Preprocessor', false, false),
  ('$MANY', 'many@example.test', 'Max', 'Many', 'Sales Person', false, false),
  ('$DEMO_PROC', 'dproc@example.test', 'Dee', 'Proc', 'Processor', false, true);
insert into public.role_module_access (role, module, allowed) values
  ('Preprocessor', 'crm', true),
  ('Preprocessor', 'crm_all_deals', true);
insert into public.deal_sales_people (deal_id, sales_id)
select id, '$SAM' from public.deals where is_demo = false and id <> '$DEAL' order by id limit 999;
insert into public.deal_sales_people (deal_id, sales_id)
select id, '$MANY' from public.deals where is_demo = false order by id desc limit 4000;
insert into public.deals (id, file_number, is_demo)
select gen_random_uuid(), 'DPROC-' || g, true from generate_series(1, 1000) g;
insert into public.crm_activities (entity, entity_id, kind, subject, status, due_date, owner_id, created_by)
select 'deal', id, 'task', 'Demo proc task', 'Not Started', date '2026-08-01', '$DEMO_PROC', '$DEMO_PROC'
from public.deals where is_demo and file_number like 'DPROC-%';
insert into public.crm_activities (entity, entity_id, kind, subject, status, due_date, owner_id, created_by)
select 'deal', d.id, 'task', 'Prep open', 'Not Started', date '2026-06-01', '$PRE', '$PRE'
from (select id from public.deals where is_demo = false and id <> '$DEAL' order by id limit 1) d
cross join generate_series(1, 4);
insert into public.crm_activities (entity, entity_id, kind, subject, status, due_date, owner_id, created_by)
select 'deal', d.id, 'task', 'Prep done', 'Completed', date '2026-05-01', '$PRE', '$PRE'
from (select id from public.deals where is_demo = false and id <> '$DEAL' order by id limit 1) d
cross join generate_series(1, 3);
grant execute on function private.crm_deal_visible(uuid) to authenticated;
create table public.jn_page_cursor (id int primary key, c jsonb);
grant select, insert, update, delete on public.jn_page_cursor to authenticated;
analyze public.deals; analyze public.deal_sales_people; analyze public.crm_activities;
SQL

save_cursor() {
  "${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 -c "set request.jwt.claim.sub to '$1'; set role authenticated; insert into public.jn_page_cursor (id, c) select 1, jsonb_build_object('overdue', (j->-1->>'overdue')::boolean, 'due', j->-1->>'due_date', 'id', j->-1->>'id') from (select public.crm_follow_ups(null, 'open', true, 50, 0) j) s on conflict (id) do update set c = excluded.c;" >/dev/null
}

echo "main timings at 10000"
for pair in "ada $ADA" "sue $SUE" "sam $SAM" "many $MANY" "quinn $QUINN" "demo $DEMO_USER" "dproc $DEMO_PROC" "pre $PRE"; do
  who=${pair%% *}; uid=${pair#* }
  p1=$(ms_of "main p1 $who" "$uid" "select octet_length(public.crm_follow_ups(null, 'open', true, 50, 0)::text)")
  p2=$(ms_of "main p2 $who" "$uid" "select octet_length(public.crm_follow_ups(null, 'open', true, 50, 50)::text)")
  echo "main $who at 10000 page1=${p1} page2=${p2}"
  MAIN_P1[$who]=$p1
  MAIN_P2[$who]=$p2
done

echo "apply"
"${PSQL[@]}" -d "$DB" -c "alter table public.deals add column if not exists preprocessor_user_id uuid;"
"${PSQL[@]}" -d "$DB" -f "$MIG" >/tmp/all-tasks-migrate.out

quinn=$(count_as "$QUINN" "select count(*) from public.crm_activities where entity = 'deal' and kind = 'task'")
sam=$(count_as "$SAM" "select count(*) from public.crm_activities where entity = 'deal' and entity_id = '$DEAL' and kind = 'task'")
ada_demo=$(count_as "$ADA" "select count(*) from public.crm_activities where entity_id = '$DEMO_DEAL'")
demo_real=$(count_as "$DEMO_USER" "select count(*) from public.crm_activities where entity_id = '$DEAL'")
demo_own=$(count_as "$DEMO_USER" "select count(*) from public.crm_activities where entity_id = '$DEMO_DEAL'")
q_follow=$(count_as "$QUINN" "select count(*) from jsonb_array_elements(public.crm_follow_ups(null, 'all', true, 50, 0)) e where e->>'entity' = 'deal'")
[[ "$quinn" == "0" ]] || { echo "FAIL Quinn sees deal tasks ($quinn)"; exit 1; }
[[ "$sam" == "1" ]] || { echo "FAIL Sam cannot see the task on his deal ($sam)"; exit 1; }
[[ "$ada_demo" == "0" && "$demo_real" == "0" && "$demo_own" == "1" ]] || { echo "FAIL demo split ada_demo=$ada_demo demo_real=$demo_real demo_own=$demo_own"; exit 1; }
[[ "$q_follow" == "0" ]] || { echo "FAIL Quinn's all-owner page includes a deal task ($q_follow)"; exit 1; }
echo "roles ok quinn=$quinn sam=$sam"

echo "preprocessor"
ref_open=$(count_as "$PRE" "select count(*) from public.crm_activities a where a.kind = 'task' and a.status <> 'Completed' and not a.cancelled and (a.entity is distinct from 'deal' or private.crm_deal_visible(a.entity_id))")
ref_done=$(count_as "$PRE" "select count(*) from public.crm_activities a where a.kind = 'task' and a.status = 'Completed' and not a.cancelled and (a.entity is distinct from 'deal' or private.crm_deal_visible(a.entity_id))")
ref_all=$(count_as "$PRE" "select count(*) from public.crm_activities a where a.kind = 'task' and (a.entity is distinct from 'deal' or private.crm_deal_visible(a.entity_id))")
ref_own=$(count_as "$PRE" "select count(*) from public.crm_activities a where a.kind = 'task' and a.status <> 'Completed' and not a.cancelled and a.owner_id = '$PRE' and (a.entity is distinct from 'deal' or private.crm_deal_visible(a.entity_id))")
got_open=$(count_as "$PRE" "select coalesce(jsonb_array_length(public.crm_follow_ups(null, 'open', true, 0, 0)), 0)")
got_done=$(count_as "$PRE" "select coalesce(jsonb_array_length(public.crm_follow_ups(null, 'done', true, 0, 0)), 0)")
got_all=$(count_as "$PRE" "select coalesce(jsonb_array_length(public.crm_follow_ups(null, 'all', true, 0, 0)), 0)")
got_own=$(count_as "$PRE" "select coalesce(jsonb_array_length(public.crm_follow_ups(null, 'open', false, 0, 0)), 0)")
got_owner=$(count_as "$PRE" "select coalesce(jsonb_array_length(public.crm_follow_ups('$PRE', 'open', false, 0, 0)), 0)")
[[ "$got_open" == "$ref_open" && "$ref_open" -gt 100 ]] || { echo "FAIL preprocessor open got=$got_open ref=$ref_open"; exit 1; }
[[ "$got_done" == "$ref_done" && "$ref_done" -gt 0 ]] || { echo "FAIL preprocessor done got=$got_done ref=$ref_done"; exit 1; }
[[ "$got_all" == "$ref_all" ]] || { echo "FAIL preprocessor all got=$got_all ref=$ref_all"; exit 1; }
[[ "$got_own" == "$ref_own" && "$got_owner" == "$ref_own" && "$ref_own" -gt 0 ]] || { echo "FAIL preprocessor own got=$got_own owner=$got_owner ref=$ref_own"; exit 1; }
echo "preprocessor ok open=$got_open done=$got_done own=$got_own"

echo "paging sweep"
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 <<SQL
set request.jwt.claim.sub to '$ADA';
set role authenticated;
do \$sweep\$
declare
  ref jsonb;
  page jsonb;
  cursor jsonb;
  got jsonb := '[]'::jsonb;
  i int;
  n int;
  seen int;
begin
  ref := public.crm_follow_ups(null, 'done', true, 0, 0);
  n := jsonb_array_length(ref);
  cursor := null;
  for i in 1..500 loop
    page := public.crm_follow_ups(null, 'done', true, 7, 0, cursor);
    if jsonb_array_length(page) > 7 then raise exception 'page longer than 7'; end if;
    if jsonb_array_length(page) = 0 then exit; end if;
    got := got || page;
    exit when jsonb_array_length(page) < 7;
    cursor := jsonb_build_object('overdue', (page->-1->>'overdue')::boolean, 'due', page->-1->>'due_date', 'id', page->-1->>'id');
  end loop;
  if jsonb_array_length(got) is distinct from n then
    raise exception 'sweep length got % full %', jsonb_array_length(got), n;
  end if;
  for i in 0..n-1 loop
    if got->i <> ref->i then raise exception 'sweep row % differs', i; end if;
  end loop;
  select count(*) into seen from (
    select e->>'id' id from jsonb_array_elements(got) e group by 1 having count(*) > 1
  ) d;
  if seen <> 0 then raise exception 'sweep repeats %', seen; end if;
  page := public.crm_follow_ups(null, 'open', true, 50, 0);
  if jsonb_array_length(page) <> 50 then raise exception 'open page is %', jsonb_array_length(page); end if;
  cursor := jsonb_build_object('overdue', (page->-1->>'overdue')::boolean, 'due', page->-1->>'due_date', 'id', page->-1->>'id');
  if exists (
    select 1 from jsonb_array_elements(public.crm_follow_ups(null, 'open', true, 50, 0, cursor)) e
    where e->>'id' in (select x->>'id' from jsonb_array_elements(page) x)
  ) then raise exception 'page 2 repeats page 1'; end if;
end
\$sweep\$;
SQL
echo "sweep ok"

time_role() {
  local n="$1" who="$2" uid="$3"
  local p1 p2 own deal cap
  "${PSQL[@]}" -d "$DB" -c "analyze public.crm_activities;" >/dev/null
  p1=$(ms_of "all tasks p1 $who at $n" "$uid" "select octet_length(public.crm_follow_ups(null, 'open', true, 50, 0)::text)")
  save_cursor "$uid"
  p2=$(ms_of "all owners p2 $who at $n" "$uid" "select octet_length(public.crm_follow_ups(null, 'open', true, 50, 0, (select c from public.jn_page_cursor where id = 1))::text)")
  own=$(ms_of "own follow-ups $who at $n" "$uid" "select octet_length(public.crm_follow_ups(null, 'open', false)::text)")
  deal=$(ms_of "open deal $who at $n" "$uid" "select count(*) from public.crm_activities where entity = 'deal' and entity_id = '$DEAL'")
  echo "timing $who at $n page1=${p1} page2=${p2} own=${own} deal=${deal}"
  [[ "$p1" -lt 1000 && "$p2" -lt 1000 ]] || { echo "FAIL $who page is slow at $n (p1 $p1 p2 $p2)"; exit 1; }
  if [[ "$n" == "10000" && -n "${MAIN_P1[$who]:-}" ]]; then
    cap=$(( MAIN_P1[$who] + 250 ))
    [[ "$p1" -le "$cap" ]] || { echo "FAIL $who page 1 is slower than main at 10000 (now $p1 main ${MAIN_P1[$who]})"; exit 1; }
    cap=$(( MAIN_P2[$who] + 250 ))
    [[ "$p2" -le "$cap" ]] || { echo "FAIL $who page 2 is slower than main at 10000 (now $p2 main ${MAIN_P2[$who]})"; exit 1; }
  fi
  if [[ "$who" == "ada" || "$who" == "sue" ]]; then
    [[ "$own" -lt 50 && "$deal" -lt 50 ]] || { echo "FAIL $who own or deal read is slow (own $own deal $deal)"; exit 1; }
  fi
}

for n in 10000 2000 222; do
  if [[ "$n" != "10000" ]]; then
    "${PSQL[@]}" -d "$DB" -c "delete from public.crm_activities where id in (select id from public.crm_activities where entity = 'deal' and kind = 'task' and subject = 'Deal task' order by id offset $((n)));"
  fi
  time_role "$n" ada "$ADA"
  time_role "$n" sue "$SUE"
  time_role "$n" sam "$SAM"
  time_role "$n" many "$MANY"
  time_role "$n" quinn "$QUINN"
  time_role "$n" demo "$DEMO_USER"
  time_role "$n" dproc "$DEMO_PROC"
  time_role "$n" pre "$PRE"
done

echo "rollback"
"${PSQL[@]}" -d "$DB" -f "$RB" >/tmp/all-tasks-rollback.out
back=$("${PSQL[@]}" -d "$DB" -tAc "select md5(prosrc) from pg_proc where oid = 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer)'::regprocedure")
wrap=$("${PSQL[@]}" -d "$DB" -tAc "select md5(prosrc) from pg_proc where oid = 'public.crm_follow_ups(uuid,text,boolean,integer,integer)'::regprocedure")
pol=$("${PSQL[@]}" -d "$DB" -tAc "select md5(coalesce(pg_get_expr(polqual, polrelid), '') || '|' || coalesce(pg_get_expr(polwithcheck, polrelid), '')) from pg_policy where polrelid = 'public.crm_activities'::regclass and polname = 'crm_acts_select'")
[[ "$back" == "9d657f8b14ccfbcb12611335f00119ce" ]] || { echo "FAIL rollback private md5 $back"; exit 1; }
[[ "$wrap" == "db11f17c67f9f95b7a8f9184c984a9b0" ]] || { echo "FAIL rollback wrapper md5 $wrap"; exit 1; }
[[ "$pol" == "e2853799074ecea0d0334e2d5f1cca2c" ]] || { echo "FAIL rollback policy md5 $pol"; exit 1; }
echo "re-apply"
"${PSQL[@]}" -d "$DB" -f "$MIG" >/tmp/all-tasks-reapply.out
echo "sha256 migration $(sha256sum "$MIG" | awk '{print $1}')"
echo "sha256 rollback $(sha256sum "$RB" | awk '{print $1}')"
echo "follow-ups md5 $(${PSQL[@]} -d "$DB" -tAc "select md5(prosrc) from pg_proc where oid = 'private.rpc_crm_follow_ups(uuid,text,boolean,integer,integer,jsonb)'::regprocedure")"
echo "wrapper md5 $(${PSQL[@]} -d "$DB" -tAc "select md5(prosrc) from pg_proc where oid = 'public.crm_follow_ups(uuid,text,boolean,integer,integer,jsonb)'::regprocedure")"
echo "policy md5 $(${PSQL[@]} -d "$DB" -tAc "select md5(coalesce(pg_get_expr(polqual, polrelid), '') || '|' || coalesce(pg_get_expr(polwithcheck, polrelid), '')) from pg_policy where polrelid = 'public.crm_activities'::regclass and polname = 'crm_acts_select'")"
echo "crm all tasks page sql passed"
