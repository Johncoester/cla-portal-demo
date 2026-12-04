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
"${PSQL[@]}" -d "$DB" -f "$BACK"
BACK_ACTIVE="$(q "select version::text from public.task_templates where code = 'mortgage_info' and active")"
BACK_FRESH="$(q "select template_version::text from public.tasks where id = '11111111-1111-1111-1111-111111111111'")"
BACK_SAVED="$(q "select template_version::text || ' ' || (form_data->>'other_mortgages') from public.tasks where id = '22222222-2222-2222-2222-222222222222'")"
if [ "$BACK_ACTIVE" != "3" ] || [ "$BACK_FRESH" != "3" ] || [ "$BACK_SAVED" != "3 Yes" ]; then
  echo "FAIL rollback: active=$BACK_ACTIVE fresh=$BACK_FRESH saved=$BACK_SAVED" >&2
  exit 1
fi
# drift: if no mortgage_info version is active (v3 is not the active one) the file refuses to run
"${PSQL[@]}" -d "$DB" -c "update public.task_templates set active = false where code = 'mortgage_info';"
if "${PSQL[@]}" -d "$DB" -f "$SQL" >/dev/null 2>&1; then echo "FAIL drift: the file ran although v3 was not the active version" >&2; exit 1; fi
echo "mf-115 additional payoffs sql passed"
