#!/bin/bash
# MF-096. Throwaway database only. Does not apply the file to TEST or production.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_mf096_$$"
SQL="$ROOT/supabase/migrations/20261201130000_mf096_forwarding_notes.sql"
BACK="$ROOT/supabase/rollbacks/20261201130000_mf096_forwarding_notes.sql"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q)
cleanup() { sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true; }
trap cleanup EXIT
"${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\";"
"${PSQL[@]}" -d postgres -c "create database \"$DB\";"
"${PSQL[@]}" -d "$DB" <<'SQL'
create table public.task_templates (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  version integer not null,
  title text not null,
  description text not null default '',
  roles text[] not null,
  due_days integer not null default 7,
  due_anchor text not null default 'opened',
  fields jsonb not null default '[]',
  active boolean not null default true,
  published_at timestamptz not null default now(),
  agent_roles text[] not null default '{}',
  client_only boolean not null default false,
  lane text,
  audiences text[]
);
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  template_id uuid,
  template_code text,
  template_version integer,
  kind text,
  status text,
  title text,
  description text,
  saved_at timestamptz,
  form_data jsonb
);
insert into public.task_templates (code, version, title, description, roles, due_days, fields, active)
values (
  'forwarding_address', 1, 'Forwarding address', 'Where should mail go?',
  array['Client-Seller'], 10,
  '[{"k":"street","label":"Forwarding street address","type":"text","req":true},{"k":"unit","label":"Apt / unit","type":"text","req":false},{"k":"city","label":"City","type":"text","req":true},{"k":"state","label":"State","type":"state","req":true},{"k":"zip","label":"ZIP","type":"zip","req":true},{"k":"effective","label":"Mail should go there from (date)","type":"date","req":false},{"k":"phone_after","label":"Best phone after closing","type":"phone","req":false}]'::jsonb,
  true
);
insert into public.task_templates (code, version, title, roles, fields, active)
values ('hoa_info', 2, 'Confirm HOA Information', array['Client-Seller'], '[{"k":"association_name","label":"Association name","type":"text","req":true}]'::jsonb, true);
insert into public.task_templates (code, version, title, roles, fields, active)
values ('hoa_info', 3, 'Confirm HOA Information', array['Client-Seller'], '[{"k":"notes","label":"Additional instructions or notes","type":"textarea","req":false}]'::jsonb, false);
insert into public.tasks (id, template_id, template_code, template_version, kind, status, title, description, saved_at, form_data)
select '11111111-1111-1111-1111-111111111111', id, code, version, 'form', 'todo', title, description, null, '{}'::jsonb
from public.task_templates where code = 'forwarding_address' and version = 1;
insert into public.tasks (id, template_id, template_code, template_version, kind, status, title, description, saved_at, form_data)
select '22222222-2222-2222-2222-222222222222', id, code, version, 'form', 'todo', title, description, now(), '{"street":"9 Next Street"}'::jsonb
from public.task_templates where code = 'forwarding_address' and version = 1;
insert into public.tasks (id, template_id, template_code, template_version, kind, status, title, description, saved_at, form_data)
select '33333333-3333-3333-3333-333333333333', id, code, version, 'form', 'done', title, description, null, '{}'::jsonb
from public.task_templates where code = 'forwarding_address' and version = 1;
SQL
q() { "${PSQL[@]}" -d "$DB" -tA -c "$1"; }
"${PSQL[@]}" -d "$DB" -f "$SQL"
"${PSQL[@]}" -d "$DB" -f "$SQL"
ACTIVE="$(q "select version::text from public.task_templates where code = 'forwarding_address' and active")"
LABEL="$(q "select fields->-1->>'label' from public.task_templates where code = 'forwarding_address' and version = 2")"
REQ="$(q "select fields->-1->>'req' from public.task_templates where code = 'forwarding_address' and version = 2")"
STREET="$(q "select x->>'label' from public.task_templates t, jsonb_array_elements(t.fields) x where t.code = 'forwarding_address' and t.version = 2 and x->>'k' = 'street'")"
FRESH="$(q "select template_version::text from public.tasks where id = '11111111-1111-1111-1111-111111111111'")"
SAVED="$(q "select template_version::text || ' ' || (form_data->>'street') from public.tasks where id = '22222222-2222-2222-2222-222222222222'")"
DONE="$(q "select template_version::text from public.tasks where id = '33333333-3333-3333-3333-333333333333'")"
HOA="$(q "select count(*) from public.task_templates t, jsonb_array_elements(t.fields) x where t.code = 'hoa_info' and t.active and x->>'label' = 'Additional instructions or notes'")"
OLDHOA="$(q "select count(*) from public.task_templates t where t.code = 'hoa_info' and t.version = 3 and not t.active")"
if [ "$ACTIVE" != "2" ] || [ "$LABEL" != "Additional instructions or notes" ] || [ "$REQ" != "false" ] || [ "$STREET" != "Forwarding street address" ] || [ "$FRESH" != "2" ] || [ "$SAVED" != "1 9 Next Street" ] || [ "$DONE" != "1" ] || [ "$HOA" != "0" ] || [ "$OLDHOA" != "1" ]; then
  echo "FAIL publish: active=$ACTIVE label=$LABEL req=$REQ street=$STREET fresh=$FRESH saved=$SAVED done=$DONE hoa=$HOA oldhoa=$OLDHOA" >&2
  exit 1
fi
"${PSQL[@]}" -d "$DB" -f "$BACK"
BACK_ACTIVE="$(q "select version::text from public.task_templates where code = 'forwarding_address' and active")"
BACK_FRESH="$(q "select template_version::text from public.tasks where id = '11111111-1111-1111-1111-111111111111'")"
BACK_SAVED="$(q "select template_version::text || ' ' || (form_data->>'street') from public.tasks where id = '22222222-2222-2222-2222-222222222222'")"
if [ "$BACK_ACTIVE" != "1" ] || [ "$BACK_FRESH" != "1" ] || [ "$BACK_SAVED" != "1 9 Next Street" ]; then
  echo "FAIL rollback: active=$BACK_ACTIVE fresh=$BACK_FRESH saved=$BACK_SAVED" >&2
  exit 1
fi
echo "mf-096 forwarding notes sql passed"
