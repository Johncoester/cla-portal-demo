#!/bin/bash
# MF-115. Throwaway database only. Does not apply the file to TEST or production.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_mf115_$$"
SQL="$ROOT/supabase/migrations/20261204193000_mf115_additional_payoffs.sql"
BACK="$ROOT/supabase/rollbacks/20261204193000_mf115_additional_payoffs.sql"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q)
chmod a+rX "$ROOT" "$ROOT/supabase" "$ROOT/supabase/migrations" "$ROOT/supabase/rollbacks" "$SQL" "$BACK" 2>/dev/null || true
cleanup() { sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true; }
trap cleanup EXIT
# The v3 questions and the expected v4 questions are the real ones from the app's own template list.
V3="$(cd "$ROOT" && node -e "import('./js/data/templates.js').then((m)=>{const t=m.TEMPLATE_DEFS.find((x)=>x.code==='mortgage_info'&&x.version===3);process.stdout.write(JSON.stringify(t.fields).replace(/'/g,\"''\"));})")"
V4="$(cd "$ROOT" && node -e "import('./js/data/templates.js').then((m)=>{const t=m.TEMPLATE_DEFS.find((x)=>x.code==='mortgage_info'&&x.version===4);process.stdout.write(JSON.stringify(t.fields).replace(/'/g,\"''\"));})")"
V4DESC="$(cd "$ROOT" && node -e "import('./js/data/templates.js').then((m)=>{const t=m.TEMPLATE_DEFS.find((x)=>x.code==='mortgage_info'&&x.version===4);process.stdout.write(t.description.replace(/'/g,\"''\"));})")"
"${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\";"
"${PSQL[@]}" -d postgres -c "create database \"$DB\";"
"${PSQL[@]}" -d "$DB" <<SQLX
create table public.task_templates (
  id uuid primary key default gen_random_uuid(), code text not null, version integer not null, title text not null,
  description text not null default '', roles text[] not null, due_days integer not null default 7, due_anchor text not null default 'opened',
  fields jsonb not null default '[]', active boolean not null default true, published_at timestamptz not null default now(),
  agent_roles text[] not null default '{}', client_only boolean not null default false, lane text, audiences text[]
);
create table public.tasks (
  id uuid primary key default gen_random_uuid(), template_id uuid, template_code text, template_version integer, kind text, status text,
  title text, description text, saved_at timestamptz, form_data jsonb
);
insert into public.task_templates (code, version, title, description, roles, fields, active)
values ('mortgage_info', 3, 'Outstanding Mortgage Information', 'old', array['Client-Seller'], '$V3'::jsonb, true);
insert into public.task_templates (code, version, title, roles, fields, active)
values ('hoa_info', 3, 'Confirm HOA Information', array['Client-Seller'], '[{"k":"hoa_notes","label":"Additional instructions or notes","type":"textarea","req":false}]'::jsonb, true);
insert into public.tasks (id, template_id, template_code, template_version, kind, status, title, description, saved_at, form_data)
select '11111111-1111-1111-1111-111111111111', id, code, version, 'form', 'todo', title, description, null, '{}'::jsonb from public.task_templates where code = 'mortgage_info';
insert into public.tasks (id, template_id, template_code, template_version, kind, status, title, description, saved_at, form_data)
select '22222222-2222-2222-2222-222222222222', id, code, version, 'form', 'todo', title, description, now(), '{"other_mortgages":"Yes","mortgages":"[{\"lender\":\"Fake Bank\"}]"}'::jsonb from public.task_templates where code = 'mortgage_info';
insert into public.tasks (id, template_id, template_code, template_version, kind, status, title, description, saved_at, form_data)
select '33333333-3333-3333-3333-333333333333', id, code, version, 'form', 'done', title, description, null, '{}'::jsonb from public.task_templates where code = 'mortgage_info';
insert into public.tasks (id, template_id, template_code, template_version, kind, status, title, description, saved_at, form_data)
select '44444444-4444-4444-4444-444444444444', id, code, version, 'form', 'todo', title, description, null, '{}'::jsonb from public.task_templates where code = 'hoa_info';
SQLX
q() { "${PSQL[@]}" -d "$DB" -tA -c "$1"; }
[ "$(q "select jsonb_array_length(fields)::text from public.task_templates where code='mortgage_info' and version=3")" = "3" ] || { echo "FAIL seed: v3 should have 3 questions" >&2; exit 1; }
"${PSQL[@]}" -d "$DB" -f "$SQL"
"${PSQL[@]}" -d "$DB" -f "$SQL"   # a second run changes nothing
ACTIVE="$(q "select version::text from public.task_templates where code = 'mortgage_info' and active")"
N="$(q "select jsonb_array_length(fields)::text from public.task_templates where code = 'mortgage_info' and version = 4")"
SAME="$(q "select fields = '$V4'::jsonb from public.task_templates where code = 'mortgage_info' and version = 4")"
DESC="$(q "select description = '$V4DESC' from public.task_templates where code = 'mortgage_info' and version = 4")"
V3KEEP="$(q "select fields = '$V3'::jsonb from public.task_templates where code = 'mortgage_info' and version = 3")"
ROWS="$(q "select count(*) from public.task_templates where code = 'mortgage_info'")"
REQ="$(q "select string_agg(x->>'k', ',') from public.task_templates t, jsonb_array_elements(t.fields) x where t.code = 'mortgage_info' and t.version = 4 and x->>'req' = 'true'")"
FRESH="$(q "select template_version::text from public.tasks where id = '11111111-1111-1111-1111-111111111111'")"
SAVED="$(q "select template_version::text || ' ' || (form_data->>'other_mortgages') from public.tasks where id = '22222222-2222-2222-2222-222222222222'")"
DONE="$(q "select template_version::text from public.tasks where id = '33333333-3333-3333-3333-333333333333'")"
HOA="$(q "select version::text || ' ' || active::text from public.task_templates where code = 'hoa_info'")"
HOACOPY="$(q "select template_version::text from public.tasks where id = '44444444-4444-4444-4444-444444444444'")"
if [ "$ACTIVE" != "4" ] || [ "$N" != "14" ] || [ "$SAME" != "t" ] || [ "$DESC" != "t" ] || [ "$V3KEEP" != "t" ] || [ "$ROWS" != "2" ] || [ "$REQ" != "other_mortgages" ] || [ "$FRESH" != "4" ] || [ "$SAVED" != "3 Yes" ] || [ "$DONE" != "3" ] || [ "$HOA" != "3 true" ] || [ "$HOACOPY" != "3" ]; then
  echo "FAIL publish: active=$ACTIVE n=$N same=$SAME desc=$DESC v3keep=$V3KEEP rows=$ROWS req=$REQ fresh=$FRESH saved=$SAVED done=$DONE hoa=$HOA hoacopy=$HOACOPY" >&2
  exit 1
fi
# --- Rollback (rule 27 review): guard, readback, second run ---
fail() { echo "FAIL $1" >&2; exit 1; }
actives() { q "select coalesce(string_agg(version::text, ',' order by version), 'none') from public.task_templates where code = 'mortgage_info' and active"; }
fresh() { q "select template_version::text from public.tasks where id = '11111111-1111-1111-1111-111111111111'"; }
# forward file refuses when v3 plus the 11 new questions would not total 14, and says so
"${PSQL[@]}" -d "$DB" -c "create table keep_v3 as select * from public.task_templates where code='mortgage_info' and version=3; update public.task_templates set active=false where code='mortgage_info' and version=4;"
"${PSQL[@]}" -d "$DB" -c "update public.task_templates set active=false where code='mortgage_info'; update public.task_templates set active=true where code='mortgage_info' and version=3;"
# (v4 exists, so forward refuses on drift; restore the clean pre-apply state first)
"${PSQL[@]}" -d "$DB" -c "delete from public.task_templates where code='mortgage_info' and version=4; update public.tasks set template_id=(select id from public.task_templates where code='mortgage_info' and version=3), template_version=3 where template_code='mortgage_info';"
"${PSQL[@]}" -d "$DB" -c "update public.task_templates set fields = fields || '[{\"k\":\"extra\",\"label\":\"Extra\",\"type\":\"text\",\"req\":false}]'::jsonb where code='mortgage_info' and version=3;"
OUT="$("${PSQL[@]}" -d "$DB" -f "$SQL" 2>&1 >/dev/null || true)"
echo "$OUT" | grep -q "should total 14" || fail "forward guard message: $OUT"
[ "$(actives)" = "3" ] || fail "forward guard changed something: $(actives)"
"${PSQL[@]}" -d "$DB" -c "update public.task_templates set fields = '$V3'::jsonb where code='mortgage_info' and version=3;"
"${PSQL[@]}" -d "$DB" -f "$SQL"
[ "$(actives)" = "4" ] && [ "$(fresh)" = "4" ] || fail "re-publish before rollback: $(actives) $(fresh)"

# 1. normal rollback: v4 active, v3 exists -> v3 is the one active version, untouched copy moves back, answered copy keeps v3 answers
"${PSQL[@]}" -d "$DB" -f "$BACK"
BACK_FRESH="$(fresh)"
BACK_SAVED="$(q "select template_version::text || ' ' || (form_data->>'other_mortgages') from public.tasks where id = '22222222-2222-2222-2222-222222222222'")"
V4ACT="$(q "select active::text from public.task_templates where code = 'mortgage_info' and version = 4")"
{ [ "$(actives)" = "3" ] && [ "$BACK_FRESH" = "3" ] && [ "$BACK_SAVED" = "3 Yes" ] && [ "$V4ACT" = "false" ]; } || fail "rollback: active=$(actives) fresh=$BACK_FRESH saved=$BACK_SAVED v4active=$V4ACT"
# 2. second run: clean no-op that says so, and changes nothing
OUT="$("${PSQL[@]}" -d "$DB" -f "$BACK" 2>&1)" || fail "second rollback run should not fail: $OUT"
echo "$OUT" | grep -q "already rolled back" || fail "second run should say it was already rolled back: $OUT"
{ [ "$(actives)" = "3" ] && [ "$(fresh)" = "3" ]; } || fail "second run changed something: $(actives) $(fresh)"

# Drift cases: each must refuse (non-zero exit, a drift message) and change nothing.
refuses() { # name, expected message part, expected actives afterwards
  local OUT
  if OUT="$("${PSQL[@]}" -d "$DB" -f "$BACK" 2>&1)"; then fail "rollback ran in drift case: $1"; fi
  echo "$OUT" | grep -q "$2" || fail "drift case $1: wrong message: $OUT"
  [ "$(actives)" = "$3" ] || fail "drift case $1 changed the active versions: $(actives) (wanted $3)"
}
reset_state() { "${PSQL[@]}" -d "$DB" -c "delete from public.task_templates where code='mortgage_info' and version in (3,4,5); insert into public.task_templates select * from keep_v3; insert into public.task_templates select * from keep_v4; update public.task_templates set active = (version = 3) where code='mortgage_info';"; }
"${PSQL[@]}" -d "$DB" -c "create table keep_v4 as select * from public.task_templates where code='mortgage_info' and version=4;"
# 3. v4 was never applied and v5 is active (the CRM Bot's case): refuse, v5 stays the only active one
"${PSQL[@]}" -d "$DB" -c "delete from public.task_templates where code='mortgage_info' and version=4; update public.task_templates set active=false where code='mortgage_info'; insert into public.task_templates (code, version, title, roles, fields, active) values ('mortgage_info', 5, 'x', array['Client-Seller'], '[]'::jsonb, true);"
refuses "v4 never applied, v5 active" "v4 does not exist" "5"
reset_state
# 4. v4 exists but is inactive and a later v5 is active: refuse
"${PSQL[@]}" -d "$DB" -c "update public.task_templates set active=false where code='mortgage_info'; insert into public.task_templates (code, version, title, roles, fields, active) values ('mortgage_info', 5, 'x', array['Client-Seller'], '[]'::jsonb, true);"
refuses "v4 inactive, v5 active" "rollback refused" "5"
reset_state
# 5. v3 and v4 both active: refuse
"${PSQL[@]}" -d "$DB" -c "update public.task_templates set active=true where code='mortgage_info' and version in (3,4);"
refuses "v3 and v4 both active" "rollback refused" "3,4"
reset_state
# 6. v3 does not exist: refuse
"${PSQL[@]}" -d "$DB" -c "delete from public.task_templates where code='mortgage_info' and version=3; update public.task_templates set active=true where code='mortgage_info' and version=4;"
refuses "v3 missing" "v3 does not exist" "4"
reset_state
[ "$(actives)" = "3" ] || fail "scratch reset"
# 7. nothing was left half-done by the refusals: copies are where they were
[ "$(fresh)" = "3" ] || fail "a refused rollback moved a copy"

# drift: if no mortgage_info version is active (v3 is not the active one) the forward file refuses to run
"${PSQL[@]}" -d "$DB" -c "update public.task_templates set active = false where code = 'mortgage_info';"
if "${PSQL[@]}" -d "$DB" -f "$SQL" >/dev/null 2>&1; then echo "FAIL drift: the file ran although v3 was not the active version" >&2; exit 1; fi
echo "mf-115 additional payoffs sql passed"
