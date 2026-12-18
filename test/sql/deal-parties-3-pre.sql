-- Rows saved before the link exists. The migration must not rewrite them.
insert into public.crm_accounts (id, name, kind, state, archived_at)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Fake First National', 'lender', 'MD', timestamptz '2026-01-01');

select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', false);
insert into public.contacts (id, first_name, last_name, company, contact_type)
values ('b2222222-2222-4222-8222-222222222222', 'Pat', 'Prep', 'Fake Prep Realty', 'realtor');

select set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', false);
insert into public.contacts (id, first_name, last_name, company, contact_type)
values ('b3333333-3333-4333-8333-333333333333', 'Casey', 'Coord', 'Fake Coord Realty', 'realtor');

select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
insert into public.contacts (id, first_name, last_name, company, contact_type)
values ('b1111111-1111-4111-8111-111111111111', 'Pat', 'Proc', 'Fake Old Harbor Realty', 'realtor');

select set_config('request.jwt.claim.sub', '', false);
