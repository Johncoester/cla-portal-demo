#!/bin/bash
# CRM list paging (fix D). Disposable local Postgres only.
# Does not connect to hosted TEST or production. No DDL there.
# The paged deals match crm_deals for every role fix C checks.
# The paged clients match the client list for the same roles.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_list_page_$$"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q)
MIGC="$ROOT/supabase/migrations/20261208020000_crm_deals_list_fast.sql"
MIGD="$ROOT/supabase/migrations/20261208180000_crm_list_server_page.sql"
RBD="$ROOT/supabase/rollbacks/20261208180000_crm_list_server_page.sql"
HARNESS="$ROOT/test/sql/crm-deals-list-fast-harness.sql"
BEFORE="$ROOT/docs/specs/crm-deals-list-fast-before.sql"
FILTERS="$ROOT/docs/specs/crm-list-server-page-before.sql"
cleanup() { sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true; }
trap cleanup EXIT
chmod a+rX "$ROOT" "$ROOT/supabase" "$ROOT/supabase/migrations" "$ROOT/supabase/rollbacks" "$ROOT/docs" "$ROOT/docs/specs" "$ROOT/test" "$ROOT/test/sql" "$MIGC" "$MIGD" "$RBD" "$HARNESS" "$BEFORE" "$FILTERS" || true

echo "database"
sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null
sudo -u postgres psql -d postgres -c "create database \"$DB\";" >/dev/null
"${PSQL[@]}" -d "$DB" -f "$HARNESS"
"${PSQL[@]}" -d "$DB" -f "$BEFORE"
"${PSQL[@]}" -d "$DB" -c "revoke all on function public.crm_deals(text,text,uuid,text) from public; grant execute on function public.crm_deals(text,text,uuid,text) to authenticated, service_role;"
"${PSQL[@]}" -d "$DB" -f "$MIGC" >/dev/null

echo "columns the page reads"
"${PSQL[@]}" -d "$DB" <<'SQL'
alter table public.profiles add column if not exists can_own_crm boolean not null default false;
alter table public.contacts add column if not exists email text not null default '';
alter table public.contacts add column if not exists phone text not null default '';
alter table public.contacts add column if not exists company text not null default '';
alter table public.contacts add column if not exists contact_type text;
alter table public.contacts add column if not exists crm_owner_id uuid;
alter table public.contacts add column if not exists account_id uuid;
alter table public.contacts add column if not exists crm_stage text;
alter table public.contacts add column if not exists last_contacted_on date;
alter table public.contacts add column if not exists tags text[] not null default '{}';
alter table public.contacts add column if not exists crm_notes text not null default '';
alter table public.contacts add column if not exists crm_archived_at timestamptz;
alter table public.contacts add column if not exists crm_lead_id uuid;
alter table public.contacts add column if not exists lead_source text;
alter table public.contacts add column if not exists relationship_status text;
alter table public.contacts add column if not exists custom jsonb not null default '{}';
alter table public.contacts add column if not exists created_at timestamptz not null default '2026-01-15 12:00:00+00';
alter table public.contacts add column if not exists modified_at timestamptz;
alter table public.contacts add column if not exists role_in_company text not null default '';
alter table public.contacts add column if not exists title text not null default '';
alter table public.contacts add column if not exists mobile text not null default '';
alter table public.contacts add column if not exists assistant text not null default '';
alter table public.contacts add column if not exists asst_phone text not null default '';
alter table public.contacts add column if not exists agent_split numeric;
alter table public.contacts add column if not exists license_no text not null default '';
alter table public.contacts add column if not exists sales_volume_last_year numeric;
alter table public.contacts add column if not exists deals_closed_last_year integer;
alter table public.contacts add column if not exists zillow_url text not null default '';
alter table public.contacts add column if not exists crm_street text not null default '';
alter table public.contacts add column if not exists crm_city text not null default '';
alter table public.contacts add column if not exists crm_state text not null default '';
alter table public.contacts add column if not exists crm_zip text not null default '';
alter table public.contacts add column if not exists crm_county text not null default '';
alter table public.contacts add column if not exists links jsonb not null default '{}';
alter table public.contacts add column if not exists is_demo boolean not null default false;
alter table public.contacts add column if not exists lender_role text;
alter table public.deals add column if not exists notes text not null default '';
alter table public.deals add column if not exists lender_name text;
alter table public.deals add column if not exists lender_contact text;
alter table public.deals add column if not exists processor_id uuid;
alter table public.deal_participants add column if not exists created_at timestamptz not null default '2026-01-01 00:00:00+00';
create table if not exists public.crm_accounts (id uuid primary key, name text not null default '');
create table if not exists public.client_sales_reps (client_id uuid not null, sales_id uuid not null);
create table if not exists public.crm_activities (
  id uuid primary key default gen_random_uuid(), entity text not null, entity_id uuid not null,
  occurred_on timestamptz, created_at timestamptz not null default now(), created_by uuid);
alter table public.crm_accounts enable row level security;
alter table public.client_sales_reps enable row level security;
create table if not exists public.crm_custom_fields (
  id uuid primary key,
  entity text not null,
  label text not null default 'Field',
  type text not null,
  archived_at timestamptz,
  encrypted boolean not null default false
);
alter table public.crm_activities enable row level security;
drop policy if exists harness_none on public.crm_accounts;
drop policy if exists harness_none on public.client_sales_reps;
drop policy if exists harness_none on public.crm_activities;
create policy harness_none on public.crm_accounts for select to authenticated using (false);
create policy harness_none on public.client_sales_reps for select to authenticated using (false);
create policy harness_none on public.crm_activities for select to authenticated using (false);
SQL

python3 - << PY
from pathlib import Path
root = Path("$ROOT")
h = (root / "test/sql/crm-contact-list-fast-harness.sql").read_text()
start = h.find("CREATE OR REPLACE FUNCTION private.crm_editor()")
end = h.find("CREATE OR REPLACE FUNCTION private.crm_user()")
Path("/tmp/contact_helpers.sql").write_text(h[start:end])
m = (root / "supabase/migrations/20261204120000_crm_contact_list_fast.sql").read_text()
a = m.find("create or replace function private.crm_contact_rows")
b = m.find("create or replace function private.rpc_crm_contact_list()")
Path("/tmp/contact_rows.sql").write_text(m[a:b])
a = m.find("create or replace function private.rpc_crm_contact_page(p_limit integer")
b = m.find("create or replace function private.rpc_crm_contact_nav")
pub = m.find("create or replace function public.crm_contact_page(")
pub_end = m.find("create or replace function public.crm_contact_nav")
Path("/tmp/old_contact_page.sql").write_text(m[a:b] + "\n" + m[pub:pub_end])
o = (root / "supabase/migrations/20261202130000_crm_deal_order_fields_loan_officer.sql").read_text()
a = o.find("create or replace function public.crm_deal_order_fields()")
b = o.find("revoke all on function public.crm_deal_order_fields()")
Path("/tmp/order0.sql").write_text(o[a:b])
print("extracted")
PY
"${PSQL[@]}" -d "$DB" -f /tmp/contact_helpers.sql
"${PSQL[@]}" -d "$DB" -f /tmp/contact_rows.sql
"${PSQL[@]}" -d "$DB" -f /tmp/old_contact_page.sql
"${PSQL[@]}" -d "$DB" -f /tmp/order0.sql
"${PSQL[@]}" -d "$DB" -f "$FILTERS"

echo "date bounds the page filters use"
sed -n '30,118p' "$ROOT/supabase/migrations/20261112130000_crm_date_ops.sql" | "${PSQL[@]}" -d "$DB"
"${PSQL[@]}" -d "$DB" -c "revoke all on function public.crm_date_bounds(jsonb, timestamptz) from public, anon; grant execute on function public.crm_date_bounds(jsonb, timestamptz) to authenticated;"

echo "apply paging"
"${PSQL[@]}" -d "$DB" -f "$MIGD"

echo "re-apply refuses"
if "${PSQL[@]}" -d "$DB" -f "$MIGD" >/tmp/reapply.err 2>&1; then echo "FAIL re-apply succeeded"; exit 1; fi
grep -q "drift:" /tmp/reapply.err || { echo "FAIL re-apply did not stop"; cat /tmp/reapply.err; exit 1; }
echo "re-apply refused"

echo "blank names sort last"
"${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/migrations/20261208230000_crm_list_blank_name.sql"
if "${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/migrations/20261208230000_crm_list_blank_name.sql" >/tmp/blank-reapply.err 2>&1; then echo "FAIL blank-name re-apply succeeded"; exit 1; fi
grep -q "drift:" /tmp/blank-reapply.err || { echo "FAIL blank-name re-apply did not stop"; cat /tmp/blank-reapply.err; exit 1; }
echo "blank-name re-apply refused"

# Named deals and clients from the fix C fixture, enough for every role.
"${PSQL[@]}" -d "$DB" <<'SQL'
insert into public.profiles (id, first_name, last_name, role, status, is_admin, is_demo) values
 ('11111111-1111-4111-8111-111111111111','Sue','Super','Super admin','active',true,false),
 ('22222222-2222-4222-8222-222222222222','Ann','Admin','Admin','active',true,false),
 ('33333333-3333-4333-8333-333333333333','Pat','Proc','Processor','active',false,false),
 ('44444444-4444-4444-8444-444444444444','Pre','Proc','Preprocessor','active',false,false),
 ('55555555-5555-4555-8555-555555555555','Sam','Sales','Sales Person','active',false,false),
 ('66666666-6666-4666-8666-666666666666','Terry','Team','Sales Team','active',false,false),
 ('77777777-7777-4777-8777-777777777777','Tina','Coord','Transaction Coordinator','active',false,false),
 ('88888888-8888-4888-8888-888888888888','Ed','Emp','Employee','active',false,false),
 ('99999999-9999-4999-8999-999999999999','Out','Side','Outside user','active',false,false),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Dis','Abled','Sales Person','disabled',false,false),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Demo','Proc','Processor','active',false,true),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','Rem','Oved','Sales Person','removed',false,false),
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','Dana','Other','Sales Person','active',false,false),
 ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','Fill','Person','Sales Person','active',false,false);
insert into public.role_module_access (role, module, allowed) values
 ('Processor','crm',true),('Processor','crm_all_deals',true),
 ('Preprocessor','crm',true),('Preprocessor','crm_all_deals',true),
 ('Sales Person','crm',true),('Sales Person','crm_all_deals',false),
 ('Sales Team','crm',true),('Sales Team','crm_all_deals',true);
insert into public.crm_picklist_options (list_key, value, label, retired) values
 ('leadSource','Google Ads','Google Ads',false);
insert into public.contacts (id, first_name, last_name, email, crm_county, crm_state, relationship_status, profile_id) values
 ('c1000000-0000-4000-8000-000000000001','Casey','Buyer','casey@example.test','Montgomery','MD','Prospecting', null),
 ('c1000000-0000-4000-8000-000000000002','Sydney','Seller','sydney@example.test','Howard','MD','', null),
 ('c1000000-0000-4000-8000-000000000003','Alex','Agent','alex@example.test','','MD','', null),
 ('c1000000-0000-4000-8000-000000000004','Sam','Sales','sam@example.test','','','', '55555555-5555-4555-8555-555555555555'),
 ('c1000000-0000-4000-8000-000000000005','Len','Lender','len@example.test','','','', null),
 ('c1000000-0000-4000-8000-000000000006','Patty','Buyer','patty@example.test','Montgomery','MD','', null);
insert into public.deals (id, street, city, state, zip, file_number, purchase_price, loan_amount, status, closing_date, open_date, county, transaction_type, created_at, is_demo) values
 ('d1000000-0000-4000-8000-000000000001','1 Main','Rockville','MD','20850','MD-1',100000,null,'Open','2026-12-20','2026-01-02','Montgomery','Purchase','2026-01-02 15:04:05+00',false),
 ('d1000000-0000-4000-8000-000000000002','2 Main','Rockville','MD','20850','MD-2',200000,80000,'Closed',null,'2026-02-02','Montgomery','Refinance','2026-02-02 15:04:05+00',false),
 ('d1000000-0000-4000-8000-000000000003','3 Main','Rockville','MD','','MD-3',null,null,'Cancelled','2026-03-01','2026-03-01','','Purchase','2026-03-01 15:04:05+00',false),
 ('d1000000-0000-4000-8000-000000000004','4 Main','Rockville','MD','20850','MD-4',400,10.50,'On Hold','2026-01-01','2026-01-01','Howard','Purchase','2026-01-01 15:04:05+00',false),
 ('d1000000-0000-4000-8000-000000000005','5 Demo','Baltimore','MD','21201','MD-DEMO',5,1,'Open','2026-06-01','2026-06-01','Baltimore','Purchase','2026-06-01 15:04:05+00',true),
 ('d1000000-0000-4000-8000-000000000006','6 Other','Rockville','MD','20850','MD-6',6,null,'Open','2026-07-01','2026-07-01','Montgomery','Purchase','2026-07-01 15:04:05+00',false),
 ('d1000000-0000-4000-8000-000000000007','7 Hold','Rockville','MD','20850','MD-7',7,null,'Active','2026-12-20','2026-01-01','Montgomery','Purchase','2026-01-03 15:04:05+00',false),
 ('d1000000-0000-4000-8000-000000000008','8 Same','Rockville','MD','20850','MD-8',8,null,'Open','2026-12-20','2026-01-01','Montgomery','Purchase','2026-01-04 15:04:05+00',false);
insert into public.deal_sales_people (deal_id, sales_id, added_at) values
 ('d1000000-0000-4000-8000-000000000001','55555555-5555-4555-8555-555555555555','2026-01-02 00:00:00+00'),
 ('d1000000-0000-4000-8000-000000000002','66666666-6666-4666-8666-666666666666','2026-02-02 00:00:00+00'),
 ('d1000000-0000-4000-8000-000000000004','cccccccc-cccc-4ccc-8ccc-cccccccccccc','2026-01-01 00:00:00+00'),
 ('d1000000-0000-4000-8000-000000000004','55555555-5555-4555-8555-555555555555','2026-01-02 00:00:00+00'),
 ('d1000000-0000-4000-8000-000000000005','55555555-5555-4555-8555-555555555555','2026-06-01 00:00:00+00'),
 ('d1000000-0000-4000-8000-000000000006','dddddddd-dddd-4ddd-8ddd-dddddddddddd','2026-07-01 00:00:00+00'),
 ('d1000000-0000-4000-8000-000000000008','55555555-5555-4555-8555-555555555555','2026-01-01 00:00:00+00');
insert into public.deal_participants (id, deal_id, contact_id, role) values
 ('a1000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','Client-Buyer'),
 ('a1000000-0000-4000-8000-000000000002','d1000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-000000000002','Client-Seller');
SQL

echo "deal page matches the full list"
"${PSQL[@]}" -d "$DB" <<'SQL'
create function public.page_chk(label text, uid uuid, st text, ow text, client uuid, src text) returns void
language plpgsql security definer set search_path to pg_catalog, public as $fn$
declare whole jsonb; page jsonb; rows jsonb; n int; es text; em text; es2 text; em2 text;
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  begin
    whole := public.crm_deals(st, ow, client, src);
    es := null; em := null;
  exception when others then es := sqlstate; em := sqlerrm; whole := null; end;
  begin
    page := public.crm_deal_page(jsonb_strip_nulls(jsonb_build_object(
      'status', st, 'ownerId', ow, 'clientId', client, 'source', src, 'limit', 100, 'offset', 0)));
    es2 := null; em2 := null;
  exception when others then es2 := sqlstate; em2 := sqlerrm; page := null; end;
  if es is not null or es2 is not null then
    if es is distinct from es2 or em is distinct from em2 then
      raise exception '% error full % % page % %', label, es, em, es2, em2;
    end if;
    return;
  end if;
  rows := page->'rows';
  n := jsonb_array_length(whole);
  if (page->>'total')::int is distinct from n then raise exception '% total % expected %', label, page->>'total', n; end if;
  if jsonb_array_length(rows) is distinct from n then raise exception '% page length', label; end if;
  if (select string_agg(x->>'id', ',' order by ord) from jsonb_array_elements(whole) with ordinality e(x, ord))
     is distinct from
     (select string_agg(x->>'id', ',' order by ord) from jsonb_array_elements(rows) with ordinality e(x, ord)) then
    raise exception '% order differs', label;
  end if;
  if exists (
    select 1 from jsonb_array_elements(whole) f
    join jsonb_array_elements(rows) r on r->>'id' = f->>'id'
    where f <> r) then
    raise exception '% a row differs from crm_deals', label;
  end if;
end $fn$;
set role authenticated;
select public.page_chk('super', '11111111-1111-4111-8111-111111111111', null, null, null, null);
select public.page_chk('admin', '22222222-2222-4222-8222-222222222222', null, null, null, null);
select public.page_chk('proc', '33333333-3333-4333-8333-333333333333', null, null, null, null);
select public.page_chk('pre', '44444444-4444-4444-8444-444444444444', null, null, null, null);
select public.page_chk('sales', '55555555-5555-4555-8555-555555555555', null, null, null, null);
select public.page_chk('team', '66666666-6666-4666-8666-666666666666', null, null, null, null);
select public.page_chk('tc', '77777777-7777-4777-8777-777777777777', null, null, null, null);
select public.page_chk('emp', '88888888-8888-4888-8888-888888888888', null, null, null, null);
select public.page_chk('out', '99999999-9999-4999-8999-999999999999', null, null, null, null);
select public.page_chk('dis', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, null, null);
select public.page_chk('demo', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, null, null, null);
select public.page_chk('open', '22222222-2222-4222-8222-222222222222', 'Open', null, null, null);
select public.page_chk('client', '22222222-2222-4222-8222-222222222222', null, null, 'c1000000-0000-4000-8000-000000000001', null);
select public.page_chk('src', '22222222-2222-4222-8222-222222222222', null, null, null, 'buyer');
reset role;
SQL
echo "deal page parity ok"

echo "client page matches the list"
"${PSQL[@]}" -d "$DB" <<'SQL'
-- The list function from the fast migration is not installed here. Compare the page
-- with archived=all to every pooled contact the row builder returns, for each role.
create function public.contact_chk(label text, uid uuid) returns void
language plpgsql security definer set search_path to pg_catalog, public as $fn$
declare page jsonb; ids uuid[]; n int; es text; em text;
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  begin
    page := public.crm_contact_page(100, 0, '{"archived":"all","sort":"name","dir":"asc"}'::jsonb);
    es := null; em := null;
  exception when others then es := sqlstate; em := sqlerrm; page := null; end;
  if es is not null then
    if es <> '42501' then raise exception '% unexpected % %', label, es, em; end if;
    return;
  end if;
  select coalesce(array_agg(c.id order by lower(btrim(c.first_name || ' ' || c.last_name)), c.id), '{}') into ids
    from public.contacts c
   where not exists (select 1 from public.profiles p where p.id = c.profile_id and p.role <> 'Outside user' and p.status <> 'removed');
  n := cardinality(ids);
  if (page->>'total')::int is distinct from n then raise exception '% total % expected %', label, page->>'total', n; end if;
  if (select string_agg(x->>'id', ',' order by ord) from jsonb_array_elements(page->'rows') with ordinality e(x, ord))
     is distinct from (select string_agg(id::text, ',' order by ord) from unnest(ids) with ordinality u(id, ord)) then
    raise exception '% client order differs', label;
  end if;
  if exists (
    select 1 from unnest(ids) u(id)
    join private.crm_contact_rows(ids) r on r.id = u.id
    join jsonb_array_elements(page->'rows') j on (j->>'id')::uuid = u.id
    where r.j is distinct from j) then
    raise exception '% a client row differs from crm_contact_rows', label;
  end if;
end $fn$;
-- crm_contact_rows is owner-only. The check runs as the table owner, then set role inside.
set role authenticated;
select public.contact_chk('super', '11111111-1111-4111-8111-111111111111');
select public.contact_chk('admin', '22222222-2222-4222-8222-222222222222');
select public.contact_chk('proc', '33333333-3333-4333-8333-333333333333');
select public.contact_chk('pre', '44444444-4444-4444-8444-444444444444');
select public.contact_chk('sales', '55555555-5555-4555-8555-555555555555');
select public.contact_chk('team', '66666666-6666-4666-8666-666666666666');
select public.contact_chk('tc', '77777777-7777-4777-8777-777777777777');
select public.contact_chk('emp', '88888888-8888-4888-8888-888888888888');
select public.contact_chk('demo', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
select public.contact_chk('out', '99999999-9999-4999-8999-999999999999');
select public.contact_chk('dis', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
reset role;
-- search and county stay on the server, and page 2 does not repeat page 1
set role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222', false);
do $p$
declare a jsonb; b jsonb;
begin
  a := public.crm_contact_page(1, 0, '{"q":"casey","archived":"all"}'::jsonb);
  if (a->>'total')::int <> 1 or a->'rows'->0->>'email' is distinct from 'casey@example.test' then
    raise exception 'search page %', a;
  end if;
  a := public.crm_contact_page(1, 0, '{"county":"Montgomery","archived":"all","sort":"name"}'::jsonb);
  b := public.crm_contact_page(1, 1, '{"county":"Montgomery","archived":"all","sort":"name"}'::jsonb);
  if (a->>'total')::int <> 2 then raise exception 'county total %', a->>'total'; end if;
  if a->'rows'->0->>'id' = b->'rows'->0->>'id' then raise exception 'page 2 repeated page 1'; end if;
  a := public.crm_deal_client_search('cas');
  if jsonb_array_length(a) <> 1 or a->0->>'name' is distinct from 'Casey Buyer' then raise exception 'typeahead %', a; end if;
  if jsonb_array_length(public.crm_deal_client_search('')) <> 0 then raise exception 'blank typeahead'; end if;
end $p$;
reset role;
SQL
echo "client page parity ok"

echo "criteria, search, and sort match the list rules"
"${PSQL[@]}" -d "$DB" <<'SQL'
update public.contacts set first_name = 'Ann', relationship_status = 'Active', custom = '{}'::jsonb where id = 'c1000000-0000-4000-8000-000000000001';
update public.contacts set relationship_status = 'Cold', custom = '{"color":"Blue"}'::jsonb where id = 'c1000000-0000-4000-8000-000000000002';
update public.contacts set created_at = '2020-01-01' where id = 'c1000000-0000-4000-8000-000000000003';
update public.deals set loan_amount = 10, purchase_price = 500000, transaction_type = 'Purchase' where id = 'd1000000-0000-4000-8000-000000000001';
update public.deals set loan_amount = 400000, purchase_price = 1000, transaction_type = 'Refinance' where id = 'd1000000-0000-4000-8000-000000000002';
insert into public.crm_activities (id, entity, entity_id, occurred_on, created_at)
values ('a1000000-0000-4000-8000-0000000000d1', 'deal', 'd1000000-0000-4000-8000-000000000001', '2026-06-01', '2020-01-01')
on conflict (id) do nothing;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222', false);
set role authenticated;
do $p$
declare a jsonb; n int;
begin
  a := public.crm_contact_page(50, 0, '{"archived":"all","criteria":[{"field":"firstName","op":"is","value":"Ann"}]}'::jsonb);
  if (a->>'total')::int <> 1 or a->'rows'->0->>'name' not like 'Ann %' then raise exception 'first name %', a; end if;
  a := public.crm_contact_page(50, 0, '{"archived":"all","criteria":[{"field":"relationshipStatus","op":"is","value":"Active|Cold"}]}'::jsonb);
  if (a->>'total')::int <> 2 then raise exception 'pipe status %', a->>'total'; end if;
  a := public.crm_contact_page(50, 0, '{"archived":"all","criteria":[{"field":"createdAt","op":"is","value":"cur_year"}]}'::jsonb);
  n := (a->>'total')::int;
  if n < 1 then raise exception 'current year %', a; end if;
  if exists (select 1 from jsonb_array_elements(a->'rows') r where r->>'id' = 'c1000000-0000-4000-8000-000000000003') then raise exception '2020 contact was in the current year'; end if;
  a := public.crm_contact_page(50, 0, '{"archived":"all","custom":{"color":"none"}}'::jsonb);
  if not exists (select 1 from jsonb_array_elements(a->'rows') r where r->>'id' = 'c1000000-0000-4000-8000-000000000001') then raise exception 'blank custom was left out %', a->>'total'; end if;
  if exists (select 1 from jsonb_array_elements(a->'rows') r where r->>'id' = 'c1000000-0000-4000-8000-000000000002') then raise exception 'filled custom matched none'; end if;
  a := public.crm_deal_page('{"status":"All","criteria":[{"field":"loanAmount","op":"gt","value":"300000"}]}'::jsonb);
  if (a->>'total')::int <> 1 or a->'rows'->0->>'fileNumber' is distinct from 'MD-2' then raise exception 'loan amount used the price %', a; end if;
  a := public.crm_deal_page('{"status":"All","criteria":[{"field":"stage","op":"is","value":"Opened"}]}'::jsonb);
  if (a->>'total')::int < 1 or exists (select 1 from jsonb_array_elements(a->'rows') r where r->>'status' = 'Closed') then raise exception 'stage %', a->>'total'; end if;
  a := public.crm_deal_page('{"status":"All","criteria":[{"field":"transactionType","op":"is","value":"Purchase"}]}'::jsonb);
  if (a->>'total')::int < 1 then raise exception 'transaction type %', a; end if;
  a := public.crm_deal_page('{"status":"All","criteria":[{"field":"lastActivityAt","op":"not_empty"}]}'::jsonb);
  if (a->>'total')::int < 1 then raise exception 'last activity ignored occurred_on %', a->>'total'; end if;
  a := public.crm_deal_page('{"status":"All","q":"%"}'::jsonb);
  if (a->>'total')::int <> 0 then raise exception 'percent matched every deal %', a->>'total'; end if;
  a := public.crm_contact_page(50, 0, '{"archived":"all","dates":[{"field":"createdAt","op":"between","value":"2026-01-01","value2":"2026-12-31"}]}'::jsonb);
  if exists (select 1 from jsonb_array_elements(a->'rows') r where r->>'id' = 'c1000000-0000-4000-8000-000000000003') then raise exception 'date filter kept 2020'; end if;
  if (a->>'total')::int < 1 then raise exception 'date filter matched nothing %', a->>'total'; end if;
  a := public.crm_contact_page(5, 0, '{"archived":"all","sort":"roleInCompany"}'::jsonb);
  if jsonb_array_length(a->'rows') < 1 then raise exception 'role sort %', a; end if;
  begin
    perform public.crm_deal_page('{"status":"Open","sort":"lenderName"}'::jsonb);
    raise exception 'an unsupported deal sort was accepted';
  exception when sqlstate '22023' then null;
  end;
end $p$;
reset role;
SQL
echo "criteria parity ok"

echo "fuzz against the list"
TZ=America/New_York PGDATABASE="$DB" node "$ROOT/test/test-crm-page-fuzz.js"

echo "clients page time at about TEST size and ten times that"
"${PSQL[@]}" -d "$DB" <<'SQL'
insert into public.contacts (id, first_name, last_name, email, crm_county, crm_state, relationship_status)
select (substr(md5('t'||g::text),1,8)||'-'||substr(md5('t'||g::text),9,4)||'-4'||substr(md5('t'||g::text),13,3)||'-8'||substr(md5('t'||g::text),17,3)||'-'||substr(md5('t'||g::text),20,12))::uuid,
       case when g % 17 = 0 then '' else 'Scale' end, case when g % 17 = 0 then '' else g::text end,
       't'||g||'@example.test', case when g % 2 = 0 then 'Montgomery' else '' end, 'MD', 'Prospecting'
from generate_series(1, (select greatest(0, 1617 - count(*)::int) from public.contacts)) g;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222', false);
set role authenticated;
do $t$
declare t0 timestamptz; ms numeric; j jsonb; n int;
begin
  for n in 1..2 loop
    t0 := clock_timestamp();
    j := public.crm_contact_page(100, 0, '{"sort":"name","dir":"asc"}'::jsonb);
    ms := round(extract(epoch from clock_timestamp()-t0)*1000);
    raise notice 'TEST-size contact page run % % ms total %', n, ms, j->>'total';
  end loop;
  t0 := clock_timestamp();
  j := public.crm_deal_page('{"status":"Open","limit":100,"sort":"closingDate","dir":"desc"}'::jsonb);
  ms := round(extract(epoch from clock_timestamp()-t0)*1000);
  raise notice 'TEST-size deal page % ms total %', ms, j->>'total';
end $t$;
reset role;
explain (analyze, buffers)
select c.id
  from public.contacts c
 where not exists (select 1 from public.profiles p where p.id = c.profile_id and p.role <> 'Outside user' and p.status <> 'removed')
 order by nullif(lower(btrim(coalesce(c.first_name,'') || ' ' || coalesce(c.last_name,''))), '') asc nulls last, c.id
 limit 100;
SQL
"${PSQL[@]}" -d "$DB" <<'SQL'
insert into public.contacts (id, first_name, last_name, email, crm_county, crm_state, relationship_status)
select (substr(md5('x'||g::text),1,8)||'-'||substr(md5('x'||g::text),9,4)||'-4'||substr(md5('x'||g::text),13,3)||'-8'||substr(md5('x'||g::text),17,3)||'-'||substr(md5('x'||g::text),20,12))::uuid,
       'Wide', g::text, 'x'||g||'@example.test', 'Howard', 'MD', 'Prospecting'
from generate_series(1, (select greatest(0, 16170 - count(*)::int) from public.contacts)) g;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222', false);
set role authenticated;
do $t$
declare t0 timestamptz; ms numeric; j jsonb; n int;
begin
  for n in 1..2 loop
    t0 := clock_timestamp();
    j := public.crm_contact_page(100, 0, '{"sort":"name","dir":"asc"}'::jsonb);
    ms := round(extract(epoch from clock_timestamp()-t0)*1000);
    raise notice '10x contact page run % % ms total %', n, ms, j->>'total';
  end loop;
end $t$;
reset role;
SQL

echo "scale 110000 contacts and 22000 deals"
"${PSQL[@]}" -d "$DB" <<'SQL'
insert into public.contacts (id, first_name, last_name, email, crm_county, crm_state, relationship_status)
select (substr(md5('sc'||g::text),1,8)||'-'||substr(md5('sc'||g::text),9,4)||'-4'||substr(md5('sc'||g::text),13,3)||'-8'||substr(md5('sc'||g::text),17,3)||'-'||substr(md5('sc'||g::text),20,12))::uuid,
       'Scale', g::text, 's'||g||'@example.test', case when g % 2 = 0 then 'Montgomery' else 'Howard' end, 'MD', 'Prospecting'
from generate_series(1, (select 110000 - count(*) from public.contacts)) g;
insert into public.deals (id, street, city, state, zip, file_number, purchase_price, status, closing_date, open_date, county, transaction_type, created_at, is_demo)
select (substr(md5('sd'||g::text),1,8)||'-'||substr(md5('sd'||g::text),9,4)||'-4'||substr(md5('sd'||g::text),13,3)||'-8'||substr(md5('sd'||g::text),17,3)||'-'||substr(md5('sd'||g::text),20,12))::uuid,
       g::text||' Pine', 'Rockville', 'MD', '20850', 'SC-'||g, 1000+g, 'Open', date '2026-04-01', date '2026-01-01', 'Montgomery', 'Purchase', timestamptz '2026-01-15 12:00:00+00', false
from generate_series(1, (select 22000 - count(*) from public.deals)) g;
insert into public.deal_sales_people (deal_id, sales_id, added_at)
select d.id, '55555555-5555-4555-8555-555555555555', timestamptz '2026-01-15 12:00:00+00'
from public.deals d where d.file_number like 'SC-%'
  and not exists (select 1 from public.deal_sales_people s where s.deal_id = d.id);
insert into public.deal_participants (id, deal_id, contact_id, role)
select (substr(md5('sp'||g::text),1,8)||'-'||substr(md5('sp'||g::text),9,4)||'-4'||substr(md5('sp'||g::text),13,3)||'-8'||substr(md5('sp'||g::text),17,3)||'-'||substr(md5('sp'||g::text),20,12))::uuid,
       (substr(md5('sd'||g::text),1,8)||'-'||substr(md5('sd'||g::text),9,4)||'-4'||substr(md5('sd'||g::text),13,3)||'-8'||substr(md5('sd'||g::text),17,3)||'-'||substr(md5('sd'||g::text),20,12))::uuid,
       (substr(md5('sc'||g::text),1,8)||'-'||substr(md5('sc'||g::text),9,4)||'-4'||substr(md5('sc'||g::text),13,3)||'-8'||substr(md5('sc'||g::text),17,3)||'-'||substr(md5('sc'||g::text),20,12))::uuid,
       'Client-Buyer'
from generate_series(1, 40) g;
analyze public.contacts, public.deals, public.deal_sales_people, public.deal_participants;
create table if not exists public.crm_leads (id uuid primary key, first_name text, last_name text, email text, owner_id uuid);
insert into public.crm_leads (id, first_name, last_name, email)
select (substr(md5('sl'||g::text),1,8)||'-'||substr(md5('sl'||g::text),9,4)||'-4'||substr(md5('sl'||g::text),13,3)||'-8'||substr(md5('sl'||g::text),17,3)||'-'||substr(md5('sl'||g::text),20,12))::uuid,
       'Lead', g::text, 'l'||g||'@example.test'
from generate_series(1, 110000) g
on conflict do nothing;
create table if not exists public.crm_accounts (id uuid primary key, name text not null default '');
insert into public.crm_accounts (id, name)
select (substr(md5('sa'||g::text),1,8)||'-'||substr(md5('sa'||g::text),9,4)||'-4'||substr(md5('sa'||g::text),13,3)||'-8'||substr(md5('sa'||g::text),17,3)||'-'||substr(md5('sa'||g::text),20,12))::uuid,
       'Company '||g
from generate_series(1, 110000) g
on conflict do nothing;
SQL
"${PSQL[@]}" -d "$DB" <<'SQL'
create temp table page_ids as select id from public.deals where is_demo = false order by file_number limit 100;
grant select on page_ids to authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222', false);
set role authenticated;
do $t$
declare t0 timestamptz; ms numeric; j jsonb; i int; ids uuid[];
begin
  select array_agg(id) into ids from page_ids;
  for i in 1..2 loop
    t0 := clock_timestamp();
    j := public.crm_contact_page(100, 0, '{}'::jsonb);
    ms := round(extract(epoch from clock_timestamp()-t0)*1000);
    raise notice 'crm_contact_page run % % ms total %', i, ms, j->>'total';
  end loop;
  for i in 1..2 loop
    t0 := clock_timestamp();
    j := public.crm_deal_page('{"status":"Open","limit":100,"offset":0}'::jsonb);
    ms := round(extract(epoch from clock_timestamp()-t0)*1000);
    raise notice 'crm_deal_page run % % ms total %', i, ms, j->>'total';
  end loop;
  for i in 1..2 loop
    t0 := clock_timestamp();
    j := public.crm_deal_filters();
    ms := round(extract(epoch from clock_timestamp()-t0)*1000);
    raise notice 'crm_deal_filters run % % ms clients %', i, ms, jsonb_array_length(j->'clients');
  end loop;
  for i in 1..2 loop
    t0 := clock_timestamp();
    j := public.crm_deal_client_search('Scale');
    ms := round(extract(epoch from clock_timestamp()-t0)*1000);
    raise notice 'crm_deal_client_search run % % ms rows %', i, ms, jsonb_array_length(j);
    if jsonb_array_length(j) <> 20 then raise exception 'typeahead rows %', jsonb_array_length(j); end if;
    if j->0->>'name' not like 'Scale %' then raise exception 'typeahead name %', j->0->>'name'; end if;
  end loop;
  for i in 1..2 loop
    t0 := clock_timestamp();
    j := public.crm_contact_facets();
    ms := round(extract(epoch from clock_timestamp()-t0)*1000);
    raise notice 'crm_contact_facets run % % ms', i, ms;
  end loop;
  for i in 1..2 loop
    t0 := clock_timestamp();
    j := public.crm_deal_order_fields(ids);
    ms := round(extract(epoch from clock_timestamp()-t0)*1000);
    raise notice 'crm_deal_order_fields page run % % ms rows %', i, ms, jsonb_array_length(j);
  end loop;
end $t$;
reset role;
SQL
echo "leads and companies at 110000 (still the full read; paging them is out of scope)"
"${PSQL[@]}" -d "$DB" -c "explain (analyze, timing) select * from public.crm_leads;" | sed -n '/Execution Time/p'
"${PSQL[@]}" -d "$DB" -c "explain (analyze, timing) select * from public.crm_accounts;" | sed -n '/Execution Time/p'
echo "fingerprints"
"${PSQL[@]}" -d "$DB" -c "select n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as f, md5(pg_get_functiondef(p.oid)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname in ('rpc_crm_contact_page','crm_contact_page','crm_contact_criteria','crm_deal_criteria','crm_deal_page','crm_deal_client_search','crm_deal_order_fields','crm_contact_facets','crm_preset_span','crm_deal_filters') and n.nspname in ('public','private') order by 1;"
echo "rollback"
"${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/rollbacks/20261208230000_crm_list_blank_name.sql" >/dev/null
"${PSQL[@]}" -d "$DB" -f "$RBD" >/dev/null
got=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('public.crm_deal_filters()'::regprocedure))")
[[ "$got" == "270259c7a57f347ab09ae0d64dba04eb" ]] || { echo "FAIL filters restored $got"; exit 1; }
echo "rollback restored filters"
echo "crm list server page sql passed"
