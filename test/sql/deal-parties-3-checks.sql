-- Behavioral checks for DEAL-PARTIES-3. Scratch Postgres only. Fake names only.
create function public.dp3_assert(ok boolean, msg text) returns void
language plpgsql as $$
begin
  if not coalesce(ok, false) then
    raise exception 'FAIL %', msg;
  end if;
  raise notice 'ok %', msg;
end $$;

create table public.account_inserts (n integer not null);
insert into public.account_inserts values (0);
create function public.zz_count_account_ins() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.account_inserts set n = n + 1;
  return new;
end $$;
create trigger zz_count_account_ins
  after insert on public.crm_accounts
  for each row execute function public.zz_count_account_ins();

create table public.fire_order (
  id integer primary key,
  company text,
  contact_type text,
  account_id uuid,
  email text,
  phone text
);
create table public.fire_log (n integer generated always as identity, trg text);
create function public.fire_log() returns trigger
language plpgsql as $$
begin
  insert into public.fire_log (trg) values (tg_name);
  return new;
end $$;
create trigger contacts_crm_guard before update on public.fire_order
  for each row execute function public.fire_log();
create trigger contacts_crm_link before insert or update of company, contact_type on public.fire_order
  for each row execute function public.fire_log();
create trigger contacts_person_dup before insert or update of email, phone on public.fire_order
  for each row execute function public.fire_log();
insert into public.fire_order (id, company, contact_type) values (1, '', 'realtor');
delete from public.fire_log;
update public.fire_order set company = 'Fake Harbor Realty' where id = 1;
do $$
declare got text;
begin
  select string_agg(trg, ' then ' order by n) into got from public.fire_log;
  perform public.dp3_assert(got = 'contacts_crm_guard then contacts_crm_link', 'firing order on company update is ' || coalesce(got, 'null'));
end $$;
delete from public.fire_log;
update public.fire_order set account_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' where id = 1;
do $$
declare got text;
begin
  select string_agg(trg, ' then ' order by n) into got from public.fire_log;
  perform public.dp3_assert(got = 'contacts_crm_guard', 'account_id update fires only the guard (' || coalesce(got, 'null') || ')');
end $$;

do $$
declare
  r text;
  hit boolean := false;
begin
  perform set_config('enable_seqscan', 'off', true);
  for r in execute $e$explain select a.id from public.crm_accounts a
    where a.archived_at is null
      and private.crm_company_key(a.name) = private.crm_company_key('Fake Harbor Realty')$e$
  loop
    raise notice 'PLAN %', r;
    if r ilike '%crm_accounts_company_key_active_idx%' then
      hit := true;
    end if;
  end loop;
  perform public.dp3_assert(hit, 'active lookup can use crm_accounts_company_key_active_idx');
end $$;

select public.dp3_assert(
  (select account_id from public.contacts where id = 'b1111111-1111-4111-8111-111111111111') is null
  and (select account_id from public.contacts where id = 'b2222222-2222-4222-8222-222222222222') is null
  and (select account_id from public.contacts where id = 'b3333333-3333-4333-8333-333333333333') is null
  and (select count(*) from public.crm_accounts) = 1,
  'no backfill: earlier contacts stay unlinked and the archived company is the only CRM row');

-- Processor links a new brokerage. Run as authenticated, the same role as the portal.
update public.account_inserts set n = 0;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
set role authenticated;
insert into public.contacts (id, first_name, last_name, company, contact_type)
values ('c1111111-1111-4111-8111-111111111111', 'Ada', 'Agent', 'Fake Harbor Realty', 'realtor');
reset role;

do $$
declare
  acc uuid;
  kind text;
  st text;
  own uuid;
  flagged boolean;
  n int;
begin
  select account_id into acc from public.contacts where id = 'c1111111-1111-4111-8111-111111111111';
  select a.kind, a.state, a.owner_id, a.created_by_link into kind, st, own, flagged
  from public.crm_accounts a where a.id = acc;
  select account_inserts.n into n from public.account_inserts;
  perform public.dp3_assert(acc is not null and kind = 'brokerage' and st = '' and own is null and flagged, 'processor realtor insert links a brokerage with a blank state, no owner, and created_by_link');
  perform public.dp3_assert(n = 1, 'a new company is one insert');
end $$;

select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
set role authenticated;
do $$
begin
  update public.contacts set account_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  where id = 'c1111111-1111-4111-8111-111111111111';
  raise exception 'FAIL guard allowed a direct account_id change';
exception
  when insufficient_privilege then
    perform public.dp3_assert(sqlerrm like '%read-only access to the CRM%', 'guard still refuses a processor account_id change (' || sqlerrm || ')');
end $$;
reset role;

select public.dp3_assert(
  (select account_id from public.contacts where id = 'c1111111-1111-4111-8111-111111111111')
  is distinct from 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'the refused update did not keep the archived id');

-- Same normalized name, including an LLC suffix, links to the row just created. No second insert.
update public.account_inserts set n = 0;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
set role authenticated;
insert into public.contacts (id, first_name, last_name, company, contact_type)
values ('c1111111-1111-4111-8111-111111111112', 'Bea', 'Agent', 'Fake Harbor Realty, LLC', 'realtor');
reset role;
do $$
declare n int; a1 uuid; a2 uuid;
begin
  select account_inserts.n into n from public.account_inserts;
  select account_id into a1 from public.contacts where id = 'c1111111-1111-4111-8111-111111111111';
  select account_id into a2 from public.contacts where id = 'c1111111-1111-4111-8111-111111111112';
  perform public.dp3_assert(n = 0 and a1 = a2, 'a second spelling links to the same company and does not insert');
end $$;

-- Archived match links. The duplicate rule must not insert or raise.
update public.account_inserts set n = 0;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
set role authenticated;
insert into public.contacts (id, first_name, last_name, company, contact_type, lender_role)
values ('c1111111-1111-4111-8111-111111111113', 'Lee', 'Loan', 'Fake First National, LLC', 'lender', 'loan_officer');
reset role;
do $$
declare n int; acc uuid; kind text; archived timestamptz;
begin
  select account_inserts.n into n from public.account_inserts;
  select c.account_id, a.kind, a.archived_at into acc, kind, archived
  from public.contacts c join public.crm_accounts a on a.id = c.account_id
  where c.id = 'c1111111-1111-4111-8111-111111111113';
  perform public.dp3_assert(
    n = 0 and acc = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and kind = 'lender' and archived is not null,
    'an archived match links and the duplicate trigger does not insert');
end $$;

-- Mortgage broker is saved as Mortgage Company (Janine, Dec 16 2026). Loan officer and lender TC stay Lender.
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
set role authenticated;
insert into public.contacts (id, first_name, last_name, company, contact_type, lender_role)
values ('c1111111-1111-4111-8111-111111111114', 'Mo', 'Broker', 'Fake Broker House', 'lender', 'mortgage_broker');
insert into public.contacts (id, first_name, last_name, company, contact_type, lender_role)
values ('c1111111-1111-4111-8111-111111111120', 'Lou', 'Officer', 'Fake Loan Officer Bank', 'lender', 'loan_officer');
insert into public.contacts (id, first_name, last_name, company, contact_type, lender_role)
values ('c1111111-1111-4111-8111-111111111121', 'Lana', 'Coord', 'Fake Lender TC Bank', 'lender', 'lender_tc');
insert into public.contacts (id, first_name, last_name, company, contact_type)
values ('c1111111-1111-4111-8111-111111111122', 'Len', 'Der', 'Fake Plain Lender Bank', 'lender');
reset role;
select public.dp3_assert(
  (select a.kind from public.contacts c join public.crm_accounts a on a.id = c.account_id
    where c.id = 'c1111111-1111-4111-8111-111111111114') = 'mortgage_company',
  'mortgage_broker links as mortgage_company');
select public.dp3_assert(
  (select count(*) from public.contacts c join public.crm_accounts a on a.id = c.account_id
    where c.id in ('c1111111-1111-4111-8111-111111111120', 'c1111111-1111-4111-8111-111111111121', 'c1111111-1111-4111-8111-111111111122')
      and a.kind = 'lender') = 3,
  'loan officer, lender TC, and a plain lender still link as lender');
select public.dp3_assert(
  exists (select 1 from public.crm_picklist_options where list_key = 'accountKind' and value = 'mortgage_company' and label = 'Mortgage Company' and not retired),
  'Mortgage Company is an active Company Type');
select public.dp3_assert(
  exists (select 1 from public.crm_picklist_options where list_key = 'accountKind' and value = 'other' and label = 'Other'),
  'Company Type other is labeled Other again (was Mortgage Company on TEST; Janine, Dec 16 2026 3:12 PM ET)');
select public.dp3_assert(
  (select label from public.crm_picklist_options where list_key = 'accountKind' and value = 'mortgage_company') = 'Mortgage Company'
  and (select count(*) from public.crm_picklist_options where list_key = 'accountKind' and lower(label) = 'mortgage company') = 1,
  'mortgage_company keeps the label Mortgage Company, and it appears once');
select set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', false);
insert into public.crm_accounts (name, kind, state) values ('Fake Chosen Mortgage Co', 'mortgage_company', 'MD');
select public.dp3_assert(
  (select kind from public.crm_accounts where name = 'Fake Chosen Mortgage Co') = 'mortgage_company',
  'a company can be saved with type mortgage_company');
select public.crm_mass_update('account', '{}'::jsonb, 'kind', 'mortgage_company');
select public.dp3_assert(true, 'mass update accepts mortgage_company');
do $$
begin
  perform public.crm_mass_update('account', '{}'::jsonb, 'kind', 'not_a_kind');
  raise exception 'FAIL mass update accepted an unknown kind';
exception
  when invalid_parameter_value then
    perform public.dp3_assert(true, 'mass update still refuses an unknown kind');
end $$;

-- A name the CRM company table cannot store does not block the contact.
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
set role authenticated;
insert into public.contacts (id, first_name, last_name, company, contact_type)
values ('c1111111-1111-4111-8111-111111111115', 'Long', 'Name', repeat('A', 200), 'realtor');
insert into public.contacts (id, first_name, last_name, company, contact_type)
values ('c1111111-1111-4111-8111-111111111116', 'Next', 'Save', 'Fake After Failure Realty', 'realtor');
reset role;
select public.dp3_assert(
  (select account_id from public.contacts where id = 'c1111111-1111-4111-8111-111111111115') is null
  and (select company from public.contacts where id = 'c1111111-1111-4111-8111-111111111115') = repeat('A', 200)
  and (select account_id from public.contacts where id = 'c1111111-1111-4111-8111-111111111116') is not null,
  'a link failure saves the contact, keeps the typed name, and the next save still links');

-- Buyer/seller and an agent TC are not company-bearing, even for a processor.
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
set role authenticated;
insert into public.contacts (id, first_name, last_name, company, contact_type)
values
  ('c1111111-1111-4111-8111-111111111117', 'By', 'Buyer', 'Fake Buyer Co', 'buyer_seller'),
  ('c1111111-1111-4111-8111-111111111118', 'Tee', 'See', 'Fake Agent TC Co', 'agent_tc');
update public.contacts set phone = '301-555-0100' where id = 'c1111111-1111-4111-8111-111111111111';
reset role;
select public.dp3_assert(
  (select account_id from public.contacts where id = 'c1111111-1111-4111-8111-111111111117') is null
  and (select account_id from public.contacts where id = 'c1111111-1111-4111-8111-111111111118') is null
  and not exists (select 1 from public.crm_accounts where name in ('Fake Buyer Co', 'Fake Agent TC Co'))
  and (select account_id from public.contacts where id = 'c1111111-1111-4111-8111-111111111111')
      = (select id from public.crm_accounts where name = 'Fake Harbor Realty'),
  'buyer/seller and agent_tc stay unlinked, and a phone edit does not drop the link');

-- Preprocessor and Transaction Coordinator saves stay unlinked.
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', false);
set role authenticated;
insert into public.contacts (id, first_name, last_name, company, contact_type)
values ('c2222222-2222-4222-8222-222222222222', 'Pat', 'Prep', 'Fake Prep Realty Two', 'realtor');
insert into public.other_companies (id, name, company_type)
values ('d2222222-2222-4222-8222-222222222222', 'Fake Prep HOA', 'hoa');
reset role;
select set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', false);
set role authenticated;
insert into public.contacts (id, first_name, last_name, company, contact_type)
values ('c3333333-3333-4333-8333-333333333333', 'Casey', 'Coord', 'Fake Coord Realty Two', 'realtor');
reset role;
select public.dp3_assert(
  (select account_id from public.contacts where id = 'b2222222-2222-4222-8222-222222222222') is null
  and (select account_id from public.contacts where id = 'c2222222-2222-4222-8222-222222222222') is null
  and (select crm_account_id from public.other_companies where id = 'd2222222-2222-4222-8222-222222222222') is null
  and (select account_id from public.contacts where id = 'b3333333-3333-4333-8333-333333333333') is null
  and (select account_id from public.contacts where id = 'c3333333-3333-4333-8333-333333333333') is null
  and not exists (select 1 from public.crm_accounts where name in ('Fake Prep Realty', 'Fake Prep Realty Two', 'Fake Coord Realty', 'Fake Coord Realty Two', 'Fake Prep HOA')),
  'preprocessor and transaction coordinator saves do not link or create a CRM company');

-- Other companies: kind map. Ground rent and other company do not link (item 5 pending Janine).
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
set role authenticated;
insert into public.other_companies (id, name, company_type) values
  ('d1111111-1111-4111-8111-111111111111', 'Fake Payoff Lender Co', 'payoffLender'),
  ('d1111111-1111-4111-8111-111111111112', 'Fake Oaks HOA', 'hoa'),
  ('d1111111-1111-4111-8111-111111111113', 'Fake Oaks Management', 'hoaMgmt'),
  ('d1111111-1111-4111-8111-111111111114', 'Fake City Water', 'utility'),
  ('d1111111-1111-4111-8111-111111111115', 'Fake Ground Rent Holder', 'grLeaseholder'),
  ('d1111111-1111-4111-8111-111111111116', 'Fake Other Co', 'otherCompany');
reset role;
select public.dp3_assert(
  (select a.kind from public.other_companies o join public.crm_accounts a on a.id = o.crm_account_id where o.id = 'd1111111-1111-4111-8111-111111111111') = 'payoff_lender'
  and (select a.kind from public.other_companies o join public.crm_accounts a on a.id = o.crm_account_id where o.id = 'd1111111-1111-4111-8111-111111111112') = 'hoa'
  and (select a.kind from public.other_companies o join public.crm_accounts a on a.id = o.crm_account_id where o.id = 'd1111111-1111-4111-8111-111111111113') = 'hoa'
  and (select a.kind from public.other_companies o join public.crm_accounts a on a.id = o.crm_account_id where o.id = 'd1111111-1111-4111-8111-111111111114') = 'utility'
  and (select crm_account_id from public.other_companies where id = 'd1111111-1111-4111-8111-111111111115') is null
  and (select crm_account_id from public.other_companies where id = 'd1111111-1111-4111-8111-111111111116') is null
  and not exists (select 1 from public.crm_accounts where name in ('Fake Ground Rent Holder', 'Fake Other Co'))
  and (select a.state from public.other_companies o join public.crm_accounts a on a.id = o.crm_account_id where o.id = 'd1111111-1111-4111-8111-111111111112') = ''
  and (select a.owner_id from public.other_companies o join public.crm_accounts a on a.id = o.crm_account_id where o.id = 'd1111111-1111-4111-8111-111111111112') is null
  and (select a.created_by_link from public.other_companies o join public.crm_accounts a on a.id = o.crm_account_id where o.id = 'd1111111-1111-4111-8111-111111111112'),
  'other company inserts link payoff_lender, hoa, hoa, utility; ground rent and other company do not link or create');

-- A client role cannot set or change the flag. A normal company still requires a state.
select set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', false);
set role authenticated;
do $$
begin
  insert into public.crm_accounts (name, kind, state, created_by_link)
  values ('Fake Admin Marked', 'brokerage', 'MD', true);
  raise exception 'FAIL client set created_by_link';
exception
  when insufficient_privilege then
    perform public.dp3_assert(sqlerrm like '%cannot mark a company as created by a link%', 'client cannot set created_by_link (' || sqlerrm || ')');
end $$;
do $$
begin
  insert into public.crm_accounts (name, kind, state) values ('Fake Needs State', 'brokerage', '');
  raise exception 'FAIL blank state was accepted';
exception
  when check_violation then
    perform public.dp3_assert(sqlerrm like '%State is required%', 'blank state is still required when the flag is false (' || sqlerrm || ')');
end $$;
insert into public.crm_accounts (id, name, kind, state)
values ('e4444444-4444-4444-8444-444444444444', 'Fake Admin Realty', 'brokerage', 'VA');
do $$
begin
  update public.crm_accounts set created_by_link = true where id = 'e4444444-4444-4444-8444-444444444444';
  raise exception 'FAIL client changed created_by_link';
exception
  when insufficient_privilege then
    perform public.dp3_assert(sqlerrm like '%cannot change how a company was created%', 'client cannot change created_by_link (' || sqlerrm || ')');
end $$;
reset role;
select public.dp3_assert(
  (select created_by_link from public.crm_accounts where id = 'e4444444-4444-4444-8444-444444444444') = false,
  'an admin company saved through the portal keeps created_by_link false');

-- Direct call of the link function is refused for a signed-in user.
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
set role authenticated;
do $$
begin
  perform private.crm_link_account('Fake Direct Call Realty', 'brokerage');
  raise exception 'FAIL authenticated called crm_link_account';
exception
  when insufficient_privilege then
    perform public.dp3_assert(true, 'authenticated cannot call crm_link_account');
end $$;
reset role;
