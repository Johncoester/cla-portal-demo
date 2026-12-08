#!/bin/bash
# Place Order contact directory. Disposable local Postgres 17 only.
# Does not connect to hosted TEST or production. No DDL there.
# Old and new output match for every role, including a search and a blank search.
# Rollback puts the schema dump back. Applying the migration twice leaves it the same.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="cla_dir_fast_$$"
PSQL=(sudo -u postgres psql -v ON_ERROR_STOP=1 -X)
MIG="$ROOT/supabase/migrations/20261208160000_contact_directory_fast.sql"
RB="$ROOT/supabase/rollbacks/20261208160000_contact_directory_fast.sql"
HARNESS="$ROOT/test/sql/contact-directory-fast-harness.sql"
cleanup() { sudo -u postgres psql -d postgres -c "drop database if exists \"$DB\";" >/dev/null 2>&1 || true; }
trap cleanup EXIT
chmod a+rX "$ROOT" "$ROOT/supabase" "$ROOT/supabase/migrations" "$ROOT/supabase/rollbacks" "$ROOT/test" "$ROOT/test/sql" "$MIG" "$RB" "$HARNESS" || true

SUPER=11111111-1111-4111-8111-111111111111
PROC=22222222-2222-4222-8222-222222222222
PRE=33333333-3333-4333-8333-333333333333
STEAM=44444444-4444-4444-8444-444444444444
SALES=55555555-5555-4555-8555-555555555555
TC=66666666-6666-4666-8666-666666666666
AGENTB=77777777-7777-4777-8777-777777777777
AGENTL=88888888-8888-4888-8888-888888888888
BUYER=99999999-9999-4999-8999-999999999999
SELLER=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa
BOTH=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb
AGENTBUY=cccccccc-cccc-4ccc-8ccc-cccccccccccc
LINKED=dddddddd-dddd-4ddd-8ddd-dddddddddddd
ADMINNO=eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee
EMP=ffffffff-ffff-4fff-8fff-ffffffffffff
INACTIVE=12121212-1212-4121-8121-121212121212
ONTC=13131313-1313-4131-8131-131313131313
NOBODY=00000000-0000-4000-8000-000000000099

q() { "${PSQL[@]}" -d "$DB" -q "$@"; }
qa() { "${PSQL[@]}" -d "$DB" -tA "$@"; }
lastnum() { grep -E '^[0-9]+$' | tail -1; }

echo "database"
sudo -u postgres psql -d postgres -q -c "drop database if exists \"$DB\";"
sudo -u postgres psql -d postgres -q -c "create database \"$DB\";"
q -f "$HARNESS"
q -c "alter database \"$DB\" set statement_timeout = '300s';"

echo "helper md5"
got=$(qa -c "select string_agg(md5(pg_get_functiondef(p.oid)), ' ' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname in ('can_access_deal','contact_info_visible','contact_visible','deal_role','is_admin','is_processor','is_pure_buyer','is_pure_seller','is_staffish','linked_agent_roles','me_role','rpc_contact_directory')")
want="fa58c7601f4abfe643f7ced756ea5802 67a37795827626e05f9d0b870a5c9aa9 66d2b2904cadb44ab6f804d7ca2af13a 2e3ae08cd0a7ef275c4c2630cffcca06 d7c18da4709a0976f6d1557942732c4e 4be8d0c8eed8e3b2e299c008bdef1c26 f6290d09ee7b1ae333c5856c0e11023b bdd1da3ebf28a05176bf5f9c004f94d8 98f99dc0424e4b87a878b141046a706c 286a729f5ac4690eef63ee8313d926cf 4deeece01db013af9bcc571637d1a04a ebe44b8bce9bb61319b5ab68b997004f"
[[ "$got" == "$want" ]] || { echo "FAIL helper md5"; echo "got  $got"; echo "want $want"; exit 1; }
wrap=$(qa -c "select md5(pg_get_functiondef('public.contact_directory(text)'::regprocedure))")
[[ "$wrap" == "dbfa5981a00bb3de7032b47c1ce4a218" ]] || { echo "FAIL wrapper md5 $wrap"; exit 1; }
echo "live helpers match TEST"

echo "tamper: a changed side_of must refuse"
sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q -d "$DB" -tA -c "select pg_get_functiondef('private.side_of(text)'::regprocedure)" > /tmp/dir-side-of.sql
echo ';' >> /tmp/dir-side-of.sql
chmod a+r /tmp/dir-side-of.sql
q <<'SQL'
create or replace function private.side_of(r text)
returns text language sql immutable
set search_path to 'pg_catalog', 'public', 'extensions'
as $function$
  select case r
    when 'Buyer Agent' then 'buyer'
    when 'Client-Buyer' then 'buyer'
    when 'Buyer Agent TC' then 'buyer'
    when 'Listing Agent' then 'seller'
    when 'Client-Seller' then 'seller'
    when 'Listing Agent TC' then 'seller'
    when 'Tamper' then 'buyer'
  end
$function$;
SQL
set +e
q -f "$MIG" > /tmp/dir-tamper.out 2>&1
tamper_code=$?
set -e
[[ "$tamper_code" -ne 0 ]] || { echo "FAIL tampered side_of was applied"; exit 1; }
grep -q "drift: private.side_of" /tmp/dir-tamper.out || { echo "FAIL tamper error was not the side_of guard"; cat /tmp/dir-tamper.out; exit 1; }
echo "tamper refused: $(grep -o 'drift: private.side_of[^ ]*' /tmp/dir-tamper.out | head -1)"
q -f /tmp/dir-side-of.sql
restored=$(qa -c "select md5(pg_get_functiondef('private.side_of(text)'::regprocedure))")
[[ "$restored" == "8eca3a5777251129badd0f1309fb0867" ]] || { echo "FAIL side_of was not restored ($restored)"; exit 1; }
echo "side_of restored; untampered apply follows"

echo "seed"
q <<'SQL'
insert into public.profiles (id, first_name, last_name, role, status, is_admin, is_demo) values
 ('11111111-1111-4111-8111-111111111111','Sue','Super','Super admin','active',true,false),
 ('22222222-2222-4222-8222-222222222222','Pat','Proc','Processor','active',false,false),
 ('33333333-3333-4333-8333-333333333333','Pre','Proc','Preprocessor','active',false,false),
 ('44444444-4444-4444-8444-444444444444','Terry','Team','Sales Team','active',false,false),
 ('55555555-5555-4555-8555-555555555555','Sam','Sales','Sales Person','active',false,false),
 ('66666666-6666-4666-8666-666666666666','Tina','Coord','Transaction Coordinator','active',false,false),
 ('77777777-7777-4777-8777-777777777777','Bea','Buyeragent','Outside user','active',false,false),
 ('88888888-8888-4888-8888-888888888888','Lea','Listingagent','Outside user','active',false,false),
 ('99999999-9999-4999-8999-999999999999','Bo','Purebuyer','Outside user','active',false,false),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Sel','Pureseller','Outside user','active',false,false),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Both','Sides','Outside user','active',false,false),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','Amy','Agentbuyer','Outside user','active',false,false),
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','Lila','Linkedtc','Outside user','active',false,false),
 ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','Ada','Adminnof','Admin','active',false,false),
 ('ffffffff-ffff-4fff-8fff-ffffffffffff','Emp','Loyee','Employee','active',false,false),
 ('12121212-1212-4121-8121-121212121212','Ina','Ctive','Outside user','disabled',false,false),
 ('13131313-1313-4131-8131-131313131313','Ont','Cfile','Outside user','active',false,false);
insert into public.contacts (id, profile_id, first_name, last_name, company, email, phone, is_demo) values
 ('c1000000-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','Sue','Super','CLA','sue.super@example.test','301-555-0101',false),
 ('c1000000-0000-4000-8000-000000000002','22222222-2222-4222-8222-222222222222','Pat','Proc','CLA','pat.proc@example.test','301-555-0102',false),
 ('c1000000-0000-4000-8000-000000000003','33333333-3333-4333-8333-333333333333','Pre','Proc','CLA','pre.proc@example.test','301-555-0103',false),
 ('c1000000-0000-4000-8000-000000000004','44444444-4444-4444-8444-444444444444','Terry','Team','CLA','terry.team@example.test','301-555-0104',false),
 ('c1000000-0000-4000-8000-000000000005','55555555-5555-4555-8555-555555555555','Sam','Sales','CLA','sam.sales@example.test','301-555-0105',false),
 ('c1000000-0000-4000-8000-000000000006','66666666-6666-4666-8666-666666666666','Tina','Coord','CLA','tina.coord@example.test','301-555-0106',false),
 ('c1000000-0000-4000-8000-000000000007','77777777-7777-4777-8777-777777777777','Bea','Buyeragent','Bea Brokerage','bea.buyeragent@example.test','301-555-0107',false),
 ('c1000000-0000-4000-8000-000000000008','88888888-8888-4888-8888-888888888888','Lea','Listingagent','Lea Brokerage','lea.listingagent@example.test','301-555-0108',false),
 ('c1000000-0000-4000-8000-000000000009','99999999-9999-4999-8999-999999999999','Bo','Purebuyer','','bo.purebuyer@example.test','301-555-0109',false),
 ('c1000000-0000-4000-8000-000000000010','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Sel','Pureseller','','seller.hidden@example.test','301-555-0110',false),
 ('c1000000-0000-4000-8000-000000000011','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Both','Sides','','both.sides@example.test','301-555-0111',false),
 ('c1000000-0000-4000-8000-000000000012','cccccccc-cccc-4ccc-8ccc-cccccccccccc','Amy','Agentbuyer','Amy Brokerage','amy.agentbuyer@example.test','301-555-0112',false),
 ('c1000000-0000-4000-8000-000000000013','dddddddd-dddd-4ddd-8ddd-dddddddddddd','Lila','Linkedtc','Lila TC','lila.linkedtc@example.test','301-555-0113',false),
 ('c1000000-0000-4000-8000-000000000014','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','Ada','Adminnof','CLA','ada.adminnof@example.test','301-555-0114',false),
 ('c1000000-0000-4000-8000-000000000015','ffffffff-ffff-4fff-8fff-ffffffffffff','Emp','Loyee','CLA','emp.loyee@example.test','301-555-0115',false),
 ('c1000000-0000-4000-8000-000000000016','12121212-1212-4121-8121-121212121212','Ina','Ctive','','ina.ctive@example.test','301-555-0116',false),
 ('c1000000-0000-4000-8000-000000000017',null,'Len','Lender','First Bank','lender.visible@example.test','301-555-0117',false),
 ('c1000000-0000-4000-8000-000000000018',null,'Zelda','Unrelated','Zelda Co','zelda.unrelated@example.test','301-555-0118',false),
 ('c1000000-0000-4000-8000-000000000019',null,'Demo','Loose','Demo Co','demo.loose@example.test','301-555-0119',true),
 ('c1000000-0000-4000-8000-000000000020',null,'Demo','Party','Demo Co','demo.party@example.test','301-555-0120',true),
 ('c1000000-0000-4000-8000-000000000021',null,'Dee','Twobuyer','','dee.twobuyer@example.test','301-555-0121',false),
 ('c1000000-0000-4000-8000-000000000022',null,'Dee','Twolender','Second Bank','dee.twolender@example.test','301-555-0122',false),
 ('c1000000-0000-4000-8000-000000000023',null,'Dee','Twoagent','Two Brokerage','dee.twoagent@example.test','301-555-0123',false),
 ('c1000000-0000-4000-8000-000000000024',null,'Tri','Lender','Third Bank','tri.lender@example.test','301-555-0124',false),
 ('c1000000-0000-4000-8000-000000000025',null,'Tri','Agent','Tri Brokerage','tri.agent@example.test','301-555-0125',false),
 ('c1000000-0000-4000-8000-000000000026',null,'Tri','Listing','Tri Listing','tri.listing@example.test','301-555-0126',false),
 ('c1000000-0000-4000-8000-000000000027',null,'For','Seller','','for.seller@example.test','301-555-0127',false),
 ('c1000000-0000-4000-8000-000000000028',null,'For','Listing','For Listing','for.listing@example.test','301-555-0128',false),
 ('c1000000-0000-4000-8000-000000000029',null,'For','Lender','Fourth Bank','for.lender@example.test','301-555-0129',false),
 ('c1000000-0000-4000-8000-000000000030',null,'Fiv','Agent','Five Brokerage','fiv.agent@example.test','301-555-0130',false),
 ('c1000000-0000-4000-8000-000000000031',null,'Fiv','Buyer','','fiv.buyer@example.test','301-555-0131',false),
 ('c1000000-0000-4000-8000-000000000032',null,'Fiv','Seller','','fiv.seller@example.test','301-555-0132',false),
 ('c1000000-0000-4000-8000-000000000033',null,'Fiv','Lender','Fifth Bank','fiv.lender@example.test','301-555-0133',false),
 ('c1000000-0000-4000-8000-000000000034',null,'Fiv','Listing','Five Listing','fiv.listing@example.test','301-555-0134',false),
 ('c1000000-0000-4000-8000-000000000035','13131313-1313-4131-8131-131313131313','Ont','Cfile','Ont TC','ont.cfile@example.test','301-555-0135',false);
insert into public.deals (id, is_demo) values
 ('d1000000-0000-4000-8000-000000000001',false),
 ('d1000000-0000-4000-8000-000000000002',false),
 ('d1000000-0000-4000-8000-000000000003',false),
 ('d1000000-0000-4000-8000-000000000004',false),
 ('d1000000-0000-4000-8000-000000000005',false),
 ('d1000000-0000-4000-8000-000000000006',true);
insert into public.deal_participants (id, deal_id, contact_id, role) values
 ('e1000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000009','Client-Buyer'),
 ('e1000000-0000-4000-8000-000000000002','d1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000010','Client-Seller'),
 ('e1000000-0000-4000-8000-000000000003','d1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000007','Buyer Agent'),
 ('e1000000-0000-4000-8000-000000000004','d1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000008','Listing Agent'),
 ('e1000000-0000-4000-8000-000000000005','d1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000017','Lender'),
 ('e1000000-0000-4000-8000-000000000006','d1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000015','Attorney'),
 ('e1000000-0000-4000-8000-000000000007','d1000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-000000000021','Client-Buyer'),
 ('e1000000-0000-4000-8000-000000000008','d1000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-000000000022','Lender'),
 ('e1000000-0000-4000-8000-000000000009','d1000000-0000-4000-8000-000000000002','c1000000-0000-4000-8000-000000000023','Buyer Agent'),
 ('e1000000-0000-4000-8000-000000000010','d1000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-000000000011','Client-Buyer'),
 ('e1000000-0000-4000-8000-000000000011','d1000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-000000000011','Client-Seller'),
 ('e1000000-0000-4000-8000-000000000012','d1000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-000000000025','Buyer Agent'),
 ('e1000000-0000-4000-8000-000000000013','d1000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-000000000026','Listing Agent'),
 ('e1000000-0000-4000-8000-000000000014','d1000000-0000-4000-8000-000000000003','c1000000-0000-4000-8000-000000000024','Lender'),
 ('e1000000-0000-4000-8000-000000000015','d1000000-0000-4000-8000-000000000004','c1000000-0000-4000-8000-000000000012','Client-Buyer'),
 ('e1000000-0000-4000-8000-000000000016','d1000000-0000-4000-8000-000000000004','c1000000-0000-4000-8000-000000000012','Buyer Agent'),
 ('e1000000-0000-4000-8000-000000000017','d1000000-0000-4000-8000-000000000004','c1000000-0000-4000-8000-000000000027','Client-Seller'),
 ('e1000000-0000-4000-8000-000000000018','d1000000-0000-4000-8000-000000000004','c1000000-0000-4000-8000-000000000028','Listing Agent'),
 ('e1000000-0000-4000-8000-000000000019','d1000000-0000-4000-8000-000000000004','c1000000-0000-4000-8000-000000000029','Lender'),
 ('e1000000-0000-4000-8000-000000000020','d1000000-0000-4000-8000-000000000005','c1000000-0000-4000-8000-000000000030','Buyer Agent'),
 ('e1000000-0000-4000-8000-000000000021','d1000000-0000-4000-8000-000000000005','c1000000-0000-4000-8000-000000000031','Client-Buyer'),
 ('e1000000-0000-4000-8000-000000000022','d1000000-0000-4000-8000-000000000005','c1000000-0000-4000-8000-000000000032','Client-Seller'),
 ('e1000000-0000-4000-8000-000000000023','d1000000-0000-4000-8000-000000000005','c1000000-0000-4000-8000-000000000033','Lender'),
 ('e1000000-0000-4000-8000-000000000024','d1000000-0000-4000-8000-000000000005','c1000000-0000-4000-8000-000000000034','Listing Agent'),
 ('e1000000-0000-4000-8000-000000000025','d1000000-0000-4000-8000-000000000005','c1000000-0000-4000-8000-000000000035','Buyer Agent TC'),
 ('e1000000-0000-4000-8000-000000000026','d1000000-0000-4000-8000-000000000006','c1000000-0000-4000-8000-000000000020','Client-Buyer');
insert into public.deal_sales_people (deal_id, sales_id) values
 ('d1000000-0000-4000-8000-000000000002','55555555-5555-4555-8555-555555555555');
insert into public.agent_tc_links (tc_contact_id, agent_contact_id) values
 ('c1000000-0000-4000-8000-000000000013','c1000000-0000-4000-8000-000000000030');
SQL

fill_to() {
  local contacts=$1 deals=$2 parts=$3 tag=$4
  q <<SQL
insert into public.contacts (id, first_name, last_name, company, email, phone, is_demo)
select (substr(md5('${tag}c'||g::text),1,8)||'-'||substr(md5('${tag}c'||g::text),9,4)||'-4'||substr(md5('${tag}c'||g::text),13,3)||'-8'||substr(md5('${tag}c'||g::text),17,3)||'-'||substr(md5('${tag}c'||g::text),20,12))::uuid,
       'Fill${tag}'||g, 'Person', 'Fill Co', 'fill${tag}'||g||'@example.test', '301-555-0199', false
from generate_series(1, (select ${contacts} - count(*) from public.contacts)) g;
insert into public.deals (id, is_demo)
select (substr(md5('${tag}d'||g::text),1,8)||'-'||substr(md5('${tag}d'||g::text),9,4)||'-4'||substr(md5('${tag}d'||g::text),13,3)||'-8'||substr(md5('${tag}d'||g::text),17,3)||'-'||substr(md5('${tag}d'||g::text),20,12))::uuid,
       false
from generate_series(1, (select ${deals} - count(*) from public.deals)) g;
insert into public.deal_participants (id, deal_id, contact_id, role)
select (substr(md5('${tag}p'||g::text),1,8)||'-'||substr(md5('${tag}p'||g::text),9,4)||'-4'||substr(md5('${tag}p'||g::text),13,3)||'-8'||substr(md5('${tag}p'||g::text),17,3)||'-'||substr(md5('${tag}p'||g::text),20,12))::uuid,
       d.id, c.id, 'Client-Buyer'
from (
  select id, row_number() over (order by id) n from public.deals where id not in (
    'd1000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000002','d1000000-0000-4000-8000-000000000003',
    'd1000000-0000-4000-8000-000000000004','d1000000-0000-4000-8000-000000000005','d1000000-0000-4000-8000-000000000006')
    and not exists (select 1 from public.deal_participants p where p.deal_id = deals.id)
) d
join (
  select id, row_number() over (order by id) n from public.contacts where first_name like 'Fill${tag}%'
    and not exists (select 1 from public.deal_participants p where p.contact_id = contacts.id)
) c on c.n = d.n
join generate_series(1, (select greatest(${parts} - count(*), 0) from public.deal_participants)) g on g = d.n;
analyze public.contacts, public.deals, public.deal_participants, public.deal_sales_people, public.profiles, public.agent_tc_links;
SQL
}

fill_to 1526 304 159 a
counts=$(qa -c "select (select count(*) from public.contacts)||' '||(select count(*) from public.deals)||' '||(select count(*) from public.deal_participants)")
[[ "$counts" == "1526 304 159" ]] || { echo "FAIL TEST-scale counts $counts"; exit 1; }
echo "TEST scale $counts"

q -c "create table public._time (label text primary key, ms numeric, nrows int, nbytes int);"

snap() {
  local label=$1 uid=$2
  local table="public._snap_${label}"
  q <<SQL
create table if not exists ${table} (
  id uuid, profile_id uuid, first_name text, last_name text, company text, email text, phone text, contact_hidden boolean
);
truncate ${table};
grant select, insert on ${table} to authenticated;
select set_config('app.t0', clock_timestamp()::text, false) \gset
begin;
select set_config('request.jwt.claims', json_build_object('sub','${uid}','role','authenticated')::text, true) \gset
set local role authenticated;
insert into ${table} (id, profile_id, first_name, last_name, company, email, phone, contact_hidden)
  select * from public.contact_directory('');
commit;
insert into public._time (label, ms, nrows, nbytes)
select '${label}',
  round(extract(epoch from clock_timestamp() - current_setting('app.t0')::timestamptz) * 1000, 2),
  count(*),
  octet_length(convert_to(coalesce((json_agg(row_to_json(s) order by s.first_name, s.last_name, s.id))::text, '[]'), 'UTF8'))
from ${table} s
on conflict (label) do update set ms = excluded.ms, nrows = excluded.nrows, nbytes = excluded.nbytes;
SQL
}

explain_role() {
  local label=$1 uid=$2
  echo "----- EXPLAIN ${label} -----"
  "${PSQL[@]}" -d "$DB" -q <<SQL
begin;
select set_config('request.jwt.claims', json_build_object('sub','${uid}','role','authenticated')::text, true) \gset
set local role authenticated;
explain (analyze, buffers) select * from public.contact_directory('');
rollback;
SQL
}

has_id() { qa -c "select count(*) from public._snap_$1 where id = '$2'"; }

echo "old directory at TEST size"
for pair in \
  super:$SUPER proc:$PROC pre:$PRE steam:$STEAM sales:$SALES tc:$TC \
  agentb:$AGENTB agentl:$AGENTL buyer:$BUYER seller:$SELLER both:$BOTH \
  agentbuy:$AGENTBUY linked:$LINKED adminno:$ADMINNO emp:$EMP inactive:$INACTIVE ontc:$ONTC nobody:$NOBODY
do
  snap "${pair%%:*}" "${pair##*:}"
done
qa -c "select label||' '||ms||' ms '||nrows||' rows '||nbytes||' bytes' from public._time order by label"

echo "sanity on the old directory"
all=$(qa -c "select count(*) from public.contacts")
for role in super proc pre; do
  n=$(qa -c "select nrows from public._time where label = '${role}'")
  [[ "$n" == "$all" ]] || { echo "FAIL $role sees $n, all contacts $all"; exit 1; }
done
[[ "$(has_id super c1000000-0000-4000-8000-000000000018)" == "1" ]] || { echo "FAIL super misses Zelda"; exit 1; }
[[ "$(has_id super c1000000-0000-4000-8000-000000000019)" == "1" ]] || { echo "FAIL super misses the demo contact"; exit 1; }
[[ "$(qa -c "select count(*) from public._snap_super where contact_hidden")" == "0" ]] || { echo "FAIL super has a hidden row"; exit 1; }
[[ "$(has_id agentb c1000000-0000-4000-8000-000000000010)" == "0" ]] || { echo "FAIL buyer agent sees the seller"; exit 1; }
[[ "$(has_id agentb c1000000-0000-4000-8000-000000000008)" == "0" ]] || { echo "FAIL buyer agent sees the listing agent"; exit 1; }
[[ "$(has_id agentb c1000000-0000-4000-8000-000000000017)" == "1" ]] || { echo "FAIL buyer agent misses the lender"; exit 1; }
[[ "$(has_id agentb c1000000-0000-4000-8000-000000000009)" == "1" ]] || { echo "FAIL buyer agent misses the buyer"; exit 1; }
[[ "$(has_id agentb c1000000-0000-4000-8000-000000000018)" == "0" ]] || { echo "FAIL buyer agent sees Zelda"; exit 1; }
[[ "$(has_id buyer c1000000-0000-4000-8000-000000000010)" == "0" ]] || { echo "FAIL pure buyer sees the seller"; exit 1; }
[[ "$(has_id buyer c1000000-0000-4000-8000-000000000017)" == "1" ]] || { echo "FAIL pure buyer misses the lender"; exit 1; }
[[ "$(has_id sales c1000000-0000-4000-8000-000000000018)" == "0" ]] || { echo "FAIL sales person sees Zelda"; exit 1; }
[[ "$(has_id sales c1000000-0000-4000-8000-000000000021)" == "1" ]] || { echo "FAIL sales person misses their file's buyer"; exit 1; }
[[ "$(has_id sales c1000000-0000-4000-8000-000000000005)" == "1" ]] || { echo "FAIL sales person misses their own contact"; exit 1; }
[[ "$(has_id steam c1000000-0000-4000-8000-000000000018)" == "0" ]] || { echo "FAIL sales team sees a contact on no file"; exit 1; }
[[ "$(has_id steam c1000000-0000-4000-8000-000000000017)" == "1" ]] || { echo "FAIL sales team misses a contact on a file"; exit 1; }
[[ "$(has_id steam c1000000-0000-4000-8000-000000000004)" == "1" ]] || { echo "FAIL sales team misses their own contact"; exit 1; }
[[ "$(has_id linked c1000000-0000-4000-8000-000000000032)" == "0" ]] || { echo "FAIL linked coordinator sees the seller"; exit 1; }
[[ "$(has_id linked c1000000-0000-4000-8000-000000000031)" == "1" ]] || { echo "FAIL linked coordinator misses the buyer"; exit 1; }
[[ "$(has_id linked c1000000-0000-4000-8000-000000000013)" == "1" ]] || { echo "FAIL linked coordinator misses their own contact"; exit 1; }
[[ "$(qa -c "select nrows from public._time where label = 'inactive'")" == "1" ]] || { echo "FAIL inactive count"; exit 1; }
[[ "$(qa -c "select nrows from public._time where label = 'nobody'")" == "0" ]] || { echo "FAIL signed-out count"; exit 1; }
[[ "$(has_id agentl c1000000-0000-4000-8000-000000000010)" == "1" ]] || { echo "FAIL listing agent misses the seller"; exit 1; }
[[ "$(has_id agentl c1000000-0000-4000-8000-000000000009)" == "0" ]] || { echo "FAIL listing agent sees the buyer"; exit 1; }
echo "old access matrix holds"

echo "view as the buyer agent"
q <<SQL
insert into private.view_as_sessions (actor_id, target_id, stopped_at, expires_at)
values ('${SUPER}','${AGENTB}', null, now() + interval '1 hour');
SQL
snap viewas "$SUPER"
q -c "delete from private.view_as_sessions;"
diffn=$(qa -c "select (select count(*) from (select * from public._snap_viewas except select * from public._snap_agentb) a) + (select count(*) from (select * from public._snap_agentb except select * from public._snap_viewas) b)")
[[ "$diffn" == "0" ]] || { echo "FAIL view-as does not match the buyer agent ($diffn)"; exit 1; }
echo "view-as matches"

echo "direct read still hides the demo contact"
direct=$(qa <<SQL | lastnum
begin;
select set_config('request.jwt.claims', json_build_object('sub','${SUPER}','role','authenticated')::text, true) \gset
set local role authenticated;
select count(*) from public.contacts where id = 'c1000000-0000-4000-8000-000000000019';
rollback;
SQL
)
[[ "$direct" == "0" ]] || { echo "FAIL direct demo read $direct"; exit 1; }

echo "anon cannot call the directory"
q <<'SQL'
do $$
begin
  begin
    execute 'set local role anon';
    perform * from public.contact_directory('');
    raise exception 'anon was allowed to read the directory';
  exception when insufficient_privilege then
    null;
  end;
end $$;
SQL

echo "EXPLAIN old Super admin, Processor, buyer agent (TEST size)"
explain_role "old-test-super" "$SUPER"
explain_role "old-test-proc" "$PROC"
explain_role "old-test-agentb" "$AGENTB"

echo "apply migration"
q -f "$MIG"
echo "migration applied $(qa -c "select md5(pg_get_functiondef('private.rpc_contact_directory(text)'::regprocedure))")"

parity() {
  local label=$1 uid=$2
  local table="public._snap_${label}"
  local n
  n=$(qa <<SQL | lastnum
begin;
select set_config('request.jwt.claims', json_build_object('sub','${uid}','role','authenticated')::text, true) \gset
set local role authenticated;
select (select count(*) from (select * from ${table} except select * from public.contact_directory('')) a)
     + (select count(*) from (select * from public.contact_directory('') except select * from ${table}) b)
     + (select case when coalesce(bool_and((first_name, last_name) >= (pf, pl)), true) then 0 else 1 end
        from (select first_name, last_name, lag(first_name) over () pf, lag(last_name) over () pl from public.contact_directory('')) q
        where pf is not null);
rollback;
SQL
)
  [[ "$n" == "0" ]] || { echo "FAIL parity ${label} (${n})"; exit 1; }
}

search_parity() {
  local label=$1 uid=$2 term=$3
  local table="public._snap_${label}"
  local n
  n=$(qa <<SQL | lastnum
begin;
select set_config('request.jwt.claims', json_build_object('sub','${uid}','role','authenticated')::text, true) \gset
set local role authenticated;
select (select count(*) from (
          select * from ${table} s
          where (s.first_name || ' ' || s.last_name || ' ' || s.company || case when not s.contact_hidden then ' ' || s.email else '' end) ilike '%' || '${term}' || '%'
          except
          select * from public.contact_directory('${term}')
        ) a)
     + (select count(*) from (
          select * from public.contact_directory('${term}')
          except
          select * from ${table} s
          where (s.first_name || ' ' || s.last_name || ' ' || s.company || case when not s.contact_hidden then ' ' || s.email else '' end) ilike '%' || '${term}' || '%'
        ) b);
rollback;
SQL
)
  [[ "$n" == "0" ]] || { echo "FAIL search ${label} '${term}' (${n})"; exit 1; }
}

echo "parity at TEST size"
for pair in \
  super:$SUPER proc:$PROC pre:$PRE steam:$STEAM sales:$SALES tc:$TC \
  agentb:$AGENTB agentl:$AGENTL buyer:$BUYER seller:$SELLER both:$BOTH \
  agentbuy:$AGENTBUY linked:$LINKED adminno:$ADMINNO emp:$EMP inactive:$INACTIVE ontc:$ONTC nobody:$NOBODY
do
  parity "${pair%%:*}" "${pair##*:}"
done
# view-as row is gone, so super's viewas snap must be compared while the row is present
q <<SQL
insert into private.view_as_sessions (actor_id, target_id, stopped_at, expires_at)
values ('${SUPER}','${AGENTB}', null, now() + interval '1 hour');
SQL
parity viewas "$SUPER"
q -c "delete from private.view_as_sessions;"

for term in seller.hidden lender.visible Zelda '%' ''; do
  search_parity super "$SUPER" "$term"
  search_parity agentb "$AGENTB" "$term"
  search_parity sales "$SALES" "$term"
  search_parity buyer "$BUYER" "$term"
done
nullsame=$(qa <<SQL | lastnum
begin;
select set_config('request.jwt.claims', json_build_object('sub','${SUPER}','role','authenticated')::text, true) \gset
set local role authenticated;
select count(*) from (
  select * from public.contact_directory(null)
  except
  select * from public.contact_directory('')
) d;
rollback;
SQL
)
[[ "$nullsame" == "0" ]] || { echo "FAIL null search"; exit 1; }
echo "TEST-size parity holds"

echo "EXPLAIN new Super admin, Processor, buyer agent (TEST size)"
explain_role "new-test-super" "$SUPER"
explain_role "new-test-proc" "$PROC"
explain_role "new-test-agentb" "$AGENTB"
for pair in super:$SUPER proc:$PROC agentb:$AGENTB; do
  snap "newtest_${pair%%:*}" "${pair##*:}"
done
echo "TEST-size timings"
qa -c "select label||' '||ms||' ms '||nrows||' rows '||nbytes||' bytes' from public._time where label like 'newtest_%' or label in ('super','proc','agentb') order by label"

echo "rollback"
q -f "$RB"
back=$(qa -c "select md5(pg_get_functiondef('private.rpc_contact_directory(text)'::regprocedure))")
[[ "$back" == "ebe44b8bce9bb61319b5ab68b997004f" ]] || { echo "FAIL rollback md5 $back"; exit 1; }

echo "grow to 10x and time the old directory"
fill_to 15260 3040 1590 b
counts=$(qa -c "select (select count(*) from public.contacts)||' '||(select count(*) from public.deals)||' '||(select count(*) from public.deal_participants)")
[[ "$counts" == "15260 3040 1590" ]] || { echo "FAIL 10x counts $counts"; exit 1; }
echo "10x scale $counts"
for pair in super:$SUPER proc:$PROC agentb:$AGENTB; do
  snap "old10_${pair%%:*}" "${pair##*:}"
  explain_role "old-10x-${pair%%:*}" "${pair##*:}"
done

echo "apply again at 10x"
q -f "$MIG"
for pair in super:$SUPER proc:$PROC agentb:$AGENTB; do
  parity "old10_${pair%%:*}" "${pair##*:}"
  snap "new10_${pair%%:*}" "${pair##*:}"
  explain_role "new-10x-${pair%%:*}" "${pair##*:}"
done
echo "10x timings"
qa -c "select label||' '||ms||' ms '||nrows||' rows '||nbytes||' bytes' from public._time where label like '%10_%' order by label"

echo "drop scratch tables before the schema dump"
q -c "drop table public._time, public._snap_super, public._snap_proc, public._snap_pre, public._snap_steam, public._snap_sales, public._snap_tc, public._snap_agentb, public._snap_agentl, public._snap_buyer, public._snap_seller, public._snap_both, public._snap_agentbuy, public._snap_linked, public._snap_adminno, public._snap_emp, public._snap_inactive, public._snap_ontc, public._snap_nobody, public._snap_viewas, public._snap_newtest_super, public._snap_newtest_proc, public._snap_newtest_agentb, public._snap_old10_super, public._snap_old10_proc, public._snap_old10_agentb, public._snap_new10_super, public._snap_new10_proc, public._snap_new10_agentb;"

echo "rollback round trip"
q -f "$RB"
sudo -u postgres pg_dump -s -d "$DB" > /tmp/dir-after-rollback.sql
# A second database loaded with the harness is the "before" schema. pg_dump 17 writes a fresh
# \restrict token on every dump; that token is not part of the schema.
DB2="cla_dir_fast_before_$$"
sudo -u postgres psql -d postgres -q -c "create database \"$DB2\";"
sudo -u postgres psql -v ON_ERROR_STOP=1 -X -q -d "$DB2" -f "$HARNESS"
sudo -u postgres pg_dump -s -d "$DB2" > /tmp/dir-before.sql
sudo -u postgres psql -d postgres -q -c "drop database if exists \"$DB2\";"
strip_dump() { grep -v -E '^\\(un)?restrict ' "$1"; }
if ! diff -u <(strip_dump /tmp/dir-before.sql) <(strip_dump /tmp/dir-after-rollback.sql); then
  echo "FAIL schema dump after rollback differs"
  exit 1
fi
echo "rollback dump matches"

echo "idempotent apply"
q -f "$MIG"
sudo -u postgres pg_dump -s -d "$DB" > /tmp/dir-once.sql
q -f "$MIG"
sudo -u postgres pg_dump -s -d "$DB" > /tmp/dir-twice.sql
if ! diff -u <(strip_dump /tmp/dir-once.sql) <(strip_dump /tmp/dir-twice.sql); then
  echo "FAIL second apply changed the schema"
  exit 1
fi
q -f "$RB"
q -f "$RB"
echo "second rollback ok"
echo "PASS contact directory"
