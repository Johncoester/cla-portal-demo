#!/bin/bash
# CRM Deals list speed (fix C). Disposable local Postgres only.
# Does not connect to hosted TEST or production. No DDL there.
# Every role the list cares about: the new JSON matches the old JSON.
# A direct read of the tables, as a signed-in user, sees nothing (row security).
# The list function still returns the rows. Rollback restores the old body.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_deals_fast_$$"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q)
MIG="$ROOT/supabase/migrations/20261208020000_crm_deals_list_fast.sql"
RB="$ROOT/supabase/rollbacks/20261208020000_crm_deals_list_fast.sql"
HARNESS="$ROOT/test/sql/crm-deals-list-fast-harness.sql"
BEFORE="$ROOT/docs/specs/crm-deals-list-fast-before.sql"
cleanup() { sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true; }
trap cleanup EXIT
chmod a+rX "$ROOT" "$ROOT/supabase" "$ROOT/supabase/migrations" "$ROOT/supabase/rollbacks" "$ROOT/docs" "$ROOT/docs/specs" "$ROOT/test" "$ROOT/test/sql" "$MIG" "$RB" "$HARNESS" "$BEFORE" || true

echo "database"
sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null
sudo -u postgres psql -d postgres -c "create database \"$DB\";" >/dev/null
"${PSQL[@]}" -d "$DB" -f "$HARNESS"
"${PSQL[@]}" -d "$DB" -f "$BEFORE"
"${PSQL[@]}" -d "$DB" -c "revoke all on function public.crm_deals(text,text,uuid,text) from public; grant execute on function public.crm_deals(text,text,uuid,text) to authenticated, service_role;"

got=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('public.crm_deals(text,text,uuid,text)'::regprocedure))")
[[ "$got" == "1ffe716e62a933e92d29ad42361f5fd2" ]] || { echo "FAIL old crm_deals md5 $got"; exit 1; }
helpers=$("${PSQL[@]}" -d "$DB" -tAc "select string_agg(md5(pg_get_functiondef(p.oid)), ' ' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where (n.nspname, p.proname) in (('private','business_source_label'),('private','can_access_deal'),('private','crm_deal_row'),('private','crm_deal_visible'),('private','crm_name'),('private','crm_option_label'),('private','linked_agent_roles'))")
[[ "$helpers" == "3dc6278dbfc35f3231f7588b5ca2ebd1 fa58c7601f4abfe643f7ced756ea5802 9419fb931008e699a2d888917f137f5a b623240207552315d4d581ec7585973a c0cf40a9f8f6955b75d137c5a65cce33 6a57d9af0de7e66791fb1544ebe8ee3b 286a729f5ac4690eef63ee8313d926cf" ]] || { echo "FAIL helper md5 $helpers"; exit 1; }
echo "old list md5 $got"

echo "seed"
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
 ('leadSource','Google Ads','Google Ads',false),
 ('leadSource','RetiredSrc','Old source',true);
insert into public.contacts (id, first_name, last_name, profile_id) values
 ('c1000000-0000-4000-8000-000000000001','Casey','Buyer', null),
 ('c1000000-0000-4000-8000-000000000002','Sydney','Seller', null),
 ('c1000000-0000-4000-8000-000000000003','Alex','Agent', null),
 ('c1000000-0000-4000-8000-000000000004','Sam','Sales','55555555-5555-4555-8555-555555555555'),
 ('c1000000-0000-4000-8000-000000000005','Len','Lender', null),
 ('c1000000-0000-4000-8000-000000000006','Patty','Buyer', null);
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
 ('e1000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','Client-Buyer'),
 ('e1000000-0000-4000-8000-000000000002','d1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000002','Client-Seller'),
 ('e1000000-0000-4000-8000-000000000003','d1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000003','Buyer Agent'),
 ('e1000000-0000-4000-8000-000000000004','d1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000003','Listing Agent'),
 ('e1000000-0000-4000-8000-000000000005','d1000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-000000000001','Client-Buyer'),
 ('e1000000-0000-4000-8000-000000000006','d1000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-000000000006','Client-Seller'),
 ('e1000000-0000-4000-8000-000000000007','d1000000-0000-4000-8000-000000000006','c1000000-0000-4000-8000-000000000004','Client-Buyer'),
 ('e1000000-0000-4000-8000-000000000008','d1000000-0000-4000-8000-000000000008','c1000000-0000-4000-8000-000000000001','Client-Buyer'),
 ('e1000000-0000-4000-8000-000000000009','d1000000-0000-4000-8000-000000000008','c1000000-0000-4000-8000-000000000006','Client-Buyer');
insert into public.deal_business_sources (deal_id, source) values
 ('d1000000-0000-4000-8000-000000000001','buyer:c1000000-0000-4000-8000-000000000001'),
 ('d1000000-0000-4000-8000-000000000002',''),
 ('d1000000-0000-4000-8000-000000000003','Google Ads'),
 ('d1000000-0000-4000-8000-000000000004','homeowner'),
 ('d1000000-0000-4000-8000-000000000006','lender:c1000000-0000-4000-8000-000000000005'),
 ('d1000000-0000-4000-8000-000000000007','not-a-code');

-- Top up to the TEST counts read on Dec 7 2026: 270 deals, 1344 contacts, 159 participants, 254 sales rows, 13 sources.
insert into public.contacts (id, first_name, last_name)
select (substr(md5('tc'||g::text),1,8)||'-'||substr(md5('tc'||g::text),9,4)||'-4'||substr(md5('tc'||g::text),13,3)||'-8'||substr(md5('tc'||g::text),17,3)||'-'||substr(md5('tc'||g::text),20,12))::uuid,
       'T'||g, 'Contact'
from generate_series(1, (select 1344 - count(*) from public.contacts)) g;
insert into public.deals (id, street, city, state, zip, file_number, purchase_price, loan_amount, status, closing_date, open_date, county, transaction_type, created_at, is_demo)
select (substr(md5('td'||g::text),1,8)||'-'||substr(md5('td'||g::text),9,4)||'-4'||substr(md5('td'||g::text),13,3)||'-8'||substr(md5('td'||g::text),17,3)||'-'||substr(md5('td'||g::text),20,12))::uuid,
       g::text||' Oak', 'Rockville', 'MD', '20850', 'TF-'||g, 1000+g, case when g % 4 = 0 then null else 400 end,
       'Open', date '2026-04-01' + g::int, date '2026-01-01', 'Montgomery', 'Purchase', timestamptz '2026-01-15 12:00:00+00', false
from generate_series(1, (select 270 - count(*) from public.deals)) g;
insert into public.deal_sales_people (deal_id, sales_id, added_at)
select d.id, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', timestamptz '2026-01-15 12:00:00+00'
from public.deals d
where d.file_number like 'TF-%'
  and not exists (select 1 from public.deal_sales_people s where s.deal_id = d.id)
order by d.file_number
limit (select greatest(254 - count(*), 0) from public.deal_sales_people);
insert into public.deal_participants (id, deal_id, contact_id, role)
select (substr(md5('tp'||g::text),1,8)||'-'||substr(md5('tp'||g::text),9,4)||'-4'||substr(md5('tp'||g::text),13,3)||'-8'||substr(md5('tp'||g::text),17,3)||'-'||substr(md5('tp'||g::text),20,12))::uuid,
       d.id, c.id, 'Client-Buyer'
from (
  select id, row_number() over (order by file_number) n from public.deals where file_number like 'TF-%'
) d
join (
  select id, row_number() over (order by id) n from public.contacts where first_name like 'T%'
) c on c.n = d.n
join generate_series(1, (select greatest(159 - count(*), 0) from public.deal_participants)) g on g = d.n;
insert into public.deal_business_sources (deal_id, source)
select d.id, 'Google Ads'
from public.deals d
where d.file_number like 'TF-%'
  and not exists (select 1 from public.deal_business_sources b where b.deal_id = d.id)
order by d.file_number
limit (select greatest(13 - count(*), 0) from public.deal_business_sources);
analyze public.deals, public.contacts, public.deal_participants, public.deal_sales_people, public.deal_business_sources, public.profiles;
SQL
counts=$("${PSQL[@]}" -d "$DB" -tAc "select (select count(*) from public.deals)||' '||(select count(*) from public.contacts)||' '||(select count(*) from public.deal_participants)||' '||(select count(*) from public.deal_sales_people)||' '||(select count(*) from public.deal_business_sources)")
[[ "$counts" == "270 1344 159 254 13" ]] || { echo "FAIL TEST-scale counts $counts"; exit 1; }
echo "TEST scale $counts"

echo "row security hides the tables from a signed-in user"
direct=$("${PSQL[@]}" -d "$DB" -tAc "select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222', false); set role authenticated; select count(*) from public.deals;" | tail -1 | tr -d '[:space:]')
[[ "$direct" == "0" ]] || { echo "FAIL direct deals $direct"; exit 1; }

echo "save the old list"
"${PSQL[@]}" -d "$DB" <<'SQL'
create function public.snap(label text, uid uuid, st text, ow text, client uuid, src text) returns void
language plpgsql security invoker as $fn$
declare j jsonb;
begin
  perform set_config('request.jwt.claim.sub', uid::text, false);
  begin
    j := public.crm_deals(st, ow, client, src);
    insert into public.list_before values (label, true, null, null, j);
  exception when others then
    insert into public.list_before values (label, false, sqlstate, sqlerrm, null);
  end;
end $fn$;
grant execute on function public.snap(text,uuid,text,text,uuid,text) to authenticated;
SQL
"${PSQL[@]}" -d "$DB" <<'SQL' >/dev/null
set role authenticated;
select public.snap('super', '11111111-1111-4111-8111-111111111111', null, null, null, null);
select public.snap('admin', '22222222-2222-4222-8222-222222222222', null, null, null, null);
select public.snap('proc', '33333333-3333-4333-8333-333333333333', null, null, null, null);
select public.snap('pre', '44444444-4444-4444-8444-444444444444', null, null, null, null);
select public.snap('sales', '55555555-5555-4555-8555-555555555555', null, null, null, null);
select public.snap('team', '66666666-6666-4666-8666-666666666666', null, null, null, null);
select public.snap('tc', '77777777-7777-4777-8777-777777777777', null, null, null, null);
select public.snap('emp', '88888888-8888-4888-8888-888888888888', null, null, null, null);
select public.snap('out', '99999999-9999-4999-8999-999999999999', null, null, null, null);
select public.snap('dis', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, null, null);
select public.snap('demo', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, null, null, null);
select public.snap('open', '22222222-2222-4222-8222-222222222222', 'Open', null, null, null);
select public.snap('allst', '22222222-2222-4222-8222-222222222222', 'All', null, null, null);
select public.snap('hold', '22222222-2222-4222-8222-222222222222', '  On Hold  ', null, null, null);
select public.snap('badst', '22222222-2222-4222-8222-222222222222', 'Nope', null, null, null);
select public.snap('ownnone', '22222222-2222-4222-8222-222222222222', null, 'none', null, null);
select public.snap('ownsam', '22222222-2222-4222-8222-222222222222', null, '55555555-5555-4555-8555-555555555555', null, null);
select public.snap('badown', '22222222-2222-4222-8222-222222222222', null, 'nope', null, null);
select public.snap('client', '22222222-2222-4222-8222-222222222222', null, null, 'c1000000-0000-4000-8000-000000000001', null);
select public.snap('srcb', '22222222-2222-4222-8222-222222222222', null, null, null, 'buyer');
select public.snap('srcn', '22222222-2222-4222-8222-222222222222', null, null, null, 'none');
select public.snap('srcg', '22222222-2222-4222-8222-222222222222', null, null, null, 'Google Ads');
select public.snap('salesother', '55555555-5555-4555-8555-555555555555', null, '66666666-6666-4666-8666-666666666666', null, null);
select public.snap('salesown', '55555555-5555-4555-8555-555555555555', null, '55555555-5555-4555-8555-555555555555', null, null);
reset role;
update public.role_module_access set allowed = true where role = 'Sales Person' and module = 'crm_all_deals';
set role authenticated;
select public.snap('salesall', '55555555-5555-4555-8555-555555555555', null, null, null, null);
reset role;
update public.role_module_access set allowed = false where role = 'Sales Person' and module = 'crm_all_deals';
update public.role_module_access set allowed = false where role = 'Processor' and module = 'crm';
set role authenticated;
select public.snap('procoff', '33333333-3333-4333-8333-333333333333', null, null, null, null);
reset role;
update public.role_module_access set allowed = true where role = 'Processor' and module = 'crm';
SQL

echo "visibility of the old list"
"${PSQL[@]}" -d "$DB" <<'SQL'
do $v$
declare n int; real_n int; demo_n int; sam int; sam_all int;
begin
  select count(*) into real_n from public.deals where not is_demo;
  select count(*) into demo_n from public.deals where is_demo;
  select count(*) into sam from public.deals d where not d.is_demo and exists (
    select 1 from public.deal_sales_people s where s.deal_id = d.id and s.sales_id = '55555555-5555-4555-8555-555555555555');
  select count(*) into sam_all from public.deals d where not d.is_demo and (
    exists (select 1 from public.deal_sales_people s where s.deal_id = d.id and s.sales_id = '55555555-5555-4555-8555-555555555555')
    or exists (select 1 from public.deal_participants p where p.deal_id = d.id and p.contact_id = 'c1000000-0000-4000-8000-000000000004'));
  if (select jsonb_array_length(body) from public.list_before where label = 'admin') is distinct from real_n then
    raise exception 'admin sees % real deals, expected %', (select jsonb_array_length(body) from public.list_before where label = 'admin'), real_n; end if;
  if (select jsonb_array_length(body) from public.list_before where label = 'super') is distinct from real_n
     or (select jsonb_array_length(body) from public.list_before where label = 'proc') is distinct from real_n
     or (select jsonb_array_length(body) from public.list_before where label = 'pre') is distinct from real_n
     or (select jsonb_array_length(body) from public.list_before where label = 'team') is distinct from real_n then
    raise exception 'a role that should see every real deal does not'; end if;
  if (select jsonb_array_length(body) from public.list_before where label = 'demo') is distinct from demo_n then
    raise exception 'demo processor sees the wrong files'; end if;
  if (select jsonb_array_length(body) from public.list_before where label = 'sales') is distinct from sam then
    raise exception 'sales person sees % expected %', (select jsonb_array_length(body) from public.list_before where label = 'sales'), sam; end if;
  if (select jsonb_array_length(body) from public.list_before where label = 'salesall') is distinct from sam_all then
    raise exception 'sales person with every deal sees % expected %', (select jsonb_array_length(body) from public.list_before where label = 'salesall'), sam_all; end if;
  if exists (select 1 from public.list_before where label in ('tc','emp','out','dis') and (ok or sqlstate is distinct from '42501' or message not like '%CLA staff only%')) then
    raise exception 'a refused role was allowed or got the wrong message'; end if;
  if exists (select 1 from public.list_before where label = 'procoff' and (ok or message not like '%turned off for your role%')) then
    raise exception 'a processor with CRM off was not refused'; end if;
  if exists (select 1 from public.list_before where label = 'salesother' and (ok or message not like '%only their own deals%')) then
    raise exception 'a sales person was allowed to ask for someone else'; end if;
  select count(*) into n from public.list_before;
  if n <> 26 then raise exception 'saved % calls', n; end if;
end $v$;
SQL
echo "old visibility ok"

clock() {
  local phase="$1" uid="$2"
  "${PSQL[@]}" -d "$DB" -tAc "select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated; do \$t\$ declare t0 timestamptz; ms numeric; n int; bytes int; begin t0 := clock_timestamp(); select jsonb_array_length(j), pg_column_size(j) into n, bytes from (select public.crm_deals(null,null,null,null) j) s; ms := round(extract(epoch from clock_timestamp()-t0)*1000); raise notice '${phase} % ms rows % bytes %', ms, n, bytes; end \$t\$;"
}

echo "time old TEST scale"
clock old-test-1 22222222-2222-4222-8222-222222222222
clock old-test-2 22222222-2222-4222-8222-222222222222

echo "apply"
"${PSQL[@]}" -d "$DB" -f "$MIG"
newmd5=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('public.crm_deals(text,text,uuid,text)'::regprocedure))")
[[ "$newmd5" == "1cb4379626985fccd20ddc99562349f6" ]] || { echo "FAIL new md5 $newmd5"; exit 1; }
echo "new list md5 $newmd5"

echo "parity"
"${PSQL[@]}" -d "$DB" <<'SQL' >/dev/null
create function public.canon(j jsonb) returns text language plpgsql immutable as $c$
declare t text := jsonb_typeof(j); k text; e jsonb; parts text[] := '{}'; r text;
begin
  if j is null or t = 'null' then return 'null'; end if;
  if t = 'object' then
    select string_agg(to_json(q.k)::text || ':' || public.canon(j -> q.k), ',' order by q.k) into r
      from jsonb_object_keys(j) q(k);
    return '{' || coalesce(r, '') || '}';
  elsif t = 'array' then
    for e in select value from jsonb_array_elements(j) loop
      parts := parts || public.canon(e);
    end loop;
    select string_agg(x, ',' order by x) into r from unnest(parts) x;
    return '[' || coalesce(r, '') || ']';
  else
    return j::text;
  end if;
end $c$;
create function public.chk(label text, uid uuid, st text, ow text, client uuid, src text) returns void
language plpgsql security invoker as $fn$
declare j jsonb; es text; em text; old public.list_before; ids_old text; ids_new text;
begin
  select * into old from public.list_before where list_before.label = chk.label;
  perform set_config('request.jwt.claim.sub', uid::text, false);
  begin
    j := public.crm_deals(st, ow, client, src);
    es := null; em := null;
  exception when others then
    es := sqlstate; em := sqlerrm; j := null;
  end;
  if old.ok then
    if es is not null then raise exception '% now errors % %', chk.label, es, em; end if;
    if j is distinct from old.body then raise exception '% JSON is not the same', chk.label; end if;
    if public.canon(j) is distinct from public.canon(old.body) then raise exception '% canonical JSON differs', chk.label; end if;
    select string_agg(x->>'id', ',' order by ord) into ids_old from jsonb_array_elements(old.body) with ordinality e(x, ord);
    select string_agg(x->>'id', ',' order by ord) into ids_new from jsonb_array_elements(j) with ordinality e(x, ord);
    if ids_old is distinct from ids_new then raise exception '% deal order differs', chk.label; end if;
  else
    if es is distinct from old.sqlstate or em is distinct from old.message then
      raise exception '% error % % expected % %', chk.label, es, em, old.sqlstate, old.message; end if;
  end if;
end $fn$;
grant execute on function public.chk(text,uuid,text,text,uuid,text) to authenticated;
set role authenticated;
select public.chk('super', '11111111-1111-4111-8111-111111111111', null, null, null, null);
select public.chk('admin', '22222222-2222-4222-8222-222222222222', null, null, null, null);
select public.chk('proc', '33333333-3333-4333-8333-333333333333', null, null, null, null);
select public.chk('pre', '44444444-4444-4444-8444-444444444444', null, null, null, null);
select public.chk('sales', '55555555-5555-4555-8555-555555555555', null, null, null, null);
select public.chk('team', '66666666-6666-4666-8666-666666666666', null, null, null, null);
select public.chk('tc', '77777777-7777-4777-8777-777777777777', null, null, null, null);
select public.chk('emp', '88888888-8888-4888-8888-888888888888', null, null, null, null);
select public.chk('out', '99999999-9999-4999-8999-999999999999', null, null, null, null);
select public.chk('dis', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, null, null);
select public.chk('demo', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, null, null, null);
select public.chk('open', '22222222-2222-4222-8222-222222222222', 'Open', null, null, null);
select public.chk('allst', '22222222-2222-4222-8222-222222222222', 'All', null, null, null);
select public.chk('hold', '22222222-2222-4222-8222-222222222222', '  On Hold  ', null, null, null);
select public.chk('badst', '22222222-2222-4222-8222-222222222222', 'Nope', null, null, null);
select public.chk('ownnone', '22222222-2222-4222-8222-222222222222', null, 'none', null, null);
select public.chk('ownsam', '22222222-2222-4222-8222-222222222222', null, '55555555-5555-4555-8555-555555555555', null, null);
select public.chk('badown', '22222222-2222-4222-8222-222222222222', null, 'nope', null, null);
select public.chk('client', '22222222-2222-4222-8222-222222222222', null, null, 'c1000000-0000-4000-8000-000000000001', null);
select public.chk('srcb', '22222222-2222-4222-8222-222222222222', null, null, null, 'buyer');
select public.chk('srcn', '22222222-2222-4222-8222-222222222222', null, null, null, 'none');
select public.chk('srcg', '22222222-2222-4222-8222-222222222222', null, null, null, 'Google Ads');
select public.chk('salesother', '55555555-5555-4555-8555-555555555555', null, '66666666-6666-4666-8666-666666666666', null, null);
select public.chk('salesown', '55555555-5555-4555-8555-555555555555', null, '55555555-5555-4555-8555-555555555555', null, null);
reset role;
update public.role_module_access set allowed = true where role = 'Sales Person' and module = 'crm_all_deals';
set role authenticated;
select public.chk('salesall', '55555555-5555-4555-8555-555555555555', null, null, null, null);
reset role;
update public.role_module_access set allowed = false where role = 'Sales Person' and module = 'crm_all_deals';
update public.role_module_access set allowed = false where role = 'Processor' and module = 'crm';
set role authenticated;
select public.chk('procoff', '33333333-3333-4333-8333-333333333333', null, null, null, null);
reset role;
update public.role_module_access set allowed = true where role = 'Processor' and module = 'crm';
SQL
echo "parity ok (jsonb equal, canonical sort equal, same deal order)"

echo "time new TEST scale"
clock new-test-1 22222222-2222-4222-8222-222222222222
clock new-test-2 22222222-2222-4222-8222-222222222222

echo "re-apply refuses"
set +e
reapply=$("${PSQL[@]}" -d "$DB" -f "$MIG" 2>&1)
re_code=$?
set -e
[[ "$re_code" -ne 0 && "$reapply" == *"drift: public.crm_deals"* ]] || { echo "FAIL re-apply"; echo "$reapply"; exit 1; }
echo "re-apply refused"

echo "rollback refuses a changed function"
"${PSQL[@]}" -d "$DB" -tA -c "select pg_get_functiondef('public.crm_deals(text,text,uuid,text)'::regprocedure);" > /tmp/crm-deals-fast-def.sql
chmod a+r /tmp/crm-deals-fast-def.sql
"${PSQL[@]}" -d "$DB" -c "create or replace function public.crm_deals(p_status text default null, p_owner text default null, p_client uuid default null, p_source text default null) returns jsonb language sql stable security definer set search_path to 'pg_catalog', 'public', 'extensions' as \$\$ select '[]'::jsonb \$\$;"
set +e
tamper=$("${PSQL[@]}" -d "$DB" -f "$RB" 2>&1)
tamper_code=$?
set -e
[[ "$tamper_code" -ne 0 && "$tamper" == *"drift: public.crm_deals"* ]] || { echo "FAIL tampered rollback"; echo "$tamper"; exit 1; }
"${PSQL[@]}" -d "$DB" -f /tmp/crm-deals-fast-def.sql >/dev/null
echo "tampered rollback refused"

echo "rollback"
"${PSQL[@]}" -d "$DB" -f "$RB"
restored=$("${PSQL[@]}" -d "$DB" -tAc "select md5(pg_get_functiondef('public.crm_deals(text,text,uuid,text)'::regprocedure))")
[[ "$restored" == "1ffe716e62a933e92d29ad42361f5fd2" ]] || { echo "FAIL restored md5 $restored"; exit 1; }
"${PSQL[@]}" -d "$DB" -c "select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222', false); set role authenticated; do \$b\$ declare j jsonb; old jsonb; begin j := public.crm_deals(null,null,null,null); select body into old from public.list_before where label = 'admin'; if j is distinct from old then raise exception 'rollback admin list differs'; end if; end \$b\$;"
echo "rollback restored $restored"

echo "seed 22000 deals and 110000 contacts"
"${PSQL[@]}" -d "$DB" <<'SQL'
insert into public.contacts (id, first_name, last_name)
select (substr(md5('kc'||g::text),1,8)||'-'||substr(md5('kc'||g::text),9,4)||'-4'||substr(md5('kc'||g::text),13,3)||'-8'||substr(md5('kc'||g::text),17,3)||'-'||substr(md5('kc'||g::text),20,12))::uuid,
       'K'||g, 'Person'
from generate_series(1, (select 110000 - count(*) from public.contacts)) g;
insert into public.deals (id, street, city, state, zip, file_number, purchase_price, loan_amount, status, closing_date, open_date, county, transaction_type, created_at, is_demo)
select (substr(md5('kd'||g::text),1,8)||'-'||substr(md5('kd'||g::text),9,4)||'-4'||substr(md5('kd'||g::text),13,3)||'-8'||substr(md5('kd'||g::text),17,3)||'-'||substr(md5('kd'||g::text),20,12))::uuid,
       g::text||' Pine', 'Rockville', 'MD', '20850', 'BK-'||g, 100000+g, case when g % 5 = 0 then null else 50000 end,
       (array['Open','Closed','On Hold','Cancelled'])[1 + (g % 4)],
       case when g % 7 = 0 then null else date '2026-01-01' + (g % 400)::int end,
       date '2025-01-01', 'Montgomery', 'Purchase', timestamptz '2025-06-01 12:00:00+00', false
from generate_series(1, (select 22000 - count(*) from public.deals)) g;
insert into public.deal_sales_people (deal_id, sales_id, added_at)
select d.id, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', timestamptz '2025-06-01 12:00:00+00'
from public.deals d where d.file_number like 'BK-%';
insert into public.deal_participants (id, deal_id, contact_id, role)
select (substr(md5('kp'||d.file_number||s.role),1,8)||'-'||substr(md5('kp'||d.file_number||s.role),9,4)||'-4'||substr(md5('kp'||d.file_number||s.role),13,3)||'-8'||substr(md5('kp'||d.file_number||s.role),17,3)||'-'||substr(md5('kp'||d.file_number||s.role),20,12))::uuid,
       d.id,
       (substr(md5('kc'||(row_number() over (order by d.file_number) * 2 + s.n)::text),1,8)||'-'||substr(md5('kc'||(row_number() over (order by d.file_number) * 2 + s.n)::text),9,4)||'-4'||substr(md5('kc'||(row_number() over (order by d.file_number) * 2 + s.n)::text),13,3)||'-8'||substr(md5('kc'||(row_number() over (order by d.file_number) * 2 + s.n)::text),17,3)||'-'||substr(md5('kc'||(row_number() over (order by d.file_number) * 2 + s.n)::text),20,12))::uuid,
       s.role
from public.deals d
cross join (values (0,'Client-Buyer'),(1,'Listing Agent')) s(n, role)
where d.file_number like 'BK-%';
insert into public.deal_business_sources (deal_id, source)
select d.id, 'Google Ads' from public.deals d
where d.file_number like 'BK-%' and (substring(d.file_number from 4)::int % 4) = 0
  and not exists (select 1 from public.deal_business_sources b where b.deal_id = d.id);
analyze public.deals, public.contacts, public.deal_participants, public.deal_sales_people, public.deal_business_sources;
SQL
echo "large counts $(${PSQL[@]} -d "$DB" -tAc "select (select count(*) from public.deals)||' deals ' ||(select count(*) from public.contacts)||' contacts'")"

echo "time old large"
"${PSQL[@]}" -d "$DB" <<'SQL'
create table public.big_before (j jsonb);
grant select, insert on public.big_before to authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222', false);
set role authenticated;
do $t$
declare t0 timestamptz; ms numeric; j jsonb;
begin
  t0 := clock_timestamp();
  j := public.crm_deals(null,null,null,null);
  ms := round(extract(epoch from clock_timestamp()-t0)*1000);
  insert into public.big_before values (j);
  raise notice 'old-large % ms rows % bytes %', ms, jsonb_array_length(j), pg_column_size(j);
end $t$;
SQL
clock old-large-2 22222222-2222-4222-8222-222222222222

echo "apply on the large set"
"${PSQL[@]}" -d "$DB" -f "$MIG" >/dev/null
echo "time new large"
clock new-large-1 22222222-2222-4222-8222-222222222222
clock new-large-2 22222222-2222-4222-8222-222222222222
echo "large parity"
"${PSQL[@]}" -d "$DB" -c "select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222', false); set role authenticated; do \$p\$ declare j jsonb; old jsonb; begin j := public.crm_deals(null,null,null,null); select big_before.j into old from public.big_before; if j is distinct from old then raise exception 'large admin JSON differs'; end if; if public.canon(j) is distinct from public.canon(old) then raise exception 'large canonical JSON differs'; end if; raise notice 'large parity rows % bytes %', jsonb_array_length(j), pg_column_size(j); end \$p\$;"
echo "crm deals list fast sql passed"
