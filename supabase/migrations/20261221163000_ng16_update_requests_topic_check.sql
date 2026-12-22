-- NG-16 follow-up (Nathaly Guerrero, Selling Agent UAT Video 04; tracker row 699).
-- PR 696 added "General File Update" to the Request Update topic list in the portal (UPDATE_TOPICS),
-- but public.update_requests on TEST has a CHECK constraint, update_requests_topic_check, that only
-- allows the six earlier topics, so saving "General File Update" fails. This file lets the constraint
-- allow "General File Update" as well. The six earlier topics stay allowed; existing rows are unchanged.
-- The constraint was created outside the repo (it is not in supabase/migrations or the baseline), so
-- this file is written to be safe to run more than once and on a database that does not have it yet.
-- No change to RLS, grants, functions or triggers.

alter table public.update_requests drop constraint if exists update_requests_topic_check;
alter table public.update_requests add constraint update_requests_topic_check check (topic = any (array[
  'Buyer''s agency package'::text,
  'Clear to Close'::text,
  'Commission info received'::text,
  'Confirmation of EMD Received'::text,
  'Confirmation of Seller representation'::text,
  'Contract Received'::text,
  'General File Update'::text
]));
