#!/bin/sh
# FF-120 agent wire instructions PDF. Disposable database only: builds a stand-in of the TEST pieces this file uses (the storage schema with
# TEST's grants, RLS and triggers; TEST's own definitions of effective_uid, is_viewing_as, me_role, is_admin, is_staffish, can_access_deal,
# linked_agent_roles and view_as_readonly, copied read-only on Dec 9 2026), applies MF-130 and then
# supabase/migrations/20261209200000_ff120_agent_wire_pdf.sql, and checks who can upload, read and delete the PDF, by role.
# Then runs the rollback. Does not connect to the hosted TEST project and does not use its data.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
DB=cla_ff120_$$
psql_super() { sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
cleanup() { sudo -u postgres psql -X -q -d postgres -c "drop database if exists $DB;" >/dev/null 2>&1 || true; }
trap cleanup EXIT
sudo -u postgres psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB;" -c "create database $DB;"
psql_super <<'SQL'
create schema if not exists auth; create schema if not exists private; create schema if not exists storage; create schema if not exists extensions;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
end $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
-- as on TEST: both roles may use the private schema (functions are granted one by one)
grant usage on schema auth, public, private, storage, extensions to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
create table public.profiles (id uuid primary key, role text not null, status text not null default 'active', removed_at timestamptz, is_admin boolean not null default false, is_demo boolean not null default false);
create table public.contacts (id uuid primary key default gen_random_uuid(), profile_id uuid, contact_type text);
create table public.agent_profiles (profile_id uuid primary key);
create table public.deals (id uuid primary key, is_demo boolean);
create table public.deal_participants (id uuid primary key default gen_random_uuid(), deal_id uuid, contact_id uuid, role text);
create table public.deal_sales_people (deal_id uuid, sales_id uuid);
create table public.agent_tc_links (agent_contact_id uuid, tc_contact_id uuid);
create table public.tasks (id uuid primary key, deal_id uuid, title text default 'Commission information', template_code text, assigned_role text, status text default 'open',
  owner_profile_id uuid, participant_id uuid);
create table public.activity_log (id bigserial primary key, deal_id uuid, actor_id uuid, action text, entity text, entity_id uuid, detail text);
create table private.view_as_sessions (actor_id uuid, target_id uuid, started_at timestamptz default now(), expires_at timestamptz, stopped_at timestamptz);
-- TEST definitions (pg_get_functiondef, Dec 9 2026)
CREATE OR REPLACE FUNCTION private.effective_uid() RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog', 'public', 'extensions' AS $function$
declare actor text; found uuid;
begin
  actor := coalesce(auth.uid()::text, '');
  if current_setting('cla.effective_uid_for', true) is not distinct from actor and current_setting('cla.effective_uid_for', true) is not null then
    return nullif(current_setting('cla.effective_uid', true), '')::uuid;
  end if;
  select coalesce((select s.target_id from private.view_as_sessions s join public.profiles a on a.id = s.actor_id
      where s.actor_id = auth.uid() and a.role = 'Super admin' and a.is_admin and a.status = 'active' and s.stopped_at is null and s.expires_at > pg_catalog.now()), auth.uid()) into found;
  perform set_config('cla.effective_uid_for', actor, true);
  perform set_config('cla.effective_uid', coalesce(found::text, ''), true);
  return found;
end $function$;
CREATE OR REPLACE FUNCTION private.is_viewing_as() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog', 'public', 'extensions' AS $function$
  select exists (select 1 from private.view_as_sessions s where s.actor_id = auth.uid() and s.stopped_at is null and s.expires_at > pg_catalog.now()) $function$;
CREATE OR REPLACE FUNCTION private.me_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog', 'public', 'extensions' AS $function$
  select role from public.profiles where id = private.effective_uid() and status = 'active' $function$;
CREATE OR REPLACE FUNCTION private.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog', 'public', 'extensions' AS $function$
  select coalesce((select is_admin from public.profiles where id = private.effective_uid() and status = 'active'), false) $function$;
CREATE OR REPLACE FUNCTION private.is_staffish() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog', 'public', 'extensions' AS $function$
  select private.is_admin() or coalesce(private.me_role() in ('Processor', 'Preprocessor', 'Preprocessor', 'Sales Person', 'Sales Team', 'Transaction Coordinator', 'Admin', 'Super admin'), false) $function$;
CREATE OR REPLACE FUNCTION private.my_contact_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog', 'public', 'extensions' AS $function$
  select id from public.contacts where profile_id = private.effective_uid() $function$;
CREATE OR REPLACE FUNCTION private.viewer_is_demo() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog', 'public', 'extensions' AS $function$
  select coalesce((select p.is_demo from public.profiles p where p.id = private.effective_uid() and p.status = 'active'), false) $function$;
CREATE OR REPLACE FUNCTION private.linked_agent_roles(pid uuid, d uuid) RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog', 'public', 'extensions' AS $function$
begin
  return coalesce((select array_agg(s.role order by s.role) from (
      select p.role from public.agent_tc_links l join public.contacts tc on tc.id = l.tc_contact_id and tc.profile_id = pid
      join public.deal_participants p on p.deal_id = d and p.contact_id = l.agent_contact_id where p.role in ('Buyer Agent', 'Listing Agent')
      union
      select a.role from public.deal_participants x join public.contacts tc on tc.id = x.contact_id and tc.profile_id = pid
      join public.deal_participants a on a.deal_id = x.deal_id and a.role = case x.role when 'Buyer Agent TC' then 'Buyer Agent' else 'Listing Agent' end
      where x.deal_id = d and x.role in ('Buyer Agent TC', 'Listing Agent TC')) s
    where exists (select 1 from public.profiles pr where pr.id = pid and pr.role = 'Outside user' and pr.status = 'active')), '{}'::text[]);
end $function$;
CREATE OR REPLACE FUNCTION private.can_access_deal(d uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog', 'public', 'extensions' AS $function$
  select private.me_role() is not null and (
    private.is_admin() or private.me_role() in ('Processor', 'Sales Team', 'Transaction Coordinator')
    or (private.me_role() = 'Preprocessor' and exists (select 1 from public.deals x where x.id = d and x.is_demo is not distinct from private.viewer_is_demo()))
    or (private.me_role() in ('Sales Person', 'Sales Team') and exists (select 1 from public.deal_sales_people s where s.deal_id = d and s.sales_id = private.effective_uid()))
    or exists (select 1 from public.deal_participants p where p.deal_id = d and p.contact_id = private.my_contact_id())
    or cardinality(private.linked_agent_roles(private.effective_uid(), d)) > 0) $function$;
CREATE OR REPLACE FUNCTION private.log_activity(p_deal uuid, p_action text, p_entity text, p_id uuid, p_detail text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'pg_catalog', 'public', 'extensions' AS $function$
  insert into public.activity_log (deal_id, actor_id, action, entity, entity_id, detail) values (p_deal, private.effective_uid(), p_action, p_entity, p_id, left(p_detail, 300)) $function$;
CREATE OR REPLACE FUNCTION private.view_as_readonly() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog', 'public', 'extensions' AS $function$
begin
  if private.is_viewing_as() then raise exception 'View as is read-only. Go back to your account to make changes.' using errcode = '42501'; end if;
  return coalesce(new, old);
end $function$;
-- TEST grants on the helpers (has_function_privilege, Dec 9 2026)
revoke all on all functions in schema private from public;
grant execute on function private.effective_uid() to authenticated, anon;
grant execute on function private.me_role(), private.is_admin(), private.is_staffish(), private.can_access_deal(uuid), private.log_activity(uuid,text,text,uuid,text) to authenticated;
-- storage, as on TEST: RLS on, all four table grants to anon and authenticated, the view-as and delete-protection triggers
create table storage.buckets (id text primary key, name text not null, owner uuid, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid, owner_id text,
  metadata jsonb, created_at timestamptz default now(), updated_at timestamptz default now(), unique (bucket_id, name));
alter table storage.buckets enable row level security; alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.buckets, storage.objects to anon, authenticated;
CREATE OR REPLACE FUNCTION storage.protect_delete() RETURNS trigger LANGUAGE plpgsql AS $function$
BEGIN
  IF COALESCE(current_setting('storage.allow_delete_query', true), 'false') != 'true' THEN
    RAISE EXCEPTION 'Direct deletion from storage tables is not allowed. Use the Storage API instead.' USING ERRCODE = '42501';
  END IF;
  RETURN NULL;
END; $function$;
CREATE TRIGGER aaa_view_as_readonly BEFORE INSERT OR DELETE OR UPDATE ON storage.objects FOR EACH ROW EXECUTE FUNCTION private.view_as_readonly();
CREATE TRIGGER protect_objects_delete BEFORE DELETE ON storage.objects FOR EACH STATEMENT EXECUTE FUNCTION storage.protect_delete();
-- two of TEST's existing policies on other buckets (the new ones must not open them, and they must not open the new bucket)
insert into storage.buckets (id, name, public) values ('ai-title-review', 'ai-title-review', false);
create policy ai_trb_select on storage.objects for select to authenticated using ((bucket_id = 'ai-title-review'::text) AND private.is_staffish());
create policy ai_trb_insert on storage.objects for insert to authenticated with check ((bucket_id = 'ai-title-review'::text) AND private.is_staffish());

-- people (fake)
insert into public.profiles (id, role, is_admin) values
  ('00000000-0000-0000-0000-0000000000a1', 'Outside user', false),  -- A1 buyer agent on D1, owns the buyer agent Commission task
  ('00000000-0000-0000-0000-0000000000a2', 'Outside user', false),  -- A2 listing agent on D1, owns the listing agent Commission task
  ('00000000-0000-0000-0000-0000000000a3', 'Outside user', false),  -- A3 agent not on D1
  ('00000000-0000-0000-0000-0000000000b1', 'Outside user', false),  -- B1 buyer on D1
  ('00000000-0000-0000-0000-0000000000b2', 'Outside user', false),  -- B2 seller on D1
  ('00000000-0000-0000-0000-0000000000e1', 'Outside user', false),  -- E1 outside TC for A1 (Buyer Agent TC on D1)
  ('00000000-0000-0000-0000-0000000000c1', 'Processor', false),     -- C1 CLA processor
  ('00000000-0000-0000-0000-0000000000c2', 'Sales Person', false),  -- C2 CLA sales person not on D1
  ('00000000-0000-0000-0000-0000000000c3', 'Super admin', true);    -- C3 super admin (View as)
insert into public.contacts (id, profile_id, contact_type) values
  ('00000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-0000000000a1', 'realtor'),
  ('00000000-0000-0000-0000-00000000aaa2', '00000000-0000-0000-0000-0000000000a2', 'realtor'),
  ('00000000-0000-0000-0000-00000000aaa3', '00000000-0000-0000-0000-0000000000a3', 'realtor'),
  ('00000000-0000-0000-0000-00000000bbb1', '00000000-0000-0000-0000-0000000000b1', 'buyer_seller'),
  ('00000000-0000-0000-0000-00000000bbb2', '00000000-0000-0000-0000-0000000000b2', 'buyer_seller'),
  ('00000000-0000-0000-0000-00000000eee1', '00000000-0000-0000-0000-0000000000e1', 'transaction_coordinator');
insert into public.deals (id) values ('00000000-0000-0000-0000-0000000000d1');
insert into public.deal_participants (id, deal_id, contact_id, role) values
  ('00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000aaa1', 'Buyer Agent'),
  ('00000000-0000-0000-0000-0000000001a2', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000aaa2', 'Listing Agent'),
  ('00000000-0000-0000-0000-0000000001b1', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000bbb1', 'Client-Buyer'),
  ('00000000-0000-0000-0000-0000000001b2', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000bbb2', 'Client-Seller'),
  ('00000000-0000-0000-0000-0000000001e1', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000eee1', 'Buyer Agent TC');
insert into public.tasks (id, deal_id, template_code, assigned_role, owner_profile_id, participant_id) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000d1', 'commissions', 'Buyer Agent', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000001a1'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000d1', 'commissions', 'Listing Agent', null, '00000000-0000-0000-0000-0000000001a2'),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000d1', 'personal_info', 'Client-Buyer', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000001b1'),
  ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000d1', 'commissions', 'Buyer Agent', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000001a1');
update public.tasks set status = 'cancelled' where id = '00000000-0000-0000-0000-0000000000f4';
SQL
psql_super -f "$ROOT/supabase/migrations/20261208050000_mf130_agent_wire_default.sql" >/dev/null
psql_super -f "$ROOT/supabase/migrations/20261209200000_ff120_agent_wire_pdf.sql"
if psql_super -f "$ROOT/supabase/migrations/20261209200000_ff120_agent_wire_pdf.sql" >/dev/null 2>&1; then echo "FAIL a second apply was accepted"; exit 1; fi
echo "ok a second apply is refused"

A1=00000000-0000-0000-0000-0000000000a1; A2=00000000-0000-0000-0000-0000000000a2; A3=00000000-0000-0000-0000-0000000000a3
B1=00000000-0000-0000-0000-0000000000b1; B2=00000000-0000-0000-0000-0000000000b2; E1=00000000-0000-0000-0000-0000000000e1
C1=00000000-0000-0000-0000-0000000000c1; C2=00000000-0000-0000-0000-0000000000c2; C3=00000000-0000-0000-0000-0000000000c3
T1=00000000-0000-0000-0000-0000000000f1; T2=00000000-0000-0000-0000-0000000000f2; T3=00000000-0000-0000-0000-0000000000f3; T4=00000000-0000-0000-0000-0000000000f4
U1=11111111-1111-4111-8111-111111111111; U2=22222222-2222-4222-8222-222222222222; U3=33333333-3333-4333-8333-333333333333; U4=44444444-4444-4444-8444-444444444444; U5=55555555-5555-4555-8555-555555555555
fails=0
check() { if [ "$2" = "$3" ]; then echo "ok $1"; else echo "FAIL $1 (got '$2', want '$3')"; fails=$((fails+1)); fi; }
# as <uid|anon> <sql>: one statement as that person (role authenticated, or anon), prints the last value or ERR
as() {
  if [ "$1" = anon ]; then pre="set role anon;"; else pre="set role authenticated; select set_config('request.jwt.claim.sub', '$1', false);"; fi
  out=$(sudo -u postgres psql -X -q -t -A -v ON_ERROR_STOP=1 -d "$DB" -c "$pre" -c "$2" 2>/dev/null) && printf '%s' "$out" | tail -n 1 || printf 'ERR'
}
META='{"mimetype":"application/pdf","size":12345}'
# what the Storage API does for an upload, a download / signed URL, and a remove (it runs as the signed-in person, under RLS)
upload() { as "$1" "insert into storage.objects (bucket_id, name, owner, metadata) values ('agent-wire-pdfs', '$2', auth.uid(), '${3:-$META}'::jsonb) returning 'up'"; }
seen() { as "$1" "select count(*) from storage.objects where bucket_id = 'agent-wire-pdfs' and name = '$2'"; }
remove() { as "$1" "set storage.allow_delete_query = 'true'; with d as (delete from storage.objects where bucket_id = 'agent-wire-pdfs' and name = '$2' returning 1) select count(*) from d"; }
P1="$A1/profile/$U1.pdf"

check "the bucket is private, PDF only, 10 MB" "$(psql_super -t -A -c "select public::text || '|' || file_size_limit || '|' || array_to_string(allowed_mime_types, ',') from storage.buckets where id = 'agent-wire-pdfs'")" "false|10485760|application/pdf"
check "nothing saved yet reads as nothing" "$(as $A1 "select coalesce(public.get_my_wire_pdf()::text, 'null')")" "null"
# --- upload (insert) by role
check "buyer agent uploads to their own profile folder" "$(upload $A1 "$P1")" "up"
check "an agent cannot upload into another agent's folder" "$(upload $A3 "$A1/profile/$U2.pdf")" "ERR"
check "a buyer cannot upload into the bucket" "$(upload $B1 "$B1/profile/$U2.pdf")" "ERR"
check "a seller cannot upload into the bucket" "$(upload $B2 "$B2/profile/$U2.pdf")" "ERR"
check "a processor cannot upload into the bucket" "$(upload $C1 "$C1/profile/$U2.pdf")" "ERR"
check "an outside TC cannot upload into the bucket" "$(upload $E1 "$E1/profile/$U2.pdf")" "ERR"
check "anon cannot upload" "$(upload anon "$A1/profile/$U2.pdf")" "ERR"
check "a name that is not <uuid>.pdf is refused" "$(upload $A1 "$A1/profile/wire.exe")" "ERR"
check "a path outside profile/ and tasks/ is refused" "$(upload $A1 "$A1/other/$U2.pdf")" "ERR"
# --- register the profile PDF
check "save refuses a path in another agent's folder" "$(as $A3 "select public.save_my_wire_pdf('$P1', 'x.pdf')")" "ERR"
check "save refuses a file that is not a PDF" "$(upload $A1 "$A1/profile/$U3.pdf" '{"mimetype":"image/png","size":10}' >/dev/null; as $A1 "select public.save_my_wire_pdf('$A1/profile/$U3.pdf', 'x.pdf')")" "ERR"
check "save refuses a PDF over 10 MB" "$(upload $A1 "$A1/profile/$U4.pdf" '{"mimetype":"application/pdf","size":10485761}' >/dev/null; as $A1 "select public.save_my_wire_pdf('$A1/profile/$U4.pdf', 'x.pdf')")" "ERR"
check "save refuses a path that was never uploaded" "$(as $A1 "select public.save_my_wire_pdf('$A1/profile/$U2.pdf', 'x.pdf')")" "ERR"
check "a buyer cannot save a PDF" "$(as $B1 "select public.save_my_wire_pdf('$B1/profile/$U1.pdf', 'x.pdf')")" "ERR"
check "a processor cannot save a PDF" "$(as $C1 "select public.save_my_wire_pdf('$C1/profile/$U1.pdf', 'x.pdf')")" "ERR"
check "the agent saves their PDF (no earlier one)" "$(as $A1 "select coalesce(public.save_my_wire_pdf('$P1', 'First Bank wire.pdf') ->> 'previousPath', 'none')")" "none"
check "the agent reads their saved PDF (name and size)" "$(as $A1 "select (public.get_my_wire_pdf() ->> 'fileName') || '|' || (public.get_my_wire_pdf() ->> 'sizeBytes') || '|' || (public.get_my_wire_pdf() ->> 'path')")" "First Bank wire.pdf|12345|$P1"
# --- read the profile PDF by role
check "owner can open their profile PDF" "$(seen $A1 "$P1")" "1"
check "another agent on the file cannot open it" "$(seen $A2 "$P1")" "0"
check "an agent not on the file cannot open it" "$(seen $A3 "$P1")" "0"
check "the buyer cannot open it" "$(seen $B1 "$P1")" "0"
check "the seller cannot open it" "$(seen $B2 "$P1")" "0"
check "the agent's outside TC cannot open it" "$(seen $E1 "$P1")" "0"
check "a processor cannot open the profile copy (staff see the task copy, like the typed fields)" "$(seen $C1 "$P1")" "0"
check "anon cannot open it" "$(seen anon "$P1")" "0"
check "the metadata read gives another agent nothing" "$(as $A2 "select coalesce(public.get_my_wire_pdf()::text, 'null')")" "null"
check "the metadata read gives a buyer nothing" "$(as $B1 "select coalesce(public.get_my_wire_pdf()::text, 'null')")" "null"
check "the metadata read gives a processor nothing" "$(as $C1 "select coalesce(public.get_my_wire_pdf()::text, 'null')")" "null"
check "anon cannot run the metadata read" "$(as anon "select public.get_my_wire_pdf()")" "ERR"
check "the tables cannot be read directly" "$(as $A1 "select count(*) from public.agent_wire_pdf")" "ERR"
check "the task table cannot be read directly by staff" "$(as $C1 "select count(*) from public.task_wire_pdf")" "ERR"
check "the tables cannot be written directly" "$(as $A1 "insert into public.agent_wire_pdf (profile_id, storage_path, file_name) values ('$A1', 'x', 'y') returning 1")" "ERR"
check "a signed-in user cannot call the private helpers" "$(as $A1 "select private.wire_pdf_task_ok('$T1', '$A1')")" "ERR"
# --- View as (a super admin viewing as the agent): reads are name-only, writes refused
psql_super -c "insert into private.view_as_sessions (actor_id, target_id, expires_at) values ('$C3', '$A1', now() + interval '1 hour')"
check "View as sees the name but no path" "$(as $C3 "select (public.get_my_wire_pdf() ->> 'fileName') || '|' || coalesce(public.get_my_wire_pdf() ->> 'path', 'nopath')")" "First Bank wire.pdf|nopath"
check "View as cannot open the profile PDF" "$(seen $C3 "$P1")" "0"
check "View as cannot upload" "$(upload $C3 "$A1/profile/$U2.pdf")" "ERR"
check "View as cannot save" "$(as $C3 "select public.save_my_wire_pdf('$P1', 'x.pdf')")" "ERR"
check "View as cannot clear" "$(as $C3 "select public.clear_my_wire_pdf()")" "ERR"
check "View as cannot delete the file" "$(remove $C3 "$P1")" "0"
psql_super -c "update private.view_as_sessions set stopped_at = now()"
# --- attach to the Commission task
TP1="$A1/tasks/$T1/$U2.pdf"
check "another agent cannot upload a task copy for A1's task" "$(upload $A2 "$A2/tasks/$T1/$U2.pdf")" "ERR"
check "a buyer cannot upload a task copy" "$(upload $B1 "$B1/tasks/$T1/$U2.pdf")" "ERR"
check "an agent cannot upload a task copy on a task that is not a Commission task" "$(upload $A1 "$A1/tasks/$T3/$U2.pdf")" "ERR"
check "an agent cannot upload a task copy on a cancelled task" "$(upload $A1 "$A1/tasks/$T4/$U2.pdf")" "ERR"
check "the agent uploads a copy for their own Commission task" "$(upload $A1 "$TP1")" "up"
check "another agent cannot attach it" "$(as $A2 "select public.attach_my_wire_pdf_to_task('$T1', '$TP1')")" "ERR"
check "attach refuses a path for a different task" "$(as $A1 "select public.attach_my_wire_pdf_to_task('$T2', '$TP1')")" "ERR"
check "the agent attaches it" "$(as $A1 "select public.attach_my_wire_pdf_to_task('$T1', '$TP1') ->> 'fileName'")" "First Bank wire.pdf"
check "attaching is logged without the file name" "$(psql_super -t -A -c "select detail from public.activity_log where action = 'task.wire_pdf' order by id desc limit 1")" "Wire instructions PDF attached"
# --- who sees the task copy
check "the owner sees the task copy" "$(seen $A1 "$TP1")" "1"
check "a processor sees the task copy" "$(seen $C1 "$TP1")" "1"
check "a processor reads the task metadata" "$(as $C1 "select public.get_task_wire_pdf('$T1') -> 'task' ->> 'fileName'")" "First Bank wire.pdf"
check "a processor does not get the agent's profile PDF in the task read" "$(as $C1 "select coalesce(public.get_task_wire_pdf('$T1') ->> 'mine', 'null')")" "null"
check "the owner reads the task copy and their own PDF in one read" "$(as $A1 "select (public.get_task_wire_pdf('$T1') -> 'task' ->> 'sourcePath') || '|' || (public.get_task_wire_pdf('$T1') -> 'mine' ->> 'path')")" "$P1|$P1"
check "a sales person not on the file cannot see the task copy" "$(seen $C2 "$TP1")" "0"
check "a sales person not on the file gets no task metadata" "$(as $C2 "select coalesce(public.get_task_wire_pdf('$T1')::text, 'null')")" "null"
check "the listing agent on the file cannot see the task copy" "$(seen $A2 "$TP1")" "0"
check "the listing agent gets no task metadata for the buyer agent's task" "$(as $A2 "select coalesce(public.get_task_wire_pdf('$T1')::text, 'null')")" "null"
check "the buyer cannot see the task copy" "$(seen $B1 "$TP1")" "0"
check "the buyer gets no task metadata" "$(as $B1 "select coalesce(public.get_task_wire_pdf('$T1')::text, 'null')")" "null"
check "the seller cannot see the task copy" "$(seen $B2 "$TP1")" "0"
check "the seller gets no task metadata" "$(as $B2 "select coalesce(public.get_task_wire_pdf('$T1')::text, 'null')")" "null"
check "the agent's outside TC (on the file) cannot see the task copy" "$(seen $E1 "$TP1")" "0"
check "the agent's outside TC gets no task metadata" "$(as $E1 "select coalesce(public.get_task_wire_pdf('$T1')::text, 'null')")" "null"
check "anon cannot see the task copy" "$(seen anon "$TP1")" "0"
check "anon cannot read task metadata" "$(as anon "select public.get_task_wire_pdf('$T1')")" "ERR"
check "a processor cannot delete the task copy" "$(remove $C1 "$TP1")" "0"
check "the owner cannot delete the task copy (it is what they sent)" "$(remove $A1 "$TP1")" "0"
check "the task copy is still there" "$(psql_super -t -A -c "select count(*) from storage.objects where name = '$TP1'")" "1"
# --- the listing agent's unowned party copy (owner set on first save) can be attached by that agent
P2="$A2/profile/$U3.pdf"; upload $A2 "$P2" >/dev/null; as $A2 "select public.save_my_wire_pdf('$P2', 'Listing.pdf')" >/dev/null
check "the listing agent uploads a copy for their own (not yet owned) task" "$(upload $A2 "$A2/tasks/$T2/$U4.pdf")" "up"
check "the listing agent attaches it" "$(as $A2 "select public.attach_my_wire_pdf_to_task('$T2', '$A2/tasks/$T2/$U4.pdf') ->> 'fileName'")" "Listing.pdf"
check "the buyer agent cannot see the listing agent's task copy" "$(seen $A1 "$A2/tasks/$T2/$U4.pdf")" "0"
# --- replace and remove
P1B="$A1/profile/$U5.pdf"
upload $A1 "$P1B" >/dev/null
check "replacing returns the old path so the browser deletes it" "$(as $A1 "select public.save_my_wire_pdf('$P1B', 'New wire.pdf') ->> 'previousPath'")" "$P1"
check "the owner deletes the old profile file" "$(remove $A1 "$P1")" "1"
check "another agent cannot delete the owner's profile file" "$(remove $A3 "$P1B")" "0"
check "a processor cannot delete the owner's profile file" "$(remove $C1 "$P1B")" "0"
check "a direct delete without the Storage API is refused" "$(as $A1 "delete from storage.objects where name = '$P1B' returning 1")" "ERR"
check "the task still shows the PDF it was sent with" "$(as $C1 "select public.get_task_wire_pdf('$T1') -> 'task' ->> 'fileName'")" "First Bank wire.pdf"
check "another agent cannot detach it" "$(as $A3 "select public.detach_my_wire_pdf_from_task('$T1')")" "ERR"
check "a processor cannot detach it" "$(as $C1 "select public.detach_my_wire_pdf_from_task('$T1')")" "ERR"
as $A1 "select public.detach_my_wire_pdf_from_task('$T1')" >/dev/null
check "after the agent picks No, the task shows no PDF" "$(as $C1 "select coalesce(public.get_task_wire_pdf('$T1') ->> 'task', 'null')")" "null"
check "after detaching, staff can no longer open the old task copy" "$(seen $C1 "$TP1")" "0"
check "clearing returns the path to delete" "$(as $A1 "select public.clear_my_wire_pdf()")" "$P1B"
check "after clearing, nothing is saved" "$(as $A1 "select coalesce(public.get_my_wire_pdf()::text, 'null')")" "null"
check "attach with no saved PDF is refused" "$(upload $A1 "$A1/tasks/$T1/$U4.pdf" >/dev/null; as $A1 "select public.attach_my_wire_pdf_to_task('$T1', '$A1/tasks/$T1/$U4.pdf')")" "ERR"
check "the other bucket's staff policy still works" "$(as $C1 "insert into storage.objects (bucket_id, name) values ('ai-title-review', 'x.pdf') returning 'up'")" "up"
check "the other bucket stays closed to agents" "$(as $A1 "select count(*) from storage.objects where bucket_id = 'ai-title-review'")" "0"
check "the new bucket's policies do not let staff read the other agent's profile files" "$(as $C1 "select count(*) from storage.objects where bucket_id = 'agent-wire-pdfs' and name like '%/profile/%'")" "0"
# --- query plan: the staff read is one index lookup on the attached path
check "the task-copy lookup uses the unique index" "$(psql_super -t -A -c "set enable_seqscan = off; explain (costs off) select * from public.task_wire_pdf where storage_path = 'x'" | grep -c 'task_wire_pdf_storage_path_key')" "1"
psql_super -f "$ROOT/supabase/rollbacks/20261209200000_ff120_agent_wire_pdf.sql"
check "the rollback removes the tables, functions and policies and keeps MF-130" "$(psql_super -t -A -c "select (to_regclass('public.agent_wire_pdf') is null)::text || (to_regclass('public.task_wire_pdf') is null)::text || (to_regprocedure('public.get_task_wire_pdf(uuid)') is null)::text || ((select count(*) from pg_policies where schemaname = 'storage' and policyname like 'agent_wire_pdf_%') = 0)::text || (to_regclass('public.agent_wire_default') is not null)::text")" "truetruetruetruetrue"
check "after the rollback nobody signed in can open the files left in the bucket" "$(seen $A2 "$P2")" "0"
psql_super -f "$ROOT/supabase/migrations/20261209200000_ff120_agent_wire_pdf.sql" >/dev/null 2>&1 && check "re-apply after rollback stops on the bucket guard (bucket kept)" "applied" "refused" || check "re-apply after rollback stops on the bucket guard (bucket kept)" "refused" "refused"
if [ "$fails" -gt 0 ]; then echo "$fails failed"; exit 1; fi
echo "all passed"
