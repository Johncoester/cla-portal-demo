#!/bin/bash
# CRM-CONTACT-LIST-TIMEOUT. Disposable local Postgres only. Does not connect to TEST or production.
# Every role in js/data/constants.js (plus Employee): the new list JSON matches the old list.
# An outside user is refused. The row builder is not callable by a signed-in user.
# Rollback restores the old list hash and drops the functions this migration added.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_contact_list_$$"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q)
MIG="$ROOT/supabase/migrations/20261204120000_crm_contact_list_fast.sql"
RB="$ROOT/supabase/rollbacks/20261204120000_crm_contact_list_fast.sql"
HARNESS="$ROOT/test/sql/crm-contact-list-fast-harness.sql"
cleanup() { sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true; }
trap cleanup EXIT
chmod a+rX "$ROOT" "$ROOT/supabase" "$ROOT/supabase/migrations" "$ROOT/supabase/rollbacks" "$ROOT/test" "$ROOT/test/sql" "$MIG" "$RB" "$HARNESS" || true

# Staff who may open the CRM, then everyone else on the account-role list.
STAFF=(
  "11111111-1111-4111-8111-111111111111|Super admin"
  "22222222-2222-4222-8222-222222222222|Admin"
  "33333333-3333-4333-8333-333333333333|Processor"
  "44444444-4444-4444-8444-444444444444|Preprocessor"
  "55555555-5555-4555-8555-555555555555|Sales Person"
  "66666666-6666-4666-8666-666666666666|Sales Team"
)
REFUSED=(
  "77777777-7777-4777-8777-777777777777|Transaction Coordinator"
  "88888888-8888-4888-8888-888888888888|Employee"
  "99999999-9999-4999-8999-999999999999|Outside user"
)

echo "role database"
"${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\";"
"${PSQL[@]}" -d postgres -c "create database \"$DB\";"
"${PSQL[@]}" -d "$DB" -f "$HARNESS" >/tmp/contact-list-harness.out

before=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('private.rpc_crm_contact_list()'::regprocedure))")
[[ "$before" == "7c9ff63a722a21f702e5f0ed30193cb1" ]] || { echo "FAIL old list md5 $before"; exit 1; }
echo "old list md5 $before"

for row in "${STAFF[@]}"; do
  uid="${row%%|*}"; role="${row#*|}"
  "${PSQL[@]}" -d "$DB" -c "do \$\$ begin perform set_config('request.jwt.claim.sub', '${uid}', false); insert into public.list_before (role, body) select '${role}', public.crm_contact_list(); end \$\$;"
  echo "saved $role"
done

for row in "${REFUSED[@]}"; do
  uid="${row%%|*}"; role="${row#*|}"
  "${PSQL[@]}" -d "$DB" <<SQL
set role authenticated;
do \$chk\$
declare st text; msg text;
begin
  perform set_config('request.jwt.claim.sub', '${uid}', false);
  begin
    perform public.crm_contact_list();
    raise exception '${role} was allowed to open the client list';
  exception when insufficient_privilege then
    st := sqlstate; msg := sqlerrm;
  end;
  if st is distinct from '42501' or msg not like '%CLA staff only%' then
    raise exception '${role} sqlstate % message %', st, msg;
  end if;
end
\$chk\$;
reset role;
SQL
  echo "refused before $role"
done

echo "apply"
"${PSQL[@]}" -d "$DB" -f "$MIG" >/tmp/contact-list-apply.out
applied=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('private.rpc_crm_contact_list()'::regprocedure))")
[[ "$applied" == "2b1028c8a7ea89b3d49756bfdd8e8443" ]] || { echo "FAIL new list md5 $applied"; exit 1; }
rows_md5=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('private.crm_contact_rows(uuid[])'::regprocedure))")
[[ "$rows_md5" == "274e35e653ff507e044177dbf2e5bb3a" ]] || { echo "FAIL builder md5 $rows_md5"; exit 1; }
echo "applied md5 $applied"

"${PSQL[@]}" -d "$DB" <<'SQL'
do $cmp$
declare r record; n int; differ int; only_old int; only_new int; neu jsonb;
begin
  for r in select role, body from public.list_before order by role loop
    perform set_config('request.jwt.claim.sub', (
      select id::text from public.profiles where role = r.role and status = 'active' and email not like '%login%' limit 1), false);
    neu := public.crm_contact_list();
    select count(*) into differ from jsonb_array_elements(r.body) o(j)
      join jsonb_array_elements(neu) n(j) on o.j->>'id' = n.j->>'id'
      where o.j is distinct from n.j;
    select count(*) into only_old from jsonb_array_elements(r.body) o(j)
      where not exists (select 1 from jsonb_array_elements(neu) n(j) where n.j->>'id' = o.j->>'id');
    select count(*) into only_new from jsonb_array_elements(neu) n(j)
      where not exists (select 1 from jsonb_array_elements(r.body) o(j) where o.j->>'id' = n.j->>'id');
    if differ <> 0 or only_old <> 0 or only_new <> 0 then
      raise exception '% differs % only-old % only-new %', r.role, differ, only_old, only_new;
    end if;
    raise notice 'parity % rows %', r.role, jsonb_array_length(neu);
  end loop;
  select count(*) into n from public.contacts c
    where not exists (select 1 from public.profiles p where p.id = c.profile_id and p.role <> 'Outside user' and p.status <> 'removed');
  if (select jsonb_array_length(body) from public.list_before where role = 'Super admin') is distinct from n then
    raise exception 'pool size %', n;
  end if;
end
$cmp$;
SQL
echo "parity ok"

for row in "${REFUSED[@]}"; do
  uid="${row%%|*}"; role="${row#*|}"
  "${PSQL[@]}" -d "$DB" <<SQL
set role authenticated;
do \$chk\$
declare st text; msg text;
begin
  perform set_config('request.jwt.claim.sub', '${uid}', false);
  begin
    perform public.crm_contact_list();
    raise exception '${role} was allowed after the change';
  exception when insufficient_privilege then
    st := sqlstate; msg := sqlerrm;
  end;
  if st is distinct from '42501' or msg not like '%CLA staff only%' then
    raise exception '${role} after sqlstate % message %', st, msg;
  end if;
  begin
    perform public.crm_contact_page(50, 0, null, false);
    raise exception '${role} opened a page';
  exception when insufficient_privilege then
    if sqlstate <> '42501' then raise exception '${role} page sqlstate %', sqlstate; end if;
  end;
  begin
    perform public.crm_contact_nav('c1000000-0000-4000-8000-000000000001');
    raise exception '${role} opened neighbours';
  exception when insufficient_privilege then
    if sqlstate <> '42501' then raise exception '${role} nav sqlstate %', sqlstate; end if;
  end;
end
\$chk\$;
reset role;
SQL
  echo "refused after $role"
done

echo "builder denied"
"${PSQL[@]}" -d "$DB" <<'SQL'
set role authenticated;
do $$
declare st text := 'ok';
begin
  begin
    perform 1 from private.crm_contact_rows(null);
  exception when others then
    st := sqlstate;
  end;
  if st is distinct from '42501' then raise exception 'builder sqlstate %', st; end if;
end $$;
SQL
echo "builder denied ok"

echo "page and neighbours"
"${PSQL[@]}" -d "$DB" <<'SQL'
do $page$
declare page jsonb; nav jsonb; bad int; total int;
begin
  perform set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', false);
  page := public.crm_contact_page(50, 0, null, false);
  select count(*) into total from public.contacts c
    where c.crm_archived_at is null
      and not exists (select 1 from public.profiles p where p.id = c.profile_id and p.role <> 'Outside user' and p.status <> 'removed');
  if (page->>'total')::int is distinct from total then raise exception 'page total % expected %', page->>'total', total; end if;
  select count(*) into bad from jsonb_array_elements(page->'rows') r(j)
    where r.j is distinct from private.crm_contact_json((r.j->>'id')::uuid);
  if bad <> 0 then raise exception 'page rows differ %', bad; end if;
  select count(*) into bad from (
    select lower(btrim(r.j->>'name')) as nm,
           lag(lower(btrim(r.j->>'name'))) over (order by lower(btrim(r.j->>'name')), r.j->>'id') as prev
      from jsonb_array_elements(page->'rows') r(j)) z
    where prev is not null and nm < prev;
  if bad <> 0 then raise exception 'page sort is not by name'; end if;
  page := public.crm_contact_page(50, 0, '100%', false);
  if (page->>'total')::int <> 1 or page->'rows'->0->>'name' is distinct from 'Percent 100%' then
    raise exception 'wildcard search %', page;
  end if;
  nav := public.crm_contact_nav('c1000000-0000-4000-8000-000000000001');
  if nav is null or (nav->>'pos')::int < 1 or (nav->>'total')::int is distinct from total then
    raise exception 'nav %', nav;
  end if;
  if public.crm_contact_nav('c1000000-0000-4000-8000-000000000003') is not null then
    raise exception 'a staff login was given neighbours';
  end if;
end
$page$;
SQL
echo "page ok"

echo "re-apply refuses"
set +e
reapply=$("${PSQL[@]}" -d "$DB" -f "$MIG" 2>&1)
re_code=$?
set -e
[[ "$re_code" -ne 0 && "$reapply" == *"drift: private.rpc_crm_contact_list()"* ]] || { echo "FAIL re-apply"; echo "$reapply"; exit 1; }
echo "re-apply refused"

echo "rollback refuses a changed neighbour function"
"${PSQL[@]}" -d "$DB" -tA -c "select pg_get_functiondef('private.rpc_crm_contact_nav(uuid)'::regprocedure);" > /tmp/contact-nav-def.sql
chmod a+r /tmp/contact-nav-def.sql
"${PSQL[@]}" -d "$DB" -c "create or replace function private.rpc_crm_contact_nav(p_id uuid) returns jsonb language sql stable security definer set search_path to 'pg_catalog', 'public', 'extensions' as \$\$ select null::jsonb \$\$;"
set +e
tamper=$("${PSQL[@]}" -d "$DB" -f "$RB" 2>&1)
tamper_code=$?
set -e
[[ "$tamper_code" -ne 0 && "$tamper" == *"drift: private.rpc_crm_contact_nav(uuid)"* ]] || { echo "FAIL tampered rollback"; echo "$tamper"; exit 1; }
"${PSQL[@]}" -d "$DB" -f /tmp/contact-nav-def.sql >/dev/null
echo "tampered rollback refused"

echo "rollback"
"${PSQL[@]}" -d "$DB" -f "$RB" >/tmp/contact-list-rollback.out
restored=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('private.rpc_crm_contact_list()'::regprocedure))")
[[ "$restored" == "7c9ff63a722a21f702e5f0ed30193cb1" ]] || { echo "FAIL restored md5 $restored"; exit 1; }
left=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('public.crm_contact_list()'::regprocedure)) || ' ' || md5(pg_get_functiondef('private.crm_contact_json(uuid)'::regprocedure))")
[[ "$left" == "591761963834214effc679e5b95aa5c4 05fae98f628ef4d2a4cea3de4a31d73f" ]] || { echo "FAIL wrappers moved $left"; exit 1; }
gone=$("${PSQL[@]}" -d "$DB" -tAc "select count(*) from (values
  ('private.crm_contact_rows(uuid[])'),
  ('private.rpc_crm_contact_page(integer,integer,text,boolean)'),
  ('private.rpc_crm_contact_nav(uuid)'),
  ('public.crm_contact_page(integer,integer,text,boolean)'),
  ('public.crm_contact_nav(uuid)')) v(s) where to_regprocedure(s) is not null")
[[ "$gone" == "0" ]] || { echo "FAIL functions still installed $gone"; exit 1; }
"${PSQL[@]}" -d "$DB" <<'SQL'
do $back$
declare neu jsonb; old jsonb;
begin
  perform set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', false);
  neu := public.crm_contact_list();
  select body into old from public.list_before where role = 'Admin';
  if exists (
    select 1 from jsonb_array_elements(old) o(j)
    full join jsonb_array_elements(neu) n(j) on o.j->>'id' = n.j->>'id'
    where o.j is distinct from n.j) then
    raise exception 'rollback list does not match the saved Admin list';
  end if;
end
$back$;
SQL
echo "rollback restored $restored"
echo "crm contact list fast sql passed"
