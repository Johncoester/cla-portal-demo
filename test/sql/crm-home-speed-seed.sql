insert into public.profiles (id, email, first_name, last_name, role, is_admin, is_demo)
  values ('a7777777-7777-4777-8777-777777777777', 'demo.admin@example.test', 'Dee', 'Demo', 'Admin', true, true);
insert into public.deals (id, file_number, is_demo)
  values ('b3333333-3333-4333-8333-333333333333', 'DEMO-100', true);
insert into public.crm_activities (entity, entity_id, kind, subject, status, owner_id, created_by) values
  ('deal', 'b1111111-1111-4111-8111-111111111111', 'task', 'Call the lender', 'Not Started', 'a3333333-3333-4333-8333-333333333333', 'a3333333-3333-4333-8333-333333333333'),
  ('deal', 'b3333333-3333-4333-8333-333333333333', 'task', 'Demo task', 'Not Started', 'a7777777-7777-4777-8777-777777777777', 'a7777777-7777-4777-8777-777777777777');
