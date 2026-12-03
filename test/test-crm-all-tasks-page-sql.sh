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
PAT=a2222222-2222-4222-8222-222222222222
STU=a8181818-8181-4181-8181-818181818181
TEA=a9191919-9191-4191-8191-919191919191
S350=a3500000-3500-4350-8350-350000000350
S400=a4000000-4000-4400-8400-400000000400
S401=a4010000-4010-4401-8401-401000000401
S450=a4500000-4500-4450-8450-450000000450
DEAL=b1111111-1111-4111-8111-111111111111
DEMO_DEAL=b3333333-3333-4333-8333-333333333333
declare -A MAIN_P1 MAIN_P2 MAIN_P0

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
  ('$DEMO_PROC', 'dproc@example.test', 'Dee', 'Proc', 'Processor', false, true),
  ('$STU', 'stu@example.test', 'Stu', 'Team', 'Sales Team', false, false),
  ('$TEA', 'tea@example.test', 'Tea', 'Team', 'Sales Team', false, false),
  ('$S350', 's350@example.test', 'Sam', '350', 'Sales Person', false, false),
  ('$S400', 's400@example.test', 'Sam', '400', 'Sales Person', false, false),
  ('$S401', 's401@example.test', 'Sam', '401', 'Sales Person', false, false),
  ('$S450', 's450@example.test', 'Sam', '450', 'Sales Person', false, false);
insert into public.deal_sales_people (deal_id, sales_id)
select id, '$S350' from public.deals where is_demo = false order by id limit 350;
insert into public.deal_sales_people (deal_id, sales_id)
select id, '$S400' from public.deals where is_demo = false order by id limit 400;
insert into public.deal_sales_people (deal_id, sales_id)
select id, '$S401' from public.deals where is_demo = false order by id limit 401;
insert into public.deal_sales_people (deal_id, sales_id)
select id, '$S450' from public.deals where is_demo = false order by id limit 450;
insert into public.deal_sales_people (deal_id, sales_id)
select id, '$TEA' from public.deals where is_demo = false order by id desc limit 450;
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

ROLES=("ada $ADA" "sue $SUE" "pat $PAT" "pre $PRE" "stu $STU" "sam $SAM" "many $MANY" "quinn $QUINN" "demo $DEMO_USER" "dproc $DEMO_PROC" "s350 $S350" "s400 $S400" "s401 $S401" "s450 $S450")
snap_shape() {
  "${PSQL[@]}" -d "$DB" -c "drop table if exists public.jn_snap_act; drop table if exists public.jn_snap_deal; drop table if exists public.jn_snap_sp; create table public.jn_snap_act as select * from public.crm_activities; create table public.jn_snap_deal as select * from public.deals; create table public.jn_snap_sp as select * from public.deal_sales_people;"
}
restore_shape() {
  "${PSQL[@]}" -d "$DB" -c "delete from public.crm_activities; delete from public.deal_sales_people; delete from public.deals; insert into public.deals select * from public.jn_snap_deal; insert into public.deal_sales_people select * from public.jn_snap_sp; insert into public.crm_activities select * from public.jn_snap_act; analyze public.deals; analyze public.deal_sales_people; analyze public.crm_activities;"
}
shrink_deals() {
  "${PSQL[@]}" -d "$DB" -c "create temp table keep as select id from public.deals where is_demo = false order by id limit $1; delete from public.crm_activities where entity = 'deal' and entity_id in (select id from public.deals where is_demo = false) and entity_id not in (select id from keep); delete from public.deal_sales_people where deal_id in (select id from public.deals where is_demo = false) and deal_id not in (select id from keep); delete from public.deals where is_demo = false and id not in (select id from keep); drop table keep; analyze public.deals; analyze public.crm_activities;"
}
time_main() {
  local tag="$1" who uid p1 p2 own
  echo "main timings at $tag"
  for pair in "${ROLES[@]}"; do
    who=${pair%% *}; uid=${pair#* }
    p1=$(ms_of "main p1 $who $tag" "$uid" "select octet_length(public.crm_follow_ups(null, 'open', true, 50, 0)::text)")
    p2=$(ms_of "main p2 $who $tag" "$uid" "select octet_length(public.crm_follow_ups(null, 'open', true, 50, 50)::text)")
    own=$(ms_of "main own $who $tag" "$uid" "select octet_length(public.crm_follow_ups(null, 'open', false)::text)")
    echo "main $who at $tag page1=${p1} page2=${p2} own=${own}"
    MAIN_P1["$tag|$who"]=$p1
    MAIN_P2["$tag|$who"]=$p2
    if [[ "$tag" == "2000deals" && "$who" == "sue" || "$tag" == "2000deals" && "$who" == "stu" || "$tag" == "2000deals" && "$who" == "s450" ]]; then
      p0=$(ms_of "main unlimited $who" "$uid" "select octet_length(public.crm_follow_ups(null, 'open', true, 0, 0)::text)")
      echo "main $who at $tag unlimited=${p0}"
      MAIN_P0["$tag|$who"]=$p0
    fi
  done
}
snap_shape
shrink_deals 222
time_main 222deals
restore_shape
shrink_deals 2000
time_main 2000deals
restore_shape
time_main 10000dense
"${PSQL[@]}" -d "$DB" -c "delete from public.crm_activities where subject in ('Deal task', 'Demo proc task') and id not in (select id from public.crm_activities where subject = 'Deal task' order by id limit 30);"
time_main 10000sparse
restore_shape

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

echo "offset walk"
for pair in "sam $SAM" "quinn $QUINN"; do
  who=${pair%% *}; uid=${pair#* }
  "${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 <<SQL
set request.jwt.claim.sub to '$uid';
set role authenticated;
do \$off\$
declare
  ref jsonb;
  page jsonb;
  got jsonb := '[]'::jsonb;
  off int := 0;
  n int;
  i int;
  seen int;
begin
  ref := public.crm_follow_ups(null, 'open', true, 0, 0);
  n := coalesce(jsonb_array_length(ref), 0);
  while off < n loop
    page := public.crm_follow_ups(null, 'open', true, 7, off);
    if coalesce(jsonb_array_length(page), 0) > 7 then raise exception '$who page longer than 7'; end if;
    if off + 7 < n and coalesce(jsonb_array_length(page), 0) <> 7 then raise exception '$who short page at %', off; end if;
    got := got || coalesce(page, '[]'::jsonb);
    off := off + 7;
  end loop;
  if coalesce(jsonb_array_length(got), 0) is distinct from n then
    raise exception '$who offset length got % full %', jsonb_array_length(got), n;
  end if;
  for i in 0..greatest(n, 1)-1 loop
    if n > 0 and got->i is distinct from ref->i then raise exception '$who offset row % differs', i; end if;
  end loop;
  select count(*) into seen from (
    select e->>'id' id from jsonb_array_elements(got) e group by 1 having count(*) > 1
  ) d;
  if seen <> 0 then raise exception '$who offset repeats %', seen; end if;
end
\$off\$;
SQL
  echo "offset walk ok $who"
done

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

echo "undated tasks and own offset"
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 -c "drop table if exists public.jn_keep_act; create table public.jn_keep_act as select * from public.crm_activities; delete from public.crm_activities;"
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 <<SQL
insert into public.crm_activities (entity, entity_id, kind, subject, status, due_date, owner_id, created_by, cancelled)
select 'lead', (select id from public.crm_leads limit 1), 'task', 'Ada overdue', 'Not Started', date '2020-01-01', '$ADA', '$ADA', false from generate_series(1, 10);
insert into public.crm_activities (entity, entity_id, kind, subject, status, due_date, owner_id, created_by, cancelled)
select 'lead', (select id from public.crm_leads limit 1), 'task', 'Ada future', 'Not Started', date '2027-06-01', '$ADA', '$ADA', false from generate_series(1, 10);
insert into public.crm_activities (entity, entity_id, kind, subject, status, due_date, owner_id, created_by, cancelled)
select 'lead', (select id from public.crm_leads limit 1), 'task', 'Ada undated', 'Not Started', null, '$ADA', '$ADA', false from generate_series(1, 40);
insert into public.crm_activities (entity, entity_id, kind, subject, status, due_date, owner_id, created_by, cancelled)
select 'lead', (select id from public.crm_leads limit 1), 'task', kind, status, due, owner, owner, cancelled
from (
  select 'Sam overdue' kind, 'Not Started' status, date '2020-01-02' due, '$SAM'::uuid owner, false cancelled from generate_series(1, 4)
  union all select 'Sam future', 'Not Started', date '2027-07-01', '$SAM'::uuid, false from generate_series(1, 4)
  union all select 'Sam undated', 'Not Started', null, '$SAM'::uuid, false from generate_series(1, 4)
  union all select 'Sam done', 'Completed', date '2026-03-01', '$SAM'::uuid, false from generate_series(1, 6)
  union all select 'Sam done undated', 'Completed', null, '$SAM'::uuid, false from generate_series(1, 4)
  union all select 'Sam cancelled', 'Completed', date '2026-02-01', '$SAM'::uuid, true from generate_series(1, 6)
  union all select 'Sam cancelled undated', 'Completed', null, '$SAM'::uuid, true from generate_series(1, 4)
  union all select 'Proc overdue', 'Not Started', date '2020-01-03', '$DEMO_PROC'::uuid, false from generate_series(1, 4)
  union all select 'Proc future', 'Not Started', date '2027-08-01', '$DEMO_PROC'::uuid, false from generate_series(1, 4)
  union all select 'Proc undated', 'Not Started', null, '$DEMO_PROC'::uuid, false from generate_series(1, 4)
  union all select 'Proc done', 'Completed', date '2026-03-02', '$DEMO_PROC'::uuid, false from generate_series(1, 6)
  union all select 'Proc done undated', 'Completed', null, '$DEMO_PROC'::uuid, false from generate_series(1, 4)
  union all select 'Proc cancelled', 'Completed', date '2026-02-02', '$DEMO_PROC'::uuid, true from generate_series(1, 6)
  union all select 'Proc cancelled undated', 'Completed', null, '$DEMO_PROC'::uuid, true from generate_series(1, 4)
) s;
insert into public.crm_activities (entity, entity_id, kind, subject, status, due_date, owner_id, created_by, cancelled)
values
  ('deal', '$DEAL', 'task', 'Real deal task', 'Not Started', date '2020-01-04', '$SAM', '$SAM', false),
  ('deal', '$DEMO_DEAL', 'task', 'Demo deal task', 'Not Started', date '2020-01-05', '$DEMO_PROC', '$DEMO_PROC', false);
SQL
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 <<SQL
set role authenticated;
do \$blank\$
declare
  people uuid[] := array['$ADA', '$DEMO_USER', '$DEMO_PROC', '$SAM']::uuid[];
  owners uuid[] := array['$SAM', '$DEMO_PROC']::uuid[];
  statuses text[] := array['open', 'all', 'done', 'cancelled'];
  who uuid;
  owner uuid;
  st text;
  ref jsonb;
  page jsonb;
  got jsonb;
  cursor jsonb;
  n int;
  i int;
  seen int;
  ended boolean;
begin
  foreach who in array people loop
    perform set_config('request.jwt.claim.sub', who::text, true);
    foreach st in array statuses loop
      ref := public.crm_follow_ups(null, st, true, 0, 0);
      n := coalesce(jsonb_array_length(ref), 0);
      if n < 8 then raise exception '% % has only % rows', who, st, n; end if;
      if not exists (select 1 from jsonb_array_elements(ref) e where e->>'due_date' is null) then
        raise exception '% % has no undated task', who, st;
      end if;
      got := '[]'::jsonb;
      cursor := null;
      ended := false;
      for i in 1..40 loop
        page := public.crm_follow_ups(null, st, true, 7, 0, cursor);
        if coalesce(jsonb_array_length(page), 0) = 0 then raise exception '% % empty page', who, st; end if;
        if jsonb_array_length(page) > 7 then raise exception '% % page longer than 7', who, st; end if;
        if exists (select 1 from jsonb_array_elements(page) e where e->>'overdue' is null) then
          raise exception '% % returned a null overdue flag', who, st;
        end if;
        if page->-1->>'due_date' is null then
          if (page->-1->>'overdue')::boolean is distinct from false then
            raise exception '% % undated task was overdue', who, st;
          end if;
          ended := true;
        end if;
        got := got || page;
        exit when jsonb_array_length(page) < 7;
        cursor := jsonb_build_object('overdue', (page->-1->>'overdue')::boolean, 'due', page->-1->>'due_date', 'id', page->-1->>'id');
      end loop;
      if not ended then raise exception '% % never ended a page on an undated task', who, st; end if;
      if coalesce(jsonb_array_length(got), 0) is distinct from n then
        raise exception '% % cursor length got % full %', who, st, jsonb_array_length(got), n;
      end if;
      for i in 0..n-1 loop
        if got->i is distinct from ref->i then raise exception '% % cursor row % differs', who, st, i; end if;
      end loop;
      select count(*) into seen from (
        select e->>'id' id from jsonb_array_elements(got) e group by 1 having count(*) > 1
      ) d;
      if seen <> 0 then raise exception '% % cursor repeats %', who, st, seen; end if;
    end loop;
  end loop;
  perform set_config('request.jwt.claim.sub', '$ADA', true);
  page := public.crm_follow_ups(null, 'open', true, 50, 0);
  if coalesce(jsonb_array_length(page), 0) <> 50 then raise exception 'Ada open page is %', jsonb_array_length(page); end if;
  if page->-1->>'due_date' is not null or (page->-1->>'overdue')::boolean is distinct from false then
    raise exception 'Ada page of 50 did not end on an undated task';
  end if;
  cursor := jsonb_build_object('overdue', false, 'due', null, 'id', page->-1->>'id');
  if coalesce(jsonb_array_length(public.crm_follow_ups(null, 'open', true, 50, 0, cursor)), 0) = 0 then
    raise exception 'Ada page 2 after an undated task was empty';
  end if;
  foreach who in array owners loop
    perform set_config('request.jwt.claim.sub', who::text, true);
    foreach st in array statuses loop
      ref := public.crm_follow_ups(null, st, false, 0, 0);
      n := coalesce(jsonb_array_length(ref), 0);
      if n < 8 then raise exception 'own % % has only % rows', who, st, n; end if;
      got := '[]'::jsonb;
      i := 0;
      while i < n loop
        page := public.crm_follow_ups(null, st, false, 7, i);
        if coalesce(jsonb_array_length(page), 0) > 7 then raise exception 'own % % page longer than 7', who, st; end if;
        if i + 7 < n and coalesce(jsonb_array_length(page), 0) <> 7 then raise exception 'own % % short page at %', who, st, i; end if;
        got := got || coalesce(page, '[]'::jsonb);
        i := i + 7;
      end loop;
      if coalesce(jsonb_array_length(got), 0) is distinct from n then
        raise exception 'own % % length got % full %', who, st, jsonb_array_length(got), n;
      end if;
      for i in 0..n-1 loop
        if got->i is distinct from ref->i then raise exception 'own % % row % differs', who, st, i; end if;
      end loop;
    end loop;
    perform set_config('request.jwt.claim.sub', '$ADA', true);
    foreach st in array statuses loop
      ref := public.crm_follow_ups(who, st, false, 0, 0);
      n := coalesce(jsonb_array_length(ref), 0);
      if n < 8 then raise exception 'p_owner % % has only % rows', who, st, n; end if;
      got := '[]'::jsonb;
      i := 0;
      while i < n loop
        page := public.crm_follow_ups(who, st, false, 7, i);
        if coalesce(jsonb_array_length(page), 0) > 7 then raise exception 'p_owner % % page longer than 7', who, st; end if;
        if i + 7 < n and coalesce(jsonb_array_length(page), 0) <> 7 then raise exception 'p_owner % % short page at %', who, st, i; end if;
        got := got || coalesce(page, '[]'::jsonb);
        i := i + 7;
      end loop;
      if coalesce(jsonb_array_length(got), 0) is distinct from n then
        raise exception 'p_owner % % length got % full %', who, st, jsonb_array_length(got), n;
      end if;
      for i in 0..n-1 loop
        if got->i is distinct from ref->i then raise exception 'p_owner % % row % differs', who, st, i; end if;
      end loop;
    end loop;
  end loop;
end
\$blank\$;
SQL
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 -c "delete from public.crm_activities; insert into public.crm_activities select * from public.jn_keep_act; drop table public.jn_keep_act; analyze public.crm_activities;"
echo "undated cursor and own offset ok"

time_role() {
  local tag="$1" who="$2" uid="$3"
  local p1 p2 own cap
  p1=$(ms_of "all tasks p1 $who at $tag" "$uid" "select octet_length(public.crm_follow_ups(null, 'open', true, 50, 0)::text)")
  save_cursor "$uid"
  p2=$(ms_of "all owners p2 $who at $tag" "$uid" "select octet_length(public.crm_follow_ups(null, 'open', true, 50, 0, (select c from public.jn_page_cursor where id = 1))::text)")
  own=$(ms_of "own follow-ups $who at $tag" "$uid" "select octet_length(public.crm_follow_ups(null, 'open', false)::text)")
  echo "timing $who at $tag page1=${p1} page2=${p2} own=${own}"
  [[ "$p1" -lt 1000 && "$p2" -lt 1000 ]] || { echo "FAIL $who page is slow at $tag (p1 $p1 p2 $p2)"; exit 1; }
  if [[ -n "${MAIN_P1[$tag|$who]:-}" ]]; then
    cap=$(( MAIN_P1[$tag|$who] + 250 ))
    [[ "$p1" -le "$cap" ]] || { echo "FAIL $who page 1 is slower than main at $tag (now $p1 main ${MAIN_P1[$tag|$who]})"; exit 1; }
    cap=$(( MAIN_P2[$tag|$who] + 250 ))
    [[ "$p2" -le "$cap" ]] || { echo "FAIL $who page 2 is slower than main at $tag (now $p2 main ${MAIN_P2[$tag|$who]})"; exit 1; }
  fi
  if [[ "$who" != "sam" && "$who" != "dproc" ]]; then
    [[ "$own" -lt 80 ]] || { echo "FAIL $who own list is slow at $tag ($own)"; exit 1; }
  fi
  if [[ "$tag" == "2000deals" && -n "${MAIN_P0[$tag|$who]:-}" ]]; then
    p0=$(ms_of "unlimited $who at $tag" "$uid" "select octet_length(public.crm_follow_ups(null, 'open', true, 0, 0)::text)")
    echo "timing $who at $tag unlimited=${p0} main=${MAIN_P0[$tag|$who]}"
    cap=$(( MAIN_P0[$tag|$who] + 3000 ))
    [[ "$p0" -le "$cap" ]] || { echo "FAIL $who unlimited list is slower than main at $tag (now $p0 main ${MAIN_P0[$tag|$who]})"; exit 1; }
  fi
}
time_head() {
  local tag="$1" pair who uid
  echo "head timings at $tag"
  "${PSQL[@]}" -d "$DB" -c "analyze public.crm_activities; analyze public.deals; analyze public.deal_sales_people;" >/dev/null
  for pair in "${ROLES[@]}"; do
    who=${pair%% *}; uid=${pair#* }
    time_role "$tag" "$who" "$uid"
  done
}
time_head 10000dense
"${PSQL[@]}" -d "$DB" -c "delete from public.crm_activities where subject in ('Deal task', 'Demo proc task') and id not in (select id from public.crm_activities where subject = 'Deal task' order by id limit 30);"
time_head 10000sparse
restore_shape
shrink_deals 2000
time_head 2000deals
restore_shape
shrink_deals 222
time_head 222deals
restore_shape

echo "sales team without all deals"
"${PSQL[@]}" -d "$DB" -v ON_ERROR_STOP=1 <<SQL
update public.role_module_access set allowed = false where role = 'Sales Team' and module = 'crm_all_deals';
insert into public.crm_activities (entity, entity_id, kind, subject, status, due_date, owner_id, created_by)
select 'deal', s.deal_id, 'task', 'Tea own', 'Not Started', date '2026-04-01', '$TEA', '$TEA'
from public.deal_sales_people s where s.sales_id = '$TEA';
insert into public.crm_activities (entity, entity_id, kind, subject, status, due_date, owner_id, created_by)
select 'deal', s.deal_id, 'task', 'Tea other', 'Not Started', date '2026-04-02', '$SAM', '$SAM'
from public.deal_sales_people s where s.sales_id = '$TEA' limit 20;
SQL
tea_ref=$(count_as "$TEA" "select count(*) from public.crm_activities a where a.kind = 'task' and a.status <> 'Completed' and a.owner_id = '$TEA' and (a.entity is distinct from 'deal' or private.crm_deal_visible(a.entity_id))")
tea_own=$(count_as "$TEA" "select coalesce(jsonb_array_length(public.crm_follow_ups(null, 'open', false, 0, 0)), 0)")
tea_50=$(count_as "$TEA" "select coalesce(jsonb_array_length(public.crm_follow_ups(null, 'open', false, 50, 0)), 0)")
tea_other=$(count_as "$TEA" "select count(*) from jsonb_array_elements(public.crm_follow_ups('$SAM', 'open', false, 50, 0)) e where e->>'entity' = 'deal'")
[[ "$tea_ref" == "0" && "$tea_own" == "0" && "$tea_50" == "0" && "$tea_other" == "0" ]] || { echo "FAIL sales team without all deals ref=$tea_ref own=$tea_own limit50=$tea_50 other=$tea_other"; exit 1; }
echo "sales team without all deals ok"
"${PSQL[@]}" -d "$DB" -c "update public.role_module_access set allowed = true where role = 'Sales Team' and module = 'crm_all_deals';"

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
