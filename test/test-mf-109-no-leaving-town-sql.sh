#!/bin/bash
# MF-109. Throwaway database only. Does not apply the file to TEST or production.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_mf109_$$"
SQL="$ROOT/supabase/migrations/20261202215000_mf109_personal_no_leaving_town.sql"
BACK="$ROOT/supabase/rollbacks/20261202215000_mf109_personal_no_leaving_town.sql"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q)
cleanup() { sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true; }
trap cleanup EXIT
# The v11 questions are the real ones from the app's own template list.
V10="$(cd "$ROOT" && node -e "import('./js/data/templates.js').then((m)=>{const t=m.TEMPLATE_DEFS.find((x)=>x.code==='personal_info'&&x.version===11);process.stdout.write(JSON.stringify(t.fields).replace(/'/g,\"''\"));})")"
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
values ('personal_info', 11, 'Personal information', 'old', array['Client-Buyer','Client-Seller'], '$V10'::jsonb, true);
insert into public.task_templates (code, version, title, roles, fields, active)
values ('forwarding_address', 2, 'Forwarding address', array['Client-Seller'], '[{"k":"street","label":"Forwarding street address","type":"text","req":true}]'::jsonb, true);
insert into public.tasks (id, template_id, template_code, template_version, kind, status, title, description, saved_at, form_data)
select '11111111-1111-1111-1111-111111111111', id, code, version, 'form', 'todo', title, description, null, '{}'::jsonb from public.task_templates where code = 'personal_info';
insert into public.tasks (id, template_id, template_code, template_version, kind, status, title, description, saved_at, form_data)
select '22222222-2222-2222-2222-222222222222', id, code, version, 'form', 'todo', title, description, now(), '{"leaving_town":"Yes","travel_dates":"Dec 1 to Dec 4","full_name":"Sam Seller"}'::jsonb from public.task_templates where code = 'personal_info';
insert into public.tasks (id, template_id, template_code, template_version, kind, status, title, description, saved_at, form_data)
select '33333333-3333-3333-3333-333333333333', id, code, version, 'form', 'done', title, description, null, '{}'::jsonb from public.task_templates where code = 'personal_info';
insert into public.tasks (id, template_id, template_code, template_version, kind, status, title, description, saved_at, form_data)
select '44444444-4444-4444-4444-444444444444', id, code, version, 'form', 'todo', title, description, null, '{}'::jsonb from public.task_templates where code = 'forwarding_address';
SQLX
q() { "${PSQL[@]}" -d "$DB" -tA -c "$1"; }
[ "$(q "select jsonb_array_length(fields)::text from public.task_templates where code='personal_info' and version=11")" = "50" ] || { echo "FAIL seed: v11 should have 50 questions" >&2; exit 1; }
"${PSQL[@]}" -d "$DB" -f "$SQL"
"${PSQL[@]}" -d "$DB" -f "$SQL"
ACTIVE="$(q "select version::text from public.task_templates where code = 'personal_info' and active")"
N="$(q "select jsonb_array_length(fields)::text from public.task_templates where code = 'personal_info' and version = 12")"
FWD="$(q "select count(*) from public.task_templates t, jsonb_array_elements(t.fields) x where t.code = 'personal_info' and t.version = 12 and x->>'k' in ('leaving_town','travel_dates')")"
KEEP="$(q "select count(*) from public.task_templates t, jsonb_array_elements(t.fields) x where t.code = 'personal_info' and t.version = 12 and x->>'k' in ('in_state','divorce','entity_tax_id','current_address','primary_residence')")"
ORDER_OK="$(q "select (select jsonb_agg(x->>'k') from public.task_templates t, jsonb_array_elements(t.fields) x where t.code='personal_info' and t.version=12) = (select jsonb_agg(x->>'k') from public.task_templates t, jsonb_array_elements(t.fields) x where t.code='personal_info' and t.version=11 and x->>'k' not in ('leaving_town','travel_dates'))")"
FRESH="$(q "select template_version::text from public.tasks where id = '11111111-1111-1111-1111-111111111111'")"
SAVED="$(q "select template_version::text || ' ' || (form_data->>'travel_dates') from public.tasks where id = '22222222-2222-2222-2222-222222222222'")"
DONE="$(q "select template_version::text from public.tasks where id = '33333333-3333-3333-3333-333333333333'")"
FATASK="$(q "select version::text || ' ' || active::text from public.task_templates where code = 'forwarding_address'")"
FATASKCOPY="$(q "select template_version::text from public.tasks where id = '44444444-4444-4444-4444-444444444444'")"
if [ "$ACTIVE" != "12" ] || [ "$N" != "48" ] || [ "$FWD" != "0" ] || [ "$KEEP" != "5" ] || [ "$ORDER_OK" != "t" ] || [ "$FRESH" != "12" ] || [ "$SAVED" != "11 Dec 1 to Dec 4" ] || [ "$DONE" != "11" ] || [ "$FATASK" != "2 true" ] || [ "$FATASKCOPY" != "2" ]; then
  echo "FAIL publish: active=$ACTIVE n=$N fwd=$FWD keep=$KEEP order=$ORDER_OK fresh=$FRESH saved=$SAVED done=$DONE fatask=$FATASK fatcopy=$FATASKCOPY" >&2
  exit 1
fi
"${PSQL[@]}" -d "$DB" -f "$BACK"
BACK_ACTIVE="$(q "select version::text from public.task_templates where code = 'personal_info' and active")"
BACK_FRESH="$(q "select template_version::text from public.tasks where id = '11111111-1111-1111-1111-111111111111'")"
BACK_SAVED="$(q "select template_version::text || ' ' || (form_data->>'travel_dates') from public.tasks where id = '22222222-2222-2222-2222-222222222222'")"
if [ "$BACK_ACTIVE" != "11" ] || [ "$BACK_FRESH" != "11" ] || [ "$BACK_SAVED" != "11 Dec 1 to Dec 4" ]; then
  echo "FAIL rollback: active=$BACK_ACTIVE fresh=$BACK_FRESH saved=$BACK_SAVED" >&2
  exit 1
fi
echo "mf-109 no leaving town sql passed"
